# 04: Image pipeline & cache

**What to build:** grid thumbnails fetched from Pixiv's CDN at the size actually rendered (never decoding a large image for a small card), cached on disk under an LRU cap; artist avatars; **palettes extracted once at first decode** and stored in the DB; full-res fetched only for zoom/downloads.

**Blocked by:** 02.

**Status:** ready-for-agent

- [ ] Grid renders uncropped thumbnails at render size
- [ ] Cache respects a configurable cap with LRU eviction
- [ ] Each work's palette is computed once and cached
- [ ] Full-res is not fetched for grid rendering
