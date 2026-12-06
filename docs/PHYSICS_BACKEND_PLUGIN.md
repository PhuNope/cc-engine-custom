# Third-party physics backend plugin API v1

## Reuse gameplay components
Existing SphereCollider, BoxCollider (also exported as CubeCollider, the exact same constructor), RigidBody, Collider2D, BoxCollider2D, CircleCollider2D, RigidBody2D, joints and controllers are solver-neutral scene components. Their existing ccclass IDs and serialized fields do not change. Implement adapter interfaces in a separate plugin package, not subclasses of Component for each solver. For example:

```ts
import { registerPhysics3DBackend, selectPhysics3DBackend,
    getPhysics3DCapability, checkPhysics3DCapability,
    type Physics3DBackendPlugin } from 'cc';
import { MyWorld, MyBody, MyBox, MySphere } from './adapters';

const plugin: Physics3DBackendPlugin = {
    apiVersion: 1,
    id: 'studio.custom-physics',
    version: '1.0.0',
    adapters: {
        PhysicsWorld: MyWorld,
        RigidBody: MyBody,
        BoxShape: MyBox,
        SphereShape: MySphere,
    },
};
registerPhysics3DBackend(plugin);
selectPhysics3DBackend(plugin.id);
if (!checkPhysics3DCapability('Cloth')) {
    // Warns; don't instantiate unsupported simulation.
}
```

Run plugin bootstrap after loading native/WASM dependency and BEFORE director/physics subsystem initialization or any component factory. Register does not select; select is explicit, one selected plugin per dimension per startup. A late registration or selection fails; built-in module registration cannot replace selected plugin. 2D has corresponding named APIs registerPhysics2DBackend, selectPhysics2DBackend, listPhysics2DBackends, getPhysics2DCapability, checkPhysics2DCapability. Plugin IDs are namespaced, built-in IDs reserved, adapter records snapshotted/frozen; no automatic discovery, hot swapping, native binary loading or remote code trust. The game can omit existing solver modules when build clipping is wired in later; this commit does not yet change feature dependencies or build exporter.

Adapters implement existing spec interfaces (cocos/physics/spec, cocos/physics-2d/spec). PhysicsWorld required; other constructors optional, per collider/body/joint/controller. Constructor presence is adapter-present, not full solver conformance; implement every method in each supplied interface, map component lifecycle/units/events/filters/queries and document unsupported operations; no engine-generated fake solver. Missing selected plugin adapters cause a structured PhysicsCapabilityError and warning at actual factory boundary (including release); existing legacy paths remain unchanged apart from 2D joint builtin predicate refresh. get*Capability returns structured diagnostic, check*Capability warns/returns false for unsupported or not-integrated. For deformable/cloth capabilities no solver adapter can currently opt in: engine-side ports and component lifecycle are not implemented. No blanket claim that Box2D/Box3D support deformables. This API is startup-only; no safe live switch or multi-world ownership yet. Test actual selector code with minimal engine imports stubbed, not actual game bootstrap or third-party solver conformance.

## Deformable extension gates
SoftBody2D/3D, Cloth/Cloth2D, Rope2D/3D, DeformableMesh2D/3D, Fluid2D/3D and Vehicle3D are recognized diagnostics only, state not-integrated. Future PH7–PH10 introduce typed optional deformable ports independently of rigid solver, explicit cross-solver collision coupling capability and independent feature clipping. Never approximate soft body by rigid body, or claim cloth via spring joints, silently disable gameplay-critical components, or infer feature support from library brand. Build profile and scene validation should block required unsupported capabilities, optional visual-only degradation only with explicit policy and visible warning. Editor should show backend/version, scene/node/component, missing capability, target and mitigation; preserve serialized properties and inspect/edit unsupported components without executing simulation. No new serialized classes yet.
