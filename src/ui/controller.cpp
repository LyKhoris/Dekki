#include "controller.h"
#include "core/imagecache.h"
#include <QDateTime>
#include <algorithm>
#include "core/palette.h"
#include <QClipboard>
#include <QFile>
#include <QFileInfo>
#include <QGuiApplication>
#include <QPointer>
#include <QSaveFile>
#include <QStandardPaths>

namespace dekki {
Controller::Controller(DeckCore &core, Session &session, ImageCache *images, QObject *parent)
    : QObject(parent), m_core(core), m_session(session), m_images(images) {
    if (m_images) m_images->setCapacityBytes(qint64(m_settings.cacheGiB()) * 1024 * 1024 * 1024);
    connect(&m_settings, &Settings::changed, this, [this] {
        if (m_images) m_images->setCapacityBytes(qint64(m_settings.cacheGiB()) * 1024 * 1024 * 1024);
        sortArtworks(); emit changed();
    });
    m_suggestTimer.setSingleShot(true);
    m_suggestTimer.setInterval(350);
    connect(&m_suggestTimer, &QTimer::timeout, this, [this] {
        m_core.suggestTags(m_tagQuery, m_session.accessToken());
    });
    connect(&core, &DeckCore::tagsSuggested, this, [this](QString query, QVariantList rows) {
        if (query != m_tagQuery) return;
        m_remoteTags = rows;
        updateSuggestions();
    });
    // Qt has no portable reduced-motion QML API yet; honour an explicit
    // environment override and let the shell also degrade on weak hardware.
    const QString motion = qEnvironmentVariable("DEKKI_MOTION").trimmed().toLower();
    const QString reduced = qEnvironmentVariable("DEKKI_REDUCED_MOTION").trimmed().toLower();
    m_reducedMotion = motion == "off" || motion == "instant" ||
                      reduced == "1" || reduced == "true" || reduced == "yes" || reduced == "on";
    m_message = core.storageError();
    m_homeSort = core.homeSort();
    reloadLibrary();
    if (m_images) {
        // Kept art is exempt from LRU eviction. Seed the cache from the index at
        // startup and refresh protection whenever Keep changes.
        m_images->setProtectedWorkIds(m_core.keptWorkIds());
        connect(&core, &DeckCore::keptChanged, this, [this](qint64, bool) {
            if (m_images) m_images->setProtectedWorkIds(m_core.keptWorkIds());
        });
    }
    connect(&core, &DeckCore::deckReady, this, [this](qint64 id) {
        m_busy = false; m_message.clear(); reloadLibrary(); openDeck(id);
    });
    connect(&core, &DeckCore::deckProgress, this, [this](qint64 id, int indexed, QString status) {
        m_busy = false; m_message.clear(); reloadLibrary();
        if (id == m_deckId) {
            m_artworks = m_core.works(id, m_showR18, m_showKept);
            annotateNew(m_artworks);
            sortArtworks();
            indexWorks(m_artworks);
            m_indexedCount = indexed;
            m_deckStatus = status;
        }
        emit changed();
    });
    connect(&core, &DeckCore::deckFinished, this, [this](qint64 id, QString status) {
        m_busy = false; reloadLibrary();
        if (id == m_deckId) {
            m_artworks = m_core.works(id, m_showR18, m_showKept);
            annotateNew(m_artworks);
            sortArtworks();
            indexWorks(m_artworks);
            m_indexedCount = m_artworks.size();
            m_deckStatus = status;
        }
        emit changed();
    });
    connect(&core, &DeckCore::deckRefreshed, this, [this](qint64 id, int) {
        reloadLibrary();
        if (id == m_deckId) {
            m_artworks = m_core.works(id, m_showR18, m_showKept);
            annotateNew(m_artworks);
            sortArtworks();
            indexWorks(m_artworks);
        }
        emit changed();
    });
    connect(&core, &DeckCore::paletteUpdated, this, [this](qint64 workId, QVariantList colours) {
        bool updated = false;
        for (auto &value : m_artworks) {
            auto work = value.toMap();
            if (work["id"].toLongLong() == workId) {
                work["palette"] = colours;
                value = work;
                updated = true;
                break;
            }
        }
        for (auto &value : m_library) {
            auto deck = value.toMap();
            if (deck["coverId"].toLongLong() == workId) {
                deck["palette"] = colours;
                value = deck;
                updated = true;
            }
        }
        if (updated) emit changed();
    });
    connect(&core, &DeckCore::failed, this, [this](QString message) {
        m_busy = false; m_message = message; emit changed();
    });
    connect(&core, &DeckCore::sessionRequired, &session, &Session::requireLogin);
    connect(&session, &Session::changed, this, [this] {
        if (!m_session.signedIn()) {
            m_caughtUp = false;
            m_core.pause();
            m_busy = false;
            m_suggestTimer.stop();
            m_remoteTags.clear();
            updateSuggestions();
            emit changed();
            return;
        }
        if (m_session.busy() || m_busy) return;
        m_core.resume(m_session.accessToken());
        if (!m_caughtUp) {
            m_caughtUp = true;
            m_core.refreshAll(m_session.accessToken());
        }
    });
}
void Controller::sortArtworks() {
    if (m_deckSort == "custom") return;
    const auto sort = m_settings.defaultSort();
    std::stable_sort(m_artworks.begin(), m_artworks.end(), [sort](const QVariant &a, const QVariant &b) {
        const auto left = a.toMap(), right = b.toMap();
        if (sort == "newest" || sort == "oldest") {
            const auto ld = QDateTime::fromString(left["createdAt"].toString(), Qt::ISODate);
            const auto rd = QDateTime::fromString(right["createdAt"].toString(), Qt::ISODate);
            if (ld != rd) return sort == "oldest" ? ld < rd : ld > rd;
        } else {
            const auto key = sort == "views" ? "views" : "bookmarks";
            if (left[key].toLongLong() != right[key].toLongLong())
                return left[key].toLongLong() > right[key].toLongLong();
        }
        return left["id"].toLongLong() > right["id"].toLongLong();
    });
}
void Controller::reloadLibrary() {
    m_library.clear();
    for (const auto &value : m_core.decks()) {
        auto deck = value.toMap();
        const auto works = m_core.works(deck["id"].toLongLong());
        if (!works.isEmpty()) {
            const auto cover = works.first().toMap();
            deck["coverId"] = cover["id"];
            deck["palette"] = cover["palette"];
        }
        indexWorks(works);
        m_library << deck;
    }
}
void Controller::indexWorks(const QVariantList &works) {
    QWriteLocker lock(&m_sourceLock);
    for (const auto &value : works) {
        const auto work = value.toMap();
        Sources &sources = m_sources[work["id"].toLongLong()];
        sources.thumbnail = work["thumbnail"].toString();
        sources.full = work["full"].toString();
        sources.avatar = work["avatar"].toString();
    }
}
void Controller::annotateNew(QVariantList &works) {
    int count = 0;
    for (auto &value : works) {
        auto work = value.toMap();
        const bool isNew = !m_newSince.isEmpty() && work["firstSeen"].toString() > m_newSince;
        work["isNew"] = isNew;
        if (isNew) ++count;
        value = work;
    }
    m_newCount = count;
}
QVariantList Controller::blendPalettes(QVariantList palettes) const {
    return dekki::blendPalettes(palettes);
}
QUrl Controller::artworkSource(qint64 workId, const QString &kind, int page) const {
    QReadLocker lock(&m_sourceLock);
    const auto it = m_sources.constFind(workId);
    if (it == m_sources.constEnd()) return {};
    if (kind == "full") {
        const QString base = it->full.isEmpty() ? it->thumbnail : it->full;
        return QUrl(dekki::pageImageUrl(base, page));
    }
    if (kind == "avatar") return QUrl(it->avatar);
    return QUrl(dekki::pageImageUrl(it->thumbnail, page));
}
qint64 Controller::cacheCapacityBytes() const {
    return m_images ? m_images->capacityBytes() : 0;
}
qint64 Controller::cacheUsedBytes() const {
    return m_images ? m_images->usedBytes() : 0;
}
void Controller::setCacheCapacityBytes(qint64 bytes) {
    if (!m_images) return;
    m_images->setCapacityBytes(bytes);
    emit changed();
}
void Controller::setHomeSort(const QString &sort) {
    if (m_homeSort == sort) return;
    m_core.setHomeSort(sort);
    m_homeSort = m_core.homeSort();
    reloadLibrary();
    emit changed();
}
void Controller::setDeckPinned(qint64 id, bool pinned) {
    if (id <= 0) return;
    m_core.setDeckPinned(id, pinned);
    reloadLibrary();
    emit changed();
}
void Controller::search(QString tags) {
    if (m_busy || m_session.busy()) return;
    m_busy = true; m_message.clear(); emit changed();
    m_core.search(tags, m_session.accessToken());
}
void Controller::openDeck(qint64 id) {
    for (const auto &value : m_library) {
        const auto deck = value.toMap();
        if (deck["id"].toLongLong() == id) {
            m_deckId = id; m_deckName = deck["name"].toString();
            m_deckStatus = deck["status"].toString();
            m_deckSort = m_core.deckSort(id);
            m_showR18 = false;
            m_showKept = false;
            m_newSince = m_core.lastViewedAt(id);
            m_artworks = m_core.works(id, m_showR18, m_showKept);
            annotateNew(m_artworks);
            m_core.markDeckViewed(id);
            sortArtworks();
            indexWorks(m_artworks);
            m_indexedCount = m_artworks.size();
            if (m_session.signedIn() && deck["status"].toString() != "indexing")
                m_core.refresh(id, m_session.accessToken());
            emit changed(); return;
        }
    }
}
void Controller::moveWork(qint64 workId, qint64 anchorWorkId) {
    if (m_deckId == 0 || workId == anchorWorkId) return;
    m_core.moveWork(m_deckId, workId, anchorWorkId);
    m_artworks = m_core.works(m_deckId, m_showR18, m_showKept);
    annotateNew(m_artworks);
    indexWorks(m_artworks);
    m_deckSort = m_core.deckSort(m_deckId);
    emit changed();
}
void Controller::setShowR18(bool show) {
    if (m_showR18 == show) return;
    m_showR18 = show;
    if (m_deckId != 0) {
        m_artworks = m_core.works(m_deckId, m_showR18, m_showKept);
        annotateNew(m_artworks);
        sortArtworks();
        indexWorks(m_artworks);
    }
    emit changed();
}
void Controller::home() {
    m_deckId = 0; m_artworks.clear(); m_deckName.clear();
    m_deckStatus.clear(); m_indexedCount = 0; m_newCount = 0; m_deckSort = "popular"; emit changed();
}
void Controller::suggest(QString text) {
    m_searchText = text;
    m_tagQuery = text.section('+', -1).trimmed();
    m_remoteTags.clear();
    m_core.suggestTags({}, {}); // Invalidate responses to the previous edit immediately.
    updateSuggestions();
    m_suggestTimer.start();
}
void Controller::updateSuggestions() {
    m_suggestions.clear();
    for (const auto &value : m_library) {
        const auto deck = value.toMap();
        if (!m_searchText.trimmed().isEmpty() &&
            !deck["name"].toString().contains(m_searchText.trimmed(), Qt::CaseInsensitive) &&
            !deck["tags"].toString().contains(m_searchText.trimmed(), Qt::CaseInsensitive)) continue;
        m_suggestions << QVariantMap{{"kind", "Deck"}, {"label", deck["name"]},
            {"tags", deck["tags"]}, {"deckId", deck["id"]}, {"count", deck["count"]}};
    }
    for (const auto &tags : m_core.recentSearches()) {
        if (!m_searchText.trimmed().isEmpty() && !tags.contains(m_searchText.trimmed(), Qt::CaseInsensitive)) continue;
        m_suggestions << QVariantMap{{"kind", "Recent"}, {"label", tags}, {"tags", tags}, {"count", -1}};
    }
    const auto plus = m_searchText.lastIndexOf('+');
    const auto prefix = plus < 0 ? QString() : m_searchText.left(plus + 1) + " ";
    for (const auto &value : m_remoteTags) {
        auto row = value.toMap();
        row["kind"] = "Pixiv";
        row["label"] = row["tag"];
        row["tags"] = prefix + row["tag"].toString();
        m_suggestions << row;
    }
    emit suggestionsChanged();
}
void Controller::refresh() {
    if (m_deckId) m_core.refresh(m_deckId, m_session.accessToken());
}
QString Controller::pixivUrl(qint64 workId) const {
    return QString("https://www.pixiv.net/artworks/%1").arg(workId);
}
void Controller::setKept(qint64 workId, bool kept) {
    if (workId <= 0) return;
    m_core.setKept(workId, kept);
    if (m_deckId != 0) {
        m_artworks = m_core.works(m_deckId, m_showR18, m_showKept);
        annotateNew(m_artworks);
        indexWorks(m_artworks);
    }
    emit changed();
}
void Controller::setShowKept(bool show) {
    if (m_showKept == show) return;
    m_showKept = show;
    if (m_deckId != 0) {
        m_artworks = m_core.works(m_deckId, m_showR18, m_showKept);
        annotateNew(m_artworks);
        indexWorks(m_artworks);
    }
    emit changed();
}
void Controller::copyLink(qint64 workId) {
    if (workId <= 0) return;
    if (auto *clipboard = QGuiApplication::clipboard()) clipboard->setText(pixivUrl(workId));
}
QString Controller::suggestedDownloadPath(qint64 workId) const {
    QString suffix;
    {
        QReadLocker lock(&m_sourceLock);
        const auto it = m_sources.constFind(workId);
        if (it != m_sources.constEnd()) suffix = QFileInfo(QUrl(it->full).path()).suffix();
    }
    if (suffix.isEmpty()) suffix = "jpg";
    QString base = QStandardPaths::writableLocation(QStandardPaths::DownloadLocation);
    if (base.isEmpty()) base = QStandardPaths::writableLocation(QStandardPaths::HomeLocation);
    return QUrl::fromLocalFile(base + QString("/pixiv-%1.%2").arg(workId).arg(suffix)).toString();
}
void Controller::requestDownload(qint64 workId) {
    if (!m_images) { emit downloadFailed("The image cache is unavailable."); return; }
    QUrl source;
    {
        QReadLocker lock(&m_sourceLock);
        const auto it = m_sources.constFind(workId);
        if (it != m_sources.constEnd()) source = QUrl(it->full);
    }
    if (!source.isValid()) { emit downloadFailed("No downloadable art for this work."); return; }
    const QPointer<Controller> guard(this);
    m_images->request(source, ImageCache::Tier::Full, workId, [guard, workId](QString path) {
        if (!guard) return;
        if (path.isEmpty()) {
            emit guard->downloadFailed("Could not download the full-resolution art.");
            return;
        }
        guard->m_downloads.insert(workId, path);
        emit guard->downloadReady(workId, path);
    });
}
bool Controller::saveDownload(qint64 workId, QUrl destination) {
    const QString source = m_downloads.value(workId);
    if (source.isEmpty() || !QFileInfo::exists(source)) {
        emit downloadFailed("The downloaded art is no longer cached. Try again.");
        return false;
    }
    QString target = destination.isLocalFile() ? destination.toLocalFile() : destination.toString();
    if (target.isEmpty()) return false;
    if (QFileInfo(target).suffix().isEmpty()) {
        QString suffix;
        {
            QReadLocker lock(&m_sourceLock);
            const auto it = m_sources.constFind(workId);
            if (it != m_sources.constEnd()) suffix = QFileInfo(QUrl(it->full).path()).suffix();
        }
        target += QString(".%1").arg(suffix.isEmpty() ? QString("jpg") : suffix);
    }
    QFile input(source);
    QSaveFile output(target);
    if (!input.open(QIODevice::ReadOnly) || !output.open(QIODevice::WriteOnly)) {
        emit downloadFailed("Could not write the image to the chosen path.");
        return false;
    }
    bool ok = true;
    while (!input.atEnd()) {
        const QByteArray chunk = input.read(1 << 16);
        if (chunk.isEmpty() || output.write(chunk) != chunk.size()) { ok = false; break; }
    }
    if (!ok || !output.commit()) {
        emit downloadFailed("Could not write the image to the chosen path.");
        return false;
    }
    return true;
}
} // namespace dekki
