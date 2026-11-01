# Visual review in parallel worktrees

Dekki's renderer needs the Electron preload bridge, so it cannot be reviewed in
a normal browser tab. Every worktree can still run its own isolated app.

## Run an isolated instance

```sh
DEKKI_PROFILE=session-0 npm run dev
```

`DEKKI_PROFILE` suffixes the OS user-data and artwork-cache directories
(`Dekki-Rebuild-v1-session-0`), so each worktree gets its own SQLite library,
cache and single-instance lock. Leaving it unset keeps the normal profile; the
packaged app never reads it.

Each worktree also needs its own dependencies. A symlink to the main checkout's
`node_modules` is enough while the lockfile is unchanged; run `npm ci` when it
is not.

## Capture the render

Add a DevTools port to the dev run, then use `scripts/capture.cjs`:

```sh
DEKKI_PROFILE=session-0 npx electron-vite dev -- --ozone-platform=wayland --remote-debugging-port=9333
node scripts/capture.cjs /tmp/opencode/home.png --size 1246x1339
```

Options: `--port`, `--size WxH`, `--move x,y`, `--click x,y`, `--key Escape`,
`--eval "expression"`, `--wait ms`. The capture reads the renderer surface, so
`artwork://` images are included.

## Parity check

Session 0 is a behaviour-preserving refactor. Capture the same surfaces before
and after and compare, rather than trusting a typecheck:

```sh
magick compare -metric AE before.png after.png null: 2>&1
```

Ambient colour transitions are time-based; compare after the 1.8 s transition
settles, or allow a small difference only in the background wash.
