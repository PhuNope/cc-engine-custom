// Verify the Rust receipt on the untouched game before running the developer page.
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { verifySharedBoot } from './shared-boot.mjs';
import { frustumFiles } from './crp-builtin/serve-frustum.mjs';
import { checkWheel } from './crp-builtin/check-wheel.mjs';
import { checkLayoutImport } from './crp-builtin/check-layout-import.mjs';
import { inspect } from './crp-probe/inspect.mjs';

assert.equal(process.argv.length, 5);
const [, , assetsPath, receiptSha256, sceneSha256] = process.argv;
const camera = { assetsPath, receiptSha256, sceneSha256, genericCamera: true };
process.env.COCOS_MANAGED_GAME_CHROME = process.env.COCOS_TEST_CHROME;
await verifySharedBoot(camera);

const files = await frustumFiles(pathToFileURL(assetsPath + sep), true);
const profile = await mkdtemp(join(tmpdir(), 'frustum-camera-'));
try {
    const result = await inspect(files, join(profile, 'poses'), 'globalThis.frustumCheck ?? null');
    assert.equal(result.phase, 'verified', result.error);
    const blue = [54, 113, 182], jade = [54, 226, 182], clear = [14, 26, 46];
    const all = ['Center', 'Left', 'Right'], pair = ['Center', 'Left'];
    const expected = [
        ['fit', all, blue, jade, blue],
        ['wide', all, blue, jade, blue],
        ['sides', all, blue, jade, blue],
        ['center', ['Center'], clear, jade, clear],
        ['reset', all, blue, jade, blue],
        ['origin', all, blue, jade, blue],
        ['clip', all, blue, jade, blue, clear],
        ['pair', ['Center', 'Right'], jade, blue, clear],
        ['right', ['Right'], blue, clear, clear],
        ['away', [], clear, clear, clear],
        ['left', ['Left'], clear, clear, blue],
        ['return', all, blue, jade, blue],
        ['home', all, blue, jade, blue, clear],
        ['edge', all, blue, jade, clear, blue],
        ['outside', pair, blue, jade, clear, clear],
        ['behind', pair, blue, jade, clear, clear],
        ['far', pair, blue, jade, clear, clear],
        ['empty', [], clear, clear, clear, clear],
        ['back', all, blue, jade, blue, clear],
    ];
    assert.equal(result.frames.length, expected.length);
    for (const [i, sample] of result.frames.entries()) {
        const [mode, owners, ...pixels] = expected[i];
        assert.equal(sample.mode, mode);
        assert.ok(Number.isInteger(sample.frame) && (!i || sample.frame > result.frames[i - 1].frame));
        assert.deepEqual(sample.submitted, owners);
        assert.equal(sample.draws, owners.length);
        assert.equal(sample.triangles, 17 * owners.length);
        assert.deepEqual(sample.pixels, pixels);
    }
    // A 7.2-unit horizontal section occupies 7.2 / (2 * orthoHeight)
    // of the drawing buffer height, independent of the viewport aspect.
    const [fit, wide, sides, center, reset] = result.frames.slice(0, 5).map(f => f.zoom);
    for (const { span, height, bufferHeight } of [fit, wide, sides, center, reset]) {
        assert.ok(Number.isInteger(span) && span > 0);
        assert.ok(Math.abs(span - 3.6 * bufferHeight / height) <= 2);
    }
    assert.ok(Math.abs(wide.height / fit.height - 1.5) < 1e-5);
    assert.ok(wide.span < fit.span && fit.span < sides.span && sides.span < center.span);
    assert.deepEqual(reset, fit);
    const interactive = await frustumFiles(pathToFileURL(assetsPath + sep));
    const imported = await inspect(interactive, join(profile, 'layout-import'),
        'globalThis.frustumCheck ?? null', (send, initial) =>
            checkLayoutImport(send, initial, performance.now() + 60000));
    assert.equal(imported.phase, 'verified', imported.error);
    const wheel = await inspect(interactive, join(profile, 'wheel'), 'globalThis.frustumCheck ?? null', checkWheel);
    assert.equal(wheel.phase, 'verified', wheel.error);
    assert.deepEqual(wheel.draws, [
        3, 3, 1, 1, 3, 3, 3, 3, // wheel and resize
        1, 2, 3, 3, 3,          // pointer capture
        3, 3, 2, 3, 3, 3,       // high-DPI cursor anchor
        3, 1, 3,                // picking after pan, zoom and reset
    ]);
    // The number of visible neighbors depends on UI clearance and aspect.
    assert.equal(wheel.focusDraws.length, 14);
    assert.ok(wheel.focusDraws.every(n => n >= 1 && n <= 3));
    assert.deepEqual(wheel.boxes, ['Left,Center', 'Left,Center', '', 'Center,Right', '', 'Right', 'Left,Center']);
    assert.equal(wheel.boxDraws.length, 6);
    assert.equal(wheel.moveDraws.length, 11);
    assert.equal(wheel.snapDraws.length, 7);
    assert.equal(wheel.axisDraws.length, 7);
    assert.deepEqual(wheel.exportDraws, [3, 1, 3, 3, 3, 3, 3, 3, 3, 3, 3]);
    assert.equal(wheel.preferenceDraws.length, 12);
    assert.ok(wheel.preferenceDraws.every(n => n === 3));
    assert.deepEqual(wheel.framingDraws, [3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 1, 3, 3, 3, 3, 3]);
    assert.equal(wheel.previewDraws.length, 8);
    assert.ok(wheel.previewDraws.every(n => n === 3));
    assert.equal(wheel.gapDraws.length, 12);
    assert.ok(wheel.gapDraws.every(n => n === 3));
    assert.equal(wheel.distributionDraws.length, 12);
    assert.ok(wheel.distributionDraws.every(n => n === 3));
    assert.equal(wheel.alignmentDraws.length, 17);
    assert.ok(wheel.alignmentDraws.every(n => n === 3));
    assert.deepEqual(wheel.groupDraws, [3, 3, 3, 3, 3, 1, 3, 1, 2, 3, 3]);
    assert.equal(wheel.worldDraws.length, 11);
    assert.ok(wheel.worldDraws.every(n => n === 3));
    assert.equal(wheel.numericDraws.length, 9);
    assert.ok(wheel.numericDraws.every(n => n === 3));
    assert.equal(wheel.historyDraws.length, 16);
    assert.ok(wheel.historyDraws.every(n => n >= 1 && n <= 3));
    assert.equal(wheel.nudgeDraws.length, 11);
    assert.ok(wheel.nudgeDraws.every(n => n >= 1 && n <= 3));
    assert.ok(wheel.axisDraws.every(n => n >= 1 && n <= 3));
    assert.ok(wheel.snapDraws.every(n => n >= 1 && n <= 3));
    assert.ok(wheel.moveDraws.every(n => n >= 1 && n <= 3));
    assert.ok(wheel.boxDraws.every(n => n >= 1 && n <= 3));
    console.log(JSON.stringify({ frames: result.frames, wheel, imported }));
} finally {
    await rm(profile, { recursive: true, force: true });
}

const output = process.env.COCOS_FRUSTUM_DEMO_DIR;
if (output) {
    await mkdir(output);
    await cp(assetsPath, join(output, 'assets'), { recursive: true });
    for (const name of ['frustum.html', 'wheel-zoom.mjs', 'drag-pan.mjs', 'move-selection.mjs', 'move-history.mjs', 'layout-export.mjs', 'numeric-move.mjs', 'gap-preview.mjs', 'snap-guide.mjs', 'marquee.mjs', 'picking.mjs', 'focus-selection.mjs', 'frustum.mjs', 'mesh-viewer.mjs', 'trace-draws.mjs', 'serve-frustum.mjs', 'serve.mjs']) {
        await cp(new URL('./crp-builtin/' + name, import.meta.url), join(output, name));
    }
    await cp(new URL('../../LICENSE.md', import.meta.url), join(output, 'LICENSE.md'));
}
