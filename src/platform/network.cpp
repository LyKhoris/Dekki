#include "network.h"
#include <QNetworkDiskCache>
#include <QNetworkReply>
#include <QRandomGenerator>
#include <QStandardPaths>
#include <algorithm>

namespace dekki {
NetworkTransport::NetworkTransport(QObject *parent) : QObject(parent) {
    m_pace.setSingleShot(true);
    connect(&m_pace, &QTimer::timeout, this, &NetworkTransport::next);
}
void NetworkTransport::send(Request request, Completion completion) {
    m_queue.enqueue({std::move(request), std::move(completion)});
    if (m_active < m_maxConcurrent && !m_pace.isActive()) next();
}
void NetworkTransport::next() {
    while (m_active < m_maxConcurrent && !m_queue.isEmpty()) {
        auto pending = m_queue.dequeue();
        ++m_active;
        QNetworkRequest request(pending.request.url);
        request.setTransferTimeout(30000);
        request.setAttribute(QNetworkRequest::RedirectPolicyAttribute, QNetworkRequest::SameOriginRedirectPolicy);
        request.setAttribute(QNetworkRequest::CacheLoadControlAttribute, QNetworkRequest::AlwaysNetwork);
        request.setAttribute(QNetworkRequest::CacheSaveControlAttribute, false);
        request.setRawHeader("User-Agent", "PixivAndroidApp/5.0.234 (Android 11; Pixel 5)");
        request.setRawHeader("App-OS", "android");
        request.setRawHeader("App-OS-Version", "11");
        request.setRawHeader("App-Version", "5.0.234");
        request.setRawHeader("Referer", "https://app-api.pixiv.net/");
        for (const auto &[name, value] : pending.request.headers) request.setRawHeader(name, value);
        auto *reply = pending.request.method == "POST" ? m_network.post(request, pending.request.body) : m_network.get(request);
        connect(reply, &QNetworkReply::readyRead, reply, [reply] {
            if (reply->bytesAvailable() > 16 * 1024 * 1024) reply->abort();
        });
        connect(reply, &QNetworkReply::finished, this, [this, reply, done = std::move(pending.completion)] {
            Response response{reply->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt(),
                reply->readAll(), reply->error() != QNetworkReply::NoError};
            reply->deleteLater();
            --m_active;
            // API traffic stays one request at a time, with a conservative pause
            // and jitter; image traffic runs without pacing.
            if (m_pacingMs != 0 && m_active == 0) {
                const int pacing = m_pacingMs > 0 ? m_pacingMs : 1050;
                const int jitter = m_pacingMs > 0 ? 0 : QRandomGenerator::global()->bounded(200);
                m_pace.start(pacing + jitter);
            } else {
                next();
            }
            done(std::move(response));
        });
    }
}
namespace {
class ImageNetwork : public QNetworkAccessManager {
public:
    explicit ImageNetwork(QObject *parent) : QNetworkAccessManager(parent) {
        auto *disk = new QNetworkDiskCache(this);
        disk->setCacheDirectory(QStandardPaths::writableLocation(QStandardPaths::CacheLocation) + "/thumbnails");
        disk->setMaximumCacheSize(256 * 1024 * 1024);
        setCache(disk);
    }
protected:
    QNetworkReply *createRequest(Operation op, const QNetworkRequest &original, QIODevice *out) override {
        auto request = original;
        request.setRawHeader("Referer", "https://www.pixiv.net/");
        request.setTransferTimeout(30000);
        request.setAttribute(QNetworkRequest::CacheLoadControlAttribute, QNetworkRequest::PreferCache);
        request.setAttribute(QNetworkRequest::RedirectPolicyAttribute, QNetworkRequest::NoLessSafeRedirectPolicy);
        return QNetworkAccessManager::createRequest(op, request, out);
    }
};
}
QNetworkAccessManager *ImageNetworkFactory::create(QObject *parent) { return new ImageNetwork(parent); }
}
