# CRP0 · real Camera clear on WebGL2, isolated qualification
This developer probe does not add a player profile or change the default
Editor Play route. It builds Cocos with `custom-pipeline` and WebGL2
without `legacy-pipeline`. It loads the existing asset-free Camera scene
and a fixed minimal test LayoutGraphData archive with one stage, phase
and per-pass descriptor set. The pass attaches a scene queue so Cocos's
resource compiler retains the write to the swapchain.

It checks the actual Cocos CRP instance, WebGL2 backend and two distinct
Director frames whose default framebuffer pixels change from
`51,102,153,255` to `200,32,16,255` when Camera clear changes.
It then removes the descriptor set and verifies that a second run fails,
rather than falling back or signalling success.

The archive is deliberately shaderless and not the production Builtin
effect-settings package. No production assets, effect layout compiler,
camera stacking, opaque/skybox/post-process events or Rust Editor
Game View have been qualified by this probe. No GPU/device parity claims
are made from Chromium software rendering.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run build:debug-infos
COCOS_TEST_CHROME=/absolute/path/to/chrome node --test scripts/managed-game/crp-probe/*.test.mjs
```

Next: qualify the Builtin script/effect dependency closure and matching
layout, then an actual authored opaque draw (and only then the
Before/After Opaque feature locations).
