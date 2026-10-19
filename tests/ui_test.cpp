#include "core/deckcore.h"
#include "core/imagecache.h"
#include "core/session.h"
#include "ui/controller.h"
#include "ui/imageprovider.h"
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
    QByteArray page;
    QHash<QString, QByteArray> images;
    QList<QUrl> imageRequests;
    void send(dekki::Request request, Completion done) override {
        QByteArray body;
        if (request.url.host() == "oauth.secure.pixiv.net")
            body = R"({"access_token":"test-access","refresh_token":"test-refresh","expires_in":3600})";
        else if (request.url.host() == "i.pximg.net") {
            imageRequests << request.url;
            body = images.value(request.url.toString());
        } else {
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
        engine.rootContext()->setContextProperty("ambientOverride", "full");
        engine.load(QUrl("qrc:/qml/Main.qml"));
        QCOMPARE(engine.rootObjects().size(), 1);
        auto *window = qobject_cast<QQuickWindow *>(engine.rootObjects().first());
        QVERIFY(window);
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
        QCOMPARE(controller.artworks().first().toMap()["id"].toLongLong(), 303);
        auto *grid = findVisual(window->contentItem(), "deckGrid");
        QVERIFY(grid);
        QCOMPARE(int(grid->width()), int(window->width()));
        QCOMPARE(int(grid->height()), int(window->height()));
        QVERIFY(findVisual(window->contentItem(), "r18Chip"));
        QCOMPARE(controller.showR18(), false);
        QTRY_VERIFY(findVisual(window->contentItem(), "artworkCard0"));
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
        const auto center = card->mapToScene(QPointF(card->width() / 2, card->height() / 2));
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
    }
};
int main(int argc, char **argv) {
    QGuiApplication app(argc, argv);
    QQuickStyle::setStyle("Basic");
    UiTest test;
    return QTest::qExec(&test, argc, argv);
}
#include "ui_test.moc"
