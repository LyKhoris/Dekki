#pragma once
#include <QImage>
#include <QVariantList>

namespace dekki {
// Dominant colours, most populous first, as "#rrggbb" strings. Deterministic
// and cheap: the caller decodes a thumbnail once, at a small size, and stores
// the result. Never call this per frame.
QVariantList extractPalette(const QImage &image, int maxColors = 5);
} // namespace dekki
