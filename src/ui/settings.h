#pragma once
#include <QObject>
#include <QSettings>

namespace dekki {
class Settings : public QObject {
    Q_OBJECT
    Q_PROPERTY(int cacheGiB READ cacheGiB WRITE setCacheGiB NOTIFY changed)
    Q_PROPERTY(QString performance READ performance WRITE setPerformance NOTIFY changed)
    Q_PROPERTY(QString defaultSort READ defaultSort WRITE setDefaultSort NOTIFY changed)
public:
    explicit Settings(QString path = {}, QObject *parent = nullptr);
    int cacheGiB() const;
    QString performance() const;
    QString defaultSort() const;
    void setCacheGiB(int value);
    void setPerformance(QString value);
    void setDefaultSort(QString value);
signals:
    void changed();
private:
    QSettings m_store;
};
}
