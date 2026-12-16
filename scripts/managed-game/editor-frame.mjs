import assert from 'node:assert/strict';

// Shared by the initial image and live stream. Keep the CDP reply under
// the pipe budget and validate the PNG envelope before publishing it.
export async function captureEditorFrame(pipe, sessionId, bounds) {
    const { x, y, width, height } = bounds ?? {};
    assert.ok([x, y, width, height].every(Number.isFinite)
        && x >= 0 && y >= 0 && width > 0 && height > 0
        && x + width <= 8192 && y + height <= 8192, 'Missing visible game canvas');
    const scale = Math.min(1, 960 / Math.max(width, height));
    const { data } = await pipe.command('Page.captureScreenshot', {
        format: 'png', fromSurface: true, captureBeyondViewport: false,
        clip: { x, y, width, height, scale },
    }, sessionId, 4000);
    return validateCameraPng(data);
}

export function validateCameraPng(data) {
    assert.ok(typeof data === 'string' && data.length <= 699052, 'Invalid Camera frame size');
    const png = Buffer.from(data, 'base64');
    assert.ok(png.length >= 33 && png.length <= 524288 && png.toString('base64') === data
        && png.subarray(0, 8).toString('hex') === '89504e470d0a1a0a'
        && png.toString('ascii', 12, 16) === 'IHDR', 'Invalid Camera frame');
    for (const dim of [png.readUInt32BE(16), png.readUInt32BE(20)]) {
        assert.ok(dim > 0 && dim <= 1024, 'Invalid Camera dimensions');
    }
    return png;
}
