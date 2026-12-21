#!/usr/bin/env python3
"""Stage 3: height files and the mesh quadtrees -> data/terrain/height_hi.bin, height_lo.bin, lod.bin

Mesh: a quadtree over +-61.44 km; a leaf is a tile of 16 x 16 cells, cell = 7680 m / 2^level (level 11 = 3.75 m). A tile is split while
its surface misses the height field (95th percentile, 0.3 x the largest miss) by more than a tolerance that grows with the distance from the climb corridor of the 28s (the
camera path), or its shore line is coarser than the horizontal one. Neighbouring leaves differ by at most one level (the JS mesher snaps
the odd edge vertices of the finer one: no cracks). Tiles entirely under the Bay / ocean are dropped (the water plane hides them).
"""
import sys, time
import numpy as np
from geodata import *   # noqa: F403
from field import Field
import pack

R, T = 61440.0, 16
# the camera path: runway 28 departure end, straight out over San Bruno, the gap, the coast (and the final approach over the Bay)
CORR = [(3800, 2600), (0, 300), (-3233, -1918), (-6200, -3300), (-9500, -5000)]
TIERS = {   # tol0 (m), slope of the tolerance with distance, deepest level, horizontal shore tolerance at 0 and its slope, file
    'ultra': (0.30, 1 / 2000, 11, 1.4, 0.0032, 'height_hi.bin'), 'high': (0.50, 1 / 1150, 11, 2.7, 0.0050, 'height_hi.bin'), 'medium': (0.8, 1 / 800, 10, 3.0, 0.0070, 'height_hi.bin'),
    'low': (1.1, 1 / 420, 10, 5.4, 0.011, 'height_lo.bin'), 'lite': (1.4, 1 / 300, 10, 5.4, 0.014, 'height_lo.bin')}


def corr_dist(x, z):
    d = np.hypot(np.maximum(np.abs(np.asarray(x) + 300) - 1900, 0), np.maximum(np.abs(np.asarray(z) + 200) - 1800, 0))     # the airfield counts as the corridor
    for (ax, az), (bx, bz) in zip(CORR[:-1], CORR[1:]):
        dx, dz = bx - ax, bz - az; t = np.clip(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1); d = np.minimum(d, np.hypot(x - ax - t * dx, z - az - t * dz))
    return d


def leaves(F, tol0, k, deep, sh0, shk, lakes, roads=None, rk=0.004):
    M = 4; out = []; cur = np.array([(i, j) for j in range(16) for i in range(16)], np.int64); lev = 4   # (level 4: 480 m cells)
    while len(cur):
        size = 2 * R / 2 ** lev; keep = []; split = []
        for c in range(0, len(cur), 256):
            q = cur[c:c + 256]; x0 = -R + q[:, 0] * size; z0 = -R + q[:, 1] * size; f = np.arange(T * M + 1) / (T * M) * size
            X = x0[:, None, None] + f[None, None, :]; Z = z0[:, None, None] + f[None, :, None]; h = F(X, Z); n = T * M
            w = (np.arange(n + 1) % M) / M; b = (np.arange(n + 1) // M); b = np.minimum(b, T - 1); w = np.where(np.arange(n + 1) == n, 1.0, w)
            g = h[:, ::M, ::M]; gx = g[:, :, b] * (1 - w) + g[:, :, b + 1] * w; s = gx[:, b, :] * (1 - w)[None, :, None] + gx[:, b + 1, :] * w[None, :, None]
            e = np.abs(h - s); e = np.maximum(np.percentile(e.reshape(len(q), -1), 95, axis=1), e.max((1, 2)) * 0.3); d = np.maximum(0, corr_dist(x0 + size / 2, z0 + size / 2) - size * 0.7); tol = tol0 + d * k
            shore = (h.max((1, 2)) > 0) & (h.min((1, 2)) < 0)
            for L in lakes:
                bb = L['ring'].bounds; near = (x0 < bb[2]) & (x0 + size > bb[0]) & (z0 < bb[3]) & (z0 + size > bb[1]); shore |= near & (h.max((1, 2)) > L['level'] + 0.2) & (h.min((1, 2)) < L['level'] - 0.35)
            cell = size / T; go = (e > tol) | (shore & (cell * 0.35 > sh0 + d * shk)); under = h.max((1, 2)) < -0.3
            if roads is not None: go |= roads(x0, z0, size) & (cell > 7.6 + d * rk)
            go &= ~under; sp = go & (lev < deep)
            split += [q[sp]]; keep += [q[~sp & ~under]]
        for a in keep:
            for i, j in a: out.append((lev, i, j))
        S = np.concatenate(split) if split else np.zeros((0, 2), np.int64); cur = np.concatenate([S * 2 + o for o in ((0, 0), (1, 0), (0, 1), (1, 1))]) if len(S) else S; lev += 1
    # 2:1 balance
    D = set(out)
    def leaf_at(l, i, j):   # the leaf covering tile (l, i, j) at its level or coarser
        while l >= 4:
            if (l, i, j) in D: return (l, i, j)
            l -= 1; i >>= 1; j >>= 1
        return None
    stack = sorted(D, reverse=True)
    while stack:
        l, i, j = stack.pop()
        if (l, i, j) not in D: continue
        for di, dj in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            a, b = i + di, j + dj
            if a < 0 or b < 0 or a >= 2 ** l or b >= 2 ** l: continue
            q = leaf_at(l, a, b)
            if q and q[0] < l - 1:
                D.remove(q); ql, qi, qj = q
                for o in ((0, 0), (1, 0), (0, 1), (1, 1)): c = (ql + 1, qi * 2 + o[0], qj * 2 + o[1]); D.add(c); stack.append(c)
                stack.append((l, i, j))
    return sorted(D)


def road_tiles():
    """(x0, z0, size) -> does the tile hold ground seated under a road (build_height.py carve)"""
    m = np.load(os.path.join(WORK, 'near_seat.npy'))[::2, ::2]; I = np.zeros((m.shape[0] + 1, m.shape[1] + 1), np.int64); I[1:, 1:] = m.cumsum(0).cumsum(1); c = lambda v, o, n: np.clip(np.round((v - o) / 5.0).astype(int), 0, n)
    def q(x0, z0, size):
        a, b, u, v = c(x0, NEAR[0], m.shape[1]), c(x0 + size, NEAR[0], m.shape[1]), c(z0, NEAR[1], m.shape[0]), c(z0 + size, NEAR[1], m.shape[0]); return (I[v, b] - I[u, b] - I[v, a] + I[u, a]) > 6
    return q


def main():
    D = np.load(os.path.join(WORK, 'height.npz')); J = json.load(open(os.path.join(WORK, 'height.json')))
    lk = [L for L in J['lakes']]; verts, LL = [], []; nv = 0
    for L in lk:
        r = Polygon(L['ring']).simplify(1.2); a = np.array(r.exterior.coords[:-1])
        LL.append({'name': L['name'], 'osm': L['osm'], 'level': round(L['level'], 3), 'navd88': round(L['level'] - DY, 2), 'v': [nv, len(a)], 'area': round(L['area']), 'src': 'obs'}); verts.append(a); nv += len(a)
    V = np.vstack(verts).astype(np.float32)
    meta = {'kind': 'height', 'patches': J['patches'], 'lakes': LL, 'src': 'USGS 3DEP (public domain); shore lines, lakes: OpenStreetMap contributors (ODbL), USDA NAIP 2024'}
    for name, keys, st in (('height_hi.bin', ('r0', 'r1', 'r2'), (5, 30, 120)), ('height_lo.bin', ('l0', 'l1', 'l2'), (20, 60, 240))):
        S = []
        for n, P in enumerate(J['patches']):
            a, s = D['p%d' % n], P['s']
            if name == 'height_lo.bin' : a, s = a[::2, ::2], s * 2
            S.append(('p%d' % n, 'h16', a, {'x0': P['x0'], 'z0': P['z0'], 's': s, 'label': P['name']}))
        for k, s, w in zip(keys, st, (NEAR, MID, FAR)): S.append((k, 'h16', D[k], {'x0': w[0], 'z0': w[1], 's': float(s)}))
        S += [('lakeV', 'f32', V, {})]; pack.write(os.path.join(OUT, name), meta, S)
    lakes = [{'ring': Polygon(L['ring']), 'level': L['level']} for L in lk]; S = []; info = {}; roads = road_tiles()
    only = [a for a in sys.argv[1:] if a in TIERS]
    for t, (tol0, k, deep, sh0, shk, f) in TIERS.items():
        t0 = time.time(); Q = leaves(Field(f), tol0, k, deep, sh0, shk, lakes, roads if f == 'height_hi.bin' else None, {'ultra': 0.001, 'high': 0.0016}.get(t, 0.004)); a = np.array(Q); c = np.bincount(a[:, 0], minlength=12)
        info[t] = {'tiles': len(Q), 'vertices': len(Q) * (T + 1) ** 2, 'triangles': len(Q) * 2 * T * T, 'per_level': {int(l): int(n) for l, n in enumerate(c) if n}, 'file': f, 'tol0': tol0, 'tol_per_m': k}
        S.append((t, 'u16', a.astype(np.uint16), {})); print(t, info[t], f'{time.time() - t0:.0f} s', flush=True)
    pack.write(os.path.join(OUT, 'lod.bin'), {'kind': 'lod', 'R': R, 'T': T, 'tiers': info}, S)


if __name__ == '__main__': main()
