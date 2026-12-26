cmake_minimum_required(VERSION 3.22.1)
project(gnubg_mobile LANGUAGES C CXX)

set(CMAKE_C_STANDARD 11)
set(CMAKE_C_STANDARD_REQUIRED ON)
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_POSITION_INDEPENDENT_CODE ON)

find_package(Threads REQUIRED)

# Path to extracted upstream GNU Backgammon 1.08.003 sources
set(GNUBG_SRC_DIR "${CMAKE_CURRENT_SOURCE_DIR}/../third_party/gnubg-1.08.003"
    CACHE PATH "Path to upstream gnubg-1.08.003 source root")

if(NOT EXISTS "${GNUBG_SRC_DIR}/eval.c")
    message(FATAL_ERROR "GNUbg sources not found at ${GNUBG_SRC_DIR}. Extract gnubg-release-1.08.003-sources.tar.gz first.")
endif()

# Generate forwarding headers for GLib sub-includes (<glib/gstdio.h>, <glib/gprintf.h>, <glib/gi18n.h>, <glib-object.h>)
set(COMPAT_GEN_DIR "${CMAKE_CURRENT_BINARY_DIR}/compat_gen")
file(MAKE_DIRECTORY "${COMPAT_GEN_DIR}/glib")
file(WRITE "${COMPAT_GEN_DIR}/glib-object.h" "#include <glib.h>\n")
file(WRITE "${COMPAT_GEN_DIR}/glib/gstdio.h" "#include <glib.h>\n")
file(WRITE "${COMPAT_GEN_DIR}/glib/gprintf.h" "#include <glib.h>\n")
file(WRITE "${COMPAT_GEN_DIR}/glib/gi18n.h" "#include <glib.h>\n")

set(GNUBG_CORE_SOURCES
    # Upstream GNUbg headless evaluation, move generation, bearoff, IDs, MET, OSR, single-thread state
    "${GNUBG_SRC_DIR}/eval.c"
    "${GNUBG_SRC_DIR}/bearoff.c"
    "${GNUBG_SRC_DIR}/bearoffgammon.c"
    "${GNUBG_SRC_DIR}/positionid.c"
    "${GNUBG_SRC_DIR}/matchid.c"
    "${GNUBG_SRC_DIR}/matchequity.c"
    "${GNUBG_SRC_DIR}/mec.c"
    "${GNUBG_SRC_DIR}/osr.c"
    "${GNUBG_SRC_DIR}/mtsupport.c"

    # Neural net (scalar + ARM64 NEON SIMD), input encoder, evaluation cache, RNGs, lists
    "${GNUBG_SRC_DIR}/lib/neuralnet.c"
    "${GNUBG_SRC_DIR}/lib/neuralnetsse.c"
    "${GNUBG_SRC_DIR}/lib/inputs.c"
    "${GNUBG_SRC_DIR}/lib/cache.c"
    "${GNUBG_SRC_DIR}/lib/isaac.c"
    "${GNUBG_SRC_DIR}/lib/md5.c"
    "${GNUBG_SRC_DIR}/lib/list.c"
    "${GNUBG_SRC_DIR}/lib/SFMT.c"

    # Headless GLib/POSIX shims, built-in MET, overflow-safe JSON formatters, and thread-safe C API
    "${CMAKE_CURRENT_SOURCE_DIR}/gnubg_stubs.c"
    "${CMAKE_CURRENT_SOURCE_DIR}/gnubg_json.c"
    "${CMAKE_CURRENT_SOURCE_DIR}/gnubg_api.c"
)

add_library(gnubg_core STATIC ${GNUBG_CORE_SOURCES})

# compat directories come first so headless config.h and glib.h override any system headers
target_include_directories(gnubg_core PUBLIC
    "${CMAKE_CURRENT_SOURCE_DIR}"
    "${CMAKE_CURRENT_SOURCE_DIR}/compat"
    "${COMPAT_GEN_DIR}"
    "${GNUBG_SRC_DIR}"
    "${GNUBG_SRC_DIR}/lib"
)

target_compile_definitions(gnubg_core PRIVATE SFMT_MEXP=19937)

target_compile_options(gnubg_core PRIVATE
    -O3
    -fno-math-errno
    -Wno-macro-redefined
    -Wno-unused-parameter
    -Wno-sign-compare
)

target_link_libraries(gnubg_core PUBLIC Threads::Threads m)

if(ANDROID)
    find_library(ANDROID_LOG_LIB log REQUIRED)
    target_link_libraries(gnubg_core PUBLIC ${ANDROID_LOG_LIB})
endif()

# Shared library libgnubg_mobile.so exporting C API + com.gnubg.mobile.EngineBridge JNI symbols
option(GNUBG_BUILD_JNI "Build libgnubg_mobile.so shared library with JNI bridge" ON)
if(GNUBG_BUILD_JNI)
    add_library(gnubg_mobile SHARED
        "${CMAKE_CURRENT_SOURCE_DIR}/gnubg_jni.c"
        "${CMAKE_CURRENT_SOURCE_DIR}/gnubg_turbo.c"
        "${CMAKE_CURRENT_SOURCE_DIR}/turbo_rollout.cpp"
        "${CMAKE_CURRENT_SOURCE_DIR}/turbo_exact.cpp"
    )
    set_source_files_properties(
        "${CMAKE_CURRENT_SOURCE_DIR}/turbo_rollout.cpp"
        "${CMAKE_CURRENT_SOURCE_DIR}/turbo_exact.cpp"
        PROPERTIES
        COMPILE_OPTIONS "-O3;-fno-exceptions;-fno-rtti;-fno-math-errno;-Wno-unused-parameter;-Wno-sign-compare"
    )
    set_target_properties(gnubg_mobile PROPERTIES LINKER_LANGUAGE C)
    target_link_libraries(gnubg_mobile PRIVATE gnubg_core)
    if(ANDROID)
        target_link_options(gnubg_mobile PRIVATE "-Wl,-z,max-page-size=16384")
    else()
        find_package(JNI REQUIRED)
        target_include_directories(gnubg_mobile PRIVATE ${JNI_INCLUDE_DIRS})
    endif()
endif()
