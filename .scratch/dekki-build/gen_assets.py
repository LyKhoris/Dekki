#!/usr/bin/env python3
"""PROTOTYPE — generate a shared 5,000-image corpus for the Dekki stack spike.

Emits: assets/img_0000.jpg .. img_4999.jpg, plus assets/manifest.csv
(index,file,width,height,aspect). Deterministic (seed fixed) so both spikes
measure the identical corpus.

Aspect spread mimics Pixiv: mostly portrait, some landscape, few squares,
a sliver of ultra-tall.
"""
import csv, os, random, colorsys
from PIL import Image, ImageDraw

SEED = 20261019
N = 5000
W = 240
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "assets")

random.seed(SEED)
os.makedirs(OUT, exist_ok=True)


def pick_aspect():
    r = random.random()
    if r < 0.60:
        return random.uniform(0.60, 0.75)      # portrait
    if r < 0.85:
        return random.uniform(1.30, 1.80)      # landscape
    if r < 0.95:
        return random.uniform(0.95, 1.05)      # square
    return random.uniform(0.25, 0.35)          # ultra-tall


rows = []
for i in range(N):
    aspect = pick_aspect()
    h = max(120, min(900, round(W / aspect)))
    hue = random.random()
    c1 = tuple(int(v * 255) for v in colorsys.hsv_to_rgb(hue, 0.55, 0.85))
    c2 = tuple(int(v * 255) for v in colorsys.hsv_to_rgb((hue + 0.12) % 1.0, 0.70, 0.35))

    img = Image.new("RGB", (W, h), c1)
    d = ImageDraw.Draw(img)
    # vertical gradient
    for y in range(h):
        t = y / max(1, h - 1)
        col = tuple(int(c1[k] * (1 - t) + c2[k] * t) for k in range(3))
        d.line([(0, y), (W, y)], fill=col)
    # a few shapes so palettes vary meaningfully
    for _ in range(random.randint(2, 6)):
        accent = tuple(int(v * 255) for v in colorsys.hsv_to_rgb(random.random(), 0.8, 0.95))
        x0 = random.randint(-W // 2, W)
        y0 = random.randint(-h // 2, h)
        rw = random.randint(W // 6, W)
        rh = random.randint(W // 6, h // 2)
        d.ellipse([x0, y0, x0 + rw, y0 + rh], fill=accent)

    name = f"img_{i:04d}.jpg"
    img.save(os.path.join(OUT, name), "JPEG", quality=78, optimize=False)
    rows.append((i, name, W, h, round(aspect, 4)))

with open(os.path.join(OUT, "manifest.csv"), "w", newline="") as f:
    w = csv.writer(f)
    w.writerow(["index", "file", "width", "height", "aspect"])
    w.writerows(rows)

print(f"wrote {N} images to {OUT}")
