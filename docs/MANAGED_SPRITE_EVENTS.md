# Managed Camera V2 injection points
`sprite-events.mjs` is the Engine capability table. The paired Editor test
checks stable IDs, wire keys and supported flags across the two repos.
`afterTransparent` (0) and `beforeTransparent` (1) are old wire names for
After/Before World Sprites. They keep the same order around the one managed
Sprite base pass. The world Sprite callback is attached to
`Director.EVENT_AFTER_RENDER`. In `cocos/root.ts` that is after
`pipeline.render(cameraList)` and before `device.present()`; it is not a
hook into the Cocos pipeline's opaque, skybox, transparent or post queues.

IDs 2–7 reserve the before/after opaque, skybox and post capabilities. Stage
and runtime schedule both give a specific error for those keys, even when the
feature is disabled, and never convert one to a Sprite-local key. The native
Cocos Render Pipeline builders and their packaging/scene/resource qualification
are a separate milestone. Current scene wire, resource checks and OpenGL order
are unchanged for supported keys.
