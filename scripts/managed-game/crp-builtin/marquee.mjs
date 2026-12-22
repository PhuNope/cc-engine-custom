// Match the SVG projection (top-left origin) even on a high-DPI canvas.
export function cameraBox({ x, y, endX, endY }, rect, camera) {
    if (!rect.width || !rect.height) return null;
    const sx = camera.width / rect.width, sy = camera.height / rect.height;
    const left = Math.max(0, Math.min(x, endX) - rect.left) * sx;
    const top = Math.max(0, Math.min(y, endY) - rect.top) * sy;
    const right = Math.min(rect.width, Math.max(x, endX) - rect.left) * sx;
    const bottom = Math.min(rect.height, Math.max(y, endY) - rect.top) * sy;
    return left < right && top < bottom ? { left, top, right, bottom } : null;
}

// Separating axes of the box and the convex outline. The monotone chain
// orders the vertices so that the interior is to the left of each edge.
export function intersectsHull({ left, top, right, bottom }, hull) {
    if (hull.length < 3 || hull.every(p => p.x < left) || hull.every(p => p.x > right) ||
        hull.every(p => p.y < top) || hull.every(p => p.y > bottom)) return false;

    return hull.every((a, i) => {
        const b = hull[(i + 1) % hull.length];
        const nx = a.y - b.y, ny = b.x - a.x;
        // The corner furthest along the inward edge normal must reach the interior.
        const x = nx > 0 ? right : left;
        const y = ny > 0 ? bottom : top;
        return nx * (x - a.x) + ny * (y - a.y) >= 0;
    });
}
