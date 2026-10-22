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

## Tag artwork totals

Mobile `/v2/search/autocomplete` supplies tag names, but its observed response has
no artwork totals. Suggestions therefore use Pixiv's public search overview:
`https://www.pixiv.net/ajax/search/top/{encoded-tag}` with `word`,
`s_mode=s_tag_full`, `mode=all` and `lang=en`. Its `body.illust.total` and
`body.manga.total` are added; `novel` and `collection` are excluded. These are
Pixiv's anonymous accessible illustration/manga totals, not a promise to count
account-restricted works. No app bearer token or browser cookies are sent to the
web source. Missing/malformed totals remain unknown, separately from zero.

A direct anonymous source observation on 2026-10-21 for `レゼ` returned HTTP 200:
`illust.total=14873`, `manga.total=984`, sum `15857`. A separate one-off source
cross-check against `/ajax/search/artworks/レゼ` returned
`illustManga.total=15857`. Production uses only the overview and never paginates
or searches artwork listings to count tags. This is upstream-source evidence;
a real authenticated app suggestion journey is separate validation.

The suggest command accepts `counts:false` to return names and cached totals
promptly, then its default `counts:true` enriches that same list. Names are cached
for one minute (32 queries maximum), avoiding a duplicate autocomplete request.
Up to six distinct autocomplete tags are displayed per settled query, all
eligible for real count lookup. If Pixiv supplies an exact/plain candidate for
the typed text, it is retained; remaining candidates preserve mobile relevance.
Final display order follows totals. Overview
requests share the mobile client's sequential one-second pacing and rate-limit
backoff. Known totals are cached for 15 minutes (256 entries maximum); unknown
lookups for one minute. Superseded/cleared queries invalidate queued work and
ignore in-flight responses. A count-source outage stops remaining lookups in
that query but preserves usable tag names. Known totals sort descending, with
Unicode-stable tag ties and unknown totals last.

The focused suggestion checks run at the existing public command/query seam,
with fake HTTP/vault/time adapters and no user data:

```sh
./node_modules/.bin/tsc --ignoreConfig --outDir /tmp/dekki-count-tests --noEmit false --module nodenext --moduleResolution nodenext --target ES2023 --esModuleInterop --skipLibCheck tests/suggestions.test.ts
node --test /tmp/dekki-count-tests/tests/suggestions.test.js
```


## First-page failures and authorization cancellation

Malformed JSON/non-object API or token responses return a plain protocol error;
upstream response bodies never become parser-error text in the renderer. An
empty search page with a continuation is a protocol failure, not a confirmed
zero result. An unsupported-only first page (for example, animated ugoira)
explains that no supported illustrations/manga were returned and saves no Deck.
This does not claim the entire query has no results.

Vault operations are serialized. Logout invalidates in-flight authorization,
queues credential deletion after an already-started write, and prevents a stale
write/cleanup from erasing a later sign-in. A canceled authorization rejects
instead of reporting success and resuming Decks. Starting a new authorization
also invalidates older restoration responses so they cannot replace that session.

Focused first-Deck regression checks exercise the existing search/snapshot
command boundary with real disposable SQLite and fake external HTTP/vault
adapters. Authorization/logout use the existing privileged operation entry points;
no private token/cache/schema assertion is introduced. The indexing command checks add durable resume/dedup, conservative date-bound
requests, saturated Partial coverage, catch-up failure, account backoff, explicit
pause, offline recovery and NEW/Custom persistence. They use the same seam and
disposable SQLite; the offline case substitutes Date as the external clock.
To run the six focused files:

```sh
./node_modules/.bin/tsc --ignoreConfig --outDir /tmp/dekki-command-checks --noEmit false --module nodenext --moduleResolution nodenext --target ES2023 --esModuleInterop --skipLibCheck tests/first-deck.test.ts tests/suggestions.test.ts tests/indexing.test.ts tests/curation.test.ts tests/detail.test.ts tests/cache.test.ts
ELECTRON_RUN_AS_NODE=1 NODE_PATH="$PWD/node_modules" ./node_modules/.bin/electron --test /tmp/dekki-command-checks/tests/first-deck.test.js /tmp/dekki-command-checks/tests/suggestions.test.js /tmp/dekki-command-checks/tests/indexing.test.js /tmp/dekki-command-checks/tests/curation.test.js /tmp/dekki-command-checks/tests/detail.test.js /tmp/dekki-command-checks/tests/cache.test.js
```

Use Electron’s Node runtime because better-sqlite3 is rebuilt for Electron’s ABI.
These checks do not establish OS-vault/browser behavior or live account logout,
re-login, challenge or passkey support.

The focused curation command checks use disposable libraries and fake Pixiv HTTP
responses to cover ranked-to-Custom transition, append-on-arrival after reopen,
durable per-Deck sorts/filters, global Keep, reorder membership validation and
revision/identity-anchored query continuation. They make no owner-library writes
and do not establish renderer focus, masonry geometry or native UI behavior.

The detail/cache checks enter through the existing privileged utility image-request
boundary (`imageRequest`) plus library commands/queries. They use real disposable
SQLite/cache files and fake external HTTP, deletion faults and palette-decoder
failures. Small generated images and temporary byte streams are not a restored
corpus. They cover superseded detail demand, shared caching/global Keep, failed
unlink accounting, missing-thumbnail offline/reopen recovery, interrupted palette
completion, bounded palette work, actionable folder failures and shutdown during
eviction. Native storage/vault/install journeys remain separate evidence.
