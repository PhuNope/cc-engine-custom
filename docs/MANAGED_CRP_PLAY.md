# CRP2a · Builtin WebGL2 in managed Camera Play

The Engine stage used by Rust Editor Camera V2 now boots the Builtin forward
builder on WebGL2 for Camera, single Sprite and Sprite stack. A WebGL1-only
machine cannot run these profiles. The component-free scene profile remains
unchanged. No changes to the Rust producer arguments, receipt, config v1 or
serialized scene. Camera extraction still requires exactly one enabled Camera.
The Dashboard has no role in this path.

![Camera ownership and order](diagrams/crp-managed-camera.svg)

## Reproduce

Run at the Engine root with Node 22. Refresh the root install to pick up the
same pinned YAML reader as shader-precompile. The managed route requires no
second install. Supply an absolute path to a WebGL2-capable Chromium.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run build:debug-infos
node --test scripts/managed-game/stage.test.mjs scripts/managed-game/crp-builtin/package.test.mjs
OUT="$(mktemp -d)"
node scripts/managed-game/crp-builtin/stage-managed.mjs "$OUT"
COCOS_TEST_CHROME=/absolute/path/to/chrome node scripts/managed-game/crp-builtin/qualify-managed.mjs "$OUT"
node "$OUT/serve-managed.mjs"
```

Open the printed loopback URL. The three panels show WebGL2 canvas captures
from samples 0, 2 and 3. The developer page loads the actual staged game entry,
then adds a mesh and second Camera in memory. No test assets, pass lists or
test scripts enter the normal game inventory under `game/`.

| Sample | Active Camera | Expected overlap | Draws | Triangles |
| --- | --- | --- | ---: | ---: |
| 0 | A | Violet over crystal, amber behind | 3 | 21 |
| 1 | B | Crystal only, no inheritance | 1 | 17 |
| 2 | B | Amber over crystal, violet behind | 3 | 21 |
| 3 | A | Crystal only, old stack removed | 1 | 17 |
| 4 | B | Crystal only after explicit stop | 1 | 17 |

The runner also launches the unchanged game inventory in two separate
managed Chromium sessions, compares the initial and streamed center pixels,
toggles the pilot and confirms pause. It separately rejects corrupt Effect
and layout bytes. The original [CRP1d check](MANAGED_CRP_BUILTIN_PROBE.md)
still verifies eight frames and five failures on the isolated path.

## Integration points

- `stage.mjs` selects custom-pipeline, gfx-webgl2 and 3d for Camera profiles.
  Require a single cc.js so the generated builder imports the game singleton.
  `crp-builtin/managed-package.mjs` compiles two Engine Effects and adds a
  descriptor-only forward stage with Camera and model bindings. It writes
  hashes for the Effect metadata and layout. The full receipt still covers
  the complete staged snapshot.
- `game-entry.mjs` calls `camera-pipeline.mjs`. Shared `builtin-runtime.mjs`
  registers the builder after subsystem initialization and before pipeline
  activation. `boot-oracle.mjs` checks the custom pipeline, WebGL2, builder
  and actual requests, alongside its existing submission and present checks.
- `setCameraPasses(cc, cameraComponent, passes)` accepts trusted in-process
  entries with event and enqueue fields for the main opaque/mask queue.
  A failed replacement rolls back partial registrations and keeps the
  previous binding. Stale disposers are harmless. Stop, scene replacement,
  node destruction, page hide or context loss unregister the current set.
  Callers own the render resources until recorded draws have finished.

## Next gate

The default managed stack is empty. Sprite drawing still happens at
EVENT_AFTER_RENDER. Camera V2 keeps its existing two Sprite-local choices.
Before enabling opaque events, translate supported project passes into
real CRP queue commands with material, layer and stencil validation, verify
overlapping pixels on the authored Sprite stack, then update both catalogs
and the mirrored contract. A raw GL draw during graph construction cannot
establish queue order. Native and hardware GPU coverage remain separate.
