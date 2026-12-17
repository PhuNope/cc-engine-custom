// Dedicated single-quad world pass. The authored cc.Sprite is a descriptor,
// never a second Canvas draw. Camera and owner transforms stay live in Cocos.
const vertex = `#version 300 es
uniform mat4 clipFromLocal;
uniform vec4 bounds;
out vec2 uv;
void main() {
    vec2 corner = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1));
    uv = vec2(corner.x, 1.0 - corner.y);
    gl_Position = clipFromLocal * vec4((corner - bounds.zw) * bounds.xy, 0., 1.);
}`;
const fragment = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D imageTexture;
uniform vec4 tint;
out vec4 result;
void main() { result = texture(imageTexture, uv) * tint; }`;

function createProgram(gl) {
    const program = gl.createProgram();
    try {
        for (const [kind, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
            const shader = gl.createShader(kind);
            try {
                gl.shaderSource(shader, source);
                gl.compileShader(shader);
                if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error('Sprite shader compilation');
                gl.attachShader(program, shader);
            } finally { gl.deleteShader(shader); }
        }
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('Sprite shader link');
        return program;
    } catch (error) {
        gl.deleteProgram(program);
        throw error;
    }
}

// The Engine maintains a GL state cache. Restore the actual values even on
// a failed pass, including the binding on unit zero and the prior active unit.
export function withSpriteState(gl, draw) {
    const param = key => gl.getParameter(key);
    const flags = [gl.DEPTH_TEST, gl.STENCIL_TEST, gl.SCISSOR_TEST, gl.CULL_FACE, gl.BLEND];
    const enabled = flags.map(flag => gl.isEnabled(flag));
    const program = param(gl.CURRENT_PROGRAM), vao = param(gl.VERTEX_ARRAY_BINDING);
    const framebuffer = param(gl.DRAW_FRAMEBUFFER_BINDING);
    const viewport = param(gl.VIEWPORT), mask = param(gl.COLOR_WRITEMASK);
    const equation = [param(gl.BLEND_EQUATION_RGB), param(gl.BLEND_EQUATION_ALPHA)];
    const blend = [param(gl.BLEND_SRC_RGB), param(gl.BLEND_DST_RGB), param(gl.BLEND_SRC_ALPHA), param(gl.BLEND_DST_ALPHA)];
    const active = param(gl.ACTIVE_TEXTURE);
    gl.activeTexture(gl.TEXTURE0);
    const bound = param(gl.TEXTURE_BINDING_2D), sampler = param(gl.SAMPLER_BINDING);
    try {
        for (const flag of flags) gl.disable(flag);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
        gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
        gl.colorMask(true, true, true, true);
        gl.enable(gl.BLEND);
        gl.blendEquation(gl.FUNC_ADD);
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        draw();
    } finally {
        gl.bindTexture(gl.TEXTURE_2D, bound);
        gl.bindSampler(0, sampler);
        gl.activeTexture(active);
        gl.bindVertexArray(vao);
        gl.useProgram(program);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, framebuffer);
        gl.viewport(...viewport);
        gl.colorMask(...mask);
        gl.blendEquationSeparate(...equation);
        gl.blendFuncSeparate(...blend);
        flags.forEach((flag, i) => enabled[i] ? gl.enable(flag) : gl.disable(flag));
    }
}

export function unpack(buffer, uuid) {
    if (buffer.byteLength < 48 || buffer.byteLength > 44 + 1024 * 1024 * 4
        || new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(buffer, 0, 36)) !== uuid) {
        throw new Error('SpriteFrame identity');
    }
    const view = new DataView(buffer);
    const width = view.getUint32(36), height = view.getUint32(40);
    if (!width || width > 1024 || !height || height > 1024 || buffer.byteLength !== 44 + width * height * 4) {
        throw new Error('SpriteFrame dimensions');
    }
    return { width, height, pixels: new Uint8Array(buffer, 44) };
}

export function prepareSprite(cc, table, buffer) {
    const device = cc.director.root.device;
    if (device.gfxAPI !== cc.gfx.API.WEBGL2) throw new Error('Sprite requires WebGL2');
    const index = table.findIndex(item => item.__type__ === 'cc.Sprite');
    const record = table[index], id = record.node.__id__, owner = table[id];
    const child = table[1]._children.findIndex(ref => ref.__id__ === id);
    if (child < 0) throw new Error('Missing Sprite owner');
    // Keep table indices intact. Deserialize the Sprite separately so its UI
    // material lifecycle never runs on this Canvas-free world node.
    owner._components = owner._components.filter(ref => ref.__id__ !== index);
    const details = new cc.Details();
    const sprite = cc.deserialize({ ...record, node: null }, details);
    if (!(sprite instanceof cc.Sprite) || details.uuidList.length !== 1 || details.uuidObjList[0] !== sprite
        || details.uuidPropList[0] !== '_spriteFrame' || details.uuidList[0] !== record._spriteFrame.__uuid__) {
        throw new Error('Unexpected SpriteFrame binding');
    }
    const { width, height, pixels } = unpack(buffer, details.uuidList[0]);
    const texture = new cc.Texture2D();
    texture.reset({ width, height });
    texture.uploadData(pixels);
    const frame = new cc.SpriteFrame();
    frame.texture = texture;
    sprite[details.uuidPropList[0]] = frame;
    if (sprite.spriteFrame !== frame || frame.texture !== texture) throw new Error('SpriteFrame upload');
    return scene => install(cc, scene, scene.children[child], sprite);
}

function install(cc, scene, owner, sprite) {
    const camera = scene.getComponentInChildren(cc.Camera);
    const ui = owner.getComponent(cc.UITransform);
    const gl = cc.director.root.device.gl;
    const texture = sprite.spriteFrame.getGFXTexture()?.gpuTexture?.glTexture;
    if (!camera?.camera || !ui || !texture || !gl.isTexture(texture)) throw new Error('Sprite runtime binding');
    const program = createProgram(gl), vao = gl.createVertexArray(), sampler = gl.createSampler();
    gl.samplerParameteri(sampler, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.samplerParameteri(sampler, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    const matrix = new cc.Mat4(), values = new Float32Array(16);
    const uniform = name => gl.getUniformLocation(program, name);
    const mvp = uniform('clipFromLocal'), bounds = uniform('bounds'), tint = uniform('tint'), image = uniform('imageTexture');
    const render = () => {
        if (!owner.activeInHierarchy || !camera.enabledInHierarchy || !(owner.layer & camera.visibility)) return;
        cc.Mat4.multiply(matrix, camera.camera.matViewProj, owner.worldMatrix);
        cc.Mat4.toArray(values, matrix);
        const color = sprite.color;
        withSpriteState(gl, () => {
            gl.useProgram(program);
            gl.bindVertexArray(vao);
            gl.bindSampler(0, sampler);
            gl.bindTexture(gl.TEXTURE_2D, texture);
            gl.uniform1i(image, 0);
            gl.uniformMatrix4fv(mvp, false, values);
            gl.uniform4f(bounds, ui.width, ui.height, ui.anchorX, ui.anchorY);
            gl.uniform4f(tint, color.r / 255, color.g / 255, color.b / 255, color.a / 255);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        });
    };
    cc.director.on(cc.Director.EVENT_AFTER_RENDER, render);
    addEventListener('pagehide', () => {
        cc.director.off(cc.Director.EVENT_AFTER_RENDER, render);
        gl.deleteSampler(sampler);
        gl.deleteVertexArray(vao);
        gl.deleteProgram(program);
        sprite.spriteFrame.texture.destroy();
        sprite.spriteFrame.destroy();
    }, { once: true });
}
