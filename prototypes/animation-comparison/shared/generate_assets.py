#!/usr/bin/env python3
"""PROTOTYPE: deterministic synthetic artwork, identical across native hosts."""
import argparse
import colorsys
import concurrent.futures
import json
from pathlib import Path
import random

from PIL import Image, ImageDraw

SEED = 20261020
DEFAULT = Path(__file__).resolve().parent / "assets"


def make_item(index, destination):
    rng = random.Random(SEED + index)
    roll = rng.random()
    aspect = (rng.uniform(.60, .78) if roll < .60 else
              rng.uniform(1.25, 1.85) if roll < .85 else
              rng.uniform(.95, 1.05) if roll < .95 else rng.uniform(.28, .38))
    width, height = 360, round(360 / aspect)
    hue = rng.random()
    def rgb(h, s, v):
        return tuple(round(x * 255) for x in colorsys.hsv_to_rgb(h % 1, s, v))
    colors = [rgb(hue, .64, .84), rgb(hue + .13, .75, .30),
              rgb(hue + .45, .66, .94)]
    palette = ["#%02x%02x%02x" % c for c in colors]
    thumb, full = f"thumbs/{index:04d}.jpg", f"details/{index:04d}.jpg"
    if not (destination / thumb).exists() or not (destination / full).exists():
        strip = Image.new("RGB", (1, height))
        strip.putdata([tuple(round(colors[0][k] * (1-y/max(1,height-1)) +
                                   colors[1][k] * y/max(1,height-1)) for k in range(3))
                       for y in range(height)])
        art = strip.resize((width, height))
        draw = ImageDraw.Draw(art)
        for _ in range(8):
            x, y = rng.randrange(-width//3, width), rng.randrange(-height//3, height)
            size = rng.randrange(60, 220)
            draw.ellipse((x, y, x+size, y+size), fill=rgb(rng.random(), .65, .80))
        for y in range(0, height, 39):
            draw.line((0, y, width, y + 100), fill=colors[2], width=2)
        draw.rectangle((12, 12, 135, 43), fill=(16, 16, 22))
        draw.text((20, 21), f"DEKKI / {index:04d}", fill=(255, 255, 255))
        art.save(destination / thumb, quality=82)
        fw = min(1280, round(3600 * width / height))
        fh = round(fw * height / width)
        detail = art.resize((fw, fh), Image.Resampling.LANCZOS)
        detail.save(destination / full, quality=88)
    bookmarks = (4500-index)*10 if index < 4500 else (5000-index)*90
    return dict(id=index, width=width, height=height, bookmarks=bookmarks,
                thumbnail=thumb, full=full, palette=palette)


def generate(destination=DEFAULT, count=5000, workers=4):
    destination = Path(destination)
    for sub in ("thumbs", "details"):
        (destination / sub).mkdir(parents=True, exist_ok=True)
    with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
        items = list(pool.map(lambda i: make_item(i, destination), range(count)))
    manifest = dict(version=1, seed=SEED, synthetic=True, items=items)
    path = destination / "manifest.json"
    temporary = destination / "manifest.json.tmp"
    temporary.write_text(json.dumps(manifest, separators=(",", ":")))
    temporary.replace(path)
    print(f"Prepared {len(items)} deterministic works: {path}", flush=True)
    return path


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--destination", type=Path, default=DEFAULT)
    parser.add_argument("--count", type=int, default=5000)
    parser.add_argument("--workers", type=int, default=4)
    args = parser.parse_args()
    generate(args.destination, args.count, args.workers)
