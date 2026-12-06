#include <box3d/box3d.h>
#include <stdio.h>
#include <math.h>

// Real solver fixture, no Cocos components or fake physics. Checks execute
// in Release builds too, not assert() compiled out by NDEBUG.
int main(void) {
    b3WorldDef worldDef = b3DefaultWorldDef();
    worldDef.gravity = (b3Vec3){0.0f, -10.0f, 0.0f};
    worldDef.workerCount = 1;
    b3WorldId world = b3CreateWorld(&worldDef);
    if (!b3World_IsValid(world)) return 1;
    int result = 1;
    b3BodyDef floorDef = b3DefaultBodyDef();
    floorDef.position = (b3Pos){0.0f, -1.0f, 0.0f};
    b3BodyId floor = b3CreateBody(world, &floorDef);
    if (!b3Body_IsValid(floor)) goto cleanup;
    b3ShapeDef shapeDef = b3DefaultShapeDef();
    b3BoxHull floorShape = b3MakeBoxHull(10.0f, 1.0f, 10.0f);
    b3ShapeId floorId = b3CreateHullShape(floor, &shapeDef, &floorShape.base);
    if (!b3Shape_IsValid(floorId)) goto cleanup;
    b3BodyDef bodyDef = b3DefaultBodyDef();
    bodyDef.type = b3_dynamicBody;
    bodyDef.position = (b3Pos){0.0f, 4.0f, 0.0f};
    b3BodyId body = b3CreateBody(world, &bodyDef);
    if (!b3Body_IsValid(body)) goto cleanup;
    shapeDef.density = 1.0f;
    b3Sphere ball = {0}; ball.radius = 0.5f;
    b3ShapeId ballId = b3CreateSphereShape(body, &shapeDef, &ball);
    if (!b3Shape_IsValid(ballId)) goto cleanup;
    for (int i = 0; i < 180; ++i) {
        b3World_Step(world, 1.0f / 60.0f, 4);
        b3Pos p = b3Body_GetPosition(body);
        if (!isfinite(p.y) || p.y < -0.1f || p.y > 4.1f) goto cleanup;
        if (i == 29 && p.y >= 3.5f) goto cleanup;
    }
    {
        b3Pos p = b3Body_GetPosition(body);
        b3Vec3 velocity = b3Body_GetLinearVelocity(body);
        if (fabs(p.y - 0.5f) > 0.15f || fabs(velocity.y) > 0.15f) goto cleanup;
        printf("box3d: resting y=%.4f, vy=%.4f\n", (double)p.y, (double)velocity.y);
    }
    b3DestroyBody(body);
    if (b3Body_IsValid(body) || b3Shape_IsValid(ballId)) goto cleanup;
    result = 0;
cleanup:
    b3DestroyWorld(world);
    if (b3World_IsValid(world)) result = 1;
    if (result) fprintf(stderr, "box3d native smoke failed\n");
    return result;
}
