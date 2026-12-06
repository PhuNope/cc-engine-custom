#include "compute-pipeline.h"
#include <stdexcept>
#include <string>

namespace cocos::shader_delivery {
namespace {
void require(bool ok, const char* message) {
    if (!ok) throw std::invalid_argument(message);
}
void vkCheck(VkResult result, const char* operation) {
    if (result != VK_SUCCESS)
        throw std::runtime_error(std::string(operation) + ": VkResult " + std::to_string(result));
}
void validate(const VkPhysicalDeviceLimits& limits, const ComputeSpec& spec,
              const std::vector<uint32_t>& words) {
    require(words.size() >= 5 && words.size() <= 4U * 1024U * 1024U &&
            words[0] == 0x07230203U && words[1] >= 0x00010000U && words[1] <= 0x00010300U &&
            (words[1] & 0xFF0000FFU) == 0 && words[3] > 0 && words[4] == 0,
            "Invalid Vulkan 1.1 SPIR-V header");
    require(spec.binding <= 31 && spec.minBytes >= 4 && spec.minBytes <= 16U * 1024U * 1024U &&
            spec.minBytes % 4 == 0 && spec.minBytes <= limits.maxStorageBufferRange &&
            limits.maxBoundDescriptorSets >= 1 && limits.maxPerStageDescriptorStorageBuffers >= 1 &&
            limits.maxDescriptorSetStorageBuffers >= 1, "Unsupported compute storage binding");
    uint64_t invocations = 1;
    for (size_t i = 0; i < spec.workgroup.size(); ++i) {
        require(spec.workgroup[i] > 0 && spec.workgroup[i] <= 1024 &&
                spec.workgroup[i] <= limits.maxComputeWorkGroupSize[i], "Unsupported compute workgroup");
        invocations *= spec.workgroup[i];
    }
    require(invocations <= limits.maxComputeWorkGroupInvocations, "Compute invocation limit exceeded");
}
} // namespace

ComputePipeline::ComputePipeline(VkDevice device, const VkPhysicalDeviceLimits& limits,
                                 const ComputeSpec& spec, const std::vector<uint32_t>& words,
                                 VkPipelineCache cache)
: _device(device) {
    require(device != VK_NULL_HANDLE, "Missing Vulkan device");
    validate(limits, spec, words);
    VkShaderModule shader = VK_NULL_HANDLE;
    try {
        VkShaderModuleCreateInfo moduleInfo{};
        moduleInfo.sType = VK_STRUCTURE_TYPE_SHADER_MODULE_CREATE_INFO;
        moduleInfo.codeSize = words.size() * sizeof(uint32_t);
        moduleInfo.pCode = words.data();
        vkCheck(vkCreateShaderModule(device, &moduleInfo, nullptr, &shader), "vkCreateShaderModule");

        VkDescriptorSetLayoutBinding binding{};
        binding.binding = spec.binding;
        binding.descriptorType = VK_DESCRIPTOR_TYPE_STORAGE_BUFFER;
        binding.descriptorCount = 1;
        binding.stageFlags = VK_SHADER_STAGE_COMPUTE_BIT;
        VkDescriptorSetLayoutCreateInfo setInfo{};
        setInfo.sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_LAYOUT_CREATE_INFO;
        setInfo.bindingCount = 1;
        setInfo.pBindings = &binding;
        vkCheck(vkCreateDescriptorSetLayout(device, &setInfo, nullptr, &_setLayout), "vkCreateDescriptorSetLayout");

        VkPipelineLayoutCreateInfo layoutInfo{};
        layoutInfo.sType = VK_STRUCTURE_TYPE_PIPELINE_LAYOUT_CREATE_INFO;
        layoutInfo.setLayoutCount = 1;
        layoutInfo.pSetLayouts = &_setLayout;
        vkCheck(vkCreatePipelineLayout(device, &layoutInfo, nullptr, &_layout), "vkCreatePipelineLayout");

        VkComputePipelineCreateInfo pipelineInfo{};
        pipelineInfo.sType = VK_STRUCTURE_TYPE_COMPUTE_PIPELINE_CREATE_INFO;
        pipelineInfo.stage.sType = VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO;
        pipelineInfo.stage.stage = VK_SHADER_STAGE_COMPUTE_BIT;
        pipelineInfo.stage.module = shader;
        pipelineInfo.stage.pName = "main";
        pipelineInfo.layout = _layout;
        // No compiler source, specialization constants, or fallback.
        vkCheck(vkCreateComputePipelines(device, cache, 1, &pipelineInfo, nullptr, &_pipeline), "vkCreateComputePipelines");
    } catch (...) {
        if (shader != VK_NULL_HANDLE) vkDestroyShaderModule(device, shader, nullptr);
        destroy();
        throw;
    }
    // Shader modules may be destroyed after pipeline creation has returned.
    vkDestroyShaderModule(device, shader, nullptr);
}
ComputePipeline::~ComputePipeline() { destroy(); }
void ComputePipeline::destroy() noexcept {
    if (_pipeline != VK_NULL_HANDLE) vkDestroyPipeline(_device, _pipeline, nullptr);
    if (_layout != VK_NULL_HANDLE) vkDestroyPipelineLayout(_device, _layout, nullptr);
    if (_setLayout != VK_NULL_HANDLE) vkDestroyDescriptorSetLayout(_device, _setLayout, nullptr);
    _pipeline = VK_NULL_HANDLE;
    _layout = VK_NULL_HANDLE;
    _setLayout = VK_NULL_HANDLE;
}
} // namespace cocos::shader_delivery
