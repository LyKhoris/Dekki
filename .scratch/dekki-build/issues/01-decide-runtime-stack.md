# 01: Decide the runtime stack

**What to build:** a measured decision between **Qt6/QML** and **iced/libcosmic** by building the two riskiest flows in both — a **5,000-item variable-aspect virtualized grid** with async decode, and a **scrolling blurred-artwork backdrop** with one interruptible spring transition — and measuring both on **Intel UHD** integrated graphics.

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

- [ ] Both spikes run on Intel UHD/Wayland and hold frame budget while scrolling and animating
- [ ] Neither requires forking the toolkit's renderer
- [ ] A written decision is recorded (which stack, and why) and the prototype branch is kept as a primary source
