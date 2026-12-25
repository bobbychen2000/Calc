#!/usr/bin/env python3
"""Compares the pictures of tools/world/tone_job.mjs with NAIP 2024 (0.6 m) at the same places, class by class (F-036): mean display value (0 to 255) drawn / photograph.
   python3 -B tools/world/measure_tone.py"""
import json, os, sys
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [HERE]
from ground_pictures import NAIP, WORK, naip_affine, pavement
from PIL import ImageDraw
Image.MAX_IMAGE_PIXELS = None
V = json.load(open(os.path.join(WORK, 'tone_views.json'))); m, ce, cn = naip_affine(); N = np.asarray(Image.open(NAIP + '.jpg').convert('RGB')).astype(np.float32); P = pavement(); n = 800; tot = {}
for k, (x, z) in V['places'].items():
    R = np.asarray(Image.open(os.path.join(WORK, f'tone_{k}.png')).convert('RGB').resize((n, n), Image.BOX)).astype(np.float32); g = -V['half'] + (np.arange(n) + .5) * 2 * V['half'] / n; X, Z = np.meshgrid(x + g, z + g)
    A = np.stack([ndi.map_coordinates(N[..., c], [cn[0] * X + cn[1] * Z + cn[2] - .5, ce[0] * X + ce[1] * Z + ce[2] - .5], order=1, mode='nearest') for c in range(3)], -1)
    im = Image.new('L', (n, n), 0); d = ImageDraw.Draw(im); q = lambda r: [((px - x + V['half']) / (2 * V['half']) * n, (pz - z + V['half']) / (2 * V['half']) * n) for px, pz in r]
    for p in P['airside'] + P['closed']:
        for i, r in enumerate(p): d.polygon(q(r), fill=0 if i else 255)
    pav = np.asarray(im) > 0; Y = A.mean(-1); med = ndi.median_filter(Y[::4, ::4], 25).repeat(4, 0).repeat(4, 1)[:n, :n]; flat = (Y > med * .82) & (Y < med * 1.14)   # the photograph's paint, aircraft and shadows are left out
    off = ndi.binary_erosion(~pav, iterations=4); on = ndi.binary_erosion(pav, iterations=4) & flat
    for name, M in (('pavement', on), ('ground', off)):
        if M.sum() < 3000: continue
        a, b = R[M].mean(0), A[M].mean(0); print(f'{k:8s} {name:9s} drawn {np.round(a, 1)} photograph {np.round(b, 1)} ratio {np.round(a / b, 3)} all {a.mean() / b.mean():.3f}'); t = tot.setdefault(name, [0, 0, 0]); t[0] += R[M].sum(0); t[1] += A[M].sum(0)
for name, t in tot.items(): print(f'ALL {name}: {np.round(t[0] / t[1], 3)}  {t[0].sum() / t[1].sum():.3f}')
