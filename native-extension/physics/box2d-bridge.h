#ifndef COCOS_BOX2D_BRIDGE_H
#define COCOS_BOX2D_BRIDGE_H

#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

// ABI v1: single-threaded, synchronous, meters/radians, scalar float32.
// Context pointers are trusted host-owned references, not serialized handles.
// Never reuse a context pointer after destroy; no concurrent API calls.
#define CCB2_ABI_VERSION 1u

typedef struct ccb2_world ccb2_world;
typedef enum ccb2_status {
    CCB2_OK = 0,
    CCB2_INVALID_ARGUMENT = 1,
    CCB2_INVALID_HANDLE = 2,
    CCB2_CAPACITY = 3,
    CCB2_DEPENDENCY = 4,
    CCB2_SOLVER_FAILURE = 5
} ccb2_status;

typedef enum ccb2_body_type {
    CCB2_STATIC = 0,
    CCB2_KINEMATIC = 1,
    CCB2_DYNAMIC = 2
} ccb2_body_type;

typedef struct ccb2_handle {
    uint64_t world;
    uint32_t slot;
    uint32_t generation;
} ccb2_handle;

typedef struct ccb2_vec2 {
    float x;
    float y;
} ccb2_vec2;

typedef struct ccb2_body_desc {
    ccb2_body_type type;
    ccb2_vec2 position;
    float angle;
} ccb2_body_desc;

typedef struct ccb2_body_state {
    ccb2_vec2 position;
    ccb2_vec2 velocity;
    float cosine;
    float sine;
} ccb2_body_state;

uint32_t ccb2_abi_version(void);
// Out parameters are written only on success. Capacity counts bodies + shapes + joints.
ccb2_status ccb2_create_world(ccb2_vec2 gravity, uint32_t capacity, ccb2_world** out);
// Idempotent for a null context; sets the caller's pointer to null.
void ccb2_destroy_world(ccb2_world** world);
ccb2_status ccb2_step(ccb2_world* world, float dt, uint32_t substeps);
ccb2_status ccb2_create_body(ccb2_world* world, const ccb2_body_desc* desc, ccb2_handle* out);
ccb2_status ccb2_destroy_body(ccb2_world* world, ccb2_handle body);
ccb2_status ccb2_create_circle(ccb2_world* world, ccb2_handle body, float radius, float density, ccb2_handle* out);
ccb2_status ccb2_create_box(ccb2_world* world, ccb2_handle body, float half_width, float half_height, float density, ccb2_handle* out);
ccb2_status ccb2_destroy_shape(ccb2_world* world, ccb2_handle shape);
ccb2_status ccb2_set_velocity(ccb2_world* world, ccb2_handle body, ccb2_vec2 velocity);
// Additive ABI v1 controls; hosts must expose these explicitly.
ccb2_status ccb2_set_gravity(ccb2_world* world, ccb2_vec2 gravity);
ccb2_status ccb2_set_allow_sleep(ccb2_world* world, uint32_t enabled);
ccb2_status ccb2_set_transform(ccb2_world* world, ccb2_handle body, ccb2_vec2 position, float angle);
// Stable property codes shared by all host transports. Values are float32;
// booleans accept exactly 0 or 1. Units: SI, radians/second.
typedef enum ccb2_body_property {
    CCB2_BODY_ENABLED = 0,
    CCB2_BODY_AWAKE = 1,
    CCB2_BODY_ALLOW_SLEEP = 2,
    CCB2_BODY_LINEAR_DAMPING = 3,
    CCB2_BODY_ANGULAR_DAMPING = 4,
    CCB2_BODY_GRAVITY_SCALE = 5,
    CCB2_BODY_FIXED_ROTATION = 6,
    CCB2_BODY_ANGULAR_VELOCITY = 7,
    CCB2_BODY_BULLET = 8
} ccb2_body_property;
typedef struct ccb2_body_properties {
    float mass;
    float inertia;
    float angular_velocity;
    uint32_t enabled;
    uint32_t awake;
    uint32_t allow_sleep;
    uint32_t fixed_rotation;
    uint32_t bullet;
    float linear_damping;
    float angular_damping;
    float gravity_scale;
} ccb2_body_properties;
ccb2_status ccb2_set_body_property(ccb2_world* world, ccb2_handle body, uint32_t property, float value);
ccb2_status ccb2_read_body_properties(ccb2_world* world, ccb2_handle body, ccb2_body_properties* out);
// Dynamics wire operations: SI force/impulse/torque, point in meters.
typedef enum ccb2_body_action {
    CCB2_FORCE_AT_POINT = 0,
    CCB2_FORCE_AT_CENTER = 1,
    CCB2_TORQUE = 2,
    CCB2_IMPULSE_AT_POINT = 3,
    CCB2_IMPULSE_AT_CENTER = 4,
    CCB2_ANGULAR_IMPULSE = 5
} ccb2_body_action;
typedef enum ccb2_body_query {
    CCB2_LOCAL_VECTOR = 0,
    CCB2_WORLD_VECTOR = 1,
    CCB2_LOCAL_POINT = 2,
    CCB2_WORLD_POINT = 3,
    CCB2_LOCAL_CENTER = 4,
    CCB2_WORLD_CENTER = 5,
    CCB2_WORLD_POINT_VELOCITY = 6
} ccb2_body_query;
ccb2_status ccb2_apply_body_action(ccb2_world* world, ccb2_handle body, uint32_t action,
    ccb2_vec2 value, ccb2_vec2 point, uint32_t wake);
ccb2_status ccb2_query_body_vector(ccb2_world* world, ccb2_handle body, uint32_t query,
    ccb2_vec2 input, ccb2_vec2* out);
ccb2_status ccb2_set_body_type(ccb2_world* world, ccb2_handle body, uint32_t type);
// Configured shapes use body-local meters and SI density. Circle y extent
// must be zero. Material coefficients are explicitly bounded by the bridge.
typedef enum ccb2_shape_kind { CCB2_CIRCLE = 0, CCB2_BOX = 1 } ccb2_shape_kind;
typedef struct ccb2_shape_desc {
    uint32_t kind;
    ccb2_vec2 half_extent;
    ccb2_vec2 center;
    float density;
    float friction;
    float restitution;
} ccb2_shape_desc;
typedef struct ccb2_shape_material {
    float density;
    float friction;
    float restitution;
} ccb2_shape_material;
ccb2_status ccb2_create_configured_shape(ccb2_world* world, ccb2_handle body, const ccb2_shape_desc* desc, ccb2_handle* out);
ccb2_status ccb2_read_shape_material(ccb2_world* world, ccb2_handle shape, ccb2_shape_material* out);
// Cocos collision matrix projection: low 32 category/mask bits; no groupIndex override.
typedef struct ccb2_shape_filter {
    uint32_t category_bits;
    uint32_t mask_bits;
} ccb2_shape_filter;
ccb2_status ccb2_set_shape_filter(ccb2_world* world, ccb2_handle shape, ccb2_shape_filter filter);
ccb2_status ccb2_read_shape_filter(ccb2_world* world, ccb2_handle shape, ccb2_shape_filter* out);
// Sensor creation is additive: the existing shape descriptor layout stays ABI v1.
ccb2_status ccb2_create_sensor_shape(ccb2_world* world, ccb2_handle body, const ccb2_shape_desc* desc, ccb2_handle* out);
typedef enum ccb2_event_kind {
    CCB2_CONTACT_BEGIN = 0, CCB2_CONTACT_END = 1, CCB2_SENSOR_BEGIN = 2, CCB2_SENSOR_END = 3
} ccb2_event_kind;
typedef struct ccb2_step_event {
    uint32_t kind;
    ccb2_handle a;
    ccb2_handle b;
} ccb2_step_event;
// Optional post-step contact geometry, indexed by the unchanged event snapshot.
typedef struct ccb2_contact_manifold {
    uint32_t point_count; // zero = unavailable (sensor/end/stale contact)
    ccb2_vec2 normal; // unit world vector, event A -> B
    ccb2_vec2 points[2]; // midpoint of reconstructed anchors, meters
    float separations[2]; // solver separation, meters
} ccb2_contact_manifold;
#define CCB2_MAX_STEP_EVENTS 4096u
// Opt in once, before creating shapes. Snapshot is replaced on each step.
// Destroyed native IDs are excluded; overflow invalidates the entire snapshot.
ccb2_status ccb2_enable_step_events(ccb2_world* world, uint32_t capacity);
ccb2_status ccb2_step_event_count(ccb2_world* world, uint32_t* out);
ccb2_status ccb2_read_step_events(ccb2_world* world, ccb2_step_event* out, uint32_t capacity);
ccb2_status ccb2_read_step_manifolds(ccb2_world* world, ccb2_contact_manifold* out, uint32_t capacity);
// Shape queries use category-only mask semantics and coordinates in meters.
typedef enum ccb2_query_kind { CCB2_RAY = 0, CCB2_POINT = 1, CCB2_AABB = 2 } ccb2_query_kind;
typedef struct ccb2_query_hit {
    ccb2_handle shape;
    ccb2_vec2 point;
    ccb2_vec2 normal;
    float fraction;
} ccb2_query_hit;
#define CCB2_MAX_QUERY_HITS 4096u
// Failure leaves rows unspecified and does not publish count.
ccb2_status ccb2_query_shapes(ccb2_world* world, uint32_t kind, ccb2_vec2 a, ccb2_vec2 b,
    uint32_t mask, ccb2_query_hit* out, uint32_t capacity, uint32_t* count);
// Diagnostic query uses the same exact narrowphase as the indexed query.
// reference_scan=1 bypasses the index; 0 uses it. Statistics are published
// only on success. refresh_slots counts live shape slots inspected during refresh;
// candidates counts narrowphase candidates (all capacity slots for reference scan).
typedef struct ccb2_query_stats {
    uint32_t refresh_slots;
    uint32_t candidates;
    uint32_t node_visits;
} ccb2_query_stats;
ccb2_status ccb2_query_shapes_profile(ccb2_world* world, uint32_t kind, ccb2_vec2 a, ccb2_vec2 b,
    uint32_t mask, ccb2_query_hit* out, uint32_t capacity, uint32_t* count,
    uint32_t reference_scan, ccb2_query_stats* stats);
// Rigid distance constraint; local anchors and lengths in meters.
// Both bodies must be distinct, same-world, enabled at creation, with at
// least one dynamic body. Both endpoints own a dependency until destroy.
typedef struct ccb2_distance_joint_desc {
    ccb2_vec2 local_anchor_a;
    ccb2_vec2 local_anchor_b;
    float length;
    uint32_t collide_connected;
} ccb2_distance_joint_desc;
typedef struct ccb2_distance_joint_state {
    float rest_length;
    float current_length;
} ccb2_distance_joint_state;
ccb2_status ccb2_create_distance_joint(ccb2_world* world, ccb2_handle body_a, ccb2_handle body_b,
    const ccb2_distance_joint_desc* desc, ccb2_handle* out);
// Rope uses the same descriptor; length is the maximum, not a rigid rest length.
// Solver minimum separation is clamped to its linear slop. The shared
// set/read length operations update/report maximum length for rope handles.
ccb2_status ccb2_create_rope_joint(ccb2_world* world, ccb2_handle body_a, ccb2_handle body_b,
    const ccb2_distance_joint_desc* desc, ccb2_handle* out);
// Spring frequency in Hz, damping ratio dimensionless. Frequency zero is rigid.
typedef struct ccb2_spring_tuning {
    float frequency;
    float damping_ratio;
} ccb2_spring_tuning;
ccb2_status ccb2_create_spring_joint(ccb2_world* world, ccb2_handle body_a, ccb2_handle body_b,
    const ccb2_distance_joint_desc* desc, const ccb2_spring_tuning* tuning, ccb2_handle* out);
ccb2_status ccb2_set_spring_tuning(ccb2_world* world, ccb2_handle joint, const ccb2_spring_tuning* tuning);
ccb2_status ccb2_read_spring_tuning(ccb2_world* world, ccb2_handle joint, ccb2_spring_tuning* out);
// Revolute joint: local anchor positions in meters; local frames use
// identity rotation (relative angle B-A, not the initial pose offset).
// Limits must lie within +/-0.99*pi radians, even while disabled.
// Motor speed is radians/s; motor torque is N*m.
typedef struct ccb2_revolute_settings {
    uint32_t enable_limit;
    float lower_angle;
    float upper_angle;
    uint32_t enable_motor;
    float motor_speed;
    float max_motor_torque;
} ccb2_revolute_settings;
typedef struct ccb2_revolute_joint_desc {
    ccb2_vec2 local_anchor_a;
    ccb2_vec2 local_anchor_b;
    uint32_t collide_connected;
    ccb2_revolute_settings settings;
} ccb2_revolute_joint_desc;
typedef struct ccb2_revolute_state {
    ccb2_revolute_settings settings;
    float current_angle;
    float current_speed;
    float current_motor_torque;
} ccb2_revolute_state;
ccb2_status ccb2_create_revolute_joint(ccb2_world* world, ccb2_handle body_a, ccb2_handle body_b,
    const ccb2_revolute_joint_desc* desc, ccb2_handle* out);
ccb2_status ccb2_set_revolute_settings(ccb2_world* world, ccb2_handle joint, const ccb2_revolute_settings* settings);
ccb2_status ccb2_read_revolute_state(ccb2_world* world, ccb2_handle joint, ccb2_revolute_state* out);
// Prismatic constraint: local anchors and translation in meters, local axis
// angle in radians, motor speed in m/s, force in newtons. Equal local frame
// rotations preserve the legacy zero relative-body-angle reference.
typedef struct ccb2_prismatic_settings {
    uint32_t enable_limit;
    float lower_translation;
    float upper_translation;
    uint32_t enable_motor;
    float motor_speed;
    float max_motor_force;
} ccb2_prismatic_settings;
typedef struct ccb2_prismatic_joint_desc {
    ccb2_vec2 local_anchor_a;
    ccb2_vec2 local_anchor_b;
    float local_axis_angle;
    uint32_t collide_connected;
    ccb2_prismatic_settings settings;
} ccb2_prismatic_joint_desc;
typedef struct ccb2_prismatic_state {
    ccb2_prismatic_settings settings;
    float current_translation;
    float current_speed;
    float current_motor_force;
} ccb2_prismatic_state;
ccb2_status ccb2_create_prismatic_joint(ccb2_world* world, ccb2_handle body_a, ccb2_handle body_b,
    const ccb2_prismatic_joint_desc* desc, ccb2_handle* out);
ccb2_status ccb2_set_prismatic_settings(ccb2_world* world, ccb2_handle joint, const ccb2_prismatic_settings* settings);
ccb2_status ccb2_read_prismatic_state(ccb2_world* world, ccb2_handle joint, ccb2_prismatic_state* out);
// Weld constraint: anchors in meters, independent linear and angular
// frequency (Hz) and damping ratio. Zero frequency selects rigid mode.
typedef struct ccb2_weld_tuning {
    float linear_frequency;
    float linear_damping_ratio;
    float angular_frequency;
    float angular_damping_ratio;
} ccb2_weld_tuning;
typedef struct ccb2_weld_joint_desc {
    ccb2_vec2 local_anchor_a;
    ccb2_vec2 local_anchor_b;
    uint32_t collide_connected;
    ccb2_weld_tuning tuning;
} ccb2_weld_joint_desc;
ccb2_status ccb2_create_weld_joint(ccb2_world* world, ccb2_handle body_a, ccb2_handle body_b,
    const ccb2_weld_joint_desc* desc, ccb2_handle* out);
ccb2_status ccb2_set_weld_tuning(ccb2_world* world, ccb2_handle joint, const ccb2_weld_tuning* tuning);
ccb2_status ccb2_read_weld_tuning(ccb2_world* world, ccb2_handle joint, ccb2_weld_tuning* out);
// Wheel: suspension along body A's local axis; rotation remains free unless
// driven by the motor. Frequency zero disables the spring (not a rigid lock).
// Anchors/translation in meters, axis in radians, motor rad/s and N*m.
typedef struct ccb2_wheel_settings {
    float frequency;
    float damping_ratio;
    uint32_t enable_limit;
    float lower_translation;
    float upper_translation;
    uint32_t enable_motor;
    float motor_speed;
    float max_motor_torque;
} ccb2_wheel_settings;
typedef struct ccb2_wheel_joint_desc {
    ccb2_vec2 local_anchor_a;
    ccb2_vec2 local_anchor_b;
    float local_axis_angle;
    uint32_t collide_connected;
    ccb2_wheel_settings settings;
} ccb2_wheel_joint_desc;
typedef struct ccb2_wheel_state {
    ccb2_wheel_settings settings;
    uint32_t spring_enabled;
    float current_angular_speed;
    float current_motor_torque;
} ccb2_wheel_state;
ccb2_status ccb2_create_wheel_joint(ccb2_world* world, ccb2_handle body_a, ccb2_handle body_b,
    const ccb2_wheel_joint_desc* desc, ccb2_handle* out);
ccb2_status ccb2_set_wheel_settings(ccb2_world* world, ccb2_handle joint, const ccb2_wheel_settings* settings);
ccb2_status ccb2_read_wheel_state(ccb2_world* world, ccb2_handle joint, ccb2_wheel_state* out);
// Mouse constraint: world-space target in meters, frequency in Hz, damping
// dimensionless, max force in N. Body A is a stationary static reference;
// body B is dynamic. Creation captures the target in body B's local frame.
// Updates move only the reference frame, not either body's transform.
// Zero frequency or force disables the spring.
typedef struct ccb2_mouse_settings {
    ccb2_vec2 target;
    float frequency;
    float damping_ratio;
    float max_force;
} ccb2_mouse_settings;
typedef struct ccb2_mouse_joint_desc {
    ccb2_mouse_settings settings;
    uint32_t collide_connected;
} ccb2_mouse_joint_desc;
typedef struct ccb2_mouse_state {
    ccb2_mouse_settings settings;
    ccb2_vec2 local_grab_point;
    ccb2_vec2 current_force;
} ccb2_mouse_state;
ccb2_status ccb2_create_mouse_joint(ccb2_world* world, ccb2_handle body_a, ccb2_handle body_b,
    const ccb2_mouse_joint_desc* desc, ccb2_handle* out);
ccb2_status ccb2_set_mouse_settings(ccb2_world* world, ccb2_handle joint, const ccb2_mouse_settings* settings);
ccb2_status ccb2_read_mouse_state(ccb2_world* world, ccb2_handle joint, ccb2_mouse_state* out);
// Relative pose: body B origin in A's local frame, meters/radians.
// Force N, torque N*m, correction [0,1]. Zero correction damps relative
// velocity without correcting pose; zero force/torque disables its channel.
typedef struct ccb2_relative_settings {
    ccb2_vec2 linear_offset;
    float angular_offset;
    float max_force;
    float max_torque;
    float correction_factor;
} ccb2_relative_settings;
typedef struct ccb2_relative_joint_desc {
    ccb2_relative_settings settings;
    uint32_t collide_connected;
} ccb2_relative_joint_desc;
typedef struct ccb2_relative_state {
    ccb2_relative_settings settings;
    ccb2_vec2 current_linear_offset;
    float current_angular_offset;
    ccb2_vec2 current_force;
    float current_torque;
} ccb2_relative_state;
ccb2_status ccb2_create_relative_joint(ccb2_world* world, ccb2_handle body_a, ccb2_handle body_b,
    const ccb2_relative_joint_desc* desc, ccb2_handle* out);
ccb2_status ccb2_set_relative_settings(ccb2_world* world, ccb2_handle joint, const ccb2_relative_settings* settings);
ccb2_status ccb2_read_relative_state(ccb2_world* world, ccb2_handle joint, ccb2_relative_state* out);
ccb2_status ccb2_destroy_joint(ccb2_world* world, ccb2_handle joint);
ccb2_status ccb2_set_distance_joint_length(ccb2_world* world, ccb2_handle joint, float length);
ccb2_status ccb2_read_distance_joint(ccb2_world* world, ccb2_handle joint, ccb2_distance_joint_state* out);
// Validates the entire handle batch before writing any output.
ccb2_status ccb2_read_bodies(ccb2_world* world, const ccb2_handle* bodies, uint32_t count, ccb2_body_state* out);

#ifdef __cplusplus
}
#endif
#endif
