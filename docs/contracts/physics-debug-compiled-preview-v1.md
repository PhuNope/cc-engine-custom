# Compiled physics debug preview fixture v1

Developer/CI fixture, not a shipping player. Invoke `node scripts/physics/debug-preview/stage.mjs <verified-solver-package> <trusted-manifest-sha256> <new-output-dir>` after locked Engine build dependencies and debug-info generation. Output `assets/` and `inventory.json` (`{version:1,files:[relative names]}`); pass inventory files verbatim to Rust PreviewAssets::from_staged_directory. `index.html` maps to `/`; all other files map to exact /relative names. Inventory is outside served assets. No credentials in generated files. Verified solver bytes and actual compiled ESM, fixed bounded inventory, caller-owned trusted immutable stage; inventory not a signature. Private host must supply CDB1 bootstrap. Fixture explicitly initializes the real solver and activates a Scene without renderer, sends three frames (22 lines, moved body, empty) and stops. Engine-side Node oracle is not Rust admission; qualify the Rust listener separately. No public runtime default or release change.

## Producer preflight
The local packager is resolved from the script directory; ccbuild from the Engine package root. `node --test scripts/physics/debug-preview/stage.test.mjs` checks CLI startup from an unrelated working directory without installing build dependencies or compiling WASM. The fixture sets gravity in game units (`-10 * PHYSICS_2D_PTM_RATIO`).

## Rust acceptance
Engine WASM CI passes the exact staged output via `COCOS_COMPILED_DEBUG_PREVIEW`, sets `COCOS_PHYSICS_DEBUG_ENGINE_ROOT`, `COCOS_PHYSICS_DEBUG_NODE` and `COCOS_TEST_CHROME`, and runs the pinned Editor `actual_compiled_wasm_chromium_roundtrip` ignored test explicitly. The Node qualification remains required. The Rust gate is not optional and uses actual compiled bytes. Acceptance pending the new CI run.

## Managed worker acceptance (2026-12-10)
Engine WASM CI also explicitly invokes pinned Editor `actual_compiled_browser_worker_managed_roundtrip` after the direct receiver gate. It loads the same compiled inventory on the worker thread and invokes the actual Engine host CLI with managed stop. Latest-only observation must see connected empty sequence 3 and successful stop/join; earlier frames may be skipped by the observer. Direct receiver still verifies every frame and solver movement. New gate acceptance pending CI.

## Fixture receipt v1 (2026-12-10)
Producer now writes `receipt.json` last beside inventory; see `physics-debug-preview-receipt-v1.md`. SHA-256 covers exact inventory and asset bytes. Typed Editor launch verifies the receipt; older explicit inventory-only qualification remains supported. Not a production scene identity or signature. Actual receipt-qualified worker gate pending.

## Actual typed receipt qualification (2026-12-10)
Engine WASM CI pins the Editor receipt test commit and additionally runs `actual_receipted_trusted_preview_worker_roundtrip` against the same staged output. Both mirrored receipt and stop contracts must match; the typed worker verifies receipt, starts the host, observes required clear frame and managed stop/join. Existing direct receiver and inventory-only worker qualification remain required. CI-only sandbox opt-in is compiled out of production Editor builds. New gate acceptance pending.

## Authored native mode (2026-12-10)
See `physics-debug-authored-preview-v1.md`: separate explicit native export producer, kind and browser entry. Existing fixture stays unchanged. New Node actual Rust export gate pending; current typed fixture loader rejects authored kind until dedicated handoff.

Actual authored native worker qualification (2026-12-10): WASM CI reuses the existing authored stage and Rust export with Editor pinned to the authored worker integration test. Node oracle checks all frames; Rust gate independently checks native bytes, receipt, observed geometry, clear, managed stop and join. New acceptance pending.

Actual authored EditorApp association gate (2026-12-10): after independent authored worker gate, run explicit App start against same staged preview; verify pending/matching association only after real geometry, scene edit mismatch/restoration, Stop revocation and reservation through join. This is headless application lifecycle qualification, not interactive OS UI or automatic build/Play Mode integration. CI pending.


## PH2d.5.3c.4g.11 — Owned build-to-EditorApp qualification (2026-12-10)
Engine d11bdd1 CI 48481772720/48481772814 passed all gates including pre-staged EditorApp association. Editor PR #3 0475899 Verify 48492983014 Windows/host-tools and 201 Linux unit tests passed, direct/managed physics Chromium passed, independent Asset Smoke failed on child exit; root cause unresolved. Pin Editor 625ad9f3a590ce3478b3a7c48b5964e2e31a21f9 on draft PR #3. Add mandatory actual_owned_authored_preview_build_and_association gate with existing trusted solver package/digest, locked Engine tooling and explicit Node/Chrome; actual Editor worker compiles its own private stage from snapshot and project settings, verifies receipt/settings/solver, observes geometry and association/edit/restore/stop/join, checks previous build/web output and history unchanged. One additional Engine compilation intentionally exercises owned path, no pre-staged preview passed to it. Retain every existing gate, no retries or relaxed production deadlines. New CI pending, no local Rust/Chromium run, no GUI/menu, continuous gameplay, or process-tree guarantee. Dashboard unchanged, no dependency/tag/release.
