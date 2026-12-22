// Horizontal half extent in scene units. Match the Center and Wide presets.
export function boundedExtent(value, fit) {
    return Math.min(1.5 * fit, Math.max(4, value));
}

export function wheelExtent(current, fit, event, pageHeight) {
    const units = [1, 16, pageHeight][event.deltaMode];
    const pixels = units * event.deltaY;
    if (!Number.isFinite(pixels) || !pixels || event.ctrlKey || event.metaKey) return current;
    // Exponential steps make equal opposite deltas reversible away from the bounds.
    return boundedExtent(current * Math.exp(pixels / 600), fit);
}

export function sideVisibility(limit) {
    // Each outer crystal has local half width 3.6, scale 0.72 and |x| = 7.
    return limit >= 7 - 3.6 * 0.72;
}
