#pragma once
#include <vulkan/vulkan.h>
#include <cstdint>
#include <vector>

namespace cocos::shader_delivery {

// Initial raster ABI. Exactly one RGBA8 UNORM color attachment, one
// float32x2 vertex attribute at location/stream zero, triangle list,
// one sample, no depth/stencil or push constants. Optional set 0 has
// fixed uniform buffers and combined float 2D samplers only.
struct GraphicsBinding {
    uint32_t binding;
    VkDescriptorType type;
    VkShaderStageFlags stages;
    uint32_t minBytes;
};

struct GraphicsSpec {
    uint32_t stride;
    uint32_t offset;
    VkCullModeFlags cull;
    VkFrontFace frontFace;
    VkColorComponentFlags writeMask;
    bool alphaBlend;
    std::vector<GraphicsBinding> bindings{};
};

// Device/render pass/cache are borrowed. The caller supplies a compatible
// single-color subpass 0, synchronizes cache access and keeps all borrowed
// objects alive. Retire only after all recorded/submitted uses finish.
class GraphicsPipeline final {
public:
    GraphicsPipeline(VkDevice device, const VkPhysicalDeviceLimits& limits,
                     VkRenderPass renderPass, const GraphicsSpec& spec,
                     const std::vector<uint32_t>& vertex,
                     const std::vector<uint32_t>& fragment,
                     VkPipelineCache cache = VK_NULL_HANDLE);
    ~GraphicsPipeline();
    GraphicsPipeline(const GraphicsPipeline&) = delete;
    GraphicsPipeline& operator=(const GraphicsPipeline&) = delete;
    GraphicsPipeline(GraphicsPipeline&&) = delete;
    GraphicsPipeline& operator=(GraphicsPipeline&&) = delete;
    VkPipeline pipeline() const noexcept { return _pipeline; }
    VkPipelineLayout layout() const noexcept { return _layout; }
    VkDescriptorSetLayout setLayout() const noexcept { return _setLayout; }
private:
    void destroy() noexcept;
    VkDevice _device;
    VkDescriptorSetLayout _setLayout{VK_NULL_HANDLE};
    VkPipelineLayout _layout{VK_NULL_HANDLE};
    VkPipeline _pipeline{VK_NULL_HANDLE};
};

} // namespace cocos::shader_delivery
