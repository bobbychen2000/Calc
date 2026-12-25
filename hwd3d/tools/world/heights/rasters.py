"""Point cells -> 0.5 m rasters of the field (work_heights/rasters.npz): for every cell the mean of the ground class, the highest and
the lowest return, counts and the mean intensity of first returns. Cell (j, i) covers x0 + i r .. , z0 + j r .. (north row first).
usage: python3 -I rasters.py"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *   # noqa: F403

R = 0.5


def main():
    x0, z0, x1, z1 = WIN; nx = int(round((x1 - x0) / R)); nz = int(round((z1 - z0) / R)); N = nx * nz
    gs = np.zeros(N); gn = np.zeros(N, np.int32); top = np.full(N, -99.0, np.float32); low = np.full(N, 9999.0, np.float32); n = np.zeros(N, np.int32); it = np.zeros(N); ni = np.zeros(N, np.int32)
    for i in range(int(np.floor(x0 / CELL)), int(np.ceil(x1 / CELL))):
        for j in range(int(np.floor(z0 / CELL)), int(np.ceil(z1 / CELL))):
            P = load_points(max(x0, i * CELL), max(z0, j * CELL), min(x1, (i + 1) * CELL), min(z1, (j + 1) * CELL))
            if not len(P['x']): continue
            k = np.floor((P['z'] - z0) / R).astype(int) * nx + np.floor((P['x'] - x0) / R).astype(int); g = P['cls'] == 2; f = P['ret'] == 1; y = P['y'].astype(np.float32)
            gs += np.bincount(k[g], P['y'][g], N); gn += np.bincount(k[g], minlength=N).astype(np.int32); n += np.bincount(k, minlength=N).astype(np.int32)
            it += np.bincount(k[f], P['inten'][f].astype(float), N); ni += np.bincount(k[f], minlength=N).astype(np.int32)
            np.maximum.at(top, k, y); np.minimum.at(low, k, y)
    s = (nz, nx); g = np.where(gn > 0, gs / np.maximum(gn, 1), np.nan).astype(np.float32)
    np.savez_compressed(os.path.join(WORK, 'rasters.npz'), x0=x0, z0=z0, r=R, ground=g.reshape(s), gn=np.minimum(gn, 255).astype(np.uint8).reshape(s), top=np.where(n > 0, top, np.nan).astype(np.float32).reshape(s),
                        low=np.where(n > 0, low, np.nan).astype(np.float32).reshape(s), n=np.minimum(n, 65535).astype(np.uint16).reshape(s), inten=np.where(ni > 0, it / np.maximum(ni, 1), 0).astype(np.uint8).reshape(s))
    print('cells', N, 'with ground', round(float((gn > 0).mean()), 3), 'empty', round(float((n == 0).mean()), 4), 'median points per cell', np.median(n))


if __name__ == '__main__': main()
