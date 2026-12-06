// Isolated native raster acceptance: fixed 4x4 offscreen RGBA8 target.
#include "graphics-pipeline.h"
#include <array>
#include <cmath>
#include <cstring>
#include <fstream>
#include <iostream>
#include <memory>
#include <stdexcept>
#include <string>

using cocos::shader_delivery::GraphicsPipeline;
using cocos::shader_delivery::GraphicsSpec;
namespace {
constexpr uint32_t WIDTH = 4, HEIGHT = 4;
constexpr VkDeviceSize BYTES = WIDTH * HEIGHT * 4;
void require(bool ok, const char* message) {
    if (!ok) throw std::runtime_error(message);
}
void vkCheck(VkResult result, const char* operation) {
    if (result != VK_SUCCESS)
        throw std::runtime_error(std::string(operation) + ": VkResult " + std::to_string(result));
}
std::vector<uint32_t> readSpirv(const char* path) {
    std::ifstream file(path, std::ios::binary | std::ios::ate);
    require(file.good(), "Cannot open SPIR-V");
    const auto size = file.tellg();
    require(size >= 20 && size <= 16 * 1024 * 1024 && static_cast<std::streamoff>(size) % 4 == 0, "Invalid SPIR-V size");
    std::vector<unsigned char> bytes(static_cast<size_t>(size));
    file.seekg(0);
    require(static_cast<bool>(file.read(reinterpret_cast<char*>(bytes.data()), static_cast<std::streamsize>(bytes.size()))), "Truncated SPIR-V");
    std::vector<uint32_t> words(bytes.size() / 4);
    for (size_t i = 0; i < words.size(); ++i) {
        const size_t o = i * 4;
        words[i] = uint32_t(bytes[o]) | (uint32_t(bytes[o+1]) << 8) |
                   (uint32_t(bytes[o+2]) << 16) | (uint32_t(bytes[o+3]) << 24);
    }
    return words;
}

struct Buffer {
    VkBuffer handle{VK_NULL_HANDLE};
    VkDeviceMemory memory{VK_NULL_HANDLE};
};
struct Probe {
    VkInstance instance{VK_NULL_HANDLE};
    VkDevice device{VK_NULL_HANDLE};
    VkPhysicalDevice physical{VK_NULL_HANDLE};
    VkQueue queue{VK_NULL_HANDLE};
    VkPhysicalDeviceProperties properties{};
    uint32_t family{0};
    VkImage image{VK_NULL_HANDLE};
    VkDeviceMemory imageMemory{VK_NULL_HANDLE};
    VkImageView view{VK_NULL_HANDLE};
    VkRenderPass pass{VK_NULL_HANDLE};
    VkFramebuffer framebuffer{VK_NULL_HANDLE};
    VkCommandPool commands{VK_NULL_HANDLE};
    VkFence fence{VK_NULL_HANDLE};
    Buffer vertex, readback, uniform, upload;
    VkImage texture{VK_NULL_HANDLE};
    VkDeviceMemory textureMemory{VK_NULL_HANDLE};
    VkImageView textureView{VK_NULL_HANDLE};
    VkSampler sampler{VK_NULL_HANDLE};
    VkDescriptorPool descriptorPool{VK_NULL_HANDLE};
    VkDescriptorSet descriptorSet{VK_NULL_HANDLE};
    std::unique_ptr<GraphicsPipeline> pipeline;
    Probe() = default;
    Probe(const Probe&) = delete;
    Probe& operator=(const Probe&) = delete;
    ~Probe() {
        if (device != VK_NULL_HANDLE) {
            vkDeviceWaitIdle(device);
            if (fence != VK_NULL_HANDLE) vkDestroyFence(device, fence, nullptr);
            if (commands != VK_NULL_HANDLE) vkDestroyCommandPool(device, commands, nullptr);
            if (descriptorPool != VK_NULL_HANDLE) vkDestroyDescriptorPool(device,descriptorPool,nullptr);
            pipeline.reset();
            if (sampler != VK_NULL_HANDLE) vkDestroySampler(device,sampler,nullptr);
            if (textureView != VK_NULL_HANDLE) vkDestroyImageView(device,textureView,nullptr);
            if (texture != VK_NULL_HANDLE) vkDestroyImage(device,texture,nullptr);
            if (textureMemory != VK_NULL_HANDLE) vkFreeMemory(device,textureMemory,nullptr);
            if (framebuffer != VK_NULL_HANDLE) vkDestroyFramebuffer(device, framebuffer, nullptr);
            if (pass != VK_NULL_HANDLE) vkDestroyRenderPass(device, pass, nullptr);
            if (view != VK_NULL_HANDLE) vkDestroyImageView(device, view, nullptr);
            if (image != VK_NULL_HANDLE) vkDestroyImage(device, image, nullptr);
            if (imageMemory != VK_NULL_HANDLE) vkFreeMemory(device, imageMemory, nullptr);
            for (const auto& b : {vertex,readback,uniform,upload}) {
                if (b.handle != VK_NULL_HANDLE) vkDestroyBuffer(device, b.handle, nullptr);
                if (b.memory != VK_NULL_HANDLE) vkFreeMemory(device, b.memory, nullptr);
            }
            vkDestroyDevice(device, nullptr);
        }
        if (instance != VK_NULL_HANDLE) vkDestroyInstance(instance, nullptr);
    }
    void init() {
        VkApplicationInfo app{};
        app.sType = VK_STRUCTURE_TYPE_APPLICATION_INFO;
        app.pApplicationName = "Cocos shader delivery graphics probe";
        app.apiVersion = VK_API_VERSION_1_1;
        VkInstanceCreateInfo instanceInfo{};
        instanceInfo.sType = VK_STRUCTURE_TYPE_INSTANCE_CREATE_INFO;
        instanceInfo.pApplicationInfo = &app;
        vkCheck(vkCreateInstance(&instanceInfo, nullptr, &instance), "vkCreateInstance");
        uint32_t count = 0;
        vkCheck(vkEnumeratePhysicalDevices(instance, &count, nullptr), "vkEnumeratePhysicalDevices");
        require(count > 0 && count <= 64, "No bounded Vulkan device list");
        std::vector<VkPhysicalDevice> devices(count);
        vkCheck(vkEnumeratePhysicalDevices(instance, &count, devices.data()), "vkEnumeratePhysicalDevices");
        for (auto candidate : devices) {
            VkPhysicalDeviceProperties props{};
            vkGetPhysicalDeviceProperties(candidate, &props);
            if (props.apiVersion < VK_API_VERSION_1_1) continue;
            uint32_t families = 0;
            vkGetPhysicalDeviceQueueFamilyProperties(candidate, &families, nullptr);
            if (!families || families > 256) continue;
            std::vector<VkQueueFamilyProperties> queues(families);
            vkGetPhysicalDeviceQueueFamilyProperties(candidate, &families, queues.data());
            for (uint32_t i = 0; i < families; ++i) {
                if (queues[i].queueCount && (queues[i].queueFlags & VK_QUEUE_GRAPHICS_BIT)) {
                    physical = candidate; properties = props; family = i; break;
                }
            }
            if (physical != VK_NULL_HANDLE) break;
        }
        require(physical != VK_NULL_HANDLE, "No Vulkan 1.1 graphics queue");
        float priority = 1.0f;
        VkDeviceQueueCreateInfo queueInfo{};
        queueInfo.sType = VK_STRUCTURE_TYPE_DEVICE_QUEUE_CREATE_INFO;
        queueInfo.queueFamilyIndex = family;
        queueInfo.queueCount = 1;
        queueInfo.pQueuePriorities = &priority;
        VkDeviceCreateInfo deviceInfo{};
        deviceInfo.sType = VK_STRUCTURE_TYPE_DEVICE_CREATE_INFO;
        deviceInfo.queueCreateInfoCount = 1;
        deviceInfo.pQueueCreateInfos = &queueInfo;
        vkCheck(vkCreateDevice(physical, &deviceInfo, nullptr, &device), "vkCreateDevice");
        vkGetDeviceQueue(device, family, 0, &queue);
    }

    uint32_t memoryType(uint32_t bits, VkMemoryPropertyFlags flags) {
        VkPhysicalDeviceMemoryProperties props{};
        vkGetPhysicalDeviceMemoryProperties(physical, &props);
        for (uint32_t i=0; i<props.memoryTypeCount; ++i)
            if ((bits & (1U<<i)) && (props.memoryTypes[i].propertyFlags & flags)==flags) return i;
        throw std::runtime_error("No compatible graphics memory type");
    }
    VkDeviceMemory allocate(const VkMemoryRequirements& req, VkMemoryPropertyFlags flags) {
        VkMemoryAllocateInfo info{};
        info.sType=VK_STRUCTURE_TYPE_MEMORY_ALLOCATE_INFO;
        info.allocationSize=req.size; info.memoryTypeIndex=memoryType(req.memoryTypeBits,flags);
        VkDeviceMemory result=VK_NULL_HANDLE;
        vkCheck(vkAllocateMemory(device,&info,nullptr,&result),"vkAllocateMemory");
        return result;
    }
    void makeBuffer(Buffer& buffer, VkDeviceSize size, VkBufferUsageFlags usage) {
        VkBufferCreateInfo info{};
        info.sType=VK_STRUCTURE_TYPE_BUFFER_CREATE_INFO;
        info.size=size; info.usage=usage; info.sharingMode=VK_SHARING_MODE_EXCLUSIVE;
        vkCheck(vkCreateBuffer(device,&info,nullptr,&buffer.handle),"vkCreateBuffer");
        VkMemoryRequirements req{};
        vkGetBufferMemoryRequirements(device,buffer.handle,&req);
        buffer.memory=allocate(req,VK_MEMORY_PROPERTY_HOST_VISIBLE_BIT|VK_MEMORY_PROPERTY_HOST_COHERENT_BIT);
        vkCheck(vkBindBufferMemory(device,buffer.handle,buffer.memory,0),"vkBindBufferMemory");
    }
    void setup() {
        VkFormatProperties format{};
        vkGetPhysicalDeviceFormatProperties(physical,VK_FORMAT_R8G8B8A8_UNORM,&format);
        const VkFormatFeatureFlags required=VK_FORMAT_FEATURE_COLOR_ATTACHMENT_BIT|
            VK_FORMAT_FEATURE_COLOR_ATTACHMENT_BLEND_BIT|VK_FORMAT_FEATURE_TRANSFER_SRC_BIT;
        require((format.optimalTilingFeatures&required)==required,"Unsupported RGBA8 target");
        VkImageCreateInfo info{};
        info.sType=VK_STRUCTURE_TYPE_IMAGE_CREATE_INFO;
        info.imageType=VK_IMAGE_TYPE_2D; info.format=VK_FORMAT_R8G8B8A8_UNORM;
        info.extent={WIDTH,HEIGHT,1}; info.mipLevels=1; info.arrayLayers=1;
        info.samples=VK_SAMPLE_COUNT_1_BIT; info.tiling=VK_IMAGE_TILING_OPTIMAL;
        info.usage=VK_IMAGE_USAGE_COLOR_ATTACHMENT_BIT|VK_IMAGE_USAGE_TRANSFER_SRC_BIT;
        info.sharingMode=VK_SHARING_MODE_EXCLUSIVE; info.initialLayout=VK_IMAGE_LAYOUT_UNDEFINED;
        vkCheck(vkCreateImage(device,&info,nullptr,&image),"vkCreateImage");
        VkMemoryRequirements req{};
        vkGetImageMemoryRequirements(device,image,&req);
        imageMemory=allocate(req,0);
        vkCheck(vkBindImageMemory(device,image,imageMemory,0),"vkBindImageMemory");
        VkImageViewCreateInfo vi{};
        vi.sType=VK_STRUCTURE_TYPE_IMAGE_VIEW_CREATE_INFO; vi.image=image;
        vi.viewType=VK_IMAGE_VIEW_TYPE_2D; vi.format=info.format;
        vi.subresourceRange={VK_IMAGE_ASPECT_COLOR_BIT,0,1,0,1};
        vkCheck(vkCreateImageView(device,&vi,nullptr,&view),"vkCreateImageView");
        VkAttachmentDescription color{};
        color.format=info.format; color.samples=VK_SAMPLE_COUNT_1_BIT;
        color.loadOp=VK_ATTACHMENT_LOAD_OP_CLEAR; color.storeOp=VK_ATTACHMENT_STORE_OP_STORE;
        color.stencilLoadOp=VK_ATTACHMENT_LOAD_OP_DONT_CARE; color.stencilStoreOp=VK_ATTACHMENT_STORE_OP_DONT_CARE;
        color.initialLayout=VK_IMAGE_LAYOUT_UNDEFINED; color.finalLayout=VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL;
        VkAttachmentReference ref{0,VK_IMAGE_LAYOUT_COLOR_ATTACHMENT_OPTIMAL};
        VkSubpassDescription sub{};
        sub.pipelineBindPoint=VK_PIPELINE_BIND_POINT_GRAPHICS; sub.colorAttachmentCount=1; sub.pColorAttachments=&ref;
        std::array<VkSubpassDependency,2> deps{};
        deps[0].srcSubpass=VK_SUBPASS_EXTERNAL; deps[0].dstSubpass=0;
        deps[0].srcStageMask=VK_PIPELINE_STAGE_TOP_OF_PIPE_BIT;
        deps[0].dstStageMask=VK_PIPELINE_STAGE_COLOR_ATTACHMENT_OUTPUT_BIT;
        deps[0].dstAccessMask=VK_ACCESS_COLOR_ATTACHMENT_WRITE_BIT;
        deps[1].srcSubpass=0; deps[1].dstSubpass=VK_SUBPASS_EXTERNAL;
        deps[1].srcStageMask=VK_PIPELINE_STAGE_COLOR_ATTACHMENT_OUTPUT_BIT;
        deps[1].dstStageMask=VK_PIPELINE_STAGE_TRANSFER_BIT;
        deps[1].srcAccessMask=VK_ACCESS_COLOR_ATTACHMENT_WRITE_BIT; deps[1].dstAccessMask=VK_ACCESS_TRANSFER_READ_BIT;
        VkRenderPassCreateInfo pi{};
        pi.sType=VK_STRUCTURE_TYPE_RENDER_PASS_CREATE_INFO; pi.attachmentCount=1; pi.pAttachments=&color;
        pi.subpassCount=1; pi.pSubpasses=&sub; pi.dependencyCount=2; pi.pDependencies=deps.data();
        vkCheck(vkCreateRenderPass(device,&pi,nullptr,&pass),"vkCreateRenderPass");
        VkFramebufferCreateInfo fi{};
        fi.sType=VK_STRUCTURE_TYPE_FRAMEBUFFER_CREATE_INFO; fi.renderPass=pass;
        fi.attachmentCount=1; fi.pAttachments=&view; fi.width=WIDTH; fi.height=HEIGHT; fi.layers=1;
        vkCheck(vkCreateFramebuffer(device,&fi,nullptr,&framebuffer),"vkCreateFramebuffer");
        const float positions[]={-1,-1,3,-1,-1,3};
        makeBuffer(vertex,sizeof(positions),VK_BUFFER_USAGE_VERTEX_BUFFER_BIT);
        makeBuffer(readback,BYTES,VK_BUFFER_USAGE_TRANSFER_DST_BIT);
        void* mapped=nullptr;
        vkCheck(vkMapMemory(device,vertex.memory,0,sizeof(positions),0,&mapped),"vkMapMemory vertex");
        std::memcpy(mapped,positions,sizeof(positions));
        vkUnmapMemory(device,vertex.memory);
    }
    void setupDescriptors() {
        const std::array<float,4> tint{1,1,1,0.5F};
        const std::array<uint8_t,4> texel{0,255,0,255};
        makeBuffer(uniform,sizeof(tint),VK_BUFFER_USAGE_UNIFORM_BUFFER_BIT);
        makeBuffer(upload,sizeof(texel),VK_BUFFER_USAGE_TRANSFER_SRC_BIT);
        void* mapped=nullptr;
        vkCheck(vkMapMemory(device,uniform.memory,0,sizeof(tint),0,&mapped),"vkMapMemory uniform");
        std::memcpy(mapped,tint.data(),sizeof(tint));vkUnmapMemory(device,uniform.memory);
        vkCheck(vkMapMemory(device,upload.memory,0,sizeof(texel),0,&mapped),"vkMapMemory upload");
        std::memcpy(mapped,texel.data(),sizeof(texel));vkUnmapMemory(device,upload.memory);
        VkFormatProperties format{};
        vkGetPhysicalDeviceFormatProperties(physical,VK_FORMAT_R8G8B8A8_UNORM,&format);
        const VkFormatFeatureFlags required=VK_FORMAT_FEATURE_SAMPLED_IMAGE_BIT|VK_FORMAT_FEATURE_TRANSFER_DST_BIT;
        require((format.optimalTilingFeatures&required)==required,"Unsupported sampled RGBA8 format");
        VkImageCreateInfo imageInfo{};
        imageInfo.sType=VK_STRUCTURE_TYPE_IMAGE_CREATE_INFO;imageInfo.imageType=VK_IMAGE_TYPE_2D;
        imageInfo.format=VK_FORMAT_R8G8B8A8_UNORM;imageInfo.extent={1,1,1};imageInfo.mipLevels=1;imageInfo.arrayLayers=1;
        imageInfo.samples=VK_SAMPLE_COUNT_1_BIT;imageInfo.tiling=VK_IMAGE_TILING_OPTIMAL;
        imageInfo.usage=VK_IMAGE_USAGE_TRANSFER_DST_BIT|VK_IMAGE_USAGE_SAMPLED_BIT;
        imageInfo.sharingMode=VK_SHARING_MODE_EXCLUSIVE;imageInfo.initialLayout=VK_IMAGE_LAYOUT_UNDEFINED;
        vkCheck(vkCreateImage(device,&imageInfo,nullptr,&texture),"vkCreateImage sampled");
        VkMemoryRequirements req{};vkGetImageMemoryRequirements(device,texture,&req);
        textureMemory=allocate(req,0);vkCheck(vkBindImageMemory(device,texture,textureMemory,0),"vkBindImageMemory sampled");
        VkImageViewCreateInfo vi{};vi.sType=VK_STRUCTURE_TYPE_IMAGE_VIEW_CREATE_INFO;vi.image=texture;
        vi.viewType=VK_IMAGE_VIEW_TYPE_2D;vi.format=imageInfo.format;vi.subresourceRange={VK_IMAGE_ASPECT_COLOR_BIT,0,1,0,1};
        vkCheck(vkCreateImageView(device,&vi,nullptr,&textureView),"vkCreateImageView sampled");
        VkSamplerCreateInfo si{};si.sType=VK_STRUCTURE_TYPE_SAMPLER_CREATE_INFO;
        si.magFilter=si.minFilter=VK_FILTER_NEAREST;si.mipmapMode=VK_SAMPLER_MIPMAP_MODE_NEAREST;
        si.addressModeU=si.addressModeV=si.addressModeW=VK_SAMPLER_ADDRESS_MODE_CLAMP_TO_EDGE;
        si.maxAnisotropy=1;si.maxLod=0;
        vkCheck(vkCreateSampler(device,&si,nullptr,&sampler),"vkCreateSampler");
        const std::array<VkDescriptorPoolSize,2> sizes{{{VK_DESCRIPTOR_TYPE_UNIFORM_BUFFER,1},{VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER,1}}};
        VkDescriptorPoolCreateInfo pool{};pool.sType=VK_STRUCTURE_TYPE_DESCRIPTOR_POOL_CREATE_INFO;
        pool.maxSets=1;pool.poolSizeCount=static_cast<uint32_t>(sizes.size());pool.pPoolSizes=sizes.data();
        vkCheck(vkCreateDescriptorPool(device,&pool,nullptr,&descriptorPool),"vkCreateDescriptorPool");
        const auto layout=pipeline->setLayout();
        require(layout!=VK_NULL_HANDLE,"Missing graphics descriptor layout");
        VkDescriptorSetAllocateInfo alloc{};alloc.sType=VK_STRUCTURE_TYPE_DESCRIPTOR_SET_ALLOCATE_INFO;
        alloc.descriptorPool=descriptorPool;alloc.descriptorSetCount=1;alloc.pSetLayouts=&layout;
        vkCheck(vkAllocateDescriptorSets(device,&alloc,&descriptorSet),"vkAllocateDescriptorSets");
        const VkDescriptorBufferInfo bufferInfo{uniform.handle,0,sizeof(tint)};
        const VkDescriptorImageInfo textureInfo{sampler,textureView,VK_IMAGE_LAYOUT_SHADER_READ_ONLY_OPTIMAL};
        std::array<VkWriteDescriptorSet,2> writes{};
        writes[0].sType=writes[1].sType=VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET;
        writes[0].dstSet=writes[1].dstSet=descriptorSet;
        writes[0].descriptorCount=writes[1].descriptorCount=1;
        writes[0].dstBinding=0;writes[0].descriptorType=VK_DESCRIPTOR_TYPE_UNIFORM_BUFFER;writes[0].pBufferInfo=&bufferInfo;
        writes[1].dstBinding=1;writes[1].descriptorType=VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER;writes[1].pImageInfo=&textureInfo;
        vkUpdateDescriptorSets(device,static_cast<uint32_t>(writes.size()),writes.data(),0,nullptr);
    }
    void uploadTexture(VkCommandBuffer cmd) {
        VkImageMemoryBarrier barrier{};barrier.sType=VK_STRUCTURE_TYPE_IMAGE_MEMORY_BARRIER;
        barrier.srcQueueFamilyIndex=barrier.dstQueueFamilyIndex=VK_QUEUE_FAMILY_IGNORED;
        barrier.image=texture;barrier.subresourceRange={VK_IMAGE_ASPECT_COLOR_BIT,0,1,0,1};
        barrier.oldLayout=VK_IMAGE_LAYOUT_UNDEFINED;barrier.newLayout=VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL;
        barrier.dstAccessMask=VK_ACCESS_TRANSFER_WRITE_BIT;
        vkCmdPipelineBarrier(cmd,VK_PIPELINE_STAGE_TOP_OF_PIPE_BIT,VK_PIPELINE_STAGE_TRANSFER_BIT,0,0,nullptr,0,nullptr,1,&barrier);
        VkBufferImageCopy copy{};copy.imageSubresource={VK_IMAGE_ASPECT_COLOR_BIT,0,0,1};copy.imageExtent={1,1,1};
        vkCmdCopyBufferToImage(cmd,upload.handle,texture,VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL,1,&copy);
        barrier.oldLayout=VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL;barrier.newLayout=VK_IMAGE_LAYOUT_SHADER_READ_ONLY_OPTIMAL;
        barrier.srcAccessMask=VK_ACCESS_TRANSFER_WRITE_BIT;barrier.dstAccessMask=VK_ACCESS_SHADER_READ_BIT;
        vkCmdPipelineBarrier(cmd,VK_PIPELINE_STAGE_TRANSFER_BIT,VK_PIPELINE_STAGE_FRAGMENT_SHADER_BIT,0,0,nullptr,0,nullptr,1,&barrier);
    }
    void draw(bool blend) {
        VkCommandPoolCreateInfo ci{};
        ci.sType=VK_STRUCTURE_TYPE_COMMAND_POOL_CREATE_INFO; ci.queueFamilyIndex=family;
        vkCheck(vkCreateCommandPool(device,&ci,nullptr,&commands),"vkCreateCommandPool");
        VkCommandBufferAllocateInfo ai{};
        ai.sType=VK_STRUCTURE_TYPE_COMMAND_BUFFER_ALLOCATE_INFO; ai.commandPool=commands;
        ai.level=VK_COMMAND_BUFFER_LEVEL_PRIMARY; ai.commandBufferCount=1;
        VkCommandBuffer cmd=VK_NULL_HANDLE;
        vkCheck(vkAllocateCommandBuffers(device,&ai,&cmd),"vkAllocateCommandBuffers");
        VkCommandBufferBeginInfo begin{};
        begin.sType=VK_STRUCTURE_TYPE_COMMAND_BUFFER_BEGIN_INFO; begin.flags=VK_COMMAND_BUFFER_USAGE_ONE_TIME_SUBMIT_BIT;
        vkCheck(vkBeginCommandBuffer(cmd,&begin),"vkBeginCommandBuffer");
        if(descriptorSet!=VK_NULL_HANDLE)uploadTexture(cmd);
        VkClearValue clear{}; clear.color.float32[0]=1; clear.color.float32[3]=1;
        VkRenderPassBeginInfo rp{};
        rp.sType=VK_STRUCTURE_TYPE_RENDER_PASS_BEGIN_INFO; rp.renderPass=pass; rp.framebuffer=framebuffer;
        rp.renderArea={{0,0},{WIDTH,HEIGHT}}; rp.clearValueCount=1; rp.pClearValues=&clear;
        vkCmdBeginRenderPass(cmd,&rp,VK_SUBPASS_CONTENTS_INLINE);
        const VkViewport viewport{0,0,float(WIDTH),float(HEIGHT),0,1};
        const VkRect2D scissor{{0,0},{WIDTH,HEIGHT}};
        vkCmdSetViewport(cmd,0,1,&viewport); vkCmdSetScissor(cmd,0,1,&scissor);
        vkCmdBindPipeline(cmd,VK_PIPELINE_BIND_POINT_GRAPHICS,pipeline->pipeline());
        if(descriptorSet!=VK_NULL_HANDLE)vkCmdBindDescriptorSets(cmd,VK_PIPELINE_BIND_POINT_GRAPHICS,pipeline->layout(),0,1,&descriptorSet,0,nullptr);
        const VkDeviceSize offset=0;
        vkCmdBindVertexBuffers(cmd,0,1,&vertex.handle,&offset);
        vkCmdDraw(cmd,3,1,0,0); vkCmdEndRenderPass(cmd);
        VkBufferImageCopy copy{};
        copy.imageSubresource={VK_IMAGE_ASPECT_COLOR_BIT,0,0,1}; copy.imageExtent={WIDTH,HEIGHT,1};
        vkCmdCopyImageToBuffer(cmd,image,VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL,readback.handle,1,&copy);
        VkMemoryBarrier barrier{};
        barrier.sType=VK_STRUCTURE_TYPE_MEMORY_BARRIER;
        barrier.srcAccessMask=VK_ACCESS_TRANSFER_WRITE_BIT; barrier.dstAccessMask=VK_ACCESS_HOST_READ_BIT;
        vkCmdPipelineBarrier(cmd,VK_PIPELINE_STAGE_TRANSFER_BIT,VK_PIPELINE_STAGE_HOST_BIT,0,1,&barrier,0,nullptr,0,nullptr);
        vkCheck(vkEndCommandBuffer(cmd),"vkEndCommandBuffer");
        VkFenceCreateInfo fenceInfo{}; fenceInfo.sType=VK_STRUCTURE_TYPE_FENCE_CREATE_INFO;
        vkCheck(vkCreateFence(device,&fenceInfo,nullptr,&fence),"vkCreateFence");
        VkSubmitInfo submit{}; submit.sType=VK_STRUCTURE_TYPE_SUBMIT_INFO;
        submit.commandBufferCount=1; submit.pCommandBuffers=&cmd;
        vkCheck(vkQueueSubmit(queue,1,&submit,fence),"vkQueueSubmit");
        vkCheck(vkWaitForFences(device,1,&fence,VK_TRUE,10000000000ULL),"vkWaitForFences");
        void* mapped=nullptr;
        vkCheck(vkMapMemory(device,readback.memory,0,BYTES,0,&mapped),"vkMapMemory readback");
        std::array<uint8_t,static_cast<size_t>(BYTES)> pixels{};
        std::memcpy(pixels.data(),mapped,pixels.size()); vkUnmapMemory(device,readback.memory);
        const std::array<int,4> expected=blend?std::array<int,4>{128,128,0,255}:std::array<int,4>{0,255,0,128};
        for(size_t i=0;i<pixels.size();++i)
            require(std::abs(int(pixels[i])-expected[i%4])<=1,"Graphics pixel readback mismatch");
    }
};
} // namespace

int main(int argc,char** argv) {
    try {
        require(argc==4,"Usage: graphics-probe <vertex.spv> <fragment.spv> <opaque|alpha|textured>");
        const std::string mode=argv[3]; require(mode=="opaque"||mode=="alpha"||mode=="textured","Invalid blend mode");
        const auto vs=readSpirv(argv[1]),fs=readSpirv(argv[2]);
        Probe probe; probe.init(); probe.setup();
        GraphicsSpec spec{8,0,VK_CULL_MODE_NONE,VK_FRONT_FACE_COUNTER_CLOCKWISE,15,mode=="alpha"};
        if(mode=="textured")spec.bindings={{0,VK_DESCRIPTOR_TYPE_UNIFORM_BUFFER,VK_SHADER_STAGE_FRAGMENT_BIT,16},
            {1,VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER,VK_SHADER_STAGE_FRAGMENT_BIT,0}};
        probe.pipeline=std::make_unique<GraphicsPipeline>(probe.device,probe.properties.limits,probe.pass,spec,vs,fs);
        if(mode=="textured")probe.setupDescriptors();
        probe.draw(mode=="alpha");
        std::cout<<"{\"status\":\"vulkan-graphics-readback-verified\",\"pixels\":16,\"blend\":\""<<mode<<"\"}\n";
        return 0;
    }catch(const std::exception& error){std::cerr<<error.what()<<'\n';return 1;}
}
