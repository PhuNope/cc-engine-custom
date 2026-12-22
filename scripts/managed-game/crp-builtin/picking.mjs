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

export function createSelection(cc, camera, renderers, canvas) {
    const polygon = document.querySelector('#outline');
    const label = document.querySelector('#selection');
    const titles = { Left: 'Tinh thể trái', Center: 'Tinh thể giữa', Right: 'Tinh thể phải' };
    let selected = null;
    function update(submitted) {
        const name = selected?.node.name;
        const visible = selected && submitted.includes(name);
        polygon.ownerSVGElement.setAttribute('viewBox', '0 0 ' + camera.width + ' ' + camera.height);
        polygon.setAttribute('points', visible ? outline(cc, camera, selected) : '');
        label.textContent = selected ? titles[name] + (visible ? ' · Đã chọn' : ' · Ngoài khung') : 'Nhấp để chọn · Kéo để di chuyển · Lăn để zoom';
        label.dataset.owner = name ?? '';
    }
    return {
        get selected() { return selected; },
        get bounds() { return selected?.model.worldBounds; },
        update,
        clear() { selected = null; update([]); },
        pick(event, submitted) {
            selected = pickRenderer(cc, camera, renderers, submitted, canvas.getBoundingClientRect(), event);
            update(submitted);
        },
    };
}
