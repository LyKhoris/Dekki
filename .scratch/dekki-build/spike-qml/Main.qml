// PROTOTYPE — Dekki stack spike (Qt6/QML). Throwaway.
import QtQuick
import QtQuick.Window
import QtQuick.Effects

Window {
    id: win
    width: 1400
    height: 900
    visible: true
    title: "Dekki spike — Qt/QML"
    color: "#0a0a0b"
    flags: Qt.Window | Qt.WindowStaysOnTopHint

    property int readyCount: 0
    property int errCount: 0
    property string firstErr: ""
    property string searchText: searchField.text

    Timer {
        interval: 2000; repeat: true; running: true
        onTriggered: console.log("DIAG ready=" + win.readyCount + " err=" + win.errCount
                                 + " slots=" + grid.assignedCount + " firstErr=" + win.firstErr)
    }

    // ---- Ambient layer A: blurred single artwork (the zoom path) ----
    Image {
        anchors.fill: parent
        visible: blurMode
        source: blurMode ? blurImage : ""
        fillMode: Image.PreserveAspectCrop
        opacity: 0.75
        layer.enabled: blurMode
        layer.effect: MultiEffect {
            blurEnabled: true
            blur: 1.0
            blurMax: 64
        }
    }

    // ---- Ambient layer B: palette-derived gradient (the grid/home path) ----
    Rectangle {
        anchors.fill: parent
        visible: !blurMode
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

        // Scripted scroll so runs are comparable. Driven per frame, so every
        // rendered frame carries real scroll + decode + layout work.
        FrameAnimation {
            running: autoscroll
            onTriggered: {
                let y = flick.contentY + 12
                if (y > flick.contentHeight - flick.height - 4) y = 0
                flick.contentY = y
            }
        }

        Repeater {
            model: grid
            delegate: Item {
                id: card
                x: model.cardX
                y: model.cardY
                width: model.cardW
                height: model.cardH
                visible: model.idx >= 0
                property real lift: 0

                Image {
                    anchors.fill: parent
                    source: model.idx >= 0 ? model.imgSrc : ""
                    sourceSize.width: card.width
                    sourceSize.height: card.height
                    asynchronous: true
                    smooth: true
                    fillMode: Image.PreserveAspectFit
                    onStatusChanged: {
                        if (status === Image.Ready) win.readyCount++
                        else if (status === Image.Error) {
                            win.errCount++
                            if (win.firstErr === "") win.firstErr = source
                        }
                    }
                }

                Rectangle {
                    anchors.fill: parent
                    color: "transparent"
                    border.color: "#ffffff14"
                    border.width: 1
                }

                transform: Scale {
                    origin.x: card.width / 2
                    origin.y: card.height / 2
                    xScale: 1 + card.lift
                    yScale: 1 + card.lift
                }
                Behavior on lift { SpringAnimation { spring: 3.0; damping: 0.28 } }

                MouseArea {
                    anchors.fill: parent
                    onClicked: card.lift = card.lift > 0.01 ? 0 : 0.06
                }
            }
        }
    }

    // ---- IME / CJK probe: a real text field, focused by default ----
    Rectangle {
        anchors.horizontalCenter: parent.horizontalCenter
        anchors.top: parent.top
        anchors.topMargin: 18
        width: 460
        height: 42
        radius: 10
        color: "#1b1b1f"
        border.color: searchField.activeFocus ? "#6ea8ff" : "#ffffff22"
        border.width: 1

        TextInput {
            id: searchField
            anchors.fill: parent
            anchors.leftMargin: 14
            anchors.rightMargin: 14
            color: "#f2f2f4"
            font.pixelSize: 17
            verticalAlignment: TextInput.AlignVCenter
            focus: true
            clip: true
            Component.onCompleted: if (prefill) text = prefill

            Text {
                anchors.verticalCenter: parent.verticalCenter
                text: "タグを入力… (type a tag)"
                color: "#7d7d85"
                font: searchField.font
                visible: searchField.text.length === 0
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
