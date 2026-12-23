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
    return !event.repeat && event.key.toLowerCase() === key && acceptsShortcut(event);
}

export function isNudgeKey(event) {
    return ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key) && acceptsShortcut(event);
}

export function historyCommand(event) {
    if (event.repeat || !acceptsInput(event) || !!event.ctrlKey === !!event.metaKey) return;
    const key = event.key.toLowerCase();
    if (key === 'z') return event.shiftKey ? 'redo' : 'undo';
    if (key === 'y' && event.ctrlKey && !event.shiftKey) return 'redo';
}

function acceptsShortcut(event) {
    return !event.ctrlKey && !event.metaKey && !event.shiftKey && acceptsInput(event);
}

function acceptsInput(event) {
    return !event.defaultPrevented && !event.isComposing &&
        !event.altKey &&
        !event.target.isContentEditable && !['INPUT', 'TEXTAREA', 'SELECT', 'OPTION'].includes(event.target.tagName);
}
