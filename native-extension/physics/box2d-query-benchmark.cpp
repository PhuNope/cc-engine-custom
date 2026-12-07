#include "box2d-bridge.h"
#include <array>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <vector>

namespace {
void require(bool condition, const char* message) {
    if (!condition) { std::fprintf(stderr, "%s\n", message); std::abort(); }
}
void ok(ccb2_status status) { require(status == CCB2_OK, "Box2D query benchmark operation failed"); }
struct World {
    ccb2_world* value = nullptr;
    World() { ok(ccb2_create_world({0,0}, 8192, &value)); }
    ~World() { ccb2_destroy_world(&value); }
};
struct Result {
    // Avoid large return-value temporaries on the default Windows stack.
    std::vector<ccb2_query_hit> hits = std::vector<ccb2_query_hit>(CCB2_MAX_QUERY_HITS);
    uint32_t count = 0;
    ccb2_query_stats stats{};
};
void query_into(Result& r, ccb2_world* world, uint32_t kind, ccb2_vec2 a, ccb2_vec2 b, uint32_t mask, bool scan) {
    ok(ccb2_query_shapes_profile(world, kind, a, b, mask, r.hits.data(),
        static_cast<uint32_t>(r.hits.size()), &r.count, scan, &r.stats));
}
Result query(ccb2_world* world, uint32_t kind, ccb2_vec2 a, ccb2_vec2 b, uint32_t mask, bool scan) {
    Result r;
    query_into(r, world, kind, a, b, mask, scan);
    return r;
}
void equal(const Result& a, const Result& b) {
    require(a.count == b.count, "Indexed/scan hit count differs");
    for (uint32_t i=0;i<a.count;++i) {
        const auto& x=a.hits[i]; const auto& y=b.hits[i];
        require(x.shape.world==y.shape.world && x.shape.slot==y.shape.slot && x.shape.generation==y.shape.generation,
            "Indexed/scan handle differs");
        require(x.point.x==y.point.x && x.point.y==y.point.y && x.normal.x==y.normal.x
            && x.normal.y==y.normal.y && x.fraction==y.fraction, "Indexed/scan geometry differs");
    }
}
void compare(ccb2_world* w, uint32_t kind, ccb2_vec2 a, ccb2_vec2 b, uint32_t mask=0xffffffffu) {
    equal(query(w,kind,a,b,mask,false),query(w,kind,a,b,mask,true));
}
}
int main() {
    World world;
    auto* w=world.value;
    std::array<ccb2_handle,400> bodies{}, shapes{};
    for (uint32_t i=0;i<bodies.size();++i) {
        const ccb2_body_desc d{CCB2_STATIC,{static_cast<float>(i%20)*3,static_cast<float>(i/20)*3},0};
        ok(ccb2_create_body(w,&d,&bodies[i]));
        if (i%2) ok(ccb2_create_box(w,bodies[i],.5f,.5f,1,&shapes[i]));
        else ok(ccb2_create_circle(w,bodies[i],.5f,1,&shapes[i]));
        ok(ccb2_set_shape_filter(w,shapes[i],{i%2?0x80000000u:1u,0u}));
    }
    const auto cold=query(w,CCB2_POINT,{0,0},{0,0},0xffffffffu,false);
    require(cold.stats.refresh_slots==400 && cold.count==1,"Initial index refresh failed");
    const auto warm=query(w,CCB2_POINT,{0,0},{0,0},0xffffffffu,false);
    require(warm.stats.refresh_slots==0 && warm.stats.candidates<=4,"Warm localized query did not prune");
    equal(warm,query(w,CCB2_POINT,{0,0},{0,0},0xffffffffu,true));
    // Non-axis-aligned rays and small/full AABBs, both masks and exact point tests.
    for (int i=0;i<20;++i) {
        const float y=static_cast<float>(i)*3;
        compare(w,CCB2_RAY,{-2,y},{60,y+1});
        compare(w,CCB2_RAY,{60,y+1},{-2,y},0x80000000u);
        compare(w,CCB2_POINT,{3,y},{0,0});
        compare(w,CCB2_AABB,{2,y-.8f},{4,y+.8f});
    }
    compare(w,CCB2_AABB,{-5,-5},{65,65});
    // Measure warm traversal only; both modes reuse the same heap buffer.
    // Do not gate on wall-clock speed ratios on shared CI runners.
    Result result;
    for (bool scan : {true,false}) {
        const auto start=std::chrono::steady_clock::now();
        uint64_t candidates=0,nodes=0,refresh=0,hits=0;
        for (int i=0;i<300;++i) {
            const float y=static_cast<float>(i%20)*3;
            query_into(result,w,CCB2_RAY,{-2,y},{60,y},0xffffffffu,scan);
            candidates+=result.stats.candidates; nodes+=result.stats.node_visits;
            refresh+=result.stats.refresh_slots; hits+=result.count;
        }
        const auto us=std::chrono::duration_cast<std::chrono::microseconds>(std::chrono::steady_clock::now()-start).count();
        std::printf("%s: queries=300 hits=%llu candidates=%llu nodeVisits=%llu refreshSlots=%llu elapsed_us=%lld\n",
            scan?"reference":"indexed",static_cast<unsigned long long>(hits),static_cast<unsigned long long>(candidates),
            static_cast<unsigned long long>(nodes),static_cast<unsigned long long>(refresh),static_cast<long long>(us));
        require(hits==6000,"Unexpected benchmark hit count");
    }
    // Invalidation covers direct transforms, category, activation, native
    // motion, and slot reuse. Queries do not consume events or step time.
    ok(ccb2_set_transform(w,bodies[0],{70,70},.2f));
    compare(w,CCB2_POINT,{70,70},{0,0});
    require(query(w,CCB2_POINT,{70,70},{0,0},1,false).count==1,"Moved proxy missing");
    ok(ccb2_set_shape_filter(w,shapes[0],{2,0}));
    require(query(w,CCB2_POINT,{70,70},{0,0},1,false).count==0,"Old category retained");
    require(query(w,CCB2_POINT,{70,70},{0,0},2,false).count==1,"New category missing");
    ok(ccb2_set_body_property(w,bodies[0],CCB2_BODY_ENABLED,0));
    require(query(w,CCB2_POINT,{70,70},{0,0},2,false).count==0,"Disabled proxy retained");
    ok(ccb2_set_body_property(w,bodies[0],CCB2_BODY_ENABLED,1));
    ok(ccb2_set_body_type(w,bodies[0],CCB2_DYNAMIC));
    ok(ccb2_set_velocity(w,bodies[0],{6,0}));
    for(int i=0;i<10;++i) ok(ccb2_step(w,1.0f/60,4));
    compare(w,CCB2_POINT,{71,70},{0,0},2);
    require(query(w,CCB2_POINT,{71,70},{0,0},2,false).count==1,"Solver motion missing");
    ok(ccb2_destroy_shape(w,shapes[0]));
    const auto stale=shapes[0];
    ok(ccb2_create_circle(w,bodies[0],.5f,1,&shapes[0]));
    require(stale.slot==shapes[0].slot && stale.generation!=shapes[0].generation,"Slot reuse expected");
    const auto replacement=query(w,CCB2_POINT,{71,70},{0,0},1,false);
    require(replacement.count==1 && replacement.hits[0].shape.generation==shapes[0].generation,"Stale index identity");
    compare(w,CCB2_AABB,{69,69},{73,73});
    // Remove a middle dense-array entry and verify the swapped entry is
    // still indexed; remove the last entry as well, then reuse both slots.
    ok(ccb2_destroy_shape(w,shapes[123]));
    const auto reduced=query(w,CCB2_AABB,{-5,-5},{80,80},0xffffffffu,false);
    require(reduced.stats.refresh_slots==399 && reduced.count==399,"Dense shape removal failed");
    equal(reduced,query(w,CCB2_AABB,{-5,-5},{80,80},0xffffffffu,true));
    ok(ccb2_destroy_shape(w,shapes[0]));
    const auto smaller=query(w,CCB2_AABB,{-5,-5},{80,80},0xffffffffu,false);
    require(smaller.stats.refresh_slots==398 && smaller.count==398,"Dense shape second removal failed");
    ok(ccb2_create_box(w,bodies[123],.5f,.5f,1,&shapes[123]));
    ok(ccb2_create_circle(w,bodies[0],.5f,1,&shapes[0]));
    const auto restored=query(w,CCB2_AABB,{-5,-5},{80,80},0xffffffffu,false);
    require(restored.stats.refresh_slots==400 && restored.count==400,"Dense shape reuse failed");
    equal(restored,query(w,CCB2_AABB,{-5,-5},{80,80},0xffffffffu,true));
    // Step invalidates the index; cost is live shapes, not reserved slots.
    ok(ccb2_step(w,1.0f/60,4));
    const auto refreshed=query(w,CCB2_POINT,{0,0},{0,0},0xffffffffu,false);
    require(refreshed.stats.refresh_slots==400,"Post-step refresh scanned unused slots");
    std::printf("refresh: capacity=8192 liveShapes=%u inspected=%u warmInspected=%u\n",400u,refreshed.stats.refresh_slots,
        query(w,CCB2_POINT,{0,0},{0,0},0xffffffffu,false).stats.refresh_slots);
    std::array<ccb2_query_hit,1> too_small{};
    uint32_t count=123;
    ccb2_query_stats stats{123,123,123};
    require(ccb2_query_shapes_profile(w,CCB2_AABB,{-5,-5},{65,65},0xffffffffu,too_small.data(),1,&count,0,&stats)==CCB2_CAPACITY,
        "Overflow not reported");
    require(count==123 && stats.refresh_slots==123,"Failure published partial result");
    std::puts("Query index parity and invalidation passed");
}
