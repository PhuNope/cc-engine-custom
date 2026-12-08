#include "box2d-bridge.h"
#include <box2d/box2d.h>
#include <algorithm>
#include <atomic>
#include <cmath>
#include <limits>
#include <memory>
#include <new>

namespace {
constexpr uint32_t max_capacity = 65536;
constexpr uint32_t no_slot = std::numeric_limits<uint32_t>::max();
constexpr float max_position = 10000.0f;
constexpr float max_speed = 1000.0f;
constexpr float max_extent = 100.0f;
enum class Kind { empty, body, shape, joint };
enum class JointKind { none, distance, rope, spring, revolute, prismatic, weld, wheel, mouse, relative };

struct Slot {
    Kind kind = Kind::empty;
    uint32_t generation = 1;
    uint32_t next = no_slot;
    uint32_t parent = no_slot;
    uint32_t second_parent = no_slot;
    uint32_t children = 0;
    b2BodyId body{};
    b2ShapeId shape{};
    b2JointId joint{};
    JointKind joint_kind = JointKind::none;
    ccb2_relative_settings relative{};
    uint32_t relative_prev = no_slot;
    uint32_t relative_next = no_slot;
    int query_proxy = -1;
    uint32_t live_shape_index = no_slot;
};

std::atomic<uint64_t> next_world{1};

uint64_t allocate_world_id() {
    auto id = next_world.load(std::memory_order_relaxed);
    while (id != std::numeric_limits<uint64_t>::max()) {
        if (next_world.compare_exchange_weak(id, id + 1, std::memory_order_relaxed)) return id;
    }
    return 0;
}

bool bounded(float value, float limit) {
    return std::isfinite(value) && std::abs(value) <= limit;
}
bool bounded(ccb2_vec2 value, float limit) {
    return bounded(value.x, limit) && bounded(value.y, limit);
}
bool extent(float value) {
    return std::isfinite(value) && value >= 0.01f && value <= max_extent;
}
bool joint_length_valid(float value) {
    return std::isfinite(value) && value >= 0.01f && value <= 1000.0f;
}
bool density_valid(float value) {
    return std::isfinite(value) && value > 0.0f && value <= 10000.0f;
}
bool body_type_valid(ccb2_body_type type) {
    return type == CCB2_STATIC || type == CCB2_KINEMATIC || type == CCB2_DYNAMIC;
}
b2BodyType to_native_type(ccb2_body_type type) {
    switch (type) {
        case CCB2_KINEMATIC: return b2_kinematicBody;
        case CCB2_DYNAMIC: return b2_dynamicBody;
        default: return b2_staticBody;
    }
}
}

struct ccb2_world {
    b2WorldId native{};
    uint64_t id = 0;
    uint32_t capacity = 0;
    uint32_t free_head = no_slot;
    std::unique_ptr<Slot[]> slots;
    // Dense live shape slots; preallocated with the world. Body/empty slots
    // never enter this array, disabled shapes remain for future reactivation.
    std::unique_ptr<uint32_t[]> live_shapes;
    uint32_t live_shape_count = 0;
    // Intrusive list: visit only live relative joints during preparation.
    uint32_t relative_head = no_slot;
    std::unique_ptr<ccb2_step_event[]> events;
    std::unique_ptr<ccb2_contact_manifold[]> manifolds;
    uint32_t event_capacity = 0;
    uint32_t event_count = 0;
    bool event_overflow = false;
    b2DynamicTree* query_tree = nullptr;
    bool query_dirty = true;
};

namespace {
Slot* lookup(ccb2_world* world, ccb2_handle handle, Kind kind) {
    if (handle.world != world->id || handle.slot >= world->capacity) return nullptr;
    auto& slot = world->slots[handle.slot];
    if (slot.kind != kind || slot.generation != handle.generation) return nullptr;
    return &slot;
}

uint32_t take_slot(ccb2_world* world, Kind kind) {
    const auto index = world->free_head;
    auto& slot = world->slots[index];
    world->free_head = slot.next;
    slot.next = no_slot;
    slot.kind = kind;
    return index;
}

void release_slot(ccb2_world* world, uint32_t index) {
    auto& slot = world->slots[index];
    const auto generation = slot.generation;
    if (slot.joint_kind == JointKind::relative) {
        if (slot.relative_prev == no_slot) world->relative_head = slot.relative_next;
        else world->slots[slot.relative_prev].relative_next = slot.relative_next;
        if (slot.relative_next != no_slot) world->slots[slot.relative_next].relative_prev = slot.relative_prev;
    }
    slot = Slot{};
    // Never wrap: a saturated slot remains permanently unavailable.
    if (generation == std::numeric_limits<uint32_t>::max()) {
        slot.generation = generation;
        return;
    }
    slot.generation = generation + 1;
    slot.next = world->free_head;
    world->free_head = index;
}

ccb2_handle make_handle(const ccb2_world* world, uint32_t index) {
    return {world->id, index, world->slots[index].generation};
}

void add_live_shape(ccb2_world* world, uint32_t index) {
    world->slots[index].live_shape_index = world->live_shape_count;
    world->live_shapes[world->live_shape_count++] = index;
}

void remove_live_shape(ccb2_world* world, uint32_t index) {
    const auto position = world->slots[index].live_shape_index;
    const auto last = world->live_shapes[--world->live_shape_count];
    world->live_shapes[position] = last;
    world->slots[last].live_shape_index = position;
    world->slots[index].live_shape_index = no_slot;
}

template<class Create>
ccb2_status create_shape(ccb2_world* world, ccb2_handle body, const b2ShapeDef& def, ccb2_handle* out, Create create) {
    if (!world || !out) return CCB2_INVALID_ARGUMENT;
    auto* parent = lookup(world, body, Kind::body);
    if (!parent) return CCB2_INVALID_HANDLE;
    if (world->free_head == no_slot) return CCB2_CAPACITY;
    auto native_def = def;
    native_def.enableSensorEvents = world->event_capacity != 0;
    native_def.enableContactEvents = world->event_capacity != 0;
    const auto native = create(parent->body, &native_def);
    if (!b2Shape_IsValid(native)) return CCB2_SOLVER_FAILURE;
    const auto index = take_slot(world, Kind::shape);
    auto& slot = world->slots[index];
    slot.shape = native;
    // Slot addresses remain stable for the lifetime of this world.
    b2Shape_SetUserData(native, &slot);
    slot.parent = body.slot;
    ++parent->children;
    add_live_shape(world, index);
    world->query_dirty = true;
    *out = make_handle(world, index);
    return CCB2_OK;
}

bool event_handle(ccb2_world* world, b2ShapeId native, ccb2_handle& out) {
    // End events may reference already destroyed shapes. Never dereference
    // their user data, and do not bind them to a reused bridge slot.
    if (!b2Shape_IsValid(native)) return false;
    auto* slot = static_cast<Slot*>(b2Shape_GetUserData(native));
    if (!slot || slot->kind != Kind::shape || !B2_ID_EQUALS(slot->shape, native)) return false;
    out = make_handle(world, static_cast<uint32_t>(slot - world->slots.get()));
    return true;
}

ccb2_contact_manifold capture_manifold(b2ContactId id, b2ShapeId a, b2ShapeId b) {
    ccb2_contact_manifold result{};
    if (!b2Contact_IsValid(id) || !b2Shape_IsValid(a) || !b2Shape_IsValid(b)) return result;
    const auto data = b2Contact_GetData(id);
    const bool forward = B2_ID_EQUALS(data.shapeIdA, a) && B2_ID_EQUALS(data.shapeIdB, b);
    const bool reverse = B2_ID_EQUALS(data.shapeIdA, b) && B2_ID_EQUALS(data.shapeIdB, a);
    if (!forward && !reverse) return result;
    const auto& manifold = data.manifold;
    if (manifold.pointCount <= 0 || manifold.pointCount > 2) return result;
    const auto ca = b2Body_GetWorldCenter(b2Shape_GetBody(data.shapeIdA));
    const auto cb = b2Body_GetWorldCenter(b2Shape_GetBody(data.shapeIdB));
    const float sign = forward ? 1.0f : -1.0f;
    result.normal = {sign * manifold.normal.x, sign * manifold.normal.y};
    const float length_squared = result.normal.x * result.normal.x + result.normal.y * result.normal.y;
    if (!std::isfinite(length_squared) || std::abs(length_squared - 1.0f) > 0.01f) return {};
    for (int i = 0; i < manifold.pointCount; ++i) {
        const auto& p = manifold.points[i];
        const auto pa = b2OffsetPos(ca, p.anchorA);
        const auto pb = b2OffsetPos(cb, p.anchorB);
        result.points[i] = {static_cast<float>(0.5 * (pa.x + pb.x)), static_cast<float>(0.5 * (pa.y + pb.y))};
        result.separations[i] = p.separation;
        if (!std::isfinite(result.points[i].x) || !std::isfinite(result.points[i].y)
            || !std::isfinite(result.separations[i])) return {};
    }
    result.point_count = static_cast<uint32_t>(manifold.pointCount);
    return result;
}

void append_event(ccb2_world* world, uint32_t kind, b2ShapeId a, b2ShapeId b,
    const ccb2_contact_manifold& manifold = {}) {
    ccb2_step_event event{};
    event.kind = kind;
    if (!event_handle(world, a, event.a) || !event_handle(world, b, event.b)) return;
    if (world->event_count == world->event_capacity) {
        world->event_overflow = true;
        return;
    }
    world->manifolds[world->event_count] = manifold;
    world->events[world->event_count++] = event;
}

void capture_events(ccb2_world* world) {
    world->event_count = 0;
    world->event_overflow = false;
    const auto contacts = b2World_GetContactEvents(world->native);
    const auto sensors = b2World_GetSensorEvents(world->native);
    // Preserve upstream order within each array; no cross-array time ordering.
    for (int i = 0; i < contacts.beginCount && !world->event_overflow; ++i) {
        const auto& e = contacts.beginEvents[i];
        append_event(world, CCB2_CONTACT_BEGIN, e.shapeIdA, e.shapeIdB, capture_manifold(e.contactId, e.shapeIdA, e.shapeIdB));
    }
    for (int i = 0; i < contacts.endCount && !world->event_overflow; ++i) {
        const auto& e = contacts.endEvents[i];
        append_event(world, CCB2_CONTACT_END, e.shapeIdA, e.shapeIdB);
    }
    for (int i = 0; i < sensors.beginCount && !world->event_overflow; ++i) {
        const auto& e = sensors.beginEvents[i];
        append_event(world, CCB2_SENSOR_BEGIN, e.sensorShapeId, e.visitorShapeId);
    }
    for (int i = 0; i < sensors.endCount && !world->event_overflow; ++i) {
        const auto& e = sensors.endEvents[i];
        append_event(world, CCB2_SENSOR_END, e.sensorShapeId, e.visitorShapeId);
    }
}
}

// Convert legacy correctionFactor to a bounded velocity bias once per
// outer physics tick. The native motor solves impulses, not transforms.
static ccb2_status prepare_relative_joints(ccb2_world* world, float dt) {
    for (uint32_t index = world->relative_head; index != no_slot; index = world->slots[index].relative_next) {
        const auto& slot = world->slots[index];
        const auto a = world->slots[slot.parent].body;
        const auto b = world->slots[slot.second_parent].body;
        if (!b2Joint_IsValid(slot.joint) || !b2Body_IsValid(a) || !b2Body_IsValid(b)) return CCB2_SOLVER_FAILURE;
        if (!b2Body_IsEnabled(a) || !b2Body_IsEnabled(b)
            || (b2Body_GetType(a) != b2_dynamicBody && b2Body_GetType(b) != b2_dynamicBody)) continue;
        const auto& s = slot.relative;
        const auto target = b2Body_GetWorldPoint(a, {s.linear_offset.x, s.linear_offset.y});
        const auto position = b2Body_GetPosition(b);
        const auto qa = b2Body_GetRotation(a), qb = b2Body_GetRotation(b);
        const double angle_error = std::atan2(qa.c * qb.s - qa.s * qb.c, qa.c * qb.c + qa.s * qb.s) - s.angular_offset;
        const double gain = static_cast<double>(s.correction_factor) / dt;
        double vx = (target.x - position.x) * gain, vy = (target.y - position.y) * gain;
        double omega = -std::atan2(std::sin(angle_error), std::cos(angle_error)) * gain;
        const double speed = std::hypot(vx, vy);
        if (!std::isfinite(speed) || !std::isfinite(omega)) return CCB2_SOLVER_FAILURE;
        if (speed > max_speed) { vx *= max_speed / speed; vy *= max_speed / speed; }
        if (omega > max_speed) omega = max_speed;
        if (omega < -max_speed) omega = -max_speed;
        const b2Vec2 velocity{s.max_force > 0 ? static_cast<float>(vx) : 0.0f,
            s.max_force > 0 ? static_cast<float>(vy) : 0.0f};
        const float angular = s.max_torque > 0 ? static_cast<float>(omega) : 0.0f;
        const auto previous = b2MotorJoint_GetLinearVelocity(slot.joint);
        const auto previous_angular = b2MotorJoint_GetAngularVelocity(slot.joint);
        // Avoid waking settled islands for rounding noise.
        if (std::abs(previous.x - velocity.x) > 0.0001f || std::abs(previous.y - velocity.y) > 0.0001f
            || std::abs(previous_angular - angular) > 0.0001f) {
            b2MotorJoint_SetLinearVelocity(slot.joint, velocity);
            b2MotorJoint_SetAngularVelocity(slot.joint, angular);
            b2Joint_WakeBodies(slot.joint);
        }
    }
    return CCB2_OK;
}

extern "C" {
uint32_t ccb2_abi_version(void) { return CCB2_ABI_VERSION; }

ccb2_status ccb2_create_world(ccb2_vec2 gravity, uint32_t capacity, ccb2_world** out) {
    if (!out || !bounded(gravity, max_speed) || capacity == 0 || capacity > max_capacity) {
        return CCB2_INVALID_ARGUMENT;
    }
    std::unique_ptr<ccb2_world> world(new (std::nothrow) ccb2_world);
    if (!world) return CCB2_CAPACITY;
    world->slots.reset(new (std::nothrow) Slot[capacity]);
    world->live_shapes.reset(new (std::nothrow) uint32_t[capacity]);
    if (!world->slots || !world->live_shapes) return CCB2_CAPACITY;
    world->id = allocate_world_id();
    if (!world->id) return CCB2_CAPACITY;
    world->capacity = capacity;
    world->free_head = 0;
    for (uint32_t i = 0; i + 1 < capacity; ++i) world->slots[i].next = i + 1;
    auto def = b2DefaultWorldDef();
    def.gravity = {gravity.x, gravity.y};
    def.workerCount = 1;
    world->native = b2CreateWorld(&def);
    if (!b2World_IsValid(world->native)) return CCB2_SOLVER_FAILURE;
    *out = world.release();
    return CCB2_OK;
}

void ccb2_destroy_world(ccb2_world** world) {
    if (!world || !*world) return;
    std::unique_ptr<ccb2_world> owned(*world);
    *world = nullptr;
    // Box2D owns all underlying bodies/shapes and releases them here.
    b2DestroyDynamicTree(owned->query_tree);
    b2DestroyWorld(owned->native);
}

ccb2_status ccb2_step(ccb2_world* world, float dt, uint32_t substeps) {
    if (!world || !std::isfinite(dt) || dt < 0.001f || dt > 0.25f || substeps == 0 || substeps > 16) {
        return CCB2_INVALID_ARGUMENT;
    }
    const auto prepared = prepare_relative_joints(world, dt);
    if (prepared != CCB2_OK) return prepared;
    b2World_Step(world->native, dt, static_cast<int>(substeps));
    world->query_dirty = true;
    if (world->event_capacity) capture_events(world);
    return CCB2_OK;
}

ccb2_status ccb2_create_body(ccb2_world* world, const ccb2_body_desc* desc, ccb2_handle* out) {
    if (!world || !desc || !out || !body_type_valid(desc->type)
        || !bounded(desc->position, max_position) || !bounded(desc->angle, 6.283186f)) {
        return CCB2_INVALID_ARGUMENT;
    }
    if (world->free_head == no_slot) return CCB2_CAPACITY;
    auto def = b2DefaultBodyDef();
    def.type = to_native_type(desc->type);
    def.position = {desc->position.x, desc->position.y};
    def.rotation = b2MakeRot(desc->angle);
    const auto native = b2CreateBody(world->native, &def);
    if (!b2Body_IsValid(native)) return CCB2_SOLVER_FAILURE;
    const auto index = take_slot(world, Kind::body);
    world->slots[index].body = native;
    *out = make_handle(world, index);
    return CCB2_OK;
}

ccb2_status ccb2_destroy_body(ccb2_world* world, ccb2_handle body) {
    if (!world) return CCB2_INVALID_ARGUMENT;
    auto* slot = lookup(world, body, Kind::body);
    if (!slot) return CCB2_INVALID_HANDLE;
    if (slot->children != 0) return CCB2_DEPENDENCY;
    const auto native = slot->body;
    release_slot(world, body.slot);
    b2DestroyBody(native);
    return CCB2_OK;
}

ccb2_status ccb2_create_circle(ccb2_world* world, ccb2_handle body, float radius, float density, ccb2_handle* out) {
    if (!extent(radius) || !density_valid(density)) return CCB2_INVALID_ARGUMENT;
    auto def = b2DefaultShapeDef();
    def.density = density;
    return create_shape(world, body, def, out, [radius](b2BodyId parent, const b2ShapeDef* def) {
        b2Circle circle{};
        circle.radius = radius;
        return b2CreateCircleShape(parent, def, &circle);
    });
}

ccb2_status ccb2_create_box(ccb2_world* world, ccb2_handle body, float half_width, float half_height, float density, ccb2_handle* out) {
    if (!extent(half_width) || !extent(half_height) || !density_valid(density)) return CCB2_INVALID_ARGUMENT;
    auto def = b2DefaultShapeDef();
    def.density = density;
    return create_shape(world, body, def, out, [half_width, half_height](b2BodyId parent, const b2ShapeDef* def) {
        const auto polygon = b2MakeBox(half_width, half_height);
        return b2CreatePolygonShape(parent, def, &polygon);
    });
}

ccb2_status ccb2_destroy_shape(ccb2_world* world, ccb2_handle shape) {
    if (!world) return CCB2_INVALID_ARGUMENT;
    auto* slot = lookup(world, shape, Kind::shape);
    if (!slot) return CCB2_INVALID_HANDLE;
    const auto native = slot->shape;
    --world->slots[slot->parent].children;
    if (slot->query_proxy >= 0) b2DestroyTreeProxy(world->query_tree, slot->query_proxy);
    remove_live_shape(world, shape.slot);
    world->query_dirty = true;
    release_slot(world, shape.slot);
    b2DestroyShape(native, true);
    return CCB2_OK;
}

ccb2_status ccb2_set_velocity(ccb2_world* world, ccb2_handle body, ccb2_vec2 velocity) {
    if (!world || !bounded(velocity, max_speed)) return CCB2_INVALID_ARGUMENT;
    auto* slot = lookup(world, body, Kind::body);
    if (!slot) return CCB2_INVALID_HANDLE;
    b2Body_SetLinearVelocity(slot->body, {velocity.x, velocity.y});
    return CCB2_OK;
}

ccb2_status ccb2_set_gravity(ccb2_world* world, ccb2_vec2 gravity) {
    if (!world || !bounded(gravity, max_speed)) return CCB2_INVALID_ARGUMENT;
    b2World_SetGravity(world->native, {gravity.x, gravity.y});
    return CCB2_OK;
}

ccb2_status ccb2_set_allow_sleep(ccb2_world* world, uint32_t enabled) {
    if (!world || enabled > 1) return CCB2_INVALID_ARGUMENT;
    b2World_EnableSleeping(world->native, enabled != 0);
    return CCB2_OK;
}

ccb2_status ccb2_set_transform(ccb2_world* world, ccb2_handle body, ccb2_vec2 position, float angle) {
    if (!world || !bounded(position, max_position) || !bounded(angle, 6.283186f)) return CCB2_INVALID_ARGUMENT;
    auto* slot = lookup(world, body, Kind::body);
    if (!slot) return CCB2_INVALID_HANDLE;
    b2Body_SetTransform(slot->body, {position.x, position.y}, b2MakeRot(angle));
    world->query_dirty = true;
    if (b2Body_GetType(slot->body) != b2_staticBody) b2Body_SetAwake(slot->body, true);
    return CCB2_OK;
}

ccb2_status ccb2_set_body_property(ccb2_world* world, ccb2_handle body, uint32_t property, float value) {
    if (!world || !std::isfinite(value)) return CCB2_INVALID_ARGUMENT;
    auto* slot = lookup(world, body, Kind::body);
    if (!slot) return CCB2_INVALID_HANDLE;
    const auto native = slot->body;
    switch (property) {
        case CCB2_BODY_ENABLED:
        case CCB2_BODY_AWAKE:
        case CCB2_BODY_ALLOW_SLEEP:
        case CCB2_BODY_FIXED_ROTATION:
        case CCB2_BODY_BULLET:
            if (value != 0.0f && value != 1.0f) return CCB2_INVALID_ARGUMENT;
            break;
        case CCB2_BODY_LINEAR_DAMPING:
        case CCB2_BODY_ANGULAR_DAMPING:
            if (value < 0.0f || value > 1000.0f) return CCB2_INVALID_ARGUMENT;
            break;
        case CCB2_BODY_GRAVITY_SCALE:
            if (!bounded(value, 100.0f)) return CCB2_INVALID_ARGUMENT;
            break;
        case CCB2_BODY_ANGULAR_VELOCITY:
            if (!bounded(value, 1000.0f)) return CCB2_INVALID_ARGUMENT;
            break;
        default: return CCB2_INVALID_ARGUMENT;
    }
    switch (property) {
        case CCB2_BODY_ENABLED:
            if (value != 0.0f) b2Body_Enable(native); else b2Body_Disable(native);
            world->query_dirty = true;
            break;
        case CCB2_BODY_AWAKE:
            if (!b2Body_IsEnabled(native) || b2Body_GetType(native) == b2_staticBody) return CCB2_DEPENDENCY;
            b2Body_SetAwake(native, value != 0.0f);
            break;
        case CCB2_BODY_ALLOW_SLEEP: b2Body_EnableSleeping(native, value != 0.0f); break;
        case CCB2_BODY_LINEAR_DAMPING: b2Body_SetLinearDamping(native, value); break;
        case CCB2_BODY_ANGULAR_DAMPING: b2Body_SetAngularDamping(native, value); break;
        case CCB2_BODY_GRAVITY_SCALE: b2Body_SetGravityScale(native, value); break;
        case CCB2_BODY_FIXED_ROTATION: {
            auto locks = b2Body_GetMotionLocks(native);
            locks.angularZ = value != 0.0f;
            b2Body_SetMotionLocks(native, locks);
            break;
        }
        case CCB2_BODY_ANGULAR_VELOCITY:
            if (!b2Body_IsEnabled(native) || b2Body_GetType(native) == b2_staticBody
                || (value != 0.0f && b2Body_GetMotionLocks(native).angularZ)) return CCB2_DEPENDENCY;
            b2Body_SetAngularVelocity(native, value);
            break;
        case CCB2_BODY_BULLET: b2Body_SetBullet(native, value != 0.0f); break;
        default: return CCB2_INVALID_ARGUMENT;
    }
    return CCB2_OK;
}

ccb2_status ccb2_read_body_properties(ccb2_world* world, ccb2_handle body, ccb2_body_properties* out) {
    if (!world || !out) return CCB2_INVALID_ARGUMENT;
    auto* slot = lookup(world, body, Kind::body);
    if (!slot) return CCB2_INVALID_HANDLE;
    const auto native = slot->body;
    *out = {
        b2Body_GetMass(native), b2Body_GetRotationalInertia(native), b2Body_GetAngularVelocity(native),
        b2Body_IsEnabled(native) ? 1u : 0u, b2Body_IsAwake(native) ? 1u : 0u,
        b2Body_IsSleepingEnabled(native) ? 1u : 0u, b2Body_GetMotionLocks(native).angularZ ? 1u : 0u,
        b2Body_IsBullet(native) ? 1u : 0u, b2Body_GetLinearDamping(native),
        b2Body_GetAngularDamping(native), b2Body_GetGravityScale(native)
    };
    return CCB2_OK;
}

ccb2_status ccb2_apply_body_action(ccb2_world* world, ccb2_handle body, uint32_t action,
    ccb2_vec2 value, ccb2_vec2 point, uint32_t wake) {
    constexpr float max_action = 1000000.0f;
    if (!world || action > CCB2_ANGULAR_IMPULSE || wake > 1
        || !bounded(value, max_action) || !bounded(point, max_position)) return CCB2_INVALID_ARGUMENT;
    const bool at_point = action == CCB2_FORCE_AT_POINT || action == CCB2_IMPULSE_AT_POINT;
    const bool angular = action == CCB2_TORQUE || action == CCB2_ANGULAR_IMPULSE;
    if ((!at_point && (point.x != 0 || point.y != 0)) || (angular && value.y != 0)) return CCB2_INVALID_ARGUMENT;
    auto* slot = lookup(world, body, Kind::body);
    if (!slot) return CCB2_INVALID_HANDLE;
    const auto native = slot->body;
    if (!b2Body_IsEnabled(native) || b2Body_GetType(native) != b2_dynamicBody) return CCB2_DEPENDENCY;
    switch (action) {
        case CCB2_FORCE_AT_POINT: b2Body_ApplyForce(native, {value.x, value.y}, {point.x, point.y}, wake != 0); break;
        case CCB2_FORCE_AT_CENTER: b2Body_ApplyForceToCenter(native, {value.x, value.y}, wake != 0); break;
        case CCB2_TORQUE: b2Body_ApplyTorque(native, value.x, wake != 0); break;
        case CCB2_IMPULSE_AT_POINT: b2Body_ApplyLinearImpulse(native, {value.x, value.y}, {point.x, point.y}, wake != 0); break;
        case CCB2_IMPULSE_AT_CENTER: b2Body_ApplyLinearImpulseToCenter(native, {value.x, value.y}, wake != 0); break;
        case CCB2_ANGULAR_IMPULSE: b2Body_ApplyAngularImpulse(native, value.x, wake != 0); break;
        default: return CCB2_INVALID_ARGUMENT;
    }
    return CCB2_OK;
}

ccb2_status ccb2_query_body_vector(ccb2_world* world, ccb2_handle body, uint32_t query,
    ccb2_vec2 input, ccb2_vec2* out) {
    if (!world || !out || query > CCB2_WORLD_POINT_VELOCITY || !bounded(input, max_position)) return CCB2_INVALID_ARGUMENT;
    if ((query == CCB2_LOCAL_CENTER || query == CCB2_WORLD_CENTER) && (input.x != 0 || input.y != 0)) return CCB2_INVALID_ARGUMENT;
    auto* slot = lookup(world, body, Kind::body);
    if (!slot) return CCB2_INVALID_HANDLE;
    const auto native = slot->body;
    ccb2_vec2 result{};
    const auto project = [](auto v) -> ccb2_vec2 { return {static_cast<float>(v.x), static_cast<float>(v.y)}; };
    switch (query) {
        case CCB2_LOCAL_VECTOR: result = project(b2Body_GetLocalVector(native, {input.x, input.y})); break;
        case CCB2_WORLD_VECTOR: result = project(b2Body_GetWorldVector(native, {input.x, input.y})); break;
        case CCB2_LOCAL_POINT: result = project(b2Body_GetLocalPoint(native, {input.x, input.y})); break;
        case CCB2_WORLD_POINT: result = project(b2Body_GetWorldPoint(native, {input.x, input.y})); break;
        case CCB2_LOCAL_CENTER: result = project(b2Body_GetLocalCenter(native)); break;
        case CCB2_WORLD_CENTER: result = project(b2Body_GetWorldCenter(native)); break;
        case CCB2_WORLD_POINT_VELOCITY: result = project(b2Body_GetWorldPointVelocity(native, {input.x, input.y})); break;
        default: return CCB2_INVALID_ARGUMENT;
    }
    if (!std::isfinite(result.x) || !std::isfinite(result.y)) return CCB2_SOLVER_FAILURE;
    *out = result;
    return CCB2_OK;
}

ccb2_status ccb2_set_body_type(ccb2_world* world, ccb2_handle body, uint32_t type) {
    if (!world || type > CCB2_DYNAMIC) return CCB2_INVALID_ARGUMENT;
    auto* slot = lookup(world, body, Kind::body);
    if (!slot) return CCB2_INVALID_HANDLE;
    b2Body_SetType(slot->body, to_native_type(static_cast<ccb2_body_type>(type)));
    world->query_dirty = true;
    return CCB2_OK;
}

static ccb2_status create_configured_shape(ccb2_world* world, ccb2_handle body, const ccb2_shape_desc* desc, ccb2_handle* out, bool sensor) {
    // Limit the complete local geometry, not only its center.
    if (!desc || !world || !out || desc->kind > CCB2_BOX || !extent(desc->half_extent.x)
        || !bounded(desc->center, max_extent) || !std::isfinite(desc->density) || desc->density < 0 || desc->density > 10000
        || !std::isfinite(desc->friction) || desc->friction < 0 || desc->friction > 10
        || !std::isfinite(desc->restitution) || desc->restitution < 0 || desc->restitution > 1) return CCB2_INVALID_ARGUMENT;
    if (desc->kind == CCB2_CIRCLE ? desc->half_extent.y != 0 : !extent(desc->half_extent.y)) return CCB2_INVALID_ARGUMENT;
    const float vertical = desc->kind == CCB2_CIRCLE ? desc->half_extent.x : desc->half_extent.y;
    if (std::abs(desc->center.x) + desc->half_extent.x > max_extent
        || std::abs(desc->center.y) + vertical > max_extent) return CCB2_INVALID_ARGUMENT;

    auto def = b2DefaultShapeDef();
    def.density = desc->density;
    def.isSensor = sensor;
    def.material.friction = desc->friction;
    def.material.restitution = desc->restitution;
    const b2Vec2 center{desc->center.x, desc->center.y};
    if (desc->kind == CCB2_CIRCLE) {
        b2Circle circle{};
        circle.center = center;
        circle.radius = desc->half_extent.x;
        return create_shape(world, body, def, out, [&circle](b2BodyId parent, const b2ShapeDef* shape_def) {
            return b2CreateCircleShape(parent, shape_def, &circle);
        });
    }
    const auto polygon = b2MakeOffsetBox(desc->half_extent.x, desc->half_extent.y, center, b2MakeRot(0));
    return create_shape(world, body, def, out, [&polygon](b2BodyId parent, const b2ShapeDef* shape_def) {
        return b2CreatePolygonShape(parent, shape_def, &polygon);
    });
}

ccb2_status ccb2_create_configured_shape(ccb2_world* world, ccb2_handle body, const ccb2_shape_desc* desc, ccb2_handle* out) {
    return create_configured_shape(world, body, desc, out, false);
}

ccb2_status ccb2_create_sensor_shape(ccb2_world* world, ccb2_handle body, const ccb2_shape_desc* desc, ccb2_handle* out) {
    return create_configured_shape(world, body, desc, out, true);
}

ccb2_status ccb2_enable_step_events(ccb2_world* world, uint32_t capacity) {
    if (!world || capacity == 0 || capacity > CCB2_MAX_STEP_EVENTS) return CCB2_INVALID_ARGUMENT;
    if (world->event_capacity) return CCB2_DEPENDENCY;
    for (uint32_t i = 0; i < world->capacity; ++i) {
        if (world->slots[i].kind == Kind::shape) return CCB2_DEPENDENCY;
    }
    std::unique_ptr<ccb2_step_event[]> events(new (std::nothrow) ccb2_step_event[capacity]);
    std::unique_ptr<ccb2_contact_manifold[]> manifolds(new (std::nothrow) ccb2_contact_manifold[capacity]);
    if (!events || !manifolds) return CCB2_CAPACITY;
    world->events = std::move(events);
    world->manifolds = std::move(manifolds);
    world->event_capacity = capacity;
    return CCB2_OK;
}

ccb2_status ccb2_step_event_count(ccb2_world* world, uint32_t* out) {
    if (!world || !out) return CCB2_INVALID_ARGUMENT;
    if (!world->event_capacity) return CCB2_DEPENDENCY;
    if (world->event_overflow) return CCB2_CAPACITY;
    *out = world->event_count;
    return CCB2_OK;
}

ccb2_status ccb2_read_step_events(ccb2_world* world, ccb2_step_event* out, uint32_t capacity) {
    uint32_t count = 0;
    const auto code = ccb2_step_event_count(world, &count);
    if (code != CCB2_OK) return code;
    if (capacity < count) return CCB2_CAPACITY;
    if (count && !out) return CCB2_INVALID_ARGUMENT;
    for (uint32_t i = 0; i < count; ++i) out[i] = world->events[i];
    return CCB2_OK;
}

ccb2_status ccb2_read_step_manifolds(ccb2_world* world, ccb2_contact_manifold* out, uint32_t capacity) {
    uint32_t count = 0;
    const auto code = ccb2_step_event_count(world, &count);
    if (code != CCB2_OK) return code;
    if (capacity < count) return CCB2_CAPACITY;
    if (count && !out) return CCB2_INVALID_ARGUMENT;
    for (uint32_t i = 0; i < count; ++i) out[i] = world->manifolds[i];
    return CCB2_OK;
}

ccb2_status ccb2_read_shape_material(ccb2_world* world, ccb2_handle shape, ccb2_shape_material* out) {
    if (!world || !out) return CCB2_INVALID_ARGUMENT;
    auto* slot = lookup(world, shape, Kind::shape);
    if (!slot) return CCB2_INVALID_HANDLE;
    *out = {b2Shape_GetDensity(slot->shape), b2Shape_GetFriction(slot->shape), b2Shape_GetRestitution(slot->shape)};
    return CCB2_OK;
}

ccb2_status ccb2_set_shape_filter(ccb2_world* world, ccb2_handle shape, ccb2_shape_filter filter) {
    if (!world || filter.category_bits == 0
        || (filter.category_bits & (filter.category_bits - 1u)) != 0) return CCB2_INVALID_ARGUMENT;
    auto* slot = lookup(world, shape, Kind::shape);
    if (!slot) return CCB2_INVALID_HANDLE;
    b2Filter native{};
    native.categoryBits = static_cast<uint64_t>(filter.category_bits);
    native.maskBits = static_cast<uint64_t>(filter.mask_bits);
    native.groupIndex = 0;
    b2Shape_SetFilter(slot->shape, native);
    world->query_dirty = true;
    return CCB2_OK;
}

ccb2_status ccb2_read_shape_filter(ccb2_world* world, ccb2_handle shape, ccb2_shape_filter* out) {
    if (!world || !out) return CCB2_INVALID_ARGUMENT;
    auto* slot = lookup(world, shape, Kind::shape);
    if (!slot) return CCB2_INVALID_HANDLE;
    const auto native = b2Shape_GetFilter(slot->shape);
    // Existing low-level shapes can retain the upstream default 64-bit mask.
    // This API deliberately exposes only the Cocos 32-bit projection.
    *out = {static_cast<uint32_t>(native.categoryBits), static_cast<uint32_t>(native.maskBits)};
    return CCB2_OK;
}

} // extern C

namespace {
bool same_bounds(b2AABB a, b2AABB b) {
    return a.lowerBound.x == b.lowerBound.x && a.lowerBound.y == b.lowerBound.y
        && a.upperBound.x == b.upperBound.x && a.upperBound.y == b.upperBound.y;
}

bool valid_bounds(b2AABB a) {
    return std::isfinite(a.lowerBound.x) && std::isfinite(a.lowerBound.y)
        && std::isfinite(a.upperBound.x) && std::isfinite(a.upperBound.y)
        && a.lowerBound.x <= a.upperBound.x && a.lowerBound.y <= a.upperBound.y;
}

bool query_enabled(const Slot& slot) {
    return slot.kind == Kind::shape && b2Shape_IsValid(slot.shape)
        && b2Body_IsEnabled(b2Shape_GetBody(slot.shape));
}

// A separate category-only tree, not the solver's bilateral collision filter.
// Refresh lazily after mutations or step; unchanged proxies are not moved.
// Uses public shape bounds (same bounds as the reference AABB query).
ccb2_status refresh_query_tree(ccb2_world* world, ccb2_query_stats& stats) {
    if (!world->query_dirty) return CCB2_OK;
    if (!world->query_tree) world->query_tree = b2CreateDynamicTree(16);
    if (!world->query_tree) return CCB2_CAPACITY;
    for (uint32_t position = 0; position < world->live_shape_count; ++position) {
        ++stats.refresh_slots;
        const uint32_t i = world->live_shapes[position];
        auto& slot = world->slots[i];
        if (slot.kind != Kind::shape || slot.live_shape_index != position) return CCB2_SOLVER_FAILURE;
        if (!query_enabled(slot)) {
            if (slot.query_proxy >= 0) {
                b2DestroyTreeProxy(world->query_tree, slot.query_proxy);
                slot.query_proxy = -1;
            }
            continue;
        }
        const auto bounds = b2Shape_GetBounds(slot.shape);
        if (!valid_bounds(bounds)) return CCB2_SOLVER_FAILURE;
        const auto category = b2Shape_GetFilter(slot.shape).categoryBits;
        if (slot.query_proxy < 0) {
            slot.query_proxy = b2CreateTreeProxy(world->query_tree, bounds, category, i);
        } else {
            if (!same_bounds(bounds, b2DynamicTree_GetProxyBounds(world->query_tree, slot.query_proxy))) {
                b2DynamicTree_MoveProxy(world->query_tree, slot.query_proxy, bounds);
            }
            if (category != b2DynamicTree_GetCategoryBits(world->query_tree, slot.query_proxy)) {
                b2DynamicTree_SetCategoryBits(world->query_tree, slot.query_proxy, category);
            }
        }
    }
    world->query_dirty = false;
    return CCB2_OK;
}

struct Query {
    ccb2_world* world;
    uint32_t kind;
    ccb2_vec2 a, b;
    uint32_t mask;
    ccb2_query_hit* out;
    uint32_t capacity;
    uint32_t size = 0;
    ccb2_status status = CCB2_OK;
    ccb2_query_stats stats{};
};

bool evaluate_query_candidate(Query& q, uint32_t i) {
    ++q.stats.candidates;
    const auto& slot = q.world->slots[i];
    if (!query_enabled(slot) || !(b2Shape_GetFilter(slot.shape).categoryBits & static_cast<uint64_t>(q.mask))) return true;
    const auto shape = slot.shape;
    ccb2_query_hit hit{};
    hit.shape = make_handle(q.world, i);
    if (q.kind == CCB2_RAY) {
        if (b2Shape_TestPoint(shape, {q.a.x, q.a.y})) return true;
        const auto result = b2Shape_CastRay(shape, {q.a.x, q.a.y}, {q.b.x - q.a.x, q.b.y - q.a.y});
        if (!result.hit || result.fraction <= 0) return true;
        hit.point = {static_cast<float>(result.point.x), static_cast<float>(result.point.y)};
        hit.normal = {result.normal.x, result.normal.y};
        hit.fraction = result.fraction;
        const float n2 = hit.normal.x * hit.normal.x + hit.normal.y * hit.normal.y;
        if (!std::isfinite(hit.point.x) || !std::isfinite(hit.point.y) || !std::isfinite(n2)
            || std::abs(n2 - 1.0f) > 0.01f || !std::isfinite(hit.fraction) || hit.fraction > 1) {
            q.status = CCB2_SOLVER_FAILURE;
            return false;
        }
    } else if (q.kind == CCB2_POINT) {
        if (!b2Shape_TestPoint(shape, {q.a.x, q.a.y})) return true;
    } else {
        const auto bounds = b2Shape_GetBounds(shape);
        if (bounds.upperBound.x < q.a.x || bounds.upperBound.y < q.a.y
            || bounds.lowerBound.x > q.b.x || bounds.lowerBound.y > q.b.y) return true;
    }
    if (q.size == q.capacity) {
        q.status = CCB2_CAPACITY;
        return false;
    }
    q.out[q.size++] = hit;
    return true;
}

bool query_tree_candidate(int proxy, uint64_t user, void* context) {
    auto& q = *static_cast<Query*>(context);
    if (user >= q.world->capacity || q.world->slots[user].query_proxy != proxy) {
        q.status = CCB2_SOLVER_FAILURE;
        return false;
    }
    return evaluate_query_candidate(q, static_cast<uint32_t>(user));
}
float query_tree_ray(const b2RayCastInput* input, int proxy, uint64_t user, void* context) {
    return query_tree_candidate(proxy, user, context) ? input->maxFraction : 0.0f;
}
}

extern "C" {
ccb2_status ccb2_query_shapes_profile(ccb2_world* world, uint32_t kind, ccb2_vec2 a, ccb2_vec2 b,
    uint32_t mask, ccb2_query_hit* out, uint32_t capacity, uint32_t* count,
    uint32_t reference_scan, ccb2_query_stats* stats) {
    if (!world || !out || !count || !stats || reference_scan > 1 || !capacity
        || capacity > CCB2_MAX_QUERY_HITS || kind > CCB2_AABB
        || !bounded(a, max_position) || !bounded(b, max_position)) return CCB2_INVALID_ARGUMENT;
    if (kind == CCB2_AABB && (a.x > b.x || a.y > b.y)) return CCB2_INVALID_ARGUMENT;
    if (kind == CCB2_POINT && (b.x != 0 || b.y != 0)) return CCB2_INVALID_ARGUMENT;
    Query q{world, kind, a, b, mask, out, capacity};
    if (mask && !(kind == CCB2_RAY && a.x == b.x && a.y == b.y)) {
        if (reference_scan) {
            for (uint32_t i = 0; i < world->capacity; ++i) {
                if (!evaluate_query_candidate(q, i)) break;
            }
        } else {
            const auto code = refresh_query_tree(world, q.stats);
            if (code != CCB2_OK) return code;
            b2TreeStats traversal{};
            if (kind == CCB2_RAY) {
                const b2RayCastInput input{{a.x, a.y}, {b.x-a.x, b.y-a.y}, 1.0f};
                traversal = b2DynamicTree_CastRay(world->query_tree, &input, mask, query_tree_ray, &q);
            } else {
                const b2AABB bounds{{a.x, a.y}, kind == CCB2_POINT ? b2Vec2{a.x,a.y} : b2Vec2{b.x,b.y}};
                traversal = b2DynamicTree_OverlapAABB(world->query_tree, bounds, mask, query_tree_candidate, &q);
            }
            q.stats.node_visits = static_cast<uint32_t>(traversal.nodeVisits);
        }
    }
    if (q.status != CCB2_OK) return q.status;
    // Preserve the original slot order (including equal-fraction tie order).
    std::sort(out, out + q.size, [](const ccb2_query_hit& x, const ccb2_query_hit& y) {
        return x.shape.slot < y.shape.slot;
    });
    *count = q.size;
    *stats = q.stats;
    return CCB2_OK;
}

ccb2_status ccb2_query_shapes(ccb2_world* world, uint32_t kind, ccb2_vec2 a, ccb2_vec2 b,
    uint32_t mask, ccb2_query_hit* out, uint32_t capacity, uint32_t* count) {
    ccb2_query_stats stats{};
    return ccb2_query_shapes_profile(world, kind, a, b, mask, out, capacity, count, 0, &stats);
}

// All joint types share the same validation and dependency publication.
// Call only while the world is idle, with capacity preflight before solver creation.
static ccb2_status validate_joint_endpoints(ccb2_world* world, ccb2_handle body_a, ccb2_handle body_b,
    Slot*& a, Slot*& b) {
    a = lookup(world, body_a, Kind::body);
    b = lookup(world, body_b, Kind::body);
    if (!a || !b) return CCB2_INVALID_HANDLE;
    if (a == b) return CCB2_INVALID_ARGUMENT;
    if (!b2Body_IsEnabled(a->body) || !b2Body_IsEnabled(b->body)
        || (b2Body_GetType(a->body) != b2_dynamicBody && b2Body_GetType(b->body) != b2_dynamicBody)) {
        return CCB2_DEPENDENCY;
    }
    return world->free_head == no_slot ? CCB2_CAPACITY : CCB2_OK;
}

static ccb2_status publish_joint(ccb2_world* world, ccb2_handle body_a, ccb2_handle body_b,
    b2JointId native, JointKind kind, ccb2_handle* out) {
    if (!b2Joint_IsValid(native)) return CCB2_SOLVER_FAILURE;
    const auto index = take_slot(world, Kind::joint);
    auto& slot = world->slots[index];
    slot.joint = native;
    slot.joint_kind = kind;
    slot.parent = body_a.slot;
    slot.second_parent = body_b.slot;
    ++world->slots[slot.parent].children;
    ++world->slots[slot.second_parent].children;
    *out = make_handle(world, index);
    return CCB2_OK;
}

static bool spring_tuning_valid(const ccb2_spring_tuning* tuning) {
    return tuning && std::isfinite(tuning->frequency) && tuning->frequency >= 0 && tuning->frequency <= 1000
        && std::isfinite(tuning->damping_ratio) && tuning->damping_ratio >= 0 && tuning->damping_ratio <= 10;
}

static ccb2_status create_distance_constraint(ccb2_world* world, ccb2_handle body_a, ccb2_handle body_b,
    const ccb2_distance_joint_desc* desc, ccb2_handle* out, bool rope, const ccb2_spring_tuning* tuning = nullptr) {
    if (!world || !desc || !out || !bounded(desc->local_anchor_a, max_extent)
        || !bounded(desc->local_anchor_b, max_extent) || !joint_length_valid(desc->length)
        || desc->collide_connected > 1) return CCB2_INVALID_ARGUMENT;
    Slot* a = nullptr;
    Slot* b = nullptr;
    const auto endpoints = validate_joint_endpoints(world, body_a, body_b, a, b);
    if (endpoints != CCB2_OK) return endpoints;

    auto def = b2DefaultDistanceJointDef();
    def.base.bodyIdA = a->body;
    def.base.bodyIdB = b->body;
    def.base.localFrameA.p = {desc->local_anchor_a.x, desc->local_anchor_a.y};
    def.base.localFrameB.p = {desc->local_anchor_b.x, desc->local_anchor_b.y};
    def.base.collideConnected = desc->collide_connected != 0;
    def.length = desc->length;
    // Limits are active only in spring mode. Zero Hertz disables the
    // restoring spring, leaving a unilateral maximum-length constraint
    // (and Box2D's minimum stable separation), not a rigid rod.
    def.enableSpring = rope || (tuning && tuning->frequency > 0);
    def.hertz = tuning ? tuning->frequency : 0.0f;
    if (tuning) def.dampingRatio = tuning->damping_ratio;
    def.enableLimit = rope;
    if (rope) {
        def.minLength = 0.0f;
        def.maxLength = desc->length;
    }
    def.enableMotor = false;
    const auto kind = rope ? JointKind::rope : tuning ? JointKind::spring : JointKind::distance;
    return publish_joint(world, body_a, body_b, b2CreateDistanceJoint(world->native, &def), kind, out);
}

ccb2_status ccb2_create_distance_joint(ccb2_world* world, ccb2_handle body_a, ccb2_handle body_b,
    const ccb2_distance_joint_desc* desc, ccb2_handle* out) {
    return create_distance_constraint(world, body_a, body_b, desc, out, false);
}

ccb2_status ccb2_create_rope_joint(ccb2_world* world, ccb2_handle body_a, ccb2_handle body_b,
    const ccb2_distance_joint_desc* desc, ccb2_handle* out) {
    return create_distance_constraint(world, body_a, body_b, desc, out, true);
}

ccb2_status ccb2_create_spring_joint(ccb2_world* world, ccb2_handle body_a, ccb2_handle body_b,
    const ccb2_distance_joint_desc* desc, const ccb2_spring_tuning* tuning, ccb2_handle* out) {
    if (!spring_tuning_valid(tuning)) return CCB2_INVALID_ARGUMENT;
    return create_distance_constraint(world, body_a, body_b, desc, out, false, tuning);
}

ccb2_status ccb2_set_spring_tuning(ccb2_world* world, ccb2_handle joint, const ccb2_spring_tuning* tuning) {
    if (!world || !spring_tuning_valid(tuning)) return CCB2_INVALID_ARGUMENT;
    auto* slot = lookup(world, joint, Kind::joint);
    if (!slot || slot->joint_kind != JointKind::spring) return CCB2_INVALID_HANDLE;
    if (!b2Joint_IsValid(slot->joint)) return CCB2_SOLVER_FAILURE;
    b2DistanceJoint_SetSpringHertz(slot->joint, tuning->frequency);
    b2DistanceJoint_SetSpringDampingRatio(slot->joint, tuning->damping_ratio);
    b2DistanceJoint_EnableSpring(slot->joint, tuning->frequency > 0);
    b2Joint_WakeBodies(slot->joint);
    return CCB2_OK;
}

ccb2_status ccb2_read_spring_tuning(ccb2_world* world, ccb2_handle joint, ccb2_spring_tuning* out) {
    if (!world || !out) return CCB2_INVALID_ARGUMENT;
    auto* slot = lookup(world, joint, Kind::joint);
    if (!slot || slot->joint_kind != JointKind::spring) return CCB2_INVALID_HANDLE;
    if (!b2Joint_IsValid(slot->joint)) return CCB2_SOLVER_FAILURE;
    const ccb2_spring_tuning state{b2DistanceJoint_GetSpringHertz(slot->joint),
        b2DistanceJoint_GetSpringDampingRatio(slot->joint)};
    if (!spring_tuning_valid(&state)) return CCB2_SOLVER_FAILURE;
    *out = state;
    return CCB2_OK;
}

static bool revolute_settings_valid(const ccb2_revolute_settings* settings) {
    constexpr float angle_limit = 0.99f * 3.14159265358979323846f;
    return settings && settings->enable_limit <= 1 && settings->enable_motor <= 1
        && bounded(settings->lower_angle, angle_limit) && bounded(settings->upper_angle, angle_limit)
        && settings->lower_angle <= settings->upper_angle
        && bounded(settings->motor_speed, max_speed) && std::isfinite(settings->max_motor_torque)
        && settings->max_motor_torque >= 0 && settings->max_motor_torque <= 1000000.0f;
}

ccb2_status ccb2_create_revolute_joint(ccb2_world* world, ccb2_handle body_a, ccb2_handle body_b,
    const ccb2_revolute_joint_desc* desc, ccb2_handle* out) {
    if (!world || !desc || !out || !bounded(desc->local_anchor_a, max_extent)
        || !bounded(desc->local_anchor_b, max_extent) || desc->collide_connected > 1
        || !revolute_settings_valid(&desc->settings)) return CCB2_INVALID_ARGUMENT;
    Slot* a = nullptr;
    Slot* b = nullptr;
    const auto endpoints = validate_joint_endpoints(world, body_a, body_b, a, b);
    if (endpoints != CCB2_OK) return endpoints;

    auto def = b2DefaultRevoluteJointDef();
    def.base.bodyIdA = a->body;
    def.base.bodyIdB = b->body;
    def.base.localFrameA.p = {desc->local_anchor_a.x, desc->local_anchor_a.y};
    def.base.localFrameB.p = {desc->local_anchor_b.x, desc->local_anchor_b.y};
    def.base.localFrameA.q = b2MakeRot(0.0f);
    def.base.localFrameB.q = b2MakeRot(0.0f);
    def.base.collideConnected = desc->collide_connected != 0;
    def.enableSpring = false;
    const auto& settings = desc->settings;
    def.enableLimit = settings.enable_limit != 0;
    def.lowerAngle = settings.lower_angle;
    def.upperAngle = settings.upper_angle;
    def.enableMotor = settings.enable_motor != 0;
    def.motorSpeed = settings.motor_speed;
    def.maxMotorTorque = settings.max_motor_torque;
    return publish_joint(world, body_a, body_b, b2CreateRevoluteJoint(world->native, &def), JointKind::revolute, out);
}

ccb2_status ccb2_set_revolute_settings(ccb2_world* world, ccb2_handle joint, const ccb2_revolute_settings* settings) {
    if (!world || !revolute_settings_valid(settings)) return CCB2_INVALID_ARGUMENT;
    auto* slot = lookup(world, joint, Kind::joint);
    if (!slot || slot->joint_kind != JointKind::revolute) return CCB2_INVALID_HANDLE;
    if (!b2Joint_IsValid(slot->joint)) return CCB2_SOLVER_FAILURE;
    const auto native = slot->joint;
    // Validate the entire descriptor before changing any solver properties.
    b2RevoluteJoint_SetLimits(native, settings->lower_angle, settings->upper_angle);
    b2RevoluteJoint_EnableLimit(native, settings->enable_limit != 0);
    b2RevoluteJoint_SetTargetMotorSpeed(native, settings->motor_speed);
    b2RevoluteJoint_SetMaxMotorTorque(native, settings->max_motor_torque);
    b2RevoluteJoint_EnableMotor(native, settings->enable_motor != 0);
    b2Joint_WakeBodies(native);
    return CCB2_OK;
}

ccb2_status ccb2_read_revolute_state(ccb2_world* world, ccb2_handle joint, ccb2_revolute_state* out) {
    if (!world || !out) return CCB2_INVALID_ARGUMENT;
    auto* slot = lookup(world, joint, Kind::joint);
    if (!slot || slot->joint_kind != JointKind::revolute) return CCB2_INVALID_HANDLE;
    if (!b2Joint_IsValid(slot->joint)) return CCB2_SOLVER_FAILURE;
    const auto native = slot->joint;
    const ccb2_revolute_state state{
        {b2RevoluteJoint_IsLimitEnabled(native) ? 1u : 0u,
            b2RevoluteJoint_GetLowerLimit(native), b2RevoluteJoint_GetUpperLimit(native),
            b2RevoluteJoint_IsMotorEnabled(native) ? 1u : 0u,
            b2RevoluteJoint_GetTargetMotorSpeed(native), b2RevoluteJoint_GetMaxMotorTorque(native)},
        b2RevoluteJoint_GetCurrentAngle(native), b2RevoluteJoint_GetCurrentSpeed(native),
        b2RevoluteJoint_GetCurrentMotorTorque(native)
    };
    if (!revolute_settings_valid(&state.settings) || !std::isfinite(state.current_angle)
        || !std::isfinite(state.current_speed) || !std::isfinite(state.current_motor_torque)) return CCB2_SOLVER_FAILURE;
    *out = state;
    return CCB2_OK;
}

static bool prismatic_settings_valid(const ccb2_prismatic_settings* settings) {
    constexpr float max_translation = 1000.0f;
    return settings && settings->enable_limit <= 1 && settings->enable_motor <= 1
        && bounded(settings->lower_translation, max_translation)
        && bounded(settings->upper_translation, max_translation)
        && settings->lower_translation <= settings->upper_translation
        && bounded(settings->motor_speed, max_speed) && std::isfinite(settings->max_motor_force)
        && settings->max_motor_force >= 0 && settings->max_motor_force <= 1000000.0f;
}

ccb2_status ccb2_create_prismatic_joint(ccb2_world* world, ccb2_handle body_a, ccb2_handle body_b,
    const ccb2_prismatic_joint_desc* desc, ccb2_handle* out) {
    constexpr float pi = 3.14159265358979323846f;
    if (!world || !desc || !out || !bounded(desc->local_anchor_a, max_extent)
        || !bounded(desc->local_anchor_b, max_extent) || !bounded(desc->local_axis_angle, pi)
        || desc->collide_connected > 1 || !prismatic_settings_valid(&desc->settings)) return CCB2_INVALID_ARGUMENT;
    Slot* a = nullptr;
    Slot* b = nullptr;
    const auto endpoints = validate_joint_endpoints(world, body_a, body_b, a, b);
    if (endpoints != CCB2_OK) return endpoints;

    auto def = b2DefaultPrismaticJointDef();
    def.base.bodyIdA = a->body;
    def.base.bodyIdB = b->body;
    def.base.localFrameA.p = {desc->local_anchor_a.x, desc->local_anchor_a.y};
    def.base.localFrameB.p = {desc->local_anchor_b.x, desc->local_anchor_b.y};
    // Both frames use the same local rotation so their relative rotation is
    // zero when the bodies align. Frame A's x-axis is the translation axis.
    const auto axis = b2MakeRot(desc->local_axis_angle);
    def.base.localFrameA.q = axis;
    def.base.localFrameB.q = axis;
    def.base.collideConnected = desc->collide_connected != 0;
    def.enableSpring = false;
    const auto& settings = desc->settings;
    def.enableLimit = settings.enable_limit != 0;
    def.lowerTranslation = settings.lower_translation;
    def.upperTranslation = settings.upper_translation;
    def.enableMotor = settings.enable_motor != 0;
    def.motorSpeed = settings.motor_speed;
    def.maxMotorForce = settings.max_motor_force;
    return publish_joint(world, body_a, body_b, b2CreatePrismaticJoint(world->native, &def), JointKind::prismatic, out);
}

ccb2_status ccb2_set_prismatic_settings(ccb2_world* world, ccb2_handle joint, const ccb2_prismatic_settings* settings) {
    if (!world || !prismatic_settings_valid(settings)) return CCB2_INVALID_ARGUMENT;
    auto* slot = lookup(world, joint, Kind::joint);
    if (!slot || slot->joint_kind != JointKind::prismatic) return CCB2_INVALID_HANDLE;
    if (!b2Joint_IsValid(slot->joint)) return CCB2_SOLVER_FAILURE;
    const auto native = slot->joint;
    b2PrismaticJoint_SetLimits(native, settings->lower_translation, settings->upper_translation);
    b2PrismaticJoint_EnableLimit(native, settings->enable_limit != 0);
    b2PrismaticJoint_SetTargetMotorSpeed(native, settings->motor_speed);
    b2PrismaticJoint_SetMaxMotorForce(native, settings->max_motor_force);
    b2PrismaticJoint_EnableMotor(native, settings->enable_motor != 0);
    b2Joint_WakeBodies(native);
    return CCB2_OK;
}

ccb2_status ccb2_read_prismatic_state(ccb2_world* world, ccb2_handle joint, ccb2_prismatic_state* out) {
    if (!world || !out) return CCB2_INVALID_ARGUMENT;
    auto* slot = lookup(world, joint, Kind::joint);
    if (!slot || slot->joint_kind != JointKind::prismatic) return CCB2_INVALID_HANDLE;
    if (!b2Joint_IsValid(slot->joint)) return CCB2_SOLVER_FAILURE;
    const auto native = slot->joint;
    const ccb2_prismatic_state state{
        {b2PrismaticJoint_IsLimitEnabled(native) ? 1u : 0u,
            b2PrismaticJoint_GetLowerLimit(native), b2PrismaticJoint_GetUpperLimit(native),
            b2PrismaticJoint_IsMotorEnabled(native) ? 1u : 0u,
            b2PrismaticJoint_GetTargetMotorSpeed(native), b2PrismaticJoint_GetMaxMotorForce(native)},
        b2PrismaticJoint_GetCurrentTranslation(native), b2PrismaticJoint_GetCurrentSpeed(native),
        b2PrismaticJoint_GetCurrentMotorForce(native)
    };
    if (!prismatic_settings_valid(&state.settings) || !std::isfinite(state.current_translation)
        || !std::isfinite(state.current_speed) || !std::isfinite(state.current_motor_force)) return CCB2_SOLVER_FAILURE;
    *out = state;
    return CCB2_OK;
}

static bool weld_tuning_valid(const ccb2_weld_tuning* tuning) {
    return tuning && std::isfinite(tuning->linear_frequency)
        && tuning->linear_frequency >= 0 && tuning->linear_frequency <= 1000
        && std::isfinite(tuning->angular_frequency)
        && tuning->angular_frequency >= 0 && tuning->angular_frequency <= 1000
        && std::isfinite(tuning->linear_damping_ratio)
        && tuning->linear_damping_ratio >= 0 && tuning->linear_damping_ratio <= 10
        && std::isfinite(tuning->angular_damping_ratio)
        && tuning->angular_damping_ratio >= 0 && tuning->angular_damping_ratio <= 10;
}

ccb2_status ccb2_create_weld_joint(ccb2_world* world, ccb2_handle body_a, ccb2_handle body_b,
    const ccb2_weld_joint_desc* desc, ccb2_handle* out) {
    if (!world || !desc || !out || !bounded(desc->local_anchor_a, max_extent)
        || !bounded(desc->local_anchor_b, max_extent) || desc->collide_connected > 1
        || !weld_tuning_valid(&desc->tuning)) return CCB2_INVALID_ARGUMENT;
    Slot* a = nullptr;
    Slot* b = nullptr;
    const auto endpoints = validate_joint_endpoints(world, body_a, body_b, a, b);
    if (endpoints != CCB2_OK) return endpoints;

    auto def = b2DefaultWeldJointDef();
    def.base.bodyIdA = a->body;
    def.base.bodyIdB = b->body;
    def.base.localFrameA.p = {desc->local_anchor_a.x, desc->local_anchor_a.y};
    def.base.localFrameB.p = {desc->local_anchor_b.x, desc->local_anchor_b.y};
    // Cocos legacy referenceAngle is zero, not the initial relative angle.
    def.base.localFrameA.q = b2MakeRot(0.0f);
    def.base.localFrameB.q = b2MakeRot(0.0f);
    def.base.collideConnected = desc->collide_connected != 0;
    def.linearHertz = desc->tuning.linear_frequency;
    def.linearDampingRatio = desc->tuning.linear_damping_ratio;
    def.angularHertz = desc->tuning.angular_frequency;
    def.angularDampingRatio = desc->tuning.angular_damping_ratio;
    return publish_joint(world, body_a, body_b, b2CreateWeldJoint(world->native, &def), JointKind::weld, out);
}

ccb2_status ccb2_set_weld_tuning(ccb2_world* world, ccb2_handle joint, const ccb2_weld_tuning* tuning) {
    if (!world || !weld_tuning_valid(tuning)) return CCB2_INVALID_ARGUMENT;
    auto* slot = lookup(world, joint, Kind::joint);
    if (!slot || slot->joint_kind != JointKind::weld) return CCB2_INVALID_HANDLE;
    if (!b2Joint_IsValid(slot->joint)) return CCB2_SOLVER_FAILURE;
    const auto native = slot->joint;
    // Validate all four values before mutating the solver.
    b2WeldJoint_SetLinearHertz(native, tuning->linear_frequency);
    b2WeldJoint_SetLinearDampingRatio(native, tuning->linear_damping_ratio);
    b2WeldJoint_SetAngularHertz(native, tuning->angular_frequency);
    b2WeldJoint_SetAngularDampingRatio(native, tuning->angular_damping_ratio);
    b2Joint_WakeBodies(native);
    return CCB2_OK;
}

ccb2_status ccb2_read_weld_tuning(ccb2_world* world, ccb2_handle joint, ccb2_weld_tuning* out) {
    if (!world || !out) return CCB2_INVALID_ARGUMENT;
    auto* slot = lookup(world, joint, Kind::joint);
    if (!slot || slot->joint_kind != JointKind::weld) return CCB2_INVALID_HANDLE;
    if (!b2Joint_IsValid(slot->joint)) return CCB2_SOLVER_FAILURE;
    const auto native = slot->joint;
    const ccb2_weld_tuning tuning{b2WeldJoint_GetLinearHertz(native),
        b2WeldJoint_GetLinearDampingRatio(native), b2WeldJoint_GetAngularHertz(native),
        b2WeldJoint_GetAngularDampingRatio(native)};
    if (!weld_tuning_valid(&tuning)) return CCB2_SOLVER_FAILURE;
    *out = tuning;
    return CCB2_OK;
}

static bool wheel_settings_valid(const ccb2_wheel_settings* settings) {
    return settings && std::isfinite(settings->frequency)
        && settings->frequency >= 0 && settings->frequency <= 1000
        && std::isfinite(settings->damping_ratio) && settings->damping_ratio >= 0 && settings->damping_ratio <= 10
        && settings->enable_limit <= 1 && settings->enable_motor <= 1
        && bounded(settings->lower_translation, 1000.0f) && bounded(settings->upper_translation, 1000.0f)
        && settings->lower_translation <= settings->upper_translation
        && bounded(settings->motor_speed, max_speed) && std::isfinite(settings->max_motor_torque)
        && settings->max_motor_torque >= 0 && settings->max_motor_torque <= 1000000.0f;
}

ccb2_status ccb2_create_wheel_joint(ccb2_world* world, ccb2_handle body_a, ccb2_handle body_b,
    const ccb2_wheel_joint_desc* desc, ccb2_handle* out) {
    constexpr float pi = 3.14159265358979323846f;
    if (!world || !desc || !out || !bounded(desc->local_anchor_a, max_extent)
        || !bounded(desc->local_anchor_b, max_extent) || !bounded(desc->local_axis_angle, pi)
        || desc->collide_connected > 1 || !wheel_settings_valid(&desc->settings)) return CCB2_INVALID_ARGUMENT;
    Slot* a = nullptr;
    Slot* b = nullptr;
    const auto endpoints = validate_joint_endpoints(world, body_a, body_b, a, b);
    if (endpoints != CCB2_OK) return endpoints;

    auto def = b2DefaultWheelJointDef();
    def.base.bodyIdA = a->body;
    def.base.bodyIdB = b->body;
    def.base.localFrameA.p = {desc->local_anchor_a.x, desc->local_anchor_a.y};
    def.base.localFrameB.p = {desc->local_anchor_b.x, desc->local_anchor_b.y};
    def.base.localFrameA.q = b2MakeRot(desc->local_axis_angle);
    def.base.localFrameB.q = b2MakeRot(0.0f);
    def.base.collideConnected = desc->collide_connected != 0;
    const auto& s = desc->settings;
    def.enableSpring = s.frequency > 0;
    def.hertz = s.frequency;
    def.dampingRatio = s.damping_ratio;
    def.enableLimit = s.enable_limit != 0;
    def.lowerTranslation = s.lower_translation;
    def.upperTranslation = s.upper_translation;
    def.enableMotor = s.enable_motor != 0;
    def.motorSpeed = s.motor_speed;
    def.maxMotorTorque = s.max_motor_torque;
    return publish_joint(world, body_a, body_b, b2CreateWheelJoint(world->native, &def), JointKind::wheel, out);
}

ccb2_status ccb2_set_wheel_settings(ccb2_world* world, ccb2_handle joint, const ccb2_wheel_settings* settings) {
    if (!world || !wheel_settings_valid(settings)) return CCB2_INVALID_ARGUMENT;
    auto* slot = lookup(world, joint, Kind::joint);
    if (!slot || slot->joint_kind != JointKind::wheel) return CCB2_INVALID_HANDLE;
    if (!b2Joint_IsValid(slot->joint)) return CCB2_SOLVER_FAILURE;
    const auto native = slot->joint;
    b2WheelJoint_SetSpringHertz(native, settings->frequency);
    b2WheelJoint_SetSpringDampingRatio(native, settings->damping_ratio);
    b2WheelJoint_EnableSpring(native, settings->frequency > 0);
    b2WheelJoint_SetLimits(native, settings->lower_translation, settings->upper_translation);
    b2WheelJoint_EnableLimit(native, settings->enable_limit != 0);
    b2WheelJoint_SetTargetMotorSpeed(native, settings->motor_speed);
    b2WheelJoint_SetMaxMotorTorque(native, settings->max_motor_torque);
    b2WheelJoint_EnableMotor(native, settings->enable_motor != 0);
    b2Joint_WakeBodies(native);
    return CCB2_OK;
}

ccb2_status ccb2_read_wheel_state(ccb2_world* world, ccb2_handle joint, ccb2_wheel_state* out) {
    if (!world || !out) return CCB2_INVALID_ARGUMENT;
    auto* slot = lookup(world, joint, Kind::joint);
    if (!slot || slot->joint_kind != JointKind::wheel) return CCB2_INVALID_HANDLE;
    if (!b2Joint_IsValid(slot->joint)) return CCB2_SOLVER_FAILURE;
    const auto native = slot->joint;
    const auto a = world->slots[slot->parent].body;
    const auto b = world->slots[slot->second_parent].body;
    if (!b2Body_IsValid(a) || !b2Body_IsValid(b)) return CCB2_SOLVER_FAILURE;
    const ccb2_wheel_state state{
        {b2WheelJoint_GetSpringHertz(native), b2WheelJoint_GetSpringDampingRatio(native),
            b2WheelJoint_IsLimitEnabled(native) ? 1u : 0u,
            b2WheelJoint_GetLowerLimit(native), b2WheelJoint_GetUpperLimit(native),
            b2WheelJoint_IsMotorEnabled(native) ? 1u : 0u,
            b2WheelJoint_GetTargetMotorSpeed(native), b2WheelJoint_GetMaxMotorTorque(native)},
        b2WheelJoint_IsSpringEnabled(native) ? 1u : 0u,
        b2Body_GetAngularVelocity(b) - b2Body_GetAngularVelocity(a),
        b2WheelJoint_GetCurrentMotorTorque(native)
    };
    if (!wheel_settings_valid(&state.settings)
        || (state.spring_enabled != (state.settings.frequency > 0 ? 1u : 0u))
        || !std::isfinite(state.current_angular_speed) || !std::isfinite(state.current_motor_torque)) return CCB2_SOLVER_FAILURE;
    *out = state;
    return CCB2_OK;
}

static bool mouse_settings_valid(const ccb2_mouse_settings* settings) {
    return settings && bounded(settings->target, max_position)
        && std::isfinite(settings->frequency) && settings->frequency >= 0 && settings->frequency <= 1000
        && std::isfinite(settings->damping_ratio) && settings->damping_ratio >= 0 && settings->damping_ratio <= 10
        && std::isfinite(settings->max_force) && settings->max_force >= 0 && settings->max_force <= 1000000.0f;
}

static bool mouse_body_types_valid(b2BodyId a, b2BodyId b) {
    return b2Body_GetType(a) == b2_staticBody && b2Body_GetType(b) == b2_dynamicBody;
}

static b2JointId create_mouse_motor(ccb2_world* world, b2BodyId a, b2BodyId b,
    b2Transform frame_a, b2Transform frame_b, bool collide, const ccb2_mouse_settings& settings) {
    // The pinned solver replaces its old mouse joint with a motor joint.
    // Use only its force-limited linear position spring; never constrain
    // angular motion or add a second velocity-motor force budget.
    auto def = b2DefaultMotorJointDef();
    def.base.bodyIdA = a;
    def.base.bodyIdB = b;
    def.base.localFrameA = frame_a;
    def.base.localFrameB = frame_b;
    def.base.collideConnected = collide;
    def.linearVelocity = {0, 0};
    def.maxVelocityForce = 0;
    def.angularVelocity = 0;
    def.maxVelocityTorque = 0;
    def.linearHertz = settings.frequency;
    def.linearDampingRatio = settings.damping_ratio;
    def.maxSpringForce = settings.max_force;
    def.angularHertz = 0;
    def.angularDampingRatio = 0;
    def.maxSpringTorque = 0;
    return b2CreateMotorJoint(world->native, &def);
}

ccb2_status ccb2_create_mouse_joint(ccb2_world* world, ccb2_handle body_a, ccb2_handle body_b,
    const ccb2_mouse_joint_desc* desc, ccb2_handle* out) {
    if (!world || !desc || !out || desc->collide_connected > 1 || !mouse_settings_valid(&desc->settings))
        return CCB2_INVALID_ARGUMENT;
    Slot* a = nullptr;
    Slot* b = nullptr;
    const auto endpoints = validate_joint_endpoints(world, body_a, body_b, a, b);
    if (endpoints != CCB2_OK) return endpoints;
    if (!mouse_body_types_valid(a->body, b->body)) return CCB2_DEPENDENCY;
    const auto& target = desc->settings.target;
    const auto local_a = b2Body_GetLocalPoint(a->body, {target.x, target.y});
    const auto local_b = b2Body_GetLocalPoint(b->body, {target.x, target.y});
    if (!bounded(ccb2_vec2{local_a.x, local_a.y}, 3 * max_position)
        || !bounded(ccb2_vec2{local_b.x, local_b.y}, max_extent)) return CCB2_INVALID_ARGUMENT;
    const b2Transform frame_a{local_a, b2MakeRot(0.0f)};
    const b2Transform frame_b{local_b, b2MakeRot(0.0f)};
    const auto native = create_mouse_motor(world, a->body, b->body, frame_a, frame_b,
        desc->collide_connected != 0, desc->settings);
    return publish_joint(world, body_a, body_b, native, JointKind::mouse, out);
}

ccb2_status ccb2_set_mouse_settings(ccb2_world* world, ccb2_handle joint, const ccb2_mouse_settings* settings) {
    if (!world || !mouse_settings_valid(settings)) return CCB2_INVALID_ARGUMENT;
    auto* slot = lookup(world, joint, Kind::joint);
    if (!slot || slot->joint_kind != JointKind::mouse) return CCB2_INVALID_HANDLE;
    if (!b2Joint_IsValid(slot->joint)) return CCB2_SOLVER_FAILURE;
    const auto a = world->slots[slot->parent].body;
    const auto b = world->slots[slot->second_parent].body;
    if (!b2Body_IsValid(a) || !b2Body_IsValid(b)) return CCB2_SOLVER_FAILURE;
    if (!mouse_body_types_valid(a, b) || !b2Body_IsEnabled(a) || !b2Body_IsEnabled(b)) return CCB2_DEPENDENCY;
    auto frame_a = b2Joint_GetLocalFrameA(slot->joint);
    frame_a.p = b2Body_GetLocalPoint(a, {settings->target.x, settings->target.y});
    if (!bounded(ccb2_vec2{frame_a.p.x, frame_a.p.y}, 3 * max_position)) return CCB2_INVALID_ARGUMENT;

    const bool active = b2MotorJoint_GetLinearHertz(slot->joint) > 0
        && b2MotorJoint_GetMaxSpringForce(slot->joint) > 0;
    const bool next_active = settings->frequency > 0 && settings->max_force > 0;
    if (active && !next_active) {
        // In this pinned solver a disabled spring skips its solve but the
        // warm-start path can still apply the previous impulse. Replace only
        // the private native joint on disable, preserving the bridge handle,
        // grab point, collision flag and both ownership counters.
        const auto replacement = create_mouse_motor(world, a, b, frame_a,
            b2Joint_GetLocalFrameB(slot->joint), b2Joint_GetCollideConnected(slot->joint), *settings);
        if (!b2Joint_IsValid(replacement)) return CCB2_SOLVER_FAILURE;
        b2DestroyJoint(slot->joint);
        slot->joint = replacement;
    } else {
        b2Joint_SetLocalFrameA(slot->joint, frame_a);
        b2MotorJoint_SetLinearHertz(slot->joint, settings->frequency);
        b2MotorJoint_SetLinearDampingRatio(slot->joint, settings->damping_ratio);
        b2MotorJoint_SetMaxSpringForce(slot->joint, settings->max_force);
    }
    b2Joint_WakeBodies(slot->joint);
    return CCB2_OK;
}

ccb2_status ccb2_read_mouse_state(ccb2_world* world, ccb2_handle joint, ccb2_mouse_state* out) {
    if (!world || !out) return CCB2_INVALID_ARGUMENT;
    auto* slot = lookup(world, joint, Kind::joint);
    if (!slot || slot->joint_kind != JointKind::mouse) return CCB2_INVALID_HANDLE;
    if (!b2Joint_IsValid(slot->joint)) return CCB2_SOLVER_FAILURE;
    const auto a = world->slots[slot->parent].body;
    if (!b2Body_IsValid(a)) return CCB2_SOLVER_FAILURE;
    const auto native = slot->joint;
    const auto target = b2Body_GetWorldPoint(a, b2Joint_GetLocalFrameA(native).p);
    const auto grab = b2Joint_GetLocalFrameB(native).p;
    const auto force = b2Joint_GetConstraintForce(native);
    const ccb2_mouse_state state{
        {{static_cast<float>(target.x), static_cast<float>(target.y)},
            b2MotorJoint_GetLinearHertz(native), b2MotorJoint_GetLinearDampingRatio(native),
            b2MotorJoint_GetMaxSpringForce(native)},
        {grab.x, grab.y}, {force.x, force.y}
    };
    if (!mouse_settings_valid(&state.settings) || !bounded(state.local_grab_point, max_extent)
        || !std::isfinite(force.x) || !std::isfinite(force.y)) return CCB2_SOLVER_FAILURE;
    *out = state;
    return CCB2_OK;
}

static bool relative_settings_valid(const ccb2_relative_settings* s) {
    constexpr float pi = 3.14159265358979323846f;
    return s && bounded(s->linear_offset, max_position) && bounded(s->angular_offset, pi)
        && std::isfinite(s->max_force) && s->max_force >= 0 && s->max_force <= 1000000.0f
        && std::isfinite(s->max_torque) && s->max_torque >= 0 && s->max_torque <= 1000000.0f
        && std::isfinite(s->correction_factor) && s->correction_factor >= 0 && s->correction_factor <= 1;
}

static b2JointId create_relative_motor(ccb2_world* world, b2BodyId a, b2BodyId b,
    bool collide, const ccb2_relative_settings& s) {
    auto def = b2DefaultMotorJointDef();
    def.base.bodyIdA = a;
    def.base.bodyIdB = b;
    // RelativeJoint2D targets origins, not inherited Joint2D anchors.
    def.base.localFrameA.p = {0, 0};
    def.base.localFrameB.p = {0, 0};
    def.base.localFrameA.q = b2MakeRot(0);
    def.base.localFrameB.q = b2MakeRot(0);
    def.base.collideConnected = collide;
    def.linearVelocity = {0, 0};
    def.angularVelocity = 0;
    def.maxVelocityForce = s.max_force;
    def.maxVelocityTorque = s.max_torque;
    def.linearHertz = 0;
    def.angularHertz = 0;
    def.maxSpringForce = 0;
    def.maxSpringTorque = 0;
    return b2CreateMotorJoint(world->native, &def);
}

ccb2_status ccb2_create_relative_joint(ccb2_world* world, ccb2_handle body_a, ccb2_handle body_b,
    const ccb2_relative_joint_desc* desc, ccb2_handle* out) {
    if (!world || !desc || !out || desc->collide_connected > 1 || !relative_settings_valid(&desc->settings))
        return CCB2_INVALID_ARGUMENT;
    Slot* a = nullptr;
    Slot* b = nullptr;
    const auto endpoints = validate_joint_endpoints(world, body_a, body_b, a, b);
    if (endpoints != CCB2_OK) return endpoints;
    const auto native = create_relative_motor(world, a->body, b->body, desc->collide_connected != 0, desc->settings);
    const auto code = publish_joint(world, body_a, body_b, native, JointKind::relative, out);
    if (code == CCB2_OK) {
        auto& slot = world->slots[out->slot];
        slot.relative = desc->settings;
        slot.relative_next = world->relative_head;
        if (world->relative_head != no_slot) world->slots[world->relative_head].relative_prev = out->slot;
        world->relative_head = out->slot;
        b2Joint_WakeBodies(native);
    }
    return code;
}

ccb2_status ccb2_set_relative_settings(ccb2_world* world, ccb2_handle joint, const ccb2_relative_settings* settings) {
    if (!world || !relative_settings_valid(settings)) return CCB2_INVALID_ARGUMENT;
    auto* slot = lookup(world, joint, Kind::joint);
    if (!slot || slot->joint_kind != JointKind::relative) return CCB2_INVALID_HANDLE;
    if (!b2Joint_IsValid(slot->joint)) return CCB2_SOLVER_FAILURE;
    const auto a = world->slots[slot->parent].body, b = world->slots[slot->second_parent].body;
    if (!b2Body_IsValid(a) || !b2Body_IsValid(b)) return CCB2_SOLVER_FAILURE;
    if (!b2Body_IsEnabled(a) || !b2Body_IsEnabled(b)
        || (b2Body_GetType(a) != b2_dynamicBody && b2Body_GetType(b) != b2_dynamicBody)) return CCB2_DEPENDENCY;
    // Disabled velocity channels skip solving but can retain warm-start
    // impulses. Replace private motor on disable, retaining public handle.
    if ((slot->relative.max_force > 0 && settings->max_force == 0)
        || (slot->relative.max_torque > 0 && settings->max_torque == 0)) {
        const auto replacement = create_relative_motor(world, a, b,
            b2Joint_GetCollideConnected(slot->joint), *settings);
        if (!b2Joint_IsValid(replacement)) return CCB2_SOLVER_FAILURE;
        b2DestroyJoint(slot->joint);
        slot->joint = replacement;
    } else {
        b2MotorJoint_SetMaxVelocityForce(slot->joint, settings->max_force);
        b2MotorJoint_SetMaxVelocityTorque(slot->joint, settings->max_torque);
    }
    slot->relative = *settings;
    b2Joint_WakeBodies(slot->joint);
    return CCB2_OK;
}

ccb2_status ccb2_read_relative_state(ccb2_world* world, ccb2_handle joint, ccb2_relative_state* out) {
    if (!world || !out) return CCB2_INVALID_ARGUMENT;
    auto* slot = lookup(world, joint, Kind::joint);
    if (!slot || slot->joint_kind != JointKind::relative) return CCB2_INVALID_HANDLE;
    if (!b2Joint_IsValid(slot->joint)) return CCB2_SOLVER_FAILURE;
    const auto a = world->slots[slot->parent].body, b = world->slots[slot->second_parent].body;
    if (!b2Body_IsValid(a) || !b2Body_IsValid(b)) return CCB2_SOLVER_FAILURE;
    const auto qa = b2Body_GetRotation(a), qb = b2Body_GetRotation(b);
    const auto offset = b2Body_GetLocalPoint(a, b2Body_GetPosition(b));
    const auto force = b2Joint_GetConstraintForce(slot->joint);
    const float torque = b2Joint_GetConstraintTorque(slot->joint);
    auto settings = slot->relative;
    settings.max_force = b2MotorJoint_GetMaxVelocityForce(slot->joint);
    settings.max_torque = b2MotorJoint_GetMaxVelocityTorque(slot->joint);
    const ccb2_relative_state state{settings, {offset.x, offset.y},
        std::atan2(qa.c * qb.s - qa.s * qb.c, qa.c * qb.c + qa.s * qb.s), {force.x, force.y}, torque};
    if (!relative_settings_valid(&settings) || !std::isfinite(offset.x) || !std::isfinite(offset.y)
        || !std::isfinite(state.current_angular_offset) || !std::isfinite(force.x)
        || !std::isfinite(force.y) || !std::isfinite(torque)) return CCB2_SOLVER_FAILURE;
    *out = state;
    return CCB2_OK;
}

static bool is_distance_constraint(JointKind kind) {
    return kind == JointKind::distance || kind == JointKind::rope || kind == JointKind::spring;
}

ccb2_status ccb2_destroy_joint(ccb2_world* world, ccb2_handle joint) {
    if (!world) return CCB2_INVALID_ARGUMENT;
    auto* slot = lookup(world, joint, Kind::joint);
    if (!slot) return CCB2_INVALID_HANDLE;
    if (!b2Joint_IsValid(slot->joint)) return CCB2_SOLVER_FAILURE;
    b2DestroyJoint(slot->joint);
    --world->slots[slot->parent].children;
    --world->slots[slot->second_parent].children;
    release_slot(world, joint.slot);
    return CCB2_OK;
}

ccb2_status ccb2_set_distance_joint_length(ccb2_world* world, ccb2_handle joint, float length) {
    if (!world || !joint_length_valid(length)) return CCB2_INVALID_ARGUMENT;
    auto* slot = lookup(world, joint, Kind::joint);
    if (!slot || !is_distance_constraint(slot->joint_kind)) return CCB2_INVALID_HANDLE;
    if (!b2Joint_IsValid(slot->joint)) return CCB2_SOLVER_FAILURE;
    b2DistanceJoint_SetRestLength(slot->joint, length);
    if (slot->joint_kind == JointKind::rope) b2DistanceJoint_SetLimits(slot->joint, 0.0f, length);
    b2Joint_WakeBodies(slot->joint);
    return CCB2_OK;
}

ccb2_status ccb2_read_distance_joint(ccb2_world* world, ccb2_handle joint, ccb2_distance_joint_state* out) {
    if (!world || !out) return CCB2_INVALID_ARGUMENT;
    auto* slot = lookup(world, joint, Kind::joint);
    if (!slot || !is_distance_constraint(slot->joint_kind)) return CCB2_INVALID_HANDLE;
    if (!b2Joint_IsValid(slot->joint)) return CCB2_SOLVER_FAILURE;
    const ccb2_distance_joint_state state{slot->joint_kind == JointKind::rope ? b2DistanceJoint_GetUpperLimit(slot->joint) : b2DistanceJoint_GetRestLength(slot->joint),
        b2DistanceJoint_GetCurrentLength(slot->joint)};
    if (!joint_length_valid(state.rest_length) || !std::isfinite(state.current_length)
        || state.current_length < 0) return CCB2_SOLVER_FAILURE;
    *out = state;
    return CCB2_OK;
}

ccb2_status ccb2_read_bodies(ccb2_world* world, const ccb2_handle* bodies, uint32_t count, ccb2_body_state* out) {
    if (!world || count > world->capacity || (count != 0 && (!bodies || !out))) return CCB2_INVALID_ARGUMENT;
    for (uint32_t i = 0; i < count; ++i) {
        if (!lookup(world, bodies[i], Kind::body)) return CCB2_INVALID_HANDLE;
    }
    for (uint32_t i = 0; i < count; ++i) {
        const auto native = lookup(world, bodies[i], Kind::body)->body;
        const auto position = b2Body_GetPosition(native);
        const auto velocity = b2Body_GetLinearVelocity(native);
        const auto rotation = b2Body_GetRotation(native);
        out[i] = {{static_cast<float>(position.x), static_cast<float>(position.y)},
            {velocity.x, velocity.y}, rotation.c, rotation.s};
    }
    return CCB2_OK;
}
}
