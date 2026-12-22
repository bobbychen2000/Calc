#!/usr/bin/env python3
"""USDA NAIP 2024 (R, G, B, near infrared): 1.2 m over the land-look window -> refs/cache/naip12/<i>_<j>.tif, 0.6 m (native) under the
first climb -> refs/cache/naip06/ (resumable, tiles of 2000 px)

Input of build_land.py (ground albedo) and build_city.py (roofs, tree crowns). Public domain (US government work), flown 20 May 2024.
Source: USDA FPAC-BC-GEO image service (public domain; tools/imagery/naip_fetch.py has the terms), exportImage in EPSG:26910 on a 1.2 m grid."""
import io, sys, time, urllib.parse
from concurrent.futures import ThreadPoolExecutor
import requests, rasterio
from geodata import *   # noqa: F403
from pyproj import Transformer

URL = 'https://apps.geo.fpac.usda.gov/geo-imagery/rest/services/naip/conus_naip/ImageServer'; N = 2000
SETS = {'naip12': (1.2, [-13600.0, -11800.0, 13800.0, 13800.0]), 'naip06': (0.6, [-5060.0, -3510.0, -1660.0, -110.0])}


def grid(name):
    G, WIN = SETS[name]
    la0, lo0, la1, lo1 = ll_bbox(WIN, 0); tr = Transformer.from_crs(4269, 26910, always_xy=True); P = [tr.transform(lo, la) for la in np.linspace(la0, la1, 5) for lo in np.linspace(lo0, lo1, 5)]; s = G * N
    f = lambda v, r: r(v / s) * s
    return f(min(p[0] for p in P), math.floor), f(max(p[1] for p in P), math.ceil), round((f(max(p[0] for p in P), math.ceil) - f(min(p[0] for p in P), math.floor)) / s), round((f(max(p[1] for p in P), math.ceil) - f(min(p[1] for p in P), math.floor)) / s)


def main():
    for k in SETS: fetch(k)


def fetch(name):
    G = SETS[name][0]; DIR = os.path.join(CACHE, name); os.makedirs(DIR, exist_ok=True); e0, n1, nx, ny = grid(name); print(name, 'tiles', nx, ny, flush=True); S = requests.Session(); S.headers['User-Agent'] = UA; t0 = time.time()
    rule = json.dumps({'mosaicMethod': 'esriMosaicCenter', 'where': "year_ts=2024 AND ST='CA'"})
    def one(q):
        i, j = q; f = os.path.join(DIR, f'{i}_{j}.tif')
        if os.path.exists(f): return
        s = G * N; bb = (e0 + i * s, n1 - (j + 1) * s, e0 + (i + 1) * s, n1 - j * s); p = dict(bbox=','.join('%.3f' % v for v in bb), bboxSR=26910, imageSR=26910, size=f'{N},{N}', format='tiff', pixelType='U8', interpolation='RSP_BilinearInterpolation', compression='LZ77', mosaicRule=rule, f='image')
        for k in range(8):
            try:
                r = S.get(URL + '/exportImage?' + urllib.parse.urlencode(p), timeout=300); r.raise_for_status()
                with rasterio.open(io.BytesIO(r.content)) as d:
                    a = d.read(); assert a.shape == (4, N, N) or a.shape[0] >= 4, a.shape; assert abs(d.transform.c - bb[0]) < 1e-2 and abs(d.transform.f - bb[3]) < 1e-2
                    with rasterio.open(f + '.p', 'w', driver='GTiff', width=N, height=N, count=4, dtype='uint8', crs='EPSG:26910', transform=rasterio.transform.from_origin(bb[0], bb[3], G, G), tiled=True, blockxsize=500 // 16 * 16, blockysize=500 // 16 * 16, compress='deflate', predictor=2) as o: o.write(a[:4])
                os.replace(f + '.p', f); print(i, j, f'{time.time() - t0:.0f} s', a[:3].max(0).astype(bool).mean().round(3), flush=True); return
            except Exception as e: print(i, j, 'retry', type(e).__name__, str(e)[:120], flush=True); time.sleep(3 + 4 * k)
        raise SystemExit(f'NAIP tile {i} {j} failed')
    with ThreadPoolExecutor(4) as P: list(P.map(one, [(i, j) for j in range(ny) for i in range(nx)]))
    import hashlib; h = hashlib.sha256(); F = sorted(q for q in os.listdir(DIR) if q.endswith('.tif'))
    for q in F: h.update(open(os.path.join(DIR, q), 'rb').read())
    json.dump({'tiles (%d x %d px at %.1f m, EPSG:26910)' % (N, N, G): {'url': URL + ' exportImage, mosaicRule ' + rule, 'licence': 'US public domain (USDA NAIP; credit: USDA Farm Production and Conservation - Business Center, Geospatial Enterprise Operations)', 'files': len(F), 'sha256_of_all': h.hexdigest(), 'retrieved': time.strftime('%Y-%m-%dT%H:%MZ', time.gmtime()), 'flown': '2024-05-20', 'use': 'ground albedo (build_land.py), roofs and tree crowns (build_city.py)'}}, open(os.path.join(DIR, 'SOURCES.json'), 'w'), indent=1); print('done', len(F))


if __name__ == '__main__': main()
