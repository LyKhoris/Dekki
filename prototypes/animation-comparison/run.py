#!/usr/bin/env python3
"""PROTOTYPE: one launcher for the independent native comparison applications."""
import argparse
import json
import os
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parent
ASSETS = ROOT / "shared" / "assets"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("candidate", choices=["prepare", "qt", "flutter", "electron", "tauri", "gpui"])
    parser.add_argument("--count", type=int, default=5000)
    parser.add_argument("--autorun", action="store_true")
    parser.add_argument("--seconds", type=float)
    parser.add_argument("--log", type=Path)
    parser.add_argument("--assets", type=Path, default=ASSETS)
    args = parser.parse_args()
    if args.candidate == "prepare":
        return subprocess.call([sys.executable, str(ROOT / "shared/generate_assets.py"),
                                "--destination", str(args.assets), "--count", "5000"])
    if not (args.assets / "manifest.json").exists():
        print("Generate the shared corpus first: python3 prototypes/animation-comparison/run.py prepare", file=sys.stderr)
        return 2
    env = os.environ.copy()
    # Native apps need the user's actual graphical session, absent in some agent shells.
    session = subprocess.run(["systemctl", "--user", "show-environment"], capture_output=True, text=True)
    for line in session.stdout.splitlines():
        key, _, value = line.partition("=")
        if key in {"DISPLAY", "WAYLAND_DISPLAY", "XDG_RUNTIME_DIR", "DBUS_SESSION_BUS_ADDRESS", "XDG_SESSION_TYPE"}:
            env.setdefault(key, value)
    env["DEKKI_ASSET_DIR"] = str(args.assets.resolve())
    env["DEKKI_COUNT"] = str(args.count)
    if args.autorun:
        env["DEKKI_AUTORUN"] = "1"
    if args.seconds is not None:
        env["DEKKI_EXIT_AFTER"] = str(args.seconds)
    if args.log:
        args.log.parent.mkdir(parents=True, exist_ok=True)
        env["DEKKI_LOG_PATH"] = str(args.log.resolve())
    folder = "web" if args.candidate in {"electron", "tauri"} else args.candidate
    launcher = ROOT / folder / "run.sh"
    if not launcher.exists():
        print(f"Candidate launcher not ready: {launcher}", file=sys.stderr)
        return 2
    command = ["bash", str(launcher)]
    if folder == "web":
        command.append(args.candidate)
    return subprocess.call(command, env=env, cwd=ROOT)


if __name__ == "__main__":
    raise SystemExit(main())
