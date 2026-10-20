// Repeatable 5,000-work Deck scroll benchmark for the hardening audit (#15).
//
// Uses the real shell (qrc:/qml/Main.qml), a temporary index/cache, the generated
// spike corpus as local file URLs, and a fake Pixiv transport. No network, no
// credentials, no writes to the user's index or keyring.
//
// The Deck is seeded from one 5,000-row search page (the crawler accepts a single
// page with no next_url), then the real `deckGrid` Flickable is driven through
// its content with a triangle-wave sweep for the requested duration. Frame-swap
// intervals are recorded exactly as tests/visual_probe.cpp records them: the
// first 2 s are warmup. `DEKKI_AMBIENT` (full/off/accent) and `DEKKI_MOTION`
// (off/instant) select the configuration under test.
#include "core/deckcore.h"
#include "core/imagecache.h"
#include "core/session.h"
#include "ui/controller.h"
#include "ui/imageprovider.h"
#include <QDir>
#include <QElapsedTimer>
#include <QFile>
#include <QFileInfo>
#include <QGuiApplication>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QQmlApplicationEngine>
#include <QQmlContext>
#include <QOpenGLContext>
#include <QOpenGLFunctions>
#include <QQuickItem>
#include <QQuickStyle>
#include <QQuickWindow>
#include <QScreen>
#include <QTemporaryDir>
#include <QTextStream>
#include <QTimer>
#include <algorithm>

namespace {
class BenchTransport : public dekki::Transport {
public:
    QByteArray page;
    void send(dekki::Request request, Completion done) override {
        const auto body = request.url.host() == "oauth.secure.pixiv.net"
            ? QByteArray(R"({"access_token":"bench","refresh_token":"bench","expires_in":3600})") : page;
        QTimer::singleShot(0, [done, body] { done({200, body}); });
    }
};

class BenchVault : public dekki::TokenVault {
public:
    void load(Loaded done) override { done("bench", {}); }
    void save(QByteArray, Saved done) override { done({}); }
};

// The corpus manifest is authoritative for the rendered aspect ratios.
struct Asset {
    QString path;
    int width = 0;
    int height = 0;
};

QVector<Asset> readManifest(const QDir &assets) {
    QVector<Asset> result;
    QFile file(assets.absoluteFilePath("manifest.csv"));
    if (!file.open(QIODevice::ReadOnly | QIODevice::Text)) return result;
    QTextStream in(&file);
    bool first = true;
    while (!in.atEnd()) {
        const QStringList cells = in.readLine().split(',');
        if (cells.size() < 5) continue;
        if (first) { first = false; continue; }
        bool okW = false, okH = false;
        Asset asset;
        asset.path = assets.absoluteFilePath(cells[1]);
        asset.width = cells[2].toInt(&okW);
        asset.height = cells[3].toInt(&okH);
        if (okW && okH && asset.width > 0 && asset.height > 0) result << asset;
    }
    return result;
}

QString procStatusValue(const QString &key) {
    QFile status(QStringLiteral("/proc/self/status"));
    if (!status.open(QIODevice::ReadOnly)) return QStringLiteral("unavailable (open failed)");
    const QStringList lines = QString::fromLatin1(status.readAll()).split('\n');
    for (const QString &line : lines) {
        if (line.startsWith(key + ':')) return line.section(':', 1).trimmed();
    }
    return QStringLiteral("unavailable (key absent)");
}

int countDelegates(QQuickItem *root) {
    int count = root->objectName().startsWith(QLatin1String("artworkCard")) ? 1 : 0;
    for (auto *child : root->childItems()) count += countDelegates(child);
    return count;
}
} // namespace

int main(int argc, char **argv) {
    QGuiApplication app(argc, argv);
    QQuickStyle::setStyle("Basic");
    if (argc < 2)
        qFatal("usage: scroll_bench <generated-assets-directory> [seconds=20]");
    const QDir assets(QString::fromLocal8Bit(argv[1]));
    if (!assets.exists("manifest.csv") || !assets.exists("img_0000.jpg"))
        qFatal("Generate the spike corpus first: python3 .scratch/dekki-build/gen_assets.py");

    const QVector<Asset> corpus = readManifest(assets);
    if (corpus.isEmpty()) qFatal("The corpus manifest is empty.");

    QJsonArray rows;
    for (int i = 0; i < 5000; ++i) {
        const Asset &asset = corpus[i % corpus.size()];
        rows << QJsonObject{
            {"id", i + 1},
            {"title", QString("Bench artwork %1").arg(i + 1)},
            {"user", QJsonObject{{"name", "Bench artist"}}},
            {"total_bookmarks", 5000 - i},
            {"width", asset.width},
            {"height", asset.height},
            {"page_count", 1},
            {"image_urls", QJsonObject{{"medium", QUrl::fromLocalFile(asset.path).toString()}}},
        };
    }

    QTemporaryDir data;
    const QString cacheRoot = qEnvironmentVariable("DEKKI_BENCH_CACHE");
    const QString cacheDir = cacheRoot.isEmpty() ? data.filePath("cache") : cacheRoot;
    QDir().mkpath(cacheDir);
    BenchTransport transport;
    transport.page = QJsonDocument(QJsonObject{{"illusts", rows}}).toJson();
    BenchVault vault;
    dekki::Session session(transport, vault);
    dekki::DeckCore core(data.filePath("index.sqlite"), transport);
    core.setPacingMs(0);
    core.setBackoffMs(0);
    dekki::ImageCache images(cacheDir, transport);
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
    if (!window) return 1;

    // The Deck layer is always instantiated; it is only shown when inDeck.
    auto *grid = window->findChild<QQuickItem *>(QStringLiteral("deckGrid"));
    if (!grid) qFatal("deckGrid not found in Main.qml");

    bool rendererReported = false;
    QObject::connect(window, &QQuickWindow::beforeRendering, window, [&] {
        if (rendererReported) return;
        if (auto *context = QOpenGLContext::currentContext()) {
            const char *renderer = reinterpret_cast<const char *>(context->functions()->glGetString(GL_RENDERER));
            qInfo("[bench] renderer=%s", renderer ? renderer : "unknown");
            rendererReported = true;
        }
    }, Qt::DirectConnection);

    const int seconds = argc > 2 ? std::max(5, QString::fromLocal8Bit(argv[2]).toInt()) : 20;
    // A steady, frame-rate-independent flick. Overridable so the same binary can
    // compare sweep speeds; the default is ~3 viewport heights per second.
    const double pxPerSecond = qEnvironmentVariableIsSet("DEKKI_BENCH_PX_PER_SEC")
        ? qEnvironmentVariable("DEKKI_BENCH_PX_PER_SEC").toDouble() : 2400.0;
    QElapsedTimer runClock, previous;
    QVector<double> samples;
    bool scrolling = false;
    int delegateMin = -1, delegateMax = 0, delegateSamples = 0;
    double lastY = 0, lastContentHeight = 0;
    qint64 totalSwaps = 0;

    QTimer scroll;
    scroll.setInterval(16);
    QObject::connect(&scroll, &QTimer::timeout, window, [&] {
        if (!scrolling) return;
        const double contentHeight = grid->property("contentHeight").toDouble();
        const double viewport = grid->property("height").toDouble();
        const double span = std::max(0.0, contentHeight - viewport);
        if (span <= 0) return;
        // Advance down then back up; bounce at the ends so the sweep stays
        // continuous and every frame carries real scroll work.
        const double travelled = runClock.elapsed() / 1000.0 * pxPerSecond;
        const double leg = std::max(1.0, span);
        const double phase = std::fmod(travelled / leg, 2.0);
        const double progress = phase <= 1.0 ? phase : 2.0 - phase;
        const double y = span * progress;
        grid->setProperty("contentY", y);
        lastY = y;
        lastContentHeight = contentHeight;
    });

    QObject::connect(window, &QQuickWindow::frameSwapped, window, [&] {
        ++totalSwaps;
        if (previous.isValid() && runClock.elapsed() > 2000) samples << previous.nsecsElapsed() / 1e6;
        previous.restart();
        window->update();
    });

    QTimer delegateProbe;
    delegateProbe.setInterval(250);
    QObject::connect(&delegateProbe, &QTimer::timeout, window, [&] {
        if (!scrolling) return;
        const int count = countDelegates(grid);
        delegateMin = delegateMin < 0 ? count : std::min(delegateMin, count);
        delegateMax = std::max(delegateMax, count);
        ++delegateSamples;
    });

    QObject::connect(&session, &dekki::Session::changed, &controller, [&] {
        if (session.signedIn() && !controller.inDeck() && !controller.busy())
            controller.search(QStringLiteral("bench"));
    });
    QObject::connect(&core, &dekki::DeckCore::deckFinished, window, [&](qint64, QString) {
        if (scrolling) return;
        // Let the first paint of the complete Deck land, then start the sweep.
        QTimer::singleShot(250, window, [&] {
            scrolling = true;
            runClock.start();
            previous.invalidate();
            delegateProbe.start();
        });
    });

    QTimer::singleShot((seconds + 4) * 1000, &app, [&] {
        scrolling = false; scroll.stop(); delegateProbe.stop();
        const QString ambient = qEnvironmentVariable("DEKKI_AMBIENT");
        const QString motion = qEnvironmentVariable("DEKKI_MOTION");
        qInfo("[bench] config ambient=%s motion=%s platform=%s softgl=%s backend=%s size=%dx%d dpr=%.2f pxPerSecond=%.0f",
            ambient.isEmpty() ? "auto" : qPrintable(ambient),
            motion.isEmpty() ? "on" : qPrintable(motion),
            qPrintable(qEnvironmentVariable("QT_QPA_PLATFORM", "default")),
            qPrintable(qEnvironmentVariable("LIBGL_ALWAYS_SOFTWARE", "0")),
            qPrintable(qEnvironmentVariable("QSG_RHI_BACKEND", "default")),
            window->width(), window->height(), window->screen() ? window->screen()->devicePixelRatio() : 0.0,
            pxPerSecond);
        qInfo("[bench] deck works=%lld contentHeight=%.0f lastContentY=%.0f delegates min=%d max=%d samples=%d",
            qlonglong(controller.artworks().size()), lastContentHeight, lastY,
            delegateMin, delegateMax, delegateSamples);
        const qint64 indexBytes = QFileInfo(data.filePath("index.sqlite")).size()
            + QFileInfo(data.filePath("index.sqlite-wal")).size();
        qInfo("[bench] disk indexBytes=%lld cacheBytes=%lld cacheFiles=%lld",
            qlonglong(indexBytes),
            qlonglong(images.usedBytes()), qlonglong(QDir(cacheDir).entryList(QDir::Files).size()));
        qInfo("[bench] memory VmRSS=%s VmHWM=%s",
            qPrintable(procStatusValue("VmRSS")), qPrintable(procStatusValue("VmHWM")));
        if (samples.isEmpty()) {
            qWarning("[bench] no frames captured after warmup; run supplies no evidence");
            app.exit(3);
            return;
        }
        if (delegateSamples == 0 || delegateMin <= 0) {
            qWarning("[bench] no artworkCard delegates observed; virtualization evidence missing");
            app.exit(4);
            return;
        }
        if (delegateMax > 100) {
            qWarning("[bench] delegate count %d exceeds the bounded-window expectation (<100)", delegateMax);
            app.exit(5);
            return;
        }
        std::sort(samples.begin(), samples.end());
        auto pct = [&](double p) {
            return samples[std::min(samples.size() - 1, qsizetype(samples.size() * p))];
        };
        double sum = 0;
        for (const double value : samples) sum += value;
        qInfo("[bench] frames=%lld sampled=%lld mean=%.3fms p50=%.3f p95=%.3f p99=%.3f max=%.3f",
            qlonglong(totalSwaps), qlonglong(samples.size()), sum / samples.size(),
            pct(.5), pct(.95), pct(.99), samples.last());
        app.quit();
    });

    QTimer::singleShot(1000, window, [&] {
        scroll.start();
    });
    session.restore();
    return app.exec();
}
