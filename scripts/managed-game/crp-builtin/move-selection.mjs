// All sample owners share the same parent. Convert absolute pointer deltas
// to the orthographic XY plane once, without accumulating per-frame error.
export function beginTranslation(start, indices, extent, cssWidth, publish) {
    const units = 2 * extent / cssWidth;
    let lastX = 0, lastY = 0;
    return {
        update(dx, dy) {
            if (dx === lastX && dy === lastY) return;
            lastX = dx;
            lastY = dy;
            if (!dx && !dy) return publish(start);
            const next = start.slice();
            for (const i of indices) {
                const { x, y, z } = start[i];
                next[i] = { x: x + dx * units, y: y - dy * units, z };
            }
            publish(next);
        },
        cancel() { publish(start); },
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
