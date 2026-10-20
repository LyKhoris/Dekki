pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Controls
import QtQuick.Dialogs
import QtQuick.Layouts
import QtQuick.Effects

ApplicationWindow {
    id: win
    width: 1220; height: 820
    minimumWidth: 720; minimumHeight: 540
    visible: true
    title: "Dekki"
    flags: Qt.Window | Qt.FramelessWindowHint
    palette.window: base
    palette.windowText: ink
    palette.text: ink
    palette.base: light ? "#e9e9e9" : "#1c1c1c"
    palette.button: light ? "#e2e2e2" : "#242424"
    palette.buttonText: ink
    palette.highlight: ink
    palette.highlightedText: base
    font.pixelSize: 14
    property int selected: -1
    property int zoomPage: 0
    property var zoomWork: null
    property bool zoomActive: false
    property bool zoomExpanded: false
    property real slotX: 0
    property real slotY: 0
    property real slotW: 1
    property real slotH: 1
    property real frameX: 0
    property real frameY: 0
    property real frameW: 1
    property real frameH: 1
    property real targetX: 0
    property real targetY: 0
    property real targetW: 1
    property real targetH: 1
    // Reduced motion, or hardware that already failed the ambient frame budget,
    // gets an instant open/close instead of the lift.
    readonly property bool motionInstant: appController.reducedMotion || ambientDegraded || appController.settings.performance === "accent"
    readonly property int motionDuration: motionInstant ? 0 : 260
    // Reduced motion still gets a short bloom crossfade; only travel is skipped.
    readonly property int bloomDuration: motionInstant ? 140 : motionDuration
    // A lateral pass moves the incoming and outgoing art inside the fixed frame.
    property bool passActive: false
    property int passDirection: 1
    property real passProgress: 1
    property var passOutWork: null
    property int passOutPage: 0
    property int passDurationOverride: -1
    readonly property int passDuration: motionInstant ? 0
        : (passDurationOverride >= 0 ? passDurationOverride : 170)
    readonly property string passOutThumbSource: passOutWork
        ? "image://dekki/thumb/" + passOutWork.id + (passOutPage > 0 ? "/" + passOutPage : "") : ""
    readonly property string passOutFullSource: passOutWork
        ? "image://dekki/full/" + passOutWork.id + (passOutPage > 0 ? "/" + passOutPage : "") : ""
    property bool deckWasOpen: false
    property var selectedWork: selected >= 0 && selected < appController.artworks.length
        ? appController.artworks[selected] : (zoomActive ? zoomWork : null)
    readonly property string zoomThumbSource: zoomActive && selectedWork
        ? "image://dekki/thumb/" + selectedWork.id + (zoomPage > 0 ? "/" + zoomPage : "") : ""
    readonly property string zoomFullSource: zoomActive && selectedWork
        ? "image://dekki/full/" + selectedWork.id + (zoomPage > 0 ? "/" + zoomPage : "") : ""
    property int focusedCard: -1
    property int hoveredCard: -1
    property int contextWorkId: 0
    property var contextWork: contextWorkId > 0 ? findWork(contextWorkId) : null
    property int paletteIndex: 0
    property var paletteResults: []
    property int downloadWorkId: 0
    property string lastPaletteAction: ""
    property bool addOpen: false
    property bool topHover: false
    property bool wasInDeck: false
    readonly property bool typing: addOpen || palette.visible || loginOverlay.visible
    function findWork(id) {
        for (let i = 0; i < appController.artworks.length; ++i)
            if (appController.artworks[i].id === id) return appController.artworks[i]
        return null
    }
    function focusCard(index) {
        if (!appController.inDeck || appController.artworks.length === 0) return
        focusedCard = Math.max(0, Math.min(appController.artworks.length - 1, index))
        const p = grid.arrangement.positions[focusedCard]
        if (!p) return
        if (p.y < grid.contentY + 70) grid.contentY = Math.max(0, p.y - 92)
        else if (p.y + p.h > grid.contentY + grid.height - 36)
            grid.contentY = Math.max(0, p.y + p.h - grid.height + 52)
    }
    function paletteWork() {
        if (selectedWork) return selectedWork
        const current = contextWork ||
            (appController.artworks.length > 0 ? appController.artworks[Math.max(0, focusedCard)] : null)
        return current || null
    }
    function workActions(work, query) {
        if (!work) return []
        const q = query.toLowerCase()
        const actions = [
            {label: "Open on Pixiv", kind: "open", workId: work.id},
            {label: work.kept ? "Remove from kept" : "Keep", kind: "keep", workId: work.id},
            {label: "Download", kind: "download", workId: work.id},
            {label: "Copy link", kind: "copy", workId: work.id}
        ]
        return actions.filter(a => a.label.toLowerCase().includes(q))
    }
    function refreshPalette() {
        const query = paletteInput.text.trim()
        const q = query.toLowerCase()
        let results = []
        const decks = appController.library
        for (let i = 0; i < decks.length; ++i) {
            if (q.length === 0 || decks[i].name.toLowerCase().includes(q))
                results.push({label: "Open Deck · " + decks[i].name, kind: "deck", deckId: decks[i].id})
        }
        if (query.length > 0)
            results.push({label: "Search tag · " + query, kind: "search", query: query})
        results = results.concat(workActions(paletteWork(), query))
        paletteResults = results
        paletteIndex = results.length > 0 ? 0 : -1
    }
    function activatePalette(result) {
        if (!result) return
        lastPaletteAction = result.kind
        if (result.kind === "deck") appController.openDeck(result.deckId)
        else if (result.kind === "search") appController.search(result.query)
        else if (result.kind === "open") Qt.openUrlExternally(appController.pixivUrl(result.workId))
        else if (result.kind === "keep") {
            const target = appController.artworks.find(w => w.id === result.workId)
            appController.setKept(result.workId, target ? !target.kept : true)
        }
        else if (result.kind === "download") appController.requestDownload(result.workId)
        else if (result.kind === "copy") appController.copyLink(result.workId)
        closePalette()
    }
    function openPalette() {
        palette.visible = true
        paletteInput.text = ""
        refreshPalette()
        paletteInput.forceActiveFocus()
    }
    function closePalette() {
        palette.visible = false
        paletteInput.focus = false
        if (appController.inDeck) grid.forceActiveFocus()
        else win.contentItem.forceActiveFocus()
    }
    property bool fallback: !embeddedLoginAvailable
    // Dark only. The interface is designed as a dark surface first; light mode
    // is not a supported product mode.
    property bool light: false
    readonly property color base: light ? "#f4f4f4" : "#0c0c0c"
    readonly property color ink: light ? "#1d1d1d" : "#ededed"
    readonly property color muted: light ? "#666666" : "#8c8c8c"
    readonly property color hairline: light ? "#18000000" : "#18ffffff"
    color: base
    function deckStatusLabel(status) {
        if (status === "complete") return "Complete"
        if (status === "partial") return "Partial"
        if (status === "indexing") return "Indexing"
        return "Indexing"
    }
    function statusColour(status) {
        if (status === "complete") return light ? "#5f9e68" : "#7ccf8a"
        if (status === "partial") return light ? "#a4822e" : "#d9b25a"
        return light ? "#8a8a8a" : "#777777"
    }
    function homeSortLabel(mode) {
        if (mode === "name") return "Name"
        if (mode === "works") return "Works"
        return "Recent"
    }
    property var ambientColors: []
    property bool ambientDegraded: false
    readonly property string ambientPreference: appController.settings.performance === "accent"
        ? "accent" : (ambientOverride.length > 0 ? ambientOverride : "auto")
    readonly property string ambientMode: ambientPreference === "auto"
        ? (ambientDegraded ? "accent" : "full") : ambientPreference
    readonly property color ambientPrimary: ambientColors.length > 0 ? ambientColors[0] : ink
    function refreshAmbient() {
        let palettes = []
        if (selectedWork) {
            if (selectedWork.palette && selectedWork.palette.length > 0) palettes.push(selectedWork.palette)
        } else if (appController.inDeck) {
            const positions = grid.arrangement.positions
            const works = appController.artworks
            let lo = 0, hi = positions.length
            while (lo < hi) {
                const mid = (lo + hi) >> 1
                if (positions[mid].y + positions[mid].h < grid.contentY) lo = mid + 1
                else hi = mid
            }
            for (let i = lo; i < positions.length && palettes.length < 30; ++i) {
                if (positions[i].y > grid.contentY + grid.height) break
                const palette = works[i] ? works[i].palette : undefined
                if (palette && palette.length > 0) palettes.push(palette)
            }
        } else {
            // Home: one colour per Deck, not an averaged blend. Each visible
            // cover gets a region of the background.
            let hues = []
            for (let i = 0; i < appController.library.length; ++i) {
                const palette = appController.library[i].palette
                if (!palette || palette.length === 0) continue
                let best = palette[0]
                let bestScore = -1
                for (let j = 0; j < palette.length; ++j) {
                    const c = Qt.color(palette[j])
                    if (!c.valid) continue
                    const score = c.hsvSaturation * (0.35 + c.hsvValue)
                    if (score > bestScore) { bestScore = score; best = palette[j] }
                }
                hues.push(best)
            }
            ambientColors = hues
            return
        }
        ambientColors = palettes.length > 0 ? appController.blendPalettes(palettes) : []
    }
    function frameTarget(work) {
        if (!work) return {x: 0, y: 0, w: 1, h: 1}
        const marginX = Math.max(24, Math.min(88, win.width * 0.06))
        const top = Math.max(28, Math.min(64, win.height * 0.06))
        const bottom = 128
        const maxW = Math.max(1, win.width - marginX * 2)
        const maxH = Math.max(1, win.height - top - bottom)
        const scale = Math.min(maxW / Math.max(1, work.width), maxH / Math.max(1, work.height))
        const w = Math.max(1, work.width * scale)
        const h = Math.max(1, work.height * scale)
        return {x: (win.width - w) / 2, y: top + (maxH - h) / 2, w: w, h: h}
    }
    function openZoom(index, cardItem) {
        deckLayer.interruptDeal()
        if (index < 0 || index >= appController.artworks.length) return
        const work = appController.artworks[index]
        // Map the packed card slot, not its deal/pass transform. Keyboard opens
        // have no delegate reference; use the packed geometry instead.
        let origin, originW, originH
        if (cardItem) {
            origin = grid.mapToItem(zoom, cardItem.x, cardItem.y)
            originW = cardItem.width; originH = cardItem.height
        } else {
            const packed = grid.arrangement.positions[index] || {x: 0, y: 0, w: 1, h: 1}
            origin = grid.mapToItem(zoom, packed.x, packed.y)
            originW = packed.w; originH = packed.h
        }
        slotX = origin.x; slotY = origin.y; slotW = originW; slotH = originH
        const target = frameTarget(work)
        targetX = target.x; targetY = target.y; targetW = target.w; targetH = target.h
        zoomWork = work
        zoomPage = 0
        selected = index
        zoomExpanded = false
        openAnim.stop(); closeAnim.stop()
        passAnim.stop(); passActive = false; passOutWork = null; passProgress = 1
        if (motionInstant) {
            frameX = target.x; frameY = target.y; frameW = target.w; frameH = target.h
            zoomActive = true; zoomExpanded = true
            return
        }
        frameX = origin.x; frameY = origin.y; frameW = originW; frameH = originH
        zoomActive = true
        openAnim.start()
    }
    function closeZoom() {
        if (selected < 0 && !zoomActive) return
        selected = -1
        passAnim.stop(); passActive = false; passOutWork = null; passProgress = 1
        if (!zoomActive) return
        zoomExpanded = false
        if (motionInstant) {
            zoomActive = false; zoomWork = null
            return
        }
        openAnim.stop(); closeAnim.stop()
        closeAnim.start()
    }
    function movePage(delta) {
        if (!selectedWork) return
        const pages = Math.max(1, selectedWork.pages || 1)
        zoomPage = Math.max(0, Math.min(pages - 1, zoomPage + delta))
    }
    function moveWork(delta) {
        if (selected < 0) return
        const next = Math.max(0, Math.min(appController.artworks.length - 1, selected + delta))
        if (next === selected) return
        deckLayer.interruptDeal()
        passOutWork = selectedWork
        passOutPage = zoomPage
        selected = next
        zoomWork = appController.artworks[selected]
        if (passDuration <= 0) {
            passActive = false; passOutWork = null; passProgress = 1
            return
        }
        passAnim.stop()
        passDirection = delta > 0 ? 1 : -1
        passProgress = 0
        passActive = true
        passAnim.start()
    }
    // A Deck open arms the deal; any controller change can also mean live
    // arrivals, which must settle quietly instead of re-dealing the grid.
    function noteDeckChange() {
        if (appController.inDeck && !deckWasOpen) {
            deckWasOpen = true
            deckLayer.armDeal()
        } else if (!appController.inDeck && deckWasOpen) {
            deckWasOpen = false
            deckLayer.cancelDeal()
        }
        deckLayer.noteArtworkChange()
    }
    function tagLabel(work) {
        if (!work || !work.tags) return ""
        let names = []
        for (let i = 0; i < work.tags.length; ++i) {
            const tag = work.tags[i]
            if (!tag) continue
            const name = tag.translated || tag.name
            if (name) names.push("#" + name)
        }
        return names.join("   ")
    }

    component QuietButton: Button {
        id: button
        padding: 9
        background: Rectangle {
            radius: 7
            color: button.down ? (win.light ? "#d4d4d4" : "#3a3a3a")
                 : button.hovered ? (win.light ? "#e4e4e4" : "#242424") : "transparent"
            border.color: button.visualFocus ? win.ink : "transparent"
            border.width: 1
        }
        contentItem: Text {
            text: button.text; font: button.font; color: button.enabled ? win.ink : win.muted
            horizontalAlignment: Text.AlignHCenter; verticalAlignment: Text.AlignVCenter
        }
    }

    component Chip: AbstractButton {
        id: chip
        padding: 8
        implicitHeight: 28
        background: Rectangle {
            radius: 14
            color: chip.checked ? (win.light ? "#dcdcdc" : "#2b2b2b")
                 : chip.hovered ? (win.light ? "#e7e7e7" : "#202020") : (win.light ? "#ececec" : "#171717")
            border.color: chip.visualFocus ? win.ink : win.hairline
            border.width: 1
        }
        contentItem: Text {
            text: chip.text; color: chip.checked ? win.ink : win.muted; font.pixelSize: 12
            horizontalAlignment: Text.AlignHCenter; verticalAlignment: Text.AlignVCenter
        }
    }

    component StatusChip: Rectangle {
        id: status
        property string text
        implicitWidth: statusLabel.implicitWidth + 16
        implicitHeight: 28
        radius: 14
        color: win.light ? "#ececec" : "#171717"
        border.color: win.hairline
        border.width: 1
        Accessible.role: Accessible.StaticText
        Accessible.name: "Sort: " + status.text
        Text {
            id: statusLabel
            anchors.centerIn: parent
            text: status.text
            color: win.muted
            font.pixelSize: 12
        }
    }

    component WindowButtons: Row {
        spacing: 2
        QuietButton { text: "−"; Accessible.name: "Minimize"; onClicked: win.showMinimized() }
        QuietButton { text: "□"; Accessible.name: "Maximize or restore"; onClicked: win.visibility === Window.Maximized ? win.showNormal() : win.showMaximized() }
        QuietButton { text: "×"; Accessible.name: "Close"; onClicked: win.close() }
    }

    Shortcut { sequence: "Ctrl+,"; onActivated: settingsDialog.open() }
    Shortcut { sequence: "Ctrl+R"; onActivated: appController.refresh() }
    Shortcut { sequence: "/"; enabled: !loginOverlay.visible && !palette.visible && !cheatSheet.visible; onActivated: {
        win.selected = -1
        win.addOpen = true
    } }
    Shortcut { sequence: "Escape"; onActivated: {
        deckLayer.interruptDeal()
        if (win.addOpen) win.addOpen = false
        else if (cheatSheet.visible) cheatSheet.visible = false
        else if (palette.visible) win.closePalette()
        else if (cardMenu.visible) cardMenu.close()
        else if (selected >= 0 || zoomActive) win.closeZoom()
        else if (loginOverlay.visible) session.cancelLogin()
        else if (appController.inDeck) appController.home()
    } }
    Shortcut { sequence: "Ctrl+K"; enabled: !loginOverlay.visible; onActivated: palette.visible ? win.closePalette() : win.openPalette() }
    Shortcut { sequence: "Meta+K"; enabled: !loginOverlay.visible; onActivated: palette.visible ? win.closePalette() : win.openPalette() }
    Shortcut { sequence: "?"; enabled: !win.typing; onActivated: cheatSheet.visible = !cheatSheet.visible }
    Shortcut { sequence: "Shift+/"; enabled: !win.typing; onActivated: cheatSheet.visible = !cheatSheet.visible }
    Shortcut { sequence: "H"; enabled: !win.typing && appController.inDeck && selected < 0; onActivated: { deckLayer.interruptDeal(); appController.home() } }
    Shortcut { sequence: "Return"; enabled: !win.typing && appController.inDeck && selected < 0 && focusedCard >= 0 && grid.activeFocus; onActivated: win.openZoom(focusedCard) }
    Shortcut { sequence: "Left"; enabled: !win.typing && selected >= 0; onActivated: win.moveWork(-1) }
    Shortcut { sequence: "Right"; enabled: !win.typing && selected >= 0; onActivated: win.moveWork(1) }
    Shortcut { sequence: "h"; enabled: !win.typing && selected >= 0; onActivated: win.moveWork(-1) }
    Shortcut { sequence: "l"; enabled: !win.typing && selected >= 0; onActivated: win.moveWork(1) }
    Shortcut { sequence: "Up"; enabled: !win.typing && selected >= 0; onActivated: win.movePage(-1) }
    Shortcut { sequence: "Down"; enabled: !win.typing && selected >= 0; onActivated: win.movePage(1) }
    Shortcut { sequence: "k"; enabled: !win.typing && selected >= 0; onActivated: win.movePage(-1) }
    Shortcut { sequence: "j"; enabled: !win.typing && selected >= 0; onActivated: win.movePage(1) }
    Shortcut { sequence: "Left"; enabled: !win.typing && appController.inDeck && selected < 0; onActivated: win.focusCard(focusedCard < 0 ? 0 : focusedCard - 1) }
    Shortcut { sequence: "Right"; enabled: !win.typing && appController.inDeck && selected < 0; onActivated: win.focusCard(focusedCard < 0 ? 0 : focusedCard + 1) }
    Shortcut { sequence: "h"; enabled: !win.typing && appController.inDeck && selected < 0; onActivated: win.focusCard(focusedCard < 0 ? 0 : focusedCard - 1) }
    Shortcut { sequence: "l"; enabled: !win.typing && appController.inDeck && selected < 0; onActivated: win.focusCard(focusedCard < 0 ? 0 : focusedCard + 1) }
    Shortcut { sequence: "j"; enabled: !win.typing && appController.inDeck && selected < 0; onActivated: win.focusCard(focusedCard + Math.max(2, Math.floor((win.width - 24) / 250))) }
    Shortcut { sequence: "k"; enabled: !win.typing && appController.inDeck && selected < 0; onActivated: win.focusCard(focusedCard - Math.max(2, Math.floor((win.width - 24) / 250))) }
    Shortcut { sequence: "Down"; enabled: !win.typing && appController.inDeck && selected < 0; onActivated: win.focusCard(focusedCard + Math.max(2, Math.floor((win.width - 24) / 250))) }
    Shortcut { sequence: "Up"; enabled: !win.typing && appController.inDeck && selected < 0; onActivated: win.focusCard(focusedCard - Math.max(2, Math.floor((win.width - 24) / 250))) }

    Timer { id: ambientSettle; interval: 250; repeat: false; onTriggered: win.refreshAmbient() }
    Connections {
        target: appController
        function onChanged() {
            ambientSettle.restart()
            win.noteDeckChange()
            if (!appController.inDeck) win.focusedCard = -1
            else win.focusedCard = Math.min(win.focusedCard, appController.artworks.length - 1)
            if (appController.inDeck && !win.wasInDeck) grid.forceActiveFocus()
            win.wasInDeck = appController.inDeck
        }
    }
    // Auto-degradation: if the ambient path cannot hold the frame budget, keep
    // the art-derived accent but drop the animated gradient.
    FrameAnimation {
        id: ambientProbe
        running: win.ambientMode === "full" && win.ambientPreference === "auto"
        property int frames: 0
        property real total: 0
        onTriggered: {
            frames++
            total += frameTime
            if (frames >= 120) {
                if (total / frames > 20) win.ambientDegraded = true
                frames = 0; total = 0
            }
        }
    }
    Component.onCompleted: ambientSettle.restart()
    onSelectedChanged: if (selected >= 0) zoomPage = 0
    onSelectedWorkChanged: {
        if (selectedWork) win.refreshAmbient()
        else {
            ambientSettle.restart()
            if (appController.inDeck) grid.forceActiveFocus()
        }
    }
    ParallelAnimation {
        id: openAnim
        NumberAnimation { target: zoomFrame; property: "x"; to: win.targetX; duration: win.motionDuration; easing.type: Easing.OutCubic }
        NumberAnimation { target: zoomFrame; property: "y"; to: win.targetY; duration: win.motionDuration; easing.type: Easing.OutCubic }
        NumberAnimation { target: zoomFrame; property: "width"; to: win.targetW; duration: win.motionDuration; easing.type: Easing.OutCubic }
        NumberAnimation { target: zoomFrame; property: "height"; to: win.targetH; duration: win.motionDuration; easing.type: Easing.OutCubic }
        onFinished: win.zoomExpanded = true
    }
    ParallelAnimation {
        id: closeAnim
        NumberAnimation { target: zoomFrame; property: "x"; to: win.slotX; duration: win.motionDuration; easing.type: Easing.InOutQuad }
        NumberAnimation { target: zoomFrame; property: "y"; to: win.slotY; duration: win.motionDuration; easing.type: Easing.InOutQuad }
        NumberAnimation { target: zoomFrame; property: "width"; to: win.slotW; duration: win.motionDuration; easing.type: Easing.InOutQuad }
        NumberAnimation { target: zoomFrame; property: "height"; to: win.slotH; duration: win.motionDuration; easing.type: Easing.InOutQuad }
        onFinished: { win.zoomActive = false; win.zoomWork = null }
    }
    NumberAnimation {
        id: passAnim
        target: win; property: "passProgress"
        from: 0; to: 1; duration: win.passDuration
        easing.type: Easing.InOutCubic
        onFinished: { win.passActive = false; win.passOutWork = null; win.passProgress = 1 }
    }

    // A thin drag strip keeps the frameless window movable without permanent chrome.
    Item {
        anchors.fill: parent
        anchors.bottomMargin: 8
        z: 0
        MouseArea {
            anchors.top: parent.top; anchors.left: parent.left; anchors.right: parent.right
            height: 44
            z: 2
            onPressed: win.startSystemMove()
            onDoubleClicked: win.visibility === Window.Maximized ? win.showNormal() : win.showMaximized()
        }
    }

    Item {
        id: ambient
        anchors.fill: parent
        readonly property color c1: win.ambientColors.length > 0 ? win.ambientColors[0] : win.base
        readonly property color c2: win.ambientColors.length > 1 ? win.ambientColors[1] : c1
        readonly property color c3: win.ambientColors.length > 2 ? win.ambientColors[2] : c2
        visible: win.ambientMode === "full" && win.ambientColors.length > 0
        opacity: visible ? 0.72 : 0
        Behavior on opacity { NumberAnimation { duration: 900; easing.type: Easing.InOutQuad } }
        layer.enabled: visible
        layer.textureSize: Qt.size(128, 128)
        Rectangle {
            anchors.fill: parent
            gradient: Gradient {
                GradientStop {
                    position: 0.0; color: ambient.c1
                    Behavior on color { ColorAnimation { duration: 1400; easing.type: Easing.InOutQuad } }
                }
                GradientStop {
                    position: 0.55; color: ambient.c2
                    Behavior on color { ColorAnimation { duration: 1400; easing.type: Easing.InOutQuad } }
                }
                GradientStop {
                    position: 1.0; color: ambient.c3
                    Behavior on color { ColorAnimation { duration: 1400; easing.type: Easing.InOutQuad } }
                }
            }
        }
        Canvas {
            anchors.fill: parent
            opacity: 0.5
            onWidthChanged: requestPaint()
            onHeightChanged: requestPaint()
            onPaint: {
                const ctx = getContext("2d")
                ctx.reset()
                const gradient = ctx.createRadialGradient(width / 2, height / 2,
                    Math.min(width, height) * 0.28, width / 2, height / 2,
                    Math.max(width, height) * 0.78)
                gradient.addColorStop(0, "rgba(0,0,0,0)")
                gradient.addColorStop(1, "rgba(0,0,0,0.85)")
                ctx.fillStyle = gradient
                ctx.fillRect(0, 0, width, height)
            }
        }
    }

    // Window controls are a top-edge hover layer, not persistent chrome.
    Item {
        anchors.fill: parent
        z: 40
        MouseArea {
            anchors.top: parent.top; anchors.left: parent.left; anchors.right: parent.right
            height: 46
            acceptedButtons: Qt.NoButton
            hoverEnabled: true
            onEntered: win.topHover = true
            onExited: win.topHover = false
        }
        Rectangle {
            anchors.right: parent.right; anchors.top: parent.top
            anchors.rightMargin: 12; anchors.topMargin: 10
            width: windowButtons.implicitWidth + 4
            height: 34
            radius: 9
            color: win.light ? "#e6ffffff" : "#e6141416"
            border.color: win.hairline; border.width: 1
            opacity: win.topHover && !win.zoomActive ? 1 : 0
            visible: opacity > 0
            Behavior on opacity { NumberAnimation { duration: 160 } }
            WindowButtons {
                id: windowButtons
                anchors.centerIn: parent
            }
        }
    }

    Item {
        id: homeLayer
        anchors.fill: parent
        visible: !appController.inDeck

        // Drag the frameless window from the top strip on Home.
        MouseArea {
            anchors.top: parent.top; anchors.left: parent.left; anchors.right: parent.right
            height: 44
            z: 2
            onPressed: win.startSystemMove()
            onDoubleClicked: win.visibility === Window.Maximized ? win.showNormal() : win.showMaximized()
        }

        Flickable {
            id: homeScroll
            anchors.fill: parent
            clip: true
            contentWidth: width
            contentHeight: Math.max(height, homeFlow.y + homeFlow.height + 48)
            boundsBehavior: Flickable.StopAtBounds
            onContentYChanged: ambientSettle.restart()
            ScrollBar.vertical: ScrollBar { }

            Flow {
                id: homeFlow
                readonly property int gap: 30
                readonly property int maxCols: Math.max(1,
                    Math.floor((homeScroll.width - 120 + gap) / (230 + gap)))
                readonly property int cols: Math.min(appController.library.length + 1, maxCols)
                readonly property real tileWidth: Math.min(270,
                    (homeScroll.width - 120 - gap * (cols - 1)) / cols)
                width: cols * tileWidth + (cols - 1) * gap
                x: (homeScroll.width - width) / 2
                y: Math.max(40, (homeScroll.height - height) / 2)
                spacing: gap

                Repeater {
                    model: appController.library.length + 1
                    delegate: Item {
                        id: homeCard
                        required property int index
                        readonly property bool isAdd: index === appController.library.length
                        readonly property var modelData: isAdd ? null : appController.library[index]
                        readonly property bool hovered: !win.addOpen && (homeCard.containsMouse || homeCard.activeFocus)
                        width: homeFlow.tileWidth
                        height: width * 4 / 3
                        activeFocusOnTab: true
                        objectName: isAdd ? "addDeckCard" : "deckTile" + index
                        Accessible.role: Accessible.Button
                        Accessible.name: isAdd
                            ? "Add a Deck"
                            : modelData.name + ", " + modelData.count + " works, "
                              + win.deckStatusLabel(modelData.status)
                        Keys.onReturnPressed: {
                            if (isAdd) win.addOpen = true
                            else appController.openDeck(modelData.id)
                        }
                        Keys.onSpacePressed: {
                            if (isAdd) win.addOpen = true
                            else appController.openDeck(modelData.id)
                        }

                        // Rounded shadow: blur a rounded rect behind the tile
                        // rather than casting a square MultiEffect shadow.
                        Rectangle {
                            anchors.fill: parent
                            anchors.margins: -12
                            radius: 38
                            color: "#000000"
                            opacity: homeCard.hovered ? 0.78 : 0.56
                            layer.enabled: true
                            layer.effect: MultiEffect {
                                blurEnabled: true
                                blur: 0.85
                                blurMax: 44
                                autoPaddingEnabled: true
                            }
                            z: -1
                        }

                        Rectangle {
                            id: homeSurface
                            anchors.fill: parent
                            radius: 26
                            clip: true
                            color: win.light ? "#e8e8e6" : "#161619"

                            Image {
                                anchors.fill: parent
                                visible: !homeCard.isAdd && homeCard.modelData
                                source: homeCard.isAdd || !homeCard.modelData || !homeCard.modelData.coverId
                                    ? "" : "image://dekki/thumb/" + homeCard.modelData.coverId
                                fillMode: Image.PreserveAspectCrop
                                asynchronous: true
                                sourceSize.width: 640
                                opacity: status === Image.Ready ? 1 : 0
                                Behavior on opacity { NumberAnimation { duration: 220 } }
                            }

                            // The add card is a skeleton, not a Deck.
                            Rectangle {
                                visible: homeCard.isAdd
                                anchors.fill: parent
                                color: win.light ? "#ececea" : "#151518"
                                Rectangle {
                                    width: parent.width * 0.55
                                    height: parent.height * 1.3
                                    y: -parent.height * 0.15
                                    rotation: 18
                                    gradient: Gradient {
                                        orientation: Gradient.Horizontal
                                        GradientStop { position: 0.0; color: "transparent" }
                                        GradientStop { position: 0.5; color: win.light ? "#90ffffff" : "#12ffffff" }
                                        GradientStop { position: 1.0; color: "transparent" }
                                    }
                                    SequentialAnimation on x {
                                        loops: Animation.Infinite
                                        NumberAnimation {
                                            from: -homeSurface.width
                                            to: homeSurface.width
                                            duration: 2600
                                            easing.type: Easing.InOutQuad
                                        }
                                        PauseAnimation { duration: 700 }
                                    }
                                }
                                Text {
                                    anchors.centerIn: parent
                                    text: "+"
                                    color: win.ink
                                    opacity: homeCard.hovered ? 0.9 : 0.32
                                    Behavior on opacity { NumberAnimation { duration: 140 } }
                                    font.family: "Inter"
                                    font.pixelSize: Math.max(28, Math.round(homeCard.width * 0.12))
                                    font.weight: Font.Light
                                }
                                Text {
                                    anchors.horizontalCenter: parent.horizontalCenter
                                    anchors.top: parent.verticalCenter
                                    anchors.topMargin: 20
                                    text: "New deck"
                                    color: win.muted
                                    opacity: homeCard.hovered ? 1 : 0
                                    Behavior on opacity { NumberAnimation { duration: 140 } }
                                    font.family: "Inter"; font.pixelSize: 12; font.weight: Font.Medium
                                }
                            }

                            // Hover veil + the Deck name, centred and only on hover.
                            Rectangle {
                                visible: !homeCard.isAdd
                                anchors.fill: parent
                                color: "#000000"
                                opacity: homeCard.hovered ? 0.30 : 0
                                Behavior on opacity { NumberAnimation { duration: 140 } }
                            }
                            Text {
                                visible: !homeCard.isAdd && homeCard.modelData
                                anchors.centerIn: parent
                                width: parent.width - 36
                                text: homeCard.isAdd || !homeCard.modelData ? "" : homeCard.modelData.name
                                color: "#ffffff"
                                opacity: homeCard.hovered ? 1 : 0
                                Behavior on opacity { NumberAnimation { duration: 140 } }
                                font.family: "Inter"
                                font.pixelSize: Math.max(16, Math.round(homeCard.width * 0.075))
                                font.weight: Font.Medium
                                font.letterSpacing: -0.2
                                horizontalAlignment: Text.AlignHCenter
                                wrapMode: Text.WordWrap
                            }

                            Rectangle {
                                anchors.fill: parent
                                radius: 26
                                color: "transparent"
                                border.color: homeCard.activeFocus ? win.ink
                                    : homeCard.hovered ? win.hairline : win.hairline
                                border.width: homeCard.activeFocus ? 2 : 1
                            }
                        }

                        MouseArea {
                            id: homeCardMouse
                            anchors.fill: parent
                            hoverEnabled: true
                            preventStealing: true
                            cursorShape: Qt.PointingHandCursor
                            onClicked: {
                                homeCard.forceActiveFocus()
                                if (homeCard.isAdd) win.addOpen = true
                                else appController.openDeck(homeCard.modelData.id)
                            }
                        }
                        // The wrapper's hovered binding needs this MouseArea's state.
                        property alias containsMouse: homeCardMouse.containsMouse
                    }
                }
            }
        }

        // Errors appear as a transient toast, never as persistent chrome.
        Rectangle {
            anchors.horizontalCenter: parent.horizontalCenter
            anchors.bottom: parent.bottom; anchors.bottomMargin: 18
            visible: (appController.message.length > 0 || session.message.length > 0)
            width: messageText.implicitWidth + 28
            height: 30
            radius: 15
            color: win.light ? "#e6ffffff" : "#e6141416"
            border.color: win.hairline; border.width: 1
            Text {
                id: messageText
                anchors.centerIn: parent
                text: appController.message || session.message
                color: win.muted
                font.family: "Inter"; font.pixelSize: 11
            }
        }
    }

    Item {
        id: deckLayer
        objectName: "deckLayer"
        anchors.fill: parent
        visible: appController.inDeck
        property bool chromeVisible: true
        // Deal state. `dealOrder` maps a card index to its stagger stage; cards
        // outside the first screenful have no entry and present immediately.
        property bool dealArmed: false
        property bool dealActive: false
        property bool dealInterrupted: false
        property real dealProgress: 1
        property var dealOrder: ({})
        property int dealSpan: 1
        property real dealBaseY: 0
        property int dealDurationOverride: -1
        readonly property bool dealRich: appController.deckStatus === "complete"
        readonly property real dealTravel: dealRich ? 30 : 16
        readonly property real dealScaleInset: dealRich ? 0.12 : 0.05
        readonly property int dealMs: motionInstant ? 0
            : (dealDurationOverride >= 0 ? dealDurationOverride : (dealRich ? 820 : 640))
        // Live arrivals settle quietly instead of re-dealing the whole grid.
        property var knownIds: ({})
        property bool liveActive: false
        property real liveProgress: 1
        property var liveSet: ({})

        function easeOut(t) {
            t = Math.max(0, Math.min(1, t))
            return 1 - Math.pow(1 - t, 3)
        }
        function dealFor(index) {
            if (!dealActive) return 1
            const stage = dealOrder[index]
            if (stage === undefined) return 1
            return easeOut(dealProgress * Math.max(1, dealSpan) - stage)
        }
        function armDeal() {
            dealArmed = true
            dealActive = false
            dealInterrupted = false
            dealProgress = 1
            dealOrder = ({})
            liveActive = false; liveProgress = 1; liveSet = ({})
            knownIds = ({})
        }
        function cancelDeal() {
            dealAnim.stop(); liveAnim.stop()
            dealArmed = false; dealActive = false; dealInterrupted = false
            dealProgress = 1; dealOrder = ({})
            liveActive = false; liveProgress = 1; liveSet = ({})
        }
        function interruptDeal() {
            if (!dealActive) return
            dealAnim.stop()
            dealActive = false
            dealProgress = 1
            dealOrder = ({})
            dealInterrupted = true
        }
        function captureKnown() {
            const works = appController.artworks
            let ids = ({})
            for (let i = 0; i < works.length; ++i) ids[works[i].id] = true
            knownIds = ids
        }
        function maybeStartDeal() {
            if (!dealArmed) return
            dealArmed = false
            const positions = grid.arrangement.positions
            const works = appController.artworks
            if (positions.length === 0 || works.length === 0) return
            const top = grid.contentY
            const bottom = grid.contentY + grid.height
            let order = []
            for (let i = 0; i < positions.length; ++i) {
                const p = positions[i]
                if (p.y + p.h >= top && p.y <= bottom) order.push(i)
            }
            if (order.length === 0) return
            order.sort(function(a, b) {
                return positions[a].y - positions[b].y || positions[a].x - positions[b].x
            })
            let stages = ({})
            for (let s = 0; s < order.length; ++s) stages[order[s]] = s
            dealOrder = stages
            dealSpan = order.length
            dealBaseY = grid.contentY
            dealInterrupted = false
            captureKnown()
            if (dealMs <= 0) {
                dealActive = false
                dealProgress = 1
                dealOrder = ({})
                return
            }
            dealProgress = 0
            dealActive = true
            dealAnim.restart()
        }
        function noteArtworkChange() {
            if (!appController.inDeck || dealArmed || dealActive) return
            const works = appController.artworks
            let additions = []
            for (let i = 0; i < works.length; ++i) {
                if (!knownIds[works[i].id]) additions.push(i)
            }
            let ids = ({})
            for (let i = 0; i < works.length; ++i) ids[works[i].id] = true
            knownIds = ids
            if (additions.length > 0) triggerLive(additions)
        }
        function settleArrivals() {
            dealOrder = ({})
            noteArtworkChange()
        }
        function triggerLive(indices) {
            let set = ({})
            for (let i = 0; i < indices.length; ++i) set[indices[i]] = true
            liveSet = set
            liveProgress = 0
            liveActive = true
            if (motionInstant) {
                liveProgress = 1; liveActive = false; liveSet = ({})
                return
            }
            liveAnim.restart()
        }
        NumberAnimation {
            id: dealAnim
            target: deckLayer; property: "dealProgress"
            from: 0; to: 1; duration: deckLayer.dealMs
            easing.type: Easing.Linear
            onFinished: {
                deckLayer.dealActive = false
                deckLayer.dealProgress = 1
                deckLayer.settleArrivals()
            }
        }
        NumberAnimation {
            id: liveAnim
            target: deckLayer; property: "liveProgress"
            from: 0; to: 1; duration: 520
            easing.type: Easing.OutCubic
            onFinished: {
                deckLayer.liveActive = false
                deckLayer.liveProgress = 1
                deckLayer.liveSet = ({})
            }
        }

        Flickable {
            id: grid
            objectName: "deckGrid"
            anchors.fill: parent
            clip: true; contentWidth: width; contentHeight: arrangement.total
            boundsBehavior: Flickable.StopAtBounds
            property var arrangement: pack(appController.artworks, width)
            property var visibleModel: []
            property int windowStart: -1
            property int windowEnd: -1
            property real lastContentY: 0
            Keys.onPressed: function(event) {
                if (win.typing || selected >= 0) return
                if (event.key === Qt.Key_G) {
                    if (event.text === "G" || event.modifiers === Qt.ShiftModifier)
                        win.focusCard(appController.artworks.length - 1)
                    else win.focusCard(0)
                    event.accepted = true
                }
            }
            onContentYChanged: {
                if (contentY > lastContentY + 6 && contentY > 32) deckLayer.chromeVisible = false
                else if (contentY < lastContentY - 6) deckLayer.chromeVisible = true
                lastContentY = contentY
                if (deckLayer.dealActive && Math.abs(contentY - deckLayer.dealBaseY) > 2)
                    deckLayer.interruptDeal()
                updateWindow()
            }
            onHeightChanged: updateWindow()
            onArrangementChanged: { updateWindow(); deckLayer.maybeStartDeal() }
            onMovementStarted: deckLayer.interruptDeal()
            Component.onCompleted: updateWindow()
            function pack(works, viewWidth) {
                const cols = Math.max(2, Math.floor((viewWidth - 24) / 250))
                const gap = 8, margin = 12, maxHeight = 580
                const cw = Math.max(1, (viewWidth - margin * 2 - gap * (cols - 1)) / cols)
                let heights = [], positions = []
                for (let c = 0; c < cols; c++) heights.push(0)
                for (let i = 0; i < works.length; i++) {
                    const col = heights.indexOf(Math.min.apply(null, heights))
                    const natural = cw * works[i].height / works[i].width
                    const h = Math.min(maxHeight, Math.max(60, natural))
                    const w = natural > maxHeight ? Math.max(1, h * works[i].width / works[i].height) : cw
                    positions.push({x: margin + col * (cw + gap) + (cw - w) / 2,
                                    y: margin + heights[col], w: w, h: h, tall: natural > maxHeight})
                    heights[col] += h + gap
                }
                return {positions: positions, total: Math.max.apply(null, heights) + margin}
            }
            function lowerBound(y) {
                const positions = arrangement.positions
                let lo = 0, hi = positions.length
                while (lo < hi) {
                    const mid = (lo + hi) >> 1
                    if (positions[mid].y + positions[mid].h < y) lo = mid + 1
                    else hi = mid
                }
                return lo
            }
            function upperBound(y) {
                const positions = arrangement.positions
                let lo = 0, hi = positions.length
                while (lo < hi) {
                    const mid = (lo + hi) >> 1
                    if (positions[mid].y > y) hi = mid
                    else lo = mid + 1
                }
                return lo
            }
            function updateWindow() {
                const positions = arrangement.positions
                if (positions.length === 0) {
                    windowStart = 0; windowEnd = 0; visibleModel = []; return
                }
                const lo = lowerBound(Math.max(0, contentY - 700))
                const hi = upperBound(contentY + height + 700)
                if (lo === windowStart && hi === windowEnd) return
                windowStart = lo; windowEnd = hi
                let indices = []
                for (let i = lo; i < hi; i++) indices.push(i)
                visibleModel = indices
            }
            function anchorAt(px, py) {
                const positions = arrangement.positions
                const lo = lowerBound(py - 320), hi = upperBound(py + 320)
                let best = -1, bestDistance = Infinity
                for (let i = lo; i < hi; i++) {
                    const p = positions[i]
                    const dx = px - (p.x + p.w / 2), dy = py - (p.y + p.h / 2)
                    const distance = dx * dx + dy * dy
                    if (distance < bestDistance) { bestDistance = distance; best = i }
                }
                return best >= 0 && best < appController.artworks.length ? appController.artworks[best].id : 0
            }
            ScrollBar.vertical: ScrollBar { }
            Repeater {
                model: grid.visibleModel
                delegate: AbstractButton {
                    id: card
                    required property var modelData
                    readonly property int artIndex: modelData
                    readonly property var work: appController.artworks[artIndex] || ({ id: 0, title: "", artist: "", bookmarks: 0, palette: [], isNew: false })
                    objectName: "artworkCard" + artIndex
                    property var position: grid.arrangement.positions[artIndex] || {x: 0, y: 0, w: 1, h: 1}
                    property bool suppressClick: false
                    property bool dragging: false
                    property real dragX: 0
                    property real dragY: 0
                    property real dealPhase: deckLayer.dealFor(artIndex)
                    property real livePhase: (!deckLayer.liveActive || !deckLayer.liveSet[artIndex])
                        ? 0 : (1 - deckLayer.liveProgress)
                    x: position.x + (dragHandler.active ? dragX : 0)
                    y: position.y + (dragHandler.active ? dragY : 0)
                    width: position.w; height: position.h
                    z: dragHandler.active ? 10 : 0
                    opacity: dealPhase
                    transform: [
                        Scale {
                            origin.x: card.width / 2; origin.y: card.height / 2
                            xScale: 1 - (1 - card.dealPhase) * deckLayer.dealScaleInset
                            yScale: 1 - (1 - card.dealPhase) * deckLayer.dealScaleInset
                        },
                        Translate {
                            y: (1 - card.dealPhase) * deckLayer.dealTravel + card.livePhase * 8
                        }
                    ]
                    Accessible.name: work.title + " by " + work.artist + ", " + work.bookmarks + " bookmarks"
                        + (work.pages > 1 ? ", " + work.pages + " pages" : "")
                        + (work.isNew ? ", new" : "")
                        + (position.tall ? ", very tall" : "")
                    onClicked: {
                        win.focusedCard = artIndex
                        deckLayer.interruptDeal()
                        if (!suppressClick) win.openZoom(artIndex, card)
                    }
                    DragHandler {
                        id: dragHandler
                        target: null
                        onActiveChanged: {
                            if (active) {
                                deckLayer.interruptDeal()
                                card.dragging = true; card.suppressClick = true
                                card.dragX = 0; card.dragY = 0
                            } else if (card.dragging) {
                                card.dragging = false
                                const px = card.position.x + card.dragX + card.width / 2
                                const py = card.position.y + card.dragY + card.height / 2
                                const anchor = grid.anchorAt(px, py)
                                if (anchor !== card.work.id) appController.moveWork(card.work.id, anchor)
                                Qt.callLater(function() { card.suppressClick = false })
                            }
                        }
                        onTranslationChanged: {
                            if (active) { card.dragX = translation.x; card.dragY = translation.y }
                        }
                    }
                    background: Rectangle {
                        radius: 12; color: win.light ? "#e6e6e6" : "#181818"
                        border.color: card.visualFocus || win.focusedCard === artIndex ? win.ambientPrimary : "transparent"; border.width: 1
                    }
                    contentItem: Rectangle {
                        radius: 12; clip: true; color: "transparent"
                        Loader {
                            anchors.fill: parent
                            active: card.y + card.height >= grid.contentY - 300 && card.y <= grid.contentY + grid.height + 300
                            sourceComponent: Image {
                                source: "image://dekki/thumb/" + card.work.id
                                fillMode: Image.PreserveAspectFit
                                asynchronous: true; sourceSize.width: Math.ceil(card.width * win.screen.devicePixelRatio)
                                Text {
                                    anchors.centerIn: parent; visible: parent.status === Image.Error
                                    text: "Preview unavailable"; color: win.muted; font.pixelSize: 12
                                }
                            }
                        }
                        Rectangle {
                            anchors.top: parent.top; anchors.left: parent.left; anchors.margins: 8
                            objectName: "newRibbon" + card.artIndex
                            visible: card.work.isNew === true
                            width: newLabel.implicitWidth + 14; height: 18; radius: 9
                            color: win.light ? "#e6ffffff" : "#e60c0c0c"
                            border.color: win.hairline; border.width: 1
                            Text {
                                id: newLabel
                                anchors.centerIn: parent; text: "NEW"
                                color: win.ink; font.pixelSize: 9; font.letterSpacing: 0.8
                            }
                        }
                        Rectangle {
                            anchors.top: parent.top; anchors.right: parent.right; anchors.margins: 8
                            visible: card.position.tall === true
                            width: 22; height: 18; radius: 9
                            color: win.light ? "#e6ffffff" : "#e60c0c0c"
                            border.color: win.hairline; border.width: 1
                            Text {
                                anchors.centerIn: parent; text: "↕"
                                color: win.muted; font.pixelSize: 10
                            }
                            Accessible.name: "Very tall artwork, shown smaller"
                        }
                        Rectangle {
                            id: actionRow
                            objectName: "cardActions" + artIndex
                            anchors.left: parent.left; anchors.right: parent.right; anchors.bottom: parent.bottom
                            height: Math.min(88, card.height); radius: 12; clip: true
                            color: win.light ? "#ddf4f4f4" : "#dd0c0c0c"
                            visible: card.hovered || win.hoveredCard === artIndex || card.visualFocus || win.focusedCard === artIndex
                            opacity: visible ? 1 : 0
                            Behavior on opacity { NumberAnimation { duration: 120 } }
                            ColumnLayout {
                                anchors.fill: parent; anchors.margins: 6; spacing: 4
                                Text {
                                    Layout.fillWidth: true
                                    text: card.work.bookmarks.toLocaleString() + " bookmarks"
                                    color: win.ink; font.pixelSize: 12
                                    horizontalAlignment: Text.AlignHCenter
                                }
                                RowLayout {
                                    Layout.fillWidth: true; spacing: 4
                                    QuietButton {
                                        Layout.fillWidth: true; padding: 4
                                        text: "Pixiv"; font.pixelSize: 10
                                        Accessible.name: "Open on Pixiv"
                                        objectName: "cardActionOpen" + artIndex
                                        onClicked: Qt.openUrlExternally(appController.pixivUrl(card.work.id))
                                    }
                                    QuietButton {
                                        Layout.fillWidth: true; padding: 4
                                        text: card.work.kept ? "★ Kept" : "☆ Keep"; font.pixelSize: 10
                                        Accessible.name: card.work.kept ? "Remove from kept" : "Keep this work"
                                        objectName: "cardActionKeep" + artIndex
                                        onClicked: appController.setKept(card.work.id, !card.work.kept)
                                    }
                                    QuietButton {
                                        Layout.fillWidth: true; padding: 4
                                        text: "Save"; font.pixelSize: 10
                                        Accessible.name: "Download full-resolution art"
                                        objectName: "cardActionDownload" + artIndex
                                        onClicked: appController.requestDownload(card.work.id)
                                    }
                                    QuietButton {
                                        Layout.fillWidth: true; padding: 4
                                        text: "Copy"; font.pixelSize: 10
                                        Accessible.name: "Copy link to artwork"
                                        objectName: "cardActionCopy" + artIndex
                                        onClicked: appController.copyLink(card.work.id)
                                    }
                                }
                            }
                        }
                        MouseArea {
                            anchors.fill: parent
                            acceptedButtons: Qt.RightButton
                            hoverEnabled: true
                            onEntered: win.hoveredCard = card.artIndex
                            onExited: if (win.hoveredCard === card.artIndex) win.hoveredCard = -1
                            onClicked: {
                                win.contextWorkId = card.work.id
                                win.refreshPalette()
                                cardMenu.popup()
                            }
                        }
                        Rectangle {
                            anchors.bottom: parent.bottom; anchors.left: parent.left; anchors.margins: 8
                            visible: card.work.pages > 1
                            width: pagesLabel.implicitWidth + 12; height: 18; radius: 9
                            color: win.light ? "#e6ffffff" : "#e60c0c0c"
                            border.color: win.hairline; border.width: 1
                            Text {
                                id: pagesLabel
                                anchors.centerIn: parent
                                text: card.work.pages + "p"
                                color: win.muted; font.pixelSize: 9
                            }
                        }
                        // Live arrivals get a brief accent edge rather than a re-deal.
                        Rectangle {
                            anchors.fill: parent; radius: 12
                            color: "transparent"
                            border.color: win.ambientPrimary; border.width: 2
                            visible: card.livePhase > 0
                            opacity: card.livePhase
                        }
                    }
                }
            }
        }

        MouseArea {
            anchors.top: parent.top; anchors.left: parent.left; anchors.right: parent.right
            height: 26; hoverEnabled: true
            onEntered: deckLayer.chromeVisible = true
            onPositionChanged: deckLayer.chromeVisible = true
        }

        Item {
            id: deckChrome
            objectName: "deckChrome"
            anchors.top: parent.top; anchors.left: parent.left; anchors.right: parent.right
            height: chromeColumn.implicitHeight + 18
            y: deckLayer.chromeVisible ? 0 : -height - 4
            opacity: deckLayer.chromeVisible ? 1 : 0
            enabled: deckLayer.chromeVisible
            Behavior on y { NumberAnimation { duration: 190; easing.type: Easing.OutCubic } }
            Behavior on opacity { NumberAnimation { duration: 160 } }

            Rectangle {
                anchors.fill: parent
                gradient: Gradient {
                    GradientStop { position: 0.0; color: win.light ? "#f7f4f4f4" : "#f70c0c0c" }
                    GradientStop { position: 0.72; color: win.light ? "#e6f4f4f4" : "#e60c0c0c" }
                    GradientStop { position: 1.0; color: win.light ? "#00f4f4f4" : "#00000000" }
                }
            }
            MouseArea {
                anchors.fill: parent
                onPressed: win.startSystemMove()
                onDoubleClicked: win.visibility === Window.Maximized ? win.showNormal() : win.showMaximized()
            }
            ColumnLayout {
                id: chromeColumn
                anchors.fill: parent
                anchors.leftMargin: 10; anchors.rightMargin: 10
                anchors.topMargin: 8; anchors.bottomMargin: 10
                spacing: 6
                RowLayout {
                    spacing: 10
                    QuietButton {
                        text: "‹"; Accessible.name: "Back to library"
                        onClicked: appController.home()
                    }
                    ColumnLayout {
                        spacing: 1
                        Text {
                            textFormat: Text.PlainText; text: appController.deckName
                            color: win.ink; font.pixelSize: 17; font.weight: Font.DemiBold
                            elide: Text.ElideRight; Layout.maximumWidth: win.width - 320
                        }
                        Text {
                            text: appController.indexedCount + " works"
                                + (appController.artworks.length !== appController.indexedCount
                                   ? " · " + appController.artworks.length + " shown" : "")
                                + " · " + win.deckStatusLabel(appController.deckStatus)
                            color: win.muted; font.pixelSize: 12
                        }
                        Text {
                            visible: appController.newCount > 0
                            text: appController.newCount + " new since your last visit"
                            color: win.muted; font.pixelSize: 12
                        }
                    }
                    Item { Layout.fillWidth: true }
                }
                RowLayout {
                    spacing: 8
                    StatusChip {
                        id: sortChip
                        text: appController.deckSort === "custom" ? "Custom"
                            : appController.deckSort[0].toUpperCase() + appController.deckSort.slice(1)
                    }
                    Chip {
                        id: r18Chip
                        objectName: "r18Chip"
                        text: appController.showR18 ? "R-18 included" : "SFW only"
                        checked: appController.showR18
                        Accessible.name: appController.showR18 ? "Hide R-18 works" : "Include R-18 works"
                        Accessible.checkable: true
                        Accessible.checked: appController.showR18
                        onClicked: appController.showR18 = !appController.showR18
                    }
                    Chip {
                        id: keptChip
                        objectName: "keptChip"
                        text: appController.showKept ? "Showing kept" : "Show kept"
                        checked: appController.showKept
                        Accessible.name: appController.showKept ? "Show all works" : "Show only kept works"
                        Accessible.checkable: true
                        Accessible.checked: appController.showKept
                        onClicked: appController.showKept = !appController.showKept
                    }
                    Chip {
                        id: downloadChip
                        objectName: "deckDownloadChip"
                        focusPolicy: Qt.StrongFocus
                        readonly property string downloadState: appController.deckDownloadState
                        text: downloadState === "downloading"
                            ? "Downloading " + appController.deckDownloadDone + " / " + appController.deckDownloadTotal
                            : downloadState === "paused" ? "Download paused · Retry"
                            : downloadState === "downloaded" ? "Available offline"
                            : "Make available offline"
                        checked: appController.deckDownloaded
                        Accessible.name: downloadState === "downloading"
                            ? "Downloading this Deck for offline use, " + appController.deckDownloadDone
                              + " of " + appController.deckDownloadTotal + " works"
                            : downloadState === "paused" ? "Offline download paused. Activate to retry"
                            : downloadState === "downloaded" ? "Available offline. Activate to stop protecting downloaded art"
                            : "Make this Deck available offline"
                        Accessible.description: downloadState === "downloaded"
                            ? "Downloaded art is protected from cache eviction until removed"
                            : "Download the art needed to browse this Deck without a network"
                        Accessible.checkable: true
                        Accessible.checked: appController.deckDownloaded
                        onClicked: appController.toggleDeckDownload()
                    }
                    Item { Layout.fillWidth: true }
                }
                Rectangle {
                    objectName: "deckDownloadProgress"
                    Layout.fillWidth: true
                    Layout.preferredHeight: 2
                    visible: appController.deckDownloadState === "downloading"
                    radius: 1
                    color: win.hairline
                    Rectangle {
                        radius: 1
                        height: parent.height
                        width: parent.width * (appController.deckDownloadTotal > 0
                            ? appController.deckDownloadDone / appController.deckDownloadTotal : 0)
                        color: win.ambientPrimary
                    }
                }
            }
        }
    }

    Rectangle {
        id: zoom
        objectName: "artworkPreview"
        anchors.fill: parent; visible: win.zoomActive; color: "transparent"
        z: 5
        // The deck stays visible while the card lifts; the scrim fades in as the
        // frame settles and fades out on the reverse trip.
        Rectangle {
            anchors.fill: parent
            color: win.base
            opacity: win.zoomExpanded ? 1 : 0
            Behavior on opacity { NumberAnimation { duration: win.bloomDuration } }
        }
        Image {
            id: backdrop
            anchors.fill: parent
            source: win.zoomActive && win.selectedWork ? "image://dekki/thumb/" + win.selectedWork.id + "/0" : ""
            sourceSize: Qt.size(320, 240)
            fillMode: Image.PreserveAspectCrop; asynchronous: true
            opacity: win.zoomExpanded ? 0.32 : 0
            Behavior on opacity { NumberAnimation { duration: win.bloomDuration } }
            visible: win.ambientMode === "full"
            layer.enabled: zoom.visible && visible
            layer.textureSize: Qt.size(320, Math.max(1, Math.round(height * 320 / Math.max(1, width))))
            retainWhileLoading: true
            layer.effect: MultiEffect { blurEnabled: true; blur: 1; blurMax: 48; autoPaddingEnabled: false }
        }
        MouseArea { anchors.fill: parent; onClicked: win.closeZoom() }
        // The same shape as the card, lifted from its slot to the centre.
        Item {
            id: zoomFrame
            objectName: "zoomFrame"
            x: win.frameX; y: win.frameY
            width: win.frameW; height: win.frameH
            visible: win.zoomActive
            Rectangle {
                anchors.fill: parent; radius: 8; clip: true
                color: win.light ? "#ededed" : "#101010"
                border.color: win.hairline; border.width: 1
                // The outgoing work slides out and dims behind the incoming one;
                // both move inside this fixed frame (2D only, no overshoot).
                Item {
                    id: zoomOutgoing
                    anchors.fill: parent
                    z: 0
                    visible: win.passActive && win.passOutWork !== null
                    opacity: win.passActive ? 1 - win.passProgress : 0
                    transform: [
                        Translate { x: -win.passDirection * win.passProgress * 46 },
                        Scale {
                            origin.x: zoomOutgoing.width / 2; origin.y: zoomOutgoing.height / 2
                            xScale: 0.985; yScale: 0.985
                        }
                    ]
                    Image {
                        objectName: "zoomOutThumb"
                        anchors.fill: parent
                        source: win.passOutThumbSource
                        fillMode: Image.PreserveAspectFit
                        asynchronous: true; retainWhileLoading: true
                        sourceSize.width: Math.ceil(width * win.screen.devicePixelRatio)
                    }
                    Image {
                        objectName: "zoomOutFull"
                        anchors.fill: parent
                        source: win.passOutFullSource
                        fillMode: Image.PreserveAspectFit
                        asynchronous: true; retainWhileLoading: true
                        sourceSize.width: Math.ceil(width * win.screen.devicePixelRatio)
                        opacity: status === Image.Ready ? 1 : 0
                    }
                }
                Item {
                    id: zoomContent
                    anchors.fill: parent
                    z: 1
                    opacity: win.passActive ? 0.35 + 0.65 * win.passProgress : 1
                    transform: [
                        Translate { x: win.passActive ? win.passDirection * (1 - win.passProgress) * 46 : 0 },
                        Scale {
                            origin.x: zoomContent.width / 2; origin.y: zoomContent.height / 2
                            xScale: win.passActive ? 0.975 + 0.025 * win.passProgress : 1
                            yScale: win.passActive ? 0.975 + 0.025 * win.passProgress : 1
                        }
                    ]
                    // Thumbnail first: the cached render is on screen before any
                    // network request for the full-resolution page completes.
                    Image {
                        id: zoomThumb
                        objectName: "zoomThumb"
                        anchors.fill: parent
                        source: win.zoomThumbSource
                        fillMode: Image.PreserveAspectFit
                        asynchronous: true; retainWhileLoading: true
                        sourceSize.width: Math.ceil(width * win.screen.devicePixelRatio)
                        Text {
                            anchors.centerIn: parent; visible: parent.status === Image.Error
                            text: "Preview unavailable"; color: win.muted; font.pixelSize: 12
                        }
                    }
                    Image {
                        id: zoomFull
                        objectName: "zoomFull"
                        anchors.fill: parent
                        source: win.zoomFullSource
                        fillMode: Image.PreserveAspectFit
                        asynchronous: true; retainWhileLoading: true
                        sourceSize.width: Math.ceil(width * win.screen.devicePixelRatio)
                        opacity: status === Image.Ready ? 1 : 0
                        Behavior on opacity { NumberAnimation { duration: win.motionInstant ? 0 : 180 } }
                    }
                }
                MouseArea { anchors.fill: parent }
            }
        }
        QuietButton {
            anchors.top: parent.top; anchors.left: parent.left; anchors.margins: 18
            text: "Close ×"; Accessible.name: "Close artwork"
            onClicked: win.closeZoom()
        }
        WindowButtons { anchors.top: parent.top; anchors.right: parent.right; anchors.topMargin: 10; anchors.rightMargin: 10 }
        QuietButton {
            anchors.left: parent.left; anchors.verticalCenter: parent.verticalCenter; anchors.leftMargin: 10
            text: "‹"; Accessible.name: "Previous artwork"
            enabled: win.selected > 0; onClicked: win.moveWork(-1)
        }
        QuietButton {
            anchors.right: parent.right; anchors.verticalCenter: parent.verticalCenter; anchors.rightMargin: 10
            text: "›"; Accessible.name: "Next artwork"
            enabled: win.selected >= 0 && win.selected < appController.artworks.length - 1
            onClicked: win.moveWork(1)
        }
        Rectangle {
            id: zoomScrim
            objectName: "zoomScrim"
            anchors.left: parent.left; anchors.right: parent.right; anchors.bottom: parent.bottom
            height: 96
            color: win.light ? "#dff4f4f4" : "#d90c0c0c"
            opacity: win.zoomExpanded ? 1 : 0
            Behavior on opacity { NumberAnimation { duration: win.bloomDuration } }
            RowLayout {
                anchors.fill: parent
                anchors.leftMargin: 24; anchors.rightMargin: 24
                spacing: 14
                Rectangle {
                    Layout.alignment: Qt.AlignVCenter
                    width: 34; height: 34; radius: 17
                    color: win.light ? "#dcdcdc" : "#242424"
                    clip: true
                    Image {
                        anchors.fill: parent
                        source: win.selectedWork && win.selectedWork.avatar ? "image://dekki/avatar/" + win.selectedWork.id : ""
                        fillMode: Image.PreserveAspectCrop; asynchronous: true; sourceSize.width: 68
                        visible: status === Image.Ready
                    }
                    Text {
                        anchors.centerIn: parent; visible: !win.selectedWork || !win.selectedWork.avatar
                        text: win.selectedWork ? win.selectedWork.artist.charAt(0) : ""
                        color: win.muted; font.pixelSize: 14
                    }
                }
                ColumnLayout {
                    Layout.fillWidth: true
                    Layout.alignment: Qt.AlignVCenter
                    spacing: 1
                    Text {
                        objectName: "zoomTitle"
                        Layout.fillWidth: true
                        textFormat: Text.PlainText; text: win.selectedWork ? win.selectedWork.title : ""
                        color: win.ink; font.pixelSize: 16; elide: Text.ElideRight
                    }
                    Text {
                        Layout.fillWidth: true
                        textFormat: Text.PlainText; text: win.selectedWork ? win.selectedWork.artist : ""
                        color: win.muted; font.pixelSize: 12; elide: Text.ElideRight
                    }
                    Text {
                        objectName: "zoomTags"
                        Layout.fillWidth: true
                        visible: text.length > 0
                        text: win.tagLabel(win.selectedWork)
                        color: win.muted; font.pixelSize: 11; elide: Text.ElideRight
                    }
                }
                Text {
                    objectName: "zoomPageIndicator"
                    Layout.alignment: Qt.AlignVCenter
                    visible: win.selectedWork && win.selectedWork.pages > 1
                    text: win.selectedWork ? (win.zoomPage + 1) + " / " + win.selectedWork.pages : ""
                    color: win.muted; font.pixelSize: 12
                }
            }
        }
    }

    // The invoked add-Deck surface. This is the only search entry point on
    // Home; there is no persistent field.
    Item {
        id: addOverlay
        anchors.fill: parent
        visible: win.addOpen
        z: 6

        Rectangle { anchors.fill: parent; color: win.base; opacity: win.light ? 0.94 : 0.90 }
        MouseArea { anchors.fill: parent; onClicked: win.addOpen = false }

        Column {
            width: Math.min(620, win.width - 80)
            anchors.horizontalCenter: parent.horizontalCenter
            anchors.top: parent.top
            anchors.topMargin: Math.max(92, win.height * 0.16)
            spacing: 14

            Text {
                text: "New Deck"
                color: win.muted
                font.family: "Inter"; font.pixelSize: 12; font.weight: Font.Medium
                font.letterSpacing: 1.1
            }

            Rectangle {
                width: parent.width
                height: 54
                radius: 12
                color: win.light ? "#ffffff" : "#141416"
                border.color: addSearch.activeFocus ? win.muted : win.hairline
                border.width: 1
                TextInput {
                        id: addSearch
                        objectName: "addDeckSearch"
                        anchors.fill: parent
                        anchors.leftMargin: 16
                        anchors.rightMargin: 16
                        color: win.ink
                        selectionColor: win.hairline
                        selectedTextColor: win.ink
                        font.family: "Inter"; font.pixelSize: 15
                        clip: true
                        property bool suggestionsDismissed: false
                        function acceptSuggestion(index) {
                            if (index < 0 || index >= appController.searchSuggestions.length) return
                            const row = appController.searchSuggestions[index]
                            if (row.kind === "Deck") {
                                win.addOpen = false
                                appController.openDeck(row.deckId)
                                return
                            }
                            text = row.tags
                            cursorPosition = text.length
                            suggestionsDismissed = true
                            forceActiveFocus()
                        }
                        function commit() {
                            if (suggestionList.visible && suggestionList.currentIndex >= 0) {
                                acceptSuggestion(suggestionList.currentIndex)
                                return
                            }
                            if (text.trim().length === 0) return
                            win.addOpen = false
                            appController.search(text)
                        }
                        onTextEdited: {
                            suggestionsDismissed = false
                            if (!inputMethodComposing) appController.suggest(text)
                        }
                        onInputMethodComposingChanged: if (!inputMethodComposing) appController.suggest(text)
                        onActiveFocusChanged: if (activeFocus) suggestionsDismissed = false
                        Keys.onDownPressed: event => {
                            if (!inputMethodComposing && suggestionList.visible) {
                                suggestionList.currentIndex = Math.min(
                                    suggestionList.count - 1, suggestionList.currentIndex + 1)
                                event.accepted = true
                            }
                        }
                        Keys.onUpPressed: event => {
                            if (!inputMethodComposing && suggestionList.visible) {
                                suggestionList.currentIndex = Math.max(
                                    -1, suggestionList.currentIndex - 1)
                                event.accepted = true
                            }
                        }
                        Keys.onEscapePressed: win.addOpen = false
                        onAccepted: if (!inputMethodComposing) commit()
                        Text {
                            visible: addSearch.text.length === 0
                            text: "Search a Pixiv tag  ·  combine with +"
                            color: win.muted
                            font: addSearch.font
                            anchors.verticalCenter: parent.verticalCenter
                        }
                }
            }

            Rectangle {
                visible: !session.signedIn
                width: parent.width; height: 44; radius: 9
                color: loginMouse.containsMouse ? (win.light ? "#0a000000" : "#14ffffff") : "transparent"
                Row {
                    anchors.fill: parent; anchors.leftMargin: 12; spacing: 10
                    Text {
                        text: session.busy ? "Connecting…" : "Log into Pixiv"
                        color: win.ink
                        font.family: "Inter"; font.pixelSize: 13
                        anchors.verticalCenter: parent.verticalCenter
                    }
                    Item { width: parent.width - 160; height: 1 }
                    Text {
                        text: "required for Pixiv search"
                        color: win.muted
                        font.family: "Inter"; font.pixelSize: 10
                        anchors.verticalCenter: parent.verticalCenter
                    }
                }
                MouseArea {
                    id: loginMouse
                    anchors.fill: parent
                    hoverEnabled: true
                    cursorShape: Qt.PointingHandCursor
                    onClicked: {
                        win.addOpen = false
                        win.fallback = !embeddedLoginAvailable
                        session.beginLogin()
                    }
                }
            }

            ListView {
                id: suggestionList
                objectName: "addDeckSuggestions"
                width: parent.width
                height: visible ? Math.min(320, contentHeight) : 0
                visible: !addSearch.suggestionsDismissed && appController.searchSuggestions.length > 0
                clip: true
                currentIndex: -1
                model: appController.searchSuggestions
                onModelChanged: currentIndex = -1
                delegate: Item {
                    required property var modelData
                    required property int index
                    width: suggestionList.width
                    height: 48
                    Rectangle {
                        anchors.fill: parent
                        radius: 8
                        color: rowMouse.containsMouse || suggestionList.currentIndex === index
                            ? (win.light ? "#0a000000" : "#14ffffff") : "transparent"
                    }
                    Text {
                        id: suggestionCount
                        anchors.right: parent.right; anchors.rightMargin: 14
                        anchors.verticalCenter: parent.verticalCenter
                        text: modelData.kind === "Deck"
                            ? Number(modelData.count).toLocaleString() + " indexed"
                            : modelData.count >= 0
                                ? Number(modelData.count).toLocaleString() + " works"
                                : "count unavailable"
                        color: win.muted
                        font.family: "Inter"; font.pixelSize: 10
                        font.features: ({ "tnum": 1 })
                    }
                    Text {
                        anchors.left: parent.left; anchors.leftMargin: 12
                        anchors.right: suggestionCount.left; anchors.rightMargin: 12
                        anchors.verticalCenter: parent.verticalCenter
                        text: modelData.kind === "Deck"
                            ? "Open Deck · " + modelData.label
                            : modelData.kind === "Recent"
                                ? "Recent · " + modelData.label
                                : modelData.label
                        color: win.ink
                        font.family: "Inter"; font.pixelSize: 13
                        elide: Text.ElideRight
                    }
                    MouseArea {
                        id: rowMouse
                        anchors.fill: parent
                        hoverEnabled: true
                        cursorShape: Qt.PointingHandCursor
                        onClicked: addSearch.acceptSuggestion(index)
                    }
                }
            }

            Text {
                text: "Enter to open  ·  + combine tags  ·  Esc to close"
                color: win.muted
                font.family: "Inter"; font.pixelSize: 10
            }
        }

        Connections {
            target: win
            function onAddOpenChanged() {
                if (!win.addOpen) return
                addSearch.text = ""
                addSearch.suggestionsDismissed = false
                appController.suggest("")
                Qt.callLater(function() { addSearch.forceActiveFocus() })
            }
        }
    }

    Rectangle {
        id: loginOverlay
        anchors.fill: parent; visible: session.loginUrl.toString().length > 0; color: win.base
        z: 10
        WindowButtons { anchors.top: parent.top; anchors.right: parent.right; anchors.topMargin: 10; anchors.rightMargin: 10 }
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

    Dialog {
        id: settingsDialog
        objectName: "settingsDialog"
        title: "Settings"
        anchors.centerIn: parent
        width: Math.min(440, win.width - 48)
        modal: true
        standardButtons: Dialog.Close
        ColumnLayout {
            anchors.fill: parent
            spacing: 14
            Label { text: "Artwork cache limit (GiB)" }
            SpinBox {
                objectName: "cacheLimit"
                from: 1; to: 100; value: appController.settings.cacheGiB
                Accessible.name: "Artwork cache limit in GiB"
                onValueModified: appController.settings.cacheGiB = value
            }
            Label { text: "Performance" }
            ComboBox {
                model: ["Automatic", "Low effects"]
                currentIndex: appController.settings.performance === "accent" ? 1 : 0
                Accessible.name: "Performance"
                onActivated: appController.settings.performance = currentIndex === 1 ? "accent" : "auto"
            }
            Label { text: "Default sort" }
            ComboBox {
                readonly property var keys: ["popular", "newest", "oldest", "views"]
                model: ["Popular", "Newest", "Oldest", "Views"]
                currentIndex: keys.indexOf(appController.settings.defaultSort)
                Accessible.name: "Default sort"
                onActivated: appController.settings.defaultSort = keys[currentIndex]
            }
            Button { text: "Keyboard shortcuts"; onClicked: { settingsDialog.close(); cheatSheet.visible = true } }
            RowLayout {
                Button { text: session.signedIn ? "Re-login" : "Log in"; enabled: !session.busy; onClicked: { settingsDialog.close(); session.beginLogin() } }
                Button { text: "Log out"; enabled: session.signedIn && !session.busy; onClicked: session.logout() }
            }
        }
    }
    Menu {
        id: cardMenu
        objectName: "cardContextMenu"
        onClosed: win.contextWorkId = 0
        MenuItem {
            text: "Open on Pixiv"
            enabled: win.contextWork !== null
            onTriggered: Qt.openUrlExternally(appController.pixivUrl(win.contextWorkId))
        }
        MenuItem {
            text: win.contextWork && win.contextWork.kept ? "Remove from kept" : "Keep"
            enabled: win.contextWork !== null
            onTriggered: appController.setKept(win.contextWorkId, !(win.contextWork && win.contextWork.kept))
        }
        MenuItem {
            text: "Download"
            enabled: win.contextWork !== null
            onTriggered: appController.requestDownload(win.contextWorkId)
        }
        MenuItem {
            text: "Copy link"
            enabled: win.contextWork !== null
            onTriggered: appController.copyLink(win.contextWorkId)
        }
    }

    Rectangle {
        id: palette
        objectName: "commandPalette"
        anchors.fill: parent; visible: false; z: 25
        color: win.light ? "#66000000" : "#99000000"
        MouseArea { anchors.fill: parent; onClicked: win.closePalette() }
        Rectangle {
            anchors.horizontalCenter: parent.horizontalCenter
            anchors.top: parent.top; anchors.topMargin: 90
            width: Math.min(620, parent.width - 48)
            height: paletteColumn.implicitHeight + 24
            radius: 12
            color: win.light ? "#fafafa" : "#141414"
            border.color: win.hairline; border.width: 1
            MouseArea { anchors.fill: parent }
            Column {
                id: paletteColumn
                anchors.fill: parent; anchors.margins: 12; spacing: 10
                TextField {
                    id: paletteInput
                    objectName: "commandPaletteInput"
                    width: parent.width
                    placeholderText: "Jump to a Deck, search a tag, or run an action"
                    selectByMouse: true; color: win.ink; placeholderTextColor: win.muted
                    leftPadding: 12; rightPadding: 12; topPadding: 10; bottomPadding: 10
                    background: Rectangle {
                        radius: 8
                        color: win.light ? "#ececec" : "#1c1c1c"
                        border.color: paletteInput.activeFocus ? win.muted : win.hairline; border.width: 1
                    }
                    Accessible.name: "Command palette"
                    onTextChanged: win.refreshPalette()
                    onAccepted: if (!paletteInput.inputMethodComposing) win.activatePalette(win.paletteResults[win.paletteIndex])
                    Keys.onPressed: function(event) {
                        if (event.key === Qt.Key_Down) {
                            win.paletteIndex = Math.min(win.paletteResults.length - 1, win.paletteIndex + 1)
                            event.accepted = true
                        } else if (event.key === Qt.Key_Up) {
                            win.paletteIndex = Math.max(0, win.paletteIndex - 1)
                            event.accepted = true
                        } else if (event.key === Qt.Key_Escape) {
                            win.closePalette()
                            event.accepted = true
                        }
                    }
                }
                Text {
                    visible: win.paletteResults.length === 0
                    text: "No matching Decks or actions."
                    color: win.muted; font.pixelSize: 12
                    leftPadding: 4
                }
                ListView {
                    id: paletteList
                    width: parent.width
                    height: Math.min(300, count * 38)
                    model: win.paletteResults
                    currentIndex: win.paletteIndex
                    clip: true
                    interactive: count > 8
                    delegate: AbstractButton {
                        id: paletteItem
                        required property var modelData
                        required property int index
                        width: paletteList.width; height: 38
                        onClicked: { win.paletteIndex = index; win.activatePalette(modelData) }
                        background: Rectangle {
                            radius: 7
                            color: index === win.paletteIndex ? (win.light ? "#e4e4e4" : "#242424")
                                 : paletteItem.hovered ? (win.light ? "#ededed" : "#1c1c1c") : "transparent"
                        }
                        contentItem: Text {
                            text: paletteItem.modelData.label
                            color: win.ink; font.pixelSize: 13
                            leftPadding: 10; verticalAlignment: Text.AlignVCenter
                            elide: Text.ElideRight
                        }
                    }
                }
            }
        }
    }

    Rectangle {
        id: cheatSheet
        objectName: "cheatSheet"
        anchors.fill: parent; visible: false; z: 26
        color: win.light ? "#88000000" : "#aa000000"
        MouseArea { anchors.fill: parent; onClicked: cheatSheet.visible = false }
        Rectangle {
            anchors.centerIn: parent
            width: Math.min(480, parent.width - 48)
            height: cheatColumn.implicitHeight + 40
            radius: 14
            color: win.light ? "#fafafa" : "#141414"
            border.color: win.hairline; border.width: 1
            MouseArea { anchors.fill: parent }
            Column {
                id: cheatColumn
                anchors.fill: parent; anchors.margins: 20; spacing: 10
                Text { text: "Keyboard"; color: win.ink; font.pixelSize: 20; font.weight: Font.DemiBold }
                Repeater {
                    model: [
                        "⌘K / Ctrl+K   Command palette",
                        "/   Search tags",
                        "Esc   Close overlay or return to the library",
                        "Enter   Open the focused card",
                        "g / G   Jump to the first / last card",
                        "h j k l / arrows   Move through the Deck",
                        "← / → in the zoom   Previous / next work",
                        "?   Show or hide this cheat sheet"
                    ]
                    Text {
                        required property string modelData
                        text: modelData; color: win.muted; font.pixelSize: 13
                    }
                }
                Text {
                    text: "Cards also expose Open on Pixiv · Keep · Download · Copy link on hover and right-click."
                    color: win.muted; font.pixelSize: 12; wrapMode: Text.WordWrap; width: parent.width
                }
            }
        }
    }

    FileDialog {
        id: saveDialog
        title: "Save artwork"
        fileMode: FileDialog.SaveFile
        nameFilters: ["Images (*.jpg *.jpeg *.png *.gif *.webp)", "All files (*)"]
        onAccepted: if (win.downloadWorkId > 0) appController.saveDownload(win.downloadWorkId, selectedFile)
    }

    Connections {
        target: appController
        function onDownloadReady(workId, cachedPath) {
            win.downloadWorkId = workId
            saveDialog.selectedFile = appController.suggestedDownloadPath(workId)
            saveDialog.open()
        }
    }

    // Resize from the edges without adding native window decoration.
    Repeater {
        model: [Qt.LeftEdge, Qt.RightEdge, Qt.TopEdge, Qt.BottomEdge]
        delegate: MouseArea {
            z: 20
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
