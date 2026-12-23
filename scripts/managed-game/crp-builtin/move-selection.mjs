// Round ties away from zero in both directions. A zero step means free movement.
function snap(delta, step) {
    return step > 0 ? Math.sign(delta) * Math.round(Math.abs(delta) / step) * step : delta;
}

// All sample owners share the same parent. Quantize the displacement once
// from the press position so off-grid owners keep their relative offsets.
export function beginTranslation(start, indices, extent, cssWidth, publish, { step = 0, axis = 'xy' } = {}) {
    const units = 2 * extent / cssWidth;
    let delta = { x: 0, y: 0 };
    return {
        update(dx, dy) {
            const x = axis === 'y' ? 0 : snap(dx * units, step);
            const y = axis === 'x' ? 0 : snap(-dy * units, step);
            if (x === delta.x && y === delta.y) return delta;
            delta = { x, y };
            if (!x && !y) {
                publish(start);
            } else {
                const next = start.slice();
                for (const i of indices) {
                    const point = start[i];
                    next[i] = { x: point.x + x, y: point.y + y, z: point.z };
                }
                publish(next);
            }
            return delta;
        },
        cancel() {
            if (delta.x || delta.y) publish(start);
        },
    };
}

// The fixed scanline probes assume the original layout. For edited layouts
// test each owner's actual projected center when no other box covers it.
export function editedPose(layout, names, center, limit, aspect, colors) {
    const height = limit / aspect;
    const boxes = layout.map(({ x, y }, i) => {
        const scale = names[i] === 'Center' ? 1 : 0.72;
        return { x: x - center.x, y: y - center.y, w: 3.6 * scale, h: 6 * scale };
    });
    const visible = [], offsets = [], rows = [], expected = [];
    for (const [i, box] of boxes.entries()) {
        const { x, y, w, h } = box;
        if (Math.abs(x) > limit + w || Math.abs(y) > height + h) continue;
        visible.push(names[i]);
        if (Math.abs(x) >= limit || Math.abs(y) >= height) continue;
        if (boxes.some(b => b !== box && Math.abs(b.x - x) <= b.w + 0.1 && Math.abs(b.y - y) <= b.h + 0.1)) continue;
        offsets.push(x);
        rows.push((1 + y / height) / 2);
        expected.push(colors[i]);
    }
    return { x: center.x, y: center.y, limit, visible, offsets, rows, expected };
}
