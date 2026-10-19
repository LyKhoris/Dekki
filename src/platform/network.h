#pragma once
#include "core/transport.h"
#include <QNetworkAccessManager>
#include <QQmlNetworkAccessManagerFactory>
#include <QQueue>
#include <QTimer>
#include <algorithm>

namespace dekki {
class NetworkTransport : public QObject, public Transport {
public:
    explicit NetworkTransport(QObject *parent = nullptr);
    void send(Request request, Completion completion) override;
    // API traffic stays at one paced request; image traffic runs a few in parallel.
    void setPacingMs(int milliseconds) { m_pacingMs = milliseconds; }
    void setMaxConcurrent(int count) { m_maxConcurrent = std::max(1, count); }
private:
    void next();
    struct Pending { Request request; Completion completion; };
    QNetworkAccessManager m_network;
    QQueue<Pending> m_queue;
    QTimer m_pace;
    int m_pacingMs = -1;
    int m_maxConcurrent = 1;
    int m_active = 0;
};
class ImageNetworkFactory : public QQmlNetworkAccessManagerFactory {
public:
    QNetworkAccessManager *create(QObject *parent) override;
};
}
