cmake_minimum_required(VERSION 3.21)
project(spike_qml LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

find_package(Qt6 REQUIRED COMPONENTS Quick Gui)

qt_standard_project_setup(REQUIRES 6.5)

qt_add_executable(spike_qml main.cpp)

target_link_libraries(spike_qml PRIVATE Qt6::Quick Qt6::Gui)

# Run from the build dir with the QML next to it.
add_custom_command(TARGET spike_qml POST_BUILD
    COMMAND ${CMAKE_COMMAND} -E copy_if_different
            ${CMAKE_CURRENT_SOURCE_DIR}/Main.qml
            $<TARGET_FILE_DIR:spike_qml>/Main.qml)
