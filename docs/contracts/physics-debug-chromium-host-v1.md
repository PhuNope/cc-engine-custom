# Trusted Chromium physics debug host v1

Node 22 host consumes CDB1 from private stdin (54 bytes then EOF); its
only CLI arguments are explicit trusted Chromium executable and --headless
or --windowed. Port denotes the same-origin HTTP preview. Fresh profile,
private inherited DevTools pipe, no remote debugging TCP port. No secret in
flags, URL, generated assets, disk settings, response body or logs. Browser
and OS may retain transient diagnostic/network data; no secure memory wipe,
attestation or protection from malicious local processes is claimed.

The trusted root page at http://127.0.0.1:<port>/ installs a configurable
global function __cocosAcceptPhysicsDebugBootstrap(options). It must wait
to start debug capture until called, consume options synchronously (it may
start async work), and keep credentials in memory. Host attaches to its own
new target only, waits for exact top-level root URL and hook, checks both
again at execution, deletes hook before calling once with frozen
{pageOrigin,session,tokenHex}. No persistent init script, no injection into
other origin/frame, no retry after ambiguous evaluation. No page-supplied
CDP command interface. Trusted same-origin scripts can access credentials.
The host does not prevent subsequent page navigation or sandbox game code.

Bounded CDP messages (1 MiB), one request in flight, bounded startup (8s
after spawn), generic failures. Explicit stop signal attempts cleanup of
owned Chromium direct child/profile; abrupt host kill is not guaranteed
to terminate Chromium process tree. Linux headless CI with explicit
COCOS_CHROMIUM_NO_SANDBOX=1 runner exception; default sandbox remains on.
Windows/windowed modes not qualified. Integration test uses real Chromium,
actual browser peer/wire codec with golden fixture and CI-only Node server.
Rust server/launcher cross-repo and actual compiled WASM preview page
are separate acceptance gates. Existing default game/preview unchanged.
