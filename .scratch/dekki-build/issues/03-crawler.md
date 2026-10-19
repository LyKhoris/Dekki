# 03: Index a whole tag (the crawler)

**What to build:** a Deck indexes **every** matching artwork. Date-bucket DAG over `start_date`/`end_date`, union, **de-dupe by `illust_id`**, **gap detection**, honest **Complete/Partial** state, **resumable** across restarts, driven by a sequential ~1 req/s queue that pauses and backs off on 429. Per-work web enrichment is never used.

**Blocked by:** 02.

**Status:** ready-for-agent

- [ ] A tag larger than 5,000 works enumerates past the offset cap via date partitions
- [ ] A fixture tag with a known hole reports `Partial`, never `Complete`
- [ ] Killing the app mid-index resumes from the last covered window
- [ ] Bookmark counts are obtained with zero per-work detail calls
