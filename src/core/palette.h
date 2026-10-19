#pragma once
#include <QImage>
#include <QVariantList>

namespace dekki {
// Dominant colours, most populous first, as "#rrggbb" strings. Deterministic
// and cheap: the caller decodes a thumbnail once, at a small size, and stores
// the result. Never call this per frame.
QVariantList extractPalette(const QImage &image, int maxColors = 5);

// Blends cached artwork palettes into a small ambient palette. Slot i averages
// the i-th colour of every supplied palette, so the dominant colours dominate.
// Returns "#rrggbb" strings; empty when there is no art.
QVariantList blendPalettes(const QVariantList &palettes, int maxColors = 3);
} // namespace dekki
