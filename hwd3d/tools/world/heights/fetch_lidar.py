"""USGS lidar over the field -> point cells in the world frame (out/phase4/work_heights/pts/, out/phase4/work_heights/lidar_source.json).

Reads the EPT copy of the survey (see common.py): the octree nodes that touch the window, every level. Every return is kept with its
class, return number, intensity (8 bit) and flight line; points flagged as withheld and the noise classes 7 and 18 are left out.
GPS time gives the flight dates and is then dropped. About 5 minutes and 3 GB of memory.
usage: python3 -I fetch_lidar.py"""
import datetime, http.client, io, os, sys
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *   # noqa: F403
import laspy

SRC = os.path.join(WORK, 'lidar_source.json'); RE = 6378137.0
KEYS = ('x', 'z', 'y', 'cls', 'rn', 'inten', 'src')


def get(u):
    for k in range(6):
        try:
            with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=120) as r: return r.read()
        except urllib.error.HTTPError as e:
            if e.code not in (429, 500, 502, 503, 504): raise
            time.sleep(5 * (k + 1))
        except (OSError, http.client.HTTPException): time.sleep(2 * (k + 1))
    raise SystemExit('lidar: ' + u)


def w2m(x, z):
    la, lo = F.world_to_ll_np(np.asarray(x, float), np.asarray(z, float))
    return np.radians(lo) * RE, RE * np.log(np.tan(np.pi / 4 + np.radians(la) / 2))


def m2w(X, Y):
    """EPSG:3857 metres (null datum shift) -> NAD83(2011) latitude / longitude -> world"""
    return F.ll_to_world_np(np.degrees(2 * np.arctan(np.exp(np.asarray(Y) / RE)) - np.pi / 2), np.degrees(np.asarray(X) / RE))


def nodes(win):
    b = json.loads(get(EPT + 'ept.json')); B = b['bounds']; C = B[3] - B[0]; H = {}
    cx, cy = w2m([win[0], win[0], win[2], win[2]], [win[1], win[3], win[1], win[3]]); x0, x1, y0, y1 = cx.min(), cx.max(), cy.min(), cy.max()
    hier = lambda k: H.update(json.loads(get(EPT + 'ept-hierarchy/' + k + '.json')))
    hier('0-0-0-0'); todo = [(0, 0, 0, 0)]; need = []
    while todo:
        d, i, j, z = todo.pop(); s = C / 2 ** d; k = f'{d}-{i}-{j}-{z}'
        if B[0] + i * s > x1 or B[0] + (i + 1) * s < x0 or B[1] + j * s > y1 or B[1] + (j + 1) * s < y0: continue
        if H.get(k) == -1: hier(k)
        if H.get(k, 0) <= 0: continue
        need.append(k); todo += [(d + 1, i * 2 + a, j * 2 + c, z * 2 + e) for a in (0, 1) for c in (0, 1) for e in (0, 1)]
    return sorted(need)


def node(k):
    raw = get(EPT + 'ept-data/' + k + '.laz'); q = laspy.read(io.BytesIO(raw)); x, z = m2w(q.x, q.y)
    c = np.asarray(q.classification).astype(np.uint8); w = (x >= WIN[0]) & (x < WIN[2]) & (z >= WIN[1]) & (z < WIN[3])
    n_cls = np.bincount(c[w], minlength=256); wh = np.asarray(q.withheld).astype(bool); m = w & ~wh & (c != 7) & (c != 18)
    rn = (np.minimum(np.asarray(q.return_number), 15) << 4 | np.minimum(np.asarray(q.number_of_returns), 15)).astype(np.uint8)
    it = np.asarray(q.intensity)
    return hashlib.sha256(raw).hexdigest(), len(raw), n_cls, int((w & wh).sum()), [x[m], z[m], np.asarray(q.z)[m], c[m], rn[m], it[m], np.asarray(q.point_source_id)[m], np.asarray(q.gps_time)[m]]


def main():
    need = nodes(WIN); print(len(need), 'nodes', flush=True); t0 = time.time()
    acc = {}; lines = []; days = {}; cls = np.zeros(256, int); wh = 0; size = 0; H = hashlib.sha256(); total = 0; imax = 0
    os.makedirs(os.path.join(WORK, 'pts'), exist_ok=True)
    with ThreadPoolExecutor(8) as pool:
        for n, (h, b, nc, w, (x, z, y, c, rn, it, ps, gt)) in enumerate(pool.map(node, need)):
            H.update(h.encode()); size += b; cls += nc; wh += w; total += len(x)
            if not len(x): continue
            imax = max(imax, int(it.max()))
            for s in np.unique(ps):
                s = int(s)
                if s not in lines: lines.append(s)
                day = (datetime.datetime(1980, 1, 6) + datetime.timedelta(seconds=float(np.median(gt[ps == s])) + 1e9 - 18)).strftime('%Y-%m-%d')   # LAS adjusted standard GPS time
                days.setdefault(day, set()).add(s)
            li = np.zeros(65536, np.uint8); li[lines] = np.arange(len(lines)); src = li[ps]
            ci = np.floor(x / CELL).astype(int); cj = np.floor(z / CELL).astype(int)
            q = (np.round((x - ci * CELL) / 0.005).astype(np.uint16), np.round((z - cj * CELL) / 0.005).astype(np.uint16), np.round(y / 0.005).astype(np.int16), c, rn, np.minimum(it / 257, 255).astype(np.uint8), src)
            code = ci * 1000 + cj
            for v in np.unique(code):
                k = code == v; acc.setdefault((int(ci[k][0]), int(cj[k][0])), []).append([a[k] for a in q])
            if n % 400 == 0: print(n, total, f'{time.time() - t0:.0f} s', flush=True)
    for (i, j), L in acc.items(): np.savez_compressed(cell_name(i, j), **{k: np.concatenate([l[n] for l in L]) for n, k in enumerate(KEYS)})
    dump(SRC, {'project': 'CA_AlamedaCounty_2021_B21', 'work_unit': 'CA_AlamedaCo_2_2021', 'licence': 'US public domain (USGS 3DEP)', 'url': EPT, 'nodes': len(need), 'bytes': size,
               'sha256_of_node_sha256': H.hexdigest(), 'retrieved': time.strftime('%Y-%m-%d', time.gmtime()), 'window_xz': WIN, 'points_kept': total, 'withheld_left_out': wh, 'classes_in_window': {str(i): int(v) for i, v in enumerate(cls) if v},
               'flight_days': {d: sorted(s) for d, s in sorted(days.items())}, 'lines': lines, 'intensity_max': imax})
    print('done', total, f'{time.time() - t0:.0f} s', days)


if __name__ == '__main__': main()
