# PROTOTYPE: React + Motion in two native Linux hosts

From repository root:

```sh
prototypes/animation-comparison/web/run.sh electron
prototypes/animation-comparison/web/run.sh tauri
```

Requires Node/npm, Python3, and for Tauri Rust plus WebKitGTK4.1/GTK3 development libraries. First run installs locked npm dependencies; Tauri builds an optimized binary. Electron39 and React19.2/Motion12.23.24 pinned in npm lock; Tauri2 locked in Cargo.lock.

Generated shared corpus must exist at `../shared/assets`; set `DEKKI_ASSET_DIR` to override. The launcher starts a temporary loopback-only HTTP server (assets/frontend/logging), then kills it on exit. No remote/Pixiv calls. Both hosts use identical frontend, asset paths, and commands. Electron selects Wayland when WAYLAND_DISPLAY exists; otherwise system default.

Controls follow CONTRACT.md (all visible, plus D/S/R/F/Z/P/N/Esc/X/0/V). Checkboxes independently select Energetic, Reduced motion and Performance. OS reduced-motion initial preference and changes are honored; manual checkbox can override until next OS change.

```sh
DEKKI_AUTORUN=1 DEKKI_EXIT_AFTER=18 DEKKI_LOG_PATH=/tmp/web.jsonl prototypes/animation-comparison/web/run.sh electron
```

`DEKKI_COUNT=60` light scene; defaults5000. DEKKI_EXIT_AFTER starts timing after build. JSONL logs environment, actions, state, and batches of requestAnimationFrame `callback_interval_ms`. These are NOT compositor presentation or physical FPS.

Restart makes a fresh JS process and image decoding/cache, but does not flush OS disk cache. Recording and native window management may change dimensions; inspect environment/state logs before comparing. Native Wayland compositor may tile beyond requested1280x800.
