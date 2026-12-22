#!/usr/bin/env python3
"""How bright the flight-deck panes are in a picture, compared with the paint beside them.

    python3 tools/models/pane_light.py pictures.log picturedir          panes from the log of tools/models/shot_flaps.mjs with PAGE=decktest.html
    python3 tools/models/pane_light.py photo.jpg "x,y x,y x,y ..." ...  panes given by hand, corners in pixels

For each pane: its mean light divided by the median light of the paint in a strip round it (linear light, sRGB curve taken off), and the
contrast inside the pane (95 % level / 5 % level). Wanted, measured on photographs by the Hongqiao project (its VOTES.md, 22 Dec 2026):
mean 0.08 to 0.62 of the paint, contrast 2 to 45; evenly dark panes (0.03 to 0.05, 1.7 to 2.6) look wrong.
"""
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter


def light(path):
    a = np.asarray(Image.open(path).convert('RGB'), float) / 255
    a = np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
    return a @ [0.2126, 0.7152, 0.0722]


def measure(L, panes):
    if not panes: return []
    # only the part of the picture round the panes, in at most 700 pixels: the strips are 1/60 of that wide
    a = np.concatenate([np.array(p, float) for p in panes]); x0, y0 = np.maximum(a.min(0) - 80, 0).astype(int); x1, y1 = (a.max(0) + 80).astype(int); L = L[y0:y1, x0:x1]
    k = max(1, max(L.shape) // 700); panes = [[((x - x0) / k, (y - y0) / k) for x, y in P] for P in panes]; L = L[:L.shape[0] // k * k, :L.shape[1] // k * k].reshape(L.shape[0] // k, k, L.shape[1] // k, k).mean((1, 3))
    size = L.shape[1], L.shape[0]; masks = []
    for P in panes:
        m = Image.new('L', size); ImageDraw.Draw(m).polygon([tuple(p) for p in P], fill=255); masks.append(m)
    every = np.zeros(L.shape, bool)
    for m in masks: every |= np.asarray(m.filter(ImageFilter.MaxFilter(13))) > 0
    out = []
    for P, m in zip(panes, masks):
        inner = np.asarray(m.filter(ImageFilter.MinFilter(5))) > 0
        if inner.sum() < 150: continue
        ring = m
        for _ in range(3): ring = ring.filter(ImageFilter.MaxFilter(13))
        paint = L[(np.asarray(ring) > 0) & ~every]
        if paint.size < 200: continue
        v = L[inner]; lo, hi = np.percentile(v, [5, 95])
        out.append((v.mean() / np.median(paint), hi / max(lo, 1e-4), [round(float(q)) for q in np.mean(P, 0) * k + [x0, y0]]))
    return out


if __name__ == '__main__':
    a = sys.argv[1:]; jobs = []
    if a[0].endswith('.log'):
        for l in open(a[0]):
            f = l.split(' ', 3)
            if len(f) == 4 and f[3].startswith('{'): jobs.append((f[0], os.path.join(a[1], f[0] + '.png'), json.loads(f[3]).get('panes', [])))
    else: jobs.append((os.path.basename(a[0]), a[0], [[[float(v) for v in c.split(',')] for c in s.split()] for s in a[1:]]))
    for name, path, panes in jobs:
        for mean, contrast, c in measure(light(path), panes): print(f'{name:16s} pane at {c[0]:5d},{c[1]:5d}  {mean:5.3f} of the paint  contrast {contrast:6.1f}{"" if mean >= 0.08 and contrast >= 2 else "   <- dark or even"}')
