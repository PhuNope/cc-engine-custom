// Optional editor-only interaction sample. Coordinates are CSS pixels relative
// to the bottom left of the visible part of GameCanvas, matching Cocos input.
export function visibleArea(rect, width, height) {
    const left = Math.max(0, rect.left), bottom = Math.min(height, rect.bottom);
    const w = Math.min(width, rect.right) - left, h = bottom - Math.max(0, rect.top);
    if (w <= 0 || h <= 0) return null;
    const unit = Math.max(1, Math.floor(Math.min(w, h) / 110));
    return { w, h, unit, rect, offsetX: left - rect.left, offsetY: rect.bottom - bottom };
}

export function pointer(location, dpr, area) {
    return { x: location.x / dpr - area.offsetX, y: location.y / dpr - area.offsetY };
}

export function advance(position, keys, dt, { w, h, unit }) {
    if (!position || keys.has(32)) return { x: w / 2, y: h / 2 };
    const held = (a, b) => Number(keys.has(a) || keys.has(b));
    const dx = held(68, 39) - held(65, 37), dy = held(87, 38) - held(83, 40);
    const distance = Math.min(w, h) * 0.65 * Math.min(0.05, dt) / (Math.hypot(dx, dy) || 1);
    const clamp = (v, size) => {
        const pad = Math.min(10 * unit, size / 2);
        return Math.max(pad, Math.min(size - pad, v));
    };
    return { x: clamp(position.x + dx * distance, w), y: clamp(position.y + dy * distance, h) };
}

// Pixel-art ship, drawn back to front with a small fixed set of rectangles.
// Each row contains color, x, y, width and height in local grid units.
export const hull = [
    ['162942', -3,-6, 7,12], ['162942', -2,6,5,2], ['162942', -1,8,3,2],
    ['162942', -5,-5,11,6], ['162942', -7,-6,15,5], ['162942', -8,-6,17,3],
    ['f57d38', -2,-8,5,3], ['ffdf72', -1,-9,3,4], ['fff7d7', 0,-8,1,3],
    ['84bfdf', -7,-5,15,2], ['e9f7fd', -6,-3,13,1], ['e9f7fd', -5,-2,11,2],
    ['f57d38', -7,-5,2,3], ['f57d38', 6,-5,2,3],
    ['162942', -3,-5,7,5], ['84bfdf', -2,-4,5,9], ['e9f7fd', -2,0,5,5],
    ['e9f7fd', -1,5,3,2], ['ffdf72', 0,7,1,2], ['ffffff', 0,-3,1,4],
    ['162942', -1,0,3,4], ['35e3cc', -1,1,3,2], ['d2fffa', -1,2,1,1],
].map(([hex, ...rect]) => [hex.match(/../g).map(v => parseInt(v, 16) / 255), ...rect]);

// Run after the Camera pass and before device.present(). Restore every
// touched WebGL state so the Engine's state cache stays valid next frame.
export function paintPilot(gl, area, position) {
    const { rect, unit, offsetX, offsetY } = area;
    const sx = gl.drawingBufferWidth / rect.width, sy = gl.drawingBufferHeight / rect.height;
    const x = v => Math.round((position.x + offsetX + (v - 0.5) * unit) * sx);
    const y = v => Math.round((position.y + offsetY + v * unit) * sy);
    const box = gl.getParameter(gl.SCISSOR_BOX), enabled = gl.isEnabled(gl.SCISSOR_TEST);
    const color = gl.getParameter(gl.COLOR_CLEAR_VALUE), mask = gl.getParameter(gl.COLOR_WRITEMASK);
    const target = gl.DRAW_FRAMEBUFFER ?? gl.FRAMEBUFFER;
    const previous = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING ?? gl.FRAMEBUFFER_BINDING);
    try {
        if (previous) gl.bindFramebuffer(target, null);
        gl.enable(gl.SCISSOR_TEST);
        gl.colorMask(true, true, true, true);
        for (const [rgb, left, bottom, w, h] of hull) {
            gl.scissor(x(left), y(bottom), x(left + w) - x(left), y(bottom + h) - y(bottom));
            gl.clearColor(...rgb, 1);
            gl.clear(gl.COLOR_BUFFER_BIT);
        }
    } finally {
        gl.clearColor(...color);
        gl.colorMask(...mask);
        gl.scissor(...box);
        if (!enabled) gl.disable(gl.SCISSOR_TEST);
        if (previous) gl.bindFramebuffer(target, previous);
    }
}

let dispose;
export function setPilotDemo(cc, enabled) {
    if (!enabled) { dispose?.(); dispose = undefined; return; }
    if (dispose) return;
    const { director, Director, input, Input } = cc;
    const gl = director.root.device.gl;
    if (!gl) throw new Error('Pilot requires the Camera WebGL device');
    const node = new cc.Node('Camera V2 Pilot');
    director.getScene().addChild(node);
    const keys = new Set(), subscriptions = [];
    let area, positioned = false, dragging = false;
    const on = (source, type, fn) => {
        source.on(type, fn);
        subscriptions.push(() => source.off(type, fn));
    };
    const moveTo = event => {
        if (!area) return;
        const location = pointer(event.getLocation(), cc.screen.devicePixelRatio, area);
        const { x, y } = advance(location, new Set(), 0, area);
        node.setPosition(x, y, 0);
        positioned = true;
    };
    on(input, Input.EventType.MOUSE_DOWN, e => { dragging = true; moveTo(e); });
    on(input, Input.EventType.MOUSE_MOVE, e => { if (dragging) moveTo(e); });
    on(input, Input.EventType.MOUSE_UP, () => { dragging = false; });
    on(input, Input.EventType.KEY_DOWN, e => {
        keys.add(e.keyCode);
        // Keep short taps visible even when both edges arrive in one batch.
        if (e.keyCode === 32) positioned = false;
        else if (area && positioned) {
            const { x, y } = advance(node.position, keys, 1 / 60, area);
            node.setPosition(x, y, 0);
        }
    });
    on(input, Input.EventType.KEY_UP, e => keys.delete(e.keyCode));
    on(director, Director.EVENT_BEFORE_UPDATE, () => {
        area = visibleArea(gl.canvas.getBoundingClientRect(), innerWidth, innerHeight);
        if (!area) return;
        const { x, y } = advance(positioned ? node.position : null, keys, cc.game.deltaTime, area);
        node.setPosition(x, y, 0);
        positioned = true;
    });
    on(director, Director.EVENT_AFTER_RENDER, () => {
        if (area && positioned) paintPilot(gl, area, node.position);
    });
    dispose = () => {
        for (const off of subscriptions) off();
        node.destroy();
    };
}
