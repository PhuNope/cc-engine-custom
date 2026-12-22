// Use CSS pixels, not framebuffer pixels. Positive screen Y points down.
export function panBy(position, dx, dy, extent, width) {
    const units = 2 * extent / width;
    return { x: position.x - dx * units, y: position.y + dy * units };
}

export function bindDrag(canvas, enabled, move, { pick, viewport = window, page = document } = {}) {
    let active;
    const threshold = 4; // CSS pixels, independent of framebuffer density.
    const distance = event => Math.hypot(event.clientX - active.x, event.clientY - active.y);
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
        event.preventDefault();
    });
    canvas.addEventListener('pointermove', event => {
        if (!active || event.pointerId !== active.id) return;
        if (!(event.buttons & 1) || !enabled()) return stop(event);
        if (!active.moved && distance(event) < threshold) return;
        active.moved = true;
        canvas.dataset.dragging = 'true';
        const dx = event.clientX - active.x, dy = event.clientY - active.y;
        active.x = event.clientX;
        active.y = event.clientY;
        if (dx || dy) move(dx, dy);
    });
    canvas.addEventListener('wheel', () => {
        if (active) active.wheeled = true;
    }, { capture: true, passive: true });
    canvas.addEventListener('pointerup', event => {
        if (!active || event.pointerId !== active.id) return;
        const click = !active.moved && !active.wheeled && event.button === 0 &&
            distance(event) < threshold && enabled();
        stop(event);
        if (click) pick?.(event);
    });
    for (const type of ['pointercancel', 'lostpointercapture']) {
        canvas.addEventListener(type, stop);
    }
    viewport.addEventListener('blur', stop);
    viewport.addEventListener('resize', stop);
    page.addEventListener('visibilitychange', stop);
    return stop;
}
