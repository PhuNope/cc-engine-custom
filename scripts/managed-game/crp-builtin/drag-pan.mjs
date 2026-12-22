// Use CSS pixels, not framebuffer pixels. Positive screen Y points down.
export function panBy(position, dx, dy, extent, width) {
    const units = 2 * extent / width;
    return { x: position.x - dx * units, y: position.y + dy * units };
}

export function bindDrag(canvas, enabled, move, viewport = window, page = document) {
    let active;
    function stop(event) {
        if (!active || (event?.pointerId != null && event.pointerId !== active.id)) return;
        const { id } = active;
        active = undefined;
        delete canvas.dataset.dragging;
        if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    }
    canvas.addEventListener('pointerdown', event => {
        if (active || !enabled() || !event.isPrimary || event.button !== 0) return;
        canvas.setPointerCapture(event.pointerId);
        active = { id: event.pointerId, x: event.clientX, y: event.clientY };
        canvas.dataset.dragging = 'true';
        event.preventDefault();
    });
    canvas.addEventListener('pointermove', event => {
        if (!active || event.pointerId !== active.id) return;
        if (!(event.buttons & 1) || !enabled()) return stop(event);
        const dx = event.clientX - active.x, dy = event.clientY - active.y;
        active.x = event.clientX;
        active.y = event.clientY;
        if (dx || dy) move(dx, dy);
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
        canvas.addEventListener(type, stop);
    }
    viewport.addEventListener('blur', stop);
    viewport.addEventListener('resize', stop);
    page.addEventListener('visibilitychange', stop);
    return stop;
}
