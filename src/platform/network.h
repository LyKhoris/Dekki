#pragma once
#include "core/transport.h"
#include <QNetworkAccessManager>
#include <QQmlNetworkAccessManagerFactory>
#include <QQueue>
#include <QTimer>

namespace dekki {
class NetworkTransport : public QObject, public Transport {
public:
    explicit NetworkTransport(QObject *parent = nullptr);
    void send(Request request, Completion completion) override;
private:
    void next();
    struct Pending { Request request; Completion completion; };
    QNetworkAccessManager m_network;
    QQueue<Pending> m_queue;
    QTimer m_pace;
    bool m_active = false;
};
class ImageNetworkFactory : public QQmlNetworkAccessManagerFactory {
public:
    QNetworkAccessManager *create(QObject *parent) override;
};
}
