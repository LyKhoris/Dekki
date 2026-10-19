// PROTOTYPE — Dekki stack spike (Qt6/QML). Throwaway code that answers one
// question: can QML virtualize a 5,000-card variable-aspect image masonry grid
// with an animated ambient layer and hold frame budget on low-end graphics?
//
// Design: the layout + recycling live in C++ (a fixed pool of delegate "slots"
// that are re-bound as the viewport scrolls), so QML never instantiates 5,000
// delegates. This is the idiomatic high-performance QML pattern.

#include <QAbstractListModel>
#include <QGuiApplication>
#include <QHash>
#include <QImageReader>
#include <QInputMethod>
#include <QQmlApplicationEngine>
#include <QQmlContext>
#include <QQuickWindow>
#include <QTimer>
#include <QVector>
#include <QColor>
#include <QDir>
#include <QElapsedTimer>
#include <QFile>
#include <QSize>
#include <QTextStream>
#include <QUrl>
#include <QVariant>
#include <algorithm>
#include <cmath>

struct Item {
    QString file;
    qreal aspect = 1.0;
    qreal avgR = 0.5, avgG = 0.5, avgB = 0.5;
    int x = 0, y = 0, w = 0, h = 0;
};

struct Slot {
    int idx = -1;
    int x = 0, y = 0, w = 0, h = 0;
    QString source;
};

class MasonryGrid : public QAbstractListModel {
    Q_OBJECT
    Q_PROPERTY(int contentHeight READ contentHeight NOTIFY viewportChanged)
    Q_PROPERTY(QString ambient READ ambient NOTIFY ambientChanged)
    Q_PROPERTY(int itemCount READ itemCount CONSTANT)
    Q_PROPERTY(int assignedCount READ assignedCount NOTIFY viewportChanged)
public:
    enum Roles { IdxRole = Qt::UserRole + 1, SourceRole, XRole, YRole, WRole, HRole };

    MasonryGrid(const QString &assetsDir, const QString &manifest, int slotCount = 200,
                QObject *parent = nullptr)
        : QAbstractListModel(parent), m_dir(QDir(assetsDir).absolutePath()), m_slots(slotCount) {
        loadManifest(manifest);
        extractColours();
        m_slots.resize(slotCount);
        relayout(1400.0);
    }

    int rowCount(const QModelIndex & = {}) const override { return m_slots.size(); }
    int itemCount() const { return m_items.size(); }
    int assignedCount() const {
        int n = 0;
        for (const Slot &s : m_slots) if (s.idx >= 0) ++n;
        return n;
    }
    int contentHeight() const { return m_totalHeight; }
    QString ambient() const { return m_ambient; }

    QVariant data(const QModelIndex &ix, int role) const override {
        if (ix.row() < 0 || ix.row() >= m_slots.size()) return {};
        const Slot &s = m_slots[ix.row()];
        switch (role) {
        case IdxRole:    return s.idx;
        case SourceRole: return s.source;
        case XRole:      return s.x;
        case YRole:      return s.y;
        case WRole:      return s.w;
        case HRole:      return s.h;
        }
        return {};
    }

    QHash<int, QByteArray> roleNames() const override {
        return {{IdxRole, "idx"},  {SourceRole, "imgSrc"}, {XRole, "cardX"},
                {YRole, "cardY"},  {WRole, "cardW"},       {HRole, "cardH"}};
    }

    // Called from QML on every scroll / resize.
    Q_INVOKABLE void setViewport(qreal y, qreal h, qreal w) {
        const bool widthChanged = std::abs(w - m_viewW) > 0.5;
        m_viewY = y; m_viewH = h; m_viewW = w;
        if (widthChanged) relayout(w);
        assignSlots();
    }

signals:
    void viewportChanged();
    void ambientChanged();

private:
    void loadManifest(const QString &path) {
        QFile f(path);
        if (!f.open(QIODevice::ReadOnly | QIODevice::Text)) { qFatal("manifest missing"); }
        QTextStream in(&f);
        in.readLine(); // header
        while (!in.atEnd()) {
            const QString line = in.readLine();
            if (line.isEmpty()) continue;
            const QStringList parts = line.split(',');
            if (parts.size() < 5) continue;
            Item it;
            it.file = parts.at(1);
            it.aspect = parts.at(4).toDouble();
            m_items.push_back(it);
        }
        qInfo("loaded %d items", int(m_items.size()));
    }

    // One-time palette extraction: decode each JPEG at 1x1 and keep the average.
    // In the real app this happens once per artwork at index time, not per frame.
    void extractColours() {
        QElapsedTimer t; t.start();
        for (Item &it : m_items) {
            QImageReader r(m_dir + "/" + it.file);
            r.setScaledSize(QSize(1, 1));
            const QImage px = r.read();
            if (!px.isNull()) {
                const QColor c = px.pixelColor(0, 0);
                it.avgR = c.redF(); it.avgG = c.greenF(); it.avgB = c.blueF();
            }
        }
        qInfo("palette extraction: %lld ms for %d images", t.elapsed(), int(m_items.size()));
    }

    void relayout(qreal viewW) {
        m_cols = std::max(2, int(std::lround(viewW / 300.0)));
        const qreal gap = 8.0;
        m_colW = (viewW - gap * (m_cols + 1)) / m_cols;
        QVector<qreal> colY(m_cols, gap);
        for (Item &it : m_items) {
            int best = 0;
            for (int c = 1; c < m_cols; ++c) if (colY[c] < colY[best]) best = c;
            it.w = int(m_colW);
            it.h = std::max(60, int(std::lround(m_colW / std::max(0.15, it.aspect))));
            it.x = int(gap + best * (m_colW + gap));
            it.y = int(colY[best]);
            colY[best] += it.h + gap;
        }
        m_totalHeight = 0;
        for (qreal v : colY) m_totalHeight = std::max(m_totalHeight, int(v));
        // Force a full re-bind of slots on width change.
        for (Slot &s : m_slots) s.idx = -1;
        emit viewportChanged();
    }

    void assignSlots() {
        const qreal margin = 400.0;
        const int lo = int(std::max(0.0, m_viewY - margin));
        const int hi = int(m_viewY + m_viewH + margin);

        QVector<int> want;
        want.reserve(256);
        for (int i = 0; i < m_items.size(); ++i) {
            const Item &it = m_items[i];
            if (it.y + it.h >= lo && it.y <= hi) want.push_back(i);
        }

        QVector<int> slotForIdx(m_items.size(), -1);
        QVector<bool> used(m_slots.size(), false);
        for (int s = 0; s < m_slots.size(); ++s) {
            const int i = m_slots[s].idx;
            if (i >= 0 && i < m_items.size() && slotForIdx[i] < 0) {
                // still wanted?
                if (std::find(want.begin(), want.end(), i) != want.end()) {
                    slotForIdx[i] = s; used[s] = true;
                }
            }
        }

        int nextFree = 0;
        bool changed = false;
        for (int i : want) {
            if (slotForIdx[i] >= 0) continue;
            while (nextFree < m_slots.size() && used[nextFree]) ++nextFree;
            if (nextFree >= m_slots.size()) break;
            Slot &s = m_slots[nextFree];
            s.idx = i;
            s.x = m_items[i].x; s.y = m_items[i].y;
            s.w = m_items[i].w; s.h = m_items[i].h;
            s.source = QUrl::fromLocalFile(m_dir + "/" + m_items[i].file).toString();
            used[nextFree] = true;
            emit dataChanged(index(nextFree), index(nextFree));
            changed = true;
        }

        // Ambient: average the colours of the currently wanted items.
        if (!want.isEmpty()) {
            double r = 0, g = 0, b = 0;
            for (int i : want) { r += m_items[i].avgR; g += m_items[i].avgG; b += m_items[i].avgB; }
            const int n = want.size();
            // Desaturate + darken so it reads as ambience, not a poster.
            auto adj = [](double v) {
                v = 0.55 + (v - 0.55) * 0.45;   // pull toward mid
                return std::clamp(v * 0.42, 0.0, 1.0);
            };
            const QColor c = QColor::fromRgbF(adj(r / n), adj(g / n), adj(b / n));
            const QString hex = c.name();
            if (hex != m_ambient) { m_ambient = hex; emit ambientChanged(); }
        }
        if (changed) emit viewportChanged();
    }

    QString m_dir, m_ambient = QStringLiteral("#101012");
    QVector<Item> m_items;
    QVector<Slot> m_slots;
    int m_cols = 4, m_totalHeight = 0;
    qreal m_colW = 300, m_viewY = 0, m_viewH = 0, m_viewW = 1400;
};

// Frame-time probe: rolling HUD text, plus a full-sample summary on exit.
class FrameProbe : public QObject {
    Q_OBJECT
    Q_PROPERTY(QString text READ text NOTIFY changed)
    Q_PROPERTY(double p95 READ p95 NOTIFY changed)
public:
    QString text() const { return m_text; }
    double p95() const { return m_p95; }

    void attach(QQuickWindow *w) {
        connect(w, &QQuickWindow::frameSwapped, this, [this] { onFrame(); });
        m_since.start();
    }

    void report() const {
        if (m_all.isEmpty()) {
            qInfo("[summary] no frames captured after warmup");
            return;
        }
        QVector<qint64> s = m_all;
        std::sort(s.begin(), s.end());
        auto pct = [&](double p) {
            const qsizetype i = std::min<qsizetype>(s.size() - 1, qsizetype(double(s.size()) * p));
            return s[i] / 1000.0;
        };
        double sum = 0;
        for (qint64 v : s) sum += v;
        const double mean = sum / double(s.size()) / 1000.0;
        qInfo("[summary] frames=%d  mean=%.2f ms (%.1f fps)  p50=%.2f  p95=%.2f  p99=%.2f  max=%.2f",
              int(s.size()), mean, 1000.0 / mean, pct(0.50), pct(0.95), pct(0.99), s.back() / 1000.0);
        qInfo("[summary-json] {\"frames\":%d,\"mean_ms\":%.3f,\"p50_ms\":%.3f,\"p95_ms\":%.3f,\"p99_ms\":%.3f,\"max_ms\":%.3f}",
              int(s.size()), mean, pct(0.50), pct(0.95), pct(0.99), s.back() / 1000.0);
    }

signals:
    void changed();

private:
    void onFrame() {
        if (!m_warm.isValid()) m_warm.start();
        const qint64 us = m_last.isValid() ? m_last.nsecsElapsed() / 1000 : 0;
        m_last.start();
        if (us > 0 && m_warm.elapsed() > 1500) { m_all.push_back(us); m_samples.push_back(us); }
        ++m_frames;
        if (m_since.elapsed() >= 500) {
            const double fps = m_frames * 1000.0 / m_since.elapsed();
            QVector<qint64> s = m_samples;
            std::sort(s.begin(), s.end());
            m_p95 = s.isEmpty() ? 0 : s[int(s.size() * 0.95)] / 1000.0;
            m_text = QStringLiteral("%1 fps   p95 %2 ms").arg(fps, 0, 'f', 1).arg(m_p95, 0, 'f', 2);
            m_frames = 0; m_samples.clear(); m_since.restart();
            qInfo("[fps] %s", qPrintable(m_text));
            emit changed();
        }
    }
    QElapsedTimer m_since, m_last, m_warm;
    QVector<qint64> m_samples, m_all;
    int m_frames = 0;
    double m_p95 = 0;
    QString m_text = QStringLiteral("warming up…");
};

int main(int argc, char **argv) {
    QGuiApplication app(argc, argv);
    if (argc < 4) {
        qFatal("usage: spike_qml <assetsDir> <manifest.csv> <Main.qml>");
    }
    const QString assetsDir = QString::fromLocal8Bit(argv[1]);
    const QString manifest  = QString::fromLocal8Bit(argv[2]);
    const QString qmlPath   = QString::fromLocal8Bit(argv[3]);

    MasonryGrid grid(assetsDir, manifest, 200);
    FrameProbe probe;

    const bool autoscroll = qEnvironmentVariable("SPIKE_AUTOSCROLL") == "1";

    QQmlApplicationEngine engine;
    engine.rootContext()->setContextProperty("grid", &grid);
    engine.rootContext()->setContextProperty("probe", &probe);
    engine.rootContext()->setContextProperty("autoscroll", autoscroll);
    engine.rootContext()->setContextProperty("prefill", qEnvironmentVariable("SPIKE_PREFILL"));
    engine.rootContext()->setContextProperty("blurMode", qEnvironmentVariable("SPIKE_BLUR") == "1");
    engine.rootContext()->setContextProperty(
        "blurImage",
        QUrl::fromLocalFile(QDir(assetsDir).absolutePath() + "/img_0000.jpg").toString());
    engine.load(QUrl::fromLocalFile(qmlPath));
    if (engine.rootObjects().isEmpty()) return 1;

    if (auto *w = qobject_cast<QQuickWindow *>(engine.rootObjects().first())) {
        probe.attach(w);

        if (auto *im = QGuiApplication::inputMethod())
            qInfo("[im] inputContextClass=%s", im->metaObject()->className());

        // Self-capture: grab the window to a PNG. No compositor tooling needed,
        // and unlike a desktop screenshot it is never occluded.
        const QString shotPath = qEnvironmentVariable("SPIKE_SHOT");
        if (!shotPath.isEmpty()) {
            const int delay = qEnvironmentVariableIntValue("SPIKE_SHOT_DELAY") > 0
                                  ? qEnvironmentVariableIntValue("SPIKE_SHOT_DELAY") : 3000;
            QTimer::singleShot(delay, w, [w, shotPath] {
                const QImage img = w->grabWindow();
                if (img.isNull() || !img.save(shotPath))
                    qWarning("[shot] FAILED %s", qPrintable(shotPath));
                else
                    qInfo("[shot] saved %s (%dx%d)", qPrintable(shotPath), img.width(), img.height());
            });
        }

        auto *diag = new QTimer(w);
        QObject::connect(diag, &QTimer::timeout, w, [w, &grid] {
            qInfo("[diag] ready=%d err=%d slots=%d searchText=\"%s\"",
                  w->property("readyCount").toInt(),
                  w->property("errCount").toInt(),
                  grid.assignedCount(),
                  qPrintable(w->property("searchText").toString()));
        });
        diag->start(2000);
    }

    // Self-terminate so the summary flushes cleanly (no SIGTERM buffer loss).
    const int seconds = qEnvironmentVariableIntValue("SPIKE_SECONDS") > 0
                            ? qEnvironmentVariableIntValue("SPIKE_SECONDS") : 14;
    QTimer::singleShot(seconds * 1000, &app, [&] {
        probe.report();
        app.quit();
    });
    return app.exec();
}

#include "main.moc"
