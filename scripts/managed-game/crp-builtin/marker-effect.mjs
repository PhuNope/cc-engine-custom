import { gfx, globalDescriptorSetLayout } from './layout-tools.mjs';
import { cameraDescriptors, surfaceShader, uniformBlock } from './opaque-effect.mjs';

// Both strips ignore depth. Only command order decides which color survives
// where a strip crosses the opaque object's front face.
export function markerEffect() {
    const name = 'probe/opaque-markers';
    const shaders = [], passes = [];
    for (const [id, offset, color] of [
        ['amber', '0.75', '255.0, 174.0, 50.0'],
        ['violet', '-0.75', '177.0, 119.0, 255.0'],
    ]) {
        const program = name + '|' + id;
        const glsl3 = {
            vert: `precision highp float;
layout(location = 0) in vec2 a_position;
${uniformBlock(globalDescriptorSetLayout.layouts.CCCamera)}
void main() {
    vec2 position = a_position * vec2(10.0, 0.48) + vec2(0.0, ${offset});
    gl_Position = cc_matViewProj * vec4(position, 0.0, 1.0);
}`,
            frag: `precision highp float;
layout(location = 0) out vec4 fragColor;
void main() { fragColor = vec4(${color}, 255.0) / 255.0; }`,
        };
        const attributes = [{ name: 'a_position', location: 0, format: gfx.Format.RG32F,
            stream: 0, isNormalized: false, isInstanced: false, defines: [] }];
        shaders.push(surfaceShader(program, glsl3, attributes, cameraDescriptors()));
        passes.push({ program, phase: 'default', depthStencilState: { depthTest: false, depthWrite: false },
            rasterizerState: { cullMode: gfx.CullMode.NONE }, blendState: { targets: [{ blend: false }] } });
    }
    return { name, uuid: '5b00a25f-d2f5-49bd-b168-3a01ef2a7843', techniques: [{ passes }], shaders };
}
