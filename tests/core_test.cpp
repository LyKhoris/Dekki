#include "core/deckcore.h"
#include "core/session.h"
#include <QUrlQuery>
#include <QFile>
#include <QSignalSpy>
#include <QTemporaryDir>
#include <QTest>
#include <QTimer>

class FakeTransport : public dekki::Transport {
public:
    dekki::Response response;
    dekki::Request last;
    void send(dekki::Request request, Completion done) override {
        last = std::move(request);
        QTimer::singleShot(0, [done, response = response] { done(response); });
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
        QSignalSpy ready(&core, &dekki::DeckCore::deckReady);
        QSignalSpy failed(&core, &dekki::DeckCore::failed);
        core.search("B + A", "test-access");
        QTRY_COMPARE(ready.size(), 1);
        const auto id = ready[0][0].toLongLong();
        core.search("A+B+A", "test-access");
        QTRY_COMPARE(ready.size(), 2);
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
            QVERIFY2(core.storageError().isEmpty(), qPrintable(core.storageError()));
            QSignalSpy ready(&core, &dekki::DeckCore::deckReady);
            core.search(QStringLiteral("初音ミク"), "test-access");
            QTRY_COMPARE(ready.size(), 1);
            deckId = ready.first().first().toLongLong();
            const auto works = core.works(deckId);
            QCOMPARE(works.size(), 3);
            QCOMPARE(works[0].toMap()["id"].toLongLong(), 303);
            QCOMPARE(works[1].toMap()["id"].toLongLong(), 202);
            QCOMPARE(works[2].toMap()["id"].toLongLong(), 101);
            QCOMPARE(core.decks().first().toMap()["name"].toString(), QStringLiteral("初音ミク"));
        }
        dekki::DeckCore reopened(dir.filePath("index.sqlite"), transport);
        QCOMPARE(reopened.decks().size(), 1);
        QCOMPARE(reopened.works(deckId).size(), 3);
        QCOMPARE(reopened.works(deckId).first().toMap()["title"].toString(), QStringLiteral("帰り道"));
    }
};
QTEST_GUILESS_MAIN(CoreTest)
#include "core_test.moc"
