import { bindLayoutExport, bindLayoutImport, serializeLayout, parseLayout } from './layout-export.mjs';
import { createGapPreview } from './gap-preview.mjs';
import { bindNumericMove } from './numeric-move.mjs';
import { createMoveHistory } from './move-history.mjs';
import { withSnapGuide } from './snap-guide.mjs';
import {
    alignSelection, beginTranslation, canAlign, canDistribute, distributeSelection, editedPose,
    nudgeSelection, nudgeStep, offsetSelection, positionSelection,
} from './move-selection.mjs';
import {
    bindPreviewPreference, combinedBounds, createPreviewFrame, fitsView, focusView,
    historyCommand, isFocusKey, isNudgeKey, isViewerKey,
} from './focus-selection.mjs';
import { createSelection } from './picking.mjs';
import { bindDrag, panBy } from './drag-pan.mjs';
import { anchoredPosition, boundedExtent, sideVisibility, wheelExtent } from './wheel-zoom.mjs';
import { traceDraws } from './trace-draws.mjs';

const result = globalThis.frustumCheck = { phase: 'loading', frames: [] };
const status = document.querySelector('#status');
const buttons = [...document.querySelectorAll('[data-mode]')];
const target = document.querySelector('#target');
const axisButtons = [...document.querySelectorAll('#axisControls button')];
const snapStep = document.querySelector('#snapStep');
const moveButton = document.querySelector('#move');
const focusButton = document.querySelector('#focus');
const panel = document.querySelector('main');
const names = ['Left', 'Center', 'Right'];
const blue = [54, 113, 182], jade = [54, 226, 182], clear = [14, 26, 46];

function resources(renderer) {
    const { mesh, sharedMaterial, model } = renderer;
    const ia = model.subModels[0].inputAssembler;
    const vertex = ia.vertexBuffers[0], index = ia.indexBuffer;
    return { mesh, sharedMaterial, model, ia, vertex, index,
        vbo: vertex.getGpuBuffer().glBuffer, ibo: index.getGpuBuffer().glBuffer };
}

function checkOwner(cc, gl, renderer, initial) {
    const current = resources(renderer);
    if (!renderer.enabledInHierarchy || !renderer.node.activeInHierarchy ||
        !cc.isValid(current.mesh, true) || !cc.isValid(current.sharedMaterial, true) ||
        !gl.isBuffer(current.vbo) || !gl.isBuffer(current.ibo) ||
        Object.keys(initial).some(key => initial[key] !== current[key])) {
        throw Error('Inactive owner or changed resources: ' + renderer.node.name);
    }
}

function zoomPose(mode, fit, extent) {
    const all = { limit: fit, visible: names, offsets: [-7, 0, 7], expected: [blue, jade, blue] };
    switch (mode) {
    case 'wheel': {
        const visible = sideVisibility(extent) ? names : ['Center'];
        return { limit: extent, visible, offsets: [-3.8, 0, 3.8], expected: [clear, jade, clear],
            message: 'Zoom ' + (fit / extent).toFixed(2) + '× · ' + visible.length + ' tinh thể trong khung' };
    }
    case 'fit':
    case 'reset':
        return { ...all, message: 'Kéo để pan · Lăn để zoom · Shift + kéo để khoanh vùng' };
    case 'wide':
        return { ...all, limit: fit * 1.5, message: 'Vùng nhìn rộng hơn 50%. Tinh thể còn hai phần ba chiều rộng.' };
    case 'sides':
        return { limit: 6.5, visible: names, offsets: [-6.1, 0, 6.1], expected: [blue, jade, blue],
            message: 'Hai tinh thể ở mép vẫn được vẽ dù tâm đã ra ngoài.' };
    case 'center':
        return { limit: 4, visible: ['Center'], offsets: [-3.8, 0, 3.8], expected: [clear, jade, clear],
            message: 'Hai tinh thể ngoài khung đã được loại khỏi hàng đợi vẽ.' };
    default: throw Error('Unknown zoom pose: ' + mode);
    }
}

// At y = 0 the center crystal spans x = −3.6 to +3.6. Scan its contiguous
// silhouette rather than including the two disconnected blue crystals.
function measureZoom(gl, limit, height) {
    const width = gl.drawingBufferWidth;
    const row = new Uint8Array(width * 4);
    gl.readPixels(0, gl.drawingBufferHeight >> 1, width, 1, gl.RGBA, gl.UNSIGNED_BYTE, row);
    const occupied = x => clear.some((value, i) => Math.abs(row[4 * x + i] - value) > 1);
    let left = width >> 1, right = left;
    while (left > 0 && occupied(left - 1)) left--;
    while (right < width && occupied(right)) right++;
    const span = right - left;
    if (Math.abs(span - 3.6 * width / limit) > 2) throw Error('Unexpected crystal width: ' + span);
    return { span, height, bufferHeight: gl.drawingBufferHeight };
}

async function start() {
    const deadline = performance.now() + 15000;
    while (document.body.dataset.gamePhase !== 'scene-active') {
        if (document.body.dataset.gameFailed || performance.now() > deadline) throw Error('Camera startup failed');
        await new Promise(resolve => requestAnimationFrame(resolve));
    }
    const cc = await import('./engine/cc.js');
    const { director, Director } = cc;
    const scene = director.getScene();
    const camera = scene.getComponentInChildren(cc.Camera);
    const device = director.root.device;
    const gl = device.gl;
    const renderers = names.map(name => scene.getChildByName(name).getComponent(cc.MeshRenderer));
    const initial = renderers.map(resources);
    const owners = new Map(initial.map(({ ia }, i) => [ia, names[i]]));
    const [left, center, right] = initial;
    if (owners.size !== 3 || !initial.every(r => r.mesh === left.mesh) ||
        left.sharedMaterial !== right.sharedMaterial || center.sharedMaterial === left.sharedMaterial) {
        throw Error('Expected three owners, one Mesh and two Materials');
    }

    const home = renderers.map(({ node }) => {
        const { x, y, z } = node.position;
        return { x, y, z };
    });
    let layout = home, applied = home;
    const canvas = document.querySelector('#GameCanvas');
    const gapPreview = createGapPreview(cc, camera.camera, renderers, canvas);
    const transforms = renderers.map(r => r.node.worldMatrix.clone());
    const cameraTransform = camera.node.worldMatrix.clone();
    const origin = camera.node.position.clone();

    // Sample in viewport coordinates independently of the Camera view matrix.
    function pixel(offset, limit, v = 0.5) {
        const u = (1 + offset / limit) / 2;
        if (!(u >= 0 && u < 1)) throw Error('Probe outside viewport');
        const rgba = new Uint8Array(4);
        gl.readPixels(Math.floor(u * gl.drawingBufferWidth), Math.floor(v * gl.drawingBufferHeight),
            1, 1, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
        return [...rgba.slice(0, 3)];
    }

    function moveObjects(mode, limit) {
        const empty = mode === 'empty', edge = mode === 'edge';
        const home = mode === 'home' || mode === 'back';

        // Only transforms change. The edge case puts the origin beyond the right plane.
        const x = edge ? limit + 0.5 : mode === 'outside' ? limit + 6 : 7;
        const z = mode === 'behind' ? 104 : mode === 'far' ? -920 : 0;
        renderers[0].node.setPosition(empty ? -limit - 6 : -7, 0, 0);
        renderers[1].node.setPosition(empty ? limit + 14 : 0, 0, 0);
        renderers[2].node.setPosition(empty ? limit + 6 : x, 0, z);
        return {
            visible: empty ? [] : home || edge ? names : names.slice(0, 2),
            offsets: [-7, 0, 7, limit - 0.4],
            expected: [empty ? clear : blue, empty ? clear : jade, home ? blue : clear, edge ? blue : clear],
            message: empty ? 'Cả ba vật thể nằm ngoài vùng nhìn.' :
                        edge ? 'Tâm đã ra ngoài, phần còn trong khung vẫn được vẽ.' :
                        home ? 'Ba vật thể dùng chung một Mesh. Chọn vị trí cho vật thể bên phải.' :
                        'Camera bỏ qua vật thể bên phải. Hai vật thể còn lại vẫn được vẽ.',
        };
    }

    function moveCamera(mode, limit) {
        // Define each view by its left boundary. At clip, Left's origin is
        // already outside but its right facet must still reach the framebuffer.
        const min = { origin: -limit, clip: -6.5, pair: -3.5, right: 4.5,
            away: 13, left: -4.5 - 2 * limit, return: -limit }[mode];
        const x = min + limit;
        camera.node.setPosition(x, origin.y, origin.z);
        const view = (visible, offsets, expected, message) => ({ x, visible, offsets, expected, message });
        switch (mode) {
        case 'clip':
            return view(names, [0.4 - limit, -x, 7 - x, limit - 1], [blue, jade, blue, clear],
                'Tâm tinh thể trái đã ra ngoài. Phần còn lại vẫn được vẽ.');
        case 'pair':
            return view(['Center', 'Right'], [-x, 7 - x, limit - 1], [jade, blue, clear],
                'Camera dịch sang phải. Tinh thể bên trái đã ra khỏi khung.');
        case 'right':
            return view(['Right'], [7 - x, 0, limit - 1], [blue, clear, clear], 'Chỉ còn tinh thể bên phải.');
        case 'away':
            return view([], [1 - limit, 0, limit - 1], [clear, clear, clear], 'Cả ba tinh thể đều ngoài khung.');
        case 'left':
            return view(['Left'], [1 - limit, 0, -7 - x], [clear, clear, blue], 'Chỉ còn tinh thể bên trái.');
        case 'origin':
        case 'return':
            return view(names, [-7, 0, 7], [blue, jade, blue], 'Ba tinh thể đứng yên. Chọn vị trí Camera bên dưới.');
        default: throw Error('Unknown camera pose: ' + mode);
        }
    }

    let extent, fitted, position, selection, focusBounds, compactMove = false;
    function translatedPose(limit, aspect) {
        const { x, y } = position;
        camera.node.setPosition(x, y, origin.z);
        const height = limit / aspect;
        const visible = [], offsets = [], expected = [];
        // Builtin tests the full AABB, even if only a corner intersects.
        for (const [i, name] of names.entries()) {
            const dx = (i - 1) * 7 - x;
            const scale = i === 1 ? 1 : 0.72;
            if (Math.abs(dx) > limit + 3.6 * scale || Math.abs(y) > height + 6 * scale) continue;
            visible.push(name);
            if (Math.abs(dx) < limit && Math.abs(y) < height) {
                offsets.push(dx);
                expected.push(i === 1 ? jade : blue);
            }
        }
        if (!visible.length) {
            offsets.push(0);
            expected.push(clear);
        }
        return { x, y, limit, visible, offsets, expected, v: visible.length ? (1 - y / height) / 2 : 0.5,
            message: 'Camera (' + x.toFixed(2) + ', ' + y.toFixed(2) + ') · Zoom ' + (fitted / limit).toFixed(2) + '×' };
    }

    function viewTop() {
        const header = document.querySelector('header').getBoundingClientRect().bottom;
        return panel.hasAttribute('data-focused')
            ? Math.max(header, document.querySelector('dl').getBoundingClientRect().bottom) : header;
    }

    async function observe(mode) {
        const focusing = mode === 'focus';
        panel.toggleAttribute('data-focused', focusing || (mode === 'move' && compactMove));
        const aspect = camera.camera.aspect;
        const bottom = document.querySelector('footer').getBoundingClientRect().top;
        const available = Math.max(64, bottom - innerHeight / 2 - 12);
        const fit = Math.max(10 * aspect, 11, 3 * innerHeight * aspect / available);
        const pan = target.value === 'camera', zooming = target.value === 'zoom';
        fitted = fit;
        // Snapshot the requested layout. Further pointer samples wait for the next draw.
        const frameLayout = layout;
        const edited = zooming && frameLayout !== home;
        if (zooming && applied !== frameLayout) {
            frameLayout.forEach(({ x, y, z }, i) => renderers[i].node.setPosition(x, y, z));
            applied = frameLayout;
        }
        const translated = edited || focusing || mode === 'drag' || mode === 'anchor' || mode === 'move';
        const bounded = boundedExtent(extent ?? fit, fit, extent);
        let pose;
        if (focusing) {
            const view = focusView(focusBounds, innerWidth, innerHeight, viewTop(), bottom);
            position = view.position;
            pose = { limit: view.limit };
        } else if (mode === 'move') pose = { limit: extent };
        else if (mode === 'drag' || mode === 'anchor') pose = { limit: bounded };
        else if (zooming) pose = zoomPose(mode, fit, bounded);
        else pose = pan ? moveCamera(mode, fit) : moveObjects(mode, fit);
        const limit = pose.limit ?? fit;
        if (translated) {
            position ??= { x: origin.x, y: origin.y };
            if (edited) {
                camera.node.setPosition(position.x, position.y, origin.z);
                pose = editedPose(frameLayout, names, position, limit, aspect, [blue, jade, blue]);
                pose.message = 'Kéo để pan · Lăn để zoom · Shift + kéo để khoanh vùng';
            } else pose = translatedPose(limit, aspect);
        }
        extent = limit;
        camera.orthoHeight = limit / aspect;
        // A tiny crystal's center pixel can cover a different facet or miss it
        // entirely. Probe a known clear column and still check every submission.
        if (translated && 5.184 * gl.drawingBufferWidth / (2 * limit) < 8) {
            const margin = 3.6 + 2 * limit / gl.drawingBufferWidth;
            const clearColumn = [-0.75, -0.25, 0.25, 0.75].map(u => u * limit)
                .find(dx => frameLayout.every(p => Math.abs(p.x - position.x - dx) > margin));
            if (clearColumn !== undefined) {
                pose.offsets = [clearColumn];
                pose.rows = [0.5];
                pose.expected = [clear];
            }
        }
        const { visible, offsets, expected, message } = pose;
        const count = visible.length;
        const expectedTransforms = edited ? transforms.map((original, i) => {
            const matrix = original.clone();
            matrix.m12 = frameLayout[i].x;
            matrix.m13 = frameLayout[i].y;
            return matrix;
        }) : transforms;
        const submitted = [];
        const restore = traceDraws(device.commandBuffer, owners, submitted);
        try {
            await new Promise((resolve, reject) => director.once(Director.EVENT_AFTER_RENDER, () => {
                try {
                    // A resize can land between the input and the next render.
                    // Its scheduled refresh owns the new projection.
                    if (aspect !== camera.camera.aspect) { resolve(); return; }
                    const { numDrawCalls: draws, numTris: triangles } = device.queue;
                    if ((pan && Math.abs(camera.node.worldPosition.x - pose.x) > 0.0001) ||
                        (translated && (Math.abs(camera.node.worldPosition.x - pose.x) > 0.0001 ||
                            Math.abs(camera.node.worldPosition.y - pose.y) > 0.0001)) ||
                        (zooming && !translated && !cc.Mat4.equals(camera.node.worldMatrix, cameraTransform)) ||
                        ((pan || zooming) &&
                        renderers.some((r, i) => !cc.Mat4.equals(r.node.worldMatrix, expectedTransforms[i])))) {
                        throw Error('Camera or stationary transform mismatch: ' + mode);
                    }
                    const zoom = zooming && !translated ? measureZoom(gl, limit, camera.orthoHeight) : undefined;
                    const pixels = offsets.map((offset, i) => pixel(offset, limit, pose.rows?.[i] ?? pose.v));
                    if (gl.getError() !== gl.NO_ERROR) throw Error('WebGL2 readback failed');
                    if (draws !== count || triangles !== 17 * count ||
                        submitted.sort().join() !== [...visible].sort().join()) {
                        throw Error(mode + ' submissions: ' + submitted + ' / ' + draws + ' / ' + triangles);
                    }
                    pixels.forEach((rgb, i) => {
                        if (rgb.some((c, k) => Math.abs(c - expected[i][k]) > 1)) {
                            throw Error(mode + ' pixel ' + i + ': ' + rgb);
                        }
                    });
                    renderers.forEach((r, i) => checkOwner(cc, gl, r, initial[i]));
                    const view = translated ? { x: pose.x, y: pose.y, limit, bufferHeight: gl.drawingBufferHeight } : undefined;
                    const positions = edited ? renderers.map(r => [r.node.worldPosition.x, r.node.worldPosition.y]) : undefined;
                    result.frames.push({ mode, view, positions, frame: director.getTotalFrames(), submitted, draws, triangles, pixels, zoom });
                    if (result.frames.length > buttons.length) result.frames.shift();
                    selection?.update(submitted, frameLayout);
                    gapPreview.paint();
                    document.querySelector('#draws').textContent = draws;
                    document.querySelector('#triangles').textContent = triangles;
                    document.querySelector('#resources').textContent = 'Giữ nguyên';
                    document.querySelector('#measure').hidden = !zoom;
                    if (zoom) document.querySelector('#width').textContent = zoom.span + ' px';
                    status.textContent = zoom ? message + ' · orthoHeight ' + zoom.height.toFixed(2) : message;
                    buttons.forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === mode));
                    resolve();
                } catch (error) { reject(error); }
            }));
        } finally { restore(); }
    }

    function selectGroup(group) {
        target.value = group;
        moveButton.hidden = focusButton.hidden = group !== 'zoom';
        for (const id of ['zoom', 'camera', 'objects']) {
            document.getElementById(id).hidden = id !== group;
        }
        document.querySelector('#measure').hidden = group !== 'zoom';
        if (group !== 'camera') camera.node.setPosition(origin);
        if (group !== 'objects') renderers.forEach((r, i) => r.node.setPosition((i - 1) * 7, 0, 0));
    }

    if (document.documentElement.hasAttribute('data-verify')) {
        for (const button of buttons) {
            if (target.value !== button.parentElement.id) selectGroup(button.parentElement.id);
            await observe(button.dataset.mode);
        }
        result.phase = 'verified';
        return;
    }
    // Serialize resize and button events so only one observer wraps a draw.
    let current = 'fit', running = false, pending = false;
    const pendingPicks = [];
    const moves = createMoveHistory(home);
    const undoButton = document.querySelector('#undo');
    const redoButton = document.querySelector('#redo');
    function syncHistory() {
        undoButton.disabled = !moves.canUndo;
        redoButton.disabled = !moves.canRedo;
    }
    function commitMove(next, event) {
        moves.record(next, event);
        syncHistory();
    }
    const previewFrame = createPreviewFrame({
        fits(bounds) {
            const bottom = document.querySelector('footer').getBoundingClientRect().top;
            return drag.active || fitsView(bounds, { position: position ?? origin, limit: extent },
                innerWidth, innerHeight, viewTop(), bottom);
        },
        capture: () => ({ position, extent, compactMove: panel.hasAttribute('data-focused') }),
        focus: frameBounds,
        restore(view) {
            // Replaying a fit preset would measure a different toolbar after cancel.
            ({ position, extent, compactMove } = view);
            current = 'move';
            refresh().catch(fail);
        },
    });
    bindPreviewPreference(document.querySelector('#autoFrame'), previewFrame);
    function clearPreview(restore = false) {
        gapPreview.clear();
        previewFrame.clear(restore);
    }
    const numericForm = bindNumericMove(document.querySelector('#offsetForm'),
        document.querySelector('#worldPosition'), applyCoordinates, previewGap);
    function discardGapDraft() {
        if (gapPreview.active) numericForm.clear();
    }
    function cancelGap() {
        numericForm.clear(true);
        panel.focus({ preventScroll: true });
    }
    document.querySelector('#cancelGap').onclick = cancelGap;
    const alignment = document.querySelector('#alignment');
    const alignButtons = [...alignment.querySelectorAll('[data-align]')];
    const spacingButtons = [...alignment.querySelectorAll('[data-distribute]')];
    const spacingStatus = document.querySelector('#spacingStatus');
    function clearSpacing() {
        spacingStatus.textContent = '';
    }
    function syncDistribution(count, lock) {
        clearSpacing();
        for (const button of spacingButtons) {
            button.hidden = count < 3;
            button.disabled = !canDistribute(count, button.dataset.distribute, lock);
        }
    }
    document.querySelector('#offsetForm').addEventListener('input', clearSpacing);
    function spacingResult(indices, axis, spacing) {
        return distributeSelection(layout, indices, selection.bounds, axis, canvas.dataset.axis, spacing);
    }
    function previewGap(spacing, restore = true) {
        if (!spacing || !canvas.hasAttribute('data-move')) return clearPreview(restore);
        clearSpacing();
        const indices = selection.selectedIndices();
        const proposal = spacingResult(indices, spacing.axis, spacing);
        if (!proposal.guide) return clearPreview(true);
        gapPreview.show(proposal, indices);
        previewFrame.update(combinedBounds(selection.bounds(layout, indices), selection.bounds(proposal.layout, indices)));
    }
    function applySpacing(axis, spacing) {
        if (!canEdit() || !canvas.hasAttribute('data-move')) return false;
        const result = spacingResult(selection.selectedIndices(), axis, spacing);
        if (spacing) clearPreview();
        else discardGapDraft();
        if (result.gap === undefined) return false;
        if (result.gap < 0) {
            spacingStatus.textContent = 'Thiếu chỗ theo ' + axis.toUpperCase() + '. Hãy kéo hai mép ra xa hơn.';
            return false;
        }
        const changed = applyEdit(result.layout);
        if (changed && !spacing) numericForm.clear();
        const gap = result.gap.toLocaleString('vi-VN', { maximumFractionDigits: 4 });
        spacingStatus.textContent = (changed ? 'Đã chia đều ' : 'Đã đều sẵn theo ') +
            axis.toUpperCase() + ' · Khoảng cách ' + gap;
        return true;
    }
    for (const button of spacingButtons) {
        button.onclick = () => applySpacing(button.dataset.distribute);
    }
    for (const button of alignButtons) {
        button.onclick = () => {
            if (!canEdit() || !canvas.hasAttribute('data-move')) return;
            clearSpacing();
            discardGapDraft();
            const next = alignSelection(layout, selection.selectedIndices(), selection.bounds,
                button.dataset.align, canvas.dataset.axis);
            if (applyEdit(next)) numericForm.clear();
        };
    }
    function applyCoordinates(values, mode) {
        if (mode === 'gap') return applySpacing(values.axis, values);
        if (!canEdit() || !canvas.hasAttribute('data-move') || !selection.hasSelection) return false;
        const indices = selection.selectedIndices();
        const axis = canvas.dataset.axis;
        const next = mode === 'world'
            ? positionSelection(layout, indices, values, axis, selection.bounds(layout, indices))
            : offsetSelection(layout, indices, values, axis);
        return applyEdit(next);
    }
    function syncPosition() {
        const indices = selection.selectedIndices();
        const group = indices.length > 1;
        const point = group ? selection.bounds(layout, indices).center : layout[indices[0]];
        numericForm.updatePosition(point, group);
        alignment.hidden = !group;
        syncDistribution(indices.length, canvas.dataset.axis);
    }
    function selectAxis(axis) {
        numericForm.setAxis(axis);
        syncDistribution(selection?.selectedIndices().length ?? 0, axis);
        for (const button of alignButtons) button.disabled = !canAlign(button.dataset.align, axis);
        canvas.dataset.axis = axis;
        if (gapPreview.active) numericForm.updatePreview();
        for (const button of axisButtons) {
            button.setAttribute('aria-pressed', String(button.value === axis));
        }
    }
    function movementOptions() {
        return { step: Number(snapStep.value), axis: canvas.dataset.axis };
    }
    function updateStepHint() {
        const distance = nudgeStep(Number(snapStep.value));
        document.querySelector('#keyStep').textContent = distance.toLocaleString('vi-VN');
    }
    snapStep.addEventListener('change', updateStepHint);
    function resetMovement() {
        numericForm.reset();
        moves.reset();
        syncHistory();
        selectAxis('xy');
        snapStep.value = '0';
        updateStepHint();
    }
    function setMove(enabled) {
        clearSpacing();
        if (!enabled) numericForm.reset();
        moveButton.setAttribute('aria-pressed', String(enabled));
        canvas.toggleAttribute('data-move', enabled);
        panel.toggleAttribute('data-move', enabled);
    }
    function syncTools() {
        moveButton.disabled = focusButton.disabled = !selection.hasSelection;
        if (!selection.hasSelection) setMove(false);
    }
    function applyPick(action) {
        const changed = action();
        if (!changed) return;
        numericForm.reset();
        syncPosition();
        if (current === 'focus') {
            current = 'drag';
            panel.removeAttribute('data-focused');
        }
        syncTools();
    }
    function requestPick(action) {
        // Input may arrive before the latest camera projection has rendered.
        if (running) pendingPicks.push(action);
        else applyPick(action);
    }
    async function refresh() {
        syncPosition();
        if (running) { pending = true; return; }
        running = true;
        result.phase = 'loading';
        moveButton.disabled = focusButton.disabled = true;
        target.disabled = running;
        buttons.forEach(b => { b.disabled = true; });
        do {
            pending = false;
            await observe(current);
        } while (pending);
        for (const action of pendingPicks.splice(0)) applyPick(action);
        buttons.forEach(b => { b.disabled = false; });
        target.disabled = false;
        syncTools();
        running = false;
        result.phase = 'verified';
    }
    // Return shortcuts to the viewer after using a selector. The game canvas consumes keydown.
    canvas.addEventListener('pointerdown', event => {
        if (event.isPrimary && event.button === 0) panel.focus({ preventScroll: true });
    });
    resetMovement();
    for (const button of axisButtons) {
        button.onclick = () => selectAxis(button.value);
    }
    selection = createSelection(cc, camera.camera, renderers, canvas);
    const enabled = () => target.value === 'zoom' && !result.error && !!fitted;
    canvas.toggleAttribute('data-pan', true);
    const drag = bindDrag(canvas, enabled, (dx, dy) => {
        previewFrame.interrupt();
        position = panBy(position ?? origin, dx, dy, extent, canvas.getBoundingClientRect().width);
        current = 'drag';
        refresh().catch(fail);
    }, {
        beginMove(event) {
            if (!canvas.hasAttribute('data-move')) return null;
            const indices = selection.moveIndices(event, result.frames.at(-1).submitted);
            if (!indices.length) return null;
            discardGapDraft();
            const start = layout, previous = current;
            compactMove = panel.hasAttribute('data-focused');
            const width = canvas.getBoundingClientRect().width;
            // A drag keeps its press-time axis, grid step and camera scale.
            const options = movementOptions();
            const translation = beginTranslation(start, indices, extent, width, next => {
                layout = next;
                current = next === start ? previous : 'move';
                refresh().catch(fail);
            }, options);
            const preview = withSnapGuide(translation, event, options, width / (2 * extent));
            return { ...preview, commit: () => commitMove(layout) };
        },
        pick: event => requestPick(() => selection.pick(event, result.frames.at(-1).submitted)),
        preview(corners) {
            if (corners) discardGapDraft();
            selection.preview(corners);
        },
        selectBox: corners => requestPick(() => selection.selectBox(corners)),
    });
    function frameBounds(bounds) {
        focusBounds = bounds;
        current = 'focus';
        refresh().catch(fail);
    }
    function focusSelected() {
        if (!enabled() || running || !selection.hasSelection || canvas.dataset.dragging === 'move') return;
        drag.stop();
        if (gapPreview.active) previewFrame.frame();
        else frameBounds(selection.bounds(layout));
    }
    moveButton.onclick = () => {
        drag.stop();
        setMove(!canvas.hasAttribute('data-move'));
    };
    focusButton.onclick = focusSelected;
    function showMove(next) {
        discardGapDraft();
        compactMove = panel.hasAttribute('data-focused');
        layout = next;
        current = 'move';
        refresh().catch(fail);
    }
    function nudge(event) {
        // Accumulate from the requested layout even while a draw is in flight.
        const next = nudgeSelection(layout, selection.selectedIndices(), event.key, movementOptions());
        applyEdit(next, event);
    }
    function canEdit() {
        return enabled() && !drag.active && !pendingPicks.length;
    }
    function applyEdit(next, event) {
        if (next === layout) return false;
        commitMove(next, event);
        showMove(next);
        return true;
    }
    function replay(command) {
        if (!canEdit()) return;
        const next = command === 'undo' ? moves.undo() : moves.redo();
        if (!next) return;
        syncHistory();
        showMove(next);
    }
    undoButton.onclick = () => replay('undo');
    redoButton.onclick = () => replay('redo');
    window.addEventListener('keyup', event => {
        if (event.key.startsWith('Arrow')) moves.endGroup();
    }, true);
    window.addEventListener('pointerdown', moves.endGroup, true);
    window.addEventListener('blur', moves.endGroup);
    document.addEventListener('visibilitychange', moves.endGroup);
    window.addEventListener('keydown', event => {
        if (gapPreview.active && event.key === 'Escape' && !event.isComposing && !event.defaultPrevented) {
            event.preventDefault();
            cancelGap();
            return;
        }
        if (!canEdit()) return;
        const command = historyCommand(event);
        if (command) {
            event.preventDefault();
            replay(command);
            return;
        }
        if (canvas.hasAttribute('data-move') && selection.hasSelection) {
            if (isNudgeKey(event)) {
                event.preventDefault();
                nudge(event);
                return;
            }
            if (isViewerKey(event, 'x') || isViewerKey(event, 'y')) {
                event.preventDefault();
                const axis = event.key.toLowerCase();
                selectAxis(canvas.dataset.axis === axis ? 'xy' : axis);
                return;
            }
        }
        if (!focusButton.disabled && isFocusKey(event)) {
            event.preventDefault();
            focusSelected();
        }
    });
    function resetInput() {
        previewFrame.interrupt();
        drag.stop();
        position = undefined;
        camera.node.setPosition(origin);
        document.querySelector('#measure').hidden = target.value !== 'zoom';
        canvas.toggleAttribute('data-pan', target.value === 'zoom');
    }
    canvas.addEventListener('wheel', event => {
        if (!enabled()) return;
        const next = wheelExtent(extent, fitted, event, canvas.clientHeight);
        if (next === extent) return;
        const rect = canvas.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        event.preventDefault();
        previewFrame.interrupt();
        const center = anchoredPosition(position ?? origin, extent, next, event, rect, camera.camera.aspect);
        // Reuse the translated view for off-center input. Only a stationary
        // camera can use the original center-scanline measurement.
        if (position || center.x !== origin.x || center.y !== origin.y) position = center;
        extent = next;
        current = position ? 'anchor' : 'wheel';
        refresh().catch(fail);
    }, { passive: false, capture: true });
    target.onchange = () => {
        resetInput();
        resetMovement();
        layout = applied = home;
        selection.clear();
        selectGroup(target.value);
        current = document.getElementById(target.value).querySelector('[data-mode]').dataset.mode;
        refresh().catch(fail);
    };
    for (const button of buttons) {
        button.onclick = () => {
            resetInput();
            current = button.dataset.mode;
            if (current === 'reset') {
                resetMovement();
                layout = home;
                selection.clear();
            }
            refresh().catch(fail);
        };
    }
    addEventListener('resize', () => requestAnimationFrame(() => {
        if (previewFrame.resize()) return;
        if (gapPreview.active && !previewFrame.automatic) {
            // Repaint at the current horizontal extent. Replaying a previous
            // focus or fit preset would move a manually positioned camera.
            compactMove = panel.hasAttribute('data-focused');
            current = 'move';
        }
        refresh().catch(fail);
    }));
    await refresh();
    const nodes = renderers.map(renderer => renderer.node);
    bindLayoutExport(document.querySelector('#exportLayout'), document.querySelector('#exportStatus'),
        () => serializeLayout(scene, nodes, moves.committed));
    bindLayoutImport(document.querySelector('#importLayout'), document.querySelector('#layoutFile'),
        document.querySelector('#exportStatus'), () => canEdit() ? moves.committed : null,
        (json, committed) => {
            const next = parseLayout(json, scene, nodes, home, committed);
            // No-op and invalid files must not disturb a draft or redo history.
            if (next === committed) return false;
            return applyEdit(next);
        });
}

function fail(error) {
    status.textContent = result.error = error.message;
    result.phase = 'failed';
}
start().catch(fail);
