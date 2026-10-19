// PROTOTYPE — Dekki stack spike (Qt6/QML). Throwaway.
import QtQuick
import QtQuick.Window

Window {
    id: win
    width: 1400
    height: 900
    visible: true
    title: "Dekki spike — Qt/QML"
    color: "#0a0a0b"

    // ---- Ambient layer: colour derived from the visible cards ----
    Rectangle {
        anchors.fill: parent
        color: grid.ambient
        opacity: 0.5
        Behavior on color { ColorAnimation { duration: 1200; easing.type: Easing.InOutQuad } }
    }

    // ---- Virtualized masonry grid ----
    Flickable {
        id: flick
        anchors.fill: parent
        contentHeight: grid.contentHeight
        clip: true

        onContentYChanged: grid.setViewport(contentY, height, width)
        onWidthChanged: grid.setViewport(contentY, height, width)
        Component.onCompleted: grid.setViewport(contentY, height, width)

        // Scripted scroll so runs are comparable. Loops back to the top.
        Timer {
            running: autoscroll
            interval: 16
            repeat: true
            onTriggered: {
                let y = flick.contentY + 14
                if (y > flick.contentHeight - flick.height - 4) y = 0
                flick.contentY = y
            }
        }

        Repeater {
            model: grid
            delegate: Item {
                x: model.x
                y: model.y
                width: model.w
                height: model.h
                visible: model.idx >= 0

                Image {
                    anchors.fill: parent
                    source: model.idx >= 0 ? "file://" + model.source : ""
                    sourceSize.width: model.w
                    sourceSize.height: model.h
                    asynchronous: true
                    smooth: true
                    fillMode: Image.PreserveAspectFit
                }

                Rectangle {
                    anchors.fill: parent
                    color: "transparent"
                    border.color: "#ffffff14"
                    border.width: 1
                }

                // Click → one interruptible spring lift (motion probe).
                property real lift: 0
                transform: Scale { origin.x: width / 2; origin.y: height / 2
                                   xScale: 1 + parent.lift; yScale: 1 + parent.lift }
                Behavior on lift {
                    SpringAnimation { spring: 3.0; damping: 0.28 }
                }
                MouseArea {
                    anchors.fill: parent
                    onClicked: parent.lift = parent.lift > 0.01 ? 0 : 0.06
                }
            }
        }
    }

    // ---- HUD ----
    Rectangle {
        anchors.left: parent.left
        anchors.top: parent.top
        anchors.margins: 14
        color: "#000000aa"
        radius: 8
        width: hud.width + 24
        height: hud.height + 16
        Text {
            id: hud
            anchors.centerIn: parent
            color: "#e8e8ea"
            font.pixelSize: 15
            text: probe.text + "   ·   items: " + grid.itemCount
        }
    }
}
