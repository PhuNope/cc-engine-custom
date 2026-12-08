// Test-only Node-API host for the real C ABI. Not part of game builds.
#include "box2d-bridge.h"
#include <node_api.h>
#include <cmath>
#include <limits>
#include <memory>
#include <stdexcept>
#include <vector>

namespace {
constexpr uint32_t max_batch = 65536;
constexpr napi_type_tag context_tag{0xa143992b3d7521c1ULL, 0x8e04c1303ef7d621ULL};

struct Context {
    ccb2_world* world = nullptr;
    ~Context() { ccb2_destroy_world(&world); }
};

void require(bool ok, const char* message) {
    if (!ok) throw std::runtime_error(message);
}
void checked(napi_status status) {
    require(status == napi_ok, "Node-API call failed");
}
napi_value number(napi_env env, double value) {
    napi_value result;
    checked(napi_create_double(env, value, &result));
    return result;
}
double read_number(napi_env env, napi_value value) {
    double result;
    checked(napi_get_value_double(env, value, &result));
    require(std::isfinite(result), "Expected finite number");
    return result;
}
uint32_t read_uint(napi_env env, napi_value value) {
    const double n = read_number(env, value);
    require(n >= 0 && n <= 4294967295.0 && std::floor(n) == n, "Expected uint32");
    return static_cast<uint32_t>(n);
}
float read_float(napi_env env, napi_value value) {
    const double n = read_number(env, value);
    require(std::abs(n) <= std::numeric_limits<float>::max(), "Expected float32");
    return static_cast<float>(n);
}
napi_value array(napi_env env, size_t count) {
    napi_value result;
    checked(napi_create_array_with_length(env, count, &result));
    return result;
}
void put(napi_env env, napi_value target, uint32_t index, napi_value value) {
    checked(napi_set_element(env, target, index, value));
}
void put_number(napi_env env, napi_value target, uint32_t index, double value) {
    put(env, target, index, number(env, value));
}
napi_value result(napi_env env, ccb2_status status, napi_value value = nullptr) {
    auto out = array(env, value ? 2 : 1);
    put_number(env, out, 0, status);
    if (value) put(env, out, 1, value);
    return out;
}
ccb2_handle decode_handle(const uint32_t* words) {
    return {(static_cast<uint64_t>(words[0]) << 32) | words[1], words[2], words[3]};
}
napi_value handle_result(napi_env env, ccb2_status status, ccb2_handle handle) {
    if (status != CCB2_OK) return result(env, status);
    auto words = array(env, 4);
    put_number(env, words, 0, static_cast<uint32_t>(handle.world >> 32));
    put_number(env, words, 1, static_cast<uint32_t>(handle.world));
    put_number(env, words, 2, handle.slot);
    put_number(env, words, 3, handle.generation);
    return result(env, status, words);
}
void finalize_context(napi_env, void* data, void*) {
    delete static_cast<Context*>(data);
}
Context* context(napi_env env, napi_value value) {
    bool tagged = false;
    checked(napi_check_object_type_tag(env, value, &context_tag, &tagged));
    require(tagged, "Invalid Box2D host context");
    void* data = nullptr;
    checked(napi_unwrap(env, value, &data));
    require(data != nullptr, "Invalid Box2D host context");
    return static_cast<Context*>(data);
}

// Wire operations are private to the test host. Numeric parameters only;
// handles are four exact uint32 words and read batches use Uint32Array.
enum Op : uint32_t {
    abi, create_world, destroy_world, step, create_body, create_circle,
    create_box, destroy_body, destroy_shape, set_velocity, read_bodies, set_gravity, set_allow_sleep, set_transform, set_body_property, read_body_properties, apply_body_action, query_body_vector, set_body_type, create_configured_shape, read_shape_material, set_shape_filter, read_shape_filter, create_sensor_shape, enable_step_events, read_step_events, read_step_manifolds, query_shapes, create_distance_joint, destroy_joint, set_distance_joint_length, read_distance_joint, create_rope_joint, create_spring_joint, set_spring_tuning, read_spring_tuning, create_revolute_joint, set_revolute_settings, read_revolute_state, create_prismatic_joint, set_prismatic_settings, read_prismatic_state, create_weld_joint, set_weld_tuning, read_weld_tuning, create_wheel_joint, set_wheel_settings, read_wheel_state, create_mouse_joint, set_mouse_settings, read_mouse_state, create_relative_joint, set_relative_settings, read_relative_state
};

napi_value dispatch(napi_env env, napi_callback_info info) {
    try {
        napi_value args[25]{};
        size_t argc = 25;
        checked(napi_get_cb_info(env, info, &argc, args, nullptr, nullptr));
        require(argc >= 1, "Missing Box2D host operation");
        const uint32_t op = read_uint(env, args[0]);
        const auto arity = [&](size_t expected) { require(argc == expected, "Invalid Box2D host arity"); };
        const auto u = [&](size_t i) { return read_uint(env, args[i]); };
        const auto f = [&](size_t i) { return read_float(env, args[i]); };
        const auto h = [&](size_t i) {
            uint32_t words[] = {u(i), u(i + 1), u(i + 2), u(i + 3)};
            return decode_handle(words);
        };

        if (op == abi) {
            arity(1);
            return number(env, ccb2_abi_version());
        }
        if (op == create_world) {
            arity(4);
            auto owned = std::make_unique<Context>();
            const auto status = ccb2_create_world({f(1), f(2)}, u(3), &owned->world);
            if (status != CCB2_OK) return result(env, status);
            napi_value object;
            checked(napi_create_object(env, &object));
            checked(napi_type_tag_object(env, object, &context_tag));
            checked(napi_wrap(env, object, owned.get(), finalize_context, nullptr, nullptr));
            owned.release();
            return result(env, status, object);
        }

        require(argc >= 2, "Missing Box2D host context");
        auto* ctx = context(env, args[1]);
        if (op == destroy_world) {
            arity(2);
            ccb2_destroy_world(&ctx->world);
            napi_value undefined;
            checked(napi_get_undefined(env, &undefined));
            return undefined;
        }
        require(ctx->world != nullptr, "Box2D host context closed");
        auto* world = ctx->world;
        ccb2_handle created{};
        switch (op) {
            case step:
                arity(4);
                return number(env, ccb2_step(world, f(2), u(3)));
            case create_body: {
                arity(6);
                const auto type = u(2);
                require(type <= 2, "Invalid Box2D body type");
                const ccb2_body_desc desc{static_cast<ccb2_body_type>(type), {f(3), f(4)}, f(5)};
                const auto status = ccb2_create_body(world, &desc, &created);
                return handle_result(env, status, created);
            }
            case create_circle: {
                arity(8);
                const auto status = ccb2_create_circle(world, h(2), f(6), f(7), &created);
                return handle_result(env, status, created);
            }
            case create_box: {
                arity(9);
                const auto status = ccb2_create_box(world, h(2), f(6), f(7), f(8), &created);
                return handle_result(env, status, created);
            }
            case destroy_body:
                arity(6);
                return number(env, ccb2_destroy_body(world, h(2)));
            case destroy_shape:
                arity(6);
                return number(env, ccb2_destroy_shape(world, h(2)));
            case set_velocity:
                arity(8);
                return number(env, ccb2_set_velocity(world, h(2), {f(6), f(7)}));
            case set_gravity:
                arity(4);
                return number(env, ccb2_set_gravity(world, {f(2), f(3)}));
            case set_allow_sleep:
                arity(3);
                return number(env, ccb2_set_allow_sleep(world, u(2)));
            case set_transform:
                arity(9);
                return number(env, ccb2_set_transform(world, h(2), {f(6), f(7)}, f(8)));
            case set_body_property:
                arity(8);
                return number(env, ccb2_set_body_property(world, h(2), u(6), f(7)));
            case read_body_properties: {
                arity(6);
                ccb2_body_properties p{};
                const auto code = ccb2_read_body_properties(world, h(2), &p);
                if (code != CCB2_OK) return result(env, code);
                const double values[] = {p.mass, p.inertia, p.angular_velocity,
                    static_cast<double>(p.enabled), static_cast<double>(p.awake), static_cast<double>(p.allow_sleep),
                    static_cast<double>(p.fixed_rotation), static_cast<double>(p.bullet),
                    p.linear_damping, p.angular_damping, p.gravity_scale};
                auto out = array(env, 11);
                for (uint32_t i = 0; i < 11; ++i) put_number(env, out, i, values[i]);
                return result(env, code, out);
            }
            case apply_body_action:
                arity(12);
                return number(env, ccb2_apply_body_action(world, h(2), u(6), {f(7), f(8)}, {f(9), f(10)}, u(11)));
            case query_body_vector: {
                arity(9);
                ccb2_vec2 value{};
                const auto code = ccb2_query_body_vector(world, h(2), u(6), {f(7), f(8)}, &value);
                if (code != CCB2_OK) return result(env, code);
                auto out = array(env, 2);
                put_number(env, out, 0, value.x);
                put_number(env, out, 1, value.y);
                return result(env, code, out);
            }
            case set_body_type:
                arity(7);
                return number(env, ccb2_set_body_type(world, h(2), u(6)));
            case create_configured_shape: {
                arity(14);
                const ccb2_shape_desc desc{u(6), {f(7), f(8)}, {f(9), f(10)}, f(11), f(12), f(13)};
                const auto code = ccb2_create_configured_shape(world, h(2), &desc, &created);
                return handle_result(env, code, created);
            }
            case read_shape_material: {
                arity(6);
                ccb2_shape_material material{};
                const auto code = ccb2_read_shape_material(world, h(2), &material);
                if (code != CCB2_OK) return result(env, code);
                auto out = array(env, 3);
                put_number(env, out, 0, material.density);
                put_number(env, out, 1, material.friction);
                put_number(env, out, 2, material.restitution);
                return result(env, code, out);
            }
            case set_shape_filter:
                arity(8);
                return number(env, ccb2_set_shape_filter(world, h(2), {u(6), u(7)}));
            case read_shape_filter: {
                arity(6);
                ccb2_shape_filter filter{};
                const auto code = ccb2_read_shape_filter(world, h(2), &filter);
                if (code != CCB2_OK) return result(env, code);
                auto out = array(env, 2);
                put_number(env, out, 0, filter.category_bits);
                put_number(env, out, 1, filter.mask_bits);
                return result(env, code, out);
            }
            case create_sensor_shape: {
                arity(14);
                const ccb2_shape_desc desc{u(6), {f(7), f(8)}, {f(9), f(10)}, f(11), f(12), f(13)};
                const auto code = ccb2_create_sensor_shape(world, h(2), &desc, &created);
                return handle_result(env, code, created);
            }
            case enable_step_events:
                arity(3);
                return number(env, ccb2_enable_step_events(world, u(2)));
            case read_step_events: {
                arity(2);
                uint32_t count = 0;
                const auto code = ccb2_step_event_count(world, &count);
                if (code != CCB2_OK) return result(env, code);
                std::vector<ccb2_step_event> events(count);
                const auto read = ccb2_read_step_events(world, events.data(), count);
                if (read != CCB2_OK) return result(env, read);
                auto out = array(env, count * 9);
                for (uint32_t i = 0; i < count; ++i) {
                    const auto& e = events[i];
                    const uint32_t words[] = {e.kind, static_cast<uint32_t>(e.a.world >> 32), static_cast<uint32_t>(e.a.world),
                        e.a.slot, e.a.generation, static_cast<uint32_t>(e.b.world >> 32), static_cast<uint32_t>(e.b.world), e.b.slot, e.b.generation};
                    for (uint32_t j = 0; j < 9; ++j) put_number(env, out, i * 9 + j, words[j]);
                }
                return result(env, read, out);
            }
            case read_step_manifolds: {
                arity(2);
                uint32_t count = 0;
                const auto code = ccb2_step_event_count(world, &count);
                if (code != CCB2_OK) return result(env, code);
                std::vector<ccb2_contact_manifold> rows(count);
                const auto read = ccb2_read_step_manifolds(world, rows.data(), count);
                if (read != CCB2_OK) return result(env, read);
                auto out = array(env, count * 9);
                for (uint32_t i = 0; i < count; ++i) {
                    const auto& m = rows[i];
                    const double values[] = {static_cast<double>(m.point_count), m.normal.x, m.normal.y,
                        m.points[0].x, m.points[0].y, m.separations[0], m.points[1].x, m.points[1].y, m.separations[1]};
                    for (uint32_t j = 0; j < 9; ++j) put_number(env, out, i * 9 + j, values[j]);
                }
                return result(env, read, out);
            }
            case query_shapes: {
                arity(9);
                const auto capacity = u(8);
                require(capacity > 0 && capacity <= CCB2_MAX_QUERY_HITS, "Invalid Box2D query capacity");
                std::vector<ccb2_query_hit> hits(capacity);
                uint32_t count = 0;
                const auto code = ccb2_query_shapes(world, u(2), {f(3), f(4)}, {f(5), f(6)}, u(7), hits.data(), capacity, &count);
                if (code != CCB2_OK) return result(env, code);
                auto out = array(env, count * 9);
                for (uint32_t i = 0; i < count; ++i) {
                    const auto& hit = hits[i];
                    const double values[] = {static_cast<double>(hit.shape.world >> 32), static_cast<double>(static_cast<uint32_t>(hit.shape.world)),
                        static_cast<double>(hit.shape.slot), static_cast<double>(hit.shape.generation),
                        hit.point.x, hit.point.y, hit.normal.x, hit.normal.y, hit.fraction};
                    for (uint32_t j = 0; j < 9; ++j) put_number(env, out, i * 9 + j, values[j]);
                }
                return result(env, code, out);
            }
            case create_distance_joint:
            case create_rope_joint: {
                arity(16);
                const ccb2_distance_joint_desc desc{{f(10), f(11)}, {f(12), f(13)}, f(14), u(15)};
                const auto code = op == create_rope_joint ? ccb2_create_rope_joint(world, h(2), h(6), &desc, &created)
                    : ccb2_create_distance_joint(world, h(2), h(6), &desc, &created);
                return handle_result(env, code, created);
            }
            case create_spring_joint: {
                arity(18);
                const ccb2_distance_joint_desc desc{{f(10), f(11)}, {f(12), f(13)}, f(14), u(15)};
                const ccb2_spring_tuning tuning{f(16), f(17)};
                const auto code = ccb2_create_spring_joint(world, h(2), h(6), &desc, &tuning, &created);
                return handle_result(env, code, created);
            }
            case set_spring_tuning: {
                arity(8);
                const ccb2_spring_tuning tuning{f(6), f(7)};
                return number(env, ccb2_set_spring_tuning(world, h(2), &tuning));
            }
            case read_spring_tuning: {
                arity(6);
                ccb2_spring_tuning tuning{};
                const auto code = ccb2_read_spring_tuning(world, h(2), &tuning);
                if (code != CCB2_OK) return result(env, code);
                auto out = array(env, 2);
                put_number(env, out, 0, tuning.frequency);
                put_number(env, out, 1, tuning.damping_ratio);
                return result(env, code, out);
            }
            case create_revolute_joint: {
                arity(21);
                const ccb2_revolute_joint_desc desc{{f(10), f(11)}, {f(12), f(13)}, u(14),
                    {u(15), f(16), f(17), u(18), f(19), f(20)}};
                const auto code = ccb2_create_revolute_joint(world, h(2), h(6), &desc, &created);
                return handle_result(env, code, created);
            }
            case set_revolute_settings: {
                arity(12);
                const ccb2_revolute_settings settings{u(6), f(7), f(8), u(9), f(10), f(11)};
                return number(env, ccb2_set_revolute_settings(world, h(2), &settings));
            }
            case read_revolute_state: {
                arity(6);
                ccb2_revolute_state state{};
                const auto code = ccb2_read_revolute_state(world, h(2), &state);
                if (code != CCB2_OK) return result(env, code);
                const auto& s = state.settings;
                const double values[] = {static_cast<double>(s.enable_limit), s.lower_angle, s.upper_angle,
                    static_cast<double>(s.enable_motor), s.motor_speed, s.max_motor_torque,
                    state.current_angle, state.current_speed, state.current_motor_torque};
                auto out = array(env, 9);
                for (uint32_t i = 0; i < 9; ++i) put_number(env, out, i, values[i]);
                return result(env, code, out);
            }
            case create_prismatic_joint: {
                arity(22);
                const ccb2_prismatic_joint_desc desc{{f(10), f(11)}, {f(12), f(13)}, f(14), u(15),
                    {u(16), f(17), f(18), u(19), f(20), f(21)}};
                const auto code = ccb2_create_prismatic_joint(world, h(2), h(6), &desc, &created);
                return handle_result(env, code, created);
            }
            case set_prismatic_settings: {
                arity(12);
                const ccb2_prismatic_settings settings{u(6), f(7), f(8), u(9), f(10), f(11)};
                return number(env, ccb2_set_prismatic_settings(world, h(2), &settings));
            }
            case read_prismatic_state: {
                arity(6);
                ccb2_prismatic_state state{};
                const auto code = ccb2_read_prismatic_state(world, h(2), &state);
                if (code != CCB2_OK) return result(env, code);
                const auto& s = state.settings;
                const double values[] = {static_cast<double>(s.enable_limit), s.lower_translation, s.upper_translation,
                    static_cast<double>(s.enable_motor), s.motor_speed, s.max_motor_force,
                    state.current_translation, state.current_speed, state.current_motor_force};
                auto out = array(env, 9);
                for (uint32_t i = 0; i < 9; ++i) put_number(env, out, i, values[i]);
                return result(env, code, out);
            }
            case create_weld_joint: {
                arity(19);
                const ccb2_weld_joint_desc desc{{f(10), f(11)}, {f(12), f(13)}, u(14),
                    {f(15), f(16), f(17), f(18)}};
                const auto code = ccb2_create_weld_joint(world, h(2), h(6), &desc, &created);
                return handle_result(env, code, created);
            }
            case set_weld_tuning: {
                arity(10);
                const ccb2_weld_tuning tuning{f(6), f(7), f(8), f(9)};
                return number(env, ccb2_set_weld_tuning(world, h(2), &tuning));
            }
            case read_weld_tuning: {
                arity(6);
                ccb2_weld_tuning tuning{};
                const auto code = ccb2_read_weld_tuning(world, h(2), &tuning);
                if (code != CCB2_OK) return result(env, code);
                auto out = array(env, 4);
                put_number(env, out, 0, tuning.linear_frequency);
                put_number(env, out, 1, tuning.linear_damping_ratio);
                put_number(env, out, 2, tuning.angular_frequency);
                put_number(env, out, 3, tuning.angular_damping_ratio);
                return result(env, code, out);
            }
            case create_wheel_joint: {
                arity(24);
                const ccb2_wheel_joint_desc desc{{f(10), f(11)}, {f(12), f(13)}, f(14), u(15),
                    {f(16), f(17), u(18), f(19), f(20), u(21), f(22), f(23)}};
                const auto code = ccb2_create_wheel_joint(world, h(2), h(6), &desc, &created);
                return handle_result(env, code, created);
            }
            case set_wheel_settings: {
                arity(14);
                const ccb2_wheel_settings settings{f(6), f(7), u(8), f(9), f(10), u(11), f(12), f(13)};
                return number(env, ccb2_set_wheel_settings(world, h(2), &settings));
            }
            case read_wheel_state: {
                arity(6);
                ccb2_wheel_state state{};
                const auto code = ccb2_read_wheel_state(world, h(2), &state);
                if (code != CCB2_OK) return result(env, code);
                const auto& s = state.settings;
                const double values[] = {s.frequency, s.damping_ratio, static_cast<double>(s.enable_limit),
                    s.lower_translation, s.upper_translation, static_cast<double>(s.enable_motor), s.motor_speed,
                    s.max_motor_torque, static_cast<double>(state.spring_enabled), state.current_angular_speed, state.current_motor_torque};
                auto out = array(env, 11);
                for (uint32_t i = 0; i < 11; ++i) put_number(env, out, i, values[i]);
                return result(env, code, out);
            }
            case create_mouse_joint: {
                arity(16);
                const ccb2_mouse_joint_desc desc{{{f(10), f(11)}, f(12), f(13), f(14)}, u(15)};
                const auto code = ccb2_create_mouse_joint(world, h(2), h(6), &desc, &created);
                return handle_result(env, code, created);
            }
            case set_mouse_settings: {
                arity(11);
                const ccb2_mouse_settings settings{{f(6), f(7)}, f(8), f(9), f(10)};
                return number(env, ccb2_set_mouse_settings(world, h(2), &settings));
            }
            case read_mouse_state: {
                arity(6);
                ccb2_mouse_state state{};
                const auto code = ccb2_read_mouse_state(world, h(2), &state);
                if (code != CCB2_OK) return result(env, code);
                const auto& s = state.settings;
                const double values[] = {s.target.x, s.target.y, s.frequency, s.damping_ratio, s.max_force,
                    state.local_grab_point.x, state.local_grab_point.y, state.current_force.x, state.current_force.y};
                auto out = array(env, 9);
                for (uint32_t i = 0; i < 9; ++i) put_number(env, out, i, values[i]);
                return result(env, code, out);
            }
            case create_relative_joint: {
                arity(17);
                const ccb2_relative_joint_desc desc{{{f(10), f(11)}, f(12), f(13), f(14), f(15)}, u(16)};
                const auto code = ccb2_create_relative_joint(world, h(2), h(6), &desc, &created);
                return handle_result(env, code, created);
            }
            case set_relative_settings: {
                arity(12);
                const ccb2_relative_settings settings{{f(6), f(7)}, f(8), f(9), f(10), f(11)};
                return number(env, ccb2_set_relative_settings(world, h(2), &settings));
            }
            case read_relative_state: {
                arity(6);
                ccb2_relative_state state{};
                const auto code = ccb2_read_relative_state(world, h(2), &state);
                if (code != CCB2_OK) return result(env, code);
                const auto& s = state.settings;
                const double values[] = {s.linear_offset.x, s.linear_offset.y, s.angular_offset, s.max_force,
                    s.max_torque, s.correction_factor, state.current_linear_offset.x, state.current_linear_offset.y,
                    state.current_angular_offset, state.current_force.x, state.current_force.y, state.current_torque};
                auto out = array(env, 12);
                for (uint32_t i = 0; i < 12; ++i) put_number(env, out, i, values[i]);
                return result(env, code, out);
            }
            case destroy_joint:
                arity(6);
                return number(env, ccb2_destroy_joint(world, h(2)));
            case set_distance_joint_length:
                arity(7);
                return number(env, ccb2_set_distance_joint_length(world, h(2), f(6)));
            case read_distance_joint: {
                arity(6);
                ccb2_distance_joint_state state{};
                const auto code = ccb2_read_distance_joint(world, h(2), &state);
                if (code != CCB2_OK) return result(env, code);
                auto out = array(env, 2);
                put_number(env, out, 0, state.rest_length);
                put_number(env, out, 1, state.current_length);
                return result(env, code, out);
            }
            case read_bodies: {
                arity(3);
                napi_typedarray_type type;
                size_t length = 0, offset = 0;
                void* data = nullptr;
                napi_value buffer;
                checked(napi_get_typedarray_info(env, args[2], &type, &length, &data, &buffer, &offset));
                require(type == napi_uint32_array && length % 4 == 0 && length / 4 <= max_batch
                    && (length == 0 || data != nullptr), "Invalid Box2D read batch");
                const auto count = static_cast<uint32_t>(length / 4);
                std::vector<ccb2_handle> handles(count);
                std::vector<ccb2_body_state> states(count);
                const auto* words = static_cast<const uint32_t*>(data);
                for (uint32_t i = 0; i < count; ++i) handles[i] = decode_handle(words + i * 4);
                const auto status = ccb2_read_bodies(world, handles.data(), count, states.data());
                if (status != CCB2_OK) return result(env, status);
                auto out = array(env, static_cast<size_t>(count) * 6);
                for (uint32_t i = 0; i < count; ++i) {
                    const auto& s = states[i];
                    const double values[] = {s.position.x, s.position.y, s.velocity.x, s.velocity.y, s.cosine, s.sine};
                    for (uint32_t j = 0; j < 6; ++j) put_number(env, out, i * 6 + j, values[j]);
                }
                return result(env, status, out);
            }
            default: throw std::runtime_error("Unknown Box2D host operation");
        }
    } catch (const std::exception& error) {
        napi_throw_error(env, nullptr, error.what());
        return nullptr;
    } catch (...) {
        napi_throw_error(env, nullptr, "Unknown native Box2D host failure");
        return nullptr;
    }
}

napi_value initialize(napi_env env, napi_value exports) {
    napi_value function;
    if (napi_create_function(env, "invoke", NAPI_AUTO_LENGTH, dispatch, nullptr, &function) != napi_ok
        || napi_set_named_property(env, exports, "invoke", function) != napi_ok) {
        napi_throw_error(env, nullptr, "Unable to initialize Box2D test host");
        return nullptr;
    }
    return exports;
}
}
NAPI_MODULE(NODE_GYP_MODULE_NAME, initialize)
