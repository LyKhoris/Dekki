# 13: Offline & failure states

**What to build:** Decks browse **fully offline** (index + thumbnails + cached full-res); indexing **pauses and resumes** on network loss and on rate-limit, backing off for minutes; **session expiry** prompts a non-destructive re-login; every failure state is calm, explicit, and **never destroys indexed data**; cache cap configurable with LRU eviction.

**Blocked by:** 03, 04.

**Status:** ready-for-agent

- [ ] A fully indexed Deck browses offline
- [ ] Pulling the network mid-index pauses work and resumes it later
- [ ] A 429 backs off and later resumes without loss
- [ ] An expired session prompts re-login and loses no indexed data
