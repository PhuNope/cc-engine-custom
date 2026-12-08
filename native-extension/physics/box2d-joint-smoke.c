#include "box2d-bridge.h"
#include <math.h>
#include <stdio.h>
#include <stdlib.h>

#define REQUIRE(c) do { if (!(c)) { fprintf(stderr, "Joint smoke failed at line %d: %s\n", __LINE__, #c); abort(); } } while (0)
#define OK(expr) REQUIRE((expr) == CCB2_OK)

static ccb2_handle make_body(ccb2_world* world, ccb2_body_type type, float x, float y) {
    ccb2_handle result = {0};
    const ccb2_body_desc desc = {type, {x,y}, 0};
    OK(ccb2_create_body(world, &desc, &result));
    return result;
}

static void settle(ccb2_world* world) {
    for (int i = 0; i < 180; ++i) OK(ccb2_step(world, 1.0f/60.0f, 4));
}

int main(void) {
    ccb2_world* world = NULL;
    ccb2_world* foreign = NULL;
    OK(ccb2_create_world((ccb2_vec2){0,-10}, 8, &world));
    OK(ccb2_create_world((ccb2_vec2){0,0}, 4, &foreign));
    const ccb2_handle a = make_body(world, CCB2_STATIC, 0, 0);
    const ccb2_handle b = make_body(world, CCB2_DYNAMIC, 0, -3);
    const ccb2_handle other = make_body(foreign, CCB2_DYNAMIC, 0, 0);
    ccb2_handle shape = {0}, joint = {0};
    OK(ccb2_create_circle(world, b, .25f, 1, &shape));
    ccb2_distance_joint_desc desc = {{0,-.5f},{0,.5f},2,0};
    const ccb2_handle sentinel = {123,456,789};
    ccb2_handle out = sentinel;
    REQUIRE(ccb2_create_distance_joint(world,a,a,&desc,&out)==CCB2_INVALID_ARGUMENT);
    REQUIRE(ccb2_create_distance_joint(world,a,other,&desc,&out)==CCB2_INVALID_HANDLE);
    REQUIRE(ccb2_create_distance_joint(world,a,shape,&desc,&out)==CCB2_INVALID_HANDLE);
    desc.length=0;
    REQUIRE(ccb2_create_distance_joint(world,a,b,&desc,&out)==CCB2_INVALID_ARGUMENT);
    desc.length=2; desc.collide_connected=2;
    REQUIRE(ccb2_create_distance_joint(world,a,b,&desc,&out)==CCB2_INVALID_ARGUMENT);
    REQUIRE(out.world==sentinel.world && out.slot==sentinel.slot && out.generation==sentinel.generation);
    desc.collide_connected=0;
    OK(ccb2_create_distance_joint(world,a,b,&desc,&joint));
    REQUIRE(ccb2_destroy_body(world,a)==CCB2_DEPENDENCY);
    REQUIRE(ccb2_destroy_body(world,b)==CCB2_DEPENDENCY);
    REQUIRE(ccb2_destroy_shape(world,joint)==CCB2_INVALID_HANDLE);
    REQUIRE(ccb2_destroy_joint(world,shape)==CCB2_INVALID_HANDLE);
    REQUIRE(ccb2_destroy_joint(foreign,joint)==CCB2_INVALID_HANDLE);
    OK(ccb2_set_body_property(world,b,CCB2_BODY_FIXED_ROTATION,1));
    settle(world);
    ccb2_distance_joint_state state = {0};
    OK(ccb2_read_distance_joint(world,joint,&state));
    REQUIRE(fabsf(state.rest_length-2)<.001f && fabsf(state.current_length-2)<.08f);
    ccb2_body_state pose = {0};
    OK(ccb2_read_bodies(world,&b,1,&pose));
    // Anchor offsets make the body origin one meter farther than the joint length.
    REQUIRE(fabsf(pose.position.y+3)<.1f);
    REQUIRE(ccb2_set_distance_joint_length(world,joint,-1)==CCB2_INVALID_ARGUMENT);
    OK(ccb2_set_distance_joint_length(world,joint,1));
    settle(world);
    OK(ccb2_read_distance_joint(world,joint,&state));
    REQUIRE(fabsf(state.rest_length-1)<.001f && fabsf(state.current_length-1)<.08f);
    OK(ccb2_read_bodies(world,&b,1,&pose));
    REQUIRE(fabsf(pose.position.y+2)<.1f);

    // The two body dependencies are independent of shape ownership.
    OK(ccb2_destroy_shape(world,shape));
    REQUIRE(ccb2_destroy_body(world,b)==CCB2_DEPENDENCY);
    OK(ccb2_destroy_joint(world,joint));
    REQUIRE(ccb2_destroy_joint(world,joint)==CCB2_INVALID_HANDLE);
    REQUIRE(ccb2_read_distance_joint(world,joint,&state)==CCB2_INVALID_HANDLE);
    ccb2_handle next = {0};
    OK(ccb2_create_distance_joint(world,a,b,&desc,&next));
    REQUIRE(next.slot==joint.slot && next.generation!=joint.generation);
    OK(ccb2_destroy_joint(world,next));
    OK(ccb2_destroy_body(world,a));
    OK(ccb2_destroy_body(world,b));

    // Capacity failure must not create dependencies or publish handles.
    const ccb2_handle fa = make_body(foreign,CCB2_STATIC,0,0);
    const ccb2_handle fb = make_body(foreign,CCB2_STATIC,0,1);
    REQUIRE(ccb2_create_distance_joint(foreign,fa,fb,&desc,&out)==CCB2_DEPENDENCY);
    ccb2_handle filler = make_body(foreign,CCB2_DYNAMIC,0,2);
    REQUIRE(ccb2_create_distance_joint(foreign,fa,other,&desc,&out)==CCB2_CAPACITY);
    REQUIRE(out.world==sentinel.world && out.slot==sentinel.slot && out.generation==sentinel.generation);
    OK(ccb2_destroy_body(foreign,filler));
    OK(ccb2_create_distance_joint(foreign,fa,other,&desc,&next));
    OK(ccb2_destroy_joint(foreign,next));
    OK(ccb2_destroy_body(foreign,fa));
    // Whole-world teardown also owns active joints.
    const ccb2_handle last_a=make_body(world,CCB2_STATIC,0,0);
    const ccb2_handle last_b=make_body(world,CCB2_DYNAMIC,0,2);
    OK(ccb2_create_distance_joint(world,last_a,last_b,&desc,&next));
    ccb2_destroy_world(&world);
    ccb2_destroy_world(&foreign);
    REQUIRE(!world && !foreign);
    // Cocos DistanceJoint2D compatibility: a slack rope cannot push a body
    // outward, but a body under gravity stops at the upper distance limit.
    OK(ccb2_create_world((ccb2_vec2){0,0}, 4, &world));
    const ccb2_handle ra=make_body(world,CCB2_STATIC,0,0);
    const ccb2_handle rb=make_body(world,CCB2_DYNAMIC,0,-1);
    OK(ccb2_create_circle(world,rb,.25f,1,&shape));
    const ccb2_distance_joint_desc rope_desc={{0,0},{0,0},3,0};
    OK(ccb2_create_rope_joint(world,ra,rb,&rope_desc,&joint));
    settle(world);
    OK(ccb2_read_distance_joint(world,joint,&state));
    REQUIRE(fabsf(state.current_length-1)<.02f && fabsf(state.rest_length-3)<.001f);
    OK(ccb2_set_gravity(world,(ccb2_vec2){0,-10}));
    OK(ccb2_set_body_property(world,rb,CCB2_BODY_AWAKE,1));
    settle(world);
    OK(ccb2_read_distance_joint(world,joint,&state));
    REQUIRE(fabsf(state.current_length-3)<.1f);
    OK(ccb2_set_distance_joint_length(world,joint,2));
    settle(world);
    OK(ccb2_read_distance_joint(world,joint,&state));
    REQUIRE(fabsf(state.current_length-2)<.1f && fabsf(state.rest_length-2)<.001f);
    ccb2_destroy_world(&world);
    OK(ccb2_create_world((ccb2_vec2){0,-10}, 5, &world));
    const ccb2_handle sa=make_body(world,CCB2_STATIC,0,0);
    const ccb2_handle sb=make_body(world,CCB2_DYNAMIC,0,-2);
    OK(ccb2_create_circle(world,sb,.25f,1,&shape));
    const ccb2_distance_joint_desc spring_desc={{0,0},{0,0},2,0};
    ccb2_spring_tuning tuning={1,.7f};
    OK(ccb2_create_spring_joint(world,sa,sb,&spring_desc,&tuning,&joint));
    settle(world);
    OK(ccb2_read_distance_joint(world,joint,&state));
    REQUIRE(state.current_length>2.08f && state.current_length<2.5f);
    OK(ccb2_read_spring_tuning(world,joint,&tuning));
    REQUIRE(fabsf(tuning.frequency-1)<.001f && fabsf(tuning.damping_ratio-.7f)<.001f);
    tuning.frequency=-1;
    REQUIRE(ccb2_set_spring_tuning(world,joint,&tuning)==CCB2_INVALID_ARGUMENT);
    tuning.frequency=0; tuning.damping_ratio=.9f;
    OK(ccb2_set_spring_tuning(world,joint,&tuning));
    OK(ccb2_set_distance_joint_length(world,joint,3));
    settle(world);
    OK(ccb2_read_distance_joint(world,joint,&state));
    REQUIRE(fabsf(state.current_length-3)<.08f);
    tuning.frequency=2;
    OK(ccb2_set_spring_tuning(world,joint,&tuning));
    settle(world);
    OK(ccb2_read_distance_joint(world,joint,&state));
    REQUIRE(state.current_length>3.015f && state.current_length<3.2f);
    OK(ccb2_destroy_joint(world,joint));
    OK(ccb2_create_rope_joint(world,sa,sb,&spring_desc,&joint));
    REQUIRE(ccb2_read_spring_tuning(world,joint,&tuning)==CCB2_INVALID_HANDLE);
    ccb2_destroy_world(&world);
    // Revolute joint uses the same dual-parent ownership, but distance
    // operations must reject it before invoking a type-specific solver API.
    OK(ccb2_create_world((ccb2_vec2){0,0}, 6, &world));
    const ccb2_handle ha=make_body(world,CCB2_STATIC,0,0);
    const ccb2_handle hb=make_body(world,CCB2_DYNAMIC,0,-1);
    OK(ccb2_create_circle(world,hb,.25f,1,&shape));
    ccb2_revolute_joint_desc hinge={{0,0},{0,1},0,{0,-.25f,.6f,1,1,10}};
    ccb2_revolute_state hs={0};
    out=sentinel;
    REQUIRE(ccb2_create_revolute_joint(world,ha,ha,&hinge,&out)==CCB2_INVALID_ARGUMENT);
    REQUIRE(ccb2_create_revolute_joint(world,ha,shape,&hinge,&out)==CCB2_INVALID_HANDLE);
    hinge.settings.upper_angle=4;
    REQUIRE(ccb2_create_revolute_joint(world,ha,hb,&hinge,&out)==CCB2_INVALID_ARGUMENT);
    REQUIRE(out.world==sentinel.world && out.slot==sentinel.slot && out.generation==sentinel.generation);
    hinge.settings.upper_angle=.6f;
    OK(ccb2_create_revolute_joint(world,ha,hb,&hinge,&joint));
    REQUIRE(ccb2_destroy_body(world,ha)==CCB2_DEPENDENCY);
    REQUIRE(ccb2_read_distance_joint(world,joint,&state)==CCB2_INVALID_HANDLE);
    REQUIRE(ccb2_set_distance_joint_length(world,joint,1)==CCB2_INVALID_HANDLE);
    REQUIRE(ccb2_read_spring_tuning(world,joint,&tuning)==CCB2_INVALID_HANDLE);
    for(int i=0;i<30;i++) OK(ccb2_step(world,1.0f/60,4));
    OK(ccb2_read_revolute_state(world,joint,&hs));
    REQUIRE(hs.current_angle>.3f && hs.current_angle<.7f);
    REQUIRE(fabsf(hs.current_speed-1)<.1f);
    REQUIRE(hs.settings.enable_motor==1 && hs.settings.enable_limit==0);
    REQUIRE(fabsf(hs.settings.motor_speed-1)<.001f && fabsf(hs.settings.max_motor_torque-10)<.001f);
    OK(ccb2_read_bodies(world,&hb,1,&pose));
    // The body-local anchor (0,1) must remain at the static origin as it rotates.
    REQUIRE(fabsf(pose.position.x-pose.sine)<.05f);
    REQUIRE(fabsf(pose.position.y+pose.cosine)<.05f);
    hinge.settings.enable_limit=1;
    OK(ccb2_set_revolute_settings(world,joint,&hinge.settings));
    settle(world);
    OK(ccb2_read_revolute_state(world,joint,&hs));
    REQUIRE(fabsf(hs.current_angle-.6f)<.05f && fabsf(hs.current_speed)<.1f);
    REQUIRE(hs.settings.enable_limit==1);
    REQUIRE(fabsf(hs.current_motor_torque)<=10.1f);
    ccb2_revolute_settings invalid=hinge.settings;
    invalid.lower_angle=1;
    invalid.motor_speed=-1;
    REQUIRE(ccb2_set_revolute_settings(world,joint,&invalid)==CCB2_INVALID_ARGUMENT);
    OK(ccb2_read_revolute_state(world,joint,&hs));
    REQUIRE(fabsf(hs.settings.motor_speed-1)<.001f && fabsf(hs.settings.lower_angle+.25f)<.001f);
    hinge.settings.motor_speed=-1;
    OK(ccb2_set_revolute_settings(world,joint,&hinge.settings));
    settle(world);
    OK(ccb2_read_revolute_state(world,joint,&hs));
    REQUIRE(fabsf(hs.current_angle+.25f)<.05f);
    hinge.settings.enable_motor=0;
    OK(ccb2_set_revolute_settings(world,joint,&hinge.settings));
    OK(ccb2_read_revolute_state(world,joint,&hs));
    REQUIRE(hs.settings.enable_motor==0);
    OK(ccb2_destroy_shape(world,shape));
    REQUIRE(ccb2_destroy_body(world,hb)==CCB2_DEPENDENCY);
    OK(ccb2_destroy_joint(world,joint));
    REQUIRE(ccb2_read_revolute_state(world,joint,&hs)==CCB2_INVALID_HANDLE);
    OK(ccb2_create_distance_joint(world,ha,hb,&spring_desc,&next));
    REQUIRE(next.slot==joint.slot && next.generation!=joint.generation);
    REQUIRE(ccb2_read_revolute_state(world,next,&hs)==CCB2_INVALID_HANDLE);
    REQUIRE(ccb2_set_revolute_settings(world,next,&hinge.settings)==CCB2_INVALID_HANDLE);
    OK(ccb2_destroy_joint(world,next));
    OK(ccb2_destroy_body(world,ha));
    OK(ccb2_destroy_body(world,hb));
    ccb2_destroy_world(&world);
    // A vertical local axis and off-center anchor catch frame orientation,
    // reference-angle and translation-sign mistakes (not just x-axis cases).
    OK(ccb2_create_world((ccb2_vec2){5,0}, 5, &world));
    const ccb2_handle pa=make_body(world,CCB2_STATIC,0,0);
    const ccb2_handle pb=make_body(world,CCB2_DYNAMIC,-.5f,0);
    OK(ccb2_create_circle(world,pb,.25f,1,&shape));
    ccb2_prismatic_joint_desc slider={{0,0},{.5f,0},1.57079632679f,0,{0,-.75f,1.5f,1,2,20}};
    ccb2_prismatic_state ps={0};
    out=sentinel;
    REQUIRE(ccb2_create_prismatic_joint(world,pa,pa,&slider,&out)==CCB2_INVALID_ARGUMENT);
    REQUIRE(ccb2_create_prismatic_joint(world,pa,shape,&slider,&out)==CCB2_INVALID_HANDLE);
    slider.local_axis_angle=NAN;
    REQUIRE(ccb2_create_prismatic_joint(world,pa,pb,&slider,&out)==CCB2_INVALID_ARGUMENT);
    slider.local_axis_angle=1.57079632679f;
    slider.settings.enable_motor=2;
    REQUIRE(ccb2_create_prismatic_joint(world,pa,pb,&slider,&out)==CCB2_INVALID_ARGUMENT);
    slider.settings.enable_motor=1;
    REQUIRE(out.world==sentinel.world && out.slot==sentinel.slot && out.generation==sentinel.generation);
    OK(ccb2_create_prismatic_joint(world,pa,pb,&slider,&joint));
    REQUIRE(ccb2_destroy_body(world,pa)==CCB2_DEPENDENCY);
    REQUIRE(ccb2_read_distance_joint(world,joint,&state)==CCB2_INVALID_HANDLE);
    REQUIRE(ccb2_set_distance_joint_length(world,joint,1)==CCB2_INVALID_HANDLE);
    REQUIRE(ccb2_read_revolute_state(world,joint,&hs)==CCB2_INVALID_HANDLE);
    REQUIRE(ccb2_read_spring_tuning(world,joint,&tuning)==CCB2_INVALID_HANDLE);
    for(int i=0;i<30;i++) OK(ccb2_step(world,1.0f/60,4));
    OK(ccb2_read_prismatic_state(world,joint,&ps));
    REQUIRE(ps.current_translation>.7f && ps.current_translation<1.1f);
    REQUIRE(fabsf(ps.current_speed-2)<.1f);
    REQUIRE(ps.settings.enable_motor==1 && ps.settings.enable_limit==0);
    REQUIRE(fabsf(ps.settings.motor_speed-2)<.001f && fabsf(ps.settings.max_motor_force-20)<.001f);
    OK(ccb2_read_bodies(world,&pb,1,&pose));
    REQUIRE(fabsf(pose.position.x+.5f)<.05f && fabsf(pose.position.y-ps.current_translation)<.05f);
    REQUIRE(fabsf(pose.sine)<.05f && pose.cosine>.99f);
    slider.settings.enable_limit=1;
    OK(ccb2_set_prismatic_settings(world,joint,&slider.settings));
    settle(world);
    OK(ccb2_read_prismatic_state(world,joint,&ps));
    REQUIRE(fabsf(ps.current_translation-1.5f)<.05f && fabsf(ps.current_speed)<.1f);
    REQUIRE(ps.settings.enable_limit==1 && fabsf(ps.current_motor_force)<=20.1f);
    ccb2_prismatic_settings bad=slider.settings;
    bad.lower_translation=2; bad.motor_speed=-2;
    REQUIRE(ccb2_set_prismatic_settings(world,joint,&bad)==CCB2_INVALID_ARGUMENT);
    bad=slider.settings; bad.max_motor_force=-1;
    REQUIRE(ccb2_set_prismatic_settings(world,joint,&bad)==CCB2_INVALID_ARGUMENT);
    OK(ccb2_read_prismatic_state(world,joint,&ps));
    REQUIRE(fabsf(ps.settings.motor_speed-2)<.001f && fabsf(ps.settings.lower_translation+.75f)<.001f);
    slider.settings.motor_speed=-2;
    slider.settings.max_motor_force=10;
    OK(ccb2_set_prismatic_settings(world,joint,&slider.settings));
    settle(world);
    OK(ccb2_read_prismatic_state(world,joint,&ps));
    REQUIRE(fabsf(ps.current_translation+.75f)<.05f && fabsf(ps.settings.max_motor_force-10)<.001f);
    REQUIRE(fabsf(ps.current_motor_force)<=10.1f);
    slider.settings.enable_motor=0;
    slider.settings.enable_limit=0;
    OK(ccb2_set_prismatic_settings(world,joint,&slider.settings));
    OK(ccb2_read_prismatic_state(world,joint,&ps));
    REQUIRE(ps.settings.enable_motor==0 && ps.settings.enable_limit==0);
    OK(ccb2_destroy_shape(world,shape));
    REQUIRE(ccb2_destroy_body(world,pb)==CCB2_DEPENDENCY);
    OK(ccb2_destroy_joint(world,joint));
    REQUIRE(ccb2_read_prismatic_state(world,joint,&ps)==CCB2_INVALID_HANDLE);
    OK(ccb2_create_distance_joint(world,pa,pb,&spring_desc,&next));
    REQUIRE(next.slot==joint.slot && next.generation!=joint.generation);
    REQUIRE(ccb2_read_prismatic_state(world,next,&ps)==CCB2_INVALID_HANDLE);
    REQUIRE(ccb2_set_prismatic_settings(world,next,&slider.settings)==CCB2_INVALID_HANDLE);
    OK(ccb2_destroy_joint(world,next));
    OK(ccb2_destroy_body(world,pa));
    OK(ccb2_destroy_body(world,pb));
    ccb2_destroy_world(&world);
    // Weld supports independent linear and angular springs. Test a centered
    // gravity load first to isolate the linear spring from the angular one.
    OK(ccb2_create_world((ccb2_vec2){0,-10}, 5, &world));
    const ccb2_handle wa=make_body(world,CCB2_STATIC,0,0);
    const ccb2_handle wb=make_body(world,CCB2_DYNAMIC,0,0);
    OK(ccb2_create_circle(world,wb,.25f,1,&shape));
    ccb2_weld_joint_desc weld={{0,0},{0,0},0,{1,.8f,0,.5f}};
    ccb2_weld_tuning wt={0};
    out=sentinel;
    REQUIRE(ccb2_create_weld_joint(world,wa,wa,&weld,&out)==CCB2_INVALID_ARGUMENT);
    REQUIRE(ccb2_create_weld_joint(world,wa,shape,&weld,&out)==CCB2_INVALID_HANDLE);
    weld.tuning.angular_frequency=NAN;
    REQUIRE(ccb2_create_weld_joint(world,wa,wb,&weld,&out)==CCB2_INVALID_ARGUMENT);
    weld.tuning.angular_frequency=0;
    REQUIRE(out.world==sentinel.world && out.slot==sentinel.slot && out.generation==sentinel.generation);
    OK(ccb2_create_weld_joint(world,wa,wb,&weld,&joint));
    REQUIRE(ccb2_destroy_body(world,wa)==CCB2_DEPENDENCY);
    REQUIRE(ccb2_read_distance_joint(world,joint,&state)==CCB2_INVALID_HANDLE);
    REQUIRE(ccb2_read_spring_tuning(world,joint,&tuning)==CCB2_INVALID_HANDLE);
    REQUIRE(ccb2_read_revolute_state(world,joint,&hs)==CCB2_INVALID_HANDLE);
    REQUIRE(ccb2_read_prismatic_state(world,joint,&ps)==CCB2_INVALID_HANDLE);
    settle(world);
    OK(ccb2_read_bodies(world,&wb,1,&pose));
    REQUIRE(pose.position.y<-.1f && pose.position.y>-.5f);
    OK(ccb2_read_weld_tuning(world,joint,&wt));
    REQUIRE(fabsf(wt.linear_frequency-1)<.001f && fabsf(wt.linear_damping_ratio-.8f)<.001f);
    REQUIRE(wt.angular_frequency==0 && fabsf(wt.angular_damping_ratio-.5f)<.001f);
    ccb2_weld_tuning invalid_weld={0,.5f,2,-1};
    REQUIRE(ccb2_set_weld_tuning(world,joint,&invalid_weld)==CCB2_INVALID_ARGUMENT);
    OK(ccb2_read_weld_tuning(world,joint,&wt));
    REQUIRE(fabsf(wt.linear_frequency-1)<.001f && wt.angular_frequency==0);
    const ccb2_weld_tuning rigid_weld={0,.5f,0,.5f};
    OK(ccb2_set_weld_tuning(world,joint,&rigid_weld));
    settle(world);
    OK(ccb2_read_bodies(world,&wb,1,&pose));
    REQUIRE(fabsf(pose.position.y)<.05f);
    OK(ccb2_destroy_shape(world,shape));
    REQUIRE(ccb2_destroy_body(world,wb)==CCB2_DEPENDENCY);
    OK(ccb2_destroy_joint(world,joint));
    REQUIRE(ccb2_read_weld_tuning(world,joint,&wt)==CCB2_INVALID_HANDLE);
    OK(ccb2_create_distance_joint(world,wa,wb,&spring_desc,&next));
    REQUIRE(next.slot==joint.slot && next.generation!=joint.generation);
    REQUIRE(ccb2_set_weld_tuning(world,next,&rigid_weld)==CCB2_INVALID_HANDLE);
    REQUIRE(ccb2_read_weld_tuning(world,next,&wt)==CCB2_INVALID_HANDLE);
    OK(ccb2_destroy_joint(world,next));
    OK(ccb2_destroy_body(world,wa)); OK(ccb2_destroy_body(world,wb));
    ccb2_destroy_world(&world);

    // Off-center anchor under gravity creates torque. With rigid linear
    // constraint, angular softness alone permits a visible deflection.
    OK(ccb2_create_world((ccb2_vec2){0,-10}, 4, &world));
    const ccb2_handle xa=make_body(world,CCB2_STATIC,0,0);
    const ccb2_handle xb=make_body(world,CCB2_DYNAMIC,.5f,0);
    OK(ccb2_create_circle(world,xb,.25f,1,&shape));
    const ccb2_weld_joint_desc soft_weld={{0,0},{-.5f,0},0,{0,.5f,1,.8f}};
    OK(ccb2_create_weld_joint(world,xa,xb,&soft_weld,&joint));
    settle(world);
    OK(ccb2_read_bodies(world,&xb,1,&pose));
    REQUIRE(pose.sine<-.05f);
    REQUIRE(fabsf(pose.position.x-.5f*pose.cosine)<.05f);
    REQUIRE(fabsf(pose.position.y-.5f*pose.sine)<.05f);
    OK(ccb2_set_weld_tuning(world,joint,&rigid_weld));
    settle(world);
    OK(ccb2_read_bodies(world,&xb,1,&pose));
    REQUIRE(fabsf(pose.sine)<.05f && pose.cosine>.99f);
    REQUIRE(fabsf(pose.position.x-.5f)<.05f && fabsf(pose.position.y)<.05f);
    OK(ccb2_read_weld_tuning(world,joint,&wt));
    REQUIRE(wt.linear_frequency==0 && wt.angular_frequency==0);
    ccb2_destroy_world(&world); // live weld is owned by the world
    puts("Distance, rope, spring, revolute, prismatic and weld joint native ownership and constraint passed");
    return 0;
}
