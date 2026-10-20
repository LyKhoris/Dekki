#include "core/deckcore.h"
#include "core/imagecache.h"
#include "core/session.h"
#include "platform/keyring.h"
#include "platform/network.h"
#include "ui/controller.h"
#include "ui/imageprovider.h"
#include <QDir>
#include <QFontDatabase>
#include <QGuiApplication>
#include <QLockFile>
#include <QQmlApplicationEngine>
#include <QQmlContext>
#include <QQuickStyle>
#include <QQuickWindow>
#include <QStandardPaths>
#include <QTimer>
#ifdef DEKKI_WEBENGINE
#include <QtWebEngineQuick/qtwebenginequickglobal.h>
#endif

int main(int argc, char **argv) {
#ifdef DEKKI_WEBENGINE
    QtWebEngineQuick::initialize();
#endif
    QGuiApplication app(argc, argv);
    app.setOrganizationName("Dekki");
    app.setApplicationName("dekki");
    app.setApplicationDisplayName("Dekki");
    app.setDesktopFileName("io.github.LyKhoris.Dekki");
    QQuickStyle::setStyle("Basic");
    const int fontId = QFontDatabase::addApplicationFont(":/fonts/Inter.ttf");
    if (fontId >= 0) app.setFont(QFont(QFontDatabase::applicationFontFamilies(fontId).first()));
    const QString data = QStandardPaths::writableLocation(QStandardPaths::AppDataLocation);
    QDir().mkpath(data);
    QLockFile instance(data + "/instance.lock");
    if (!instance.tryLock(0)) return 0;
    dekki::NetworkTransport transport;
    dekki::NetworkTransport imageTransport;
    imageTransport.setPacingMs(0);
    imageTransport.setMaxConcurrent(6);
    dekki::SystemKeyring vault;
    dekki::Session session(transport, vault);
    dekki::DeckCore core(data + "/index.sqlite", transport);
    const QString cacheDir = QStandardPaths::writableLocation(QStandardPaths::CacheLocation) + "/art";
    dekki::ImageCache images(cacheDir, imageTransport);
    QObject::connect(&images, &dekki::ImageCache::paletteReady, &core, &dekki::DeckCore::savePalette);
    dekki::Controller controller(core, session, &images);
    dekki::ImageNetworkFactory legacyImages;
    QQmlApplicationEngine engine;
    engine.setNetworkAccessManagerFactory(&legacyImages);
    engine.addImageProvider("dekki", new dekki::ArtworkImageProvider(images,
        [&controller](qint64 workId, const QString &kind, int page) { return controller.artworkSource(workId, kind, page); }));
    engine.rootContext()->setContextProperty("appController", &controller);
    engine.rootContext()->setContextProperty("session", &session);
#ifdef DEKKI_WEBENGINE
    engine.rootContext()->setContextProperty("embeddedLoginAvailable", true);
#else
    engine.rootContext()->setContextProperty("embeddedLoginAvailable", false);
#endif
    engine.rootContext()->setContextProperty("ambientOverride", qEnvironmentVariable("DEKKI_AMBIENT"));
    engine.load(QUrl("qrc:/qml/Main.qml"));
    if (engine.rootObjects().isEmpty()) return 1;
    bool startupRestored = false;
    QObject::connect(&session, &dekki::Session::changed, &app, [&] {
        if (startupRestored || session.busy()) return;
        startupRestored = true;
        if (!session.signedIn() && controller.library().isEmpty() && session.message().isEmpty())
            session.beginLogin();
    });
    QTimer::singleShot(0, &session, &dekki::Session::restore);
    // Opt-in diagnostics, with no credentials or artwork metadata in the logs.
    const auto capture = qEnvironmentVariable("DEKKI_SHOT");
    if (!capture.isEmpty()) {
        auto *window = qobject_cast<QQuickWindow *>(engine.rootObjects().first());
        if (window) QTimer::singleShot(2000, window, [window, capture] { window->grabWindow().save(capture); });
    }
    const int seconds = qEnvironmentVariableIntValue("DEKKI_SECONDS");
    if (seconds > 0) QTimer::singleShot(seconds * 1000, &app, &QCoreApplication::quit);
    return app.exec();
}
