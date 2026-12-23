#!/usr/bin/env python3
"""Lidar points on and beside every road bridge of the NEAR window -> refs/cache/lidar/bridges.npz (resumable: one npz per bridge).

Source: USGS 3DEP lidar as Entwine Point Tiles (public domain), CA_CaliforniaGaps_3_B23 (2023). The EPT is EPSG:3857 made with a null datum
shift, so its lon / lat are NAD83(2011) and go to world coordinates with ll_to_world (NO WGS 84 shift: the 1.6 m error of the first build).
Heights NAVD88 m -> y. Kept: x, z, y, class of all points within the bridge corridor (half width + PAD m)."""
import io, sys, time
from concurrent.futures import ThreadPoolExecutor
import requests, laspy
from roadnet import *   # noqa: F403

EPT = 'https://s3-us-west-2.amazonaws.com/usgs-lidar-public/CA_CaliforniaGaps_3_B23/'; PAD, DEEP = 8.0, 12
S = requests.Session(); S.headers['User-Agent'] = UA; S.mount('https://', requests.adapters.HTTPAdapter(pool_maxsize=16)); H = {}; LOADED = set()


EPT_EAST = 'https://s3-us-west-2.amazonaws.com/usgs-lidar-public/CA_AlamedaCo_2_2021/'      # the eastern landing of the San Mateo-Hayward Bridge (2021)
EPT_COAST = 'https://s3-us-west-2.amazonaws.com/usgs-lidar-public/ARRA-CA_SanFranCoast_2010/'      # the only survey with returns on its deck there (2010)


def get(u):
    for k in range(6):
        try:
            r = S.get(u, timeout=90)
            if r.status_code in (403, 404): return None
            r.raise_for_status(); return r.content
        except requests.RequestException: time.sleep(1 + 2 * k)
    raise SystemExit('lidar: ' + u)


def hier(k, ept=None):
    if k not in LOADED: LOADED.add(k); b = get((ept or EPT) + 'ept-hierarchy/' + k + '.json'); H.update(json.loads(b) if b else {})


def w2m(x, z):
    la, lo = GF.world_to_ll_np(np.asarray(x, float), np.asarray(z, float)); R_ = 6378137.0; return np.radians(lo) * R_, R_ * np.log(np.tan(np.pi / 4 + np.radians(la) / 2))


def m2w(X, Y):
    R_ = 6378137.0; return GF.ll_to_world_np(np.degrees(2 * np.arctan(np.exp(np.asarray(Y) / R_)) - np.pi / 2), np.degrees(np.asarray(X) / R_))


def main(W=None):
    """W: other ways than the bridges of the NEAR window (build_approaches.py), files <id>.npz"""
    H.clear(); LOADED.clear(); J = json.loads(get(EPT + 'ept.json')); b = J['bounds']; C = b[3] - b[0]; os.makedirs(os.path.join(LID, 'br'), exist_ok=True); hier('0-0-0-0'); W = [w for w in network() if w['bridge']] if W is None else W; print(len(W), 'bridges', flush=True); t0 = time.time(); tot = 0
    pool = ThreadPoolExecutor(10); ram = {}
    def node(k):
        raw = get(EPT + 'ept-data/' + k + '.laz')
        if raw is None: return None
        L = laspy.read(io.BytesIO(raw)); return np.column_stack([L.x, L.y, L.z]).astype(np.float64), np.asarray(L.classification, np.uint8)
    for n, w in enumerate(sorted(W, key=lambda w_: (round(w_['xz'][0][0] / 400), w_['xz'][0][1]))):
        f = os.path.join(LID, 'br', f"{w['id']}.npz")
        if os.path.exists(f): continue
        g = LineString(w['xz']).buffer(w['w'] / 2 + PAD); gx = [w2m(*np.asarray(p.exterior.coords).T) for p in rings(g)]; M = unary_union([Polygon(np.column_stack(q)).buffer(0) for q in gx]); todo = [(0, 0, 0)]; need = []
        zc = int((20 - b[2]) / C * 2 ** DEEP)
        while todo:
            d, i, j = todo.pop(); s = C / 2 ** d; q = box(b[0] + i * s, b[1] + j * s, b[0] + (i + 1) * s, b[1] + (j + 1) * s)
            if not q.intersects(M): continue
            zs = {zc >> (DEEP - d)} | ({(zc >> (DEEP - d)) + 1, (zc >> (DEEP - d)) + 2, max(0, (zc >> (DEEP - d)) - 1)} if d > 8 else set()); any_ = False
            for z in zs:
                k = f'{d}-{i}-{j}-{z}'
                if H.get(k) == -1: hier(k)
                if H.get(k, 0) > 0:
                    any_ = True
                    if d >= 8: need.append(k)
            if any_ and d < DEEP: todo += [(d + 1, i * 2 + a, j * 2 + c) for a in (0, 1) for c in (0, 1)]
        new = [k for k in need if k not in ram]
        for k, r in zip(new, pool.map(node, new)): ram[k] = r
        P = [ram[k] for k in need if ram.get(k) is not None]
        for k in list(ram)[:-400]: ram.pop(k)
        if not P: np.savez(f, x=np.zeros(0)); continue
        A = np.vstack([p[0] for p in P]); c = np.concatenate([p[1] for p in P]); x, z = m2w(A[:, 0], A[:, 1]); from shapely import contains_xy
        m = contains_xy(g, x, z); np.savez_compressed(f, x=x[m].astype(np.float32), z=z[m].astype(np.float32), y=(A[m, 2] + DY).astype(np.float32), c=c[m]); tot += int(m.sum())
        if n % 10 == 0: print(n, w['id'], w['tags'].get('name', w['tags'].get('ref', '')), 'nodes', len(need), 'points', int(m.sum()), 'class 17', int((c[m] == 17).sum()), f'{time.time() - t0:.0f} s', flush=True)
    F = sorted(os.listdir(os.path.join(LID, 'br'))); import hashlib; h = hashlib.sha256()
    for q in F: h.update(open(os.path.join(LID, 'br', q), 'rb').read())
    json.dump({'url': [EPT, EPT_EAST, EPT_COAST], 'licence': 'US public domain (USGS 3DEP)', 'files': len(F), 'sha256_of_all': h.hexdigest(), 'retrieved': time.strftime('%Y-%m-%dT%H:%MZ', time.gmtime()), 'crs': 'EPSG:3857 with +nadgrids=@null -> NAD83(2011) lon / lat -> world (no WGS 84 shift)'}, open(os.path.join(LID, 'SOURCES.json'), 'w'), indent=1); print('done', len(F))


def area(win, ept):
    """all points of a small window, every height -> <LID>/east_<project>.npz"""
    f = os.path.join(LID, 'east_' + ept.split('/')[-2] + '.npz')
    if os.path.exists(f): print('have', os.path.basename(f)); return
    H.clear(); LOADED.clear(); b = json.loads(get(ept + 'ept.json'))['bounds']; C = b[3] - b[0]; hier('0-0-0-0', ept); M = Polygon(np.column_stack(w2m(*np.asarray(box(*win).exterior.coords).T))); todo = [(0, 0, 0, 0)]; need = []
    while todo:
        d, i, j, z = todo.pop(); s = C / 2 ** d; k = f'{d}-{i}-{j}-{z}'
        if not box(b[0] + i * s, b[1] + j * s, b[0] + (i + 1) * s, b[1] + (j + 1) * s).intersects(M): continue
        if H.get(k) == -1: H.pop(k); LOADED.discard(k); hier(k, ept)
        if H.get(k, 0) <= 0: continue
        if d >= 7: need.append(k)
        todo += [(d + 1, i * 2 + a, j * 2 + c, z * 2 + e) for a in (0, 1) for c in (0, 1) for e in (0, 1)]
    def node(k): L = laspy.read(io.BytesIO(get(ept + 'ept-data/' + k + '.laz'))); return np.column_stack([L.x, L.y, L.z]), np.asarray(L.classification, np.uint8)
    R = list(ThreadPoolExecutor(8).map(node, need)); A = np.vstack([r[0] for r in R]); c = np.concatenate([r[1] for r in R]); x, z = m2w(A[:, 0], A[:, 1]); m = (x > win[0]) & (x < win[2]) & (z > win[1]) & (z < win[3])
    np.savez_compressed(f, x=x[m].astype(np.float32), z=z[m].astype(np.float32), y=(A[m, 2] + DY).astype(np.float32), c=c[m]); print(os.path.basename(f), len(need), 'nodes', int(m.sum()), 'points', flush=True)


if __name__ == '__main__': main()
