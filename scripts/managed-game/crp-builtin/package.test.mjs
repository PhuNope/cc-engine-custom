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
        assert.ok(!opts.features.includes('legacy-pipeline'));
        await writeFile(join(opts.out, 'cc.js'), '// compile seam');
        return { exports: { cc: 'cc.js' } };
    }});
    assert.deepEqual(JSON.parse(await readFile(join(output, 'manifest.json'))), manifest);
    assert.equal(manifest.readiness.matchingCompiledLayout, true);
    assert.equal(manifest.readiness.renderQualified, false);
    const staged = await readdir(output);
    assert.ok(staged.includes('serve.mjs') && staged.includes('effect-settings.bin'));
    for (const [file, digest] of [['effects.json', manifest.effectsSha256], ['effect-settings.bin', manifest.layoutSha256]]) {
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
    const bytes = compileLayout(effects);
    assert.deepEqual(compileLayout(effects), bytes);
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
    assert.throws(() => compileLayout(effects), /strictly equal/);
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
