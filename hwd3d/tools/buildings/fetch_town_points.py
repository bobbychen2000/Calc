"""Coarse levels of the USGS laser survey over the town around the airport -> out/phase4/dl/town/points.npz (local, not committed).

The survey is the one of tools/world/heights/ (CA_AlamedaCo_2_2021, flown August 2019, public domain); here only the octree nodes down to a
point distance of about 1.6 m are read, over 8 x 7 km. Kept: place, height, ground or not, last return or not. Noise and withheld points are left out.
usage: hwd3d/out/phase4/pyenv_heights/bin/python3 -I fetch_town_points.py [depth]"""
import hashlib, io, json, os, sys, time, urllib.error, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np
HWD = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
sys.path.insert(0, os.path.join(HWD, 'tools', 'common')); sys.path.insert(0, os.path.join(HWD, 'tools', 'world', 'heights'))
import hwd_frame as F                                    # noqa: E402
import laspy                                             # noqa: E402

EPT = 'https://s3-us-west-2.amazonaws.com/usgs-lidar-public/CA_AlamedaCo_2_2021/'; RE = 6378137.0
WIN = (-4050.0, -3550.0, 4050.0, 3550.0); OUT = os.path.join(HWD, 'out', 'phase4', 'dl', 'town'); UA = {'User-Agent': 'python-urllib (height data tools)'}


def get(u):
    for k in range(6):
        try:
            with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=120) as r: return r.read()
        except urllib.error.HTTPError as e:
            if e.code not in (429, 500, 502, 503, 504): raise
            time.sleep(5 * (k + 1))
        except OSError: time.sleep(2 * (k + 1))
    raise SystemExit('no answer: ' + u)


def w2m(x, z):
    la, lo = F.world_to_ll_np(np.asarray(x, float), np.asarray(z, float)); return np.radians(lo) * RE, RE * np.log(np.tan(np.pi / 4 + np.radians(la) / 2))


def m2w(X, Y): return F.ll_to_world_np(np.degrees(2 * np.arctan(np.exp(np.asarray(Y) / RE)) - np.pi / 2), np.degrees(np.asarray(X) / RE))


def nodes(win, deep):
    b = json.loads(get(EPT + 'ept.json')); B = b['bounds']; C = B[3] - B[0]; H = {}; print('cube', C, 'span', b['span'], 'spacing at', deep, C / b['span'] / 2 ** deep, 'm (map metres)', flush=True)
    cx, cy = w2m([win[0], win[0], win[2], win[2]], [win[1], win[3], win[1], win[3]]); x0, x1, y0, y1 = cx.min(), cx.max(), cy.min(), cy.max()
    hier = lambda k: H.update(json.loads(get(EPT + 'ept-hierarchy/' + k + '.json'))); hier('0-0-0-0'); todo = [(0, 0, 0, 0)]; need = []
    while todo:
        d, i, j, z = todo.pop(); s = C / 2 ** d; k = f'{d}-{i}-{j}-{z}'
        if d > deep or B[0] + i * s > x1 or B[0] + (i + 1) * s < x0 or B[1] + j * s > y1 or B[1] + (j + 1) * s < y0: continue
        if H.get(k) == -1: hier(k)
        if H.get(k, 0) <= 0: continue
        need.append(k); todo += [(d + 1, i * 2 + a, j * 2 + c, z * 2 + e) for a in (0, 1) for c in (0, 1) for e in (0, 1)]
    return sorted(need), sum(H[k] for k in need)


def node(k):
    raw = get(EPT + 'ept-data/' + k + '.laz'); q = laspy.read(io.BytesIO(raw)); x, z = m2w(q.x, q.y); c = np.asarray(q.classification).astype(np.uint8)
    m = (x >= WIN[0]) & (x < WIN[2]) & (z >= WIN[1]) & (z < WIN[3]) & (c != 7) & (c != 18) & ~np.asarray(q.withheld).astype(bool)
    return hashlib.sha256(raw).hexdigest(), len(raw), x[m].astype(np.float32), z[m].astype(np.float32), np.asarray(q.z)[m].astype(np.float32), (c[m] == 2), (np.asarray(q.number_of_returns)[m] > 1)


def main():
    deep = int(sys.argv[1]) if len(sys.argv) > 1 else 7; need, n = nodes(WIN, deep); print(len(need), 'nodes', n, 'points', flush=True)
    if '--count' in sys.argv: return
    H = hashlib.sha256(); size = 0; P = [[] for _ in range(5)]; t = time.time()
    with ThreadPoolExecutor(8) as pool:
        for i, r in enumerate(pool.map(node, need)):
            H.update(r[0].encode()); size += r[1]; [a.append(b) for a, b in zip(P, r[2:])]
            if i % 100 == 0: print(i, f'{time.time() - t:.0f} s', size, flush=True)
    os.makedirs(OUT, exist_ok=True); x, z, y, g, m = [np.concatenate(a) for a in P]; np.savez(os.path.join(OUT, 'points.npz'), x=x, z=z, y=y, ground=g, multi=m)
    json.dump({'url': EPT, 'depth': deep, 'nodes': len(need), 'bytes': size, 'sha256_of_node_sha256': H.hexdigest(), 'points': int(len(x)), 'window': WIN, 'licence': 'US public domain (USGS 3DEP)', 'flown': '2019-08-14 and 2019-08-15'}, open(os.path.join(OUT, 'points.json'), 'w'), indent=1); print('done', len(x), size)


if __name__ == '__main__': main()
