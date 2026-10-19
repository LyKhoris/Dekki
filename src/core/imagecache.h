#pragma once
#include "transport.h"
#include <QHash>
#include <QList>
#include <QObject>
#include <QSet>
#include <QSqlDatabase>
#include <QUrl>
#include <QVariantList>
#include <functional>

namespace dekki {
// Disk-backed image store for everything Dekki renders: grid thumbnails, artist
// avatars and on-demand full-resolution art. Entries are capped by a byte
// budget and evicted least-recently-used first, except for files belonging to
// Kept works, which are never evicted. Thumbnails also yield a palette
// the first time they are decoded; the palette is reported once and never
// recomputed for that cached file.
class ImageCache : public QObject {
    Q_OBJECT
public:
    enum class Tier { Thumbnail, Avatar, Full };

    ImageCache(QString directory, Transport &transport, QObject *parent = nullptr);
    ~ImageCache() override;

    void setCapacityBytes(qint64 bytes);
    qint64 capacityBytes() const { return m_capacity; }
    qint64 usedBytes() const;
    // Works whose cached files must never be evicted (the DeckCore "Keep" set).
    // Eviction skips them and keeps looking for unprotected rows. If only
    // protected rows push the store over capacity, the cap is exceeded on
    // purpose: Kept art is never purged by LRU.
    void setProtectedWorkIds(QSet<qint64> ids);
    // Empty when the source is not cached (or was evicted).
    QString cachedPath(const QUrl &source, Tier tier = Tier::Thumbnail) const;
    // Delivers a local file path once the image is on disk; empty on failure.
    // Requests for the same source while a download is in flight share it.
    void request(QUrl source, Tier tier, qint64 workId, std::function<void(QString)> ready);
    QString storageError() const { return m_error; }

signals:
    // Emitted at most once per cached thumbnail file, on this object's thread.
    void paletteReady(qint64 workId, QVariantList colours);

private:
    struct Download {
        Tier tier = Tier::Thumbnail;
        qint64 workId = 0;
        QList<std::function<void(QString)>> waiters;
    };
    struct Entry {
        qint64 bytes = 0;
        bool paletteDone = false;
    };

    QString keyFor(const QUrl &source, Tier tier) const;
    QString pathFor(const QString &key) const;
    void touch(const QString &key, qint64 workId = 0);
    void store(const QString &key, Tier tier, qint64 workId, const QByteArray &bytes);
    void deliver(const QString &path, const QList<std::function<void(QString)>> &waiters);
    void evict();
    void ensurePalette(const QString &key, const QString &path, Tier tier, qint64 workId);

    Transport &m_transport;
    QSqlDatabase m_db;
    QString m_connection, m_directory, m_error;
    qint64 m_capacity = 2LL * 1024 * 1024 * 1024;
    qint64 m_clock = 0;
    QSet<qint64> m_protected;
    QHash<QString, Download> m_downloads;
};
} // namespace dekki
