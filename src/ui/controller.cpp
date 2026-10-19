#include "controller.h"
namespace dekki {
Controller::Controller(DeckCore &core, Session &session, QObject *parent)
    : QObject(parent), m_core(core), m_session(session) {
    m_message = core.storageError();
    reloadLibrary();
    connect(&core, &DeckCore::deckReady, this, [this](qint64 id) {
        m_busy = false; m_message.clear(); reloadLibrary(); openDeck(id);
    });
    connect(&core, &DeckCore::deckProgress, this, [this](qint64 id, int indexed, QString status) {
        m_busy = false; m_message.clear(); reloadLibrary();
        if (id == m_deckId) {
            m_artworks = m_core.works(id);
            m_indexedCount = indexed;
            m_deckStatus = status;
        }
        emit changed();
    });
    connect(&core, &DeckCore::deckFinished, this, [this](qint64 id, QString status) {
        m_busy = false; reloadLibrary();
        if (id == m_deckId) {
            m_artworks = m_core.works(id);
            m_indexedCount = m_artworks.size();
            m_deckStatus = status;
        }
        emit changed();
    });
    connect(&core, &DeckCore::failed, this, [this](QString message) {
        m_busy = false; m_message = message; emit changed();
    });
    connect(&session, &Session::changed, this, [this] {
        if (m_session.signedIn() && !m_session.busy() && !m_busy)
            m_core.resume(m_session.accessToken());
    });
}
void Controller::reloadLibrary() {
    m_library.clear();
    for (const auto &value : m_core.decks()) {
        auto deck = value.toMap();
        const auto works = m_core.works(deck["id"].toLongLong());
        if (!works.isEmpty()) deck["cover"] = works.first().toMap()["thumbnail"];
        m_library << deck;
    }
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
            m_artworks = m_core.works(id);
            m_indexedCount = m_artworks.size();
            emit changed(); return;
        }
    }
}
void Controller::home() {
    m_deckId = 0; m_artworks.clear(); m_deckName.clear();
    m_deckStatus.clear(); m_indexedCount = 0; emit changed();
}
} // namespace dekki
