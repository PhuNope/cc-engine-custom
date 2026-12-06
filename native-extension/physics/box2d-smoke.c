#include <box2d/box2d.h>
#include <stdio.h>
#include <math.h>

// Real solver fixture, no Cocos components or fake physics. Checks execute
// in Release builds too, not assert() compiled out by NDEBUG.
int main(void) {
    b2WorldDef worldDef = b2DefaultWorldDef();
    worldDef.gravity = (b2Vec2){0.0f, -10.0f};
    worldDef.workerCount = 1;
    b2WorldId world = b2CreateWorld(&worldDef);
    if (!b2World_IsValid(world)) return 1;
    int result = 1;
    b2BodyDef floorDef = b2DefaultBodyDef();
    floorDef.position = (b2Pos){0.0f, -1.0f};
    b2BodyId floor = b2CreateBody(world, &floorDef);
    if (!b2Body_IsValid(floor)) goto cleanup;
    b2ShapeDef shapeDef = b2DefaultShapeDef();
    b2Polygon floorShape = b2MakeBox(10.0f, 1.0f);
    b2ShapeId floorId = b2CreatePolygonShape(floor, &shapeDef, &floorShape);
    if (!b2Shape_IsValid(floorId)) goto cleanup;
    b2BodyDef bodyDef = b2DefaultBodyDef();
    bodyDef.type = b2_dynamicBody;
    bodyDef.position = (b2Pos){0.0f, 4.0f};
    b2BodyId body = b2CreateBody(world, &bodyDef);
    if (!b2Body_IsValid(body)) goto cleanup;
    shapeDef.density = 1.0f;
    b2Circle ball = {0}; ball.radius = 0.5f;
    b2ShapeId ballId = b2CreateCircleShape(body, &shapeDef, &ball);
    if (!b2Shape_IsValid(ballId)) goto cleanup;
    for (int i = 0; i < 180; ++i) {
        b2World_Step(world, 1.0f / 60.0f, 4);
        b2Pos p = b2Body_GetPosition(body);
        if (!isfinite(p.y) || p.y < -0.1f || p.y > 4.1f) goto cleanup;
        if (i == 29 && p.y >= 3.5f) goto cleanup;
    }
    {
        b2Pos p = b2Body_GetPosition(body);
        b2Vec2 velocity = b2Body_GetLinearVelocity(body);
        if (fabs(p.y - 0.5f) > 0.15f || fabs(velocity.y) > 0.15f) goto cleanup;
        printf("box2d: resting y=%.4f, vy=%.4f\n", (double)p.y, (double)velocity.y);
    }
    b2DestroyBody(body);
    if (b2Body_IsValid(body) || b2Shape_IsValid(ballId)) goto cleanup;
    result = 0;
cleanup:
    b2DestroyWorld(world);
    if (b2World_IsValid(world)) result = 1;
    if (result) fprintf(stderr, "box2d native smoke failed\n");
    return result;
}
