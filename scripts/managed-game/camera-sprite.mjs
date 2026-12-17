import { MAX_INSTANCES, decodeTextures, spriteLayout, textureRuns } from './sprite-layout.mjs';

// Dedicated instanced world pass. The authored cc.Sprite is a descriptor,
// never a second Canvas draw. Camera and owner transforms stay live in Cocos.
const vertex = `#version 300 es
uniform mat4 clipFromLocal[${MAX_INSTANCES}];
uniform vec4 geometry[${MAX_INSTANCES}];
uniform vec4 colors[${MAX_INSTANCES}];
out vec4 tint;
out vec2 uv;
void main() {
    vec2 corner = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1));
    uv = vec2(corner.x, 1.0 - corner.y);
    tint = colors[gl_InstanceID];
    vec4 bounds = geometry[gl_InstanceID];
    gl_Position = clipFromLocal[gl_InstanceID] * vec4((corner - bounds.zw) * bounds.xy, 0., 1.);
}`;
const fragment = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D imageTexture;
in vec4 tint;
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
    return decodeTextures(new Uint8Array(buffer), [uuid]).get(uuid);
}

function bindDescriptor(cc, draw, frame) {
    const { record, uuid } = draw;
    // Leave only the UITransform in the live scene. The world pass owns
    // Sprite and Sorting2D semantics, without activating the UI batcher.
    const details = new cc.Details();
    const sprite = cc.deserialize({ ...record, node: null }, details);
    if (!(sprite instanceof cc.Sprite) || details.uuidList.length !== 1 || details.uuidObjList[0] !== sprite
        || details.uuidPropList[0] !== '_spriteFrame' || details.uuidList[0] !== uuid) {
        throw new Error('Unexpected SpriteFrame binding');
    }
    sprite[details.uuidPropList[0]] = frame;
    if (sprite.spriteFrame !== frame) throw new Error('SpriteFrame binding failed');
    return { child: draw.child, color: sprite.color };
}

function upload(cc, { width, height, pixels }) {
    const texture = new cc.Texture2D();
    texture.reset({ width, height });
    texture.uploadData(pixels);
    const frame = new cc.SpriteFrame();
    frame.texture = texture;
    return frame;
}

export function prepareSprite(cc, table, buffer) {
    const device = cc.director.root.device;
    if (device.gfxAPI !== cc.gfx.API.WEBGL2) throw new Error('Sprite requires WebGL2');
    const draws = spriteLayout(table);
    const sources = decodeTextures(new Uint8Array(buffer), draws.map(draw => draw.uuid));
    const frames = new Map();
    for (const [id, source] of sources) frames.set(id, upload(cc, source));
    const runs = textureRuns(draws).map(({ uuid, items }) => {
        const frame = frames.get(uuid);
        const descriptors = items.map(draw => {
            draw.owner._components = draw.owner._components.filter(ref => table[ref.__id__].__type__ === 'cc.UITransform');
            return bindDescriptor(cc, draw, frame);
        });
        return { frame, descriptors };
    });
    return scene => install(cc, scene, runs, frames);
}

function liveBatch(cc, scene, gl, { frame, descriptors }) {
    const texture = frame.getGFXTexture()?.gpuTexture?.glTexture;
    if (!texture || !gl.isTexture(texture)) throw new Error('Sprite texture unavailable');
    const items = descriptors.map(({ child, color }) => {
        const owner = scene.children[child], ui = owner?.getComponent(cc.UITransform);
        if (!ui) throw new Error('Missing live Sprite UITransform');
        return { owner, ui, color };
    });
    return { texture, items };
}

function install(cc, scene, runs, frames) {
    const camera = scene.getComponentInChildren(cc.Camera);
    if (!camera?.camera) throw new Error('Missing Sprite Camera');
    const gl = cc.director.root.device.gl;
    const batches = runs.map(run => liveBatch(cc, scene, gl, run));
    const program = createProgram(gl), vao = gl.createVertexArray(), sampler = gl.createSampler();
    gl.samplerParameteri(sampler, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.samplerParameteri(sampler, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    const matrix = new cc.Mat4();
    const matrices = new Float32Array(MAX_INSTANCES * 16);
    const geometry = new Float32Array(MAX_INSTANCES * 4), colors = new Float32Array(MAX_INSTANCES * 4);
    const uniform = name => gl.getUniformLocation(program, name);
    const mvp = uniform('clipFromLocal[0]'), bounds = uniform('geometry[0]');
    const tint = uniform('colors[0]'), image = uniform('imageTexture');
    const draw = batch => {
        let count = 0;
        for (const { owner, ui, color } of batch.items) {
            if (!owner.activeInHierarchy || !(owner.layer & camera.visibility)) continue;
            cc.Mat4.multiply(matrix, camera.camera.matViewProj, owner.worldMatrix);
            cc.Mat4.toArray(matrices, matrix, count * 16);
            const i = count * 4;
            geometry[i] = ui.width;
            geometry[i + 1] = ui.height;
            geometry[i + 2] = ui.anchorX;
            geometry[i + 3] = ui.anchorY;
            colors[i] = color.r / 255;
            colors[i + 1] = color.g / 255;
            colors[i + 2] = color.b / 255;
            colors[i + 3] = color.a / 255;
            count++;
        }
        if (!count) return;
        gl.bindTexture(gl.TEXTURE_2D, batch.texture);
        gl.uniformMatrix4fv(mvp, false, matrices, 0, count * 16);
        gl.uniform4fv(bounds, geometry, 0, count * 4);
        gl.uniform4fv(tint, colors, 0, count * 4);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
    };
    const pass = () => {
        gl.useProgram(program);
        gl.bindVertexArray(vao);
        gl.bindSampler(0, sampler);
        gl.uniform1i(image, 0);
        for (const batch of batches) draw(batch);
    };
    const render = () => {
        if (camera.enabledInHierarchy) withSpriteState(gl, pass);
    };
    cc.director.on(cc.Director.EVENT_AFTER_RENDER, render);
    addEventListener('pagehide', () => {
        cc.director.off(cc.Director.EVENT_AFTER_RENDER, render);
        gl.deleteSampler(sampler);
        gl.deleteVertexArray(vao);
        gl.deleteProgram(program);
        for (const frame of frames.values()) {
            frame.texture.destroy();
            frame.destroy();
        }
    }, { once: true });
}
