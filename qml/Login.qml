import QtQuick
import QtWebEngine

WebEngineView {
    id: login
    // An unnamed, off-the-record profile keeps cookies, cache and OAuth redirects
    // in memory. Only the refresh token is persisted, through Secret Service.
    profile: WebEngineProfile { offTheRecord: true }
    url: session.loginUrl
    onNavigationRequested: function(request) {
        if (request.isMainFrame && session.intercept(request.url)) request.reject()
        else if (request.url.toString().startsWith("pixiv://")) request.reject()
    }
    onJavaScriptConsoleMessage: function(level, message, line, source) { /* Never log login-page data. */ }
    onNewWindowRequested: function(request) { login.acceptAsNewWindow(request) }
}
