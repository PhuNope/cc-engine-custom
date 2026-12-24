import { cameraBox, intersectsHull } from './marquee.mjs';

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

export function outline(cc, camera, renderer, target) {
    // For this translation-only fixture a proposed world position shifts every
    // vertex by the same amount, even when its current owner is culled.
    const dx = target ? target.x - renderer.node.worldPosition.x : 0;
    const dy = target ? target.y - renderer.node.worldPosition.y : 0;
    const points = [];
    const world = new cc.Vec3();
    for (const model of renderer.model.subModels) {
        const { positions } = model.subMesh.geometricInfo;
        for (let i = 0; i < positions.length; i += 3) {
            world.set(positions[i], positions[i + 1], positions[i + 2]);
            cc.Vec3.transformMat4(world, world, renderer.node.worldMatrix);
            world.x += dx;
            world.y += dy;
            const { x, y } = camera.worldToScreen(new cc.Vec3(), world);
            points.push({ x, y: camera.height - y });
        }
    }
    points.sort((a, b) => a.x - b.x || a.y - b.y);
    return [...halfHull(points), ...halfHull(points.reverse())];
}

// Keep the same set for no-ops so a missed Shift-click preserves framing.
export function nextSelection(current, hit, extend) {
    if (!hit) return extend || !current.size ? current : new Set();
    if (!extend) return current.size === 1 && current.has(hit) ? current : new Set([hit]);
    const next = new Set(current);
    if (!next.delete(hit)) next.add(hit);
    return next;
}

// This fixture only translates owners. Capture scaled world extents once, relative to each
// origin, so pending input and culled owners use the same geometry as the displayed frame.
export function createBoundsResolver(renderers) {
    const axes = ['x', 'y', 'z'];
    const shapes = renderers.map(({ node, model }) => {
        const { center, halfExtents } = model.worldBounds;
        const shape = {};
        for (const axis of axes) {
            const offset = center[axis] - node.worldPosition[axis];
            shape[axis] = { min: offset - halfExtents[axis], max: offset + halfExtents[axis] };
        }
        return shape;
    });
    return (layout, indices) => {
        if (!indices.length) return;
        const center = {}, halfExtents = {};
        for (const axis of axes) {
            let min = Infinity, max = -Infinity;
            for (const i of indices) {
                min = Math.min(min, layout[i][axis] + shapes[i][axis].min);
                max = Math.max(max, layout[i][axis] + shapes[i][axis].max);
            }
            center[axis] = (min + max) / 2;
            halfExtents[axis] = (max - min) / 2;
        }
        return { center, halfExtents };
    };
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
    const marquee = document.querySelector('#marquee');
    const hulls = new Map();
    const marker = document.querySelector('#groupCenter');
    let selected = new Set(), drag, resolveBounds, displayedLayout;

    function paintCenter() {
        const show = !drag && selected.size > 1;
        marker.style.display = show ? '' : 'none';
        if (!show) return;
        const { center } = resolveBounds(displayedLayout, selectedIndices());
        const world = new cc.Vec3(center.x, center.y, center.z);
        const { x, y } = camera.worldToScreen(new cc.Vec3(), world);
        const scale = camera.width / canvas.clientWidth;
        marker.setAttribute('transform', 'translate(' + x + ' ' + (camera.height - y) + ') scale(' + scale + ')');
    }

    function boxFor(corners) {
        return corners && cameraBox(corners, canvas.getBoundingClientRect(), camera);
    }
    function hits(box) {
        const owners = new Set();
        for (const [renderer, hull] of hulls) {
            if (intersectsHull(box, hull)) owners.add(renderer);
        }
        return owners;
    }
    function paint() {
        paintCenter();
        const box = boxFor(drag);
        const shown = box ? hits(box) : selected;
        marquee.style.display = box ? '' : 'none';
        if (box) {
            marquee.setAttribute('x', box.left);
            marquee.setAttribute('y', box.top);
            marquee.setAttribute('width', box.right - box.left);
            marquee.setAttribute('height', box.bottom - box.top);
        }
        const names = [];
        for (const [renderer, polygon] of polygons) {
            if (shown.has(renderer)) names.push(renderer.node.name);
            if (shown.has(renderer) && hulls.has(renderer)) {
                if (!polygon.parentNode) group.append(polygon);
            } else {
                polygon.remove();
            }
        }
        const hidden = names.length - group.childElementCount;
        const summary = names.map(name => titles[name]).join(' + ');
        if (box) {
            label.textContent = 'Trong khung ' + names.length + ' · Thả để chọn · Esc để hủy';
            return;
        }
        label.textContent = names.length
            ? 'Đã chọn ' + names.length + ' · ' + summary + (hidden ? ' · ' + hidden + ' ngoài khung' : '')
            : hint;
        label.dataset.owner = names.join(',');
    }
    function update(submitted, layout) {
        resolveBounds ??= createBoundsResolver(renderers);
        displayedLayout = layout;
        group.ownerSVGElement.setAttribute('viewBox', '0 0 ' + camera.width + ' ' + camera.height);
        // Cache the displayed hulls once per Camera change, not per pointer move.
        hulls.clear();
        for (const [renderer, polygon] of polygons) {
            if (!renderer.enabledInHierarchy || !submitted.includes(renderer.node.name)) continue;
            const hull = outline(cc, camera, renderer);
            hulls.set(renderer, hull);
            polygon.setAttribute('points', hull.map(p => p.x + ',' + p.y).join(' '));
        }
        paint();
    }
    function selectedIndices() {
        return renderers.flatMap((renderer, index) => selected.has(renderer) ? [index] : []);
    }
    function commit(next) {
        if (next.size === selected.size && [...next].every(r => selected.has(r))) return false;
        selected = next;
        paint();
        return true;
    }
    return {
        get hasSelection() { return selected.size > 0; },
        bounds(layout, indices = selectedIndices()) { return resolveBounds(layout, indices); },
        update,
        clear() { commit(new Set()); },
        preview(corners) { drag = corners; paint(); },
        selectBox(corners) {
            const box = boxFor(corners);
            return !!box && commit(hits(box));
        },
        selectedIndices,
        moveIndices(event, submitted) {
            const hit = pickRenderer(cc, camera, renderers, submitted, canvas.getBoundingClientRect(), event);
            return selected.has(hit) ? selectedIndices() : [];
        },
        pick(event, submitted) {
            const hit = pickRenderer(cc, camera, renderers, submitted, canvas.getBoundingClientRect(), event);
            return commit(nextSelection(selected, hit, event.shiftKey));
        },
    };
}
