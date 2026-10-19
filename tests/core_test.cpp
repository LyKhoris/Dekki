#include "core/deckcore.h"
#include "core/session.h"
#include <QDate>
#include <QFile>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QSignalSpy>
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

static QJsonObject work(qint64 id, int bookmarks)
{
    return QJsonObject{{"id", id}, {"title", QString("Work %1").arg(id)},
        {"total_bookmarks", bookmarks}, {"width", 600}, {"height", 900}, {"page_count", 1},
        {"user", QJsonObject{{"name", "Artist"}}},
        {"image_urls", QJsonObject{{"medium", "https://i.pximg.net/img-master/x.jpg"}}}};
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
};
QTEST_GUILESS_MAIN(CoreTest)
#include "core_test.moc"
