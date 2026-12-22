#!/usr/bin/env python3
"""Mean surface reflectance around SFO from Landsat 8/9 Collection 2 Level 2 (USGS, public domain), for the image-based light's
ground (js/env/atmo/ibl_probe.js ALBEDO): the airfield, the bay-shore cities and the hills. Reads only windows of the cloud
optimised GeoTIFFs through the public Planetary Computer mirror (STAC search + anonymous SAS token), low cloud, Oct-Nov.
Red / green / blue surface reflectance -> linear sRGB is taken 1:1 (band centres 655 / 561 / 482 nm; error a few per cent, I).
Writes refs/cache/landsat_sr/albedo.json (scene ids, dates, per-area means, medians).   python3 -I tools/env/measure_albedo.py"""
import json, os, sys, urllib.request
import numpy as np, rasterio
from rasterio.features import geometry_mask
from rasterio.warp import transform_geom
from rasterio.windows import from_bounds
from rasterio.warp import transform_bounds
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'refs', 'cache', 'landsat_sr')
UA = {'User-Agent': 'sfo-env-fetch/1.0', 'Content-Type': 'application/json'}
STAC = 'https://planetarycomputer.microsoft.com/api/stac/v1/search'; TOK = 'https://planetarycomputer.microsoft.com/api/sas/v1/token/landsat-c2-l2'
poly = lambda pts: {'type': 'Polygon', 'coordinates': [pts + [pts[0]]]}
AREAS = {
    # runways, taxiways, aprons, infields and terminals (coarse outline inside the seawall)
    'airfield': poly([[-122.3950, 37.6285], [-122.3790, 37.6275], [-122.3585, 37.6150], [-122.3560, 37.6100], [-122.3740, 37.6085], [-122.3960, 37.6190]]),
    'city': poly([[-122.4350, 37.6550], [-122.4080, 37.6550], [-122.4040, 37.6300], [-122.4180, 37.6050], [-122.4400, 37.6200]]),
    'hills': poly([[-122.4850, 37.6250], [-122.4650, 37.6200], [-122.4450, 37.5850], [-122.4700, 37.5800], [-122.4950, 37.6000]]),
    'san_bruno_mtn': poly([[-122.4600, 37.6950], [-122.4200, 37.6950], [-122.4150, 37.6830], [-122.4500, 37.6800]]),
    'bay': poly([[-122.3400, 37.6350], [-122.3000, 37.6350], [-122.3000, 37.6000], [-122.3400, 37.6050]]),
}
def post(url, body): return json.load(urllib.request.urlopen(urllib.request.Request(url, json.dumps(body).encode(), UA), timeout=60))
def main():
    items = []
    for y in (2022, 2023, 2024, 2025):
        r = post(STAC, {'collections': ['landsat-c2-l2'], 'bbox': [-122.40, 37.60, -122.35, 37.63], 'datetime': f'{y}-10-15T00:00:00Z/{y}-11-30T00:00:00Z', 'limit': 50,
                        'query': {'eo:cloud_cover': {'lt': 15}, 'platform': {'in': ['landsat-8', 'landsat-9']}}})
        items += r['features']
    tok = json.load(urllib.request.urlopen(urllib.request.Request(TOK, headers={'User-Agent': UA['User-Agent']}), timeout=60))['token']
    res = {}; used = []
    for it in items[:10]:
        A = it['assets']; ok = True; vals = {}
        with rasterio.open(A['qa_pixel']['href'] + '?' + tok) as q:
            b = transform_bounds('EPSG:4326', q.crs, -122.50, 37.575, -122.295, 37.70); w = from_bounds(*b, q.transform).round_offsets().round_lengths(); qa = q.read(1, window=w); T = q.window_transform(w); crs = q.crs
        clear = ((qa >> 1) & 0b11111) == 0; clear &= qa != 1   # dilated cloud, cirrus, cloud, shadow, snow clear
        rgb = []
        for k in ('red', 'green', 'blue'):
            with rasterio.open(A[k]['href'] + '?' + tok) as d: rgb.append(d.read(1, window=w).astype('f4') * 2.75e-5 - 0.2)
        rgb = np.stack(rgb)
        for n, g in AREAS.items():
            m = ~geometry_mask([transform_geom('EPSG:4326', crs, g)], qa.shape, T); c = m & clear
            if c.sum() < 0.8 * m.sum(): continue
            p = rgb[:, c]; res.setdefault(n, []).append(p.mean(1).tolist())
        used.append([it['id'], it['properties']['datetime'][:10], it['properties'].get('eo:cloud_cover'), it['properties'].get('view:sun_elevation')])
        print(used[-1], {n: [round(x, 3) for x in v[-1]] for n, v in res.items()}, flush=True)
    out = {'scenes': used, 'mean_sr_rgb': {n: np.mean(v, 0).round(4).tolist() for n, v in res.items()}, 'n': {n: len(v) for n, v in res.items()}}
    os.makedirs(OUT, exist_ok=True); json.dump(out, open(os.path.join(OUT, 'albedo.json'), 'w'), indent=1); print(json.dumps(out['mean_sr_rgb']))
main()
