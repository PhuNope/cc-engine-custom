// The viewer uses an axis-aligned orthographic Camera. Keep the world
// center at the canvas center and leave 10% of the usable span as padding.
export function focusView({ center, halfExtents }, width, height, headerBottom, footerTop) {
    const clearance = Math.max(1, Math.min(height / 2 - headerBottom, footerTop - height / 2));
    const vertical = halfExtents.y * width / (2 * clearance);
    return {
        position: { x: center.x, y: center.y },
        limit: Math.max(4, Math.max(halfExtents.x, vertical) / 0.9),
    };
}

export function isFocusKey(event) {
    return isViewerKey(event, 'f');
}

export function isViewerKey(event, key) {
    return event.key.toLowerCase() === key &&
        !event.repeat && !event.defaultPrevented && !event.isComposing &&
        !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey &&
        !event.target.isContentEditable && !['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName);
}
