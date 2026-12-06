cmake_minimum_required(VERSION 3.22)
project(CocosPhysicsNativeSmoke LANGUAGES C CXX)

# Explicit local source only. PH0 smoke builds do not ship solver binaries.
set(COCOS_PHYSICS_SOURCE_DIR "" CACHE PATH "Prepared pinned physics source directory")
if(NOT IS_DIRECTORY "${COCOS_PHYSICS_SOURCE_DIR}/box2d/src" OR
   NOT IS_DIRECTORY "${COCOS_PHYSICS_SOURCE_DIR}/box3d/src" OR
   NOT EXISTS "${COCOS_PHYSICS_SOURCE_DIR}/source-receipt.json")
    message(FATAL_ERROR "Run scripts/physics/prepare-native-sources.cjs first")
endif()
set(FETCHCONTENT_FULLY_DISCONNECTED ON)
set(BUILD_SHARED_LIBS OFF)
foreach(solver BOX2D BOX3D)
    set(${solver}_DISABLE_SIMD ON CACHE BOOL "" FORCE)
    set(${solver}_DOUBLE_PRECISION OFF CACHE BOOL "" FORCE)
    set(${solver}_PROFILE OFF CACHE BOOL "" FORCE)
    set(${solver}_SAMPLES OFF CACHE BOOL "" FORCE)
    set(${solver}_UNIT_TESTS OFF CACHE BOOL "" FORCE)
    set(${solver}_BENCHMARKS OFF CACHE BOOL "" FORCE)
    set(${solver}_DOCS OFF CACHE BOOL "" FORCE)
    set(${solver}_SANITIZE OFF CACHE BOOL "" FORCE)
endforeach()

# Match Box3D's explicitly configured static MSVC runtime for both solver
# libraries and their consumers. No mixed /MD and /MT link.
if(MSVC)
    set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>")
endif()
add_subdirectory("${COCOS_PHYSICS_SOURCE_DIR}/box2d" box2d EXCLUDE_FROM_ALL)
add_subdirectory("${COCOS_PHYSICS_SOURCE_DIR}/box3d" box3d EXCLUDE_FROM_ALL)
enable_testing()
foreach(solver box2d box3d)
    add_executable(cocos-${solver}-smoke ${solver}-smoke.c)
    target_compile_features(cocos-${solver}-smoke PRIVATE c_std_17)
    target_link_libraries(cocos-${solver}-smoke PRIVATE ${solver}::${solver})
    add_test(NAME ${solver}-native-smoke COMMAND cocos-${solver}-smoke)
    set_tests_properties(${solver}-native-smoke PROPERTIES TIMEOUT 30)
endforeach()
