#pragma once
#include "core/imagecache.h"
#include <QQuickAsyncImageProvider>
#include <functional>

namespace dekki {
// Serves `image://dekki/<kind>/<workId>` from the disk cache, fetching through
// the ImageCache when needed. Kinds: thumb (grid), full (zoom/download), avatar.
class ArtworkImageProvider : public QQuickAsyncImageProvider {
public:
    using Resolver = std::function<QUrl(qint64 workId, const QString &kind)>;
    ArtworkImageProvider(ImageCache &cache, Resolver resolver);
    QQuickImageResponse *requestImageResponse(const QString &id, const QSize &requestedSize) override;
private:
    ImageCache &m_cache;
    Resolver m_resolver;
};
} // namespace dekki
