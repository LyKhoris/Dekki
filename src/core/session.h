#pragma once
#include "transport.h"
#include <QObject>
#include <QTimer>
#include <QUrlQuery>

namespace dekki {
class TokenVault {
public:
    using Loaded = std::function<void(QByteArray token, QString error)>;
    using Saved = std::function<void(QString error)>;
    virtual ~TokenVault() = default;
    virtual void load(Loaded done) = 0;
    virtual void save(QByteArray token, Saved done) = 0;
    virtual void clear(Saved done) { save({}, std::move(done)); }
};
class Session : public QObject {
    Q_OBJECT
    Q_PROPERTY(bool signedIn READ signedIn NOTIFY changed)
    Q_PROPERTY(bool busy READ busy NOTIFY changed)
    Q_PROPERTY(QUrl loginUrl READ loginUrl NOTIFY changed)
    Q_PROPERTY(QString message READ message NOTIFY changed)
public:
    Session(Transport &transport, TokenVault &vault, QObject *parent = nullptr);
    bool signedIn() const { return !m_access.isEmpty(); }
    bool busy() const { return m_busy; }
    QUrl loginUrl() const { return m_loginUrl; }
    QString message() const { return m_message; }
    QByteArray accessToken() const { return m_access; }
    Q_INVOKABLE void restore();
    Q_INVOKABLE void beginLogin();
    Q_INVOKABLE bool intercept(QUrl url);
    Q_INVOKABLE void submitCode(QString codeOrUrl);
    Q_INVOKABLE void cancelLogin();
    Q_INVOKABLE void logout();
    void requireLogin();
signals:
    void changed();
private:
    void exchange(QUrlQuery form);
    Transport &m_transport;
    TokenVault &m_vault;
    QByteArray m_access, m_verifier;
    QUrl m_loginUrl;
    QString m_message;
    QTimer m_refresh;
    bool m_busy = false;
    quint64 m_generation = 0;
};
}
