/*
 Copyright (c) 2022-2023 Xiamen Yaji Software Co., Ltd.

 https://www.cocos.com/

 Permission is hereby granted, free of charge, to any person obtaining a copy
 of this software and associated documentation files (the "Software"), to deal
 in the Software without restriction, including without limitation the rights to
 use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies
 of the Software, and to permit persons to whom the Software is furnished to do so,
 subject to the following conditions:

 The above copyright notice and this permission notice shall be included in
 all copies or substantial portions of the Software.

 THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
 THE SOFTWARE.
*/

/* eslint-disable @typescript-eslint/no-unsafe-return */
import { EDITOR, DEBUG, TEST, EDITOR_NOT_IN_PREVIEW } from 'internal:constants';
import { IRigidBody2D } from '../spec/i-rigid-body';
import { IBoxShape, ICircleShape, IPolygonShape, IBaseShape } from '../spec/i-physics-shape';
import { IPhysicsWorld } from '../spec/i-physics-world';
import { errorID, log, warn } from '../../core';
import { ECollider2DType, EJoint2DType  } from './physics-types';
import { IJoint2D, IDistanceJoint, ISpringJoint, IFixedJoint, IMouseJoint,
    IRelativeJoint, ISliderJoint, IWheelJoint, IHingeJoint } from '../spec/i-physics-joint';

import { PhysicsBackendRegistry } from '../../physics-shared/backend-plugin';
import type { PhysicsBackendPlugin, PhysicsCapabilityDiagnostic, PhysicsOperationDiagnostic } from '../../physics-shared/backend-plugin';

// eslint-disable-next-line @typescript-eslint/no-redundant-type-constituents
export type IPhysicsEngineId = 'builtin' | 'box2d' | 'box2d-wasm'| string;

interface IPhysicsWrapperObject {
    PhysicsWorld: any,
    RigidBody?: any,

    BoxShape?: any,
    CircleShape?: any,
    PolygonShape?: any,

    DistanceJoint?: any,
    FixedJoint?: any,
    MouseJoint?: any,
    SpringJoint?: any,
    RelativeJoint?: any,
    SliderJoint?: any,
    WheelJoint?: any,
    HingeJoint?: any,
}

export interface Physics2DBackendAdapters {
    PhysicsWorld: new () => IPhysicsWorld;
    RigidBody?: new () => IRigidBody2D;
    BoxShape?: new () => IBoxShape;
    CircleShape?: new () => ICircleShape;
    PolygonShape?: new () => IPolygonShape;
    DistanceJoint?: new () => IDistanceJoint;
    FixedJoint?: new () => IFixedJoint;
    MouseJoint?: new () => IMouseJoint;
    SpringJoint?: new () => ISpringJoint;
    RelativeJoint?: new () => IRelativeJoint;
    SliderJoint?: new () => ISliderJoint;
    WheelJoint?: new () => IWheelJoint;
    HingeJoint?: new () => IHingeJoint;
}
const operationSlots = {
    raycast: 'PhysicsWorld',
    testPoint: 'PhysicsWorld',
    testAABB: 'PhysicsWorld',
    debugSnapshot: 'PhysicsWorld',
    softBody: null,
    cloth: null,
    rigidDeformableCoupling: null,
} as const;
export type Physics2DOperation = keyof typeof operationSlots;
export type Physics2DBackendPlugin = PhysicsBackendPlugin<Physics2DBackendAdapters, Physics2DOperation>;

const capabilitySlots = {"World":"PhysicsWorld","RigidBody2D":"RigidBody","BoxCollider2D":"BoxShape","CircleCollider2D":"CircleShape","PolygonCollider2D":"PolygonShape","DistanceJoint2D":"DistanceJoint","FixedJoint2D":"FixedJoint","MouseJoint2D":"MouseJoint","SpringJoint2D":"SpringJoint","RelativeJoint2D":"RelativeJoint","SliderJoint2D":"SliderJoint","WheelJoint2D":"WheelJoint","HingeJoint2D":"HingeJoint","SoftBody2D":null,"Cloth2D":null,"Rope2D":null,"DeformableMesh2D":null,"Fluid2D":null} as const;
export type Physics2DCapability = keyof typeof capabilitySlots;
const plugins = new PhysicsBackendRegistry<Physics2DBackendAdapters, Physics2DOperation>('2d',
    Object.values(capabilitySlots).filter((value):value is NonNullable<typeof value>=>value!==null),
    ["builtin","box2d","box2d-wasm","box2d-jsb"], operationSlots);

/** Register a typed third-party backend without changing the active backend. */
export function registerPhysics2DBackend (plugin: Physics2DBackendPlugin): void {
    if (selector.physicsWorld || Object.prototype.hasOwnProperty.call(selector.backend,plugin.id)) {
        throw new Error('Physics backend already registered or world initialized: '+plugin.id);
    }
    const registered=plugins.register(plugin);
    selector.backend[registered.id]=registered.adapters;
}

/** Explicit project bootstrap selection, before world or component creation. */
export function selectPhysics2DBackend (id: string): void {
    if(selector.physicsWorld)throw new Error('Cannot change physics backend while a world exists');
    const selected=plugins.select(id);
    const mutable=selector as Mutable<IPhysicsSelector>;
    mutable.id=selected.id;
    mutable.wrapper=selected.adapters;
    
}

/** Commit an explicit startup plugin synchronously after asynchronous preparation. */
export function registerAndSelectPhysics2DBackend (plugin: Physics2DBackendPlugin): void {
    if (selector.physicsWorld || plugins.selected) {
        throw new Error('Physics2D backend already selected or world initialized');
    }
    registerPhysics2DBackend(plugin);
    selectPhysics2DBackend(plugin.id);
}

/** @engineInternal A configured plugin is mandatory; never use a legacy fallback. */
export function requirePhysics2DStartupBackend (requested: unknown): void {
    if (requested === null || requested === undefined) return;
    if (typeof requested !== 'string' || !requested || plugins.selected?.id !== requested || selector.id !== requested) {
        throw new Error('Configured Physics2D backend was not explicitly prepared: ' + String(requested));
    }
}

export function listPhysics2DBackends (): readonly Physics2DBackendPlugin[] { return plugins.list(); }

export function getPhysics2DOperation (operation: Physics2DOperation): PhysicsOperationDiagnostic {
    return plugins.describeOperation(selector.id,selector.wrapper,operation);
}

export function checkPhysics2DOperation (operation: Physics2DOperation): boolean {
    const diagnostic=getPhysics2DOperation(operation);
    if(diagnostic.state==='declared-supported')return true;
    warn(diagnostic.message);
    return false;
}

/** @engineInternal Guard optional operation dispatch for explicit plugins. */
export function requirePhysics2DOperation (operation: Physics2DOperation): void {
    plugins.guardOperation(operation,warn);
}

/** Adapter presence is not a guarantee that all solver operations work. */
export function getPhysics2DCapability (capability: Physics2DCapability): PhysicsCapabilityDiagnostic {
    if(!Object.prototype.hasOwnProperty.call(capabilitySlots,capability))throw new Error('Unknown physics capability: '+capability);
    return plugins.describe(selector.id,selector.wrapper,capability,capabilitySlots[capability]);
}

/** Warn explicitly in both debug/release, including planned deformables. */
export function checkPhysics2DCapability (capability: Physics2DCapability): boolean {
    const diagnostic=getPhysics2DCapability(capability);
    if(diagnostic.state==='adapter-present')return true;
    warn(diagnostic.message);
    return false;
}

interface IPhysicsBackend { [key: string]: IPhysicsWrapperObject; }

export interface IPhysicsSelector {
    /**
     * @en
     * The id of the physics engine being used by the physics system.
     * @zh
     * 物理系统正在使用的物理引擎的唯一标志。
     */
    readonly id: IPhysicsEngineId,

    /**
     * @en
     * The wrapper of the physics engine being used by the physics system.
     * @zh
     * 物理系统使用的物理引擎的封装层。
     */
    readonly wrapper: IPhysicsWrapperObject,

    /**
     * @en
     * All physics engine backends that the physics module has registered.
     * @zh
     * 物理模块已注册的所有物理引擎后端。
     */
    readonly backend: IPhysicsBackend,

    /**
     * @en
     * An instance of the physical world through which you can access the lowlevel objects.
     * @zh
     * 物理世界实例，通过它可以访问到底层对象。
     */
    readonly physicsWorld: IPhysicsWorld | null;

    /**
     * @en
     * To register the backend, the system will use the last backend registered before initialization,
     * and the registration after that needs to be switched manually.
     * @zh
     * 注册后端，系统将使用在初始化前注册的最后一个后端，此后注册的需要手动切换。
     */
    register: (id: IPhysicsEngineId, wrapper: IPhysicsWrapperObject) => void,

    /**
     * @en
     * Switch to the physics backend corresponding to the id in the registry.
     * @zh
     * 切换为注册表里对应 id 的物理后端。
     */
    switchTo: (id: IPhysicsEngineId) => void,

    // polyfill
    [x: string]: any,
}

function register (id: IPhysicsEngineId, wrapper: IPhysicsWrapperObject): void {
    if(plugins.has(id))throw new Error('Cannot replace a registered physics plugin: '+id);
    if (!EDITOR && !TEST) log(`[PHYSICS2D]: register ${id}.`);
    selector.backend[id] = wrapper;
    if (plugins.selected) return; // Built-in registration order cannot override explicit selection.
    if (!selector.physicsWorld || selector.id === id) {
        const mutableSelector = selector as Mutable<IPhysicsSelector>;
        mutableSelector.id = id;
        mutableSelector.wrapper = wrapper;
    }
}

function switchTo (id: IPhysicsEngineId): void {
    if(plugins.selected){
        if(id!==plugins.selected.id)throw new Error('Cannot switch an explicitly selected physics backend');
        if(selector.physicsWorld)return;
    }else if(plugins.has(id)){
        throw new Error('Select a third-party physics backend explicitly before initialization');
    }
    //if (!selector.runInEditor) return;
    const mutableSelector = selector as Mutable<IPhysicsSelector>;
    if (selector.physicsWorld && id !== selector.id && selector.backend[id] != null) {
        //selector.physicsWorld.destroy();//todo
        if (!TEST) log(`[PHYSICS2D]: switch from ${selector.id} to ${id}.`);
        mutableSelector.id = id;
        mutableSelector.wrapper = selector.backend[id];
        mutableSelector.physicsWorld = createPhysicsWorld();
    } else {
        if (!EDITOR && !TEST) log(`[PHYSICS2D]: using ${mutableSelector.id}.`);
        mutableSelector.physicsWorld = createPhysicsWorld();
    }
}

/**
 * @en
 * The physics selector is used to register and switch the physics engine backend.
 * @zh
 * 物理选择器用于注册和切换物理引擎后端。
 */
export const selector: IPhysicsSelector = {
    id: '',
    switchTo,
    register,
    wrapper: {} as any,
    backend: Object.create(null) as IPhysicsBackend,
    physicsWorld: null as any,

    /// hide for now ///
    runInEditor: !EDITOR,
};

const FUNC = (...v: any): any => 0 as any;
const ENTIRE_WORLD: IPhysicsWorld = {
    impl: null,
    debugDrawFlags: 0,
    setGravity: FUNC,
    setAllowSleep: FUNC,
    step: FUNC,
    syncPhysicsToScene: FUNC,
    syncSceneToPhysics: FUNC,
    raycast: FUNC,
    testPoint: FUNC,
    testAABB: FUNC,
    drawDebug: FUNC,
};

export function checkPhysicsModule (obj: any): boolean {
    if (DEBUG && !TEST && !EDITOR_NOT_IN_PREVIEW && obj == null) {
        errorID(9600);
        return true;
    }
    return false;
}

function checkAdapter (obj: any, capability: Physics2DCapability): boolean {
    plugins.guard(capability,capabilitySlots[capability]!,warn);
    return DEBUG && checkPhysicsModule(obj);
}

export function createPhysicsWorld (): IPhysicsWorld {
    if (checkAdapter(selector.wrapper.PhysicsWorld, 'World')) { return ENTIRE_WORLD; }
    return new selector.wrapper.PhysicsWorld();
}

const EntireBody: IRigidBody2D = {
    impl: null as any,
    rigidBody: null as any,
    isAwake: false,
    isSleeping: false,

    initialize: FUNC,

    setType: FUNC,

    setLinearDamping: FUNC,
    setAngularDamping: FUNC,
    setGravityScale: FUNC,
    setFixedRotation: FUNC,
    setAllowSleep: FUNC,

    isActive: FUNC,
    setActive: FUNC,

    wakeUp: FUNC,
    sleep: FUNC,

    getMass: FUNC,
    getInertia: FUNC,

    getLinearVelocity: FUNC,
    setLinearVelocity: FUNC,
    getLinearVelocityFromWorldPoint: FUNC,
    getAngularVelocity: FUNC,
    setAngularVelocity: FUNC,

    getLocalVector: FUNC,
    getWorldVector: FUNC,
    getLocalPoint: FUNC,
    getWorldPoint: FUNC,

    getLocalCenter: FUNC,
    getWorldCenter: FUNC,

    applyForce: FUNC,
    applyForceToCenter: FUNC,
    applyTorque: FUNC,
    applyLinearImpulse: FUNC,
    applyLinearImpulseToCenter: FUNC,
    applyAngularImpulse: FUNC,

    onEnable: FUNC,
    onDisable: FUNC,
    onDestroy: FUNC,
};

export function createRigidBody (): IRigidBody2D {
    plugins.seal();
    const PHYSICS_2D_BUILTIN = selector.id === 'builtin';

    if (PHYSICS_2D_BUILTIN) {
        return EntireBody;
    } else {
        if (checkAdapter(selector.wrapper.RigidBody, 'RigidBody2D')) { return EntireBody; }
        return new selector.wrapper.RigidBody();
    }
}

// shapes
const CREATE_COLLIDER_PROXY = { INITED: false };

interface IEntireShape extends IBoxShape, ICircleShape, IPolygonShape { }
const ENTIRE_SHAPE: IEntireShape = {
    impl: null,
    collider: null as unknown as any,
    worldAABB: null as unknown as any,
    worldPoints: null as unknown as any,
    worldPosition: null as unknown as any,
    worldRadius: null as unknown as any,

    initialize: FUNC,
    apply: FUNC,

    onLoad: FUNC,
    onEnable: FUNC,
    onDisable: FUNC,
    onDestroy: FUNC,
    onGroupChanged: FUNC,
};

export function createShape (type: ECollider2DType): IBaseShape {
    initColliderProxy();
    return CREATE_COLLIDER_PROXY[type]();
}

function initColliderProxy (): void {
    if (CREATE_COLLIDER_PROXY.INITED) return;
    CREATE_COLLIDER_PROXY.INITED = true;

    CREATE_COLLIDER_PROXY[ECollider2DType.BOX] = function createBoxShape (): IBoxShape {
        if (checkAdapter(selector.wrapper.BoxShape, 'BoxCollider2D')) { return ENTIRE_SHAPE; }
        return new selector.wrapper.BoxShape();
    };

    CREATE_COLLIDER_PROXY[ECollider2DType.CIRCLE] = function createCircleShape (): ICircleShape {
        if (checkAdapter(selector.wrapper.CircleShape, 'CircleCollider2D')) { return ENTIRE_SHAPE; }
        return new selector.wrapper.CircleShape();
    };

    CREATE_COLLIDER_PROXY[ECollider2DType.POLYGON] = function createPolygonShape (): IPolygonShape {
        if (checkAdapter(selector.wrapper.PolygonShape, 'PolygonCollider2D')) { return ENTIRE_SHAPE; }
        return new selector.wrapper.PolygonShape();
    };
}

// joints
const CREATE_JOINT_PROXY = { INITED: false };

interface IEntireJoint extends IDistanceJoint, IFixedJoint, IMouseJoint, ISpringJoint, IRelativeJoint, ISliderJoint, IWheelJoint, IHingeJoint { }
const ENTIRE_JOINT: IEntireJoint = {
    impl: null,

    initialize: FUNC,
    apply: FUNC,

    setDampingRatio: FUNC,
    setFrequency: FUNC,
    setMaxForce: FUNC,
    setTarget: FUNC,
    setDistance: FUNC,
    setAngularOffset: FUNC,
    setCorrectionFactor: FUNC,
    setLinearOffset: FUNC,
    setMaxLength: FUNC,
    setMaxTorque: FUNC,
    setLowerLimit: FUNC,
    setUpperLimit: FUNC,
    setMaxMotorForce: FUNC,
    setMaxMotorTorque: FUNC,
    setMotorSpeed: FUNC,
    enableLimit: FUNC,
    enableMotor: FUNC,
    setLowerAngle: FUNC,
    setUpperAngle: FUNC,
};

export function createJoint (type: EJoint2DType): IJoint2D {
    plugins.seal();
    initJointProxy();
    return CREATE_JOINT_PROXY[type]();
}

function initJointProxy (): void {
    if (CREATE_JOINT_PROXY.INITED) return;
    CREATE_JOINT_PROXY.INITED = true;

    CREATE_JOINT_PROXY[EJoint2DType.SPRING] = function createSpringJoint (): ISpringJoint {
        if (selector.id === 'builtin') {
            return ENTIRE_JOINT;
        } else {
            if (checkAdapter(selector.wrapper.SpringJoint, 'SpringJoint2D')) { return ENTIRE_JOINT; }
            return new selector.wrapper.SpringJoint();
        }
    };

    CREATE_JOINT_PROXY[EJoint2DType.DISTANCE] = function createDistanceJoint (): IDistanceJoint {
        if (selector.id === 'builtin') {
            return ENTIRE_JOINT;
        } else {
            if (checkAdapter(selector.wrapper.DistanceJoint, 'DistanceJoint2D')) { return ENTIRE_JOINT; }
            return new selector.wrapper.DistanceJoint();
        }
    };

    CREATE_JOINT_PROXY[EJoint2DType.FIXED] = function createFixedJoint (): IFixedJoint {
        if (selector.id === 'builtin') {
            return ENTIRE_JOINT;
        } else {
            if (checkAdapter(selector.wrapper.FixedJoint, 'FixedJoint2D')) { return ENTIRE_JOINT; }
            return new selector.wrapper.FixedJoint();
        }
    };

    CREATE_JOINT_PROXY[EJoint2DType.MOUSE] = function createMouseJoint (): IMouseJoint {
        if (selector.id === 'builtin') {
            return ENTIRE_JOINT;
        } else {
            if (checkAdapter(selector.wrapper.MouseJoint, 'MouseJoint2D')) { return ENTIRE_JOINT; }
            return new selector.wrapper.MouseJoint();
        }
    };

    CREATE_JOINT_PROXY[EJoint2DType.RELATIVE] = function createRelativeJoint (): IRelativeJoint {
        if (selector.id === 'builtin') {
            return ENTIRE_JOINT;
        } else {
            if (checkAdapter(selector.wrapper.RelativeJoint, 'RelativeJoint2D')) { return ENTIRE_JOINT; }
            return new selector.wrapper.RelativeJoint();
        }
    };

    CREATE_JOINT_PROXY[EJoint2DType.SLIDER] = function createSliderJoint (): ISliderJoint {
        if (selector.id === 'builtin') {
            return ENTIRE_JOINT;
        } else {
            if (checkAdapter(selector.wrapper.SliderJoint, 'SliderJoint2D')) { return ENTIRE_JOINT; }
            return new selector.wrapper.SliderJoint();
        }
    };

    CREATE_JOINT_PROXY[EJoint2DType.WHEEL] = function createWheelJoint (): IWheelJoint {
        if (selector.id === 'builtin') {
            return ENTIRE_JOINT;
        } else {
            if (checkAdapter(selector.wrapper.WheelJoint, 'WheelJoint2D')) { return ENTIRE_JOINT; }
            return new selector.wrapper.WheelJoint();
        }
    };

    CREATE_JOINT_PROXY[EJoint2DType.HINGE] = function createHingeJoint (): IHingeJoint {
        if (selector.id === 'builtin') {
            return ENTIRE_JOINT;
        } else {
            if (checkAdapter(selector.wrapper.HingeJoint, 'HingeJoint2D')) { return ENTIRE_JOINT; }
            return new selector.wrapper.HingeJoint();
        }
    };
}
