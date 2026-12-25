"""USGS lidar tiles over the field -> point cells in the world frame (out/phase4/work_heights/pts/, out/phase4/work_heights/lidar_source.json).

One tile per call argument (or all): download, checksum, convert, write, delete the raw file. Every return is kept with its class, return
number, intensity (8 bit) and flight line. GPS time is used for the flight dates and then dropped.
usage: python3 -I fetch_lidar.py [w6090n2064 ...]"""
import datetime, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *   # noqa: F403
import laspy
from pyproj import Transformer

SRC = os.path.join(WORK, 'lidar_source.json')


def main(tiles):
    J = json.load(open(SRC)) if os.path.exists(SRC) else {'project': 'CA_AlamedaCounty_2021_B21', 'work_unit': 'CA_AlamedaCo_2_2021', 'licence': 'US public domain (USGS 3DEP)', 'tiles': {}, 'lines': []}
    tr = Transformer.from_crs(6420, 6318, always_xy=True)
    os.makedirs(os.path.join(WORK, 'pts'), exist_ok=True)
    for t in tiles:
        if t in J['tiles']: print('have', t); continue
        url = LAZ.format(t); p = os.path.join(DL, t + '.laz')
        if not os.path.exists(p): download(url, p)
        rec = {'url': url, 'bytes': os.path.getsize(p), 'sha256': sha256(p), 'retrieved': time.strftime('%Y-%m-%d', time.gmtime())}
        acc = {}; n_all = n_in = 0; cls_n = np.zeros(256, int); days = {}
        with laspy.open(p) as f:
            h = f.header; crs = h.parse_crs(); rec['las_version'] = str(h.version); rec['crs'] = crs.name if crs else None; rec['points'] = int(h.point_count)
            assert crs and '6420' in str([c.to_epsg() for c in crs.sub_crs_list]) + str(crs.to_epsg()), crs
            for q in f.chunk_iterator(4_000_000):
                X = np.asarray(q.x); Y = np.asarray(q.y); Z = np.asarray(q.z); n_all += len(X)
                lon, lat = tr.transform(X, Y); x, z = F.ll_to_world_np(lat, lon)
                c = np.asarray(q.classification).astype(np.uint8); wh = np.asarray(q.withheld).astype(bool)
                m = (x >= WIN[0]) & (x < WIN[2]) & (z >= WIN[1]) & (z < WIN[3]) & ~wh & (c != 7) & (c != 18)   # noise and withheld points out
                cls_n += np.bincount(c[(x >= WIN[0]) & (x < WIN[2]) & (z >= WIN[1]) & (z < WIN[3])], minlength=256)
                if not m.any(): continue
                x, z, y, c = x[m], z[m], Z[m] * FTUS, c[m]; n_in += len(x)
                rn = (np.minimum(np.asarray(q.return_number)[m], 15) << 4 | np.minimum(np.asarray(q.number_of_returns)[m], 15)).astype(np.uint8)
                it = np.minimum(np.asarray(q.intensity)[m] / 256, 255).astype(np.uint8)
                psid = np.asarray(q.point_source_id)[m]; gt = np.asarray(q.gps_time)[m]
                for s in np.unique(psid):
                    k = int(s)
                    g = gt[psid == s]; day = (datetime.datetime(1980, 1, 6) + datetime.timedelta(seconds=float(np.median(g)) + 1e9 - 18)).strftime('%Y-%m-%d')
                    days.setdefault(day, set()).add(k)
                    if k not in J['lines']: J['lines'].append(k)
                li = {v: i for i, v in enumerate(J['lines'])}; src = np.vectorize(li.get, otypes=[np.uint8])(psid)
                ci = np.floor(x / CELL).astype(int); cj = np.floor(z / CELL).astype(int)
                for i, j in set(zip(ci.tolist(), cj.tolist())):
                    k = (ci == i) & (cj == j)
                    acc.setdefault((i, j), []).append((np.round((x[k] - i * CELL) / 0.005).astype(np.uint16), np.round((z[k] - j * CELL) / 0.005).astype(np.uint16), np.round(y[k] / 0.005).astype(np.int16), c[k], rn[k], it[k], src[k]))
        for (i, j), L in acc.items():
            A = [np.concatenate([l[n] for l in L]) for n in range(7)]; fn = cell_name(i, j)
            if os.path.exists(fn):
                d = np.load(fn); A = [np.concatenate([d[k], a]) for k, a in zip(('x', 'z', 'y', 'cls', 'rn', 'inten', 'src'), A)]
            np.savez_compressed(fn, **dict(zip(('x', 'z', 'y', 'cls', 'rn', 'inten', 'src'), A)))
        rec.update(points_in_window=n_in, classes_in_window={str(i): int(v) for i, v in enumerate(cls_n) if v}, flight_days={d: sorted(s) for d, s in sorted(days.items())})
        J['tiles'][t] = rec; dump(SRC, J); os.remove(p); print(t, n_all, n_in, rec['classes_in_window'], rec['flight_days'], flush=True)


if __name__ == '__main__': main(sys.argv[1:] or TILES)
