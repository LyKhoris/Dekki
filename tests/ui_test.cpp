#include "core/deckcore.h"
#include "core/imagecache.h"
#include "core/session.h"
#include "ui/controller.h"
#include "ui/imageprovider.h"
#include "ui/settings.h"
#include <QBuffer>
#include <QClipboard>
#include <QFile>
#include <QFileInfo>
#include <QGuiApplication>
#include <QImage>
#include <QInputMethodEvent>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QQmlApplicationEngine>
#include <QQmlContext>
#include <QQuickItem>
#include <QQuickStyle>
#include <QQuickWindow>
#include <QSignalSpy>
#include <QTemporaryDir>
#include <QTest>
#include <QUrl>
#include <algorithm>

static QByteArray pngBytes(const QColor &colour)
{
    QImage image(120, 180, QImage::Format_RGB32);
    image.fill(colour);
    QByteArray bytes;
    QBuffer buffer(&bytes);
    buffer.open(QIODevice::WriteOnly);
    image.save(&buffer, "PNG");
    return bytes;
}

class FixtureTransport : public dekki::Transport {
public:
    bool offline = false;
    bool expired = false;
    bool deferSearch = false;
    Completion pendingSearch;
    int requests = 0;
    QByteArray page;
    QHash<QString, QByteArray> images;
    QList<QUrl> imageRequests;
    int fullDelayMs = 0;
    // When true every request fails at the network seam, like a disconnected
    // machine. `failImagesAfter` lets a test let a few image fetches succeed
    // before the CDN goes away.
    int failImagesAfter = -1;
    void send(dekki::Request request, Completion done) override {
        ++requests;
        if (offline) {
            QTimer::singleShot(0, [done] { done({0, {}, true}); });
            return;
        }
        QByteArray body;
        int delay = 0;
        if (request.url.host() == "oauth.secure.pixiv.net")
            body = R"({"access_token":"test-access","refresh_token":"test-refresh","expires_in":3600})";
        else if (request.url.host() == "i.pximg.net") {
            imageRequests << request.url;
            if (failImagesAfter >= 0 && imageRequests.size() > failImagesAfter) {
                QTimer::singleShot(0, [done] { done({0, {}, true}); });
                return;
            }
            body = images.value(request.url.toString());
            // Full-resolution pages are the slow tier in this fixture.
            if (request.url.path().startsWith("/img-master/")) delay = fullDelayMs;
        } else if (request.url.path() == "/v2/search/autocomplete") {
            body = R"({"tags":[{"name":"cat"},{"name":"cats"}]})";
        } else if (request.url.host() == "www.pixiv.net") {
            body = R"({"body":{"illustManga":{"total":123}}})";
        } else {
            if (deferSearch) { pendingSearch = std::move(done); return; }
            if (expired) {
                QTimer::singleShot(0, [done] { done({401, "{}"}); });
                return;
            }
            body = page;
        }
        QTimer::singleShot(delay, [done, body] { done({200, body}); });
    }
};
static QJsonObject makeWork(qint64 id, int bookmarks, int width, int height)
{
    return QJsonObject{{"id", id}, {"title", QString("Work %1").arg(id)},
        {"total_bookmarks", bookmarks}, {"width", width}, {"height", height}, {"page_count", 1},
        {"create_date", "2026-01-01"}, {"x_restrict", 0}, {"sanity_level", 2},
        {"user", QJsonObject{{"name", "Artist"},
            {"profile_image_urls", QJsonObject{{"px_170x170", QString("https://i.pximg.net/user/%1_170.jpg").arg(id)}}}}},
        {"image_urls", QJsonObject{{"medium", QString("https://i.pximg.net/c/540x540_70/img-master/%1.jpg").arg(id)}}}};
}
class TestVault : public dekki::TokenVault {
public:
    void load(Loaded done) override { done("test-refresh", {}); }
    void save(QByteArray, Saved done) override { done({}); }
};
QQuickItem *findVisual(QQuickItem *root, const QString &name) {
    if (root->objectName() == name) return root;
    for (auto *child : root->childItems()) {
        if (auto *found = findVisual(child, name)) return found;
    }
    return nullptr;
}
int countVisual(QQuickItem *root, const QString &prefix) {
    int count = root->objectName().startsWith(prefix) ? 1 : 0;
    for (auto *child : root->childItems()) count += countVisual(child, prefix);
    return count;
}
QQuickItem *findImageBySource(QQuickItem *root, const QString &source) {
    if (root->property("source").toString() == source) return root;
    for (auto *child : root->childItems()) {
        if (auto *found = findImageBySource(child, source)) return found;
    }
    return nullptr;
}
struct UiHarness {
    QTemporaryDir dir;
    FixtureTransport transport;
    TestVault vault;
    dekki::Session session;
    dekki::DeckCore core;
    dekki::ImageCache images;
    dekki::Controller controller;
    QQmlApplicationEngine engine;
    QQuickWindow *window = nullptr;
    UiHarness() : session(transport, vault), core(dir.filePath("index.sqlite"), transport),
                  images(dir.filePath("cache"), transport), controller(core, session, &images) {
        core.setPacingMs(0);
        QObject::connect(&images, &dekki::ImageCache::paletteReady, &core, &dekki::DeckCore::savePalette);
        engine.addImageProvider("dekki", new dekki::ArtworkImageProvider(images,
            [this](qint64 workId, const QString &kind, int page) { return controller.artworkSource(workId, kind, page); }));
        engine.rootContext()->setContextProperty("appController", &controller);
        engine.rootContext()->setContextProperty("session", &session);
        engine.rootContext()->setContextProperty("embeddedLoginAvailable", false);
        engine.rootContext()->setContextProperty("ambientOverride", "full");
    }
    bool load() {
        engine.load(QUrl("qrc:/qml/Main.qml"));
        if (engine.rootObjects().isEmpty()) return false;
        window = qobject_cast<QQuickWindow *>(engine.rootObjects().first());
        return window != nullptr;
    }
};
struct EnvGuard {
    QByteArray name;
    bool had = false;
    QByteArray old;
    EnvGuard(const char *key, const char *value) : name(key) {
        had = qEnvironmentVariableIsSet(key);
        old = qgetenv(key);
        qputenv(key, value);
    }
    ~EnvGuard() {
        if (had) qputenv(name.constData(), old);
        else qunsetenv(name.constData());
    }
};
static void fillDeck(UiHarness &harness, int count, const QByteArray &image)
{
    QJsonArray rows;
    for (int i = 0; i < count; ++i) {
        auto row = makeWork(100 + i, 1000 - i, 600, 900);
        harness.transport.images[row["image_urls"].toObject()["medium"].toString()] = image;
        rows << row;
    }
    harness.transport.page = QJsonDocument(QJsonObject{{"illusts", rows}}).toJson();
}
// Every tier a Deck download needs: grid thumbnail, full resolution and avatar.
static void fillDownloadableTransport(FixtureTransport &transport, int count, const QByteArray &image)
{
    QJsonArray rows;
    for (int i = 0; i < count; ++i) {
        auto row = makeWork(100 + i, 1000 - i, 600, 900);
        const qint64 id = row["id"].toInteger();
        const auto medium = row["image_urls"].toObject()["medium"].toString();
        const auto large = QString("https://i.pximg.net/img-master/%1_master1200.jpg").arg(id);
        const auto avatar = row["user"].toObject()["profile_image_urls"].toObject()["px_170x170"].toString();
        row["image_urls"] = QJsonObject{{"medium", medium}, {"large", large}};
        transport.images[medium] = image;
        transport.images[large] = image;
        transport.images[avatar] = image;
        rows << row;
    }
    transport.page = QJsonDocument(QJsonObject{{"illusts", rows}}).toJson();
}
static void fillDownloadableDeck(UiHarness &harness, int count, const QByteArray &image)
{
    fillDownloadableTransport(harness.transport, count, image);
}
class UiTest : public QObject {
    Q_OBJECT
private slots:
    void logoutStopsIndexingAndPendingSuggestions() {
        QTemporaryDir dir;
        FixtureTransport transport;
        QFile file(QStringLiteral(FIXTURE_DIR "/search.json"));
        QVERIFY(file.open(QIODevice::ReadOnly));
        transport.page = file.readAll();
        TestVault vault;
        dekki::Session session(transport, vault);
        dekki::DeckCore core(dir.filePath("index.sqlite"), transport);
        dekki::Controller controller(core, session);
        session.restore();
        QTRY_VERIFY(session.signedIn());
        transport.deferSearch = true;
        controller.search("pending");
        QVERIFY(bool(transport.pendingSearch));
        controller.suggest("cat");
        session.logout();
        QVERIFY(!session.signedIn());
        QVERIFY(!controller.busy());
        const auto requests = transport.requests;
        transport.pendingSearch({200, transport.page});
        QTest::qWait(400);
        QCOMPARE(transport.requests, requests);
        QVERIFY(core.decks().isEmpty());
        QVERIFY(controller.library().isEmpty());
        for (const auto &row : controller.searchSuggestions())
            QVERIFY(row.toMap()["kind"].toString() != "Pixiv");
    }

    void settingsPersistAndRejectInvalidValues() {
        QTemporaryDir dir;
        const auto path = dir.filePath("settings.ini");
        {
            dekki::Settings settings(path);
            QCOMPARE(settings.cacheGiB(), 2);
            QCOMPARE(settings.performance(), QString("auto"));
            QCOMPARE(settings.defaultSort(), QString("popular"));
            settings.setCacheGiB(3);
            settings.setPerformance("accent");
            settings.setDefaultSort("newest");
            settings.setCacheGiB(-1);
            settings.setPerformance("unknown");
            settings.setDefaultSort("unknown");
        }
        dekki::Settings settings(path);
        QCOMPARE(settings.cacheGiB(), 3);
        QCOMPARE(settings.performance(), QString("accent"));
        QCOMPARE(settings.defaultSort(), QString("newest"));
    }

    void suggestionsCompleteTagsByKeyboardAndKeepOfflineDecks() {
        QTemporaryDir dir;
        FixtureTransport transport;
        QFile fixture(QStringLiteral(FIXTURE_DIR "/search.json"));
        QVERIFY(fixture.open(QIODevice::ReadOnly));
        transport.page = fixture.readAll();
        TestVault vault;
        dekki::Session session(transport, vault);
        dekki::DeckCore core(dir.filePath("index.sqlite"), transport);
        core.setPacingMs(0);
        dekki::ImageCache images(dir.filePath("cache"), transport);
        QObject::connect(&images, &dekki::ImageCache::paletteReady, &core, &dekki::DeckCore::savePalette);
        dekki::Controller controller(core, session, &images);
        QQmlApplicationEngine engine;
        engine.addImageProvider("dekki", new dekki::ArtworkImageProvider(images,
            [&controller](qint64 id, const QString &kind, int page) { return controller.artworkSource(id, kind, page); }));
        engine.rootContext()->setContextProperty("appController", &controller);
        engine.rootContext()->setContextProperty("session", &session);
        engine.rootContext()->setContextProperty("embeddedLoginAvailable", false);
        engine.rootContext()->setContextProperty("ambientOverride", QString());
        engine.load(QUrl("qrc:/qml/Main.qml"));
        QCOMPARE(engine.rootObjects().size(), 1);
        auto *window = qobject_cast<QQuickWindow *>(engine.rootObjects().first());
        QVERIFY(window);
        session.restore();
        QTRY_VERIFY(session.signedIn());
        window->setProperty("addOpen", true);
        auto *search = window->findChild<QQuickItem *>("addDeckSearch");
        QVERIFY(search);
        search->forceActiveFocus();
        QInputMethodEvent input;
        input.setCommitString("A + ca");
        QCoreApplication::sendEvent(search, &input);
        QTRY_COMPARE(controller.searchSuggestions().size(), 2);
        QTRY_COMPARE(controller.searchSuggestions().first().toMap()["count"].toInt(), 123);
        QTest::keyClick(window, Qt::Key_Down);
        QTest::keyClick(window, Qt::Key_Return);
        QCOMPARE(search->property("text").toString(), QString("A + cat"));
        QVERIFY(!controller.inDeck());
        QTest::keyClick(window, Qt::Key_Return);
        QTRY_VERIFY(controller.inDeck());
        QTRY_COMPARE(controller.deckStatus(), QString("complete"));
        controller.suggest("A");
        QVERIFY(controller.searchSuggestions().size() >= 2);
        QCOMPARE(controller.searchSuggestions().first().toMap()["kind"].toString(), QString("Deck"));
        QCOMPARE(controller.searchSuggestions()[1].toMap()["kind"].toString(), QString("Recent"));
        // A signed-out session still exposes local search entries without network.
        dekki::Session offline(transport, vault);
        dekki::Controller offlineController(core, offline);
        offlineController.suggest("A");
        QCOMPARE(offlineController.searchSuggestions().size(), 2);
        offlineController.openDeck(offlineController.searchSuggestions().first().toMap()["deckId"].toLongLong());
        QVERIFY(offlineController.inDeck());
    }

    void savedDeckAndCachedArtBrowseAfterRestartWithoutNetwork() {
        QTemporaryDir dir;
        FixtureTransport transport;
        QFile file(QStringLiteral(FIXTURE_DIR "/search.json"));
        QVERIFY(file.open(QIODevice::ReadOnly));
        transport.page = file.readAll();
        qint64 deckId = 0;
        {
            dekki::DeckCore core(dir.filePath("index.sqlite"), transport);
            core.setPacingMs(0);
            QSignalSpy finished(&core, &dekki::DeckCore::deckFinished);
            core.search("cached", "test-access");
            QTRY_COMPARE(finished.size(), 1);
            deckId = core.decks().first().toMap()["id"].toLongLong();
            dekki::ImageCache images(dir.filePath("cache"), transport);
            for (const auto &value : core.works(deckId)) {
                const auto work = value.toMap();
                for (const auto tier : {dekki::ImageCache::Tier::Thumbnail, dekki::ImageCache::Tier::Full}) {
                    const QUrl source(work[tier == dekki::ImageCache::Tier::Full ? "full" : "thumbnail"].toString());
                    transport.images[source.toString()] = pngBytes(Qt::blue);
                    bool ready = false;
                    images.request(source, tier, work["id"].toLongLong(), [&](QString path) {
                        ready = !path.isEmpty();
                    });
                    QTRY_VERIFY(ready);
                }
            }
        }
        transport.offline = true;
        transport.requests = 0;
        TestVault vault;
        dekki::Session session(transport, vault);
        dekki::DeckCore core(dir.filePath("index.sqlite"), transport);
        dekki::ImageCache images(dir.filePath("cache"), transport);
        dekki::Controller controller(core, session, &images);
        QQmlApplicationEngine engine;
        engine.addImageProvider("dekki", new dekki::ArtworkImageProvider(images,
            [&controller](qint64 id, const QString &kind, int page) { return controller.artworkSource(id, kind, page); }));
        engine.rootContext()->setContextProperty("appController", &controller);
        engine.rootContext()->setContextProperty("session", &session);
        engine.rootContext()->setContextProperty("embeddedLoginAvailable", false);
        engine.rootContext()->setContextProperty("ambientOverride", QString());
        engine.load(QUrl("qrc:/qml/Main.qml"));
        QCOMPARE(engine.rootObjects().size(), 1);
        auto *window = qobject_cast<QQuickWindow *>(engine.rootObjects().first());
        QVERIFY(window);
        QSignalSpy frames(window, &QQuickWindow::frameSwapped);
        controller.openDeck(deckId);
        QTRY_VERIFY(!frames.isEmpty());
        QCOMPARE(controller.deckStatus(), QString("complete"));
        QCOMPARE(controller.artworks().size(), 3);
        QCOMPARE(controller.artworks().first().toMap()["id"].toLongLong(), 303);
        QTRY_VERIFY(findVisual(window->contentItem(), "artworkCard0"));
        auto *card = findVisual(window->contentItem(), "artworkCard0");
        QTRY_VERIFY(card->width() > 0 && card->height() > 0);
        const auto center = card->mapToScene(QPointF(card->width() / 2, card->height() * 0.5));
        QTest::mouseClick(window, Qt::LeftButton, Qt::NoModifier, center.toPoint());
        QTRY_COMPARE(window->property("selected").toInt(), 0);
        auto *preview = window->findChild<QQuickItem *>("artworkPreview");
        QVERIFY(preview && preview->isVisible());
        // Cached full-resolution art is available through the same source lookup offline.
        bool ready = false;
        images.request(controller.artworkSource(303, "full"), dekki::ImageCache::Tier::Full, 303,
            [&](QString path) { ready = !path.isEmpty(); });
        QTRY_VERIFY(ready);
        QCOMPARE(transport.requests, 0);
        QVERIFY(!session.signedIn());
    }
    void searchCommitOpensRankedDeckAndPreview() {
        QTemporaryDir dir;
        QFile file(QStringLiteral(FIXTURE_DIR "/search.json"));
        QVERIFY(file.open(QIODevice::ReadOnly));
        auto json = QJsonDocument::fromJson(file.readAll()).object();
        auto rows = json["illusts"].toArray();
        FixtureTransport transport;
        transport.fullDelayMs = 1200;
        for (qsizetype i = 0; i < rows.size(); ++i) {
            auto row = rows[i].toObject();
            const auto id = row["id"].toInteger();
            const auto avatar = QString("https://i.pximg.net/user/%1_170.jpg").arg(id);
            row["create_date"] = QString("2025-01-%1T00:00:00+00:00").arg(i + 1, 2, 10, QChar('0'));
            row["total_view"] = i == 0 ? 9000 : 100;
            const int pages = std::max(1, row["page_count"].toInt(1));
            for (int page = 0; page < pages; ++page) {
                const auto medium = QString("https://i.pximg.net/c/540x540_70/img-master/%1_p%2_master1200.jpg")
                    .arg(id).arg(page);
                const auto large = QString("https://i.pximg.net/img-master/%1_p%2_master1200.jpg")
                    .arg(id).arg(page);
                if (page == 0) {
                    row["image_urls"] = QJsonObject{{"medium", medium}, {"large", large}, {"square", avatar}};
                }
                transport.images[medium] = pngBytes(page == 0 && i == 1 ? Qt::blue : Qt::red);
                transport.images[large] = pngBytes(page == 0 && i == 1 ? Qt::blue : Qt::red);
            }
            row["user"] = QJsonObject{{"name", "Artist"},
                {"profile_image_urls", QJsonObject{{"px_170x170", avatar}}}};
            transport.images[avatar] = pngBytes(Qt::green);
            rows[i] = row;
        }
        json["illusts"] = rows;
        transport.page = QJsonDocument(json).toJson();
        TestVault vault;
        dekki::Session session(transport, vault);
        dekki::DeckCore core(dir.filePath("index.sqlite"), transport);
        dekki::ImageCache images(dir.filePath("cache"), transport);
        QObject::connect(&images, &dekki::ImageCache::paletteReady, &core, &dekki::DeckCore::savePalette);
        dekki::Controller controller(core, session, &images);
        QSignalSpy finished(&core, &dekki::DeckCore::deckFinished);
        QQmlApplicationEngine engine;
        engine.addImageProvider("dekki", new dekki::ArtworkImageProvider(images,
            [&controller](qint64 workId, const QString &kind, int page) { return controller.artworkSource(workId, kind, page); }));
        engine.rootContext()->setContextProperty("appController", &controller);
        engine.rootContext()->setContextProperty("session", &session);
        engine.rootContext()->setContextProperty("embeddedLoginAvailable", false);
        engine.rootContext()->setContextProperty("ambientOverride", "full");
        engine.load(QUrl("qrc:/qml/Main.qml"));
        QCOMPARE(engine.rootObjects().size(), 1);
        auto *window = qobject_cast<QQuickWindow *>(engine.rootObjects().first());
        QVERIFY(window);
        auto *settingsDialog = window->findChild<QObject *>("settingsDialog");
        QVERIFY(settingsDialog);
        QVERIFY(QMetaObject::invokeMethod(settingsDialog, "open"));
        QTRY_VERIFY(settingsDialog->property("visible").toBool());
        controller.settings()->setPerformance("accent");
        QTRY_COMPARE(window->property("ambientMode").toString(), QString("accent"));
        controller.settings()->setPerformance("auto");
        controller.settings()->setCacheGiB(3);
        QCOMPARE(images.capacityBytes(), 3221225472LL);
        controller.settings()->setCacheGiB(2);
        QVERIFY(QMetaObject::invokeMethod(settingsDialog, "close"));
        session.restore();
        QTRY_VERIFY(session.signedIn());
        window->setProperty("addOpen", true);
        auto *search = window->findChild<QQuickItem *>("addDeckSearch");
        QVERIFY(search);
        search->forceActiveFocus();
        // This checks Qt's input-method event seam, not a real IBus engine.
        QInputMethodEvent composition(QStringLiteral("はつね"), {});
        QCoreApplication::sendEvent(search, &composition);
        QVERIFY(search->property("inputMethodComposing").toBool());
        QVERIFY(!controller.inDeck());
        QInputMethodEvent commit;
        commit.setCommitString(QStringLiteral("初音ミク"));
        QCoreApplication::sendEvent(search, &commit);
        QCOMPARE(search->property("text").toString(), QStringLiteral("初音ミク"));
        QTest::keyClick(window, Qt::Key_Return);
        QTRY_VERIFY(controller.inDeck());
        QTRY_COMPARE(finished.size(), 1);
        QCOMPARE(controller.artworks().size(), 3);
        QCOMPARE(controller.newCount(), 0);
        QCOMPARE(controller.artworks().first().toMap()["id"].toLongLong(), 303);
        // The global default applies to new Decks; an open Deck keeps its own sort.
        controller.settings()->setDefaultSort("newest");
        QCOMPARE(controller.artworks().first().toMap()["id"].toLongLong(), 303);
        controller.settings()->setDefaultSort("popular");
        controller.settings()->setDefaultSort("popular");
        auto *grid = findVisual(window->contentItem(), "deckGrid");
        QVERIFY(grid);
        QCOMPARE(int(grid->width()), int(window->width()));
        QCOMPARE(int(grid->height()), int(window->height()));
        QVERIFY(findVisual(window->contentItem(), "r18Chip"));
        QCOMPARE(controller.showR18(), false);
        QTRY_VERIFY(findVisual(window->contentItem(), "artworkCard0"));
        QTRY_VERIFY(findVisual(window->contentItem(), "newRibbon0"));
        QVERIFY(!findVisual(window->contentItem(), "newRibbon0")->isVisible());
        const auto deckId = controller.library().first().toMap()["id"].toLongLong();
        // The grid decodes the thumbnail and stores its palette exactly once.
        QTRY_VERIFY_WITH_TIMEOUT(!core.works(deckId).first().toMap()["palette"].toList().isEmpty(), 5000);
        QTRY_VERIFY_WITH_TIMEOUT(!transport.imageRequests.isEmpty(), 5000);
        for (const auto &url : transport.imageRequests) {
            QCOMPARE(url.host(), QStringLiteral("i.pximg.net"));
            QVERIFY2(url.path().startsWith("/c/540x540_70/"),
                     qPrintable(QString("grid fetched full-resolution art: %1").arg(url.toString())));
        }
        // The ambient derives from cached palettes, with no image replay.
        QTRY_VERIFY_WITH_TIMEOUT(!window->property("ambientColors").toList().isEmpty(), 5000);
        QCOMPARE(window->property("ambientMode").toString(), QString("full"));
        auto *card = findVisual(window->contentItem(), "artworkCard0");
        // Keyboard: arrow focuses a card, Enter lifts it without a delegate reference.
        QTest::keyClick(window, Qt::Key_Right);
        QCOMPARE(window->property("focusedCard").toInt(), 0);
        QTest::keyClick(window, Qt::Key_Return);
        QTRY_COMPARE(window->property("selected").toInt(), 0);
        auto *preview = window->findChild<QQuickItem *>("artworkPreview");
        QVERIFY(preview && preview->isVisible());
        QTest::keyClick(window, Qt::Key_Escape);
        QTRY_COMPARE(window->property("selected").toInt(), -1);
        QTRY_VERIFY_WITH_TIMEOUT(!preview->isVisible(), 3000);
        const auto center = card->mapToScene(QPointF(card->width() / 2, card->height() * 0.5));
        QTest::mouseClick(window, Qt::LeftButton, Qt::NoModifier, center.toPoint());
        QTRY_COMPARE(window->property("selected").toInt(), 0);
        QVERIFY(preview && preview->isVisible());
        auto *frame = window->findChild<QQuickItem *>("zoomFrame");
        auto *thumb = window->findChild<QQuickItem *>("zoomThumb");
        auto *full = window->findChild<QQuickItem *>("zoomFull");
        auto *tags = window->findChild<QQuickItem *>("zoomTags");
        auto *indicator = window->findChild<QQuickItem *>("zoomPageIndicator");
        QVERIFY(frame && thumb && full && tags && indicator);
        // The cached thumbnail is on screen immediately; the full-resolution
        // page is still in flight behind it in the same fixed frame.
        QTRY_COMPARE(thumb->property("status").toInt(), 1);
        QCOMPARE(thumb->property("source").toString(),
                 QString("image://dekki/thumb/303"));
        QCOMPARE(full->property("source").toString(),
                 QString("image://dekki/full/303"));
        QVERIFY(full->property("status").toInt() != 1);
        QTRY_COMPARE_WITH_TIMEOUT(full->property("status").toInt(), 1, 5000);
        QTRY_VERIFY_WITH_TIMEOUT(tags->property("text").toString().contains("Hatsune Miku"), 2000);
        QVERIFY(indicator->isVisible());
        QCOMPARE(indicator->property("text").toString(), QString("1 / 2"));
        // ↓ / k walk pages in place; the frame itself never moves.
        const auto frameRect = QRectF(frame->x(), frame->y(), frame->width(), frame->height());
        QTest::keyClick(window, Qt::Key_Down);
        QTRY_COMPARE(indicator->property("text").toString(), QString("2 / 2"));
        QCOMPARE(thumb->property("source").toString(), QString("image://dekki/thumb/303/1"));
        QCOMPARE(full->property("source").toString(), QString("image://dekki/full/303/1"));
        QCOMPARE(QRectF(frame->x(), frame->y(), frame->width(), frame->height()), frameRect);
        QTest::keyClick(window, Qt::Key_K);
        QTRY_COMPARE(indicator->property("text").toString(), QString("1 / 2"));
        // Opening the blue work blooms the ambient to its own palette.
        QTRY_VERIFY_WITH_TIMEOUT([&] {
            const auto colours = window->property("ambientColors").toList();
            if (colours.isEmpty()) return false;
            const QColor colour(colours.first().toString());
            return colour.blue() > colour.red();
        }(), 4000);
        QTest::keyClick(window, Qt::Key_Right);
        QCOMPARE(window->property("selected").toInt(), 1);
        QTRY_VERIFY(!indicator->isVisible());
        QTest::keyClick(window, Qt::Key_H);
        QCOMPARE(window->property("selected").toInt(), 0);
        QTest::keyClick(window, Qt::Key_L);
        QCOMPARE(window->property("selected").toInt(), 1);
        // The next work is red, so the ambient follows it.
        QTRY_VERIFY_WITH_TIMEOUT([&] {
            const auto colours = window->property("ambientColors").toList();
            if (colours.isEmpty()) return false;
            const QColor colour(colours.first().toString());
            return colour.red() > colour.blue();
        }(), 4000);
        // Click-outside takes the same reverse path, then Esc is checked on a
        // second open.
        QTest::mouseClick(window, Qt::LeftButton, Qt::NoModifier, QPoint(6, 6));
        QCOMPARE(window->property("selected").toInt(), -1);
        QTRY_VERIFY_WITH_TIMEOUT(!preview->isVisible(), 3000);
        QTest::mouseClick(window, Qt::LeftButton, Qt::NoModifier, center.toPoint());
        QTRY_COMPARE(window->property("selected").toInt(), 0);
        QTest::keyClick(window, Qt::Key_Escape);
        QCOMPARE(window->property("selected").toInt(), -1);
        QTRY_VERIFY_WITH_TIMEOUT(!preview->isVisible(), 3000);
        QTest::keyClick(window, Qt::Key_Escape);
        QVERIFY(!controller.inDeck());
        QCOMPARE(controller.library().size(), 1);
        const qint64 firstDeck = controller.library().first().toMap()["id"].toLongLong();
        controller.setDeckPinned(firstDeck, true);
        QCOMPARE(controller.library().first().toMap()["id"].toLongLong(), firstDeck);
        QVERIFY(controller.library().first().toMap()["pinned"].toBool());
        // A newer Deck still sorts below a pinned one.
        controller.search("second");
        QTRY_COMPARE(controller.library().size(), 2);
        QTRY_VERIFY(controller.inDeck());
        QTRY_COMPARE(finished.size(), 2);
        controller.home();
        QCOMPARE(controller.library().first().toMap()["id"].toLongLong(), firstDeck);
        auto *firstTile = findVisual(window->contentItem(), "deckTile0");
        QVERIFY(firstTile);
        QCOMPARE(firstTile->property("modelData").toMap()["id"].toLongLong(), firstDeck);
        QTRY_COMPARE(core.decks().first().toMap()["status"].toString(), QString("complete"));
        transport.expired = true;
        controller.search("another tag");
        QTRY_VERIFY(!session.signedIn());
        QVERIFY(!session.loginUrl().isEmpty());
        QCOMPARE(controller.library().size(), 2);
        QCOMPARE(core.works(deckId).size(), 3);
        session.cancelLogin();
        controller.openDeck(deckId);
        QCOMPARE(controller.artworks().size(), 3);
    }
    void homeDeckTileOpensDeckAndAddCardOpensSearch() {
        UiHarness harness;
        fillDeck(harness, 3, pngBytes(Qt::red));
        QVERIFY(harness.load());
        harness.session.restore();
        QTRY_VERIFY(harness.session.signedIn());
        harness.controller.search("home");
        QTRY_VERIFY(harness.controller.inDeck());
        harness.controller.home();
        QTRY_VERIFY(!harness.controller.inDeck());
        auto *tile = findVisual(harness.window->contentItem(), "deckTile0");
        QVERIFY(tile);
        QTRY_VERIFY(tile->isVisible());
        QTest::qWait(120);
        QTest::mouseClick(harness.window, Qt::LeftButton, Qt::NoModifier,
                          tile->mapToScene(QPointF(tile->width() / 2, tile->height() / 2)).toPoint());
        QTRY_VERIFY(harness.controller.inDeck());
        harness.controller.home();
        QTRY_VERIFY(!harness.controller.inDeck());
        auto *add = findVisual(harness.window->contentItem(), "addDeckCard");
        QVERIFY(add);
        QTRY_VERIFY(add->isVisible());
        QTest::qWait(120);
        QTest::mouseClick(harness.window, Qt::LeftButton, Qt::NoModifier,
                          add->mapToScene(QPointF(add->width() / 2, add->height() / 2)).toPoint());
        QTRY_VERIFY(harness.window->property("addOpen").toBool());
        QVERIFY(harness.window->findChild<QQuickItem *>("addDeckSearch"));
    }

    void largeDeckOnlyInstantiatesVisibleCards() {
        UiHarness harness;
        QJsonArray rows;
        constexpr int count = 5000;
        const QByteArray regularImage = pngBytes(Qt::red);
        const QByteArray tallImage = pngBytes(Qt::magenta);
        for (int i = 0; i < count; ++i) {
            // The first work is ultra-tall: its card must cap height, keep aspect,
            // and render narrower than the column instead of cropping.
            const int width = i == 0 ? 100 : 600;
            const int height = i == 0 ? 1000 : 900;
            auto row = makeWork(1000 + i, count - i, width, height);
            const auto medium = row["image_urls"].toObject()["medium"].toString();
            harness.transport.images[medium] = i == 0 ? tallImage : regularImage;
            rows << row;
        }
        harness.transport.page = QJsonDocument(QJsonObject{{"illusts", rows}}).toJson();
        QVERIFY(harness.load());
        harness.session.restore();
        QTRY_VERIFY(harness.session.signedIn());
        harness.controller.search("large");
        QTRY_VERIFY(harness.controller.inDeck());
        QTRY_COMPARE(harness.controller.artworks().size(), count);
        QTRY_VERIFY_WITH_TIMEOUT(findVisual(harness.window->contentItem(), "artworkCard0"), 5000);
        const int cards = countVisual(harness.window->contentItem(), "artworkCard");
        QVERIFY2(cards > 0 && cards < 100,
                 qPrintable(QString("instantiated %1 of %2 cards").arg(cards).arg(count)));
        auto *tall = findVisual(harness.window->contentItem(), "artworkCard0");
        QVERIFY(tall);
        QVERIFY(tall->height() <= 581);
        const double tallAspect = tall->width() / tall->height();
        QVERIFY2(qAbs(tallAspect - 0.1) < 0.01,
                 qPrintable(QString("tall card aspect %1").arg(tallAspect)));
        auto *regular = findVisual(harness.window->contentItem(), "artworkCard1");
        QVERIFY(regular);
        const double regularAspect = regular->width() / regular->height();
        QVERIFY2(qAbs(regularAspect - 600.0 / 900.0) < 0.01,
                 qPrintable(QString("regular card aspect %1").arg(regularAspect)));
    }
    void draggingTheLastCardToTheFrontSwitchesToCustom() {
        UiHarness harness;
        QJsonArray rows;
        for (int i = 0; i < 3; ++i) {
            auto row = makeWork(10 + i, 300 - i * 100, 600, 900);
            harness.transport.images[row["image_urls"].toObject()["medium"].toString()] = pngBytes(Qt::red);
            rows << row;
        }
        harness.transport.page = QJsonDocument(QJsonObject{{"illusts", rows}}).toJson();
        QVERIFY(harness.load());
        harness.session.restore();
        QTRY_VERIFY(harness.session.signedIn());
        harness.controller.search("drag");
        QTRY_COMPARE(harness.controller.artworks().size(), 3);
        QTRY_VERIFY(findVisual(harness.window->contentItem(), "artworkCard2"));
        auto *last = findVisual(harness.window->contentItem(), "artworkCard2");
        auto *first = findVisual(harness.window->contentItem(), "artworkCard0");
        QVERIFY(last && first);
        const QPoint from = last->mapToScene(QPointF(last->width() / 2, last->height() / 2)).toPoint();
        const QPoint to = first->mapToScene(QPointF(first->width() / 2, first->height() / 2)).toPoint();
        QTest::mousePress(harness.window, Qt::LeftButton, Qt::NoModifier, from);
        for (int step = 1; step <= 4; ++step) {
            const QPoint at = from + (to - from) * step / 4;
            QMouseEvent move(QEvent::MouseMove, QPointF(at), QPointF(harness.window->mapToGlobal(at)),
                             Qt::NoButton, Qt::LeftButton, Qt::NoModifier);
            QCoreApplication::sendEvent(harness.window, &move);
            QTest::qWait(30);
        }
        QTest::mouseRelease(harness.window, Qt::LeftButton, Qt::NoModifier, to);
        QTRY_COMPARE(harness.controller.deckSort(), QString("custom"));
        harness.controller.settings()->setDefaultSort("newest");
        harness.controller.setShowR18(true);
        const auto works = harness.controller.artworks();
        QCOMPARE(works.first().toMap()["id"].toLongLong(), qint64(12));
        QCOMPARE(works.at(1).toMap()["id"].toLongLong(), qint64(10));
        harness.controller.settings()->setDefaultSort("popular");
    }
    void deckDealSettlesEveryVisibleCardAtItsPackedPosition() {
        UiHarness harness;
        fillDeck(harness, 60, pngBytes(Qt::red));
        QVERIFY(harness.load());
        harness.session.restore();
        QTRY_VERIFY(harness.session.signedIn());
        auto *deck = findVisual(harness.window->contentItem(), "deckLayer");
        QVERIFY(deck);
        // Stretch the deal so the test can observe it deterministically.
        deck->setProperty("dealDurationOverride", 2500);
        harness.controller.search("deal");
        QTRY_VERIFY_WITH_TIMEOUT(harness.controller.inDeck(), 5000);
        QTRY_VERIFY_WITH_TIMEOUT(findVisual(harness.window->contentItem(), "artworkCard0"), 5000);
        QTRY_VERIFY_WITH_TIMEOUT(deck->property("dealActive").toBool(), 2000);
        auto *grid = findVisual(harness.window->contentItem(), "deckGrid");
        QVERIFY(grid);
        // Cards below the first screenful are present immediately, not dealt.
        int belowFold = 0;
        for (int i = 0; ; ++i) {
            auto *card = findVisual(harness.window->contentItem(),
                                    QString("artworkCard%1").arg(i));
            if (!card) break;
            const auto position = card->property("position").toMap();
            if (position["y"].toDouble() > grid->height()) {
                ++belowFold;
                QCOMPARE(card->property("dealPhase").toReal(), 1.0);
            }
        }
        QVERIFY2(belowFold > 0, "expected some overscan cards outside the first screenful");
        QTRY_VERIFY_WITH_TIMEOUT(!deck->property("dealActive").toBool(), 6000);
        QCOMPARE(deck->property("dealProgress").toReal(), 1.0);
        for (int i = 0; ; ++i) {
            auto *card = findVisual(harness.window->contentItem(),
                                    QString("artworkCard%1").arg(i));
            if (!card) break;
            QCOMPARE(card->property("dealPhase").toReal(), 1.0);
            const auto position = card->property("position").toMap();
            QCOMPARE(card->x(), position["x"].toDouble());
            QCOMPARE(card->y(), position["y"].toDouble());
        }
    }
    void scrollingDuringTheDealSnapsEveryCardToFinalState() {
        UiHarness harness;
        fillDeck(harness, 60, pngBytes(Qt::red));
        QVERIFY(harness.load());
        harness.session.restore();
        QTRY_VERIFY(harness.session.signedIn());
        auto *deck = findVisual(harness.window->contentItem(), "deckLayer");
        QVERIFY(deck);
        deck->setProperty("dealDurationOverride", 4000);
        harness.controller.search("deal");
        QTRY_VERIFY_WITH_TIMEOUT(harness.controller.inDeck(), 5000);
        QTRY_VERIFY_WITH_TIMEOUT(findVisual(harness.window->contentItem(), "artworkCard0"), 5000);
        QTRY_VERIFY_WITH_TIMEOUT(deck->property("dealActive").toBool(), 2000);
        auto *grid = findVisual(harness.window->contentItem(), "deckGrid");
        QVERIFY(grid);
        grid->setProperty("contentY", 80.0);
        QTRY_VERIFY_WITH_TIMEOUT(!deck->property("dealActive").toBool(), 2000);
        QVERIFY(deck->property("dealInterrupted").toBool());
        QCOMPARE(deck->property("dealProgress").toReal(), 1.0);
        for (int i = 0; ; ++i) {
            auto *card = findVisual(harness.window->contentItem(),
                                    QString("artworkCard%1").arg(i));
            if (!card) break;
            QCOMPARE(card->property("dealPhase").toReal(), 1.0);
        }
    }
    void lateralPassKeepsTheZoomFrameFixed() {
        UiHarness harness;
        fillDeck(harness, 3, pngBytes(Qt::red));
        QVERIFY(harness.load());
        harness.session.restore();
        QTRY_VERIFY(harness.session.signedIn());
        auto *deck = findVisual(harness.window->contentItem(), "deckLayer");
        QVERIFY(deck);
        harness.controller.search("pass");
        QTRY_VERIFY_WITH_TIMEOUT(harness.controller.inDeck(), 5000);
        QTRY_VERIFY_WITH_TIMEOUT(findVisual(harness.window->contentItem(), "artworkCard0"), 5000);
        QTRY_VERIFY_WITH_TIMEOUT(!deck->property("dealActive").toBool(), 4000);
        auto *card = findVisual(harness.window->contentItem(), "artworkCard0");
        const auto center = card->mapToScene(QPointF(card->width() / 2, card->height() / 2));
        QTest::mouseClick(harness.window, Qt::LeftButton, Qt::NoModifier, center.toPoint());
        QTRY_COMPARE(harness.window->property("selected").toInt(), 0);
        QTRY_VERIFY(harness.window->property("zoomExpanded").toBool());
        auto *frame = harness.window->findChild<QQuickItem *>("zoomFrame");
        auto *title = harness.window->findChild<QQuickItem *>("zoomTitle");
        QVERIFY(frame && title);
        const QRectF frameRect(frame->x(), frame->y(), frame->width(), frame->height());
        harness.window->setProperty("passDurationOverride", 2500);
        QTest::keyClick(harness.window, Qt::Key_Right);
        QCOMPARE(harness.window->property("selected").toInt(), 1);
        QTRY_VERIFY_WITH_TIMEOUT(harness.window->property("passActive").toBool(), 2000);
        QCOMPARE(QRectF(frame->x(), frame->y(), frame->width(), frame->height()), frameRect);
        QTRY_VERIFY_WITH_TIMEOUT(!harness.window->property("passActive").toBool(), 5000);
        QCOMPARE(QRectF(frame->x(), frame->y(), frame->width(), frame->height()), frameRect);
        QCOMPARE(title->property("text").toString(), QString("Work 101"));
        QCOMPARE(harness.window->property("passProgress").toReal(), 1.0);
    }
    void liveArrivalsSettleWithoutRedealing() {
        UiHarness harness;
        fillDeck(harness, 6, pngBytes(Qt::red));
        QVERIFY(harness.load());
        harness.session.restore();
        QTRY_VERIFY(harness.session.signedIn());
        auto *deck = findVisual(harness.window->contentItem(), "deckLayer");
        QVERIFY(deck);
        harness.controller.search("live");
        QTRY_VERIFY_WITH_TIMEOUT(harness.controller.inDeck(), 5000);
        QTRY_VERIFY_WITH_TIMEOUT(findVisual(harness.window->contentItem(), "artworkCard0"), 5000);
        QTRY_VERIFY_WITH_TIMEOUT(!deck->property("dealActive").toBool(), 4000);
        // Two more works arrive through the normal refresh path.
        const QByteArray image = pngBytes(Qt::red);
        QJsonArray rows;
        for (int i = 0; i < 8; ++i) {
            auto row = makeWork(100 + i, i < 6 ? 1000 - i : 10 - i, 600, 900);
            harness.transport.images[row["image_urls"].toObject()["medium"].toString()] = image;
            rows << row;
        }
        harness.transport.page = QJsonDocument(QJsonObject{{"illusts", rows}}).toJson();
        harness.controller.search("live");
        QTRY_COMPARE_WITH_TIMEOUT(harness.controller.artworks().size(), 8, 5000);
        // A live arrival settles quietly; the grid is not dealt again.
        QVERIFY(!deck->property("dealActive").toBool());
        QCOMPARE(deck->property("dealProgress").toReal(), 1.0);
        QTRY_VERIFY_WITH_TIMEOUT(deck->property("liveActive").toBool(), 2000);
    }
    void reducedMotionDealsAndPassesInstantly() {
        EnvGuard guard("DEKKI_MOTION", "off");
        UiHarness harness;
        fillDeck(harness, 12, pngBytes(Qt::red));
        QVERIFY(harness.load());
        QVERIFY(harness.controller.reducedMotion());
        harness.session.restore();
        QTRY_VERIFY(harness.session.signedIn());
        auto *deck = findVisual(harness.window->contentItem(), "deckLayer");
        QVERIFY(deck);
        harness.controller.search("instant");
        QTRY_VERIFY_WITH_TIMEOUT(harness.controller.inDeck(), 5000);
        QTRY_VERIFY_WITH_TIMEOUT(findVisual(harness.window->contentItem(), "artworkCard0"), 5000);
        QCOMPARE(deck->property("dealActive").toBool(), false);
        QCOMPARE(deck->property("dealProgress").toReal(), 1.0);
        for (int i = 0; ; ++i) {
            auto *card = findVisual(harness.window->contentItem(),
                                    QString("artworkCard%1").arg(i));
            if (!card) break;
            QCOMPARE(card->property("dealPhase").toReal(), 1.0);
            QCOMPARE(card->opacity(), 1.0);
        }
        auto *card = findVisual(harness.window->contentItem(), "artworkCard0");
        const auto center = card->mapToScene(QPointF(card->width() / 2, card->height() / 2));
        QTest::mouseClick(harness.window, Qt::LeftButton, Qt::NoModifier, center.toPoint());
        QTRY_COMPARE(harness.window->property("selected").toInt(), 0);
        QVERIFY(harness.window->property("zoomExpanded").toBool());
        QTest::keyClick(harness.window, Qt::Key_Right);
        QCOMPARE(harness.window->property("selected").toInt(), 1);
        QCOMPARE(harness.window->property("passActive").toBool(), false);
    }
    void controllerFetchesFullArtAndSavesItAtomically() {
        QTemporaryDir dir;
        QFile file(QStringLiteral(FIXTURE_DIR "/search.json"));
        QVERIFY(file.open(QIODevice::ReadOnly));
        auto json = QJsonDocument::fromJson(file.readAll()).object();
        auto rows = json["illusts"].toArray();
        FixtureTransport transport;
        for (qsizetype i = 0; i < rows.size(); ++i) {
            auto row = rows[i].toObject();
            const auto id = row["id"].toInteger();
            const auto medium = QString("https://i.pximg.net/c/540x540_70/img-master/%1.jpg").arg(id);
            const auto large = QString("https://i.pximg.net/img-master/%1_master1200.jpg").arg(id);
            const auto avatar = QString("https://i.pximg.net/user/%1_170.jpg").arg(id);
            row["image_urls"] = QJsonObject{{"medium", medium}, {"large", large}, {"square", avatar}};
            row["user"] = QJsonObject{{"name", "Artist"},
                {"profile_image_urls", QJsonObject{{"px_170x170", avatar}}}};
            transport.images[large] = pngBytes(Qt::blue);
            rows[i] = row;
        }
        json["illusts"] = rows;
        transport.page = QJsonDocument(json).toJson();
        TestVault vault;
        dekki::Session session(transport, vault);
        dekki::DeckCore core(dir.filePath("index.sqlite"), transport);
        core.setPacingMs(0);
        dekki::ImageCache images(dir.filePath("cache"), transport);
        dekki::Controller controller(core, session, &images);
        session.restore();
        QTRY_VERIFY(session.signedIn());
        controller.search(QStringLiteral("初音ミク"));
        QTRY_VERIFY(controller.inDeck());
        QTRY_COMPARE(controller.artworks().size(), 3);
        QSignalSpy ready(&controller, &dekki::Controller::downloadReady);
        QSignalSpy failed(&controller, &dekki::Controller::downloadFailed);
        controller.requestDownload(303);
        QTRY_COMPARE(ready.size(), 1);
        QCOMPARE(failed.size(), 0);
        QCOMPARE(ready.first().first().toLongLong(), qint64(303));
        // The full tier is fetched asynchronously, not the grid thumbnail.
        QVERIFY(!transport.imageRequests.isEmpty());
        for (const auto &url : transport.imageRequests)
            QVERIFY2(url.path().contains("_master1200"),
                     qPrintable(QString("download fetched a render-sized image: %1").arg(url.toString())));
        const QString destination = dir.filePath("saved-art");
        QVERIFY(controller.saveDownload(303, QUrl::fromLocalFile(destination)));
        QVERIFY(QFileInfo::exists(destination + ".jpg"));
        QVERIFY(QFileInfo(destination + ".jpg").size() > 0);
    }
    void controllerKeepsKeptArtOutOfCacheEviction() {
        UiHarness harness;
        fillDeck(harness, 5, pngBytes(Qt::gray));
        QSignalSpy finished(&harness.core, &dekki::DeckCore::deckFinished);
        harness.session.restore();
        QTRY_VERIFY(harness.session.signedIn());
        harness.controller.search(QStringLiteral("tag"));
        QTRY_COMPARE(finished.size(), 1);
        QVERIFY(harness.controller.inDeck());
        QCOMPARE(harness.controller.artworks().size(), 5);

        auto source = [&](qint64 id) {
            return harness.controller.artworkSource(id, QStringLiteral("thumbnail"));
        };
        auto fetch = [&](qint64 id, QString *out) {
            const QUrl url = source(id);
            QVERIFY2(url.isValid(), qPrintable(QString("no source for work %1").arg(id)));
            int done = 0;
            harness.images.request(url, dekki::ImageCache::Tier::Thumbnail, id, [&](QString ready) {
                *out = ready;
                ++done;
            });
            QTRY_COMPARE(done, 1);
        };
        QString first, second, third, fourth, fifth;
        fetch(100, &first);
        fetch(101, &second);
        fetch(102, &third);
        QVERIFY(!first.isEmpty() && !second.isEmpty() && !third.isEmpty());
        const qint64 oneFile = harness.images.usedBytes() / 3;
        QCOMPARE(oneFile * 3, harness.images.usedBytes());

        // Controller::setKept must update the cache's protected set before the
        // cap shrinks; the Kept work is oldest and would otherwise go first.
        harness.controller.setKept(100, true);
        harness.images.setCapacityBytes(oneFile * 2);
        QVERIFY(!harness.images.cachedPath(source(100)).isEmpty());
        QVERIFY(harness.images.cachedPath(source(101)).isEmpty());
        QVERIFY(!harness.images.cachedPath(source(102)).isEmpty());

        fetch(103, &fourth);
        QVERIFY(!harness.images.cachedPath(source(100)).isEmpty());
        QVERIFY(!harness.images.cachedPath(source(103)).isEmpty());

        // Unkeeping through the Controller makes it evictable again.
        harness.controller.setKept(100, false);
        fetch(104, &fifth);
        QVERIFY(harness.images.cachedPath(source(100)).isEmpty());
        QVERIFY(!harness.images.cachedPath(source(103)).isEmpty());
        QVERIFY(!harness.images.cachedPath(source(104)).isEmpty());
    }
    void downloadedDeckBrowsesOfflineFromDisk() {
        UiHarness harness;
        fillDownloadableDeck(harness, 3, pngBytes(Qt::red));
        QVERIFY(harness.load());
        harness.session.restore();
        QTRY_VERIFY(harness.session.signedIn());
        QSignalSpy finished(&harness.core, &dekki::DeckCore::deckFinished);
        harness.controller.search("offline");
        QTRY_COMPARE(finished.size(), 1);
        QTRY_VERIFY(harness.controller.inDeck());
        const qint64 deckId = harness.controller.library().first().toMap()["id"].toLongLong();
        QVERIFY(deckId > 0);
        QTRY_VERIFY_WITH_TIMEOUT(findVisual(harness.window->contentItem(), "artworkCard0"), 5000);
        auto *downloadChip = findVisual(harness.window->contentItem(), "deckDownloadChip");
        QVERIFY(downloadChip);
        QCOMPARE(downloadChip->property("visible").toBool(), true);
        QCOMPARE(harness.controller.deckDownloadState(), QString("idle"));
        QCOMPARE(harness.controller.deckDownloadTotal(), 0);

        harness.controller.downloadDeck();
        QTRY_COMPARE_WITH_TIMEOUT(harness.controller.deckDownloadState(), QString("downloaded"), 15000);
        QVERIFY(harness.controller.deckDownloaded());
        QCOMPARE(harness.controller.deckDownloadDone(), 3);
        QCOMPARE(harness.controller.deckDownloadTotal(), 3);
        QVERIFY(harness.core.deckDownloaded(deckId));
        QCOMPARE(harness.core.downloadedWorkIds(), (QSet<qint64>{100, 101, 102}));
        QCOMPARE(downloadChip->property("text").toString(), QString("Available offline"));
        QCOMPARE(downloadChip->property("checked").toBool(), true);

        // Every grid thumbnail is on disk before the network goes away.
        const auto works = harness.core.works(deckId, true);
        QCOMPARE(works.size(), 3);
        for (const auto &value : works) {
            const qint64 id = value.toMap()["id"].toLongLong();
            const QUrl source = harness.controller.artworkSource(id, "thumbnail");
            QVERIFY2(!harness.images.cachedPath(source).isEmpty(),
                     qPrintable(QString("thumbnail %1 was not cached").arg(id)));
        }

        // Downloaded art wins over the cap, exactly like Kept art. Shrinking the
        // cache to one byte must not evict any of the downloaded Deck.
        harness.images.setCapacityBytes(1);
        for (const auto &value : works) {
            const qint64 id = value.toMap()["id"].toLongLong();
            QVERIFY(!harness.images.cachedPath(harness.controller.artworkSource(id, "thumbnail")).isEmpty());
        }
        QVERIFY(harness.images.usedBytes() > harness.images.capacityBytes());

        // Disconnect the network: opening and browsing the Deck must not make a
        // single image request, because the download already put it on disk.
        harness.transport.offline = true;
        harness.transport.imageRequests.clear();
        harness.controller.home();
        QTRY_VERIFY(!harness.controller.inDeck());
        harness.controller.openDeck(deckId);
        QTRY_VERIFY(harness.controller.inDeck());
        QCOMPARE(harness.controller.artworks().size(), 3);
        for (const auto &value : works) {
            const qint64 id = value.toMap()["id"].toLongLong();
            const QString source = "image://dekki/thumb/" + QString::number(id);
            QQuickItem *image = nullptr;
            QTRY_VERIFY_WITH_TIMEOUT((image = findImageBySource(harness.window->contentItem(), source)), 5000);
            QTRY_COMPARE_WITH_TIMEOUT(image->property("status").toInt(), 1, 5000);
        }
        QCOMPARE(harness.transport.imageRequests.size(), 0);
        // The zoom's full-resolution tier is cached too.
        auto *card = findVisual(harness.window->contentItem(), "artworkCard0");
        QVERIFY(card);
        const auto center = card->mapToScene(QPointF(card->width() / 2, card->height() / 2));
        QTest::mouseClick(harness.window, Qt::LeftButton, Qt::NoModifier, center.toPoint());
        QTRY_COMPARE(harness.window->property("selected").toInt(), 0);
        auto *full = harness.window->findChild<QQuickItem *>("zoomFull");
        QVERIFY(full);
        QTRY_COMPARE_WITH_TIMEOUT(full->property("status").toInt(), 1, 5000);
        QCOMPARE(harness.transport.imageRequests.size(), 0);

        // Removing the offline mark releases protection; the index is untouched.
        harness.window->setProperty("selected", -1);
        harness.controller.toggleDeckDownload();
        QVERIFY(!harness.controller.deckDownloaded());
        QCOMPARE(harness.controller.deckDownloadState(), QString("idle"));
        QVERIFY(!harness.core.deckDownloaded(deckId));
        QCOMPARE(harness.core.works(deckId).size(), 3);
    }
    void downloadedDeckProtectionIsReseededAtStartup() {
        QTemporaryDir dir;
        FixtureTransport transport;
        TestVault vault;
        fillDownloadableTransport(transport, 3, pngBytes(Qt::gray));
        qint64 deckId = 0;
        QSet<qint64> downloadedIds;
        {
            dekki::Session session(transport, vault);
            dekki::DeckCore core(dir.filePath("index.sqlite"), transport);
            core.setPacingMs(0);
            dekki::ImageCache images(dir.filePath("cache"), transport);
            dekki::Controller controller(core, session, &images);
            QSignalSpy finished(&core, &dekki::DeckCore::deckFinished);
            core.search("restart", "test-access");
            QTRY_COMPARE(finished.size(), 1);
            deckId = core.decks().first().toMap()["id"].toLongLong();
            controller.openDeck(deckId);
            controller.downloadDeck();
            QTRY_COMPARE_WITH_TIMEOUT(controller.deckDownloadState(), QString("downloaded"), 15000);
            downloadedIds = core.downloadedWorkIds();
            QCOMPARE(downloadedIds, (QSet<qint64>{100, 101, 102}));
        }
        // A fresh process seeds protection from the persisted Deck flag before
        // anything is fetched or viewed in this session.
        dekki::Session session(transport, vault);
        dekki::DeckCore core(dir.filePath("index.sqlite"), transport);
        dekki::ImageCache images(dir.filePath("cache"), transport);
        dekki::Controller controller(core, session, &images);
        QVERIFY(core.deckDownloaded(deckId));
        QCOMPARE(core.downloadedWorkIds(), downloadedIds);
        images.setCapacityBytes(1);
        for (const qint64 id : downloadedIds) {
            const QUrl source = controller.artworkSource(id, "thumbnail");
            QVERIFY(source.isValid());
            QVERIFY2(!images.cachedPath(source).isEmpty(),
                     qPrintable(QString("work %1 lost protection after restart").arg(id)));
        }
        QVERIFY(images.usedBytes() > images.capacityBytes());
    }
    void deckDownloadPausesOnNetworkFailureAndResumes() {
        UiHarness harness;
        fillDownloadableDeck(harness, 5, pngBytes(Qt::gray));
        QVERIFY(harness.load());
        harness.session.restore();
        QTRY_VERIFY(harness.session.signedIn());
        QSignalSpy finished(&harness.core, &dekki::DeckCore::deckFinished);
        harness.controller.search("paused");
        QTRY_COMPARE(finished.size(), 1);
        QTRY_VERIFY(harness.controller.inDeck());
        const qint64 deckId = harness.controller.library().first().toMap()["id"].toLongLong();
        QTRY_VERIFY_WITH_TIMEOUT(findVisual(harness.window->contentItem(), "artworkCard0"), 5000);
        QTRY_VERIFY_WITH_TIMEOUT(harness.transport.imageRequests.size() >= 3, 5000);
        QSignalSpy failed(&harness.controller, &dekki::Controller::downloadFailed);

        // Let one download request through, then drop the connection.
        harness.transport.failImagesAfter = harness.transport.imageRequests.size() + 1;
        harness.controller.downloadDeck();
        QTRY_COMPARE_WITH_TIMEOUT(harness.controller.deckDownloadState(), QString("paused"), 15000);
        QCOMPARE(failed.size(), 1);
        QVERIFY(!harness.controller.deckDownloaded());
        QVERIFY(!harness.core.deckDownloaded(deckId));
        QCOMPARE(harness.controller.artworks().size(), 5);
        QCOMPARE(harness.core.works(deckId).size(), 5);
        QVERIFY(harness.images.usedBytes() > 0);
        QCOMPARE(harness.controller.deckDownloadState(), QString("paused"));

        // Reconnecting resumes the same queue; already-cached assets are local.
        harness.transport.failImagesAfter = -1;
        harness.controller.downloadDeck();
        QTRY_COMPARE_WITH_TIMEOUT(harness.controller.deckDownloadState(), QString("downloaded"), 15000);
        QVERIFY(harness.controller.deckDownloaded());
        QCOMPARE(harness.controller.deckDownloadDone(), 5);
        QVERIFY(harness.core.deckDownloaded(deckId));
        QCOMPARE(harness.core.works(deckId).size(), 5);
    }
    void actionsKeepPaletteAndCheatSheet() {
        QTemporaryDir dir;
        QFile file(QStringLiteral(FIXTURE_DIR "/search.json"));
        QVERIFY(file.open(QIODevice::ReadOnly));
        auto json = QJsonDocument::fromJson(file.readAll()).object();
        auto rows = json["illusts"].toArray();
        FixtureTransport transport;
        for (qsizetype i = 0; i < rows.size(); ++i) {
            auto row = rows[i].toObject();
            const auto id = row["id"].toInteger();
            const auto medium = QString("https://i.pximg.net/c/540x540_70/img-master/%1.jpg").arg(id);
            const auto large = QString("https://i.pximg.net/img-master/%1_master1200.jpg").arg(id);
            const auto avatar = QString("https://i.pximg.net/user/%1_170.jpg").arg(id);
            row["image_urls"] = QJsonObject{{"medium", medium}, {"large", large}, {"square", avatar}};
            row["user"] = QJsonObject{{"name", "Artist"},
                {"profile_image_urls", QJsonObject{{"px_170x170", avatar}}}};
            transport.images[medium] = pngBytes(Qt::red);
            transport.images[large] = pngBytes(Qt::blue);
            transport.images[avatar] = pngBytes(Qt::green);
            rows[i] = row;
        }
        json["illusts"] = rows;
        transport.page = QJsonDocument(json).toJson();
        TestVault vault;
        dekki::Session session(transport, vault);
        dekki::DeckCore core(dir.filePath("index.sqlite"), transport);
        core.setPacingMs(0);
        dekki::ImageCache images(dir.filePath("cache"), transport);
        QObject::connect(&images, &dekki::ImageCache::paletteReady, &core, &dekki::DeckCore::savePalette);
        dekki::Controller controller(core, session, &images);
        QQmlApplicationEngine engine;
        engine.addImageProvider("dekki", new dekki::ArtworkImageProvider(images,
            [&controller](qint64 workId, const QString &kind, int page) { return controller.artworkSource(workId, kind, page); }));
        engine.rootContext()->setContextProperty("appController", &controller);
        engine.rootContext()->setContextProperty("session", &session);
        engine.rootContext()->setContextProperty("embeddedLoginAvailable", false);
        engine.rootContext()->setContextProperty("ambientOverride", "off");
        engine.load(QUrl("qrc:/qml/Main.qml"));
        QCOMPARE(engine.rootObjects().size(), 1);
        auto *window = qobject_cast<QQuickWindow *>(engine.rootObjects().first());
        QVERIFY(window);
        session.restore();
        QTRY_VERIFY(session.signedIn());

        controller.search(QStringLiteral("初音ミク"));
        QTRY_VERIFY(controller.inDeck());
        QTRY_COMPARE(controller.artworks().size(), 3);
        auto *card = findVisual(window->contentItem(), "artworkCard0");
        QTRY_VERIFY(card);
        const QPoint center = card->mapToScene(QPointF(card->width() / 2, card->height() / 2)).toPoint();

        // Hover reveals the four actions; the first work (303) is top-ranked.
        // The offscreen platform does not synthesize compositor hover, so set
        // the same property the card's hover handler writes.
        window->setProperty("hoveredCard", 0);
        auto *actions = findVisual(window->contentItem(), "cardActions0");
        QTRY_VERIFY(actions && actions->isVisible());
        for (const auto &name : {"cardActionOpen0", "cardActionKeep0", "cardActionDownload0", "cardActionCopy0"})
            QVERIFY2(findVisual(window->contentItem(), name), name);

        auto *copy = findVisual(window->contentItem(), "cardActionCopy0");
        QVERIFY(copy);
        QTest::mouseClick(window, Qt::LeftButton, Qt::NoModifier,
                          copy->mapToScene(QPointF(copy->width() / 2, copy->height() / 2)).toPoint());
        QTRY_COMPARE(QGuiApplication::clipboard()->text(),
                     QStringLiteral("https://www.pixiv.net/artworks/303"));

        // Right-click exposes the same four actions through the context menu.
        window->setProperty("hoveredCard", 0);
        QTest::mouseClick(window, Qt::RightButton, Qt::NoModifier, center);
        QTRY_COMPARE(window->property("contextWorkId").toInt(), 303);
        auto *menu = window->findChild<QObject *>("cardContextMenu");
        QVERIFY(menu);
        QTRY_VERIFY(menu->property("visible").toBool());
        QTest::keyClick(window, Qt::Key_Escape);

        // Keep persists through the controller and the star filters the Deck.
        window->setProperty("hoveredCard", 0);
        auto *keep = findVisual(window->contentItem(), "cardActionKeep0");
        QTRY_VERIFY(keep && keep->isVisible());
        QTest::mouseClick(window, Qt::LeftButton, Qt::NoModifier,
                          keep->mapToScene(QPointF(keep->width() / 2, keep->height() / 2)).toPoint());
        QTRY_VERIFY(controller.artworks().first().toMap()["kept"].toBool());
        auto *chip = findVisual(window->contentItem(), "keptChip");
        QVERIFY(chip);
        QTest::mouseClick(window, Qt::LeftButton, Qt::NoModifier,
                          chip->mapToScene(QPointF(chip->width() / 2, chip->height() / 2)).toPoint());
        QTRY_VERIFY(controller.showKept());
        QTRY_COMPARE(controller.artworks().size(), 1);
        QCOMPARE(controller.artworks().first().toMap()["id"].toLongLong(), qint64(303));

        // Ctrl+K jumps to an existing Deck.
        controller.home();
        QTRY_VERIFY(!controller.inDeck());
        QTest::keyClick(window, Qt::Key_K, Qt::ControlModifier);
        auto *palette = findVisual(window->contentItem(), "commandPalette");
        QTRY_VERIFY(palette && palette->isVisible());
        auto *paletteInput = findVisual(window->contentItem(), "commandPaletteInput");
        QVERIFY(paletteInput);
        paletteInput->setProperty("text", QStringLiteral("初音ミク"));
        QTRY_VERIFY(window->property("paletteResults").toList().size() >= 1);
        QTest::keyClick(window, Qt::Key_Return);
        QTRY_VERIFY(controller.inDeck());
        QCOMPARE(controller.deckName(), QStringLiteral("初音ミク"));

        // The palette also reaches a work action; the tag-search row lists
        // first, so step down to "Copy link".
        QTest::keyClick(window, Qt::Key_K, Qt::ControlModifier);
        paletteInput = findVisual(window->contentItem(), "commandPaletteInput");
        QVERIFY(paletteInput);
        QTRY_VERIFY(paletteInput->hasActiveFocus());
        paletteInput->setProperty("text", QStringLiteral("copy"));
        QTRY_VERIFY(window->property("paletteResults").toList().size() >= 2);
        QTest::keyClick(window, Qt::Key_Down);
        QTest::keyClick(window, Qt::Key_Return);
        QTRY_COMPARE(window->property("lastPaletteAction").toString(), QString("copy"));
        QCOMPARE(QGuiApplication::clipboard()->text(),
                 QStringLiteral("https://www.pixiv.net/artworks/303"));

        // The same palette runs the existing tag search.
        controller.home();
        QTRY_VERIFY(!controller.inDeck());
        QTest::keyClick(window, Qt::Key_K, Qt::ControlModifier);
        palette = findVisual(window->contentItem(), "commandPalette");
        QTRY_VERIFY(palette && palette->isVisible());
        paletteInput = findVisual(window->contentItem(), "commandPaletteInput");
        QVERIFY(paletteInput);
        QTRY_VERIFY(paletteInput->hasActiveFocus());
        paletteInput->setProperty("text", QStringLiteral("newtag"));
        QTRY_VERIFY(window->property("paletteResults").toList().size() >= 1);
        QCOMPARE(window->property("paletteResults").toList().first().toMap()["kind"].toString(), QString("search"));
        QTest::keyClick(window, Qt::Key_Return);
        QTRY_COMPARE(window->property("lastPaletteAction").toString(), QString("search"));
        QTRY_COMPARE(controller.deckName(), QStringLiteral("newtag"));
        QVERIFY2(controller.message().isEmpty(), qPrintable(controller.message()));

        // ? lists the keymap, and the app-wide binds reach the grid.
        QCOMPARE(window->property("typing").toBool(), false);
        QTest::keyClick(window, Qt::Key_Slash, Qt::ShiftModifier);
        auto *cheat = findVisual(window->contentItem(), "cheatSheet");
        QVERIFY(cheat);
        QTRY_VERIFY(cheat->isVisible());
        QTest::keyClick(window, Qt::Key_Escape);
        QTRY_VERIFY(!cheat->isVisible());
        {
            QKeyEvent press(QEvent::KeyPress, Qt::Key_G, Qt::ShiftModifier, QStringLiteral("G"));
            QCoreApplication::sendEvent(window, &press);
        }
        QCOMPARE(window->property("focusedCard").toInt(), 2);
        QTest::keyClick(window, Qt::Key_G);
        QCOMPARE(window->property("focusedCard").toInt(), 0);
        QTest::keyClick(window, Qt::Key_Return);
        QCOMPARE(window->property("selected").toInt(), 0);
    }
};
int main(int argc, char **argv) {
    QTemporaryDir config;
    qputenv("XDG_CONFIG_HOME", config.path().toUtf8());
    QGuiApplication app(argc, argv);
    QQuickStyle::setStyle("Basic");
    UiTest test;
    return QTest::qExec(&test, argc, argv);
}
#include "ui_test.moc"
