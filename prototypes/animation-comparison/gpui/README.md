# GPUI motion prototype

Throwaway native Linux comparison; production code and user data are untouched.

From the repository root, prepare the common corpus and launch:

```sh
python3 prototypes/animation-comparison/run.py prepare
python3 prototypes/animation-comparison/run.py gpui
python3 prototypes/animation-comparison/run.py gpui --count 5000 --autorun --seconds 18 --log /tmp/dekki-gpui.jsonl
```

Requires Rust/Cargo and GPUI's Linux Wayland/X11, fontconfig, Vulkan/EGL development
libraries. `run.sh` builds release into the ignored `build` directory using three
compiler jobs, then starts the native binary. The first build downloads and
compiles a substantial dependency graph. Set `CARGO_TARGET_DIR` to relocate it.
The shared launcher restores this desktop's Wayland environment.

Distribution pins: `gpui-ce = 0.2.2`, `gpui_ce_platform = 0.1.0`,
`gpui-ce-motion = 0.4.0` (the compatible CE adaptation of gpui-motion).
Cargo.lock captures transitive versions. This is not Zed's git GPUI distribution.

The toolbar exposes scenarios and independent motion/performance switches.
Shortcuts follow CONTRACT.md: D/S/R/F/Z/P/N/Escape/X/0/V. Wheel scrolls the grid;
click a card for that work. See RESULTS.md before treating this as parity-ready.

On this host the runtime `libxkbcommon-x11.so.0` exists but its development
`libxkbcommon-x11.so` linker name does not. The launcher creates a compatibility
symlink inside ignored `build/native-link` and supplies it only to the final
binary link with `cargo rustc`. Installing the development package normally
avoids this fallback. No system library or package was changed.
