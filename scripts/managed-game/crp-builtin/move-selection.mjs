// Round ties away from zero in both directions. A zero step means free movement.
function snap(delta, step) {
    return step > 0 ? Math.sign(delta) * Math.round(Math.abs(delta) / step) * step : delta;
}

// Apply the constraint once in scene units. Both keyboard and pointer
// movement preserve the original offsets of off-grid owners.
function displacement(dx, dy, { axis = 'xy', step = 0 }) {
    return {
        x: axis === 'y' ? 0 : snap(dx, step),
        y: axis === 'x' ? 0 : snap(dy, step),
    };
}

function translate(start, indices, delta) {
    if (!indices.length || (!delta.x && !delta.y)) return start;
    const next = start.slice();
    for (const i of indices) {
        const { x, y, z } = start[i];
        next[i] = { x: x + delta.x, y: y + delta.y, z };
    }
    return next;
}

// Typed distances are already in world units. Constrain the axis without grid rounding.
export function offsetSelection(start, indices, { x, y }, axis) {
    return translate(start, indices, displacement(x, y, { axis }));
}

function alignmentDelta(target, center, halfExtent) {
    if (target == null) return 0;
    const delta = target - center;
    // Merging translated extremes can leave a few ulps after applying a decimal target.
    const tolerance = 4 * Number.EPSILON * Math.max(1, Math.abs(center), halfExtent);
    return Math.abs(delta) <= tolerance ? 0 : delta;
}

// World Y increases upwards. Each sign picks the lower edge, center or upper edge.
const alignments = new Map([
    ['left', ['x', -1]], ['center-x', ['x', 0]], ['right', ['x', 1]],
    ['top', ['y', 1]], ['center-y', ['y', 0]], ['bottom', ['y', -1]],
]);

export function canAlign(command, lock) {
    const rule = alignments.get(command);
    return !!rule && (lock === 'xy' || lock === rule[0]);
}

export function alignSelection(start, indices, bounds, command, lock = 'xy') {
    if (indices.length < 2 || !canAlign(command, lock)) return start;
    const [axis, sign] = alignments.get(command);
    const anchor = box => box.center[axis] + sign * box.halfExtents[axis];
    const group = bounds(start, indices);
    const target = anchor(group);
    // Every owner is measured against the pre-edit group, including off-screen owners.
    let next = start;
    for (const i of indices) {
        const current = anchor(bounds(start, [i]));
        const delta = alignmentDelta(target, current, group.halfExtents[axis]);
        if (!delta) continue;
        if (next === start) next = start.slice();
        next[i] = { ...start[i], [axis]: start[i][axis] + delta };
    }
    return next;
}

const anchors = new Map([['start', 0], ['center', 0.5], ['end', 1]]);

export function canDistribute(count, axis, lock = 'xy', custom = false) {
    return count >= (custom ? 2 : 3) && (axis === 'x' || axis === 'y') && (lock === 'xy' || lock === axis);
}

export function distributeSelection(start, indices, bounds, axis, lock = 'xy', spacing) {
    if (!canDistribute(indices.length, axis, lock, spacing !== undefined)) return { layout: start };
    if (spacing !== undefined && (!Number.isFinite(spacing?.gap) || spacing.gap < 0 || !anchors.has(spacing.anchor))) {
        return { layout: start };
    }
    const group = bounds(start, indices);
    const radius = group.halfExtents[axis];
    const items = indices.map(index => {
        const box = bounds(start, [index]);
        return { index, center: box.center[axis], size: 2 * box.halfExtents[axis] };
    });
    items.sort((a, b) => a.center - b.center || a.index - b.index);
    const occupied = items.reduce((sum, item) => sum + item.size, 0);
    const free = alignmentDelta(2 * radius, occupied, Math.abs(group.center[axis]));
    const gap = spacing?.gap ?? free / (items.length - 1);
    if (gap < 0) return { layout: start, gap };

    // An off-center pivot or overlapping bounds can put the extreme edge on a
    // different owner. Anchor the run to the union, then place each box in order.
    // A fixed gap changes the span. Shift the start by the anchored fraction of that change.
    const span = occupied + gap * (items.length - 1);
    if (!Number.isFinite(span)) return { layout: start };
    const shift = spacing ? (2 * radius - span) * anchors.get(spacing.anchor) : 0;
    const edge = group.center[axis] - radius + shift;
    let layout = start, used = 0;
    for (const [order, { index, center, size }] of items.entries()) {
        const target = edge + used + order * gap + size / 2;
        used += size;
        const delta = alignmentDelta(target, center, radius);
        if (!delta) continue;
        if (layout === start) layout = start.slice();
        layout[index] = { ...start[index], [axis]: start[index][axis] + delta };
    }
    if (!spacing) return { layout, gap };
    // The guide and the proposed layout share the same pre-edit world bounds.
    const point = { ...group.center };
    point[axis] += (2 * anchors.get(spacing.anchor) - 1) * radius;
    return { layout, gap, guide: { axis, point } };
}

// These owners are direct children of the scene. Assign single targets directly
// to avoid losing fractional precision when moving from a large coordinate.
export function positionSelection(start, indices, target, axis, bounds) {
    if (indices.length > 1 && bounds) {
        const { center, halfExtents } = bounds;
        return offsetSelection(start, indices, {
            x: alignmentDelta(target.x, center.x, halfExtents.x),
            y: alignmentDelta(target.y, center.y, halfExtents.y),
        }, axis);
    }
    if (indices.length !== 1) return start;
    const [index] = indices;
    const current = start[index];
    const x = axis === 'y' ? current.x : target.x ?? current.x;
    const y = axis === 'x' ? current.y : target.y ?? current.y;
    if (x === current.x && y === current.y) return start;
    const next = start.slice();
    next[index] = { x, y, z: current.z };
    return next;
}

export function nudgeStep(step) {
    return step || 0.25;
}

export function nudgeSelection(start, indices, key, options = {}) {
    const distance = nudgeStep(options.step);
    let dx = 0, dy = 0;
    switch (key) {
    case 'ArrowLeft': dx = -distance; break;
    case 'ArrowRight': dx = distance; break;
    case 'ArrowUp': dy = distance; break;
    case 'ArrowDown': dy = -distance; break;
    default: return start;
    }
    return translate(start, indices, displacement(dx, dy, options));
}

// A drag samples absolute displacement from its press-time snapshot.
export function beginTranslation(start, indices, extent, cssWidth, publish, { step, axis } = {}) {
    const units = 2 * extent / cssWidth;
    const options = { step, axis };
    let delta = { x: 0, y: 0 };
    return {
        update(dx, dy) {
            const next = displacement(dx * units, -dy * units, options);
            if (next.x === delta.x && next.y === delta.y) return delta;
            delta = next;
            publish(translate(start, indices, delta));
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
