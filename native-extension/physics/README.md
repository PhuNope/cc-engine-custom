# PH0 pinned native solver smoke

Explicit upstream acquisition only; not a game feature or installed backend.
See upstream-lock.json: Box2D 3.2.0 and Box3D 0.1.0 (alpha). Git commits and trees are pinned, root license blobs checked, Box3D Verstable MIT notice is retained in core header; Sokol Zlib sample license audited but sample code excluded. Profiling/Tracy disabled. Full distribution notice audit remains required before shipping.

Acquire each checkout at the full pinned commit using Git, then:
```sh
node scripts/physics/prepare-native-sources.cjs /path/to/box2d /path/to/box3d /new/path/prepared
cmake -S native-extension/physics -B /new/path/build -DCMAKE_BUILD_TYPE=Release -DCOCOS_PHYSICS_SOURCE_DIR=/new/path/prepared
cmake --build /new/path/build --config Release
ctest --test-dir /new/path/build -C Release --output-on-failure
```
Preparation reads the exact commit's core blobs (not checkout files), verifies Git tree and per-blob identities, and writes a deterministic ordered SHA-256 source inventory receipt. This is a content inventory fingerprint, not a previously independently pinned archive SHA-256. No network inside preparation/build configuration; upstream acquisition is separate. Use trusted Git/checkout and a fresh output directory; CMake consumes the prepared directory and does not independently rehash it, so keep it private/unmodified. No claim of binary reproducibility across compiler versions. No npm dependency, native SDK binary or source vendored into Engine. Scalar single precision, workerCount=1, independent executables, Linux/Windows CI; no WASM, native game, mobile or solver feature conformance claim. Smoke: real gravity, static ground and dynamic circle/sphere, bounded settling, body/shape/world invalidation. No physics backend registration or default switch.
