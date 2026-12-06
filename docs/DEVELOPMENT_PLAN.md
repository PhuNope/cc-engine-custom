# Development plan — cc-engine-custom

## CURRENT POLICY — 2026-12-05: new runtime only

[UNIFIED_RENDERING_CANVAS_VFX_ROADMAP.md](UNIFIED_RENDERING_CANVAS_VFX_ROADMAP.md) supersedes all earlier legacy-default/opt-in/dual-renderer/legacy-fallback requirements below. Rendering V2 is the sole shipping target; V0 chooses reuse/refactor scope, not whether to keep legacy. Old code/fixtures are migration references only. Remove obsolete renderer, preview/build and particle switches after replacement gates; no runtime legacy adapter. Offline conversion or diagnostic for old assets; preserve source backups and staged new-output rollback. New CPU simulation is explicit, not a GPU fallback. N0–N6 and P0–P9 add Canvas overlay without camera, world SpriteRenderer, unified particle and GPU Visual Effect Graph, collision and real target gates. No implementation in this planning session.


Ngày: 2026-12-03. Context phiên: [HANDOFF.md](HANDOFF.md).

## Mục tiêu

Giữ runtime Cocos Creator (TypeScript + native có sẵn) để project thật chạy được, và thêm đúng phần editor Rust cần: feature TypeScript dùng chung, load scene/prefab do editor xuất, entry preview cho Game panel, import thư viện JS/TS portable (CommonJS/ESM/MJS/CJS) và runtime build đa nền tảng. Theo yêu cầu mới, mở rộng toàn diện runtime 2D/3D, asset, render, animation, physics/input/audio, profiler và gameplay modules theo [ENGINE_CAPABILITY_ROADMAP.md](ENGINE_CAPABILITY_ROADMAP.md).

Repo này là fork engine, không phải chỗ viết editor. Editor là `cocos-editor-rust`. Dashboard là `cocos-dashboard-rust`.

Người dùng không tải repo này trước. Họ chỉ tải Dashboard, rồi Dashboard lấy **editor** (release, git `main`, hoặc folder). Engine vẫn là folder project trỏ tới (Cocos Creator đã cài hoặc custom engine). Dashboard không clone repo này trong phase D0; D4.4 có nút tải/cập nhật custom engine riêng.

## Nguyên tắc (không phá)

- Tái sử dụng `cocos/`, renderer, physics, animation hiện có; được nâng cấp từng subsystem theo E7–E15 có lý do, benchmark/test, API compatibility và migration rõ ràng. Không rewrite toàn bộ hoặc port Unity.
- Feature của mình (ScriptableObject, serialization, editor API, scene format phụ) có source of truth ở repo editor: `cocos-shared/engine-features/`. Bản trong `engine-features/` của repo này là bản đã sync. Sửa ở editor rồi sync. Không sửa bản sync rồi quên phía editor.
- Re-export cho `import { ... } from 'cc'` đi qua `exports/base.ts` như hiện tại.
- Theo style TypeScript của engine (`docs` coding style của Cocos nếu đụng file `cocos/`).
- `npm install` không commit `node_modules`.
- Push `main`. Không tag, không đóng gói release cho đến khi chủ repo chốt.
- Mỗi lần đẩy code, cập nhật [HANDOFF.md](HANDOFF.md).

## Baseline đã có

- Cây Cocos engine đầy đủ (`cocos/`, `pal/`, `platforms/`, `exports/`, `native` nếu có trong tree gốc).
- `engine-features/` đã được editor sync (ScriptableObject, Serialization, EditorApi, SceneFormat, InspectorAttributes, ComponentQuery).
- Editor gọi `npm install` và `npm run build` / `build:declaration` khi user bấm Compile Engine. Editor không compile TypeScript thay engine.

## Thứ tự làm

Thứ tự ưu tiên mở rộng 2026-12-03: G0 toolchain/CI + E1.3/E2/E4 acceptance → E5 module pipeline → E3 real preview → E7/editor 5 asset import/bundle → E6 Web + E10/14 minimum → E6 native targets + E11/E13/E14 → E9/E12 full 3D/VFX/terrain + E8/E15 advanced. Task độc lập làm song song theo dependency; xem [ENGINE_CAPABILITY_ROADMAP.md](ENGINE_CAPABILITY_ROADMAP.md). E4 regression cơ bản vẫn chạy khi thay đổi feature. Giữ số hiệu cũ. Roadmap chi tiết chung: [MODULE_AND_PLATFORM_BUILD_PLAN.md (editor)](https://github.com/PhuNope/cocos-editor-rust/blob/main/docs/MODULE_AND_PLATFORM_BUILD_PLAN.md).

### Phase E1 — Chốt biên giới feature (làm trước khi sửa logic)

E1.1 và E1.2 xong 2026-12-03: `exports/base.ts` re-export `engine-features`, `index.ts` export 6 file, README cấm sửa bản sync. E1.3 (build declaration) chưa chạy.

| # | Việc | Xong khi |
|---|---|---|
| E1.1 | Liệt kê file `engine-features/` đang được `exports/base.ts` export | Một mục trong HANDOFF hoặc đầu file plan này được cập nhật nếu danh sách lệch. |
| E1.2 | Quy ước sync | README ngắn `engine-features/README.md` (chỉ nếu chưa có): "đừng sửa tay; nguồn là cocos-shared". Không đụng file generated khác. |
| E1.3 | Build declaration | `npm run build:declaration` hoặc `npm run build` chạy được trên máy dev sau `npm install`. Ghi phiên bản Node (`.nvmrc`) vào HANDOFF. |

### Phase E2 — Nhận scene/prefab từ editor

Phụ thuộc editor phase 3 (exporter). Engine không đoán format riêng của editor. 2026-12-03: E2.1–E2.3 có smoke harness `npm run test:editor-export -- <fixture-dir>` dùng engine ESM thật + Chromium, xem [EDITOR_EXPORT_SMOKE.md](EDITOR_EXPORT_SMOKE.md). Chưa chạy end-to-end; chưa đạt tiêu chí nghiệm thu E2.

| # | Việc | Chỗ đụng | Xong khi |
|---|---|---|---|
| E2.1 | Khớp hợp đồng | `engine-features/SceneFormat.ts` là mô tả phía TS; deserializer nằm ở đường load scene sẵn của Cocos nếu format đã là `.scene` 3.8 | Một scene mẫu xuất từ editor (`sample` tối thiểu: 1 node, 1 sprite hoặc 1 script rỗng, 1 transform) load bằng API engine không throw. |
| E2.2 | Script component | Class `@ccclass` trên node resolve được khi class đã register | Property số/string/bool/vec khôi phục. Property chưa hỗ trợ ghi vào HANDOFF, không nuốt lỗi. |
| E2.3 | Prefab instance | Load prefab + instance trong scene | Sai khác so với Cocos gốc được ghi rõ (nested, variant) thay vì im lặng mất override. |

### Phase E3 — Entry cho preview của editor

Editor phase 4 gọi entry này. Phụ thuộc E2 runtime acceptance và E5 module pipeline baseline; preview dùng cùng module/asset policy với game build.

| # | Việc | Xong khi |
|---|---|---|
| E3.1 | Trang preview nhỏ | Một HTML/JS trong thư mục cố định (ví dụ `preview/` hoặc tài liệu trỏ vào output build web của editor) boot engine, load một scene JSON/`.scene`, chạy `director`. |
| E3.2 | Pause / step | Hai hàm toàn cục hoặc message, ví dụ `globalThis.__ccPreview.pause()` và `.step()`, đủ để editor gọi. Không sửa vòng đời Director nếu hook có sẵn. |
| E3.3 | Không kéo editor vào engine | Entry không import Rust, không biết egui. |

### Phase E4 — Giữ feature custom ổn

| Feature | Việc | Xong khi |
|---|---|---|
| ScriptableObject | Load `.asset` JSON từ runtime | Một test hoặc scene mẫu đọc field. |
| ISerializable / callback | `deserializeValue` vẫn chạy | Không regress đường deserialize hiện có. |
| getComponent theo interface | Registry class implement interface | Helper trong `engine-features` còn được export từ `cc`. |

### Phase E5 — Portable JavaScript / TypeScript module pipeline

Đồng bộ Editor Phase 4.0. Developer được import local hoặc npm dependency không phụ thuộc Node.js runtime, bao gồm ESM, CommonJS, .js/.mjs/.cjs, TS (.ts/.mts/.cts), JSON và UMD/IIFE qua adapter. Node/npm/ccbuild/bundler chỉ là host tools. Không nhúng Node vào game và không giả lập vô điều kiện API Node.

| # | Việc | Xong khi |
|---|---|---|
| E5.1 | Module/package resolution contract | Editor orchestrates lockfile/install + shared resolution policy: relative/bare/subpaths/aliases, package type/main/module/browser/exports/imports, transitive dependencies, target conditions. IDE và build resolve nhất quán. |
| E5.2 | Bundler/transpiler spike | Chọn tool sau thử nghiệm (Rollup plugins hoặc esbuild là ứng viên, chưa chốt). Dùng Cocos-compatible decorators, class IDs, source maps, side effects/cycles; ESM/CJS interop, JSON, static require, dynamic import, no duplicate cc. Giữ custom transforms cần thiết. |
| E5.3 | Target module runtime | Audit Web ESM, SystemJS/JSB/native/minigame loader; bundle static CommonJS require hoặc module registry; UMD/IIFE wrapper. Dynamic require chỉ khi finite mapping; diagnose unsupported TLA/dynamic paths. |
| E5.4 | Compatibility diagnostics | Detect reachable Node-only APIs, native .node addons và unsupported platform capabilities theo target. Conditional exports và safe branches được phép; polyfill chỉ explicit khi đúng semantics. DOM/Web Worker/WASM/WebGL/crypto/network không mặc định có trên mọi target. |
| E5.5 | Runtime smoke and parity | Real Cocos scene/script dùng .mjs, .cjs, portable npm dependencies, nested dependencies, interop and class registration. Preview và packaged game assert cùng kết quả; negative fixtures fail có import chain/target. Không cần Node runtime. |

Không cam kết mọi npm package chạy nguyên trạng trên mọi nền tảng: giới hạn là API/JS feature level của target và module semantics, không phải chỉ extension. Engine tooling có thể dùng Node trong quá trình build; game không được phụ thuộc vào nó.

### Phase E6 — Multi-platform game runtime/build adapters

Đồng bộ Editor Phase 8. Editor sở hữu build orchestration/profiles/job UI; Engine sở hữu runtime, feature/module output, native/JSB bridge, platform templates/SDK integration. Không thêm dependency ngược vào Rust Editor, không viết lại renderer/physics/native runtime. Audit existing templates, external deps, SDK/license requirements before enabling targets. Các template đã có không đồng nghĩa build target đã được nghiệm thu.

| # | Việc | Xong khi |
|---|---|---|
| E6.1 | Runtime target contract | Platform/architecture/features/module format/capability/toolchain inputs, engine build artifacts, runtime startup and asset bundle manifest. Versioned contract với editor. |
| E6.2 | Web | Real game build for desktop/mobile browser, startup/render/scripts/assets and portable library smoke. Debug/Release. |
| E6.3 | Desktop native | Windows x64, Linux x64, macOS arm64/x64 theo host SDK; reuse Cocos templates/CMake/JSB. ARM64 Windows/Linux sau audit. Package và launch thật. |
| E6.4 | Mobile native | Android Gradle/CMake SDK/NDK APK/AAB; iOS Xcode project/archive/IPA khi đủ signing; device/emulator smoke. Không hứa cross-compile iOS trên Windows. |
| E6.5 | Mini-game / HarmonyOS | Audit WeChat, ByteDance, Alipay, Xiaomi wrappers và OHOS/HarmonyOS NEXT templates/SDK. Chỉ enable từng target khi verified. XR/khác sau audit riêng. |
| E6.6 | Quality gates | Same JS/TS module fixture + scene/prefab/asset reference + platform input/audio/render smoke trên mỗi target; version-pinned toolchain, report, reproducible build. Unsupported target diagnostic, no automatic store publish. |

Native game Debug/Release packaging thuộc phạm vi mới; khác với phát hành binary editor/engine hay tag GitHub. E6 cần E2/E5/E3 và editor asset import/bundle thực tế. Dùng host toolchain phù hợp hoặc project export nếu feasible, remote/CI build là milestone sau.

## Phase E7–E15 — Nâng cấp toàn diện (planned)

| Phase | Scope | Editor counterpart |
|---|---|---|
| E7 | Runtime asset identity, import/bundle/cache, streaming | 5 |
| E8 | Scene/lifecycle, schema/serialization, helpers, editor bridge | 9/16 |
| E9 | Render tiers, materials/shaders, lighting, 3D viewport bridge | 10/13 |
| E10 | 2D, tilemap, UI, text/localization | 11 |
| E11 | Animation graph, skeletal/procedural, timeline/camera | 6/12 |
| E12 | VFX, particle, terrain | 13 |
| E13 | Physics 2D/3D, input, audio | 14 |
| E14 | Profiler, debugger, performance and diagnostics | 15/17 |
| E15 | Optional navigation, networking, XR, modules/plugins/jobs | 14/16 |

Chi tiết official research, gap matrix, dependency/acceptance từng task trong [ENGINE_CAPABILITY_ROADMAP.md](ENGINE_CAPABILITY_ROADMAP.md). Không thêm hệ ECS thứ hai. Engine features có thể phát triển độc lập nếu có benchmark và contract, không bắt buộc mọi runtime module phải có editor UI ngay.

## Ngoài phạm vi

- Viết editor bằng TypeScript lần nữa.
- Port engine sang Rust.
- Port trực tiếp Unity URP/HDRP hoặc API/shader độc quyền Unity. Nâng cấp Cocos CRP lấy URP làm benchmark thuộc E9-R, xem [RENDER_PIPELINE_ROADMAP.md](RENDER_PIPELINE_ROADMAP.md).
- Tag / phân phối release của Engine, Editor hoặc Dashboard khi chủ repo chưa chốt. Native game packaging là mục tiêu E6, không phải release của các tool.
- Trình cài engine nằm trong Dashboard. D0 chỉ tải editor; D4.4 tải/cập nhật engine riêng. Không thêm installer trong runtime.

## Định nghĩa xong một việc

1. Diff nhỏ, đúng biên giới sync.
2. Lệnh build đã ghi trong HANDOFF chạy được, hoặc HANDOFF nói rõ chưa chạy và lý do.
3. Push `main`. Không tag.

## E9-R — Rendering refinement (planned)
[RENDER_PIPELINE_ROADMAP.md](RENDER_PIPELINE_ROADMAP.md): R0 real CRP smoke, R1 profiles, R2 pass registry, R3 lighting/shadows, R4 post, R5 volumes, R6 camera compositor, R7 2D lighting, R8 Forward+/Deferred/decals, R9 shaders/materials, R10 diagnostics, R11 target optimization. Existing E9 IDs retained. Early CRP baseline G1, advanced paths after G2/G3 dependencies; no runtime claim.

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

### E8.2-S1a — Automatic Interface Metadata (planned)
Shared contract: [Editor S1a](https://github.com/PhuNope/cocos-editor-rust/blob/6af54d0d222c0c0c9947dce6e76493338897065a/docs/SERIALIZATION_ROADMAP.md). Default authoring @SerializeReference() strategy: IAttack|null with ordinary class implements IAttack; no manual interface ID or @Implements. Pinned TS Program/TypeChecker host tool shared by Editor index and M2/M3 build; semantic symbols and explicit implements/heritage, not structural guessing. Persistent project/package-scoped IDs in versioned metadata, rename/move migration, not ephemeral TS symbol IDs. Generate constructor registration and field schemas before deserialization/lifecycle, preserve registration through tree shaking and class evaluation ordering. Compiler-aware generic ComponentQuery lowering optional; unresolved type parameters require explicit token. Existing explicit IDs supported for interop. No Node or TS compiler in shipped game. Extend E2 runtime and clean build/editor parity tests. No implementation; shared TS source remains Editor cocos-shared/engine-features.

### E8.2-S1/S2 standalone runtime checkpoint (2026-12-03)
Synced identical shared SerializableMap.ts, SerializationMetadata.ts, ManagedGraph.ts and exports from Editor commit 50094483514f3abe72b2c2055939c338111b233a. Zero-arg decorator metadata, Map composition and explicit trusted per-host managed graph codec (scalar/array/ref, identity/cycles, validate then allocate/hydrate, callbacks). Actual TS5.8.3 strict ES2015 compile and 7/7 Node22 tests in Editor, source hashes match. Native Cocos TS4.9 build, scene/prefab/SO integration, generated bindings, Record/Map persistence and external resolver pending. Existing Serialization.ts/fromJson untouched. See [shared checkpoint](https://github.com/PhuNope/cocos-editor-rust/blob/main/docs/SERIALIZATION_ROADMAP.md) and tools/serialization-runtime/README.md. Use one codec per host, trusted schemas/bindings/factory, parsed JSON; no rollback of user callbacks, unknown fields rejected, no automatic scene serialization. Rebuild declarations before use; no tag/release.

### E8.2-S3/S3b standalone collection persistence (2026-12-03)
Synced shared ManagedGraph.ts from Editor cb84411ff64a30cd3eb400fe811b6968110b7599. Record/Partial with canonical string/numeric/finite keys and required-key validation, ordered SerializableMap with primitive or managed object keys; same host graph aliases across keys/values/fields; duplicates/unsafe/dangling keys rejected before game constructor. Graph v1 adds record/map tags (old codec cannot read new tags). Actual strict TS5.8.3 ES2015 compile and 12/12 standalone Node tests in Editor, identical code hash. No native Cocos/TS4.9 or Rust tests, external refs/inline objects/generated bindings/Inspector/native loader pending. Legacy codec unchanged. See [shared serialization checkpoint](https://github.com/PhuNope/cocos-editor-rust/blob/main/docs/SERIALIZATION_ROADMAP.md). Next external resolver port/canonical identity, inline codec, generated metadata bindings. No tag/release.

### E8.2-S3b external reference baseline (2026-12-03)
Synced shared ExternalReference.ts, ManagedGraph.ts and public port types from Editor 745ee8638001b73375b8e275678f596a2b771bc6. Optional synchronous preloaded resolver (identify/resolve/isAssignable), canonical external_ref kind/ID, external Asset/SO/Node/Component key/value support, identity collision and scope validation, preflight before game allocation. Asset scope rejects actual non-null scene refs; transitive schema validation pending. Resolver must provide stable canonical objects and enforce scene/class/lifetime; no actual AssetManager, UUID generation, or async loading. Actual TS5.8.3 strict ES2015 compile + 16/16 standalone Node tests passed in Editor; identical blobs, fixture resolver only. Native Cocos TS4.9/JSB, Rust/E2 and generated bindings/inline object codec pending. Legacy loader unchanged. See [shared serialization checkpoint](https://github.com/PhuNope/cocos-editor-rust/blob/main/docs/SERIALIZATION_ROADMAP.md). No tag/release.

### E8.2-S3/S3b inline objects and transitive scope (2026-12-03)
Synced ManagedGraph.ts from Editor 4ea4fb2370c38e25c84567a72320d09e82d4e84f. Exact registered concrete inline object schema, copied by occurrence, shares nested managed/external refs, rejects inline cycles, counts inline occurrences in graph object quota, preflight before allocation, hydrate all before callbacks. Asset scope checks reachable schemas including all registered matching managed subtype candidates even null/empty fields; conservative by design. Additive v1 object tag; legacy codec and native loaders unchanged. Actual TS5.8.3 strict ES2015 + 20/20 Node22 tests pass in Editor; identical tested source blob. No actual Cocos TS4.9/JSB/Rust/native E2 verification. Explicit trusted bindings and preloaded resolver still required. Next generated metadata binding adapter, @property/inherited schema, typed Rust consumer. See [shared serialization checkpoint](https://github.com/PhuNope/cocos-editor-rust/blob/main/docs/SERIALIZATION_ROADMAP.md). No tag/release.

### E8.2-S1a generated metadata binding checkpoint (2026-12-03)
Editor commit fcfba1609b947cc8db765280572f210c74e7319b implements opt-in strict TypeScript semantic analysis + standalone host generator tools/semantic-index/generate.cjs. Inherited local @property (bare/no-arg) and zero-arg serialization fields, named exported concrete managed constructors, static imports and typed managedBindings/hostSchemas, persistent interface IDs. Actual 13/13 semantic/generator and 20/20 shared runtime tests pass in Editor; E2E fixture compiles actual shared runtime and game/generated TS, stub native ccclass/property/Component only. Runtime API/source unchanged in Engine. Generator not automatically invoked; separate post-generation bootstrap and compile required. No target-specific module filtering, complete property options, actual Cocos TS4.9/native E2/E7 or Rust acceptance. All eligible constructors imported; M2/M3 integration and ordering remain open. Next typed Rust metadata port and opt-in Build/Preview wiring, actual engine declarations and native loader qualification. See [shared serialization checkpoint](https://github.com/PhuNope/cocos-editor-rust/blob/main/docs/SERIALIZATION_ROADMAP.md). Docs only; no tag/release.


- 2026-12-05: expand E9/E10/E14 via R12–R20 in [RENDER_PIPELINE_ROADMAP.md](RENDER_PIPELINE_ROADMAP.md). Custom shader and SO pipeline, UIEffect and CompositeUIRenderer inspired by pinned MIT references; real engine gate before acceptance.


## Rendering V2 / Light 2D — architecture revision (2026-12-05)
[RENDERING_V2_AND_LIGHT_2D.md](RENDERING_V2_AND_LIGHT_2D.md) is the controlling refinement of R7/E10.1, R0–R20 and previous rendering architecture restrictions. Owner permits rebuilding the high-level rendering stack; V0 ADR compares extending CRP vs refactor vs replacement, with GFX reuse preferred, native qualification, legacy migration and rollback. V0–V5 and L0–L10 cover programmable Renderer2D, layer-aware light textures, light types, normal/mask/emission, shadows, tilemaps, pixel-perfect, custom shaders/passes and UI composition. Earlier blanket 'no second renderer' means no permanent duplicate authoritative execution or Rust game renderer; temporary opt-in legacy/new paths for migration are allowed, one active per camera. Critical path M5/E3/E7/R0, then V1/R12a/R13a/L0/L1, independent 3D migration later. Planned only; no runtime acceptance.


## Runtime systems refinement — 2026-12-05
[Runtime systems and content delivery roadmap](RUNTIME_SYSTEMS_AND_CONTENT_DELIVERY_ROADMAP.md) controls PS0–PS6, TX0–TX6, IN0–IN6 and CP0–CP10. Complete Unity-style particle modules plus official UI output (all Canvas modes, zero-camera Overlay), TextMeshPro world/UI replacing Label/RichText, action-based Input System and one addressable content/package loader with signed remote catalogs and partial content/gameplay updates. Current single ESM bundle requires CP5 package/chunk linker; default code activation restart/new realm, no arbitrary class hot swap; platform policy gate, no silent legacy/GPU fallback. All Planned, no code/release. M5/E3/E7/N2 actual runtime gates remain.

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

## SP1b.2c.1 — Discovery and static Preparation CLI (2026-12-06)
Prior dynamic raster CI [47621053045](https://github.com/PhuNope/cc-engine-custom/actions/runs/47621053045) passed. CLI v1 now supports discover <absolute-catalog.json> <absolute-source-dir> <absolute-new-output-dir> and prepare <catalog.json> <source-dir> <new-output-dir> <host-options.json> <selection.json>. Catalog exact {version:1,request,catalog,chunkCatalog}; request must have empty variant lists; hash-addressed input files, bounded metadata/source snapshot and no executable config in catalog. Discover uses collection validation without host compiler, writes discovery.json {version:1,catalogSha256,discovery}, returns bounded counts/fingerprint/report SHA (not whole groups in stdout). Prepare selection exact {version:1,catalogSha256,discoveryFingerprint,groupKey,mode,...modePayload}, reflected:policy, material:context, ui-mask:context+stages; exact catalog bytes and recomputed discovery fingerprint/group required before host invocation, linux-vulkan identity verified, only selected group closure and renderer policy reflected. Existing request.json + sources/<sha> output, preparation.json binds request SHA/catalog/discovery/group/source fingerprint and pipeline/consumer provenance; return preparationSha256, requestSha256, metrics/counts. Writer uses new output directory, writes metadata before request, rollback on error; no overwrite or output inside source store. Stale/unknown group and malformed mode diagnostics added; existing identify/compile/verify envelopes unchanged. Explicit dynamic preparation excluded until compiled publication preserves and verifies dynamic sidecar (existing direct module APIs unchanged). Preparation provenance remains input sidecar, not yet in compiled manifest or Rust publication; no new runtime qualification. Two host CLI tests + actual Linux compiler discovery->prepare->warm compile->verify regression; CI pending, no local compiler claim. One group per prepare; no asset filesystem scan or multi-batch orchestration yet. Next SP1b.2c.2: verified sidecar lifecycle and Editor discovery/prepare adapter, asset catalog collection, multi-batch orchestration; SP3/native GPU/M5/E3/E7 remain critical. No dependencies/tag/release.

## SP1b.2c.2a — Verified prepared publication and dynamic CLI modes (2026-12-06)
Prior discovery/prepare CI [47628556274](https://github.com/PhuNope/cc-engine-custom/actions/runs/47628556274) passed. New prepared-shader-bundle.cjs wraps unchanged v1 compiled bundle under compiled/ with exact request.json, preparation.json, prepared-bundle.json index (version1, request/preparation/compiled manifest SHA, target and false qualification). compile-prepared <prepared-dir> <new-output-dir> <host-options.json> <request-sha256> <preparation-sha256> pins digests from prepare, validates one-pass pipeline coverage, unique Material/retained/mask consumer uses, exact dynamic draw values, host identity and sourceFingerprint via source binder before strict compilation. Publication new dir only, rollback on failure, index last, readback checks exact directory entries, compiled binary integrity and pipeline consumer mapping/technique/pass/flags, dynamic recipes against compiled descriptor. verify-prepared <output-dir> <bundle-sha256> validates same cross-links with trusted digest; does not reconstruct original catalog or independently recompile. Added dynamic-material and dynamic-ui-mask preparation modes (context, flags and stages for mask) using existing batch APIs; drawState preserved in preparation.json; legacy compile CLI rejects nonzero dynamicStates to avoid orphaned placeholders; direct module APIs unchanged. Two host synthetic wrapper tests, CLI rejection test and real Vulkan dynamic discover->prepare->compile-prepared->verify-prepared with tamper/rollback checks. CI pending at commit, no local compiler/GPU claim. Wrapper not consumed by Rust Editor yet; existing static legacy CLI unchanged, only new prepared commands preserve provenance. Trusted filesystem/no signature, no crash-atomic outer rename or runtime command execution; cache may persist on failure. Next SP1b.2c.2b Rust discovery/prepare/compiled wrapper service and independent validation, then Asset Database catalog/multi-batch publication/SP3; M5/E3/E7 and native GPU remain critical. No dependencies/tag/release.

## SP3e.2 — Engine signed manifest admission and anti-rollback port (2026-12-06)
Editor host signer 243dabaf Host Tools passed, Windows CLI failed lstat/fstat identity check (Editor follow-up 1b032a3); Engine prior 5dc5751 CI passed. New engine-internal cocos/asset/asset-manager/shader-delivery-trust.ts authenticates exact v2 root manifest using Editor SP3e.1 Ed25519 domain tuple, canonical 44-byte RFC8410 SPKI pin, independently provisioned publisher/channel/key set and minimum sequence. Explicit expected application ID and toolchain; copy mutable inputs before await; strict bounded root schema, package DAG/phase, transitive group closure, object/file hash references, total bytes, boot selection; scoped inventory excludes audit metadata and unrelated DLC. Crypto port and WebCrypto implementation (SHA-256, Ed25519, fail closed), no Node import in runtime. DeliverySequenceStore is a platform port with atomic durable compare-and-set contract; inspect reads floor only; recordAcceptance explicitly reauthenticates and CAS advances floor, rejects lower sequence and same-sequence different digest, same digest idempotent, storage errors fail closed. No automatic acceptance on inspect. No production durable backend or activation coordinator yet; host tests use fake shared store and real Node WebCrypto, not actual browser/native/device. Three Node runtime test groups added to Windows/Linux CI; no device qualification, downloads, verified package projection/object bytes, expiry or rollback-resistant hardware. Not wired into game boot/export entry or feature clipping yet; explicit internal module to be integrated after platform store and loader. Next SP3e.3 durable platform adapter (transactional storage), object fetch/cache verification and atomic activation, cross-repo actual signed fixture integration; M5/E3/E7 remain critical. No new dependency/tag/release.
