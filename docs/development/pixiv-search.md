# Pixiv search matching

Ticket [#75](https://github.com/LyKhoris/Dekki/issues/75) implements the matching
correction in [spec #74](https://github.com/LyKhoris/Dekki/issues/74).

## Observed source behavior, 2026-11-07

Anonymous HTTP observations used Pixiv's own search endpoints. The normal
[レゼ artwork search](https://www.pixiv.net/en/tags/%E3%83%AC%E3%82%BC/artworks)
uses broader matching. Its artwork aggregate returned 36,530 with no `s_mode`
and with `s_mode=s_tag`, versus 15,990 with `s_mode=s_tag_full`. The AND query
`レゼ チェンソーマン` returned 16,047 with default/`s_tag`, versus 14,162 exact.
These are changing public totals, not acceptance constants or authenticated totals.

The overview `/ajax/search/top/レゼ` returned the same exact total with default,
`s_tag`, `s_tag_full` and `s_tc`; changing its parameter alone does not fix counts.
The normal `/ajax/search/artworks/レゼ` aggregate includes animation and ignores
its `type` parameter. Eligible public totals instead came from:

- `/ajax/search/illustrations/レゼ?s_mode=s_tag&type=illust`: 32,853 illustrations.
- `/ajax/search/manga/レゼ?s_mode=s_tag`: 3,555 manga.

Their sum was 36,408. Including animation raised the illustration aggregate to
32,975 (122 extra works), explaining that portion of the website difference.
Suggestion lookups request only the first summary for each media category,
discard sample artwork and never follow pagination. Both totals must be valid.
They remain public per-tag totals, irrespective of selected AND tags, account
restrictions, or the Deck's SFW/Keep filters.

The New Deck confirmed-selection preview (#78) uses those same two aggregates
with all confirmed tags joined by Pixiv's space/AND operator. It counts the
intersection, not the sum of individual suggestion totals. A single selected
tag reuses its suggestion total when cached. Selection keys sort and deduplicate
canonical tags without case folding or Unicode normalization. Draft text is not
part of the preview until confirmed. Adding, removing or replacing tags starts
a new request; clearing tags or closing Search cancels its owner only. Late
responses are ignored and do not populate the count cache. The preview never
creates a Deck or changes indexing state. Loading, unavailable and true zero
are distinct; Build Deck does not wait for or depend on the public count.

Preview counts share suggestion caching (15 minutes for known totals, one minute
for unavailable totals, 256 entries), one 300 ms network debounce and account
pacing/backoff. Each uncached settled selection needs at most two summary
requests, with no pagination. The visible public-total note is intentional:
these anonymous counts do not promise an exact final account-visible Deck size.

A focused authenticated mobile API observation compared
`partial_match_for_tags` with `exact_match_for_tags`. Partial matching included
website broader first-page Works 151816234 (`レゼ(チェンソーマン)`), 151815359
(manga tagged `プレゼント`) and 151813700 (illustration tagged `プレゼント`);
exact omitted them. Both sources also returned animation, which Dekki excludes.
Pixiv supplies membership; Dekki retains the query's canonical AND identity
without second-guessing matches from returned metadata.

The authenticated mobile date probe returned 10 records for equal
`start_date=end_date=2026-11-08`; padding the end to November 9 returned the same
10 records. November 7–8 returned 23 records across both days. This sample
indicates inclusive bounds and supports retaining the existing conservative
end padding, overlapping splits, and ID deduplication.

## Coverage and validation limits

These observations establish representative matching behavior, not complete
same-account website membership parity. Public totals differ from account-visible
results, media eligibility and changing upstream data. The owner screenshot's
approximately 40,019 total is not a fixed target.

A parameter change, a matching total, or exhausted API pagination alone does not
prove a transactionally consistent website snapshot. Existing cap splitting and
unresolved daily-window Partial coverage remain required. Focused backend
command/query checks use disposable SQLite and controlled HTTP/vault adapters;
they are not live indexing evidence. Full authenticated fresh-Deck and old-Deck
acceptance evidence belongs on the implementation tickets.

## Existing-library upgrade

Ticket [#76](https://github.com/LyKhoris/Dekki/issues/76) adds schema migration 8
and a durable per-Deck search version. Existing exact-tag coverage is version 1;
new Decks and upgraded coverage use version 2. On startup, the Deck lifecycle
atomically replaces version 1 pending, done, split and unresolved windows with
a full-history checkpoint at offset zero and advances the marker. A crash before
that transaction commits leaves the upgrade pending; after commit, restarts use
the saved corrected checkpoint without repeating the reset.

Memberships, first-seen timestamps, Custom positions, Keeps, Deck identity/name,
pin/cover, filters, visits, preferences and cached artwork stay in place. New
members append using the existing policy. Explicit pauses, login recovery and
temporary-failure deadlines remain in effect, including the account-wide throttle.
Old Finished/Partial claims become Indexing until corrected history is exhausted;
new saturated daily windows still make coverage Partial. Completed corrected
history becomes Finished in Activity (the backend calls this Complete).

Focused command/query regressions open a frozen version 7 library with real
disposable SQLite, controlled HTTP/vault/time and existing cached bytes. They
cover retained curation, historical re-enumeration, interrupted restart, pauses,
login recovery, backoff and idempotence. These checks establish upgrade behavior;
the owner's live same-account comparison remains separate acceptance evidence.
