"""One picture of the town around the airport from the USDA NAIP image service, 2.4 m a pixel, red green blue and near infrared -> out/phase4/dl/town/photo.tif
(local, not committed). Public domain (USDA). It gives every roof of the town its colour and tells trees from masts and bridges.
usage: python3 -I fetch_town_photo.py"""
import hashlib, json, os, sys, time, urllib.parse, urllib.request
HWD = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')); sys.path.insert(0, os.path.join(HWD, 'tools', 'common'))
import hwd_frame as F   # noqa: E402
USDA = 'https://apps.geo.fpac.usda.gov/geo-imagery/rest/services/naip/conus_naip/ImageServer'; PX = 2.4; OUT = os.path.join(HWD, 'out', 'phase4', 'dl', 'town')
c = [F.ll_to_utm10(*F.world_to_ll(x, z)[:2]) for x in (-4050, 4050) for z in (-3550, 3550)]
e0, e1 = min(p[0] for p in c), max(p[0] for p in c); n0, n1 = min(p[1] for p in c), max(p[1] for p in c); e0 = round(e0 / PX) * PX; n1 = round(n1 / PX) * PX; w, h = int((e1 - e0) / PX) + 1, int((n1 - n0) / PX) + 1
os.makedirs(OUT, exist_ok=True); parts = []
for r0 in range(0, h, 1500):          # the service answers 500 above 2,000 pixels a side
    for c0 in range(0, w, 1800):
        hh, ww = min(1500, h - r0), min(1800, w - c0); x0, y1 = e0 + c0 * PX, n1 - r0 * PX
        p = dict(bbox=f'{x0:.1f},{y1 - hh * PX:.1f},{x0 + ww * PX:.1f},{y1:.1f}', bboxSR=26910, imageSR=26910, size=f'{ww},{hh}', format='tiff', pixelType='U8', interpolation='RSP_BilinearInterpolation', compression='LZ77',
                 mosaicRule=json.dumps({'mosaicMethod': 'esriMosaicNorthwest', 'where': 'year_ts = 2024 OR year_ts IS NULL'}), f='image')
        raw = urllib.request.urlopen(urllib.request.Request(USDA + '/exportImage?' + urllib.parse.urlencode(p), headers={'User-Agent': 'python-urllib (map data tools)'}), timeout=300).read()
        f = f'photo_{r0}_{c0}.tif'; open(os.path.join(OUT, f), 'wb').write(raw); parts.append({'file': f, 'row': r0, 'col': c0, 'params': p, 'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()}); print(f, ww, hh, len(raw), raw[:4], flush=True); time.sleep(3)
json.dump({'url': USDA + '/exportImage', 'origin_E': e0, 'origin_N': n1, 'px': PX, 'w': w, 'h': h, 'parts': parts}, open(os.path.join(OUT, 'photo.json'), 'w'), indent=1)
