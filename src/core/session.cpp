#include "session.h"
#include <QCryptographicHash>
#include <QDateTime>
#include <QJsonDocument>
#include <QJsonObject>
#include <QPointer>
#include <QRandomGenerator>
#include <algorithm>

namespace dekki {
namespace {
// Public Pixiv mobile-client identifiers, not user credentials. Protocol references:
// docs/development/auth.md. User tokens never enter configuration or logs.
const QString clientId = QStringLiteral("MOBrBDS8blbauoSck0ZfDbtuzpyT");
const QString clientSecret = QStringLiteral("lsACyCD94FhDUtGTXi3QzcFE2uU1hqtDaKeqrdwj");
const QString callback = QStringLiteral("https://app-api.pixiv.net/web/v1/users/auth/pixiv/callback");
bool isCallback(const QUrl &url) {
    return url.scheme() == "https" && url.host() == "app-api.pixiv.net" &&
        url.path() == "/web/v1/users/auth/pixiv/callback" && url.userInfo().isEmpty() &&
        (url.port() == -1 || url.port() == 443);
}
}
Session::Session(Transport &t, TokenVault &v, QObject *p) : QObject(p), m_transport(t), m_vault(v) {
    m_refresh.setSingleShot(true);
    connect(&m_refresh, &QTimer::timeout, this, &Session::restore);
}
void Session::restore() {
    if (m_busy) return;
    m_busy = true; m_message.clear(); emit changed();
    const QPointer<Session> guard(this);
    const auto generation = m_generation;
    m_vault.load([guard, generation](QByteArray token, QString error) {
        if (!guard || guard->m_generation != generation) return;
        if (!error.isEmpty() || token.isEmpty()) {
            guard->m_busy = false;
            guard->m_access.clear();
            guard->m_message = error;
            emit guard->changed(); return;
        }
        QUrlQuery form;
        form.addQueryItem("grant_type", "refresh_token");
        form.addQueryItem("refresh_token", QString::fromUtf8(token));
        guard->exchange(form);
    });
}
void Session::beginLogin() {
    if (m_busy) return;
    QByteArray entropy(32, Qt::Uninitialized);
    for (auto &c : entropy) c = char(QRandomGenerator::system()->generate() & 0xff);
    m_verifier = entropy.toBase64(QByteArray::Base64UrlEncoding | QByteArray::OmitTrailingEquals);
    const auto challenge = QCryptographicHash::hash(m_verifier, QCryptographicHash::Sha256)
        .toBase64(QByteArray::Base64UrlEncoding | QByteArray::OmitTrailingEquals);
    QUrlQuery query;
    query.addQueryItem("code_challenge", QString::fromLatin1(challenge));
    query.addQueryItem("code_challenge_method", "S256");
    query.addQueryItem("client", "pixiv-android");
    m_loginUrl = QUrl("https://app-api.pixiv.net/web/v1/login");
    m_loginUrl.setQuery(query);
    m_message.clear(); emit changed();
}
bool Session::intercept(QUrl url) {
    if (!isCallback(url)) return false;
    submitCode(url.toString());
    return true;
}
void Session::submitCode(QString input) {
    if (m_busy) return;
    if (m_verifier.isEmpty()) { m_message = "Start a new login before entering its code."; emit changed(); return; }
    input = input.trimmed();
    QString code = input;
    if (input.contains("://")) {
        const QUrl url(input);
        if (!isCallback(url)) { m_message = "Paste the Pixiv callback URL or just its code."; emit changed(); return; }
        code = QUrlQuery(url).queryItemValue("code", QUrl::FullyDecoded);
    }
    if (code.isEmpty() || code.contains(QChar(' ')) || code.contains(QChar('\n'))) {
        m_message = "The login code is missing. Start a new login and try again."; emit changed(); return;
    }
    QUrlQuery form;
    form.addQueryItem("grant_type", "authorization_code");
    form.addQueryItem("code", code);
    form.addQueryItem("code_verifier", QString::fromLatin1(m_verifier));
    form.addQueryItem("redirect_uri", callback);
    form.addQueryItem("include_policy", "true");
    m_verifier.clear(); m_loginUrl.clear(); m_busy = true; emit changed();
    exchange(form);
}
void Session::cancelLogin() {
    if (m_busy) return;
    m_verifier.clear(); m_loginUrl.clear(); emit changed();
}
void Session::requireLogin() {
    ++m_generation;
    m_refresh.stop();
    m_access.clear();
    m_busy = false;
    beginLogin();
    m_message = "Your Pixiv session expired. Log in again to resume indexing. Your Decks are safe.";
    emit changed();
}
void Session::logout() {
    if (m_busy) return;
    ++m_generation;
    m_refresh.stop();
    m_access.clear(); m_verifier.clear(); m_loginUrl.clear();
    m_busy = true; m_message.clear(); emit changed();
    const QPointer<Session> guard(this);
    const auto generation = m_generation;
    m_vault.clear([guard, generation](QString error) {
        if (!guard || guard->m_generation != generation) return;
        guard->m_busy = false;
        guard->m_message = error;
        emit guard->changed();
    });
}
void Session::exchange(QUrlQuery form) {
    form.addQueryItem("client_id", clientId);
    form.addQueryItem("client_secret", clientSecret);
    form.addQueryItem("get_secure_url", "1");
    const auto time = QDateTime::currentDateTimeUtc().toString("yyyy-MM-ddTHH:mm:ss+00:00").toUtf8();
    const auto hash = QCryptographicHash::hash(time + "28c1fdd170a5204386cb1313c7077b34f83e4aaf4aa829ce78c231e05b0bae2c", QCryptographicHash::Md5).toHex();
    QByteArray body;
    for (const auto &[key, value] : form.queryItems(QUrl::FullyDecoded)) {
        if (!body.isEmpty()) body += '&';
        body += QUrl::toPercentEncoding(key) + '=' + QUrl::toPercentEncoding(value);
    }
    const QPointer<Session> guard(this);
    const auto generation = m_generation;
    m_transport.send({QUrl("https://oauth.secure.pixiv.net/auth/token"), "POST",
        body, {{"Content-Type","application/x-www-form-urlencoded"},
            {"X-Client-Time",time},{"X-Client-Hash",hash}}}, [guard, generation](Response response) {
        if (!guard || guard->m_generation != generation) return;
        const auto object = QJsonDocument::fromJson(response.body).object();
        const auto access = object["access_token"].toString().toUtf8();
        const auto refresh = object["refresh_token"].toString().toUtf8();
        if (response.networkError || response.status != 200 || access.isEmpty() || refresh.isEmpty()) {
            guard->m_busy = false; guard->m_access.clear();
            guard->m_message = "Could not restore the Pixiv session. Check your connection or start a new login.";
            emit guard->changed(); return;
        }
        const int seconds = std::clamp(object["expires_in"].toInt(3600), 60, 86400);
        guard->m_vault.save(refresh, [guard, generation, access, seconds](QString error) {
            if (!guard || guard->m_generation != generation) return;
            guard->m_busy = false;
            guard->m_message = error;
            if (error.isEmpty()) {
                guard->m_access = access;
                guard->m_refresh.start((seconds - 30) * 1000);
            } else {
                guard->m_access.clear();
            }
            emit guard->changed();
        });
    });
}
}
