# WR1a — advisory Web profile resolver and artifact evidence

The WR0 source baseline remains: upstream `cc.config.json` documents
`NATIVE_CODE_BUNDLE_MODE=0` (asmjs), 1 (wasm), 2 (both, current default).
These values do not change the custom Box2D host. The latter is produced by
`scripts/physics/package-box2d-wasm.cjs` with pinned Box2D 3.2.0 source
inventory and scalar single-thread Emscripten package ABI v1. No comparable
qualified custom Box2D JS implementation exists. The native-preview
`box2d.release.wasm-FOUq4jPK.wasm` tracked binary belongs to the upstream
preview distribution, not this custom package or a qualified WR assembly.

## Resolve / inspect

Prepare a local JSON request:

```json
{
  "version": 1,
  "profile": "webassembly",
  "features": {"version":1,"target":"web-webgl2","enable":["physics-2d"]},
  "physics2dBackend": "box2d-v3"
}
```

Use `javascript` instead for a no-native candidate, and explicit null backend
when Physics 2D is not in closure. Reuse the FC0a feature inputs (enable,
required, preserve, disable) and deterministic dependency witnesses. WebGL2
and WebGPU are planning candidates; no dual/auto profile or implicit solver
substitution. Explicit unknown backend, backend without feature, required
Physics 2D without backend, JS + Box2D-v3, or 3D Physics request fails.

```sh
node scripts/web-runtime-profiles/web-profile-cli.mjs plan request.json
node scripts/web-runtime-profiles/web-profile-cli.mjs verify-physics request.json <package-dir> <trusted-manifest-sha256>
node scripts/web-runtime-profiles/web-profile-cli.mjs inspect-export request-no-native.json <GD15-export-dir> <trusted-receipt-sha256>
node --test scripts/web-runtime-profiles/web-profile.test.mjs
```

Plan reports explicit core JavaScript ESM, candidate upstream constant,
selected native implementation/ABI/requirements, feature closure, and
fingerprint. The candidate constant is never applied. Physics inspection reuses
the producer's actual package verifier and independently provided trusted
manifest digest: strict inventory, exact pinned source metadata and file
hashes, valid WASM with function export. This verifies a standalone artifact,
not factory invocation or real solver integration and not publisher signatures.

GD15 inspection accepts the exact receipt digest and reuses its actual complete
file inventory verification. Checks native scene with current managed V2 Camera/
Sprite validator and Engine entry presence. Only WebGL2/no native selected
candidate is admitted; a Box2D request or WebGPU is rejected. Raw sizes separate
JS, actual/suffixed WASM and other files. A binary starting with WASM magic,
even under a disguised name, a .wasm suffix, direct lexical WebAssembly,
wasmBinary or .wasm loader hint, and named asm.js fallback for WASM profile are
reported as unbound artifact conflicts. CLI reports conflict JSON on stdout
and exits 2; malformed input/integrity exits 1. No project writes or code
execution. Exact fixture receipt and a tracked real WASM binary prove inspection
behavior, not a measured compiled player. The standalone package unit fixture
contains a valid non-solver WASM function and never claims real solver parity.

## Remaining gates

All reports are `buildQualified:false`; the absence of a positive magic/suffix/
lexical indicator is not proof of JavaScript-only closure. Compiler import
graph, dynamic loaders, embedded/transformed/compressed binaries, typed shared
Rust DTO and actual Engine module identity map remain unimplemented. Export
receipt currently lacks WR/ABI/feature identity, so feature matching and native
integration remain false. No benchmark, callable ABI/physics solve, actual
profile assembly, browser/device result, package update, build UI, production
clipping, default change, tag or release. Next complete compiler/evidence map
and actual independent WR2/WR3 assembly before WR4 UI.
