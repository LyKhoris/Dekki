# Distribution builds

Run these recipes from a clean checkout. Outputs are generated in `dist/` and
are not committed. Both formats require Qt WebEngine for embedded login and
include `secret-tool` for the Secret Service keyring adapter.

## Flatpak

Install `flatpak-builder` and add Flathub as a user remote. Install these refs:

```sh
flatpak install --user flathub org.kde.Platform//6.10 org.kde.Sdk//6.10 io.qt.qtwebengine.BaseApp//6.10
```

`flatpak/runtime.lock` records the exact tested OSTree commits. If your remote
installed newer revisions, explicitly select each recorded commit with
`flatpak update --user --commit=COMMIT REF` before building. The recipe rejects
a different commit and disables dependency updates during the build.

```sh
bash packaging/flatpak/build.sh
flatpak install --user dist/Dekki.flatpak
flatpak run io.github.LyKhoris.Dekki
```

The sandbox allows network, display, GPU rendering and Secret Service access;
Deck data stays in the application's private Flatpak data directory.

## AppImage

Build on Fedora 44 x86_64 with the exact RPM versions recorded in
`appimage/fedora44.lock` installed. The script verifies those versions and
downloads checksum-pinned linuxdeploy, its Qt plugin, and patchelf 0.19.2.
The newer patchelf avoids corrupting Fedora RELR relocations. A full inventory
of the build host's RPMs is written to `dist/appimage-build-rpms.txt`.

```sh
bash packaging/appimage/build.sh
APPIMAGELAUNCHER_DISABLE=1 ./dist/Dekki-x86_64.AppImage
```

On systems without FUSE, add `APPIMAGE_EXTRACT_AND_RUN=1`. Disabling
AppImageLauncher prevents automatic integration from moving the artifact while
testing it. This recipe targets the Fedora 44 ABI: it does not promise to run
on distributions with older glibc. Use Flatpak for that portability.

## Validation

Validate metadata with `desktop-file-validate` and `appstreamcli validate
--no-net`. For a headless smoke test, launch with `QT_QPA_PLATFORM=offscreen`
and `QT_QUICK_BACKEND=software`, fresh temporary `XDG_DATA_HOME`,
`XDG_CONFIG_HOME`, `XDG_CACHE_HOME` and a mode-0700 `XDG_RUNTIME_DIR`.
A timeout after 12 seconds with no application errors confirms that the event
loop stayed alive; it does not validate interactive login or real GPU drawing.
For Flatpak, set the temporary data/config/cache paths inside its sandbox
using `flatpak run --env=...`.

Verified on 2026-10-19: both recipes built successfully (92 MiB Flatpak and
233 MiB AppImage). The installed Flatpak and AppImage stayed alive for the
12-second offscreen/software smoke test with temporary data/config/cache
directories. The AppImage contains QtWebEngineProcess, WebEngine resources,
Wayland/offscreen/XCB plugins and secret-tool. Desktop and AppStream metadata
validation passed; AppStream reports only an optional missing developer info.
Interactive Pixiv login, cross-distribution AppImage compatibility and GPU
rendering were not exercised.
