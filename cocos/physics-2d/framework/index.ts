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

import { cclegacy } from '../../core';

import * as PolygonSeparator from './utils/polygon-separator';
import * as PolygonPartition from './utils/polygon-partition';

import { selector } from './physics-selector';

export * from './physics-types';

export * from './physics-system';

export * from '../spec/i-physics-contact';

// rigid body
export * from './components/rigid-body-2d';

// colliders
export * from './components/colliders/collider-2d';
export * from './components/colliders/box-collider-2d';
export * from './components/colliders/circle-collider-2d';
export * from './components/colliders/polygon-collider-2d';

// joints
export * from './components/joints/joint-2d';
export * from './components/joints/distance-joint-2d';
export * from './components/joints/spring-joint-2d';
export * from './components/joints/mouse-joint-2d';
export * from './components/joints/relative-joint-2d';
export * from './components/joints/slider-joint-2d';
export * from './components/joints/fixed-joint-2d';
export * from './components/joints/wheel-joint-2d';
export * from './components/joints/hinge-joint-2d';

export const Physics2DUtils = {
    PolygonSeparator,
    PolygonPartition,
};

export { selector };

cclegacy.internal.physics2d = {
    selector,
};

export { registerPhysics2DBackend, selectPhysics2DBackend, listPhysics2DBackends,
    getPhysics2DCapability, checkPhysics2DCapability } from './physics-selector';
export type { Physics2DBackendAdapters, Physics2DBackendPlugin, Physics2DCapability } from './physics-selector';

export type { IPhysicsWorld as Physics2DWorldAdapter } from '../spec/i-physics-world';
export type { IRigidBody2D as Physics2DRigidBodyAdapter } from '../spec/i-rigid-body';
export type { IBoxShape as Physics2DBoxShapeAdapter, ICircleShape as Physics2DCircleShapeAdapter } from '../spec/i-physics-shape';

export { getPhysics2DOperation, checkPhysics2DOperation } from './physics-selector';
export type { Physics2DOperation } from './physics-selector';

export { PhysicsWorldOwner as Physics2DWorldOwner } from '../../physics-shared/world-lifecycle';
export type { PhysicsWorldPort as Physics2DWorldPort, PhysicsHandle as Physics2DWorldHandle } from '../../physics-shared/world-lifecycle';

export { Box2DHostWorld, Box2DHostError } from '../box2d-v3/host-world';
export type { Physics2DHost, Physics2DHostResult, Physics2DNativeHandle, Physics2DNativeState,
    Physics2DWorldConfig, Physics2DBodyType, Physics2DBodyState, Physics2DBodyControl, Physics2DBodyProperties, Physics2DBodyAction, Physics2DBodyQuery, Physics2DVec2 } from '../spec/physics2d-host';

export { Physics2DSceneSync } from '../box2d-v3/scene-sync';
export type { Physics2DSceneBinding, Physics2DScenePose } from '../box2d-v3/scene-sync';

export { Box2DWasmHost } from '../box2d-v3/wasm-host';
export type { Box2DWasmModule, Box2DWasmContext } from '../box2d-v3/wasm-host';

export { Box2DPhysicsWorld, Box2DUnsupportedError, createBox2DWorldPlugin } from '../box2d-v3/physics-world';
export type { Physics2DWorldOptions, Physics2DBodyScenePort } from '../box2d-v3/physics-world';

export { Box2DRigidBody } from '../box2d-v3/rigid-body';
export { createBox2DRigidBodyPlugin } from '../box2d-v3/component-plugin';

export type { Physics2DShapeDesc, Physics2DNativeShapeDesc, Physics2DShapeMaterial } from '../spec/physics2d-host';
export { projectPhysics2DCollider, projectPhysics2DWorldGeometry } from '../box2d-v3/collider-geometry';
export type { Physics2DColliderGeometry, Physics2DColliderGeometryInput, Physics2DGeometryBounds } from '../box2d-v3/collider-geometry';

export { Box2DCollider, Box2DBoxShape, Box2DCircleShape } from '../box2d-v3/collider';
export type { Physics2DColliderBodyResolver } from '../box2d-v3/collider';
export { createBox2DComponentPlugin } from '../box2d-v3/component-plugin';

export type { Physics2DShapeFilter } from '../spec/physics2d-host';
export { projectPhysics2DCollisionFilter } from '../box2d-v3/collision-filter';
export type { Physics2DCollisionMaskResolver } from '../box2d-v3/collision-filter';

export type { Physics2DNativeStepEvent, Physics2DStepEvent } from '../spec/physics2d-host';

export { Physics2DContactSnapshot, Physics2DContactDispatcher, Physics2DContactDispatchError } from '../box2d-v3/contact-events';
export type { Physics2DContactEventName, Physics2DContactEmitter, Physics2DContactBinding, Physics2DContactEndReason } from '../box2d-v3/contact-events';

export type { Physics2DWorldManifold } from '../spec/physics2d-host';

export type { Physics2DQuery, Physics2DQueryHit, Physics2DNativeQueryHit } from '../spec/physics2d-host';

export type { Physics2DDistanceJointDesc, Physics2DDistanceJointState } from '../spec/physics2d-host';

export { Box2DDistanceJoint } from '../box2d-v3/distance-joint';
export type { Physics2DJointResolver } from '../box2d-v3/distance-joint';

export { Box2DSpringJoint } from '../box2d-v3/spring-joint';
export type { Physics2DSpringJointDesc, Physics2DSpringTuning } from '../spec/physics2d-host';

export { Box2DHingeJoint } from '../box2d-v3/hinge-joint';
export type { Physics2DJointAnchors, Physics2DRevoluteJointDesc, Physics2DRevoluteSettings, Physics2DRevoluteState } from '../spec/physics2d-host';
export type { Physics2DPrismaticJointDesc, Physics2DPrismaticSettings, Physics2DPrismaticState } from '../spec/physics2d-host';
export { Box2DSliderJoint } from '../box2d-v3/slider-joint';
export type { Physics2DWeldJointDesc, Physics2DWeldTuning } from '../spec/physics2d-host';
export { Box2DFixedJoint } from '../box2d-v3/fixed-joint';
export type { Physics2DWheelJointDesc, Physics2DWheelSettings, Physics2DWheelState } from '../spec/physics2d-host';
export { Box2DWheelJoint } from '../box2d-v3/wheel-joint';
export type { Physics2DMouseJointDesc, Physics2DMouseSettings, Physics2DMouseState } from '../spec/physics2d-host';
export { Box2DMouseJoint } from '../box2d-v3/mouse-joint';
export type { Physics2DMousePicker } from '../box2d-v3/mouse-joint';
export type { Physics2DPointerEvent, Physics2DPointerSource } from '../spec/physics2d-pointer';
export type { Physics2DRelativeJointDesc, Physics2DRelativeSettings, Physics2DRelativeState } from '../spec/physics2d-host';
export { Box2DRelativeJoint } from '../box2d-v3/relative-joint';

export { loadBox2DWasmHost } from '../box2d-v3/wasm-loader';
export type { Physics2DWasmFactory, Physics2DWasmPackageInput } from '../box2d-v3/wasm-loader';

export { downloadBox2DWasmPackage } from '../box2d-v3/wasm-transport';
export type { Physics2DWasmDownloadOptions } from '../box2d-v3/wasm-transport';

export { installBox2DWasmStartup } from '../box2d-v3/wasm-startup';
export type { Physics2DWasmStartupDependencies } from '../box2d-v3/wasm-startup';
export { BOX2D_COMPONENT_BACKEND_ID, parseBox2DWasmStartupSettings } from '../box2d-v3/startup-config';
export type { Physics2DWasmStartupSettings } from '../box2d-v3/startup-config';
export { registerAndSelectPhysics2DBackend } from './physics-selector';

export type { Physics2DDebugPrimitive, Physics2DDebugSnapshot } from '../spec/physics2d-debug';

export { buildPhysics2DDebugLineFrame, submitPhysics2DDebugSnapshot } from './physics-debug-lines';
export type { Physics2DDebugLine, Physics2DDebugLineRole, Physics2DDebugLineFrame,
    Physics2DDebugLineOptions, Physics2DDebugLineSink } from './physics-debug-lines';

export { encodePhysics2DDebugPacket, PHYSICS_DEBUG_WIRE_MAX_LINES,
    PHYSICS_DEBUG_WIRE_MAX_BYTES, PHYSICS_DEBUG_WIRE_MAX_COORDINATE } from './physics-debug-wire';

export { createPhysics2DDebugStreamPreamble, encodePhysics2DDebugStreamFrame } from './physics-debug-stream';

export { Physics2DDebugSampler } from './physics-debug-sampler';
export type { Physics2DDebugCaptureSource, Physics2DDebugFrameSender, Physics2DDebugSamplingOptions,
    Physics2DDebugSamplingResult } from './physics-debug-sampler';

export { Physics2DBrowserDebugPeer, PHYSICS_DEBUG_BROWSER_PATH } from './physics-debug-browser';
export type { Physics2DBrowserDebugOptions } from './physics-debug-browser';
