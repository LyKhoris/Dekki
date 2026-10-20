#include "deckcore.h"
#include <QJsonArray>
#include <QDateTime>
#include <QJsonDocument>
#include <QJsonObject>
#include <QPointer>
#include <QSqlQuery>
#include <QTimer>
#include <QUrlQuery>
#include <algorithm>

namespace dekki {
QStringList DeckCore::recentSearches() const {
    QStringList rows;
    QSqlQuery query(m_db);
    if (query.exec("SELECT tags FROM recent_searches ORDER BY searched_at DESC,tags LIMIT 20"))
        while (query.next()) rows << query.value(0).toString();
    return rows;
}

void DeckCore::suggestTags(QString query, QByteArray token) {
    const auto generation = ++m_suggestionGeneration;
    query = query.trimmed();
    if (query.isEmpty() || token.isEmpty() || QDateTime::currentMSecsSinceEpoch() < m_suggestionRetryAfter) { emit tagsSuggested(query, {}); return; }
    QUrl url("https://app-api.pixiv.net/v2/search/autocomplete");
    QUrlQuery params;
    params.addQueryItem("word", query);
    params.addQueryItem("merge_plain_keyword_results", "true");
    url.setQuery(params);
    Request request;
    request.url = url;
    request.headers = {{"Authorization", "Bearer " + token}};
    QPointer<DeckCore> guard(this);
    m_transport.send(request, [guard, query, generation](Response response) {
        if (!guard) return;
        if (response.status == 429)
            guard->m_suggestionRetryAfter = QDateTime::currentMSecsSinceEpoch() + guard->m_backoffMs;
        if (generation != guard->m_suggestionGeneration) return;
        QVariantList rows;
        if (!response.networkError && response.status == 200) {
            const auto tags = QJsonDocument::fromJson(response.body).object()["tags"].toArray();
            QStringList seen;
            for (const auto &value : tags) {
                const auto tag = value.toObject();
                const auto name = tag["name"].toString().trimmed();
                if (name.isEmpty() || seen.contains(name)) continue;
                seen << name;
                rows << QVariantMap{{"tag", name}, {"translation", tag["translated_name"].toString()}, {"count", -1}};
                if (rows.size() == 5) break;
            }
        }
        emit guard->tagsSuggested(query, rows);
        QTimer::singleShot(guard->m_pacingMs, guard, [guard, query, rows, generation] {
            if (guard) guard->requestTagCounts(query, rows, 0, generation);
        });
    });
}

void DeckCore::requestTagCounts(QString query, QVariantList rows, int index, quint64 generation) {
    if (index >= rows.size() || generation != m_suggestionGeneration) return;
    const auto tag = rows[index].toMap()["tag"].toString();
    QUrl url("https://www.pixiv.net/ajax/search/artworks/" + QString::fromLatin1(QUrl::toPercentEncoding(tag)));
    QUrlQuery params;
    params.addQueryItem("word", tag);
    params.addQueryItem("s_mode", "s_tag_full");
    params.addQueryItem("type", "all");
    params.addQueryItem("mode", "all");
    url.setQuery(params);
    Request request;
    request.url = url;
    request.headers = {{"Referer", "https://www.pixiv.net/"}};
    QPointer<DeckCore> guard(this);
    m_transport.send(request, [guard, query, rows, index, generation](Response response) mutable {
        if (!guard) return;
        if (response.status == 429)
            guard->m_suggestionRetryAfter = QDateTime::currentMSecsSinceEpoch() + guard->m_backoffMs;
        if (generation != guard->m_suggestionGeneration) return;
        const auto total = QJsonDocument::fromJson(response.body).object()["body"].toObject()
            ["illustManga"].toObject()["total"];
        if (!response.networkError && response.status == 200 && total.isDouble() && total.toDouble() >= 0) {
            auto row = rows[index].toMap();
            row["count"] = total.toInteger();
            rows[index] = row;
            auto sorted = rows;
            std::stable_sort(sorted.begin(), sorted.end(), [](const QVariant &a, const QVariant &b) {
                return a.toMap()["count"].toLongLong() > b.toMap()["count"].toLongLong();
            });
            emit guard->tagsSuggested(query, sorted);
        }
        // Counts are tag-wide listing totals, never per-work enrichment.
        if (response.status == 429) return;
        QTimer::singleShot(guard->m_pacingMs, guard, [guard, query, rows, index, generation] {
            if (guard) guard->requestTagCounts(query, rows, index + 1, generation);
        });
    });
}
} // namespace dekki
