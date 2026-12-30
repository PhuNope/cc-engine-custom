# Handoff

## 2026-12-30 · GD9 · Editor script language tools

Editor adds bounded draft-based script workspace, pinned TypeScript 5.8.3 language service and actual standalone source-map Node Inspector debugger. The managed static Camera V2 game host still does not load arbitrary project modules: Cocos component source breakpoints depend on M5 module/runtime integration and composed maps. No Engine API/runtime behavior or arbitrary script execution changed here. Keep existing paired Windows GD8 and all Camera/Scene3D gates, pinned to the exact GD9 Editor commit.


## 2026-12-30 · GD8 · Full managed Game Debug

GD7d Windows ZIP 563 Rust passed. New explicit GameDebug mode on private contained generic Camera; exact session command/report and independent heartbeat, true native Pause/Resume and exact paused Director.tick(1/60) with real after-render frame, input release/discard. Remote native tree UUID, local fields/component names, guarded typed paused edits, frame breakpoint and real CPU/GFX/optional GPU timer metrics, actual bounded command trace/errors. Editor F5/F6/F8, startup source, read-only remote tree/Inspector plus explicit diff Apply to authored scene (one Undo, no automatic Save), Profiler. Game Camera/Scene3D legacy modes unchanged. Full phase source before tests; independent actual Windows debug qualification pending. Next GD9.


## 2026-12-30 · GD7d · Scene 3D overlays and mesh placement

GD7c.3 Windows ZIP 559 Rust passed, all camera/root live/nested live native steps passed. Scene-only host now accepts verified Camera-only snapshot without mesh bindings, still same full surface/revision and Game modes unchanged. Editor registers world-space component overlays, indexed x-ray selection, drag asset validated mesh + opaque Material, surface/ground projection and ghost, one authored insertion then verified Stop/Join and conditional fresh scene snapshot. Exact independent actual Windows empty-to-placed-mesh gate. No transport change or synthetic render. Next GD8.


## 2026-12-30 · GD7c.3 · Native nested mesh bindings

Root meshV1/V2 unchanged; new bounded meshV3 canonical nested child paths, sorted/unique/active parent and backlink validation, shared mesh/material resources, native attachment via verified path. Scene-only scenebindingtransform ordinal points to stage-verified owner (no untrusted path), exact native TRS and affected world bounds before ACK; Game inputs unchanged. Editor full parent affine picking/marquee/fit, inverse parent move, safe Local/World gizmos, descendants rebase. Actual Windows qualification extends prior root pair with nested transformed parent and live edits. GD7c.2 Windows ZIP 555 Rust passed; paired 52671324883 failed prior Perspective Stop/Join Cleanup after actual correct pixels, before root live TRS. Root live and nested live get independent exact Windows gates; no cleanup assertion relaxed.


## 2026-12-30 · GD7c.2 · Live Scene root-mesh TRS

GD7c.1 Windows 552 Rust / 1092 actual pixel picks passed, Engine Linux old frustum wheel remains. Scene-only absolute mesh TRS input validates exact packet, monotonic shared state revision, stage meshV1/V2 child binding, native root/name/active renderer/no Camera and geometry limits, verifies native position/scale/quaternion after actual render; same frame transport. Game modes reject mesh input. Editor draft/cancel and release commit only on exact render ACK, no per-drag rebuild, guarded rebase, marquee triangle clip. Windows qualification pending, next GD7c.3 nested binding/hierarchy.


## 2026-12-30 · GD7c.1 · Full Scene camera surface for CPU picking

GD7b Windows G0 + real paired qualification passed after rerun (Edge Gap cleanup); Engine Linux old Missing frame for wheel after fit remains. Scene-only bootstrap and live now use the complete native canvas after render at exact camera dimensions/full viewport, not cropped DOM screenshot; fail closed on resize/projection surface mismatch. Game capture and wire headers unchanged. Editor adds root mesh indexed triangle picking against acknowledged pose, fitted rectangle, gizmo wireframe drafts with one authored undo and stale stop. Actual Windows test compares picked owner against native jade pixels for both projections and live pose; Windows qualification pending. GD7c.2 live transforms, hierarchy and marquee.


## 2026-12-29 · GD7b · Live Editor Scene 3D navigation

Editor 88c2ae4705c27866e42eeb76ebbbe5265ea22e70: orbit/pan/fly, scroll, axes, live projection, F selection, frame all/reset on existing private scene session. New opt-in contained Scene Camera host flags --scene-camera / --scene-camera-ci; absolute typed bounded pose only, latest-wins revisions, exact session and consecutive packet sequence, no Game input. Fixed generated camera path/name; actual native Engine camera pose applied, verified and await after-render. Scene-only 24-byte frame header carries acknowledged pose revision; Game unchanged 16-byte header and --editor-input-ci. Tests parser, stream, owner/pose math and actual combined Windows gate extended to change pose/pixels on same session. Shared exact contract. GD7a ZIP 52507562127 passed 541 Rust; actual paired 52507676693 Perspective initial real pixel evidence blue L/R [657,1131], green 1684, background 324537, then auto-stopped before panel painting because App checked is_open before queued OpenPanel processed; follow-up Editor 88c2ae4705c27866e42eeb76ebbbe5265ea22e70 moves closure detection after Workbench request handling and adds regression, exact original render assertions retained. GD7b local 38 Node/static tests and syntax checks passed, Windows Rust/live both projections pending. No release/tag. Next GD7c 3D transform/picking.


## 2026-12-29 · GD7a · Actual separate Scene 3D V2 session

Editor 0de641954bbbcad04dd75756de9316f32341d28e adds Scene 3D panel with Perspective/Orthographic, generated Editor camera in detached static mesh snapshot, real existing Camera V2 frame stream, owned Windows Job, separate Scene purpose/texture and no Game input/Pilot or writeback. Editor visibility honored; root static mesh subset, other components omitted, geometry fit with indexed conservative bounds, doc/history/graph/visibility change hides frame and stops. Existing host --editor-camera production and read-only --editor-camera-ci used; Game --editor-input-ci unchanged. New exact saved-layout workflow test both modes, actual mesh color/panel evidence and separate Game state, explicit Stop/stale Stop/Join; time budget extended for two additional builds, existing per-step verification unchanged. Engine runtime protocol unchanged. 32 Node/static contract tests passed, Windows Rust/real gate pending. GD6d corrected ZIP 52505959509 artifact 18138861698 had 538 workspace Rust tests pass including all prefab drag regressions; GD6c corrected paired passed. No tag/release. Next GD7b orbit/pan/fly and live camera updates.


GD6d CI drag-test repair: Editor dfdfdf5980d6262b20215adb298cb829b10986c2 records live Scene canvas geometry and drives three existing prefab drag assertions to its actual center, not hard-coded (720,330) after toolbar wrapping. Initial ZIP 52503856323 passed new helper tests but failed three prefab drop integrations. Rerun unchanged placement assertions and paired qualification; no Engine behavior change.


## 2026-12-29 · GD6d · 2D Camera / Sprite authoring helpers

Editor 24c8f799df9a77258125a9640786c975997773e0: Camera orthographic reference frame uses existing native orthoHeight half vertical extent × reference aspect, rotated fit target UITransform corners, view-only frame, 90% safe and thirds, pixel density/snap; Sprite SIMPLE/full PNG/JPEG native size/CUSTOM sizeMode, aspect resize, geometry-preserving leaf pivot, leaf flip and pixel grid snap. Ordinary checked native properties and history, no Engine wire/renderer/runtime viewport override. New helper-specific native structural export, geometry and egui menu tests; no new paired pixel oracle for helper. Re-pin existing Windows pair. GD6c 133px atlas fixture repair, ZIP 52502719380 artifact 18136753353, 530 workspace Rust tests passed; GD6b corrected paired 52499830470 passed. GD6d 30 Node tests/scene format passed; Windows Rust/ZIP pending. Next GD7a actual 3D Scene View session with separate Editor camera V2 bridge. No tag/release.


GD6c CI fixture repair: Editor 14bff09220bf88bb96163095805577c2146d8ca3 uses 133×133 atlas for four 32px tiles, three 1px inter-tile gaps and both 1px margins. 132×132 intentionally yields 3×3 and cannot admit 16 terrain rules. Added negative control; production atlas math unchanged. Initial Windows ZIP 52501102988 failed three fixture tests, 396 lib tests passed. Re-pin paired qualification.


## 2026-12-29 · GD6c · Editor-only TileSet/TileMap authoring

Editor d7c5c2981311bc86714b2f8948488db8032cada4: actual atlas texture UV preview, reusable editor-only files, layer management and orthogonal grid Brush/Erase/Fill/Pattern/4-neighbor Terrain, detached stroke and one checked asset history entry, exact source and terrain rule validation, no synthetic Game View. Upstream cocos/tiledmap exists but no V2 native scene/export or runtime qualification; no Engine runtime change, no TMX claim. Re-pin existing paired Windows gates. GD6b corrected ZIP 52499748646 artifact 18135942490, 522 workspace Rust tests passed, G0/paired pending. GD6c 30 Node tests and scene format passed; Windows Rust/ZIP pending. No tag/release.


GD6b CI compile repair: Editor 65a2e87b8f03bb6265fb125ed820f19fd2de0eb1 replaces removed RawInput.modifiers field (egui 0.37) with explicit Event::ModifiersChanged in pointer test harness; all test assertions retained. Initial runs 52498384706/52498384605/52498484909 failed E0560. Re-pin paired qualification; no runtime change.


## 2026-12-29 · GD6b · Typed shape authoring

Editor 172155422cf662e5ab8457d89f7ad69926f06526 introduces detached Scene View XY point editing, open/closed typed arrays, polygon vertex/offset projection and Line positions/worldSpace authoring, insert/append/remove/initialize, validated geometry and one history step. Native cc.Line and cc.PolygonCollider2D remain explicitly unsupported by V2 export; no Engine runtime mapping or solver change. Custom script typed array mapping unchanged. Re-pin existing paired Windows regression gates. GD6a ZIP 52494956861: 514 workspace tests and G0 passed; paired 52495088110 Cold Reopen failed Chromium create-target command-deadline (8016 ms), subsequent eight independent native/managed checks passed. GD5d paired 52493124837 passed; broader GD5d independent Windows managed host-death reported Failed(Cleanup) rather than Failed(UnexpectedExit), not silently accepted. New Windows verification pending. No release/tag.


## 2026-12-29 · GD6a · 2D Scene View authoring

Editor 7169b4b016b576c5dcca10543218e5d5e7f38978 adds session-local rulers/guides, grid/vertex/edge/guide/smart snapping, bounds dimensions, opposite-corner rectangle resizing and detached transform preview with one release history transaction. Editor-only; no new Engine wire or renderer. Preserve all existing paired Windows regression gates, re-pin to exact editor. GD5d portable Windows ZIP 507 workspace tests passed. GD6a Windows qualification pending. No release/tag.


## 2026-12-29 · GD5d · Authored schema diagnostics and migration

Editor 3e1af77769890a65b3abf576274e48c8a88e61d5 adds explicit per-property diagnostic preview and checked lossless schema migrations for Component/Prefab/ScriptableObject, with one history transaction and preservation of unknown authored data. No Engine runtime wire or serializer changes. Re-pin existing paired Windows gates unchanged. GD5c corrected Editor workspace 503 tests and portable ZIP passed; exact paired runtime 52490071288 passed all gates. GD5d Windows qualification pending. No tag/release.


## 2026-12-29 · GD5c · Color drawer qualification repair

Editor 26a5396fc7426c87516d37b8f8c4ea324824484e fixes reentrant egui RwLock acquisition in ColorDrawer: evaluate focus before writing temp UI state. Initial GD5c Windows ZIP/G0 failed two existing palette and prefab stage UI tests with the same deadlock. Retain both tests, add focused/unfocused exact RGBA idle regression; re-pin Windows pair. No runtime/schema change or release.

## 2026-12-29 · GD5c · Complex typed property drafts and preview drawers

Editor dc4269795b5b5fa48950d4c9dbf70977ab27e859 adds checked detached arrays/records, typed recursive changed-value validation and unknown-field preservation, draft Apply/Cancel for components and ScriptableObject, ordered curve/gradient editor previews and exact RGBA8/HEX. Existing Value wire format retained; Engine runtime schema unchanged. GD5b missing-UUID ResourceDialog E0308 corrected in GD5c. Preserve GD5a settled-fold, Resource Picker and all paired runtime gates. Windows qualification re-pinned; CI pending. No tag/release.

## 2026-12-29 · GD5b · Typed resource reference management

Editor 1459dd644c02db0a87225c30721d75f1f3f22879 adds exact typed resource picker, stale/missing reference repair, create typed data/material/renderer and unique supported resource copy, checked data source edit. Reference undo retains explicitly created files. GD5a folding test corrected to observe settled egui animation without weakening assertion. Runtime export schema/Engine behavior unchanged; paired Windows qualification repinned. GD4e ZIP 490 tests and paired runtime passed; old G0 Windows cancelled when newer commit pushed. GD5b CI pending. No release/tag.

## 2026-12-29 · GD5a · Inspector typed common multi-selection

Editor 4b940c5272e1b760370bfb1bb1ca844669cceaab implements query/fold, mixed state, explicit Use First and Reset Default, changed-axis vector edits, typed/visibility/stale/lock checks, atomic undoable common component batches and precise missing/Null undo. Normal custom single Inspector remains. Runtime export schema unchanged; paired Windows qualification re-pinned. GD4e Windows ZIP and 490 workspace tests passed; GD5a CI pending. No tag/release.

## 2026-12-29 · GD4e · Asset bundle planning and saved dependency reports

Editor f51b8d77b756d5bb43cc1355a013a032cca2b602 adds project versioned bundle definitions with stable folder UUID, declared acyclic dependencies, saved typed graph, missing/ambiguous/truncated refs, editor-only leakage, cross-bundle access and cycle diagnostics, transitive asset closure and JSON export. Runtime bundle packing intentionally deferred to GD15b; packet schema and existing Engine behavior unchanged. Windows paired qualification re-pinned. GD4d Windows ZIP 483 tests and G0 passed; GD4e CI pending. No tag/release.

## 2026-12-29 · GD4d · Multi-format source and subasset preview

Editor 07689255d1e7385182872fdd16ddf785917cffc6 adds cache v2 catalog and actual texture/WAV/mesh/material previews; font SFNT, glTF/GLB and native AnimationClip descriptors, safe local dependency hashes and stable source/slot IDs. No runtime conversion or packet/schema changes; paired Windows qualification repinned for regressions. GD4c Windows ZIP 478 tests, G0 and all actual paired runtime passed (52476968886/52476968919/52477047634); GD4d pending. No release/tag.

## 2026-12-29 · GD4c · Offline versioned import queue

Editor c6e5260fcb59b4549a881e42bb967e8d65ea666f adds explicit worker cache for PNG/JPEG thumbnail and renderer document artifacts. Source/settings/direct dependency SHA256 fingerprints, stable UUID, atomic record, cancellation and forced reimport; Engine runtime, existing build inputs and packet schema unchanged. Windows paired qualification re-pinned. GD4b Windows ZIP and 471 workspace tests passed; GD4c CI pending. No release/tag.

## 2026-12-29 · GD4b · FileSystem navigation and direct dependency owners

Editor 7ea9591b22af282a27499a50c891f7e569797297 adds per-user/project Favorites and stable Recent, path/name/type/UUID Search, explicit saved typed dependency audit and Locate. Engine runtime and packet schema unchanged; paired Windows qualification re-pinned to retain seven previous Game View gates, cold reopen, stable moved mesh, and Signals. GD4b CI pending. No tag/release.

## 2026-12-29 · GD4a · Stable asset UUID / metadata migration

Editor 59842d8a8f5fff356796ca95b431956ccc44e980 introduces versioned project metadata, explicit migration preserving URL-derived IDs, source/adjacent Cocos .meta move and rollback, inherited descendant ID remap, collision survivor and missing path reattach/retire with tombstones. Runtime mesh/sprite/material/renderer and native prefab/build asset maps bind stable IDs without changing Engine packets or Cocos Effect native UUID. New exact Windows gate migrates and moves Crystal mesh, cold reopens unchanged scene references, stages and renders saved layout in actual Chromium. Preserve previous seven Game View and GD3d native Signal gate. Windows ZIP/G0 and paired runtime passed (Editor 52458384210/52458384189; Engine 52458523169); actual GD3d Signal and moved mesh passed. No tag/release.

## 2026-12-29 · GD3d · Typed Button Click Signals

Editor 0f43a66214136d519845c36307ae68dad79977d3 authoring/export, hidden schema and strict native static contract. First runtime smoke hit missing GameCanvas at ScreenAdapter construction, corrected HTML fixture to include Engine-required GameDiv, Cocos3dGameContainer and GameCanvas; dispatch remains unverified until rerun. Native cc.SerializedSignalBinding carries exact resolved component reference; five typed constant adapters for Label, Sprite and Button, ordered snapshot, disabled/invalid skip, no arbitrary reflection or edit-preview invocation. Button touch and XR unclick emit once alongside existing legacy migration baseline and Node CLICK. Shared SerializedSignals.ts byte parity with Editor; Node contract tests and actual compiled Chromium prefab decode/clone/Button handler checks required on pinned Windows workflow. This is a bounded first vertical slice, not complete EV0–EV9; generic script/static/dynamic argument bindings and legacy migration remain separate. GD3c corrected ZIP 452 tests and G0 passed; six actual Game View passed, Group Center triggered host cleanup failure (52451873914). Retain all oracles; GD3d CI pending.

## 2026-12-29 · GD3c · Reusable content and inherited prefab authoring

Editor 14f8cae50a4e6359b9c01345e17eb18390729b9e adds identity Group/Ungroup, reusable scene/prefab browser, detached scene copy, canonical base/nested prefab dependency cycle checks and prospective write guards, typed prefab file/instance reference remap, inherited variant draft overrides/revert; no Engine runtime schema/packet change or live scene additive load. Keep exact Windows saved-layout oracles. GD3b ZIP 451 tests and G0 passed, six Game View cases and cold reopen passed; imported Play/Stop host Cleanup failed after frame checks, exact rerun 52448151739 requested. GD3c first Windows ZIP run caught a pre-existing duplicate node/component identity in the Enemy prefab; the corrected sample has a distinct UITransform ID and explicit drop coverage. Full-phase Windows rerun pending; next GD3d typed Serialized Events/Signals.

## 2026-12-29 · GD3b · Batch hierarchy authoring and reference remap

Paired Editor 765091a6726b8f26fcd0919f894f0bb5baaa24d5 adds detached batch Rename/Duplicate/Reparent plans, fresh forest-wide node/component identities, recursive typed same-stage reference remap, stable sibling ordering and one-step Undo/Redo. Native scene-export tests verify remapped node and component refs after duplicate/reparent. Existing Engine runtime schema and render behavior unchanged; retain all Windows saved-layout Game View oracles including GD3a hidden/locked flags. GD3a Windows ZIP 446 tests, G0 52445453713 and all paired checks 52445540649 passed, including actual hidden/locked/isolated-out meshes rendering. GD3b full-phase Windows CI pending; next GD3c groups/prefab browser/dependency/inheritance.

## 2026-12-29 · GD3a · Editor node authoring flags

Paired Editor 86bd081b0b4061e38d3be70e0b8879a09bb3b1fa keeps hide/lock/isolate and component selection filters in editor stage memory only; no Engine format, packet, runtime or draw changes. The existing exact imported saved-layout Game View qualification now sets editor-only hide, lock and isolate before Play, and requires both authored mesh colors to render, clean Stop and unchanged scene bytes. Remaining saved-layout cases retain their existing oracles. GD2d Windows ZIP 442 tests, G0 52441979754 and paired 52442041273 passed. GD3a Windows full-phase CI pending. Next GD3b hierarchy batch editing.

## 2026-12-29 · GD2d · Isolated prefab/scene authoring stage

Paired Editor 0cef900b5f98a1cde4fc9b1d000a02fc9a43d19f implements explicit isolated prefab owner/activation, protected dirty close and quit, atomic source-checked prefab save/variant preservation, and optional live read-only parked-scene reference outlines. Only the active scene can enter a build; no runtime additive scene loading, no engine packet/schema/draw changes. Pin the exact Windows Editor in saved-layout qualification. GD2c passed 438 workspace tests, ZIP, G0 (52439497691) and paired cold reopen + seven actual Windows Game View regressions (52439568645). GD2d Windows qualification pending; next GD3a hierarchy visibility/lock/isolate.

## 2026-12-29 · GD2c · Scene save safety and recovery

Editor 3a89ff23c70f0501c6d82d411e3623e946b3dff4 implements checked atomic named saves,
external revision detection, reviewed reload/Save As Copy, project-local-user
recovery snapshots. No Engine runtime or scene format change. Pin exact Editor
for cold reopen and seven actual Game View regressions. GD2b all three gates
passed, including 435 workspace tests; GD2c Windows full-phase CI pending.


## 2026-12-29 · GD2b · Complete scene tab workflow

Editor 096028f92e3350f0895be6dfb6dce0434934de37 adds scene tabs, New, direct Save All, exclusive
new file/Save As, close decisions and Reopen. Engine camera/staging and formats
unchanged. Pin exact Editor for cold reopen and all seven Windows Game View
regressions. GD2a.1 ZIP 434, G0 52435257769, paired 52435333769 all passed.
GD2b Windows-only qualification pending after implementing the entire phase.


## 2026-12-29 · GD2a.1 · Scene document ownership

Editor 3bb35a62ec10dc85d1ddd3f6239ae22dc35a70b5 adds explicit scene workspace with move-only
session document state, independent history/selection/view and close/save guards.
No Engine runtime or format changes; retain all seven Windows actual Game View
regressions plus cold reopen, pin exact Editor. GD1c.2 corrected ZIP 433 tests
passed including injected DPI; G0/paired checks continue independently.
GD2a.1 qualification pending.


GD1c.2 test-only follow-up Editor 054b378e2a9862c4c87b2f55fb77367b5e745505: headless DPI
harness acknowledges font texture deltas, matching all other egui fixtures.
Initial ZIP job failed in epaint on unhandled TexturesDelta; exact new
Windows workflow pin, all assertions retained. No Engine runtime change.


## 2026-12-29 · GD1c.2 · Relative DPI and keyboard navigation

Editor 9a858e8a03117f803ba8017f86d46a7a10c2f92b: user UI scaling preference, responsive palette and
existing dock tab keyboard navigation. No Engine runtime, camera or scene
format changes; retain all seven Windows Game View regressions plus cold reopen.
GD1c.1 exact run 52339002850 passed all cases, ZIP/G0 also passed.
GD1b exact retry cold reopen passed; Edge Gap pilot host exited after correct gap
pixels, latest GD1c.1 passed. GD1c.2 qualification pending.


## 2026-12-28 · GD1c.1 · Workspace presets and Scene Focus

Editor 1266ec856ef4adb7980fc770a2e43b1958250c4c: named dock presets and temporary Scene Focus,
custom layout backup in user settings; no runtime, scene format or gameplay changes.
Pin existing seven Windows Game View cases and separate cold-reopen gate.
GD1b ZIP/G0 and seven Game View cases passed; cold-reopen create-target
command deadline (8s) in run 52334437012; exact Windows job retry requested.
No timeout relaxation. GD1c.1 qualification pending.


## 2026-12-28 · GD1b · Creation palette and recent assets

Editor d108949fede4d81fa8e89ff3a4f469a292dd1729; no Engine runtime changes.
Retain seven actual Windows scene replay cases; GD1a passed all three
Windows gates including [paired run 52330205127](https://github.com/PhuNope/cc-engine-custom/actions/runs/52330205127).
GD1b qualification pending. GD1c next.

## 2026-12-28 · GD1a · Editor-only action/resource finder

Editor 5de8691796a5820ee1ade597e69b3cddffad0373 implements Command Palette / Quick
Open. Engine unchanged except documentation and paired Windows qualification
pin, retain all seven actual scene replay cases. CRP2av verified in
[actual Game View run 52327992519](https://github.com/PhuNope/cc-engine-custom/actions/runs/52327992519),
including actual union midpoint Y=1 and Stop/Join; Editor G0 and ZIP passed.
GD1a paired qualification pending. No runtime or platform changes.

## 2026-12-28 · GD0 / CRP2av · Group center qualification

Editor 34ebbbbe7fbb0ff47eb72d42b2e7c16f12c12b78 adds native Group Center X/Y.
Independent Windows saved-layout step selects two unequal visible
meshes, uses absolute union midpoint Y=1 (delta 1.84), confirms Undo/Redo,
saved disk scene and cold reopen, verifies both silhouettes' extrema
and aggregate midpoint against measured Camera projection on initial
and live frames, keeps culled owner unchanged and verifies Stop/Join.
No runtime transport or game rendering changes. Dispatch tests passed;
actual Windows qualification pending. GD1a next in Editor roadmap.

## 2026-12-28 · Godot-inspired roadmap and CRP2au qualification confirmed

[Editor GD roadmap](https://github.com/PhuNope/cocos-editor-rust/blob/main/docs/GODOT_EDITOR_ROADMAP.md)
is planning only. Preserve TypeScript V2 and current platform contracts;
introduce paired runtime capability contracts only when each GD task needs
them. CRP2au Engine 00e86e17aca5bfb6a777d8f9196acd25fa2fa13e:
[actual Windows qualification](https://github.com/PhuNope/cc-engine-custom/actions/runs/52312126058)
passed all six saved-layout cases, including prior Bounds Y (298/298px),
Edge Gap X (37px vs 36.38px), Distribute Edges X (63/62px vs 61.93px),
initial and live frames and Stop/Join. Corrected render/crop coordinate
basis 764x485 vs 756x477 without relaxing tolerance. Older pending
notes below are historical. No runtime code changed in this plan update.

## 2026-12-28 · CRP2au · Camera projection replay qualification

CRP2at run 51775963999 initial CDP frame palette gap 37px vs PNG-based
35.8px estimate, absolute offset 3.08px, foreign bottom strip; Distribute
skipped. Pair Editor f3ecbf5e18f942c68e096b51f253d2af48d243d3. Measure camera worldToScreen
basis and CSS crop/backing/window/DPR; CDP stable before/after and live
readback same render tick. Fixture-only sidecar preceding each frame
slot and consumed before ACK; no production frame wire change. Retain
three decoded fixture frames and metrics in failure-only upload,
independently dispatch visual cases after host setup without masking
failure; preserve input/Stop. Bounds Y palette and unequal outer X
scale Distribute fixture. Windows actual results pending.

## 2026-12-25 · CRP2at · Mesh silhouette and distribution qualification

CRP2as run 51764214293: original, Align, Gap, Bounds passed; Edge Gap
reported 0px using all non-clear pixels. Editor 050eb3e6c917b67742ff91610df0b4e8c34d6cf8 uses distinct
authored triangle/material colors and absolute projected edge checks,
logs non-clear split diagnostics, adds native Distribute Edges X/Y with
fixed aggregate bounds and a three-visible-owner saved test. Add exact
Windows dispatch; no Engine runtime changes. CI pending.

## 2026-12-25 · CRP2as · Native edge gap qualification

CRP2ar Windows actual saved layout/AlignY/GapY/BoundsY all passed (run
51760513852). CRP2as pairs Editor cc857936093a58e2c679b2680c780e890a3af077 for native real indexed
mesh Edge Gap X/Y, group anchor Start/Center/End; no Engine runtime
change. Adds exact Windows ignored-test dispatch and actual cold-reopened
silhouette gap 1.5 world units at End anchor; retain all older cases.
CI pending.

## 2026-12-25 · CRP2ar · Mesh bounds qualification

CRP2aq Windows G0/ZIP (409 workspace tests), original saved layout,
native Align Y and Gap Y 1.5 End all passed (run 51757091150). CRP2ar
Editor reuses Camera V2 indexed mesh validation for XY bounds alignment,
checks exact geometry before Apply, and adds a real saved Bounds Y Start
silhouette edge pixel/Play/Stop test. Add only its exact ignored test
name to strict Windows dispatch and keep previous cases. No Engine
runtime behavior/schema changes; Windows CI pending.

## 2026-12-25 · CRP2aq · Pivot gap and test dispatch

CRP2ap native Windows ZIP/G0 passed 406 workspace tests; original saved
layout actual Camera V2 passed, but new Align Y step never ran because
the exact runner allowlist lacked the test name (run 51753348024).
Add only native selection Align Y and Gap Y exact ignored names; static
workflow dispatch check red on old config, green with negative controls.
Paired Editor implements native pivot Gap X/Y and Start/Center/End.
Run original, native Align Y, and Gap Y 1.5 End saved scene actual Windows
Game View and clean Stop tests. No Engine runtime changes or release.

## 2026-12-25 · CRP2ap · Native selection layout

CRP2ao G0, portable Windows EXE startup/ZIP and paired Camera V2 passed
(runs 51745379729, 51745379716, 51745479496). Editor adds pivot alignment
and distribution for selected direct static mesh owners, read-only ghost,
Frame Layout and one undoable command. Pair the exact Editor revision and
run the additional real Windows saved Align Y cold-reopen Game View pixel
and Play/Stop test alongside the unchanged original layout acceptance.
No Engine runtime change, other Editor host qualification or release.

## 2026-12-25 · CRP2ao · Direct scene startup

CRP2an Editor G0 and native Windows ZIP passed with 399 workspace tests;
paired Windows saved-layout Play/Stop passed run 51720979570. CRP2ao adds
Editor-local --scene and packaged Shared Mesh launcher. Pin the new Editor
for the actual cold reopen/Play/Stop test through the startup route.
No runtime or rendering changes, no other Editor host qualification.
Await new Windows CI.

## 2026-12-25 · CRP2an · Windows Job qualification

CRP2am passed the exact Windows cold reopen, managed frame and EditorApp
Play/Stop gates (run 51711522341). Editor Windows ZIP/G0 were blocked
by a count-based host-death test. The paired Editor now waits for a
specific ready descendant, confirms its Job membership and verifies
it survives direct host exit and terminates during explicit Job cleanup.
Pin the new Editor commit for Windows saved-layout CI. No Engine runtime
change or Linux Editor qualification. Await actual Windows artifact.

## 2026-12-25 · CRP2am · Windows Editor host only

The owner postponed other Editor host platforms until Windows completion.
The independent saved layout qualification now runs only on Windows
2025 against the fixed exact Editor commit. Prior Windows detached game
and cold reopen passed; the new Editor test now supplies mouse/W and
focus-loss release required by the existing input CI host before Stop.
Await the new Windows result. No Engine game target or production
runtime changes; the older Linux wheel issue is outside active Editor work.

## 2026-12-25 · CRP2al · Authored layout Save / cold reopen / Camera qualification

The disk-backed fixture verifies Preview/Cancel and Apply/Undo/Redo leave
the scene file unchanged, Save Scene writes it, and a new Editor context
loads the same complete graph and UUIDs. The staged packet preserves the
three mesh owners and shared resources; the added detached Chromium
qualification checks the original game entry, saved XY/culling, Director
frames and pause/exit. The separate EditorApp Play/Stop test is gated on
real Linux cgroup or Windows Job. No production scene format or Engine
runtime change; the old interactive wheel failure remains independent.

## 2026-12-24 · CRP2ak · Native layout export

File → Export Viewer Layout opens an independent panel. Application reuses
the v1 layout schema and owner validation to export current authored positions,
never a pending import ghost. The bounded adapter creates only a new .json
file; existing scene, history and selection remain unchanged. The viewer
requires matching identity and fixed Z, as before. Engine changes are docs only.

## 2026-12-24 · CRP2aj · Scene View layout preview

The pending native LayoutImportPlan lives in EditorContext for the import
panel and read-only Scene View XY overlay. Frame Preview fits both sets
of positions; it never changes selection or authoring state. Clear on
Cancel, Apply, re-input or closing the panel. Invalidate on graph/history
changes and conflicting editor sessions. Engine changes are docs only;
no 3D ghost mesh or runtime qualification claimed.

## 2026-12-24 · CRP2ai · Native layout file input

The existing Editor layout panel accepts a Windows JSON chooser, a typed
absolute path or a focused drop target. Infrastructure reads at most 1 MiB
plus one sentinel byte and validates extension, regular file and UTF-8.
File loading uses the same LayoutImportPlan, never writes a project file,
and does not execute a scene command until Apply. Failed replacement
invalidates an older preview. The Engine change is documentation only.
Actual Windows dialog interaction is not qualified by Linux tests.

## 2026-12-24 · CRP2ah · Native Editor layout import

The Engine viewer continues exporting the same JSON v1. In the Editor open
runtime-shared-mesh.scene at its saved URL. File → Import Viewer Layout...
opens a paste/preview panel. Apply creates one Batch of SetNodeField
positions, preserving native undo/redo, selection, unrelated objects and
resources. Save is explicit. Reject stale previews, invalid data and
unsupported owner hierarchies, and never match by name alone.
The staged shared sample now exports the canonical scene URL instead of
the test's placeholder main.scene; this ensures the runtime UUID and the
authoring URL match. Prior CRP2ag exports retain their old namespace.
Local tests: 318 library passed / 69 ignored; 18 editor-flow and 9 scene-export passed;
19 WebGL2 presets and real browser-exported JSON cross into native history.
No Windows or hosted CI qualification yet.

## 2026-12-24 · CRP2ag · Import committed positions

Import v1 in the Engine WebGL2 viewer with Nhập JSON. Validate scene and
owner identity, completeness, numeric finite positions and fixed Z before
recording exactly one movement-history entry. Preserve redo on invalid/no-op
input. Compare exports before/after Undo and Redo, including culled owners.
The paired test adds a separate bounded browser import check before the
existing interactive wheel suite. Local verification used the CRP2af
packaged Engine runtime; no native scene changes or new Rust build claimed.

## 2026-12-24 · CRP2af · Export committed positions

Run [actual_shared_frustum_reentry](SHARED_FRUSTUM.md) with a new
COCOS_FRUSTUM_DEMO_DIR. Expect 19 presets and 213 interactive observations.
The 11 new observations in check-layout-export.mjs cover culling, numeric
edits, undo, redo, live drag, release, reset and spacing preview vs apply.
The check intercepts the download link and reads its Blob in Chromium.
For a disk check, serve the exported directory and use Xuất JSON.

The Engine viewer reads moves.committed at click time. The drag preview
can already have changed the renderer transforms, so never sample those
for export. Keep the shared scene root at identity for world coordinates.
No Rust scene, native history, build receipt or Dashboard changes.

Proposed CRP2ag should validate the complete v1 file against the current
scene and owner UUIDs, then apply one edit through the existing history.
Reject invalid input without losing the current layout or redo branch.


## 2026-12-24 · CRP2ae · Preview framing preference

Run [actual_shared_frustum_reentry](SHARED_FRUSTUM.md) with a fresh
COCOS_FRUSTUM_DEMO_DIR. Expect 19 presets and 202 interactive observations,
including 12 from checkFramePreference in check-numeric-move.mjs.

In Di chuyển → Khoảng cách, turn off Tự căn and enter 24. The switch
cancels pending automatic fits. The draft, return view and redo stack
survive. Căn cả hai and F still frame both layouts. In manual mode
resizing keeps the camera center and horizontal extent. Re-enable the
switch to evaluate the current draft after 200 ms.

focus-selection.mjs owns the timer and binds the preference to the
switch. A new session defaults to on. Check reload at the same origin
in the same tab and a separate browser context with storage blocked.
Khôi phục resets the layout and keeps the preference. The Rust scene,
native history and managed build receipt stay unchanged.

Proposed CRP2af adds a JSON download of committed viewer positions.
Read the committed layout outside active drag previews. Exclude the
spacing proposal, camera preference and history from the file.

## 2026-12-24 · CRP2ad · Frame both layouts

Run [actual_shared_frustum_reentry](SHARED_FRUSTUM.md) with a fresh
COCOS_FRUSTUM_DEMO_DIR. Expect 19 presets and 190 interactive observations,
including 16 from checkPreviewFrame in check-numeric-move.mjs.

In the Engine viewer, try a custom X gap of 24 with Neo trái. The camera
fits the union of the committed and draft world bounds after 200 ms of
idle input if either would be clipped. The explicit Căn cả hai command
frames immediately. createPreviewFrame in focus-selection.mjs owns the
timer and one return view. Cancel restores the view unless manual navigation
interrupted framing. Confirming an edit keeps the view and uses applyEdit.
Check both DPRs, resize, culled owners, cancellation with redo and gap 10000.
At subpixel scales, use the projected outlines and submission checks.
The native scene and history remain unchanged.

Proposed CRP2ae adds a viewer-session auto-frame preference. Disabling
it should cancel pending requests while preserving the current draft.
Keep Căn cả hai available for manual framing.

## 2026-12-24 · CRP2ac · Preview custom spacing

Run [actual_shared_frustum_reentry](SHARED_FRUSTUM.md) with a fresh
COCOS_FRUSTUM_DEMO_DIR. Expect 19 presets and 174 interactive observations.
checkGapPreview in check-numeric-move.mjs adds eight observations plus
DOM checks between draws. The exported viewer requires gap-preview.mjs.

Select two or more owners, enable Move, choose Khoảng cách and enter
3,5. The mint outlines show the proposed world positions. A gold guide
marks the original anchor. Changing the gap, anchor or axis recomputes
from the committed layout. Escape or Hủy clears the draft. Only Apply
or Enter can commit the typed gap. Check that redo survives cancellation.

Proposed CRP2ad adds framing for wide drafts. Feed the union of current
and proposed world bounds into focusView, including offscreen owners.
Keep the committed selection, movement history and draft unchanged.

## 2026-12-24 · CRP2ab · Custom spacing

Run [actual_shared_frustum_reentry](SHARED_FRUSTUM.md) with a fresh
COCOS_FRUSTUM_DEMO_DIR. Expect 19 presets and 166 interactive observations,
including 12 from checkCustomGap in check-numeric-move.mjs at DPR 2.

Select two or more owners and enable Move. Choose Khoảng cách, an axis
and an anchor. numeric-move.mjs validates the gap and tracks the axis lock.
distributeSelection in move-selection.mjs uses the original world bounds
and ordered sizes for both automatic and explicit spacing. Automatic
distribution still needs three owners and keeps both outside edges fixed.
Explicit spacing resizes the span around one fixed anchor. applySpacing
sends one changed layout to applyEdit. Changes stay in the WebGL2 viewer.

Proposed CRP2ac previews the computed layout and anchor while editing.
Reuse distributeSelection without calling applyEdit until confirmation.
Clear the preview on Escape, selection change or reset.

## 2026-12-23 · CRP2aa · Distribute objects

Run [actual_shared_frustum_reentry](SHARED_FRUSTUM.md) with a fresh
COCOS_FRUSTUM_DEMO_DIR. Expect 19 presets and 154 interactive observations,
including 12 from check-distribution.mjs at DPR 2.

In the Engine viewer, enable Move and select at least three owners.
distributeSelection in move-selection.mjs sorts world bounds by center
and breaks ties by renderer index. It fits the run between the outer
edges of the original union. A negative gap reports insufficient room.
Repeated or rejected commands return the same layout and preserve redo.
Only changed layouts enter applyEdit. The Rust scene is untouched.

Proposed CRP2ab lets users specify the gap and choose an anchor. Reuse
the sorted bounds and history path. Keep both outer edges fixed when
using the current automatic spacing commands.

## 2026-12-23 · CRP2z · Align objects

Run [actual_shared_frustum_reentry](SHARED_FRUSTUM.md) with the paired
checkouts and a fresh COCOS_FRUSTUM_DEMO_DIR. Expect 19 presets and 142
interactive observations including 17 from check-alignment.mjs at DPR 2.

Select two or more owners and enable Move. The six buttons align edges
and centers on the unlocked axes. alignSelection uses the same pre-edit
layout for the group and each owner's bounds. It includes culled owners,
preserves Z and bypasses grid rounding. A repeated alignment keeps the
layout reference and leaves history intact. Changes are viewer-local.

Proposed CRP2aa adds equal gaps for three or more selected owners. Reuse
the bounds resolver and applyEdit, preserve the outer edges and handle
ties deterministically.

## 2026-12-23 · CRP2y · Group center

Run [actual_shared_frustum_reentry](SHARED_FRUSTUM.md) with the paired
checkouts and a fresh COCOS_FRUSTUM_DEMO_DIR. Expect 19 presets and 125
interactive observations, including 11 group center checks at DPR 2.

In the Engine viewer, select Left and Center. Their bounds center starts
near X = -2.996. Dịch is still the default. In Tâm, apply absolute XY to
the combined bounds. The world readout, SVG marker and F share one bounds
resolver. Use the requested layout for edits and the displayed layout for
projection. Capture the scaled geometry after the first draw. This fixture
only translates owners. Recompute extents if scale or rotation ever changes.

Proposed CRP2z aligns selected owners by edges or centers on one axis.
Compute all targets from one snapshot and reuse the movement history.

## 2026-12-23 · CRP2x · World position

Run [actual_shared_frustum_reentry](SHARED_FRUSTUM.md) with the paired
checkouts and a fresh COCOS_FRUSTUM_DEMO_DIR. Expect 19 presets and 114
interactive observations, including 11 world position checks at DPR 2.

The Engine viewer shows world XYZ for one selected owner. Vị trí sets
absolute XY. Blank axes retain their full precision. The owners in this
fixture are direct scene children. positionSelection writes coordinates
to a new layout directly to avoid cancellation when moving from a large
coordinate to a small fractional target. The original offset entry stays
available and remains the default. Group selection resets to offsets.

Proposed CRP2y targets the combined bounds center for a group. Include
culled owners, preserve spacing and depth, and commit one shared delta.

## 2026-12-23 · CRP2w · Numeric XY offsets

Run [actual_shared_frustum_reentry](SHARED_FRUSTUM.md) with the paired
checkouts and a fresh COCOS_FRUSTUM_DEMO_DIR. Expect 19 presets and 103
interactive observations, including 9 from check-numeric-move.mjs at DPR 2.

The WebGL2 viewer loads numeric-move.mjs for decimal validation and form
events. offsetSelection applies one world-space displacement with axis
constraints and no grid rounding. applyEdit shares history and rendering
with key nudges. Keep both coordinates atomic and clear pending values
when selection changes. This feature does not write scene data.

Proposed CRP2x shows world coordinates and accepts absolute XY for one
owner. Compute the offset from the latest requested layout before commit.
Keep relative entry available for groups.

## 2026-12-23 · CRP2v · Undo and redo movement

Run [actual_shared_frustum_reentry](SHARED_FRUSTUM.md) with the paired
checkouts and a fresh COCOS_FRUSTUM_DEMO_DIR. Expect 19 presets and 94
interactive observations, including 16 from check-history.mjs at DPR 2.

The Engine viewer retains 100 committed movement steps. A pointer release
records the final layout after the last translation sample. Interrupted or
unchanged drags preserve redo. Repeated arrows replace the latest snapshot
until release. Replay keeps the current camera and selection. Ship
move-history.mjs in both the served page and the standalone demo.

Proposed CRP2w adds numeric XY offsets. Reuse the selection and shared
translation operation. Reject invalid input before adding a history step.

## 2026-12-23 · CRP2u · Keyboard nudging

Run [actual_shared_frustum_reentry](SHARED_FRUSTUM.md) with the paired
checkouts and a fresh COCOS_FRUSTUM_DEMO_DIR. Expect 19 presets and 78
interactive observations, including 11 in check-nudge.mjs at DPR 2.

In Move, arrows translate all selected owners by one grid step or 0.25
world units with the grid off. Use the latest requested layout, even
while a frame is pending. A focused selector or an active pointer gesture
owns its input. F still fits selected owners after they leave the viewport.
These edits live in the WebGL2 viewer for the current session only.

Proposed CRP2v adds viewer undo and redo. Treat one held key as a single
edit and record drags on commit. Ignore cancelled drags and blocked axes.


## 2026-12-23 · CRP2t · Move along X or Y

Run [actual_shared_frustum_reentry](SHARED_FRUSTUM.md) with a fresh
COCOS_FRUSTUM_DEMO_DIR. Expect 19 presets and 67 interactive observations,
including 7 axis observations at DPR 2. Keep check-axis.mjs in the harness.

In Move, XY is the default. Choose X or Y before dragging. Constrain the
shared displacement before snapping, then feed the same result to the SVG.
Escape restores the previous layout and focus while retaining the axis.
Reset and mode switches restore XY. The game canvas consumes keyboard input,
so a primary press returns focus to the viewer panel. Preserve native select
keyboard behavior. No native Editor or serialized scene changes.

Proposed CRP2u adds arrow-key nudging in Move. Reuse the shared displacement
rules, ignore input during a pointer gesture and respect focused controls.

## 2026-12-23 · CRP2s · Relative grid snapping

Run [actual_shared_frustum_reentry](SHARED_FRUSTUM.md) with the paired
Engine and a new COCOS_FRUSTUM_DEMO_DIR. Expect 19 presets and 60
interactive observations, including 7 for snap. Ship snap-guide.mjs
with the developer viewer. Keep check-snap.mjs in the Chromium harness.

The Move tool captures the step and camera scale at pointer down. Round
the XY displacement once, with ties away from zero, then translate every
selected owner by that displacement. Suppress redundant redraws within
one cell. The SVG guide uses CSS pixels. Escape restores the layout and
keeps the step. Reset and mode switches disable snapping. Changes stay
in the viewer and leave native Editor commands and scene files untouched.

Proposed CRP2t adds an optional axis constraint to the shared delta.
Test X and Y with snapping off and on, plus focus and rollback.

## 2026-12-22 · CRP2r · Move selected objects

Run [actual_shared_frustum_reentry](SHARED_FRUSTUM.md) with the paired
Engine and a fresh COCOS_FRUSTUM_DEMO_DIR. Expect 19 presets and 53
interactive observations including 11 for Move. Export move-selection.mjs
with the viewer. Keep check-move.mjs in the Chromium harness.

In Pan và Zoom, select owners, toggle Di chuyển and drag a selected
crystal. One press-time layout and CSS scale drive all selected owners.
Each render consumes one layout snapshot. Preserve the saved focus bounds
when cancelling a move because model bounds update at render time.
Khôi phục or switching modes restores authored transforms. Changes stay in
the WebGL2 developer viewer. Native Rust Editor and scene files are unchanged.

Proposed CRP2s adds optional grid snapping to the shared XY displacement.
Keep free movement as default and test negative motion, zoom and rollback.

## 2026-12-22 · CRP2q · Rectangle selection

Run [actual_shared_frustum_reentry](SHARED_FRUSTUM.md) with the paired
checkouts. COCOS_FRUSTUM_DEMO_DIR must point to a new path for export.
Expect 19 presets, 42 interactive observations, 17 click checks and
7 rectangle gestures. Include marquee.mjs in the viewer. The Chromium
driver check-marquee.mjs stays in the test harness.

Shift-drag previews a replacement group. Release commits it. Escape,
wheel, resize or pointer interruption discard the preview. picking.mjs
caches the submitted convex outlines for the displayed Camera. Rebuild
them whenever the projection or transforms change. Game input and
native Editor selection are unchanged.

Proposed CRP2r adds a separate move tool for selected owners. Preserve
plain drag navigation and keep the stationary-transform checks for
existing camera modes.

## 2026-12-22 · CRP2p · Multi-selection

Run [actual_shared_frustum_reentry](SHARED_FRUSTUM.md) with the paired
checkouts. Set COCOS_FRUSTUM_DEMO_DIR to a new path to export the viewer.
The local Chromium WebGL2 run passed 19 presets and 36 interactive
observations, including 14 framing observations. The harness also
verified 17 clicks. Selection lives in the developer page's picking.mjs.
Keep one entry per MeshRenderer even when assets are shared. Merge into a
copy of worldBounds so framing never changes culling. Native Editor
commands and game input are unchanged.

Next, CRP2q should allow rectangle selection while preserving drag-to-pan
and checking the result after pan, zoom and high-DPI resize.

## 2026-12-22 · CRP2o · Frame selection

Run [actual_shared_frustum_reentry](SHARED_FRUSTUM.md) with the paired
Engine. COCOS_FRUSTUM_DEMO_DIR exports the viewer including
focus-selection.mjs. Keep check-focus.mjs in the test harness. Expect
19 preset and 29 interactive observations. F and Căn giữa use current
world bounds, including offscreen selections. Reset clears selection.
Next extend picking with Shift-click and frame the union of the selected
bounds in CRP2p. The Rust Scene panel and runtime packet are unchanged.

## 2026-12-22 · CRP2n · Picking in Pan và Zoom

Run [actual_shared_frustum_reentry](SHARED_FRUSTUM.md) with the paired
Engine. COCOS_FRUSTUM_DEMO_DIR includes picking.mjs and the SVG overlay.
Expect 19 preset and 22 interactive frames, including eight click checks.
Keep selection keyed by renderer. The two blue owners share a Mesh and
Material. The Rust stage and game input are unchanged. Next add framing
for the selected owner via F and a button in CRP2o.

## 2026-12-22 · CRP2m · Zoom at the pointer

Run [actual_shared_frustum_reentry](SHARED_FRUSTUM.md) with the paired
Engine and set COCOS_FRUSTUM_DEMO_DIR for export. The viewer checks
19 presets plus 19 interactive observations. Off-center wheel input now
translates the orthographic Camera using the bounded extent and canvas
CSS rectangle. Keep the high-DPI test in check-wheel.mjs. The Rust stage
and game input remain unchanged. Next verify picking after pan and zoom,
including drag suppression and empty-space clicks in CRP2n.

## 2026-12-22 · CRP2l · Drag and wheel

Run [actual_shared_frustum_reentry](SHARED_FRUSTUM.md) with the paired
Engine. COCOS_FRUSTUM_DEMO_DIR exports the viewer with drag-pan.mjs.
Keep check-wheel.mjs test-only. Expect 19 preset and 13 interactive
observations. Pan và Zoom accepts primary drag and wheel together.
Camera translation persists on wheel input. Presets recenter the view.
The Rust game stage is unchanged. CRP2m should anchor zoom to the
cursor and extend the off-center pixel checks.

## 2026-12-22 · CRP2k · Wheel zoom

Run [actual_shared_frustum_reentry](SHARED_FRUSTUM.md) with the paired
Engine. COCOS_FRUSTUM_DEMO_DIR exports the interactive viewer. The
19 preset frames are followed by an independent Chromium wheel and
resize check. Keep wheel-zoom.mjs in the viewer export and check-wheel.mjs
in the test harness. The Rust game stage remains unchanged.
Next combine drag panning with wheel zoom and cover pointer cancellation
and reset in CRP2l.

## 2026-12-22 · CRP2j · Orthographic zoom

Run [actual_shared_frustum_reentry](SHARED_FRUSTUM.md) with the paired
Engine. COCOS_FRUSTUM_DEMO_DIR exports the viewer. Its 19 frames cover
five zoom presets, seven Camera positions and seven object configurations.
Zoom checks stationary world matrices, measured pixel width and draw
counts 3, 3, 3, 1, 3. Keep readback in the developer page. The Rust
stage and game packet remain unchanged. Next add bounded wheel input
and check resize and reset in CRP2k.

## 2026-12-22 · CRP2i · Orthographic Camera movement

Reuse [actual_shared_frustum_reentry](SHARED_FRUSTUM.md) and
COCOS_FRUSTUM_DEMO_DIR. The Engine viewer defaults to Camera movement
with draw counts 3, 3, 2, 1, 0, 1, 3. The paired check runs all 14 poses
in one session, including the previous moving-object sequence. Keep
viewport probes independent of Camera projection helpers. The Rust stage
and runtime packet are unchanged. Next isolate orthoHeight changes
with fixed Camera and renderer transforms in CRP2j.

## 2026-12-22 · CRP2h · Shared Mesh frustum

Run [actual_shared_frustum_reentry](SHARED_FRUSTUM.md) with the matching
Editor and Engine. The original shared scene stays intact. The developer
viewer checks seven frames with 3, 3, 2, 2, 2, 0, 3 draws and stable
per-owner WebGL buffer handles. Use COCOS_FRUSTUM_DEMO_DIR for export.
Recheck actual_shared_mesh_lifetime and actual_opaque_depth_order when
changing shared-boot.mjs or the viewer helpers. CRP2i should move the
Camera while keeping all three owners stationary.

## 2026-12-22 · CRP2g · Opaque depth and draw order

Use the updated Editor and Engine together. Open runtime-opaque-depth.scene
in the Editor sample project. See [Opaque depth](OPAQUE_DEPTH.md) for the
paired command and optional WebGL2 demo. The existing meshV2 packet and
runtime remain unchanged. Only the developer page changes priorities and
positions and records actual draws. The near crystal wins in all four cases.
Changing LESS to ALWAYS in a disposable Effect copy exposes the far crystal
and triggers the expected mismatch.

Engine CI pins Editor af05804563d9a2aa4023210a36b5b723ccfb25a4
and runs the new paired test after the shared mesh lifetime check.

Rust workspace 377 passed, 75 ignored. Ran actual_opaque_depth_order and
actual_shared_mesh_lifetime separately, both passed on Linux with Node
22.16.0 and Chromium 131 SwiftShader. Managed Node tests excluding *.actual
passed 107 with one cgroup skip. Desktop UI and hardware GPU remain untested.
Suggested CRP2h check: move one owner outside the Camera frustum and back,
then verify visibility, draw counts and the original shared mesh identity.

## 2026-12-21 · CRP2f · Shared static meshes

Update both checkouts and rebuild staged assets. Open the Editor sample
runtime-shared-mesh.scene. The single-owner packet stays meshV1. For
two to 64 owners use the meshV2 tables under the updated [Camera contract](contracts/managed-game-camera-profile-v1.md).
Tint is a Material uniform. A scene shares one geometry per mesh UUID and
one surface per Material UUID. Owner destruction releases both independently.
There is no draw-call batching in this slice.

See [shared mesh check](SHARED_MESH.md) for the paired test and demo.
The previous mixed scene passed all four controls. Editor 4a5d5ab is pinned in CI.
Paired actual_shared_mesh_lifetime passed separately on Chromium 145 SwiftShader.
Rust workspace 376 passed, 74 ignored. Node managed suite 110 passed,
one cgroup skip. Hardware GPU and desktop UI checks remain pending.
Next test overlapping geometry with reversed draw order for CRP2g.

## 2026-12-21 · CRP2e · Mixed Camera verification

Open sample-project/assets/scenes/runtime-mixed-opaque.scene. One crystal,
three Sprites and two Render Objects use the existing snapshot contract.
The Rust test actual_mixed_camera_pixels sends verified files and both
digests to Engine scripts/managed-game/qualify-mixed.mjs. Only the original
uses the Rust receipt. Three disposable variants independently check
reversed events, disabled stencil and disabled overrides.
See [mixed scene instructions](MIXED_CAMERA.md) for preview export.

Rust workspace 375 passed and 73 ignored, including the paired mixed test
which passed separately. Engine managed suite 107 passed and one cgroup
skip. Chromium SwiftShader passed four configurations with two captures
each. Desktop and hardware GPU remain unverified. No runtime API changes.
Next focus on multiple mesh owners and resource ownership.

## 2026-12-21 · CRP2d · Scene MeshRenderer

Update both repositories. Open sample-project/assets/scenes/runtime-mesh.scene
in Rust Editor. The scene references crystal.mesh and crystal.mtl under
assets. The private worker checks their indexed identities, reads plain
files and seals the typed payload into the scene receipt. No additional
CLI option. Engine binds the renderer on the existing owner before activation.
See [Camera contract](contracts/managed-game-camera-profile-v1.md) for the
file schema. The sample uses 17 triangles and tint [255,128,255].

Rust workspace 374 passed, 72 ignored. The ignored actual_managed_mesh_host
test passed separately on the exported sample. Managed Node 107 passed, delegated
cgroup skipped. The compiled Chromium test verifies center and background
pixels for initial and streamed captures. Web compilation still reports
missing Emscripten types. Native GPU and desktop UI acceptance are pending.
Next verify an authored mixed scene for CRP2e before expanding mesh limits.

## 2026-12-21 · CRP2c · Opaque events for world Sprite overrides

Update both repos and rebuild staged data. Use Before Opaque (2) and
After Opaque (3) in Camera or Renderer Asset. IDs 0 and 1 retain their
meaning. The normal game still accepts Sprite descriptors only for these
redraws. The overlap test adds two real depth-writing MeshRenderers at
runtime in a separate diagnostic page. See Engine docs/MANAGED_CRP_PLAY.md.
The next step is bounded scene MeshRenderer staging and asset binding.
Keep Skybox and Post Process disabled pending independent pixel tests.

Rust workspace passed 373 tests (71 ignored), paired Material staging
passed separately, managed Engine tests passed 106 with one cgroup skip.
Paired Editor 77b6674 passed staging. Chromium 145 SwiftShader verified
normal and reversed overlaps plus the CRP2b Material and stencil stack. Desktop and hardware GPU
checks remain outstanding. Web compilation reports missing native
Emscripten declarations (TS2688).

## 2026-12-21 · CRP2b · Managed Sprite queues

Use matching Editor and Engine main with the updated camera-sprites-v1
contract. Camera V2 keeps the same serialized IDs and Sprite-local order.
The Engine executes each group in the Builtin WebGL2 forward pass.
The Inspector and runtime diagnostics keep global events unavailable.
No migration or Dashboard change. See Engine docs/MANAGED_CRP_PLAY.md
for the compiled stack test and CRP2c gate. Rebuild staged assets before
testing. Editor desktop and hardware GPU acceptance remain separate.
Paired Editor e723640 passed the Material staging test. Managed Node suite
passed 105 tests with the delegated cgroup check skipped. All five compiled
boot tests passed, including the initial and streamed pixel checks. Use Chromium
145 with SwiftShader for local reproduction. The native Emscripten type
files are absent from this checkout (TS2688 during Web compilation).

## 2026-12-20 · RO3g / CRP2a · Builtin Camera in managed Play

Read [the managed integration and reproduction steps](MANAGED_CRP_PLAY.md).
Refresh the Engine root npm install for the pinned yaml dependency. The
Camera, Sprite and Sprite stack profiles now require WebGL2. Component-free
staging is unchanged. Rust config, CLI arguments and contracts are unchanged.

- stage.mjs selects the features and calls crp-builtin/managed-package.mjs.
  builtin-runtime.mjs shares subsystem registration with the isolated probe.
  game-entry.mjs starts an empty Camera stack after scene activation.
  camera-pipeline.mjs owns replacement and cleanup. boot-oracle.mjs checks
  the actual builder, driver and requests and clears bindings before pause.
- boot.actual.test.mjs runs the managed check under the existing Engine CI
  job. The ordinary inventory lives under game/. The separate check page
  loads the unchanged game entry and attaches two test Effects and a second
  Camera at runtime. Use node serve-managed.mjs in the staged check directory.
- Local Node 22.16.0, Chromium and SwiftShader passed the five ownership
  samples, invalid edit rollback, two capture/stop cycles, stale Effect and
  layout rejection, nested generic Camera and Sprite boot. CRP1d still passed.
  Regression suite passed 260 with one delegated cgroup and two native Vulkan
  checks skipped. Chromium DOM dumps for three Sprite tests used Playwright.
  Seven pre-existing Emscripten type warnings remain. Rust toolchain was
  unavailable locally. Check the new commit's Linux and Windows jobs.

Next CRP2b must translate supported authored Render Objects into CRP commands.
The raw Sprite renderer still uses EVENT_AFTER_RENDER. Leave Camera V2 opaque
choices disabled until authored ordering works. The check page's second
Camera does not change the single-Camera admission rule.


## 2026-12-20 · RO3g / CRP1d · Before and After Opaque

[Build, run and inspect the pixel table](MANAGED_CRP_BUILTIN_PROBE.md).
Use Node 22 with both npm installs and build:debug-infos. Stage into a clean
directory. Schema 4 includes the marker Effect and the two pass indices.
The existing managed-game-stage workflow runs package.test.mjs and qualify.mjs.

- The Engine's builtin-pipeline.ts exports addBuiltinOpaquePass. It snapshots
  registrations per renderer Camera and invokes callbacks on either side of
  the combined OPAQUE | MASK queue in the main forward pass. Unregister before
  destroying resources. No additional attachments are allocated.
- marker-runtime.mjs checks callback lifetime during the two clear frames.
  The original movement and depth controls remain. The final three frames
  draw, reverse and remove the two quads. Their counts are 3/21, 3/21 and
  1/17 (draws/triangles). Swapping only pass IDs must break the upper pixel.
- Node 22.16.0 and Chromium/SwiftShader verified eight frames, six programs
  and five rejection cases locally. Combined tests passed 170 with two
  Vulkan tests skipped. Seven native Emscripten type definitions still warn
  in the Web build. Check this commit's CI separately.

Next trace the managed Play Camera host's build features, Effect layout,
builder registration and scene lifecycle. Verify the same order on the
managed path with camera switching and Play restart. Keep Camera V2 opaque
slots unavailable until that works. No Editor or Dashboard changes here.

## 2026-12-20 · RO3g / CRP1c · Authored opaque mesh

Parent 5fbeb3b passed all jobs in Engine CI 50609263246, including the
CRP1b Camera step. [Reproduction and pixel expectations](MANAGED_CRP_BUILTIN_PROBE.md)
now cover one indexed mesh in the isolated WebGL2 Builtin host. Stage schema
3 adds scene and asset digests. Run both npm ci steps before building.
The current workflow already runs the expanded package and Chromium tests.

- opaque.json supplies a serialized node, MeshRenderer, geometry and material.
  opaque-scene.mjs stages the fixture. opaque-effect.mjs replaces the old
  layout-only default stage input with a real vertex-color program.
- opaque-runtime.mjs binds only the two expected asset references. At
  EVENT_AFTER_RENDER read device.queue counters. Device totals lag by one
  frame because Root calls present immediately afterward.
- Local Node 22.16.0 build and Chromium/SwiftShader verified two clear frames
  and left, right, hidden frames. Visible frames each drew 17 triangles in
  one call. Invalid layout, shader, mesh UUID and depth comparison were
  rejected. The combined regression suite passed 166 tests, with two native
  Vulkan probes skipped locally. Native Emscripten typings still warn during
  the Web build. Check this commit's CI separately.

Next CRP1d should verify actual Before/After Opaque order around the Builtin
opaque queue, including a reversed-order control. Camera V2 still must not
advertise those events. No changes to the managed player, Editor, Dashboard,
tags or releases.

## 2026-12-20 · RO3g / CRP1b · Builtin Camera

Engine main 8a57df5 carried CRP0. The saved CRP1a source patch supplied the
inventory and registration work. The [current probe](MANAGED_CRP_BUILTIN_PROBE.md)
continues boot through the real WebGL2 Builtin pipeline. Use the two npm ci
steps there, including scripts/shader-precompile. The layout host reads trusted
Engine sources only. Pass-level UBOs must stay out of material blocks.

Local Chromium/SwiftShader linked all three programs, observed frames 0 and 1
with RGBA (51,102,153,255) and (200,32,16,255), and rejected stale layout bytes
and a broken shader. Five package tests passed. CRP0 and shader regression runs
passed 158 tests with two optional native Vulkan probes skipped. The Web build
reported missing native Emscripten typings. Check CI independently. No Editor,
Dashboard, player profile, tag or release changes.

Next CRP1c should prove an authored opaque draw in the isolated Builtin path.
Use object-on/off and background samples. Keep injection events disabled until
the draw and order are verified. Do not count linked fullscreen shaders as draws.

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

## SP1a.2a — Actual Vulkan GLSL compiler / SPIRV-Cross reflection adapter (2026-12-05)
Prior SP1a.1 Engine CI [47537100718](https://github.com/PhuNope/cc-engine-custom/actions/runs/47537100718) passed Windows/Linux. Added scripts/shader-precompile/vulkan-reflection.cjs createVulkanReflectionAdapter({glslangValidator,spirvCross}): real glslang CLI compiles explicit GLSL 450 main() vertex/fragment/compute into temporary Vulkan 1.1 SPIR-V, SPIRV-Cross CLI extracts reflection JSON; returns existing reflection contract. Adapter identity includes source and actual executable SHA-256; verifies binaries again before use, no shell, absolute paths, bounded subprocess timeout/output, temporary cleanup, SPIR-V size/magic checks. Bounded verified literal include expansion (depth 32, 4096 visits, 8 MiB), source-number/hash diagnostics, actual macro preprocessing by glslang; reject unsupported directives instead of filesystem include lookup. Narrow reflection maps scalar/vector locations and fixed UBO/SSBO binding size, compute workgroup; rejects unknown resource categories, specialization and unsupported interfaces. Dedicated Ubuntu CI job installs distro glslang-tools and spirv-cross and executes four integration tests: actual GLSL stages in synthetic Effect containers, cross-package include, macro and changed include identity, compute workgroup/storage, broken shader, mismatched varying, unsupported combined sampler. Local tools absent and npm registry DNS unavailable; tests pending CI. No claim native Cocos named-entry or builtin shader compilation (real Cocos Effect lowering, pragma/macro semantics, layout generation not implemented), no texture/sampler reflection yet, no full buffer layout equivalence, interpolation/builtins or GPU verification, only linux-vulkan host target. Distro tool versions not pinned; binary hash captures chosen executables, not shared libraries/OS identity; no sandbox or persistent SPIR-V artifact output. compilerQualified:false/buildQualified:false remain. Next SP1a.2b: actual Cocos-compatible stage lowering and built-in fixture, texture/sampler and binding-layout coverage, toolchain dependency pin/attestation; then SP1b variant discovery and SP2 persistent artifact output. M5/E3/E7 remain critical. No root dependency/tag/release.

## SP1a.2b.1 — Restricted Cocos named raster lowering and combined sampler reflection (2026-12-05)
Prior Vulkan compiler CI [47537569728](https://github.com/PhuNope/cc-engine-custom/actions/runs/47537569728) passed all jobs. Extend vulkan-reflection.cjs with explicit root-hash/role Cocos location layouts (canonicalized and included in adapter SHA), named vec4 vertex/fragment wrapper to SPIR-V main, generated fragment output at location 0, version injection for versionless named sources, strict single-line scalar/vector in/out mapping, restricted #pragma builtin(global/local) only with existing explicit set/binding, #pragma define translation and #pragma define-meta default(integer) requiring explicit active macro value. No implicit descriptor allocation, no guessed varying order. Extend reflection and pipeline descriptor binding kinds with combined-texture-2d-float for non-array sampler2D only; reject WebGPU combined binding, other texture/sampler categories remain unsupported. Source entry name remains in reflection contract; actual SPIR-V main is not a named exported entry. Added three real compiler integration tests: combined sampler2D descriptor, actual unmodified builtin-sprite.effect with real transitive chunk files and explicit textured variant macros/locations, missing location and identity invalidation. Existing unsupported resource negative now uses samplerCube. New tests pending Linux CI at creation; no local toolchain. Scope: one selected Sprite variant (USE_TEXTURE=true, USE_ALPHA_TEST/USE_LOCAL/SAMPLE_FROM_RT=false), not all variants or native Cocos effect compiler parity. No general GLSL AST lowering, implicit block/descriptor mapping, named compute, pragma rate, texture arrays/cube/depth/separate sampler mapping, filtering/sample type inference beyond sampler2D, full stage interface or GPU support. Layout policy currently adapter-wide (conservative cache invalidation) and host-authored, not runtime ABI verification. CompilerQualified/buildQualified stay false. Next SP1a.2b.2: verify CI, extend explicit layout/ABI and runtime-sized storage/pragma rate for actual Cluster compute; separate texture/sampler and resource layout qualification; then SP1b discovery/SP2 persistent artifacts. M5/E3/E7 remain critical. No dependency/tag/release.

## SP1a.2b.2 — Cocos compute rate lowering and runtime storage tail reflection (2026-12-05)
Prior SP1a.2b.1 Engine CI [47539796465](https://github.com/PhuNope/cc-engine-custom/actions/runs/47539796465) passed Windows/Linux plus actual Vulkan compiler job including repository textured Sprite. Extend Vulkan adapter with explicit root-hash compute layout {bindings:[{name,rate:'pass',storage:'uniform'|'buffer',group,binding}]} canonicalized into adapter SHA. Cocos versionless main compute opt-in by layout, restricted pragma rate followed immediately by matching std140 uniform/std430 buffer block; insert declared set/binding, reject missing/duplicate/unused mappings and declaration mismatch. Reuse restricted pragma define lowering for real coordinates.chunk. SPIRV-Cross runtime-sized top-level final scalar/vector SSBO array reflects {offset,stride}; minimum range defined conservatively as offset+stride for one element, not dispatch allocation. Shared runtime-storage-layout.cjs normalizes optional runtimeArray in reflection and pipeline descriptor, participates in key and cross-stage compatibility, existing fixed resources unchanged. Three actual compiler tests: unmodified cluster-build.effect and actual shared coordinates.chunk, 16x8x1 workgroup, 176-byte UBO, vec4[] SSBO tail, binding change/missing/wrong storage, fixed-prefix runtime uint array. One host PSO descriptor regression for identity/ranges. CI pending at creation; no local compiler execution. Fixture set/binding values are explicit host-authored test policy, not proven Cocos native renderer ABI. Restricted pass rate only, no general descriptor allocation, no nested/struct runtime arrays, separate texture/sampler mapping, persistent cache, actual GPU dispatch or buffer allocation/size proof. CompilerQualified/buildQualified remain false. Next SP1a.2c: verify CI and align reflection/PSO descriptor resource layout with actual renderer ABI; separate texture/sampler and typed buffer layouts, then SP1b variant discovery and SP2 persistent artifacts. M5/E3/E7 remain critical. No dependencies/tag/release.

## SP1a.2c.1 — Typed buffer reflection and separate Vulkan resources (2026-12-06)
Prior SP1a.2b.2 Engine CI [47540425039](https://github.com/PhuNope/cc-engine-custom/actions/runs/47540425039) passed. Audit cocos/gfx/base/define.ts at 7927663: DescriptorType distinguishes SAMPLER_TEXTURE/SAMPLER/TEXTURE and UBO/SSBO; UniformBlock members only name/type/count, no explicit byte offsets; UniformStorageBuffer has access/count. Added host-only typed-buffer-layout.cjs optional bufferLayout array with member name/type/offset, fixed or runtime array count/stride, matrix stride/order. Normalize flat scalar/vector/matrix members, validate bounds/overlap/order/stride and runtime tail consistency; include evidence in PSO key and cross-stage equality (conservative names and exact layout required, including presence/absence). Vulkan adapter reflects actual SPIRV-Cross members and separate non-array texture2D/sampler as separate-texture-2d-float/separate-sampler, Vulkan targets only; no inferred filterability/comparison mode or implicit conversion to WebGPU. Added three real compiler tests (separate descriptors, same-size different member type, row-major matrix/array) plus two host tests and extended existing Sprite/Cluster/fixed/runtime assertions. CI pending at commit, no local compiler run. Scope restricted to flat 32-bit numeric types; nested structs now fail closed instead of previously accepting a size-only nested layout, no multidimensional arrays, no full std140/std430 alignment derivation or validation beyond reflected bounds/stride, no actual GFX descriptor creation/ABI parity; host optional fields preserve old untyped planning. No compilerQualified/buildQualified claims. Next SP1a.2c.2: explicit GFX ABI mapping and link reflected layout to PSO descriptor validation, typed nested blocks and backend qualification as needed; then SP1b variant discovery/SP2 artifact persistence. M5/E3/E7 remain critical. No dependency/tag/release.

## SP1a.2c.2a — Reflection-driven PSO planning and symbolic GFX projection (2026-12-06)
Prior SP1a.2c.1 CI [47545532940](https://github.com/PhuNope/cc-engine-custom/actions/runs/47545532940) passed Windows/Linux and actual Vulkan compiler. Audit cocos/gfx/base/define.ts DescriptorType, ShaderStageFlagBit, Format, Attribute and DescriptorSetLayoutBinding at f166222. New reflected-pipeline-plan.cjs planReflectedPipelines(request,effectDescriptor,effectBytes,artifactManifest,sourceManifest,reader,{version:1,pipelines:[{technique,pass,pipeline}]},adapter) calls actual planPipelines and reflectEffectPasses on captured manifests and same per-hash byte snapshot (64 MiB cap); no detached caller reflection. Normalized pipeline state checked before compiler. Require effect-owner consumer, exact selected pass/variant and source fingerprint, matching stage entry, resource kinds/ranges/visibility/typed layouts, buffer evidence required; exact vertex locations and scalar/vector format including unorm8x4 conversion; exact f32x4 outputs per existing color attachment. Distinct reflection/pass key included in stricter PSO identity; dedup matching states for same pass, canonical consumer order. New gfx-layout-projection.cjs maps symbolic GFX descriptor/stage/vertex/color enums and preserves resource kind and buffer evidence; rejects BGRA8 sRGB projection because distinct GFX enum absent, does not construct runtime descriptors or infer device/sampler/format capabilities. Four host tests (including audited enum names), two actual compiler integration tests added to existing suites. CI pending at commit, local compiler tests unavailable. Scope deliberately strict: single effect and owner package per call, one variant selection per technique/pass, exact resources and vertex/attachment sets (no unused layout entries), no nested structs, no native ABI qualification or real GPU PSO, no Effect render-state synthesis, no mapping of depth format to native precision; gfx output is partial symbolic projection, not ready-to-instantiate GFX DTO. Reflection adapter remains trusted, flags compilerQualified/buildQualified/runtimeQualified false. Next SP1a.2c.2b: nested typed block layout and actual renderer ABI/layout adapter qualification (including native and WebGPU mapping as supported), then SP1b discovery/SP2 persistent artifacts. M5/E3/E7 remain critical. No dependencies/tag/release.

## SP1a.2c.2b.1 — Recursive typed buffer layouts and runtime struct arrays (2026-12-06)
Prior SP1a.2c.2a Engine CI [47549049678](https://github.com/PhuNope/cc-engine-custom/actions/runs/47549049678) passed all jobs. Extend typed-buffer-layout.cjs and Vulkan SPIRV-Cross adapter (identity version 5) to recursively represent struct members as type:'struct', members:[...], with relative member offsets, fixed array count/stride, top-level terminal runtime struct array for storage buffers, nested matrices and scalar/vector members. Preserve existing flat schema. Validator bounds occupied extents within each struct element/array stride and enclosing buffer, rejects unordered/overlapping offsets, duplicate names, illegal runtime tails, cycles, excessive depth (16) and expanded members (4096 per block); compiler adapter similarly bounds recursive SPIR-V type resolution, does not expose unstable type IDs. Existing reflection equality, PSO key, strict PSO and symbolic GFX projection consume the recursive normalized layout. Three host regression tests and two real compiler tests (nested fixed UBO struct array, nested runtime SSBO particle fixture with strict compute PSO) added to existing suites. Local Node present but glslang/spirv-cross unavailable; CI pending at commit. Scope: synthetic particle shader, not GPU particle implementation; no multidimensional arrays, runtime arrays nested inside structs, bool/64-bit types or full padded struct sizeof/ABI alignment proof (occupied extent only; compiler stride is authoritative). Native runtime GFX ABI/real GPU buffer binding and dispatch remain unqualified. Next SP1a.2c.2b.2: renderer ABI manifest/adapter and backend qualification, then SP1b variant discovery/SP2 persistent artifacts; avoid overextending host-only planning without runtime integration. M5/E3/E7 remain critical. No dependencies/tag/release.

## SP1a.2c.2b.2a — Opt-in TypeScript GFX descriptor/pipeline layout runtime bridge (2026-12-06)
Prior nested buffer CI [47551708946](https://github.com/PhuNope/cc-engine-custom/actions/runs/47551708946) passed Windows/Linux and Vulkan compiler. Added cocos/gfx/base/reflected-pipeline-layout.ts, exported via both gfx/index.ts and index.jsb.ts. createReflectedPipelineLayout(device, {target,kind,setCount,gfx,textureSampleTypes?}) consumes trusted reflected PSO job.gfx; supports linux-vulkan/API.VULKAN only, explicit set count and renderer bindingMappingInfo, preserves gaps/trailing empty sets, validates stage masks, compute feature/workgroup caps, conservative aggregate binding counts and minimum buffer range, typed evidence presence and runtime tail range; uniform, compute storage/read-only storage, combined/separate float 2D texture and separate sampler; explicit sample policy for texture, unsupported resource kinds fail closed. Constructs real DescriptorSetLayoutBinding/Info and PipelineLayoutInfo, calls Device.createDescriptorSetLayout/createPipelineLayout; lease owns and destroys pipeline then sets in reverse, rolls back on partial creation, idempotent release, caller must retire dependent PSOs/in-flight work first. Four host tests using actual TS GFX info classes (Node22 stripTypeScriptTypes with isolated GCObject stub, fake Device) and one actual compiler-to-TS bridge integration added to existing Vulkan suite. CI pending at commit. This is opt-in runtime API, not called by existing renderer, not a real native device execution; no full TS engine typecheck or native GPU qualification, no shader module or actual PSO construction, no buffer packing/allocation, no full ABI alignment/per-stage Vulkan limits, no report authentication; trusted input and backend creation remain authoritative. No WebGPU/Metal/GLES support in this adapter. Next SP1a.2c.2b.2b: exercise actual native renderer device through smoke harness when available, preserve backend layout policy and integrate shader artifact output/PSO creation; proceed SP1b discovery/SP2 persistent artifacts rather than endless host-only contracts. M5/E3/E7 remain critical. No dependencies/tag/release.

## SP2a — Persistent Vulkan stage artifact cache (2026-12-06)
Prior GFX runtime layout bridge CI [47552839707](https://github.com/PhuNope/cc-engine-custom/actions/runs/47552839707) passed Windows/Linux and compiler integration. Added spirv-artifact-cache.cjs createSpirvArtifactCache(absoluteDirectory), immutable per-stage inputKey.spv-cache envelope with length-prefixed bounded JSON metadata (version/inputKey/compileIdentity/artifactSha256/bytes) and exact SPIR-V bytes. Read bounded regular file, verify record identity/length/magic/hash, defensive snapshot; publish via exclusive temp file, fsync, same-directory atomic no-replace hardlink and verify existing identical bytes; reject corruption or conflicting publication, no auto-repair. Vulkan adapter identity v6 includes cache implementation hash; opt-in cacheDirectory does not affect identity. Each invocation still verifies compiler executable hashes, input key and expanded source closure/macros; compileIdentity additionally hashes expanded GLSL and actual macro args. Cache hit skips glslang only, reruns SPIRV-Cross and existing reflection validation. Publish after stage normalizeCross succeeds, before whole pass/PSO validation: cache artifact is stage binary, not build-qualified evidence. Read using reflection stage.inputKey; no raw binary export CLI or package manifest yet. Three host envelope tests and one actual compiler cache integration (reopen, unchanged mtime, include invalidation, corrupted entry rejection), Windows/Linux CI plus Vulkan suite. CI pending at commit; no local compiler run. Cache directory trusted, hashes corruption detection not signatures, no quotas/eviction/GC, no directory fsync crash durability guarantee, hardlink-capable local FS required, no full spirv-val/GPU validation or cross-platform binary support. Toolchain shared libs/OS not attested. Explicit variant selection still required; SP1b discovery remains pending, Native Device smoke also pending. Next SP2b: stage artifact manifest/export with exact pass/PSO mapping, cache hit/miss metrics, verified packaging consumer and Editor build bridge; SP1b variant collection in parallel as appropriate. M5/E3/E7 remain critical. No dependency/tag/release.

## SP2b.1 — Compiled stage artifact manifest and raw SPIR-V export (2026-12-06)
Prior cache CI [47553365991](https://github.com/PhuNope/cc-engine-custom/actions/runs/47553365991) passed Windows/Linux and Vulkan compiler. Added compiled-pipeline-export.cjs exportCompiledPipelines({request,effectDescriptor,effectBytes,artifactManifest,sourceManifest,readArtifact,pipelineManifest,compilerOptions,outputDirectory}); constructs concrete Vulkan adapter, captures actual binary snapshots and compile identity from same stage invocation used by strict PSO validation, no detached reflection/cache report. Adapter v7 optional onCompiledStage observer (identity unaffected by observer/cache path); stageRefs added to reflected PSO jobs (role/inputKey/sourceEntryPoint/sourceKey). Export version 1 shader-artifacts.json plus content-addressed <sha256>.spv files, dedup identical binary content, explicit source versus binary main entry point, effect/package, source/toolchain and pipeline identities, consumer technique/pass. Metrics returned separately (cacheHits/cacheMisses, unique stages/binaries, total binary bytes, stageProcessingMs includes source verification/lowering/reflection and cache access, not glslang-only duration). Manifest deterministic for same verified output; 64 MiB binary/8 MiB manifest caps; new absolute output directory only, manifest published last, rollback owned directory on failure. compiled-artifact-bundle.cjs openCompiledBundle requires externally trusted expected manifest SHA-256, checks bounded regular file/length/hash, stage/PSO references and keys, verifies all raw binaries and provides defensive snapshots. Real compiler integration test covers cold/warm export, identical manifest, raw binary readback, corruption, no overwrite and no export after invalid PSO. Existing CI Vulkan suite runs it; CI pending at commit. No local compiler run. Trusted directory and manifest digest required; reader validates artifact graph not full arbitrary GFX DTO or compiler attestation; no cryptographic signature, no fsync durability claim, no raw shader module/GPU qualification, one effect owner per export, no standalone CLI or Rust Editor consumer yet. Next SP2b.2 CLI with bounded source/manifest IO and stable machine-readable diagnostics, then Rust Editor staged-build consumer, SP1b automatic variant discovery and SP3 cross-bundle packaging. Native GPU device smoke still pending. M5/E3/E7 remain critical. No dependency/tag/release.

## SP2b.2 — Shader Compiler CLI v1 (2026-12-06)
Prior SP2b.1 Engine CI [47553794614](https://github.com/PhuNope/cc-engine-custom/actions/runs/47553794614) passed all jobs. Added scripts/shader-precompile/shader-compiler-cli.cjs commands identify <absolute-host-options.json>, compile <absolute-request.json> <absolute-source-dir> <absolute-output-dir> <absolute-host-options.json>, verify <absolute-output-dir> <manifest-sha256>. Single JSON stdout envelope {version:1,ok,command,result|diagnostics}; exit 0 success/1 failure/2 usage; diagnostic code + bounded message, no stack or compiler stdout passthrough. Host options v1 separately trusted (absolute glslangValidator/spirvCross, optional cacheDirectory/cocosLayouts/cocosComputeLayouts); project request v1 exact keys request/effectDescriptor/artifactManifest/sourceManifest/pipelineManifest, no executable or arbitrary paths; identify gives adapter identity without cache creation, compile rejects mismatched identity/unsupported target, source store flat lowercase hash filenames incl exact effect bytes, bounded regular file reads/size/hash/defensive snapshots (8 MiB/file,64 MiB including effect), output must be new directory outside source store, parent exists. Compile calls actual strict pipeline export and verified readback; result includes manifest digest, qualification flags, counts and separate metrics, not full manifest. Verify takes externally trusted digest. Three process-level host tests Windows/Linux, one real compiler process integration cold/warm export, verify, wrong identity, existing output and changed source rejection. CI pending at commit; no local compiler run. Editor audit a757a6f src/application/build.rs and src/infrastructure/build/output.rs: existing StagedOutput lock/rollback/publication boundary; next Rust opt-in artifact-only worker should supply trusted host options and hash store, invoke CLI with bounded stdout/stderr/cancellation/timeout, verify manifest and binary, then publish stage; no fake runnable game claim. Current CLI is synchronous, trusted local host options/directories only (not sandbox), no full process tree cancellation or aggregate timeout (individual compiler timeout remains), no automatic variants, native GPU or other targets, no signed remote package. Error codes coarse for underlying compiler/verify failures, source diagnostics in bounded message. No dependencies/tag/release.

## SP1b.1 — Material/Effect variant discovery and explicit retention (2026-12-06)
Editor CI [47557708150](https://github.com/PhuNope/cocos-editor-rust/actions/runs/47557708150) passed cumulative SP2c.2. Engine baseline 8d87311 CI 47555591945 passed. Added shader-variant-discovery.cjs discoverShaderVariants(baseRequest,catalog,reader): empty variant request and explicit v1 effect UUID/descriptor/features/default macros, material package/id/hash entries and retained package/id/effectUuid/technique/per-pass defines. Validate package closure, read selected material/effect/external bytes once by SHA-256 (bounded 8 MiB each/64 MiB total), actual serialized cc.Material _effectAsset.__uuid__, _techIdx, _defines; reuse bound YAML effect metadata/stage references. Mirror Material._createPasses authored ordered propertyIndex mutation, embeddedMacros override, switch evaluation on authored values; compiler defaults fill only missing keys after switch. Canonical macro sets, no Cartesian product, dedup declarations and pass variants, emit planShaders-compatible request and role/entryPoint/planKey groups with consumer provenance and disabled-pass diagnostics. Feature clipping/backend checks via existing planShaders, cap 4096 owner declarations/8192 pass visits/16384 stage visits. Selected-only material read; unselected catalog structure checked, not semantics. Effect owner declarations preserve existing reflection access, can conservatively promote DLC variants to boot when effect owner is boot-loaded. Does not scan Scene/Prefab/assets or resolve compressed UUIDs, generate source/include manifests/PSO render state, automatically infer macro domains/defaults or strip unused per-stage macros; no compiler/build qualification. Multiple variants of same pass returned as distinct groups for future per-selection batching; existing strict PSO planner still accepts one variant/pass per invocation. Four tests using actual unmodified normal/gray Sprite materials and .effect/.meta, explicit retention, propertyIndex/embedded/switch, package/hash/macro/feature/backend failures and deterministic reorder. CI Windows/Linux added after npm ci; pending at commit, no local test claim. Next SP1b.2: hash-addressed asset catalog/source closure construction (including chunks and external programs) and generation of compile selections/requests; then renderer PSO policy, Editor asset scan and cross-bundle export/phase placement. Native GPU qualification/M5/E3/E7 remain pending. No dependencies/tag/release.

## SP1b.2a — Automatic source closure and per-variant compile request generation (2026-12-06)
Prior Engine discovery CI [47560741494](https://github.com/PhuNope/cc-engine-custom/actions/runs/47560741494) passed Windows/Linux and Vulkan. Added shader-source-collection.cjs createShaderSourceCollection(baseRequest,catalog,{version:1,chunks:[{package,id,sha256}]},reader) reuses discoverShaderVariants on private hash-addressed byte snapshots (8 MiB/file,64 MiB total,8192 unique snapshots). Lazy prepareBatch(groupKey) selects only that group's plan jobs, preserves planKey/profile identity, extracts exact CCProgram bytes and external programs from bound YAML Effect, recursively resolves literal include names against the including source owner's dependency closure (reject missing/ambiguous, even if local candidate exists), depth 32, 4096 sources,16384 edges, cycle/hash/logical collision detection. Existing bindShaderSources validates generated artifact/source manifests, returns scoped defensive reader, selection and fingerprint. makeCompileRequest(pipelineState) requires explicit renderer bindings and graphics state (no guessing or reflection-derived state), uses existing planPipelines and maps absent entry to main; CLI-compatible v1 JSON. shader-source-batch-output.cjs writeShaderSourceBatch(batch,policy,absoluteNewDirectory) exports request.json + sources/<sha256> exact snapshots, request written last, no overwrite/rollback on write failure. Four host tests (transitive/shared/inaccessible/cycle/corruption, real Sprite asset chunks, external program, request/store roundtrip) and one real Vulkan integration from discovery -> generated request -> artifact export/readback. CI pending; no local compiler test. Deliberate constraints: one variant group per batch (avoid current logical source collisions and one-variant-per-pass restriction), explicit chunk catalog/asset selection, no FS discovery, inactive conditional includes still collected, ambiguous reachable names fail closed; current reflection requires all effect external programs selected as roots, so batch with inactive external programs fails clearly, future binder change needed. No automatic material render-state inference, CLI discovery command or Editor wiring yet; no native GPU qualification. Next SP1b.2b: source-only external program binding and renderer policy/reflection-generated requests; integrate collection CLI and Editor asset dependency catalog, then SP3 cross-bundle export. M5/E3/E7 remain critical. No deps/tag/release.

## SP1b.2b.1 — Metadata-only external roots and reflection-driven resource policy (2026-12-06)
Prior source collection CI [47561575413](https://github.com/PhuNope/cc-engine-custom/actions/runs/47561575413) passed Windows/Linux/Vulkan. verifyShaderArtifacts, bindShaderSources and planPipelines accept optional bounded metadataRoots (max 256) that join verified source closure under existing size/reference limits, never create compile jobs or enlarge individual stage context permissions. Strict PSO planner and reflectEffectPasses pass Effect external root hashes consistently so source fingerprints agree. Collection resolves inactive external programs and their literal chunk closure, exports their bytes in source store without fake variants; all external roots still require valid UTF-8/hash/package binding, dependencies resolved even when inactive. makeReflectedCompileRequest(rendererPolicy,adapter) derives exact resource bindings from normalized reflection on captured batch (typed buffer evidence required), checks stage entry, vertex/fragment and symbolic GFX projection, validates explicit pipeline state before invoking adapter; returns existing CLI v1 request, strict export revalidates against compiler output rather than trusting detached reflection. writeReflectedShaderSourceBatch exports that request and verified snapshots; no request schema change. Three host regressions (artifact metadata roots, inactive external closure isolation, derived typed binding/rejections) and two real compiler regressions (compute export with deliberately non-compilable inactive external, graphics layout validation) in existing suites. CI pending at commit, no local compiler claim. Explicit vertex format/stride, blend/depth/topology/attachments/sample count policy still needed; no automatic Material._states mapping, no native ABI or GPU qualification, repeated reflection on compile (cache optional), no CLI discovery entry point yet. Metadata roots contribute source fingerprint but not individual job sourceKey; source graph may still reject logical/hash collisions or missing inactive includes. Next SP1b.2b.2: bounded Effect/Material render-state mapping with explicit renderer geometry/attachment context, CLI discovery/prepare; then Editor asset collection and multi-batch packaging. M5/E3/E7 remain critical. No deps/tag/release.

## SP1b.2b.2a — Material render-state policy and PSO variant grouping (2026-12-06)
Prior Engine reflection-policy CI [47561938948](https://github.com/PhuNope/cc-engine-custom/actions/runs/47561938948) passed. Added material-render-policy.cjs based on cocos/gfx/base/define.ts, pipeline-sub-state.ts, Material._createPasses and Pass.fillPipelineInfo: GFX defaults, authored Effect state then exact pass-index serialized Material._states partial override (not propertyIndex inheritance), numeric and supported symbolic enum mapping, triangle/line/point list, cull/front face, depth test/write/compare, single color target blend factors/op/mask. Explicit renderer context vertexBuffers/colorFormats/depthFormat/sampleCount, no guessed geometry/attachments. Fail closed for enabled stencil or nondefault stencil metadata, dynamic states, depth bias, nondefault raster state, alpha-to-coverage, independent/MRT blend, constants and unsupported topology; conservative reject unsupported state even if later override resets it. Depth test disabled maps always with write false, no depth attachment requires disabled test/write. makeMaterialCompileRequest(context,adapter) uses already SHA-verified Material snapshots and Effect metadata, retained consumers use Effect default state, groups equal projected policy with deterministic state hash pipeline IDs and consumer provenance, emits multiple PSO descriptors sharing one stage selection/reflection; strict compiler revalidates. writeMaterialShaderSourceBatch exports existing CLI v1 request/store and returns provenance (not persisted in existing artifact manifest). Two resolver unit tests, actual Sprite material grouping/roundtrip host test and actual compiler multi-PSO export test; CI pending at commit, no local test claim. Single attachment subset, stencil/dynamic reference support requires PSO schema evolution, no MaterialInstance/runtime state or renderer phase/priority scheduling, no per-asset geometry collection, no native GPU ABI proof. No CLI discovery command yet; next SP1b.2b.2b expand representable renderer state or prioritize discovery/prepare CLI and Editor asset collection, then cross-bundle packaging. M5/E3/E7 remain critical. No deps/tag/release.

## SP1b.2b.2b.1 — Static per-face stencil and opt-in UI mask PSO selection (2026-12-06)
Prior Material Render Policy CI [47612744996](https://github.com/PhuNope/cc-engine-custom/actions/runs/47612744996) passed. Extend pipeline-plan v1 with discriminated stencil {mode:'static-per-face',front:{compare,fail,depthFail,pass,readMask,writeMask,reference},back:same}; only linux-vulkan + depth24plus-stencil8; masks/reference 0..255, distinct PSO identity for each face state, legacy {front,back,readMask,writeMask} unchanged incl key. Material resolver applies GFX numeric/symbolic stencil enums, exact pass override, masks low 8 bits of uint32 (default 0xffff), reference strictly <=255; disabled face canonical always/keep/no write when other enabled, both disabled null. applyUiMaskStencil mirrors StencilManager.setStateFromStage patterns for explicit disabled depth0 and clear/clear-inverted/enter/enter-inverted/enabled depth1..8 (no EXIT_LEVEL), overrides stencil only, preserves depth/blend. batch.makeUiMaskCompileRequest(context,stages,adapter) explicit stage/depth list max41, dedup equivalent states and preserve consumer mask provenance, one reflection per selected shader group, existing CLI request output; no automatic mask discovery or runtime integration. Unit coverage legacy/advanced identity validation, per-face enum/masks/disabled handling, all 40 depth-stage patterns, real compiler export/readback 6 selected stages -> 5 PSOs sharing 2 shader stages. CI pending at commit; no local test/GPU claim. Static references/masks intentionally create PSO variants, dynamic Vulkan stencil ref/masks require actual runtime support and contract evolution; no native PSO construction, no UI visual qualification, no MRT/A2C/depth bias yet. Existing renderer context still explicit. Next discovery/prepare CLI with provenance sidecar and Editor asset scan, or advanced MRT/A2C policy; keep native GPU, cross-bundle packaging, M5/E3/E7 in roadmap. No deps/tag/release.

## SP1b.2b.2b.2 — MRT and independent attachment blend policy (2026-12-06)
Prior static stencil CI [47615507328](https://github.com/PhuNope/cc-engine-custom/actions/runs/47615507328) passed Windows/Linux/Vulkan. Repository deferred-pipeline.ts and deferred-fs.chunk use three RGBA16F attachments and vec4 output locations 0 albedo,1 emissive,2 normal. material-render-policy.cjs now resolves up to four ordered color attachments, GFX defaults then Effect and per-pass Material override merged per blend target index; shared mode expands target zero, rejects conflicting extra targets instead of silently ignoring state across backends; independent mode requires complete explicit dense target coverage, no extra targets, bool isIndepend; canonical projection omits isIndepend when effective attachment state identical, defensive per-attachment blend snapshots. Existing v1 pipeline descriptor already supports ordered colorTargets (max4) and exact f32x4 output location validation; no schema change. Pipeline planner now rejects differing write masks/blend state on web-webgl2/android-gles3 absent indexed blend extension/device evidence (shared MRT still allowed; intentional stricter validation of formerly accepted descriptors). All other backend plans remain host-only, not device qualification. Two resolver tests, two planner tests, real Vulkan standalone three-output G-buffer-shaped shader with Material overrides, missing/extra attachment rejection and export/readback of two PSOs sharing stages. CI pending at commit, no local compiler run. Existing actual Deferred Renderer not modified or qualified; no actual GFX pipeline creation, device feature/format/MSAA limits, integer/sparse fragment outputs, independentBlend capability query, A2C/depth bias/dynamic state or full deferred shader lowering. Next advance A2C/depth bias contract or discovery/prepare CLI + provenance and Editor catalog; M5/E3/E7/native GPU/cross-bundle packaging remain pending. No deps/tag/release.

## SP1b.2b.2b.3 — Alpha-to-coverage and static depth bias (2026-12-06)
Prior MRT CI [47618138982](https://github.com/PhuNope/cc-engine-custom/actions/runs/47618138982) passed Windows/Linux/Vulkan. New advanced-raster-state.cjs centralizes optional graphics-only v1 descriptor fields alphaToCoverage:boolean and depthBias:null|{constantFactor,slopeFactor,clamp}; omit disabled/null from canonical descriptor so unchanged pipeline keys stay stable. Enabled A2C requires sampleCount 4 and >=1 color attachment; enabled static bias requires triangle-list and depth attachment; enabled fields limited to linux-vulkan, other backends and compute fail closed. Depth bias finite signed coefficients bounded abs<=1e6 and canonical float32/positive zero (host policy, not hardware range guarantee); nonzero clamp represented but requires device feature before native PSO creation. Preserve enabled zero bias. Material resolver maps Cocos BlendState.isA2C and RasterizerState.depthBiasEnabled/depthBias/depthBiasSlop/depthBiasClamp, applies partial overrides, ignores valid disabled coefficients for identity and validates invalid coefficients; renderer sample count remains explicit, isMultisample/dynamic states still unsupported. Explicit and reflected batch request policy accept optional fields and revalidate before reflection. Existing artifact manifest carries normalized descriptor and PSO hash; no change to legacy descriptor identity or shader stage key. Two resolver tests, two planner tests and one actual Vulkan GLSL/SPIR-V export integration three PSOs sharing two stages. CI pending at commit, no local compiler or GPU execution. No native PSO creation or device feature/format/sample count qualification, no shadow/decal/foliage runtime implementation; new descriptor fields require upgraded consumer for use. Next dynamic render state (command binding proof required) or Discovery/Prepare CLI with provenance and Editor asset catalog. M5/E3/E7/native GPU/cross-bundle packaging remain pending. No dependencies/tag/release.

## SP1b.2b.2b.4a — Dynamic depth bias and stencil draw-state planning (2026-12-06)
Prior A2C/static bias CI [47618630248](https://github.com/PhuNope/cc-engine-custom/actions/runs/47618630248) passed. New dynamic-raster-state.cjs supports opt-in GFX numeric flags DEPTH_BIAS=2, STENCIL_WRITE_MASK=16, STENCIL_COMPARE_MASK=32 (compare mask and reference inseparable in CommandBuffer.setStencilCompareMask), Linux Vulkan only. Canonical PSO descriptor has optional dynamicStates (zero omitted), enabled bias/per-face stencil required as applicable, zero placeholders mandatory for dynamic values; reject nonzero unsplit values/other flags/compute. splitDynamicRasterState returns detached fixed policy with flags + exact separate drawState, projectDynamicDrawCommands validates complete values and returns symbolic CommandBuffer method+args in actual GFX ordering (both faces always set); no GPU execution. Explicit batch.makeDynamicMaterialCompileRequest(ctx,flags,adapter) and makeDynamicUiMaskCompileRequest(ctx,stages,flags,adapter) dedup fixed state, retain drawState per consumer; disabled mask drops stencil flags only; cap 16384 consumer uses. Existing authored nonzero Effect/Material dynamicStates still rejected (opt-in API only). Source batch writers writeDynamicMaterialShaderSourceBatch/writeDynamicUiMaskShaderSourceBatch save dynamic-draw-states.json before request.json, sidecar binds exact request digest, return sidecar SHA; sidecar is source preparation output, NOT embedded/verified by existing compiled bundle/Editor publication. Callers must preserve it; no runtime consumption. Two host unit tests, planner regression, real Vulkan compile/export with eight enabled mask depths + disabled (9 static PSOs vs 2 dynamic descriptors, 2 compiled stages); CI pending, no local compiler/GPU claim. No blend constants (factor contract missing), dynamic line width/depth bounds, independent reference flag, device capability verification, native command execution, MaterialInstance runtime mapping. Next Discovery/Prepare CLI with provenance/sidecar lifecycle + Editor asset collection, or native dynamic command bridge once real device available. M5/E3/E7/cross-bundle packaging remain critical. No deps/tag/release.

## SP1b.2c.1 — Discovery and static Preparation CLI (2026-12-06)
Prior dynamic raster CI [47621053045](https://github.com/PhuNope/cc-engine-custom/actions/runs/47621053045) passed. CLI v1 now supports discover <absolute-catalog.json> <absolute-source-dir> <absolute-new-output-dir> and prepare <catalog.json> <source-dir> <new-output-dir> <host-options.json> <selection.json>. Catalog exact {version:1,request,catalog,chunkCatalog}; request must have empty variant lists; hash-addressed input files, bounded metadata/source snapshot and no executable config in catalog. Discover uses collection validation without host compiler, writes discovery.json {version:1,catalogSha256,discovery}, returns bounded counts/fingerprint/report SHA (not whole groups in stdout). Prepare selection exact {version:1,catalogSha256,discoveryFingerprint,groupKey,mode,...modePayload}, reflected:policy, material:context, ui-mask:context+stages; exact catalog bytes and recomputed discovery fingerprint/group required before host invocation, linux-vulkan identity verified, only selected group closure and renderer policy reflected. Existing request.json + sources/<sha> output, preparation.json binds request SHA/catalog/discovery/group/source fingerprint and pipeline/consumer provenance; return preparationSha256, requestSha256, metrics/counts. Writer uses new output directory, writes metadata before request, rollback on error; no overwrite or output inside source store. Stale/unknown group and malformed mode diagnostics added; existing identify/compile/verify envelopes unchanged. Explicit dynamic preparation excluded until compiled publication preserves and verifies dynamic sidecar (existing direct module APIs unchanged). Preparation provenance remains input sidecar, not yet in compiled manifest or Rust publication; no new runtime qualification. Two host CLI tests + actual Linux compiler discovery->prepare->warm compile->verify regression; CI pending, no local compiler claim. One group per prepare; no asset filesystem scan or multi-batch orchestration yet. Next SP1b.2c.2: verified sidecar lifecycle and Editor discovery/prepare adapter, asset catalog collection, multi-batch orchestration; SP3/native GPU/M5/E3/E7 remain critical. No dependencies/tag/release.

## SP1b.2c.2a — Verified prepared publication and dynamic CLI modes (2026-12-06)
Prior discovery/prepare CI [47628556274](https://github.com/PhuNope/cc-engine-custom/actions/runs/47628556274) passed. New prepared-shader-bundle.cjs wraps unchanged v1 compiled bundle under compiled/ with exact request.json, preparation.json, prepared-bundle.json index (version1, request/preparation/compiled manifest SHA, target and false qualification). compile-prepared <prepared-dir> <new-output-dir> <host-options.json> <request-sha256> <preparation-sha256> pins digests from prepare, validates one-pass pipeline coverage, unique Material/retained/mask consumer uses, exact dynamic draw values, host identity and sourceFingerprint via source binder before strict compilation. Publication new dir only, rollback on failure, index last, readback checks exact directory entries, compiled binary integrity and pipeline consumer mapping/technique/pass/flags, dynamic recipes against compiled descriptor. verify-prepared <output-dir> <bundle-sha256> validates same cross-links with trusted digest; does not reconstruct original catalog or independently recompile. Added dynamic-material and dynamic-ui-mask preparation modes (context, flags and stages for mask) using existing batch APIs; drawState preserved in preparation.json; legacy compile CLI rejects nonzero dynamicStates to avoid orphaned placeholders; direct module APIs unchanged. Two host synthetic wrapper tests, CLI rejection test and real Vulkan dynamic discover->prepare->compile-prepared->verify-prepared with tamper/rollback checks. CI pending at commit, no local compiler/GPU claim. Wrapper not consumed by Rust Editor yet; existing static legacy CLI unchanged, only new prepared commands preserve provenance. Trusted filesystem/no signature, no crash-atomic outer rename or runtime command execution; cache may persist on failure. Next SP1b.2c.2b Rust discovery/prepare/compiled wrapper service and independent validation, then Asset Database catalog/multi-batch publication/SP3; M5/E3/E7 and native GPU remain critical. No dependencies/tag/release.

## SP3e.2 — Engine signed manifest admission and anti-rollback port (2026-12-06)
Editor host signer 243dabaf Host Tools passed, Windows CLI failed lstat/fstat identity check (Editor follow-up 1b032a3); Engine prior 5dc5751 CI passed. New engine-internal cocos/asset/asset-manager/shader-delivery-trust.ts authenticates exact v2 root manifest using Editor SP3e.1 Ed25519 domain tuple, canonical 44-byte RFC8410 SPKI pin, independently provisioned publisher/channel/key set and minimum sequence. Explicit expected application ID and toolchain; copy mutable inputs before await; strict bounded root schema, package DAG/phase, transitive group closure, object/file hash references, total bytes, boot selection; scoped inventory excludes audit metadata and unrelated DLC. Crypto port and WebCrypto implementation (SHA-256, Ed25519, fail closed), no Node import in runtime. DeliverySequenceStore is a platform port with atomic durable compare-and-set contract; inspect reads floor only; recordAcceptance explicitly reauthenticates and CAS advances floor, rejects lower sequence and same-sequence different digest, same digest idempotent, storage errors fail closed. No automatic acceptance on inspect. No production durable backend or activation coordinator yet; host tests use fake shared store and real Node WebCrypto, not actual browser/native/device. Three Node runtime test groups added to Windows/Linux CI; no device qualification, downloads, verified package projection/object bytes, expiry or rollback-resistant hardware. Not wired into game boot/export entry or feature clipping yet; explicit internal module to be integrated after platform store and loader. Next SP3e.3 durable platform adapter (transactional storage), object fetch/cache verification and atomic activation, cross-repo actual signed fixture integration; M5/E3/E7 remain critical. No new dependency/tag/release.

## SP3e.3 — Scoped verified shader staging and Web persistent store (2026-12-06)
Previous Engine f2261e1 CI 47657758058, Editor 1b032a3 CI 47657500207 and Dashboard CI 47123389721 all passed. Added engine-internal shader-delivery-fetch.ts: ShaderDeliveryStager snapshots signed inputs, calls admission.inspect before any cache/network access, sequentially probes scoped hash/size, fetches only missing/invalid objects, verifies exact bytes before cache put and rechecks readback. Re-inspects signed manifest/floor after staging, supports AbortSignal, keeps only verified content on partial failure (storage readback errors reject), never calls recordAcceptance or activates GPU. HttpsShaderObjectFetcher uses explicit trusted HTTPS objects directory, digest-only URL, no credentials/redirects, bounded decoded stream, abort/timeout, exact 200 and length; SHA-256 verified by stager not transport. shader-delivery-indexeddb.ts adds Web IndexedDB v1 sequence and object stores, separate typed cache port, per-namespace atomic readwrite CAS with monotonic guard, resolve only on transaction completion, snapshot byte copies, corrupt floor fails closed, invalid object read is not trusted. Reopen same origin/database persists state; ordinary IndexedDB durability is not secure hardware or protection against clearing/eviction/hostile same-origin code. Three Node signed staging/fetch tests and Linux actual Chrome IndexedDB test added to CI; new CI pending, local full repo unavailable (GitHub DNS). No actual CDN call, native storage/crypto adapter, package semantic validation, persistent active manifest, eviction, retries/concurrency, feature export wiring or runtime activation. Explicit acceptance still separate; future coordinator must atomically coordinate active manifest and floor after verifying full scope and recheck before GPU use. Current artifact target remains linux-vulkan; Web adapters are infrastructure, not WebGL/WebGPU binary qualification. Next SP3e.4 signed package projection validation and atomic activation coordinator/platform adapters, actual cross-repo artifact fixture. No dependencies/tag/release.

## SP3e.4 — Package projection validation and atomic Boot root activation (2026-12-06)
Prior Engine b55853a CI 47659371797 passed on both planner platforms and Vulkan compiler, including real Chrome IndexedDB. Added shader-delivery-validation.ts read-only second gate for authenticated scope: rehash staged bytes; reconstruct exact package projection (structural equality), verify wrapper/request/provenance/compiled identities, group consumer demand, binary size and SPIR-V magic, stage/consumer/pipeline reference closure. Does not reproduce full host reflection, dynamic draw projection, pipeline key recomputation, shader semantic/device validation. New shader-delivery-activation.ts owns trusted policy copy, authenticates and stages Boot only, verifies metadata, rechecks monotonic floor, commits signed root bytes and floor together through ShaderActivationStore; restore reauthenticates and revalidates cache, refuses stale/corrupt state, no fallback to older root. IndexedDB stores active bytes/signature and floor in one transaction/row, reads legacy three-field rows (not restorable), blocks legacy sequence-only advance after activation. Same accepted sequence/digest can be committed again; compare-and-set rejects competing different root. Cancellation before commit only, cache may keep verified bytes on failure. No automatic game boot, native adapter, DLC activation/lease, eviction, driver PSO warmup, device qualification or trusted hardware state. Root commit is durable metadata selection, NOT GPU/resource activation; caller must reverify before actual use, same-origin code/storage clearing out of scope. Tests include signed synthetic package fixtures, semantic corruption rejection, failed staging/commit, restore/rollback and actual Chrome record/CAS regression. New CI pending; no local full repo execution. Next real cross-repo exported signed fixture, native platform ports, package load/release integration and GPU gate. No dependencies/tag/release.

## SP3e.5 — On-demand shader package leases and cross-repo test bridge (2026-12-06)
Previous aa74fb2 CI 47659903718: Linux activation tests and Vulkan passed; Chrome cleanup ENOTEMPTY failed, Windows matrix cancelled. Fix test profile removal with bounded retries (do not suppress assertions). ShaderActivationCoordinator now loadPackage from persisted signed active root only; scope staging and full scoped validator, active floor rechecked before and after IO, 1024 live lease cap. Opaque frozen lease object with coordinator-owned inventory, per-hash reference counts for each live lease including dependencies, explicit idempotent release, readPackageObject revalidates size/hash and live root before/after asynchronous IO; released, fabricated, foreign or stale handles rejected. Root changes invalidate use of old leases; release still decrements advisory counts, no persistent cache eviction or GPU resource lifetime claim. Separate coordinators/tabs do not share counts; no atomic read with later GPU use, no implicit download coalescing. Node regression with on-demand-only root, cold load, multiple leases, corruption, release, root change and cancel. Added scripts/shader-precompile/verify-editor-delivery.cjs cross-repo CI bridge taking real Editor delivery+trusted digest and pinned Editor signer, exercising actual host Ed25519 and Engine activation/load/read/release against exported bytes, warm reuse and no audit fetch. Editor follow-up must pin this Engine commit and invoke bridge from actual_multi_shader_batches; no real exported artifact pass claimed before CI. New CI pending; no full local repo test, no native/GPU qualification or automatic game boot. Next actual cross-repo CI acceptance, resource ownership and GPU PSO integration, native adapters. No dependencies/tag/release.

- 2026-12-06 SP3e.5 CI follow-up: 240bd5c Linux all three activation/lease tests passed, Vulkan passed; Chrome profile cleanup ENOTEMPTY persisted after retries and cancelled Windows. Launch Chrome in an isolated POSIX process group, terminate group with grace then kill, keep browser assertions authoritative; only bounded temporary profile cleanup errors ENOTEMPTY/EBUSY/EPERM become diagnostics (runner temp cleanup), never suppress browser failure. New CI pending. Editor pinned 240bd5c runtime sources are identical to this test-only follow-up; cross-repo CI pending. No tag/release.

## SP3e.6 — Verified binary pipeline input and device-local resource ownership (2026-12-06)
Prior Engine ac42a4d CI 47661376464 passed incl Chrome IndexedDB; Editor a947a9b CI 47661286126 Linux real signed artifact bridge and host-tools passed, Windows pending at review; Dashboard unchanged PASS. Existing GFX ShaderStage accepts source string only; no supported direct SPIR-V creation path yet. Activation coordinator now assertPackageCurrent and readBinaryPipeline resolve exact compiled pipeline key inside live verified group closure, rehash active root, compiled manifest and stage binary via lease, check entrypoint/main and SPIR-V magic, return detached descriptor/gfx/stage snapshots. New shader-delivery-pipeline-pool.ts BinaryPipelineFactory port + device/context-local ShaderPipelinePool serializes acquire/submit/release/close, takes its own package lease, shares exact (sequence,root digest,compiled digest,pipeline key) resources, no speculative binary-only reuse, 1024 handles, no foreign/released/stale submission, recheck after creation and before callback, rollback package leases on failed creation/cancellation, final release invokes factory retire once, close attempts all cleanup, retirement failure fails acquisition/submission closed. Factory owns actual binary backend/capability checks, partial creation rollback and deferred retirement after GPU fences; trusted synchronous submit callback must not retain resource. No actual Vulkan binary import, device-loss notification, automatic PSO warmup, GPU submission/qualification or global atomic render transition; cross-process root can change immediately after current check, per-pool serialization only. Three new tests in existing activation suite use fake resource factory with actual signed fixture; shared creation, release/stale, bad group/key, creation/retirement failure, cancellation; CI pending, no full local repo. Next native Vulkan SPIR-V creation API, descriptor/pipeline mapping and real GPU acceptance, native platform adapters, cache LRU. No dependencies/Editor protocol/tag/release.

## SP3e.7 — Native Vulkan compute SPIR-V import primitive (2026-12-06)
Prior Engine 5848a28 CI 47662549143 PASS; Editor a947a9b CI 47661286126 PASS incl actual signed artifact bridge; Dashboard unchanged PASS. Repo has no Cocos native C++ GFX/JSB source (templates use external COCOS_X_PATH), so add independent native-extension/shader-delivery C++17 ComputePipeline primitive: borrowed VkDevice/limits/cache, validate Vulkan1.1 SPIR-V header and bounded workgroup/storage limits, create vkShaderModule/set layout/pipeline layout/compute PSO with main, rollback partial creation, release shader module after creation; caller must defer owned PSO/layout destruction until recorded/submitted work complete. Narrow one writable fixed-size storage buffer set0, binding0..31, no graphics/specialization/push constants/runtime tail. TypeScript gfx/base/vulkan-binary-pipeline-factory.ts projects exact descriptor and GFX metadata from verified binary input, detached little-endian words, explicit VulkanComputeBridge implementing BinaryPipelineFactory port; rejects unsupported target/ABI before native call, no automatic JSB lookup/fallback. Two Node projection/bridge tests and actual Linux Vulkan probe: compile C++ under -Werror, use Mesa Lavapipe pinned ICD and real host compiler observer SPIR-V, dispatch existing 8x4x1 compute fixture and read back 32 values after fence, reject invalid header. CI installs Vulkan dev headers/driver and compiler as test-only system tools; no npm/runtime dependencies or generated binaries. CI pending; local environment lacks Vulkan headers/glslang, no native build local. This is independent native compute primitive plus TS bridge contract, NOT actual Cocos JSB integration, renderer-device ownership or signed GPU end-to-end/hardware qualification. No full SPIR-V semantic validator; trust verified host reflection and native driver, no cross-platform claims. Next real native Cocos source acquisition/JSB binding, renderer fence retirement and graphics pipeline mapping, signed package-to-native dispatch acceptance. No tags/releases.

## SP3e.8 — Signed Editor delivery to Vulkan compute execution (2026-12-06)
Prior Engine 1de4d67 CI 47663766071 passed all jobs including native Lavapipe compute dispatch/readback and invalid header rejection; Editor a947a9b and Dashboard 7ea4e74 passed. Added opt-in native-extension/shader-delivery/CMakeLists.txt static Cocos::ShaderDeliveryVulkan target (C++17, Vulkan SDK, PIC; isolated probe OFF by default), Engine Linux CI builds via CMake with warnings-as-errors. Expanded verify-editor-delivery.cjs optional explicit fourth probe path: real Editor signer and authenticated delivery, active on-demand root, package leases, verified compiled manifest keys, real ShaderPipelinePool + VulkanBinaryComputeFactory projection, two acquisitions share projected request, serialize detached SPIR-V words LE, independently compare exact signed artifact SHA-256, subprocess native probe executes every distinct signed group/pipeline of the fixed storage buffer fixture, checks 32 values, final release and no object lease leak. Returns nativeCompute report (groups, dispatches, unique binaries, verified values, created/retired projected requests); old three-arg bridge remains metadata-only. Editor follow-up pins this Engine commit, builds CMake probe, requires Lavapipe and asserts two real dispatches and 64 values, one shared binary. CI pending. The bridge's pool resource is a projected request, NOT actual long-lived GPU PSO; each subprocess owns isolated device and completes fence before destruction. No native GFX/JSB source in repo (external COCOS_X_PATH), no production integration, graphics, native storage, multi-queue retirement, hardware, or runtime qualification. Next renderer-owned JSB bridge/source access and graphics subset, fence retirement, persistent driver cache. No npm dependency/tag/release.

- SP3e.8 follow-up: decode the detached Uint8Array returned by readPackageObject as fatal UTF-8 before JSON.parse (not Node Buffer implicit string coercion); Editor must pin this corrected bridge. CI pending, no release.

## SP3e.9 — Native Vulkan graphics SPIR-V import subset (2026-12-06)
Prior Engine e10eec0 CI 47668712852 passed; Editor bf72663 CI 47668751450 Linux real signed compute dispatch and host-tools passed, Windows pending at review; Dashboard unchanged. Added C++17 graphics-pipeline.h/.cpp to Cocos::ShaderDeliveryVulkan: borrowed device/limits/compatible render pass and optional externally synchronized cache; two SPIR-V modules, empty pipeline layout, graphics PSO, RAII rollback and ownership, module destruction after creation, deferred retirement caller contract. Narrow exact subset: Linux Vulkan1.1, triangle-list, one vertex stream/location0 float32x2 (bounded stride/offset), one RGBA8 UNORM single-sample attachment, color write mask, cull/frontFace, opaque or standard src-alpha color/one alpha blend, dynamic viewport/scissor as backend commands; no descriptors, depth/stencil, MSAA, push constants, specialization, extra state or arbitrary blend. TS VulkanBinaryGraphicsFactory and projectVulkanGraphics validate exact descriptor and GFX projection, two detached LE SPIR-V word snapshots and header; explicit bridge, no source fallback. Tests: Node projection/unsupported-state regression; real host planReflectedPipelines fixture with compiled vertex/fragment observer, projection and artifact digest recheck; CMake opt-in graphics-probe creates isolated Vulkan device, 4x4 offscreen RGBA8 image, fullscreen triangle vertex buffer, red clear + half-alpha green fragment, opaque and alpha modes, transfer readback verifies all 16 pixels each after fence, malformed header rejection. Linux CI Lavapipe requires both probes. New CI pending; local no Vulkan headers/glslang. No signed graphics end-to-end, native Cocos GFX/JSB integration, production renderer device, descriptor resources, depth/stencil, full semantic validation or hardware qualification. External COCOS_X_PATH source blocker remains. Next expand descriptor resources/depth-stencil and signed graphics fixture, production bridge/fence retirement. No dependencies/tag/release.

## SP3e.10 — Graphics descriptor layout and textured raster fixture (2026-12-06)
Previous a2d54aa Engine CI 47669767435 and bf72663 Editor CI 47668751450 passed. Graphics native extension now owns optional descriptor set layout for up to eight set-0 single fixed UBO/combined image sampler bindings; validates duplicate IDs, stages, types, uniform range, descriptor set/per-stage limits, partial creation rollback. TS projection compares exact reflected resource metadata and typed UBO layout, rejects nonzero sets, arrays, storage, separate samplers, unsupported state. Existing no-binding graphics unchanged. Probe textured mode allocates host-visible UBO and upload staging buffer, 1x1 RGBA8 sampled image/view/sampler, writes descriptor set, transfer-to-fragment barriers, draw and readback 16 pixels; real compiler reflection test adds textured variant and SHA checks; synthetic regression rejects projection mismatches. Native bridge maps request fields, caller owns actual resources/retirement. CI pending; no local Vulkan toolchain, no JSB/game integration, depth/stencil, multiset or general textures yet. Added docs/PHYSICS_V2_ROADMAP.md PH0-PH6 with Box2D 3.2.0 and Box3D 0.1.0 alpha release baseline (verify exact commit/digest at PH0), native/WASM, migration, Editor, feature clipping and platform gates. No physics dependency added. Next depth/stencil + multiset/vertex streams and PH0 dependency audit, external COCOS_X_PATH blocker remains. No tags/releases.

## PH1a — Extensible third-party physics backend API (2026-12-06)
Prior Engine e13ec63 CI 47670284389 passed all incl textured Vulkan; Editor b05a671 CI pending at review. User prioritized solver plugin architecture and deformables. Existing 2D/3D selectors already route common serialized components through spec constructors; add shared physics-shared/backend-plugin.ts startup registry, versioned namespaced plugin, reserved/duplicate/unknown/nonconstructible adapter validation, immutable adapter snapshot, explicit one-time startup select, registration/selection sealed at world/component creation, legacy registration cannot override selected plugin. Expose unique public 2D/3D register/select/list/getCapability/checkCapability APIs and adapter types via framework exports; CubeCollider alias exact BoxCollider constructor, no new ccclass. Selected plugin missing slot warns and throws PhysicsCapabilityError in debug/release; legacy missing paths preserved, 2D joint builtin predicate checked per call instead of cached. Adapter-present not operation-level conformance. SoftBody2D/3D, Cloth, Cloth2D, Rope/Deformable/Fluid and Vehicle3D diagnostics not-integrated; warning and false, no solver or components yet. PH7–PH10 roadmap and plugin guide document typed deformable ports, coupling, editor warnings and required build rejection, topology/render/cooking, platform/feature clipping. Node tests exercise real selectors with stub engine imports, version/selection, immutable wrapper, actual factories, unsupported warnings/errors in release, legacy compatibility; CI added. New CI pending; no full TS build, actual game startup/serialization/solver tests or editor UI; startup selection only, existing legacy switches not rewritten, native/WASM acquisition and feature clipping not implemented; no dependency/tag/release. Next PH0 upstream pins, PH1b lifecycle and operation-level capability, Editor scene/build diagnostics. Rendering SP3e.11 depth/stencil deferred this turn.

## PH1b.1 — Operation capability contracts and adapter lifecycle primitives (2026-12-06)
Prior 50edd2a CI 47671035896 Vulkan passed; two selector tests passed, two failed because stripTypeScriptTypes discarded fixture nonce comment and identical data URI shared module state; Windows matrix cancelled. Fix executable nonce in test harness. Add optional typed immutable operations manifest on plugins, validate known boolean claims and required adapter, cannot declare unsupported integration (softBody/cloth/coupling). Operation diagnostics distinguish declared-supported (not conformance), unsupported, undeclared, not-integrated; get/check APIs exported; explicit plugin query dispatch guarded in PhysicsSystem 3D raycast and sweep variants, PhysicsSystem2D raycast/testPoint/testAABB, RigidBody enabling CCD; missing/undeclared warn+throw, legacy dispatch unchanged. CubeCollider capability alias matches same BoxShape. New physics-shared/world-lifecycle.ts bounded opaque generation handles, foreign/stale/copy rejection, invalidate before disposal, quarantine failed disposal slot, close attempts all cleanup; fixed-step bounded catch-up, fractional alpha, pause/reset, queued post-step mutations, reentrancy guard/fault state and close. Pure opt-in adapter helpers, NOT integrated into legacy PhysicsSystem scheduling or native FFI; no numeric native handle ABI, multi-world scene ownership, transform sync or solver conformance yet. New Node regression tests for declaration/guard and lifecycle. No new solver, dependency, Editor code or release; CI pending, full TS/game test not run. Next PH0 immutable upstream source lock/smoke build, PH1b.2 actual V2 world integration and more operation coverage, PH4/5 editor/build validation; Rendering SP3e.11 still pending.

- PH1b.1 CI follow-up: 0a13a8c CI 47671733016 Linux all ten physics tests passed; Windows four lifecycle tests passed but selector harness failed duplicate EDITOR declaration because import stripping expected LF on CRLF checkout. Normalize CRLF to LF before transforming selector fixture, retain all assertions. No runtime changes; follow-up CI pending. No tag/release.

## PH0.1 — Immutable Box2D/Box3D core source preparation and native smoke (2026-12-06)
Prior Engine 9965c3b CI 47671843052 passed all; Editor 8034f2c CI 47671111897 passed. Resolve upstream release v3.2.0 Box2D 178495ba35695aefe9c321e569d2277f06db3b90/tree 896c9d1b236ccad344abcd2b857e124da5283984 and v0.1.0 Box3D 8441b4a06d6d09dcfb0b0f704df4d847d1437b92/tree 34c54538c7040f3a444143b8320535f727876cdd. Both MIT; Box3D core Verstable MIT header retained; Sokol Zlib sample notice checked but samples excluded, Tracy profiling off. Box2D 3.2 removes mouse joint, changes joint frames/motion locks/contact API; do not advertise legacy joint parity. New native-extension/physics/upstream-lock.json and scripts/physics/prepare-native-sources.cjs extract only CMakeLists/LICENSE/include/src from pinned Git objects (not mutable checkout), verify commit/tree and notice blobs, bounded git cat-file batch plus per-blob identity, fresh directory and ordered SHA256 inventory receipt. This is not independently pinned archive SHA256; full notices/distribution audit and toolchain pin for reproducible binaries pending. CMake isolated scalar single precision, no samples/tests/profile/fetch, two native C17 smoke executables gravity and circle/sphere on ground, 180 fixed steps, settle/velocity and destruction validity checks. Separate physics-native.yml matrix Linux/Windows explicit checkout pins and build/CTest, CI pending. No production native/JSB/WASM adapter, default switch, vendor source or releases. CMake assumes trusted unmodified prepared source; no independent rehash on configuration. Next PH0.2 validate CI and source receipt verification, PH1b.2 integrate V2 world lifecycle and PH2 Box2D adapter; rendering SP3e.11 still pending.

## PH0.2 — Pinned prepared-source verification (2026-12-06)

Engine c477503: V2 CI 47673078472 and native CI 47673078520 passed; Linux and Windows each passed both solver smoke tests and independently produced identical core inventory SHA-256 values (Box2D 86 files; Box3D 97 files). Pin those exact digests/counts in upstream-lock.json. The offline verifier recomputes the sorted path/byte-length/SHA-256 inventory from disk against the checked-in lock, checks receipt metadata against actual bytes, rejects missing/extra files, links/junctions, nonregular files and over-limit input. Extraction verifies before success; CMake requires Node and runs the verifier before either upstream add_subdirectory; CI runs the verifier and five regression cases (including source plus forged receipt) on both OSes. New CI pending; no claim of a production solver, independent archive checksum, reproducible binary, or protection against concurrent modification after verification. Prepared source and build directories must remain trusted and unmodified during configure/build. No native/JSB/WASM runtime integration, Editor changes, dependency update, tag or release. Next PH1b.2 adapter-owned world integration, PH2 real Box2D adapter, PH3 experimental Box3D, PH4/5 editor/target gates; SP3e.11 depth/stencil still pending.

## PH1b.2a — Adapter-owned world composition (2026-12-06)

Previous Engine 6caba913: feature-plan CI 47674674434 and pinned native physics CI 47674674373 passed. Add PhysicsWorldOwner<W,R> and synchronous PhysicsWorldPort<W> to physics-shared/world-lifecycle.ts, public dimensional aliases Physics2DWorldOwner/Physics3DWorldOwner and port/handle types. An IPhysicsWorld implementation composes the owner: port creates/destroys native world; resource factories return owned objects and per-resource disposers; bounded generation handles reject stale/foreign/copies; idle-only creation/query, FIFO deferred mutation/destroy during a fixed tick, fail-closed solver/mutation errors, idempotent reverse-registration resource teardown then world teardown even if a disposer fails. Parent-first registration/child-first explicit destruction is adapter responsibility, not an automatic dependency graph. PhysicsFixedStep.stepOnce executes exactly one external tick and drains commands without a second accumulator (current Engine PhysicsSystem2D/3D already schedules fixed ticks). Six new Node regressions in existing lifecycle suite. Existing selectors and PhysicsSystem implementations unchanged; no automatic scene unload, native resource mapping, actual solver adapter, event/transform batching, unit conversion or native FFI ownership yet. Callback contracts are trusted synchronous; no guarantee against retained native references, and nested/async operations are not supported. CI pending. Next PH1b.2b native Box2D adapter bridge and lifecycle wiring, explicit scene teardown and system scheduling/transform/event conformance; PH3 Box3D remains experimental. No Editor/Dashboard change or tag/release.

## PH1b.2b.1 — Native Box2D V3 bridge ABI (2026-12-07)

Previous Engine 48d5573: feature-plan CI 47675158745 and native physics CI 47675158796 both PASS. Add isolated C++17 Cocos::Box2DBridge static target with C-compatible ABI v1 (box2d-bridge.h/.cpp), exact pinned Box2D 3.2.0 API. Explicit context create/destroy, bounded preallocated body+shape slots/free list, process-unique monotonic world cookie and generation-tagged handles, stale/foreign/wrong-kind rejection, no raw upstream IDs; explicit child-before-parent destruction (body with live shapes returns dependency status), world destruction releases remaining upstream objects, caller pointer cleared. Static/kinematic/dynamic body, centered circle/box, density, linear velocity, one external fixed tick with explicit solver substeps, batch position/velocity/rotation read (all handles validated before output), finite bounded arguments, structured statuses. Single-threaded trusted host context pointers and output buffers; no safety against arbitrary pointers/aliases, solver internal allocation failures/assertions, or concurrent use. Native bridge smoke uses C caller, real falling circle/ground and batch read, invalid arguments, capacity, dependency, wrong-kind, cross-world, stale/recycled handle, independent second world and cleanup. Added CTest to existing Linux/Windows workflow. New CI pending, no local native compile, no JSB/WASM exports, TS WorldOwner wiring, transform conversion, events, query, joints, sensors, CCD or game backend registration yet. Next PH1b.2b.2 typed host port and explicit lifecycle integration; PH2 expand native/WASM solver conformance. Box3D experimental unchanged. No Editor/Dashboard changes, default switch, dependencies, tags or release.

## PH1b.2b.2 — Typed Box2D V3 host world and unit projection (2026-12-07)

Previous fcb4261 feature-plan CI 47733976362 and pinned native physics CI 47733976356 passed. Add Physics2DHost<W> synchronous ABI v1 projection and Box2DHostWorld<W> composition with PhysicsWorldOwner; public exports through 2D framework. Exact uint64 world cookie split into two uint32 words, validated/frozen native handle snapshots, duplicate live token and foreign cookie checks, no raw Box2D IDs. Explicit unitsPerMeter, game-space gravity/position/velocity/extents to meters, radians, density kg/m² unchanged; bounds align native bridge and float32. Parent/child tracking and preflight dependency/wrong-kind/foreign/stale checks, one external fixed tick, native status errors fault world, explicit cleanup still allowed. Owner readResources validates entire batch before a single host read, count/finite/rotation validation and detached immutable game-space snapshots. Six Node regressions with fake host, wired to Linux/Windows feature-plan CI. This is a typed host contract, NOT an actual JSB/WASM marshal implementation or IPhysicsWorld/scene integration; trusted synchronous host owns pointers and native status projection. No actual solver called from TS yet; native prior smoke passed separately. Reentrant host callbacks are rejected; no asynchronous API or automatic scene lifecycle. Next PH1b.2b.3 real binding (prefer standalone WASM or Node native test host), verify real solver roundtrip, then PH2 component adapter, transform sync, query/contact/joint/CCD, platform gates. No editor/dashboard change, default switch, tags or release. New CI pending; no full local TypeScript build.

## PH1b.2b.3 — Real TypeScript-to-native Box2D integration probe (2026-12-07)

Previous ace3cb0 feature-plan CI 47738160296 and pinned native CI 47738160282 passed. Add opt-in Linux-only C++17 Node-API addon (NAPI v8), links exact Cocos::Box2DBridge and pinned Box2D, no npm dependencies. Test-only main-thread synchronous transport outside game feature graph, explicit absolute addon path, tagged/wrapped native context with finalizer and idempotent explicit destruction; numeric validation, exact split uint64 handles, bounded Uint32Array batch, native status projection. CMake uses matching local Node headers (official Node distribution), PIC solver, module suffix .node; native workflow enables probe on Linux only; Windows retains native C smoke and TypeScript fake-host tests. Real test instantiates existing Box2DHostWorld (not rewritten) and tests 180 gravity/collision steps, game-unit position/velocity/rotation, batch order and snapshot, stale/dependency checks, kinematic motion, two independent worlds, explicit teardown, raw C ABI status/capacity/generation/closed context through Node. CTest gate must execute, no fake fallback. New CI pending; no local compile/run. Trusted test transport only (not hardened for arbitrary native addon callers, concurrent worker environments or hostile JS); finalizer is fallback, explicit close is required. No WASM/JSB runtime binding, IPhysicsWorld component integration, scene lifecycle, contact events, queries, joints, CCD, mobile or hardware qualification yet. Next PH1b.2b.4/PH2 portable WASM binding and actual engine adapter, then transform writeback and events. No Editor/Dashboard change, default switch, tag or release.

## PH1b.2b.4a — Portable scalar wasm32 Box2D host (2026-12-07)

Previous 044b1ee feature-plan CI 47738977845 and native CI 47738977895 passed; Linux 4/4 CTest incl actual TS/Node-API/Box2D, Windows 3/3 native CTest. Add flat C-compatible wasm32 wire wrapper with pointer/scalar arguments, four little-endian uint32 handle words, six float32 state words, bounded batch, no struct-by-value or i64 marshaling. Add exported Box2DWasmHost implementing existing Physics2DHost with explicit initialized Emscripten module, module-local opaque context identities, one host/module, synchronous guard, aligned bounded scratch allocations freed in finally, fresh HEAPU8/DataView after growth, explicit close, no dynamic download or legacy fallback. Optional CMake ES module + WASM target (scalar, single-thread, memory growth 16–256 MiB), CI Linux emsdk checkout 62a853c version 4.0.10, pinned upstream receipt verified. Three real WASM Node tests exercise existing TS WorldOwner, 180-step collision/readback, raw statuses and scratch tracking, independent worlds and actual memory growth. CI pending; no local compiler or execution, no browser/device/game acceptance, no JSB, no production module acquisition/integrity policy, component adapter, contact/query/joints yet. Trusted module and pointers only; explicit teardown required, no finalization guarantee. Next PH1b.2b.4b real browser smoke and WASM packaging, PH2 actual IPhysicsWorld and gameplay component adapter. No Editor/Dashboard change, default switch, tags or release.

## PH1b.2b.4b — WASM export correction and browser/package gate (2026-12-07)

Previous e56d298 feature-plan CI 47739970576 passed; native CI 47739970514 Linux/Windows native jobs passed, WASM compile/link passed but all 3 Node WASM tests failed at constructor with "Expected non-shared Box2D WASM memory". Explicitly export HEAPU8 via Emscripten EXPORTED_RUNTIME_METHODS; retain non-shared memory validation, no fallback or skipped tests. New package-box2d-wasm.cjs stages exact .mjs/.wasm/Box2D MIT LICENSE in fresh directory, verifies prepared source, bounds files, validates WASM, emits version/ABI/target/source/toolchain/memory metadata and SHA-256 inventory + manifest digest. Verification requires trusted expected manifest digest, recomputes exact inventory; metadata records configured build settings, not independently attested compiler output. New Linux Chrome test serves only verified package bytes over loopback, imports actual TS host/owner and compiled ES module, requires actual .wasm fetch, 180 collision ticks, two isolated worlds, memory growth, readback/stale/foreign/cleanup; also negative digest/tamper test. CI required after existing three Node WASM tests. New CI pending, no local compiler/browser run; no claim WASM or browser accepted yet. Build-local integrity only, no signed remote delivery, production runtime loader, component adapter or target qualification. Node only test/build tooling. Next confirm corrected WASM and browser CI then PH2 component adapter / transform writeback; PH3 Box3D remains planned. No Editor/Dashboard change, no release/tag.

## PH2a — Scene controls and transform synchronization seam (2026-12-07)

Previous 99f7043 feature-plan 47741941887 and native/WASM/browser CI 47741941868 passed: Linux 4/4, Windows 3/3 CTest, Node WASM 3/3 (resting y=15.997721672058105, vy=0), Chrome package/browser 2/2 (y=15.997751235961914, vy=0). Add additive ABI v1 set_gravity, set_allow_sleep, set_transform (finite bounded native inputs; explicit transform wakes non-static bodies), Node and wasm32 projections, WorldOwner.mutateWorld, HostWorld supportsSceneControls and game-unit controls; older host without controls explicitly rejects the new calls. WasmHost requires new exports, regenerate old WASM packages (ABI number unchanged for additive C API, runtime feature detection required). Add Physics2DSceneSync public adapter-side composition seam: scene/solver authority, snapshots, changed-only scene writes, batch solver readback, explicit attach/detach/clear and reentrancy guard; no automatic body lifetime, no atomic transaction across multiple writes, callback failures propagate. Attach assumes initial scene pose already matches created body; solver-authoritative body edits need explicit setTransform; scene-authoritative kinematic motion/teleport policy is not full gameplay conformance. PhysicsSystem2D passes gravity in meters whereas HostWorld accepts game units: future IPhysicsWorld must convert exactly once using PTM ratio. Added real controls regression in native and WASM roundtrip, exercised browser controls, two scene seam unit regressions in feature CI. New CI pending, no local full TS build, no IPhysicsWorld registration or actual Cocos Node/Component adapter yet. Next PH2b concrete world/body/box/circle adapters with explicit capabilities and lifecycle, scene node transforms and settings; follow with filters/materials, contacts, sensors, joints, queries, CCD and full engine acceptance. No Editor/Dashboard change, default switch, tag or release.

## PH2b.1 — Concrete IPhysicsWorld and adapter resource lifecycle (2026-12-07)

Previous 60b6af1 native/WASM/browser CI 47743798952 passed; feature-plan 47743799036 failed only on exact angle assertion (0.19999999999999998 vs 0.2), Windows planner cancelled by matrix fail-fast. Use tolerance for angle assertion, keep exact position assertion. Add Box2DPhysicsWorld implementing IPhysicsWorld and public experimental world-only plugin descriptor cocos.box2d-v3-world (explicit opt-in, no automatic selection; RigidBody/BoxShape/CircleShape constructor slots intentionally absent and registry rejects them). Engine gravity meters/s² to HostWorld game units via existing PTM constant, fixed tick forwarded once, legacy iteration arguments not mapped to V3 solver substeps. Adapter-side body/centered shape create/destroy, identity validation, explicit child-first dependency, attach/detach scene binding, initial pose snapshot, static scene authority, dynamic/velocity-driven kinematic solver authority, explicit teleport/velocity, close idempotently clears bindings then world. Query/debug/animated unsupported with explicit exceptions, no silent fake results. Shared real Node and WASM conformance fixture exercises concrete world 180 steps, scene edits, kinematic motion, teleport, dependency, stale/foreign, unsupported operations, descriptor and close. Test loads actual TS via Node strip types, substitutes only existing PTM constant, not full engine compilation/Director acceptance. New CI pending; no local full build. Still not concrete IRigidBody2D/IBoxShape/ICircleShape components, no auto scene unload/selector world teardown, no material/filter/offset/scale/enable/type/force/angular/awake APIs; no production selection recommendation. Next PH2b.2 native body configuration and activation, concrete component adapters with explicit unsupported settings and safe lifecycle. No Editor/Dashboard changes, default switch, release or tag.

## PH2b.2a — Native body controls and activation lifecycle (2026-12-07)

Previous a618c4d feature-plan 47747939658 and native/WASM/browser 47747939553 both passed. Add additive C ABI v1 property command (nine stable codes) and detached 11-word properties readback across C++ bridge, Node-API and wasm32, typed Physics2DBodyControl/Properties and optional host capability. Native b2Body_Enable/Disable retain body/shape handles; awake, sleep permission, linear/angular damping, gravity scale, angular velocity, bullet flag and fixed rotation via b2MotionLocks (preserves linear locks); mass/inertia and real native flags read back in SI/radians. Validate finite bounds/boolean values/handle kind, reject expected disabled/static awake/angular and fixed-rotation velocity dependency at TS preflight, retain native status checks; explicit sleep requests obey upstream solver island rules. SceneSync active flag suspends reads/writebacks on disable, resumes on enable (static edit detected from last pose; dynamic/kinematic solver authoritative; no velocity restoration guarantee). Concrete IPhysicsWorld exposes controls, no new gameplay adapter slots or automatic registration. Rebuild WASM due to required exports; older abstract host retains prior operations. Shared actual Node/WASM world fixture adds one regression for native flags, mass, lock, validation, disabled simulation, re-enable and shape identity. CI pending; no local native compile/full TS build. Bullet flag is exposed but CCD behavior not qualified, runtime type changes/force/impulse/center queries, material/filter/offset/scale, component lifecycle/order, actual IRigidBody2D/IBoxShape/ICircleShape and scene unload remain pending. Next PH2b.2b implement missing body operations and concrete rigid body adapter, then collider adapters. No default change, Editor/Dashboard changes, tag or release.

## PH2b.2b.1 — Native rigid-body dynamics and coordinate queries (2026-12-07)

Previous 67be776 feature-plan CI 47749991208 and native/WASM/browser CI 47749991294 passed. Add additive C ABI v1 commands (six action codes: force at point/center, torque, linear impulse at point/center, angular impulse; seven vector query codes: local/world vector, local/world point, local/world center, world point velocity). Real pinned Box2D APIs, no synthetic results. Node-API and wasm32 wire projection, typed discriminated TS actions/queries, HostWorld and concrete IPhysicsWorld expose capabilities and operations. SI force/impulse/torque untouched, positions/vectors/point velocities converted exactly once via PTM ratio, angular quantities rad/s, centered impulse uses actual center-of-mass API. Finite bounds, boolean wake, canonical unused wire fields, native handle/kind/dependency status and TS preflight for enabled dynamic bodies; wake=false and locked-axis behavior obey solver, not guarantee of application. Query output finite and immutable; no raw pointer exposure. Shared real native/WASM integration test covers all six actions and seven queries, expected mass/inertia response, off-center torque, SI/game-unit conversion, disabled/static/foreign/invalid rejection. CI pending, no local build. Old WASM module must be regenerated (new exports required). Concrete IRigidBody2D/ICollider adapters remain absent, runtime type switching and animated body/disabled velocity restoration, component lifecycle ordering, full engine typecheck, contacts/material/filter/CCD/query broadphase/joints remain pending. Legacy RigidBody2D linear velocity is SI while HostWorld velocity is game units; future component adapter must explicitly convert at that boundary. Next PH2b.2b.2 concrete rigid body adapter with lifecycle and runtime type policy, then collider adapters. No backend default switch, Editor/Dashboard change, tag or release.

## PH2b.2b.2 — Concrete IRigidBody2D adapter and native type changes (2026-12-07)

Previous d7ec478 feature-plan CI 47760605671 and native/WASM/browser CI 47760605705 passed. Add actual Box2DRigidBody implementing IRigidBody2D, dependency-injected world and after-step lifecycle scheduler; experimental explicit plugin factory cocos.box2d-v3-rigidbody supplies PhysicsWorld + RigidBody slots via PhysicsSystem2D, no collider slots or default selection. Read initial serialized velocity via internal RigidBody2D snapshot (avoids getter recursion); reconcile deferred initialize/enable/disable/destroy, skip abandoned allocation, preserve handles, cache/reapply requested linear/angular velocities on re-enable subject to solver sleep/locks; child-first explicit teardown. Node world XY and planar Z rotation, preserve world Z, static scene authority and dynamic/kinematic solver authority. SI component velocity <-> game units exactly once, coordinate queries retain game units, forces SI; body controls and all IRigidBody2D action/query methods delegate to existing world. Native additive set_body_type C/Node/WASM/TS capability updates body type and scene authority without rebuilding shapes. Animated rejected (including legacy component mapping), component type setter rolls back on synchronous adapter rejection. Shared native/WASM fixture exercises concrete class with structural component/Node fixture, deferred lifecycle, units, impulse, disable/re-enable, type changes and stale lifecycle; not full Cocos Director/selector integration or typecheck. New CI pending. New WASM exports require rebuild. Limitations: static/dynamic Node edits follow current scene authority policy, no automatic dynamic teleport on direct Node edits, planar transforms only, no runtime bullet setter hook, no default optional-out allocation, no contact callbacks or collider slots; child-first component destroy ordering and full scene unload still pending. No production backend recommendation. Next PH2b.3 concrete box/circle collider adapters (including geometry offset/scale/material/group and lifecycle coordination), full Engine compile/scene acceptance. No Editor/Dashboard/default changes, tags or release.

## PH2b.3a — Configured collider geometry/material foundation (2026-12-07)

Previous 73519f4 feature-plan CI 47770845268 and native/WASM/browser CI 47770845324 passed. Add additive ABI v1 configured circle/box with body-local offset, density (including zero), friction and restitution; Box2D 3.2.0 b2MakeOffsetBox and b2Circle.center, real shape material getters; reuse shared native slot/parent allocation, keep old centered shape calls/defaults unchanged. C/Node-API/WASM/HostWorld/IPhysicsWorld projections with explicit optional host capability, bounded complete local geometry, material validation and immutable native readback. New pure collider-geometry helper projects same-node planar shape from size/radius/offset and absolute world scale matching legacy shape creation (circle radius uses abs(scale.x)); computes world center/corners/geometric bounds from applied descriptor + body pose, not native broadphase AABB. No shear, ellipse, or child-to-parent transform support. Actual Native/WASM fixture checks offset mass and COM, collision, material readback, scale/rotated bounds, zero density, invalid inputs, stale/foreign and cleanup. New CI pending; no local native compile/full engine typecheck. Regenerate old WASM packages for new exports. This is PH2b.3a foundation only; no IBoxShape/ICircleShape slot registration yet. Next PH2b.3b component lifecycle with same-node body association, standalone static body, explicit apply/scale changes and child-first destroy coordination; then filters, sensor/contact events, broadphase queries/debug and full scene acceptance. Material limits density 0..10000, friction 0..10, restitution 0..1 are chosen bridge bounds; legacy default material remains untouched. No Editor/Dashboard/default change, tag or release.

## PH2b.3b — Concrete Box/Circle collider lifecycle (2026-12-07)

Previous 0c7d6dc feature-plan CI 47772123073 and native/WASM/browser CI 47772123140 passed. Add Box2DCollider shared lifecycle and concrete IBoxShape/ICircleShape with injected world, scheduler, same-node rigid body resolver and default-group policy; explicit experimental cocos.box2d-v3-components plugin offers World/RigidBody/BoxShape/CircleShape, prior factories untouched. Before scene sync, reconcile pending collider association and scale changes; wait for existing rigid component initialization, create dedicated static body when no rigid exists, release shapes before parent destruction through registered callbacks and rebind after component removal. Enable/disable/destroy use existing after-step scheduler; apply creates replacement before deleting old (requires spare slot, no atomic native geometry replacement; failed validation keeps prior shape). World points/center/radius and geometric AABB use applied descriptor + solver pose; disabled shape yields empty geometry. Explicit reject sensor, nondefault group/default-group collision disabled, enabled contact listener; filters/events still pending, no production recommendation. Runtime scale changes trigger rebuild, geometry/material edits require apply; same-node planar only, no zero extent or shear, no native broadphase AABB. Real Native/WASM integration fixture tests actual adapters with structural engine values, deferred ordering, mass, apply/scale, stale handles, disable/re-enable, body-first teardown, standalone movement and unsupported diagnostics. CI pending; no local full Engine typecheck/Director scene acceptance; direct dynamic Node edits and automatic world teardown remain pending. Dedicated static body per standalone collider costs one additional slot; changes to association may require recreation and are not transactional. Next PH2c filters/sensors/contact event pipeline and actual Cocos scene/typecheck gate. No editor/dashboard/default change, tag or release.

## PH2c.1 — Collision matrix and runtime native shape filtering (2026-12-07)

Previous c63dc1c feature-plan CI 47775006728 and native/WASM/browser CI 47775006643 passed. Add additive C ABI v1 set/read shape filter, native b2Shape_SetFilter/GetFilter, canonical uint32 category/mask zero-extended to Box2D uint64, groupIndex=0, low-level readback intentionally projects low 32 bits (legacy default masks may have upper bits). One category bit required, mask zero valid, no implicit all-collide fallback. Node-API and wasm32 exact integer projections, typed HostWorld and IPhysicsWorld support flag and validated handle ownership. New pure collision-filter helper preserves legacy same-node body group inheritance for default collider group, explicit override, signed matrix keys incl bit 31, rejects invalid/missing matrix rows. Experimental component plugin requires filter capability; creation/rebuild applies filter before simulation, runtime group/body group/matrix edits detected during scene preparation and update existing shape only when changed (no geometry rebuild). onGroupChanged schedules reconciliation. Native solver decides bilateral masks; no groupIndex overrides. Real Native/WASM fixtures add high-bit roundtrip, one-sided mask pass-through, runtime mask restores collision then removes contact, invalid/stale/foreign checks, stable component handles and matrix/group edits. New CI pending, no local full compile or Director/Scene acceptance. Explicit unsupported sensor/contact listener remain; no event delivery yet. Shape creation and filter application are separate synchronous operations, not an atomic native transaction; faulted world cleanup remains owner responsibility. Polling at scene sync, no automatic updates if manual stepping bypasses scene sync. Rebuild WASM for exports. Next PH2c.2 sensor creation + native event extraction and safe dispatch, then query/joint/CCD. No default change, Editor/Dashboard modification, tag or release.

## PH2c.2a — Native sensor shapes and bounded step event snapshots (2026-12-07)

Previous f399832 feature-plan 47776061492 and native/WASM/browser 47776061552 both passed. Add additive ABI v1 sensor shape creation (same geometry/material descriptor layout, real b2ShapeDef.isSensor), explicit one-time event capture opt-in before shapes, bounded preallocated native buffer 1..4096, capture immediately after b2World_Step. Enable sensor/contact flags on newly created shapes in opt-in worlds; sensor events require both shapes enabled. Four event kinds, stable shape handle pairs with generation/world cookie; sensor A is sensor, B visitor; native userData points to stable bridge slots, validate b2Shape_IsValid and matching native ID before mapping; destroyed participants omitted, no fabricated end events. Snapshot replaced each tick, repeatable reads, overflow rejects entire snapshot (simulation already stepped; not transactional); preserve order within upstream arrays only. No transient b2ContactId, pointers, manifold or callbacks exposed. Node-API and WASM wire uses nine uint32 words per event; typed HostWorld and IPhysicsWorld explicit enable/read, native-to-public shape identity map, skip stale participants if destroyed after capture. Sensor can be created through low-level configured descriptor sensor:true, even without capture; no Collider2D.sensor integration yet, component plugin still rejects sensor/contact listener until dispatch semantics are qualified. Real Native/WASM fixtures exercise pass-through, one begin/end overlap, real contact begin, repeatable immutable snapshot, stale/reused handle rejection and overflow. CI pending, no local compiler/full engine typecheck. No guarantees about fast sensors, cross-array chronology, destruction end events, pre/post solve/manifolds or delivery across multiple fixed steps. Rebuild WASM exports. Next PH2c.2b event dispatch immediately per fixed tick, collider registry, listener policy, safe deferred mutation and destruction semantics; then actual component sensor support and full Scene gate. No Editor/Dashboard/default change, tag or release.

## PH2c.2b — Component sensor and per-tick begin/end dispatch (2026-12-07)

Previous 8535a8d feature-plan 47777722963 and native/WASM 47777722901 failed: new shape registration used expression callback returning Map from Map.set, violating WorldOwner's intentional undefined-only synchronous callback contract. Native Windows CTest passed; Linux/WASM runtime regressions blocked browser gate. Fix callback to explicit void block, keep guard unchanged. Add Physics2DContactDispatcher and begin/end-only IPhysics2DContact snapshot (event-time isTouching, real collider pair and sensor/contact kind; manifold, friction/restitution/tangent mutation, disabled flags throw on unsupported use, getImpulse null outside PostSolve). Per-tick dispatch outside native/world mutation gate before snapshot overwrite, guard nested step/sync/close; registry by opaque handle, recheck both participants and listener policy before each delivery, remove on shape destroy, skip stale/disabled/destroy-requested participant; no synthesized destruction end. Component plugin enables capture at world creation and requires native sensor/events capability; collider sensor flag passed into shape descriptor, sensor toggles rebuild, legacy enabledContactListener gates per-collider events and global emit if at least one eligible recipient and pair remains live. Standalone collider has no RigidBody listener, same legacy policy. Existing after-step component lifecycle scheduler remains (auto simulation defers to end of frame; immediate low-level mutations after native step are safe, no native callback). Listener exceptions propagate; no promise of full engine scheduler recovery or complete event delivery after exceptions. Real Node/WASM fixture exercises per-tick begin/end, sensor toggle, listener gating, payload unsupported diagnostics, reentry and destroy during callback. No ABI export changes this turn. New CI pending, no local full engine build/Director test; sensor native correctness from previous failed run not yet confirmed. End on destruction and manifold/pre/post solve still unsupported, contact snapshot is not live. Next verify CI, then PH2c.3 contact manifold / destruction policy or query milestone. No default change, Editor/Dashboard edits, tag or release.

## PH2c.3a — Contact begin world manifold snapshot (2026-12-07)

Previous 5dc62ce feature-plan 47793841156 and native/WASM/browser 47793841176 passed, including regression fix and component sensor/event tests. Add parallel ABI v1 ccb2_read_step_manifolds and wasm32/Node-API flat nine-float rows, leaving old ccb2_step_event layout and nine-uint32 event wire unchanged. Capture only valid real contactBegin using b2Contact_IsValid/GetData, verify matching shape pair, normalize orientation to event A->B by sign, require finite unit normal and up to two points; reconstruct midpoint of world anchors from current centers of mass using b2OffsetPos. These are post-step reconstructed positions, can trail actual impact; separation is solver value, not recomputed from projected geometry. Preallocate bounded parallel buffer at event opt-in with all-or-nothing allocation; absent geometry (sensor/end/stale contact) has count zero, no invented manifold. TS optional host readStepManifolds validates row alignment, count, kind, finite values, normal; convert points/separation meters->game units only, normal unchanged, deep immutable event snapshot. Physics2DContactSnapshot.hasWorldManifold and getWorldManifold returns detached Vec2 arrays matching legacy API; local manifold/getImpulse/override/PreSolve/PostSolve remain unsupported (getImpulse null outside PostSolve), sensor/end throw for manifold. Existing custom host without optional manifold method still works; official WASM needs rebuild for new export. Tests extend actual native/WASM circle-floor and box-floor geometry, normal direction, one/two points, sensor absence, snapshot detach/mutation, later tick stability. CI pending, no local full compiler or Director/Scene acceptance. Destruction END policy unchanged (no synthetic end, stale dropped); next PH2c.3b balanced lifecycle/end policy and exception-safe scheduler, then queries. No default/editor/dashboard changes, tags or release.

## PH2c.3b — Contact lifecycle ledger and exception-safe step scope (2026-12-07)

Previous 2c9ed7d feature-plan CI 47794669001 and native/WASM/browser CI 47794668885 passed. Add bounded symmetric active pair ledger (max 65,536 by default, explicit fault on overflow) keyed by opaque public handle identity, deduplicate repeated begin/unmatched end, preserve original begin orientation, track attempted recipients. Retire on shape unbind or native body disable; logical component body disable/destroy suppresses immediate subsequent callbacks. At next dispatch terminate previously observed pairs whose participants retired/inactive, synthetic END marked endReason='lifecycle' (native END marked 'native'); no fake manifold, only previously notified still-active listener recipients, global END only if global BEGIN attempted and at least one endpoint remains live. No callbacks during native destruction/close; retired counterpart is only component identity, not a live resource. Existing native END for known pair handled before new BEGIN; no cross-array chronological guarantee. Listener exceptions collected while remaining eligible deliveries proceed, throw Physics2DContactDispatchError after processing; ledger not replayed. PhysicsSystem2D shared step scope now uses finally to reset stepping, consumes attempted automatic tick before backend call (prevents replay after post-step failure, does not guarantee solver advanced on failure), attempts delayed task drain and scene sync even when step throws, retains newly enqueued tasks for later scope, attempts remaining tasks after individual failures, aggregates errors without swallowing; manual step also defers lifecycle/drains and rejects reentry, no extra manual scene sync. BEFORE/AFTER normal ordering unchanged, AFTER not emitted on failed scope. Legacy backend normal frame behavior preserved except nested delayed tasks no longer discarded and manual mutation now deferred. Unit tests for dedup/reversed ends/retirement/recipient errors/cap and step scope, actual native/WASM fixture for disable/re-enable/rebuild/exception and callback destruction. New CI pending; no full engine compile or actual Director scene integration. Limitations: no END if world closes, both endpoints retired, listener disabled, or no observed BEGIN; lifecycle END delayed until next tick, no global delivery for suppressed BEGIN; same-tick native event order not fully reconstructible; active ledger cap faults dispatcher and requires close; native failure is not recoverable by scheduler alone; pre/post solve and local manifold still unsupported. No ABI changes, Editor/Dashboard/default changes, release or tag. Next PH2d.1 real raycast/point/AABB queries and full Engine typecheck gate.

## PH2d.1 — Native raycast / point / AABB query foundation and component projection (2026-12-07)

Previous 77db4a4 feature-plan 47799344863 and native/WASM/browser 47799344940 passed. Add additive C ABI v1 query_shapes, bounded 1..4096 results and stable shape identity; native b2Shape_CastRay/TestPoint/GetBounds scan over bounded existing slots (O(world capacity), not native world broadphase). Deliberate legacy category-only query mask: Box2D world queries additionally use shape maskBits and could hide mask=0 shapes; include sensors and category-matching enabled bodies, ignore ray initial overlap, zero-length ray/zero mask empty, point exact native shape test, AABB intersects native shape bounds (not exact shape overlap). C ABI failure does not publish count; Node/WASM only publish successful complete result; overflow explicit, no partial list. WASM handles uint32 separate from float32 geometry. Host optional query method validates identity, count, duplicate/stale, normal/fraction and finite, PTM converts point once; sorted ray hits by fraction, immutable snapshots. Concrete world exposes low-level queryShapes and existing IPhysicsWorld raycast/testPoint/testAABB via collider binding registry (active only), AllClosest dedups collider, Closest/Any first sorted hit (Any is not early-out), All all hits, fixtureIndex 0 for current single-shape colliders. Component plugin advertises operations only if host supports queries; world-only/rigidbody descriptors unchanged; no scene sync implicitly, queries see current solver state. Actual Node/WASM fixture checks ray points/normal/fraction, all modes, high bit, zero collision mask, sensor, point precision, bounds, disabled and destroyed shapes, invalid input and overflow. CI pending; no local full compiler/Director acceptance, no broadphase optimization or query benchmark yet. New WASM export requires rebuild; older custom hosts remain supported without queries. Query overflow follows existing HostWorld error policy. Next optimize query traversal without losing category-only semantics, full engine typecheck/Scene acceptance, then joints/CCD/Box3D. No Editor/Dashboard/default changes, tags or release.

## PH2d.1b — Independent category-only dynamic tree and query benchmark (2026-12-07)

Previous 428fdf3 feature-plan 47802810667 and native/WASM/browser 47802810697 passed. Replace default native slot traversal with lazy independent Box2D public b2DynamicTree index; category bits only, no dependence on solver collision maskBits. Refresh after native step, shape creation/destruction, direct body transform, body type/enable and filter changes; reuse proxies for unchanged bounds/category, remove on disabled/destroyed shape, stable slot userData, validate proxy ownership and exact shared narrowphase. Ray traversal uses native tree ray, point/AABB tree overlap, final shape tests unchanged; sort by slot before return to preserve prior order and ray fraction ties. Query index allocated only on first nontrivial indexed query and destroyed with world. Add additive C diagnostic ccb2_query_shapes_profile with reference_scan option and refresh_slots/candidates/node_visits; same narrowphase, no partial count/stat publication on overflow. No change to existing query ABI, TS host or WASM wire. New native CTest query-index benchmark 400 shapes / 8192 slots, compares exact identity and geometry against scan, checks localized warm pruning, measures 300 warm ray queries (informational timings, no wall-clock speed gate), validates transform/filter/disable/step/reuse/overflow; native/WASM shared fixture adds invalidation regression. New CI pending; no measured speedup yet, no full engine compile or Director scene test. Cold or first-after-step query still scans capacity to refresh; additional tree memory, no guarantee improvement for one query per tick, no fast Any/Closest path or reusable transport buffer yet. Native shape bounds provide broadphase envelope in pinned scalar single-precision build; parity gate tests representative scenes, not proof of every solver motion case. Keep existing category mask and hit cap policy. Next verify benchmark output, improve refresh/live-set and transport allocation if justified, then full Engine typecheck/Scene acceptance and joints. No Editor/Dashboard/default change, tags or release.

## PH2d.1c — Live-shape query refresh and portable benchmark (2026-12-07)

Previous bba3d87 Feature Plan 47806122891 passed; native physics 47806122888 Linux and WASM/browser passed, Windows benchmark SEGFAULT (other 3 tests passed). No crash dump; suspected stack pressure from multiple 4096-element Result arrays/return temporaries on Windows. Replace benchmark hit storage with heap vectors; timed reference/index loop reuses same Result buffer, no per-query output allocation in measured loop. Dedicated verbose CTest step prints metrics even on success (previous Linux timing details hidden, no speedup claimed). Add preallocated dense live-shape slot list + per-slot reverse index, O(1) append/swap-remove, disabled shapes remain tracked for enable, reference scan unchanged. Refresh inspects live shapes rather than all reserved slots; warm index reuse unchanged. Stats refresh_slots semantics clarified. Example benchmark 400 live shapes / 8192 capacity requires 400 inspected on cold/post-step refresh and zero on warm query; these are asserted expected counts, not new observed metrics. Test middle/second removal, swapped slot, reuse and parity. Additional memory 4 bytes per reserved slot for dense list plus reverse index field; no allocation during create/destroy list updates. No API/wire changes, no TS changes. CI pending; Windows root cause not yet confirmed, no local compiler/benchmark run or full Engine typecheck. Refresh still O(live shapes) after step, includes static/disabled; no reusable WASM transport buffer or Any/Closest early-out yet. Next verify Windows fix + actual benchmark measurements, then prioritize Joint ownership/Distance Joint and Engine Scene acceptance rather than unmeasured optimization. No Editor/Dashboard/default change, tag or release.

## PH2d.2a.1 — Native dual-body joint ownership and rigid distance constraint (2026-12-07)

Previous 3c5f99c feature-plan CI 47808347522 passed; native workflow 47808344946 failed before jobs existed. Root cause verified in committed YAML: JS replacement-string suffix expansion from regex ending in dollar+quote duplicated wasm-smoke job and truncated commands. Restore exact bba3d87 valid workflow, use simple unanchored CTest name filters and literal callback replacement; single wasm-smoke job verified. Previous Windows SEGFAULT/heap-buffer fix still unqualified; benchmark timing not yet observed.

Add additive native C ABI v1 create/destroy/read/set-length rigid distance joint using pinned Box2D b2DistanceJointDef.base localFrameA/B and actual b2CreateDistanceJoint/GetCurrentLength/GetRestLength/SetRestLength/WakeBodies. Same world distinct enabled bodies at creation; at least one dynamic; bounded local anchors +/-100m, rest length 0.01..1000m, collide_connected boolean. Shared generation handle table gets Kind::joint with two parent indices, both body child counts increment only after successful native creation; body destruction rejects live joint even after removing shapes. Joint teardown destroys solver joint before decrementing both dependencies and recycling generation; world teardown delegated to Box2D. No change to existing C ABI layouts, capacity now counts bodies+shapes+joints. Native CTest real constraint with offset anchors, gravity, runtime length, same/wrong-kind/foreign/stale/capacity validation, both parent dependencies, reuse and teardown. No Node/WASM transport or HostWorld/component joint slots yet; official WASM build compiles bridge but joint calls not exported. No spring/rope/limit/motor or break events, no implicit static anchor, no full Scene/typecheck. CI pending; next verify Windows benchmark/workflow then PH2d.2a.2 Node/WASM + typed host/world dual-parent ownership, later concrete DistanceJoint component. No editor/dashboard/default changes, tag or release.

## PH2d.2a.2 — Distance joint Node/WASM transport and typed dual-parent ownership (2026-12-07)

Previous be2e27c native physics CI 47850981743 all jobs passed (Linux, Windows, WASM/browser), native distance constraint and Windows benchmark verified. 300 warm raycasts, 400 shapes, 8192 slots: Linux scan 11766us vs index 951us (12.37x); Windows scan 16615us vs index 743us (22.36x); both 6000 equal hits, candidates 2457600 -> 6000, tree node visits 17745, refresh 400 live slots then warm 0. Informational workload-specific results, not whole-frame performance. Feature-plan CI 47850981861 Windows and Vulkan passed, Linux shader-delivery-indexeddb.test.cjs timed out after 30 seconds (expected INDEXEDDB_PASS); no evidence joint caused it, left gate intact, rerun on next push.

Add four Node-API op codes 28..31, dispatcher args capacity 17 for 16-argument creation, WASM flat wrappers with two independently marshaled handles and two float state values. Required official WASM exports expanded; old custom Physics2DHost remains compatible through optional capability requiring all four functions. Public Physics2DDistanceJointDesc/State uses game units, host boundary meters. Shared WorldOwner joint resource tracks two BodyResources and decrements both only after successful native destruction, reverse-registration close releases joints before bodies, no extra raw pointers. Host tracks body enabled state after successful native changes and validates distinct, enabled, at least one dynamic, anchor/length and boolean before host invocation; expected invalid inputs do not fault world. PhysicsWorld tracks joint adjacency on both bodies, validates wrong-kind/stale/foreign handles, explicit child-first teardown. No automatic component joint lifecycle yet, no new plugin slot or capability claim. Native/WASM shared fixtures exercise actual offset distance constraint, PTM, length change, disabled/same/static pair rejection, wrong-kind/stale identity, two dependencies, close with live joint and old custom host support. New CI pending; no local full compiler/typecheck/Director scene acceptance. Rebuild WASM package for exports. Runtime body type/enable changes on existing joint still follow upstream behavior, not qualified for all cases; spring/rope/limit/motor/break events unsupported. Next PH2d.2a.3 concrete DistanceJoint2D component lifecycle and shared joint coordinator, including body-first teardown. No Editor/Dashboard/default change, tags or release.

## PH2d.2a.3 — Cocos DistanceJoint2D rope semantics and component lifecycle (2026-12-07)

Previous dc3c9f5 feature-plan 47854020981 and native/WASM/browser 47854021067 passed; IndexedDB timeout not reproduced, gate unchanged. Important compatibility finding: legacy DistanceJoint2D uses b2.RopeJointDef and maxLength, not a rigid distance rod. Do not map it to the rigid constraint from PH2d.2a.1. Add additive C ABI ccb2_create_rope_joint with same descriptor and shared resource ownership. Pinned solver uses enableSpring=true, hertz=0, enableLimit=true, minLength=0 (clamped to solver linear slop), maxLength=length, motor=false. Shared set_distance_joint_length updates rest and limits for rope; read rest_length means actual upper limit for rope. Node opcode32, official WASM export, optional custom host createRopeJoint and capability supportsRopeJoints (requires existing shared distance operations). Reuse HostWorld/PhysicsWorld two-parent creation and teardown. Rigid length semantics unchanged.

Concrete Box2DDistanceJoint implements IDistanceJoint, registered as DistanceJoint only for rope-capable component plugin. Same component anchor/connectedAnchor/maxLength/collideConnected, auto calculation sampled at creation/apply via component getter (legacy center-distance convention); runtime setter in game units updates same handle, retained until apply resets override. Deferred enable/start/disable/destroy/apply and scene preparation retry until both active endpoints resolve; body dependency registrations on both sides, release joints before body disable/destroy/type change; re-create on next scene prep if eligible. Null connectedBody creates dedicated static origin body (one extra slot per such joint, released on teardown); explicit disconnected/unready waits, no fallback to world origin. Invalid self or non-dynamic pair throws; no silent rigid substitution. Anchor/collide changes require apply; connected endpoint changes detected during preparation; rebuild is destroy-then-create after descriptor validation, not transactional if host fails. Native and Node/WASM fixtures assert slack no outward force, gravity at max length, runtime update, component lifecycle, deferred association, disable/re-enable, rebuild, body-first and origin resource cleanup. New CI pending; no local full typecheck/Director scene test. Solver minimum slop means near-zero rope length unsupported; current public length range 0.01..1000m. SpringJoint2D, hinge/slider/weld, break events, manual step without sync prep remain unqualified. Official WASM rebuild required. Next verify CI then spring/hinge milestones and full Engine scene acceptance. No Editor/Dashboard/default changes, tags or release.

## PH2d.2b.1 — SpringJoint2D and shared component joint lifecycle (2026-12-07)

Previous 3fe77b9 feature-plan 47862822101 and native/WASM/browser 47862822034 passed. Add additive native create_spring_joint/set_spring_tuning/read_spring_tuning, using pinned b2DistanceJoint spring mode with no limit/motor. Frequency in Hz 0..1000, damping ratio 0..10; frequency zero selects rigid distance (legacy behavior, not free/slack constraint). Tuning only accepted on spring handles, actual solver getters, wake both bodies on changes. Reuse distance length operations, dual-parent dependencies and generation table. Node op33..35, official WASM exports, optional host capability with shared distance operations; no existing wire layout change. Typed descriptor, tuning and readback, game length/anchor conversion only. Extract Box2DJoint generic base from existing rope adapter (shared deferred resolve/ownership/origin/rebuild/cleanup), retain DistanceJoint2D rope semantics, concrete SpringJoint2D implements ISpringJoint, length/frequency/damping runtime controls on same handle, pending overrides persist across disable/re-enable, apply resamples component settings. Plugin exposes SpringJoint slot only if full spring support. Real native and Node/WASM tests check gravity extension, zero-frequency rigid mode, runtime frequency/damping/length, wrong-kind and invalid values, deferred endpoint and body-first cleanup; existing rope tests rerouted to shared base. New CI pending; full engine typecheck/Director scene acceptance not run. Frequency upper bound is validation limit not solver stability recommendation; high Hertz relative to fixed step may require smaller step/substeps. Native state does not report spring force or break events. No transactional rebuild, one origin slot per anchored joint. Next verify CI, then hinge/revolute foundation and broader scene acceptance. No Editor/Dashboard/default changes, tag or release.

## PH2d.2b.2a — Native revolute constraint, angular limits and motor (2026-12-07)

Previous 92def3c feature-plan 47864160359 and native/WASM/browser 47864160354 passed, including spring/rope regressions. Add additive C ABI v1 create_revolute_joint, set_revolute_settings, read_revolute_state. Actual pinned b2RevoluteJointDef/solver APIs; local anchor meters, identity local rotation frames match legacy Cocos default reference angle zero (relative B-A, not initial angle offset). Angular limits validated within +/-0.99*pi radians (upstream clamps; reject instead), lower<=upper even if disabled, flags 0/1, motor speed +/-1000 rad/s, torque 0..1e6 N*m. Runtime settings validated as a whole before applying; wakes bodies. State uses actual solver getters for enabled flags, limits, target speed/torque, current relative angle/speed/motor torque (last solver impulse; not a force guarantee). Refactor native shared endpoint validation and handle publication, explicit JointKind replaces rope/spring booleans. Shared child count ownership and destruction unchanged; reject distance and spring operations on revolute, reject revolute operations on distance kinds before calling native API. Extend native CTest with off-center anchor geometry, motor speed/direction, both angular limits, invalid settings preserving prior state, dependency/wrong-kind/stale/slot reuse. Existing Node/WASM build compiles shared native bridge; revolute transport/export and typed world/component not implemented yet; do not register HingeJoint2D slot. Legacy component angles in degrees, creation speed degrees/s (legacy runtime setter inconsistent); next transport uses explicit units and consistent degree conversion at component boundary. New CI pending, no local native compilation or full Engine typecheck/Director acceptance. No revolute spring, break event, multi-turn limits or reaction-force API. Next PH2d.2b.2b Node/WASM/HostWorld revolute transport, typed joint-kind validation and component adapter using shared lifecycle, then slider/weld/wheel. No Editor/Dashboard/default changes, tag or release.

## PH2d.2b.2b — HingeJoint2D / revolute host transport and shared ownership (2026-12-07)

Previous 8684675 feature-plan 47867765838 and native/WASM/browser 47867765735 passed. Add Node op36..38, 22 argument slots for 21-argument creation, WASM flat create/settings/read wrappers (9 float32 state values, flag fields validated as 0/1), required official exports. Native ABI unchanged. Optional custom host revolute capability requires createRevoluteJoint/setRevoluteSettings/readRevoluteState/destroyJoint, independent of distance operations. Typed Physics2DJointAnchors separates anchors from distance length; RevoluteDesc/Settings/State uses game-unit anchors, radians and rad/s, N*m. Extract HostWorld shared joint registration, jointKind discriminator, shared two-parent cleanup, preflight distance/spring/revolute kind before host invocation to avoid solver assertion or faulting on expected invalid input. PhysicsWorld reuses joint adjacency. Concrete Box2DHingeJoint extends common lifecycle, IHingeJoint, reads existing serialized component properties, creation and runtime speed/angle consistently degrees -> radians (legacy b2HingeJoint runtime motor setter had inconsistent unit; leave old adapter unchanged). Runtime control updates same native handle; pending overrides persist across endpoint recreation; apply clears overrides/resamples component. Active angle updates reject inverted intervals; expand interval first when changing both bounds. Existing HingeJoint2D enableLimit setter now forwards to IHingeJoint (previously only stored flag), including legacy adapters. Capability-gated HingeJoint slot in opt-in component plugin. Native/WASM fixture exercises real motor direction and speed, limit toggles, bounds, torque, invalid update preserving solver state, cross-kind rejection, lifecycle and stale handles. CI pending, no full engine typecheck or Director/Scene acceptance. Limits +/-178.2 degrees, no multi-turn or spring/break, native state uses solver relative angle B-A. Existing component setters assign serialized value before calling adapter; rejected input may leave component property invalid until corrected, native remains unchanged. WASM rebuild required. Next verify CI, then SliderJoint2D prismatic foundation. No Editor/Dashboard/default changes, tag or release.

## PH2d.2b.3a — Native prismatic constraint and linear motor (2026-12-07)

Previous 0441c76 feature-plan 47869312970 and native/WASM/browser 47869313032 both passed. Add additive C ABI v1 create_prismatic_joint/set_prismatic_settings/read_prismatic_state against the pinned Box2D v3.2.0 API (178495ba). Local anchors in meters, local axis angle in radians [-pi,pi], both local frame rotations equal to preserve legacy zero relative body angle; frame A x-axis defines the signed translation. Translation limits [-1000,1000] m (including zero/equal limits), lower<=upper even when disabled, flags 0/1, motor speed +/-1000 m/s, force 0..1e6 N. No spring. Validate entire settings before mutation, wake bodies, read actual solver settings, translation, speed and last-step motor force. Reuse dual-parent endpoint validation/publication/teardown; distance operations now explicitly allow only distance/rope/spring, so new joint kinds cannot accidentally call distance solver APIs. Native CTest adds vertical-axis/off-center anchor, transverse gravity, no relative rotation, positive motor, both limits, reverse motor, invalid update preserving prior settings, type/stale/dependency checks and slot reuse. No Node/WASM export or TS/component registration yet; native bridge only. Legacy SliderJoint2D lower/upper are game units (divide by PTM), motor speed passes directly in m/s and maxMotorForce in N; next adapter preserves these semantics, normalizes component angle to radians and forwards limit/motor toggles. CI pending; local environment has no upstream checkout/network, so native build and full engine typecheck/Director Scene acceptance not run. Next PH2d.2b.3b transport and typed host/world with positive kind checks, then component adapter, weld and wheel. No default backend, Editor/Dashboard, tag or release changes.

## PH2d.2b.3b — Prismatic Node/WASM transport and typed world (2026-12-08)

Previous 85c037a native physics 47871221032 and feature-plan 47871221085 both passed. Add Node op39..41 with 23 argument slots (22-argument creation), official WASM create/settings/read exports and flat 9-float32 state (flags checked 0/1); no change to existing opcode or C ABI layouts. Optional custom host capability requires createPrismaticJoint/setPrismaticSettings/readPrismaticState/destroyJoint independently of other joint kinds. Public typed world anchors/translation limits/current translation in game units; host meters; local axis radians, motor/current speed m/s and force N unchanged to preserve legacy motor units. HostWorld validates descriptor and complete settings before host invocation, converts translation/anchors in both directions, freezes validated readback; uses positive distance-kind whitelist and shared dual-parent resource ownership. PhysicsWorld forwards via shared adjacency; framework exports types. Native/WASM shared tests cover vertical off-center axis, motor and both signed limits, PTM translation versus unscaled motor speed, readback, invalid update, wrong kind, stale/dependencies, partial custom host capability and close. CI pending; no local build or full typecheck/Director Scene acceptance. Rebuild official WASM module for required new exports. No SliderJoint component capability advertised yet; next PH2d.2b.3c implement ISliderJoint adapter on common lifecycle, normalize component angle (degrees) and forward limit/motor toggles. No Editor/Dashboard/default changes, tag or release.

## PH2d.2b.3c — SliderJoint2D component integration and capability fixture fix (2026-12-08)

Previous cab4fc3 feature-plan 47966061560 passed; native workflow 47966061537 Windows and WASM/browser passed; Linux native solver/transport prismatic test passed but optional capability fixture failed with Proxy invariant TypeError: frozen Node host own non-configurable properties cannot return rebound methods. Use fresh proxy facade forwarding to original host with bound receiver (including WASM prototype methods), omit readPrismaticState. Keep original assertions and CI gates.

Add Box2DSliderJoint implementing existing ISliderJoint on shared Box2DJoint lifecycle. Component angle degrees normalized to [-pi,pi] radians, legacy autoCalcAngle getter sampled on create/apply; preserve game-unit lower/upper limits, native motor speed m/s and force N. Validate scalar and active ordered bounds before scheduling, update existing joint handle without rebuild; pending overrides persist across endpoint disable/re-enable, apply clears and resamples component including axis/anchors. SliderJoint2D enableMotor and enableLimit setters now forward to adapter (legacy adapters also receive these toggles). Optional SliderJoint slot requires all four prismatic host methods; no fallback, no additional public gameplay component class. Public adapter export. Shared Node/WASM test covers deferred endpoints, 450-degree normalized vertical axis, real motor/limits, invalid mutation, same-handle updates, body-first teardown, override persistence and apply reset/rebuild to horizontal axis. CI pending; no local native build/full engine typecheck or actual Director/Scene integration. Invalid serialized property may remain on Component if adapter setter rejects (legacy assignment-before-forward semantics); correct it before apply. Axis/anchor changes require apply, active limit pairs must be expanded first when changing both; spring/break support absent. No default backend/Editor/Dashboard changes, tag or release. Next verify CI, then FixedJoint2D/Weld native foundation.

## PH2d.2b.4a — Native Weld Joint foundation (2026-12-08)

Previous 947edc7 feature-plan 47970767004 and native physics 47970766998 both passed (SliderJoint2D integration and frozen Node host fixture fix). Add additive C ABI v1 create_weld_joint/set_weld_tuning/read_weld_tuning against pinned Box2D v3.2.0 (178495ba). Independent linear/angular frequency 0..1000 Hz and damping ratios 0..10; zero frequency means rigid constraint, not disabled. Validate all tuning fields and anchors before creation/mutation, wake both bodies on changes, read solver getters. Equal identity local frame rotations preserve the legacy Cocos referenceAngle=0. Reuse joint endpoint validation/publication, generation handles, dependency counts and teardown; positive distance-kind guard already protects new weld kind. Native smoke tests cover centered load under linear softness, rigid recovery, independent angular softness under off-center gravity, anchor alignment and rigid recovery, invalid mutation preserving values, cross-kind and stale handles, slot reuse, body dependencies and world close. Legacy b2 WeldJoint frequency/damping only soften angular constraint; future FixedJoint2D adapter maps those to angular tuning with linear frequency zero, while typed native API exposes both for future extension. No Node/WASM export or FixedJoint capability yet. CI pending; local compile and full engine typecheck/Director Scene acceptance not run. Frequencies are validation bounds, not stability guarantees; no break events or reaction force API. Next PH2d.2b.4b transport/typed world, then FixedJoint2D adapter, WheelJoint. No Editor/Dashboard/default changes, tag or release.

## PH2d.2b.4b — Weld Node/WASM transport and typed world (2026-12-08)

Previous 1aaa70c feature-plan 47973775128 and native physics 47973775017 both passed, including independent softness/rigid recovery smoke tests. Add Node op42..44 (19 creation args, 10 tuning args, 6 read args), official WASM create/set/read exports with 16-byte four-float32 output, and TypeScript Physics2DWeldJointDesc/Physics2DWeldTuning exports. Existing opcode numbering and native ABI layouts unchanged. HostWorld validates all four finite tuning fields and anchors before invoking host; anchors converted from game units to meters; frequencies Hz (0 means rigid) and dimensionless damping unchanged. Solver readback is validated and frozen. Optional capability requires createWeldJoint/setWeldTuning/readWeldTuning/destroyJoint independently of distance/prismatic/revolute. Shared dual-parent lifecycle and positive kind guards reused, PhysicsWorld forwards through adjacency. Shared Node/WASM regression tests cover centered linear softness, off-center angular softness, independent readback, invalid tuning preserving state, rigid recovery, wrong kind/stale handles, dependency and close, incomplete host and independent weld-only joint capability (facade avoids frozen-target proxy invariant). Official WASM requires rebuilt module with new exports. CI pending; no local compilation/full engine typecheck or actual Director Scene acceptance. No FixedJoint2D registration yet, break events/reaction force not implemented. Next PH2d.2b.4c map existing IFixedJoint frequency/damping to angular settings with rigid linear constraint and shared lifecycle. No default backend/Editor/Dashboard/tag/release changes.

## PH2d.2b.4c — FixedJoint2D adapter (2026-12-08)
Previous 1425d59 feature-plan 47977348001 and native physics 47977347920 both passed. Add Box2DFixedJoint implementing existing IFixedJoint on shared Box2DJoint lifecycle. Map legacy frequency/damping to angular tuning only, linear frequency and damping zero; preserve zero relative reference angle and existing serialized component fields. Validate finite Hz 0..1000/damping 0..10, same-handle deferred runtime tuning, persist overrides across endpoint disable/re-enable, apply resets and rebuilds. Register optional FixedJoint slot only with all four weld methods, public adapter export. Node/WASM shared regression covers actual angular deflection under gravity with anchor alignment, rigid recovery, invalid settings, same handle, stale/recreated handle, apply reset, body-first cleanup and implicit origin slot reuse. CI pending; no local build/full engine typecheck/Director Scene acceptance; legacy assignment-before-forward setter behavior unchanged. No break/reaction APIs, default backend/Editor runtime/tag/release changes. Next confirm CI then PH2d.2b.5a native WheelJoint; TS7 roadmap proceeds independently.

## TS7 — Latest stable TypeScript migration (2026-12-08)
See [TYPESCRIPT_TOOLCHAIN_ROADMAP.md](TYPESCRIPT_TOOLCHAIN_ROADMAP.md), paired Editor roadmap commit 08bc527a266c6958c2b63dbfdbf8d9eb4818f5f8. Target npm stable 7.0.2 (7.1 RC only experimental); root currently ^4.9.5. No compiler bump until side-by-side baseline and compatibility gates. Separate native CLI/LSP from legacy programmatic compiler API, preserve legacy decorators/JS targets/serialization IDs. First TS7.0 inventory and baseline across Engine/Editor. No tag/release.

## PH2d.2b.5a — Native Wheel Joint (2026-12-08)

Previous 31b608e feature-plan 47978111923 and native physics 47978111970 passed (FixedJoint2D). Editor TypeScript roadmap 08bc527 verify 47977920032 passed; TS7.0 inventory/baseline remains pending independently. Add additive ABI v1 create_wheel_joint/set_wheel_settings/read_wheel_state against pinned Box2D v3.2.0 178495ba. Local anchors meters, frame A x-axis rotated by local radians [-pi,pi], frame B identity; transverse constraint with free relative rotation and optional motor. Suspension frequency 0..1000 Hz (zero disables spring, unlike weld/spring-joint rigid mode), damping 0..10, optional ordered translation limits +/-1000 m, motor speed +/-1000 rad/s, torque 0..1e6 N*m, flags 0/1. Validate complete settings before mutation, update all fields and wake bodies, read actual solver tuning/flags/last-step motor torque plus body B minus A angular velocity. Reuse joint dual-parent validation/publication/teardown and positive kind guards. Native smoke test vertical spring under gravity with transverse load, stiffening/recovery, motor forward/reverse, zero frequency free travel to lower limit, reenable spring, atomic invalid tuning, wrong-kind/stale/dependencies and slot reuse. Native API includes optional limits for future extension; existing WheelJoint2D exposes no travel limits, so component adapter will leave disabled. Legacy wheel creation converts degrees/s to rad/s but legacy runtime setter forwards directly (inconsistent); new adapter should consistently use degrees/s at creation and updates, document deliberate fix. No Node/WASM or WheelJoint2D capability yet, no actual vehicle acceptance, break events or full engine typecheck. CI pending, local native build not run. Next PH2d.2b.5b transport and typed world then component adapter. No default backend, Editor/Dashboard, compiler dependency, tag or release changes.

## PH2d.2b.5b — Wheel Node/WASM transport and typed world (2026-12-08)
Previous d0f6b2b feature-plan 47980821095 and native physics 47980821144 both passed. Add Node op45..47 (24 creation args, 14 settings args, 6 read args; buffer 25 to detect extra arguments), official WASM create/set/read exports and 44-byte eleven-float32 output with strict 0/1 flags; existing opcodes/C ABI layouts unchanged. Public Physics2DWheelJointDesc/Settings/State types; anchors and travel limits game units in World, meters in host; local axis radians, frequency Hz, damping ratio dimensionless, motor and relative angular speed rad/s, torque N*m unchanged. Zero frequency disables suspension spring. HostWorld validates flags, complete settings and ordering before invocation; readback validates actual spring flag versus frequency, finite speed/torque, immutable values. Optional capability independent of distance/weld/revolute/prismatic; requires createWheelJoint/setWheelSettings/readWheelState/destroyJoint. Shared dual-body ownership, kind validation and PhysicsWorld adjacency. Shared Node/WASM regression covers vertical suspension, transverse load, stiffening, reverse motor, zero frequency with travel limit, spring recovery, PTM limits, invalid settings, stale/wrong kind, close and partial/independent custom host. CI pending, no local build/full Engine typecheck/Director Scene acceptance. Rebuild official WASM for required exports. No WheelJoint2D slot yet; next PH2d.2b.5c adapter with degree normalization and consistent degrees/s conversion (legacy setter discrepancy), no serialized travel limits. TS7.0 baseline still pending. No default backend, Editor/Dashboard, tag/release changes.

## PH2d.2b.5c / PH-NAMING — Version-neutral physics contracts and WheelJoint2D (2026-12-08)
Previous b839dc7 feature-plan 47986563584 and native physics 47986563613 both passed. User requests no solver/version prefix in shared types and APIs. Move 38 host/world data contracts into cocos/physics-2d/spec/physics2d-host.ts; framework exports types directly from spec, old host-world module reexports new names for internal imports. Naming: Physics2DWheelState, Physics2DWheelSettings, Physics2DWheelJointDesc (same scheme for all body, shape, query, contact and joint DTOs). Generic helpers use Physics2D prefix; concrete solver classes/factories use versionless Box2D prefix (Box2DPhysicsWorld, createBox2DComponentPlugin, Box2DWasmHost); ABI-specific module/context remain solver-specific, not gameplay types. Existing method names such as createWheelJoint/readWheelState unchanged since already neutral. Breaking source-level rename of previous experimental Box2DV3* symbols; no legacy aliases retained. Migrate imports and implementation references; no serialized ccclass ID, plugin ID, backend registry key, native C ABI/opcode, package ID or file/directory rename. Existing box2d-v3 path and ID identify the actual implementation for selection/compatibility, not public data contracts. Native host DTOs still specify current wire ABI (not every arbitrary third-party solver implements this host; use component plugin ports otherwise). Historical docs identifiers normalized to current names; commit references still identify prior revisions.
Add Box2DWheelJoint implementing existing IWheelJoint on shared Box2DJoint lifecycle. Axis in degrees normalized to radians; creation and runtime motor speed consistently convert degrees/s to rad/s (deliberate correction of legacy runtime inconsistency for new adapter only), frequency Hz and torque SI unchanged. Frequency zero disables suspension; travel limits disabled for existing serialized component. Optional slot requires createWheelJoint/setWheelSettings/readWheelState/destroyJoint. Same handle deferred update, overrides persist through endpoint disable/enable, apply resets/rebuilds. Shared solver regression includes normalized 450 degree axis, 180 and -90 deg/s motors, sag/stiffness, validation, suspension disable, lifecycle and apply horizontal axis. All affected host/browser/world tests migrated. CI pending; no local native build/full Engine typecheck/actual scene or vehicle acceptance. Existing legacy backend behavior unchanged. Next verify CI, PH2d.2b.6 MouseJoint2D, then relative joint and full integration; TS7.0 baseline still pending. No Editor/Dashboard code/default backend/tag/release changes.

## PH2d.2b.6a — Native Mouse Joint foundation (2026-12-08)
Previous 23953e7 feature-plan 47990403898 and native physics 47990403946 passed (version-neutral naming and WheelJoint2D). Pinned Box2D 178495ba no longer exposes b2MouseJoint; implement mouse semantics with b2MotorJoint linear position spring only, no angular spring/velocity motor or transform teleport. Add additive ABI v1 create_mouse_joint/set_mouse_settings/read_mouse_state. Static stationary reference A + dynamic B required; capture B local grab point at initial world target; moving target updates A local frame via solver, supports translated/rotated stationary reference. Target in meters within +/-10000, local grab within +/-100, frequency 0..1000 Hz, damping 0..10, max force 0..1e6 N; full validation before mutation. Zero frequency or force disables spring. Pinned motor solver warm-start still applies cached impulse when spring solve is skipped, so active->inactive replaces private native joint transactionally (create before destroy), preserving public handle/generation, local grab, collision flag, ownership; positive settings updates mutate existing native joint. Read actual target from solver frame, tuning and last-step force, local grab point; force cap applies to stepped state, not cached read immediately after positive cap change. Static reference must not be moved/retyped during drag; runtime update rejects wrong/disabled endpoints. Shared dual-body ownership and cross-kind guards. Native smoke covers off-center grab, rotated/translated reference, force cap, no teleport, target reversal, zero-frequency release/recovery, invalid update, stale/wrong kind, dependencies and slot reuse. No dedicated angular damping from old mouse solver, not exact legacy numerical parity. Next PH2d.2b.6b Node/WASM + neutral Physics2DMouseSettings/JointDesc/State in spec; then component adapter/input bridge with touch capture, dynamic hit testing, mass-scaled legacy maxForce and lifecycle cleanup. No component registration until input behavior qualified. CI pending; no local build/full Engine typecheck/Director Scene acceptance. TS7.0 still pending. No default backend, Editor/Dashboard, tag or release changes.

## PH2d.2b.6b — Mouse Node/WASM transport and typed world (2026-12-08)
Previous c56f6c7 feature-plan 47991033805 and native physics 47991033814 both passed. Add Node op48..50 (16 create, 11 settings, 6 read args), official WASM exports and 36-byte nine-float32 state; no existing opcode/layout change. Shared spec/physics2d-host.ts exports neutral Physics2DMouseSettings/JointDesc/State, framework public type exports. World target and local grab in game units, native meters; Hz/damping/force N unchanged. HostWorld validates complete settings, static A/dynamic B enabled dependencies, local grab preflight using mandatory native body read before allocation, then shared joint ownership. Readback validates and freezes nested vectors; currentForce is last-step SI force. Optional capability independent of other joints requires createMouseJoint/setMouseSettings/readMouseState/destroyJoint. World forwards via existing adjacency. Shared Node/WASM regression covers translated/rotated reference, target and grab conversion, force cap, no teleport, reversed target, disabled spring impulse reset on same handle, invalid mutation and endpoint rejection, wrong-kind/stale/dependency/close and optional host. Static reference must stay stationary during drag. Official WASM needs rebuild. CI pending; local compilation/full Engine typecheck/Director Scene acceptance not run. Next PH2d.2b.6c existing MouseJoint2D adapter and input port: dynamic point picking, per-touch capture, mass-scaled maxForce, cleanup, UI/world coordinate policy. No component registration yet; no legacy numerical parity claim. TS7.0 baseline pending. No default backend, Editor/Dashboard, tag/release changes.

## PH2d.2b.6c — MouseJoint2D component and pointer integration (2026-12-08)
Previous e4de146 feature-plan 47992045819 and native physics 47992045908 both passed. Add Box2DMouseJoint implementing IMouseJoint with version-neutral Physics2DPointerEvent/Source and picker port. Mouse drag differs from fixed endpoint joints: no solver resource until a pointer start hits an active dynamic body; temporary static origin + joint owned per drag using shared world adjacency and rigid-body registerJointRelease. Capture first pointer ID per component, ignore other moves/end/start, queue mutation through existing after-step scheduler; preserve original press for picking/local grab even if moves coalesce before creation. Miss/cancel before creation creates no resources. End/cancel/disable/destroy/body disable/destroy/retype releases joint before origin/body and clears capture; re-enable does not resume stale drag. Restore previous connectedBody if not overwritten by gameplay. Runtime frequency/damping/target updates keep handle; component maxForce consistently interpreted as legacy mass-scaled coefficient (mass sampled at acquisition; actual cap <=1e6 N), typed World maxForce remains SI N. Explicit apply cancels drag and resets overrides to avoid recapturing a different local grab point. Optional MouseJoint slot requires mouse host methods and point query; production picks first active dynamic non-sensor collider from actual world.testPoint. Default global Input touch stream uses UI location as legacy (not arbitrary camera world projection), includes simulated mouse touch events when enabled by engine and window ID; third optional createBox2DComponentPlugin argument injects custom world-space pointer source. Global input does not consume UI events; use one drag component per interaction context or custom routed source, not global exclusive multi-component capture. No requirement for Canvas node. Component update null-safe. Shared Node/WASM test uses real solver point query, injected event source, queued start/move/cancel, ignored secondary pointer, force scaling, body disable/destroy, apply and slot reuse; actual Director/Input dispatch integration not run. CI pending, no local full engine typecheck. Next confirm CI, PH2d.2b.7 RelativeJoint2D native foundation, full scene qualification; TS7.0 baseline pending. No default backend/Editor/Dashboard/tag/release changes.

## PH2d.2b.7a — Native Relative Joint (2026-12-08)
Previous 7aef964 feature-plan 47997866496 and native physics 47997866490 passed (MouseJoint2D adapter). Add additive C ABI v1 create_relative_joint/set_relative_settings/read_relative_state. Pinned Box2D 178495ba motor no longer provides correctionFactor. Use velocity-only motor at body origins (legacy anchors ignored), compute target from A-local linear offset and shortest relative angle error, gain factor/dt once per outer bridge step, bounded linear magnitude/angular speed <=1000. Native solver applies force/direct motor torque budgets, never teleports; factor zero damps relative velocity without pose correction. No legacy numerical parity claim. Offsets component +/-10000 m, angle [-pi,pi], force/torque 0..1e6 SI, factor [0,1]. Validate all settings; positive->zero cap replaces private native motor to clear cached warm-start impulses while preserving public handle, collision flag and ownership. Read current A-local offset, relative angle and last-step force/torque; desired pose/factor stored in bridge, caps from solver. Intrusive list in slots O(live relative joints) preparation, O(1) unlink, no extra per-tick allocation or full-capacity scan; skip disabled/non-dynamic pairs, wake when command changes beyond tolerance. Native smoke covers rotated reference, caps, no teleport, invalid tuning, factor zero, reversed target at different dt, release/recovery, wrong kind/stale, non-head unlink and slot reuse. CI pending, no local build/full engine typecheck/Director Scene qualification. Next PH2d.2b.7b transport and neutral Physics2DRelativeSettings/JointDesc/State; then component adapter (convert manual game units and degrees, auto offset should convert world delta to A local frame; document compatibility decision). TS7.0 baseline pending. No default backend/Editor/Dashboard/tag/release changes.

## PH2d.2b.7b — Relative transport and typed world (2026-12-08)
Previous e1f5f61 feature-plan 48011540171 and WASM smoke passed; native Linux/Windows 48011540109 failed compiling joint smoke due to duplicate ra/rb declarations in main (Linux log lines 517/518). Rename only Relative fixture endpoints to relative_a/relative_b/relative_c; retain all assertions. Native solver acceptance remains pending. Add Node op51..53 (17 create, 12 settings, 6 read args), official WASM create/set/read exports and 48-byte twelve-float32 state. Existing opcodes/layouts unchanged. Neutral shared Physics2DRelativeSettings/JointDesc/State in spec/physics2d-host.ts and framework exports. Desired/current A-local linear offsets game units at World, meters at Host; angles rad, force N, direct torque N*m, correction [0,1] unchanged. HostWorld validates complete settings, enabled dynamic endpoint dependency, kind and capability; readback validates and freezes nested vectors. Optional capability requires createRelativeJoint/setRelativeSettings/readRelativeState/destroyJoint, independently of other joints. Shared world ownership and adjacency reused. Node/WASM roundtrip tests cover rotated reference, capped force/torque, zero correction, reverse target/dt, disabled caps, invalid mutation, disabled endpoint, stale/wrong kind, independent host and close. No numerical legacy parity claim. Rebuild official WASM module for required exports. CI pending; no local native build/full Engine typecheck/Director Scene acceptance. Next PH2d.2b.7c adapter with local auto-offset calculation and degree conversion, after CI confirmed. TS7.0 baseline pending. No default backend/Editor/Dashboard/tag/release changes.

## PH2d.2b.7c — RelativeJoint2D component adapter (2026-12-08)
Previous 24eccb1 feature-plan 48013931705 and native physics 48013931961 both passed, including native compilation fix and Relative transport. Add Box2DRelativeJoint implementing existing IRelativeJoint and optional RelativeJoint slot requiring all four host methods. Generalize shared Box2DJoint descriptor bound to collideConnected only and pass resolved endpoints into describe; existing anchored subclasses unchanged. Relative uses origins, ignores inherited anchors as legacy. Auto offset snapshots current scene world poses at creation/rebuild, transforms B-A delta by inverse planar A rotation, normalizes angle B-A; world origin B supported. Does not call legacy auto getters (which mutate stored fields and return world delta), no change to legacy backend/component serialization. Manual offsets game units, angles degrees normalized to rad; max force N, torque N*m, correction [0,1]. Runtime setters validate and copy vector inputs, update same handle after step, preserve overrides across endpoint disable/re-enable; automatic fields without overrides recapture on rebuild, apply resets overrides and rebuilds. Auto flag change requires apply, not continuous tracking; explicit setters override auto for active session. Native correction sampled per outer tick, no numerical legacy parity claim. Shared Node/WASM regressions cover rotated auto capture, no legacy getter calls, mutable vector isolation, manual degree wrap, invalid settings, solver convergence, same handle, deferred endpoint, rebuild, stale handle, body-first cleanup and world-origin capacity reuse. CI pending; full Engine typecheck/Director Scene acceptance not run. Next verify CI and PH2d.3 real Engine/Scene integration, audit component plugin registration/capabilities and runtime backend loading; TS7.0 baseline pending. No default backend, Editor/Dashboard, compiler dependency, tag/release changes.

## PH2d.3a — Public component / PhysicsSystem integration qualification seam (2026-12-08)
Previous 66d2b1e feature-plan 48016453199 and native physics 48016453133 both passed: all eight joint component adapters accepted in prior isolated suites. Add scripts/physics/component-integration with isolated exact TS 4.9.5 compiler (same engine lock integrity, no production dependency migration), per-fixture module cache and explicit engine boundary substitutions. Compile actual PhysicsSystem2D, selector, backend registry, component plugin, real public RigidBody2D/Collider2D/all eight Joint2D classes, adapters and real solver via Node or WASM. Only Core math/decorator/event, scene Component/node, Director/settings and input event boundaries are fixture stand-ins; no source rewriting, mocked physics or claim of actual full Scene/Director/serialization. Test explicit selection unaffected by legacy registration, Director INIT seam, real gravity/contact and deferred callback, point picking, all joint factories/lifecycle and selected runtime setters, real default mouse adapter through simulated input boundary, resource capacity reuse, missing query/relative methods and unsupported capability diagnostics. CI Linux native and WASM install pinned isolated compiler and enable integration suites via COCOS_PHYSICS_COMPONENT_INTEGRATION=1; existing direct native smoke Windows unchanged. Root Jest config points to absent tests/ tree, so no full engine Jest acceptance; transpileModule is not full typecheck. Next confirm CI, fix discovered wiring issues, add real Engine scene/Director and serialization harness with required source/dependencies, then platform runtime loader/qualification. TS7.0 baseline pending independently. No default backend, Editor/Dashboard, production compiler changes, tag or release.

## PH2d.3b — Actual Engine scene graph qualification gate (2026-12-08)
Previous 4867d28 native workflow 48019739624 passed Linux (including native TS roundtrip), Windows and WASM; WASM log explicitly confirms public component integration and capability gating tests 43/44. Feature-plan 48019739523 failed unrelated browser Shader Delivery IndexedDB timeout; no assertion/root-cause change made, retry on new commit. Add scripts/physics/scene-integration/run.mjs + browser.mjs, compile actual Engine ESM via locked @cocos/ccbuild HTML5 base/2d/ui/gfx-webgl/legacy-pipeline/physics-2d-framework profile (same base profile as editor export smoke). Verify trusted solver manifest/digest and serve verified bytes from loopback, require actual WASM fetch, isolate Chrome profile/process, fail on build/timeout/assertion and cleanup. Uses actual exported Node, Scene, Director system registry, NodeActivator, ComponentScheduler, public physics Components, actual solver and Node transform sync; no fixture Core/Scene/Director mocks. Explicit PhysicsSystem2D.constructAndRegister and manual postUpdate instead of game.init/director.init/tick (renderer not initialized); activate via real director._nodeActivator to avoid render globals. Test scene activation, gravity/contact/deferred callback, point query, node/component disable/reactivate, RelativeJoint2D local offsets/solver convergence, actual inactive Node instantiate cloning with remapped connectedBody and resource isolation, deferred destruction and all 48 slots reused. This is an actual scene graph qualification test but does not claim game bootstrap/render frame, SceneAsset/Prefab serialization files or platform input; those remain separate follow-ups. Add mandatory actual Engine build and browser step after existing verified WASM tests, locked root npm ci --ignore-scripts, build debug infos, timeout 45 min. Root lock has npmmirror URLs and full build may require external dependencies absent from this checkout; fail explicitly rather than fake a pass. CI pending; no local build/test performed. Next confirm gate, fix full build/scene wiring, then deserialize SceneAsset/Prefab fixtures and runtime loader; TS7.0 baseline pending. No default backend/Editor/Dashboard/production compiler/tag/release changes.


## PH2d.3b.1 — Browser PAL bootstrap fix (2026-12-08)
CI 48022199154: Linux/Windows native smoke, WASM roundtrip, package verification, locked dependency install and ESM build passed; actual scene gate failed before any assertion at ScreenAdapter constructor (appendChild called with null GameCanvas). Provide real GameDiv / Cocos3dGameContainer / GameCanvas DOM hierarchy before importing Engine in scene fixture. No production PAL change, mocks, skipped assertions or renderer initialization. Feature-plan 48022199252 passed. Missing native/external declaration warnings remain separate; no full typecheck claim. New CI pending; next confirm scene gate and fix any subsequent lifecycle failures before SceneAsset/Prefab and runtime loader. No tag/release.


## PH2d.3b.2 — Compiled bridge preflight and first-error diagnostics (2026-12-08)
CI dc0e0fd: feature-plan 48022867347 passed; native workflow 48022867294 Linux/Windows passed, WASM/ESM reached six scene assertions including real Director system registration. Activation then reported secondary `Box2D physics world unavailable: faulted` during RigidBody.create. Engine ComponentScheduler catches/reports lifecycle errors via legacyCC._throw; current log did not retain the first exception. Add real compiled world static/dynamic create/read/destroy preflight (no Component dependencies), configure actual Engine debug error logging, bounded console error observation and explicit failure after activation/start or any logged error, include errors in browser result even on cleanup failure. No mocks, no disabled checks, no production backend change. Root fault not yet established or fixed; new CI pending. Inspect first original exception/preflight outcome, fix underlying issue, then complete scene gate before SceneAsset/Prefab serialization/runtime loader. No Editor/Dashboard/dependency/tag/release change.


## PH2d.3b.3 — Compiled WASM body-state decode (2026-12-08)
CI aa5442e: feature-plan 48025987145 passed, native workflow 48025987315 Linux/Windows passed; real Engine preflight failed on first body attach with `ReferenceError: _i2 is not defined`, rollback blocked by faulted host. This localizes the problem to the compiled body attach/read path before Component activation, not solver contacts. Source audit found a likely ccbuild/Babel block-scope transform trigger in WasmHost.readBodies (two loops reusing i and a per-row closure capturing offset). Extract pure decodeBodyState(view, offset) with explicit little-endian float32 reads, separate loop variable names, retain scratch lifetimes/ABI/status/validation. Preserve both original and rollback stacks in PhysicsWorld body attach failure. Extend actual compiled browser preflight with two simultaneous dynamic body rows, distinct signed positions, angles, velocities, batch scene writeback and cleanup. No compiler dependency change, no weakening assertions, no default backend change. Compiler-transform hypothesis and fix require new CI confirmation; no emitted bundle from failed run or local full build available. Next inspect CI, fix any remaining compiled/lifecycle errors, then SceneAsset/Prefab and runtime loader. No Editor/Dashboard/tag/release.


## PH2d.3b.4 — Ordered batch scene state projection (2026-12-08)
CI 3ff9da5 feature-plan 48031377950 passed; native workflow 48031377939 Linux/Windows passed, real compiled static/dynamic create/read/destroy now passed (prior _i2 ReferenceError gone). Multi-body batch assertion row 0 failed without actual values; exact failed field remains unknown. SceneSync now collects paired handles/targets via Map.forEach rather than tuple destructuring/Array.from iterator lowering, checks exact state count and snapshots every row before any scene writeback. Add unit regressions with distinct signed positions/rotations, static/disabled filtering, re-enable/detach, malformed later row and count (no partial write). Browser preflight separates individual native readback from batch writeback, includes expected/actual values, verifies disabled-body exclusion without weakening tolerances. This is a defensive production refactor and diagnostic improvement, not confirmed root cause of row mismatch. New CI pending; no local Engine build or tests run. Next inspect per-field results and finish scene gate before serialization/runtime loader. No compiler, default backend, Editor/Dashboard, tag/release changes.


## PH2d.3b.5 — Native rotation precision contract (2026-12-08)
CI db30460 feature-plan 48032468890 passed, native workflow 48032468899 Linux/Windows passed; browser preflight reports expected angle .3, actual .3014845384897129, position/velocity exact. Verified pinned upstream Box2D 178495ba35695aefe9c321e569d2277f06db3b90: include/box2d/math_functions.h b2MakeRot calls src/math_functions.c b2ComputeCosSin, deterministic rational sin/cos approximation with normalization. Independent double-precision formula evaluation yields .3014845536194357 at .3 and max sampled absolute wrapped error .001650646 rad over 200001 points [-pi,pi]; not a formal bound or a native execution. Use explicit .002 rad input-rotation acceptance budget (only initial/explicit rotation; not simulation drift), preserve previous position/velocity tolerance and tighten batch scene-vs-native comparison to 1e-7 rad / 1e-6 game units. Shared real Node/WASM fixture checks signed angles, velocities, ordered two-body writeback and 259 teleport angles including wrap boundaries; logs maximum observed native error. No production solver/adapter change, no determinism change or invented exact rotation parity. New CI pending; no local native or Engine build performed. Next confirm batch and actual scene activation/contact/joints/cleanup, then SceneAsset/Prefab and runtime loader. No Editor/Dashboard/compiler dependency/tag/release change.


## PH2d.3b.6 — Actual Component destruction and resource reuse qualification (2026-12-08)
CI 87dd024 feature-plan 48034131708 passed; native 48034131586 Linux/Windows passed, WASM roundtrip rotation maximum sampled .0016474482356909625 rad (within .002). Chromium actual Engine passed 28 checks through compiled batch parity, real Scene activation, solver gravity/contact/deferred callbacks, queries, enable/disable, RelativeJoint2D convergence and Node clone reference remap/activation. Failed at browser.mjs:161 `relative.impl.impl` after deferred destruction: real CCObject._destroyImmediate calls _onPreDestroy then _destruct which clears Component references. Fix harness to retain actual adapter and opaque handle before destroying, require invalid Component/null impl AND retained adapter null native handle, check exact stale/foreign resource diagnostics (not catch-any), preserve live other endpoint, cover clone spring/bodies and remaining scene colliders/bodies. Extend node disable/reactivate to verify stable disabled body handle and retired shape identity, reallocate all 48 slots in same world, verify stale handles remain rejected, explicitly destroy probes. No production change, no skipped assertions, no relaxed precision. New CI pending; full destruction/capacity acceptance not yet confirmed, no local Engine build/test. Next confirm PH2d.3b, then SceneAsset/Prefab deserialization and runtime loader; no renderer/game bootstrap/platform acceptance yet. No Editor/Dashboard/compiler/dependency/tag/release change.


## PH2d.3c — SceneAsset / Prefab dynamic JSON qualification (2026-12-08)
PH2d.3b accepted at 323063e: feature-plan CI 48040752809 and native CI 48040752395 all jobs passed, including actual compiled Engine browser scene, teardown, 48-slot reuse and stale handle rejection. Add checked-in physics.scene and physics.prefab dynamic JSON fixtures following engine default asset templates, serve exact allowlisted files, use actual cc.deserialize/Details (missing classes fail, no external dependencies), SceneAsset activation and Prefab.onLoaded/instantiate in SINGLE_INSTANCE and MULTI_INSTANCE policies. Check serialized RigidBody/Collider/SpringJoint settings and references, absence of preactivation handles, native material/velocity/spring projection, independent runtime handles and per-instance tuning, solver movement, destroy one instance without affecting another, stale resource rejection, template isolation and capacity reuse. Mandatory runner checks explicit asset and teardown completion markers. This covers dynamic JSON asset deserialization, not compiled JSON/CCON, AssetManager/bundle loading, editor serialization output, nested overrides, game bootstrap or renderer. No local engine build/browser execution; new CI pending. Next confirm PH2d.3c then expand compiled asset/build and verified runtime backend loader. No production API/backend, Editor/Dashboard/compiler/dependency/tag/release changes.


## PH2d.3c acceptance / PH2d.4a — Verified runtime WASM host admission (2026-12-08)
1d94619 feature-plan 48043021335 and native 48043021400 all jobs passed, including actual dynamic SceneAsset/Prefab deserialize, both instantiate policies, native property projection, instance isolation, teardown and capacity reuse. PH2d.3c dynamic JSON gate accepted. Add explicit loadBox2DWasmHost(input, trustedFactory, SubtleCrypto) that snapshots bounded manifest/WASM bytes, verifies trusted manifest SHA-256, strict v1 inventory and ABI/target/memory metadata, WASM byte length/hash and WebAssembly.validate before calling trusted player glue with wasmBinary; Box2DWasmHost validates initialized module ABI/exports. No registry changes or automatic backend selection, no runtime fallback, no remote JS execution. Trust digest, crypto, transport and factory are caller-owned; only manifest and WASM bytes verified at runtime, not executing glue/license bytes, not signature/rollback or platform attestation; transport must bound reads before allocation (browser fixture reads local verified package only). New feature-plan negative tests for tampering, metadata/inventory/size/invalid binary and caller mutation; actual compiled browser uses loader and rejects tampered WASM before factory, requires exactly one explicit wasm request. New CI pending; no local test/build executed. Next confirm actual loader then bounded platform transport/startup settings integration, compiled asset/CCON and feature clipping. No default backend, Editor/Dashboard, compiler dependency, tag/release changes.


## PH2d.4a acceptance / PH2d.4b — Bounded WASM package transport (2026-12-08)
9fa184c feature-plan 48043674129 and native 48043674110 both passed, including actual Engine runtime loader and serialized asset gate. PH2d.4a accepted. Extract shared manifest inspection; new downloadBox2DWasmPackage authenticates bounded manifest (64 KiB) before fetching WASM at its exact authenticated byte count (max 32 MiB). HTTPS directory only, explicit loopback HTTP development exception, fixed filenames, no redirects/credentials/cache, per-request timeout and AbortSignal, streaming decoded byte accounting, reject overflow/truncation/status. Caller-supplied fetch must honor abort. Stages bytes only; loadBox2DWasmHost re-verifies manifest/WASM hash before trusted factory, no registry changes, no remote JS, fallback or hot swap. Unit tests cover happy path/order, manifest rejection before WASM, unsafe URLs, redirects, limits and cancellation/timeout; actual browser gate now uses transport and requires one WASM fetch. No local test/build performed; new CI pending. HTTPS production endpoint, signature/anti-rollback, persistent cache, settings/bootstrap, native/mobile transport and feature clipping remain separate. No Editor/Dashboard/dependency/default backend/tag/release changes.


## PH2d.4b acceptance / PH2d.4c — Opt-in Settings / Game startup bridge (2026-12-08)
cdf79f0 feature-plan 48044700862 and native 48044700873 both passed including actual bounded transport. PH2d.4b accepted. Add physics.backend2D explicit plugin ID and physics.box2DWasm validated settings (baseUrl, trusted expectedManifestSha256, capacity 1..65536, solverSubsteps 1..16, optional timeoutMs 1..120000). Trusted player calls installBox2DWasmStartup before game.init; existing awaited onPreSubsystemInitDelegate reads Settings, stages/verifies host, checks cancellation/config snapshot, synchronously registers/selects plugin, coalesces concurrent dispatch and avoids repeat initialization. No Game core import of Physics; no executable settings fields or implicit backend change. PhysicsSystem2D constructor requires configured explicit plugin already selected before creating world; missing/wrong provider fails closed. New registerAndSelectPhysics2DBackend checks conflict before registration. Tests: settings schema and bounds, selector fail-closed, actual Settings and Game delegate dispatch, missing provider, bad digest/no mutation, concurrent dispatch, no factory refetch, full previous serialized Scene gate. Browser drives actual delegate explicitly, not full game.init or Director renderer bootstrap; no Rust Editor settings export or native/mobile provider yet. Trusted digest still supplied by player configuration, no signed remote delivery/anti-rollback. New CI pending, no local build/test; next verify actual startup and integrate player template/build settings & clipping, then compiled asset/CCON/platform qualification. No default backend, dependency, Editor/Dashboard, tag/release change.


## PH2d.4c acceptance / PH2d.4d.1 — Editor Web player export bridge (2026-12-08)
91e4518 feature-plan 48046095056 and native 48046095201 both passed, accepting actual Settings/Game delegate preparation (not complete game.init). Editor 69425c63bf05e01134df5117e22fc381c72d25d0 implements opt-in local physics package export: settings/physics-web.json trusted manifest digest and world config, settings/physics-package exact inventory; verifies manifest and every file SHA-256/length including glue/license, WASM header, stages physics/ plus physics-settings.json and physics-player-bootstrap.mjs. External player calls preparePhysicsPlayer(cc, gameConfig) before game.init; bootstrap resolves local URL and installs trusted factory. Editor Web legacy preview remains a mock and cannot run the selected backend; export requires native_scene Web non-preview; no actual compiled player or Editor physics component schema yet. Editor CI pending, structural fixture only; next real Engine package interoperability and native component export validation, then full player/build and clipping. No Engine production code change this turn, no tag/release.


## PH2d.4d.2 — Actual Rust Editor export to compiled Engine gate (2026-12-08)
Engine e8d3476 feature-plan 48047046312 and native 48047047919 passed. Editor 69425c6 verify 48046978169 Linux X11 and host tools passed; Windows still running when inspected. Editor da5060079b2776f02fbe69e9447844679146c15d adds example export_physics_player using production FsBuilder and real independently digested solver package. Engine native wasm-smoke now additionally pins this Editor revision, installs Rust 1.100.1/X11 host dependencies, generates fresh project and staged Web output from actual Emscripten package. Runner independently verifies exported package and exact byte identity, validates exported settings contract, serves generated bootstrap and verified exported package; browser imports actual preparePhysicsPlayer and applies Settings, then exercises same negative digest gate, concurrent/repeated startup, Scene graph, serialization, native solver, teardown and 48-slot reuse. Separate baseline browser gate remains mandatory. Require actual Editor markers, one bootstrap import and one WASM fetch from /physics/ (plus original tamper probe), no factory refetch; exported factory invocation count not directly instrumented. CI timeout raised to 75 minutes for Rust compilation and second Engine build. New CI pending; no local build/browser test. This is cross-repo package/bootstrap qualification, NOT Editor physics component serialization (still hand-authored Engine scene fixtures), full game.init/renderer, feature clipping, mobile or production HTTPS acceptance. Next confirm CI then implement Editor native Physics Component schema and capability validation. No production Engine change, no new project dependency, no default backend/tag/release.


## PH2d.4d.2 acceptance / PH2d.4e.2 — Actual Rust SceneAsset runtime gate (2026-12-08)
85f1bed native 48048317109 and feature-plan 48048317047 passed, including real Editor-exported package and bootstrap interoperability. PH2d.4d.2 accepted. Editor b05f96d 48049063657 host-tools passed; Linux/Windows compile failed E0277 in export_physics_player create_node because SceneError not Error. Editor 436761d9436499cdfa65d108be6ad34775ea0bfd fixes example conversion and adds Anchor static BoxCollider2D (12x24, density 1.5, friction .3, restitution .2); require native scene output. Engine pins that revision. Browser runner reads actual staged scenes/current.cocos.scene, bounds file and checks exact public physics component counts, serves only that captured byte snapshot at /fixtures/editor-physics.scene; requires one actual request and explicit qualification marker. Keep existing Engine-authored scene and both prefab policy gates unchanged. Additional actual Rust SceneAsset gate checks class/reference/serialized property restoration, no preactivation handles, native body velocity/damping, spring tuning, circle/box material and query geometry, distinct handles, solver step and stale handles on destruction, then existing 48-slot reuse. No production Engine code change, no new joint schema yet; prioritize restoring Editor compilation and proving initial four mappings end to end. New CI pending; no local Rust or browser build. Rust-authored prefab export, remaining seven joints, full capability matrix, full game.init/renderer and feature clipping remain pending. No dependency/default backend/tag/release changes.


## PH2d.4e.4 — Rust-authored all-Joint Prefab runtime gate (2026-12-08)
Editor afa5e22 host-tools passed 48089664288; Linux/Windows in progress when inspected. Pin Editor b0fbeab46c5a4b07e983881f161e657d2d6cb119 (production FsBuilder native-prefabs export of AllJoints.prefab). Preserve actual Rust SceneAsset and Engine-authored fixtures, add bounded native prefab byte capture and public class counts, require exact request and completion marker. Actual ESM deserialize, instantiate both policies, check seven persistent joints' reference/anchor values and real native state, MouseJoint starts idle, two instances occupy 44 distinct handles. Change spring tuning independently; synthetic UI-plane touch through actual Input event target with second mouse listener temporarily disabled tests real Mouse adapter capture/settings/move/release; not OS input or renderer qualification. Step, destroy one instance preserving other joint handles, destroy scene and template, stale handle rejection and existing 48-slot reuse. No production Engine code changes, no local test/build, new CI pending. Native Prefab variant/nested inheritance, full numeric capability matrix, editor gizmos and full game.init/player remain pending. No dependency/default backend/tag/release changes.


## PH2d.4e.9 — Native collision matrix qualification (2026-12-08)
Editor 7cc8723 verify 48099456964 Linux X11 and host-tools passed, Windows still running at inspection. Engine prior fc3d044 feature-plan 48091292712 and native 48091292665 passed. Pin Editor 41fb71b3c342ab94642033c70d0532f100f381ce with explicit matrix and production CollisionPairs.prefab export. Runner independently checks exact 32-row settings (0=1,1=2147483648,31=2,others=0), bounded prefab bytes and class counts, requires request and completion marker. Browser verifies generated bootstrap replaces incoming matrix without mutation, actual PhysicsSystem2D signed bit31 keys, two separated overlapping static/dynamic circle pairs, inherited group 2/high-bit native category/mask and explicit group4 zero mask, contact only for allowed pair, stale resource handles and existing 48-slot capacity reuse. Existing default-group gates and original direct Engine baseline remain unchanged. New CI pending; no local Rust/Chromium run; do not mark native matrix acceptance until pass. No production Engine changes, no Visual Matrix UI/gizmos yet, no dependency/default backend/tag/release changes. Next verify CI then implement authored Scene View collider/joint gizmos.


## PH2d.5.1 — Renderer-independent runtime debug snapshots (2026-12-08)
Engine 4352a15 native 48101376435 and feature-plan 48101376511 passed previously. Editor b38de4f verify 48105824626 still running at inspection; editing input gates not yet accepted. Add version-neutral Physics2DDebugPrimitive/Snapshot types and explicit optional debugSnapshot operation to Physics2D plugin registry, IPhysicsWorld optional capture and PhysicsSystem2D.captureDebugSnapshot(maxPrimitives=4096). Box2D world records admitted float32-meter shape geometry after successful creation, tracks enabled bodies and existing joint ownership; bounded on-demand idle capture rejects invalid budget/overflow before native batch read, produces detached immutable world game-unit body origins, circle/polygon outlines, geometric AABBs and joint body-origin links. Disabled resources omitted; destroy/close removes ownership. Existing debugDrawFlags/drawDebug unchanged and unsupported on this backend; no renderer, native broadphase AABB, exact joint anchors, contact normal or manifold, editor IPC or runtime automatic per-frame overhead beyond shape metadata. Browser gate checks actual WASM pose, sensor/offset and descriptor mutation isolation, box, bounds, joint link, freezing, overflow, teleport, disable/re-enable and teardown, preserves earlier gates. No local build/Chromium run; new CI pending, do not mark acceptance. Next validate CI and implement renderer sink/feature clipping, then precise joint/contact capabilities where supported. No native ABI/dependency/default backend/tag/release changes.

## PH2d.5.1a — Restore native/WASM roundtrip debug dependency gate (2026-12-08)
Engine c985517 native CI 48106819532: Windows native passed; Linux native and WASM failed because the shared Node data-URL TypeScript fixture omitted the new runtime debug-snapshot import (ERR_UNSUPPORTED_RESOLVE_REQUEST). Feature-plan Linux/Windows planners passed; Vulkan compiler still in progress at inspection. Link actual collider-geometry and debug-snapshot modules explicitly in the shared roundtrip fixture, retaining the existing engine-boundary stubs and all prior tests. Add a shared real-host regression for exact primitive budget, invalid budgets, immutable descriptor/pose snapshots, body-origin joint links, native teleport, enable/disable and child-first teardown. Both Node-API and WASM roundtrips register it. No production API/renderer or native ABI changes, no skipped assertions, no relaxed tolerances. Editor b38de4f failed five headless egui tests on unapplied TexturesDelta; Editor 3c3cbae2f798e0329922904495f4ea4bbcdb89a1 fixes fixture cleanup only. No local native build or Rust/Chromium test; new CI pending. Confirm complete native and real browser gates plus Editor input gates before proceeding to renderer sink/feature clipping; do not mark PH2d.5.1 accepted yet. No dependency/default backend/tag/release changes.

## PH2d.5.2a — Bounded debug line projection and render sink port (2026-12-08)
Engine c35a27a feature-plan 48108449838 and native 48108450298 passed all jobs, including actual compiled browser and real Editor package; PH2d.5.1 accepted. Editor 84d9f02 verify 48110210606 passed (matrix viewer compile/unit gate; no OS UI screenshot). Add public version-neutral buildPhysics2DDebugLineFrame/submitPhysics2DDebugSnapshot and Physics2DDebugLineSink replaceFrame port. On demand, project detached world-unit origins (static/dynamic/kinematic), tessellated circles, closed polygon outlines, geometric bounds and body-origin joint links to immutable semantic line records; default 16 circle segments, configurable 3..128, bounded line budget default 65536/max 262144, reject invalid geometry/budget before calling sink once. Empty frame clears prior lines by sink contract. No renderer, camera, GPU allocation, per-frame hooks or legacy draw path; line style/projection and resource ownership belong to future Rendering V2 sink. Add standalone tests and actual WASM browser submission/overflow/clear marker required in both existing browser scenarios. FC planner adds optional physics-debug-2d requiring runtime-debug, physics-2d and render-core; planning only, public physics-framework export does not physically clip projection or metadata yet. New CI pending; no local full build/native/Chromium test. Next verify tests then implement real V2 pass/sink with camera and lifetime qualification, and physical feature clipping. No Editor/Dashboard source, dependencies, default backend, tag/release changes.

## PH2d.5.3a — Runtime debug wire producer (2026-12-09)
Engine 15b074a native 48115126471 and feature-plan 48115126594 passed; Editor a2273d1 verify 48129297959 passed. Add explicit encodePhysics2DDebugPacket over existing Physics2DDebugLineFrame, version 1 JSON kind physics-debug-2d, 32 lowercase hex session ID (correlation only, not authentication), sequence 1..u32 max with no wrap within session, 8192 lines / 2 MiB / coordinate magnitude 1e9, known roles only, canonical detached fields. Empty lines clear receiver; session owner supplies sequence and transport. Add golden wire fixture docs/contracts/physics-debug-2d-v1.json mirrored by Editor and Node contract/real projection/negative tests in existing planner CI. No socket, automatic capture, runtime identity negotiation, remote access, camera transform or GPU renderer; new CI pending, no local full build. Next pair strict Rust decoder/receiver lifecycle and separately qualify authenticated local transport, rate/backpressure and runtime view; feature physical clipping still pending. No dependencies/default backend/tag/release changes.

## PH2d.5.3b — Local byte-stream framing producer (2026-12-09)
Engine 601edf8 feature-plan 48212045622/native 48212045615 and Editor 93e68c1 verify 48212173566 passed. Add createPhysics2DDebugStreamPreamble and encodePhysics2DDebugStreamFrame for caller-owned native/Node byte streams: CPD1 + 32 raw token bytes, then u32 big-endian byte length and canonical bounded JSON. Separate launcher-provisioned fresh secret, no token generation/storage, socket or automatic sending. Add shared protocol doc and Node framing/negative tests to planner CI. Browser/WASM cannot use raw TCP and needs separate transport. No peer OS attestation, TLS, remote listening, rate/backpressure, launcher wiring or GPU rendering. New CI pending; next qualify Rust loopback adapter and launcher/transport lifecycle. No dependencies/default backend/tag/release changes.

## PH2d.5.3c.1b — Private bootstrap reader and Node loopback peer (2026-12-09)
Engine 8537525 feature-plan 48214188901/native 48214189070 passed. Editor 12f2a1e verify 48219052271 still running (host tools passed); do not supersede or mark transport accepted yet. Mirror exact Editor CDB1 bootstrap doc. Add Node-only scripts/physics/physics-debug-bootstrap.cjs strict 54-byte binary stdin reader requiring EOF within absolute 2s, rejecting excess/truncated bytes, invalid magic/zero port/zero token without credential diagnostics. Add physics-debug-node-peer.cjs explicit loopback-only connection, injected actual Engine stream codecs, CPD1 preamble, bounded connect/write timeout, monotonic sequence owned by peer, one in-flight write with concurrent rejection (no queued frame), malformed frame does not consume sequence, close/error teardown. Node tests cover bootstrap format, split/extra/truncated bytes, EOF deadline, actual loopback frames, busy rejection and real child stdin bootstrap; CI-only probe loads actual TS codecs, not shipped runtime. No native engine/JSB or browser connection, no Editor launcher-to-Node cross-repo gate yet, no automatic capture/rate policy/ack or production host wiring. Successful write is local completion not receiver acceptance. No dependencies, default backend, tag or release changes. New Engine CI pending; next verify both gates, qualify cross-language launcher/Node bridge and cancellable worker/latest-frame publication.

## PH2d.5.3c.3a — Opt-in runtime sampling before capture (2026-12-09)
Engine 03b6562 feature-plan 48219424189/native 48219424200 passed; Editor 9b012d8 verify 48220452236 passed actual cross-repo fixture transport on Windows/Linux, worker 6e3843b verify 48224406727 still running at inspection. Add backend-neutral Physics2DDebugSampler accepting a capture source and async frame sender; explicit monotonic host tick, default 10 samples/sec (integer 1..30), default 4096/max 8192 primitives, max 8192 lines bounded to wire budget. Rate and busy gates execute before capture, no catch-up, queue or automatic callbacks; one in-flight send, attempt consumes interval even on capture/projection/send failure, errors propagate to host, permanent stop prevents new capture without cancelling already-started send. Empty snapshots sent as complete clear frames. Node tests cover exact boundary, busy, failed attempt, stop, clock and budgets. Actual compiled WASM scene qualification uses real system.captureDebugSnapshot and encoder behind sampler, tests skip-before-capture and empty after teardown; require new marker in both existing browser scenarios. No timers, connection ownership, automatic AFTER_PHYSICS registration, idle heartbeat, receiver-side rate limit or production Play Mode/browser transport. Sampling caps attempts, not total bytes/sec; host must supply monotonic ticks outside solver step and maintain cadence or handle disconnect. New CI pending, no local full build; next receiver-side rate admission and actual worker integration, then browser/view. No Editor/Dashboard changes, dependencies, tag/release.

## PH2d.5.3c.3c.1 — Actual Node sampled transport probe (2026-12-09)
Engine 3c997ac feature-plan 48224762569/native 48224762543 passed; Editor e82b6d2 verify 48226827298 still running at inspection (Linux workspace test step completed, host tools passed); do not supersede Editor gate. Add CI-only physics-debug-sampled-probe.cjs using actual TS Physics2DDebugSampler, line projection, wire/stream codecs and Node peer on real monotonic clock at 10Hz. Synthetic capture source produces moving dynamic-body origin crosses and an empty replacement, no production PhysicsWorld or player. Finite default sends exactly three packets and closes; explicit hold mode continues sampling nonempty frames until a caller-owned temporary test-only marker exists, then sends repeated empty frames until externally stopped (30s maximum probe lifetime). Marker carries no credentials, is never read/executed and is not a production protocol/control channel. Two real Node child/loopback regressions check ordered sequence, exact line geometry, empty replacement, hold marker and termination. Existing one-shot probe unchanged. New Engine CI pending; no local full build. Next pin this commit after CI and add Editor worker cross-repo test observing nonempty and empty mailbox states and stop/join, then browser transport/runtime view. No dependency, wire protocol, Editor/Dashboard source, default backend, tag or release changes.

## PH2d.5.3c.4a — Explicit same-origin browser HTTP debug client (2026-12-09)
Editor 9e04ee1 verify 48228257078 passed including sampled worker cross-repo gate; Engine 584dbd9 feature-plan 48227508449/native 48227508409 passed. Choose fixed same-origin HTTP POST over raw TCP/WebSocket for browser preview only. Add public Physics2DBrowserDebugPeer implementing sampler sender port, exact canonical IPv4 loopback HTTP origin with explicit non-default port, fixed route, separate bearer header, existing JSON codec and sequence, one in-flight request, no credentials cookies/referrer/cache/redirect/CORS, 2s AbortController deadline, require 204 acknowledgement, terminal close on ambiguous delivery, invalid local frame does not consume sequence. Explicit close aborts request, no retry or persistence. Five Node fetch-adapter tests, actual compiled WASM Chromium scene qualification now sends real captured 33-line and empty frames to isolated CI Node HTTP endpoint with exact Host/Origin/auth and header/packet assertions, require marker in both existing scenarios. CI-only fixed credentials not production provisioning. Add browser transport contract with Rust admission requirements. No Rust server, production token provisioning, idle expiry, server rollback, automatic callbacks or Play Mode integration; no TLS/OS peer identity guarantee. New CI pending, no local full build. Next implement strict Rust same-origin admission/body bounds/session expiry then real browser cross-repo gate/view. No dependency, Editor/Dashboard changes, default backend, tag/release.

## PH2d.5.3c.4c.2 — Trusted Chromium private-pipe host (2026-12-09)
Editor 1117211 verify 48250361303 passed; Engine f6ca311 feature-plan/native passed. Add Node-only physics-debug-chromium-pipe.cjs (bounded 1MiB NUL-delimited CDP, one in-flight command, deadline, ignore events, no logs) and physics-debug-chromium-host.cjs (CDB1 stdin, explicit trusted Chromium executable, temporary fresh profile, inherited DevTools pipe not TCP, create and attach owned target, exact top-level root URL + configurable one-shot page sink, recheck at execution, remove sink before synchronous handoff frozen options, no persistent init script/retry). Startup bounded 8s; explicit signal cleans direct child/profile best effort; abrupt Rust host kill/process-tree cleanup unresolved. Default sandbox enabled, explicit CI-only exception; Linux headless qualification only. Three tests including real Chromium child -> actual TS browser peer/wire codec -> isolated Node HTTP fixture endpoint, two frames and empty replacement, no credential-bearing page asset. No actual Rust browser gate or compiled WASM page in this new test, no production Play Mode, no dependencies. CI pending, no local full build. Next pin accepted Engine host in Editor and actual Rust listener/launcher Chromium cross-repo gate; then compiled WASM preview producer and runtime view. No Editor/Dashboard changes, tags/releases.


## PH2d.5.3c.4d.2b — Compiled Engine WASM debug preview fixture (2026-12-09)
Editor baf9721 Verify 48281215435 Linux and host-tools passed, Windows running at inspection; leave Editor head unchanged. Dashboard 911c89b Verify 48280894918 passed. Engine 6bb2fec feature/native passed. Add CI/development producer scripts/physics/debug-preview/stage.mjs using actual ccbuild HTML5 ESM profile, verified pinned solver package and independently supplied digest, non-overwriting new output/assets tree + explicit inventory.json, strict Rust-compatible relative names and existing 4096/32MiB/128MiB budgets. Fixture browser uses actual settings startup, Scene/Node activation, dynamic CircleCollider2D and real fixed solver steps, backend-neutral sampler and browser peer; one-shot private CDP hook, no credential assets, no renderer/game.init. New required Engine Linux gate qualifies exact staged inventory via isolated Node HTTP oracle and real Chromium private-pipe launch with random credentials: 22-line first frame, moved body second, empty third after destruction, one WASM fetch. No production preview, Rust listener qualification for this compiled fixture or UI, no new dependency or default change. Generated tree trusted and immutable during loading; inventory is not signed or authenticated, no hostile filesystem guarantees. New CI pending, no local full Engine compile/browser execution. Next pin this revision after gates pass and connect actual compiled inventory to Editor snapshot/private launcher, retaining both earlier gates. No tag/release.


## PH2d.5.3c.4d.2b.1 — Compiled preview producer module resolution (2026-12-09)
Engine fb75603 feature-plan 48283056851 passed; native workflow 48283056983 native Windows/Linux passed, 46 WASM roundtrip tests and existing private Chromium host passed, new compiled preview stage failed before ccbuild: MODULE_NOT_FOUND ../package-box2d-wasm.cjs. Root cause: createRequire anchored at Engine package.json, while relative packager path assumed script directory. Resolve packager explicitly from stage.mjs directory; keep package-root require for ccbuild. Add actual CLI subprocess regression (unrelated cwd, no npm/solver needed, missing args and invalid digest must fail with correct diagnostics and create no output); require it in native Windows/Linux CI before source preparation. Also use -10*PTM_RATIO for fixture gravity per PhysicsSystem2D game-unit setter, not a solver/default change. Editor baf9721 Verify 48281215435 all jobs passed including snapshot/Chromium; Dashboard 911c89b Verify 48280894918 all jobs passed. New Engine CI pending; compiled runtime/Node oracle not yet exercised by failing run, no Rust integration yet. Keep all existing gates; no dependency or release change. Next qualify producer and pin accepted Engine for actual Rust receiver. No tag/release.


## PH2d.5.3c.4d.2c — Required compiled WASM → Rust receiver CI gate (2026-12-09)
Engine 79c3e03 Verify 48291343557 native Windows/Linux, CLI regressions, compiled producer/private-pipe Node oracle and actual scene qualification passed; original Rust export still in progress at inspection. Feature plan passed. Editor baf9721 and Dashboard 911c89b full CI passed. Pin Editor c75847278fe4d47c3055b538b314c3dee57278e2 (new strict compiled inventory consumer and explicit ignored actual_compiled_wasm_chromium_roundtrip; Editor CI pending). Reuse the exact staged compiled output from required Node oracle, export its path via GITHUB_ENV, and invoke the Rust test after pinned toolchain install before existing Rust Web export. Require actual staged files, explicit Engine root/Node/Chromium, three admitted 204 frames, moved real WASM body, empty replacement, expiry and graceful host stop. No second solver compile or substituted TS fixture. Existing Engine workflow has no concurrency cancellation; preceding run remains independent. Existing Rust export/interoperability gates retained, now use same new pinned Editor checkout. New combined gate not yet executed; no local Rust build, no production preview/worker/UI, no dependency/default or release change. Next inspect both repo CI results; only then progress to browser worker and view. No tag/release.


## PH2d.5.3c.4e.3 — Trusted Engine browser host stop contract (2026-12-10)
Editor 8c27501 Verify 48354549249 Windows/host-tools and 169 Linux tests passed including browser worker regressions; actual Chromium physics roundtrip passed, independent asset smoke again failed before any TCP connection (8s). Engine 2bb2067 and Dashboard 911c89b full CI passed. Extend actual Engine Chromium host CLI with optional final absolute stop-marker path (basename stop, existing real parent, empty regular file only; no content read); 25ms polling, immediate preexisting marker supported, cancellation can interrupt startup after valid CDB1 bootstrap, cleanup failure propagates nonzero even on cancellation. Require observation of direct Chromium child exit within existing 2s cleanup wait; no process-tree guarantee. Keep signal-only invocation and no secrets in marker/argv. Add marker validation unit test and actual Chromium wire-frame tests for both signal and marker shutdown. New CI pending, no local Chromium run. Next use actual CLI from Rust managed worker gate; asset smoke remains separate required gate. No dependencies, wire/default changes, tags/releases.


## PH2d.5.3c.4e.4 — Required actual compiled WASM managed worker gate (2026-12-10)
Engine 67c7546 feature/native/WASM 48359446790/48359446854 passed all jobs including marker shutdown and compiled Rust receiver. Editor cf7eb2e Verify 48359588727 passed all jobs, 169 Linux unit tests and all three Chromium gates; Dashboard 911c89b passed. Prior asset startup flake root cause remains unknown. Pin Editor 42b43eada001405fc9f727a643e606e427583c46 (new compiled worker test, CI pending); require actual_compiled_browser_worker_managed_roundtrip after direct Rust receiver gate, with same compiled output and actual Engine CLI. Assert latest mailbox connected sequence 3 empty then managed stop and join; earlier observed frames validated without requiring observer to see all frames. Direct receiver still asserts all geometry and motion, Node oracle still required. Reuse compiled bytes, no additional solver build, no retries/skips, retain existing Web export gates. New CI pending; no local Rust/Chromium execution, production UI/Play Mode and process-tree guarantee remain pending. No dependencies or tags/releases.


## PH2d.5.3c.4g.3 — Dedicated compiled physics preview receipt producer (2026-12-10)
Engine main 6bf11cb full CI previously passed. Editor PR #1 b7bdde6 and PR #2 c79cd65 compiled but failed two overlay harness texture-delta drop assertions; parent fix 54a5133, stacked fa87816d merges fix and introduces strict receipt verification for typed trusted preview. Engine fixture stage now writes receipt.json last, with kind physics-debug-2d-fixture, version 1, SHA-256 of exact inventory bytes and each listed asset, matching mirrored contract. Producer is trusted stable new output, bounded file counts/bytes, no overwrite, remove incomplete output on stage failure. Add lightweight Node test for exact binary/text hashes, overwrite and missing asset failure. Existing Node oracle and pinned Rust inventory-only direct/managed gates unchanged; new receipt-to-typed-worker actual Chromium gate still pending after Editor PR acceptance (CI sandbox override must remain CI-only). Receipt is not signed provenance or current scene identity; fixture only, no production Play Mode or ordinary Web Build promotion. No new dependencies, tags/releases. New Engine CI pending.


## PH2d.5.3c.4g.4 — Actual receipted trusted preview worker qualification (2026-12-10)
Engine main 6e70f13 feature/native/WASM 48466753202/48466753204 passed all jobs with receipt producer and previous compiled direct/managed gates. Editor PR #2 fa87816 Verify 48466660165 passed all jobs, 191 Linux unit tests plus three Chromium gates. PR #1 54a5133 Verify 48466470972 passed Windows/host-tools and 189 Linux unit tests; credential-free Asset Smoke failed create-target before TCP despite D-Bus isolation, direct receiver and managed worker passed. Root cause unresolved. Pin Editor 4690ee0078ed814e35435d322526b41f74dc7757 (stacked draft PR #2) for cross-repository qualification. Add separate mandatory actual_receipted_trusted_preview_worker_roundtrip after existing inventory-only managed gate; same exact staged bytes, no rebuild, receipt and stop contract byte comparison normalized for line endings, typed request path, shared compiled frame/clear/stop/join assertions. CI no-sandbox only through explicit cfg(test) override; production typed launch still removes override. Preserve Node oracle, direct receiver, managed inventory-only and production Web export acceptance. New CI pending, no local Rust/Chromium run, no automatic game preview or runtime scene identity, no dependencies/tags/releases.


## PH2d.5.3c.4g.6 — Authored native scene physics preview producer (2026-12-10)
Engine 632589f feature/native/WASM all passed (48468811260/48468811290), including typed receipt worker. Editor PR #2 4690ee0 Verify 48468756051 and PR #3 ea8c670 Verify 48469911888 all passed. PR #1 prior asset smoke failure remains flaky. Extend fixture stage with explicit native-export-dir mode reading only bounded Rust SceneAsset and verified physics settings, same solver digest and collision masks, new distinct receipt kind physics-debug-2d-authored-native. Dedicated browser deserializes exact native bytes, rejects unknown classes/dependencies, initializes actual world, activates and fixed-steps, emits three debug frames including clear. Add lightweight input/kind regression and mandatory Engine WASM CI Node oracle from actual Rust export after existing Web exporter (second Engine compilation); verifies mover x64 and movement, joint, scene/WASM request, empty teardown. Retain old gates. New gate not yet run; current Rust typed fixture loader intentionally rejects new kind, no authored association or automatic handoff yet. No production renderer/scripts/assets/Play Mode, no dependencies/tag/release. Next Rust authored receipt loader and build snapshot binding, actual cross-repo gate.


## PH2d.5.3c.4g.8 — Actual authored native worker qualification (2026-12-10)
Engine ff975d4 CI 48471731329/48471731184 all green, authored Rust SceneAsset Node oracle passed. Editor PR #3 1536530 Verify 48475941196 Linux/host-tools passed, 197 unit tests and all three Chromium gates green, Windows still running at inspection. Pin Editor 91f8b11bef0fcafcbac776cfadbdd943703d61a6 (draft PR #3) for new cross-repository actual_authored_trusted_preview_worker_roundtrip. Exporter example and worker test share authored fixture construction; worker independently regenerates snapshot, compares exact native export, verifies mirrored authored/receipt/stop contracts and actual authored receipt against served buffers. Engine exports COCOS_AUTHORED_DEBUG_PREVIEW from existing stage and runs separate mandatory Rust gate after Node oracle, requiring nonempty observed geometry with joint/dynamic origins, clear seq3, immutable snapshot and managed stop/join. Latest-only may skip an early frame; Node oracle verifies both and motion. No additional compilation/staging or retry, existing fixture/direct/managed/typed/export gates retained. New CI pending, no local Rust/Chromium run, no verified presentation association, settings provenance or production Play Mode. No dependency/tag/release.


## PH2d.5.3c.4g.9 — Actual authored EditorApp association gate (2026-12-10)
Engine 221a226 CI 48477454223/48477454244 all passed, including authored native Rust worker gate. Editor 91f8b11 Verify 48477380654 Windows/host-tools and 197 Linux tests passed, direct and managed Chromium gates passed, standalone asset smoke failed before TCP at create-target; unresolved flake. Pin Editor 233576289c1a9484394a50f491186bff4591705a from draft PR #3, add mandatory actual authored EditorApp association/reservation gate using existing authored stage and same shared scene. App retains pending BuildSnapshot and promotes only when typed verified Worker receives authenticated sequenced frame; test checks reservation, actual nonempty frame, scene match/edit mismatch/restore, immediate Stop revocation and geometry clear, reservation release only after join and unchanged scene history. No renderer or OS window interaction, no automatic stage/build launch, settings provenance or gameplay loop. Existing Node oracle, worker, fixture, direct receiver and production export gates retained. Explicit no-sandbox only in test build. No additional compile/staging, no retries, no dependency/tag/release. New CI pending; no local Rust/Chromium run.


## PH2d.5.3c.4g.11 — Owned build-to-EditorApp qualification (2026-12-10)
Engine d11bdd1 CI 48481772720/48481772814 passed all gates including pre-staged EditorApp association. Editor PR #3 0475899 Verify 48492983014 Windows/host-tools and 201 Linux unit tests passed, direct/managed physics Chromium passed, independent Asset Smoke failed on child exit; root cause unresolved. Pin Editor 625ad9f3a590ce3478b3a7c48b5964e2e31a21f9 on draft PR #3. Add mandatory actual_owned_authored_preview_build_and_association gate with existing trusted solver package/digest, locked Engine tooling and explicit Node/Chrome; actual Editor worker compiles its own private stage from snapshot and project settings, verifies receipt/settings/solver, observes geometry and association/edit/restore/stop/join, checks previous build/web output and history unchanged. One additional Engine compilation intentionally exercises owned path, no pre-staged preview passed to it. Retain every existing gate, no retries or relaxed production deadlines. New CI pending, no local Rust/Chromium run, no GUI/menu, continuous gameplay, or process-tree guarantee. Dashboard unchanged, no dependency/tag/release.


## PH2d.5.3c.4g.12b — Explicit continuous authored simulation candidate (2026-12-10)
Engine d4745f2 CI 48506143782/48506143788 passed all jobs including owned build-to-App. Editor PR #3 5170be2 Verify 48509508983 was running (host-tools passed); leave its head and existing Engine Editor pin unchanged until compile acceptance. Add explicit authored stage --continuous, distinct receipt kind physics-debug-2d-authored-continuous and config mode; legacy fixture and finite authored 3-frame gates unchanged. Shared authored browser loads fixed-step PreviewClock (60Hz, max 4 steps per tick, excess wall time discarded), sequential awaited sampler ticks at existing 10Hz rate, terminal error stops loop, best-effort pagehide cleanup; same actual WASM solver, gravity and physics-only restrictions. New clock tests, receipt/CLI regressions, mandatory actual Chromium oracle of 8 sequential nonempty frames with later movement, same native Rust export and independently trusted solver; extra compilation intentionally exercises distinct producer. Host abort ends oracle; not a clear-frame or graceful in-page teardown guarantee. No Rust receipt admission, toolbar continuous activation, production loop, scripts, GPU or long-session qualification yet; keep finite Rust gates, no protocol/deadline changes, no retries. New CI pending, no local Engine/Chromium run, no dependencies/tag/release. Next explicit Rust mode and receipt/settings binding, actual worker/App integration, bounded session lifetime and stop qualification.


Contract compatibility correction: keep mirrored finite authored and receipt v1 documents byte-identical to pinned Editor; continuous candidate has its own `docs/contracts/physics-debug-authored-continuous-v1.md`. No runtime change. The previous continuous candidate commit's CI may be superseded; inspect this revision's gates.


## PH2d.5.3c.4g.12c — Actual Rust continuous owned-preview qualification (2026-12-10)
Engine 253d2e2 CI 48510605932/48510606097 all passed, including actual eight-frame continuous Chromium oracle. Editor 5170be2 Verify 48509508983 all passed including Asset Smoke; root cause of prior flake unproven. Pin Editor 1c6cadc321cb47e2255691d04bbb79bb4eb18c9f (draft PR #3, Verify 48512205507 in progress), compare mirrored continuous contract and invoke mandatory actual_owned_continuous_physics_preview after the Node oracle. Additional independent owned compilation exercises the explicit mode, exact receipt/config/native scene/settings/solver verification, sequence >=8 with motion, scene association/edit/restore, Stop/clear/join/reservation, unchanged project output/history. Rust continuous worker adds cooperative 15-minute runtime cap; not a hard OS cleanup deadline. Finite gates and Node oracle retained, no retry or auth/idle deadline changes. Toolbar remains finite until new gate acceptance. New CI pending, no local Rust/Chromium run, no graceful in-page clear, Pause/Resume or production Play Mode. No dependency/tag/release, Dashboard unchanged.


## PH2d.5.3c.4g.13a — Local playback policy and renewed pointer gate (2026-12-10)
Engine 31cc0ef CI 48512352202/48512352411 passed all gates. Editor 773367a Verify 48514685659 passed Windows, host-tools, Linux workspace (206 lib tests including continuous pointer selector and 100ms lifetime), direct/managed Chromium; independent Asset Smoke failed at create-target, zero HTTP requests, pipe closed after startup deadline. Previous b72115f run 48513748154 cancelled. Root cause of Chromium startup flake unresolved; do not relax or skip gate. Pin Editor 773367ad4022f147e154ca446f09e376875f9bc0 for existing actual owned continuous gate which now drives real egui mode/Start/Stop pointer controls. Add Engine-local PreviewPlayback (same receipted clock module) with strict running/paused transitions, single fixed step only when paused, reset monotonic clock and discard fractional/paused debt on control boundaries, immutable local result with completed step count, terminal on solver exception (no retry or success acknowledgement). Continuous browser uses controller tick; existing awaited 10Hz sampler and finite fixture unchanged. Five new policy tests on existing mandatory clock suite; no global command sink, IPC, Rust control UI, authenticated acknowledgement or actual pause-in-Chromium acceptance yet. Next design bounded authenticated commands and execution acknowledgements, then actual paused sampling/step/restore qualification. New Engine CI pending; no local Rust/Chromium run, no dependencies/tag/release, Editor/Dashboard unchanged.


## PH2d.5.3c.4g.13d — Browser playback peer candidate (2026-12-10)
Engine 154368d CI 48517114993/48517114881 all passed. Editor 227a5ba Verify 48526102410 Linux workspace and direct/managed Chromium passed; Windows loopback fixture failed Winsock 10054 reading rejected connection with unread body; Asset Smoke create-target/zero HTTP remains flaky. Editor 914c810 corrects header-only rejection fixture, new CI pending. Keep existing Engine pin and gates. Add standalone BrowserPlaybackPeer with canonical loopback bootstrap, bounded 1KiB streaming response, strict command fields/sequence and compact JSON validation, one 2s exchange deadline, serialized poll/apply/ACK, immutable execution result only after 204, close on ambiguity/no retries, six fake-fetch tests in mandatory Node suite. No stage/receipt/launch activation yet; existing continuous loop unchanged. Next distinct control capability and actual cross-repo browser gate; then worker/UI. No local Rust/Chromium run, dependencies/tag/release or Dashboard change.


## PH2d.5.3c.4g.13e — Explicit playback artifact and real Chromium oracle (2026-12-10)
Engine 84f5aee feature CI 48528918021 passed; native Windows/Linux and mandatory Node playback-peer suite passed, WASM 48528918128 still running at inspection. Editor 914c810 Verify 48528674033 still running; retain pinned Editor 773367a, Windows portability fix unconfirmed at inspection and prior Asset Smoke flake unresolved. Add separate --playback producer mode, config continuous-playback and receipt kind physics-debug-2d-authored-playback; hash nonempty clock and playback peer modules, require matching config, reject peer in old receipts. Only controlled mode dynamically imports peer after first authenticated geometry; serialize geometry, control exchange and solver ticks, poll at most 10Hz while running or paused; close on failure/pagehide. Add mandatory real Chromium/Box2D WASM Node oracle (Rust native export) sending pause, exact single-step ACK, resume, checking stationary/moving geometry and no frames before ACK. This is not Rust receiver or Editor UI qualification; Rust receipt admission/worker capability and actual cross-repo controlled gate pending. All old gates unchanged; new Engine push may supersede prior run. No local Rust/Chromium run, dependencies/tag/release or Editor/Dashboard change.


## PH2d.5.3c.4g.13e.1 — Controlled Chromium failure observability (2026-12-11)
Engine f620766 feature/native jobs passed; WASM 48529467886 failed only at new controlled gate with generic 15s frame deadline, root cause not established. All preceding gates passed. Add fixed authored runtime phase labels and explicit CI-only private-pipe observation of failure flag/whitelisted phase, no exception/console/DOM dump or credentials; add aggregate phase/frame/poll/ACK/module counters to oracle errors, require three ACKs and one peer fetch. Preserve 15s deadline, geometry assertions, auth and no retries. This is a diagnostic improvement, not a claimed root-cause fix. Editor 914c810 CI 48528674033 all passed; historical Chromium Asset Smoke flake unproven fixed. Editor 1a8b58a adds distinct receipt admission tests with playback launch explicitly disabled until worker integration. Keep existing cross-repo pin for baseline, new CI pending, no local Chromium/Rust run, dependencies/tag/release or Dashboard change.


## Serialized Events V2 — ExtEvents-inspired replacement (2026-12-11)
Owner requests a first-class replacement of authored Cocos event handlers in Engine and Editor. [SERIALIZED_EVENTS_V2_ROADMAP.md](SERIALIZED_EVENTS_V2_ROADMAP.md) defines EV0–EV9: typed event core, persistent/dynamic bindings, generated method identity and converters, native serialization, Inspector picker, built-in migration, clipping/bundles, offline conversion and removal of old authored EventHandler/cc.ClickEvent runtime after parity. Preserve Node/input/internal event dispatch semantics. Shared source remains Editor cocos-shared/engine-features, synchronized to Engine. Independent track; current physics gate still active. No event runtime code or deletion in this commit.


## PH2d.5.3c.4g.13e.2 — Fetch empty response compatibility and exchange diagnostics (2026-12-11)
Editor 1a8b58a Verify 48694133396 passed all jobs. Engine b4ae1bf feature CI 48694203751 and native Windows/Linux passed; WASM 48694203912 failed at controlled preview runtime phase control-exchange (all prior gates passed). Root cause not established. Browser Fetch null-body status may expose an empty stream rather than null; change 204 validation to require no Content-Length and prove EOF with zero payload under same abort deadline, no accumulation; nonempty body still fails. Add fake-browser empty-stream/invalid-payload regression and fixed local exchange phase labels (poll-request/poll-empty/command-decode/command-apply/ack-request/ack-empty), only whitelisted labels exposed to private CI observer, no raw exception/credentials. Keep 2s/15s deadlines, no retry, no old gate removal. This is a compatibility candidate, not confirmed root cause. Editor playback worker stays disabled; independent EV0–EV9 Serialized Events V2 roadmap added on both repos. New CI pending, no local Chromium/Rust run, dependencies/tag/release, Dashboard change.


## WR0–WR7 — Web Runtime JS/WASM profiles (2026-12-11)
Owner requests selectable Web Engine build output. [WEB_RUNTIME_PROFILES_ROADMAP.md](WEB_RUNTIME_PROFILES_ROADMAP.md) defines JavaScript-only (qualified JS/asm.js modules), WebAssembly-accelerated (JS core plus selected WASM modules), optional later explicit Dual. Existing NATIVE_CODE_BUNDLE_MODE 0/1/2 covers upstream native-code bundling only; custom Box2D WASM host requires a separately qualified JS implementation. Profile independent of physics backend, feature clipping and target. Actual artifact/loader verification, incompatible capability errors, staged output/cache/receipt, Build Window persistence, external bundle ABI and real target benchmarks planned. No full TS-to-WASM claim, silent fallback or automatic default change. WR0/WR1 independent; real runtime gates before UI. No implementation of Web profile switch in this commit.


## PH2d.5.3c.4g.13g — Mandatory actual Rust controlled HTTP gate (2026-12-11)
Engine 855c489 CI 48699964155/48699964210 passed all gates including actual Chromium Pause/Step/Resume; exact prior control failure not observed. Editor 88297cd Verify 48699776548 Windows/host-tools and Linux workspace/physics passed, independent Asset Smoke create-target zero HTTP flake remains. Pin Editor 0b3a041aa4e9ef21e546527a9b1aaac483352c46 (new head CI pending) for verified playback proof and direct actual adapter test, keep all previous gates. After Node controlled oracle, reuse same staged receipt but regenerate independent native scene/settings from Rust fixture and verified project input, compare mirrored contract, run actual_verified_playback_chromium_roundtrip with private credentials, Pause/Step/Resume execution ACK and stationary/moving geometry, cleanup. Not production worker or UI gate, no mailbox activation. New CI pending, no local Rust/Chromium run, dependency/tag/release. WR0–WR7 mirrored Web runtime profile plan added; Dashboard unchanged.


## PH2d.5.3c.4g.13i — Managed playback worker mandatory integration (2026-12-11)
Engine 4e5d6f4 CI 48702701288/48702701322 passed all jobs including actual controlled Node and direct Rust HTTP gates. Editor fe4ad14 Verify 48703317183 Windows/host-tools/Linux workspace passed, standalone Asset Smoke failed at create-target with zero HTTP, unresolved prior flake. Pin Editor 36ed80269be84ee4831cfdf5c67dd9b8ec85027e for new actual_verified_playback_worker_roundtrip after direct Rust gate, preserving every existing gate. Real managed worker consumes independently verified playback assets; public request/view API, exact ACKs and latest-only frame sequence barriers, stationary paused and stepped samples, resumed motion, immediate stop revocation, clear and join. Unit regression for contention/stop and frame-only worker denies control. Only retry local contention before acceptance; no retry of an accepted command. Production owned Playback and UI remain disabled until new actual gate passes. New CI pending, no local Rust/Chromium execution, dependencies/tag/release. WR/EV roadmaps unchanged; Dashboard unchanged.


## PH2d.5.3c.4g.13j — Owned controlled playback qualification (2026-12-11)
Engine 5b33dc4 CI 48709444707/48709444801 and Editor 36ed802 Verify 48709392211 all passed including actual controlled managed worker and latest Asset Smoke (historical intermittent failure unresolved). Pin Editor 6372361564bfa26d9927809ab6bb99ee72e4143f for actual_owned_playback_worker_roundtrip after prebuilt managed worker gate. Explicit owned build --playback, typed verified capability handoff, shared managed launch and ACK/geometry oracle, fresh project solver inputs, previous Web output/settings unchanged, 330s startup and 15s command qualification window. Keep all previous gates; toolbar still finite/continuous, owner control and actual UI pending. New CI pending, no local Rust/Chromium execution, dependency/tag/release; WR/EV roadmap and Dashboard unchanged.


## PH2d.5.3c.4g.13m — Mandatory owned Playback toolbar qualification (2026-12-11)
Engine 51d21a4 CI 48717812459/48717812522 and Editor 70502e4 Verify 48718844983 passed all jobs, including actual owned controlled worker and egui widget pointer regressions; historical Chromium Asset Smoke flake remains unproven fixed. Pin Editor 70399c28638d9c854858cfa3513137780112eca7 for new mandatory actual_owned_playback_owner_association_and_controls after existing owned worker gate. Explicit Finite/Continuous/Playback selector (finite default, session-local, locked through join), actual pointer Start/Pause/Step/Resume/Stop, owner scene/design mismatch and pre-frame denial, exact execution ACKs, panel open, reservation, unchanged history/output, post-join unlock. Actual worker gate still checks geometry motion and exact step. Keep all previous gates, no click retries, no OS GUI acceptance claim. New CI pending; no local Rust/Chromium execution, no dependencies/tag/release; Dashboard and WR/EV plans unchanged. Graceful shutdown/settings provenance/production Play remain pending.


## PH2d.5.3c.4g.14a — Cooperative runtime teardown candidate (2026-12-11)
Engine 51f5047 CI 48725556001/48725555873 passed all including actual owned playback toolbar pointer gate. Editor 70399c2 Verify 48725474359 Windows/host-tools/Linux workspace passed; independent Asset Smoke create-target zero HTTP failed (historical flake unresolved). Implement controlled-only fixed one-shot private CDP shutdown intent; stop scheduling tick/poll, settle in-flight exchange, close sampler/peers and attempt scene/asset deferred destruction even on failure, verify no lifecycle errors and empty real debug snapshot before fixed completion flag. Separate opt-in Node host graceful signal with 2s deadline, exact top-page check and no retry; existing immediate abort and Rust marker/production Stop unchanged. Actual controlled Node oracle now requires local cleanup confirmation before browser close; three cleanup policy tests mandatory. No guarantee of singleton world/native WASM module disposal or all descendants; next typed Rust shutdown outcome/fallback integration, actual Stop gate. Existing gates retained; new CI pending; no local Chromium/Rust run, dependencies/tag/release, Editor/Dashboard changes. WR/EV plans unchanged.


## PH2d.5.3c.4g.14b.1 — Explicit cooperative shutdown CLI contract (2026-12-11)
Engine 238f412 Verify 48743572105/48743572220 passed including actual controlled teardown and prior Editor toolbar gate. Editor branch feat/physics-scene-identity 70399c2 Verify 48725474359 failed independent Asset Smoke (known intermittent startup); Dashboard 911c89b Verify 48280894918 passed. Add opt-in final absolute marker basename shutdown, sibling stop for immediate cancellation; legacy stop and signal launches unchanged. Only explicit cooperative intent plus fixed CDP confirmation and completed host finally returns dedicated exit status 10; normal/immediate exit 0 is not proof, missing hook/failure returns 1. Immediate cancellation wins. Extend existing actual Chromium host test with cooperative fixture, missing hook and immediate-stop compatibility, plus marker validation. This qualifies the CLI transport separately from existing actual solver cleanup; Rust integration not yet changed. Next Rust typed outcome, keep receiver servicing bounded in-flight exchange while controls/geometry revoked, require exact 10 only after requested shutdown, immediate stop on early cancellation, actual owner/worker gate and repin Editor. No local Chromium run, new CI pending; no dependency, tag, release, Dashboard or Editor changes. No hostile-local or process-tree guarantee.


## PH2d.5.3c.4g.14b.3a — Mandatory actual Rust cooperative shutdown qualification (2026-12-11)
Engine e30462c CI 48752938297/48752938361 passed including real Chromium host CLI modes. Editor df3975e Verify 48755269292 Windows/host-tools and Linux workspace probe passed; independent Chromium Browser Preview step failed and later Linux gates were skipped (historical intermittent failure remains unresolved; exact cause of this run not independently verified). Pin Editor df3975e749f0e3f7b3151893e2ae39961a07aea4 in physics-native.yml and add mandatory actual_verified_playback_cooperative_shutdown immediately after the existing direct Rust playback gate, before managed worker/owned/toolbar gates. Verified byte-identical mirrored shutdown contract before commit; CI additionally diffs exact contract and requires existing controlled receipt/project inputs. New gate reuses actual solver, authenticated Rust HTTP, Pause/Step/Resume ACK/geometry oracle and requires typed CooperativeConfirmed after one-shot shutdown and bounded drain. Preserve all previous gates, deadlines, legacy stop paths and existing runtime. New Engine CI pending; no local Rust/Chromium execution, dependencies, tag/release or Editor/Dashboard changes. Production worker remains on legacy stop; next integrate cancellation/drain with exact admission and typed terminal outcome only after actual gate passes, then actual worker and toolbar qualification. No native module/process-tree or OS GUI proof.


## PH2d.5.3c.4g.14b.3b.2 — Mandatory cooperative Worker and fallback qualification (2026-12-11)
Engine 9e550f4 Feature Plan 48758090449 and native Windows/Linux passed; WASM job 149890626601 in run 48758090616 explicitly passed Actual verified controlled preview cooperative shutdown through Rust adapter (direct actual solver/Chromium/Rust HTTP, exact typed confirmation), then progressed to Actual owned controlled playback build through Rust worker; overall WASM still running at inspection. Editor 5b4086d Verify 48759296237 running (host-tools passed); 8bcf4f8 CI superseded. Pin Editor 5b4086dbc474b07e0a51c6d62cc7d58aa4795704 in physics-native.yml. Require three independent steps after existing legacy managed controlled Worker gate and before owned build/toolbar: actual_verified_cooperative_playback_worker_roundtrip (actual Pause/Step/Resume geometry/ACK, exact CooperativeConfirmed and join), actual_cooperative_host_early_stop_fallback (real CLI, no initial frame admitted, exact ImmediateStopped), actual_cooperative_worker_pending_stop_fallback (test-only deterministic queued-before-dispatch Stop on real worker, exact ImmediateStopped, revoked controls, empty terminal geometry and join). Verified all test names exist at pin, mirrored shutdown contract identical; all previous gate commands/deadlines unchanged except Editor pin, no continue-on-error or skip. Existing Engine run not cancelled (workflow has no concurrency cancellation). New CI pending, no local Rust/Chromium run, no dependencies/tag/release or production behavior change. Awaiting-ACK/in-flight actual fallback and owner/toolbar activation remain separate; require new Worker/fallback gates to pass before production opt-in. Historical independent Editor Chromium Asset Smoke failure unresolved. No process-tree/native-module or hard kill-reap guarantee.


## PH2d.5.3c.4g.14b.3b.3b — Mandatory actual awaiting-ACK Stop fallback (2026-12-12)
Engine 12abcaa Verify 48759840873/48759840865 fully passed (WASM job 149896621848 direct cooperative, cooperative Worker, early and queued fallback all individually successful, plus existing owned/toolbar gates). Editor 5b4086d Verify 48759296237 Windows/host-tools and Linux workspace passed; independent Actual Chromium Engine browser peer through Rust preview host failed again. Dashboard 911c89b G0 passed. Pin Editor c7f99d49aeedb1a06a52d064927512b3862e2819 and add mandatory actual_cooperative_worker_awaiting_ack_stop_fallback immediately after the queued Stop gate. Actual solver and authenticated HTTP 200 command response write, cfg(test)-only bounded rendezvous before next poll consumes execution ACK, public Pause/Stop, unchanged confirmed state, revoked controls, empty terminal geometry, exact ImmediateStopped and join. Does not prove browser nonexecution, partial body/write interruption or process-tree termination. Exact mirrored shutdown contract verified and previous gate commands/deadlines preserved. Production Worker and toolbar remain legacy; next after this gate passes enable verified owned Playback cooperative policy and expose typed outcome through existing owner/toolbar with actual pointer regression; retain separate partial-I/O and error fallback tests as appropriate. New Engine/Editor CI pending, no local Rust/Chromium execution, dependency/tag/release or Dashboard changes. Independent Editor browser smoke remains unresolved.


## PH2d.5.3c.4g.14c.1 — Owned Playback cooperative Worker activation qualification (2026-12-12)
Engine 13a1f36 Verify 48993954569/48993954830 fully passed including awaiting-ACK fallback and all previous gates; Editor c7f99d4 Verify 48993897204 fully passed (historical independent Chromium smoke did not recur, root cause not resolved). Pin Editor f8388a91d8a5a14ca3a6668a5a2a9370c094b693 which selects cooperative policy for verified owned Playback only, rejects missing/mismatched bounded shutdown contract before stage, preserves legacy prebuilt regression and Finite/Continuous. Existing mandatory actual_owned_playback_worker_roundtrip now requires exact CooperativeConfirmed after real Pause/Step/Resume geometry/ACK and retains previous output/settings sentinel checks. Existing toolbar gate runs through new production path but does not yet assert typed owner outcome. No change to gate commands, deadlines, runtime or exact mirrored shutdown contract (verified). New CI pending; next retain and present typed result after owner join, assert actual pointer Stop outcome and reservation through cleanup, repin. No local Rust/Chromium execution, dependency/tag/release or Dashboard changes; no process-tree/partial-body cancellation guarantee.


## PH2d.5.3c.4g.14c.3 — Mandatory joined outcome and toolbar paint qualification (2026-12-12)
Engine cc41000 Verify 48995962536/48995962573 fully passed including actual production owned cooperative Worker and prior toolbar gate. Editor f8388a9 Windows CRLF fixture failure corrected in 2aa5a0b, whose Verify 48997041914 host-tools/Linux workspace passed, independent Chromium browser smoke failed and Windows still running at inspection. Pin Editor 937fff35e5c5ce71fe3cf93a19270ce903b991e0, including owner retained typed shutdown outcome, CRLF fixture correction and actual egui paint-output assertions. Existing actual_owned_playback_owner_association_and_controls gate now requires exact CooperativeConfirmed after pointer Stop and Join, no outcome during reservation, real text shapes for Stopping physics… then Physics cleanup confirmed, no stale stopping/immediate label, retention across mode selection. Raw fixture unit regression must show unconfirmed end. Gate name, commands, deadlines and exact mirrored shutdown contract unchanged (verified). No OS GUI/pixel acceptance, no new runtime behavior. New CI pending; next PH2d.5.3c.4g.14d settings provenance after qualification. No local Rust/Chromium run, dependency/tag/release or Dashboard changes. Independent Editor browser smoke unresolved.


## PH2d.5.3c.4g.14d.2 — Mandatory staged settings provenance and inspector qualification (2026-12-12)
Engine d30e652 Verify 48997786795/48997786811 fully passed including joined outcome and toolbar paint. Editor d863098 Verify 48998196874 fully passed, including Windows CRLF fix; historical intermittent browser smoke root cause not established. Pin Editor 21318d0db616c6d7a0b7f4f057bdf1d9948de847, encompassing immutable verified staged settings provenance and read-only Physics Debugger inspector. Existing actual_owned_playback_worker_roundtrip checks detached proof against expected manifest, immutability across project config mutation and revocation on stop. Existing actual_owned_playback_owner_association_and_controls checks fixture values and real egui widget paint output, no view before matching connected frame, after scene mismatch, Stop or Join. Gate names, commands, deadlines and exact mirrored shutdown contract unchanged (verified). This proves staged inputs and authenticated session association, not live solver settings attestation, current disk drift or OS pixel acceptance. New CI pending. Next PH2d.5.3c.4g.14d.3 bounded off-thread comparison to current normalized project settings, distinguish unavailable from drift. No local Rust/Chromium execution, dependencies/tag/release or Dashboard changes.


## PH2d.5.3c.4g.14d.3 — Mandatory current configuration drift qualification (2026-12-13)
Engine 2f0b592 Feature Plan 49000436518, native Windows/Linux and actual owned Worker provenance passed; WASM 49000436485 failed at actual Inspector toolbar (job 150715623816, unapplied egui TexturesDelta on drop). Editor 21318d0 Verify 49000382673 Windows/host-tools passed, independent Linux Chromium preview failed. Pin Editor 2abb52931a580648d886f28ffc403f16e917f67c: fix Inspector harness delta disposal; shared normalized configuration parser/limits, scoped 1s off-thread config monitor, freshness 3s, matching/changed/unavailable and revocation at Stop. Actual owned Worker gate now tests matching -> changed -> invalid -> restored config, unchanged verified proof. Existing Inspector and prior toolbar assertions remain mandatory. Gate names/commands/deadlines and shutdown contract unchanged (verified). No live solver or current package integrity attestation; filesystem latency not hard-bounded, no UI I/O, auto-restart or runtime mutation. New CI pending; next actual Inspector drift paint assertions and normalization edge regression, then final settings qualification. No local execution, dependency/tag/release or Dashboard changes. Independent Editor browser smoke unresolved.


## PH2d.5.3c.4g.14d.4 — Mandatory actual settings drift Inspector qualification (2026-12-13)
Engine dbf5e56 Verify 49002427808/49002427810 fully passed including actual owned Worker drift and prior Inspector/Toolbar paint; Editor 2abb529 Verify 49002360326 fully passed (historical independent Chromium smoke not root-cause fixed). Pin Editor 35989c3f12c7eff67985ea6d61113b5f4f99eb20 for existing mandatory actual_owned_playback_owner_association_and_controls gate: real config capacity change 48 -> 32 -> invalid JSON -> restored, actual observed Matching/Changed/Unavailable/Matching plus mutually exclusive egui paint labels, staged capacity remains 48, reservation retained and worker stays live, original bytes restored; prior ACK/scene/Stop/Join assertions intact. Editor unit regressions cover normalization equivalence, actual changes, missing/invalid/oversize/unsupported inputs and freshness boundary/future sample. Gate names/commands/deadlines and exact shutdown contract mirror unchanged (verified). New CI pending, no local Rust/Chromium execution, dependencies/tag/release or Dashboard changes. No live solver or package attestation, OS pixel proof or hard filesystem latency guarantee. After qualification, revisit PH2 production Play Mode plan and select next bounded slice.


## PH2e.3b.1 — Actual compiled Engine game stage, bounded initial profile (2026-12-13)
Engine 5eddc1c final physics/settings gates passed; Editor 93d9237 Verify 49010246697 Linux/host-tools passed, Windows workspace still running at inspection. Preserve Editor branch and workflow. Add dedicated scripts/managed-game/stage.mjs using actual Engine-local ccbuild HTML5 ESM BUILD fixed base/2d/ui/gfx-webgl/legacy-pipeline; accepts independent native scene file, existing empty private assets path and bounded design size, rejects component/script/UUID/prefab unsupported inputs and invalid references. Bounded portable compiler inventory, exact scene bytes, config/import map/index and candidate game.init/run/director.runSceneImmediate bootstrap. No receipt from Engine; Rust seals/reloads later. Four stage unit cases plus mandatory actual ccbuild stage-only test after locked dependencies/debug info; fixture is not runnable proof. No actual boot/renderer/asset/script/physics support yet; no authenticated ready marker, no Play routing, no user project output publication. Existing physics gate pins unchanged. Next independent Rust component-free export binding + controlled CLI invocation + actual cross-repo receipt oracle; later extend game resources and qualify actual startup. New Engine CI pending; no local execution, dependency/tag/release/Dashboard change.


## PH2e.3b.2–3 — Mandatory Rust authored game stage receipt (2026-12-13)
Engine 52f120c Verify 49011357745/49011357813 fully passed including actual ccbuild stage-only profile. Editor 93d9237 Verify 49010246697 fully passed. Pin Editor 56195f5bdd62444fb2345314010b32de8b73638e in new independent managed-game-stage job (35min), leaving existing physics pin, jobs, commands and timeouts unchanged. Locked Engine dependencies and pinned Rust host tools; exact mirrored stage contract verified; mandatory actual_managed_game_stage_receipt exercises independent component-free native scene export, trusted Node child, real ccbuild and detached receipt, exact scene/config/design/module, lifecycle Starting not Running. No browser boot, render readiness, scripts/assets/physics or Play integration claim. New CI pending; no local execution, dependencies/tag/release or Dashboard changes. Next actual game boot and lifecycle oracle for initial profile before extending capabilities.


## PH2e.4a.1 — Actual component-free game boot qualification (2026-12-13)
Engine 9f8724d Verify 49082385438/49082385434 fully passed including separate managed-game-stage actual Rust native receipt (job 150980094149); Editor 56195f5 Verify 49082333950 Windows/host-tools passed, independent Chromium preview failed again. Keep both Editor pins and all physics gates. Extend actual game entry with local bounded phase/failure markers, design resolution, disabled splash for initial profile, WebGL device/pipeline/swapchain check, actual runSceneImmediate identity. Add mandatory Chromium boot oracle in managed-game-stage job before Rust receipt: real ccbuild staged native component-free fixture with globals/child position, exact loopback immutable map, explicit headless SwiftShader and private CDP pipe, bounded startup/diagnostics, independent Engine singleton inspection for game.inited, not paused, scene/node identity/active/position, WebGL pipeline and >=3 advancing Director frames, actual required requests, no unexpected missing resources; direct child teardown. No Camera means no proof of GPU draw/present/pixels, no runtime-ready authentication, no scripts/assets/physics or Play routing. Existing stage contract unchanged (compatibility); boot qualification separate. New CI pending, no local execution, dependencies/tag/release/Editor/Dashboard change. Next camera/render and builtin-resource qualification or fix boot gate failures before authenticated Rust runtime.


## PH2e.4a.2 — Opt-in single Camera and actual render operation qualification (2026-12-13)
Engine dfc21ed Verify 49085985762/49085985825 fully passed including actual Chromium component-free WebGL boot and Rust receipt. Editor 56195f5 prior Windows/host-tools passed; historical independent Chromium probe remains unresolved. Preserve default component-free CLI/profile, exact mirrored stage-v1 contract, Rust pin and physics gates. Add explicit --camera/managed-game-webgl-camera-v1 profile: one enabled directly owned built-in Camera, exact component references/backlink, solid color clear, valid clip range/visibility/color, no render texture/postprocess/prefab/scripts/assets/physics. Reject unsupported camera fields and invalid ownership before compiling. Same fixed Engine features. Add preflight regression and native camera fixture; existing mandatory Chromium gate runs original component-free oracle plus independent camera oracle with actual active on-screen camera, fixed clear color, test-only wrappers around original endRenderPass/queue.submit/device.present and Director AFTER_RENDER events; require >=3 successful returns/events each, frame progress, no missing resources, restore observers on success. No synthetic draw, production hooks or GPU pixel/readback guarantee; clear-only scene, no mesh/UI draw assertion. Camera profile not yet admitted by Rust adapter, no authenticated readiness/Play routing. No local Rust/Node/browser run, dependency/tag/release or Editor/Dashboard changes. Next actual camera CI, independent Rust camera export/profile admission, then trusted runtime transport and readiness.


## PH2e.4a.2a — Bounded Chromium boot harness shutdown (2026-12-13)
Engine ee5ade7 Feature Plan 49087608043 and native Windows/Linux passed. Managed-game-stage job 150996633531 in run 49087608045 failed component-free boot with Chromium direct child did not exit; camera render oracle passed, Rust receipt step skipped, WASM still running at inspection. Previous finally could mask the original boot failure; no proven renderer defect or exact Chromium nonexit cause. Extract test-only shutdown helper: bounded Browser.close (500ms), close private pipe, wait for observed exit, then SIGTERM and SIGKILL with independent 2s waits; report escalation and fail if no observed direct exit. Preserve original boot error alongside cleanup failures, attempt listener and staging cleanup independently. Two deterministic fake-child regression tests passed locally on Node 22.16.0, now mandatory alongside unchanged actual boot and camera assertions in CI. Startup/render deadlines, production runtime, profile, physics gates and Editor pins unchanged. No local actual Chromium/Rust/ccbuild run, no process-tree termination or hard OS reap guarantee. New CI pending. Editor main read returned 42b43ea older than reachable managed-game pin 56195f5; do not overwrite or rewind Editor. Dashboard 911c89b unchanged. No dependencies, tag or release. Next confirm both boot gates and Rust receipt, reconcile Editor main before independent Camera export/profile admission and authenticated readiness.


## PH2e.4a.3b — Mandatory authored Camera receipt qualification (2026-12-13)
Engine 0c5a45d Feature Plan 49088587247 and native Windows/Linux plus managed-game-stage job 150999687977 in run 49088587264 passed; WASM still in progress at inspection, leave running. Editor main 42b43ea was an ancestor of prior pinned 56195f5 (48 ahead, 0 behind); non-force fast-forward via 15e7d02 and fixture correction 7678bfc, no history discarded. Pin Editor 7678bfc58f4894597a2729dbb0c5063121cf9713 for managed-game-stage only, verify byte-identical stage and camera contracts, add required actual_managed_camera_stage_receipt step after existing default receipt. Actual independent authored native export, trusted ccbuild, exact receipted scene bytes and selected profile/design; not a combined Rust-authored Camera browser boot gate or authenticated readiness. Existing Chromium boot/camera and default receipt steps retained; all physics pins/jobs/deadlines unchanged. Camera contract text retains historical producer checkpoint. No local Rust/ccbuild/Chromium execution; new CI pending. Next verify Editor unit tests and Engine cross-repo receipt, then qualify actual Rust-authored artifact boot/transport. No dependencies, Dashboard change, production Play activation, tag or release.


## PH2e.4a.4b — Mandatory Rust-authored detached Camera artifact boot (2026-12-13)
Engine 0c5a45d all CI passed. Engine 8fb94d2 feature/native passed; managed-game-stage job 151003683171 in 49089859191 failed component-free create-target (Chromium debug pipe closed, bounded DBus diagnostics), both receipt steps skipped; WASM still running at inspection. Editor 7678bfc Verify 49089829101 Windows/host-tools and Linux workspace passed (254 lib tests), independent asset smoke failed at create-target/no TCP accepts, other Chromium physics gates passed. Root cause of browser startup instability unknown. Extract existing boot oracle into shared test-only module, retain original two fixture gates and deadlines, add explicit authored assets entry with mandatory absolute input and expected scene SHA-256, bounded snapshot, profile/design validation, no recompilation/substitution or receipt served. Pin Editor 822db4beb0c61ec3f5cbc715bf1d440f19af6685 only in managed-game-stage, require actual_managed_camera_artifact_boot; after successful prerequisite toolchain setup all four qualification steps execute independently even after another fails (not continue-on-error). Both contracts still exact mirrors; all old boot/receipt assertions and physics jobs preserved. Actual authored test uses detached verified bytes, real Director/Camera/render oracle; not production Rust HTTP, authenticated readiness, pixel proof or process-tree guarantee. No local Rust/ccbuild/Chromium execution, new CI pending. Next verify independent receipts and authored boot, diagnose startup flake separately; then production readiness transport. No dependencies, tag/release or Dashboard changes.


## PH2e.4b.1b — Mirrored private readiness wire and Engine codec (2026-12-13)
Engine 4d93d3a Feature Plan 49091131035 and native Windows/Linux passed, managed-game-stage 151007668265 native Chromium step failed again, independent receipt/actual authored gates still pending at inspection. Editor 822db4b Verify 49091042218 independent Linux Chromium smoke failed; host-tools passed, Windows running at inspection. Leave current CI running and retain existing Editor pins. Mirror exact managed-game-private-readiness-v1 contract from Editor d8a72ac11a01b74722f4133c1929a9599d368ebd; add narrow Node codec GRC1 -> GRR1 preserving nonzero u64 big-endian session, opaque 32 bytes and lowercase ASCII receipt/scene hashes. Reject malformed/oversize/undersize/non-ASCII/zero session frames; no input mutation, no secrets in diagnostics. Mandatory two codec unit tests in managed-game-stage boot step. Codec alone cannot qualify boot or authorize lifecycle; no host transport, actual cross-language gate, authentication of untrusted browser, new production readiness or Play behavior. Next verify authored boot/receipt results and Rust admission CI, add explicit cross-language private-pipe test then actual trusted runtime host. No local actual Engine/Rust/Chromium execution, dependency/tag/release or Dashboard change. Historical startup blocker unresolved.


## PH2e.4b.2b — Required actual cross-repo private readiness codec interoperability (2026-12-13)
Engine 4d93d3a managed-game-stage job 151007668265 in 49091131001 passed both Rust receipts and actual detached Rust-authored Camera Chromium boot; native Chromium step failed, job remains failed. Engine 8e42153 feature/native passed, actual boot/codec step passed in 49091686272, later gates running at inspection. Editor d8a72ac host-tools passed, Windows/Linux running at inspection. Add test-only readiness-wire.probe.mjs: exact 172-byte stdin plus EOF, reject over/under length, real codec, one stdout response and exit, no secrets/logs, no child creation or actual boot claims. Pin Editor 4c4210af32a94c1289e5fb44c0a16e21861ba278 only in managed-game-stage, mandatory explicit actual_engine_readiness_private_pipe before browser gate, independent prerequisite-success condition and no continue-on-error. Verified all three contract blob hashes identical. Gate checks real private Rust/Node subprocess challenge exchange and malformed inputs, no Running promotion. Existing boot/receipt/physics gates retained, 5s codec admission window unchanged. No production transport, host liveness, cancellation or process-tree guarantee. No local Rust/Node execution; new CI pending. Next actual trusted browser host readiness integration bound to immutable artifact and live session, after checking CI. Dashboard unchanged, no dependency/tag/release.


## PH2e.4b.3a — Live Camera host qualification and exact artifact binding (2026-12-13)
Engine ea33dd7 Feature Plan 49092094693/native Windows/Linux passed; actual Rust/Node private readiness gate passed in managed-game-stage job 151010703294 (49092094684), later gates running at inspection. Engine 8e42153 managed-game-stage 151009417949 passed all boot/receipt/authored gates; WASM still running. Editor 4c4210a host-tools passed, Windows/Linux running in 49092049704. Add test-only live-qualification-host with disjoint owned control directory, exact reconstructed Rust v1 receipt and scene digests before serving, existing fixture Camera boot/render oracle, nonsecret boot-qualified marker, private GRC1/GRR1 and EOF, live check then keep browser running until stop marker with >=3 post-ready Director frames. Add receipt identity unit regressions and mandatory actual compiled Camera subprocess gate (wrong receipt rejected before boot, exact readiness, live host after stdout EOF and successful post-ready stop). No generic production host, Rust owner, authenticated actual Rust readiness, cancellation, process-tree or GPU pixel guarantee. Existing gates, profile and pins unchanged; no dependency/tag/release or Dashboard change. New CI pending; no local actual ccbuild/Chromium/Rust execution. Next actual Rust detached artifact + live host integration, verify cross-language receipt reconstruction and then generalize fixture-only oracle. Historical Chromium startup instability unresolved.


## PH2e.4b.3b — Required Rust-owned actual live Camera qualification (2026-12-13)
Engine 7a8425f Feature Plan 49092617946 passed; 49092617913 native/WASM and private-pipe, live Camera readiness/post-ready frames, both Rust receipts and detached authored boot passed, independent native Chromium boot failed. Editor 4c4210a Verify 49092049704 fully passed. Pin Editor 0e6727d7b4da76f1dea0a1767807ad65e2124e8f only in managed-game-stage and add mandatory actual_rust_owned_live_camera_host gate with exact mirrored readiness/live contracts. Four contract blob hashes verified. Actual independent Rust export/ccbuild receipt, exact detached inventory, Node reconstruction of Rust receipt, real private challenge/EOF and live direct child, local lifecycle Starting -> Running -> Stopping, stop revokes readiness and reservation stays busy until process reap and stdout reader join. Qualification ledger discarded after reap; no fabricated cooperative ACK or terminal outcome. Existing gates, physics pins and timeouts preserved; no continue-on-error. New CI pending, no local Rust/ccbuild/Chromium run. No generic host, production worker, cancellation, Play, process-tree or GPU pixel proof. Next validate actual cross-language full receipt and live ownership, generalize fixture-only oracle and formalize production shutdown/worker terminal semantics. Dashboard unchanged; no dependency/tag/release.


## PH2e.4b.3c — Live host OS stdout EOF regression (2026-12-13)
Editor 0e6727d Verify 49093965862 fully passed. Engine e9a8a40 Feature Plan 49094009784/native Windows/Linux passed; managed-game-stage 151016710511 in 49094009807 passed all prior gates but actual_rust_owned_live_camera_host failed with Private readiness response deadline; WASM in progress at inspection. Reproduced on local Node 22.16.0 using Python subprocess anonymous OS pipe: stdout.end delivers bytes but no EOF while child lives, explicit writeSync + closeSync(1) delivers bytes and EOF with child alive. This explains a transport-specific failure candidate; CI rerun required for confirmation. Extract exclusive one-shot readiness-output writer (exact 172-byte GRR1, partial write loop, close fd in finally, never use stdout again); host calls it after original live/hash checks, no framing/admission/boot deadline change. Replace stream write timer with fixed small synchronous write to trusted draining parent; no hard OS write bound, production transport still deferred. Add mandatory independent Linux Python standard-library anonymous-pipe regression, local 1/1 passed on Node 22.16.0 with exact output and live child then clean exit. No Chromium/ccbuild/Rust local run. All existing gates and pins preserved, no contract change or dependencies, Editor/Dashboard unchanged. Next confirm actual Rust-owned live gate, then generalize fixture-specific oracle. No tag/release.


## PH2e.4b.4a — Opt-in generic Camera live qualification (2026-12-13)
Engine 42c86b9 Feature Plan 49095065052/native Windows/Linux passed; managed-game-stage 151020066457 in 49095065045 OS anonymous pipe EOF and actual Rust/Node private readiness passed, actual Rust-owned live gate still pending at inspection. Editor 0e6727d Verify 49093965862 fully passed, Dashboard unchanged. Independent opt-in --generic-camera extension: derive expected scene/unique camera owner child-index ancestry, local position, projection and RGBA from exact receipt/scene-bound snapshot after stage validation, reject inactive/malformed ancestry, require bounded design; preserve default fixture oracle and handshake. Two expectation unit tests plus actual live host case with renamed scene, duplicate node names, nested camera, changed position/color and 800x600 design; existing wrong receipt rejection, render/Director, private EOF, post-ready frames and Stop checks retained. New CI pending; no local Node/Rust/Chromium/ccbuild run. Still test-only, SingleCamera only, no full graph/pixel/design framebuffer proof, production cancellation, worker or Play. No new dependency, pin change, tag/release. Next confirm EOF fix and generic actual gate, mirror extension into Editor and qualify independent Rust authored generic scene before worker integration.


## PH2e.4b.4b — Mandatory independent Rust-authored generic Camera live gate (2026-12-13)
Engine 42c86b9 Verify 49095065052/49095065045 fully passed, including actual Rust-owned host after OS pipe EOF fix. Engine 3d15110 Verify 49095565162 passed; 49095565178 native/WASM, expectation tests, both live fixture/generic Camera tests, both Rust receipts, detached Camera boot and Rust-owned live Camera passed; independent component-free Chromium create-target failed, aggregate remains failed. Editor 0e6727d Verify 49093965862 fully passed. Pin Editor 42e7510284ab2d625f74cb85a0c00dda2978fe4a only in managed-game-stage; all five mirrored contract blob hashes verified. New required independent actual_rust_owned_generic_camera_host gate: explicit Authored mode with exact generic extension, independently Rust-authored nested duplicate-name Camera (Workshop Level, 960x540, position -12.5/6.25/80 and RGBA 83/101/149/255), real native export/ccbuild receipt, exact full inventory, generic child-index oracle, private readiness and Stop/Join. Keep prior fixture/receipt/boot/physics gates and deadlines, no continue-on-error. No local Rust/Chromium/ccbuild execution; new CI pending. Still test-only SingleCamera qualification, not production runtime or framebuffer/graph equivalence proof. Next validate actual cross-repo generic gate and design production cancellation, worker ownership and terminal semantics without conflating qualification exit with cooperative ACK. No dependency, Dashboard, tag/release changes; historical Chromium startup instability unresolved.


## PH2e.4c.2b — Mandatory trusted stage + runtime worker qualification (2026-12-13)
Engine 170cb4a Feature Plan 49098477988 and native/WASM/managed-game-stage 49098477965 fully passed, including actual Rust-owned generic Camera. Editor 0e17ea8 Verify 49099144246 Linux/host-tools passed, Windows running at inspection. Pin Editor fff4d75dbe28f025974d0b5ee669abb92f75bee5 only in managed-game-stage; verify five existing contract blob hashes. Add independent mandatory actual_managed_camera_worker_stop_join: real trusted stage with worker BuildControl, verified inventory, actual session-bound readiness through generic Camera host, post-ready frames, owner Busy and immediate Stop revocation, terminal ImmediateStopped only after successful qualification host reap/reader join and worker Join. Preserve previous gates and deadlines; no continue-on-error, no protocol or physics changes. Adapter still test-only: 20s host lifetime, no cooperative ACK or production cancellation guarantees; early Stop may return Cleanup failure and stage errors remain Build failure because string errors cannot prove compiler cleanup. No local Rust/Chromium/ccbuild execution; new CI pending. Next qualify early cancellation and production shutdown outcomes/worker ownership before UI integration. No dependency, Dashboard, tag/release changes.


## PH2e.4c.3a — Explicit early Stop qualification extension (2026-12-13)
Engine ec9d938 Feature Plan 49099862977 and native/WASM/managed-game-stage 49099863043 fully passed including actual managed Camera worker readiness/Stop/Join. Editor fff4d75 Verify 49099811955 fully passed, Dashboard unchanged. Add explicit --generic-camera --cancellable extension; validate receipt/scene first, accept valid preexisting stop marker, poll marker at boot checkpoints and return through existing cleanup, do not suppress CDP/validation/cleanup errors. Empty challenge EOF with valid stop admitted; malformed partial/oversize still rejected, exact challenge still checked for identity, stop checked before ready output. Opt-in early post-ready Stop no longer requires three further frames; default fixture/generic gates unchanged and 20s watchdog retained. Existing actual generic test additionally exercises preexisting stop and actual browser awaiting challenge, both require zero ready bytes and successful exit. No production cooperative ACK, hard I/O or process-tree guarantee. New CI pending; no local Chromium/ccbuild/Rust execution. Next mirror contract and opt in worker only, enforce marker-before-stdin-close, actual Starting cancellation gate. No dependency, tag/release.


## PH2e.4c.3b — Required actual Rust worker early Stop gate (2026-12-13)
Engine ec9d938 both workflows and Editor fff4d75 G0 fully passed. Pin Editor d2892584cb98a1f89a37991ca686043d88b7b664 only in managed-game-stage, all six mirrored contract blob hashes verified. New mandatory actual_managed_camera_worker_cancel_before_ready gate observes real boot-qualified marker before writing challenge, then requests Stop from owner while Starting and requires no readiness, Busy until Join and ImmediateStopped only on successful host exit/reap/reader join. Existing running worker uses explicit cancellable extension; legacy fixture/generic gates retain post-ready frame requirement. No cooperative ACK, hard latency, descendant or production lifetime claim. No local Rust/ccbuild/Chromium execution; CI pending. Next verify early Stop and implement production lifetime/shutdown ACK independently. Dashboard unchanged, no dependencies/tag/release.


## PH2e.4c.4a — Persistent qualification host with lease and pause/close evidence (2026-12-13)
Engine 7688a9d Feature Plan 49101578872 and native Windows/Linux + OS EOF passed; actual early-stop gate and WASM pending in 49101578871 at inspection. Editor d289258 host-tools passed, Windows/Linux pending in 49101474841. Add explicit --persistent on existing generic/cancellable host: no 20s lifetime, five-second monotonic owner lease (atomic increasing decimal file), actual frame progress watchdog, failure on expired/invalid lease. On explicit post-ready Stop invoke actual game.pause, confirm stable Director frames over 250ms, require successful existing HTTP/profile cleanup and clean direct Chromium exit without forced signal; only then emit create-new shutdown-confirmed.json bound to session, receipt, scene and hash of GRR1. No raw secret persisted. This is narrow pause-and-close evidence, not full engine resource destruction or production CooperativeConfirmed; Rust owner must validate separately. Two lease unit tests and actual generic host extension runs >23s with pulses, asserts exact evidence after exit; old fixture/generic/cancellable gates retained. No local actual Node/Chromium/Rust run, new CI pending. No Editor pin, dependencies, Dashboard, UI/Play, tag/release changes. Next validate prior early cancellation and persistent gate, mirror contract and implement Rust lease/evidence admission before production routing.


## PH2e.4c.4b — Required Rust persistent worker qualification (2026-12-13)
Engine 3911d65 Feature Plan/native Windows/Linux/OS EOF passed; actual persistent gate still pending in 49101894152. Earlier 49101578871 private pipe and live Camera step (including Engine early-stop checks) passed, independent compiled Chromium boot step failed; Rust early cancellation pending. Editor d289258 49101474841 Linux/host-tools passed, Windows pending at inspection. Pin Editor 506eeb1023139628e839fbe4f216e0dc7a5b7902 only in managed-game-stage; persistent contract same blob 7cee9b556ef5462565e0b9be74b69c517ce1812c. Existing running and early cancellation gates retained; required Rust lease/binding unit tests and actual_managed_camera_persistent_worker_stop_join added, >23s real runtime, atomic 400ms lease and exact GRR1-bound pause-close evidence after Stop and process/reader/worker Join. Distinct PauseAndCloseConfirmed, not CooperativeConfirmed or full resource destruction. Previous workflows have no concurrency cancellation policy and are left running. No local Rust/Chromium execution, new CI pending. Next confirm early/persistent acceptance, actual lease loss negative gate and production lifetime/shutdown orchestration. No dependency, Dashboard, Play routing, tag/release or physics changes.


## PH2e.4c.5a — Persistent runtime owner lease loss qualification (2026-12-13)
Engine 1daaaa5 Feature Plan/native/WASM passed; 49102257262 managed-game-stage passed private readiness, live Camera persistent/early Stop, all Rust receipt/boot/live worker/early cancellation and persistent worker lease/evidence gates. Aggregate failed because independent component-free Chromium create-target pipe closed. Editor 506eeb1 49102170080 Windows/host-tools passed, Linux failed independent credential-free Chromium asset preview create-target pipe closed; root cause unresolved. Add typed LeaseExpiredError and distinct exit 23 only when original lease expiry reaches host through qualifyBoot's successful cleanup path (AggregateError cleanup failures still generic exit 1). No successful shutdown evidence on lease loss. Extend actual persistent test with fresh session, exact private readiness, one pulse then stale file, assert lease-expired exit and no Stop or ACK before test cleanup. Existing qualification and positive gates retained. New actual test pending CI; no local actual browser execution. No production Rust mapping or process-tree guarantees; next add Rust failure observation while cleanup is active and explicit lease-loss integration. No dependency, Dashboard, tag/release or UI changes.


## PH2e.4c.5b — Required Rust owner lease loss and failure recovery gate (2026-12-13)
Engine 1daaaa5 run 49102257262 actual early cancellation and persistent worker pause/close confirmation passed; native/WASM passed, separate Chromium create-target failure remains. Editor 506eeb1 Windows/host-tools passed, separate Chromium physics preview gate failed. Pin Editor c01c69e08bcd4fcba61fe849c68a144556f66d91 only in managed-game-stage, mirror exact persistent contract extension exit 23 (lease expiry after host cleanup; never shutdown ACK). Require synthetic worker failure-before-Join regression and actual_managed_camera_persistent_worker_lease_loss: stage and actual generic Camera boot, one lease pulse then intentional loss, typed OwnerLeaseExpired after direct exit and reader/worker Join with no ACK, readiness revoked and replacement reservation. Worker bounded three-event queue admits failure during Stopping, no successful Stop after recorded failure. Existing gates and timeouts retained; new CI pending, no local Rust/Chromium/ccbuild execution. Next confirm negative gates, diagnose intermittent Chromium startup, design production shutdown orchestration and cleanup quarantine before UI routing. Actual external browser crash test and descendant containment not implemented. No dependencies, Dashboard, tag/release changes.


## PH2e.4c.6c.1 — Actual owned Chromium abrupt termination probe (2026-12-13)
Editor 46a6ddc CI 49107326504 passed; 7902b90 CI 49121601293 running at inspection. Engine 51302ac native/WASM and all worker gates including lease loss passed; separate component-free Chromium boot still failed. Add opt-in Linux qualification --crash-probe after persistent flags, empty private crash marker only after readiness/valid lease/post-ready frames, direct owned Chromium handle SIGKILL and observed signal exit before crash-observed marker, then real live check rejects and existing cleanup runs. Required actual test in existing live-qualification test file checks exact GRR1, actual exit marker, Node exit 1 and no Stop/ACK. This is injected abrupt termination, not spontaneous browser crash or descendant proof. No new external PID or production command surface; default modes unchanged. Rust mirror and actual quarantine gate next; Editor pin unchanged pending CI. No local Chromium/ccbuild execution, dependencies, Dashboard, tag or release.


## PH2e.4c.6c.3 — Mandatory Rust browser crash quarantine CI (2026-12-14)
Editor 7902b90 Verify 49121601293 and 3bba4c4 Verify 49122699499 passed. Engine 22d5491 Feature Plan 49121802006 passed; 49121802095 native Windows/Linux, WASM, actual live Camera host suite (including abrupt owned Chromium termination), all Rust receipt/worker/lease-loss gates passed; aggregate failed independent component-free Chromium boot at create-target / debug pipe closed. Job 151104580561 stderr includes DBus address errors, not sufficient to establish root cause. Pin Editor 3bba4c4d184b7a6d9209f435167e23a42ca10219 only in managed-game-stage; verified all eight exact mirrored contract blob hashes before commit. Add required independent actual Rust crash quarantine gate (with all eight contract diffs and three targeted lifecycle/worker/host regressions), verifies Rust-observed Running before fault injection, actual crash evidence and original UnexpectedExit, final Cleanup quarantine after Join, no replacement. Preserve all existing gates, timeout and failure semantics; no continue-on-error or retry masking. New CI pending, no local Rust/Chromium/ccbuild run. Next isolate Chromium startup diagnostics and qualify owned process-tree containment before any recovery/reset or Play integration. No source/dependency/Dashboard/tag/release changes.


## PH2e.4c.6d — Chromium startup failure diagnostics (2026-12-14)
Engine aea771e Verify 49196816993 and Feature Plan 49196816692 passed, including mandatory actual Rust browser crash quarantine, all previous native/WASM/managed gates and component-free boot. Prior create-target debug-pipe failures remain intermittent; no proven root cause. Shared ChromiumDebugPipe now records a sticky first close reason (command deadline, input/output close/error/EOF, invalid chunk/JSON/message, budget, mismatched reply, write error or explicit close); existing single-flight, frame limits, generic CDP error and teardown remain. Managed boot oracle includes phase, monotonic launch elapsed, sanitized spawn error code, observed direct exit code/signal and pipe close reason in existing bounded error diagnostic; no new raw argument, frame or profile path logging. Add deterministic private pipe tests to mandatory managed-game-stage; no retries, longer deadlines or relaxed readiness/cleanup. New CI pending, no local Engine/Chromium run. Next qualify process-tree containment and verified recovery before production Play. Editor pin, dependencies, Dashboard, tag/release unchanged.


## PH2e.4c.7a.1 — Linux delegated cgroup v2 containment foundation (2026-12-14)
Engine a59773a Feature Plan 49200838349 passed; native/managed 49200838322 running at inspection. Prior aea771e all gates passed. Add qualification-only LinuxQualificationScope, requiring current dedicated delegated cgroup v2 domain (never root or arbitrary external path), create unique empty child scope, verify cgroup.kill capability, fixed wrapper moves itself before exec; one child launch. Cleanup confirms direct launcher exit before atomic cgroup.kill, waits populated 0, removes owned scope; failure returns no success evidence. Actual Linux test creates an orphaned detached descendant and separate sibling, verifies containment after direct parent exit and isolated cleanup. CI runs exact parser test and actual kernel test inside transient unprivileged systemd delegated service, no skip in actual gate. Local environment cgroup2 mount read-only; real kernel gate pending CI, no claim of success. Scope adapter is not wired into Chromium/Node Rust host yet; privileged or externally migrated tasks, hostile local actors, host death and Windows containment not covered. Next qualify real Chromium with scope and bind cleanup evidence to owner; no reset or Play, no dependencies, Dashboard, tag/release changes.


## PH2e.4c.7a.2 — Actual scoped Chromium crash cleanup evidence (2026-12-14)
Engine a59773a both 49200838322/49200838349 passed. b8429a6 Feature Plan 49201429074, native Windows/Linux and managed-game-stage (including actual delegated cgroup orphan/sibling isolation, all Rust worker gates) passed. Aggregate 49201429020 failed separate WASM Actual owned controlled playback build through Rust worker (physics_debug_worker::actual_owned_playback_worker_roundtrip); not a cgroup gate failure. Add opt-in --linux-scope after existing crash-probe flags: boot oracle launches actual Chromium inside LinuxQualificationScope, verifies populated before live readiness; cleanup always runs cgroup close after direct child teardown, only attaches evidence to original error after ALL cleanup succeeded. Host admits typed injected browser loss and emits separate session/receipt/scene/GRR1-bound scope-cleanup-confirmed.json (no success Stop, exit 1 unchanged). New exact Linux scope contract; existing unscoped mode must not emit evidence. Mandatory actual scoped Chromium test inside delegated unprivileged systemd service checks exact proof after Node exit; retains old test and gates. New CI pending; no local delegated kernel/Chromium execution. No guarantee against migrated/privileged tasks or host death; Rust admission/recovery and Windows deferred. No dependencies, Editor pin, Dashboard, Play, tag/release change.


## PH2e.4c.7a.4 — Mandatory actual Rust scoped crash recovery gate (2026-12-14)
Engine 1055320 Verify 49203225726 and Feature Plan 49203225769 passed, including actual scoped Chromium crash cleanup, native/WASM and previous Rust gates. Editor 77bc8a2 Verify 49205501751 host-tools/Windows passed; Linux workspace parser regression scope_cleanup_evidence_requires_exact_identity_and_all_cleanup_facts passed. Aggregate Editor CI failed independent actual_chromium_preview_assets at create-target / debug pipe closed (served=0), not scoped recovery; root cause unresolved. Pin Editor 77bc8a265e1bfff39921ce548386d5eaa3fe37af only in managed-game-stage after verifying all nine mirrored contract blob hashes, without declaring aggregate Editor green. Add mandatory separate Rust scoped crash cleanup and replacement admission gate: diff nine contracts, run strict parser regression, compile locked lib test executable outside delegation, select unique test artifact from Cargo JSON, verify exact ignored test exists to prevent zero-test pass, execute only that test in unprivileged transient systemd service with Delegate=yes and explicit Node/Chromium/Engine environment. Old unscoped quarantine/lease/boot and actual Linux kernel/Chromium scope gates remain required. No retry/continue-on-error, no change to existing deadlines; new CI pending. No local delegated Rust/Chromium execution. Next confirm full Rust scoped result, address host-death containment and Windows Job Object; no arbitrary quarantine reset, production Play, dependencies, Dashboard, tag/release changes.


## PH2e.4c.7a.5 — Surviving owner Linux host-death containment (2026-12-14)
Engine 6c4be60 Feature Plan 49207447559 passed, native Windows/Linux and kernel orphan scope gate passed; 49207447684 managed/WASM and Rust scoped recovery still running at inspection. Add outer-scope actual Node host-death qualification: owner creates cgroup before launching Node (no inner --linux-scope), verifies exact GRR1 and first lease pulse, direct Node plus other member in cgroup.procs, kills only owned Node child and observes SIGKILL, rejects all Stop/ACK/crash markers. Owner independently runs scope.close (direct exit, cgroup.kill, populated 0, rmdir) and removes private TMPDIR only after confirmed cleanup. Chromium may self-exit on CDP EOF; orphan/sibling regression separately proves surviving descendants. New exact outer scope qualification contract and mandatory delegated systemd CI test; no changes to host runtime protocol, default modes, Editor pin or existing gates. CI pending; no local delegated kernel/Chromium test. Next move scope ownership and private temp cleanup into Rust adapter, then prove actual Rust-owned host death and typed recovery; owner death, externally migrated/privileged tasks and Windows not covered. No arbitrary reset, Play, dependency, Dashboard, tag/release changes.


## PH2e.4c.7a.6c — Mandatory Rust outer scope host-death qualification (2026-12-14)
Editor 247da23 Verify 49210111696 passed ordinary workspace gates; actual Rust delegated kernel fixture still unverified. Editor de16ac1 Verify 49216468062 host-tools passed, Linux/Windows running at inspection. Engine 5071d89 49207962882 actual owner-held Node host death and Rust scoped browser crash recovery passed, native Windows/Linux and WASM passed; aggregate failed independent component-free Chromium boot. Pin Editor de16ac13a069ee931837d3656edad66796b8d55d only in managed-game-stage, verify all ten exact mirrored contract blob hashes including outer scope. Add strict Linux scope parser regression and separate preparation of unique locked Cargo library test executable; use shared CI-only delegated runner with exact test allowlist, existence/list check and unprivileged systemd service. Keep old scoped Rust crash gate and add independent actual Rust outer scope Node fixture (orphan and sibling isolation) and actual Rust-owned Chromium/Node host death worker recovery gates; each runs even after sibling gate failure if preparation succeeded. No retries, relaxed failure handling, dependencies, runtime production changes, Dashboard, tag/release. New CI pending, no local delegated Rust/Chromium execution. Next verify gates, address owner-death limits and Windows Job Object before production Play.


## PH2e.4c.7a.7a — External systemd supervisor owner-death foundation (2026-12-14)
Editor de16ac1 Verify 49216468062 Linux/Windows/host-tools all passed. Engine 532ecd5 Verify 49216856719 and Feature Plan 49216856620 all passed, including actual Rust outer scope kernel/sibling, actual Rust-owned Node host death and replacement admission, previous scoped Chromium crash, native/WASM and component-free boot. Add mandatory Linux systemd supervisor qualification: distinct unprivileged transient service with Delegate=yes, KillMode=control-group, SendSIGKILL=yes, Restart=no and bounded stop/runtime; nested LinuxQualificationScope fixture launches Node and detached descendants, requires membership, private marker triggers only main owner self-SIGKILL. External driver requires exact failed unit signal status and recursive populated 0 or absent service cgroup before private-file cleanup, no success on fallback stop. New qualification contract, existing gates/pins unchanged. Actual new CI pending, no local systemd/delegated kernel run. This is synthetic Node owner foundation, not yet actual Rust/Chromium supervisor integration; systemd availability, supervisor death, migration/privileged tasks and production launch remain unsupported. Next qualify actual Rust owner under supervisor, then Windows Job Object. No dependencies, Dashboard, tag/release changes.


## PH2e.4c.7a.7c — Mandatory actual Rust owner-death supervisor gate (2026-12-14)
Editor 18cd197 Verify 49220249794 Linux/Windows/host-tools all passed. Engine 139b2a7 Verify 49219934412 and Feature Plan 49219934523 all passed, including Node-owner systemd supervisor, Rust scoped crash and outer scope host-death gates. Pin Editor 18cd19779ce5c6c6b32f71b2611b0677015a498d only in managed-game-stage; verified 11 existing exact mirrored contract blob hashes, copy Rust supervisor extension as twelfth contract and require all 12 diffs. Extend existing external supervisor runner with explicit --rust mode, exact ignored library test existence check, fresh private sibling control/TMPDIR, trusted Engine/Node/Chrome env, test executable as direct transient service main (no Cargo/shell), 450s runtime and readiness budget; keep original Node fixture as default and same external signal-exit/empty-or-absent cgroup acceptance. Reject premature service exit with bounded journal diagnostics; failure fallback is not acceptance. Add independent mandatory Rust owner-death step after delegated executable preparation; existing gates remain. CI pending, no local delegated systemd/Chromium/Rust test. Next confirm actual Rust owner-death proof and begin Windows Job Object foundation. No production supervisor/restart/reset API, dependencies, Dashboard, tag/release changes.


## PH2e.4c.7b.2c.2 — Windows named readiness host protocol (2026-12-14)
Editor d0e1f2e CI 49238355376 Linux/host-tools and Windows workspace passed; actual Windows Node private stdout EOF timed out. Node v22.16.0 bundled libuv deps/uv/src/win/fs.c fs__close intentionally skips CRT fd<=2. Editor a1e5217 replaces Windows response channel with unique local named pipe, direct client PID binding, R admission and actual EOF; CI pending. Mirror all three exact Windows contracts from a1e5217; Engine host recognizes explicit Windows-only --windows-readiness-pipe NAME after persistent flags, rejects other combinations, uses one-shot named connection with owner admission byte and bounded close; original non-Windows stdout path unchanged. Add deterministic name and one-shot socket tests (TCP loopback protocol fixture, not actual Windows named pipe); mandatory independent Node regression. No pin update until Windows transport is verified, no actual Windows Chromium gate yet. Prior actual Rust Linux owner-death supervisor failed before readiness; independent component-free boot failure still unresolved. No retries, no weakened EOF/admission, no production Play, Dashboard, dependency or tag/release changes.


## PH2e.4c.7b.2d — Mandatory actual Windows managed runtime acceptance (2026-12-14)
Editor a1e5217 Verify 49245390292 all Linux/Windows/host-tools jobs passed, including actual Windows Job named-pipe response and live EOF. Engine 1704601 Verify 49245594158 native Linux/Windows and Windows readiness writer protocol regression passed; managed-game and WASM still running, actual Linux Rust supervisor pending at inspection. Feature Plan 49245593834 passed. Verified 15 matching cross-repository managed-game contract blob hashes; Engine-only boot qualification contract is not an Editor mirror. New independent mandatory managed-game-windows job on windows-2025 with Node 22.16.0, locked Engine npm dependencies, Rust 1.100.1 MSVC and exact Editor a1e52178893e0fa3695a709933200fe24ffdcd36 checkout; explicit installed Chrome path and version (qualification no-sandbox only). Verify ten applicable Windows contracts byte-for-byte, exact test listing then actual kernel orphan/sibling/kill-on-last-close, named readiness EOF and authored Camera persistent Stop/Join through real Chromium. No retries, no fake frames, no skip on unrelated gate failure after tools/contracts. Existing Linux pin remains 18cd197 to avoid changing pending Linux supervisor investigation; Windows pin independent. No local Windows actual runtime execution; new CI pending, Chromium Windows CDP/cleanup compatibility must be proven. Next validate full Windows gate then Windows host-death and owner-death protection. No production Play, quarantine reset, dependency, Dashboard, tag/release changes.


## PH2e.4c.7b.2d.1 — Managed runtime failure isolation (2026-12-14)
Engine 4a83773 Verify 49247460899 native/WASM and Windows kernel/named readiness gates passed; Windows actual Camera persistent Stop/Join failed before readiness Failed(Cleanup) at 54s. Linux actual Rust owner supervisor failed before readiness Failed(Cleanup) at 26s, recurring on 81bcaab and 1704601; other Linux gates and Feature Plan 49247460836 passed. Add fixed-token failure evidence (boot phase, first CDP close reason, observed child state, cleanup-failed flag) in private control directory only on failure; no raw stderr, path, frame, PID, exception, or success/cleanup evidence. Capture before teardown changes pipe state; bounded allowlist regression, no change to admission or retry policy. Editor parser/pin update follows. Chromium upstream ChromeDriver pipe_builder.cc distinguishes POSIX fd 3/4 from Windows inherited native handles with --remote-debugging-io-pipes; current Node spawn extra stdio path needs dedicated Windows native launcher qualification, not a network CDP fallback. This is a verified platform API discrepancy, not yet proof of actual CI root cause. Linux supervisor nested temp path and boot environment still require diagnosis. No production routing, dependency, Dashboard, tag/release changes.

Final diagnostic integration: Editor 48fc11023477d5bb00dcb8aca2bba75eb218d05b pinned in both managed-game jobs to expose the same bounded Rust parser and original/final failure classification. The actual Linux and Windows gates remain mandatory. Engine tests also distinguish cleanup-unknown when no teardown observation exists. CI pending; native Windows CDP launcher is still a separate unimplemented checkpoint. No contract or success criteria changed.


## PH2e.4c.7b.3a.1 — Mandatory Windows owned host-death acceptance (2026-12-14)
Editor c843aef Verify 49269116361 host-tools passed, Linux/Windows workspace and named-pipe jobs pending at inspection. Prior Engine 7e2069c Verify 49262167764 actual Windows authored Camera persistent Stop/Join, named readiness and kernel containment, native/WASM passed; actual Linux Rust supervisor failed initial=Protocol final=Cleanup phase=create-target cdp=output-eof child=signal cleanup=cleanup-not-failed, root cause unresolved. Pin Windows managed-game job only to c843aef7ef3082df4d9f700e8b4cfc901f4d82d1; ten existing applicable contract blobs verified identical, mirror exact Windows Job host-death contract as eleventh and require SHA256 comparisons. Add shared CI-only PowerShell exact allowlisted Rust runner with case-sensitive test selection/list check, locked manifest and native exit propagation. Independently require orphan/sibling, kill-on-last-close, host-death marker/exit regression, actual direct host-death kernel cleanup, named EOF, persistent Stop/Join and actual authored Camera/Chromium Node host-death replacement admission. Gates run even after sibling failure if tools/contracts succeeded. No Linux pin or supervisor changes; no retry or relaxed criteria. CI pending, no local PowerShell/Windows kernel execution. Replacement admission proves a new session can reserve, not a second browser boot. Next validate actual Windows host-death and qualify actual Rust owner process death, while Linux supervisor root cause remains a separate blocker. No production routing, quarantine reset, dependency, Dashboard, tag/release changes.


## PH2e.4c.7a.7d — Asynchronous systemd Rust boot isolation (2026-12-15)
Engine ab88826 Verify 49270107366 native Linux/Windows, WASM and delegated Rust-owned Node host-death gates passed; actual Rust owner-death supervisor still fails before readiness at create-target/CDP output-eof with child signaled and Cleanup quarantine. Editor c843aef Verify 49269116361 Windows/host-tools passed, standalone Linux Chromium asset preview failed; Editor 57f3c0a Windows cleanup diagnostics/limited private-temp retry CI in progress at preparation. Add independent, non-destructive actual Rust host-death worker preflight in the *same* asynchronous named Type=exec, Delegate=yes, user, workdir, private sibling TMPDIR and bounded systemd service configuration as the destructive owner-death gate. Preflight selects only the already accepted outer-scope Node host-death Rust fixture from the locked compiled test binary; requires normal main exit (ExecMainCode=1, ExecMainStatus=0, Result=success, inactive unit), empty/absent service cgroup, no owner-ready/terminate-owner. It must not SIGKILL the Rust owner or count as owner-death acceptance. External owner-death gate remains independent and mandatory even when preflight fails; no relaxed tests or retries. New Engine CI pending; distinguish supervisor environment boot failure from owner-death-specific fixture behavior before adjusting CDP/cleanup. No runtime/Editor APIs, pinned Editor revision, dependencies, Dashboard, tag/release changes.

## PH2e.4c.7b.3a.3 — Verify Windows Job cleanup under the Engine host (2026-12-15)

Editor 57f3c0ac7bb50054a0f6d59a67f4b96c3cbff4c0 passed Verify 49343447594 on Windows, host-tools and Linux X11, including both new Windows private temp tests. Engine 89de80c job 151848450756 passed actual Stop/Join and Node host death with initial=UnexpectedExit and final=UnexpectedExit on the previous c843aef pin. The earlier Cleanup failure is intermittent. Its cause is still unknown.

Pin managed-game-windows only to 57f3c0a and require exact, individually listed tests for the Win32 contention policy and private directory removal with sibling preservation. All eleven Windows contract mirrors match. Local workflow and allowlist checks found nine distinct Rust tests, with four Node readiness and diagnostic tests passing. Inspect the new Windows run, especially the actual host death and any fixed cleanup phase or OS code. Linux supervisor and WASM pins stay unchanged. Rust owner death on Windows remains a separate gate. No production Play, dependency, Dashboard, tag or release changes.

## PH2e.4c.7a.7f — Supervisor socket budget and retained preflight exit (2026-12-15)

Editor fab8e21251a1b60b8aee1f110d7977e93b25c45c Linux job 151856440464 passed 274 library tests including the new socket path regression. The independent credential-free preview failed before any HTTP request at create-target. Actual Engine and managed worker browser roundtrips passed. This is a targeted pin for managed-game-stage only. It does not imply a green Editor workflow.

Use a short private /tmp/tmp.XXXXXXXXXX/tmp sibling of control, independent of the runner's TMPDIR. Together with the Editor's full 128-bit hexadecimal temp leaf, representative Chrome and Chromium socket paths fit in 98 and 102 bytes. Require the exact socket test separately. For --rust-preflight only, retain normal exit metadata through --remain-after-exit and require active/exited, success, code 1, status 0, no owner markers including dangling links, and empty or absent cgroup before explicit stop. Check inactive and empty again after stop. Keep the Node and Rust owner death gates independent and require the actual signal and empty subtree as before.

All 12 Linux contract mirrors matched. Local checks passed for shell syntax, workflow selection, 17 simulated supervisor outcomes and 20 Node tests. One delegated cgroup case needs a real systemd runner. Inspect both supervisor gates and the separate first Chromium launch in CI before attributing a root cause. Windows and WASM pins remain unchanged. No production Play, dependencies, Dashboard, tags or releases.

## PH2e.4c.7b.3b — Require the Windows Rust owner and first-launch probes (2026-12-15)

Job 151855007182 on 8982c77 passed both Windows temp tests, orphan containment, named readiness and the actual direct Node death with final UnexpectedExit and replacement admission. Its Stop/Join test failed before readiness at create-target with a live child and CDP command-deadline. Linux job 151848450504 on 89de80c also hit an initial CDP deadline at 8022 ms. The same job passed delegated host death but both asynchronous supervisor cases hit output-eof and a signaled child. Verify the short socket paths and preflight retention from 8792e43 separately.

Pin both managed-game jobs to Editor 12d953a2ba1c9f2a5e57c02b3aebf1acecc77565. Verify 49348908645 and Engine CI are required to assess the change. Mirror the Windows Rust owner contract and require exact nested kernel and real Camera owner-death tests independently of Stop/Join and direct Node death. The observer must see the dedicated Rust exit code and an empty open Job before releasing handles. The sibling must survive. Require the Editor's first-launch DOM check separately on both platforms. Its disposable profile, exit and execution check cannot substitute for the existing runtime tests. Keep the original CDP deadlines, all gates and the WASM pin.

Local validation covered 12 Windows mirrors, 12 Linux mirrors, all 11 Windows test names and selection modes, shell syntax and four startup stub outcomes. Check both new owner tests and the first-launch timings alongside the mandatory runtime cases. No production Play or cleanup reset, dependency, Dashboard, tag or release changes.

## PH2e.4c.7b.3c — Share the startup deadline and observe browser exit (2026-12-15)

Linux managed-game-stage 151861532631 on 8792e43 passed the socket path test, asynchronous Rust preflight and actual Rust owner death with empty scope. The old long-path preflight and owner death had both failed before readiness. Editor 12d953a Linux 151864392345 passed including the first DOM launch (7093 ms), asset preview and both peer roundtrips. Engine cf48281 Windows 151865267440 passed the new kernel and actual Camera owner-death observers, direct Node host death and first DOM launch (7042 ms). The persistent test failed before readiness at navigate with command-deadline and a live Chrome child. On 8792e43 Windows, a separate post-ready host exit 1 left no failure file. Its precise cause is unknown.

Share the existing 8 + 2 + 2 second budget across target creation, attach and navigation with a monotonic deadline, individual 8 second ceiling, strict identity checks, early Stop after each command and no retries. Navigation can use spare time instead of failing at the generic 2 second timeout. Keep the CDP transport until observed exit or the graceful wait expires. On Windows distribute the same 6 seconds of exit waits as 4 + 1 + 1 seconds. Preserve clean unforced exit code zero, pause, stable frames and exclusive ACK creation. Unconfirmed exit or ACK publication errors now record the existing fixed-token diagnostic and still fail. No lease, protocol, production routing, dependency, Dashboard, tag or release changes.

Local checks passed for 13 focused tests and 29 tests in the wider suite with one delegated cgroup fixture left for CI. Verify the new Windows Stop/Join, both owner-death gates and Linux preflight on the same commit before closing qualification. Retain quarantine on any unconfirmed cleanup. A passing owner-death test does not authorize production Play or reset.

## PH2e.4c.7c.1 — Actual Camera restart and Windows startup evidence (2026-12-15)

Engine fcdc0d5 Verify 49352018387 passed native Linux/Windows, WASM and the complete Linux managed-game-stage. Windows job 151875563975 passed actual Stop/Join, direct Node host death and both Rust owner-death cases. Only the separate first launch failed when --dump-dom returned no output before a 25-second timeout. The underlying reason for the hang is unknown. Feature Plan passed.

Pin the two managed game jobs to Editor b75faf183511ba7ae1903c233cb8a5bf26c221d3 and mirror managed-game-host-restart-v1.md. In addition to the reservation-only and owner-death gates, require the exact same-owner two-session Camera restart test with real staging and browser launches on both platforms. Check new scene and receipt digests, stale Stop isolation and clean second shutdown. A failed cleanup continues to block admission.

The independent Windows cold start now uses a private CDP pipe, fresh about:blank target, DOM write and separate readback, clean browser exit and disposable profile. A fixed first-command Browser.getVersion handshake allows 15 seconds within the 25-second total. Ordinary commands retain the 8-second ceiling. No retries or deadline changes to Game. Report the last phase and elapsed time. Linux keeps its existing DOM check.

Locally verified 13 contract mirrors per platform, 12 exact Windows test selections and 32 passing Node tests with one delegated cgroup test deferred to CI. An isolated process fixture confirmed normal, wrong-DOM and nonzero-exit handling. Inspect both restart steps, first Windows launch, Stop/Join and supervisor gates in CI. No production Play, automatic restart, quarantine reset, new dependencies, Dashboard, tag or release changes.

## PH2e.4d.2 — EditorApp Camera shutdown (2026-12-16)

Engine 41c2503 Verify 49454041550 and Feature Plan 49454041586 passed including Windows and Linux direct restart tests. Editor c69644b Verify 49525850158 passed the four controlled app tests. Pin the two managed jobs to Editor 40bb1a5f707cb47d7421a28d8cfc000181b0fa1c and compare managed-game-editor-camera-v1.md. Keep the direct worker, restart and owner-death gates. Run actual_editor_camera_stop and actual_editor_camera_window_close as independent exact ignored tests on each platform.

The app edits the Camera during a real build. Verify the admitted original digest and the surviving edited scene and history. Require PauseAndCloseConfirmed for both paths and deferred close without command dispatch. Check both EditorApp steps on each platform before counting this as qualified. No production Play selection, dependency, Dashboard, tag or release changes.

### Ubuntu runner package sources (2026-12-16)

Editor Linux job 153096747685 on 1ebc2a0 failed before Rust when the unrelated Microsoft apt feed returned HTTP 403. Use only the runner's Ubuntu sources for the X11 and Vulkan prerequisites. Restrict update and install per command, keep package signatures enforced and leave system source files intact. Check the Linux package step and subsequent tests separately.

## PH2e.4d.2a — Windows first browser response (2026-12-16)

Engine 1537259 Windows job 153098745601 passed both EditorApp Camera gates on Editor 40bb1a5 and every worker containment test. Its separate startup check failed at Browser.getVersion on the 15 second command timer, with elapsed time 19084 ms including teardown. That measurement does not establish the browser's actual startup time. The Linux job is still running. Feature Plan 49701210861 passed.

Use the same 25 second budget for the initial version handshake and the entire cold-launch check. The launch timer still limits the whole process, DOM write, independent readback and clean zero exit included. Log handshake time separately. No retries, ordinary command deadline changes or production launcher changes. A simulated 19 second response failed before the patch and now succeeds. A stalled handshake fails at 25 seconds. Local Node tests passed 31 with one delegated test left for CI. Separate subprocess probes accepted the correct DOM and rejected wrong DOM and nonzero exit. Verify the two Camera steps and cold probe on the new revision before marking them complete.

## PH2e.4e.1 — One Editor Camera frame (2026-12-16)

Engine a0d54a3 passed 49703188900 (5 jobs) and 49703188805 (3 jobs),
including both previous EditorApp exits and Windows Chromium startup.
The paired jobs now pin Editor aea78f2d17a2c705b92962f92ef3085cd7952328. See the Editor README for the
three host paths and sample. The normal host requires an absolute
COCOS_MANAGED_GAME_CHROME and keeps browser sandboxing enabled. The CI-only
flag preserves the existing Linux runner configuration.

Read scripts/managed-game/editor-frame.mjs, boot-oracle.mjs and
live-qualification-host.mjs. A bounded visible canvas PNG is written once
to private control storage before the boot marker. The existing private
response still gates display. No HTTP image endpoint or continuous input.
Local Node checks passed 33 with one delegated cgroup case left for CI.
The two runners compare 15 contracts. Confirm actual EditorApp Stop and
window close steps, including the Game View paint log, on both platforms.
No Dashboard, tags or release.

## PH2e.4e.2 — Live Camera view (2026-12-16)

Editor aea78f2 and Engine dc1d1d2 passed all previous paired Camera cases.
The new Linux and Windows jobs pin Editor 8c18838fe6044b13791271b2df446123fa9039be
and compare 16 contracts. Check both editor_camera logs for three rising
Director values per case and the two graceful shutdown paths.

Read scripts/managed-game/editor-stream.mjs and the shared stream contract.
The same host loop owns readiness, lease, frame capture and teardown.
A reader leaving editor-frame.png in place gets only the bootstrap.
The new consumer removes it, then consumes one editor-live.frame at a time.
The temporary file and final name are private to the current launch.
The header stores the admitted session and the pre-capture Director count.
Local Node tests passed 35 with the delegated cgroup case left for CI.
The view is capped at 10 samples per second and has no input or scripts.
Dashboard and release state unchanged.

## PH2e.4e.2a — First Chromium shutdown (2026-12-16)

Editor 8c18838 passed Verify 49741910232. On Engine 46e09bd Windows job
153233269622, both live Camera cases passed (Director 29/39/48 for Stop,
28/37/47 for close). A separate cold probe acknowledged Chromium at 4937 ms,
passed DOM readback and failed the clean-exit assertion at 9881 ms. That
log could not distinguish an early escalation from a nonzero exit.

For this probe only, after DOM success, allow graceful shutdown to use
the remaining launch budget. Keep the original 25 s owner timer and strict
unforced zero exit. Record exit method, code, signal, pipe reason and elapsed
time. No game shutdown or escalation wait changed. A subprocess delaying
exit 4700 ms failed before and passed after. Wrong DOM, nonzero and stalled
exit probes still failed as required. Local managed suite passed 37 with
one delegated test left for CI. Verify cold exit and both live cases on
the new paired run. No tags or releases.

## PH2e.4e.3 — Focused Game View input (2026-12-16)

Engine 24341c6 passed 49744208189 and 49744208174. The cold Windows
probe previously hit the 25 s timeout, then passed on retry with a clean
zero exit at 6292 ms. Both live Camera exits passed before and after retry.

Both jobs now pin Editor 9c6da03081b397859b2aa9bfbcdc954b7eeab937
and compare 17 contracts. Read editor-input.mjs, live-qualification-host.mjs
and boot-oracle.mjs. Each packet is private, session bound and sequenced.
Mouse coordinates are relative to the visible crop. Only primary mouse,
motion, WASD, arrows and Space are dispatched. Stop releases the held set.
The --editor-input-ci test requires actual cc.input press and release events
before Stop cleanup. Normal Editor mode does not install the observation.
Local Node checks passed 39 with one delegated cgroup test left for CI.
Verify both editor_camera tests on both platforms. No Dashboard or release.

## PH2e.4e.4 — Camera pilot (2026-12-16)

Previous Engine 55ec5b2 passed 49773548778 and 49773548984, including
both Cocos input and focus-loss checks. The new jobs pin Editor
777e57a2fa73112407d7cd8ec9a08a868de8e577 and compare 18 contracts.
Read scripts/managed-game/camera-pilot.mjs, editor-input.mjs and
boot-oracle.mjs. The pilot starts disabled. Only a boolean pilot event
can toggle the sealed module on the current tab. A runtime cc.Node
uses cc.input and the Director. The temporary WebGL draw runs after the
Camera pass and restores state before presentation. Disabling removes
listeners and destroys the temporary node. No arbitrary project scripts.

Local managed Node tests passed 44 with the delegated case left for CI.
Check both editor_camera tests on each OS for measured click, drag, Space
and W movement, enable/disable, held input on blur and graceful exit.
Sample times include polling and image transport. Do not infer a stable
frame rate. Next measure latency across a larger sample and qualify real
Sprite asset dependencies separately. No Dashboard, tag or release.

## PH2e.4e.5 — Camera response (2026-12-16)
Both runners pin Editor 884c1c4d3b18e1899f35dfd333d7b7842823d462. The revised stream contract must
match byte for byte. EditorPacing treats control notifications as hints,
keeps timed checks and serializes capture with Stop, lease and input.
Only pointer batches query bounds. The first screenshot defines the crop
size. Subsequent PNGs use the Camera-only readback module at
EVENT_AFTER_RENDER and share the existing budget checks. Held input and
500 ms of recent activity use the faster ceiling. No frame rate guarantee.

Local managed Node suite passed 49 with one delegated cgroup case left
for CI. Both jobs have 18 matching contracts. Check 12 sweep samples per
exit per OS plus toggle, click, drag, Space, W and blur. Timings include
Editor polling and image transfer. Compare by OS and keep authored Sprite
qualification separate. No Dashboard, tag or release.

## PH2e.4e.5a — Cold navigation (2026-12-16)
Editor 884c1c4 Verify 49845337166 passed. With Engine 96e0d79, Windows
153591450273 reported phase=navigate cdp=command-deadline child=live
during the persistent launch before readiness. The log cannot distinguish
an exhausted aggregate budget from a full command timeout. Both subsequent
Pilot tests passed (24 alternating samples, median 203.5 ms, p95 344 ms).
The Linux paired job was still running at this change.

Keep target creation plus attach within 12 s. Navigation can now use its
8 s CDP cap even on a slow target. Charge time above 12 s against the
45 s scene/Director wait, with no extra retries or change to the Rust
owner deadline or cleanup. A deterministic 17.7 s fixture reproduces
the previous shortfall. All five open-page tests and 50 managed Node
tests passed locally, with the delegated cgroup case left to CI. Check
both paired runners again, including persistent Stop and both Pilot exits.

## PH2e.4f.1 — Authored Sprite (2026-12-17)
Both jobs pin Editor f476a95612598e415ec40d50cf4c3505eaf8ae69. Compare
the 19 mirrored contracts. The new profile admits one visible direct child,
CUSTOM/SIMPLE Sprite plus UITransform and one exact UUID-bound RGBA packet.
Read sprite-source.mjs and camera-sprite.mjs. The page deserializes the
Sprite as a standalone descriptor, avoiding the Canvas material lifecycle.
It binds a Cocos Texture2D and SpriteFrame, follows the live UITransform,
node world and Camera matrices and renders an unlit WebGL2 quad at
EVENT_AFTER_RENDER. Only this variant requests gfx-webgl2. No arbitrary
materials, scripts, atlases or general UI support.

Local Node checks passed 53, with the delegated cgroup fixture left to CI.
Verify compiled Sprite boot and both actual_editor_camera_sprite runs,
including the initial and live oriented pixel evidence, Pilot and Stop.
Compare with the original Camera-only exit gates. Next qualify multiple
draw ordering and effect/material dependencies. No tag or release.

## PH2e.4f.1a — Interruptible cold navigation (2026-12-17)
Editor f476a95 passed Verify 49960994784. On Engine 637f2ad, Linux
compiled Sprite boot and Windows 153999212566 Sprite pixels passed
(Director 0, 31, 36, 43). The subsequent Camera-only window-close test
failed before Running at phase=navigate with cdp=command-deadline.
The exact cause of the slow Chromium response remains unknown.

Allow only the third-command game Page.navigate to the exact local server
root up to 15 s, bounded by time left in the existing 20 s page budget.
The target and attach window stays 12 s, ordinary commands retain the 8 s
cap and the overall scene budget stays 57 s. Poll early Stop during the
request so the longer command cannot monopolize the owner's shutdown
window. Never retry or admit a late reply. No change to post-ready ACK.
Local tests passed 10 focused cases and 55 managed cases with the cgroup
case delegated to CI. Check both Sprite and Camera-only exits on both
platforms with the same Editor pin. No Dashboard, release or tag.

## PH2e.4f.2 — Camera Sprite sorting and instancing (2026-12-17)
Both paired jobs pin Editor b0137f84ce57d1615f233112550a262d25180de3. Compare
20 contracts. Plain and single-Sprite modes stay strict. The new option
--camera-sprites accepts the ordered, deduplicated set of full PNG
records. The same sprite-layout.mjs validates record boundaries on each
side of staging and plans adjacent texture runs. One Texture2D and one
SpriteFrame per UUID are shared until pagehide. The unlit WebGL2 pass
packs live transforms, geometry and tint for at most 32 instances per
draw. Check the orientation and panel areas in actual_editor_camera_sprite_layers.
The sample requires 4 instances in 2 draws. The CI observer counts the
actual WebGL calls before readiness. The original exit and Sprite tests
remain in both jobs.

Local Node managed tests passed 61 with the delegated cgroup case left
to CI. Verify both platforms again before adding material dependencies.
No Dashboard changes, tag or release.

## PH2e.4f.3 · Render Objects (2026-12-17)
PH2e.4f.2 passed 49976750289 and 49976750317. Pin Editor
e13505d449e9ab76f67affae8bd0bb74861fd7ee on Windows and Linux. The
managed Sprite stack consumes renderObjectsV1 before deserialization.
See RENDER_OBJECTS_ROADMAP.md and the paired Sprite stack contract.
The half-diamond scene expects two base draws, one writer and one redraw
(six instances), preserving the prior layer-only case. Verify paired
actual_editor_camera_render_objects pixel logs. Local managed Node tests
passed 64 with one delegated Linux test reserved for CI. Next qualify
RO2 material assets and effect dependencies. No release or tag.

## PH2e.4f.4 · Project Material (2026-12-17)
RO1 passed 50004557672 and 50004557867. Both paired jobs now pin Editor
46418d7b21767d9251c1f9631eea4309d6c7be30. RO2a uses sprite-material.mjs
and the existing Effect source extractor. The worker snapshot contains
the Material and Effect with SHA-256. The host rechecks the selected
pass before serving the scene. Use runtime-sprite-material.scene to
check the split color and unchanged left half in actual_editor_camera_material.
Local managed tests passed 68, with the delegated Linux test left to CI.
Both sample passes produced expected colors on Mesa OpenGL ES. Continue
RO2b as described in RENDER_OBJECTS_ROADMAP.md. No release or tag.

## PH2e.4f.5 · RO2b (2026-12-17)
RO2a passed 50010899052 and 50010899032. Both jobs now pin
7d5be00bd29205b6e5b73a1c3d06cbb1661d7511. Check actual_editor_camera_prism
for yellow above mint in the right half after RO_FLIP changes the UV.
The existing Aurora test remains. See sprite-variants.mjs for the
bounded graph and stable variant key, stage.mjs for detail UUID union
and camera-sprite.mjs for unit one isolation. Mesa OpenGL ES passed
both sample variants locally. See RO2c for remaining work. No tag.

## PH2e.4f.7 · RO2c.2a (2026-12-17)
Prism now combines detailTexture with the panel PNG as maskTexture.
Inspector derives up to four texture fields per pass from the Material.
Stage checks the selected Effect properties, and redraw binds in name
order. See docs/contracts/managed-game-camera-sprites-v1.md in both repos.
Check actual_editor_camera_prism and sprite-material.test.mjs after changes.
Next extend reflection to non-texture uniforms and reuse compiled programs.
Paired Editor 9f3d95c1983efb2a7b12deafc88e897c803a3952 is pinned for the two-sampler scene.

## PH2e.4f.8 · RO2c.2b (2026-12-18)
Camera V2 Prism now exercises float, bounded float and vec2/3/4 uniforms.
See the numeric section in the paired managed-game-camera-sprites-v1 contract.
Test Pass 1 with uGain at 0.5 and restart Play. The filtered half darkens,
the other half stays unchanged. Check actual_editor_camera_prism with
default values. The stage keeps values out of the shader key. Linked
program reuse across draws with different materials remains RO2c.3.
Paired Editor ee785bdd0cdc50ec5d99214b220240ad957b0394 supplies the uniform test fixture.

## PH2e.4f.9 · RO2c.3 (2026-12-18)
Engine only. The Editor pin ee785bd and packet formats stay unchanged.
Read SPRITE_PROGRAM_CACHE.md and camera-sprite.mjs. Check the Chromium
A/B/A pixel test in the Linux managed-game-stage job and the paired
actual_editor_camera_prism checks. Unit tests cover context loss, LRU,
failed links and overlapping users. Next is RO3. Keep renderer-specific
state outside the cache. No automatic recovery or cross-Play reuse.

## PH2e.4f.10 · RO3a (2026-12-18)
Engine only. Editor ee785bd still emits V1. Read the RO3a section in
contracts/managed-game-camera-sprites-v1.md before adding the Editor
list, history and Play export. The stage accepts one shared active
project Material/pass pair. Use spriteGroups for both draw submission
and the boot oracle. Keep writer/redraw pairs atomic and base unique.

Local Node 24 run from scripts/managed-game covered all non-actual
*.test.mjs files and sprite-cache.actual.test.mjs with COCOS_TEST_CHROME
pointing to Chrome Headless Shell 131 (SwiftShader). 83 passed, one
delegated cgroup test skipped. The new pixel test uses component
adapters and production WebGL2 rendering. Full Editor Play and paired
actual_editor_camera_prism remain unverified here. No tag or release.

## PH2e.4f.12 · RO3c (2026-12-18)

Pair with the Editor RO3c checkout carrying the identical
docs/contracts/managed-game-camera-sprites-v1.md. The Editor fixture
runtime-material-stack.scene uses Aurora pass 0 outside the writer
and Prism pass 1 inside. projectFeatures collects unique enabled
pairs in authored order. selectPasses checks count, identity, source
consistency and dependencies. bindProjects validates the ordered
derived array before event scheduling. Never use draw index as pass ID.

Local managed-game Node suite including sprite-cache.actual.test.mjs
on Chrome Headless Shell 131 SwiftShader passed 84 with one cgroup
test skipped. Test coverage includes A/B/A, sampler and numeric
bindings, event reordering and detached packet mutations. The Editor
paired_material_stack_matches_engine_stage test supplies the Rust
packets with a stub compiler. Full live Editor Play is pending.
No tag or release.

## RO3c · Editor/Engine Play qualification (2026-12-18)

Advance only the two managed-game Editor pins: the former pin predates
the ordered Material stack contract. Keep the WASM/physics Editor pin.
Run the exact ordered and mixed-Material EditorApp cases through their
platform-specific runners. No runtime contract changes and no release.

## Ordered Features · Pilot detection follow-up (2026-12-18)

Managed-game Windows and Linux now target the Editor revision that
subtracts the Pilot-off Game View pixels in the input test. In run
50226833069, Mixed Material Stack passed on both; the Ordered Features
tests failed because static Coral matched the orange predicate.
Keep the exact same Windows/Linux qualification steps and mirrored
contract. No runtime, WASM/physics pin or publication changes.
