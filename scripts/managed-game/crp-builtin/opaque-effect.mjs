import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { descriptors } from './effects.mjs';
import { gfx, globalDescriptorSetLayout, localDescriptorSetLayout, UpdateFrequency } from './layout-tools.mjs';

// Declare the complete Engine blocks so std140 offsets match Cocos uploads.
export function uniformBlock({ name, members }) {
    const types = new Map([[gfx.Type.MAT4, 'mat4'], [gfx.Type.FLOAT4, 'vec4']]);
    const fields = members.map(member => {
        assert.ok(types.has(member.type) && member.count === 1, 'Unsupported member ' + member.name);
        return '    ' + types.get(member.type) + ' ' + member.name + ';';
    });
    return ['layout(std140) uniform ' + name + ' {', ...fields, '};'].join('\n');
}

export function cameraDescriptors() {
    const sets = descriptors();
    const pass = sets[UpdateFrequency.PER_PASS];
    for (const layout of Object.values(globalDescriptorSetLayout.layouts)) {
        const { name, binding, members, type, count } = layout;
        const { stageFlags } = globalDescriptorSetLayout.bindings[binding];
        if (members) pass.blocks.push({ name, binding, stageFlags, members });
        else pass.samplerTextures.push({ name, binding, stageFlags, type, count, sampleType: gfx.SampleType.FLOAT });
    }
    return sets;
}

export function opaqueDescriptors() {
    const sets = cameraDescriptors();
    const { binding, name, members } = localDescriptorSetLayout.layouts.CCLocal;
    const { stageFlags } = localDescriptorSetLayout.bindings[binding];
    sets[UpdateFrequency.PER_INSTANCE].blocks.push({ name, binding, members, stageFlags });
    return sets;
}

export function opaqueEffect(name = 'probe/opaque-vertex-color') {
    const managed = name === 'managed/opaque-vertex-color';
    const program = name + '|vs|fs';
    const glsl3 = {
        vert: `precision highp float;
layout(location = 0) in vec3 a_position;
layout(location = 1) in vec4 a_color;
${uniformBlock(globalDescriptorSetLayout.layouts.CCCamera)}
${uniformBlock(localDescriptorSetLayout.layouts.CCLocal)}
out vec4 v_color;
void main() {
    gl_Position = cc_matViewProj * cc_matWorld * vec4(a_position, 1.0);
    v_color = a_color;
}`,
        frag: `precision highp float;
in vec4 v_color;
layout(location = 0) out vec4 fragColor;
${managed ? 'layout(std140) uniform ManagedTint { vec4 meshTint; };' : ''}
void main() { fragColor = v_color${managed ? ' * meshTint' : ''}; }`,
    };
    const attributes = [['a_position', gfx.Format.RGB32F], ['a_color', gfx.Format.RGBA32F]]
        .map(([name, format], location) => ({ name, location, format, stream: 0, isNormalized: false, isInstanced: false, defines: [] }));
    const sets = opaqueDescriptors();
    if (managed) {
        sets[UpdateFrequency.PER_BATCH].blocks.push({
            name: 'ManagedTint', binding: 0, stageFlags: gfx.ShaderStageFlagBit.FRAGMENT,
            members: [{ name: 'meshTint', type: gfx.Type.FLOAT4, count: 1 }],
        });
    }
    const shader = surfaceShader(program, glsl3, attributes, sets);
    const pass = { program, phase: 'default', depthStencilState: { depthTest: true, depthWrite: true, depthFunc: gfx.ComparisonFunc.LESS },
        rasterizerState: { cullMode: gfx.CullMode.NONE }, blendState: { targets: [{ blend: false }] } };
    return { name, uuid: 'd82623c1-92e1-45d3-a252-f78b5af4dc08', techniques: [{ passes: [pass] }], shaders: [shader] };
}

export function surfaceShader(program, glsl3, attributes, sets) {
    const { rate, ...resources } = sets[UpdateFrequency.PER_BATCH];
    const empty = () => ({ blocks: [], buffers: [], samplerTextures: [], images: [] });
    return { name: program, hash: createHash('sha256').update(JSON.stringify(glsl3)).digest().readUInt32LE(),
        glsl3, attributes, defines: [], descriptors: sets, ...resources,
        builtins: { globals: empty(), locals: empty(), statistics: {} } };
}
