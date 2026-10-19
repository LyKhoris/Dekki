#include "core/deckcore.h"
#include "core/session.h"
#include "ui/controller.h"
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

class FixtureTransport : public dekki::Transport {
public:
    QByteArray page;
    void send(dekki::Request request, Completion done) override {
        const auto body = request.url.host() == "oauth.secure.pixiv.net"
            ? QByteArray(R"({"access_token":"test-access","refresh_token":"test-refresh","expires_in":3600})") : page;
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
        for (qsizetype i = 0; i < rows.size(); ++i) {
            QImage image(120, 180, QImage::Format_RGB32);
            image.fill(i == 1 ? Qt::blue : Qt::red);
            const auto path = dir.filePath(QString("%1.png").arg(i));
            QVERIFY(image.save(path));
            auto row = rows[i].toObject();
            row["image_urls"] = QJsonObject{{"medium", QUrl::fromLocalFile(path).toString()}};
            rows[i] = row;
        }
        json["illusts"] = rows;
        FixtureTransport transport;
        transport.page = QJsonDocument(json).toJson();
        TestVault vault;
        dekki::Session session(transport, vault);
        dekki::DeckCore core(dir.filePath("index.sqlite"), transport);
        dekki::Controller controller(core, session);
        QQmlApplicationEngine engine;
        engine.rootContext()->setContextProperty("appController", &controller);
        engine.rootContext()->setContextProperty("session", &session);
        engine.rootContext()->setContextProperty("embeddedLoginAvailable", false);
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
        QTRY_VERIFY(findVisual(window->contentItem(), "artworkCard0"));
        auto *card = findVisual(window->contentItem(), "artworkCard0");
        const auto center = card->mapToScene(QPointF(card->width() / 2, card->height() / 2));
        QTest::mouseClick(window, Qt::LeftButton, Qt::NoModifier, center.toPoint());
        QTRY_COMPARE(window->property("selected").toInt(), 0);
        auto *preview = window->findChild<QQuickItem *>("artworkPreview");
        QVERIFY(preview && preview->isVisible());
        QTest::keyClick(window, Qt::Key_Right);
        QCOMPARE(window->property("selected").toInt(), 1);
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
