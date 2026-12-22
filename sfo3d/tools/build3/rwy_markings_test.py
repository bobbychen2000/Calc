#!/usr/bin/env python3
"""Runway paint against its supersampled reference (renders of rwy_markings_test.mjs): mean and 99th-percentile coverage error in the pixels that hold paint edges.
usage: rwy_markings_test.py <dir> <prefix> [<other prefix> ...]   (the reference is <first prefix>_<view>_ref.png)"""
import sys, glob, os
import numpy as np
from PIL import Image
D, P = sys.argv[1], sys.argv[2:]
L = lambda f: np.asarray(Image.open(f).convert('L'), float) / 255
for f in sorted(glob.glob(f'{D}/{P[0]}_*_ref.png')):
    v = os.path.basename(f)[len(P[0]) + 1:-8]; r = L(f); a = L(f'{D}/{P[0]}_{v}.png'); s = r.shape[0] // a.shape[0]; r = r.reshape(a.shape[0], s, a.shape[1], s).mean((1, 3)); row = [v.ljust(8)]
    for p in P:
        i = L(f'{D}/{p}_{v}.png'); e = np.abs(i - r); k = ((r > .02) & (r < .98)) | ((i > .02) & (i < .98)) | (e > .02); row.append(f'{p}: mean {e[k].mean():.3f} p99 {np.percentile(e[k], 99):.3f} n {k.sum()}')
    print('  '.join(row))
