#!/usr/bin/env python3
"""Stage 1: resample the cached 3DEP tiles onto world grids (float32 npy in refs/cache/terrain_work/, y in world metres).

  near.npy  NEAR window, 2.5 m nodes: 3DEP 1 m (2 m overview), gaps from 1/3 arc-second
  mid.npy   MID window, 10 m nodes: 3DEP 1/3 arc-second, gaps (none expected) from 1 arc-second
  far.npy   FAR window, 30 m nodes: 3DEP 1 arc-second
Bilinear sampling at the NAD83 position of every node (tools/geo_frame.py), y = H_NAVD88 + DY. Node (0, 0) = (x0, z0).
"""
import glob, os, sys, time
import numpy as np
from common import *   # noqa: F403
import rasterio
from pyproj import Transformer
from scipy.ndimage import map_coordinates

NEAR_S, MID_S, FAR_S = 2.5, 10.0, 30.0


def sampler(path):
    d = rasterio.open(path); a = d.read(1); a = np.where(a == d.nodata, np.nan, a).astype(np.float32); T = d.transform; utm = d.crs.is_projected
    tr = Transformer.from_crs(4269, 26910, always_xy=True) if utm else None

    def f(la, lo):
        X, Y = tr.transform(lo, la) if utm else (lo, la)
        c = (X - T.c) / T.a - 0.5; r = (Y - T.f) / T.e - 0.5; out = np.full(np.shape(la), np.nan, np.float32)
        m = (c >= 0) & (r >= 0) & (c <= a.shape[1] - 1) & (r <= a.shape[0] - 1)
        if m.any():
            cc, rr = c[m], r[m]; i = np.minimum(cc.astype(int), a.shape[1] - 2); j = np.minimum(rr.astype(int), a.shape[0] - 2); u = (cc - i).astype(np.float32); v = (rr - j).astype(np.float32)
            out[m] = (a[j, i] * (1 - u) + a[j, i + 1] * u) * (1 - v) + (a[j + 1, i] * (1 - u) + a[j + 1, i + 1] * u) * v
        return out
    return f


def grid(win, s, sources, name):
    p = os.path.join(WORK, name + '.npy')
    if os.path.exists(p) and '--force' not in sys.argv: print('have', name); return
    nx, nz = round((win[2] - win[0]) / s) + 1, round((win[3] - win[1]) / s) + 1; H = np.full((nz, nx), np.nan, np.float32); t0 = time.time()
    xs = win[0] + s * np.arange(nx); B = 256
    fs = [(os.path.basename(q), sampler(q)) for q in sources]; used = {n: 0 for n, _ in fs}
    for j in range(0, nz, B):
        zs = win[1] + s * np.arange(j, min(nz, j + B)); X, Z = np.meshgrid(xs, zs); la, lo = world_ll_grid(X, Z); h = np.full(X.shape, np.nan, np.float32)
        for n, f in fs:
            m = np.isnan(h)
            if not m.any(): break
            v = f(la[m], lo[m]); used[n] += int(np.isfinite(v).sum()); h[m] = v
        H[j:j + B] = h + DY
    print(name, H.shape, 'nan', int(np.isnan(H).sum()), 'min/max', np.nanmin(H), np.nanmax(H), used, f'{time.time() - t0:.0f} s', flush=True); np.save(p, H)


if __name__ == '__main__':
    os.makedirs(WORK, exist_ok=True); G = lambda p: sorted(glob.glob(os.path.join(DEM, p)))
    grid(NEAR, NEAR_S, G('dem1m_CA_CaliforniaGaps*') + G('dem1m_CA_SanFran*') + G('dem13.tif'), 'near')
    grid(MID, MID_S, G('dem13.tif') + G('dem1_*'), 'mid')
    grid(FAR, FAR_S, G('dem1_*'), 'far')
