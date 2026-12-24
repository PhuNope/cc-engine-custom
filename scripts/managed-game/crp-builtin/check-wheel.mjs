import { checkLayoutExport } from './check-layout-export.mjs';
import { checkDistribution } from './check-distribution.mjs';
import { checkAlignment } from './check-alignment.mjs';
import {
    checkNumericMove, checkWorldPosition, checkGroupCenter, checkCustomGap, checkGapPreview,
    checkPreviewFrame, checkFramePreference,
} from './check-numeric-move.mjs';
import { checkHistory } from './check-history.mjs';
import { checkNudge } from './check-nudge.mjs';
import { checkAxis } from './check-axis.mjs';
import { checkSnap } from './check-snap.mjs';
import { checkMove } from './check-move.mjs';
import { checkMarquee } from './check-marquee.mjs';
import assert from 'node:assert/strict';
import png from 'pngjs';
import { checkFocus } from './check-focus.mjs';
import { setTimeout as delay } from 'node:timers/promises';

// Exercise the interactive page with Chromium input, including a real viewport
// change. The 19 fixed poses run separately without interactive listeners.
export async function checkWheel(send, initial, deadline) {
    let last = initial.frames.at(-1);
    assert.equal(last.mode, 'fit');
    const fit = last.zoom;
    const { result } = await send('Runtime.evaluate', {
        expression: '[innerWidth / 2, innerHeight / 2]', returnByValue: true,
    });
    const [cx, cy] = result.value;
    const draws = [last.draws];
    async function next(mode, height) {
        while (performance.now() < deadline) {
            const { result } = await send('Runtime.evaluate', {
                expression: 'globalThis.frustumCheck', returnByValue: true,
            });
            const state = result.value;
            assert.ok(!state.error, state.error);
            const frame = state.frames.at(-1);
            if (state.phase === 'verified' && frame.frame > last.frame && frame.mode === mode &&
                (!height || (frame.zoom ?? frame.view)?.bufferHeight === height)) {
                last = frame;
                draws.push(frame.draws);
                return frame.zoom;
            }
            await delay(30);
        }
        throw Error('Missing frame for ' + mode + ' after ' + last.mode);
    }
    async function wheel(deltaY, x = cx, y = cy) {
        await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY });
        return next('wheel');
    }
    const step = await wheel(-120);
    assert.ok(step.span > fit.span);
    const close = await wheel(-8000);
    assert.deepEqual(last.submitted, ['Center']);
    const resize = (width, height, deviceScaleFactor = 1) => send('Emulation.setDeviceMetricsOverride',
        { width, height, deviceScaleFactor, mobile: false });
    await resize(480, 760);
    const portrait = await next('wheel', 760);
    assert.ok(Math.abs(portrait.span - 480 * 0.9) <= 2);
    assert.deepEqual(last.submitted, ['Center']);
    await wheel(180, 240, 380);
    assert.deepEqual(last.submitted, ['Center', 'Left', 'Right']);
    await send('Emulation.clearDeviceMetricsOverride', {});
    await next('wheel', fit.bufferHeight);
    const wide = await wheel(8000);
    assert.ok(Math.abs(wide.height - fit.height * 1.5) < 1e-4);
    await send('Runtime.evaluate', { expression: 'document.querySelector("[data-mode=reset]").click()' });
    assert.deepEqual(await next('reset'), fit);
    assert.ok(close.span > step.span);
    const mouse = (type, x, y, shift = false) => send('Input.dispatchMouseEvent', {
        type, x, y, modifiers: shift ? 8 : 0, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1,
    });
    const evaluate = async expression => (await send('Runtime.evaluate', {
        expression, returnByValue: true, awaitPromise: true,
    })).result.value;
    const selection = () => evaluate('document.querySelector("#selection").dataset.owner');
    const picks = [];
    async function clickAt(x, y, expected, shift = false) {
        await mouse('mousePressed', x, y, shift);
        await mouse('mouseReleased', x, y, shift);
        assert.equal(await selection(), expected);
        assert.equal(await evaluate('document.querySelector("#outline").childElementCount > 0'), !!expected);
        picks.push(expected);
    }
    await evaluate('document.querySelector("[data-mode=center]").click()');
    await next('center');
    await mouse('mousePressed', cx, cy);
    await mouse('mouseMoved', cx * 0.5, cy + 20);
    await next('drag');
    const moved = last.view;
    assert.ok(Math.abs(moved.x - 2) < 0.02 && Math.abs(moved.y - 80 / cx) < 0.02);
    assert.deepEqual(last.submitted, ['Center', 'Right']);
    await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: cx, y: cy, deltaX: 0, deltaY: 600 });
    await next('anchor');
    assert.equal(last.view.x, moved.x);
    assert.equal(last.view.y, moved.y);
    assert.ok(Math.abs(last.view.limit - 4 * Math.E) < 0.001);
    assert.deepEqual(last.submitted, ['Center', 'Left', 'Right']);
    await mouse('mouseMoved', cx * 0.75, cy + 20);
    await next('drag');
    assert.ok(Math.abs(last.view.x - (2 - Math.E)) < 0.03);
    const stopped = last.frame;
    await evaluate('window.dispatchEvent(new Event("blur"))');
    await mouse('mouseMoved', cx, cy);
    await mouse('mouseReleased', cx, cy);
    await evaluate('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))');
    assert.equal(await evaluate('globalThis.frustumCheck.frames.at(-1).frame'), stopped);
    assert.equal(await evaluate('document.querySelector("#GameCanvas").hasAttribute("data-dragging")'), false);
    await evaluate('document.querySelector("[data-mode=reset]").click()');
    assert.deepEqual(await next('reset'), fit);
    assert.equal(await selection(), '');
    // The side crystal is outside a centered close-up. It must remain
    // blue at the same physical pixel when zooming into its front facet.
    const width = 480, height = 760;
    await resize(width, height, 2);
    await next('reset', height * 2);
    const box = await evaluate('document.querySelector("#GameCanvas").getBoundingClientRect().toJSON()');
    assert.deepEqual([box.x, box.y, box.width, box.height], [0, 0, width, height]);
    const halfWidth = width / 2, halfHeight = height / 2;
    const x = Math.round(halfWidth * 1.94), y = Math.round(halfHeight - halfWidth * 0.04);
    async function checkFacet() {
        const { data } = await send('Page.captureScreenshot', { format: 'png' });
        const image = png.PNG.sync.read(Buffer.from(data, 'base64'));
        const col = Math.floor(x * image.width / (2 * halfWidth));
        const row = Math.floor(y * image.height / (2 * halfHeight));
        const offset = (row * image.width + col) * 4;
        assert.deepEqual([...image.data.subarray(offset, offset + 3)], [54, 113, 182]);
    }
    await evaluate('document.querySelector("[data-mode=sides]").click()');
    await next('sides');
    await checkFacet();
    // CDP dispatches wheel deltas in device pixels. At DPR 2 the page gets ±240.
    for (const deltaY of [-480, 480]) {
        await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY });
        await next('anchor');
        const { limit, x: cameraX, y: cameraY } = last.view;
        const expectedLimit = deltaY < 0 ? 6.5 * Math.exp(-0.4) : 6.5;
        assert.ok(Math.abs(limit - expectedLimit) < 1e-4);
        // Reproject the original world point into the new viewport.
        const worldX = (x - halfWidth) * 6.5 / halfWidth, worldY = (halfHeight - y) * 6.5 / halfWidth;
        assert.ok(Math.abs(halfWidth + (worldX - cameraX) * halfWidth / limit - x) < 0.01);
        assert.ok(Math.abs(halfHeight - (worldY - cameraY) * halfWidth / limit - y) < 0.01);
        assert.deepEqual(last.submitted, deltaY < 0 ? ['Center', 'Right'] : ['Center', 'Left', 'Right']);
        await checkFacet();
        if (deltaY < 0) {
            await clickAt(x, y, 'Right');
            const gap = halfWidth + (4 - cameraX) * halfWidth / limit;
            await clickAt(gap, halfHeight, '');
        }
    }
    await evaluate('document.querySelector("[data-mode=reset]").click()');
    await next('reset', height * 2);
    await send('Emulation.clearDeviceMetricsOverride', {});
    assert.deepEqual(await next('reset', fit.bufferHeight), fit);
    // Check owner identity, a bounding-box miss and drag suppression.
    const unit = cy / fit.height;
    await clickAt(cx - 7 * unit, cy, 'Left');
    await clickAt(cx + 7 * unit, cy, 'Right');
    await clickAt(cx, cy, 'Center');
    // Inside Center's bounding box but outside the triangular silhouette.
    await clickAt(cx + 3 * unit, cy - 4.5 * unit, '');
    await clickAt(cx - 7 * unit, cy, 'Left');
    await mouse('mousePressed', cx + 8 * unit, cy);
    await mouse('mouseMoved', cx, cy);
    await mouse('mouseReleased', cx, cy);
    await next('drag');
    assert.equal(await selection(), 'Left');
    await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: cx, y: cy, deltaX: 0, deltaY: -8000 });
    await next('anchor');
    assert.deepEqual(last.submitted, ['Right']);
    assert.equal(await selection(), 'Left');
    assert.equal(await evaluate('document.querySelector("#outline").childElementCount'), 0);
    await clickAt(cx, cy, 'Right');
    await evaluate('document.querySelector("[data-mode=reset]").click()');
    assert.deepEqual(await next('reset'), fit);
    assert.equal(await selection(), '');
    const startFocus = draws.length;
    await checkFocus({ send, evaluate, next, clickAt, resize, cx, cy, fit });
    const focusDraws = draws.splice(startFocus);
    const boxes = await checkMarquee({ send, evaluate, next, mouse, resize, selection, fit });
    const boxDraws = draws.splice(startFocus);
    await checkMove({ send, evaluate, next, mouse, resize, selection, fit });
    const moveDraws = draws.splice(startFocus);
    await checkSnap({ send, evaluate, next, mouse, resize, fit, selection });
    const snapDraws = draws.splice(startFocus);
    await checkAxis({ send, evaluate, next, mouse, resize, fit, selection });
    const axisDraws = draws.splice(startFocus);
    await checkNudge({ send, evaluate, next, mouse, resize, fit, selection });
    const nudgeDraws = draws.splice(startFocus);
    await checkHistory({ send, evaluate, next, mouse, resize, fit, selection });
    const historyDraws = draws.splice(startFocus);
    await checkNumericMove({ send, evaluate, next, mouse, resize, fit, selection });
    const numericDraws = draws.splice(startFocus);
    await checkWorldPosition({ send, evaluate, next, mouse, resize, fit, selection });
    const worldDraws = draws.splice(startFocus);
    await checkGroupCenter({ send, evaluate, next, mouse, resize, fit, selection });
    const groupDraws = draws.splice(startFocus);
    await checkAlignment({ send, evaluate, next, mouse, resize, fit, selection });
    const alignmentDraws = draws.splice(startFocus);
    await checkDistribution({ send, evaluate, next, mouse, resize, fit, selection });
    const distributionDraws = draws.splice(startFocus);
    await checkCustomGap({ send, evaluate, next, mouse, resize, fit, selection });
    const gapDraws = draws.splice(startFocus);
    await checkGapPreview({ send, evaluate, next, mouse, resize, fit, selection });
    const previewDraws = draws.splice(startFocus);
    await checkPreviewFrame({ send, evaluate, next, mouse, resize, fit, selection });
    const framingDraws = draws.splice(startFocus);
    await checkFramePreference({ send, evaluate, next, mouse, resize, fit, selection });
    const preferenceDraws = draws.splice(startFocus);
    await checkLayoutExport({ send, evaluate, next, mouse, resize, fit, selection });
    const exportDraws = draws.splice(startFocus);
    return { exportDraws, preferenceDraws, framingDraws, previewDraws, gapDraws, distributionDraws, alignmentDraws, groupDraws, worldDraws, numericDraws, historyDraws, nudgeDraws, axisDraws, snapDraws, moveDraws, boxes, boxDraws, picks, focusDraws, phase: 'verified', draws, close, portrait, wide };
}
