# CRP1d · Builtin opaque queue order on WebGL2

This developer probe follows the [isolated Camera graph](MANAGED_CRP_CAMERA_PROBE.md).
It brackets an authored MeshRenderer with two Camera quads in the Builtin
forward pass. The [managed Play check](MANAGED_CRP_PLAY.md) covers the subsequent host integration.

## Reproduce

Run from the Engine root with Node 22 and a fresh output directory.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm ci --prefix scripts/shader-precompile --ignore-scripts --no-audit --no-fund
npm run build:debug-infos
node --test scripts/managed-game/crp-builtin/package.test.mjs
OUT="$(mktemp -d)"
node scripts/managed-game/crp-builtin/stage.mjs "$OUT"
COCOS_TEST_CHROME=/absolute/path/to/chrome node scripts/managed-game/crp-builtin/qualify.mjs "$OUT"
node "$OUT/serve.mjs"
```

Open the printed loopback address. Each preview is cropped from the rendered
WebGL2 canvas. The checks allow one unit per RGBA8 channel and require exact
draw and triangle counts. Frame indices below are relative to the first sample.

## Opaque order

![Opaque order](diagrams/crp-opaque-order.svg)

| Frame | Upper overlap | Lower overlap | Upper edge | Lower edge | Draws | Triangles |
| --- | --- | --- | --- | --- | ---: | ---: |
| 5 | crystal | violet | amber | violet | 3 | 21 |
| 6 | amber | crystal | amber | violet | 3 | 21 |
| 7 | crystal | crystal | navy | navy | 1 | 17 |

Both quads disable depth testing, depth writes and blending. The amber
(255, 174, 50) strip stays at y = 0.75 and violet (177, 119, 255) at
y = −0.75. Project the overlaps at x = 0 and the outer samples at x = 7.
The center between the strips stays green. The earlier left, right and
background points stay navy. Qualify also swaps the configured pass indices
and updates the asset digest. This must fail at the upper overlap even though
the counts and the two outer samples still agree.

### Engine integration

Use `addBuiltinOpaquePass(renderCamera, event, enqueue)` from
`editor/assets/default_renderpipeline/builtin-pipeline.ts`. Pass the
renderer Camera from `camera.camera`. The callback receives the current
BasicRenderPassBuilder and Camera and must enqueue synchronously. The
two events bracket the combined OPAQUE | MASK scene queue inside
`_buildForwardMainLightPass`. They do not split alpha testing or allocate
a second render target. The individual queues share the forward attachments.
Shadow, reflection and UI-only paths have no separate registration points.

The registry snapshots both events when building the queue. Callbacks at
the same event run in registration order. The returned unregister function
is idempotent. Changes during a callback apply at the next build. Keep the
material alive until recorded draws finish. During the two clear frames
the probe also checks removal during dispatch, duplicate disposal, insertion
order and isolation from a second unrendered Camera.

## Baseline checks

Expand the disclosure below the three order previews for the mesh frames.

![Opaque mesh test](diagrams/crp-opaque-mesh.svg)

| Frame | Left | Right | Background | Draws | Triangles |
| --- | --- | --- | --- | ---: | ---: |
| 0 | blue | blue | blue | 0 | 0 |
| 1 | red | red | red | 0 | 0 |
| 2 | crystal | navy | navy | 1 | 17 |
| 3 | navy | crystal | navy | 1 | 17 |
| 4 | navy | navy | navy | 0 | 0 |

Blue is (51, 102, 153), red (200, 32, 16), crystal (54, 226, 182) and
navy (22, 39, 61). Every expected alpha is 255. The last triangle is magenta
and sits behind the center face. Changing LESS to ALWAYS must turn the
foreground sample magenta and fail the test with the same draw count.
The other controls substitute a stale layout, break a fragment shader and
invalidate a mesh UUID. The runner edits in-memory copies only.

## How the probe works

1. **CRP1a inventory.** Resolve the two custom pipeline feature entries in
   `cc.config.json` through Engine .meta UUIDs. Classify the copy Effect listed
   under dependentScripts by its actual file type. Transpile the three scripts
   against one Engine module and register BuiltinPipelineSettings by compressed UUID.
   Record both Effects and eight external chunks. Relative includes and continued
   lines are enabled only for these trusted Engine sources.
2. **Effects.** Use the pinned YAML reader, expand program-local and external
   includes, translate the two known pass states, and emit WebGL2 LDR shader
   metadata. Three programs cover copy-pass and both cc-tone-mapping passes.
   The fourth program uses vertex color, cc_matViewProj and cc_matWorld.
   Its default phase enables depth test and writes, with blending disabled.
   Two Camera-only programs draw the strips via addCameraQuad.
   Keep pass resources out of the material arrays used by Pass.resetUBOs.
3. **Layout.** A Node-only adapter loads the Engine's TypeScript layout tools
   from an explicit source list. It reads the rendering definitions through the
   section before CAMERA_DEFAULT_MASK to avoid scene initialization. Review that
   boundary when updating the Engine. Use globalDescriptorSetLayout and
   localDescriptorSetLayout to declare the real CCCamera and CCLocal blocks.
   Merge all four Effects via VisibilityGraph and LayoutGraphInfo. Index descriptor slots, serialize with BinaryOutputArchive,
   then reload and verify the pass, phase, resource and constant IDs.
4. **Boot.** Check scene, asset, layout and Effect bytes against the v4 manifest.
   Give Game the verified layout bytes via a temporary Blob URL. Register the
   builder and EffectAsset instances after subsystem initialization, before
   pipeline activation. Check the WebGL2 program link status, active uniform blocks
   and samplers, Camera end events, distinct frame numbers and actual pixels.
   The manifest records build facts only. Runtime evidence comes from qualify.mjs.
5. **Draw.** The 3d feature supplies MeshRenderer and MeshUtils. Stage the
   node and renderer from opaque.json in the serialized scene. Triangulate
   its convex faces into a single indexed mesh. Resolve the two UUIDs through
   cc.Details before scene activation. Toggle the component and change the
   node transform after rendering. Project the sample coordinates via the
   actual Camera. Read device.queue at EVENT_AFTER_RENDER because present()
   copies the counters to device and clears the queue just afterward.

## Scope

This test covers one indexed, unlit LDR mesh under an orthographic Camera on
Chromium software WebGL2. The resolver and surface Effect are fixture-specific.
The test does not establish general asset import, tone mapping, hardware or
native parity. The managed host uses the same builder as of CRP2a. Project Sprite
passes still need queue integration before enabling Camera V2 opaque events.
