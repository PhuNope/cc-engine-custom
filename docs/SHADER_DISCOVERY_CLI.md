# Shader discovery and preparation CLI

Protocol v1. All file/directory arguments must be absolute. Source directories hold raw Material, Effect, external program and chunk bytes named by lowercase SHA-256; do not put toolchain executables in project catalogs.

```sh
node scripts/shader-precompile/shader-compiler-cli.cjs identify /host/options.json
node scripts/shader-precompile/shader-compiler-cli.cjs discover /project/catalog.json /project/raw-sources /work/discovery
node scripts/shader-precompile/shader-compiler-cli.cjs prepare /project/catalog.json /project/raw-sources /work/prepared /host/options.json /work/selection.json
node scripts/shader-precompile/shader-compiler-cli.cjs compile /work/prepared/request.json /work/prepared/sources /work/compiled /host/options.json
node scripts/shader-precompile/shader-compiler-cli.cjs verify /work/compiled <manifest-sha256>
```

Catalog: `{version:1,request,catalog,chunkCatalog}`. Use existing empty-variant shader plan request, discovery catalog (effects, materials, retained), and chunk catalog `{version:1,chunks:[{package,id,sha256}]}`. Set request.toolchainSha256 from identify. Discover can plan non-Linux targets without a host compiler; prepare/compile only support linux-vulkan.

Select a group from discovery/discovery.json. Copy catalogSha256 and discoveryFingerprint from discover stdout and groupKey from discovery.groups[].key into selection.json. Selection mode payloads:

- `reflected`: `policy` (compute `{id}`, graphics explicit vertex/attachment/fixed state policy without bindings).
- `material`: `context` (`vertexBuffers`, `colorFormats`, `depthFormat`, `sampleCount`).
- `ui-mask`: same `context` plus `stages` array of `{stage,depth}`.

All selections require `version:1`, `catalogSha256`, `discoveryFingerprint`, `groupKey`, `mode`. Unknown keys fail. Stale catalog bytes or discovery fingerprint require rerunning discover. Prepare revalidates raw inputs and host identity. Output directories must not exist, cannot be inside source store. `preparation.json` binds the exact request digest and consumer provenance; retain this file and the returned digest separately. Compile currently publishes only compiled artifacts, NOT preparation provenance. Use the prepared publication commands below to retain provenance, including dynamic draw state. No GPU qualification is claimed. One group per prepare. The CLI always emits one versioned JSON response with status and diagnostics on failure. Large metadata is written to files, not stdout.

## Verified prepared publication

New selection modes `dynamic-material` (`context`, `flags`) and `dynamic-ui-mask` (`context`, `stages`, `flags`) use explicit GFX flags 2/16/32, and preserve draw values inside preparation.json. Legacy compile CLI rejects enabled dynamic flags. Existing direct module APIs remain unchanged.

```sh
node scripts/shader-precompile/shader-compiler-cli.cjs compile-prepared /work/prepared /work/published /host/options.json <request-sha256> <preparation-sha256>
node scripts/shader-precompile/shader-compiler-cli.cjs verify-prepared /work/published <bundle-sha256>
```

Use both digests returned by prepare; keep bundleSha256 returned by compile-prepared in trusted build metadata. New output contains `prepared-bundle.json`, exact `request.json`, exact `preparation.json`, and `compiled/` (unchanged v1 artifact bundle). Index binds all three digests, written last, readback verifies mapping and every binary, rejects unexpected files. Compile checks source fingerprint again before compilation. The outer digest is integrity, not signing/attestation or reconstruction of original Material catalog. One group/pass per bundle; Rust Editor currently consumes only legacy compiled bundle, not this new wrapper. GPU execution and runtime dynamic command binding are not qualified.
