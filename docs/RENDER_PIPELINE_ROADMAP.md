# E9-R — URP-inspired cross-platform rendering roadmap

## 2026-12-21 · Managed Camera V2

- [x] CRP2b — execute world Sprite groups in Builtin WebGL2 queues with layer filters, Material overrides and stencil.
- [x] CRP2c — verified Sprite redraws before and after opaque/mask against real meshes. Exposed IDs 2 and 3.
- [x] CRP2d — bind one authored DEFAULT MeshRenderer with indexed .mesh and .mtl assets in Camera V2.
- [x] CRP2e — mixed authored scene, Before/After Opaque and stencil in initial and streamed captures.
- [x] CRP2f — shared static meshes and materials, per-owner release and rollback in managed Camera Play.
- [x] CRP2g — [opaque depth and reversed submissions](OPAQUE_DEPTH.md) on overlapping shared meshes (2026-12-22).
- [x] CRP2h — [shared Mesh frustum culling and re-entry](SHARED_FRUSTUM.md) with stable WebGL buffers (2026-12-22).
- [x] CRP2i — [orthographic Camera movement](SHARED_FRUSTUM.md) across stationary shared meshes with verified return (2026-12-22).
- [x] CRP2j — [orthographic zoom](SHARED_FRUSTUM.md) with fixed transforms, pixel width checks and restoration (2026-12-22).
- [x] CRP2k — [bounded wheel zoom](SHARED_FRUSTUM.md) with culling, viewport change and reset checks (2026-12-22).
- [x] CRP2l — [drag panning with wheel zoom](SHARED_FRUSTUM.md), capture cancellation and reset (2026-12-22).
- [x] CRP2m — [zoom at the pointer](SHARED_FRUSTUM.md) with high-DPI pixel and world-point checks (2026-12-22).
- [x] CRP2n — [triangle picking after pan and zoom](SHARED_FRUSTUM.md), owner highlight, drag suppression and deselection (2026-12-22).
- [x] CRP2o — [frame selection](SHARED_FRUSTUM.md) with F or a button, recover culled owners and refit on resize (2026-12-22).
- [x] CRP2p — [Shift-click multi-selection](SHARED_FRUSTUM.md) and combined bounds framing (2026-12-22).
- [x] CRP2q — [rectangle selection](SHARED_FRUSTUM.md) with live preview and cancellation after pan, zoom and resize (2026-12-22).
- [x] CRP2r — [move a selection](SHARED_FRUSTUM.md) with preserved offsets, focus and Escape rollback (2026-12-22).
- [x] CRP2s — [optional grid snapping](SHARED_FRUSTUM.md) for group translation, with a live displacement guide (2026-12-23).
- [x] CRP2t — [X and Y movement constraints](SHARED_FRUSTUM.md) with shortcuts, drag guides, grid snapping and cancellation (2026-12-23).
- [x] CRP2u — [arrow-key nudging](SHARED_FRUSTUM.md) with axis constraints and grid steps (2026-12-23).
- [x] CRP2v — [undo and redo movement](SHARED_FRUSTUM.md) with one step per drag or held arrow (2026-12-23).
- [x] CRP2w — [numeric XY offsets](SHARED_FRUSTUM.md) with decimal validation, axis locks and one undo step per application (2026-12-23).
- [x] CRP2x — [world position](SHARED_FRUSTUM.md) for one selected owner, absolute XY input, axis locks and undo (2026-12-23).
- [x] CRP2y — [group center](SHARED_FRUSTUM.md) with a projected marker and absolute XY placement of the combined bounds in one undo step (2026-12-23).
- [x] CRP2z — [align selected owners](SHARED_FRUSTUM.md) by world bounds on X or Y in one undo step (2026-12-23).
- [x] CRP2aa — [distribute selected owners](SHARED_FRUSTUM.md) with equal gaps on X or Y, fixed outer edges and one undo step (2026-12-23).
- [x] CRP2ab — [set an explicit edge gap](SHARED_FRUSTUM.md) on X or Y with a fixed edge or center for two or more owners (2026-12-24).
- [x] CRP2ac — [preview spacing and the fixed anchor](SHARED_FRUSTUM.md) with projected mesh outlines. Escape cancels without changing history (2026-12-24).
- [x] CRP2ad — [frame the current and proposed layouts](SHARED_FRUSTUM.md) on overflow with draft and history preserved (2026-12-24).
- [x] CRP2ae — [choose automatic or manual preview framing](SHARED_FRUSTUM.md) per tab with explicit framing available in both modes (2026-12-24).
- [x] CRP2af — [export committed positions](SHARED_FRUSTUM.md) for every viewer mesh owner as JSON v1 (2026-12-24).
- [x] CRP2ag — [import committed positions](SHARED_FRUSTUM.md) from validated JSON v1 as one undoable viewer edit (2026-12-24).
- [x] CRP2ah — [native Editor layout preflight and one undoable import command](SHARED_FRUSTUM.md) for identity-root static leaf mesh owners (2026-12-24).
- [x] CRP2ai — [native JSON chooser, path and drop input](SHARED_FRUSTUM.md) with bounded read-only preflight (2026-12-24).
- [x] CRP2aj — [read-only Scene View layout ghost and explicit Frame Preview](SHARED_FRUSTUM.md) (2026-12-24).
- [x] CRP2ak — [native Editor export of current authored layout JSON v1](SHARED_FRUSTUM.md) with exclusive new-file output (2026-12-24).
- [x] CRP2al — [disk-backed Save Scene, cold reopen and managed artifact pixel qualification](SHARED_FRUSTUM.md); OS-contained Play/Stop regression added (2026-12-25).
- [x] CRP2am — Windows-only Editor and saved-layout Play/Stop; preview packaging qualified by CRP2an (2026-12-25).
- [x] CRP2an — exact Windows Job descendant readiness, native Windows ZIP/G0/Camera V2 passed (2026-12-25).
- [x] CRP2ao — Editor direct scene launch; actual Windows EXE/ZIP, G0 and Camera V2 passed (2026-12-25).
- [x] CRP2ap — native pivot Align/Distribute; Windows ZIP/G0 passed; native Align Y after CRP2aq dispatch repair passed (2026-12-25).
- [x] CRP2aq — explicit Gap X/Y, fixed anchors; Windows ZIP/G0 and real Align/Gap Save/Play/Stop passed (2026-12-25).
- [x] CRP2ar — native indexed mesh Bounds X/Y; paired Windows min-Y silhouette-edge qualification passed (2026-12-25).
- [~] CRP2as — native indexed mesh Edge Gap X/Y; paired Windows old non-clear oracle failed 0px (2026-12-25).
- [~] CRP2at — 37px actual gap vs 35.8px estimate; absolute edge offset 3.08px, Distribute skipped (2026-12-25).
- [~] CRP2au — measured render Camera projection and fixture evidence, independent Windows mesh gate (2026-12-28).

## CURRENT POLICY — 2026-12-05: new runtime only

[UNIFIED_RENDERING_CANVAS_VFX_ROADMAP.md](UNIFIED_RENDERING_CANVAS_VFX_ROADMAP.md) supersedes all earlier legacy-default/opt-in/dual-renderer/legacy-fallback requirements below. Rendering V2 is the sole shipping target; V0 chooses reuse/refactor scope, not whether to keep legacy. Old code/fixtures are migration references only. Remove obsolete renderer, preview/build and particle switches after replacement gates; no runtime legacy adapter. Offline conversion or diagnostic for old assets; preserve source backups and staged new-output rollback. New CPU simulation is explicit, not a GPU fallback. N0–N6 and P0–P9 add Canvas overlay without camera, world SpriteRenderer, unified particle and GPU Visual Effect Graph, collision and real target gates. No implementation in this planning session.


Status: planned, 2026-12-03. Owner requested URP comparison and plan update. Benchmark Unity 6.0 / URP 17 against Cocos 3.8.8 at fork commit fe13cdc856574b6a6c86dc86a6e362b68103721f. No implementation or runtime benchmark this session. Goal: comparable useful workflows and scalable visuals for 2D/3D, not binary/API compatibility with Unity, HLSL/ShaderLab import or a proprietary code port. Retain Cocos CRP, GFX, PAL, JSB and Effect assets.

## Official research

- Unity 6.0 feature matrix: https://docs.unity3d.com/6000.0/Documentation/Manual/render-pipelines-feature-comparison.html
- URP asset configuration: https://docs.unity3d.com/6000.0/Documentation/Manual/urp/universalrp-asset.html
- RenderGraph: https://docs.unity3d.com/6000.0/Documentation/Manual/urp/render-graph-introduction.html
- URP 17 changes: https://docs.unity.com/en-us/engine/6000.0/manual/render-pipelines/universal-render-pipeline/urp-whats-new
- Volumes: https://docs.unity.com/en-us/engine/6000.0/manual/post-processing-and-full-screen-effects/urp/volumes-landing-page/volumes
- Camera stacking: https://docs.unity.com/en-us/engine/6000.0/manual/cameras/urp/multiple/camera-stacking-concepts
- 2D renderer settings: https://docs.unity.com/en-us/engine/6000.0/manual/unity2d/2d-urp/2drenderer-data-overview
- Cocos new/legacy pipeline: https://docs.cocos.com/creator/3.8/manual/en/render-pipeline/overview.html
- Cocos built-in CRP: https://docs.cocos.com/creator/3.8/manual/en/render-pipeline/use-builtin-pipeline.html
- CRP authoring: https://docs.cocos.com/creator/3.8/manual/en/render-pipeline/write-render-pipeline.html
- Builtin post effects: https://docs.cocos.com/creator/3.8/manual/en/render-pipeline/use-post-process.html ; older custom postprocess https://docs.cocos.com/creator/3.8/manual/en/render-pipeline/post-process/
- Cocos forward/deferred shaders: https://docs.cocos.com/creator/3.8/manual/en/shader/forward-and-deferred.html

## Fork evidence and gaps

| Feature family | URP benchmark | Fork evidence / planned gap |
|---|---|---|
| Render paths | Forward, Forward+, Deferred, dedicated 2D | New Builtin CRP is forward; legacy forward/deferred, custom path and cluster-build/culling effects present. Do not infer production Forward+ or new-CRP deferred from those files. |
| Pass extensibility | RenderGraph, renderer features, custom passes | cocos/rendering/custom/{render-graph,compiler,executor,pipeline,index}.ts; setCustomPipeline registry; reuse graph/resource API, validate backend behavior. |
| Pipeline assets | Configurable renderer assets and quality settings | editor/assets/default_renderpipeline/{builtin-pipeline,builtin-pipeline-settings,builtin-pipeline-types}.ts; settings per camera, shading scale, MSAA, HDR decisions, mobile forward selection. Need project-level serializable profile/renderer contract. |
| Shadows and lighting | Additional lights, CSM, shadow quality, baked GI/probes, cookies | builtin-pipeline.ts ForwardLighting and BuiltinForwardPassBuilder, spot shadow passes, CSM, planar shadows, reflection probes; cocos/gi/light-probe and cocos/3d/reflection-probe. Bake/import and quality matrix unverified. |
| Post effects | Volume blending, bloom, grading, tonemap, DOF, SSAO, TAA, vignette etc. | Builtin settings include bloom, LDR grading, FXAA, FSR, shading scale; builtin-dof-pass.ts exists. Separate cocos/rendering/post-process contains TAA, HBAO, DOF, bloom, FSR, grading etc. Do not assume interchangeable with new Builtin. Need compatible passes and volume framework. |
| Compositing | Camera stack (renderer restrictions), depth/opaque textures, render targets | Cocos ordered cameras and render textures; explicit base/overlay-style compositing, clear/depth/alpha/UI ordering contract is missing/unverified. |
| 2D | Lights, shadows, blend styles, normal maps, pixel-perfect | cocos/2d/renderer/batcher-2d.ts, sorting, atlas; dedicated lit-sprite pipeline needs audit/spike, preserve fast unlit UI. |
| CPU/GPU | SRP Batcher, instancing, GPU Resident Drawer in compatible configurations, graph optimization | cocos/rendering/instanced-buffer.ts, scene-culling.ts, 2D batching. Need state-change profiling and resource lifetime measurement; no claim of SRP Batcher equivalence. |
| Tooling | Shader Graph, Frame Debugger, Render Graph Viewer, Rendering Debugger | Cocos Effect system and profiler present; editor integration, graph visualization, material preview, shader variant reporting needed. |
| Target features | Backend-dependent URP options | cc.config.json features custom-pipeline, custom-pipeline-builtin-scripts (dependentScripts), custom-pipeline-post-process, legacy-pipeline, gfx-webgl/webgl2/webgpu, 2d/3d. Must bundle real dependent scripts/assets, not merely enable module flag. |

Current scripts/editor-export-smoke/run.mjs builds legacy-pipeline with gfx-webgl for object deserialization, no game boot/render. Keep that baseline unchanged initially. Add separate real-render CRP smoke after E2, E5, E3 and minimal E7 shader/asset import; do not claim render acceptance from E2. New Cocos Builtin template code is in editor/assets, so explicitly audit packaging and registration/class IDs for its dependent scripts and effects before setting pipeline name. Native JSB uses separate paths; qualify independently.

## Work packages (stable E9.1–E9.4 remain, R tasks refine them)

| ID | Deliverable | Gate | Acceptance |
|---|---|---|---|
| R0 / E9.1 | Capability audit and reproducible render fixture runner: legacy vs CRP, feature/script/effect dependency closure from cc.config, pipeline selection/registration before startup, real engine boot, WebGL2 reference, fallback/diagnostics | G0/E2 -> E3/E5/E7 minimum | Lit cube, unlit sprite/UI, real texture/material render; actual screenshots; resize, disposal, missing resource and unsupported backend fail visibly. Legacy serialization smoke unchanged. |
| R1 / E9.1 | Versioned project RenderPipelineProfile, RendererProfile, QualityProfile, capability negotiation, per-target/profile selection and camera overrides. V2 Renderer2D/Forward3D/Custom modes, render paths only when qualified. Shared JSON schema/version/migration and default selection. | G1/R0 | Same profile in Editor preview/game build; reject unsupported settings before launch or disclose explicit fallback. Old assets require one-time conversion or diagnostic; no legacy runtime mode. |
| R2 / E9.1 | CRP pass feature registry inspired by renderer features: typed descriptors, injection stages, read/write/resource format/size/lifetime declarations, dependencies, per-camera filtering, graph compiler/validation. Reuse existing Cocos graph, not second graph executor. Fullscreen and render-objects examples. | R0/R1 | Deterministic ordering; cycle/read-before-write/conflicting access/unsupported texture format diagnostics; transient lifetime/resize and multiple camera isolation; disable feature removes unnecessary passes. |
| R3 / E9.3 | Lighting/shadow baseline: directional/point/spot, PBR, HDR/linear color, shadow atlas/bias/PCF/CSM, additional lights budget, ambient/sky/fog, reflection/light probes and lightmap import. Audit bake tool availability; no promise of APV. | R0/R1/E7 | Lit reference scene, cascades/bias/probes with image tolerance; quality presets and shadow costs measured. |
| R4 / E9.3 | Post pipeline: exposure (fixed), tone mapping, Bloom, LUT/color grade, vignette, chromatic aberration, FXAA, MSAA, render scale + FSR spatial upscaling. Define HDR/LDR order and linear/sRGB conversion. Optional DOF/HBAO/SSAO/SMAA/TAA after pass compatibility audit. | R2/R3 | On/off screenshots, color-space/alpha correctness, render scale, depth dependency, no-op pass removal, no leaking resources. TAA history resets on cut/resize/scene change; motion vectors and AA incompatibilities documented. |
| R5 / E9.3 | VolumeProfile and Volume component: global/local collider bounds, priority, weight, blend distance, override masks, deterministic interpolation and camera layer mask; reuse Cocos settings adapter. | R4/E8 | Two overlapping local volumes + global default; per-camera deterministic blending, no per-frame asset mutation; unsupported effect errors. |
| R6 / E9.3 | Camera compositor: base/overlay semantics (project-specific API), render texture, viewport/split-screen, clear/depth inheritance, final post once as configured, UI sharp at native resolution, alpha/premultiplication; avoid unsupported 2D/3D mixes. | R2/R4/E10 | Game/UI/minimap/render texture and split screen, depth occlusion and no duplicate post, resize/hot reload. |
| R7 / E10.1 | Dedicated optional 2D lighting: global/point/shape lights, sorting-layer masks, light textures, normal map sprite materials, blend styles, 2D shadow caster shapes; pixel-perfect orthographic mode. Spike first, keep unlit renderer/UI independent. | G2/R2/E7/E10 | Lit sprites, overlapping lights, occluders, atlas and masks; no regression unlit batch path, mobile fill-rate budget measured. |
| R8 / E9.1 | Advanced 3D paths: qualify clustered/tiled Forward+ and deferred on CRP separately; light lists, GPU compute vs CPU fallback, MRT formats, transparent forward stage, decals (screen/DBuffer only where viable), rendering layers/cookies. | G3/R2/R3 | Many-light scene compare visual and CPU/GPU cost against forward; reject unsupported compute/MRT; AA/transparent path tests. Only enable where benefit measured. |
| R9 / E9.2 | Effect/material library and authoring contract: Lit, Simple Lit, Unlit, Sprite Lit/Unlit, particle; shader feature/keyword variants, reflection, validation, compilation/cache/warmup, strip only provably unused variants from build profile; graph-to-Effect compiler spike. | R3/E7/E6 | Materials and variants render consistently; compiler errors preserve last valid output, source map/diagnostic, build size/startup benchmark. |
| R10 / E14 | Frame/graph telemetry: pass/resource DAG, dependencies, lifetime/format/size, draw/triangle/batch/state changes, CPU and optional GPU timers; frame capture and debug views (normals/depth/overdraw/shadow atlas). | R0 instrumentation, expands R2–R9 | Actual counters, missing GPU timer marked unavailable; capture bounded and stripped in release. |
| R11 / E9.1/E6 | Optimization and target qualification: graph culling/lifetime reuse where Cocos supports it, bandwidth/load-store, batching/instancing/culling, shader variant control, adaptive resolution (optional hysteresis), native GPU capability tests. | G1 baseline; G2/G3 per target | Reference device matrix, same content/resolution and quality, measured median/p95 frame CPU/GPU, draw/state changes, estimated/actual GPU memory labeled, startup and bundle size. No unsupported performance promises. |

## Target profiles (proposed defaults, not verified)

Mobile Low / Web Low: forward, unlit 2D or simple lit, limited additional lights, low shadow tier or disabled, no mandatory depth/opaque copy, post off by default. Web Standard / Mobile Standard: forward + measured shadows, selected spatial AA and optional low-cost bloom/upscale. Desktop High: qualified forward/clustered/deferred, HDR, shadows/probes, optional AO/DOF/TAA only if compatible. 2D Lit: optional dedicated path, native UI composition. Custom profile permits per-target feature overrides; no automatic fallback without diagnostic. WebGPU, Metal/Vulkan/D3D via existing GFX/native backend only after actual capability check; mini-game/device limits separate. No ray tracing/HDRP scope or assumed GPU compute on WebGL.

## Editor coordination and rollout

Editor Phase 13.5–13.10 + 10/11/15 expose profiles, camera/volume, light/material/2D authoring, render features and frame debugger through versioned data schema. Rust handles authoring, validation/undo, build profiles and preview bridge; engine renders. R0/R1 early G1 after real preview/asset minimum; R2–R6/R9 baseline in dependency order, R7 G2, R8/advanced graph G3; R10 instrumentation starts R0, R11 measured on each target. Do not stall existing M2/E2 work or skip production 2D gate. Source-of-truth for synced custom TS features remains editor cocos-shared/engine-features; engine-local CRP changes live in engine. Existing scenes/materials stay readable; migration opt-in with backup and diagnostic. Only label Accepted with actual render tests and target hardware evidence; docs-only now. No tag/release.

## R12–R20 — programmable rendering, shader authoring and composite UI (2026-12-05, Planned)

Owner request: extend the existing URP-inspired plan using mob-sakai/CompositeCanvasRenderer and UIEffect as benchmarks. This is an additive roadmap, not a Unity port or a runtime implementation. Keep R0–R11 and existing M/E/Editor IDs intact. M4b Editor worker/Panel CI [47329488570](https://github.com/PhuNope/cocos-editor-rust/actions/runs/47329488570) succeeded at b9c0540; next existing runtime gate is still M5/E3/E7. Do not equate module-only output, E2 deserialization or mocked cc with real rendering.

### Pinned research and transferable patterns

- [CompositeCanvasRenderer d71aa0b](https://github.com/mob-sakai/CompositeCanvasRenderer/tree/d71aa0bfccc1ee1a68e65270d440c02e3d6565ea), MIT. Reviewed README and Packages/src/Runtime/{CompositeCanvasRenderer,CompositeCanvasProcess,CompositeCanvasSource}.cs, Effects/{CompositeCanvasEffectBase,CompositeCanvasBlur,CompositeCanvasBloom}.cs, Shaders/UI-CompositeCanvasRenderer.shader. Renderer derives MaskableGraphic, captures source mesh/material/texture and original source shaders (process DrawMesh), has dirty/manual triggers, bounds/extents, stencil/format, downsampling, optional sharing group and foreground/background modes. Post-bake hook ApplyBakedEffect(CommandBuffer); blur uses temporary RT/blit/release; final shader has blend/stencil/clip and feature keywords. Transfer offscreen subtree capture, explicit resource lifetimes, effect hooks and invalidation; do not assume performance improvement for animated content, copy Unity CommandBuffer or assume group sharing safe.
- [UIEffect d6c363c](https://github.com/mob-sakai/UIEffect/tree/d6c363cc479e3a77623828c839ef6a62eb065cbf), MIT. Reviewed README, Packages/src/Runtime/{UIEffectBase,UIEffectContext,UIEffectPreset,UIEffectReplica,Enums}.cs and Shaders/UIEffect.shader. Base implements mesh/material modification and raycast filter; separates dirty flags, context, material properties. Preset is ScriptableObject; replica shares a target or preset with local transform/scale; README also describes tweener, Timeline, ShaderGraph, custom shader support. Shader has grouped feature keywords for tone, sampling, transition, gradation, edge, detail, rounded corners plus mask/stencil/blend. Transfer typed effect state, reusable presets, custom modifier/material extension points, deterministic variant management and animatable parameters. Sampling a sprite is not equivalent to blurring a whole UI group or the background.
- Official references: [Cocos CRP](https://docs.cocos.com/creator/3.8/manual/en/render-pipeline/write-render-pipeline.html), [Effect syntax](https://docs.cocos.com/creator/3.8/manual/en/shader/effect-syntax.html), [2D materials](https://docs.cocos.com/creator/3.8/manual/en/ui-system/components/engine/ui-material.html), [URP RenderGraph](https://docs.unity3d.com/6000.0/Documentation/Manual/urp/render-graph-introduction.html). Unity workflows are a design benchmark, not API compatibility. No upstream source copied; if later reusing MIT code, retain copyright/license and audit dependencies/third-party assets separately.

### Existing engine leverage and design decisions

Engine audited at aae9f961efddd431dedfd1190ddbdf7b52349bb5; Editor at b9c0540bd0e7772940271658cf10e39e7b0b73c5. Existing cocos/rendering/custom/{pipeline,render-graph,compiler,executor,framework,web-pipeline}.ts, BasicPipeline.addRenderPass/addTexture, BasicRenderPassBuilder.addQueue and RenderQueueBuilder.addFullscreenQuad are candidates for adapter. cocos/2d/renderer/batcher-2d.ts has update/walk, commitComp/commitIA/commitModel and batch merge; cocos/2d/framework/ui-renderer.ts, stencil-manager.ts, components/mask.ts, asset/assets/render-texture.ts, effect-asset.ts and render-scene/core/material-instance.ts provide relevant seams. Native JSB paths require separate audit; source presence does not establish support. Reuse Cocos GFX/CRP/EffectAsset/material/asset manager; never draw game UI via egui or add another GPU executor. Prefer composable adapters over global monkey patches or per-frame pipeline rebuilds.

Three distinct layers:
1. Authoring assets: proposed RenderPipelineAsset extends existing custom ScriptableObject, RendererDataAsset, RenderFeatureAsset, UIEffectPreset, CompositeEffectPreset, Material/Effect/ShaderGraph assets. Schema version, stable UUID/typed parameter IDs, migrations, references via existing external resolver; embedded polymorphic feature/effect configuration via SerializeReference, typed Record/SerializableMap only where useful. Pipeline asset holds ordered renderer references, profile/quality and default selection, feature instances/config; developer subclasses a registered TypeScript feature/pass type, not raw executable strings in JSON. Factory registry and generated static imports/class IDs resolve implementations before runtime use. Do not serialize GPU handles, live device, texture leases or callbacks. Existing SO/managed graph codec standalone is not a native asset loading guarantee; gate on real serialization roundtrip.
2. Runtime: immutable resolved profile + scoped runtime instances. Proposed IRenderFeature/createPasses, IRenderPass/describeResources + record, IUIMeshModifier, IUIMaterialModifier, IUIEffect, ICompositeEffect; final signatures after R0/R2 spike. Context has device capabilities, camera/view/size/format, validated resource handles and command recording adapter, not arbitrary raw GPU access by default. Explicit injection stages before/after opaque, transparent, post and UI/capture boundaries (qualify actual CRP mapping), stable order/dependencies, declared read/write/load/store, no sample-and-write same texture, ping-pong for feedback-like effects. Graph compiler validates missing inputs/cycles/format/stencil/MSAA resolves/limits and resource lifetimes. Setup/resize/dispose lifecycle, per-camera/group isolation, no mutation of SO assets each frame; error keeps last valid configuration. Trusted project TypeScript only runs in isolated preview/game process with explicit launch; no eval from data/graph or arbitrary script execution in Rust editor.
3. Editor Rust: authoring/validation commands, Undo/Redo, asset importer/UUID dependency index, reflection and typed graph IR, worker compile diagnostics and preview bridge. Same compiled engine asset, feature registry, material schema and profile in actual preview/build, no duplicated defaults or shader evaluation in editor. ShaderLab/HLSL/Unity ShaderGraph import not promised; Cocos .effect (CCEffect + GLSL CCProgram/chunks) is primary authoring target, optional conversion/custom language spike only after baseline. Typed Shader Graph lowers to Cocos Effect; do not bypass engine's effect compiler.

### Work packages and measurable gates

| ID | Scope | Dependency and acceptance |
|---|---|---|
| R12 | Shader code foundation (R9 refinement): .effect/.chunk import, technique/pass/phase, property reflection (float/vector/color/int/bool/texture/sampler, enum/range/HDR), includes/dependency DAG, macros/keywords, blend/depth/stencil/cull/color mask, material assets/instances and overrides. Engine/compiler version + target + source/include + defines + vertex layout/state cache key; target capability diagnostics. | R0/E7 minimum; real WebGL2 custom unlit sprite, mesh and fullscreen shader; uniform/texture changes visible, invalid shader/include cycle/type error preserves last good imported artifact, compile both used variants; no silent fallback. |
| R13 | ScriptableObject custom pipeline/renderer assets and typed registered pass/feature API (R1/R2 refinement). Fullscreen blit, render objects/layer filter, custom target textures, per-camera overrides, selectable custom pipeline; ordering/resource declarations, graph validation and factory lifetime. | R0/R1/R2/R12 + E8 SO/native asset contract. Real render custom user TS pass from authored SO after registration, custom shader/multiple passes, reorder/disable, two cameras, save/load reference/managed config, unsupported or cyclic graph rejected; new renderer only. |
| R14 | UI extension seam: mesh modifier chain and material modifier chain on UIRenderer/assembler, typed vertex attributes (local/atlas UV, color, optional effect coordinates), immutable per-draw parameters, variant/material cache with refcounts. Sprite, Label, sliced/tiled sprites, UI mask, opacity, stencil depth and atlas rotation/padding; native bridge audit. | R12/E10.1, WebGL2 fixture verifies custom mesh warp + material filter, no mutation of shared material or original mesh, stable ordering/hit testing contract, effect disable restores baseline, no extra allocations for unchanged UI. |
| R15 | UIEffect-like component and composable ordered effect families: tone grayscale/sepia/negative/posterize, color/tint/HSV, gradient linear/radial, dissolve/fade/shiny/wipe/mask, rounded corners, edge/outline/detail/UV animation; sampling pixelate/RGB shift/texture blur, vertex shadow/mirror later. UIEffectPreset SO + replica/preset reference with overrides, shared vs instance params; tweener/animation tracks and transition root. Add custom shader/mesh/material hooks, explicit unsupported combinations; single-pass fusion only where equivalent. | R14/R12/E8/E11; pixel fixtures across Sprite/Label, atlas edges, stencil/soft clipping, opacity and alpha modes; serialize preset/override, animate transition, toggle and disposal, bounded variants. Distinguish vertex/texture effects from true group postprocess. |
| R16 | CompositeCanvasRenderer-like CompositeUIRenderer + source selection: subtree capture preserving original draw order, geometry, masks and material/shader, exclude self/children, suppress original draw without disabling node/input/layout, final composite quad inserted at correct sibling order. Orthographic bounded UI first; capture bounds/extents, scale/DPI/downsample, auto dirty/manual/every-frame modes, version counters for source/transform/material/texture/mask/animation; nested groups DAG (reject cycle), culling and pooled RT lease keyed by descriptor. | R13/R14/E10/R6; overlapping textured/text children render same as uncomposited at 1x within tolerance; hidden original draw once, input still targets correct child, nested mask/alpha/sibling order, move/resize/reparent/destroy/device loss, manual bake semantics, static vs animated capture count. Sharing only after identical dependency key proven. |
| R17 | Composite post-bake effect stack: horizontal/vertical Gaussian/Kawase blur, soft shadow/outline, glow/bloom, mirror and custom pass; final custom material with foreground/background group composition, premultiplied alpha/linear-sRGB, stencil clips, bounds padding and resolution control. Separate optional backdrop blur requires explicit scene color capture at correct injection stage, never read final target while writing it. | R16/R13/R12; deterministic multipass ping-pong, no read/write hazard, no clipped blur fringes/black halos, release transient resources, resize and independent groups, compare group blur vs per-element sampling. Backdrop after R6 and camera resource qualification only. |
| R18 | Shader Graph authoring runtime contract (R9 refinement): typed acyclic IR, Sprite/UI/Unlit/Lit/Fullscreen targets with stage restrictions, properties, texture sampling, math/color/noise/time, UV transform, mask/gradient, subgraphs, custom function chunks as trusted source, stable ports, deterministic generation/diagnostic source mapping. Render Feature Graph is separate resource/pass DAG, not shader expression graph. | R12/R13/R14; generated Effect compiles through actual importer and matches hand-authored reference, typed port mismatch/cycle/unsupported shader stage rejects, no arbitrary eval, last-good preview. Advanced lit/compute only after capability gate. |
| R19 | Render tools, variants and optimization (R10/R11 refinement): pass/texture/mesh/stencil capture, material batching break reasons, cache hit/miss, shader variant manifest, runtime dynamic keyword allowlist/warmup, budgets and eviction, GPU time when supported, render target memory estimate labeled. | R12–R17; compare baseline UI, unchanged 100-child capture, animated group, nested/blur; measure median/p95 CPU/GPU, draws, batches, RT bytes, rebakes, allocations, variant count/build size. Avoid hardcoded FPS claims; establish baseline then budget. Missing timer marked unavailable; diagnostics disabled in Release. |
| R20 | Qualification and portable packaging: real engine runner and scene fixture, resolve external cc to same compiled custom engine, package effect assets/chunks/materials/SO/feature modules and shader variants using asset dependency manifest and staged Build output, same selected profile in real preview and game. | M5/E3/E7/R0 then each feature slice; WebGL2 first, WebGPU/native/mobile/mini-game separate feature matrix, capability/fallback explicit. Test screenshots with tolerances, lifecycle/device loss, stencil/alpha, bad resource and rollback, no Node runtime in game. Legacy and module-only build unchanged until qualified. |

### Execution order and first vertical slice

Keep M5 engine host/cc module resolution and minimum E7 asset import on critical path, then R0 real render harness. Independent schema/fixture design can proceed now, but no runtime acceptance before real engine. First deliver R12a: hand-authored custom .effect + material on Sprite and fullscreen quad via real WebGL2, reflect parameters in editor and prove invalid source leaves last good artifact. Then R13a minimal SO pipeline with one registered fullscreen feature (explicit source roots before pipeline initialization); R14a modifier seam; R15a grayscale/gradient/dissolve + preset; R16a offscreen static group without effects; R17a separable blur and custom final material. R18 graph after textual shader contract stable; R19 instrumentation starts R0 and expands each slice; R20 per-target qualification at every gate. Reject unsupported targets; no implicit downgrade or enabling features based solely on file existence. All new tasks Planned, no new runtime benchmark or code in this session.



## Rendering V2 / Light 2D — architecture revision (2026-12-05)
[RENDERING_V2_AND_LIGHT_2D.md](RENDERING_V2_AND_LIGHT_2D.md) is the controlling refinement of R7/E10.1, R0–R20 and previous rendering architecture restrictions. Owner permits rebuilding the high-level rendering stack; V0 ADR compares extending CRP vs refactor vs replacement, with GFX reuse preferred, native qualification, legacy migration and rollback. V0–V5 and L0–L10 cover programmable Renderer2D, layer-aware light textures, light types, normal/mask/emission, shadows, tilemaps, pixel-perfect, custom shaders/passes and UI composition. Earlier blanket 'no second renderer' means no permanent duplicate authoritative execution or Rust game renderer; temporary opt-in legacy/new paths for migration are allowed, one active per camera. Critical path M5/E3/E7/R0, then V1/R12a/R13a/L0/L1, independent 3D migration later. Planned only; no runtime acceptance.


## Runtime systems refinement — 2026-12-05
[Runtime systems and content delivery roadmap](RUNTIME_SYSTEMS_AND_CONTENT_DELIVERY_ROADMAP.md) controls PS0–PS6, TX0–TX6, IN0–IN6 and CP0–CP10. Complete Unity-style particle modules plus official UI output (all Canvas modes, zero-camera Overlay), TextMeshPro world/UI replacing Label/RichText, action-based Input System and one addressable content/package loader with signed remote catalogs and partial content/gameplay updates. Current single ESM bundle requires CP5 package/chunk linker; default code activation restart/new realm, no arbitrary class hot swap; platform policy gate, no silent legacy/GPU fallback. All Planned, no code/release. M5/E3/E7/N2 actual runtime gates remain.

## Shader precompilation / cross-package warmup — 2026-12-05
[SHADER_PRECOMPILATION_ROADMAP.md](SHADER_PRECOMPILATION_ROADMAP.md) controls SP0–SP8: offline shader/compute compilation, per-package variant and PSO collections, late-load warmup before scene/DLC activation, content hash and feature/ABI gates, driver-specific cache, Web/Mobile/PC real qualification. SP0a deterministic planning-only package/variant resolver implemented, 5/5 local tests, CI extended. No actual GPU compilation/warmup or size/stall measurement. M5/E3/E7 critical; SP0b/FC0b verified mappings next. No legacy runtime/tag/release.

## PH2e.4f.3 · Render Objects (2026-12-17)
[RO1–RO6](RENDER_OBJECTS_ROADMAP.md) extends R13. Start with the
Camera V2 world Sprite redraw, layer filters, built-in overrides and
stencil. Next qualify real Material and effect dependencies before
generalizing renderer assets, queue and pass filters and render state.

## R13 · RO2a (2026-12-17)
Camera V2 supports a project .mtl and one selected Sprite fragment
pass per play session. The fixed vertex interface, per-pass color
and verified sources are described in the [contract](contracts/managed-game-camera-sprites-v1.md).
Follow [RO2b](RENDER_OBJECTS_ROADMAP.md) for chunks, variants and samplers.

## PH2e.4f.5 · RO2b
Camera V2 supports nested chunk sources, sorted per-pass numeric defines
and a detail PNG in the shared texture cache. See the paired Sprite stack
contract and RENDER_OBJECTS_ROADMAP.md for RO2c.

## PH2e.4f.7 · RO2c.2a (2026-12-17)
Prism now combines detailTexture with the panel PNG as maskTexture.
Inspector derives up to four texture fields per pass from the Material.
Stage checks the selected Effect properties, and redraw binds in name
order. See docs/contracts/managed-game-camera-sprites-v1.md in both repos.
Check actual_editor_camera_prism and sprite-material.test.mjs after changes.
Next extend reflection to non-texture uniforms and reuse compiled programs.

## PH2e.4f.8 · RO2c.2b (2026-12-18)
Camera V2 Prism now exercises float, bounded float and vec2/3/4 uniforms.
See the numeric section in the paired managed-game-camera-sprites-v1 contract.
Test Pass 1 with uGain at 0.5 and restart Play. The filtered half darkens,
the other half stays unchanged. Check actual_editor_camera_prism with
default values. The stage keeps values out of the shader key. Linked
program reuse across draws with different materials remains RO2c.3.

## PH2e.4f.9 · RO2c.3 (2026-12-18)
Camera V2 caches WebGL2 programs by final shader source within one
context. Capture uniform values separately and rebind them on every
redraw. RO3 can share compatible programs across the ordered stack.

## RO3g / R0 · Camera CRP clear checkpoint
The isolated [CRP Camera probe](MANAGED_CRP_CAMERA_PROBE.md) compiles
WebGL2 with the actual custom pipeline and no legacy pipeline, then uses
a fixed test layout to execute two real Camera clears. Chromium must read
both expected colors on distinct Director frames. A missing descriptor set
must fail the qualification. No production profile has changed; next
qualify the Builtin effect bundle and an authored opaque draw before
enabling additional injection points in the Editor.

### CRP1a · Builtin packaging and registration

The isolated [Builtin packaging probe](MANAGED_CRP_BUILTIN_PROBE.md) resolves
the config-declared sources (including an Effect UUID listed in the script
column), packages local shader dependencies, and checks registration against
the real Engine before game startup. This does not promote the rendering
capability: compilation of matching Effect/layout data, the first Builtin
Camera frame and an authored opaque draw remain separate gates.

### CRP1b · Builtin Camera frames (2026-12-20)

[The Builtin probe](MANAGED_CRP_BUILTIN_PROBE.md) now compiles the two selected
LDR Effects, round-trips the Engine layout, links three WebGL2 programs and
checks two distinct Camera clears. This supersedes the CRP1a boot stop.
Next gate is a real authored opaque draw with background and foreground pixel
checks. Keep Before/After Opaque unavailable until that gate passes.

### CRP1c · Opaque object and depth (2026-12-20)

The [Builtin Camera probe](MANAGED_CRP_BUILTIN_PROBE.md) draws the authored
crystal through cc.MeshRenderer in the default phase. Moving and hiding the
node clears its previous screen position. A rear triangle detects incorrect
depth ordering even if draw counts match. CRP1d should insert actual passes
around the opaque queue and establish order using overlapping colors and
a reversed-order control. Keep Camera V2 events unavailable until verified.

### CRP1d · Order around the opaque queue (2026-12-20)

The [Builtin probe](MANAGED_CRP_BUILTIN_PROBE.md) now inserts Camera quads
on either side of the combined OPAQUE | MASK queue. Swapping the two passes
changes the overlap pixels with identical geometry, outer colors and counters.
Removing both restores the original mesh draw. Registrations belong to the
render Camera and take effect on the next build of that queue.

Next qualify the same path in the managed host before enabling the Camera V2
events. Check the active pipeline and layout, isolate per-camera registrations
and dispose of them on scene changes and Play stop. Keep the existing sprite
event list unchanged until those checks pass.

### CRP2a · Managed Camera Play (2026-12-20)

[Managed Camera profiles](MANAGED_CRP_PLAY.md) now use Builtin WebGL2.
Camera ownership, removal, rollback, restart, initial capture and live
readback are covered in Chromium. The diagnostic second Camera is acquired
in memory. The authored input contract continues to allow one active Camera.

CRP2b must submit supported authored Render Objects as actual graph commands
and verify overlap with the base Sprite draw. Keep the two Sprite-local events
until material, filter, stencil and ordering checks pass in the managed host.
