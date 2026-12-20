// Deliberately limited to the LDR WebGL2 variants of the two Engine-owned Effects.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import yaml from '../../shader-precompile/effect-yaml.cjs';
import scanner from '../../shader-precompile/effect-source.cjs';
import { gfx, UpdateFrequency } from './layout-tools.mjs';

export function descriptors() {
    return Array.from({ length: UpdateFrequency.COUNT }, (_, rate) => ({
        rate, blocks: [], samplerTextures: [], samplers: [], textures: [], buffers: [], images: [], subpassInputs: [],
    }));
}

function expand(entry, units, edges) {
    const emitted = new Set();
    function include(id) {
        if (emitted.has(id)) return '';
        emitted.add(id);
        const source = units.get(id);
        assert.ok(source, 'Missing Builtin shader source ' + id);
        return source.replace(/\\\r?\n/g, '').replace(/^[ \t]*#include\s+<([^>]+)>[ \t]*\r?$/gm, (_, name) => {
            const edge = edges.find(e => e.from === id && e.include === name);
            assert.ok(edge, 'Unresolved Builtin include ' + name);
            return include(edge.to);
        });
    }
    const glsl = include(entry).replace(/#pragma define-meta[^\n]*/g, '')
        .replace(/#pragma define /g, '#define ').replace(/#pragma format\([^)]*\)/g, '');
    assert.doesNotMatch(glsl, /#include/);
    assert.match(glsl, /void main\s*\(/);
    return glsl;
}

function reflect(source, stageFlags, set) {
    const declarations = source.replace(/\/\/[^\n]*/g, '');
    const rates = new Set(Array.from(declarations.matchAll(/#pragma rate (\w+) pass\b/g), m => m[1]));
    function add(list, binding) {
        assert.ok(rates.delete(binding.name), 'Expected per-pass binding ' + binding.name);
        const other = list.find(d => d.name === binding.name);
        if (other) {
            const { binding: index, stageFlags: previous, ...schema } = other;
            assert.deepEqual(schema, binding, 'Conflicting declarations of ' + binding.name);
            other.stageFlags |= stageFlags;
        } else {
            list.push({ ...binding, binding: list.length, stageFlags });
        }
    }
    for (const [, name, type, member] of declarations.matchAll(/uniform\s+(\w+)\s*\{\s*(vec4|float)\s+(\w+);\s*\};/g)) {
        add(set.blocks, { name, members: [{ name: member, type: type === 'vec4' ? gfx.Type.FLOAT4 : gfx.Type.FLOAT, count: 1 }] });
    }
    for (const [, name] of declarations.matchAll(/uniform sampler2D (\w+);/g)) {
        add(set.samplerTextures, { name, type: gfx.Type.SAMPLER2D, sampleType: gfx.SampleType.FLOAT, count: 1 });
    }
    assert.equal((declarations.match(/\buniform\b/g) ?? []).length, (declarations.match(/#pragma rate /g) ?? []).length,
        'Unexpected uniform declaration');
    assert.equal(rates.size, 0, 'Unsupported per-pass uniform');
    return source.replace(/#pragma rate \w+ pass/g, '').replace(/uniform (\w+)\s*\{/g, 'layout(std140) uniform $1 {');
}

function compileShader(name, vertex, fragment) {
    const sets = descriptors();
    const pass = sets[UpdateFrequency.PER_PASS];
    const glsl3 = {
        vert: reflect(vertex, gfx.ShaderStageFlagBit.VERTEX, pass),
        frag: reflect(fragment, gfx.ShaderStageFlagBit.FRAGMENT, pass),
    };
    assert.equal(pass.blocks.length, 1);
    assert.equal(pass.samplerTextures.length, 1);
    pass.samplerTextures[0].binding = 1;
    const attributes = ['a_position', 'a_texCoord'].map(attr => {
        const match = vertex.match(new RegExp('layout\\(location = (\\d+)\\) in vec([23]) ' + attr + ';'));
        assert.ok(match, 'Missing fullscreen attribute ' + attr);
        return { name: attr, location: Number(match[1]), format: match[2] === '3' ? gfx.Format.RGB32F : gfx.Format.RG32F,
            stream: 0, isNormalized: false, isInstanced: false, defines: [] };
    });
    // GLSL ES rejects undeclared symbols in #if. Pin the fullscreen LDR
    // specialization instead of exposing unreflected surface variants.
    const statistics = Object.fromEntries(['USE_INSTANCING', 'CC_USE_SKINNING', 'CC_USE_BAKED_ANIMATION',
        'CC_USE_LIGHTMAP', 'CC_USE_REFLECTION_PROBE', 'CC_RECEIVE_SHADOW', 'CC_USE_LIGHT_PROBE',
        'CC_USE_MORPH', 'CC_USE_HDR', 'CC_USE_FLOAT_OUTPUT'].map(key => [key, 0]));
    const hash = createHash('sha256').update(JSON.stringify(glsl3)).digest().readUInt32LE();
    const empty = () => ({ blocks: [], buffers: [], samplerTextures: [], images: [] });
    // Pass.resetUBOs reads the top-level arrays as material resources only.
    const { rate, ...resources } = sets[UpdateFrequency.PER_BATCH];
    return { name, hash, glsl3, attributes, defines: [], descriptors: sets, ...resources,
        builtins: { globals: empty(), locals: empty(), statistics } };
}

function passState({ depthStencilState, rasterizerState, blendState, ...unknown }) {
    assert.deepEqual(unknown, {});
    assert.deepEqual(depthStencilState, { depthTest: false, depthWrite: false });
    assert.deepEqual(rasterizerState, { cullMode: 'none' });
    const state = { depthStencilState, rasterizerState: { cullMode: gfx.CullMode.NONE } };
    if (blendState) {
        assert.deepEqual(blendState, { targets: [{ blend: true, blendSrc: 'src_alpha', blendDst: 'one_minus_src_alpha',
            blendSrcAlpha: 'src_alpha', blendDstAlpha: 'one_minus_src_alpha' }] });
        const { SRC_ALPHA, ONE_MINUS_SRC_ALPHA } = gfx.BlendFactor;
        state.blendState = { targets: [{ blend: true, blendSrc: SRC_ALPHA, blendDst: ONE_MINUS_SRC_ALPHA,
            blendSrcAlpha: SRC_ALPHA, blendDstAlpha: ONE_MINUS_SRC_ALPHA }] };
    }
    return state;
}

export function compileEffects({ effects, chunks, edges, sources }) {
    const units = new Map(chunks.map(({ path }) => [path, sources.get(path).toString('utf8')]));
    const compiled = effects.map(({ path, uuid }) => {
        const name = path.slice('editor/assets/effects/'.length, -'.effect'.length);
        const { metadata, programs } = scanner.extractEffectSource(sources.get(path), { allowRelative: true, spliceContinuations: true });
        const { techniques } = structuredClone(yaml.parseEffectMetadata(metadata.source));
        assert.equal(techniques.length, 1);
        for (const p of programs) units.set(path + '#' + p.id, p.source);
        const stage = id => expand(path + '#' + id, units, edges);
        const shaders = [];
        const passes = techniques[0].passes.map(({ vert, frag, pass, ...state }) => {
            const program = name + '|' + vert + '|' + frag;
            shaders.push(compileShader(program, stage(vert), stage(frag)));
            return { program, pass, ...passState(state) };
        });
        return { name, uuid, techniques: [{ passes }], shaders };
    });
    assert.deepEqual(compiled.map(e => [e.name, e.techniques[0].passes.map(p => p.pass)]), [
        ['pipeline/copy-pass', ['copy-pass']],
        ['pipeline/post-process/tone-mapping', ['cc-tone-mapping', 'cc-tone-mapping']],
    ], 'Unexpected Builtin pass sequence');
    return compiled;
}
