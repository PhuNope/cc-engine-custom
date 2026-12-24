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

// Projected hulls exclude culled owners. Combine both world snapshots instead.
export function combinedBounds(current, proposed) {
    const center = {}, halfExtents = {};
    for (const axis of ['x', 'y']) {
        const min = Math.min(current.center[axis] - current.halfExtents[axis],
            proposed.center[axis] - proposed.halfExtents[axis]);
        const max = Math.max(current.center[axis] + current.halfExtents[axis],
            proposed.center[axis] + proposed.halfExtents[axis]);
        center[axis] = (min + max) / 2;
        halfExtents[axis] = (max - min) / 2;
    }
    return { center, halfExtents };
}

export function fitsView({ center, halfExtents }, { position, limit }, width, height, top, bottom) {
    const scale = width / (2 * limit);
    const y = height / 2 - (center.y - position.y) * scale;
    return Math.abs(center.x - position.x) + halfExtents.x <= limit &&
        y - halfExtents.y * scale >= top && y + halfExtents.y * scale <= bottom;
}

// Keep one return view across a sequence of edits. Manual navigation takes
// ownership of the camera, so a later cancellation must not undo that pan.
export function createPreviewFrame({ fits, capture, focus, restore }) {
    let bounds, saved, timer;
    function interrupt() {
        clearTimeout(timer);
        saved = undefined;
    }
    function frame() {
        clearTimeout(timer);
        if (!bounds) return;
        saved ??= capture();
        focus(bounds);
    }
    function schedule() {
        clearTimeout(timer);
        if (!bounds) return;
        timer = setTimeout(() => {
            if (saved || !fits(bounds)) frame();
        }, 200);
    }
    return {
        update(next) {
            bounds = next;
            schedule();
        },
        frame, interrupt,
        resize() {
            if (!saved) {
                schedule();
                return false;
            }
            frame();
            return true;
        },
        clear(cancel = false) {
            const view = saved;
            bounds = undefined;
            interrupt();
            if (cancel && view) restore(view);
        },
    };
}
