# Retired upstream native-preview snapshot

The checked-in generated native-preview JavaScript was built before the typed event ABI and could execute retired callback fields. EV8 removes it from this source tree; do not use the old bundle with new authored data. Native/JSB preview must be rebuilt and qualified from current source before distribution. The two historical upstream WASM files are retained unchanged as physics comparison fixtures (the Box2D checksum gate uses one of them). They are not a runnable preview distribution.
