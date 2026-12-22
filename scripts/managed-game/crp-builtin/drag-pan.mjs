// Use CSS pixels, not framebuffer pixels. Positive screen Y points down.
export function panBy(position, dx, dy, extent, width) {
    const units = 2 * extent / width;
    return { x: position.x - dx * units, y: position.y + dy * units };
}

export function bindDrag(canvas, enabled, move, { pick, preview, selectBox, viewport = window, page = document } = {}) {
    let active;
    const threshold = 4; // CSS pixels, independent of framebuffer density.
    const distance = event => Math.hypot(event.clientX - active.x, event.clientY - active.y);
    const corners = event => ({ x: active.x, y: active.y, endX: event.clientX, endY: event.clientY });
    function stop(event) {
        if (!active || (event?.pointerId != null && event.pointerId !== active.id)) return;
        const { id, box } = active;
        active = undefined;
        if (box) preview(null);
        delete canvas.dataset.dragging;
        if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    }
    canvas.addEventListener('pointerdown', event => {
        if (active || !enabled() || !event.isPrimary || event.button !== 0) return;
        canvas.setPointerCapture(event.pointerId);
        active = { id: event.pointerId, x: event.clientX, y: event.clientY,
            box: !!(event.shiftKey && selectBox && preview) };
        event.preventDefault();
    });
    canvas.addEventListener('pointermove', event => {
        if (!active || event.pointerId !== active.id) return;
        if (!(event.buttons & 1) || !enabled()) return stop(event);
        if (!active.moved && distance(event) < threshold) return;
        active.moved = true;
        if (active.box) {
            canvas.dataset.dragging = 'box';
            preview(corners(event));
            return;
        }
        canvas.dataset.dragging = 'pan';
        const dx = event.clientX - active.x, dy = event.clientY - active.y;
        active.x = event.clientX;
        active.y = event.clientY;
        if (dx || dy) move(dx, dy);
    });
    canvas.addEventListener('wheel', () => {
        if (active?.box) return stop();
        if (active) active.wheeled = true;
    }, { capture: true, passive: true });
    canvas.addEventListener('pointerup', event => {
        if (!active || event.pointerId !== active.id) return;
        const click = !active.moved && !active.wheeled && event.button === 0 &&
            distance(event) < threshold && enabled();
        const box = active.box && event.button === 0 && enabled() && distance(event) >= threshold
            ? corners(event) : null;
        stop(event);
        if (box) selectBox(box);
        else if (click) pick?.(event);
    });
    for (const type of ['pointercancel', 'lostpointercapture']) {
        canvas.addEventListener(type, stop);
    }
    viewport.addEventListener('keydown', event => {
        if (active?.box && event.key === 'Escape') stop();
    });
    viewport.addEventListener('blur', stop);
    viewport.addEventListener('resize', stop);
    page.addEventListener('visibilitychange', stop);
    return stop;
}
