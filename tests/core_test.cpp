#include "core/deckcore.h"
#include "core/imagecache.h"
#include "core/palette.h"
#include "core/session.h"
#include <QBuffer>
#include <QDate>
#include <QDir>
#include <QFile>
#include <QImage>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QSignalSpy>
#include <QSqlDatabase>
#include <QSqlQuery>
#include <QTemporaryDir>
#include <QTest>
#include <QTimer>
#include <QUrlQuery>
#include <QVector>
#include <functional>

class FakeTransport : public dekki::Transport {
public:
    dekki::Response response;
    dekki::Request last;
    void send(dekki::Request request, Completion done) override {
        last = std::move(request);
        QTimer::singleShot(0, [done, response = response] { done(response); });
    }
};
class ScriptedTransport : public dekki::Transport {
public:
    std::function<dekki::Response(const dekki::Request &)> handler;
    QVector<dekki::Request> requests;
    void send(dekki::Request request, Completion done) override {
        requests << request;
        const auto response = handler ? handler(request) : dekki::Response{};
        QTimer::singleShot(0, [done, response] { done(response); });
    }
};
class MemoryVault : public dekki::TokenVault {
public:
    QByteArray token;
    QString error;
    void load(Loaded done) override { done(token, error); }
    void save(QByteArray value, Saved done) override {
        if (error.isEmpty()) token = value;
        done(error);
    }
};

static QJsonObject work(qint64 id, int bookmarks, bool r18 = false,
                        const QString &created = QStringLiteral("2026-01-01"))
{
    return QJsonObject{{"id", id}, {"title", QString("Work %1").arg(id)},
        {"total_bookmarks", bookmarks}, {"width", 600}, {"height", 900}, {"page_count", 1},
        {"create_date", created}, {"x_restrict", r18 ? 1 : 0}, {"sanity_level", r18 ? 6 : 2},
        {"user", QJsonObject{{"name", "Artist"},
            {"profile_image_urls", QJsonObject{{"px_170x170", "https://i.pximg.net/user/artist_170.jpg"}}}}},
        {"image_urls", QJsonObject{
            {"square", "https://i.pximg.net/c/150x150/img-master/x_square.jpg"},
            {"medium", "https://i.pximg.net/c/540x540_70/img-master/x.jpg"},
            {"large", "https://i.pximg.net/img-master/x_master1200.jpg"}}}};
}

static QByteArray imageBytes(const QColor &colour, const char *format = "PNG",
                             int width = 90, int height = 135)
{
    QImage image(width, height, QImage::Format_RGB32);
    image.fill(colour);
    QByteArray bytes;
    QBuffer buffer(&bytes);
    buffer.open(QIODevice::WriteOnly);
    image.save(&buffer, format);
    return bytes;
}

static dekki::Response page(int offset, int count, int nextOffset)
{
    QJsonArray rows;
    for (int i = 0; i < count; ++i) rows << work(offset + i + 1, 1000 - i);
    QJsonObject object{{"illusts", rows}};
    if (nextOffset >= 0) {
        object["next_url"] = QString("https://app-api.pixiv.net/v1/search/illust?offset=%1").arg(nextOffset);
    }
    return {200, QJsonDocument(object).toJson(QJsonDocument::Compact)};
}

static dekki::Response pageWithIds(qint64 first, int count, int nextOffset)
{
    QJsonArray rows;
    for (int i = 0; i < count; ++i) rows << work(first + i, 1000 - i);
    QJsonObject object{{"illusts", rows}};
    if (nextOffset >= 0) {
        object["next_url"] = QString("https://app-api.pixiv.net/v1/search/illust?offset=%1").arg(nextOffset);
    }
    return {200, QJsonDocument(object).toJson(QJsonDocument::Compact)};
}

class CoreTest : public QObject {
    Q_OBJECT
private slots:
    void sessionRestoresFromKeyringAndRotatesToken() {
        FakeTransport transport;
        transport.response = {200, R"({"access_token":"new-access","refresh_token":"rotated-refresh","expires_in":3600})"};
        MemoryVault vault;
        vault.token = "old+refresh";
        dekki::Session session(transport, vault);
        session.restore();
        QTRY_VERIFY_WITH_TIMEOUT(session.signedIn(), 1000);
        QCOMPARE(session.accessToken(), QByteArray("new-access"));
        QCOMPARE(vault.token, QByteArray("rotated-refresh"));
        QVERIFY(transport.last.body.contains("refresh_token=old%2Brefresh"));
        QCOMPARE(QUrlQuery(QString::fromUtf8(transport.last.body)).queryItemValue("grant_type"), QString("refresh_token"));
    }
    void keyringFailureDoesNotCreateASession() {
        FakeTransport transport;
        transport.response = {200, R"({"access_token":"access","refresh_token":"refresh","expires_in":3600})"};
        MemoryVault vault;
        dekki::Session session(transport, vault);
        session.beginLogin();
        vault.error = "Keyring is locked";
        session.submitCode("example-code");
        QTRY_VERIFY(!session.busy());
        QVERIFY(!session.signedIn());
        QVERIFY(session.accessToken().isEmpty());
        QVERIFY(vault.token.isEmpty());
        QCOMPARE(session.message(), QString("Keyring is locked"));
    }
    void callbackRequiresPixivOriginAndPkce() {
        FakeTransport transport;
        transport.response = {200, R"({"access_token":"access","refresh_token":"refresh","expires_in":3600})"};
        MemoryVault vault;
        dekki::Session session(transport, vault);
        session.beginLogin();
        const QUrlQuery login(session.loginUrl());
        QCOMPARE(login.queryItemValue("code_challenge_method"), QString("S256"));
        QVERIFY(!session.intercept(QUrl("https://evil.example/web/v1/users/auth/pixiv/callback?code=bad")));
        QVERIFY(transport.last.url.isEmpty());
        QVERIFY(session.intercept(QUrl("https://app-api.pixiv.net/web/v1/users/auth/pixiv/callback?code=good")));
        QTRY_VERIFY(session.signedIn());
        const QUrlQuery form(QString::fromUtf8(transport.last.body));
        QCOMPARE(form.queryItemValue("code"), QString("good"));
        QVERIFY(form.queryItemValue("code_verifier").size() >= 43);
        QVERIFY(session.loginUrl().isEmpty());
    }
    void emptyAndFailedSearchesPreserveSavedDecks() {
        QTemporaryDir dir;
        FakeTransport transport;
        QFile fixture(QStringLiteral(FIXTURE_DIR "/search.json"));
        QVERIFY(fixture.open(QIODevice::ReadOnly));
        transport.response = {200, fixture.readAll()};
        dekki::DeckCore core(dir.filePath("index.sqlite"), transport);
        core.setPacingMs(0);
        QSignalSpy ready(&core, &dekki::DeckCore::deckReady);
        QSignalSpy finished(&core, &dekki::DeckCore::deckFinished);
        QSignalSpy failed(&core, &dekki::DeckCore::failed);
        core.search("B + A", "test-access");
        QTRY_COMPARE(ready.size(), 1);
        QTRY_COMPARE(finished.size(), 1);
        const auto id = ready[0][0].toLongLong();
        core.search("A+B+A", "test-access");
        QTRY_COMPARE(ready.size(), 2);
        QTRY_COMPARE(finished.size(), 2);
        QCOMPARE(ready[1][0].toLongLong(), id);
        QCOMPARE(core.decks().size(), 1);
        QCOMPARE(core.works(id).size(), 3);
        for (const auto &response : QList<dekki::Response>{{200, R"({"illusts":[]})"}, {429, "{}"}, {200, "broken"}, {200, R"({"illusts":[{"id":999}]})"}, {0, {}, true}}) {
            transport.response = response;
            core.search("another tag", "test-access");
            QTRY_COMPARE(failed.size(), 1);
            failed.clear();
            QCOMPARE(core.decks().size(), 1);
            QCOMPARE(core.works(id).size(), 3);
        }
    }
    void searchRanksAndSurvivesRestart() {
        QTemporaryDir dir;
        QVERIFY(dir.isValid());
        QFile fixture(QStringLiteral(FIXTURE_DIR "/search.json"));
        QVERIFY(fixture.open(QIODevice::ReadOnly));
        FakeTransport transport;
        transport.response = {200, fixture.readAll()};
        qint64 deckId = 0;
        {
            dekki::DeckCore core(dir.filePath("index.sqlite"), transport);
            core.setPacingMs(0);
            QVERIFY2(core.storageError().isEmpty(), qPrintable(core.storageError()));
            QSignalSpy ready(&core, &dekki::DeckCore::deckReady);
            QSignalSpy finished(&core, &dekki::DeckCore::deckFinished);
            core.search(QStringLiteral("初音ミク"), "test-access");
            QTRY_COMPARE(ready.size(), 1);
            QTRY_COMPARE(finished.size(), 1);
            deckId = ready.first().first().toLongLong();
            const auto works = core.works(deckId);
            QCOMPARE(works.size(), 3);
            QCOMPARE(works[0].toMap()["id"].toLongLong(), 303);
            QCOMPARE(works[1].toMap()["id"].toLongLong(), 202);
            QCOMPARE(works[2].toMap()["id"].toLongLong(), 101);
            QCOMPARE(core.decks().first().toMap()["name"].toString(), QStringLiteral("初音ミク"));
            QCOMPARE(core.decks().first().toMap()["status"].toString(), QStringLiteral("complete"));
        }
        dekki::DeckCore reopened(dir.filePath("index.sqlite"), transport);
        QCOMPARE(reopened.decks().size(), 1);
        QCOMPARE(reopened.works(deckId).size(), 3);
        QCOMPARE(reopened.works(deckId).first().toMap()["title"].toString(), QStringLiteral("帰り道"));
    }
    void crawlerEnumeratesPastOffsetCapWithoutDuplicateWorks() {
        QTemporaryDir dir;
        ScriptedTransport transport;
        const QDate start(2007, 9, 30);
        const QDate end = QDate::currentDate();
        const QDate mid = start.addDays(start.daysTo(end) / 2);
        transport.handler = [&](const dekki::Request &request) {
            const QUrlQuery query(request.url);
            const QDate from = QDate::fromString(query.queryItemValue("start_date"), Qt::ISODate);
            const QDate to = QDate::fromString(query.queryItemValue("end_date"), Qt::ISODate);
            const int offset = query.queryItemValue("offset").toInt();
            const bool initial = from == start && to == end;
            const bool newerChild = from == mid.addDays(1) && to == end;
            const bool olderChild = from == start && to == mid;
            if (initial) {
                if (offset >= 5000) return dekki::Response{200, R"({"illusts":[]})"};
                const int count = std::min(30, 5000 - offset);
                const int next = offset + count >= 5000 ? 5000 : offset + count;
                return page(offset, count, next);
            }
            if (newerChild) {
                if (offset >= 600) return dekki::Response{200, R"({"illusts":[]})"};
                const int count = std::min(30, 600 - offset);
                return pageWithIds(5001 + offset, count, offset + count < 600 ? offset + count : -1);
            }
            if (olderChild) {
                if (offset >= 600) return dekki::Response{200, R"({"illusts":[]})"};
                const int count = std::min(30, 600 - offset);
                return pageWithIds(4701 + offset, count, offset + count < 600 ? offset + count : -1);
            }
            return dekki::Response{200, R"({"illusts":[]})"};
        };
        dekki::DeckCore core(dir.filePath("index.sqlite"), transport);
        core.setPacingMs(0);
        QSignalSpy finished(&core, &dekki::DeckCore::deckFinished);
        core.search("big tag", "test-access");
        QTRY_COMPARE_WITH_TIMEOUT(finished.size(), 1, 20000);
        const auto deck = core.decks().first().toMap();
        QCOMPARE(deck["status"].toString(), QStringLiteral("complete"));
        QCOMPARE(deck["count"].toInt(), 5600);
        QVERIFY(deck["count"].toInt() > 5000);
        QVERIFY(transport.requests.size() > 170);
        for (const auto &request : transport.requests) {
            QCOMPARE(request.url.path(), QStringLiteral("/v1/search/illust"));
            QVERIFY(!request.url.path().contains("ajax"));
            QVERIFY(!request.url.path().contains("detail"));
            QVERIFY(!request.url.query().contains("illust_id"));
        }
    }
    void knownHoleReportsPartialAndNeverComplete() {
        QTemporaryDir dir;
        ScriptedTransport transport;
        transport.handler = [](const dekki::Request &request) {
            const int offset = QUrlQuery(request.url).queryItemValue("offset").toInt();
            if (offset == 0) return page(0, 30, 90);
            if (offset == 90) return page(90, 30, -1);
            return dekki::Response{200, R"({"illusts":[]})"};
        };
        dekki::DeckCore core(dir.filePath("index.sqlite"), transport);
        core.setPacingMs(0);
        QSignalSpy finished(&core, &dekki::DeckCore::deckFinished);
        core.search("hole", "test-access");
        QTRY_COMPARE(finished.size(), 1);
        QCOMPARE(finished[0][1].toString(), QStringLiteral("partial"));
        QCOMPARE(core.decks().first().toMap()["status"].toString(), QStringLiteral("partial"));
        QCOMPARE(core.works(core.decks().first().toMap()["id"].toLongLong()).size(), 60);
    }
    void rateLimitPausesAndRetriesTheSameWindow() {
        QTemporaryDir dir;
        ScriptedTransport transport;
        int retries = 0;
        transport.handler = [&](const dekki::Request &request) {
            const int offset = QUrlQuery(request.url).queryItemValue("offset").toInt();
            if (offset == 0) return page(0, 30, 30);
            if (offset == 30 && retries++ == 0) return dekki::Response{429, "{}"};
            return page(30, 30, -1);
        };
        dekki::DeckCore core(dir.filePath("index.sqlite"), transport);
        core.setPacingMs(0);
        core.setBackoffMs(0);
        QSignalSpy finished(&core, &dekki::DeckCore::deckFinished);
        core.search("limited", "test-access");
        QTRY_COMPARE(finished.size(), 1);
        QCOMPARE(finished[0][1].toString(), QStringLiteral("complete"));
        QCOMPARE(core.decks().first().toMap()["count"].toInt(), 60);
        QCOMPARE(transport.requests.size(), 3);
    }
    void interruptedCrawlResumesFromLastSavedWindow() {
        QTemporaryDir dir;
        auto handler = [](const dekki::Request &request) {
            const int offset = QUrlQuery(request.url).queryItemValue("offset").toInt();
            if (offset >= 300) return dekki::Response{200, R"({"illusts":[]})"};
            const int count = std::min(30, 300 - offset);
            return page(offset, count, offset + count < 300 ? offset + count : -1);
        };
        qint64 deckId = 0;
        {
            ScriptedTransport transport;
            transport.handler = handler;
            dekki::DeckCore core(dir.filePath("index.sqlite"), transport);
            core.setPacingMs(50);
            QSignalSpy progress(&core, &dekki::DeckCore::deckProgress);
            core.search("resume", "test-access");
            QTRY_VERIFY_WITH_TIMEOUT(progress.size() >= 2, 5000);
            deckId = progress.first().first().toLongLong();
            QVERIFY(deckId > 0);
        }
        ScriptedTransport resumedTransport;
        resumedTransport.handler = handler;
        dekki::DeckCore resumed(dir.filePath("index.sqlite"), resumedTransport);
        resumed.setPacingMs(0);
        QSignalSpy finished(&resumed, &dekki::DeckCore::deckFinished);
        resumed.resume("test-access");
        QTRY_COMPARE(finished.size(), 1);
        QCOMPARE(finished[0][1].toString(), QStringLiteral("complete"));
        QCOMPARE(resumed.works(deckId).size(), 300);
        QVERIFY(!resumedTransport.requests.isEmpty());
        const int firstOffset = QUrlQuery(resumedTransport.requests.first().url).queryItemValue("offset").toInt();
        QVERIFY2(firstOffset >= 60, qPrintable(QString("resumed at offset %1").arg(firstOffset)));
    }
    void r18WorksAreStoredButHiddenByDefault() {
        QTemporaryDir dir;
        ScriptedTransport transport;
        transport.handler = [](const dekki::Request &) {
            const QJsonArray rows{work(1, 900), work(2, 500, true)};
            return dekki::Response{200, QJsonDocument(QJsonObject{{"illusts", rows}}).toJson()};
        };
        dekki::DeckCore core(dir.filePath("index.sqlite"), transport);
        core.setPacingMs(0);
        QSignalSpy finished(&core, &dekki::DeckCore::deckFinished);
        core.search("sfw", "test-access");
        QTRY_COMPARE(finished.size(), 1);
        const qint64 id = core.decks().first().toMap()["id"].toLongLong();
        QCOMPARE(core.decks().first().toMap()["count"].toInt(), 2);
        const auto visible = core.works(id);
        QCOMPARE(visible.size(), 1);
        QCOMPARE(visible.first().toMap()["id"].toLongLong(), qint64(1));
        QVERIFY(!visible.first().toMap()["r18"].toBool());
        const auto all = core.works(id, true);
        QCOMPARE(all.size(), 2);
        QCOMPARE(all.at(1).toMap()["id"].toLongLong(), qint64(2));
        QVERIFY(all.at(1).toMap()["r18"].toBool());
    }
    void crawlerStoresRenderFullAndAvatarSources() {
        QTemporaryDir dir;
        FakeTransport transport;
        transport.response = page(0, 1, -1);
        dekki::DeckCore core(dir.filePath("index.sqlite"), transport);
        core.setPacingMs(0);
        QSignalSpy finished(&core, &dekki::DeckCore::deckFinished);
        core.search("sources", "test-access");
        QTRY_COMPARE(finished.size(), 1);
        const auto record = core.works(core.decks().first().toMap()["id"].toLongLong()).first().toMap();
        QCOMPARE(record["thumbnail"].toString(), QString("https://i.pximg.net/c/540x540_70/img-master/x.jpg"));
        QCOMPARE(record["full"].toString(), QString("https://i.pximg.net/img-master/x_master1200.jpg"));
        QCOMPARE(record["avatar"].toString(), QString("https://i.pximg.net/user/artist_170.jpg"));
    }
    void crawlerStoresTagNamesForTheScrim() {
        QTemporaryDir dir;
        ScriptedTransport transport;
        transport.handler = [](const dekki::Request &) {
            auto row = work(7, 500);
            row["page_count"] = 3;
            row["tags"] = QJsonArray{
                QJsonObject{{"name", "初音ミク"}, {"translated_name", "Hatsune Miku"}},
                QJsonObject{{"name", "Vocaloid"}}};
            return dekki::Response{200, QJsonDocument(QJsonObject{{"illusts", QJsonArray{row}}}).toJson()};
        };
        dekki::DeckCore core(dir.filePath("index.sqlite"), transport);
        core.setPacingMs(0);
        QSignalSpy finished(&core, &dekki::DeckCore::deckFinished);
        core.search("tags", "test-access");
        QTRY_COMPARE(finished.size(), 1);
        const auto record = core.works(core.decks().first().toMap()["id"].toLongLong()).first().toMap();
        QCOMPARE(record["pages"].toInt(), 3);
        const auto tags = record["tags"].toList();
        QCOMPARE(tags.size(), 2);
        const auto first = tags.first().toMap();
        QCOMPARE(first["name"].toString(), QStringLiteral("初音ミク"));
        QCOMPARE(first["translated"].toString(), QStringLiteral("Hatsune Miku"));
        QCOMPARE(tags.at(1).toMap()["name"].toString(), QStringLiteral("Vocaloid"));
        QVERIFY(!tags.at(1).toMap().contains("translated"));
    }
    void pageImageUrlsDeriveFromTheFirstPage() {
        const QString thumb("https://i.pximg.net/c/540x540_70/img-master/img/2026/01/01/00/00/00/123456_p0_master1200.jpg");
        const QString full("https://i.pximg.net/img-master/img/2026/01/01/00/00/00/123456_p0_master1200.jpg");
        QCOMPARE(dekki::pageImageUrl(thumb, 0), thumb);
        QCOMPARE(dekki::pageImageUrl(thumb, 1),
                 QString("https://i.pximg.net/c/540x540_70/img-master/img/2026/01/01/00/00/00/123456_p1_master1200.jpg"));
        QCOMPARE(dekki::pageImageUrl(full, 12),
                 QString("https://i.pximg.net/img-master/img/2026/01/01/00/00/00/123456_p12_master1200.jpg"));
        // A source without the page component only has a first page.
        const QString single("https://i.pximg.net/img-master/x.jpg");
        QCOMPARE(dekki::pageImageUrl(single, 0), single);
        QCOMPARE(dekki::pageImageUrl(single, 4), single);
        QCOMPARE(dekki::pageImageUrl(QString(), 2), QString());
    }
    void cardsStreamIntoRankedOrderWhileIndexing() {
        QTemporaryDir dir;
        ScriptedTransport transport;
        transport.handler = [](const dekki::Request &request) {
            const int offset = QUrlQuery(request.url).queryItemValue("offset").toInt();
            if (offset == 0) return page(0, 2, 2);
            return page(2, 2, -1);
        };
        dekki::DeckCore core(dir.filePath("index.sqlite"), transport);
        core.setPacingMs(10);
        QSignalSpy progress(&core, &dekki::DeckCore::deckProgress);
        QSignalSpy finished(&core, &dekki::DeckCore::deckFinished);
        core.search("streaming", "test-access");
        QTRY_VERIFY(progress.size() >= 1);
        const qint64 id = progress.first().first().toLongLong();
        QVERIFY(core.works(id).size() >= 1);
        QTRY_COMPARE(finished.size(), 1);
        const auto works = core.works(id);
        QCOMPARE(works.size(), 4);
        for (int i = 1; i < works.size(); ++i) {
            QVERIFY(works[i - 1].toMap()["bookmarks"].toInt() >= works[i].toMap()["bookmarks"].toInt());
        }
    }
    void shallowRefreshAddsNewWorksAndCountsThemSinceLastVisit() {
        QTemporaryDir dir;
        ScriptedTransport transport;
        transport.handler = [](const dekki::Request &request) {
            const QUrlQuery query(request.url);
            if (query.queryItemValue("start_date") == "2026-01-02") {
                if (query.queryItemValue("offset") == "0") {
                    const QJsonArray rows{work(3, 2000, false, "2026-03-01"),
                                          work(2, 500, false, "2026-01-02")};
                    QJsonObject object{{"illusts", rows}};
                    object["next_url"] = "https://app-api.pixiv.net/v1/search/illust?offset=2";
                    return dekki::Response{200, QJsonDocument(object).toJson()};
                }
                const QJsonArray known{work(1, 100, false, "2026-01-01")};
                return dekki::Response{200, QJsonDocument(QJsonObject{{"illusts", known}}).toJson()};
            }
            const QJsonArray rows{work(1, 100, false, "2026-01-01"),
                                  work(2, 500, false, "2026-01-02")};
            return dekki::Response{200, QJsonDocument(QJsonObject{{"illusts", rows}}).toJson()};
        };
        dekki::DeckCore core(dir.filePath("index.sqlite"), transport);
        core.setPacingMs(0);
        QSignalSpy finished(&core, &dekki::DeckCore::deckFinished);
        core.search("fresh", "test-access");
        QTRY_COMPARE(finished.size(), 1);
        const qint64 id = core.decks().first().toMap()["id"].toLongLong();
        QCOMPARE(core.works(id).size(), 2);
        QCOMPARE(core.newCount(id), 0);
        QVERIFY(core.lastViewedAt(id).isEmpty());
        core.markDeckViewed(id);
        QVERIFY(!core.lastViewedAt(id).isEmpty());
        const auto viewedAt = core.lastViewedAt(id);
        transport.requests.clear();
        QSignalSpy refreshed(&core, &dekki::DeckCore::deckRefreshed);
        core.refresh(id, "test-access");
        QTRY_COMPARE(refreshed.size(), 1);
        QCOMPARE(refreshed[0][0].toLongLong(), id);
        QCOMPARE(refreshed[0][1].toInt(), 1);
        QCOMPARE(core.works(id).size(), 3);
        QCOMPARE(core.works(id).first().toMap()["id"].toLongLong(), qint64(3));
        QVERIFY(core.works(id).first().toMap()["firstSeen"].toString() > viewedAt);
        QCOMPARE(core.newCount(id), 1);
        QCOMPARE(transport.requests.size(), 2);
        for (const auto &request : transport.requests) {
            const QUrlQuery query(request.url);
            QCOMPARE(query.queryItemValue("start_date"), QString("2026-01-02"));
            QVERIFY(!request.url.path().contains("ajax"));
        }
        QCOMPARE(QUrlQuery(transport.requests.at(1).url).queryItemValue("offset"), QString("2"));
        // A second catch-up immediately after the first finds nothing new.
        refreshed.clear();
        transport.requests.clear();
        core.refresh(id, "test-access");
        QTRY_COMPARE(refreshed.size(), 1);
        QCOMPARE(refreshed[0][1].toInt(), 0);
        QCOMPARE(transport.requests.size(), 1);
    }
    void refreshAllCatchesUpEverySettledDeck() {
        QTemporaryDir dir;
        ScriptedTransport transport;
        transport.handler = [](const dekki::Request &request) {
            const QUrlQuery query(request.url);
            const QString word = query.queryItemValue("word");
            const bool initial = query.queryItemValue("start_date") == "2007-09-30";
            const qint64 first = word == "a" ? 1 : 101;
            const QJsonArray rows{work(first, 100), work(first + 1, 90)};
            if (initial) return dekki::Response{200, QJsonDocument(QJsonObject{{"illusts", rows}}).toJson()};
            return dekki::Response{200, QJsonDocument(QJsonObject{{"illusts", rows}}).toJson()};
        };
        dekki::DeckCore core(dir.filePath("index.sqlite"), transport);
        core.setPacingMs(0);
        QSignalSpy finished(&core, &dekki::DeckCore::deckFinished);
        core.search("a", "test-access");
        QTRY_COMPARE(finished.size(), 1);
        core.search("b", "test-access");
        QTRY_COMPARE(finished.size(), 2);
        QCOMPARE(core.decks().size(), 2);
        transport.requests.clear();
        QSignalSpy refreshed(&core, &dekki::DeckCore::deckRefreshed);
        core.refreshAll("test-access");
        QTRY_COMPARE(refreshed.size(), 2);
        QCOMPARE(transport.requests.size(), 2);
        QCOMPARE(core.works(core.decks().at(0).toMap()["id"].toLongLong()).size(), 2);
        QCOMPARE(core.works(core.decks().at(1).toMap()["id"].toLongLong()).size(), 2);
    }
    void draggingSwitchesToCustomOrderAndStoresIt() {
        QTemporaryDir dir;
        ScriptedTransport transport;
        transport.handler = [](const dekki::Request &request) {
            const QUrlQuery query(request.url);
            if (query.queryItemValue("start_date") == "2026-01-03") {
                const QJsonArray rows{work(4, 400, false, "2026-03-01"),
                                      work(3, 100, false, "2026-01-03")};
                return dekki::Response{200, QJsonDocument(QJsonObject{{"illusts", rows}}).toJson()};
            }
            const QJsonArray rows{work(1, 300, false, "2026-01-01"),
                                  work(2, 200, false, "2026-01-02"),
                                  work(3, 100, false, "2026-01-03")};
            return dekki::Response{200, QJsonDocument(QJsonObject{{"illusts", rows}}).toJson()};
        };
        qint64 id = 0;
        {
            dekki::DeckCore core(dir.filePath("index.sqlite"), transport);
            core.setPacingMs(0);
            QSignalSpy finished(&core, &dekki::DeckCore::deckFinished);
            core.search("custom", "test-access");
            QTRY_COMPARE(finished.size(), 1);
            id = core.decks().first().toMap()["id"].toLongLong();
            QCOMPARE(core.deckSort(id), QString("popular"));
            QCOMPARE(core.works(id).size(), 3);
            // Dropping the oldest card in front of the top-ranked one wins.
            core.moveWork(id, 3, 1);
            QCOMPARE(core.deckSort(id), QString("custom"));
            auto works = core.works(id);
            QCOMPARE(works.size(), 3);
            QCOMPARE(works[0].toMap()["id"].toLongLong(), qint64(3));
            QCOMPARE(works[1].toMap()["id"].toLongLong(), qint64(1));
            QCOMPARE(works[2].toMap()["id"].toLongLong(), qint64(2));
            // New arrivals append after the manual order, never re-sort it.
            QSignalSpy refreshed(&core, &dekki::DeckCore::deckRefreshed);
            core.refresh(id, "test-access");
            QTRY_COMPARE(refreshed.size(), 1);
            works = core.works(id);
            QCOMPARE(works.size(), 4);
            QCOMPARE(works[0].toMap()["id"].toLongLong(), qint64(3));
            QCOMPARE(works[3].toMap()["id"].toLongLong(), qint64(4));
        }
        dekki::DeckCore reopened(dir.filePath("index.sqlite"), transport);
        QCOMPARE(reopened.deckSort(id), QString("custom"));
        const auto works = reopened.works(id);
        QCOMPARE(works.first().toMap()["id"].toLongLong(), qint64(3));
        QCOMPARE(works.last().toMap()["id"].toLongLong(), qint64(4));
    }

    void legacyIndexGainsPinStateWithoutLosingDecks() {
        QTemporaryDir dir;
        const QString path = dir.filePath("index.sqlite");
        const QString connection = "legacy-dekki";
        {
            QSqlDatabase db = QSqlDatabase::addDatabase("QSQLITE", connection);
            db.setDatabaseName(path);
            QVERIFY(db.open());
            QSqlQuery query(db);
            QVERIFY(query.exec("CREATE TABLE decks (id INTEGER PRIMARY KEY, tags TEXT NOT NULL UNIQUE, "
                               "name TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'indexing', last_viewed_at TEXT)"));
            QVERIFY(query.exec("INSERT INTO decks(id,tags,name) VALUES(1,'legacy','Legacy Deck')"));
        }
        QSqlDatabase::removeDatabase(connection);

        FakeTransport transport;
        dekki::DeckCore core(path, transport);
        QVERIFY2(core.storageError().isEmpty(), qPrintable(core.storageError()));
        QCOMPARE(core.homeSort(), QStringLiteral("recent"));
        QCOMPARE(core.decks().size(), 1);
        QCOMPARE(core.decks().first().toMap()["name"].toString(), QStringLiteral("Legacy Deck"));
        QCOMPARE(core.decks().first().toMap()["pinned"].toBool(), false);
        core.setDeckPinned(1, true);
        QCOMPARE(core.decks().first().toMap()["pinned"].toBool(), true);
    }

    void pinnedDecksStayFirstAndSurviveRestart() {
        QTemporaryDir dir;
        ScriptedTransport transport;
        transport.handler = [](const dekki::Request &request) {
            const QString word = QUrlQuery(request.url).queryItemValue("word");
            const qint64 first = word == "alpha" ? 1 : word == "bravo" ? 101 : 201;
            const QJsonArray rows{work(first, 100), work(first + 1, 90)};
            return dekki::Response{200, QJsonDocument(QJsonObject{{"illusts", rows}}).toJson()};
        };
        qint64 alpha = 0;
        {
            dekki::DeckCore core(dir.filePath("index.sqlite"), transport);
            core.setPacingMs(0);
            QSignalSpy finished(&core, &dekki::DeckCore::deckFinished);
            auto addDeck = [&](const QString &tag) {
                const int before = finished.size();
                core.search(tag, "test-access");
                QTRY_COMPARE(finished.size(), before + 1);
            };
            addDeck("alpha");
            addDeck("bravo");
            addDeck("charlie");
            QCOMPARE(core.decks().size(), 3);
            QCOMPARE(core.decks().first().toMap()["name"].toString(), QStringLiteral("charlie"));
            alpha = core.decks().last().toMap()["id"].toLongLong();
            core.setDeckPinned(alpha, true);
            QCOMPARE(core.decks().first().toMap()["id"].toLongLong(), alpha);
            QCOMPARE(core.decks().first().toMap()["pinned"].toBool(), true);
            QCOMPARE(core.decks().at(1).toMap()["pinned"].toBool(), false);
            core.setDeckPinned(alpha, false);
            QCOMPARE(core.decks().first().toMap()["name"].toString(), QStringLiteral("charlie"));
            core.setDeckPinned(alpha, true);
        }
        dekki::DeckCore reopened(dir.filePath("index.sqlite"), transport);
        QCOMPARE(reopened.decks().first().toMap()["id"].toLongLong(), alpha);
        QCOMPARE(reopened.decks().first().toMap()["pinned"].toBool(), true);
        reopened.setDeckPinned(alpha, false);
        QCOMPARE(reopened.decks().first().toMap()["name"].toString(), QStringLiteral("charlie"));
    }

    void homeSortPreferenceOrdersPinnedThenChosenMode() {
        QTemporaryDir dir;
        ScriptedTransport transport;
        transport.handler = [](const dekki::Request &request) {
            const QString word = QUrlQuery(request.url).queryItemValue("word");
            const qint64 first = word == "alpha" ? 1 : word == "bravo" ? 101 : 201;
            const int count = word == "alpha" ? 3 : word == "bravo" ? 1 : 2;
            QJsonArray rows;
            for (int i = 0; i < count; ++i) rows << work(first + i, 100 - i);
            return dekki::Response{200, QJsonDocument(QJsonObject{{"illusts", rows}}).toJson()};
        };
        auto names = [](const QVariantList &decks) {
            QStringList result;
            for (const auto &deck : decks) result << deck.toMap()["name"].toString();
            return result;
        };
        {
            dekki::DeckCore core(dir.filePath("index.sqlite"), transport);
            core.setPacingMs(0);
            QSignalSpy finished(&core, &dekki::DeckCore::deckFinished);
            auto addDeck = [&](const QString &tag) {
                const int before = finished.size();
                core.search(tag, "test-access");
                QTRY_COMPARE(finished.size(), before + 1);
            };
            addDeck("alpha");
            addDeck("bravo");
            addDeck("charlie");
            QCOMPARE(core.homeSort(), QStringLiteral("recent"));
            QCOMPARE(names(core.decks()), QStringList({"charlie", "bravo", "alpha"}));
            core.setHomeSort("name");
            QCOMPARE(core.homeSort(), QStringLiteral("name"));
            QCOMPARE(names(core.decks()), QStringList({"alpha", "bravo", "charlie"}));
            core.setHomeSort("works");
            QCOMPARE(core.homeSort(), QStringLiteral("works"));
            QCOMPARE(names(core.decks()), QStringList({"alpha", "charlie", "bravo"}));
        }
        dekki::DeckCore reopened(dir.filePath("index.sqlite"), transport);
        QCOMPARE(reopened.homeSort(), QStringLiteral("works"));
        QCOMPARE(names(reopened.decks()), QStringList({"alpha", "charlie", "bravo"}));
        const qint64 bravo = [&] {
            for (const auto &deck : reopened.decks())
                if (deck.toMap()["name"].toString() == "bravo")
                    return deck.toMap()["id"].toLongLong();
            return qint64(0);
        }();
        QVERIFY(bravo > 0);
        reopened.setDeckPinned(bravo, true);
        QCOMPARE(names(reopened.decks()), QStringList({"bravo", "alpha", "charlie"}));
    }

    void paletteIsStoredOnceAndSurvivesRestart() {
        QTemporaryDir dir;
        FakeTransport transport;
        transport.response = page(0, 1, -1);
        qint64 deckId = 0;
        qint64 workId = 0;
        {
            dekki::DeckCore core(dir.filePath("index.sqlite"), transport);
            core.setPacingMs(0);
            QSignalSpy finished(&core, &dekki::DeckCore::deckFinished);
            core.search("palette", "test-access");
            QTRY_COMPARE(finished.size(), 1);
            deckId = core.decks().first().toMap()["id"].toLongLong();
            workId = core.works(deckId).first().toMap()["id"].toLongLong();
            QVERIFY(core.works(deckId).first().toMap()["palette"].toList().isEmpty());
            core.savePalette(workId, {"#ff0000", "#00ff00"});
            QCOMPARE(core.works(deckId).first().toMap()["palette"].toList().size(), 2);
            core.savePalette(workId, {"#000000"});
            QCOMPARE(core.works(deckId).first().toMap()["palette"].toList().first().toString(),
                     QString("#ff0000"));
        }
        dekki::DeckCore reopened(dir.filePath("index.sqlite"), transport);
        QCOMPARE(reopened.works(deckId).first().toMap()["palette"].toList().size(), 2);
    }
    void keptFlagIsSharedAcrossDecksAndFiltersEachDeck() {
        QTemporaryDir dir;
        qint64 firstDeck = 0;
        qint64 secondDeck = 0;
        {
            ScriptedTransport transport;
            transport.handler = [](const dekki::Request &request) {
                const QString word = QUrlQuery(request.url).queryItemValue("word");
                QJsonArray rows;
                if (word == "a") rows << work(1, 300) << work(2, 200);
                else rows << work(1, 300) << work(3, 100);
                return dekki::Response{200, QJsonDocument(QJsonObject{{"illusts", rows}}).toJson()};
            };
            dekki::DeckCore core(dir.filePath("index.sqlite"), transport);
            core.setPacingMs(0);
            QSignalSpy finished(&core, &dekki::DeckCore::deckFinished);
            core.search("a", "test-access");
            QTRY_COMPARE(finished.size(), 1);
            firstDeck = core.decks().first().toMap()["id"].toLongLong();
            core.search("b", "test-access");
            QTRY_COMPARE(finished.size(), 2);
            secondDeck = core.decks().first().toMap()["id"].toLongLong();
            QCOMPARE(core.works(firstDeck).size(), 2);
            QCOMPARE(core.works(secondDeck).size(), 2);
            core.setKept(1, true);
            QCOMPARE(core.keptWorkIds(), QSet<qint64>{1});
            const auto first = core.works(firstDeck);
            QCOMPARE(first.size(), 2);
            QVERIFY(first.at(0).toMap()["id"].toLongLong() == 1 ? first.at(0).toMap()["kept"].toBool()
                                                               : first.at(1).toMap()["kept"].toBool());
            QCOMPARE(core.works(firstDeck, false, true).size(), 1);
            QCOMPARE(core.works(firstDeck, false, true).first().toMap()["id"].toLongLong(), qint64(1));
            // Shared work store: the same work is kept in the other Deck too.
            const auto second = core.works(secondDeck);
            QCOMPARE(second.size(), 2);
            QVERIFY(second.at(0).toMap()["id"].toLongLong() == 1 ? second.at(0).toMap()["kept"].toBool()
                                                                 : second.at(1).toMap()["kept"].toBool());
            QCOMPARE(core.works(secondDeck, false, true).size(), 1);
        }
        FakeTransport transport;
        dekki::DeckCore reopened(dir.filePath("index.sqlite"), transport);
        QCOMPARE(reopened.works(firstDeck, false, true).size(), 1);
        QCOMPARE(reopened.works(secondDeck, false, true).size(), 1);
        QCOMPARE(reopened.works(firstDeck).size(), 2);
        QCOMPARE(reopened.keptWorkIds(), QSet<qint64>{1});
        reopened.setKept(1, false);
        QVERIFY(reopened.keptWorkIds().isEmpty());
        QVERIFY(reopened.works(firstDeck, false, true).isEmpty());
        QCOMPARE(reopened.works(firstDeck).size(), 2);
    }
    void imageCacheFetchesEachAssetOnceAndExtractsItsPaletteOnce() {
        QTemporaryDir dir;
        ScriptedTransport transport;
        transport.handler = [](const dekki::Request &) {
            return dekki::Response{200, imageBytes(Qt::red)};
        };
        const QUrl source("https://i.pximg.net/c/540x540_70/img-master/one.jpg");
        {
            dekki::ImageCache cache(dir.filePath("cache"), transport);
            QSignalSpy palette(&cache, &dekki::ImageCache::paletteReady);
            QString path;
            int completions = 0;
            cache.request(source, dekki::ImageCache::Tier::Thumbnail, 42, [&](QString ready) {
                path = ready;
                ++completions;
            });
            QTRY_COMPARE(completions, 1);
            QVERIFY(!path.isEmpty());
            QVERIFY(QFile::exists(path));
            QCOMPARE(cache.usedBytes(), QFileInfo(path).size());
            QCOMPARE(cache.cachedPath(source), path);
            QTRY_COMPARE(palette.size(), 1);
            QCOMPARE(palette[0][0].toLongLong(), qint64(42));
            const auto colours = palette[0][1].toList();
            QVERIFY(!colours.isEmpty());
            const QColor dominant(colours.first().toString());
            QVERIFY2(dominant.red() > 200 && dominant.green() < 40 && dominant.blue() < 40,
                     qPrintable(colours.first().toString()));
            cache.request(source, dekki::ImageCache::Tier::Thumbnail, 42, [&](QString ready) {
                QCOMPARE(ready, path);
                ++completions;
            });
            QTRY_COMPARE(completions, 2);
            QCOMPARE(transport.requests.size(), 1);
            QCOMPARE(palette.size(), 1);
        }
        dekki::ImageCache reopened(dir.filePath("cache"), transport);
        QSignalSpy palette(&reopened, &dekki::ImageCache::paletteReady);
        int completions = 0;
        reopened.request(source, dekki::ImageCache::Tier::Thumbnail, 42, [&](QString path) {
            QVERIFY(!path.isEmpty());
            ++completions;
        });
        QTRY_COMPARE(completions, 1);
        QCOMPARE(transport.requests.size(), 1);
        QCOMPARE(palette.size(), 0);
    }
    void imageCacheEvictsLeastRecentlyUsedUnderCap() {
        QTemporaryDir dir;
        ScriptedTransport transport;
        transport.handler = [](const dekki::Request &) {
            return dekki::Response{200, imageBytes(Qt::gray, "BMP", 64, 64)};
        };
        dekki::ImageCache cache(dir.filePath("cache"), transport);
        const QList<QUrl> sources{
            QUrl("https://i.pximg.net/img-master/a.bmp"),
            QUrl("https://i.pximg.net/img-master/b.bmp"),
            QUrl("https://i.pximg.net/img-master/c.bmp"),
            QUrl("https://i.pximg.net/img-master/d.bmp"),
            QUrl("https://i.pximg.net/img-master/e.bmp")};
        auto fetch = [&](const QUrl &source, QString *out) {
            int done = 0;
            cache.request(source, dekki::ImageCache::Tier::Thumbnail, 0, [&](QString ready) {
                *out = ready;
                ++done;
            });
            QTRY_COMPARE(done, 1);
        };
        QString paths[5];
        fetch(sources[0], &paths[0]);
        fetch(sources[1], &paths[1]);
        fetch(sources[2], &paths[2]);
        for (int i = 0; i < 3; ++i) QVERIFY(!paths[i].isEmpty());
        const qint64 oneFile = cache.usedBytes() / 3;
        QCOMPARE(oneFile * 3, cache.usedBytes());
        cache.setCapacityBytes(oneFile * 3);
        fetch(sources[3], &paths[3]);
        QVERIFY(!paths[3].isEmpty());
        QVERIFY(cache.usedBytes() <= cache.capacityBytes());
        QVERIFY(cache.cachedPath(sources[0]).isEmpty());
        QVERIFY(!cache.cachedPath(sources[1]).isEmpty());
        QVERIFY(!cache.cachedPath(sources[2]).isEmpty());
        QVERIFY(!cache.cachedPath(sources[3]).isEmpty());
        // Accessing B promotes it, so the next arrival evicts C rather than B.
        fetch(sources[1], &paths[1]);
        fetch(sources[4], &paths[4]);
        QVERIFY(!paths[4].isEmpty());
        QVERIFY(cache.usedBytes() <= cache.capacityBytes());
        QVERIFY(!cache.cachedPath(sources[1]).isEmpty());
        QVERIFY(cache.cachedPath(sources[2]).isEmpty());
        QVERIFY(!cache.cachedPath(sources[3]).isEmpty());
        QVERIFY(!cache.cachedPath(sources[4]).isEmpty());
        QCOMPARE(transport.requests.size(), 5);
    }
    void imageCacheNeverEvictsKeptWorks() {
        QTemporaryDir dir;
        ScriptedTransport transport;
        transport.handler = [](const dekki::Request &) {
            return dekki::Response{200, imageBytes(Qt::gray, "BMP", 64, 64)};
        };
        dekki::ImageCache cache(dir.filePath("cache"), transport);
        const QList<QUrl> sources{
            QUrl("https://i.pximg.net/img-master/kept.bmp"),
            QUrl("https://i.pximg.net/img-master/unprotected.bmp"),
            QUrl("https://i.pximg.net/user/avatar.bmp"),
            QUrl("https://i.pximg.net/img-master/newer.bmp"),
            QUrl("https://i.pximg.net/img-master/newest.bmp")};
        auto fetch = [&](const QUrl &source, qint64 workId, QString *out) {
            int done = 0;
            cache.request(source, dekki::ImageCache::Tier::Thumbnail, workId, [&](QString ready) {
                *out = ready;
                ++done;
            });
            QTRY_COMPARE(done, 1);
        };
        QString kept, unprotected, avatar, newer, newest;
        fetch(sources[0], 1, &kept);
        fetch(sources[1], 2, &unprotected);
        fetch(sources[2], 0, &avatar);
        QVERIFY(!kept.isEmpty() && !unprotected.isEmpty() && !avatar.isEmpty());
        const qint64 oneFile = cache.usedBytes() / 3;
        QCOMPARE(oneFile * 3, cache.usedBytes());

        // The Kept work is the oldest entry, yet it survives while the next
        // unprotected row is evicted to meet the cap.
        cache.setProtectedWorkIds({1});
        cache.setCapacityBytes(oneFile * 2);
        QVERIFY(!cache.cachedPath(sources[0]).isEmpty());
        QVERIFY(cache.cachedPath(sources[1]).isEmpty());
        QVERIFY(!cache.cachedPath(sources[2]).isEmpty());
        QVERIFY(cache.usedBytes() <= cache.capacityBytes());

        // A new arrival keeps skipping the protected oldest row.
        fetch(sources[3], 3, &newer);
        QVERIFY(!cache.cachedPath(sources[0]).isEmpty());
        QVERIFY(cache.cachedPath(sources[2]).isEmpty());
        QVERIFY(!cache.cachedPath(sources[3]).isEmpty());

        // Unkeeping it makes it evictable again.
        cache.setProtectedWorkIds({});
        fetch(sources[4], 4, &newest);
        QVERIFY(cache.cachedPath(sources[0]).isEmpty());
        QVERIFY(!cache.cachedPath(sources[3]).isEmpty());
        QVERIFY(!cache.cachedPath(sources[4]).isEmpty());

        // If only protected rows remain above the cap, the cap is exceeded on
        // purpose rather than purging Kept art.
        fetch(sources[0], 1, &kept);
        cache.setProtectedWorkIds({1});
        cache.setCapacityBytes(1);
        QVERIFY(!cache.cachedPath(sources[0]).isEmpty());
        QVERIFY(cache.usedBytes() > cache.capacityBytes());
    }
    void imageCacheMigratesMetadataWithoutWorkId() {
        QTemporaryDir dir;
        const QString cacheDir = dir.filePath("cache");
        QVERIFY(QDir().mkpath(cacheDir));
        const QString legacyPath = cacheDir + "/legacy-entry";
        const QByteArray legacy = imageBytes(Qt::gray, "BMP", 64, 64);
        {
            QFile file(legacyPath);
            QVERIFY(file.open(QIODevice::WriteOnly));
            QCOMPARE(file.write(legacy), qint64(legacy.size()));
        }
        {
            auto db = QSqlDatabase::addDatabase("QSQLITE", "legacy-cache");
            db.setDatabaseName(cacheDir + "/cache.sqlite");
            QVERIFY(db.open());
            QSqlQuery query(db);
            QVERIFY(query.exec("CREATE TABLE entries (key TEXT PRIMARY KEY, path TEXT NOT NULL, "
                               "bytes INTEGER NOT NULL, tier TEXT NOT NULL, last_used INTEGER NOT NULL, "
                               "palette_done INTEGER NOT NULL DEFAULT 0)"));
            QVERIFY(query.exec(QString("INSERT INTO entries(key,path,bytes,tier,last_used,palette_done) "
                                       "VALUES('legacy','%1',%2,'thumb',1,0)")
                                   .arg(legacyPath).arg(legacy.size())));
            db.close();
        }
        QSqlDatabase::removeDatabase("legacy-cache");
        ScriptedTransport transport;
        transport.handler = [](const dekki::Request &) {
            return dekki::Response{200, imageBytes(Qt::gray, "BMP", 64, 64)};
        };
        {
            dekki::ImageCache cache(cacheDir, transport);
            QVERIFY2(cache.storageError().isEmpty(), qPrintable(cache.storageError()));
            QCOMPARE(cache.usedBytes(), qint64(legacy.size()));
            QString path;
            int done = 0;
            cache.request(QUrl("https://i.pximg.net/img-master/fresh.bmp"),
                          dekki::ImageCache::Tier::Thumbnail, 7, [&](QString ready) {
                path = ready;
                ++done;
            });
            QTRY_COMPARE(done, 1);
            QVERIFY(!path.isEmpty());
            QCOMPARE(cache.usedBytes(), qint64(legacy.size() + QFileInfo(path).size()));
        }
        {
            auto db = QSqlDatabase::addDatabase("QSQLITE", "migrated-cache");
            db.setDatabaseName(cacheDir + "/cache.sqlite");
            QVERIFY(db.open());
            QSqlQuery info(db);
            QVERIFY(info.exec("PRAGMA table_info(entries)"));
            bool found = false;
            while (info.next()) {
                if (info.value(1).toString() == "work_id") found = true;
            }
            QVERIFY(found);
            db.close();
        }
        QSqlDatabase::removeDatabase("migrated-cache");
    }
    void imageCacheSeparatesTiersAndSharesInFlightDownloads() {
        QTemporaryDir dir;
        ScriptedTransport transport;
        transport.handler = [](const dekki::Request &) {
            return dekki::Response{200, imageBytes(Qt::blue)};
        };
        dekki::ImageCache cache(dir.filePath("cache"), transport);
        QSignalSpy palette(&cache, &dekki::ImageCache::paletteReady);
        const QUrl thumb("https://i.pximg.net/c/540x540_70/img-master/same.jpg");
        const QUrl full("https://i.pximg.net/img-master/same_master1200.jpg");
        const QUrl avatar("https://i.pximg.net/user/artist_170.jpg");
        int thumbWaiters = 0;
        cache.request(thumb, dekki::ImageCache::Tier::Thumbnail, 9, [&](QString path) {
            QVERIFY(!path.isEmpty());
            ++thumbWaiters;
        });
        cache.request(thumb, dekki::ImageCache::Tier::Thumbnail, 9, [&](QString path) {
            QVERIFY(!path.isEmpty());
            ++thumbWaiters;
        });
        QTRY_COMPARE(thumbWaiters, 2);
        QCOMPARE(transport.requests.size(), 1);
        QCOMPARE(palette.size(), 1);
        int fullDone = 0;
        cache.request(full, dekki::ImageCache::Tier::Full, 9, [&](QString path) {
            QVERIFY(!path.isEmpty());
            ++fullDone;
        });
        QTRY_COMPARE(fullDone, 1);
        QCOMPARE(transport.requests.size(), 2);
        QVERIFY(cache.cachedPath(thumb) != cache.cachedPath(full));
        int avatarDone = 0;
        cache.request(avatar, dekki::ImageCache::Tier::Avatar, 0, [&](QString path) {
            QVERIFY(!path.isEmpty());
            ++avatarDone;
        });
        QTRY_COMPARE(avatarDone, 1);
        QCOMPARE(transport.requests.size(), 3);
        // Avatars are not artwork and never grow the palette store.
        QCOMPARE(palette.size(), 1);
    }
    void blendedPalettesAverageTheVisibleArt() {
        const QVariantList first{QString("#ff0000"), QString("#0000ff")};
        const QVariantList second{QString("#00ff00"), QString("#0000ff")};
        const auto blended = dekki::blendPalettes({first, second});
        QCOMPARE(blended.size(), 2);
        QCOMPARE(blended[0].toString(), QString("#808000"));
        QCOMPARE(blended[1].toString(), QString("#0000ff"));
        QVariantList single;
        single.append(QVariant::fromValue(first));
        QCOMPARE(single.size(), 1);
        QCOMPARE(single.first().toList().size(), 2);
        QCOMPARE(dekki::blendPalettes(single), first);
        QVERIFY(dekki::blendPalettes({}).isEmpty());
        QVERIFY(dekki::blendPalettes({QVariantList{}}).isEmpty());
    }
    void paletteExtractionIsDeterministicAndIgnoresTransparency() {
        QImage image(40, 40, QImage::Format_ARGB32);
        image.fill(Qt::transparent);
        for (int y = 0; y < 40; ++y) {
            for (int x = 0; x < 40; ++x) {
                if (x < 30) image.setPixelColor(x, y, QColor("#3050c0"));
                else image.setPixelColor(x, y, QColor("#c03050"));
            }
        }
        const auto first = dekki::extractPalette(image);
        const auto second = dekki::extractPalette(image);
        QCOMPARE(first, second);
        QVERIFY(!first.isEmpty());
        QVERIFY(first.size() <= 5);
        const QColor dominant(first.first().toString());
        QVERIFY(dominant.blue() > dominant.red());
        QVERIFY(dekki::extractPalette(QImage()).isEmpty());
    }
};
QTEST_GUILESS_MAIN(CoreTest)
#include "core_test.moc"
