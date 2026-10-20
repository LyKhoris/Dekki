#pragma once
#include "transport.h"
#include <QDate>
#include <QObject>
#include <QSet>
#include <QSqlDatabase>
#include <QVariantList>

namespace dekki {
// Pixiv page images share the first page's URL with a `_p0` filename component.
// Derive page N by replacing that component; if the pattern is absent the work
// has no further pages, so the first-page URL is returned unchanged.
QString pageImageUrl(const QString &firstPageUrl, int page);

class DeckCore : public QObject {
    Q_OBJECT
public:
    DeckCore(QString databasePath, Transport &transport, QObject *parent = nullptr);
    ~DeckCore() override;
    void search(QString tags, QByteArray accessToken, QString defaultSort = "popular");
    void suggestTags(QString query, QByteArray accessToken);
    QStringList recentSearches() const;
    void pause();
    void resume(QByteArray accessToken, qint64 deckId = 0);
    void refresh(qint64 deckId, QByteArray accessToken);
    void refreshAll(QByteArray accessToken);
    int newCount(qint64 deckId) const;
    QString lastViewedAt(qint64 deckId) const;
    void markDeckViewed(qint64 deckId);
    QString deckSort(qint64 deckId) const;
    // Moves a work before anchorWorkId (0 appends), switching the Deck to Custom.
    void moveWork(qint64 deckId, qint64 workId, qint64 anchorWorkId);
    void setPacingMs(int ms) { m_pacingMs = ms; }
    void setBackoffMs(int ms) { m_backoffMs = ms; }
    QVariantList decks() const;
    QString homeSort() const;
    void setHomeSort(const QString &sort);
    void setDeckPinned(qint64 deckId, bool pinned);
    // A downloaded Deck is pinned for offline use: its art stays protected from
    // LRU eviction and the state survives restarts.
    bool deckDownloaded(qint64 deckId) const;
    void setDeckDownloaded(qint64 deckId, bool downloaded);
    int workCount(qint64 deckId) const;
    QVariantList works(qint64 deckId, bool includeR18 = false, bool keptOnly = false) const;
    void setKept(qint64 workId, bool kept);
    QSet<qint64> keptWorkIds() const;
    // Works belonging to Decks marked downloaded/offline.
    QSet<qint64> downloadedWorkIds() const;
    void savePalette(qint64 workId, QVariantList colours);
    QString storageError() const { return m_storageError; }
signals:
    void tagsSuggested(QString query, QVariantList suggestions);
    void sessionRequired();
    void deckReady(qint64 deckId);
    void deckProgress(qint64 deckId, int indexed, QString status);
    void deckFinished(qint64 deckId, QString status);
    void deckRefreshed(qint64 deckId, int newWorks);
    void keptChanged(qint64 workId, bool kept);
    void deckDownloadChanged(qint64 deckId, bool downloaded);
    void paletteUpdated(qint64 workId, QVariantList colours);
    void failed(QString message);
private:
    struct Window {
        qint64 id = 0;
        QDate start, end;
        int nextOffset = 0;
        bool gap = false;
    };
    void requestTagCounts(QString query, QVariantList rows, int index, quint64 generation);
    qint64 m_suggestionRetryAfter = 0;
    quint64 m_suggestionGeneration = 0;
    quint64 m_crawlGeneration = 0;
    void retryPage(const Window &window, const QString &message);
    void pumpBackground();
    qint64 findDeck(const QString &canonical) const;
    void resetWindows(qint64 deckId);
    void beginResume(qint64 deckId, const QString &canonical, const QByteArray &token);
    void pump();
    void requestPage(const Window &window);
    void handlePage(const Window &window, const Response &response);
    bool savePage(const Window &window, const QVariantList &works, const QString &canonical,
                  int nextOffset, const QString &state, bool gap, bool createDeck,
                  qint64 *deckId, qint64 *windowId);
    void splitWindow(qint64 deckId, const Window &window);
    void finishCrawl();
    void failCrawl(const QString &message);
    void pumpRefresh();
    void requestRefreshPage();
    void handleRefreshPage(const Response &response);
    void finishRefresh();
    int deckCount(qint64 deckId) const;
    QString deckStatus(qint64 deckId) const;
    QString nextTimestamp();

    struct Refresh {
        qint64 deckId = 0;
        QString canonical;
        QDate start;
        int nextOffset = 0;
        int pages = 0;
        int inserted = 0;
        QSet<qint64> known;
    };

    Transport &m_transport;
    QSqlDatabase m_db;
    QString m_connection, m_storageError;
    bool m_crawling = false;
    qint64 m_activeDeck = 0;
    QByteArray m_token;
    QString m_canonical;
    QString m_defaultSort = "popular";
    int m_pacingMs = 1000;
    int m_backoffMs = 5 * 60 * 1000;
    QList<qint64> m_refreshQueue;
    QByteArray m_refreshToken;
    Refresh m_refresh;
    bool m_refreshing = false;
    qint64 m_timestampClock = 0;
};
} // namespace dekki
