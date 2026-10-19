# 02: Walking skeleton — log in, search, see a ranked Deck

**What to build:** launch the app, log into Pixiv inside an embedded login window, search a tag, and get a **Deck** showing one page (~30) of works **ranked by bookmark count**, persisted to SQLite and still there after a restart. End-to-end through UI → core → Pixiv → storage.

**Blocked by:** 01.

**Status:** ready-for-agent

- [ ] Embedded login completes (2FA/captcha work) and the session persists across restarts
- [ ] Refresh token is stored in the system keyring; nothing sensitive in plaintext
- [ ] Searching a tag creates a Deck and renders its first page ranked by bookmarks
- [ ] The Deck survives an app restart
