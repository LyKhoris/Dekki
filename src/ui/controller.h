#pragma once
#include "core/deckcore.h"
#include "core/imagecache.h"
#include "core/session.h"
#include "settings.h"
#include <QHash>
#include <QObject>
#include <QReadWriteLock>
#include <QSet>
#include <QUrl>
#include <QTimer>
#include <QVector>

namespace dekki {
class Controller : public QObject {
    Q_OBJECT
    Q_PROPERTY(dekki::Settings *settings READ settings CONSTANT)
    Q_PROPERTY(QVariantList searchSuggestions READ searchSuggestions NOTIFY suggestionsChanged)
    Q_PROPERTY(QVariantList library READ library NOTIFY changed)
    Q_PROPERTY(QVariantList artworks READ artworks NOTIFY changed)
    Q_PROPERTY(QString deckName READ deckName NOTIFY changed)
    Q_PROPERTY(QString message READ message NOTIFY changed)
    Q_PROPERTY(bool busy READ busy NOTIFY changed)
    Q_PROPERTY(bool inDeck READ inDeck NOTIFY changed)
    Q_PROPERTY(int indexedCount READ indexedCount NOTIFY changed)
    Q_PROPERTY(QString deckStatus READ deckStatus NOTIFY changed)
    Q_PROPERTY(bool showR18 READ showR18 WRITE setShowR18 NOTIFY changed)
    Q_PROPERTY(bool showKept READ showKept WRITE setShowKept NOTIFY changed)
    Q_PROPERTY(int newCount READ newCount NOTIFY changed)
    Q_PROPERTY(QString deckSort READ deckSort NOTIFY changed)
    Q_PROPERTY(QString homeSort READ homeSort WRITE setHomeSort NOTIFY changed)
    Q_PROPERTY(qint64 cacheCapacityBytes READ cacheCapacityBytes WRITE setCacheCapacityBytes NOTIFY changed)
    Q_PROPERTY(qint64 cacheUsedBytes READ cacheUsedBytes NOTIFY changed)
    Q_PROPERTY(bool deckDownloaded READ deckDownloaded NOTIFY changed)
    Q_PROPERTY(QString deckDownloadState READ deckDownloadState NOTIFY changed)
    Q_PROPERTY(int deckDownloadDone READ deckDownloadDone NOTIFY changed)
    Q_PROPERTY(int deckDownloadTotal READ deckDownloadTotal NOTIFY changed)
    Q_PROPERTY(bool reducedMotion READ reducedMotion CONSTANT)
public:
    Controller(DeckCore &core, Session &session, ImageCache *images = nullptr, QObject *parent = nullptr);
    QVariantList searchSuggestions() const { return m_suggestions; }
    Q_INVOKABLE void suggest(QString text);
    Q_INVOKABLE void refresh();
    Settings *settings() { return &m_settings; }
    QVariantList library() const { return m_library; }
    QVariantList artworks() const { return m_artworks; }
    QString deckName() const { return m_deckName; }
    QString message() const { return m_message; }
    bool busy() const { return m_busy; }
    int indexedCount() const { return m_indexedCount; }
    QString deckStatus() const { return m_deckStatus; }
    bool inDeck() const { return m_deckId != 0; }
    bool showR18() const { return m_showR18; }
    void setShowR18(bool show);
    bool showKept() const { return m_showKept; }
    void setShowKept(bool show);
    int newCount() const { return m_newCount; }
    QString deckSort() const { return m_deckSort; }
    QString homeSort() const { return m_homeSort; }
    void setHomeSort(const QString &sort);
    Q_INVOKABLE void setDeckPinned(qint64 id, bool pinned);
    qint64 cacheCapacityBytes() const;
    qint64 cacheUsedBytes() const;
    void setCacheCapacityBytes(qint64 bytes);
    bool deckDownloaded() const;
    QString deckDownloadState() const;
    int deckDownloadDone() const { return m_downloadDone; }
    int deckDownloadTotal() const { return m_downloadTotal; }
    bool reducedMotion() const { return m_reducedMotion; }
    // Thread-safe lookup used by the asynchronous image provider. `page` is
    // zero-based and derived from the stored first-page source.
    QUrl artworkSource(qint64 workId, const QString &kind, int page = 0) const;
    QString pixivUrl(qint64 workId) const;
    Q_INVOKABLE void search(QString tags);
    Q_INVOKABLE void openDeck(qint64 id);
    Q_INVOKABLE void moveWork(qint64 workId, qint64 anchorWorkId);
    Q_INVOKABLE void home();
    Q_INVOKABLE void setKept(qint64 workId, bool kept);
    Q_INVOKABLE void downloadDeck();
    Q_INVOKABLE void toggleDeckDownload();
    Q_INVOKABLE void copyLink(qint64 workId);
    Q_INVOKABLE void requestDownload(qint64 workId);
    Q_INVOKABLE bool saveDownload(qint64 workId, QUrl destination);
    Q_INVOKABLE QString suggestedDownloadPath(qint64 workId) const;
    Q_INVOKABLE QVariantList blendPalettes(QVariantList palettes) const;
private:
    struct Sources { QString thumbnail, full, avatar; };
    struct DownloadAsset {
        QUrl source;
        ImageCache::Tier tier = ImageCache::Tier::Thumbnail;
        qint64 workId = 0;
        int workIndex = 0;
    };
    void reloadLibrary();
    void sortArtworks();
    void reloadArtworks();
    void indexWorks(const QVariantList &works);
    void annotateNew(QVariantList &works);
    void reseedProtection();
    void stepDeckDownload();
    void finishDeckDownload();
    void pauseDeckDownload(const QString &message);
    void removeDeckDownload(qint64 deckId);
signals:
    void changed();
    void suggestionsChanged();
    void downloadReady(qint64 workId, QString cachedPath);
    void downloadFailed(QString message);
private:
    void updateSuggestions();
    QString m_searchText, m_tagQuery;
    QVariantList m_suggestions, m_remoteTags;
    QTimer m_suggestTimer;
    Settings m_settings;
    DeckCore &m_core;
    Session &m_session;
    ImageCache *m_images = nullptr;
    QVariantList m_library, m_artworks;
    QString m_deckName, m_message, m_deckStatus;
    qint64 m_deckId = 0;
    int m_indexedCount = 0;
    bool m_busy = false;
    bool m_showR18 = false;
    bool m_reducedMotion = false;
    QString m_homeSort;
    QString m_deckSort = "popular";
    bool m_showKept = false;
    bool m_caughtUp = false;
    int m_newCount = 0;
    QString m_newSince;
    QHash<qint64, QString> m_downloads;
    QHash<qint64, Sources> m_sources;
    qint64 m_downloadDeckId = 0;
    QVector<DownloadAsset> m_downloadAssets;
    int m_downloadAssetIndex = 0;
    int m_downloadDone = 0;
    int m_downloadTotal = 0;
    QString m_downloadState = "idle";
    QSet<qint64> m_downloadProtected;
    mutable QReadWriteLock m_sourceLock;
};
} // namespace dekki
