# Pixiv session protocol

The native implementation uses Pixiv's mobile login with PKCE (SHA-256), then
exchanges the callback code immediately. There is no password grant. Pixiv's
callback domain is fixed; it is not a localhost redirect.

Protocol references checked on 2026-10-19:

- [gallery-dl's Pixiv authorization flow](https://github.com/mikf/gallery-dl/blob/master/gallery_dl/extractor/oauth.py): login endpoint, PKCE parameters, fixed redirect URI, and code exchange.
- [gallery-dl's mobile client](https://github.com/mikf/gallery-dl/blob/master/gallery_dl/extractor/pixiv.py): public mobile-client identifiers, refresh endpoint, request headers, and timestamp hash.
- [Qt's off-the-record profile](https://doc.qt.io/qt-6/qml-qtwebengine-webengineprofile.html#offTheRecord-prop): cookies, cache, and browser storage remain in memory.
- [Qt navigation requests](https://doc.qt.io/qt-6/qml-qtwebengine-webenginenavigationrequest.html): reject the exact Pixiv callback before navigation.

The public mobile-client identifiers are protocol constants shared with existing
clients, not an application-owned confidential secret. User credentials are never
configuration values. Real tokens must not be copied into fixtures, screenshots,
issue comments, terminal output, or logs.

`Session` uses the same transport seam as the data core. Its other external seam
is `TokenVault`; the Linux adapter invokes `secret-tool` without a shell. Refresh
tokens travel through stdin and are stored under the Secret Service attributes
`application=dekki`, `credential=pixiv-refresh`. Process output is captured, never
forwarded. Keyring storage failure leaves the app signed out, with an error.

Access tokens remain in memory. On launch the keyring refresh token obtains a
new access token; rotated refresh tokens are saved before the session becomes
available. A timer refreshes shortly before expiry. Failure leaves saved Decks
intact and asks the user to reconnect. There is no plaintext-token fallback.

The embedded browser has no QML bridge exposed to remote JavaScript. Its profile
is off the record and the view is destroyed after the code is captured. Only the
exact HTTPS Pixiv callback host/path is accepted, with a verifier generated for
the current login attempt. The manual fallback accepts either that URL or a raw
code from the same attempt. Certificate checks are never bypassed.

API requests are sequential and paced, with timeouts and no disk HTTP cache.
Artwork requests use a separate network manager with Pixiv's image Referer and a
bounded disk cache; access tokens are never attached to artwork requests.

Live 2FA, captcha and passkey behavior must be verified with the account owner.
An embedded Chromium view alone is not evidence that every challenge succeeds.
