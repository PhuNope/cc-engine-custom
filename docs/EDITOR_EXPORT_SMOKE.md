# Editor native export acceptance (E2 / editor 3.4)

## CURRENT POLICY — 2026-12-05: new runtime only

[UNIFIED_RENDERING_CANVAS_VFX_ROADMAP.md](UNIFIED_RENDERING_CANVAS_VFX_ROADMAP.md) supersedes all earlier legacy-default/opt-in/dual-renderer/legacy-fallback requirements below. Rendering V2 is the sole shipping target; V0 chooses reuse/refactor scope, not whether to keep legacy. Old code/fixtures are migration references only. Remove obsolete renderer, preview/build and particle switches after replacement gates; no runtime legacy adapter. Offline conversion or diagnostic for old assets; preserve source backups and staged new-output rollback. New CPU simulation is explicit, not a GPU fallback. N0–N6 and P0–P9 add Canvas overlay without camera, world SpriteRenderer, unified particle and GPU Visual Effect Graph, collision and real target gates. No implementation in this planning session.


This is a browser test of the actual Cocos 3.8.8 engine deserializer and prefab instantiate, not a JSON-object-table interpreter. It does not modify runtime modules or synchronized engine features.

## Prerequisites

- Sibling editor and engine checkouts, Rust toolchain configured as editor AGENTS.md specifies, engine Node 18.17.0 (.nvmrc), npm dependencies and Chromium installed.
- This fork has jest.config.js but no tests/ setup tree; this standalone smoke runner does not depend on that missing setup.
- Build ESM via the existing @cocos/ccbuild dependency. The temporary output is cleaned on exit. No tag/release, no renderer startup.

From the editor repo:
```sh
cargo test --test scene_export
cargo test --test prefab_export
cargo run --example export_runtime_fixtures -- ../engine-smoke-fixtures
```

From the engine repo (after npm install per existing engine workflow):
```sh
npm run test:editor-export -- ../engine-smoke-fixtures
```

Set CHROMIUM_BIN to the full Chromium/Chrome executable path if chromium is not on PATH (PowerShell: `$env:CHROMIUM_BIN = 'C:\Program Files\Google\Chrome\Application\chrome.exe'`). Optional COCOS_SMOKE_REPORT is a writable JSON report path. COCOS_CHROMIUM_NO_SANDBOX=1 is opt-in only for an already isolated container where Chromium sandbox cannot run; leave unset on normal dev machines.

The runner builds base/2d/ui/gfx-webgl/legacy-pipeline ESM, serves temporary module files and generated JSON over loopback HTTP, launches Chromium headless, waits up to 120s for browser results after launch, exits nonzero on failure, and reports failed assertion and completed checks. Build time is not part of the browser timeout. Build/import/launch errors also fail the command. Do not use a manually created native table as a substitute for the Rust generator in acceptance.

## Coverage and boundary

- SceneAsset and Scene, child order/parent, local position/scale, active flag, engine Quat.fromEuler, UITransform Size, Canvas forward Camera reference, SceneGlobals.
- Registered E2Probe and E2Stats ccclasses; scalar fields, typed Vec3, nested object, node and array refs.
- Real dynamic deserialize + Details deferred UUID list; resolve SpriteFrame and Prefab expected types by a fixture map and assign to recorded owner/field. SpriteFrame has no texture; this is not asset-manager import/bundle loading. No texture pixels, script lifecycle callbacks or game rendering tested.
- Native Prefab and variant loaded through deserialize, onLoaded, instantiate twice; verify override and internal node reference remapping, independent instances, native metadata, flattened scene snapshot. Variant inheritance itself is not retained by editor's explicit flatten export.
- Unknown class/asset fails instead of silently accepting missing script/asset.
- No engine serialize-to-editor reverse importer. Round-trip means editor export -> native engine object graph -> field/reference assertions. No binary/Creator byte-compatibility claim.

Status 2026-12-03: harness implemented, actual engine build/browser execution unverified. Sandbox has Node and Chromium but no Cargo/Rustc and direct GitHub DNS resolution fails. E2 acceptance remains pending. If smoke fails, fix exporter/registry/runtime integration based on the failing assertion; do not weaken the test to make it pass. E1.3 declaration build and E3 real preview still pending.
