// This SVG uses viewport CSS pixels, independently of the WebGL buffer's DPR.
// The grid origin is the grabbed point. Moving by whole steps preserves it.
function drawAxis(line, axis, x, y) {
    line.style.display = axis === 'xy' ? 'none' : '';
    if (axis === 'xy') return;
    const horizontal = axis === 'x';
    line.setAttribute('stroke', horizontal ? '#ff998e' : '#76e7cd');
    line.setAttribute('x1', horizontal ? 0 : x);
    line.setAttribute('x2', horizontal ? '100%' : x);
    line.setAttribute('y1', horizontal ? y : 0);
    line.setAttribute('y2', horizontal ? y : '100%');
}

export function withSnapGuide(translation, { clientX, clientY }, { step, axis }, pixelsPerUnit) {
    if (!step && axis === 'xy') return translation;
    const guide = document.querySelector('#snapGuide');
    const pattern = guide.querySelector('pattern');
    const line = guide.querySelector('#snapVector');
    drawAxis(guide.querySelector('#axisGuide'), axis, clientX, clientY);
    guide.querySelector('#snapGrid').style.display = step ? '' : 'none';
    const marker = guide.querySelector('#snapMarker');
    const badge = guide.querySelector('#snapBadge');
    const label = badge.querySelector('text');
    const pitch = (step || 1) * pixelsPerUnit;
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
    const format = value => String(Number(value.toFixed(2))).replace('.', ',');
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
            label.textContent = axis === 'xy'
                ? 'ΔX ' + format(offset.x) + '  ΔY ' + format(offset.y)
                : 'Δ' + axis.toUpperCase() + ' ' + format(offset[axis]);
            guide.style.display = 'block';
        },
        cancel: translation.cancel,
        finish() { guide.style.display = 'none'; },
    };
}
