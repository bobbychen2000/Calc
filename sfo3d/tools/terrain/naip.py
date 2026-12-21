"""World-frame sampling of the NAIP 2024 tiles of fetch_naip.py"""
import cv2, rasterio
from geodata import *   # noqa: F403
from fetch_naip import grid, SETS, N
from pyproj import Transformer
TR = Transformer.from_crs(4269, 26910, always_xy=True)


def lattice(w, s):
    """exact world -> UTM on a coarse lattice, bilinear in between (the map is smooth: error < 1 cm at 200 m); returns f(rows) -> E, N per pixel centre"""
    W, H = round((w[2] - w[0]) / s), round((w[3] - w[1]) / s); st = max(1, round(200 / s)); cx = np.unique(np.minimum(np.arange(0, W + st, st), W - 1)); cy = np.unique(np.minimum(np.arange(0, H + st, st), H - 1))
    X, Z = np.meshgrid(w[0] + s * (cx + .5), w[1] + s * (cy + .5)); la, lo = world_ll_grid(X, Z); E, Nn = TR.transform(lo, la)
    def full(a, r):
        q = np.stack([np.interp(np.arange(W), cx, a[k]) for k in range(len(cy))]); i = np.clip(np.searchsorted(cy, r, 'right') - 1, 0, len(cy) - 2); t = ((r - cy[i]) / (cy[i + 1] - cy[i]))[:, None]; return q[i] * (1 - t) + q[i + 1] * t
    return W, H, lambda r: (full(E, r), full(Nn, r))


def window(w, s, name='naip12'):
    """RGB+NIR (uint8, H x W x 4) on the world grid of window w = [x0, z0, x1, z1] with cell s (pixel centres), area-averaged for coarse cells; 0 = no image"""
    G = SETS[name][0]; e0, n1, nx, ny = grid(name); W, H, ll = lattice(w, s); f = max(1, int(s / G + .3)); D = os.path.join(CACHE, name); out = np.zeros((H, W, 4), np.uint8); nb = max(60, 1500 // f)
    for r0 in range(0, H, nb):
        r = np.arange(r0, min(H, r0 + nb)); e, n = ll(r); ce0, ce1 = math.floor((e.min() - e0) / G) - 2 * f, math.ceil((e.max() - e0) / G) + 2 * f; cn0, cn1 = math.floor((n1 - n.max()) / G) - 2 * f, math.ceil((n1 - n.min()) / G) + 2 * f
        mw, mh = math.ceil((ce1 - ce0) / f), math.ceil((cn1 - cn0) / f); mos = np.zeros((mh * f, mw * f, 4), np.uint8)
        for j in range(max(0, cn0 // N), min(ny - 1, (cn0 + mh * f - 1) // N) + 1):
            for i in range(max(0, ce0 // N), min(nx - 1, (ce0 + mw * f - 1) // N) + 1):
                a0, a1 = max(ce0, i * N), min(ce0 + mw * f, (i + 1) * N); b0, b1 = max(cn0, j * N), min(cn0 + mh * f, (j + 1) * N)
                if a1 <= a0 or b1 <= b0: continue
                with rasterio.open(f'{D}/{i}_{j}.tif') as d: mos[b0 - cn0:b1 - cn0, a0 - ce0:a1 - ce0] = np.moveaxis(d.read(window=((b0 - j * N, b1 - j * N), (a0 - i * N, a1 - i * N))), 0, 2)
        if f > 1: mos = cv2.resize(mos, (mw, mh), interpolation=cv2.INTER_AREA)
        out[r0:r0 + len(r)] = cv2.remap(mos, (((e - e0) / G - ce0) / f - .5).astype(np.float32), (((n1 - n) / G - cn0) / f - .5).astype(np.float32), cv2.INTER_LINEAR)
    return out
