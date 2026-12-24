# CRP2a–2f · Builtin WebGL2 in managed Camera Play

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
- `setCameraPasses(cc, cameraComponent, passes, onRelease?)` accepts trusted in-process
  entries with event and enqueue fields for the main opaque/mask queue.
  A failed replacement rolls back partial registrations and keeps the
  previous binding. Stale disposers are harmless. Stop, scene replacement,
  node destruction, page hide or context loss unregister the current set.
  The optional release callback runs once after the registrations are removed.

## CRP2b · Managed world Sprite commands

The existing authored groups (before, base, after) register in order at
the internal afterOpaque boundary. Each adds a dedicated blend queue.
Registered cameras take the full forward path even without the DEFAULT
layer. Graph construction stores work only. DeviceRenderQueue.record
consumes it inside the WebGL2 render pass. The next setup discards any
unconsumed callbacks before the queue pool is reused. Keep this extension
when regenerating executor.ts. This path relies on immediate WebGL2 execution
and a default framebuffer. It does not implement native command buffers.

The first command checks the target before drawing. Each command restores
GL state and keeps any stencil writer and redraw together. Camera disposal
releases GPU leases. Readback still happens after rendering.

Run node --test scripts/managed-game/boot.actual.test.mjs with COCOS_TEST_CHROME
set to Chromium. The stack fixture uses visibility 6, a red underlay, a mint
base and two masked overrides. Check blue project Material at the center,
mint outside the mask and Camera clear outside both in initial and streamed
captures. The oracle checks pass boundaries, draw counts and instance counts.

## CRP2c · Before and After Opaque

Before Opaque inserts Sprite commands ahead of the Builtin opaque/mask
queue. After Opaque leads the remaining Sprite groups at the afterOpaque
boundary. Preserve authored ties and the single world Sprite base.
A fully opaque base can cover an earlier redraw.

Run from the Engine root with COCOS_TEST_CHROME pointing to Chromium.

```sh
node --test --test-name-pattern="authored opaque" scripts/managed-game/boot.actual.test.mjs
node scripts/managed-game/crp-builtin/stage-overlap.mjs /tmp/overlap
node /tmp/overlap/serve-overlap.mjs
```

Use a fresh output directory. The check stages a normal two-layer Sprite
scene, then adds two depth-writing crystal meshes from the diagnostic
page after activation. Both stripes start at RGB (114,85,155). With the
meshes visible the left overlap reads (67,163,211) and the right reads
(117,121,171), within two levels. Hiding both restores the original
colors. Swapping only the two authored events must swap the overlap pixels.

## CRP2d · Authored static mesh

The normal managed stage now accepts the optional [meshV1 binding](contracts/managed-game-camera-profile-v1.md).
The CRP2c diagnostic still uses two runtime test objects. CRP2d instead
resolves one authored mesh and Material from the Editor asset index.
The trusted vertex-color Effect and camera-mesh module are packaged only
when a mesh is present. The camera uses the Builtin forward queue with
depth testing and writes. The mesh owner releases its GPU resources on
destruction. There is no general model importer or user shader loader.

Run with COCOS_TEST_CHROME set to Chromium.

```sh
node --test --test-name-pattern="tinted opaque" scripts/managed-game/boot.actual.test.mjs
```

The sample crystal front face has RGB (54,226,182). Multiplication by
[255,128,255] yields (54,113,182) at the center in both captures.

## CRP2e · Paired mixed Camera

[Mixed scene verification](MIXED_CAMERA.md) combines the Editor mesh
binding and authored stencil overrides in the same Camera. The viewer
and pixel checker are developer tools outside the managed stage.

## CRP2f · Shared static meshes

[Shared mesh verification](SHARED_MESH.md) exercises both UUID inventories,
independent per-resource lifetimes and a tint uniform shared by V1 and V2.

## CRP2g · Opaque depth

[Overlapping mesh verification](OPAQUE_DEPTH.md) checks both draw orders
with each owner in front. The demo changes the order and the depths
independently. The separate ALWAYS control must expose the far surface.

## CRP2h · Shared frustum

[Run the paired test or export the viewer](SHARED_FRUSTUM.md) to check partial visibility, complete culling and re-entry with live shared resources.

## CRP2i · Camera movement

The [frustum viewer](SHARED_FRUSTUM.md) defaults to Camera movement. Switch to object movement to repeat CRP2h. Both modes share the same staged game and live resource checks.

## CRP2j · Orthographic zoom

The [shared frustum viewer](SHARED_FRUSTUM.md) starts in zoom mode and displays the center crystal width in framebuffer pixels. The paired check also exercises the two earlier movement modes.

## CRP2k · Wheel zoom

Scroll over the [frustum viewer](SHARED_FRUSTUM.md) in **Pan và Zoom** mode. The paired test drives wheel input and resizes the viewport before checking reset.

## CRP2l · Drag and wheel

Use **Pan và Zoom** in the [frustum viewer](SHARED_FRUSTUM.md) to drag on both axes and zoom while holding the primary button. **Khôi phục** restores the fitted view.

## CRP2m · Zoom at the pointer

The [frustum viewer](SHARED_FRUSTUM.md) keeps the world point under the wheel cursor fixed. Its CSS viewport size is independent of framebuffer resolution. The paired check verifies the same blue facet at DPR 2.

## CRP2n · Object picking

Click a visible crystal in **Pan và Zoom** to select it in the [frustum viewer](SHARED_FRUSTUM.md). Clicking the background clears the highlight.

## CRP2o · Frame selection

Select a crystal in the [frustum viewer](SHARED_FRUSTUM.md) and press F or click **Căn giữa**. Resize keeps the selected model centered until manual navigation resumes.

## CRP2p · Multi-selection

In the [frustum viewer](SHARED_FRUSTUM.md), Shift-click to add or remove crystals. Press F to fit the entire selection, including owners outside the current view. A plain background click clears the group.

## CRP2q · Rectangle selection

Shift-drag in the [frustum viewer](SHARED_FRUSTUM.md) to preview a group. Release to replace the selection or press Escape to cancel. Plain drag still pans.

## CRP2r · Move selection

Select a group in the [frustum viewer](SHARED_FRUSTUM.md), enable **Di chuyển** and drag a selected member. Release to keep the preview positions or press Escape to restore them. **Khôi phục** resets the viewer.

## CRP2s · Grid snapping

Enable **Di chuyển** in the [frustum viewer](SHARED_FRUSTUM.md) and choose a grid step. Drag from a selected owner to move the group in increments of 0.5, 1 or 2 scene units. Choose **Lưới tắt** for free movement.

## CRP2t · Axis constraints

In **Di chuyển**, choose X or Y to move a selection horizontally or vertically in the [frustum viewer](SHARED_FRUSTUM.md). Press the same key again or choose XY to clear the constraint. The grid step applies along the chosen axis.

## CRP2u · Keyboard nudging

In the [frustum viewer](SHARED_FRUSTUM.md), enable Move and press or
hold an arrow to translate the selection by 0.25 world units or one grid
step. The axis constraint applies to both drags and keyboard movement.
The shortcuts are local to the viewer. The paired check includes 11
keyboard observations at DPR 2.

## CRP2v · Undo and redo movement

The [frustum viewer](SHARED_FRUSTUM.md) retains 100 movement edits.
Use Ctrl+Z to undo and Ctrl+Y or Ctrl+Shift+Z to redo. A held arrow and a
committed drag each count as one edit. Reset or switch modes to clear the
session. Include move-history.mjs when exporting the standalone viewer.

## CRP2w · Numeric XY offsets

In the [frustum viewer](SHARED_FRUSTUM.md), enter signed ΔX and ΔY in
Move. Press Enter to translate the selection or Esc to clear the fields.
Numeric input honors axis locks and bypasses grid rounding. Export
numeric-move.mjs with the viewer and verify the nine numeric observations.

## CRP2x · World position

The [frustum viewer](SHARED_FRUSTUM.md) shows the selected owner's world
coordinates. In Move, choose Vị trí for absolute XY and Dịch for offsets.
Blank absolute fields preserve their coordinates. The paired check includes
11 world position observations and exercises the switch to a group.

## CRP2y · Group center

Select two or more owners in the [frustum viewer](SHARED_FRUSTUM.md).
The crosshair shows the center of the combined bounds. In Move, choose
Tâm to set the center by absolute XY. The paired check exercises 11 group
observations including edits while both selected owners are culled.

## CRP2z · Align objects

Choose multiple owners and enable Move in the [frustum viewer](SHARED_FRUSTUM.md).
Each axis has three commands to align the selection by its edges or center.
The paired check includes 17 alignment observations. Use align-selection.test.mjs
to verify off-center pivots, selection order, axis locks and no-op behavior.

## CRP2aa · Distribute objects

Select at least three owners in the [frustum viewer](SHARED_FRUSTUM.md)
and enable Move. Use the last X or Y button to equalize gaps within the
original bounds. The status reports the gap in world units or warns when
there is too little space. One undo restores the entire layout.

## CRP2ab · Custom spacing

In the [frustum viewer](SHARED_FRUSTUM.md), select at least two owners,
enable Move and choose Khoảng cách. Set the axis, gap and fixed anchor,
then press Enter. The group may expand beyond the view. Press F to frame
it or Ctrl+Z to undo. The native scene and managed build inputs stay unchanged.

## CRP2ac · Spacing preview

The [frustum viewer](SHARED_FRUSTUM.md) projects dashed outlines and a
fixed anchor as you edit a custom gap. Escape or Hủy cancels. Enter in
the field or Áp dụng confirms. The export includes gap-preview.mjs.
The draft stays local to the viewer and never enters the game receipt.

## CRP2ad · Frame both layouts

The [frustum viewer](SHARED_FRUSTUM.md) fits both the selected meshes and
the proposed spacing after a brief input pause on overflow. Căn cả hai
frames immediately. Escape restores the saved view unless the user moved
the camera. The viewer preserves the managed build inputs and receipt.

## CRP2ae · Preview framing preference

In the [frustum viewer](SHARED_FRUSTUM.md), choose Khoảng cách and
toggle Tự căn to control automatic framing for this tab. Căn cả hai
and F remain available. The preference stays in the browser session
and leaves the managed game receipt unchanged.

## CRP2af · Layout export

In the [frustum viewer](SHARED_FRUSTUM.md), use Pan và Zoom → Xuất JSON
to download all three committed world positions as JSON v1. The viewer
reads the current history cursor even during a drag. The download leaves
the managed game, source scene and preview state untouched.
