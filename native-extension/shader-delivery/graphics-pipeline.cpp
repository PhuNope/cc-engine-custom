#include "graphics-pipeline.h"
#include <array>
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
void validateSpirv(const std::vector<uint32_t>& words) {
    require(words.size() >= 5 && words.size() <= 4U * 1024U * 1024U &&
            words[0] == 0x07230203U && words[1] >= 0x00010000U && words[1] <= 0x00010300U &&
            (words[1] & 0xFF0000FFU) == 0 && words[3] > 0 && words[4] == 0,
            "Invalid Vulkan 1.1 SPIR-V header");
}
VkShaderModule module(VkDevice device, const std::vector<uint32_t>& words) {
    VkShaderModuleCreateInfo info{};
    info.sType = VK_STRUCTURE_TYPE_SHADER_MODULE_CREATE_INFO;
    info.codeSize = words.size() * sizeof(uint32_t);
    info.pCode = words.data();
    VkShaderModule result = VK_NULL_HANDLE;
    vkCheck(vkCreateShaderModule(device, &info, nullptr, &result), "vkCreateShaderModule");
    return result;
}
} // namespace

GraphicsPipeline::GraphicsPipeline(VkDevice device, const VkPhysicalDeviceLimits& limits,
                                   VkRenderPass renderPass, const GraphicsSpec& spec,
                                   const std::vector<uint32_t>& vertex,
                                   const std::vector<uint32_t>& fragment, VkPipelineCache cache)
: _device(device) {
    require(device != VK_NULL_HANDLE && renderPass != VK_NULL_HANDLE, "Missing Vulkan graphics context");
    validateSpirv(vertex); validateSpirv(fragment);
    require(spec.stride >= 8 && spec.stride <= 2048 && spec.stride % 4 == 0 &&
            spec.offset % 4 == 0 && spec.offset <= spec.stride - 8 &&
            spec.stride <= limits.maxVertexInputBindingStride &&
            spec.offset <= limits.maxVertexInputAttributeOffset &&
            limits.maxVertexInputBindings >= 1 && limits.maxVertexInputAttributes >= 1 &&
            limits.maxColorAttachments >= 1, "Unsupported vertex layout or color limit");
    require((spec.cull == VK_CULL_MODE_NONE || spec.cull == VK_CULL_MODE_FRONT_BIT ||
            spec.cull == VK_CULL_MODE_BACK_BIT) &&
            (spec.frontFace == VK_FRONT_FACE_CLOCKWISE || spec.frontFace == VK_FRONT_FACE_COUNTER_CLOCKWISE) &&
            (spec.writeMask & ~15U) == 0, "Unsupported raster state");
    require(spec.bindings.size() <= 8, "Too many graphics bindings");
    std::array<uint32_t,2> uniform{}, sampler{};
    uint32_t uniformTotal=0, samplerTotal=0, used=0;
    std::vector<VkDescriptorSetLayoutBinding> bindings;
    for(const auto& b:spec.bindings) {
        require(b.binding<32 && !(used&(1U<<b.binding)) && b.stages!=0 &&
            (b.stages&~(VK_SHADER_STAGE_VERTEX_BIT|VK_SHADER_STAGE_FRAGMENT_BIT))==0, "Invalid graphics binding identity");
        used|=1U<<b.binding;
        const bool isUniform=b.type==VK_DESCRIPTOR_TYPE_UNIFORM_BUFFER;
        require(isUniform || b.type==VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER,"Unsupported graphics descriptor type");
        require(isUniform ? b.minBytes>0 && b.minBytes<=16U*1024U*1024U && b.minBytes<=limits.maxUniformBufferRange
                          : b.minBytes==0,"Invalid graphics descriptor size");
        if(isUniform) ++uniformTotal; else ++samplerTotal;
        for(size_t i=0;i<2;++i) {
            if(b.stages & (i==0?VK_SHADER_STAGE_VERTEX_BIT:VK_SHADER_STAGE_FRAGMENT_BIT)) {
                if(isUniform) ++uniform[i]; else ++sampler[i];
            }
        }
        bindings.push_back({b.binding,b.type,1,b.stages,nullptr});
    }
    require((bindings.empty()||limits.maxBoundDescriptorSets>=1) &&
        uniformTotal<=limits.maxDescriptorSetUniformBuffers &&
        samplerTotal<=limits.maxDescriptorSetSamplers && samplerTotal<=limits.maxDescriptorSetSampledImages,
        "Graphics descriptor set limit exceeded");
    for(size_t i=0;i<2;++i)
        require(uniform[i]<=limits.maxPerStageDescriptorUniformBuffers &&
            sampler[i]<=limits.maxPerStageDescriptorSamplers && sampler[i]<=limits.maxPerStageDescriptorSampledImages &&
            uniform[i]+sampler[i]<=limits.maxPerStageResources,"Graphics per-stage descriptor limit exceeded");
    VkShaderModule vs = VK_NULL_HANDLE, fs = VK_NULL_HANDLE;
    try {
        vs = module(device, vertex); fs = module(device, fragment);
        std::array<VkPipelineShaderStageCreateInfo, 2> stages{};
        stages[0].sType = stages[1].sType = VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO;
        stages[0].stage = VK_SHADER_STAGE_VERTEX_BIT; stages[0].module = vs; stages[0].pName = "main";
        stages[1].stage = VK_SHADER_STAGE_FRAGMENT_BIT; stages[1].module = fs; stages[1].pName = "main";
        VkVertexInputBindingDescription binding{0, spec.stride, VK_VERTEX_INPUT_RATE_VERTEX};
        VkVertexInputAttributeDescription attribute{0, 0, VK_FORMAT_R32G32_SFLOAT, spec.offset};
        VkPipelineVertexInputStateCreateInfo input{};
        input.sType = VK_STRUCTURE_TYPE_PIPELINE_VERTEX_INPUT_STATE_CREATE_INFO;
        input.vertexBindingDescriptionCount = 1; input.pVertexBindingDescriptions = &binding;
        input.vertexAttributeDescriptionCount = 1; input.pVertexAttributeDescriptions = &attribute;
        VkPipelineInputAssemblyStateCreateInfo assembly{};
        assembly.sType = VK_STRUCTURE_TYPE_PIPELINE_INPUT_ASSEMBLY_STATE_CREATE_INFO;
        assembly.topology = VK_PRIMITIVE_TOPOLOGY_TRIANGLE_LIST;
        VkPipelineViewportStateCreateInfo viewport{};
        viewport.sType = VK_STRUCTURE_TYPE_PIPELINE_VIEWPORT_STATE_CREATE_INFO;
        viewport.viewportCount = 1; viewport.scissorCount = 1;
        VkPipelineRasterizationStateCreateInfo raster{};
        raster.sType = VK_STRUCTURE_TYPE_PIPELINE_RASTERIZATION_STATE_CREATE_INFO;
        raster.polygonMode = VK_POLYGON_MODE_FILL; raster.cullMode = spec.cull;
        raster.frontFace = spec.frontFace; raster.lineWidth = 1.0F;
        VkPipelineMultisampleStateCreateInfo samples{};
        samples.sType = VK_STRUCTURE_TYPE_PIPELINE_MULTISAMPLE_STATE_CREATE_INFO;
        samples.rasterizationSamples = VK_SAMPLE_COUNT_1_BIT;
        VkPipelineColorBlendAttachmentState attachment{};
        attachment.colorWriteMask = spec.writeMask; attachment.blendEnable = spec.alphaBlend ? VK_TRUE : VK_FALSE;
        attachment.srcColorBlendFactor = VK_BLEND_FACTOR_SRC_ALPHA;
        attachment.dstColorBlendFactor = VK_BLEND_FACTOR_ONE_MINUS_SRC_ALPHA;
        attachment.colorBlendOp = VK_BLEND_OP_ADD;
        attachment.srcAlphaBlendFactor = VK_BLEND_FACTOR_ONE;
        attachment.dstAlphaBlendFactor = VK_BLEND_FACTOR_ONE_MINUS_SRC_ALPHA;
        attachment.alphaBlendOp = VK_BLEND_OP_ADD;
        VkPipelineColorBlendStateCreateInfo blend{};
        blend.sType = VK_STRUCTURE_TYPE_PIPELINE_COLOR_BLEND_STATE_CREATE_INFO;
        blend.attachmentCount = 1; blend.pAttachments = &attachment;
        const std::array<VkDynamicState, 2> dynamicStates{VK_DYNAMIC_STATE_VIEWPORT, VK_DYNAMIC_STATE_SCISSOR};
        VkPipelineDynamicStateCreateInfo dynamic{};
        dynamic.sType = VK_STRUCTURE_TYPE_PIPELINE_DYNAMIC_STATE_CREATE_INFO;
        dynamic.dynamicStateCount = static_cast<uint32_t>(dynamicStates.size());
        dynamic.pDynamicStates = dynamicStates.data();
        VkPipelineLayoutCreateInfo layout{};
        layout.sType = VK_STRUCTURE_TYPE_PIPELINE_LAYOUT_CREATE_INFO;
        if(!bindings.empty()) {
            VkDescriptorSetLayoutCreateInfo setInfo{};
            setInfo.sType=VK_STRUCTURE_TYPE_DESCRIPTOR_SET_LAYOUT_CREATE_INFO;
            setInfo.bindingCount=static_cast<uint32_t>(bindings.size()); setInfo.pBindings=bindings.data();
            vkCheck(vkCreateDescriptorSetLayout(device,&setInfo,nullptr,&_setLayout),"vkCreateDescriptorSetLayout");
            layout.setLayoutCount=1; layout.pSetLayouts=&_setLayout;
        }
        vkCheck(vkCreatePipelineLayout(device, &layout, nullptr, &_layout), "vkCreatePipelineLayout");
        VkGraphicsPipelineCreateInfo info{};
        info.sType = VK_STRUCTURE_TYPE_GRAPHICS_PIPELINE_CREATE_INFO;
        info.stageCount = static_cast<uint32_t>(stages.size()); info.pStages = stages.data();
        info.pVertexInputState = &input; info.pInputAssemblyState = &assembly;
        info.pViewportState = &viewport; info.pRasterizationState = &raster;
        info.pMultisampleState = &samples; info.pColorBlendState = &blend;
        info.pDynamicState = &dynamic; info.layout = _layout; info.renderPass = renderPass;
        info.subpass = 0;
        vkCheck(vkCreateGraphicsPipelines(device, cache, 1, &info, nullptr, &_pipeline), "vkCreateGraphicsPipelines");
    } catch (...) {
        if (fs != VK_NULL_HANDLE) vkDestroyShaderModule(device, fs, nullptr);
        if (vs != VK_NULL_HANDLE) vkDestroyShaderModule(device, vs, nullptr);
        destroy(); throw;
    }
    vkDestroyShaderModule(device, fs, nullptr);
    vkDestroyShaderModule(device, vs, nullptr);
}
GraphicsPipeline::~GraphicsPipeline() { destroy(); }
void GraphicsPipeline::destroy() noexcept {
    if (_pipeline != VK_NULL_HANDLE) vkDestroyPipeline(_device, _pipeline, nullptr);
    if (_layout != VK_NULL_HANDLE) vkDestroyPipelineLayout(_device, _layout, nullptr);
    if (_setLayout != VK_NULL_HANDLE) vkDestroyDescriptorSetLayout(_device,_setLayout,nullptr);
    _pipeline = VK_NULL_HANDLE; _layout = VK_NULL_HANDLE; _setLayout = VK_NULL_HANDLE;
}
} // namespace cocos::shader_delivery
