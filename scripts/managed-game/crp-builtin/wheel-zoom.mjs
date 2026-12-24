// Horizontal half extent in scene units. Match the Center and Wide presets.
export function boundedExtent(value, fit, current = 0) {
    // A wide focus may exceed the normal zoom-out limit. Preserve that scale
    // on pan and let wheel input zoom back in progressively.
    return Math.min(Math.max(1.5 * fit, current), Math.max(4, value));
}

export function wheelExtent(current, fit, event, pageHeight) {
    const units = [1, 16, pageHeight][event.deltaMode];
    const pixels = units * event.deltaY;
    if (!Number.isFinite(pixels) || !pixels || event.ctrlKey || event.metaKey) return current;
    // Exponential steps make equal opposite deltas reversible away from the bounds.
    return boundedExtent(current * Math.exp(pixels / 600), fit, current);
}

export function sideVisibility(limit) {
    // Each outer crystal has local half width 3.6, scale 0.72 and |x| = 7.
    return limit >= 7 - 3.6 * 0.72;
}

// At a fixed screen point, camera center + normalized offset * half extent
// must stay constant. Use CSS coordinates for input and the actual projection
// aspect for height. Both extents already include the zoom bounds.
export function anchoredPosition(center, current, next, pointer, rect, aspect) {
    const dx = 2 * (pointer.clientX - rect.left) / rect.width - 1;
    const dy = 1 - 2 * (pointer.clientY - rect.top) / rect.height;
    const change = current - next;
    return { x: center.x + dx * change, y: center.y + dy * change / aspect };
}
