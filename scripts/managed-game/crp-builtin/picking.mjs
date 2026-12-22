// The orthographic Camera emits rays from its near plane. Only consider
// renderers that actually submitted a draw in the displayed frame.
export function pickRenderer(cc, camera, renderers, submitted, rect, event) {
    const u = (event.clientX - rect.left) / rect.width;
    const v = (event.clientY - rect.top) / rect.height;
    if (!(u >= 0 && u < 1 && v >= 0 && v < 1)) return null;
    const { Ray, intersect, ERaycastMode } = cc.geometry;
    const ray = camera.screenPointToRay(new Ray(), u * camera.width, (1 - v) * camera.height);
    const options = { mode: ERaycastMode.CLOSEST, doubleSided: true, distance: camera.farClip - camera.nearClip };
    let hit = null;
    for (const renderer of renderers) {
        if (!submitted.includes(renderer.node.name) || !renderer.enabledInHierarchy) continue;
        const distance = intersect.rayModel(ray, renderer.model, options);
        if (distance > 0 && distance <= options.distance) {
            hit = renderer;
            options.distance = distance;
        }
    }
    return hit;
}

// This sample uses convex crystals. Project the actual shared mesh onto
// a pointer-transparent SVG so selection never changes the game material.
function halfHull(points) {
    const hull = [];
    for (const p of points) {
        while (hull.length >= 2) {
            const a = hull.at(-2), b = hull.at(-1);
            if ((b.x - a.x) * (p.y - a.y) > (b.y - a.y) * (p.x - a.x)) break;
            hull.pop();
        }
        hull.push(p);
    }
    return hull.slice(0, -1);
}

function outline(cc, camera, renderer) {
    const points = [];
    const world = new cc.Vec3();
    for (const model of renderer.model.subModels) {
        const { positions } = model.subMesh.geometricInfo;
        for (let i = 0; i < positions.length; i += 3) {
            world.set(positions[i], positions[i + 1], positions[i + 2]);
            cc.Vec3.transformMat4(world, world, renderer.node.worldMatrix);
            const { x, y } = camera.worldToScreen(new cc.Vec3(), world);
            points.push({ x, y: camera.height - y });
        }
    }
    points.sort((a, b) => a.x - b.x || a.y - b.y);
    return [...halfHull(points), ...halfHull(points.reverse())].map(p => p.x + ',' + p.y).join(' ');
}

// Keep the same set for no-ops so a missed Shift-click preserves framing.
export function nextSelection(current, hit, extend) {
    if (!hit) return extend || !current.size ? current : new Set();
    if (!extend) return current.size === 1 && current.has(hit) ? current : new Set([hit]);
    const next = new Set(current);
    if (!next.delete(hit)) next.add(hit);
    return next;
}

function combinedBounds(cc, selected) {
    let bounds;
    for (const renderer of selected) {
        const world = renderer.model.worldBounds;
        // Never use a live model's culling bounds as the merge destination.
        if (!bounds) bounds = world.clone();
        else cc.geometry.AABB.merge(bounds, bounds, world);
    }
    return bounds;
}

export function createSelection(cc, camera, renderers, canvas) {
    const group = document.querySelector('#outline');
    const label = document.querySelector('#selection');
    const hint = label.textContent;
    const titles = { Left: 'Trái', Center: 'Giữa', Right: 'Phải' };
    const polygons = new Map(renderers.map(renderer => {
        const polygon = document.createElementNS(group.namespaceURI, 'polygon');
        polygon.dataset.owner = renderer.node.name;
        return [renderer, polygon];
    }));
    let selected = new Set();
    function update(submitted) {
        group.ownerSVGElement.setAttribute('viewBox', '0 0 ' + camera.width + ' ' + camera.height);
        const names = [];
        for (const [renderer, polygon] of polygons) {
            const name = renderer.node.name;
            if (selected.has(renderer)) names.push(name);
            if (selected.has(renderer) && submitted.includes(name)) {
                polygon.setAttribute('points', outline(cc, camera, renderer));
                if (!polygon.parentNode) group.append(polygon);
            } else {
                polygon.remove();
            }
        }
        const hidden = names.length - group.childElementCount;
        const summary = names.map(name => titles[name]).join(' + ');
        label.textContent = names.length
            ? 'Đã chọn ' + names.length + ' · ' + summary + (hidden ? ' · ' + hidden + ' ngoài khung' : '')
            : hint;
        label.dataset.owner = names.join(',');
    }
    return {
        get hasSelection() { return selected.size > 0; },
        get bounds() { return combinedBounds(cc, selected); },
        update,
        clear() { selected.clear(); update([]); },
        pick(event, submitted) {
            const hit = pickRenderer(cc, camera, renderers, submitted, canvas.getBoundingClientRect(), event);
            const next = nextSelection(selected, hit, event.shiftKey);
            if (next === selected) return false;
            selected = next;
            update(submitted);
            return true;
        },
    };
}
