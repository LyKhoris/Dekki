#include "imageprovider.h"
#include <QImageReader>
#include <QPointer>
#include <QTimer>
#include <algorithm>
#include <memory>

namespace dekki {
namespace {
class CachedImageResponse : public QQuickImageResponse {
public:
    CachedImageResponse(ImageCache *cache, QUrl source, ImageCache::Tier tier, qint64 workId,
                        QSize requestedSize)
        : m_path(std::make_shared<QString>()), m_requested(requestedSize) {
        if (!cache || !source.isValid()) {
            QTimer::singleShot(0, this, [this] { emit finished(); });
            return;
        }
        QPointer<CachedImageResponse> self(this);
        const auto path = m_path;
        // The provider is called from the scene-graph thread; hand the cache work
        // back to the thread that owns its database and transport.
        QMetaObject::invokeMethod(cache, [cache, self, path, source, tier, workId] {
            if (!self) return;
            cache->request(source, tier, workId, [self, path](QString ready) {
                *path = ready;
                if (self) emit self->finished();
            });
        }, Qt::QueuedConnection);
    }
    QQuickTextureFactory *textureFactory() const override {
        if (m_path->isEmpty()) return nullptr;
        QImageReader reader(*m_path);
        if (!reader.canRead()) return nullptr;
        const QSize original = reader.size();
        if (original.isValid()) {
            QSize target;
            if (m_requested.width() > 0 && m_requested.height() > 0) target = m_requested;
            else if (m_requested.width() > 0) target = QSize(m_requested.width(), original.height() * m_requested.width() / original.width());
            else if (m_requested.height() > 0) target = QSize(original.width() * m_requested.height() / original.height(), m_requested.height());
            if (target.isValid() && target != original) {
                target = target.expandedTo(QSize(1, 1));
                reader.setScaledSize(original.scaled(target, Qt::KeepAspectRatio));
            }
        }
        const QImage image = reader.read();
        if (image.isNull()) return nullptr;
        return QQuickTextureFactory::textureFactoryForImage(image);
    }

private:
    std::shared_ptr<QString> m_path;
    QSize m_requested;
};
} // namespace

ArtworkImageProvider::ArtworkImageProvider(ImageCache &cache, Resolver resolver)
    : m_cache(cache), m_resolver(std::move(resolver)) {}

QQuickImageResponse *ArtworkImageProvider::requestImageResponse(const QString &id, const QSize &requestedSize) {
    const auto parts = id.split('/');
    bool ok = false;
    const qint64 workId = parts.size() >= 2 && parts.size() <= 3 ? parts.at(1).toLongLong(&ok) : 0;
    if (!ok) return new CachedImageResponse(nullptr, {}, ImageCache::Tier::Thumbnail, 0, requestedSize);
    const QString kind = parts.at(0);
    const int page = parts.size() == 3 ? std::max(0, parts.at(2).toInt()) : 0;
    const auto tier = kind == "full" ? ImageCache::Tier::Full
                    : kind == "avatar" ? ImageCache::Tier::Avatar
                                       : ImageCache::Tier::Thumbnail;
    const QUrl source = m_resolver(workId, kind, page);
    return new CachedImageResponse(&m_cache, source, tier, workId, requestedSize);
}
} // namespace dekki
