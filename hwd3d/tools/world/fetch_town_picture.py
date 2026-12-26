#!/usr/bin/env python3
"""Fetches the photograph of the town for js/world/tex/naip_town.webp (tools/world/ground_pictures.py town): USDA NAIP 2024, 1.5 m a pixel, 16.8 x 15 km round the field.

  python3 -I -B tools/world/fetch_town_picture.py        -> refs/cache/local/naip/town_2024/{r}_{c}.jpg and index.json (local, not committed: 40 MB)

Source: image service of USDA FPAC-BC GEO, the same as tools/imagery/naip_fetch.py. Only the eleven quarter quads flown on 2024-05-20 are asked for (LockRaster), so the picture has a date; the
undated overviews of the service are not used. USDA NAIP is in the public domain; credit: USDA Farm Production and Conservation Business Center, Geospatial Enterprise Operations.
"""
import hashlib, json, os, time, urllib.parse, urllib.request

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')); OUT = os.path.join(ROOT, 'refs', 'cache', 'local', 'naip', 'town_2024')
SERVICE = 'https://apps.geo.fpac.usda.gov/geo-imagery/rest/services/naip/conus_naip/ImageServer'
E0, N1, PX, W, H, T = 570900.0, 4174800.0, 1.5, 11200, 10000, 2000   # outer north-west corner (EPSG:26910), m a pixel, size, tile


def get(path, **q):
    for k in range(4):
        try: return urllib.request.urlopen(SERVICE + path + '?' + urllib.parse.urlencode(q), timeout=300).read()
        except Exception as e: print('  again:', e); time.sleep(5 * (k + 1))
    raise SystemExit('no answer from the image service')


def main():
    os.makedirs(OUT, exist_ok=True); box = f'{E0},{N1 - H * PX},{E0 + W * PX},{N1}'
    d = json.loads(get('/query', where="year_ts=2024 AND ST='CA'", geometry=box, geometryType='esriGeometryEnvelope', inSR=26910, spatialRel='esriSpatialRelIntersects', outFields='OBJECTID,Name,QQDATE', returnGeometry='false', f='json'))
    Q = sorted((f['attributes']['OBJECTID'], f['attributes']['Name']) for f in d['features']); assert Q and all(n.endswith('20240520') for _, n in Q), Q
    rule = json.dumps(dict(mosaicMethod='esriMosaicLockRaster', lockRasterIds=[i for i, _ in Q])); tiles = []
    for r in range(0, H, T):
        for c in range(0, W, T):
            w, h = min(T, W - c), min(T, H - r); f = os.path.join(OUT, f'{r}_{c}.jpg')
            if not os.path.exists(f):
                b = get('/exportImage', bbox=f'{E0 + c * PX},{N1 - (r + h) * PX},{E0 + (c + w) * PX},{N1 - r * PX}', bboxSR=26910, imageSR=26910, size=f'{w},{h}', format='jpg', compressionQuality=95, pixelType='U8', interpolation='RSP_BilinearInterpolation', bandIds='0,1,2', mosaicRule=rule, f='image')
                assert b[:2] == b'\xff\xd8', b[:300]; open(f, 'wb').write(b); time.sleep(1)
            tiles.append(dict(file=os.path.basename(f), row=r, col=c, w=w, h=h, sha256=hashlib.sha256(open(f, 'rb').read()).hexdigest())); print(os.path.basename(f), os.path.getsize(f), flush=True)
    json.dump(dict(crs='EPSG:26910', origin_E=E0, origin_N=N1, pixel_size_m=PX, width=W, height=H, service=SERVICE + '/exportImage', mosaicRule=rule, quads=[n for _, n in Q], fetched=time.strftime('%Y-%m-%d', time.gmtime()), tiles=tiles), open(os.path.join(OUT, 'index.json'), 'w'), indent=1)


if __name__ == '__main__': main()
