#pragma once
#include "core/deckcore.h"
#include "core/session.h"
#include <QObject>
namespace dekki {
class Controller : public QObject {
    Q_OBJECT
    Q_PROPERTY(QVariantList library READ library NOTIFY changed)
    Q_PROPERTY(QVariantList artworks READ artworks NOTIFY changed)
    Q_PROPERTY(QString deckName READ deckName NOTIFY changed)
    Q_PROPERTY(QString message READ message NOTIFY changed)
    Q_PROPERTY(bool busy READ busy NOTIFY changed)
    Q_PROPERTY(bool inDeck READ inDeck NOTIFY changed)
    Q_PROPERTY(int indexedCount READ indexedCount NOTIFY changed)
    Q_PROPERTY(QString deckStatus READ deckStatus NOTIFY changed)
public:
    Controller(DeckCore &core, Session &session, QObject *parent = nullptr);
    QVariantList library() const { return m_library; }
    QVariantList artworks() const { return m_artworks; }
    QString deckName() const { return m_deckName; }
    QString message() const { return m_message; }
    bool busy() const { return m_busy; }
    int indexedCount() const { return m_indexedCount; }
    QString deckStatus() const { return m_deckStatus; }
    bool inDeck() const { return m_deckId != 0; }
    Q_INVOKABLE void search(QString tags);
    Q_INVOKABLE void openDeck(qint64 id);
    Q_INVOKABLE void home();
private:
    void reloadLibrary();
signals:
    void changed();
private:
    DeckCore &m_core;
    Session &m_session;
    QVariantList m_library, m_artworks;
    QString m_deckName, m_message, m_deckStatus;
    qint64 m_deckId = 0;
    int m_indexedCount = 0;
    bool m_busy = false;
};
}
