// Linux CI acceptance executable: execute the actual host-compiled fixture.
// This is not a JSB binding, native game device, or production renderer.
#include "compute-pipeline.h"
#include <algorithm>
#include <fstream>
#include <iostream>
#include <memory>
#include <stdexcept>
#include <string>

using cocos::shader_delivery::ComputePipeline;
using cocos::shader_delivery::ComputeSpec;
namespace {
constexpr uint32_t COUNT = 32;
constexpr VkDeviceSize BYTES = COUNT * sizeof(uint32_t);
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

struct Probe {
    VkInstance instance{VK_NULL_HANDLE};
    VkDevice device{VK_NULL_HANDLE};
    VkPhysicalDevice physical{VK_NULL_HANDLE};
    VkQueue queue{VK_NULL_HANDLE};
    VkPhysicalDeviceProperties properties{};
    uint32_t family{0};
    VkBuffer buffer{VK_NULL_HANDLE};
    VkDeviceMemory memory{VK_NULL_HANDLE};
    void* mapped{nullptr};
    VkDescriptorPool descriptors{VK_NULL_HANDLE};
    VkCommandPool commands{VK_NULL_HANDLE};
    VkFence fence{VK_NULL_HANDLE};
    std::unique_ptr<ComputePipeline> pipeline;
    Probe() = default;
    Probe(const Probe&) = delete;
    Probe& operator=(const Probe&) = delete;
    ~Probe() {
        if (device != VK_NULL_HANDLE) {
            // This isolated probe owns the whole device. Production retirement
            // must not wait the entire device idle for each resource.
            vkDeviceWaitIdle(device);
            if (fence != VK_NULL_HANDLE) vkDestroyFence(device, fence, nullptr);
            if (commands != VK_NULL_HANDLE) vkDestroyCommandPool(device, commands, nullptr);
            if (descriptors != VK_NULL_HANDLE) vkDestroyDescriptorPool(device, descriptors, nullptr);
            pipeline.reset();
            if (mapped) vkUnmapMemory(device, memory);
            if (buffer != VK_NULL_HANDLE) vkDestroyBuffer(device, buffer, nullptr);
            if (memory != VK_NULL_HANDLE) vkFreeMemory(device, memory, nullptr);
            vkDestroyDevice(device, nullptr);
        }
        if (instance != VK_NULL_HANDLE) vkDestroyInstance(instance, nullptr);
    }
    void init() {
        VkApplicationInfo app{};
        app.sType = VK_STRUCTURE_TYPE_APPLICATION_INFO;
        app.pApplicationName = "Cocos shader delivery compute probe";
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
                if (queues[i].queueCount && (queues[i].queueFlags & VK_QUEUE_COMPUTE_BIT)) {
                    physical = candidate; properties = props; family = i; break;
                }
            }
            if (physical != VK_NULL_HANDLE) break;
        }
        require(physical != VK_NULL_HANDLE, "No Vulkan 1.1 compute queue");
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
    void allocateBuffer() {
        VkBufferCreateInfo info{};
        info.sType = VK_STRUCTURE_TYPE_BUFFER_CREATE_INFO;
        info.size = BYTES;
        info.usage = VK_BUFFER_USAGE_STORAGE_BUFFER_BIT;
        info.sharingMode = VK_SHARING_MODE_EXCLUSIVE;
        vkCheck(vkCreateBuffer(device, &info, nullptr, &buffer), "vkCreateBuffer");
        VkMemoryRequirements requirements{};
        vkGetBufferMemoryRequirements(device, buffer, &requirements);
        VkPhysicalDeviceMemoryProperties memoryProps{};
        vkGetPhysicalDeviceMemoryProperties(physical, &memoryProps);
        const VkMemoryPropertyFlags flags = VK_MEMORY_PROPERTY_HOST_VISIBLE_BIT | VK_MEMORY_PROPERTY_HOST_COHERENT_BIT;
        uint32_t index = memoryProps.memoryTypeCount;
        for (uint32_t i = 0; i < memoryProps.memoryTypeCount; ++i) {
            if ((requirements.memoryTypeBits & (1U << i)) &&
                (memoryProps.memoryTypes[i].propertyFlags & flags) == flags) { index = i; break; }
        }
        require(index < memoryProps.memoryTypeCount, "No coherent host-visible storage memory");
        VkMemoryAllocateInfo alloc{};
        alloc.sType = VK_STRUCTURE_TYPE_MEMORY_ALLOCATE_INFO;
        alloc.allocationSize = requirements.size;
        alloc.memoryTypeIndex = index;
        vkCheck(vkAllocateMemory(device, &alloc, nullptr, &memory), "vkAllocateMemory");
        vkCheck(vkBindBufferMemory(device, buffer, memory, 0), "vkBindBufferMemory");
        vkCheck(vkMapMemory(device, memory, 0, BYTES, 0, &mapped), "vkMapMemory");
        std::fill_n(static_cast<uint32_t*>(mapped), COUNT, 0xFFFFFFFFU);
    }
    VkDescriptorSet createSet() {
        VkDescriptorPoolSize size{VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, 1};
        VkDescriptorPoolCreateInfo pool{};
        pool.sType = VK_STRUCTURE_TYPE_DESCRIPTOR_POOL_CREATE_INFO;
        pool.maxSets = 1;
        pool.poolSizeCount = 1;
        pool.pPoolSizes = &size;
        vkCheck(vkCreateDescriptorPool(device, &pool, nullptr, &descriptors), "vkCreateDescriptorPool");
        const auto layout = pipeline->setLayout();
        VkDescriptorSetAllocateInfo alloc{};
        alloc.sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_ALLOCATE_INFO;
        alloc.descriptorPool = descriptors;
        alloc.descriptorSetCount = 1;
        alloc.pSetLayouts = &layout;
        VkDescriptorSet set = VK_NULL_HANDLE;
        vkCheck(vkAllocateDescriptorSets(device, &alloc, &set), "vkAllocateDescriptorSets");
        VkDescriptorBufferInfo bufferInfo{buffer, 0, BYTES};
        VkWriteDescriptorSet write{};
        write.sType = VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET;
        write.dstSet = set;
        write.dstBinding = 1;
        write.descriptorCount = 1;
        write.descriptorType = VK_DESCRIPTOR_TYPE_STORAGE_BUFFER;
        write.pBufferInfo = &bufferInfo;
        vkUpdateDescriptorSets(device, 1, &write, 0, nullptr);
        return set;
    }
    void dispatch(VkDescriptorSet set) {
        VkCommandPoolCreateInfo pool{};
        pool.sType = VK_STRUCTURE_TYPE_COMMAND_POOL_CREATE_INFO;
        pool.queueFamilyIndex = family;
        vkCheck(vkCreateCommandPool(device, &pool, nullptr, &commands), "vkCreateCommandPool");
        VkCommandBufferAllocateInfo alloc{};
        alloc.sType = VK_STRUCTURE_TYPE_COMMAND_BUFFER_ALLOCATE_INFO;
        alloc.commandPool = commands;
        alloc.level = VK_COMMAND_BUFFER_LEVEL_PRIMARY;
        alloc.commandBufferCount = 1;
        VkCommandBuffer command = VK_NULL_HANDLE;
        vkCheck(vkAllocateCommandBuffers(device, &alloc, &command), "vkAllocateCommandBuffers");
        VkCommandBufferBeginInfo begin{};
        begin.sType = VK_STRUCTURE_TYPE_COMMAND_BUFFER_BEGIN_INFO;
        begin.flags = VK_COMMAND_BUFFER_USAGE_ONE_TIME_SUBMIT_BIT;
        vkCheck(vkBeginCommandBuffer(command, &begin), "vkBeginCommandBuffer");
        vkCmdBindPipeline(command, VK_PIPELINE_BIND_POINT_COMPUTE, pipeline->pipeline());
        vkCmdBindDescriptorSets(command, VK_PIPELINE_BIND_POINT_COMPUTE, pipeline->layout(), 0, 1, &set, 0, nullptr);
        vkCmdDispatch(command, 1, 1, 1);
        VkMemoryBarrier barrier{};
        barrier.sType = VK_STRUCTURE_TYPE_MEMORY_BARRIER;
        barrier.srcAccessMask = VK_ACCESS_SHADER_WRITE_BIT;
        barrier.dstAccessMask = VK_ACCESS_HOST_READ_BIT;
        vkCmdPipelineBarrier(command, VK_PIPELINE_STAGE_COMPUTE_SHADER_BIT, VK_PIPELINE_STAGE_HOST_BIT,
                             0, 1, &barrier, 0, nullptr, 0, nullptr);
        vkCheck(vkEndCommandBuffer(command), "vkEndCommandBuffer");
        VkFenceCreateInfo fenceInfo{};
        fenceInfo.sType = VK_STRUCTURE_TYPE_FENCE_CREATE_INFO;
        vkCheck(vkCreateFence(device, &fenceInfo, nullptr, &fence), "vkCreateFence");
        VkSubmitInfo submit{};
        submit.sType = VK_STRUCTURE_TYPE_SUBMIT_INFO;
        submit.commandBufferCount = 1;
        submit.pCommandBuffers = &command;
        vkCheck(vkQueueSubmit(queue, 1, &submit, fence), "vkQueueSubmit");
        vkCheck(vkWaitForFences(device, 1, &fence, VK_TRUE, 10000000000ULL), "vkWaitForFences");
        const auto* values = static_cast<const uint32_t*>(mapped);
        for (uint32_t i = 0; i < COUNT; ++i) require(values[i] == i, "Compute readback mismatch");
    }
};
} // namespace

int main(int argc, char** argv) {
    try {
        require(argc == 2, "Usage: compute-probe <fixture.spv>");
        const auto words = readSpirv(argv[1]);
        Probe probe;
        probe.init();
        probe.pipeline = std::make_unique<ComputePipeline>(probe.device, probe.properties.limits,
                                                           ComputeSpec{1, uint32_t(BYTES), {8,4,1}}, words);
        probe.allocateBuffer();
        probe.dispatch(probe.createSet());
        std::cout << "{\"status\":\"vulkan-compute-readback-verified\",\"values\":32}\n";
        return 0;
    } catch (const std::exception& error) {
        std::cerr << error.what() << '\n';
        return 1;
    }
}
