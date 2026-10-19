#include "settings.h"
#include <QDir>
#include <QStandardPaths>

namespace dekki {
Settings::Settings(QString path, QObject *parent)
    : QObject(parent), m_store(path.isEmpty()
        ? QStandardPaths::writableLocation(QStandardPaths::AppConfigLocation) + "/settings.ini" : path,
        QSettings::IniFormat) {}
int Settings::cacheGiB() const { return qBound(1, m_store.value("cacheGiB", 2).toInt(), 100); }
QString Settings::performance() const {
    const auto value = m_store.value("performance", "auto").toString();
    return QStringList{"auto", "accent"}.contains(value) ? value : "auto";
}
QString Settings::defaultSort() const {
    const auto value = m_store.value("defaultSort", "popular").toString();
    return QStringList{"popular", "newest", "oldest", "views"}.contains(value) ? value : "popular";
}
void Settings::setCacheGiB(int value) {
    if (value < 1 || value > 100 || value == cacheGiB()) return;
    m_store.setValue("cacheGiB", value); m_store.sync(); emit changed();
}
void Settings::setPerformance(QString value) {
    if (!QStringList{"auto", "accent"}.contains(value) || value == performance()) return;
    m_store.setValue("performance", value); m_store.sync(); emit changed();
}
void Settings::setDefaultSort(QString value) {
    if (!QStringList{"popular", "newest", "oldest", "views"}.contains(value) || value == defaultSort()) return;
    m_store.setValue("defaultSort", value); m_store.sync(); emit changed();
}
}
