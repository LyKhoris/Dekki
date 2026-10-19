# 05: Live streaming & freshness

**What to build:** cards appear and **re-sort live** as the crawler scores them; on Deck open and on app launch each Deck **catches up** via a shallow `start_date` query; new arrivals carry a **NEW** ribbon and a *"N new since your last visit"* line.

**Blocked by:** 03.

**Status:** ready-for-agent

- [ ] Cards stream into their ranked positions while indexing runs
- [ ] Opening a Deck shows existing cards instantly, then updates in place
- [ ] All Decks catch up quietly on app launch
- [ ] "N new" is computed from per-Deck `first_seen` vs `last_viewed_at`
