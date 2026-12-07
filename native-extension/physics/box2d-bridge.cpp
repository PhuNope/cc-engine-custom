#include "box2d-bridge.h"
#include <box2d/box2d.h>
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
enum class Kind { empty, body, shape };

struct Slot {
    Kind kind = Kind::empty;
    uint32_t generation = 1;
    uint32_t next = no_slot;
    uint32_t parent = no_slot;
    uint32_t children = 0;
    b2BodyId body{};
    b2ShapeId shape{};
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
    std::unique_ptr<ccb2_step_event[]> events;
    std::unique_ptr<ccb2_contact_manifold[]> manifolds;
    uint32_t event_capacity = 0;
    uint32_t event_count = 0;
    bool event_overflow = false;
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

extern "C" {
uint32_t ccb2_abi_version(void) { return CCB2_ABI_VERSION; }

ccb2_status ccb2_create_world(ccb2_vec2 gravity, uint32_t capacity, ccb2_world** out) {
    if (!out || !bounded(gravity, max_speed) || capacity == 0 || capacity > max_capacity) {
        return CCB2_INVALID_ARGUMENT;
    }
    std::unique_ptr<ccb2_world> world(new (std::nothrow) ccb2_world);
    if (!world) return CCB2_CAPACITY;
    world->slots.reset(new (std::nothrow) Slot[capacity]);
    if (!world->slots) return CCB2_CAPACITY;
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
    b2DestroyWorld(owned->native);
}

ccb2_status ccb2_step(ccb2_world* world, float dt, uint32_t substeps) {
    if (!world || !std::isfinite(dt) || dt < 0.001f || dt > 0.25f || substeps == 0 || substeps > 16) {
        return CCB2_INVALID_ARGUMENT;
    }
    b2World_Step(world->native, dt, static_cast<int>(substeps));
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

ccb2_status ccb2_query_shapes(ccb2_world* world, uint32_t kind, ccb2_vec2 a, ccb2_vec2 b,
    uint32_t mask, ccb2_query_hit* out, uint32_t capacity, uint32_t* count) {
    if (!world || !out || !count || !capacity || capacity > CCB2_MAX_QUERY_HITS || kind > CCB2_AABB
        || !bounded(a, max_position) || !bounded(b, max_position)) return CCB2_INVALID_ARGUMENT;
    if (kind == CCB2_AABB && (a.x > b.x || a.y > b.y)) return CCB2_INVALID_ARGUMENT;
    if (kind == CCB2_POINT && (b.x != 0 || b.y != 0)) return CCB2_INVALID_ARGUMENT;
    uint32_t size = 0;
    if (!mask || (kind == CCB2_RAY && a.x == b.x && a.y == b.y)) {
        *count = 0;
        return CCB2_OK;
    }
    // Native shape scan intentionally ignores maskBits (legacy Cocos query
    // semantics). World query filters could hide shapes with maskBits=0.
    for (uint32_t i = 0; i < world->capacity; ++i) {
        const auto& slot = world->slots[i];
        if (slot.kind != Kind::shape || !b2Shape_IsValid(slot.shape)) continue;
        const auto shape = slot.shape;
        if (!b2Body_IsEnabled(b2Shape_GetBody(shape))
            || !(b2Shape_GetFilter(shape).categoryBits & static_cast<uint64_t>(mask))) continue;
        ccb2_query_hit hit{};
        hit.shape = make_handle(world, i);
        if (kind == CCB2_RAY) {
            if (b2Shape_TestPoint(shape, {a.x, a.y})) continue;
            const auto result = b2Shape_CastRay(shape, {a.x, a.y}, {b.x - a.x, b.y - a.y});
            if (!result.hit || result.fraction <= 0) continue;
            hit.point = {static_cast<float>(result.point.x), static_cast<float>(result.point.y)};
            hit.normal = {result.normal.x, result.normal.y};
            hit.fraction = result.fraction;
            const float n2 = hit.normal.x * hit.normal.x + hit.normal.y * hit.normal.y;
            if (!std::isfinite(hit.point.x) || !std::isfinite(hit.point.y) || !std::isfinite(n2)
                || std::abs(n2 - 1.0f) > 0.01f || !std::isfinite(hit.fraction) || hit.fraction > 1) return CCB2_SOLVER_FAILURE;
        } else if (kind == CCB2_POINT) {
            if (!b2Shape_TestPoint(shape, {a.x, a.y})) continue;
        } else {
            const auto bounds = b2Shape_GetBounds(shape);
            if (bounds.upperBound.x < a.x || bounds.upperBound.y < a.y
                || bounds.lowerBound.x > b.x || bounds.lowerBound.y > b.y) continue;
        }
        if (size == capacity) return CCB2_CAPACITY;
        out[size++] = hit;
    }
    *count = size;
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
