# Camera V2 Sprite program ownership

The browser module owns a WeakMap keyed by WebGL2 context. Its vertex
shader is constant. The exact generated fragment is the map key, including
expanded chunks, defines and typed uniform declarations. This avoids
trusting a packet hash for object identity. Different asset IDs, colors,
texture UUIDs or numeric values can share the same linked program.
The stage variant hash and sealed file inventory are unchanged.

Each installed renderer acquires one lease. It owns its own VAO, sampler,
texture frames and value setters. Only the program and uniform locations
are shared. Every filtered redraw uploads its own values. Lookup happens
at installation, outside the frame loop. The disposer returned by the
attachment removes the Director callback and releases the lease once.

The final release places a program at the newest end of an idle list.
Keep up to 16 idle programs per context. Evict the least recently released
idle entry and never evict a program still in use. Failed compilation and
linking leave no cache entry. Page hide drains idle entries and active
leases delete their programs on disposal. Context loss forgets invalid
handles and detaches draws. Reinstall after restoration. There is no
automatic scene recovery, disk cache or reuse between Play sessions.

Run node --test scripts/managed-game/camera-sprite.test.mjs for ownership,
failure, eviction and binding tests. With COCOS_TEST_CHROME set to Chrome,
run node --test scripts/managed-game/sprite-cache.actual.test.mjs for
the WebGL2 A/B/A pixel and page teardown check. The browser probe uses
one context and two materials. The current Editor still installs one
Render Objects feature per Camera V2 scene.
