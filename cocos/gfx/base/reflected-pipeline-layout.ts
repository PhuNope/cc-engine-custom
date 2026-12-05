import {
    API, DescriptorType, DescriptorSetLayoutBinding, DescriptorSetLayoutInfo, Feature,
    Format, MemoryAccessBit, PipelineLayoutInfo, SampleType, ShaderStageFlagBit, ViewDimension,
} from './define';
import type { Device } from './device';
import type { DescriptorSetLayout } from './descriptor-set-layout';
import type { PipelineLayout } from './pipeline-layout';

/** @engineInternal */
export interface ReflectedGFXBinding {
    readonly set: number;
    readonly binding: number;
    readonly descriptorType: string;
    readonly count: number;
    readonly stageFlags: readonly string[];
    readonly resourceKind: string;
    readonly minBytes: number;
    readonly bufferLayout?: readonly unknown[];
    readonly runtimeArray?: Readonly<{ offset: number; stride: number }>;
}

/** @engineInternal */
export interface ReflectedLayoutRequest {
    readonly target: string;
    readonly kind: 'graphics' | 'compute';
    // Include trailing empty sets required by the renderer's layout ABI.
    readonly setCount: number;
    readonly gfx: Readonly<{
        bindings: readonly ReflectedGFXBinding[];
        workgroupSize?: readonly number[];
    }>;
    // Filtering is a renderer policy, not inferred from SPIR-V sampler2D.
    readonly textureSampleTypes?: readonly Readonly<{
        set: number; binding: number; sampleType: 'float' | 'unfilterable-float';
    }>[];
}

type LayoutDevice = Pick<Device, 'gfxAPI' | 'capabilities' | 'bindingMappingInfo' | 'hasFeature'
    | 'createDescriptorSetLayout' | 'createPipelineLayout'>;
type Destroyable = { destroy (): void };

function checkedInteger (value: number, min: number, max: number, label: string): number {
    if (!Number.isSafeInteger(value) || value < min || value > max) throw new Error('Invalid reflected ' + label);
    return value;
}

function requireLimit (value: number, limit: number, label: string): void {
    if (!Number.isSafeInteger(limit) || limit < 0 || value > limit) throw new Error('GFX limit exceeded: ' + label);
}

function bindingKey (set: number, binding: number): string {
    return set + ':' + binding;
}

function stageMask (flags: readonly string[], kind: ReflectedLayoutRequest['kind']): ShaderStageFlagBit {
    if (!Array.isArray(flags) || !flags.length || flags.length > 2) throw new Error('Invalid reflected stage flags');
    let mask = ShaderStageFlagBit.NONE;
    for (const flag of flags) {
        let bit: ShaderStageFlagBit;
        switch (flag) {
        case 'VERTEX': bit = ShaderStageFlagBit.VERTEX; break;
        case 'FRAGMENT': bit = ShaderStageFlagBit.FRAGMENT; break;
        case 'COMPUTE': bit = ShaderStageFlagBit.COMPUTE; break;
        default: throw new Error('Unsupported reflected stage flag');
        }
        if ((mask & bit) || (kind === 'compute') !== (bit === ShaderStageFlagBit.COMPUTE)) {
            throw new Error('Incompatible reflected stage flags');
        }
        mask |= bit;
    }
    return mask;
}

function validateWorkgroup (device: LayoutDevice, request: ReflectedLayoutRequest): void {
    const dimensions = request.gfx.workgroupSize;
    if (request.kind === 'graphics') {
        if (dimensions !== undefined) throw new Error('Unexpected graphics workgroup');
        return;
    }
    if (!device.hasFeature(Feature.COMPUTE_SHADER) || !Array.isArray(dimensions) || dimensions.length !== 3) {
        throw new Error('Compute shader or workgroup is unavailable');
    }
    const caps = device.capabilities;
    const limits = caps.maxComputeWorkGroupSize;
    let total = 1;
    for (const [i, maximum] of [limits.x, limits.y, limits.z].entries()) {
        const n = checkedInteger(dimensions[i], 1, 1024, 'workgroup dimension');
        requireLimit(n, maximum, 'workgroup dimension');
        total *= n;
    }
    requireLimit(total, caps.maxComputeWorkGroupInvocations, 'workgroup invocations');
}

function prepareLayouts (device: LayoutDevice, request: ReflectedLayoutRequest): DescriptorSetLayoutInfo[] {
    // Current concrete compiler adapter only emits linux-vulkan evidence.
    if (request.target !== 'linux-vulkan' || device.gfxAPI !== API.VULKAN) {
        throw new Error('Reflected layout requires the supported Vulkan backend');
    }
    if (request.kind !== 'graphics' && request.kind !== 'compute') throw new Error('Invalid reflected pipeline kind');
    const setCount = checkedInteger(request.setCount, 0, 4, 'descriptor set count');
    const mappedSets = device.bindingMappingInfo.setIndices;
    for (let set = 0; set < setCount; ++set) {
        if (!mappedSets.includes(set)) throw new Error('Descriptor set is outside renderer binding mapping: ' + set);
    }
    validateWorkgroup(device, request);
    const projected = request.gfx.bindings;
    if (!Array.isArray(projected) || projected.length > 64) throw new Error('Invalid reflected bindings');
    const policies = request.textureSampleTypes ?? [];
    if (!Array.isArray(policies) || policies.length > 64) throw new Error('Invalid texture sample policies');
    const sampleTypes = new Map<string, SampleType>();
    for (const p of policies) {
        const key = bindingKey(checkedInteger(p.set, 0, setCount - 1, 'sample policy set'),
            checkedInteger(p.binding, 0, 31, 'sample policy binding'));
        if (sampleTypes.has(key) || (p.sampleType !== 'float' && p.sampleType !== 'unfilterable-float')) {
            throw new Error('Invalid or duplicate texture sample policy');
        }
        sampleTypes.set(key, p.sampleType === 'float' ? SampleType.FLOAT : SampleType.UNFILTERABLE_FLOAT);
    }
    const groups = Array.from({ length: setCount }, () => [] as DescriptorSetLayoutBinding[]);
    const seen = new Set<string>();
    let uniforms = 0; let storage = 0; let textures = 0;
    for (const b of projected) {
        const set = checkedInteger(b.set, 0, setCount - 1, 'set');
        const binding = checkedInteger(b.binding, 0, 31, 'binding');
        const key = bindingKey(set, binding);
        if (seen.has(key) || b.count !== 1) throw new Error('Duplicate or unsupported reflected binding');
        seen.add(key);
        const flags = stageMask(b.stageFlags, request.kind);
        let type: DescriptorType;
        let access = MemoryAccessBit.READ_ONLY;
        let dimension = ViewDimension.UNKNOWN;
        let sample = SampleType.FLOAT;
        let isBuffer = false;
        switch (b.resourceKind) {
        case 'uniform-buffer':
            type = DescriptorType.UNIFORM_BUFFER; isBuffer = true; ++uniforms;
            requireLimit(b.minBytes, device.capabilities.maxUniformBlockSize, 'uniform buffer range');
            break;
        case 'storage-buffer':
        case 'read-only-storage-buffer':
            if (request.kind !== 'compute') throw new Error('Storage layout is limited to compute');
            type = DescriptorType.STORAGE_BUFFER; isBuffer = true; ++storage;
            access = b.resourceKind === 'storage-buffer' ? MemoryAccessBit.READ_WRITE : MemoryAccessBit.READ_ONLY;
            requireLimit(b.minBytes, device.capabilities.maxShaderStorageBlockSize, 'storage buffer range');
            break;
        case 'combined-texture-2d-float':
        case 'separate-texture-2d-float': {
            type = b.resourceKind === 'combined-texture-2d-float' ? DescriptorType.SAMPLER_TEXTURE : DescriptorType.TEXTURE;
            dimension = ViewDimension.TEX2D; ++textures;
            const policy = sampleTypes.get(key);
            if (policy === undefined) throw new Error('Missing explicit texture sample policy: ' + key);
            sample = policy; sampleTypes.delete(key);
            break;
        }
        case 'separate-sampler':
            type = DescriptorType.SAMPLER; ++textures; break;
        default: throw new Error('Unsupported Vulkan reflected resource: ' + b.resourceKind);
        }
        if (b.descriptorType !== DescriptorType[type]) throw new Error('Reflected descriptor type mismatch: ' + key);
        if (isBuffer) {
            checkedInteger(b.minBytes, 4, 16777216, 'buffer range');
            if (b.minBytes % 4 || !Array.isArray(b.bufferLayout) || !b.bufferLayout.length) {
                throw new Error('Missing typed buffer evidence');
            }
            if (b.runtimeArray !== undefined) {
                const { offset, stride } = b.runtimeArray;
                checkedInteger(offset, 0, b.minBytes, 'runtime offset');
                checkedInteger(stride, 4, b.minBytes, 'runtime stride');
                if (type !== DescriptorType.STORAGE_BUFFER || offset % 4 || stride % 4 || offset + stride !== b.minBytes) {
                    throw new Error('Invalid runtime array range');
                }
            }
        } else if (b.minBytes !== 0 || b.bufferLayout !== undefined || b.runtimeArray !== undefined) {
            throw new Error('Unexpected buffer evidence on image or sampler');
        }
        groups[set].push(new DescriptorSetLayoutBinding(binding, type, 1, flags, access, dimension, sample, Format.UNKNOWN));
    }
    if (sampleTypes.size) throw new Error('Unused texture sample policy');
    const caps = device.capabilities;
    // Conservative aggregate counts. GFX does not expose every Vulkan
    // per-stage/per-set limit here; native creation is still authoritative.
    if (uniforms) requireLimit(uniforms, caps.maxUniformBufferBindings, 'uniform bindings');
    if (storage) requireLimit(storage, caps.maxShaderStorageBufferBindings, 'storage bindings');
    if (textures) requireLimit(textures, caps.maxTextureUnits, 'texture and sampler bindings');
    return groups.map(group => new DescriptorSetLayoutInfo(group.sort((a, b) => a.binding - b.binding)));
}

function destroyAll (resources: readonly Destroyable[]): void {
    let firstError: unknown;
    let failed = false;
    for (const resource of resources) {
        try { resource.destroy(); } catch (error) {
            if (!failed) firstError = error;
            failed = true;
        }
    }
    if (failed) throw firstError;
}

/**
 * Owns one pipeline layout and its descriptor set layouts. The caller must
 * retire all dependent PSOs and in-flight GPU work before destroying it.
 * @engineInternal
 */
export class ReflectedPipelineLayoutLease {
    private _released = false;

    constructor (private readonly _layout: PipelineLayout, private readonly _sets: readonly DescriptorSetLayout[]) {}

    public get layout (): PipelineLayout {
        if (this._released) throw new Error('Reflected pipeline layout was released');
        return this._layout;
    }

    public destroy (): void {
        if (this._released) return;
        this._released = true;
        destroyAll([this._layout, ...this._sets.slice().reverse()]);
    }
}

/**
 * Opt-in runtime bridge for trusted reflection-driven plans. Validates
 * descriptor-level compatibility and constructs actual GFX layout objects,
 * not shader modules, descriptor sets, buffers or PSOs. No manifest
 * authentication, buffer member packing, GPU qualification or cache ownership.
 * @engineInternal
 */
export function createReflectedPipelineLayout (device: LayoutDevice, request: ReflectedLayoutRequest): ReflectedPipelineLayoutLease {
    const infos = prepareLayouts(device, request);
    const sets: DescriptorSetLayout[] = [];
    try {
        for (const info of infos) sets.push(device.createDescriptorSetLayout(info));
        const layout = device.createPipelineLayout(new PipelineLayoutInfo(sets.slice()));
        return new ReflectedPipelineLayoutLease(layout, sets);
    } catch (error) {
        // Preserve the primary creation error, but attempt all cleanup.
        try { destroyAll(sets.slice().reverse()); } catch (cleanupError) {
            const detail = cleanupError instanceof Error ? cleanupError.message : String(cleanupError);
            const primary = error instanceof Error ? error.message : String(error);
            throw new Error(primary + '; reflected layout rollback failed: ' + detail);
        }
        throw error;
    }
}
