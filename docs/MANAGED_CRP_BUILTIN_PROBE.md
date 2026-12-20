# CRP1b · Builtin Camera on WebGL2

This developer probe follows the [isolated Camera graph](MANAGED_CRP_CAMERA_PROBE.md).
It exercises the real Builtin builder with the asset-free Camera fixture. The managed
Rust Editor Play route and the Dashboard remain unchanged.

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

Open the printed loopback address. The swatches show center pixels read from the
default framebuffer on two successive Director frames. The expected RGBA values
are (51, 102, 153, 255) and (200, 32, 16, 255), with one unit of channel tolerance.
The automated check also rejects a substituted layout and a broken fragment
shader whose updated digest is consistent. Both tests work on in-memory copies.

## How the probe works

1. **CRP1a inventory.** Resolve the two custom pipeline feature entries in
   `cc.config.json` through Engine .meta UUIDs. Classify the copy Effect listed
   under dependentScripts by its actual file type. Transpile the three scripts
   against one Engine module and register BuiltinPipelineSettings by compressed UUID.
   Record both Effects and eight external chunks. Relative includes and continued
   lines are enabled only for these trusted Engine sources.
2. **Effects.** Use the pinned YAML reader, expand program-local and external
   includes, translate the two known pass states, and emit WebGL2 LDR shader
   metadata. The three programs cover copy-pass and both cc-tone-mapping passes.
   Keep pass resources out of the material arrays used by Pass.resetUBOs.
3. **Layout.** A Node-only adapter loads the Engine's TypeScript layout tools
   from an explicit source list. It reads the rendering definitions through the
   section before CAMERA_DEFAULT_MASK to avoid scene initialization. Review that
   boundary when updating the Engine. Supply default Camera bindings from
   globalDescriptorSetLayout and merge the two Effects via VisibilityGraph and
   LayoutGraphInfo. Index descriptor slots, serialize with BinaryOutputArchive,
   then reload and verify the pass, phase, resource and constant IDs.
4. **Boot.** Verify the layout and Effect metadata against the staged manifest.
   Give Game the verified layout bytes via a temporary Blob URL. Register the
   builder and EffectAsset instances after subsystem initialization, before
   pipeline activation. Check the WebGL2 program link status, active uniform blocks
   and samplers, Camera end events, distinct frame numbers and actual pixels.
   The manifest records build facts only. Runtime evidence comes from qualify.mjs.

## Scope

The compiler supports this fixed LDR fullscreen subset only. Chromium software
WebGL2 validates linking and Camera clears. No content draw, tone-mapped output,
hardware parity, native renderer or general Effect importer is qualified here.
Next, exercise one authored opaque object and verify foreground and background
pixels before enabling Before/After Opaque injection in Camera V2.
