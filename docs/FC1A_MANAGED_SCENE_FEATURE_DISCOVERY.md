# FC1a: managed WebGL2 scene root discovery

The existing FC0a feature planner resolves catalog roots and target capability
ceilings. FC1a adds source-bound **advisory** discovery for the current managed
Camera and Sprite native scene packet. The detector is read-only and calls the
same `validateScene` admission used by the actual managed stage. It does not
import or execute gameplay code, alter compiler flags, modify/export assets, or
authorize a build.

## Run

From an Engine checkout, prepare a manifest within a trusted local directory
containing the exact managed stage `scene.json` files:

```json
{
  "version": 1,
  "target": "web-webgl2",
  "scenes": [
    {"id":"level-01","profile":"managed-game-webgl-camera-v1","scene":"level-01/scene.json"},
    {"id":"menu","profile":"managed-game-webgl-camera-sprites-v1","scene":"menu/scene.json"}
  ],
  "enable": [],
  "required": [],
  "preserve": ["physics-2d"],
  "disable": []
}
```

```sh
node scripts/feature-clipping/plan-managed-scenes-cli.mjs path/to/request.json
node --test scripts/feature-clipping/feature-plan.test.cjs scripts/feature-clipping/managed-scene-feature-plan.test.mjs
```

The CLI writes JSON to stdout; invalid input exits nonzero. Maximum manifest
128 KiB, 64 sources, 1 MiB source apiece and 16 MiB aggregate; paths must be
relative to the manifest and resolve inside its directory. Final links are
rejected. This is a trusted local host tool, not an untrusted filesystem
sandbox. The API accepts scene records `{id,profile,bytes:Uint8Array}` instead
of a file path and makes a detached copy before reading. ID is an opaque
1–128 character identifier, not a project path. Each scene supplies source
byte count/digest and root-to-source-field witnesses; exact byte changes
invalidate the report even if the underlying FC0a closure is unchanged.
Canonical sorted ID/input ordering gives reproducible reports.

## Roots

- Camera profile → render-core; mesh packet V1/V2/V3 → renderer-3d.
- Sprite profiles → renderer-2d and native UITransform (ui).
- Render Objects descriptors → shader-custom, including disabled entries.
- Nonempty animation clips → animation; audio graph → audio; systems packet
  → input (installer registers handlers independently of action count).
- Managed controls/panels → input-ui; label/input text → text-ui, input adds
  text-input; bounded CPU world Sprite emitter → particle-cpu (not GPU,
  generic Canvas UI particles or VFX).
- SceneAsset metadata outside the supported allowlist, unsupported profile,
  malformed native scene, duplicate source ID, or unknown/dynamic serialized
  class fails before a report. Existing planner dependency witness rejects
  disabled required roots or dependencies; preserve and explicit roots remain
  visible independently in report.

## Boundary and next gates

Report is always incomplete and `buildQualified:false`. It is a subset of
FC1, not whole-project dependency analysis. Texture/Material Effect/audio
companion bytes are not covered here; script symbols, reflection, prefab/SO,
dynamic content, package/remote manifests remain explicitly uninspected.
Before a clipping decision, FC1 must accumulate those roots, FC0b map to
actual V2 compiler modules and signed target/ABI evidence, and FC3+ physically
verify artifacts and native runtime. No release/target capability inferred
from Node tests or unchanged staged build.
