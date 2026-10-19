// Manual rendering probe: real UI, generated corpus, fake Pixiv transport.
// No credentials, network calls, or changes to the user's index/keyring.
#include "core/deckcore.h"
#include "core/imagecache.h"
#include "core/session.h"
#include "ui/controller.h"
#include "ui/imageprovider.h"
#include <QDir>
#include <QElapsedTimer>
#include <QFile>
#include <QGuiApplication>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QQmlApplicationEngine>
#include <QQmlContext>
#include <QOpenGLContext>
#include <QOpenGLFunctions>
#include <QQuickStyle>
#include <QQuickWindow>
#include <QTemporaryDir>
#include <QTimer>
#include <algorithm>

class ProbeTransport : public dekki::Transport {
public:
    QByteArray page;
    void send(dekki::Request request, Completion done) override {
        const auto body = request.url.host() == "oauth.secure.pixiv.net"
            ? QByteArray(R"({"access_token":"probe","refresh_token":"probe","expires_in":3600})") : page;
        QTimer::singleShot(0, [done, body] { done({200, body}); });
    }
};
class ProbeVault : public dekki::TokenVault {
public:
    void load(Loaded done) override { done("probe", {}); }
    void save(QByteArray, Saved done) override { done({}); }
};
int main(int argc, char **argv) {
    QGuiApplication app(argc, argv);
    QQuickStyle::setStyle("Basic");
    if (argc < 2) qFatal("usage: visual_probe <generated-assets-directory> [seconds] [screenshot.png]");
    const QDir assets(QString::fromLocal8Bit(argv[1]));
    if (!assets.exists("img_0000.jpg")) qFatal("Generate the spike corpus first.");
    QTemporaryDir data;
    ProbeTransport transport;
    QJsonArray rows;
    for (int i = 0; i < 30; ++i) {
        const auto path = assets.absoluteFilePath(QString("img_%1.jpg").arg(i, 4, 10, QChar('0')));
        rows << QJsonObject{{"id",i + 1}, {"title",QString("Artwork %1").arg(i + 1)},
            {"user",QJsonObject{{"name","Probe artist"}}}, {"total_bookmarks",1000 - i},
            {"width",600}, {"height",900}, {"page_count",1},
            {"image_urls",QJsonObject{{"medium",QUrl::fromLocalFile(path).toString()}}}};
    }
    transport.page = QJsonDocument(QJsonObject{{"illusts",rows}}).toJson();
    ProbeVault vault;
    dekki::Session session(transport, vault);
    dekki::DeckCore core(data.filePath("index.sqlite"), transport);
    dekki::ImageCache images(data.filePath("cache"), transport);
    QObject::connect(&images, &dekki::ImageCache::paletteReady, &core, &dekki::DeckCore::savePalette);
    dekki::Controller controller(core, session, &images);
    QQmlApplicationEngine engine;
    engine.addImageProvider("dekki", new dekki::ArtworkImageProvider(images,
        [&controller](qint64 workId, const QString &kind, int page) { return controller.artworkSource(workId, kind, page); }));
    engine.rootContext()->setContextProperty("appController", &controller);
    engine.rootContext()->setContextProperty("session", &session);
    engine.rootContext()->setContextProperty("embeddedLoginAvailable", false);
    engine.rootContext()->setContextProperty("ambientOverride", qEnvironmentVariable("DEKKI_AMBIENT"));
    engine.load(QUrl("qrc:/qml/Main.qml"));
    if (engine.rootObjects().isEmpty()) return 1;
    auto *window = qobject_cast<QQuickWindow *>(engine.rootObjects().first());
    QTimer change;
    change.setInterval(250);
    QObject::connect(&change, &QTimer::timeout, window, [window] {
        window->setProperty("selected", (window->property("selected").toInt() + 1) % 30);
    });
    QObject::connect(&core, &dekki::DeckCore::deckReady, window, [window, &change] {
        window->setProperty("selected", 0);
        change.start();
    });
    QObject::connect(&session, &dekki::Session::changed, &controller, [&] {
        if (session.signedIn() && !controller.inDeck() && !controller.busy()) controller.search(QStringLiteral("初音ミク"));
    });
    bool rendererReported = false;
    QObject::connect(window, &QQuickWindow::beforeRendering, window, [&] {
        if (!rendererReported) {
            if (auto *context = QOpenGLContext::currentContext()) {
                qInfo("renderer=%s", context->functions()->glGetString(GL_RENDERER));
                rendererReported = true;
            }
        }
    }, Qt::DirectConnection);
    QElapsedTimer elapsed, previous;
    QVector<double> samples;
    elapsed.start();
    QObject::connect(window, &QQuickWindow::frameSwapped, window, [&] {
        if (previous.isValid() && elapsed.elapsed() > 2000) samples << previous.nsecsElapsed() / 1e6;
        previous.restart();
        window->update();
    });
    if (argc > 3) {
        const QString path = QString::fromLocal8Bit(argv[3]);
        QTimer::singleShot(2500, window, [window, path] { window->grabWindow().save(path); });
    }
    const int seconds = argc > 2 ? std::max(3, QString::fromLocal8Bit(argv[2]).toInt()) : 14;
    QTimer::singleShot(seconds * 1000, &app, [&] {
        if (samples.isEmpty()) qWarning("No rendered frames captured.");
        else {
            std::sort(samples.begin(), samples.end());
            auto pct = [&](double p) { return samples[std::min(samples.size() - 1, qsizetype(samples.size() * p))]; };
            double sum = 0; for (const auto value : samples) sum += value;
            qInfo("changing-backdrop frames=%lld mean=%.3fms p50=%.3f p95=%.3f p99=%.3f max=%.3f; source changes=4/sec",
                qlonglong(samples.size()), sum / samples.size(), pct(.5), pct(.95), pct(.99), samples.last());
        }
        app.quit();
    });
    session.restore();
    return app.exec();
}
