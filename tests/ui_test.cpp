#include "core/deckcore.h"
#include "core/imagecache.h"
#include "core/session.h"
#include "ui/controller.h"
#include "ui/imageprovider.h"
#include "ui/settings.h"
#include <QBuffer>
#include <QFile>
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
    void send(dekki::Request request, Completion done) override {
        ++requests;
        if (offline) {
            QTimer::singleShot(0, [done] { done({0, {}, true}); });
            return;
        }
        QByteArray body;
        if (request.url.host() == "oauth.secure.pixiv.net")
            body = R"({"access_token":"test-access","refresh_token":"test-refresh","expires_in":3600})";
        else if (request.url.host() == "i.pximg.net") {
            imageRequests << request.url;
            body = images.value(request.url.toString());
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
        QTimer::singleShot(0, [done, body] { done({200, body}); });
    }
};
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
        dekki::Controller controller(core, session);
        QQmlApplicationEngine engine;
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
        auto *search = window->findChild<QQuickItem *>("tagSearch");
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
            [&controller](qint64 id, const QString &kind) { return controller.artworkSource(id, kind); }));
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
        const auto center = card->mapToScene(QPointF(card->width() / 2, card->height() * 0.9));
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
        for (qsizetype i = 0; i < rows.size(); ++i) {
            auto row = rows[i].toObject();
            const auto id = row["id"].toInteger();
            const auto medium = QString("https://i.pximg.net/c/540x540_70/img-master/%1.jpg").arg(id);
            const auto large = QString("https://i.pximg.net/img-master/%1_master1200.jpg").arg(id);
            const auto avatar = QString("https://i.pximg.net/user/%1_170.jpg").arg(id);
            row["create_date"] = QString("2025-01-%1T00:00:00+00:00").arg(i + 1, 2, 10, QChar('0'));
            row["total_view"] = i == 0 ? 9000 : 100;
            row["image_urls"] = QJsonObject{{"medium", medium}, {"large", large}, {"square", avatar}};
            row["user"] = QJsonObject{{"name", "Artist"},
                {"profile_image_urls", QJsonObject{{"px_170x170", avatar}}}};
            transport.images[medium] = pngBytes(i == 1 ? Qt::blue : Qt::red);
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
        QQmlApplicationEngine engine;
        engine.addImageProvider("dekki", new dekki::ArtworkImageProvider(images,
            [&controller](qint64 workId, const QString &kind) { return controller.artworkSource(workId, kind); }));
        engine.rootContext()->setContextProperty("appController", &controller);
        engine.rootContext()->setContextProperty("session", &session);
        engine.rootContext()->setContextProperty("embeddedLoginAvailable", false);
        engine.rootContext()->setContextProperty("ambientOverride", QString());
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
        auto *search = window->findChild<QQuickItem *>("tagSearch");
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
        QCOMPARE(controller.artworks().size(), 3);
        QCOMPARE(controller.newCount(), 0);
        QCOMPARE(controller.artworks().first().toMap()["id"].toLongLong(), 303);
        controller.settings()->setDefaultSort("newest");
        QCOMPARE(controller.artworks().first().toMap()["id"].toLongLong(), 202);
        controller.settings()->setDefaultSort("oldest");
        QCOMPARE(controller.artworks().first().toMap()["id"].toLongLong(), 101);
        controller.settings()->setDefaultSort("views");
        QCOMPARE(controller.artworks().first().toMap()["id"].toLongLong(), 101);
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
        QTRY_VERIFY_WITH_TIMEOUT(transport.imageRequests.size() >= 3, 5000);
        for (const auto &url : transport.imageRequests) {
            QCOMPARE(url.host(), QStringLiteral("i.pximg.net"));
            QVERIFY2(!url.path().contains("_master1200"),
                     qPrintable(QString("grid fetched full-resolution art: %1").arg(url.toString())));
        }
        // The ambient derives from cached palettes, with no image replay.
        QTRY_VERIFY_WITH_TIMEOUT(!window->property("ambientColors").toList().isEmpty(), 5000);
        QCOMPARE(window->property("ambientMode").toString(), QString("full"));
        auto *card = findVisual(window->contentItem(), "artworkCard0");
        const auto center = card->mapToScene(QPointF(card->width() / 2, card->height() * 0.9));
        QTest::mouseClick(window, Qt::LeftButton, Qt::NoModifier, center.toPoint());
        QTRY_COMPARE(window->property("selected").toInt(), 0);
        auto *preview = window->findChild<QQuickItem *>("artworkPreview");
        QVERIFY(preview && preview->isVisible());
        // Opening the blue work blooms the ambient to its own palette.
        QTRY_VERIFY_WITH_TIMEOUT([&] {
            const auto colours = window->property("ambientColors").toList();
            if (colours.isEmpty()) return false;
            const QColor colour(colours.first().toString());
            return colour.blue() > colour.red();
        }(), 4000);
        QTest::keyClick(window, Qt::Key_Right);
        QCOMPARE(window->property("selected").toInt(), 1);
        // The next work is red, so the ambient follows it.
        QTRY_VERIFY_WITH_TIMEOUT([&] {
            const auto colours = window->property("ambientColors").toList();
            if (colours.isEmpty()) return false;
            const QColor colour(colours.first().toString());
            return colour.red() > colour.blue();
        }(), 4000);
        QTest::keyClick(window, Qt::Key_Escape);
        QCOMPARE(window->property("selected").toInt(), -1);
        QTest::keyClick(window, Qt::Key_Escape);
        QVERIFY(!controller.inDeck());
        QCOMPARE(controller.library().size(), 1);
        QTRY_COMPARE(core.decks().first().toMap()["status"].toString(), QString("complete"));
        transport.expired = true;
        controller.search("another tag");
        QTRY_VERIFY(!session.signedIn());
        QVERIFY(!session.loginUrl().isEmpty());
        QCOMPARE(controller.library().size(), 1);
        QCOMPARE(core.works(deckId).size(), 3);
        session.cancelLogin();
        controller.openDeck(deckId);
        QCOMPARE(controller.artworks().size(), 3);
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
