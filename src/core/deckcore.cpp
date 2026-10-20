#include "deckcore.h"
#include <QDateTime>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QPointer>
#include <QSqlQuery>
#include <QTimer>
#include <QUuid>
#include <QUrlQuery>
#include <algorithm>

namespace dekki {
namespace {
constexpr int kPageCap = 5000;
constexpr int kPageSize = 30;
constexpr int kRefreshPageLimit = 10;
const char *kInitialStart = "2007-09-30";

QString normalizeHomeSort(const QString &sort) {
    return sort == "name" || sort == "works" ? sort : QStringLiteral("recent");
}

bool parseWorks(const QJsonArray &rows, QVariantList *works) {
    works->reserve(rows.size());
    for (const auto &value : rows) {
        const auto row = value.toObject();
        const auto images = row["image_urls"].toObject();
        if (row["id"].toInteger() <= 0 || !row["total_bookmarks"].isDouble() ||
            row["width"].toInt() <= 0 || row["height"].toInt() <= 0 || !images["medium"].isString()) {
            return false;
        }
        // Tag names ride along with the listing, just like bookmark counts. They
        // are JSON metadata, so adding them needs no schema migration.
        QVariantList tags;
        for (const auto &tagValue : row["tags"].toArray()) {
            const auto tag = tagValue.toObject();
            const QString name = tag["name"].toString();
            if (name.isEmpty()) continue;
            QVariantMap entry{{"name", name}};
            const QString translated = tag["translated_name"].toString();
            if (!translated.isEmpty()) entry["translated"] = translated;
            tags << entry;
        }
        *works << QVariantMap{{"id", row["id"].toInteger()}, {"title",row["title"].toString()},
            {"artist",row["user"].toObject()["name"].toString()}, {"bookmarks",row["total_bookmarks"].toInteger()},
            {"width",row["width"].toInt()}, {"height",row["height"].toInt()},
            {"pages",row["page_count"].toInt(1)},
            {"created",row["create_date"].toString().left(10)},
            {"createdAt",row["create_date"].toString()}, {"views",row["total_view"].toInteger()},
            {"r18",row["x_restrict"].toInt(0) >= 1 || row["sanity_level"].toInt(0) >= 6},
            {"thumbnail",images["medium"].toString()},
            {"full",images["large"].toString(images["medium"].toString())},
            {"avatar",row["user"].toObject()["profile_image_urls"].toObject()["px_170x170"].toString()},
            {"tags",tags}};
    }
    return true;
}
} // namespace

QString pageImageUrl(const QString &firstPageUrl, int page) {
    if (page <= 0 || firstPageUrl.isEmpty()) return firstPageUrl;
    const int marker = firstPageUrl.indexOf(QLatin1String("_p0"));
    if (marker < 0) return firstPageUrl;
    QString result = firstPageUrl;
    result.replace(marker, 3, QStringLiteral("_p%1").arg(page));
    return result;
}

DeckCore::DeckCore(QString path, Transport &transport, QObject *parent)
    : QObject(parent), m_transport(transport), m_connection(QUuid::createUuid().toString()) {
    QDir().mkpath(QFileInfo(path).absolutePath());
    m_db = QSqlDatabase::addDatabase("QSQLITE", m_connection);
    m_db.setDatabaseName(path);
    if (!m_db.open()) { m_storageError = "Cannot open the local index. Check the data directory permissions."; return; }
    QFile::setPermissions(path, QFileDevice::ReadOwner | QFileDevice::WriteOwner);
    const QStringList schema = {
        "PRAGMA foreign_keys = ON", "PRAGMA journal_mode = WAL", "PRAGMA busy_timeout = 3000",
        "CREATE TABLE IF NOT EXISTS decks (id INTEGER PRIMARY KEY, tags TEXT NOT NULL UNIQUE, "
        "name TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'indexing', last_viewed_at TEXT, "
        "sort TEXT NOT NULL DEFAULT 'popular', pinned INTEGER NOT NULL DEFAULT 0, "
        "downloaded INTEGER NOT NULL DEFAULT 0)",
        "CREATE TABLE IF NOT EXISTS works (id INTEGER PRIMARY KEY, bookmarks INTEGER NOT NULL, "
        "metadata TEXT NOT NULL, created TEXT, palette TEXT, kept INTEGER NOT NULL DEFAULT 0)",
        "CREATE TABLE IF NOT EXISTS deck_works (deck_id INTEGER REFERENCES decks(id) ON DELETE CASCADE, "
        "work_id INTEGER REFERENCES works(id), first_seen TEXT NOT NULL DEFAULT "
        "(strftime('%Y-%m-%d %H:%M:%f','now')), position INTEGER NOT NULL DEFAULT 0, "
        "PRIMARY KEY(deck_id, work_id))",
        "CREATE TABLE IF NOT EXISTS recent_searches (tags TEXT PRIMARY KEY, searched_at INTEGER NOT NULL)",
        "CREATE TABLE IF NOT EXISTS crawl_windows (id INTEGER PRIMARY KEY, deck_id INTEGER NOT NULL "
        "REFERENCES decks(id) ON DELETE CASCADE, start_date TEXT NOT NULL, end_date TEXT NOT NULL, "
        "next_offset INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL DEFAULT 'pending', "
        "gap INTEGER NOT NULL DEFAULT 0)",
        "CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)"
    };
    for (const auto &sql : schema) {
        QSqlQuery query(m_db);
        if (!query.exec(sql)) { m_storageError = "Cannot initialize the local index."; return; }
    }
    // Existing walking-skeleton databases predate the later columns.
    auto hasColumn = [this](const QString &table, const QString &column) {
        QSqlQuery query(m_db);
        if (!query.exec("PRAGMA table_info(" + table + ")")) return false;
        while (query.next()) if (query.value(1).toString() == column) return true;
        return false;
    };
    auto addColumn = [this](const QString &table, const QString &column, const QString &type) {
        QSqlQuery alter(m_db);
        if (!alter.exec("ALTER TABLE " + table + " ADD COLUMN " + column + " " + type)) {
            m_storageError = "Cannot migrate the local index.";
            return false;
        }
        return true;
    };
    if (!hasColumn("decks", "status") && !addColumn("decks", "status", "TEXT NOT NULL DEFAULT 'indexing'")) return;
    if (!hasColumn("decks", "last_viewed_at") && !addColumn("decks", "last_viewed_at", "TEXT")) return;
    if (!hasColumn("decks", "sort") && !addColumn("decks", "sort", "TEXT NOT NULL DEFAULT 'popular'")) return;
    if (!hasColumn("decks", "pinned") && !addColumn("decks", "pinned", "INTEGER NOT NULL DEFAULT 0")) return;
    if (!hasColumn("decks", "downloaded") && !addColumn("decks", "downloaded", "INTEGER NOT NULL DEFAULT 0")) return;
    if (!hasColumn("deck_works", "position") && !addColumn("deck_works", "position", "INTEGER NOT NULL DEFAULT 0")) return;
    if (!hasColumn("works", "palette") && !addColumn("works", "palette", "TEXT")) return;
    if (!hasColumn("works", "created") && !addColumn("works", "created", "TEXT")) return;
    if (!hasColumn("works", "kept") && !addColumn("works", "kept", "INTEGER NOT NULL DEFAULT 0")) return;
}

DeckCore::~DeckCore() {
    m_db.close();
    m_db = QSqlDatabase();
    QSqlDatabase::removeDatabase(m_connection);
}

qint64 DeckCore::findDeck(const QString &canonical) const {
    QSqlQuery query(m_db);
    query.prepare("SELECT id FROM decks WHERE tags=?");
    query.addBindValue(canonical);
    if (!query.exec() || !query.next()) return 0;
    return query.value(0).toLongLong();
}

QVariantList DeckCore::decks() const {
    QVariantList result;
    if (!m_storageError.isEmpty()) return result;
    QSqlQuery query(m_db);
    query.exec("SELECT d.id,d.name,d.status,COUNT(dw.work_id),d.pinned,d.downloaded FROM decks d "
               "LEFT JOIN deck_works dw ON dw.deck_id=d.id GROUP BY d.id ORDER BY d.id DESC");
    while (query.next()) {
        result << QVariantMap{{"id",query.value(0)}, {"name",query.value(1)},
                              {"status",query.value(2)}, {"count",query.value(3)},
                              {"pinned",query.value(4).toInt() != 0},
                              {"downloaded",query.value(5).toInt() != 0}};
    }
    const QString sort = homeSort();
    std::stable_sort(result.begin(), result.end(), [&](const QVariant &left, const QVariant &right) {
        const auto a = left.toMap();
        const auto b = right.toMap();
        if (a["pinned"].toBool() != b["pinned"].toBool()) return a["pinned"].toBool();
        if (sort == "name") {
            const int compared = QString::localeAwareCompare(a["name"].toString(), b["name"].toString());
            if (compared != 0) return compared < 0;
        } else if (sort == "works" && a["count"].toInt() != b["count"].toInt()) {
            return a["count"].toInt() > b["count"].toInt();
        }
        return a["id"].toLongLong() > b["id"].toLongLong();
    });
    return result;
}

namespace {
QString normalizeDeckSort(const QString &sort) {
    static const QStringList allowed{"popular", "newest", "oldest", "views", "custom"};
    return allowed.contains(sort) ? sort : QStringLiteral("popular");
}
} // namespace

QString DeckCore::homeSort() const {
    if (!m_db.isOpen() || !m_storageError.isEmpty()) return QStringLiteral("recent");
    QSqlQuery query(m_db);
    if (!query.exec("SELECT value FROM settings WHERE key='home_sort'") || !query.next())
        return QStringLiteral("recent");
    return normalizeHomeSort(query.value(0).toString());
}

void DeckCore::setHomeSort(const QString &sort) {
    if (!m_db.isOpen() || !m_storageError.isEmpty()) return;
    QSqlQuery query(m_db);
    query.prepare("INSERT INTO settings(key,value) VALUES('home_sort',?) "
                  "ON CONFLICT(key) DO UPDATE SET value=excluded.value");
    query.addBindValue(normalizeHomeSort(sort));
    query.exec();
}

void DeckCore::setDeckPinned(qint64 deckId, bool pinned) {
    if (!m_db.isOpen() || !m_storageError.isEmpty() || deckId <= 0) return;
    QSqlQuery query(m_db);
    query.prepare("UPDATE decks SET pinned=? WHERE id=?");
    query.addBindValue(pinned ? 1 : 0);
    query.addBindValue(deckId);
    query.exec();
}

bool DeckCore::deckDownloaded(qint64 deckId) const {
    if (!m_db.isOpen() || !m_storageError.isEmpty() || deckId <= 0) return false;
    QSqlQuery query(m_db);
    query.prepare("SELECT downloaded FROM decks WHERE id=?");
    query.addBindValue(deckId);
    if (!query.exec() || !query.next()) return false;
    return query.value(0).toInt() != 0;
}

void DeckCore::setDeckDownloaded(qint64 deckId, bool downloaded) {
    if (!m_db.isOpen() || !m_storageError.isEmpty() || deckId <= 0) return;
    if (deckDownloaded(deckId) == downloaded) return;
    QSqlQuery query(m_db);
    query.prepare("UPDATE decks SET downloaded=? WHERE id=?");
    query.addBindValue(downloaded ? 1 : 0);
    query.addBindValue(deckId);
    if (!query.exec()) return;
    emit deckDownloadChanged(deckId, downloaded);
}

QSet<qint64> DeckCore::downloadedWorkIds() const {
    QSet<qint64> ids;
    if (!m_db.isOpen() || !m_storageError.isEmpty()) return ids;
    QSqlQuery query(m_db);
    if (!query.exec("SELECT DISTINCT dw.work_id FROM deck_works dw JOIN decks d ON d.id=dw.deck_id "
                    "WHERE d.downloaded=1")) return ids;
    while (query.next()) ids.insert(query.value(0).toLongLong());
    return ids;
}

QVariantList DeckCore::works(qint64 id, bool includeR18, bool keptOnly) const {
    QVariantList result;
    if (!m_storageError.isEmpty()) return result;
    QSqlQuery query(m_db);
    query.prepare(deckSort(id) == "custom"
        ? "SELECT w.metadata,w.palette,dw.first_seen,w.kept FROM works w "
          "JOIN deck_works dw ON dw.work_id=w.id WHERE dw.deck_id=? "
          "ORDER BY dw.position ASC,w.id ASC"
        : "SELECT w.metadata,w.palette,dw.first_seen,w.kept FROM works w "
          "JOIN deck_works dw ON dw.work_id=w.id WHERE dw.deck_id=? "
          "ORDER BY w.bookmarks DESC,w.id DESC");
    query.addBindValue(id);
    if (!query.exec()) return result;
    while (query.next()) {
        auto work = QJsonDocument::fromJson(query.value(0).toByteArray()).object().toVariantMap();
        if (!includeR18 && work["r18"].toBool()) continue;
        const bool kept = query.value(3).toBool();
        if (keptOnly && !kept) continue;
        const QString palette = query.value(1).toString();
        work["palette"] = palette.isEmpty() ? QVariantList{}
                                            : QJsonDocument::fromJson(palette.toUtf8()).toVariant().toList();
        work["firstSeen"] = query.value(2).toString();
        work["kept"] = kept;
        result << work;
    }
    return result;
}

void DeckCore::setKept(qint64 workId, bool kept) {
    if (!m_db.isOpen() || workId <= 0) return;
    QSqlQuery query(m_db);
    query.prepare("UPDATE works SET kept=? WHERE id=?");
    query.addBindValue(kept ? 1 : 0);
    query.addBindValue(workId);
    if (query.exec()) emit keptChanged(workId, kept);
}

QSet<qint64> DeckCore::keptWorkIds() const {
    QSet<qint64> ids;
    if (!m_db.isOpen() || !m_storageError.isEmpty()) return ids;
    QSqlQuery query(m_db);
    if (!query.exec("SELECT id FROM works WHERE kept=1")) return ids;
    while (query.next()) ids.insert(query.value(0).toLongLong());
    return ids;
}

void DeckCore::savePalette(qint64 workId, QVariantList colours) {
    if (!m_storageError.isEmpty() || workId <= 0 || colours.isEmpty()) return;
    QSqlQuery query(m_db);
    query.prepare("UPDATE works SET palette=? WHERE id=? AND palette IS NULL");
    query.addBindValue(QString::fromUtf8(
        QJsonDocument::fromVariant(colours).toJson(QJsonDocument::Compact)));
    query.addBindValue(workId);
    if (!query.exec() || query.numRowsAffected() == 0) return;
    emit paletteUpdated(workId, colours);
}

int DeckCore::deckCount(qint64 deckId) const {
    QSqlQuery query(m_db);
    query.prepare("SELECT COUNT(*) FROM deck_works WHERE deck_id=?");
    query.addBindValue(deckId);
    if (!query.exec() || !query.next()) return 0;
    return query.value(0).toInt();
}

QString DeckCore::deckStatus(qint64 deckId) const {
    QSqlQuery query(m_db);
    query.prepare("SELECT status FROM decks WHERE id=?");
    query.addBindValue(deckId);
    if (!query.exec() || !query.next()) return {};
    return query.value(0).toString();
}

QString DeckCore::nextTimestamp() {
    // Strictly monotonic even when a view and a refresh land in the same
    // millisecond, so "new since last visit" is never ambiguous.
    const qint64 now = QDateTime::currentMSecsSinceEpoch();
    m_timestampClock = std::max(now, m_timestampClock + 1);
    return QDateTime::fromMSecsSinceEpoch(m_timestampClock, QTimeZone::UTC)
        .toString("yyyy-MM-dd HH:mm:ss.zzz");
}

void DeckCore::resetWindows(qint64 deckId) {
    QSqlQuery remove(m_db);
    remove.prepare("DELETE FROM crawl_windows WHERE deck_id=?");
    remove.addBindValue(deckId);
    QSqlQuery status(m_db);
    status.prepare("UPDATE decks SET status='indexing' WHERE id=?");
    status.addBindValue(deckId);
    QSqlQuery add(m_db);
    add.prepare("INSERT INTO crawl_windows(deck_id,start_date,end_date,next_offset,state,gap) "
                "VALUES(?,?,?,0,'pending',0)");
    add.addBindValue(deckId);
    add.addBindValue(QString::fromLatin1(kInitialStart));
    add.addBindValue(QDate::currentDate().toString(Qt::ISODate));
    if (!remove.exec() || !status.exec() || !add.exec()) {
        m_storageError = "Cannot reset crawl state in the local index.";
    }
}

void DeckCore::search(QString input, QByteArray accessToken, QString defaultSort) {
    if (!m_storageError.isEmpty()) { emit failed(m_storageError); return; }
    m_defaultSort = normalizeDeckSort(defaultSort);
    QStringList tags;
    for (auto tag : input.normalized(QString::NormalizationForm_C).split('+')) {
        tag = tag.trimmed();
        if (!tag.isEmpty() && !tags.contains(tag)) tags << tag;
    }
    tags.sort(Qt::CaseSensitive);
    if (tags.isEmpty()) { emit failed("Enter a tag to build a Deck."); return; }
    const auto canonical = tags.join(" + ");
    QSqlQuery recent(m_db);
    recent.prepare("INSERT INTO recent_searches(tags,searched_at) VALUES(?,?) "
                   "ON CONFLICT(tags) DO UPDATE SET searched_at=excluded.searched_at");
    recent.addBindValue(canonical);
    recent.addBindValue(QDateTime::currentMSecsSinceEpoch());
    recent.exec();
    QSqlQuery prune(m_db);
    prune.exec("DELETE FROM recent_searches WHERE tags NOT IN "
               "(SELECT tags FROM recent_searches ORDER BY searched_at DESC LIMIT 20)");
    const qint64 existing = findDeck(canonical);
    if (accessToken.isEmpty()) {
        if (existing) emit deckReady(existing);
        else emit failed("Log into Pixiv before searching. Your saved Decks are still available.");
        return;
    }
    if (m_crawling || m_refreshing) {
        auto queued = m_refreshQueue;
        if (m_refreshing && !queued.contains(m_refresh.deckId)) queued.prepend(m_refresh.deckId);
        pause();
        m_refreshQueue = queued;
    }
    m_refreshToken = accessToken;
    if (existing) {
        if (deckStatus(existing) == "indexing") {
            emit deckReady(existing);
            QSqlQuery tagsQuery(m_db);
            tagsQuery.prepare("UPDATE crawl_windows SET state='pending' WHERE deck_id=? AND state='active'");
            tagsQuery.addBindValue(existing);
            if (!tagsQuery.exec()) { emit failed("Cannot resume the crawl."); return; }
            beginResume(existing, canonical, accessToken);
        } else {
            m_refreshQueue.removeAll(existing);
            m_refreshQueue.prepend(existing);
            emit deckReady(existing);
            pumpRefresh();
        }
        return;
    }
    m_token = accessToken;
    m_canonical = canonical;
    m_activeDeck = 0;
    ++m_crawlGeneration;
    m_crawling = true;
    Window window;
    window.start = QDate::fromString(QString::fromLatin1(kInitialStart), Qt::ISODate);
    window.end = QDate::currentDate();
    requestPage(window);
}

int DeckCore::workCount(qint64 deckId) const { return deckCount(deckId); }

void DeckCore::resume(QByteArray accessToken, qint64 deckId) {
    if (!m_storageError.isEmpty() || m_crawling || m_refreshing || accessToken.isEmpty()) return;
    QSqlQuery deck(m_db);
    if (deckId > 0) {
        deck.prepare("SELECT id,tags FROM decks WHERE id=? AND status='indexing'");
        deck.addBindValue(deckId);
        if (!deck.exec()) return;
    } else {
        deck.prepare("SELECT id,tags FROM decks WHERE status='indexing' ORDER BY id DESC LIMIT 1");
        if (!deck.exec()) return;
    }
    if (!deck.next()) return;
    const qint64 id = deck.value(0).toLongLong();
    const QString canonical = deck.value(1).toString();
    deck.finish();
    QSqlQuery windows(m_db);
    windows.prepare("SELECT COUNT(*) FROM crawl_windows WHERE deck_id=?");
    windows.addBindValue(id);
    if (!windows.exec() || !windows.next()) { emit failed("Cannot read crawl state."); return; }
    const int windowCount = windows.value(0).toInt();
    windows.finish();
    if (windowCount == 0) {
        QSqlQuery add(m_db);
        add.prepare("INSERT INTO crawl_windows(deck_id,start_date,end_date,next_offset,state,gap) "
                    "VALUES(?,?,?,0,'pending',0)");
        add.addBindValue(id);
        add.addBindValue(QString::fromLatin1(kInitialStart));
        add.addBindValue(QDate::currentDate().toString(Qt::ISODate));
        if (!add.exec()) { emit failed("Cannot prepare a resumed crawl."); return; }
    }
    QSqlQuery active(m_db);
    active.prepare("UPDATE crawl_windows SET state='pending' WHERE deck_id=? AND state='active'");
    active.addBindValue(id);
    if (!active.exec()) { emit failed("Cannot resume the crawl."); return; }
    beginResume(id, canonical, accessToken);
}

void DeckCore::beginResume(qint64 deckId, const QString &canonical, const QByteArray &token) {
    m_activeDeck = deckId;
    m_canonical = canonical;
    m_token = token;
    m_crawling = true;
    emit deckProgress(deckId, deckCount(deckId), deckStatus(deckId));
    pump();
}

void DeckCore::pump() {
    if (!m_crawling) return;
    QSqlQuery query(m_db);
    query.prepare("SELECT id,start_date,end_date,next_offset,gap FROM crawl_windows "
                  "WHERE deck_id=? AND state='pending' ORDER BY start_date DESC,id LIMIT 1");
    query.addBindValue(m_activeDeck);
    if (!query.exec()) { failCrawl("Cannot read crawl state."); return; }
    if (!query.next()) { finishCrawl(); return; }
    Window window;
    window.id = query.value(0).toLongLong();
    window.start = QDate::fromString(query.value(1).toString(), Qt::ISODate);
    window.end = QDate::fromString(query.value(2).toString(), Qt::ISODate);
    window.nextOffset = query.value(3).toInt();
    window.gap = query.value(4).toBool();
    query.finish();
    if (!window.start.isValid() || !window.end.isValid() || window.start > window.end) {
        QSqlQuery skip(m_db);
        skip.prepare("UPDATE crawl_windows SET state='partial',gap=1 WHERE id=?");
        skip.addBindValue(window.id);
        skip.exec();
        QTimer::singleShot(0, this, [this, generation = m_crawlGeneration] { if (generation == m_crawlGeneration) pump(); });
        return;
    }
    QSqlQuery active(m_db);
    active.prepare("UPDATE crawl_windows SET state='active' WHERE id=?");
    active.addBindValue(window.id);
    active.exec();
    requestPage(window);
}

void DeckCore::requestPage(const Window &window) {
    QUrl url("https://app-api.pixiv.net/v1/search/illust");
    QUrlQuery query;
    query.addQueryItem("word", m_canonical.split(" + ").join(' '));
    query.addQueryItem("search_target", "exact_match_for_tags");
    query.addQueryItem("sort", "date_desc");
    query.addQueryItem("filter", "for_android");
    query.addQueryItem("start_date", window.start.toString(Qt::ISODate));
    query.addQueryItem("end_date", window.end.toString(Qt::ISODate));
    query.addQueryItem("offset", QString::number(window.nextOffset));
    url.setQuery(query);
    const QPointer<DeckCore> guard(this);
    const auto generation = m_crawlGeneration;
    m_transport.send({url, "GET", {}, {{"Authorization", "Bearer " + m_token}}},
        [guard, window, generation](Response response) {
            if (!guard || guard->m_crawlGeneration != generation) return;
            guard->handlePage(window, response);
        });
}

void DeckCore::handlePage(const Window &window, const Response &response) {
    const bool first = window.id == 0;
    if (response.status == 401 || response.status == 403) {
        failCrawl("Your Pixiv session needs a fresh login. Saved Decks are safe.");
        emit sessionRequired();
        return;
    }
    if (response.status == 429) {
        retryPage(window, "Pixiv is rate-limiting requests. Indexing paused; retrying automatically in a few minutes.");
        return;
    }
    if ((response.networkError && response.status == 200) || response.status == 0 || response.status >= 500) {
        retryPage(window, "Could not reach Pixiv. Indexing paused; retrying automatically. Saved Decks are safe.");
        return;
    }
    if (response.status != 200) {
        failCrawl("Pixiv could not serve this search. Indexing paused; saved Decks are safe.");
        return;
    }
    QJsonParseError parseError;
    const auto doc = QJsonDocument::fromJson(response.body, &parseError);
    if (parseError.error != QJsonParseError::NoError || !doc.isObject() || !doc.object()["illusts"].isArray()) {
        failCrawl("Pixiv returned an unreadable search page. Saved Decks are unchanged.");
        return;
    }
    const auto rows = doc.object()["illusts"].toArray();
    if (rows.isEmpty()) {
        if (first) {
            m_crawling = false;
            emit failed("No works found for these tags. No empty Deck was saved.");
            QTimer::singleShot(0, this, [this, generation = m_crawlGeneration] { if (generation == m_crawlGeneration) pumpBackground(); });
            return;
        }
        qint64 deckId = m_activeDeck;
        qint64 windowId = window.id;
        if (!savePage(window, {}, m_canonical, window.nextOffset, "done", false, false, &deckId, &windowId)) return;
        pump();
        return;
    }
    QVariantList works;
    if (!parseWorks(rows, &works)) {
        failCrawl("Pixiv returned an incomplete artwork record. Saved Decks are unchanged.");
        return;
    }

    bool gap = window.gap;
    bool hasNext = false;
    int nextOffset = -1;
    const QString nextUrl = doc.object()["next_url"].toString();
    if (!nextUrl.isEmpty()) {
        const QUrl next(nextUrl);
        const QUrlQuery nextQuery(next);
        bool ok = false;
        nextOffset = nextQuery.queryItemValue("offset").toInt(&ok);
        if (!ok || nextOffset <= window.nextOffset) {
            gap = true;
        } else {
            hasNext = true;
            if (nextOffset > window.nextOffset + rows.size()) gap = true;
        }
    }
    const bool split = hasNext && nextOffset >= kPageCap;
    const bool done = !hasNext;
    const int savedOffset = done ? window.nextOffset + rows.size() : nextOffset;
    const QString state = (done || split) ? "done" : "pending";
    qint64 deckId = m_activeDeck;
    qint64 windowId = window.id;
    if (!savePage(window, works, m_canonical, savedOffset, state, gap, first, &deckId, &windowId)) return;
    if (first) emit deckReady(deckId);
    emit deckProgress(deckId, deckCount(deckId), "indexing");
    if (split) {
        splitWindow(deckId, window);
        if (!m_storageError.isEmpty()) { failCrawl(m_storageError); return; }
        QTimer::singleShot(m_pacingMs, this, [this, generation = m_crawlGeneration] { if (generation == m_crawlGeneration) pump(); });
    } else if (done) {
        QTimer::singleShot(m_pacingMs, this, [this, generation = m_crawlGeneration] { if (generation == m_crawlGeneration) pump(); });
    } else {
        QTimer::singleShot(m_pacingMs, this, [this, generation = m_crawlGeneration] { if (generation == m_crawlGeneration) pump(); });
    }
}

bool DeckCore::savePage(const Window &window, const QVariantList &works, const QString &canonical,
                        int nextOffset, const QString &state, bool gap, bool createDeck,
                        qint64 *deckId, qint64 *windowId) {
    bool ok = m_db.transaction();
    auto exec = [&](const QString &sql, const QVariantList &args) {
        QSqlQuery q(m_db);
        q.prepare(sql);
        for (const auto &arg : args) q.addBindValue(arg);
        return q.exec();
    };
    qint64 id = *deckId;
    if (createDeck) {
        ok = ok && exec("INSERT INTO decks(tags,name,status,sort) VALUES(?,?,'indexing',?) "
                        "ON CONFLICT(tags) DO UPDATE SET status='indexing'",
                        {canonical, canonical, m_defaultSort});
        QSqlQuery find(m_db);
        find.prepare("SELECT id FROM decks WHERE tags=?");
        find.addBindValue(canonical);
        ok = ok && find.exec() && find.next();
        id = ok ? find.value(0).toLongLong() : 0;
        find.finish();
        *deckId = id;
    }
    for (const auto &value : works) {
        const auto work = value.toMap();
        ok = ok && exec("INSERT INTO works(id,bookmarks,metadata,created) VALUES(?,?,?,?) "
                        "ON CONFLICT(id) DO UPDATE SET bookmarks=excluded.bookmarks,"
                        "metadata=excluded.metadata,created=excluded.created",
                        {work["id"],work["bookmarks"],QJsonDocument::fromVariant(work).toJson(QJsonDocument::Compact),
                         work["created"]});
        ok = ok && exec("INSERT OR IGNORE INTO deck_works(deck_id,work_id,first_seen,position) "
                        "VALUES(?,?,?,(SELECT COALESCE(MAX(position),-1)+1 FROM deck_works WHERE deck_id=?))",
                        {id,work["id"],nextTimestamp(),id});
    }
    if (window.id == 0) {
        ok = ok && exec("INSERT INTO crawl_windows(deck_id,start_date,end_date,next_offset,state,gap) "
                        "VALUES(?,?,?,?,?,?)",
                        {id, window.start.toString(Qt::ISODate), window.end.toString(Qt::ISODate),
                         nextOffset, state, gap ? 1 : 0});
        if (ok) {
            QSqlQuery last(m_db);
            if (last.exec("SELECT last_insert_rowid()") && last.next()) *windowId = last.value(0).toLongLong();
        }
    } else {
        ok = ok && exec("UPDATE crawl_windows SET next_offset=?,state=?,gap=? WHERE id=?",
                        {nextOffset, state, gap ? 1 : 0, window.id});
        *windowId = window.id;
    }
    if (!ok || !m_db.commit()) {
        m_db.rollback();
        m_crawling = false;
        m_storageError = "Could not save the Deck. Check available disk space.";
        emit failed(m_storageError);
        return false;
    }
    m_activeDeck = id;
    return true;
}

void DeckCore::splitWindow(qint64 deckId, const Window &window) {
    if (window.start == window.end) {
        QSqlQuery partial(m_db);
        partial.prepare("UPDATE crawl_windows SET state='partial',gap=1 WHERE deck_id=? AND start_date=? AND end_date=?");
        partial.addBindValue(deckId);
        partial.addBindValue(window.start.toString(Qt::ISODate));
        partial.addBindValue(window.end.toString(Qt::ISODate));
        if (!partial.exec()) m_storageError = "Could not record an incomplete date window.";
        return;
    }
    const int days = window.start.daysTo(window.end);
    const QDate mid = window.start.addDays(days / 2);
    auto insertWindow = [&](const QDate &start, const QDate &end) {
        QSqlQuery add(m_db);
        add.prepare("INSERT INTO crawl_windows(deck_id,start_date,end_date,next_offset,state,gap) "
                    "VALUES(?,?,?,0,'pending',0)");
        add.addBindValue(deckId);
        add.addBindValue(start.toString(Qt::ISODate));
        add.addBindValue(end.toString(Qt::ISODate));
        return add.exec();
    };
    if (!insertWindow(window.start, mid) || !insertWindow(mid.addDays(1), window.end)) {
        m_storageError = "Could not split the date window.";
    }
}

void DeckCore::finishCrawl() {
    if (m_activeDeck == 0) { m_crawling = false; return; }
    QString status = "complete";
    QSqlQuery bad(m_db);
    bad.prepare("SELECT 1 FROM crawl_windows WHERE deck_id=? AND (state='partial' OR gap=1) LIMIT 1");
    bad.addBindValue(m_activeDeck);
    if (bad.exec() && bad.next()) status = "partial";
    bad.finish();
    QSqlQuery update(m_db);
    update.prepare("UPDATE decks SET status=? WHERE id=?");
    update.addBindValue(status);
    update.addBindValue(m_activeDeck);
    update.exec();
    const qint64 id = m_activeDeck;
    const int count = deckCount(id);
    emit deckProgress(id, count, status);
    emit deckFinished(id, status);
    m_crawling = false;
    m_activeDeck = 0;
    m_token.clear();
    QTimer::singleShot(0, this, [this, generation = m_crawlGeneration] { if (generation == m_crawlGeneration) pumpBackground(); });
}

void DeckCore::retryPage(const Window &window, const QString &message) {
    // Keep the same page and persisted offset until a successful response commits it.
    const auto generation = m_crawlGeneration;
    emit failed(message);
    QTimer::singleShot(m_backoffMs, this, [this, window, generation] {
        if (m_crawling && generation == m_crawlGeneration) requestPage(window);
    });
}

void DeckCore::pause() {
    ++m_crawlGeneration;
    ++m_suggestionGeneration;
    if (m_activeDeck != 0) {
        QSqlQuery pause(m_db);
        pause.prepare("UPDATE crawl_windows SET state='pending' WHERE deck_id=? AND state='active'");
        pause.addBindValue(m_activeDeck);
        pause.exec();
    }
    m_crawling = false;
    m_activeDeck = 0;
    m_token.clear();
    m_refreshToken.clear();
    m_refreshQueue.clear();
    m_refresh = Refresh{};
    m_canonical.clear();
    m_refreshing = false;
}

void DeckCore::failCrawl(const QString &message) {
    pause();
    emit failed(message);
}

void DeckCore::pumpBackground() {
    if (m_crawling || m_refreshing) return;
    resume(m_refreshToken);
    if (!m_crawling) pumpRefresh();
}

int DeckCore::newCount(qint64 deckId) const {
    if (!m_db.isOpen()) return 0;
    QSqlQuery query(m_db);
    query.prepare("SELECT COUNT(*) FROM deck_works dw JOIN decks d ON d.id=dw.deck_id "
                  "WHERE d.id=? AND d.last_viewed_at IS NOT NULL AND dw.first_seen > d.last_viewed_at");
    query.addBindValue(deckId);
    if (!query.exec() || !query.next()) return 0;
    return query.value(0).toInt();
}

QString DeckCore::lastViewedAt(qint64 deckId) const {
    if (!m_db.isOpen()) return {};
    QSqlQuery query(m_db);
    query.prepare("SELECT last_viewed_at FROM decks WHERE id=?");
    query.addBindValue(deckId);
    if (!query.exec() || !query.next()) return {};
    return query.value(0).toString();
}

void DeckCore::markDeckViewed(qint64 deckId) {
    if (!m_db.isOpen() || deckId <= 0) return;
    QSqlQuery query(m_db);
    query.prepare("UPDATE decks SET last_viewed_at=? WHERE id=?");
    query.addBindValue(nextTimestamp());
    query.addBindValue(deckId);
    query.exec();
}

QString DeckCore::deckSort(qint64 deckId) const {
    QSqlQuery query(m_db);
    query.prepare("SELECT sort FROM decks WHERE id=?");
    query.addBindValue(deckId);
    if (!query.exec() || !query.next()) return "popular";
    return query.value(0).toString();
}

void DeckCore::moveWork(qint64 deckId, qint64 workId, qint64 anchorWorkId) {
    if (m_storageError.isEmpty() == false || deckId <= 0 || workId <= 0) return;
    if (!m_db.transaction()) { m_storageError = "Could not reorder the Deck."; return; }
    const bool custom = deckSort(deckId) == "custom";
    QSqlQuery order(m_db);
    order.prepare(custom
        ? "SELECT work_id FROM deck_works WHERE deck_id=? ORDER BY position ASC,work_id ASC"
        : "SELECT dw.work_id FROM deck_works dw JOIN works w ON w.id=dw.work_id "
          "WHERE dw.deck_id=? ORDER BY w.bookmarks DESC,w.id DESC");
    order.addBindValue(deckId);
    QList<qint64> ids;
    if (order.exec()) while (order.next()) ids << order.value(0).toLongLong();
    order.finish();
    if (!ids.contains(workId)) { m_db.rollback(); return; }
    ids.removeAll(workId);
    const int anchor = anchorWorkId == 0 ? -1 : ids.indexOf(anchorWorkId);
    const int target = anchor < 0 ? ids.size() : anchor;
    ids.insert(target, workId);
    bool ok = true;
    for (int i = 0; i < ids.size() && ok; ++i) {
        QSqlQuery update(m_db);
        update.prepare("UPDATE deck_works SET position=? WHERE deck_id=? AND work_id=?");
        update.addBindValue(i);
        update.addBindValue(deckId);
        update.addBindValue(ids.at(i));
        ok = update.exec();
    }
    QSqlQuery sort(m_db);
    sort.prepare("UPDATE decks SET sort='custom' WHERE id=?");
    sort.addBindValue(deckId);
    ok = ok && sort.exec() && m_db.commit();
    if (!ok) { m_db.rollback(); m_storageError = "Could not reorder the Deck."; }
}

void DeckCore::refresh(qint64 deckId, QByteArray accessToken) {
    if (!m_storageError.isEmpty() || deckId <= 0 || accessToken.isEmpty()) return;
    if (m_refreshQueue.contains(deckId) || (m_refreshing && m_refresh.deckId == deckId)) return;
    m_refreshToken = accessToken;
    m_refreshQueue << deckId;
    pumpRefresh();
}

void DeckCore::refreshAll(QByteArray accessToken) {
    if (!m_storageError.isEmpty() || accessToken.isEmpty()) return;
    m_refreshToken = accessToken;
    QSqlQuery query(m_db);
    if (!query.exec("SELECT id FROM decks WHERE status!='indexing' ORDER BY id DESC")) return;
    QList<qint64> ids;
    while (query.next()) ids << query.value(0).toLongLong();
    query.finish();
    for (const qint64 id : ids) {
        if (!m_refreshQueue.contains(id) && !(m_refreshing && m_refresh.deckId == id)) m_refreshQueue << id;
    }
    pumpRefresh();
}

void DeckCore::pumpRefresh() {
    if (m_crawling || m_refreshing || m_refreshQueue.isEmpty()) return;
    const qint64 deckId = m_refreshQueue.takeFirst();
    QSqlQuery deck(m_db);
    deck.prepare("SELECT tags FROM decks WHERE id=?");
    deck.addBindValue(deckId);
    if (!deck.exec() || !deck.next()) {
        QTimer::singleShot(0, this, [this, generation = m_crawlGeneration] { if (generation == m_crawlGeneration) pumpBackground(); });
        return;
    }
    QString canonical = deck.value(0).toString();
    deck.finish();
    QSqlQuery newest(m_db);
    newest.prepare("SELECT MAX(w.created) FROM works w JOIN deck_works dw ON dw.work_id=w.id "
                   "WHERE dw.deck_id=?");
    newest.addBindValue(deckId);
    const QDate start = newest.exec() && newest.next()
        ? QDate::fromString(newest.value(0).toString().left(10), Qt::ISODate) : QDate();
    newest.finish();
    if (!start.isValid()) {
        QTimer::singleShot(0, this, [this, generation = m_crawlGeneration] { if (generation == m_crawlGeneration) pumpBackground(); });
        return;
    }
    QSqlQuery knownQuery(m_db);
    knownQuery.prepare("SELECT work_id FROM deck_works WHERE deck_id=?");
    knownQuery.addBindValue(deckId);
    QSet<qint64> known;
    if (knownQuery.exec()) while (knownQuery.next()) known.insert(knownQuery.value(0).toLongLong());
    knownQuery.finish();

    m_refresh = Refresh{};
    m_refresh.deckId = deckId;
    m_refresh.canonical = canonical;
    m_refresh.start = start;
    m_refresh.known = known;
    m_refreshing = true;
    requestRefreshPage();
}

void DeckCore::requestRefreshPage() {
    QUrl url("https://app-api.pixiv.net/v1/search/illust");
    QUrlQuery query;
    query.addQueryItem("word", m_refresh.canonical.split(" + ").join(' '));
    query.addQueryItem("search_target", "exact_match_for_tags");
    query.addQueryItem("sort", "date_desc");
    query.addQueryItem("filter", "for_android");
    query.addQueryItem("start_date", m_refresh.start.toString(Qt::ISODate));
    query.addQueryItem("end_date", QDate::currentDate().toString(Qt::ISODate));
    query.addQueryItem("offset", QString::number(m_refresh.nextOffset));
    url.setQuery(query);
    const QPointer<DeckCore> guard(this);
    const auto generation = m_crawlGeneration;
    m_transport.send({url, "GET", {}, {{"Authorization", "Bearer " + m_refreshToken}}},
        [guard, generation](Response response) {
            if (!guard || guard->m_crawlGeneration != generation) return;
            guard->handleRefreshPage(response);
        });
}

void DeckCore::handleRefreshPage(const Response &response) {
    if (!m_refreshing) return;
    if (response.status == 401 || response.status == 403) {
        pause();
        emit failed("Your Pixiv session needs a fresh login. Saved Decks are safe.");
        emit sessionRequired();
        return;
    }
    if (response.status == 429 || response.status == 0 || response.status >= 500 ||
        (response.networkError && response.status == 200)) {
        emit failed("Could not refresh this Deck. Retrying automatically; saved Decks are safe.");
        QTimer::singleShot(m_backoffMs, this, [this, generation = m_crawlGeneration] {
            if (generation == m_crawlGeneration && m_refreshing) requestRefreshPage();
        });
        return;
    }
    if (response.status != 200) { finishRefresh(); return; }
    const auto doc = QJsonDocument::fromJson(response.body);
    if (!doc.isObject() || !doc.object()["illusts"].isArray()) { finishRefresh(); return; }
    const auto rows = doc.object()["illusts"].toArray();
    if (rows.isEmpty()) { finishRefresh(); return; }
    QVariantList works;
    if (!parseWorks(rows, &works)) { finishRefresh(); return; }

    int fresh = 0;
    bool ok = m_db.transaction();
    for (const auto &value : works) {
        const auto work = value.toMap();
        const qint64 id = work["id"].toLongLong();
        ok = ok && [&] {
            QSqlQuery insert(m_db);
            insert.prepare("INSERT INTO works(id,bookmarks,metadata,created) VALUES(?,?,?,?) "
                           "ON CONFLICT(id) DO UPDATE SET bookmarks=excluded.bookmarks,"
                           "metadata=excluded.metadata,created=excluded.created");
            insert.addBindValue(id);
            insert.addBindValue(work["bookmarks"]);
            insert.addBindValue(QJsonDocument::fromVariant(work).toJson(QJsonDocument::Compact));
            insert.addBindValue(work["created"]);
            if (!insert.exec()) return false;
            QSqlQuery link(m_db);
            link.prepare("INSERT OR IGNORE INTO deck_works(deck_id,work_id,first_seen,position) "
                         "VALUES(?,?,?,(SELECT COALESCE(MAX(position),-1)+1 FROM deck_works WHERE deck_id=?))");
            link.addBindValue(m_refresh.deckId);
            link.addBindValue(id);
            link.addBindValue(nextTimestamp());
            link.addBindValue(m_refresh.deckId);
            return link.exec();
        }();
        if (!ok) break;
        if (!m_refresh.known.contains(id)) {
            m_refresh.known.insert(id);
            ++fresh;
            ++m_refresh.inserted;
        }
    }
    if (!ok || !m_db.commit()) {
        m_db.rollback();
        m_storageError = "Could not save new works. Check available disk space.";
        finishRefresh();
        return;
    }

    int nextOffset = -1;
    const QString nextUrl = doc.object()["next_url"].toString();
    if (!nextUrl.isEmpty()) {
        const QUrl next(nextUrl);
        const QUrlQuery nextQuery(next);
        bool valid = false;
        nextOffset = nextQuery.queryItemValue("offset").toInt(&valid);
        if (!valid) nextOffset = -1;
    }
    const bool more = fresh > 0 && nextOffset > m_refresh.nextOffset &&
                      m_refresh.pages + 1 < kRefreshPageLimit;
    if (!more) { finishRefresh(); return; }
    m_refresh.nextOffset = nextOffset;
    ++m_refresh.pages;
    QTimer::singleShot(m_pacingMs, this, [this, generation = m_crawlGeneration] {
        if (generation == m_crawlGeneration && m_refreshing) requestRefreshPage();
    });
}

void DeckCore::finishRefresh() {
    if (!m_refreshing) return;
    const qint64 deckId = m_refresh.deckId;
    const int inserted = m_refresh.inserted;
    m_refreshing = false;
    m_refresh = Refresh{};
    emit deckRefreshed(deckId, inserted);
    QTimer::singleShot(0, this, [this, generation = m_crawlGeneration] { if (generation == m_crawlGeneration) pumpBackground(); });
}
} // namespace dekki
