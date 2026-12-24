import { outline } from './picking.mjs';

// A draft lives only in this pointer-transparent overlay. Reproject its world
// coordinates after each camera draw without touching the selectable hulls.
export function createGapPreview(cc, camera, renderers, canvas) {
    const ghosts = document.querySelector('#gapGhosts');
    const guide = document.querySelector('#gapGuide');
    const line = guide.querySelector('line');
    const dot = guide.querySelector('circle');
    const focus = document.querySelector('#focus');
    const focusLabel = focus.querySelector('span');
    const normalTitle = focus.title;
    const hint = document.querySelector('#previewHint');
    const status = hint.querySelector('output');
    const polygons = renderers.map(({ node }) => {
        const polygon = document.createElementNS(ghosts.namespaceURI, 'polygon');
        polygon.dataset.owner = node.name;
        return polygon;
    });
    let draft;

    function paint() {
        if (!draft) return;
        const { layout, indices, guide: { axis, point } } = draft;
        const vertical = axis === 'x';
        const scale = camera.width / canvas.clientWidth;
        const projected = camera.worldToScreen(new cc.Vec3(), new cc.Vec3(point.x, point.y, point.z));
        const x = projected.x, y = camera.height - projected.y;
        let radius = 0, outside = 0;
        for (const index of indices) {
            const hull = outline(cc, camera, renderers[index], layout[index]);
            polygons[index].setAttribute('points', hull.map(p => p.x + ',' + p.y).join(' '));
            for (const p of hull) {
                radius = Math.max(radius, Math.abs(vertical ? p.y - y : p.x - x));
            }
            if (hull.some(p => p.x < 0 || p.x > camera.width || p.y < 0 || p.y > camera.height)) outside++;
        }
        const reach = radius + 12 * scale;
        line.setAttribute('x1', vertical ? 0 : -reach);
        line.setAttribute('x2', vertical ? 0 : reach);
        line.setAttribute('y1', vertical ? -reach : 0);
        line.setAttribute('y2', vertical ? reach : 0);
        dot.setAttribute('r', 5 * scale);
        guide.setAttribute('transform', 'translate(' + x + ' ' + y + ')');
        const text = 'Xem trước ' + axis.toUpperCase() + (outside ? ' · ' + outside + ' vượt khung' : ' · Nét đứt');
        if (status.textContent !== text) status.textContent = text;
    }

    function clear() {
        if (!draft) return;
        draft = undefined;
        ghosts.replaceChildren();
        guide.style.display = 'none';
        hint.hidden = true;
        focusLabel.textContent = 'Căn giữa';
        focus.title = normalTitle;
        status.textContent = '';
    }

    return {
        get active() { return !!draft; },
        show(result, indices) {
            draft = { ...result, indices };
            ghosts.replaceChildren(...indices.map(i => polygons[i]));
            guide.style.display = '';
            hint.hidden = false;
            focusLabel.textContent = 'Căn cả hai';
            focus.title = 'Căn vừa vật thể đã chọn và hình xem trước (F)';
            paint();
        },
        paint, clear,
    };
}
