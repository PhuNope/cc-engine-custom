// Oracle for the fixed authored shared crystal layout, independent of viewer wheel/input.
import assert from 'node:assert/strict';

const blue = [54, 113, 182], jade = [54, 226, 182], clear = [14, 26, 46];
const near = (pixel, rgb) => rgb.every((v, i) => Math.abs(pixel[i] - v) <= 5);

export function verifySavedLayoutPixels(width, height, rgba) {
    assert.ok(width > 0 && height > 0 && rgba.length === width * height * 4);
    // Authored camera orthoHeight=10, identity camera rotation, +Y up. PNG is top-down.
    const project = (x, y) => [width / 2 + height * x / 20, height / 2 - height * y / 20];
    function locate(rgb, name, x, y) {
        let sx = 0, sy = 0, count = 0;
        for (let i = 0; i < rgba.length; i += 4) {
            if (!near(rgba.subarray(i, i + 3), rgb)) continue;
            const index = i / 4;
            sx += index % width; sy += Math.floor(index / width); count++;
        }
        assert.ok(count > 40, name + ' reference color missing');
        const center = [sx / count, sy / count];
        const expected = project(x, y);
        // The mesh is not a symmetric point. Tolerance allows perspective-free
        // silhouette centroid offset and minor rasterization differences.
        assert.ok(Math.abs(center[0] - expected[0]) < height * 0.08 &&
            Math.abs(center[1] - expected[1]) < height * 0.08,
            name + ' centroid mismatch: ' + JSON.stringify({ center, expected }));
        return { center, count };
    }
    const left = locate(blue, 'Left', -9.25, 2);
    const center = locate(jade, 'Center', 1.5, -2);
    assert.ok(left.center[0] < center.center[0] && left.center[1] < center.center[1]);
    // Right at x=90 is retained in the packet but not visible. Reject any blue
    // reference pixels in the right half (not just a single lucky pixel).
    for (let y = 0; y < height; y++) for (let x = Math.ceil(width / 2); x < width; x++) {
        const i = (y * width + x) * 4;
        assert.ok(!near(rgba.subarray(i, i + 3), blue), 'Unexpected Right mesh pixel');
    }
    const [rx, ry] = project(7, 0).map(Math.floor);
    assert.ok(rx >= 0 && rx < width && ry >= 0 && ry < height, 'Fixture viewport too narrow');
    const p = (ry * width + rx) * 4;
    assert.ok(near(rgba.subarray(p, p + 3), clear), 'Old Right position must be clear');
    return { width, height, left, center, rightCulled: true };
}
