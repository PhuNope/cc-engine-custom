# Handoff

## Runtime systems refinement — 2026-12-05
[Runtime systems and content delivery roadmap](RUNTIME_SYSTEMS_AND_CONTENT_DELIVERY_ROADMAP.md) controls PS0–PS6, TX0–TX6, IN0–IN6 and CP0–CP10. Complete Unity-style particle modules plus official UI output (all Canvas modes, zero-camera Overlay), TextMeshPro world/UI replacing Label/RichText, action-based Input System and one addressable content/package loader with signed remote catalogs and partial content/gameplay updates. Current single ESM bundle requires CP5 package/chunk linker; default code activation restart/new realm, no arbitrary class hot swap; platform policy gate, no silent legacy/GPU fallback. All Planned, no code/release. M5/E3/E7/N2 actual runtime gates remain.

## CURRENT POLICY — 2026-12-05: new runtime only

[UNIFIED_RENDERING_CANVAS_VFX_ROADMAP.md](UNIFIED_RENDERING_CANVAS_VFX_ROADMAP.md) supersedes all earlier legacy-default/opt-in/dual-renderer/legacy-fallback requirements below. Rendering V2 is the sole shipping target; V0 chooses reuse/refactor scope, not whether to keep legacy. Old code/fixtures are migration references only. Remove obsolete renderer, preview/build and particle switches after replacement gates; no runtime legacy adapter. Offline conversion or diagnostic for old assets; preserve source backups and staged new-output rollback. New CPU simulation is explicit, not a GPU fallback. N0–N6 and P0–P9 add Canvas overlay without camera, world SpriteRenderer, unified particle and GPU Visual Effect Graph, collision and real target gates. No implementation in this planning session.


Đọc file này rồi `docs/DEVELOPMENT_PLAN.md`. Cuối mỗi phiên đẩy code, sửa file này.

## State (2026-12-03)

- Repo: [cc-engine-custom](https://github.com/PhuNope/cc-engine-custom). Fork runtime Cocos Creator, không phải editor.
- `engine-features/` là bản sync. README ở đó cấm sửa tay. Nguồn: `cocos-editor-rust/cocos-shared/engine-features/`.
- `exports/base.ts` có `export * from '../engine-features'`. `engine-features/index.ts` export: ScriptableObject, Serialization, ComponentQuery, SceneFormat, InspectorAttributes, EditorApi.
- Dashboard D0 không tải repo này; D4.4 có thao tác Get/update engine riêng.
- Workflow: push `main`. Không tag.
- Phiên này không `npm install`, không sửa `cocos/` hoặc synced `engine-features/`.
- E2: browser smoke harness dùng Cocos ESM build + deserialize/Details/instantiate; nhận fixture mới sinh từ Rust editor. Chưa chạy runtime.

## Phiên này đã làm

## Rendering V2 / Light 2D — architecture revision (2026-12-05)
[RENDERING_V2_AND_LIGHT_2D.md](RENDERING_V2_AND_LIGHT_2D.md) is the controlling refinement of R7/E10.1, R0–R20 and previous rendering architecture restrictions. Owner permits rebuilding the high-level rendering stack; V0 ADR compares extending CRP vs refactor vs replacement, with GFX reuse preferred, native qualification, legacy migration and rollback. V0–V5 and L0–L10 cover programmable Renderer2D, layer-aware light textures, light types, normal/mask/emission, shadows, tilemaps, pixel-perfect, custom shaders/passes and UI composition. Earlier blanket 'no second renderer' means no permanent duplicate authoritative execution or Rust game renderer; temporary opt-in legacy/new paths for migration are allowed, one active per camera. Critical path M5/E3/E7/R0, then V1/R12a/R13a/L0/L1, independent 3D migration later. Planned only; no runtime acceptance.


- 2026-12-05 plan-only: R12–R20 added after reading CompositeCanvasRenderer d71aa0b and UIEffect d6c363c. M4b Editor CI accepted; M5/E3/E7/R0 first, then R12a real custom Effect/material, R13a SO registered pass, R14–R17 UI effect/composite. No code, native rendering or release. Shared TS source-of-truth unchanged.


- S1a generated binding CLI in Editor fcfba16, static constructor imports and inherited schema, 13 semantic/generator + 20 runtime tests PASS. Engine runtime unchanged; docs only.

- S3/S3b sync inline object codec + transitive scope from Editor 4ea4fb2, exact-class by-value, managed nested identity, 20/20 standalone TS tests PASS. Legacy/native loaders unchanged.

- S3b sync external reference port from Editor 745ee86; canonical preloaded objects, map key/value and scope validation. 16/16 standalone TS tests passed, native loader unchanged.

- S3/S3b sync typed Record/SerializableMap persistence from Editor cb84411; shared managed key identity/order, preflight, 12/12 standalone TS tests PASS. Native/legacy loader unchanged.

- E8.2-S1/S2: sync public zero-arg decorators, SerializableMap and ManagedGraphCodec from Editor 5009448; strict TS5.8.3 ES2015 compile + 7/7 standalone Node tests, identical blobs. No native engine execution.

- S1a automatic interface metadata, đồng bộ Editor 6af54d0: semantic scan + generated runtime registrations, stable IDs, @SerializeReference() inference, optional generic ComponentQuery transform. Docs-only.

- Owner yêu cầu type riêng cho Object key: bổ sung E8.2-S3b SerializableMap<K,V>/SerializeMap theo editor shared contract (dfeb115). Ordered entry + reference identity, native hydration/clone acceptance. Docs-only, chưa sửa runtime.

- Owner yêu cầu SerializeReference/SerializeRecord. Đã bổ sung E8.2-S (S0–S7), đồng bộ Editor 9.6 và [shared contract](https://github.com/PhuNope/cocos-editor-rust/blob/main/docs/SERIALIZATION_ROADMAP.md). Managed graph host-local, typed Record, two-pass hydration/callbacks, native table/clone spike, preserve legacy. Docs-only; chưa thêm decorator/codec hoặc sync runtime.

- Owner yêu cầu benchmark URP. Thêm RENDER_PIPELINE_ROADMAP.md (E9-R0–R11), source Unity 6.0/URP17 + Cocos 3.8, audit CRP/Builtin/legacy/post-process/cluster effects/cc.config. Smoke E2 vẫn legacy-pipeline; cần riêng real-render CRP, dependentScripts/effects và native qualification. Plan-only, chưa test/runtime thay đổi.

- Owner yêu cầu nghiên cứu Unity Engine/Cocos Engine và nâng cấp toàn diện. Thêm [ENGINE_CAPABILITY_ROADMAP.md](ENGINE_CAPABILITY_ROADMAP.md), source links + inventory fork, E7–E15 work packages, G0–G3 acceptance, mapping Editor 5/9–17. Cocos đã có nhiều subsystem, ưu tiên audit/reuse/extend, không rewrite runtime hay port Unity. Docs-only, chưa sửa runtime hoặc test mới.

- Chủ repo yêu cầu Engine dùng được thư viện JS/TS portable (CommonJS/ESM/MJS/CJS) và Editor build game đa nền tảng. Đã thêm E5/E6 vào Development Plan, đồng bộ với Editor 4.0/8 và [roadmap chi tiết](https://github.com/PhuNope/cocos-editor-rust/blob/main/docs/MODULE_AND_PLATFORM_BUILD_PLAN.md). Docs-only, không sửa runtime/bundler, chưa test mới.

- E2.1–E2.3: `scripts/editor-export-smoke/{run,browser}.mjs`, npm script `test:editor-export`. Build web ESM bằng ccbuild (base/2d/ui/gfx-webgl/legacy-pipeline), local HTTP loopback + Chromium. Register test ccclass, deserialize scene/prefab qua native API, resolve deferred asset refs bằng fixture asset map, check graph/TRS/Quat/Size/Canvas/script nested+array, prefab clone isolation và missing class/asset. Không dùng fake deserializer. Xem [EDITOR_EXPORT_SMOKE.md](EDITOR_EXPORT_SMOKE.md).

- E1.1 và E1.2: README synced-copy, danh sách file khớp `index.ts`.

## Chưa kiểm chứng

- `npm run build` / `build:declaration`.
- E2 smoke chưa chạy: sandbox có Node/Chromium nhưng không Cargo/Rustc và DNS GitHub trực tiếp lỗi; chưa có checkout + npm dependencies. Editor đã có 3.2/3.3 exporter và generator. Không claim native load PASS; asset map dùng SpriteFrame rỗng và Prefab đã deserialize (không import texture/meta/bundle), chưa init director/game, chưa render/lifecycle. Jest config tham chiếu tests/ không có trong fork, dùng browser harness riêng.

## Việc kế

- Typed Rust metadata consumer/opt-in Build integration, actual Cocos property descriptors and module scope, E2/E7. Standalone generator requires separate bootstrap and compile. No native acceptance/tag.

- Generated metadata binding adapter, inherited/@property fields, typed Rust consumer. Native E2/E7 and TS4.9 build pending; conservative asset-scope checks registered subtype candidates. No tag.

- Inline object codec, generated bindings and typed Rust consumer; E7 actual asset resolver/scene IDs and E2 native load pending. Resolver pure synchronous, preloaded objects only; no async/native acceptance.

- External resolver/canonical identity, inline object codec and generated registry; G0/E2 still pending. No automatic native load.

- S3/S3b typed collection persistence; generated registry and native load integration later. E2/actual engine TS4.9 declarations still blocked; no automatic runtime graph load. Keep source-of-truth Editor and sync.

- S1a phụ thuộc M2/M3 và S1; register constructors trước deserialize, giữ class qua tree shaking, runtime không cần compiler. Verify clean build/editor metadata parity.

- S3b sau S1/S2/S3, nối S4–S7. Không stringify object key, giữ identity/order; verify native encoding và canonical resolver.

- S0/S1 serialization contract/schema có thể làm độc lập; G0/E2/M2 vẫn ưu tiên. S6 cần native deserialization/instantiate, asset/lifecycle acceptance E7/E3. Chỉ sửa TS source-of-truth ở Editor rồi sync.

- G0/E2 + M2 tiếp tục như cũ. R0/R1 sau E3/E5/E7 minimum, rồi R2–R6/R9; 2D lights G2, clustered/deferred G3 theo benchmark. R10/R11 đo từ baseline. Không coi source có sẵn là support đã nghiệm thu.

- Roadmap mới: G0 E1.3/E2/E4 + toolchain/CI; E5 M2/M3 làm độc lập nếu blocker, E3 real preview, E7 asset import, E6 Web trước native. E8–E15 theo dependency và acceptance trong ENGINE_CAPABILITY_ROADMAP.md. Không coi thư mục source là target đã supported.

0. Thứ tự ưu tiên mới: E1.3/E2 acceptance → E5 module baseline → E3 real preview + E5 parity → editor Phase 5 asset import/bundle → E6 multi-platform build → E4 mở rộng. Node chỉ host tooling, không Node runtime trong game; capability validation theo target. Template không đồng nghĩa supported. Game Release build khác tag/release Engine.

1. E1.3 khi có máy chạy được `npm run build:declaration`. Ghi phiên bản Node (`.nvmrc` đang là 18.17.0).
2. Chạy Rust fixture generator và `npm run test:editor-export -- <fixture-dir>` theo docs; fix bất tương thích, chạy cargo tests. E3 chỉ sau khi smoke pass; import/bundle và runtime render còn cần nghiệm thu.
3. Không sửa file feature ở repo này như thể đó là nguồn.

## Bẫy

- Sửa `engine-features/` ở đây rồi sync từ editor sẽ mất.
- Đừng commit `node_modules`.
- Đừng refactor `cocos/` khi không có bug.

## Log

- 2026-12-03 — Generated metadata binding checkpoint, Editor tooling only, Engine docs, no tag.

- 2026-12-03 — Inline object and scope validation sync, 20 standalone tests pass, no native acceptance.

- 2026-12-03 — S3b external resolver sync, standalone tests pass, no tag.

- 2026-12-03 — S3/S3b collection persistence sync, standalone tests pass, no tag.

- 2026-12-03 — S1/S2 shared runtime sync, standalone tests pass; native not accepted, no tag.

- 2026-12-03 — S1a automatic interface metadata roadmap, docs-only, không tag.

- 2026-12-03 — E8.2-S3b SerializableMap roadmap, docs-only, không tag.

- 2026-12-03 — SerializeReference/SerializeRecord E8.2-S roadmap, docs-only, không tag.

- 2026-12-03 — URP 17 benchmark, E9-R roadmap, docs-only; không tag.

- 2026-12-03 — Nghiên cứu Unity 6/Cocos 3.8 và mở rộng roadmap Engine E7–E15; docs-only, không tag.

- 2026-12-03 — Roadmap portable JS/TS libraries + multi-platform game build (E5/E6), docs-only, không tag.

- 2026-12-03 — E2 smoke harness và hướng dẫn chạy chéo repo; chưa chạy thực tế, không tag.

- 2026-12-03 — README `engine-features`: bản sync, đủ 6 file. `exports/base.ts` đã re-export.
- 2026-12-03 — Plan: user chỉ tải Dashboard; repo engine không nằm trong bước cài editor.
- 2026-12-03 — Thêm development plan + handoff. Không đổi runtime.

## Feature clipping and target qualification — 2026-12-05
[FEATURE_CLIPPING_AND_PLATFORM_ROADMAP.md](FEATURE_CLIPPING_AND_PLATFORM_ROADMAP.md) controls FC0–FC8 across all V2 subsystems. FC0a planning-only engine catalog/resolver implemented; 5/5 local Node22.16.0 tests PASS, CI Linux/Windows pending. Actual stripping/engine integration, native and GPU qualification not done. Explicit dependency/preserve roots, target capability ceilings, no silent fallback, CP patch compatibility, actual size/real-device gates. M5 real host remains critical; next FC0b/FC1 after actual module contract. No tag/release.

## Shader precompilation / cross-package warmup — 2026-12-05
[SHADER_PRECOMPILATION_ROADMAP.md](SHADER_PRECOMPILATION_ROADMAP.md) controls SP0–SP8: offline shader/compute compilation, per-package variant and PSO collections, late-load warmup before scene/DLC activation, content hash and feature/ABI gates, driver-specific cache, Web/Mobile/PC real qualification. SP0a deterministic planning-only package/variant resolver implemented, 5/5 local tests, CI extended. No actual GPU compilation/warmup or size/stall measurement. M5/E3/E7 critical; SP0b/FC0b verified mappings next. No legacy runtime/tag/release.

## SP0b.1 — Verified shader artifact closure (2026-12-05)
Prior SP0a Engine CI 47528715581 succeeded on Linux and Windows. Implemented scripts/shader-precompile/shader-artifacts.cjs verifyShaderArtifacts(request, manifest, readArtifact): uses actual planShaders and strict v1 manifest {version,artifacts:[{sha256,bytes,dependencies:[sha256]}]}; validates complete graph via iterative dependency-first traversal, selects transitive artifact closure for boot and on-demand jobs, rejects missing/duplicate/cyclic dependencies, exact Buffer byte count and SHA-256, copies verified bytes once per selected hash, returns report and readVerifiedArtifact(id) defensive copy. CompileKey combines original planKey with digest of canonical transitive artifact records; dependency changes invalidate affected jobs even when root hash stays unchanged. Bounds 4096 artifacts, 16384 declared edges, 65536 summed job closure references, 8 MiB per blob, 64 MiB selected unique bytes; reject budget before reader calls. Six new local Node22.16.0 tests passed, 11/11 shader tests including SP0a; exact two new blobs checked before push, CI extended. Shared include read once, unrelated bytes not read. Status artifacts-verified, buildQualified:false. Trusted synchronous reader must bound I/O itself; no filesystem/network provider, include parser/name binding, proof of complete dependency declarations, signed manifest/publisher authentication, verified compiler identity, shader compilation, PSO descriptor/device cache or actual runtime. Report metadata mutable for caller, not authorization or security boundary; compile consumers must use verified snapshot and validate contracts. Selected on-demand blobs verified at host planning stage, not a mandate to download all DLC at game boot. Next SP0b.2 typed shader source/include binding and PSO descriptor schemas, then real compiler/backend adapter; M5/E3/E7 remains critical path. No dependencies/tag/release.

## SP0b.2a — Package-scoped shader source bindings (2026-12-05)
Prior SP0b.1 Engine CI 47529286195 and Editor CI 47528804868 both succeeded. Added scripts/shader-precompile/shader-sources.cjs bindShaderSources(request,artifactManifest,sourceManifest,reader), strict source manifest v1 {version,sources:[{sha256,package,id,kind:'program'|'chunk',includes:[{name,sha256}]}]}. Compose existing feature/variant planner and artifact verifier; decode selected verified snapshots as strict UTF-8; scan literal Cocos angle-bracket #include in extracted program/chunk text (reference builtin/functionalities/fog.chunk), ignore comments, conservatively retain all conditional branches. Require exact declared include names and hash dependency sets, each include targets chunk, job root program, package owner reachable via selected package dependency closure for each source edge and each job consumer; reject duplicate logical identity and ambiguous same-hash binding. Return status sources-bound/buildQualified:false, sourceKey per job includes compileKey and canonical source binding digest; readSource(hash) and resolveInclude(parentHash,name) read captured text/lookup, no disk resolution, consumer report mutation cannot redirect lookup. Bounds 4096 source records/16384 binding edges plus previous artifact limits. Six new tests, 17/17 shader tests local Node22.16.0 PASS; exact new Git blob hashes verified before push, CI extended. Limitations: restricted literal include scanner, not full GLSL/Effect parser or compiler; rejects quoted/macro/continued includes (all backslash-newline rejected), does not evaluate preprocessor conditions or discover stages, verifies only selected source text, unused binding records shape/identity checked. One canonical owner and include mapping per content hash in v1 (same bytes with different namespace bindings rejected; context-specific identity later). Package ownership/dependencies declared by caller, not authenticated, not sandbox/security boundary. No stage or binding-layout reflection, offline compiler, PSO descriptor or actual GPU warmup. Next SP0b.2b graphics/compute descriptor validation and canonical PSO planning keys; M5/E3/E7 real runtime remains critical. No dependency/tag/release.

## SP0b.2b — Graphics/Compute PSO planning descriptors (2026-12-05)
Previous SP0b.2a Engine CI 47531551890 passed Windows/Linux. Implemented scripts/shader-precompile/pipeline-plan.cjs planPipelines(request,artifactManifest,sourceManifest,reader,{version:1,pipelines}) on actual planShaders and bindShaderSources. Strict JSON v1 descriptor with package/id/kind, declared shader stage planKey and entryPoint, sorted resource binding layout (group/binding/kind/stage visibility/minBytes), graphics vertex/fragment roles, vertex buffers with slot/stride/stepMode/location/offset/format, topology/cull/frontFace, ordered color attachments with format/write mask and separate RGB/alpha blend, optional depth/stencil with front/back operations/masks, sampleCount. Compute descriptor has compute role and resource layout only. Reject unknown/unselected shader variant, raster/compute kind mismatch, consumer package without variant dependency access, duplicate pipeline ID, invalid vertex overlap/stride/slots, duplicate resource bindings, unsupported storage in WebGL2/GLES3 profiles, bad attachment/state/visibility before shader reads. Canonicalize unordered layout fields, preserve attachment order. PSO planning key hashes target+normalized descriptor with stage sourceKey and entryPoint (transitively verified bytes/dependencies/feature/toolchain declaration); equivalent states shared across packages, boot consumer promotes shared job to boot; other state or shader changes alter key. Report status pipelines-planned/buildQualified:false, sorted jobs and consumers, source fingerprint and report fingerprint. Seven new tests, all 24 shader tests local Node22.16.0 PASS; exact new Git blobs checked before push; CI extended. Scope deliberately restricted: 4096 pipelines, eight vertex buffers, sixteen locations, four color attachments, 64 resource bindings, selected formats, list topology only, 1x/4x MSAA, no dynamic offsets/arrays/advanced raster state, no actual reflection/entry point/stage-interface or device format/limit/feature verification, no backend GFX mapping, no persistent driver cache, no compilation or warmup. Source stage roles/entry points are declarations, not proven shader properties. Plan key is not a device/driver-specific binary cache key. Reads all selected shader artifacts for host verification, not game boot downloads. Next SP0c/SP1: actual Effect/CCProgram extraction and shader stage/interface reflection adapter with verified toolchain inputs, then SP2 actual compilation; M5/E3/E7 real host remains critical path. No new dependency, tag/release.

## SP0c.1 — Effect container extraction (2026-12-05)
Prior SP0b.2b Engine CI [47532152457](https://github.com/PhuNope/cc-engine-custom/actions/runs/47532152457) success on Windows/Linux. Audited actual Sprite, Cluster Build compute, Bloom multipass, and Particle GPU effect files at 42f1993; Particle GPU has external vertex program reference and YAML anchors; Bloom shares programs across passes. Added scripts/shader-precompile/effect-source.cjs extractEffectSource(Buffer): bounded strict UTF-8 (8 MiB, 256 local programs), one CCEffect metadata block followed by ordered unique CCProgram blocks, raw source whitespace/line endings preserved, whole-file and per-block SHA-256, 1-based startLine/endLineExclusive, conservative literal include discovery via existing scanIncludes. Column-zero line delimiters and block-comment state avoid delimiter-like comment and indented YAML scalar confusion. External-only effects with no local programs accepted. Reject malformed/truncated/duplicate blocks, NUL, invalid encoding and unsupported include syntax. Return status effect-extracted/buildQualified:false; CCEffect YAML retained opaque (including aliases/properties/external program references), no invented pass/entrypoint parsing. Seven new host tests including actual integration of extracted bytes with bindShaderSources across on-demand DLC and shared chunk; local Node22.16.0 31/31 shader tests PASS. Added four repository-file acceptance tests for actual Sprite/Cluster Compute/Bloom/Particle GPU effects, exact paths and program names audited; those four not run local because local working tree contains only host tools, Windows/Linux CI runs them. Three exact Git blobs checked before push (engine fixture test authored but not executed local). Limitations: restricted container syntax (column-zero standalone delimiters, simple names), no YAML validation, no automatic stage/entry point/resource reflection, inherits scanner rejection of line continuations and nonliteral includes; no full effect compiler, actual GPU dispatch, warmup or runtime qualification. Source metadata changes affect effect hash, not unchanged raw program hash; later normalized pass/reflection data must participate in pipeline keys. Next SP0c.2: use pinned real YAML/effect compiler adapter for techniques/passes/properties and resolve local/external program references, with alias validation and bounded dependency graph; then reflection/SP1 and actual compiler. M5/E3/E7 remains critical for runtime acceptance. No new dependency/tag/release.

## SP0c.2a — Effect pass semantic adapter and explicit external program binding (2026-12-05)
Previous Engine CI [47533297889](https://github.com/PhuNope/cc-engine-custom/actions/runs/47533297889), Editor CI 47528804868 and Dashboard G0 CI 47123389721 succeeded. Added scripts/shader-precompile/effect-passes.cjs bindEffectPasses(request,descriptor,effectBytes,parser,readExternal). Consumes actual planShaders and extractEffectSource; verifies effect SHA-256, normalizes parser-returned JSON-like metadata including shared aliases (bounded depth, expanded nodes and text; reject cycles/non-JSON/unsafe keys), retains ordered techniques/passes and property metadata, validates graphics vertex+fragment versus compute, explicit entry point syntax (omitted remains null), propertyIndex range, and resolves local programs or explicit package-scoped external bindings. Reject missing/ambiguous/unused references and unauthorized package edges before reader calls. Verify exact external bytes, UTF-8 and literal include names, bounded per/total bytes; return immutable source snapshots via defensive include copies, stable pass/report fingerprints including declared parser identity and raw effect hash. Six host regression tests and Windows/Linux CI step added; tests use injected parser-returned objects, not actual YAML parsing. Local checkout unavailable (GitHub DNS); new tests pending CI at commit creation. Scope intentionally partial: trusted parser port only, parser hash declared not verified, no concrete pinned YAML parser/merge semantics or actual Cocos compiler yet, no actual stage/entrypoint reflection, no transitive include binding or target-specific compute validation here (existing shader planner validates declared variants), no PSO integration or GPU qualification. External catalog is effect-local, not authenticated; later compiler must consume verified include closure and normalize real Cocos state. Next SP0c.2b: pin actual YAML/effect parser, reject duplicate keys/custom tags and bound aliases at parser boundary, test real Sprite/Bloom/Cluster/GPU Particle metadata and external program source, then SP1 reflection and SP2 compilation. M5/E3/E7 real runtime still critical. No new dependencies/tag/release.

## SP0c.2b — Pinned YAML adapter and real Effect metadata fixtures (2026-12-05)
Prior SP0c.2a Engine CI [47534438292](https://github.com/PhuNope/cc-engine-custom/actions/runs/47534438292) passed Windows/Linux. Added scripts/shader-precompile/effect-yaml.cjs parseEffectMetadata and bindYamlEffectPasses. Isolated host-only npm package pins yaml 2.9.1 with lockfile v3 and tarball integrity (cross-checked published lockfiles; npm registry not reachable locally). CI installs only this package via npm ci --ignore-scripts --no-audit --no-fund, not root Engine dependencies. Real YAML 1.2 core AST; reject warnings/errors, explicit tags/directives, complex/unsafe/duplicate keys, duplicate anchors and unknown/forward aliases. Bounded AST and expansion (512 KiB source, 32768 nodes, depth 32, 256 aliases, 2 MiB expanded text); no unrestricted toJS; explicit Cocos-style merge of mapping aliases/sequences with earlier merge precedence and explicit override. Parser fingerprint covers adapter source and lock bytes, runtime version check; not independent attestation of installed parser bytes. Seven tests include real repository Sprite, Bloom (14 passes), Cluster compute and GPU Particle (5 techniques, actual external particle-vs-gpu.chunk, merged properties). Local Node22.16 available but npm registry DNS fails; no local test/installation performed; CI pending. Scope restricted to supported YAML subset, not native Cocos Effect compiler parity; resource bounds apply after parser AST construction (not a sandbox), no arbitrary YAML tags/inline merge mappings, no stage reflection or implicit entrypoint inference, transitive include binding/PSO and actual compiler remain separate. Next SP1a: connect verified stage/program and include identities to actual shader reflection/compiler adapter, validate declared entry points and pass/target capability, no guessed default entrypoints. M5/E3/E7 real runtime remains critical. No root dependency change/tag/release.

## SP1a.1 — Verified effect-stage reflection contract (2026-12-05)
SP0c.2b Engine CI [47534981486](https://github.com/PhuNope/cc-engine-custom/actions/runs/47534981486) passed Windows/Linux, including pinned YAML and actual repository fixtures. Added scripts/shader-precompile/effect-reflection.cjs reflectEffectPasses(request,effectDescriptor,effectBytes,artifactManifest,sourceManifest,readArtifact,selection,adapter). Composes actual variant planner, verified source binder and YAML effect binder; explicit technique/pass/role->planKey selection, stage kind/program/hash/package access, exact root source identity and verified transitive includes; external program bytes read from same verified source snapshot. Adapter SHA must match declared toolchain SHA; stage input key covers target/source closure/macros/role/entry point/adapter. Trusted synchronous reflection port gets only stage-closure reader/resolveInclude; validate returned input key, role and explicit entry point (implicit resolved by adapter), location types, resource binding kinds/minimum bytes, workgroup planning limits and graphics vertex/fragment compatibility; merge matching resource visibility, reject mismatches, dedup stage requests and canonicalize report. Six regression tests with fake adapter and real source binders added to Windows/Linux CI. Local checkout/test unavailable; CI pending at commit. Scope intentionally restricted: adapter is not implemented by real compiler yet, fake tests demonstrate contract only, status reflection-contract-validated/compilerQualified:false/buildQualified:false; declared adapter SHA not attestation; explicit pass selection only, no automatic variant discovery, shader compiler preprocessor, actual resource/entry point evidence, interpolation/arrays/matrices/builtins/complex texture types or hardware limit qualification. V1 source identity still one canonical binding per hash; UTF-8 BOM-normalized sources may fail exact byte match. Conservative equal minBytes across stages; no persistent cache/PSO integration. Next SP1a.2 real Cocos shader preprocessing and compiler/reflection adapter, qualify actual compiler inputs and diagnostics, then SP1b variant discovery/SP2 actual artifacts. M5/E3/E7 remain critical. No new dependency/tag/release.
