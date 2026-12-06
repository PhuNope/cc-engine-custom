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

## PH1b.1 — Operation capability contracts and adapter lifecycle primitives (2026-12-06)
Prior 50edd2a CI 47671035896 Vulkan passed; two selector tests passed, two failed because stripTypeScriptTypes discarded fixture nonce comment and identical data URI shared module state; Windows matrix cancelled. Fix executable nonce in test harness. Add optional typed immutable operations manifest on plugins, validate known boolean claims and required adapter, cannot declare unsupported integration (softBody/cloth/coupling). Operation diagnostics distinguish declared-supported (not conformance), unsupported, undeclared, not-integrated; get/check APIs exported; explicit plugin query dispatch guarded in PhysicsSystem 3D raycast and sweep variants, PhysicsSystem2D raycast/testPoint/testAABB, RigidBody enabling CCD; missing/undeclared warn+throw, legacy dispatch unchanged. CubeCollider capability alias matches same BoxShape. New physics-shared/world-lifecycle.ts bounded opaque generation handles, foreign/stale/copy rejection, invalidate before disposal, quarantine failed disposal slot, close attempts all cleanup; fixed-step bounded catch-up, fractional alpha, pause/reset, queued post-step mutations, reentrancy guard/fault state and close. Pure opt-in adapter helpers, NOT integrated into legacy PhysicsSystem scheduling or native FFI; no numeric native handle ABI, multi-world scene ownership, transform sync or solver conformance yet. New Node regression tests for declaration/guard and lifecycle. No new solver, dependency, Editor code or release; CI pending, full TS/game test not run. Next PH0 immutable upstream source lock/smoke build, PH1b.2 actual V2 world integration and more operation coverage, PH4/5 editor/build validation; Rendering SP3e.11 still pending.

Optional operation declarations: `operations: { raycast: true, sweepSphere: false, ccd: true }` (3D); 2D supports raycast/testPoint/testAABB. New plugins must explicitly declare operations before those gameplay calls; getPhysics3DOperation/getPhysics2DOperation and check equivalents provide diagnostics. Legacy queries still work without a manifest. No claims of actual conformance from declarations. Soft body/cloth/coupling cannot declare true yet. Adapter authors may use PhysicsHandleTable and PhysicsFixedStep from cocos/physics-shared/world-lifecycle.ts internally; these helpers do not replace existing scheduler or provide native resource ownership automatically.

- PH1b.1 CI follow-up: 0a13a8c CI 47671733016 Linux all ten physics tests passed; Windows four lifecycle tests passed but selector harness failed duplicate EDITOR declaration because import stripping expected LF on CRLF checkout. Normalize CRLF to LF before transforming selector fixture, retain all assertions. No runtime changes; follow-up CI pending. No tag/release.
