# TypeScript Toolchain Roadmap — Engine (TS7)

Status: planned 2026-12-08. Paired Editor roadmap: https://github.com/PhuNope/cocos-editor-rust/blob/main/docs/TYPESCRIPT_TOOLCHAIN_ROADMAP.md (08bc527a).

## Baseline and policy

- Verified npm latest stable 7.0.2 (https://registry.npmjs.org/typescript/latest); TypeScript 7.1 RC announced December 4, 2026 (https://devblogs.microsoft.com/typescript/announcing-typescript-7-1-rc/). Recheck npm stable version at qualification, pin exact version and integrity in reproducible lockfiles; RC/nightly non-blocking only.
- Root package.json currently typescript ^4.9.5, ts-jest ^28.0.8, typescript-eslint 6.x, @cocos/ccbuild ^2.3.16, legacy Babel preset. tsconfig uses es6, commonjs, baseUrl/paths, experimentalDecorators, isolatedModules and noEmit; build-declarations.js calls ccbuild dtsBundler. Native pack tool and declaration test have separate tsconfigs. Audit exact lockfile versions, transitive compiler APIs, scripts and Babel/JSB transforms before changing dependencies.
- TS7 is native Go compiler with CLI and LSP; stable programmatic API is not a drop-in replacement for old JS compiler in TS7.0 (https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/). Keep a separately pinned legacy API lane until a stable replacement passes semantic parity. Do not ship compiler/Node/Go as game runtime dependencies. Compiler upgrade does not authorize raising JS target or changing decorator semantics.

## Work packages

| ID | Scope | Acceptance |
| --- | --- | --- |
| TS7.0 | Inventory actual CLI/API/compiler consumers across ccbuild, declaration bundling, native-pack-tool, Babel, Jest, ESLint, scripts/physics, shader/feature tools and shared engine-features; baseline compile/diagnostics/declarations/source maps, time/RSS | Record exact versions, representative fixtures, actual build failures separately; clean reproducible baseline with pinned Engine + Editor |
| TS7.1 | Versioned shared toolchain receipt: separate CLI, legacy semantic API, emitter, LSP, Node, platform binary hashes and target profiles; trusted host resolution and exact npm lockfiles | Reproducible install on Windows/Linux/macOS, offline path and version rejection, no project runtime compiler, cache fingerprint and rollback |
| TS7.2 | Qualify transitional TS5.9/6.x API dependencies and native latest stable TS7 CLI side-by-side; fix removed/deprecated compiler options (baseUrl/module resolution/target options) explicitly | Compare noEmit diagnostics, declaration emit/dtsBundler and test-declarations against baseline; shadow lane before replacing primary; do not simply suppress errors or force peer deps |
| TS7.3 | Separate Compiler/Transformer ports for declaration generation, metadata/AST and resolution; qualify upgraded ccbuild, Babel, ESLint/Jest adapters and TS7.1+ stable API when available | Preserve ccclass/property/legacy decorators, class field init, enums, namespaces, reflection/JSB binding and generated declarations; real semantic fixtures with Editor and shared runtime; no unsafe assumptions about unstable API |
| TS7.4 | Define Editor-consumed versioned TSConfig/runtime profiles and native LSP integration contract | Game project upgrade/open validation; declarations match selected engine; paths/module resolution and strict diagnostics; same version across Build/Preview and Editor |
| TS7.5 | Actual platform builds and runtime qualification: Web, Android/iOS, Windows/macOS/Linux, mini-game where capability exists; native pack tool, JSB, WebAssembly, feature clipping, bundles/addressables/hot update, shader precompile and source maps | Real Director/Scene gameplay incl. serialization, ComponentQuery, physics adapters, generated registry/bootstrap; deterministic build receipts, cache invalidation; no platform claim without tests |
| TS7.6 | Promote latest stable CLI after gates, migrate semantic API when qualified, preserve old toolchain compatibility lane explicitly until removal approved | Full Engine typecheck and tests, Editor CI pinned Engine, actual build/preview, version/compatibility diagnostics; release/tag only owner approval |
| TS7.7 | Routine stable update policy | Recheck release notes, lock exact stable and platform binaries, test both repos, rollback; prerelease never auto promoted |

Keep legacy emitted JS per runtime capability, including legacy experimentalDecorators/field initialization and downlevel semantics, even if native tsc cannot emit every existing target. Use qualified separate emitter where required, not silent target bump. No dependency changes in this plan; no claim that TS7 currently builds the Engine. Prioritize TS7.0 baseline and paired contracts before switching defaults. See Editor counterpart for Rust LSP and semantic API migration.

### TS7.1a — Editor pinned legacy host receipt
The Windows-first Editor now has a committed npm lock and strict observed
Node/TypeScript 5.8.3/esbuild byte receipt checked by the Rust host adapter.
See [Editor plan](https://github.com/PhuNope/cocos-editor-rust/blob/main/docs/TS71_LEGACY_HOST_RECEIPT_PLAN.md).
This does not migrate the Engine ccbuild/compiler or qualify a native TS7 CLI;
the Engine-side inventory, shadow comparison and runtime promotion remain open.
