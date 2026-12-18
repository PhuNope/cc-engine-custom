import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stageCrpCameraProbe } from './stage.mjs';

test('isolated CRP packaging excludes Legacy renderer and preserves the Camera fixture', async t => {
    const root = await mkdtemp(join(tmpdir(), 'crp-probe-stage-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    await stageCrpCameraProbe(root, async ({ out, features, moduleFormat }) => {
        assert.deepEqual(features, ['base', '2d', 'ui', 'custom-pipeline', 'gfx-webgl2']);
        assert.equal(moduleFormat, 'esm');
        await writeFile(join(out, 'cc.js'), '// compiler seam only');
        return { exports: { cc: 'cc.js' } };
    });
    assert.deepEqual((await readdir(root)).sort(), ['effect-settings.bin', 'engine', 'index.html', 'probe.mjs', 'scene.json']);
    assert.deepEqual(await readFile(join(root, 'scene.json')),
        await readFile(new URL('../fixtures/camera.scene.json', import.meta.url)));
    const layout = await readFile(join(root, 'effect-settings.bin'));
    assert.equal(layout.readDoubleLE(0), 2, 'one RenderStage and one RenderPhase');
    assert.equal(layout.readDoubleLE(8), 1, 'one stage to phase edge');
    await assert.rejects(stageCrpCameraProbe(root, () => assert.fail('existing output must not compile')), /empty/);
});
