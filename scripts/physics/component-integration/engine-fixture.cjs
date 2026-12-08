'use strict';
// Compile actual physics modules with the pinned engine compiler. Only the
// explicitly enumerated external engine boundaries are substituted. No
// global require hook, source rewriting, fake solver or fake selector.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const ts = require('typescript');
const root = path.resolve(__dirname, '../../../cocos');

function createEngineFixture () {
    const warnings = [];
    const directorEvents = [];
    const systems = new Map();
    const input = new EventEmitter();
    const director = new EventEmitter();
    const DirectorEvent = { INIT: 'init', BEFORE_PHYSICS: 'before-physics', AFTER_PHYSICS: 'after-physics' };
    director.registerSystem = (id, system, priority) => {
        assert.ok(!systems.has(id), 'Duplicate system registration');
        systems.set(id, { system, priority });
    };
    director.on(DirectorEvent.BEFORE_PHYSICS, () => directorEvents.push('before'));
    director.on(DirectorEvent.AFTER_PHYSICS, () => directorEvents.push('after'));
    class Vec2 {
        constructor (x = 0, y = 0) { this.x = x; this.y = y; }
        set (value, y) { this.x = typeof value === 'number' ? value : value.x; this.y = typeof value === 'number' ? y : value.y; return this; }
        multiplyScalar (v) { this.x *= v; this.y *= v; return this; }
        static copy (out, value) { return out.set(value); }
        static subtract (out, a, b) { return out.set(a.x - b.x, a.y - b.y); }
    }
    class Vec3 { constructor (x = 0, y = 0, z = 0) { Object.assign(this, { x, y, z }); }
        static distance (a, b) { return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z); }
        static len (v) { return Math.hypot(v.x, v.y, v.z); }
    }
    class Quat { constructor (x = 0, y = 0, z = 0, w = 1) { Object.assign(this, { x, y, z, w }); }
        static toEuler (out, q) { out.x = out.y = 0; out.z = Math.atan2(2*q.w*q.z, 1-2*q.z*q.z)*180/Math.PI; return out; }
    }
    class Rect { constructor (x=0,y=0,width=0,height=0) { Object.assign(this,{x,y,width,height}); } }
    class Size { constructor (width=0,height=0) { Object.assign(this,{width,height}); }
        set (v) { this.width=v.width; this.height=v.height; return this; }
    }
    // Decorator boundary deliberately does not emulate Cocos serialization.
    const noop = () => {};
    const decorator = () => noop;
    const decorators = { ccclass: decorator, menu: decorator, type: decorator, help: decorator,
        tooltip: decorator, serializable: noop, editable: noop };
    const Enum = Object.assign(v => v, { update: noop });
    const Eventify = Base => class extends Base {
        constructor (...args) { super(...args); this.events = new EventEmitter(); }
        on (...args) { return this.events.on(...args); }
        off (...args) { return this.events.off(...args); }
        emit (...args) { return this.events.emit(...args); }
    };
    class Component {
        getComponent (type) { return this.node.getComponent(type); }
    }
    class SceneNode {
        constructor (x,y) {
            this.worldPosition = new Vec3(x,y,0);
            this.worldRotation = new Quat();
            this.worldScale = new Vec3(1,1,1);
            this.components = [];
        }
        attach (Type) { const c = new Type(); c.node = this; this.components.push(c); return c; }
        getComponent (Type) { return this.components.find(c => c instanceof Type) ?? null; }
        setWorldPosition (x,y,z) { this.worldPosition = new Vec3(x,y,z); }
        setWorldRotationFromEuler (_x,_y,z) { const r=z*Math.PI/360; this.worldRotation=new Quat(0,0,Math.sin(r),Math.cos(r)); }
    }
    const core = { Vec2, Vec3, Quat, Rect, Size, Enum, Eventify, System: class {}, SystemPriority: { LOW: 0 },
        settings: { querySettings: () => undefined }, SettingsCategory: { PHYSICS: 'physics' },
        cclegacy: { internal: {} }, _decorator: decorators, ...decorators, CCFloat: Number, CCBoolean: Boolean,
        toDegree: r => r*180/Math.PI, log: noop, errorID: noop, warn: message => warnings.push(message) };
    const InputEventType = { TOUCH_START: 'touch-start', TOUCH_MOVE: 'touch-move', TOUCH_END: 'touch-end', TOUCH_CANCEL: 'touch-cancel' };
    const seams = new Map(Object.entries({
        'core': core, 'core/data/decorators': decorators,
        'scene-graph': { Component }, 'game': { director, DirectorEvent },
        'input/input': { input }, 'input/types/event-enum': { InputEventType },
        'physics/framework/physics-enum': { PhysicsGroup: { DEFAULT: 1 } },
    }));
    const constants = { BUILD:false, EDITOR:false, DEBUG:false, TEST:false, EDITOR_NOT_IN_PREVIEW:false, LOAD_BOX2D_MANUALLY:false };
    const cache = new Map();
    function load (name) {
        const key = name.replace(/\\/g,'/').replace(/\.ts$/,'');
        if (seams.has(key)) return seams.get(key);
        assert.ok(/^(physics-2d\/|physics-shared\/|physics\/framework\/collision-matrix$)/.test(key),
            'Unapproved engine dependency: '+key);
        const file = path.resolve(root,key+'.ts');
        assert.ok(file.startsWith(root+path.sep), 'Outside fixture root');
        if (cache.has(file)) return cache.get(file).exports;
        const module = { exports: {} };
        cache.set(file,module);
        const compiled = ts.transpileModule(fs.readFileSync(file,'utf8'), {
            fileName:file, reportDiagnostics:true,
            compilerOptions:{ target:ts.ScriptTarget.ES2020, module:ts.ModuleKind.CommonJS,
                experimentalDecorators:true, useDefineForClassFields:false },
        });
        const errors = (compiled.diagnostics ?? []).filter(d=>d.category===ts.DiagnosticCategory.Error);
        assert.equal(errors.length,0,ts.formatDiagnosticsWithColorAndContext(errors,{
            getCurrentDirectory:()=>root,getCanonicalFileName:n=>n,getNewLine:()=>'\n'}));
        function localRequire (request) {
            if(request==='internal:constants') return constants;
            assert.ok(request.startsWith('.'),'Unapproved external dependency '+request);
            return load(path.relative(root,path.resolve(path.dirname(file),request)));
        }
        try { new Function('require','module','exports',compiled.outputText)(localRequire,module,module.exports); }
        catch(error) { cache.delete(file); throw new Error('Physics module '+key+' failed: '+error.message,{cause:error}); }
        return module.exports;
    }
    return { load, SceneNode, Vec2, Size, director, directorEvents, DirectorEvent, systems, input, InputEventType, warnings };
}
module.exports={createEngineFixture};
