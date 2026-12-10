# Physics preview playback policy — local candidate

Scope: Engine's explicit continuous authored physics-only preview, not production Play Mode. No network or cross-process control is implemented by this module.

| Current state | Command | Result |
|---|---|---|
| running | pause | paused, discard wall-time debt |
| paused | resume | running, reset monotonic clock |
| paused | step | paused, exactly one fixed 1/60s callback |
| failed | any | reject |

Other transitions reject before changing the clock or invoking the solver. A paused tick resets the clock and performs zero steps; a running tick retains the existing maximum four catch-up steps. Step does not add wall-clock debt. A synchronous solver exception is terminal and never retried; completedSteps counts successful callbacks, not a transactional solver guarantee. Local snapshots are frozen and returned only after execution. Browser continues to await the existing sampler independently of playback state; the current browser loop starts running and exposes no external control hook. Existing actual WASM and Rust pointer gate verify running behavior, not pause control.

Future IPC must use a distinct explicitly authenticated capability with bounded, sequenced commands and execution acknowledgements; no project-provided commands, arbitrary code evaluation, unbounded queue, or UI state inferred from send success. Transport, Rust admission and real browser pause/step gates are pending.
