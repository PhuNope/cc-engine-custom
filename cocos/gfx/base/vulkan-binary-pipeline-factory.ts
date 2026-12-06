import type { ShaderBinaryPipeline } from '../../asset/asset-manager/shader-delivery-activation';
import type { BinaryPipelineFactory } from '../../asset/asset-manager/shader-delivery-pipeline-pool';

/** @engineInternal Explicit native bridge contract for the initial compute
 * extension. Must be bound to the renderer's actual Vulkan device, validate
 * device limits and retire after all recorded/submitted uses complete.
 * No global JSB autodiscovery or source fallback.
 */
export interface VulkanComputeBridge<Resource extends object> {
    createComputePipeline (request: VulkanComputeRequest): Resource;
    retireComputePipeline (resource: Resource): void;
}

export interface VulkanComputeRequest {
    readonly binding: number;
    readonly minBytes: number;
    readonly workgroup: readonly [number, number, number];
    readonly words: Uint32Array;
}

function check(condition: unknown, message: string): asserts condition {
    if (!condition) throw new Error(message);
}
function object(value: unknown): Record<string, unknown> {
    check(value !== null && typeof value === 'object' && !Array.isArray(value), 'Invalid compute pipeline metadata');
    return value as Record<string, unknown>;
}
function exact(value: unknown, keys: string[]): Record<string, unknown> {
    const o = object(value);
    check(Object.keys(o).length === keys.length && keys.every(k => Object.prototype.hasOwnProperty.call(o,k)),
        'Unsupported compute metadata fields');
    return o;
}
function int(value: unknown, min: number, max: number): number {
    check(typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max, 'Invalid compute metadata integer');
    return value;
}
function single(value: unknown): unknown {
    check(Array.isArray(value) && value.length === 1, 'Exactly one storage binding is supported');
    return value[0];
}
function equal(a: unknown,b: unknown,depth=0): boolean {
    if(a===b)return true;
    if(depth>12||!a||!b||typeof a!=='object'||typeof b!=='object')return false;
    if(Array.isArray(a)||Array.isArray(b))
        return Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((v,i)=>equal(v,b[i],depth+1));
    const x=object(a),y=object(b),keys=Object.keys(x);
    return keys.length===Object.keys(y).length&&keys.every(k=>Object.prototype.hasOwnProperty.call(y,k)&&equal(x[k],y[k],depth+1));
}
const SHA=/^[0-9a-f]{64}$/;

/** Limited, explicit projection of a verified pipeline into the native ABI.
 * The input comes from the coordinator's authenticated binary resolver.
 * Native creation is still authoritative; this is not a SPIR-V validator.
 */
export function projectVulkanCompute(input: ShaderBinaryPipeline): VulkanComputeRequest {
    check(input.target==='linux-vulkan','Unsupported binary pipeline target');
    const descriptor=exact(input.descriptor,['kind','stages','bindings']);
    check(descriptor.kind==='compute','Only Vulkan compute pipelines are supported');
    const stageMeta=exact(exact(descriptor.stages,['compute']).compute,['sourceKey','entryPoint']);
    check(typeof stageMeta.sourceKey==='string'&&SHA.test(stageMeta.sourceKey)&&typeof stageMeta.entryPoint==='string'&&
        /^[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(stageMeta.entryPoint),'Invalid compute source stage identity');
    const binding=exact(single(descriptor.bindings),['group','binding','kind','visibility','minBytes','bufferLayout']);
    const gfx=exact(input.gfx,['bindings','workgroupSize']);
    const projected=exact(single(gfx.bindings),['set','binding','descriptorType','count','stageFlags','resourceKind','minBytes','bufferLayout']);
    const slot=int(binding.binding,0,31), minBytes=int(binding.minBytes,4,16*1024*1024);
    check(binding.group===0&&binding.kind==='storage-buffer'&&equal(binding.visibility,['compute'])&&minBytes%4===0&&
        Array.isArray(binding.bufferLayout)&&binding.bufferLayout.length>0&&
        projected.set===0&&projected.binding===slot&&projected.descriptorType==='STORAGE_BUFFER'&&projected.count===1&&
        equal(projected.stageFlags,['COMPUTE'])&&projected.resourceKind==='storage-buffer'&&projected.minBytes===minBytes&&
        equal(binding.bufferLayout,projected.bufferLayout),'Unsupported or inconsistent compute storage layout');
    const wg=gfx.workgroupSize;
    check(Array.isArray(wg)&&wg.length===3,'Missing compute workgroup');
    const workgroup:[number,number,number]=[int(wg[0],1,1024),int(wg[1],1,1024),int(wg[2],1,1024)];
    check(workgroup[0]*workgroup[1]*workgroup[2]<=1024,'Compute workgroup outside portable contract');
    check(input.stages.length===1,'Expected one binary compute stage');
    const stage=input.stages[0], bytes=stage.bytes;
    check(stage.role==='compute'&&stage.entryPoint==='main'&&SHA.test(stage.artifactSha256)&&
        bytes instanceof Uint8Array&&bytes.length>=20&&bytes.length<=16*1024*1024&&bytes.length%4===0,'Invalid binary compute stage');
    const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    const version=view.getUint32(4,true);
    check(view.getUint32(0,true)===0x07230203&&version>=0x00010000&&version<=0x00010300&&
        (version&0xFF0000FF)===0&&view.getUint32(12,true)>0&&view.getUint32(16,true)===0,'Invalid Vulkan 1.1 SPIR-V header');
    const words=new Uint32Array(bytes.length/4);
    for(let i=0;i<words.length;i++)words[i]=view.getUint32(i*4,true);
    return {binding:slot,minBytes,workgroup,words};
}

/** @engineInternal Factory for ShaderPipelinePool, requires a real bridge
 * injected by the native renderer. Unsupported targets fail before native IO.
 */
export class VulkanBinaryComputeFactory<Resource extends object> implements BinaryPipelineFactory<Resource> {
    constructor(private readonly bridge: VulkanComputeBridge<Resource>) {}
    create(input: ShaderBinaryPipeline): Resource {
        return this.bridge.createComputePipeline(projectVulkanCompute(input));
    }
    retire(resource: Resource): void { this.bridge.retireComputePipeline(resource); }
}
