import { validateUi,validateTextureSlices,sliceFor,ninePatches,installResponsive,installAtlas,atlasUv,clipPatch,controlState,controlTint,installControls,installPanels,nativeNodes,effectiveClip,textState,installTexts,emitterState,particlePatches,installParticles } from './runtime-ui.mjs';
import { BEFORE_OPAQUE, AFTER_OPAQUE } from './sprite-events.mjs';
import { MAX_INSTANCES, decodeTextures, spriteLayout, spriteGroups, bindProjects, textureRuns } from './sprite-layout.mjs';
import { assertSpriteTarget, compileSpriteResources } from './sprite-resources.mjs';

// Dedicated instanced world pass. The authored cc.Sprite is a descriptor,
// never a second Canvas draw. Camera and owner transforms stay live in Cocos.
const vertex = `#version 300 es
uniform mat4 clipFromLocal[${MAX_INSTANCES}];
uniform vec4 geometry[${MAX_INSTANCES}];
uniform vec4 uvBounds[${MAX_INSTANCES}];
uniform vec4 colors[${MAX_INSTANCES}];
out vec4 tint;
out vec2 uv;
void main() {
    vec2 corner = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1));
    vec4 tex = uvBounds[gl_InstanceID];
    uv = mix(tex.xy, tex.zw, corner);
    tint = colors[gl_InstanceID];
    vec4 bounds = geometry[gl_InstanceID];
    gl_Position = clipFromLocal[gl_InstanceID] * vec4(corner * bounds.xy + bounds.zw, 0., 1.);
}`;
// The selected fragment is called only on
// the filtered redraw, never by the base pass or stencil writer.
export function fragmentSource(project) {
    return `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D imageTexture;
${(project?.samplers ?? []).map(s => 'uniform sampler2D ' + s.name + ';').join('\n')}
${(project?.uniforms ?? []).map(u => 'uniform ' + u.type + ' ' + u.name + ';').join('\n')}
in vec4 tint;
out vec4 result;
uniform int materialMode;
uniform vec4 solidColor;
${project?.source ?? ''}
void main() {
    vec4 source = texture(imageTexture, uv) * tint;
    if (source.a <= 0.0) discard;
    result = source;
    if (materialMode == 1) {
        result = vec4(solidColor.rgb, solidColor.a * source.a);
    } else if (materialMode == 2) {
        float gray = dot(source.rgb, vec3(0.2126, 0.7152, 0.0722));
        result = vec4(vec3(gray), source.a);
    }
    ${project ? `if (materialMode == 3) {
        vec4 custom = frag(source, solidColor);
        result = vec4(custom.rgb, source.a * custom.a);
    }` : ''}
}`;
}

function createProgram(gl, fragment) {
    const program = gl.createProgram();
    if (!program) throw Error('Sprite program allocation');
    try {
        for (const [kind, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
            const shader = gl.createShader(kind);
            if (!shader) throw Error('Sprite shader allocation');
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

// The vertex stage is constant for this module. Key by the exact compiled
// fragment, including its generated interface, never by asset identity.
const contexts = new WeakMap();
const MAX_IDLE_PROGRAMS = 16;

class SpritePrograms {
    entries = new Map();
    idle = new Map();

    constructor(gl) {
        this.gl = gl;
        const lost = () => close(true);
        const hide = () => close(false);
        const close = invalid => {
            gl.canvas?.removeEventListener('webglcontextlost', lost);
            globalThis.removeEventListener?.('pagehide', hide);
            contexts.delete(gl);
            for (const entry of this.entries.values()) {
                entry.invalid = invalid;
                if (!invalid && !entry.users) gl.deleteProgram(entry.program);
            }
            this.entries.clear();
            this.idle.clear();
        };
        gl.canvas?.addEventListener('webglcontextlost', lost);
        globalThis.addEventListener?.('pagehide', hide);
    }

    acquire(fragment) {
        let entry = this.entries.get(fragment);
        const hit=!!entry;let compileMs=0;
        if (!entry) {
            const began=performance.now();
            const program = createProgram(this.gl, fragment);
            compileMs=performance.now()-began;
            const locations = new Map();
            const uniform = name => {
                if (!locations.has(name)) locations.set(name, this.gl.getUniformLocation(program, name));
                return locations.get(name);
            };
            entry = { program, uniform, users: 0, invalid: false };
            this.entries.set(fragment, entry);
        }
        this.idle.delete(fragment);
        entry.users++;
        let released = false;
        return {
            program: entry.program, cacheHit:hit, compileMs,
            uniform: entry.uniform,
            release: () => {
                if (released) return;
                released = true;
                if (--entry.users || entry.invalid) return;
                if (!this.entries.has(fragment)) {
                    this.gl.deleteProgram(entry.program);
                    return;
                }
                this.idle.set(fragment, entry);
                if (this.idle.size > MAX_IDLE_PROGRAMS) {
                    const [oldest, unused] = this.idle.entries().next().value;
                    this.idle.delete(oldest);
                    this.entries.delete(oldest);
                    this.gl.deleteProgram(unused.program);
                }
            },
        };
    }
}

export function acquireSpriteProgram(gl, project) {
    if (gl.isContextLost()) throw Error('Sprite context lost');
    let cache = contexts.get(gl);
    if (!cache) {
        cache = new SpritePrograms(gl);
        contexts.set(gl, cache);
    }
    return cache.acquire(fragmentSource(project));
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

function bindDescriptor(cc, draw, frame,insets) {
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
    return { child: draw.child, color: sprite.color, slice:insets?{insets:{left:frame.insetLeft,right:frame.insetRight,bottom:frame.insetBottom,top:frame.insetTop},width:frame.texture.width,height:frame.texture.height}:null };
}

function upload(cc, { width, height, pixels }) {
    const texture = new cc.Texture2D();
    texture.reset({ width, height });
    texture.uploadData(pixels);
    const frame = new cc.SpriteFrame();
    frame.texture = texture;
    return frame;
}

export function prepareSprite(cc, table, buffer, project = null) {
    const projects = bindProjects(table[0], project);
    const device = cc.director.root.device;
    if (device.gfxAPI !== cc.gfx.API.WEBGL2) throw new Error('Sprite requires WebGL2');
    const draws = spriteLayout(table);
    const groups = spriteGroups(draws, table[0]);
    const resources = compileSpriteResources(groups);
    const ids = draws.map(draw => draw.uuid);
    for (const pass of projects) {
        for (const { uuid } of pass.samplers ?? []) ids.push(uuid);
    }
    const sources = decodeTextures(new Uint8Array(buffer), ids);
    const frames = new Map();
    for (const [id, source] of sources) frames.set(id, upload(cc, source));
    const allFeatures=table[0].renderObjectsV2??(table[0].renderObjectsV1?[{name:"Render Objects",enabled:true,event:"afterTransparent",settings:table[0].renderObjectsV1}]:[]);
    // validateUi must see the authoring feature header, then strip it.
    const ui=validateUi(table);validateTextureSlices(table,sources);
    delete table[0].renderObjectsV1;delete table[0].renderObjectsV2;
    const descriptors = new Map(),sliceFrames=[];
    const atlases=new Map((ui?.flipbooks??[]).map(row=>[row.target,{atlas:row.atlas,clock:0,frame:0}]));
    const clips=new Map((ui?.clips??[]).map(row=>[row.target,row.rect]));
    const controlSpecs=new Map((ui?.controls??[]).map(row=>[row.target,row.control]));
    const controls=new Map();
    const panels=new Map((ui?.panels??[]).map(row=>[row.target,{spec:row.panel}]));
    const texts=new Map((ui?.texts??[]).map(row=>[row.target,textState(row.text)]));
    const particles=new Map((ui?.particles??[]).map(row=>[row.target,emitterState(row.emitter)]));
    const localeSwitches=new Map((ui?.locale_switches??[]).map(row=>[row.target,row.language]));
    for (const draw of draws) {
        draw.owner._components = draw.owner._components.filter(ref => table[ref.__id__].__type__ === 'cc.UITransform');
        const insets=sliceFor(table,draw.owner);let frame=frames.get(draw.uuid);
        if(insets){const sliced=new cc.SpriteFrame();sliced.texture=frame.texture;
            sliced.insetLeft=insets.left;sliced.insetRight=insets.right;sliced.insetBottom=insets.bottom;sliced.insetTop=insets.top;
            sliceFrames.push(sliced);frame=sliced;
        }
        const id=draw.owner._id,clip=clips.get(id);let control;
        if(controlSpecs.has(id)){control=controlState(controlSpecs.get(id),draw.child,clip);controls.set(id,control);}
        descriptors.set(draw,{...bindDescriptor(cc,draw,frame,insets),atlas:atlases.get(id),clip,control,ownerId:panels.size?id:undefined,text:texts.get(id),particle:particles.get(id)});
    }
    const skipped=allFeatures.filter(f=>!f.enabled||!groups.some(g=>g.feature===f.settings)).map(f=>({name:f.name,event:f.event,feature:f.settings,reason:f.enabled?"no matching Sprite":"disabled"}));
    const prepared = groups.map(({ event, feature, passes }) => ({
        authoredEvent:event??"base",name:allFeatures.find(f=>f.settings===feature)?.name??"Base Sprite",
        boundary: event === BEFORE_OPAQUE ? BEFORE_OPAQUE : AFTER_OPAQUE,
        feature,
        material: feature?.material === 3 ? projects.find(pass =>
            pass.uuid === feature.materialUuid && pass.passIndex === feature.passIndex) : null,
        passes: passes.map(({ kind, items }) => ({
            kind,
            runs: textureRuns(items).flatMap(run => {
                // Text has its own dynamic texture per author UUID; never batch
                // two text items sharing the same source carrier PNG.
                if(texts.size)return run.items.map(draw=>({frame:frames.get(run.uuid),descriptors:[descriptors.get(draw)]}));
                return [{frame:frames.get(run.uuid),descriptors:run.items.map(draw=>descriptors.get(draw))}];
            }),
        })),
    }));
    delete table[0].uiV1;
    return (scene, register) => install(cc, scene, prepared, frames, projects, resources.target, register,ui,sliceFrames,atlases,controls,panels,texts,localeSwitches,particles,skipped);
}

function liveBatch(cc, scene, gl, { frame, descriptors },panels) {
    const texture = frame.getGFXTexture()?.gpuTexture?.glTexture;
    if (!texture || !gl.isTexture(texture)) throw new Error('Sprite texture unavailable');
    const items = descriptors.map(({ child, color,slice,atlas,clip,control,ownerId,particle }) => {
        const owner = ownerId?nativeNodes(scene).get(ownerId):scene.children[child], ui = owner?.getComponent(cc.UITransform);
        if (!ui) throw new Error('Missing live Sprite UITransform');
        return { owner, ui, color,slice,atlas,clip,control,panels,particle };
    });
    return { texture, items,text:descriptors[0].text };
}

// The outer Sprite state scope has already bound the target and disabled
// scissoring. This Camera owns bit zero only. Leave the other bits intact.
export function withStencil(gl, mode, write, redraw) {
    if (!(gl.getParameter(gl.STENCIL_BITS) > 0)) throw new Error('Render Objects requires stencil');
    const previousClear = gl.getParameter(gl.STENCIL_CLEAR_VALUE);
    const faces = [gl.FRONT, gl.BACK].map(face => {
        const prefix = face === gl.FRONT ? 'STENCIL_' : 'STENCIL_BACK_';
        const read = name => gl.getParameter(gl[prefix + name]);
        return {
            face, mask: read('WRITEMASK'),
            func: [read('FUNC'), read('REF'), read('VALUE_MASK')],
            op: [read('FAIL'), read('PASS_DEPTH_FAIL'), read('PASS_DEPTH_PASS')],
        };
    });
    const clearBit = () => {
        gl.stencilMask(1);
        gl.clearStencil(0);
        gl.clear(gl.STENCIL_BUFFER_BIT);
    };
    try {
        clearBit();
        gl.enable(gl.STENCIL_TEST);
        gl.colorMask(false, false, false, false);
        gl.stencilFunc(gl.ALWAYS, 1, 1);
        gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
        write();
        gl.colorMask(true, true, true, true);
        gl.stencilMask(0);
        gl.stencilFunc(mode === 1 ? gl.EQUAL : gl.NOTEQUAL, 1, 1);
        gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
        redraw();
    } finally {
        clearBit();
        gl.clearStencil(previousClear);
        gl.colorMask(true, true, true, true);
        gl.disable(gl.STENCIL_TEST);
        for (const { face, mask, func, op } of faces) {
            gl.stencilMaskSeparate(face, mask);
            gl.stencilFuncSeparate(face, ...func);
            gl.stencilOpSeparate(face, ...op);
        }
    }
}

// Called inside withSpriteState. Unit zero stays active for Sprite batches.
export function withSamplers(gl, bindings, sampler, redraw) {
    const saved = [];
    try {
        for (const { unit, texture } of bindings) {
            gl.activeTexture(gl.TEXTURE0 + unit);
            saved.push({ unit, texture: gl.getParameter(gl.TEXTURE_BINDING_2D), sampler: gl.getParameter(gl.SAMPLER_BINDING) });
            gl.bindTexture(gl.TEXTURE_2D, texture);
            gl.bindSampler(unit, sampler);
        }
        gl.activeTexture(gl.TEXTURE0);
        return redraw();
    } finally {
        for (const previous of saved) {
            gl.activeTexture(gl.TEXTURE0 + previous.unit);
            gl.bindTexture(gl.TEXTURE_2D, previous.texture);
            gl.bindSampler(previous.unit, previous.sampler);
        }
        gl.activeTexture(gl.TEXTURE0);
    }
}

// Resolve locations once per linked program, outside the frame loop.
export function numericBindings(gl, program, uniforms = [], lookup = name => gl.getUniformLocation(program, name)) {
    const setters = uniforms.map(({ name, type, value }) => {
        const location = lookup(name);
        switch (type) {
        case 'float': return () => gl.uniform1f(location, value);
        case 'vec2': return () => gl.uniform2fv(location, value);
        case 'vec3': return () => gl.uniform3fv(location, value);
        case 'vec4': return () => gl.uniform4fv(location, value);
        default: throw Error('Unknown uniform type ' + type);
        }
    });
    return () => { for (const set of setters) set(); };
}

function install(cc, scene, groups, frames, projects, target, register,ui,sliceFrames,atlases,controls,panels,texts,localeSwitches,particles,skipped) {
    const gl = cc.director.root.device.gl;
    const leases = [];
    let vao, sampler, unregister,detachUi,detachAtlas,detachControls,detachPanels,detachTexts,detachParticles,detachDiagnostics, disposed = false;
    const dispose = () => {
        if (disposed) return;
        disposed = true;
        unregister?.();detachUi?.();detachAtlas?.();detachControls?.();detachPanels?.();detachTexts?.();detachParticles?.();detachDiagnostics?.();
        for(const frame of sliceFrames)frame.destroy();
        for (const lease of leases) lease.release();
        if (sampler) gl.deleteSampler(sampler);
        if (vao) gl.deleteVertexArray(vao);
        for (const frame of frames.values()) {
            frame.texture.destroy();
            frame.destroy();
        }
    };
    try {
        const camera = scene.getComponentInChildren(cc.Camera);
        if (!camera?.camera) throw new Error('Missing Sprite Camera');
        detachParticles=installParticles(cc,scene,particles);
        detachUi=installResponsive(cc,scene,camera,ui);detachAtlas=installAtlas(cc,scene,atlases);detachPanels=installPanels(cc,scene,camera,panels);detachTexts=installTexts(cc,scene,texts,ui?.language,localeSwitches);detachControls=installControls(cc,scene,camera,controls,panels);
        vao = gl.createVertexArray();
        sampler = gl.createSampler();
        if (!vao || !sampler) throw Error('Sprite draw resource allocation');
        gl.samplerParameteri(sampler, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.samplerParameteri(sampler, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        const diagnostic=new cc.System();let rows=[],frame=0,hits=0,misses=0,linkMs=0;
        const recordLease=lease=>{if(lease.cacheHit)hits++;else{misses++;linkMs+=lease.compileMs;}};
        const begin=()=>{rows=[];frame=cc.director.getTotalFrames()+1;};
        diagnostic.snapshot=()=>({frame,cache_hits:hits,cache_misses:misses,link_ms:linkMs,passes:[...rows,...skipped.map(f=>passReport(f,"skipped",0,0,f.reason))]});
        diagnostic.update=()=>{};
        if(cc.director.getSystem("managed-editor-rendering-v1"))throw Error("Duplicate render diagnostics system");
        cc.director.registerSystem("managed-editor-rendering-v1",diagnostic,90);
        cc.director.on(cc.Director.EVENT_BEGIN_FRAME,begin);
        detachDiagnostics=()=>{cc.director.off(cc.Director.EVENT_BEGIN_FRAME,begin);cc.director.unregisterSystem(diagnostic);};
        // Preserve eager link diagnostics even for a zero-match project filter.
        for (const project of projects) {
            if (!groups.some(group => group.material === project)){const lease=acquireSpriteProgram(gl,project);recordLease(lease);lease.release();}
        }
        const commands = groups.map(group => {
            const {feature,passes,material}=group;
            const lease = acquireSpriteProgram(gl, material);
            leases.push(lease);recordLease(lease);
            const batches = new Map(passes.map(({ kind, runs }) => [
                kind, runs.map(run => liveBatch(cc, scene, gl, run,panels)),
            ]));
            const bindings = (material?.samplers ?? []).map(({ name, uuid }, i) => {
                const texture = frames.get(uuid)?.getGFXTexture()?.gpuTexture?.glTexture;
                if (!texture || !gl.isTexture(texture)) throw Error('Missing Sprite texture ' + name);
                return { name, unit: i + 1, texture };
            });
            return makeRenderer(cc, camera, gl, batches, bindings, feature, material, lease, vao, sampler,(kind,draws,instances)=>{if(rows.length<128)rows.push(passReport({name:group.name,event:group.authoredEvent,feature},kind,draws,instances,instances?"submitted":"no visible instance"));});
        });
        // Preserve the scheduled boundary order. Each stencil writer/redraw
        // pair is one command and cannot be split by a different feature.
        const passes = commands.map((command, index) => {
            const execute = () => {
                gl.bindVertexArray(vao);
                gl.bindSampler(0, sampler);
                command();
            };
            const draw = () => {
                if (disposed || !camera.enabledInHierarchy) return;
                if (index === 0) assertSpriteTarget(gl, target);
                withSpriteState(gl, execute);
            };
            return {
                event: groups[index].boundary,
                enqueue(pass) {
                    const queue = pass.addQueue(cc.rendering.QueueHint.BLEND);
                    queue.name = 'Managed Sprite ' + index;
                    queue.addWebGL2Command(draw);
                },
            };
        });
        unregister = register(cc, camera, passes, dispose);
        return dispose;
    } catch (error) {
        dispose();
        throw error;
    }
}

export function passReport({name,event,feature},kind,draws,instances,reason){
    return {name:String(name??"Render Objects").slice(0,64),event:event??"base",kind,draws,instances,reason,
        filter:feature?.filter??0,writer:feature?.writer??0,override_mode:kind==="redraw"?feature.material:0,material_uuid:kind==="redraw"?feature.materialUuid??null:null,material_pass:kind==="redraw"?feature.passIndex??null:null,
        stencil:kind==="writer"?"clear-write-bit0":kind==="redraw"&&feature.stencil?(feature.stencil===1?"equal-bit0":"not-equal-bit0"):"none",
        color:kind==="writer"||kind==="skipped"?"none":"blend",depth:"none"};
}
function makeRenderer(cc, camera, gl, batches, bindings, feature, project, { program, uniform }, vao, sampler,record) {
    const matrix = new cc.Mat4();
    const matrices = new Float32Array(MAX_INSTANCES * 16);
    const geometry = new Float32Array(MAX_INSTANCES * 4), colors = new Float32Array(MAX_INSTANCES * 4),uvs=new Float32Array(MAX_INSTANCES * 4);
    const mvp = uniform('clipFromLocal[0]'), bounds = uniform('geometry[0]');
    const tint = uniform('colors[0]'), image = uniform('imageTexture'),uvBounds=uniform('uvBounds[0]');
    const material = uniform('materialMode'), solid = uniform('solidColor');
    const rgba = (project?.color ?? feature?.color)?.map(channel => channel / 255);
    const draw = batch => {
        let count = 0,draws=0,instances=0;
        const flush=()=>{if(!count)return;
            const texture=batch.text?batch.text.texture?.getGFXTexture()?.gpuTexture?.glTexture:batch.texture;
            if(!texture||!gl.isTexture(texture))throw Error("Text/Sprite GPU texture unavailable");
            gl.bindTexture(gl.TEXTURE_2D,texture);
            gl.uniformMatrix4fv(mvp,false,matrices,0,count*16);gl.uniform4fv(bounds,geometry,0,count*4);gl.uniform4fv(tint,colors,0,count*4);gl.uniform4fv(uvBounds,uvs,0,count*4);
            gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,count);draws++;instances+=count;count=0;};
        for(const {owner,ui,color,slice,atlas,clip,control,panels,particle} of batch.items){
            if(!owner.activeInHierarchy||!(owner.layer&camera.visibility))continue;
            cc.Mat4.multiply(matrix,camera.camera.matViewProj,owner.worldMatrix);
            const patches=slice?ninePatches(ui.width,ui.height,ui.anchorX,ui.anchorY,slice.width,slice.height,slice.insets):[{geometry:[ui.width,ui.height,-ui.anchorX*ui.width,-ui.anchorY*ui.height],uv:atlas?atlasUv(atlas.atlas,atlas.frame):[0,1,1,0]}];
            const emit=(patch,tint)=>{if(!patch)return;if(count===MAX_INSTANCES)flush();cc.Mat4.toArray(matrices,matrix,count*16);const i=count*4;
                geometry.set(patch.geometry,i);uvs.set(patch.uv,i);colors.set([color.r/255*tint[0],color.g/255*tint[1],color.b/255*tint[2],color.a/255*tint[3]],i);count++;};
            if(particle){for(const patch of particlePatches(particle))emit(patch,patch.tint);continue;}
            for(const source of patches){
                const patch=clipPatch(source,ui.width,ui.height,ui.anchorX,ui.anchorY,effectiveClip(owner,ui,clip,panels));if(!patch)continue;
                if(control?.control.kind==='slider'){
                    const v=control.value/100;
                    if(v>0)emit(clipPatch(patch,ui.width,ui.height,ui.anchorX,ui.anchorY,{x:0,y:0,w:v,h:1}),controlTint(control,true));
                    if(v<1)emit(clipPatch(patch,ui.width,ui.height,ui.anchorX,ui.anchorY,{x:v,y:0,w:1-v,h:1}),controlTint(control,false));
                }else emit(patch,controlTint(control));
            }
        }
        flush();return {draws,instances};
    };
    const submit = kind => {
        gl.uniform1i(material, kind === 'redraw' ? feature.material : 0);
        let draws=0,instances=0;for (const batch of batches.get(kind)){const r=draw(batch);draws+=r.draws;instances+=r.instances;}record(kind,draws,instances);
    };
    const write = () => submit('writer');
    for (const binding of bindings) binding.location = uniform(binding.name);
    const bindNumbers = numericBindings(gl, program, project?.uniforms, uniform);
    const submitRedraw = () => {
        bindNumbers();
        for (const { location, unit } of bindings) gl.uniform1i(location, unit);
        submit('redraw');
    };
    const redraw = bindings.length ? () => withSamplers(gl, bindings, sampler, submitRedraw) : submitRedraw;
    return () => {
        gl.useProgram(program);
        gl.uniform1i(image, 0);
        if (!feature) return submit('base');
        for (const { location } of bindings) gl.uniform1i(location, 0);
        gl.uniform4fv(solid, rgba);
        if (feature.stencil) withStencil(gl, feature.stencil, write, redraw);
        else redraw();
    };
}
