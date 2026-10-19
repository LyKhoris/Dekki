#include "deckcore.h"
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QPointer>
#include <QSqlQuery>
#include <QUuid>
#include <QUrlQuery>
#include <algorithm>

namespace dekki {
DeckCore::DeckCore(QString path, Transport &transport, QObject *parent)
    : QObject(parent), m_transport(transport), m_connection(QUuid::createUuid().toString()) {
    QDir().mkpath(QFileInfo(path).absolutePath());
    m_db = QSqlDatabase::addDatabase("QSQLITE", m_connection);
    m_db.setDatabaseName(path);
    if (!m_db.open()) { m_storageError = "Cannot open the local index. Check the data directory permissions."; return; }
    QFile::setPermissions(path, QFileDevice::ReadOwner | QFileDevice::WriteOwner);
    const QStringList schema = {
        "PRAGMA foreign_keys = ON", "PRAGMA journal_mode = WAL", "PRAGMA busy_timeout = 3000",
        "CREATE TABLE IF NOT EXISTS decks (id INTEGER PRIMARY KEY, tags TEXT NOT NULL UNIQUE, name TEXT NOT NULL)",
        "CREATE TABLE IF NOT EXISTS works (id INTEGER PRIMARY KEY, bookmarks INTEGER NOT NULL, metadata TEXT NOT NULL)",
        "CREATE TABLE IF NOT EXISTS deck_works (deck_id INTEGER REFERENCES decks(id) ON DELETE CASCADE, "
        "work_id INTEGER REFERENCES works(id), first_seen TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, "
        "PRIMARY KEY(deck_id, work_id))"
    };
    for (const auto &sql : schema) {
        QSqlQuery query(m_db);
        if (!query.exec(sql)) { m_storageError = "Cannot initialize the local index."; return; }
    }
}
DeckCore::~DeckCore() {
    m_db.close();
    m_db = QSqlDatabase();
    QSqlDatabase::removeDatabase(m_connection);
}
QVariantList DeckCore::decks() const {
    QVariantList result;
    if (!m_storageError.isEmpty()) return result;
    QSqlQuery query(m_db);
    query.exec("SELECT d.id,d.name,COUNT(dw.work_id) FROM decks d LEFT JOIN deck_works dw ON dw.deck_id=d.id "
               "GROUP BY d.id ORDER BY d.id DESC");
    while (query.next()) result << QVariantMap{{"id",query.value(0)}, {"name",query.value(1)}, {"count",query.value(2)}};
    return result;
}
QVariantList DeckCore::works(qint64 id) const {
    QVariantList result;
    if (!m_storageError.isEmpty()) return result;
    QSqlQuery query(m_db);
    query.prepare("SELECT w.metadata FROM works w JOIN deck_works dw ON dw.work_id=w.id "
                  "WHERE dw.deck_id=? ORDER BY w.bookmarks DESC,w.id DESC");
    query.addBindValue(id);
    if (!query.exec()) return result;
    while (query.next()) result << QJsonDocument::fromJson(query.value(0).toByteArray()).object().toVariantMap();
    return result;
}
void DeckCore::search(QString input, QByteArray accessToken) {
    if (!m_storageError.isEmpty()) { emit failed(m_storageError); return; }
    if (m_searching) { emit failed("A search is already running. Wait for it to finish."); return; }
    QStringList tags;
    for (auto tag : input.normalized(QString::NormalizationForm_C).split('+')) {
        tag = tag.trimmed();
        if (!tag.isEmpty() && !tags.contains(tag)) tags << tag;
    }
    tags.sort(Qt::CaseSensitive);
    if (tags.isEmpty()) { emit failed("Enter a tag to build a Deck."); return; }
    if (accessToken.isEmpty()) { emit failed("Log into Pixiv before searching. Your saved Decks are still available."); return; }
    const auto canonical = tags.join(" + ");
    QUrl url("https://app-api.pixiv.net/v1/search/illust");
    QUrlQuery query;
    query.addQueryItem("word", tags.join(' '));
    query.addQueryItem("search_target", "exact_match_for_tags");
    query.addQueryItem("sort", "date_desc");
    query.addQueryItem("filter", "for_ios");
    url.setQuery(query);
    m_searching = true;
    const QPointer<DeckCore> guard(this);
    m_transport.send({url, "GET", {}, {{"Authorization", "Bearer " + accessToken}}}, [guard, canonical](Response response) {
        if (!guard) return;
        auto &self = *guard;
        self.m_searching = false;
        if (response.status == 401 || response.status == 403) { emit self.failed("Your Pixiv session needs a fresh login. Saved Decks are safe."); return; }
        if (response.status == 429) { emit self.failed("Pixiv is rate-limiting requests. Wait a few minutes before trying again."); return; }
        if (response.networkError || response.status != 200) { emit self.failed("Could not reach Pixiv. Check your connection and try again."); return; }
        QJsonParseError parseError;
        const auto doc = QJsonDocument::fromJson(response.body, &parseError);
        if (parseError.error != QJsonParseError::NoError || !doc.isObject() || !doc.object()["illusts"].isArray()) {
            emit self.failed("Pixiv returned an unreadable search page. Your saved Decks are unchanged."); return;
        }
        const auto rows = doc.object()["illusts"].toArray();
        if (rows.isEmpty()) { emit self.failed("No works found for these tags. No empty Deck was saved."); return; }
        QVariantList works;
        for (const auto &value : rows) {
            const auto row = value.toObject();
            const auto images = row["image_urls"].toObject();
            if (row["id"].toInteger() <= 0 || !row["total_bookmarks"].isDouble() ||
                row["width"].toInt() <= 0 || row["height"].toInt() <= 0 || !images["medium"].isString()) {
                emit self.failed("Pixiv returned an incomplete artwork record. Your saved Decks are unchanged."); return;
            }
            works << QVariantMap{{"id", row["id"].toInteger()}, {"title",row["title"].toString()},
                {"artist",row["user"].toObject()["name"].toString()}, {"bookmarks",row["total_bookmarks"].toInteger()},
                {"width",row["width"].toInt()}, {"height",row["height"].toInt()},
                {"pages",row["page_count"].toInt(1)}, {"thumbnail",images["medium"].toString()}};
        }
        bool ok = self.m_db.transaction();
        auto exec = [&](const QString &sql, const QVariantList &args) {
            QSqlQuery q(self.m_db); q.prepare(sql);
            for (const auto &arg : args) q.addBindValue(arg);
            return q.exec();
        };
        ok = ok && exec("INSERT INTO decks(tags,name) VALUES(?,?) ON CONFLICT(tags) DO NOTHING", {canonical,canonical});
        QSqlQuery find(self.m_db);
        find.prepare("SELECT id FROM decks WHERE tags=?"); find.addBindValue(canonical);
        ok = ok && find.exec() && find.next();
        const qint64 id = ok ? find.value(0).toLongLong() : 0;
        find.finish();
        for (const auto &value : works) {
            const auto work = value.toMap();
            ok = ok && exec("INSERT INTO works(id,bookmarks,metadata) VALUES(?,?,?) "
                            "ON CONFLICT(id) DO UPDATE SET bookmarks=excluded.bookmarks,metadata=excluded.metadata",
                            {work["id"],work["bookmarks"],QJsonDocument::fromVariant(work).toJson(QJsonDocument::Compact)});
            ok = ok && exec("INSERT OR IGNORE INTO deck_works(deck_id,work_id) VALUES(?,?)", {id,work["id"]});
        }
        if (!ok || !self.m_db.commit()) {
            self.m_db.rollback(); emit self.failed("Could not save the Deck. Check available disk space."); return;
        }
        emit self.deckReady(id);
    });
}
}
