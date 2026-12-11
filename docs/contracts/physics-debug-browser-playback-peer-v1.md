# Browser playback peer candidate v1

Engine-local development module `scripts/physics/debug-preview/playback-peer.mjs` implements the Rust playback exchange wire (POST /__cocos_debug/physics-2d/v1/playback) with explicit private bootstrap options. It is **not staged or enabled** in existing finite or continuous previews. A future separately receipted capability must activate it only after the first authenticated geometry frame.

One caller-owned exchange: poll -> validate command -> synchronous PreviewPlayback.apply -> execution ACK -> return. No tick between execution and ACK; no concurrent exchange or automatic retry. Same-origin canonical IPv4 loopback with bearer, no cookies/referrer/redirects. One 2-second deadline for the entire exchange; adapter must honor AbortSignal. Command response content length is mandatory, bounded to 1024 bytes and verified while streaming. Strict flat JSON, unknown/duplicate fields and noncanonical escaped encodings rejected; ordinary whitespace allowed. Rust emits compatible compact JSON. Idle/ACK require HTTP 204 without body/content-length. Consecutive u32 command sequence independent of geometry frames. A failed apply or uncertain ACK closes peer; owner must terminate runtime and clear geometry, never continue ticking after failure. Successful ACK return is immutable and is not a geometry frame.

Six fake-fetch unit tests cover wire/transition, malformed or oversized response, solver failure, ambiguous ACK, overlap/close and bootstrap. Real browser + Rust adapter, distinct receipt/capability, poll cadence and worker/UI integration pending. No production Play Mode.


204 compatibility: no Content-Length; a null body or a stream that reaches EOF without any payload is accepted. Stream read stays under the same exchange abort deadline, no accumulation; any nonzero chunk fails closed. Diagnostic errors expose only locally selected fixed exchange phase labels, never raw exception details or payload.
