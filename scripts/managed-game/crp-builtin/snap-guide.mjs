// This SVG uses viewport CSS pixels, independently of the WebGL buffer's DPR.
// The grid origin is the grabbed point. Moving by whole steps preserves it.
export function withSnapGuide(translation, { clientX, clientY }, step, pixelsPerUnit) {
    const guide = document.querySelector('#snapGuide');
    const pattern = guide.querySelector('pattern');
    const line = guide.querySelector('line');
    const marker = guide.querySelector('#snapMarker');
    const badge = guide.querySelector('#snapBadge');
    const label = badge.querySelector('text');
    const pitch = step * pixelsPerUnit;
    pattern.setAttribute('width', pitch);
    pattern.setAttribute('height', pitch);
    pattern.setAttribute('x', clientX - pitch / 2);
    pattern.setAttribute('y', clientY - pitch / 2);
    const dot = pattern.querySelector('circle');
    dot.setAttribute('cx', pitch / 2);
    dot.setAttribute('cy', pitch / 2);
    dot.setAttribute('r', Math.min(1.4, pitch / 7));
    line.setAttribute('x1', clientX);
    line.setAttribute('y1', clientY);
    let last;
    const format = value => String(value).replace('.', ',');
    return {
        update(dx, dy) {
            const offset = translation.update(dx, dy);
            if (offset === last) return;
            last = offset;
            const x = clientX + offset.x * pixelsPerUnit;
            const y = clientY - offset.y * pixelsPerUnit;
            line.setAttribute('x2', x);
            line.setAttribute('y2', y);
            marker.setAttribute('transform', 'translate(' + x + ' ' + y + ')');
            const left = Math.max(78, Math.min(innerWidth - 78, x));
            const top = Math.max(18, Math.min(innerHeight - 18, y < 50 ? y + 30 : y - 30));
            badge.setAttribute('transform', 'translate(' + left + ' ' + top + ')');
            label.textContent = 'ΔX ' + format(offset.x) + '  ΔY ' + format(offset.y);
            guide.style.display = 'block';
        },
        cancel: translation.cancel,
        finish() { guide.style.display = 'none'; },
    };
}
