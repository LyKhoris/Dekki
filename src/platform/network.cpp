#include "network.h"
#include <QNetworkDiskCache>
#include <QNetworkReply>
#include <QRandomGenerator>
#include <QStandardPaths>

namespace dekki {
NetworkTransport::NetworkTransport(QObject *parent) : QObject(parent) {
    m_pace.setSingleShot(true);
    connect(&m_pace, &QTimer::timeout, this, &NetworkTransport::next);
}
void NetworkTransport::send(Request request, Completion completion) {
    m_queue.enqueue({std::move(request), std::move(completion)});
    if (!m_active && !m_pace.isActive()) next();
}
void NetworkTransport::next() {
    if (m_active || m_queue.isEmpty()) return;
    m_active = true;
    auto pending = m_queue.dequeue();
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
        m_active = false;
        // One mobile API request at a time, with a conservative pause and jitter.
        m_pace.start(1050 + QRandomGenerator::global()->bounded(200));
        done(std::move(response));
    });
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
