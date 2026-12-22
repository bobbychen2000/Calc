"""Airborne lidar of the SFO landside / north field for the 3-D landside asset: USGS 3DEP point cloud, public domain.

    python3 tools/blender/landside_lidar_fetch.py [--depth 13] [--box x0,z0,x1,z1 ...]

Source: USGS 3D Elevation Program (3DEP), project CA_CaliforniaGaps_B23, work unit CA_CaliforniaGaps_3_B23 (published 2025-04-07), read as an
Entwine Point Tiles (EPT) octree from the USGS / Hobu public bucket s3://usgs-lidar-public (no sign-in, us-west-2). US Government
work: public domain. The octree is stored in EPSG:3857; the source survey is NAD83(2011) and the EPT conversion to 3857 is a null datum
shift, so inverse Mercator gives NAD83(2011) latitude / longitude (checked against the SFO Museum outlines in
landside_lidar_measure.py, `registration`). Elevations are NAVD88 metres (GEOID18).

Output (gitignored, raw download): refs/cache/lidar/ls_<name>.npz with x, z (world metres, js/geo.js), h (NAVD88 m), cls (ASPRS class),
rn / nr (return number / number of returns), and refs/cache/lidar/SOURCES.json. The derived heights that the build uses are committed in
tools/blender/landside_lidar_obs.json (landside_lidar_measure.py).
"""
import argparse
import concurrent.futures as cf
import datetime
import hashlib
import io
import json
import math
import os
import sys
import time
import urllib.request

import laspy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
import geo_frame as GF  # noqa: E402

BASE = 'https://s3-us-west-2.amazonaws.com/usgs-lidar-public/CA_CaliforniaGaps_3_B23/'
UA = {'User-Agent': 'geo-data-fetch/1.0'}
CACHE = os.path.join(ROOT, 'refs', 'cache', 'lidar')
R = 6378137.0
# world boxes (x0, z0, x1, z1), m
BOXES = {
    'north_field': (-2420.0, -2230.0, -1080.0, -1240.0),   # LTP garages + station, United maintenance base, CAC
    'north_east': (-1080.0, -2260.0, -960.0, -1890.0),     # east half of the North Field building 156006993
    'west': (-2420.0, -1240.0, -1900.0, -100.0),           # RCC, AirTrain yard + maintenance facility, West Field Road
    'terminals': (-2100.0, -160.0, -720.0, 760.0),          # AirTrain guideway through the terminal area, garages, hotel, BART
    'superbay': (-300.0, -960.0, 90.0, -640.0),
}


def get(url, tries=5):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=90) as r:
                return r.read()
        except Exception as e:  # noqa: BLE001
            if i == tries - 1: raise
            time.sleep(2.0 * (i + 1)); err = e  # noqa: F841


def merc(lat, lon):
    return R * math.radians(lon), R * math.log(math.tan(math.pi / 4 + math.radians(lat) / 2))


def inv_merc(mx, my):
    return np.degrees(2 * np.arctan(np.exp(my / R)) - math.pi / 2), np.degrees(mx / R)


def to_world(mx, my):
    """vectorised geo_frame.ll_to_world on the GRS80 local tangent plane."""
    lat, lon = inv_merc(mx, my)
    la, lo = np.radians(lat), np.radians(lon)
    sl, cl = np.sin(la), np.cos(la)
    N = GF.GRS80_A / np.sqrt(1 - GF.E2 * sl * sl)
    X, Y, Z = N * cl * np.cos(lo) - GF._O[0], N * cl * np.sin(lo) - GF._O[1], N * (1 - GF.E2) * sl - GF._O[2]
    e = -GF._SL * X + GF._CL * Y
    n = -GF._S0 * GF._CL * X - GF._S0 * GF._SL * Y + GF._C0 * Z
    return e, -n


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--depth', type=int, default=13, help='deepest octree level read (13: ~0.32-m spacing on the ground)')
    ap.add_argument('--only', default='')
    ap.add_argument('--jobs', type=int, default=12)
    a = ap.parse_args()
    os.makedirs(CACHE, exist_ok=True)
    ept_raw = get(BASE + 'ept.json'); ept = json.loads(ept_raw)
    b = ept['bounds']; size = b[3] - b[0]
    hier = {}

    def load(key):
        hier.update(json.loads(get(BASE + 'ept-hierarchy/%s.json' % key)))
    load('0-0-0-0')
    src = json.load(open(os.path.join(CACHE, 'SOURCES.json'))) if os.path.exists(os.path.join(CACHE, 'SOURCES.json')) else {}
    for name, (x0, z0, x1, z1) in BOXES.items():
        if a.only and name not in a.only.split(','): continue
        c = [merc(*GF.world_to_ll(x, z)) for x, z in ((x0, z0), (x1, z0), (x1, z1), (x0, z1))]
        mx0, mx1 = min(p[0] for p in c), max(p[0] for p in c); my0, my1 = min(p[1] for p in c), max(p[1] for p in c)
        todo, keys = ['0-0-0-0'], []
        while todo:
            k = todo.pop(); n = hier.get(k)
            if n is None: continue
            if n == -1:
                load(k); n = hier.get(k)
                if n in (None, -1): continue
            d, ix, iy, iz = map(int, k.split('-'))
            s = size / 2 ** d
            bx0, by0 = b[0] + ix * s, b[1] + iy * s
            if bx0 > mx1 or bx0 + s < mx0 or by0 > my1 or by0 + s < my0: continue
            if n > 0: keys.append(k)
            if d < a.depth:
                todo += ['%d-%d-%d-%d' % (d + 1, 2 * ix + i, 2 * iy + j, 2 * iz + m) for i in (0, 1) for j in (0, 1) for m in (0, 1)]
        print(name, 'tiles', len(keys), 'points', sum(hier[k] for k in keys), flush=True)

        def one(k):
            raw = get(BASE + 'ept-data/%s.laz' % k)
            las = laspy.read(io.BytesIO(raw))
            mx, my = np.asarray(las.x), np.asarray(las.y)
            m = (mx >= mx0) & (mx <= mx1) & (my >= my0) & (my <= my1)
            x, z = to_world(mx[m], my[m])
            return (x, z, np.asarray(las.z)[m], np.asarray(las.classification)[m].astype(np.uint8),
                    np.asarray(las.return_number)[m].astype(np.uint8), np.asarray(las.number_of_returns)[m].astype(np.uint8)), len(raw)
        t = time.time(); parts = []; nb = 0
        with cf.ThreadPoolExecutor(a.jobs) as ex:
            for i, (p, s_) in enumerate(ex.map(one, sorted(keys))):
                parts.append(p); nb += s_
                if i % 50 == 0: print(' ', i, len(keys), '%.0f MB %.0f s' % (nb / 1e6, time.time() - t), flush=True)
        x, z, h, cl, rn, nr = (np.concatenate([p[i] for p in parts]) for i in range(6))
        m = (x >= x0) & (x <= x1) & (z >= z0) & (z <= z1) & (cl != 7) & (cl != 18)            # noise classes dropped
        out = os.path.join(CACHE, 'ls_%s.npz' % name)
        np.savez_compressed(out, x=(x[m] - x0).astype(np.float32), z=(z[m] - z0).astype(np.float32), h=h[m].astype(np.float32), cls=cl[m], rn=rn[m], nr=nr[m],
                            x0=x0, z0=z0, box=np.array([x0, z0, x1, z1]))
        sha = hashlib.sha256(open(out, 'rb').read()).hexdigest()
        print(name, 'kept', int(m.sum()), out, os.path.getsize(out) // 1000000, 'MB', flush=True)
        src['ls_%s.npz' % name] = dict(url=BASE + ' (EPT octree levels 0-%d, world box %s)' % (a.depth, [x0, z0, x1, z1]), licence='public domain (US Government work, USGS 3DEP)',
                                       fetched=datetime.date.today().isoformat(), sha256=sha, points=int(m.sum()), ept_json_sha256=hashlib.sha256(ept_raw).hexdigest(),
                                       tiles=len(keys))
        json.dump(src, open(os.path.join(CACHE, 'SOURCES.json'), 'w'), indent=1)


if __name__ == '__main__':
    main()
