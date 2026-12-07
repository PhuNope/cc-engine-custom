#include "box2d-bridge.h"
#include <math.h>
#include <stdio.h>

#define REQUIRE(expr) do { if (!(expr)) { fprintf(stderr, "bridge failure line %d: %s\n", __LINE__, #expr); goto cleanup; } } while (0)
#define OK(expr) REQUIRE((expr) == CCB2_OK)

int main(void) {
    ccb2_world *world = NULL, *other = NULL;
    ccb2_handle floor = {0}, floor_shape = {0}, body = {0}, shape = {0}, replacement = {0}, unused = {0};
    ccb2_body_state state[2] = {0};
    ccb2_body_desc floor_desc = {CCB2_STATIC, {0.0f, -1.0f}, 0.0f};
    ccb2_body_desc body_desc = {CCB2_DYNAMIC, {0.0f, 4.0f}, 0.0f};
    int result = 1;

    REQUIRE(ccb2_abi_version() == CCB2_ABI_VERSION);
    REQUIRE(ccb2_create_world((ccb2_vec2){0, -10}, 0, &world) == CCB2_INVALID_ARGUMENT && !world);
    OK(ccb2_create_world((ccb2_vec2){0, -10}, 4, &world));
    OK(ccb2_create_world((ccb2_vec2){0, 0}, 2, &other));
    OK(ccb2_create_body(world, &floor_desc, &floor));
    OK(ccb2_create_box(world, floor, 10.0f, 1.0f, 1.0f, &floor_shape));
    OK(ccb2_create_body(world, &body_desc, &body));
    REQUIRE(ccb2_create_circle(world, body, -1, 1, &unused) == CCB2_INVALID_ARGUMENT);
    OK(ccb2_create_circle(world, body, 0.5f, 1.0f, &shape));
    REQUIRE(ccb2_create_body(world, &body_desc, &unused) == CCB2_CAPACITY);
    REQUIRE(ccb2_destroy_body(world, body) == CCB2_DEPENDENCY);
    REQUIRE(ccb2_destroy_body(other, body) == CCB2_INVALID_HANDLE);
    REQUIRE(ccb2_destroy_shape(world, body) == CCB2_INVALID_HANDLE);
    REQUIRE(ccb2_step(world, 0.0f, 4) == CCB2_INVALID_ARGUMENT);
    REQUIRE(ccb2_step(world, 1.0f / 60.0f, 0) == CCB2_INVALID_ARGUMENT);
    OK(ccb2_set_velocity(world, body, (ccb2_vec2){0, -1}));
    {
        ccb2_handle batch[] = {floor, shape};
        state[0].position.x = 123.0f;
        REQUIRE(ccb2_read_bodies(world, batch, 2, state) == CCB2_INVALID_HANDLE);
        REQUIRE(state[0].position.x == 123.0f);
    }
    for (int i = 0; i < 180; ++i) {
        OK(ccb2_step(world, 1.0f / 60.0f, 4));
        if (i == 29) {
            OK(ccb2_read_bodies(world, &body, 1, state));
            REQUIRE(state[0].position.y < 3.5f);
        }
    }
    {
        ccb2_handle batch[] = {body, floor};
        OK(ccb2_read_bodies(world, batch, 2, state));
        REQUIRE(isfinite(state[0].position.y) && fabsf(state[0].position.y - 0.5f) < 0.15f);
        REQUIRE(isfinite(state[0].velocity.y) && fabsf(state[0].velocity.y) < 0.15f);
        REQUIRE(fabsf(state[1].position.y + 1.0f) < 0.001f);
        printf("Box2D bridge settled y=%.4f, vy=%.4f\n", (double)state[0].position.y, (double)state[0].velocity.y);
    }
    OK(ccb2_destroy_shape(world, shape));
    REQUIRE(ccb2_destroy_shape(world, shape) == CCB2_INVALID_HANDLE);
    OK(ccb2_destroy_body(world, body));
    OK(ccb2_create_body(world, &body_desc, &replacement));
    REQUIRE(replacement.slot == body.slot && replacement.generation == body.generation + 1);
    REQUIRE(ccb2_read_bodies(world, &body, 1, state) == CCB2_INVALID_HANDLE);
    OK(ccb2_read_bodies(world, &replacement, 1, state));
    ccb2_destroy_world(&world);
    REQUIRE(!world);
    ccb2_destroy_world(&world);
    OK(ccb2_step(other, 1.0f / 60.0f, 4));
    result = 0;
cleanup:
    ccb2_destroy_world(&world);
    ccb2_destroy_world(&other);
    return result;
}
