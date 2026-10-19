#include "keyring.h"
#include <QProcess>
#include <QTimer>
#include <memory>
namespace dekki {
void SystemKeyring::run(QStringList arguments, QByteArray input, std::function<void(int, QByteArray)> done) {
    auto *process = new QProcess(this);
    auto *timeout = new QTimer(process);
    timeout->setSingleShot(true);
    // Neither stderr nor stdout is forwarded to the terminal.
    process->setProcessChannelMode(QProcess::SeparateChannels);
    connect(timeout, &QTimer::timeout, process, [process] { process->kill(); });
    auto completed = std::make_shared<bool>(false);
    auto finish = [process, done = std::move(done), completed](int exitCode) {
        if (*completed) return;
        *completed = true;
        const auto output = process->readAllStandardOutput();
        process->deleteLater();
        done(exitCode, output);
    };
    connect(process, &QProcess::errorOccurred, process, [finish](QProcess::ProcessError error) {
        if (error == QProcess::FailedToStart) finish(-1);
    });
    connect(process, &QProcess::finished, process, [finish](int code, QProcess::ExitStatus status) {
        finish(status == QProcess::NormalExit ? code : -1);
    });
    connect(process, &QProcess::started, process, [process, input = std::move(input)] {
        if (!input.isEmpty()) process->write(input);
        process->closeWriteChannel();
    });
    process->start("secret-tool", arguments);
    timeout->start(30000);
}
void SystemKeyring::load(Loaded done) {
    run({"lookup", "application", "dekki", "credential", "pixiv-refresh"}, {},
        [done](int code, QByteArray output) {
            if (code == 0) done(output.trimmed(), {});
            else if (code == 1 && output.isEmpty()) done({}, {}); // No saved session.
            else done({}, "Could not read the system keyring. Unlock it and try logging in again.");
        });
}
void SystemKeyring::save(QByteArray token, Saved done) {
    run({"store", "--label=Dekki Pixiv session", "application", "dekki", "credential", "pixiv-refresh"},
        token + '\n', [done](int code, QByteArray) {
            done(code == 0 ? QString() : QStringLiteral("Could not save the session in the system keyring. Unlock it and log in again."));
        });
}
void SystemKeyring::clear(Saved done) {
    run({"clear", "application", "dekki", "credential", "pixiv-refresh"}, {},
        [done](int code, QByteArray) {
            done(code == 0 ? QString() : QStringLiteral("Could not remove the saved Pixiv session. Unlock the system keyring and try logging out again."));
        });
}

}
