#pragma once
#include <QByteArray>
#include <QList>
#include <QUrl>
#include <functional>

namespace dekki {
struct Request {
    QUrl url;
    QByteArray method = "GET";
    QByteArray body;
    QList<QPair<QByteArray, QByteArray>> headers;
};
struct Response {
    int status = 0;
    QByteArray body;
    bool networkError = false;
};
class Transport {
public:
    using Completion = std::function<void(Response)>;
    virtual ~Transport() = default;
    // Completions run on the caller's event loop. Transport outlives its callers.
    virtual void send(Request request, Completion completion) = 0;
};
}
