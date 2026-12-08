// Flat wasm32 wire ABI. No C struct-by-value or uint64 JS argument.
#include "box2d-bridge.h"
#include <memory>
#include <new>
#include <emscripten/emscripten.h>

namespace {
constexpr uint32_t max_batch = 65536;
static_assert(sizeof(void*) == 4, "Box2D host requires wasm32");
static_assert(sizeof(float) == 4 && sizeof(uint32_t) == 4, "Unexpected wire scalar size");

ccb2_handle decode(const uint32_t* words) {
    return {(static_cast<uint64_t>(words[0]) << 32) | words[1], words[2], words[3]};
}
void encode(ccb2_handle handle, uint32_t* words) {
    words[0] = static_cast<uint32_t>(handle.world >> 32);
    words[1] = static_cast<uint32_t>(handle.world);
    words[2] = handle.slot;
    words[3] = handle.generation;
}
}

extern "C" {
EMSCRIPTEN_KEEPALIVE uint32_t ccb2w_abi_version() { return ccb2_abi_version(); }

EMSCRIPTEN_KEEPALIVE int ccb2w_create_world(float x, float y, uint32_t capacity, ccb2_world** out) {
    return ccb2_create_world({x, y}, capacity, out);
}
EMSCRIPTEN_KEEPALIVE void ccb2w_destroy_world(ccb2_world* world) {
    ccb2_destroy_world(&world);
}
EMSCRIPTEN_KEEPALIVE int ccb2w_step(ccb2_world* world, float dt, uint32_t substeps) {
    return ccb2_step(world, dt, substeps);
}
EMSCRIPTEN_KEEPALIVE int ccb2w_create_body(ccb2_world* world, uint32_t type, float x, float y, float angle, uint32_t* out) {
    if (type > 2 || !out) return CCB2_INVALID_ARGUMENT;
    const ccb2_body_desc desc{static_cast<ccb2_body_type>(type), {x, y}, angle};
    ccb2_handle handle{};
    const auto status = ccb2_create_body(world, &desc, &handle);
    if (status == CCB2_OK) encode(handle, out);
    return status;
}
EMSCRIPTEN_KEEPALIVE int ccb2w_create_circle(ccb2_world* world, const uint32_t* body, float radius, float density, uint32_t* out) {
    if (!body || !out) return CCB2_INVALID_ARGUMENT;
    ccb2_handle handle{};
    const auto status = ccb2_create_circle(world, decode(body), radius, density, &handle);
    if (status == CCB2_OK) encode(handle, out);
    return status;
}
EMSCRIPTEN_KEEPALIVE int ccb2w_create_box(ccb2_world* world, const uint32_t* body, float x, float y, float density, uint32_t* out) {
    if (!body || !out) return CCB2_INVALID_ARGUMENT;
    ccb2_handle handle{};
    const auto status = ccb2_create_box(world, decode(body), x, y, density, &handle);
    if (status == CCB2_OK) encode(handle, out);
    return status;
}
EMSCRIPTEN_KEEPALIVE int ccb2w_destroy_body(ccb2_world* world, const uint32_t* body) {
    return body ? ccb2_destroy_body(world, decode(body)) : CCB2_INVALID_ARGUMENT;
}
EMSCRIPTEN_KEEPALIVE int ccb2w_destroy_shape(ccb2_world* world, const uint32_t* shape) {
    return shape ? ccb2_destroy_shape(world, decode(shape)) : CCB2_INVALID_ARGUMENT;
}
EMSCRIPTEN_KEEPALIVE int ccb2w_set_velocity(ccb2_world* world, const uint32_t* body, float x, float y) {
    return body ? ccb2_set_velocity(world, decode(body), {x, y}) : CCB2_INVALID_ARGUMENT;
}
EMSCRIPTEN_KEEPALIVE int ccb2w_set_gravity(ccb2_world* world, float x, float y) {
    return ccb2_set_gravity(world, {x, y});
}
EMSCRIPTEN_KEEPALIVE int ccb2w_set_allow_sleep(ccb2_world* world, uint32_t enabled) {
    return ccb2_set_allow_sleep(world, enabled);
}
EMSCRIPTEN_KEEPALIVE int ccb2w_set_transform(ccb2_world* world, const uint32_t* body, float x, float y, float angle) {
    return body ? ccb2_set_transform(world, decode(body), {x, y}, angle) : CCB2_INVALID_ARGUMENT;
}
EMSCRIPTEN_KEEPALIVE int ccb2w_set_body_property(ccb2_world* world, const uint32_t* body, uint32_t property, float value) {
    return body ? ccb2_set_body_property(world, decode(body), property, value) : CCB2_INVALID_ARGUMENT;
}
// Explicit 11 float32 words; flags are 0/1, never compiler-dependent struct layout.
EMSCRIPTEN_KEEPALIVE int ccb2w_read_body_properties(ccb2_world* world, const uint32_t* body, float* out) {
    if (!body || !out) return CCB2_INVALID_ARGUMENT;
    ccb2_body_properties p{};
    const auto code = ccb2_read_body_properties(world, decode(body), &p);
    if (code != CCB2_OK) return code;
    out[0] = p.mass; out[1] = p.inertia; out[2] = p.angular_velocity;
    out[3] = static_cast<float>(p.enabled); out[4] = static_cast<float>(p.awake);
    out[5] = static_cast<float>(p.allow_sleep); out[6] = static_cast<float>(p.fixed_rotation);
    out[7] = static_cast<float>(p.bullet); out[8] = p.linear_damping;
    out[9] = p.angular_damping; out[10] = p.gravity_scale;
    return CCB2_OK;
}
EMSCRIPTEN_KEEPALIVE int ccb2w_apply_body_action(ccb2_world* world, const uint32_t* body, uint32_t action,
    float x, float y, float px, float py, uint32_t wake) {
    return body ? ccb2_apply_body_action(world, decode(body), action, {x, y}, {px, py}, wake) : CCB2_INVALID_ARGUMENT;
}
EMSCRIPTEN_KEEPALIVE int ccb2w_query_body_vector(ccb2_world* world, const uint32_t* body, uint32_t query,
    float x, float y, float* out) {
    if (!body || !out) return CCB2_INVALID_ARGUMENT;
    ccb2_vec2 value{};
    const auto code = ccb2_query_body_vector(world, decode(body), query, {x, y}, &value);
    if (code == CCB2_OK) { out[0] = value.x; out[1] = value.y; }
    return code;
}
EMSCRIPTEN_KEEPALIVE int ccb2w_set_body_type(ccb2_world* world, const uint32_t* body, uint32_t type) {
    return body ? ccb2_set_body_type(world, decode(body), type) : CCB2_INVALID_ARGUMENT;
}
EMSCRIPTEN_KEEPALIVE int ccb2w_create_configured_shape(ccb2_world* world, const uint32_t* body, uint32_t kind,
    float hx, float hy, float cx, float cy, float density, float friction, float restitution, uint32_t* out) {
    if (!body || !out) return CCB2_INVALID_ARGUMENT;
    const ccb2_shape_desc desc{kind, {hx, hy}, {cx, cy}, density, friction, restitution};
    ccb2_handle handle{};
    const auto code = ccb2_create_configured_shape(world, decode(body), &desc, &handle);
    if (code == CCB2_OK) encode(handle, out);
    return code;
}
EMSCRIPTEN_KEEPALIVE int ccb2w_read_shape_material(ccb2_world* world, const uint32_t* shape, float* out) {
    if (!shape || !out) return CCB2_INVALID_ARGUMENT;
    ccb2_shape_material material{};
    const auto code = ccb2_read_shape_material(world, decode(shape), &material);
    if (code == CCB2_OK) {
        out[0] = material.density; out[1] = material.friction; out[2] = material.restitution;
    }
    return code;
}
EMSCRIPTEN_KEEPALIVE int ccb2w_set_shape_filter(ccb2_world* world, const uint32_t* shape, uint32_t category, uint32_t mask) {
    return shape ? ccb2_set_shape_filter(world, decode(shape), {category, mask}) : CCB2_INVALID_ARGUMENT;
}
EMSCRIPTEN_KEEPALIVE int ccb2w_read_shape_filter(ccb2_world* world, const uint32_t* shape, uint32_t* out) {
    if (!shape || !out) return CCB2_INVALID_ARGUMENT;
    ccb2_shape_filter filter{};
    const auto code = ccb2_read_shape_filter(world, decode(shape), &filter);
    if (code == CCB2_OK) { out[0] = filter.category_bits; out[1] = filter.mask_bits; }
    return code;
}
EMSCRIPTEN_KEEPALIVE int ccb2w_create_sensor_shape(ccb2_world* world, const uint32_t* body, uint32_t kind,
    float hx, float hy, float cx, float cy, float density, float friction, float restitution, uint32_t* out) {
    if (!body || !out) return CCB2_INVALID_ARGUMENT;
    const ccb2_shape_desc desc{kind, {hx, hy}, {cx, cy}, density, friction, restitution};
    ccb2_handle handle{};
    const auto code = ccb2_create_sensor_shape(world, decode(body), &desc, &handle);
    if (code == CCB2_OK) encode(handle, out);
    return code;
}
EMSCRIPTEN_KEEPALIVE int ccb2w_enable_step_events(ccb2_world* world, uint32_t capacity) {
    return ccb2_enable_step_events(world, capacity);
}
EMSCRIPTEN_KEEPALIVE int ccb2w_step_event_count(ccb2_world* world, uint32_t* out) {
    return ccb2_step_event_count(world, out);
}
EMSCRIPTEN_KEEPALIVE int ccb2w_read_step_events(ccb2_world* world, uint32_t* out, uint32_t capacity) {
    uint32_t count = 0;
    const auto code = ccb2_step_event_count(world, &count);
    if (code != CCB2_OK) return code;
    if (capacity < count || capacity > CCB2_MAX_STEP_EVENTS) return CCB2_CAPACITY;
    if (!count) return CCB2_OK;
    if (!out) return CCB2_INVALID_ARGUMENT;
    std::unique_ptr<ccb2_step_event[]> events(new (std::nothrow) ccb2_step_event[count]);
    if (!events) return CCB2_CAPACITY;
    const auto read = ccb2_read_step_events(world, events.get(), count);
    if (read != CCB2_OK) return read;
    for (uint32_t i = 0; i < count; ++i) {
        auto* row = out + i * 9;
        row[0] = events[i].kind;
        encode(events[i].a, row + 1);
        encode(events[i].b, row + 5);
    }
    return CCB2_OK;
}
// Separate fixed-width float32 rows preserve the original nine-word event ABI.
EMSCRIPTEN_KEEPALIVE int ccb2w_read_step_manifolds(ccb2_world* world, float* out, uint32_t capacity) {
    uint32_t count = 0;
    const auto code = ccb2_step_event_count(world, &count);
    if (code != CCB2_OK) return code;
    if (capacity < count || capacity > CCB2_MAX_STEP_EVENTS) return CCB2_CAPACITY;
    if (!count) return CCB2_OK;
    if (!out) return CCB2_INVALID_ARGUMENT;
    std::unique_ptr<ccb2_contact_manifold[]> rows(new (std::nothrow) ccb2_contact_manifold[count]);
    if (!rows) return CCB2_CAPACITY;
    const auto read = ccb2_read_step_manifolds(world, rows.get(), count);
    if (read != CCB2_OK) return read;
    for (uint32_t i = 0; i < count; ++i) {
        const auto& m = rows[i];
        float* row = out + i * 9;
        row[0] = static_cast<float>(m.point_count);
        row[1] = m.normal.x; row[2] = m.normal.y;
        for (uint32_t j = 0; j < 2; ++j) {
            row[3 + j * 3] = m.points[j].x;
            row[4 + j * 3] = m.points[j].y;
            row[5 + j * 3] = m.separations[j];
        }
    }
    return CCB2_OK;
}
// Integer handle words are separate from float geometry words.
EMSCRIPTEN_KEEPALIVE int ccb2w_query_shapes(ccb2_world* world, uint32_t kind, float ax, float ay, float bx, float by,
    uint32_t mask, uint32_t* identities, float* geometry, uint32_t capacity, uint32_t* count) {
    if (!identities || !geometry || !count || !capacity || capacity > CCB2_MAX_QUERY_HITS) return CCB2_INVALID_ARGUMENT;
    std::unique_ptr<ccb2_query_hit[]> hits(new (std::nothrow) ccb2_query_hit[capacity]);
    if (!hits) return CCB2_CAPACITY;
    uint32_t size = 0;
    const auto code = ccb2_query_shapes(world, kind, {ax, ay}, {bx, by}, mask, hits.get(), capacity, &size);
    if (code != CCB2_OK) return code;
    for (uint32_t i = 0; i < size; ++i) {
        const auto& hit = hits[i];
        encode(hit.shape, identities + i * 4);
        auto* row = geometry + i * 5;
        row[0] = hit.point.x; row[1] = hit.point.y;
        row[2] = hit.normal.x; row[3] = hit.normal.y; row[4] = hit.fraction;
    }
    *count = size;
    return CCB2_OK;
}
EMSCRIPTEN_KEEPALIVE int ccb2w_create_distance_joint(ccb2_world* world, const uint32_t* a, const uint32_t* b,
    float ax, float ay, float bx, float by, float length, uint32_t collide, uint32_t* out) {
    if (!a || !b || !out) return CCB2_INVALID_ARGUMENT;
    const ccb2_distance_joint_desc desc{{ax, ay}, {bx, by}, length, collide};
    ccb2_handle handle{};
    const auto code = ccb2_create_distance_joint(world, decode(a), decode(b), &desc, &handle);
    if (code == CCB2_OK) encode(handle, out);
    return code;
}
EMSCRIPTEN_KEEPALIVE int ccb2w_create_rope_joint(ccb2_world* world, const uint32_t* a, const uint32_t* b,
    float ax, float ay, float bx, float by, float length, uint32_t collide, uint32_t* out) {
    if (!a || !b || !out) return CCB2_INVALID_ARGUMENT;
    const ccb2_distance_joint_desc desc{{ax, ay}, {bx, by}, length, collide};
    ccb2_handle handle{};
    const auto code = ccb2_create_rope_joint(world, decode(a), decode(b), &desc, &handle);
    if (code == CCB2_OK) encode(handle, out);
    return code;
}
EMSCRIPTEN_KEEPALIVE int ccb2w_create_spring_joint(ccb2_world* world, const uint32_t* a, const uint32_t* b,
    float ax, float ay, float bx, float by, float length, uint32_t collide, float frequency, float damping, uint32_t* out) {
    if (!a || !b || !out) return CCB2_INVALID_ARGUMENT;
    const ccb2_distance_joint_desc desc{{ax, ay}, {bx, by}, length, collide};
    const ccb2_spring_tuning tuning{frequency, damping};
    ccb2_handle handle{};
    const auto code = ccb2_create_spring_joint(world, decode(a), decode(b), &desc, &tuning, &handle);
    if (code == CCB2_OK) encode(handle, out);
    return code;
}
EMSCRIPTEN_KEEPALIVE int ccb2w_set_spring_tuning(ccb2_world* world, const uint32_t* joint, float frequency, float damping) {
    const ccb2_spring_tuning tuning{frequency, damping};
    return joint ? ccb2_set_spring_tuning(world, decode(joint), &tuning) : CCB2_INVALID_ARGUMENT;
}
EMSCRIPTEN_KEEPALIVE int ccb2w_read_spring_tuning(ccb2_world* world, const uint32_t* joint, float* out) {
    if (!joint || !out) return CCB2_INVALID_ARGUMENT;
    ccb2_spring_tuning tuning{};
    const auto code = ccb2_read_spring_tuning(world, decode(joint), &tuning);
    if (code == CCB2_OK) { out[0] = tuning.frequency; out[1] = tuning.damping_ratio; }
    return code;
}
EMSCRIPTEN_KEEPALIVE int ccb2w_create_revolute_joint(ccb2_world* world, const uint32_t* a, const uint32_t* b,
    float ax, float ay, float bx, float by, uint32_t collide, uint32_t limit, float lower, float upper,
    uint32_t motor, float speed, float torque, uint32_t* out) {
    if (!a || !b || !out) return CCB2_INVALID_ARGUMENT;
    const ccb2_revolute_joint_desc desc{{ax, ay}, {bx, by}, collide, {limit, lower, upper, motor, speed, torque}};
    ccb2_handle handle{};
    const auto code = ccb2_create_revolute_joint(world, decode(a), decode(b), &desc, &handle);
    if (code == CCB2_OK) encode(handle, out);
    return code;
}
EMSCRIPTEN_KEEPALIVE int ccb2w_set_revolute_settings(ccb2_world* world, const uint32_t* joint,
    uint32_t limit, float lower, float upper, uint32_t motor, float speed, float torque) {
    const ccb2_revolute_settings settings{limit, lower, upper, motor, speed, torque};
    return joint ? ccb2_set_revolute_settings(world, decode(joint), &settings) : CCB2_INVALID_ARGUMENT;
}
EMSCRIPTEN_KEEPALIVE int ccb2w_read_revolute_state(ccb2_world* world, const uint32_t* joint, float* out) {
    if (!joint || !out) return CCB2_INVALID_ARGUMENT;
    ccb2_revolute_state state{};
    const auto code = ccb2_read_revolute_state(world, decode(joint), &state);
    if (code == CCB2_OK) {
        const auto& s = state.settings;
        out[0] = static_cast<float>(s.enable_limit); out[1] = s.lower_angle; out[2] = s.upper_angle;
        out[3] = static_cast<float>(s.enable_motor); out[4] = s.motor_speed; out[5] = s.max_motor_torque;
        out[6] = state.current_angle; out[7] = state.current_speed; out[8] = state.current_motor_torque;
    }
    return code;
}
EMSCRIPTEN_KEEPALIVE int ccb2w_create_prismatic_joint(ccb2_world* world, const uint32_t* a, const uint32_t* b,
    float ax, float ay, float bx, float by, float axis, uint32_t collide, uint32_t limit, float lower, float upper,
    uint32_t motor, float speed, float force, uint32_t* out) {
    if (!a || !b || !out) return CCB2_INVALID_ARGUMENT;
    const ccb2_prismatic_joint_desc desc{{ax, ay}, {bx, by}, axis, collide, {limit, lower, upper, motor, speed, force}};
    ccb2_handle handle{};
    const auto code = ccb2_create_prismatic_joint(world, decode(a), decode(b), &desc, &handle);
    if (code == CCB2_OK) encode(handle, out);
    return code;
}
EMSCRIPTEN_KEEPALIVE int ccb2w_set_prismatic_settings(ccb2_world* world, const uint32_t* joint,
    uint32_t limit, float lower, float upper, uint32_t motor, float speed, float force) {
    const ccb2_prismatic_settings settings{limit, lower, upper, motor, speed, force};
    return joint ? ccb2_set_prismatic_settings(world, decode(joint), &settings) : CCB2_INVALID_ARGUMENT;
}
EMSCRIPTEN_KEEPALIVE int ccb2w_read_prismatic_state(ccb2_world* world, const uint32_t* joint, float* out) {
    if (!joint || !out) return CCB2_INVALID_ARGUMENT;
    ccb2_prismatic_state state{};
    const auto code = ccb2_read_prismatic_state(world, decode(joint), &state);
    if (code == CCB2_OK) {
        const auto& s = state.settings;
        out[0] = static_cast<float>(s.enable_limit); out[1] = s.lower_translation; out[2] = s.upper_translation;
        out[3] = static_cast<float>(s.enable_motor); out[4] = s.motor_speed; out[5] = s.max_motor_force;
        out[6] = state.current_translation; out[7] = state.current_speed; out[8] = state.current_motor_force;
    }
    return code;
}
EMSCRIPTEN_KEEPALIVE int ccb2w_create_weld_joint(ccb2_world* world, const uint32_t* a, const uint32_t* b,
    float ax, float ay, float bx, float by, uint32_t collide, float linear_frequency, float linear_damping,
    float angular_frequency, float angular_damping, uint32_t* out) {
    if (!a || !b || !out) return CCB2_INVALID_ARGUMENT;
    const ccb2_weld_joint_desc desc{{ax, ay}, {bx, by}, collide,
        {linear_frequency, linear_damping, angular_frequency, angular_damping}};
    ccb2_handle handle{};
    const auto code = ccb2_create_weld_joint(world, decode(a), decode(b), &desc, &handle);
    if (code == CCB2_OK) encode(handle, out);
    return code;
}
EMSCRIPTEN_KEEPALIVE int ccb2w_set_weld_tuning(ccb2_world* world, const uint32_t* joint,
    float linear_frequency, float linear_damping, float angular_frequency, float angular_damping) {
    const ccb2_weld_tuning tuning{linear_frequency, linear_damping, angular_frequency, angular_damping};
    return joint ? ccb2_set_weld_tuning(world, decode(joint), &tuning) : CCB2_INVALID_ARGUMENT;
}
EMSCRIPTEN_KEEPALIVE int ccb2w_read_weld_tuning(ccb2_world* world, const uint32_t* joint, float* out) {
    if (!joint || !out) return CCB2_INVALID_ARGUMENT;
    ccb2_weld_tuning tuning{};
    const auto code = ccb2_read_weld_tuning(world, decode(joint), &tuning);
    if (code == CCB2_OK) {
        out[0] = tuning.linear_frequency; out[1] = tuning.linear_damping_ratio;
        out[2] = tuning.angular_frequency; out[3] = tuning.angular_damping_ratio;
    }
    return code;
}
EMSCRIPTEN_KEEPALIVE int ccb2w_create_wheel_joint(ccb2_world* world, const uint32_t* a, const uint32_t* b,
    float ax, float ay, float bx, float by, float axis, uint32_t collide, float frequency, float damping,
    uint32_t limit, float lower, float upper, uint32_t motor, float speed, float torque, uint32_t* out) {
    if (!a || !b || !out) return CCB2_INVALID_ARGUMENT;
    const ccb2_wheel_joint_desc desc{{ax, ay}, {bx, by}, axis, collide,
        {frequency, damping, limit, lower, upper, motor, speed, torque}};
    ccb2_handle handle{};
    const auto code = ccb2_create_wheel_joint(world, decode(a), decode(b), &desc, &handle);
    if (code == CCB2_OK) encode(handle, out);
    return code;
}
EMSCRIPTEN_KEEPALIVE int ccb2w_set_wheel_settings(ccb2_world* world, const uint32_t* joint,
    float frequency, float damping, uint32_t limit, float lower, float upper, uint32_t motor, float speed, float torque) {
    const ccb2_wheel_settings settings{frequency, damping, limit, lower, upper, motor, speed, torque};
    return joint ? ccb2_set_wheel_settings(world, decode(joint), &settings) : CCB2_INVALID_ARGUMENT;
}
EMSCRIPTEN_KEEPALIVE int ccb2w_read_wheel_state(ccb2_world* world, const uint32_t* joint, float* out) {
    if (!joint || !out) return CCB2_INVALID_ARGUMENT;
    ccb2_wheel_state state{};
    const auto code = ccb2_read_wheel_state(world, decode(joint), &state);
    if (code == CCB2_OK) {
        const auto& s = state.settings;
        out[0] = s.frequency; out[1] = s.damping_ratio; out[2] = static_cast<float>(s.enable_limit);
        out[3] = s.lower_translation; out[4] = s.upper_translation; out[5] = static_cast<float>(s.enable_motor);
        out[6] = s.motor_speed; out[7] = s.max_motor_torque; out[8] = static_cast<float>(state.spring_enabled);
        out[9] = state.current_angular_speed; out[10] = state.current_motor_torque;
    }
    return code;
}
EMSCRIPTEN_KEEPALIVE int ccb2w_create_mouse_joint(ccb2_world* world, const uint32_t* a, const uint32_t* b,
    float x, float y, float frequency, float damping, float force, uint32_t collide, uint32_t* out) {
    if (!a || !b || !out) return CCB2_INVALID_ARGUMENT;
    const ccb2_mouse_joint_desc desc{{{x, y}, frequency, damping, force}, collide};
    ccb2_handle handle{};
    const auto code = ccb2_create_mouse_joint(world, decode(a), decode(b), &desc, &handle);
    if (code == CCB2_OK) encode(handle, out);
    return code;
}
EMSCRIPTEN_KEEPALIVE int ccb2w_set_mouse_settings(ccb2_world* world, const uint32_t* joint,
    float x, float y, float frequency, float damping, float force) {
    const ccb2_mouse_settings settings{{x, y}, frequency, damping, force};
    return joint ? ccb2_set_mouse_settings(world, decode(joint), &settings) : CCB2_INVALID_ARGUMENT;
}
EMSCRIPTEN_KEEPALIVE int ccb2w_read_mouse_state(ccb2_world* world, const uint32_t* joint, float* out) {
    if (!joint || !out) return CCB2_INVALID_ARGUMENT;
    ccb2_mouse_state state{};
    const auto code = ccb2_read_mouse_state(world, decode(joint), &state);
    if (code == CCB2_OK) {
        const auto& s = state.settings;
        out[0] = s.target.x; out[1] = s.target.y; out[2] = s.frequency; out[3] = s.damping_ratio; out[4] = s.max_force;
        out[5] = state.local_grab_point.x; out[6] = state.local_grab_point.y;
        out[7] = state.current_force.x; out[8] = state.current_force.y;
    }
    return code;
}
EMSCRIPTEN_KEEPALIVE int ccb2w_create_relative_joint(ccb2_world* world, const uint32_t* a, const uint32_t* b,
    float x, float y, float angle, float force, float torque, float correction, uint32_t collide, uint32_t* out) {
    if (!a || !b || !out) return CCB2_INVALID_ARGUMENT;
    const ccb2_relative_joint_desc desc{{{x, y}, angle, force, torque, correction}, collide};
    ccb2_handle handle{};
    const auto code = ccb2_create_relative_joint(world, decode(a), decode(b), &desc, &handle);
    if (code == CCB2_OK) encode(handle, out);
    return code;
}
EMSCRIPTEN_KEEPALIVE int ccb2w_set_relative_settings(ccb2_world* world, const uint32_t* joint,
    float x, float y, float angle, float force, float torque, float correction) {
    const ccb2_relative_settings settings{{x, y}, angle, force, torque, correction};
    return joint ? ccb2_set_relative_settings(world, decode(joint), &settings) : CCB2_INVALID_ARGUMENT;
}
EMSCRIPTEN_KEEPALIVE int ccb2w_read_relative_state(ccb2_world* world, const uint32_t* joint, float* out) {
    if (!joint || !out) return CCB2_INVALID_ARGUMENT;
    ccb2_relative_state state{};
    const auto code = ccb2_read_relative_state(world, decode(joint), &state);
    if (code == CCB2_OK) {
        const auto& s = state.settings;
        out[0] = s.linear_offset.x; out[1] = s.linear_offset.y; out[2] = s.angular_offset;
        out[3] = s.max_force; out[4] = s.max_torque; out[5] = s.correction_factor;
        out[6] = state.current_linear_offset.x; out[7] = state.current_linear_offset.y;
        out[8] = state.current_angular_offset; out[9] = state.current_force.x;
        out[10] = state.current_force.y; out[11] = state.current_torque;
    }
    return code;
}
EMSCRIPTEN_KEEPALIVE int ccb2w_destroy_joint(ccb2_world* world, const uint32_t* joint) {
    return joint ? ccb2_destroy_joint(world, decode(joint)) : CCB2_INVALID_ARGUMENT;
}
EMSCRIPTEN_KEEPALIVE int ccb2w_set_distance_joint_length(ccb2_world* world, const uint32_t* joint, float length) {
    return joint ? ccb2_set_distance_joint_length(world, decode(joint), length) : CCB2_INVALID_ARGUMENT;
}
EMSCRIPTEN_KEEPALIVE int ccb2w_read_distance_joint(ccb2_world* world, const uint32_t* joint, float* out) {
    if (!joint || !out) return CCB2_INVALID_ARGUMENT;
    ccb2_distance_joint_state state{};
    const auto code = ccb2_read_distance_joint(world, decode(joint), &state);
    if (code == CCB2_OK) {
        out[0] = state.rest_length;
        out[1] = state.current_length;
    }
    return code;
}
EMSCRIPTEN_KEEPALIVE int ccb2w_read_bodies(ccb2_world* world, const uint32_t* words, uint32_t count, float* out) {
    if (count > max_batch || (count && (!words || !out))) return CCB2_INVALID_ARGUMENT;
    if (!count) return ccb2_read_bodies(world, nullptr, 0, nullptr);
    std::unique_ptr<ccb2_handle[]> handles(new (std::nothrow) ccb2_handle[count]);
    std::unique_ptr<ccb2_body_state[]> states(new (std::nothrow) ccb2_body_state[count]);
    if (!handles || !states) return CCB2_CAPACITY;
    for (uint32_t i = 0; i < count; ++i) handles[i] = decode(words + i * 4);
    const auto status = ccb2_read_bodies(world, handles.get(), count, states.get());
    if (status != CCB2_OK) return status;
    for (uint32_t i = 0; i < count; ++i) {
        const auto& s = states[i];
        float* row = out + i * 6;
        row[0] = s.position.x; row[1] = s.position.y;
        row[2] = s.velocity.x; row[3] = s.velocity.y;
        row[4] = s.cosine; row[5] = s.sine;
    }
    return CCB2_OK;
}
}
