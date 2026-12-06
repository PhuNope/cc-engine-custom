#pragma once
#include <vulkan/vulkan.h>
#include <array>
#include <cstdint>
#include <vector>

namespace cocos::shader_delivery {

// Narrow initial native ABI: Vulkan 1.1, one fixed-size writable storage
// buffer in set 0, no push constants or specialization. The caller must
// provide authenticated, reflected, Vulkan-valid SPIR-V and the actual limits
// of the physical device used to create the logical device.
struct ComputeSpec {
    uint32_t binding;
    uint32_t minBytes;
    std::array<uint32_t, 3> workgroup;
};

// Owns descriptor set layout, pipeline layout and pipeline (not the device,
// queue, descriptor sets or cache). Destruction requires all recorded and
// submitted work referencing these handles to have completed. The renderer
// must implement deferred retirement; never destroy a live resource.
class ComputePipeline final {
public:
    ComputePipeline(VkDevice device, const VkPhysicalDeviceLimits& limits,
                    const ComputeSpec& spec, const std::vector<uint32_t>& words,
                    VkPipelineCache cache = VK_NULL_HANDLE);
    ~ComputePipeline();
    ComputePipeline(const ComputePipeline&) = delete;
    ComputePipeline& operator=(const ComputePipeline&) = delete;
    ComputePipeline(ComputePipeline&&) = delete;
    ComputePipeline& operator=(ComputePipeline&&) = delete;

    VkDescriptorSetLayout setLayout() const noexcept { return _setLayout; }
    VkPipelineLayout layout() const noexcept { return _layout; }
    VkPipeline pipeline() const noexcept { return _pipeline; }

private:
    void destroy() noexcept;
    VkDevice _device;
    VkDescriptorSetLayout _setLayout{VK_NULL_HANDLE};
    VkPipelineLayout _layout{VK_NULL_HANDLE};
    VkPipeline _pipeline{VK_NULL_HANDLE};
};

} // namespace cocos::shader_delivery
