#include "imagecache.h"
#include "palette.h"
#include <QBuffer>
#include <QCryptographicHash>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QImageReader>
#include <QPointer>
#include <QSaveFile>
#include <QSqlQuery>
#include <QTimer>
#include <QUuid>

namespace dekki {
namespace {
QString tierName(ImageCache::Tier tier) {
    switch (tier) {
    case ImageCache::Tier::Avatar: return QStringLiteral("avatar");
    case ImageCache::Tier::Full: return QStringLiteral("full");
    case ImageCache::Tier::Thumbnail: break;
    }
    return QStringLiteral("thumb");
}

bool decodable(const QByteArray &bytes) {
    QBuffer buffer;
    buffer.setData(bytes);
    if (!buffer.open(QIODevice::ReadOnly)) return false;
    QImageReader reader(&buffer);
    return reader.canRead();
}
} // namespace

ImageCache::ImageCache(QString directory, Transport &transport, QObject *parent)
    : QObject(parent), m_transport(transport), m_connection(QUuid::createUuid().toString()),
      m_directory(std::move(directory)) {
    QDir().mkpath(m_directory);
    m_db = QSqlDatabase::addDatabase("QSQLITE", m_connection);
    m_db.setDatabaseName(m_directory + "/cache.sqlite");
    if (!m_db.open()) {
        m_error = "Cannot open the image cache. Check the cache directory permissions.";
        return;
    }
    QSqlQuery pragma(m_db);
    pragma.exec("PRAGMA journal_mode = WAL");
    QSqlQuery schema(m_db);
    if (!schema.exec("CREATE TABLE IF NOT EXISTS entries (key TEXT PRIMARY KEY, path TEXT NOT NULL, "
                     "bytes INTEGER NOT NULL, tier TEXT NOT NULL, last_used INTEGER NOT NULL, "
                     "palette_done INTEGER NOT NULL DEFAULT 0)")) {
        m_error = "Cannot initialize the image cache.";
        return;
    }
    QSqlQuery clock(m_db);
    if (clock.exec("SELECT COALESCE(MAX(last_used),0) FROM entries") && clock.next()) {
        m_clock = clock.value(0).toLongLong();
    }
}

ImageCache::~ImageCache() {
    m_db.close();
    m_db = QSqlDatabase();
    QSqlDatabase::removeDatabase(m_connection);
}

QString ImageCache::keyFor(const QUrl &source, Tier tier) const {
    return QString::fromLatin1(QCryptographicHash::hash(
        (source.toString() + '|' + tierName(tier)).toUtf8(), QCryptographicHash::Sha1).toHex());
}

QString ImageCache::pathFor(const QString &key) const { return m_directory + '/' + key; }

QString ImageCache::cachedPath(const QUrl &source, Tier tier) const {
    if (!m_error.isEmpty() || !source.isValid()) return {};
    const QString key = keyFor(source, tier);
    QSqlQuery query(m_db);
    query.prepare("SELECT path FROM entries WHERE key=?");
    query.addBindValue(key);
    if (!query.exec() || !query.next()) return {};
    const QString path = query.value(0).toString();
    return QFileInfo::exists(path) ? path : QString();
}

qint64 ImageCache::usedBytes() const {
    if (!m_db.isOpen()) return 0;
    QSqlQuery query(m_db);
    if (!query.exec("SELECT COALESCE(SUM(bytes),0) FROM entries") || !query.next()) return 0;
    return query.value(0).toLongLong();
}

void ImageCache::setCapacityBytes(qint64 bytes) {
    m_capacity = std::max<qint64>(0, bytes);
    evict();
}

void ImageCache::touch(const QString &key) {
    QSqlQuery query(m_db);
    query.prepare("UPDATE entries SET last_used=? WHERE key=?");
    query.addBindValue(++m_clock);
    query.addBindValue(key);
    query.exec();
}

void ImageCache::request(QUrl source, Tier tier, qint64 workId, std::function<void(QString)> ready) {
    if (!m_error.isEmpty() || !source.isValid()) {
        ready({});
        return;
    }
    const QString key = keyFor(source, tier);
    if (!m_downloads.contains(key)) {
        const QString cached = cachedPath(source, tier);
        if (!cached.isEmpty()) {
            touch(key);
            ensurePalette(key, cached, tier, workId);
            ready(cached);
            return;
        }
    }
    auto &download = m_downloads[key];
    download.tier = tier;
    download.workId = workId;
    download.waiters << std::move(ready);
    if (download.waiters.size() > 1) return;

    if (source.isLocalFile()) {
        // Probes and tests use local artwork; read it on the next event-loop turn
        // so callers always observe an asynchronous completion.
        const QPointer<ImageCache> guard(this);
        QTimer::singleShot(0, this, [guard, key, source, tier, workId] {
            if (!guard) return;
            QFile file(source.toLocalFile());
            const bool ok = file.open(QIODevice::ReadOnly);
            guard->store(key, tier, workId, ok ? file.readAll() : QByteArray());
        });
        return;
    }
    Request request{source, "GET", {}, {{"Referer", "https://www.pixiv.net/"}}};
    const QPointer<ImageCache> guard(this);
    m_transport.send(std::move(request), [guard, key, source, tier, workId](Response response) {
        if (!guard) return;
        const bool ok = !response.networkError && response.status == 200 && !response.body.isEmpty();
        guard->store(key, tier, workId, ok ? response.body : QByteArray());
    });
}

void ImageCache::store(const QString &key, Tier tier, qint64 workId, const QByteArray &bytes) {
    QString path;
    if (!bytes.isEmpty() && decodable(bytes)) {
        QSaveFile file(pathFor(key));
        if (file.open(QIODevice::WriteOnly) && file.write(bytes) == bytes.size() && file.commit()) {
            path = file.fileName();
            QSqlQuery insert(m_db);
            insert.prepare("INSERT INTO entries(key,path,bytes,tier,last_used,palette_done) "
                           "VALUES(?,?,?,?,?,0) ON CONFLICT(key) DO UPDATE SET "
                           "path=excluded.path,bytes=excluded.bytes,last_used=excluded.last_used");
            insert.addBindValue(key);
            insert.addBindValue(path);
            insert.addBindValue(bytes.size());
            insert.addBindValue(tierName(tier));
            insert.addBindValue(++m_clock);
            if (!insert.exec()) path.clear();
        }
    }
    if (path.isEmpty() && QFileInfo::exists(pathFor(key))) QFile::remove(pathFor(key));
    evict();
    QString delivered = QFileInfo::exists(path) ? path : QString();
    if (!delivered.isEmpty()) ensurePalette(key, delivered, tier, workId);
    deliver(delivered, m_downloads.take(key).waiters);
}

void ImageCache::deliver(const QString &path, const QList<std::function<void(QString)>> &waiters) {
    for (const auto &waiter : waiters) waiter(path);
}

void ImageCache::evict() {
    if (!m_db.isOpen()) return;
    qint64 used = usedBytes();
    while (used > m_capacity) {
        QSqlQuery oldest(m_db);
        if (!oldest.exec("SELECT key,path,bytes FROM entries ORDER BY last_used ASC LIMIT 1") || !oldest.next()) break;
        const QString key = oldest.value(0).toString();
        const QString path = oldest.value(1).toString();
        const qint64 bytes = oldest.value(2).toLongLong();
        oldest.finish();
        QSqlQuery remove(m_db);
        remove.prepare("DELETE FROM entries WHERE key=?");
        remove.addBindValue(key);
        remove.exec();
        QFile::remove(path);
        used -= bytes;
        if (m_capacity <= 0) used = 0;
    }
}

void ImageCache::ensurePalette(const QString &key, const QString &path, Tier tier, qint64 workId) {
    if (tier != Tier::Thumbnail || workId <= 0 || !m_db.isOpen()) return;
    QSqlQuery state(m_db);
    state.prepare("SELECT palette_done FROM entries WHERE key=?");
    state.addBindValue(key);
    if (state.exec() && state.next() && state.value(0).toBool()) return;
    state.finish();

    QImageReader reader(path);
    const QSize original = reader.size();
    if (original.isValid() && (original.width() > 64 || original.height() > 64)) {
        reader.setScaledSize(original.scaled(64, 64, Qt::KeepAspectRatio));
    }
    const QImage image = reader.read();
    if (image.isNull()) return;
    const auto colours = dekki::extractPalette(image);

    QSqlQuery mark(m_db);
    mark.prepare("UPDATE entries SET palette_done=1 WHERE key=?");
    mark.addBindValue(key);
    mark.exec();
    if (!colours.isEmpty()) emit paletteReady(workId, colours);
}
} // namespace dekki
