> Retained protocol/network reference for the full desktop rebuild. Browser-only
> delivery was not selected. Links to old code point into the temporary reference
> folder; replace them with new implementation or primary protocol sources before
> that folder is deleted. No old code is a new-app dependency.

# Browser-only Dekki and Pixiv: feasibility

Research date: **2026-10-21**. This is a source review, not a live compatibility test. No authenticated requests, credential access, prototypes or benchmarks were performed. All withdrawn local stack-comparison results are excluded.

## Finding

A web interface is feasible, but **a static website/PWA that directly replaces Dekki's current native Pixiv transport and login is not an established solution**. Browser networking and cross-origin navigation impose concrete restrictions that native Qt networking/WebEngine do not have. Existing Pixiv browser projects route API, OAuth and image traffic through proxies. This conclusion follows from the browser rules and implementation evidence below; current Pixiv response headers remain unverified.

If keeping **local-first and no hosted backend** is a requirement, the practical web-shaped options are a browser extension, or a web interface backed by an installed local companion. A desktop wrapper using web UI is another way to retain native transport and login interception. A remotely hosted API/image proxy is feasible architecturally but changes the product's no-hosted-server promise. None of these transport choices establishes an animation-performance winner.

## What Dekki actually requires today

These are observations of repository source, not assumptions about everything Pixiv might permit:

| Requirement | Current source |
|---|---|
| Pixiv mobile PKCE login; `S256` verifier; exact Pixiv HTTPS callback; immediate token exchange | [Session](../../delete%20later/src/core/session.cpp), [auth protocol](../development/auth.md) |
| Callback is `https://app-api.pixiv.net/web/v1/users/auth/pixiv/callback`, intercepted by the embedded browser; it is not a localhost redirect | [Session callback validation](../../delete%20later/src/core/session.cpp), [auth protocol](../development/auth.md) |
| Token POST to `oauth.secure.pixiv.net/auth/token` with mobile client identifiers, `X-Client-Time`, `X-Client-Hash` and form data | [Session token exchange](../../delete%20later/src/core/session.cpp) |
| API calls use `Authorization: Bearer …`; transport supplies mobile app/version headers and Pixiv referrer | [API calls](../../delete%20later/src/core/deckcore.cpp), [network adapter](../../delete%20later/src/platform/network.cpp) |
| Artwork downloads supply `Referer: https://www.pixiv.net/`; image requests do not carry the access token | [Image cache](../../delete%20later/src/core/imagecache.cpp), [auth protocol](../development/auth.md) |
| Refresh tokens live in Linux Secret Service; decks/images/palettes persist locally | [Auth protocol](../development/auth.md), [image cache](../../delete%20later/src/core/imagecache.cpp) |

The relative code links above point to the existing repository sources; documentation analysis itself does not certify the external protocol's future stability.

## Browser rules verified against browser documentation

### Fetch and CORS

An ordinary site's JavaScript cannot read arbitrary cross-origin responses unless the remote server permits it through CORS. `Authorization`, `App-OS`, `App-Version`, `X-Client-Time` and `X-Client-Hash` are not CORS-safelisted request headers, so using them in cross-origin Fetch requires a successful preflight. The server must allow the requesting origin and required headers; merely setting request headers in application code does not grant permission. A form-encoded token request might avoid preflight if all non-safelisted headers were omitted, but its response still needs CORS permission before JavaScript can read it. [MDN CORS guide](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS).

`mode: "no-cors"` is not a workaround: it limits methods and headers and produces an opaque response whose body cannot be read. A service worker does not remove those Fetch restrictions; the documented header limitations explicitly apply to headers it adds. Thus it cannot turn an unreadable API response into usable JSON. [RequestInit modes](https://developer.mozilla.org/en-US/docs/Web/API/RequestInit#mode).

### Header control

`Referer`, `Origin`, `Cookie` and `Host` are forbidden request headers for ordinary page scripts. `User-Agent` is **no longer forbidden by the specification**, but Chrome still drops a manually supplied value from Fetch according to MDN's compatibility note. It would be inaccurate to claim every browser universally forbids changing User-Agent. [Forbidden request headers](https://developer.mozilla.org/en-US/docs/Glossary/Forbidden_request_header).

Fetch's `referrer` option accepts a **same-origin** URL, an empty string or `about:client`. A page on a Dekki domain cannot use it to claim it came from `https://www.pixiv.net/`. Referrer policy can reduce or omit referrer information; it cannot invent an unrelated site's origin. This is a verified browser rule. Whether particular pximg resources currently accept an absent referrer is a separate, unverified server-policy question. [RequestInit referrer](https://developer.mozilla.org/en-US/docs/Web/API/RequestInit#referrer).

### Fixed login callback and popup access

Opening a Pixiv login tab is allowed. Reading that tab's Pixiv-origin URL/document from a Dekki-origin page is restricted by the same-origin policy. The current native application's navigation interception therefore does not have an equivalent available to an ordinary third-party site. A popup does not grant cross-origin read access just because Dekki opened it. [Same-origin policy and cross-origin script access](https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/Same-origin_policy#cross-origin_script_api_access).

PKCE protects the code exchange; it does not grant access to a cross-origin callback or change CORS. Changing the current fixed callback to `https://dekki.example/callback` or localhost is not a supported step demonstrated by the examined mobile-client implementation. No source found establishes that these mobile client identifiers can register arbitrary Dekki redirect URLs. This is an evidence limit, not a claim that Pixiv could never offer a separately registered browser integration.

## What external Pixiv implementations actually establish

**gallery-dl — current source inspected October 21, 2026.** Mike Fährmann's Pixiv OAuth implementation builds the mobile PKCE URL, exchanges against the OAuth token endpoint with the fixed Pixiv callback, and explicitly asks the user to copy the authorization code from browser developer tools. This corroborates the current repository's protocol and demonstrates the manual-code route without assuming an ordinary website can intercept navigation. [OAuthPixiv implementation](https://github.com/mikf/gallery-dl/blob/master/gallery_dl/extractor/oauth.py#L372).

**mikf — gallery-dl maintainer, June 20, 2024 and May–July 2025.** The maintainer explains finding `callback?state=…` in the network list and later suggests an alternate token tool when the flow fails. User replies report difficulties finding the callback. This is firsthand evidence that manual browser-code acquisition is a real workflow with usability friction; it does not certify current login challenges or redirect behavior in every browser. [Discussion #5754](https://github.com/mikf/gallery-dl/discussions/5754).

**adefirmanf — pixiv-app-api, July 26, 2018.** The reporter includes a browser error for `app-api.pixiv.net/v1/search/illust`: its preflight response lacked `Access-Control-Allow-Origin` and returned 404. This is concrete historical evidence for the actual App API, rather than a generic CORS guess. **It is eight years old and does not establish today's headers.** [Issue #7](https://github.com/akameco/pixiv-app-api/issues/7).

**asadahimeka — Pixiv Viewer, current source inspected October 21, 2026.** The browser project's environment template separately configures a pximg image proxy, an OAuth proxy and an App API proxy, with explicit mappings from the original Pixiv hosts. Its associated Pxve API implementation documents image, API and CORS-proxy endpoints. This demonstrates how an actual web client handles the integration. It is implementation evidence, not proof that every direct request is impossible today. [Viewer configuration](https://github.com/asadahimeka/pixiv-viewer-app/blob/main/.env.example), [Pxve API's own documentation](https://github.com/asadahimeka/pxve-api/blob/main/README.en.md).

**upbit / PixivPy — current source inspected October 21, 2026.** The client's image-download method explicitly supplies a Pixiv `Referer`, while authenticated API calls use the mobile header/Bearer-token pattern. This is first-party source evidence for the established client convention, not an exhaustive live measurement of pximg's accept/reject rules. [Download implementation](https://github.com/upbit/pixivpy/blob/master/pixivpy3/api.py), [App API implementation](https://github.com/upbit/pixivpy/blob/master/pixivpy3/aapi.py).

### Current server behavior that remains unknown

No direct authenticated or unauthenticated endpoint probes were performed for this report. Current CORS headers on **App API search**, **OAuth code/refresh responses**, and **pximg variants** are therefore unknown. Historical issues and proxy implementations make direct-browser support a poor assumption, but do not prove universal CORS absence as of this date. No official Pixiv promise of arbitrary third-party browser-origin access was found in the examined sources.

## Image display and artwork-derived palettes are different capabilities

An ordinary `<img>` can generally display a cross-origin image without CORS if the remote server accepts the request. That does not give JavaScript access to the pixels. Drawing a non-CORS image into canvas taints it; pixel reads and exports then throw `SecurityError`. Setting `crossorigin="anonymous"` requests CORS permission; it does not create that permission on the image server. [Image-element cross-origin behavior](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/img#crossorigin), [canvas pixel access](https://developer.mozilla.org/en-US/docs/Web/HTML/How_to/CORS_enabled_image).

Consequently, seeing a Pixiv image on screen would not by itself establish that Dekki can extract its palette, decode its bytes for custom processing, or reliably maintain its own transformed offline copies. A service worker can cache opaque responses for display, but that does not make their contents readable. A proxy/helper/extension can instead obtain the bytes and supply them through a permitted origin or return already-derived palettes. This is an architectural inference from the documented restrictions. [Opaque response behavior](https://developer.mozilla.org/en-US/docs/Web/API/RequestInit#mode).

Also, cross-origin embedding is only a browser default: resource servers can restrict no-CORS embedding with Cross-Origin-Resource-Policy. No claim is made that pximg currently sets a particular CORP value. [CORP documentation](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Cross-Origin-Resource-Policy).

## Viable deployment choices

| Choice | How it addresses Pixiv access | Product implications |
|---|---|---|
| **Ordinary static site/PWA, direct to Pixiv** | Requires working remote CORS, acceptable browser-generated headers, and a login handoff the site can receive. Those conditions are not established. | Easiest deployment if possible, but cannot presently promise the current complete integration. A PWA installation does not confer extension/native privileges. |
| **Browser extension with its own UI** | Extension-origin background/UI code can make cross-origin requests with host permissions. Navigation APIs can observe the fixed callback. Header modification requires the relevant extension APIs/permissions. | Can retain a no-hosted-backend design, but requires extension installation, browser-specific packaging/permission handling and a resumable indexing lifecycle. |
| **Web UI plus installed local companion** | Native networking performs Pixiv calls, controls headers and returns bytes/palettes to the web interface; companion can retain the keyring, SQLite and disk cache. | Preserves no hosted backend and local data. Still requires per-OS companion installation. A same-origin UI served by that companion simplifies browser-to-companion access. |
| **Hosted API/image proxy plus web UI** | Backend handles external networking and exposes browser-compatible responses. | Adds hosted infrastructure, image bandwidth/availability costs and server exposure to user-authorized API traffic. Local-first storage can remain, but no-hosted-server cannot. |
| **Web UI in a desktop wrapper** | Native bridge/networking and a suitable login surface preserve capabilities outside page Fetch. | Reuses web UI across desktop OSes while retaining application distribution; it is not browser-only. |

### Extension details

Chrome documents the cross-origin privilege for **extension service workers or extension pages** with `host_permissions`; **content scripts remain subject to the page's cross-origin rules**. This distinction matters if the extension is only a helper for a website. [Extension networking](https://developer.chrome.com/docs/extensions/develop/concepts/network-requests).

Navigation observation and declarative request/response-header modification are explicit privileged extension capabilities. A design could observe the exact Pixiv callback and complete the associated PKCE attempt. That is a proposal based on the API contracts, not a verified Pixiv extension login implementation. Chrome's standard `identity.launchWebAuthFlow` expects a `chromiumapp.org` completion URL, so it should not be assumed to work unchanged with this fixed Pixiv callback. [webNavigation](https://developer.chrome.com/docs/extensions/reference/api/webNavigation), [declarativeNetRequest](https://developer.chrome.com/docs/extensions/reference/api/declarativeNetRequest), [identity API](https://developer.chrome.com/docs/extensions/reference/api/identity).

Extensions also need durable indexing state: Chrome's extension service workers may terminate after idle/request limits and lose global variables. An extension's permissions solve access, not indefinite background execution. Cross-browser and mobile support need their own product compatibility decisions; this report does not assume desktop extension APIs are available uniformly on phones. [Service-worker lifecycle](https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle).

### Local companion details

**A local HTTP proxy alone does not solve the fixed login callback.** Keep an embedded native login/interception surface, use an extension to capture the callback, or retain the manual same-attempt code transfer. Merely listening on localhost will not receive a redirect whose URL remains on Pixiv's domain. This follows from the fixed callback source above.

Serving UI and companion API together from a stable local origin avoids a public site's cross-origin request to localhost. A hosted frontend calling a local service instead must account for CORS and browser local-network permissions. Chrome's **Chris Thompson**, June 9, 2025, updated September 29, explains the Local Network Access permission rollout and explicitly includes software on localhost. This is current browser integration work, not a reason to open the companion broadly to the network. [Chrome's LNA announcement](https://developer.chrome.com/blog/local-network-access).

### Persistence and credentials

Browsers support IndexedDB, Cache API and OPFS, so local-first browser storage is viable. Quotas, best-effort eviction and persistence grants differ between browsers; offline Deck downloads need an explicit storage/eviction design. An installed companion can retain the existing disk/SQLite approach. [Browser storage quotas and eviction](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria).

The existing Linux Secret Service token-vault design is also an integration choice that a browser version would need to replace or retain through a companion. This report does not equate ordinary script-readable origin storage with an OS credential vault. The current promise is documented in [Dekki's auth protocol](../development/auth.md).

## Recommendation

Decide the access/deployment model before selecting a web animation framework. **For a web UI while retaining local-first and no hosted backend, a local companion is the closest architectural fit to the existing core; an extension is the alternative if browser installation is preferable to a native companion.** Both need a deliberate login handoff. If the goal is a frictionless website on any desktop or phone, accepting a hosted backend/proxy is the more direct architecture, with login still requiring a supported callback strategy.

This recommendation is based on browser capability boundaries and existing Pixiv clients. It does not claim every direct Pixiv request fails today, and it does not require restarting the discarded stack benchmark suite.
