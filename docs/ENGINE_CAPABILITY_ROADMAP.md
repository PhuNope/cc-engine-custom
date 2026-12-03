# Comprehensive Engine capability roadmap — Unity 6 / Cocos Creator 3.8 benchmark

Status: planned expansion requested by owner, 2026-12-03. This is a roadmap, not evidence of completed engine features. Preserve Cocos 3.8.8 TypeScript API and existing C++/JSB/PAL/platform runtime, and expand where measured needs justify it. No Rust game runtime, no Unity proprietary implementation or URP/HDRP port. Maintain Cocos license/attribution and dependency licenses. Upstream-compatible additive changes preferred; engine fork may evolve, with versioned migration when unavoidable.

## Research and baseline

Official documentation reviewed 2026-12-03:
- Unity 6 manual https://docs.unity3d.com/6000.0/Documentation/Manual/UnityManual.html — rendering/lighting, animation, audio, physics, UI, platforms, packages, multiplayer, optional tool packages, profiling.
- Unity runtime rendering comparison https://docs.unity.com/en-us/engine/6000.5/manual/render-pipelines/choose-a-render-pipeline/feature-comparison — illustrates different render feature tiers and tradeoffs, not a target to port. Unity 6 baseline remains 6.0.
- Unity profiler https://docs.unity3d.com/6000.0/Documentation/Manual/Profiler.html and asset workflow https://docs.unity3d.com/6000.0/Documentation/Manual/AssetWorkflow.html .
- Cocos Creator 3.8 LTS https://docs.cocos.com/creator/3.8/manual/en/ — graphics/custom pipeline, 2D/3D, UI, procedural animation, particles, physics, audio, terrain, tween, asset manager, localization, native plugin/profiler/JSB, WebSocket/HTTP.
- Cocos asset manager https://docs.cocos.com/creator/3.8/manual/en/asset/asset-manager.html ; bundles https://docs.cocos.com/creator/3.8/manual/en/asset/bundle.html ; built-in effects https://docs.cocos.com/creator/3.8/manual/en/shader/effect-builtin.html ; Unity developer guide https://docs.cocos.com/creator/3.8/manual/en/guide/unity/ .
- Fork audited at 505d09a8f9091a3f0e1414d8ab0920b34dce758d: source tree includes cocos/{2d,3d,animation,asset,audio,core,game,gfx,gi,input,native-binding,particle,particle-2d,physics,physics-2d,profiler,render-scene,rendering,scene-graph,serialization,sorting,spine,terrain,tiledmap,tween,ui,video,web-view,webgpu,xr}. Presence alone does not prove functionality on a target; E1.3/E2 actual execution still pending. E5/E6 module/platform plans are retained; M1 editor npm baseline implemented but uncompiled. No new runtime code in this research session.
- Cross-repo counterpart: https://github.com/PhuNope/cocos-editor-rust/blob/main/docs/EDITOR_CAPABILITY_ROADMAP.md and existing MODULE_AND_PLATFORM_BUILD_PLAN.md.

## Capability comparison

| Family | Unity reference | Cocos/fork starting point | Decision |
|---|---|---|---|
| Core and scripting | GameObject/components, lifecycle, scene loading, managed scripting | Node/Component, director, decorators, serialization, TS | Keep Cocos component API, improve data/schema/lifecycle contracts, module support E5/E8 |
| Assets | Import pipeline, resources, bundles, optional Addressables | AssetManager, bundles, UUID/sub-assets | Reuse Cocos loader; complete editor import/runtime manifest and versioning E7 |
| Graphics | Pipeline tiers, shaders/materials, lighting, post-processing, profiling | gfx, rendering, GI, custom pipeline, effects, 2D and 3D | Capability profiles, test and optimize existing backends, not clone Unity pipelines E9 |
| 2D/UI | Sprites, tilemaps, UI layout/text, input | SpriteFrame, atlas, sorting, tilemap, UI, text | Pixel fidelity, accessibility/localization and authoring parity E10 |
| Animation | Clip/state machines, animation blending, Timeline and camera packages | Animation graph, skeletal/procedural, tween, Spine | Verify runtime graph/clip semantics, extend optional cinematic/camera abstractions E11 |
| VFX/world | Particle systems, optional graph, terrain/LOD | particle/particle-2d, terrain | Build authoring contracts, profile CPU/GPU paths, optional graph spike E12 |
| Simulation/audio/input | 2D/3D physics, character controller, input, audio | Physics backends, input, audio | Verify backends/targets and provide stable configuration/debug adapters E13 |
| Diagnostics | CPU/GPU/memory profiling, frame inspection | profiler/native instrumentation | Versioned telemetry, frame diagnostics, budget baselines E14 |
| Advanced gameplay | Navigation, networking/multiplayer, data-oriented/jobs and optional packages | Core scene graph; audit each additional capability | Optional modules after measured need, no second ECS or default cloud dependency E15 |
| Platform | Native/Web/mobile, package and toolchain ecosystem | PAL/native/JSB/platform templates | E6 capability and SDK-based packaging, target acceptance not template presence |

## Execution gates

G0: repair reproducible build/test toolchain and CI; E1.3 declarations, E2 real exporter smoke, custom feature E4 tests; log actual failures. Engine fork lacks original Jest setup tree, audit and restore test runner or use existing standalone browser harness plus native tests, not fake serializer. Run tests on real checkouts. Preserve source-of-truth sync: custom engine-features live in editor cocos-shared, sync downstream.

G1: E5 M2–M6 portable module pipeline (M1 editor baseline), E3 real preview, E7 asset import/load/bundles, E6 Web real 2D game with 2D/UI and telemetry minimum. Module and engine class registration ordering must precede native deserialization. No Node runtime in shipped games. Existing E2 object fixture injection does not prove asset import/renderer.

G2: E6 native desktop/mobile/mini-game and E10/E11/E13 core gameplay, E14 profiling. Qualification independent per target; share fixtures and build contracts; test actual device/browser/SDK. Existing Cocos capabilities first.

G3: E9 3D/render authoring and E12 VFX/terrain, E8 richer authoring/schema, E15 optional advanced modules, production profiling and extension support. Independent tasks can move earlier where dependencies ready (e.g. E8 stable IDs, E14 instrumentation); no calendar guarantee. Editor roadmap G0–G3 governs paired delivery.

## Work packages E7–E15

All below planned. Each acceptance is a real engine/API test, not only presence of class or generated file. Use small compatible changes and feature modules; preserve old API unless migration is documented.

| ID | Work | Dependency | Acceptance |
|---|---|---|---|
| E7.1 | Runtime asset identity: stable UUID/sub-asset, imported metadata contract, importer artifacts and dependency resolution, async load/cancel, explicit missing/error path | E2/editor 5 | Imported real texture/SpriteFrame, audio, prefab and script ref load via actual AssetManager, not fixture injection |
| E7.2 | Bundle/catalog: scene entry and dependency dedup, content hashes, local/remote catalog/version/cache, streaming/load priority, unload/release/reference accounting | E7.1/E6 | Bundle on Web/native loads, version mismatch and corrupted assets fail; repeated load/release no measured leak |
| E7.3 | Asset types: texture formats/compression, atlas, fonts/audio, glTF/model/mesh/clip/material, typed ScriptableObject, fallback and target import capability | E7.1/E9/E10/E11 | Reference fixtures decode and render/play correctly; unsupported formats report before package |
| E8.1 | Scene/lifecycle: stable object/component IDs, hierarchy/reference remap, additive scene/stage, persistence, activation/enable/disable/destroy ordering, play-edit snapshot | E2/E4/E3 | Scene/prefab load/reload, nested clone reference remap, documented lifecycle ordering, no source mutation |
| E8.2 | Scripting/schema: typed property metadata, custom serialization/callback, generic/component/interface query, schema version/migration, event binding, script error reporting, deterministic class registration | E4/E5 | TS and portable JS classes register once, nested object/array/ref roundtrip, migration preserves data or explicit error |
| E8.3 | Gameplay helpers and data: configurable event bus, object pooling, timers/scheduler, service composition as optional utilities, deterministic save/load adapter; no global singleton forcing | E8.1/E8.2 | Tests for reuse/reset, unsubscribe/destroy, clock semantics, persistence schema upgrades; no duplicate ECS |
| E8.4 | Editor bridge: versioned inspection/gizmo/picking/snapshot/schema/export contracts, commands and validation, preview-only instrumentation stripped from production | E3/E14 | Runtime bridge works on reference engine; release build excludes editor-only code |
| E9.1 | Rendering audit: existing forward/deferred/custom pipeline and gfx backends, WebGL2/WebGPU/native APIs as actual capabilities; device loss, resize, render targets, batching/instancing/culling | E6/E14 | Reference render scenes per backend/tier, fallback diagnostic, screenshot tolerances and measured frame cost |
| E9.2 | Materials/shaders: effect compiler, uniforms/textures/variants, PBR, shader cache, material instances, render pass/resource contract and editor preview | E9.1/E7 | Shader compile errors preserve prior valid material; editor/runtime pixel comparisons; cache invalidation tests |
| E9.3 | Lighting/quality: shadows, probes, lightmaps/GI, sky/fog, post-processing, LOD and camera layers where available; mobile/desktop quality presets | E9.1/E9.2 | Reference lit scenes and baked assets, graphics feature gates and performance measurements on targets |
| E9.4 | 3D authoring renderer/picking bridge: offscreen render/texture or IPC spike, depth/object ID or ray picking, camera/projection/overlay, no new renderer unless justified | E8.4/E9.1 | Editor lit mesh/picking and camera matches runtime, bounded frame latency, robust resize/cleanup |
| E10.1 | 2D rendering: atlas/dynamic atlas, sorting, Sprite/nine-slice/mask, tilemaps, pixel-perfect and 2D lighting if supported | E7/E9.1 | Atlas UV/ordering/mask/tilemap screenshots on actual Web/native, no regress draw calls |
| E10.2 | UI runtime: anchors/widgets/layout, safe area/design resolution, focus/navigation, scroll/editbox, event routing, text rendering/font fallback, accessibility hooks and localization | E7/E13 | Multi-resolution, keyboard/touch, locale/RTL capability tests; actual UI event and layout |
| E11.1 | Animation: clip/curve/keyframes/interpolation/tangent/events, animator graph/layers/blends/masks/transitions, playback/scrub contract | E8/E7 | Golden curve samples and graph transitions, loop/events and pause/step match authoring |
| E11.2 | Skeletal/Spine and procedural animation, IK/retarget audit, tween sequences, camera rig/timeline/cutscene modules as optional utilities | E11.1/E9 | Imported rigs/clips and Spine on supported targets, deterministic timeline/seek and event tests |
| E12.1 | Particle/trail: 2D/3D emitters, CPU/GPU paths, curves/gradients, deterministic seed where supported, bounds and preview controls | E9/E11 | Seeded fixture under defined tolerance, CPU fallback and measured particle budget |
| E12.2 | Terrain: heightmap/material/LOD, collider linkage, streamed/chunked terrain optional; graph-based effects/VFX compiler feasibility | E7/E9/E13 | Save/import/load and render/collision reference terrain, memory/LOD measurement; graph only after spike |
| E13.1 | Physics: backend parity matrix (actual supported 2D/3D), rigidbodies/colliders/joints/character controller, fixed step, contact/trigger/query, layers/materials, debug shapes | E8/E6 | Collision/query/trigger/joint fixtures, step ordering and tolerance across supported backends; no unsupported determinism promise |
| E13.2 | Input: action map/rebind, keyboard/touch/gamepad, focus and platform capability, event normalization; optional replay input trace | E6/E10 | Real browser/device input and rebind tests, focus/pause/no stuck keys |
| E13.3 | Audio: import/decode, source/listener/spatial/attenuation, mixer groups and pooling (audit existing API), pause/resume, browser autoplay, device route | E7/E6 | Real clip playback and mixing/volume/lifecycle tests, permission/autoplay diagnostic |
| E14.1 | Profiling/telemetry: CPU markers, frame/draw/batch statistics, GPU timers if supported, memory/asset lifetimes, native JSB overhead, bounded captures | E3/E9/E7 | Versioned report with true measured counters, overhead budget baseline, missing counters explicitly unavailable |
| E14.2 | Frame/scene debugging and remote device capture: source maps/stack, render pass/resource inspector, physics/navigation overlays, transport loopback/auth, no production debug server by default | E14.1/E8.4 | Capture known scene and correlate script location; security/size limits and release stripping |
| E14.3 | Optimization workflow: benchmark startup/frame/memory/package size, allocation/pooling, batching, shader warmup, streaming/GC, native bridge cost; jobs/workers only for profiled bottleneck with safe ownership | E6/E14.1 | Before/after pinned reference measurements on desktop/mobile/Web, no fabricated speedup; regress thresholds reviewed |
| E15.1 | Navigation/pathfinding: audit maintained NavMesh/A* integrations and platform availability, agent/path/obstacle and bake contract; optional library, not core rewrite | E5/E13/E7 | Reference map path/agent obstacle test, package/SDK/license and runtime capability verified |
| E15.2 | Networking: portable HTTP/WebSocket transport, optional multiplayer messaging/state replication/snapshot/interpolation, explicit authority and validation; external server not built into engine | E5/E6/E8 | Local test server, latency/disconnect/reconnect and invalid message tests; no mandatory cloud |
| E15.3 | Optional XR, native plugins/FFI, WebAssembly, visual scripting, portable AI/ML and worker/job modules; audit security, target JS feature level, licensing and performance before selecting | E5/E6/E14 | Per-module feasibility spike + sample on declared target before Supported; no universal compatibility or Unity C#/Burst/DOTS port |

## Architecture and quality

Editor controls project assets, build profiles, job orchestration and UI; Engine controls runtime execution, loader, target capability, graphics/physics/audio/input implementations. Keep platform APIs behind existing PAL/JSB/gfx/physics interfaces, avoid platform branching in game components. Use versioned manifests for runtime build and editor bridge; narrow adapters and stable public API, explicit dependency injection where useful. Cocos custom features source-of-truth remains editor cocos-shared/engine-features; sync, not hand edit. No general Node runtime; conditional package resolution and target diagnostics via E5. Data-oriented optimization, ECS, jobs, GPU compute or alternate backends require measured spike; retain Node/Component as canonical API.

Acceptance matrix: reference scenes 2D UI, animated prefab, portable npm script, imported asset bundle, physics/audio/input, 3D lighting/terrain and VFX. Track Planned / Implemented / Accepted / Blocked per target. CI build/declarations/runtime smoke and native SDK checks where available; record host/engine revision/toolchain. No release of tools until owner approves. Native game release packaging is allowed within E6; no store publish automation. Keep changelog migration and regression evidence for each pushed change. Do not state Unity parity or arbitrary target support from documentation research alone.

## URP benchmark refinement
See [RENDER_PIPELINE_ROADMAP.md](RENDER_PIPELINE_ROADMAP.md) for E9-R0–R11, official URP 17 / Cocos CRP comparison, concrete fork paths, profile/pass/volume/2D/advanced path and measurement acceptance. Refines E9/E10/E14/E6; do not replace Cocos with Unity URP. R0/R1 after G1 real preview and minimum asset import, advanced paths later. Legacy E2 smoke remains.

## E8.2-S — SerializeReference and SerializeRecord (planned)

Shared contract and S0–S7 work packages: [SERIALIZATION_ROADMAP.md in Editor](https://github.com/PhuNope/cocos-editor-rust/blob/main/docs/SERIALIZATION_ROADMAP.md) (initial commit 3b865547e4670d4d1b90b3fc8e4e46370de3bea7). Paired Editor Phase 9.6. SerializeReference follows Unity-inspired managed references; SerializeRecord is our TypeScript dictionary extension, not a Unity attribute.

- S0/S1: audit Cocos dynamic/compiled serializer and clone, explicit decorator/schema metadata, stable class and interface IDs, class registration before scene load. Extend exports/declarations; edit shared source in Editor cocos-shared/engine-features and sync, not hand-edit downstream copy.
- S2: host-local managed graph (Component/SO), polymorphism/null/aliasing/cycles; allocate then hydrate; resolve external refs before once-per-object post callbacks and lifecycle. Preserve unknown type payload in authoring, strict export/runtime diagnostic, no arbitrary class/eval or silent {} fallback. Clone independent host with same internal aliasing.
- S3: typed Record keys/values, string/numeric/enum keys, nested values and managed ref composition, canonical key normalization, reject collisions/unsafe prototype keys; Object keys via SerializableMap S3b; Set/symbol keys deferred. Explicit descriptors for erased TS types.
- S4/S5: compatible Inspector/schema and Prefab/SO contract; stable ref ID and typed record key override paths, deep clone, migration and undo; no cross-host managed identity (shared SO uses asset UUID).
- S6/S7: prove native table reference indices and record/clone behavior in actual Cocos; if direct encoding fails, versioned hydration adapter before lifecycle. Extend E2 fixtures to assert shared identity/cycles, subclass, dictionary, prefab isolation, missing class and malformed keys. Real AssetManager/lifecycle acceptance after E7/E3; target and performance validation. Preserve legacy by-value ISerializable semantics and old files.

S0/S1 independent of runtime blocker; G0/E2/M2 priority remains. Rendering R1/R2 may consume managed graph and typed Record configuration, but no automatic cross-asset sharing or new SO render pipeline API is approved by this plan. No implementation yet.

### E8.2-S3b — SerializableMap<K,V> / SerializeMap (planned)

Shared contract: [Editor serialization roadmap](https://github.com/PhuNope/cocos-editor-rust/blob/main/docs/SERIALIZATION_ROADMAP.md), commit dfeb11569adf0cc5f129a96502455891058a4253. Owner requested a dedicated object-key type. Add SerializableMap<K,V> from cc, backed by ES Map, and @SerializeMap({key:...,value:...}) explicit recursive metadata. No Node runtime; not a Record coercion or native Map auto-serialization claim. Preserve insertion order and reference equality (distinct equal-field objects remain distinct). Key descriptors: string/finite number/boolean/enum, managedRef, asset/SO and scoped node/component; no unsupported inline object keys, symbols, Set/WeakMap or cyclic collection container identity in first milestone. Managed object graph cycles remain supported.
- Store ordered typed entries with host-local managed IDs or stable external identity; allocate objects and resolve all keys/values before populating maps and callbacks/lifecycle. Reject duplicate/ambiguous resolved keys, retain missing-type raw payload for editor recovery, strict export fails.
- Extend S4–S7 Inspector, undo, prefab override key paths and clone/remap, native entry encoding/hydration spike and actual E2/E7 tests. Acceptance: alias identity across fields/key/value, equal-field distinct keys, same-key update, insertion order, clone isolation and internal ref remap, canonical external asset key, malformed/duplicate/missing key diagnostics. Preserve legacy Record semantics.
- S3b depends S1/S2/S3. Shared TS source of truth remains Editor cocos-shared/engine-features; implement there and sync. No runtime or declarations changed yet.
