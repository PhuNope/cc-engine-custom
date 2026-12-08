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

export { Box2DV3HostWorld, Box2DV3HostError } from '../box2d-v3/host-world';
export type { Box2DV3Host, Box2DV3HostResult, Box2DV3NativeHandle, Box2DV3NativeState,
    Box2DV3WorldConfig, Box2DV3BodyType, Box2DV3BodyState, Box2DV3BodyControl, Box2DV3BodyProperties, Box2DV3BodyAction, Box2DV3BodyQuery, Box2DV3Vec2 } from '../box2d-v3/host-world';

export { Box2DV3SceneSync } from '../box2d-v3/scene-sync';
export type { Box2DV3SceneBinding, Box2DV3ScenePose } from '../box2d-v3/scene-sync';

export { Box2DV3WasmHost } from '../box2d-v3/wasm-host';
export type { Box2DV3WasmModule, Box2DV3WasmContext } from '../box2d-v3/wasm-host';

export { Box2DV3PhysicsWorld, Box2DV3UnsupportedError, createBox2DV3WorldPlugin } from '../box2d-v3/physics-world';
export type { Box2DV3PhysicsWorldOptions, Box2DV3BodyScenePort } from '../box2d-v3/physics-world';

export { Box2DV3RigidBody } from '../box2d-v3/rigid-body';
export { createBox2DV3RigidBodyPlugin } from '../box2d-v3/component-plugin';

export type { Box2DV3ShapeDesc, Box2DV3NativeShapeDesc, Box2DV3ShapeMaterial } from '../box2d-v3/host-world';
export { projectBox2DV3Collider, projectBox2DV3WorldGeometry } from '../box2d-v3/collider-geometry';
export type { Box2DV3ColliderGeometry, Box2DV3ColliderGeometryInput, Box2DV3GeometryBounds } from '../box2d-v3/collider-geometry';

export { Box2DV3Collider, Box2DV3BoxShape, Box2DV3CircleShape } from '../box2d-v3/collider';
export type { Box2DV3ColliderBodyResolver } from '../box2d-v3/collider';
export { createBox2DV3ComponentPlugin } from '../box2d-v3/component-plugin';

export type { Box2DV3ShapeFilter } from '../box2d-v3/host-world';
export { projectBox2DV3CollisionFilter } from '../box2d-v3/collision-filter';
export type { Box2DV3CollisionMaskResolver } from '../box2d-v3/collision-filter';

export type { Box2DV3NativeStepEvent, Box2DV3StepEvent } from '../box2d-v3/host-world';

export { Box2DV3ContactSnapshot, Box2DV3ContactDispatcher, Box2DV3ContactDispatchError } from '../box2d-v3/contact-events';
export type { Box2DV3ContactEventName, Box2DV3ContactEmitter, Box2DV3ContactBinding, Box2DV3ContactEndReason } from '../box2d-v3/contact-events';

export type { Box2DV3WorldManifold } from '../box2d-v3/host-world';

export type { Box2DV3Query, Box2DV3QueryHit, Box2DV3NativeQueryHit } from '../box2d-v3/host-world';

export type { Box2DV3DistanceJointDesc, Box2DV3DistanceJointState } from '../box2d-v3/host-world';

export { Box2DV3DistanceJoint } from '../box2d-v3/distance-joint';
export type { Box2DV3JointResolver } from '../box2d-v3/distance-joint';

export { Box2DV3SpringJoint } from '../box2d-v3/spring-joint';
export type { Box2DV3SpringJointDesc, Box2DV3SpringTuning } from '../box2d-v3/host-world';

export { Box2DV3HingeJoint } from '../box2d-v3/hinge-joint';
export type { Box2DV3JointAnchors, Box2DV3RevoluteJointDesc, Box2DV3RevoluteSettings, Box2DV3RevoluteState } from '../box2d-v3/host-world';
export type { Box2DV3PrismaticJointDesc, Box2DV3PrismaticSettings, Box2DV3PrismaticState } from '../box2d-v3/host-world';
export { Box2DV3SliderJoint } from '../box2d-v3/slider-joint';
export type { Box2DV3WeldJointDesc, Box2DV3WeldTuning } from '../box2d-v3/host-world';
export { Box2DV3FixedJoint } from '../box2d-v3/fixed-joint';
export type { Box2DV3WheelJointDesc, Box2DV3WheelSettings, Box2DV3WheelState } from '../box2d-v3/host-world';
