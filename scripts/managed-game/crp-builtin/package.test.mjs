import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const engine = fileURLToPath(new URL('../../..', import.meta.url));
const implementation = () => import('./package.mjs');
test('Builtin staging resolves the real config, script IDs, effects and chunks and builds a matched layout', async t => {
    const { collectBuiltin, stageBuiltinProbe } = await implementation();
    const output = await mkdtemp(join(tmpdir(), 'crp-builtin-test-'));
    t.after(() => rm(output, { recursive: true, force: true }));
    const assets = await collectBuiltin(engine);
    assert.deepEqual(assets.scripts.map(s => s.path.split('/').at(-1)).sort(),
        ['builtin-pipeline-settings.ts', 'builtin-pipeline-types.ts', 'builtin-pipeline.ts']);
    assert.deepEqual(assets.scripts.filter(s => s.classNames.length).flatMap(s => s.classNames).sort(),
        ['BuiltinPipelineSettings']);
    assert.deepEqual(assets.effects.map(e => e.path.split('/').at(-1)), ['copy-pass.effect', 'tone-mapping.effect']);
    assert.ok(assets.edges.some(e => e.include === 'ubo' && e.kind === 'program'));
    assert.ok(assets.chunks.some(e => e.path.endsWith('/post-process/chunks/vs1.chunk')));
    assert.ok(assets.chunks.some(e => e.path.endsWith('/common/color/tone-mapping.chunk')));
    const manifest = await stageBuiltinProbe(output, { engine, compile: async (opts) => {
        assert.ok(opts.features.includes('custom-pipeline'));
        assert.ok(opts.features.includes('3d'));
        assert.ok(!opts.features.includes('legacy-pipeline'));
        await writeFile(join(opts.out, 'cc.js'), '// compile seam');
        return { exports: { cc: 'cc.js' } };
    }});
    assert.deepEqual(JSON.parse(await readFile(join(output, 'manifest.json'))), manifest);
    assert.equal(manifest.schemaVersion, 4);
    const { markers } = JSON.parse(await readFile(join(output, 'assets.json')));
    assert.equal(manifest.markerEffect, 'probe/opaque-markers');
    assert.deepEqual(markers, { effectName: manifest.markerEffect, beforeOpaque: 0, afterOpaque: 1 });
    assert.equal(manifest.readiness.matchingCompiledLayout, true);
    assert.equal(manifest.readiness.renderQualified, false);
    const staged = await readdir(output);
    assert.ok(staged.includes('serve.mjs') && staged.includes('effect-settings.bin'));
    const files = [['effects.json', manifest.effectsSha256], ['effect-settings.bin', manifest.layoutSha256],
        ['scene.json', manifest.sceneSha256], ['assets.json', manifest.assetsSha256]];
    for (const [file, digest] of files) {
        assert.equal(createHash('sha256').update(await readFile(join(output, file))).digest('hex'), digest);
    }
    for (const row of [...manifest.effects, ...manifest.chunks]) {
        const bytes = await readFile(join(output, 'source', row.path));
        assert.equal(createHash('sha256').update(bytes).digest('hex'), row.sha256);
    }
    const bundle = await readFile(join(output, 'builtin.mjs'), 'utf8');
    assert.match(bundle, /import \* as cc from '\.\/engine\/cc\.js'/);
    assert.match(bundle, /_RF\.push/);
});
test('missing config dependencies and missing shader includes fail closed', async () => {
    const { collectBuiltin } = await implementation();
    const read = async (path, ...args) => {
        const bytes = await readFile(path, ...args);
        if (path.endsWith('cc.config.json')) {
            const config = JSON.parse(bytes);
            config.features['custom-pipeline'].dependentAssets = ['00000000-0000-0000-0000-000000000000'];
            return JSON.stringify(config);
        }
        return bytes;
    };
    await assert.rejects(collectBuiltin(engine, read), /Unresolved Builtin UUID.*00000000/);
    await assert.rejects(collectBuiltin(engine, async (path, ...args) => {
        const bytes = await readFile(path, ...args);
        return path.endsWith('tone-mapping.effect')
            ? Buffer.from(bytes.toString().replace('common/color/gamma', 'common/color/no-such-chunk')) : bytes;
    }), /Missing Builtin chunk common\/color\/no-such-chunk/);
});

test('relative and continued directives are supported only for trusted Builtin sources', async () => {
    const { default: { scanIncludes } } = await import('../../shader-precompile/shader-sources.cjs');
    const options = { allowRelative: true, spliceContinuations: true };
    assert.throws(() => scanIncludes('#include <./chunks/vs1>'), /Invalid shader/);
    const continued = '#include ' + String.fromCharCode(92, 10) + '<./chunks/vs1>';
    assert.throws(() => scanIncludes(continued), /line continuation/);
    assert.deepEqual(scanIncludes(continued, options), ['./chunks/vs1']);
    assert.throws(() => scanIncludes('#include <../escape>', options), /Invalid shader/);
});

test('LDR shaders have per-pass resources, stable graph bytes and no material UBOs', async () => {
    const { collectBuiltin } = await implementation();
    const { compileEffects } = await import('./effects.mjs');
    const { compileLayout } = await import('./layout.mjs');
    const { graph, UpdateFrequency } = await import('./layout-tools.mjs');
    const effects = compileEffects(await collectBuiltin(engine));
    const { opaqueEffect } = await import('./opaque-effect.mjs');
    const { markerEffect } = await import('./marker-effect.mjs');
    const inputs = [...effects, opaqueEffect(), markerEffect()];
    const bytes = compileLayout(inputs);
    assert.deepEqual(compileLayout(inputs), bytes);
    const layout = new graph.LayoutGraphData();
    graph.loadLayoutGraphData(new graph.BinaryInputArchive(Uint8Array.from(bytes).buffer), layout);
    assert.equal(layout.nv(), 6);
    const shaders = effects.flatMap(effect => effect.shaders);
    assert.equal(shaders.length, 3);
    for (const [i, shader] of shaders.entries()) {
        const set = shader.descriptors[UpdateFrequency.PER_PASS];
        assert.deepEqual(shader.blocks, []);
        assert.deepEqual(shader.samplerTextures, []);
        assert.equal(set.blocks[0].members[0].name, i ? 'g_platform' : 'flip');
        assert.equal(set.samplerTextures[0].name, i ? 'inputTexture' : 'outputResultMap');
        assert.doesNotMatch(shader.glsl3.vert + shader.glsl3.frag, /#include|#pragma rate/);
        assert.deepEqual(shader.attributes.map(a => a.location), [0, 2]);
    }
    for (const constant of ['cc_matViewProj', 'cc_cameraPos', 'flip', 'g_platform']) assert.ok(layout.constantIndex.has(constant));
    shaders[0].descriptors[UpdateFrequency.PER_PASS].blocks[0].binding = 99;
    assert.throws(() => compileLayout(inputs), /strictly equal/);
});

test('unsupported Builtin shader or pass metadata cannot be silently dropped', async () => {
    const { collectBuiltin } = await implementation();
    const { compileEffects } = await import('./effects.mjs');
    const inventory = await collectBuiltin(engine);
    const path = inventory.effects[0].path;
    const source = inventory.sources.get(path).toString();
    for (const [from, to, message] of [
        ['float flip;', 'float flip; float extra;', /Unsupported per-pass/],
        ['vert: copy-pass-vs', 'vert: missing-vs', /Missing Builtin shader source/],
        ['pass: copy-pass', 'pass: wrong-pass', /Unexpected Builtin pass sequence/],
    ]) {
        inventory.sources.set(path, Buffer.from(source.replace(from, to)));
        assert.throws(() => compileEffects(inventory), message);
    }
});

test('opaque scene preserves the Camera and resolves an indexed mesh with a rear depth control', async () => {
    const { stageOpaqueScene } = await import('./opaque-scene.mjs');
    const { opaqueEffect } = await import('./opaque-effect.mjs');
    const camera = JSON.parse(await readFile(new URL('../fixtures/camera.scene.json', import.meta.url)));
    const fixture = JSON.parse(await readFile(new URL('./opaque.json', import.meta.url)));
    const effect = opaqueEffect();
    const { scene, assets } = stageOpaqueScene(camera, fixture, effect);
    assert.equal(scene.length, camera.length + 2);
    const node = scene.at(-2), renderer = scene.at(-1);
    assert.equal(scene[renderer.node.__id__], node);
    assert.equal(scene[node._components[0].__id__], renderer);
    assert.equal(scene[node._parent.__id__]._children.at(-1).__id__, renderer.node.__id__);
    assert.equal(renderer._mesh.__uuid__, assets.mesh.uuid);
    assert.equal(renderer._materials[0].__uuid__, assets.material.uuid);
    assert.equal(assets.material.effectName, effect.name);
    assert.equal(renderer._enabled, false);
    const { positions, colors, indices } = assets.mesh.geometry;
    assert.equal(indices.length, 17 * 3);
    assert.ok(indices.every(i => i * 3 < positions.length && i * 4 < colors.length));
    assert.ok(indices.slice(-3).every(i => positions[i * 3 + 2] < 0));
    assert.equal(camera[1]._children.length, 2);
    const bad = structuredClone(fixture);
    bad.mesh.faces[0][0][0] = 999;
    assert.throws(() => stageOpaqueScene(camera, bad, effect), /Invalid vertex/);
    fixture.mesh.uuid = 'missing';
    assert.throws(() => stageOpaqueScene(camera, fixture, effect), assert.AssertionError);
});

test('opaque pass uses Engine Camera and local transforms, depth writes and no blending', async () => {
    const { opaqueEffect } = await import('./opaque-effect.mjs');
    const { gfx, UpdateFrequency } = await import('./layout-tools.mjs');
    const effect = opaqueEffect();
    const pass = effect.techniques[0].passes[0];
    const shader = effect.shaders[0];
    assert.equal(pass.program, shader.name);
    assert.equal(pass.phase, 'default');
    assert.equal(pass.blendState.targets[0].blend, false);
    assert.deepEqual(pass.depthStencilState, { depthTest: true, depthWrite: true, depthFunc: gfx.ComparisonFunc.LESS });
    assert.ok(shader.descriptors[UpdateFrequency.PER_PASS].blocks.some(b => b.name === 'CCCamera'));
    assert.equal(shader.descriptors[UpdateFrequency.PER_INSTANCE].blocks[0].name, 'CCLocal');
    assert.deepEqual(shader.attributes.map(a => a.name), ['a_position', 'a_color']);
});

test('pixel checks reject a stale foreground, a missing draw, and a leaked background', async () => {
    const { checkStep, steps } = await import('./opaque-runtime.mjs');
    const left = [54, 226, 182, 255], background = [22, 39, 61, 255];
    const valid = { left, right: background, background, draws: 1, triangles: 17 };
    checkStep(steps[2], valid);
    assert.throws(() => checkStep(steps[3], valid), /left pixel/);
    assert.throws(() => checkStep(steps[2], { ...valid, draws: 0 }), /draw count/);
    assert.throws(() => checkStep(steps[2], { ...valid, background: left }), /background pixel/);
    assert.throws(() => checkStep(steps[4], { ...valid, draws: 0, triangles: 0 }), /left pixel/);
});

test('marker passes use distinct Camera shaders with depth and blending disabled', async () => {
    const { markerEffect } = await import('./marker-effect.mjs');
    const { UpdateFrequency } = await import('./layout-tools.mjs');
    const effect = markerEffect();
    const passes = effect.techniques[0].passes;
    assert.deepEqual(passes.map(pass => pass.program), ['probe/opaque-markers|amber', 'probe/opaque-markers|violet']);
    for (const [index, pass] of passes.entries()) {
        const shader = effect.shaders[index];
        assert.equal(pass.program, shader.name);
        assert.equal(pass.phase, 'default');
        assert.deepEqual(pass.depthStencilState, { depthTest: false, depthWrite: false });
        assert.equal(pass.blendState.targets[0].blend, false);
        assert.ok(shader.descriptors[UpdateFrequency.PER_PASS].blocks.some(b => b.name === 'CCCamera'));
        assert.deepEqual(shader.descriptors[UpdateFrequency.PER_INSTANCE].blocks, []);
    }
});

test('marker checks distinguish reversed passes, missing strips and stale registration', async () => {
    const { checkStep, steps } = await import('./opaque-runtime.mjs');
    const background = [22, 39, 61, 255], center = [54, 226, 182, 255];
    const outerUpper = [255, 174, 50, 255], outerLower = [177, 119, 255, 255];
    const normal = { left: background, right: background, background, center, outerUpper, outerLower,
        upper: center, lower: outerLower, draws: 3, triangles: 21 };
    const reversed = { ...normal, upper: outerUpper, lower: center };
    checkStep(steps[5], normal);
    checkStep(steps[6], reversed);
    assert.throws(() => checkStep(steps[5], reversed), /upper pixel/);
    assert.throws(() => checkStep(steps[6], normal), /upper pixel/);
    assert.throws(() => checkStep(steps[5], { ...normal, outerUpper: background }), /outerUpper pixel/);
    assert.throws(() => checkStep(steps[7], normal), /draw count/);
    assert.throws(() => checkStep(steps[7], { ...normal, lower: center, draws: 1, triangles: 17 }), /outerUpper pixel/);
});

test('managed Camera ships the two Builtin Effects and matching layout without probe programs', async t => {
    const { stageCameraPipeline } = await import('./managed-package.mjs');
    const output = await mkdtemp(join(tmpdir(), 'managed-builtin-'));
    t.after(() => rm(output, { recursive: true, force: true }));
    await stageCameraPipeline(output);
    const files = await readdir(output);
    assert.deepEqual(files.sort(), ['builtin-meta.json', 'builtin-runtime.mjs', 'builtin.mjs',
        'camera-pipeline.mjs', 'effect-settings.bin', 'effects.json']);
    const read = path => readFile(join(output, path));
    const meta = JSON.parse(await read('builtin-meta.json'));
    assert.equal(meta.version, 1);
    assert.equal(meta.effectsSha256, createHash('sha256').update(await read('effects.json')).digest('hex'));
    assert.equal(meta.layoutSha256, createHash('sha256').update(await read('effect-settings.bin')).digest('hex'));
    const effects = JSON.parse(await read('effects.json'));
    assert.equal(effects.length, 2);
    assert.ok(effects.every(effect => !effect.name.startsWith('probe/')));
    assert.match(await read('builtin.mjs').then(String), /export const \{ addBuiltinOpaquePass \}/);
});
