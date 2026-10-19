#include "palette.h"
#include <QHash>
#include <algorithm>

namespace dekki {
namespace {
constexpr int kSampleEdge = 48;
constexpr int kMinimumDistanceSquared = 30 * 30;

struct Bucket {
    qint64 count = 0;
    qint64 red = 0, green = 0, blue = 0;
};
} // namespace

QVariantList extractPalette(const QImage &image, int maxColors) {
    if (image.isNull() || maxColors <= 0) return {};
    QImage sample = image;
    if (sample.width() > kSampleEdge || sample.height() > kSampleEdge) {
        sample = sample.scaled(kSampleEdge, kSampleEdge, Qt::KeepAspectRatio, Qt::SmoothTransformation);
    }
    sample = sample.convertToFormat(QImage::Format_ARGB32);

    QHash<int, Bucket> histogram;
    for (int y = 0; y < sample.height(); ++y) {
        const auto *line = reinterpret_cast<const QRgb *>(sample.constScanLine(y));
        for (int x = 0; x < sample.width(); ++x) {
            const QColor colour = QColor::fromRgba(line[x]);
            if (colour.alpha() < 128) continue;
            const int key = ((colour.red() >> 4) << 8) | ((colour.green() >> 4) << 4) | (colour.blue() >> 4);
            auto &bucket = histogram[key];
            ++bucket.count;
            bucket.red += colour.red();
            bucket.green += colour.green();
            bucket.blue += colour.blue();
        }
    }

    QList<QPair<int, Bucket>> ranked;
    ranked.reserve(histogram.size());
    for (auto it = histogram.constBegin(); it != histogram.constEnd(); ++it) ranked << qMakePair(it.key(), it.value());
    std::sort(ranked.begin(), ranked.end(), [](const auto &left, const auto &right) {
        if (left.second.count != right.second.count) return left.second.count > right.second.count;
        return left.first < right.first;
    });

    QVariantList colours;
    QList<QColor> chosen;
    for (const auto &[key, bucket] : ranked) {
        Q_UNUSED(key);
        if (bucket.count == 0) continue;
        const QColor colour(int(bucket.red / bucket.count), int(bucket.green / bucket.count),
                            int(bucket.blue / bucket.count));
        bool distinct = true;
        for (const auto &existing : chosen) {
            const int dr = existing.red() - colour.red();
            const int dg = existing.green() - colour.green();
            const int db = existing.blue() - colour.blue();
            if (dr * dr + dg * dg + db * db < kMinimumDistanceSquared) { distinct = false; break; }
        }
        if (!distinct) continue;
        chosen << colour;
        colours << colour.name(QColor::HexRgb);
        if (colours.size() >= maxColors) break;
    }
    return colours;
}
QVariantList blendPalettes(const QVariantList &palettes, int maxColors) {
    if (maxColors <= 0) return {};
    QList<qint64> red, green, blue;
    QList<int> counts;
    for (const auto &value : palettes) {
        const auto palette = value.toList();
        const int slotCount = std::min<int>(palette.size(), maxColors);
        for (int slot = 0; slot < slotCount; ++slot) {
            const QColor colour(palette.at(slot).toString());
            if (!colour.isValid()) continue;
            while (red.size() <= slot) { red << 0; green << 0; blue << 0; counts << 0; }
            red[slot] += colour.red();
            green[slot] += colour.green();
            blue[slot] += colour.blue();
            ++counts[slot];
        }
    }
    QVariantList blended;
    for (int slot = 0; slot < counts.size(); ++slot) {
        if (counts.at(slot) == 0) continue;
        const QColor colour(int((red.at(slot) + counts.at(slot) / 2) / counts.at(slot)),
                            int((green.at(slot) + counts.at(slot) / 2) / counts.at(slot)),
                            int((blue.at(slot) + counts.at(slot) / 2) / counts.at(slot)));
        blended << colour.name(QColor::HexRgb);
    }
    return blended;
}
} // namespace dekki
