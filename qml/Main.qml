pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import QtQuick.Effects

ApplicationWindow {
    id: win
    width: 1220; height: 820
    minimumWidth: 720; minimumHeight: 540
    visible: true
    title: "Dekki"
    flags: Qt.Window | Qt.FramelessWindowHint
    palette.window: "#101010"
    palette.windowText: "#efefef"
    palette.text: "#efefef"
    palette.base: "#202020"
    palette.button: "#252525"
    palette.buttonText: "#efefef"
    palette.highlight: "#b6b6b6"
    palette.highlightedText: "#101010"
    font.pixelSize: 14
    property int selected: -1
    property var selectedWork: selected >= 0 && selected < appController.artworks.length ? appController.artworks[selected] : null
    property bool fallback: !embeddedLoginAvailable
    property bool light: Qt.styleHints.colorScheme === Qt.Light
    readonly property color base: light ? "#f5f5f5" : "#101010"
    readonly property color ink: light ? "#202020" : "#efefef"
    readonly property color muted: light ? "#626262" : "#929292"
    color: base
    function deckStatusLabel(status) {
        if (status === "complete") return "Complete"
        if (status === "partial") return "Partial"
        if (status === "indexing") return "Indexing"
        return "First page"
    }

    component QuietButton: Button {
        id: button
        padding: 10
        background: Rectangle {
            radius: 6
            color: button.down ? (win.light ? "#d6d6d6" : "#3a3a3a") : button.hovered ? (win.light ? "#e5e5e5" : "#292929") : "transparent"
            border.color: button.visualFocus ? win.ink : "transparent"
        }
        contentItem: Text {
            text: button.text; font: button.font; color: button.enabled ? win.ink : win.muted
            horizontalAlignment: Text.AlignHCenter; verticalAlignment: Text.AlignVCenter
        }
    }
    Shortcut { sequence: "/"; enabled: !loginOverlay.visible; onActivated: search.forceActiveFocus() }
    Shortcut { sequence: "Escape"; onActivated: {
        if (selected >= 0) selected = -1
        else if (loginOverlay.visible) session.cancelLogin()
        else appController.home()
    } }
    Shortcut { sequence: "Left"; enabled: selected >= 0; onActivated: selected = Math.max(0, selected - 1) }
    Shortcut { sequence: "Right"; enabled: selected >= 0; onActivated: selected = Math.min(appController.artworks.length - 1, selected + 1) }
    Shortcut { sequence: "H"; enabled: selected >= 0; onActivated: selected = Math.max(0, selected - 1) }
    Shortcut { sequence: "L"; enabled: selected >= 0; onActivated: selected = Math.min(appController.artworks.length - 1, selected + 1) }

    Rectangle {
        anchors.fill: parent
        color: "transparent"
        border.color: win.light ? "#dddddd" : "#303030"
    }
    ColumnLayout {
        anchors.fill: parent; anchors.margins: 1; spacing: 0
        Item {
            Layout.fillWidth: true; Layout.preferredHeight: 48
            MouseArea {
                anchors.fill: parent
                onPressed: win.startSystemMove()
                onDoubleClicked: win.visibility === Window.Maximized ? win.showNormal() : win.showMaximized()
            }
            RowLayout {
                anchors.fill: parent; anchors.leftMargin: 24; anchors.rightMargin: 8
                Text { text: "Dekki"; color: win.ink; font.pixelSize: 17; font.weight: Font.DemiBold }
                Item { Layout.fillWidth: true }
                Text { text: session.busy ? "Connecting…" : session.signedIn ? "Pixiv connected" : "Offline library"; color: win.muted; font.pixelSize: 12 }
                QuietButton { text: session.signedIn ? "Re-login" : "Log in"; enabled: !session.busy; onClicked: { win.fallback = !embeddedLoginAvailable; session.beginLogin() } }
                QuietButton { text: "−"; Accessible.name: "Minimize"; onClicked: win.showMinimized() }
                QuietButton { text: "□"; Accessible.name: "Maximize or restore"; onClicked: win.visibility === Window.Maximized ? win.showNormal() : win.showMaximized() }
                QuietButton { text: "×"; Accessible.name: "Close"; onClicked: win.close() }
            }
        }
        Rectangle { Layout.fillWidth: true; Layout.preferredHeight: 1; color: win.light ? "#e0e0e0" : "#292929" }
        RowLayout {
            Layout.fillWidth: true; Layout.margins: 24; spacing: 16
            QuietButton { text: "‹ Library"; visible: appController.inDeck; onClicked: { win.selected = -1; appController.home() } }
            TextField {
                id: search
                objectName: "tagSearch"
                Layout.fillWidth: true; Layout.maximumWidth: 620
                placeholderText: "Search a Pixiv tag  ·  combine tags with +"
                selectByMouse: true; color: win.ink; placeholderTextColor: win.muted
                leftPadding: 14; rightPadding: 14; topPadding: 13; bottomPadding: 13
                background: Rectangle { radius: 8; color: win.light ? "#ebebeb" : "#1d1d1d"; border.color: search.activeFocus ? win.muted : "transparent" }
                Accessible.name: "Pixiv tags"
                onAccepted: if (!inputMethodComposing) appController.search(text)
            }
            QuietButton { text: appController.busy ? "Searching…" : "Build Deck"; enabled: !appController.busy && !session.busy && search.text.trim().length > 0; onClicked: appController.search(search.text) }
            Item { Layout.fillWidth: true }
        }
        Text {
            Layout.fillWidth: true; Layout.leftMargin: 28; Layout.rightMargin: 28; Layout.bottomMargin: visible ? 18 : 0
            visible: text.length > 0
            text: appController.message || session.message
            color: win.ink; wrapMode: Text.WordWrap; font.pixelSize: 13
        }
        RowLayout {
            Layout.fillWidth: true; Layout.leftMargin: 28; Layout.rightMargin: 28; Layout.bottomMargin: 20
            Column {
                spacing: 7
                Text { textFormat: Text.PlainText; text: appController.inDeck ? appController.deckName : "Your Decks"; font.pixelSize: 26; font.weight: Font.Medium; color: win.ink }
                Text {
                    text: appController.inDeck ? appController.indexedCount + " works · " + win.deckStatusLabel(appController.deckStatus) + " · Popular" : "A place for the tags you keep coming back to."
                    font.pixelSize: 13; color: win.muted
                }
            }
            Item { Layout.fillWidth: true }
        }
        Item {
            Layout.fillWidth: true; Layout.fillHeight: true
            visible: !appController.inDeck && appController.library.length === 0
            Column {
                anchors.centerIn: parent; anchors.verticalCenterOffset: -50
                width: Math.min(460, parent.width - 64); spacing: 16
                Text { text: "Start with a tag."; font.pixelSize: 34; font.weight: Font.Medium; color: win.ink; width: parent.width; horizontalAlignment: Text.AlignHCenter }
                Text { text: session.signedIn ? "Search a tag to build your first Deck." : "Log into Pixiv, then search a tag to build your first Deck."; color: win.muted; font.pixelSize: 15; width: parent.width; wrapMode: Text.WordWrap; horizontalAlignment: Text.AlignHCenter; lineHeight: 1.4 }
                QuietButton { anchors.horizontalCenter: parent.horizontalCenter; text: session.signedIn ? "Search a tag" : "Log into Pixiv"; enabled: !session.busy; onClicked: session.signedIn ? search.forceActiveFocus() : session.beginLogin() }
            }
        }
        ScrollView {
            Layout.fillWidth: true; Layout.fillHeight: true
            visible: !appController.inDeck && appController.library.length > 0
            clip: true
            Flow {
                width: win.width - 56; x: 28; spacing: 20
                Repeater {
                    model: appController.library
                    delegate: AbstractButton {
                        id: tile
                        required property var modelData
                        width: 240; height: 340
                        onClicked: appController.openDeck(modelData.id)
                        Accessible.name: modelData.name + ", " + modelData.count + " works"
                        background: Rectangle { radius: 8; color: win.light ? "#e7e7e7" : "#1b1b1b"; border.color: tile.visualFocus ? win.ink : "transparent" }
                        contentItem: Column {
                            spacing: 10
                            Image { width: 240; height: 260; source: tile.modelData.coverId ? "image://dekki/thumb/" + tile.modelData.coverId : ""; fillMode: Image.PreserveAspectFit; asynchronous: true; sourceSize.width: 480 }
                            Text { x: 14; width: 212; textFormat: Text.PlainText; text: tile.modelData.name; elide: Text.ElideRight; color: win.ink; font.pixelSize: 16 }
                            Text { x: 14; text: tile.modelData.count + " works · " + win.deckStatusLabel(tile.modelData.status); color: win.muted; font.pixelSize: 12 }
                        }
                    }
                }
            }
        }
        Flickable {
            id: grid
            objectName: "deckGrid"
            Layout.fillWidth: true; Layout.fillHeight: true
            visible: appController.inDeck
            clip: true; contentWidth: width; contentHeight: arrangement.total
            boundsBehavior: Flickable.StopAtBounds
            property var arrangement: pack(appController.artworks, width)
            function pack(works, viewWidth) {
                const cols = Math.max(2, Math.floor((viewWidth - 40) / 250))
                const gap = 10, margin = 28
                const cw = Math.max(1, (viewWidth - margin * 2 - gap * (cols - 1)) / cols)
                let heights = [], positions = []
                for (let c = 0; c < cols; c++) heights.push(0)
                for (let i = 0; i < works.length; i++) {
                    let col = heights.indexOf(Math.min.apply(null, heights))
                    let h = Math.min(580, Math.max(60, cw * works[i].height / works[i].width))
                    positions.push({x: margin + col * (cw + gap), y: heights[col], w: cw, h: h})
                    heights[col] += h + gap
                }
                return {positions: positions, total: Math.max.apply(null, heights) + 28}
            }
            ScrollBar.vertical: ScrollBar { }
            Repeater {
                model: appController.artworks
                delegate: AbstractButton {
                    id: card
                    objectName: "artworkCard" + index
                    required property var modelData
                    required property int index
                    property var position: grid.arrangement.positions[index] || {x: 0, y: 0, w: 1, h: 1}
                    x: position.x; y: position.y; width: position.w; height: position.h
                    Accessible.name: modelData.title + " by " + modelData.artist
                    onClicked: win.selected = index
                    background: Rectangle { color: win.light ? "#e6e6e6" : "#1b1b1b"; border.color: card.visualFocus ? win.ink : "transparent" }
                    contentItem: Item {
                        Loader {
                            anchors.fill: parent
                            active: card.y + card.height >= grid.contentY - 300 && card.y <= grid.contentY + grid.height + 300
                            sourceComponent: Image {
                                source: "image://dekki/thumb/" + card.modelData.id
                                fillMode: Image.PreserveAspectFit
                                asynchronous: true; sourceSize.width: Math.ceil(card.width * win.screen.devicePixelRatio)
                                Text { anchors.centerIn: parent; visible: parent.status === Image.Error; text: "Preview unavailable"; color: win.muted; font.pixelSize: 12 }
                            }
                        }
                        Rectangle {
                            anchors.bottom: parent.bottom; width: parent.width; height: 38
                            color: "#b0101010"; visible: card.hovered || card.visualFocus
                            Text { anchors.centerIn: parent; text: card.modelData.bookmarks.toLocaleString() + " bookmarks"; color: "#efefef"; font.pixelSize: 12 }
                        }
                    }
                }
            }
        }
        Text {
            Layout.leftMargin: 28; Layout.bottomMargin: 16; Layout.topMargin: 12
            visible: appController.inDeck
            text: "Ranked by bookmarks · Thumbnail preview"
            color: win.muted; font.pixelSize: 12
        }
    }
    Rectangle {
        id: zoom
        objectName: "artworkPreview"
        anchors.fill: parent; visible: win.selectedWork !== null; color: win.base
        Image {
            id: backdrop
            anchors.fill: parent
            source: zoom.visible && win.selectedWork ? "image://dekki/thumb/" + win.selectedWork.id : ""
            sourceSize: Qt.size(320, 240)
            fillMode: Image.PreserveAspectCrop; asynchronous: true; opacity: 0.35
            layer.enabled: zoom.visible
            layer.textureSize: Qt.size(320, Math.max(1, Math.round(height * 320 / Math.max(1, width))))
            retainWhileLoading: true
            layer.effect: MultiEffect { blurEnabled: true; blur: 1; blurMax: 48; autoPaddingEnabled: false }
        }
        MouseArea { anchors.fill: parent; onClicked: win.selected = -1 }
        Image {
            anchors.fill: parent; anchors.margins: 72
            source: zoom.visible && win.selectedWork ? "image://dekki/thumb/" + win.selectedWork.id : ""
            asynchronous: true; fillMode: Image.PreserveAspectFit
        }
        QuietButton { anchors.top: parent.top; anchors.right: parent.right; anchors.margins: 20; text: "Close ×"; onClicked: win.selected = -1 }
        QuietButton { anchors.left: parent.left; anchors.verticalCenter: parent.verticalCenter; text: "‹"; enabled: win.selected > 0; onClicked: win.selected-- }
        QuietButton { anchors.right: parent.right; anchors.verticalCenter: parent.verticalCenter; text: "›"; enabled: win.selected < appController.artworks.length - 1; onClicked: win.selected++ }
        Rectangle {
            anchors.bottom: parent.bottom; width: parent.width; height: 64; color: win.light ? "#dff5f5f5" : "#df101010"
            Column {
                anchors.centerIn: parent; spacing: 5
                Text { textFormat: Text.PlainText; text: win.selectedWork ? win.selectedWork.title : ""; color: win.ink; font.pixelSize: 16; anchors.horizontalCenter: parent.horizontalCenter }
                Text { textFormat: Text.PlainText; text: win.selectedWork ? win.selectedWork.artist + " · Thumbnail preview" : ""; color: win.muted; font.pixelSize: 12; anchors.horizontalCenter: parent.horizontalCenter }
            }
        }
    }
    Rectangle {
        id: loginOverlay
        anchors.fill: parent; visible: session.loginUrl.toString().length > 0; color: win.base
        ColumnLayout {
            anchors.fill: parent; anchors.margins: 24; spacing: 16
            RowLayout {
                Text { text: "Log into Pixiv"; color: win.ink; font.pixelSize: 22 }
                Item { Layout.fillWidth: true }
                QuietButton { text: "Trouble logging in?"; onClicked: win.fallback = !win.fallback }
                QuietButton { text: "Cancel"; onClicked: session.cancelLogin() }
            }
            Text { visible: session.message.length > 0; text: session.message; color: win.ink; wrapMode: Text.WordWrap; Layout.fillWidth: true }
            Text { text: "Your login stays with Pixiv. Dekki saves your session in the system keyring."; color: win.muted; font.pixelSize: 13 }
            Loader {
                id: loginPage
                Layout.fillWidth: true; Layout.fillHeight: true
                active: loginOverlay.visible && embeddedLoginAvailable && !win.fallback
                source: active ? "Login.qml" : ""
                onStatusChanged: if (status === Loader.Error) win.fallback = true
            }
            ColumnLayout {
                visible: win.fallback; Layout.fillWidth: true; Layout.fillHeight: true; spacing: 16
                Text { text: "Log in with your browser"; font.pixelSize: 20; color: win.ink }
                Text {
                    Layout.maximumWidth: 640; Layout.fillWidth: true
                    text: "Open the login page, then open your browser’s developer tools and select the Network tab. After logging in, copy the URL of the callback request and paste it here. The code expires after about 30 seconds."
                    wrapMode: Text.WordWrap; color: win.muted; lineHeight: 1.4
                }
                QuietButton { text: "Open Pixiv login"; onClicked: Qt.openUrlExternally(session.loginUrl) }
                TextField {
                    id: code
                    Layout.fillWidth: true; Layout.maximumWidth: 640
                    placeholderText: "Callback URL or login code"; echoMode: TextInput.Password; selectByMouse: true
                    Accessible.name: "Pixiv login code"
                    onAccepted: { session.submitCode(text); clear() }
                }
                QuietButton { text: "Finish login"; onClicked: { session.submitCode(code.text); code.clear() } }
                Item { Layout.fillHeight: true }
            }
        }
    }
    // Resize from the edges without adding native window decoration.
    Repeater {
        model: [Qt.LeftEdge, Qt.RightEdge, Qt.TopEdge, Qt.BottomEdge]
        delegate: MouseArea {
            required property int modelData
            width: (modelData === Qt.LeftEdge || modelData === Qt.RightEdge) ? 5 : win.width - 10
            height: (modelData === Qt.TopEdge || modelData === Qt.BottomEdge) ? 5 : win.height - 10
            x: modelData === Qt.RightEdge ? win.width - 5 : modelData === Qt.LeftEdge ? 0 : 5
            y: modelData === Qt.BottomEdge ? win.height - 5 : modelData === Qt.TopEdge ? 0 : 5
            cursorShape: (modelData === Qt.LeftEdge || modelData === Qt.RightEdge) ? Qt.SizeHorCursor : Qt.SizeVerCursor
            onPressed: win.startSystemResize(modelData)
        }
    }
}
