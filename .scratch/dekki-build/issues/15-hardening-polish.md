# 15: Hardening & polish

**What to build:** the closing pass before calling Dekki "premium" — an **accessibility** pass (roles, labels, focus, keyboard paths); **performance verified on the Intel UHD floor** (scroll, animation, ambient, memory, disk); **cache-cap and eviction correctness**; a **two-axis code review** (standards + spec) over the whole build; and a **retro** that improves the build environment, not the code.

**Blocked by:** 11, 12, 13, 14.

**Status:** ready-for-agent

- [ ] Key flows are keyboard-reachable and properly labelled
- [ ] Frame budget holds on Intel UHD with ambient theming on
- [ ] Cache cap is never exceeded; eviction never removes a pinned or `Keep`ed asset
- [ ] A standards + spec review of the build is complete
- [ ] A retro has been run and its findings recorded
