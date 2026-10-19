#include "core/deckcore.h"
#include "core/session.h"
#include "platform/keyring.h"
#include "platform/network.h"
#include "ui/controller.h"
#include <QDir>
#include <QFontDatabase>
#include <QGuiApplication>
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
    QQuickStyle::setStyle("Basic");
    const int fontId = QFontDatabase::addApplicationFont(":/fonts/Inter.ttf");
    if (fontId >= 0) app.setFont(QFont(QFontDatabase::applicationFontFamilies(fontId).first()));
    const QString data = QStandardPaths::writableLocation(QStandardPaths::AppDataLocation);
    QDir().mkpath(data);
    dekki::NetworkTransport transport;
    dekki::SystemKeyring vault;
    dekki::Session session(transport, vault);
    dekki::DeckCore core(data + "/index.sqlite", transport);
    dekki::Controller controller(core, session);
    dekki::ImageNetworkFactory images;
    QQmlApplicationEngine engine;
    engine.setNetworkAccessManagerFactory(&images);
    engine.rootContext()->setContextProperty("appController", &controller);
    engine.rootContext()->setContextProperty("session", &session);
#ifdef DEKKI_WEBENGINE
    engine.rootContext()->setContextProperty("embeddedLoginAvailable", true);
#else
    engine.rootContext()->setContextProperty("embeddedLoginAvailable", false);
#endif
    engine.load(QUrl("qrc:/qml/Main.qml"));
    if (engine.rootObjects().isEmpty()) return 1;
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
