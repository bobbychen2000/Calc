#!/usr/bin/env python3
"""Heights of buildings and trees from the 3DEP lidar -> refs/cache/terrain_work/hag/<i>_<j>.npy (2 km tiles of the land-look window; resumable)

Source: the Entwine tiles of fetch_lidar.py (CA_CaliforniaGaps_3_B23, 2023), octree levels 5 - 10 (all of them together: about one point per 3 m2),
level 11 inside CORE (four times denser). Kept: points of class 1 (unclassified = roofs, trees, cars, wires) and 17 between 1.2 and 90 m above the 3DEP
ground: x, z (cm in the tile), height above the ground (cm)."""
import sys, time
from fetch_lidar import *   # noqa: F403

WIN = [-13600.0, -11800.0, 13800.0, 13800.0]; CORE = [-10500.0, -6500.0, 1500.0, 3500.0]; T = 2000.0; DST = os.path.join(WORK, 'hag')


def main():
    J = json.loads(get(EPT + 'ept.json')); b = J['bounds']; C = b[3] - b[0]; hier('0-0-0-0'); os.makedirs(DST, exist_ok=True); t0 = time.time()
    G = [(NEAR, 2.5, np.load(os.path.join(WORK, 'near.npy'), mmap_mode='r')), (MID, 10.0, np.load(os.path.join(WORK, 'mid.npy'), mmap_mode='r'))]
    def ground(x, z):
        y = np.full(len(x), np.nan, np.float32)
        for w, s, a in reversed(G):
            u, v = ((x - w[0]) / s).astype(np.float32), ((z - w[1]) / s).astype(np.float32); m = (u >= 0) & (v >= 0) & (u < a.shape[1] - 1) & (v < a.shape[0] - 1)
            if not m.any(): continue
            U, V = u[m], v[m]; i, j = U.astype(np.int64), V.astype(np.int64); U -= i; V -= j; y[m] = (a[j, i] * (1 - U) + a[j, i + 1] * U) * (1 - V) + (a[j + 1, i] * (1 - U) + a[j + 1, i + 1] * U) * V
        return y
    def mb(w): P = w2m([w[0], w[2], w[0], w[2]], [w[1], w[1], w[3], w[3]]); return box(min(P[0]), min(P[1]), max(P[0]), max(P[1]))
    pool = ThreadPoolExecutor(12)
    nx, nz = math.ceil((WIN[2] - WIN[0]) / T), math.ceil((WIN[3] - WIN[1]) / T); todo = []; CM = mb(CORE); WM = mb(WIN)
    lev = [(0, 0, 0, 0)]                                        # nodes per level, each assigned to the tiles it touches through its own points
    for d in range(0, 12):
        s = C / 2 ** d; nxt = []
        for k in lev:
            q = box(b[0] + k[1] * s, b[1] + k[2] * s, b[0] + (k[1] + 1) * s, b[1] + (k[2] + 1) * s)
            if not q.intersects(CM if d == 11 else WM): continue
            key = '%d-%d-%d-%d' % k
            if H.get(key) == -1: hier(key)
            if H.get(key, 0) <= 0: continue
            if d >= 5: todo.append(key)
            nxt += [(d + 1, k[1] * 2 + a, k[2] * 2 + e, k[3] * 2 + f) for a in (0, 1) for e in (0, 1) for f in (0, 1)]
        lev = nxt; print('level', d, 'nodes so far', len(todo), flush=True)
    def node(k):
        raw = get(EPT + 'ept-data/' + k + '.laz'); L = laspy.read(io.BytesIO(raw)); c = np.asarray(L.classification, np.uint8); m = (c == 1) | (c == 17)
        x, z = m2w(np.asarray(L.x)[m], np.asarray(L.y)[m]); h = np.asarray(L.z)[m] + DY - ground(x, z); m = (h > 1.2) & (h < 90) & (x >= WIN[0]) & (z >= WIN[1]) & (x < WIN[0] + nx * T) & (z < WIN[1] + nz * T)
        return x[m], z[m], h[m]
    parts = {}; n = 0
    for k in range(0, len(todo), 48):
        for x, z, h in pool.map(node, todo[k:k + 48]):
            i, j = ((x - WIN[0]) // T).astype(int), ((z - WIN[1]) // T).astype(int); q = j * nx + i; o = np.argsort(q, kind='stable'); q, x, z, h = q[o], x[o], z[o], h[o]; u, st = np.unique(q, return_index=True); st = list(st) + [len(q)]
            for a, s0, s1 in zip(u, st[:-1], st[1:]):
                i_, j_ = int(a) % nx, int(a) // nx; parts.setdefault((i_, j_), []).append(np.column_stack([np.round((x[s0:s1] - WIN[0] - i_ * T) * 30), np.round((z[s0:s1] - WIN[1] - j_ * T) * 30), np.round(h[s0:s1] * 100)]).astype(np.uint16))
            n += len(q)
        if k % 480 == 0: print(k, '/', len(todo), f'{n / 1e6:.1f} M points', f'{time.time() - t0:.0f} s', flush=True)
    for (i, j), P in parts.items(): np.save(os.path.join(DST, f'{i}_{j}.npy'), np.vstack(P))     # x, z in 1/30 m from the tile corner, height in cm
    json.dump({'win': WIN, 'tile': T, 'nx': nx, 'nz': nz, 'core': CORE, 'points': n, 'nodes': len(todo), 'url': EPT, 'licence': 'US public domain (USGS 3DEP)', 'retrieved': time.strftime('%Y-%m-%dT%H:%MZ', time.gmtime())}, open(os.path.join(DST, 'meta.json'), 'w'), indent=1); print('done', n, f'{time.time() - t0:.0f} s')


if __name__ == '__main__': main()
