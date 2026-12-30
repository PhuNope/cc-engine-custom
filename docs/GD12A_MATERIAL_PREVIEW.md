# GD12a — Actual V2 Sprite Material pass preview
Paired Editor material Inspector now exposes dependencies and selects an exact
existing runtime PNG and pass. The private scene contains two identical
Sprites, one filtered by an ordered After Transparent Render Objects override.
The existing runtime effect loader, shader compile/link, packet validation,
Camera V2 capture and owned Windows host are unchanged. No new wire contract or
shader fallback. Windows paired gate checks real pixel colors for Aurora passes
0 and 1, readonly input, unchanged authored graph and Material bytes, and
confirmed Stop/Join. General shader graph, particle and native PBR preview remain
separate GD12b/c work. No Editor Linux/macOS gate or release.
