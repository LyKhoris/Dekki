#pragma once
#include "transport.h"
#include <QObject>
#include <QSqlDatabase>
#include <QVariantList>

namespace dekki {
class DeckCore : public QObject {
    Q_OBJECT
public:
    DeckCore(QString databasePath, Transport &transport, QObject *parent = nullptr);
    ~DeckCore() override;
    void search(QString tags, QByteArray accessToken);
    QVariantList decks() const;
    QVariantList works(qint64 deckId) const;
    QString storageError() const { return m_storageError; }
signals:
    void deckReady(qint64 deckId);
    void failed(QString message);
private:
    Transport &m_transport;
    QSqlDatabase m_db;
    QString m_connection, m_storageError;
    bool m_searching = false;
};
}
