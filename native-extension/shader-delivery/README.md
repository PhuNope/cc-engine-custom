# Native Vulkan compute binary extension (SP3e.7)

This repository contains TypeScript engine sources and native build templates, not the Cocos C++ GFX/JSB implementation referenced by COCOS_X_PATH. This independent C++17 extension is a reusable, narrowly scoped Vulkan 1.1 compute import primitive, not a modification to an unavailable CCVKShader backend.

- ComputePipeline accepts an externally owned VkDevice, corresponding physical-device limits, a one-storage-buffer reflected ComputeSpec, decoded SPIR-V words, and optional externally synchronized VkPipelineCache. It creates shader module, descriptor set layout, pipeline layout and compute PSO without GLSL compilation; partial creation rolls back. It owns only those layouts and PSO; shader module is destroyed after PSO creation. The caller must ensure all recorded/submitted GPU work completes before destruction, and synchronize access to shared Vulkan objects.
- Scope: set 0, one writable fixed-size storage binding (0–31), compute main, Vulkan 1.1/SPIR-V 1.0–1.3, no dynamic storage tail, additional bindings, push constants, specialization, graphics or legacy fallback. Trusted compiler reflection must match bytecode; header/device limits are not full SPIR-V validation.
- cocos/gfx/base/vulkan-binary-pipeline-factory.ts projects verified coordinator input into a narrow native bridge ABI. The application must inject a renderer-owned VulkanComputeBridge which binds this primitive and safely defers retireComputePipeline until command completion. No JSB registration or production native device integration exists yet.

Linux CI compiles compute-probe.cpp with g++ and Vulkan development headers, uses Mesa Lavapipe explicitly, and executes the actual host compiler observer's SPIR-V bytes for a storage-buffer fixture. The probe creates an isolated device, dispatches once, synchronizes compute writes to host reads, waits on a fence and verifies 32 values. It does not compile GLSL at runtime. This is software Vulkan functional acceptance only, not hardware, game, signed end-to-end GPU or other-platform qualification. No generated executables are committed or shipped.

## CMake integration and signed fixture execution (SP3e.8)

A native consumer can opt in to the static library via `add_subdirectory(<engine>/native-extension/shader-delivery ...)` and link its own target against `Cocos::ShaderDeliveryVulkan`. C++17 and the Vulkan SDK are required. The probe is OFF by default. No existing native game template is changed or automatically linked. Explicit build for CI:

```sh
cmake -S native-extension/shader-delivery -B /tmp/cocos-vulkan-build \
  -DCOCOS_SHADER_DELIVERY_BUILD_PROBE=ON \
  -DCOCOS_SHADER_DELIVERY_STRICT_WARNINGS=ON
cmake --build /tmp/cocos-vulkan-build
```

Editor CI can invoke `verify-editor-delivery.cjs <delivery> <trusted-digest> <signer> <probe>` with the exact pinned Engine revision and Mesa Lavapipe ICD. The optional fourth argument enables the fixture-only bridge, which loads every signed group through package leases, resolves its binary via ShaderPipelinePool and VulkanBinaryComputeFactory, serializes projected words with explicit little endian, compares SHA-256 to the signed compiled manifest, then runs the native compute probe. Both leases must share one projected request; final release retires it once. The probe creates/executes/destroys a separate isolated Vulkan device for each dispatch. This is cross-repo execution evidence, not a production in-process JSB adapter, persistent GPU PSO cache, or hardware qualification. The fixed fixture writes 32 uints to binding 1, with one 8x4x1 workgroup; reject other ABI shapes. Production native integration must supply the actual device and fence-aware retire bridge.
