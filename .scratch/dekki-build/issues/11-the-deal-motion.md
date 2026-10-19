# 11: The Deal & motion

**What to build:** opening a Deck plays a short **stagger-deal** of the first screenful (~600–900 ms) with the ambient crossfading underneath, **richer when a Deck has just reached Complete**; **always interruptible** by any scroll/click/key; moving between cards is a **lateral pass** with a subtle depth offset through a fixed zoom frame; **reduced-motion** and low-hardware paths degrade the deal to instant and the bloom to a short crossfade.

**Blocked by:** 09, 10.

**Status:** ready-for-agent

- [ ] Opening a Deck deals the first screenful and settles
- [ ] Any input snaps immediately to the final state
- [ ] ←/→ in the zoom animates as a card passing through a fixed frame
- [ ] Reduced-motion produces an instant, correct final state
- [ ] No 3D anywhere
