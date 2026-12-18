# Camera V2 Sprite resource plan (RO3e)
Keep the existing V1/V2 wire and material packets. Derive a resource plan from
the ordered Sprite groups, not from user-provided resource flags. Validate one
base pass and atomic mask writer/redraw pairs at staging and before use in
Chromium. Each mask writer clears and writes scratch bit 0 before its own
redraw reads it, even if no writer sprites match. Color draws blend into the
already cleared camera surface; no Sprite pass reads or writes depth. Check
the actual default framebuffer just before first use: complete and RGB8 or
better, stencil available if the scheduled draws use it. No offscreen target,
custom injection points, custom depth or cross-feature stencil sharing.

The actual render hook validates when it first draws and when drawing-buffer
dimensions change. Failure happens before Sprite commands and state is restored
by the existing scope. No stencil is required for disabled or filtered-out
features. Color is RGB8 or better; alpha/depth attachment presence is not required.
The hook retains existing Before/After Transparent ordering relative to the
managed Sprite base pass, not global engine pipeline stages.

Test with `node --test scripts/managed-game/sprite-resources.test.mjs scripts/managed-game/sprite-layout.test.mjs`.
With a trusted `COCOS_TEST_CHROME`, `sprite-cache.actual.test.mjs` additionally
checks real WebGL2 pixels, missing stencil and state restoration.
