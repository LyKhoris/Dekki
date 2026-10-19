#pragma once
#include "core/session.h"
#include <QObject>
namespace dekki {
// Uses the system Secret Service through secret-tool. Secrets travel over stdin,
// never in process arguments, shell commands, app settings or the SQLite index.
class SystemKeyring : public QObject, public TokenVault {
public:
    explicit SystemKeyring(QObject *parent = nullptr) : QObject(parent) {}
    void load(Loaded done) override;
    void save(QByteArray token, Saved done) override;
    void clear(Saved done) override;
private:
    void run(QStringList arguments, QByteArray input, std::function<void(int, QByteArray)> done);
};
}
