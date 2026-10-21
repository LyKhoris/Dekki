# Pixiv session protocol

Rechecked against source on 2026-10-21. Live authorization, 2FA, captcha and
passkeys have not been observed for this rebuild.

Primary implementation references:

- [gallery-dl authorization](https://github.com/mikf/gallery-dl/blob/master/gallery_dl/extractor/oauth.py):
  PKCE challenge, mobile login endpoint, fixed callback and code exchange.
- [gallery-dl Pixiv client](https://github.com/mikf/gallery-dl/blob/master/gallery_dl/extractor/pixiv.py):
  public mobile client identifiers, timestamp/hash headers, token refresh,
  tag search and pagination.
- [Electron safeStorage](https://www.electronjs.org/docs/latest/api/safe-storage):
  asynchronous OS-protected credential encryption and Linux provider limitations.

The host in src/main creates a random PKCE verifier for the active attempt.
The ephemeral real-Pixiv login window has no preload, Node integration or
privileged bridge. It intercepts the exact HTTPS app-api.pixiv.net callback path,
exchanges the code immediately and destroys the window. No password grant exists.

Browser fallback reuses that attempt's verifier. The user captures the callback
URL or code in the browser Network panel and pastes it promptly; source guidance
places code lifetime around 30 seconds. Attempts expire after ten minutes.
Unrelated codes fail PKCE without clearing the library.

The public mobile client identifiers are protocol constants shared with existing
clients, not application-owned confidential secrets. Credentials must not appear
in SQLite, preferences, logs, screenshots, fixtures or issue comments.

The host writes only encrypted refresh-token bytes in the fresh app-data
namespace, using asynchronous safeStorage. Linux protection is checked using an asynchronous encryption/decryption probe.
The emitted ciphertext must use the protected v11 (Secret Service) or v12
(portal) format; v10 and unknown formats are rejected. The legacy synchronous
backend name is not used to judge the independent asynchronous provider. Storage failure leaves the
session unavailable with an actionable error. Access credentials live in backend
memory. Token rotation is persisted before the session becomes usable. Requests
refresh shortly before access expiry. Logout removes this session and preserves
Decks.

API requests are sequential and paced. Artwork requests have separate headers,
no access token, bounded concurrency and validated pximg.net destinations.
See [desktop implementation](desktop.md) for module boundaries and release limits.

The login window stays hidden until its page finishes loading. HTTP error
responses, network failures and a bounded timeout close that window and show a
plain-language retry dialog in Dekki. A remote HTTP 503 is not a successful login
page and must never be left visible as raw server HTML.

Implementation references for the protected Linux formats:
[Freedesktop provider](https://github.com/chromium/chromium/blob/main/components/os_crypt/async/browser/freedesktop_secret_key_provider.cc)
and [portal provider](https://github.com/chromium/chromium/blob/main/components/os_crypt/async/browser/secret_portal_key_provider.h).
