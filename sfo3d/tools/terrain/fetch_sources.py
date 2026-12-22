#!/usr/bin/env python3
"""Download the terrain sources into refs/cache/ (gitignored; re-runnable: finished files are skipped, --check re-hashes).

  python3 tools/terrain/fetch_sources.py [dem1m dem13 dem1 nlcd osm ...] [--check]

  dem1m  USGS 3DEP 1 m DEM (2023 lidar; projects CA_CaliforniaGaps_B23, CA_SanFrancisco_B23) over the NEAR window, read
         at the 2 m overview of each Cloud-Optimized GeoTIFF -> dem/dem1m_<tile>.tif
  dem13  USGS 3DEP 1/3 arc-second DEM, tile n38w123, over the MID window -> dem/dem13.tif
  dem1   USGS 3DEP 1 arc-second DEM, six tiles, over the FAR window -> dem/dem1_<tile>.tif
  nlcd   MRLC NLCD 2021 land cover and percent impervious over the FAR window (WCS 2.0.1, EPSG:5070, 30 m) -> landcover/
  worldcover  ESA WorldCover 2021 v200, 10 m (CC BY 4.0) -> landcover/worldcover_*.tif
  osm    OpenStreetMap (ODbL) through Overpass: see QUERIES -> osm_terrain/<name>.json
All elevations are NAVD88 metres, NAD83 horizontal. Licences and queries are recorded in the SOURCES.json beside the files.
"""
import json, math, os, re, sys, time
os.environ.setdefault('CURL_CA_BUNDLE', '/root/.ccr/ca-bundle.crt') if os.path.exists('/root/.ccr/ca-bundle.crt') else None
os.environ.setdefault('GDAL_DISABLE_READDIR_ON_OPEN', 'EMPTY_DIR'); os.environ.setdefault('GDAL_HTTP_MAX_RETRY', '6'); os.environ.setdefault('GDAL_HTTP_RETRY_DELAY', '3')
os.environ.setdefault('GDAL_HTTP_USERAGENT', 'terrain-tool/1.0'); os.environ.setdefault('VSI_CACHE', 'TRUE')
import numpy as np, requests
from common import *   # noqa: F403

S3 = 'https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation'
PD = 'US public domain (USGS): "USGS-authored or produced data and information are considered to be in the U.S. Public Domain" https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits'
TILES_1M = [('CA_CaliforniaGaps_B23', t) for t in ('x54y416', 'x55y416', 'x56y416', 'x54y417', 'x55y417', 'x56y417', 'x54y418', 'x55y418')] + [('CA_SanFrancisco_B23', t) for t in ('x54y418', 'x55y418')]


def cog_window(url, bounds, out, level=0, quant=0.01):
    """copy the part of a COG inside bounds (its own CRS) to a local GeoTIFF; level: overview index + 1 (0 = full resolution)"""
    import rasterio
    from rasterio.windows import from_bounds, Window
    kw = {'overview_level': level - 1} if level else {}
    with rasterio.open('/vsicurl/' + url, **kw) as d:
        w = from_bounds(*bounds, transform=d.transform); c0, r0 = max(0, math.floor(w.col_off)), max(0, math.floor(w.row_off))
        c1, r1 = min(d.width, math.ceil(w.col_off + w.width)), min(d.height, math.ceil(w.row_off + w.height))
        if c1 <= c0 or r1 <= r0: return None
        win = Window(c0, r0, c1 - c0, r1 - r0); T = d.window_transform(win)
        prof = dict(driver='GTiff', dtype='float32', nodata=d.nodata, width=win.width, height=win.height, count=1, crs=d.crs, transform=T, tiled=True, blockxsize=512, blockysize=512, compress='deflate', predictor=3, zlevel=6)
        with rasterio.open(out + '.part', 'w', **prof) as o:
            for r in range(0, win.height, 1024):   # block rows: resumable enough and bounded memory
                h = min(1024, win.height - r); a = d.read(1, window=Window(c0, r0 + r, win.width, h)); m = a == d.nodata
                a = np.round(a / quant) * quant; a[m] = d.nodata; o.write(a.astype('float32'), 1, window=Window(0, r, win.width, h))
        os.replace(out + '.part', out); return [win.width, win.height]


def dem1m():
    from pyproj import Transformer
    os.makedirs(DEM, exist_ok=True); la0, lo0, la1, lo1 = ll_bbox(NEAR)
    tr = Transformer.from_crs(4269, 26910, always_xy=True); P = [tr.transform(lo, la) for la in (la0, la1) for lo in (lo0, lo1)]
    b = (min(p[0] for p in P), min(p[1] for p in P), max(p[0] for p in P), max(p[1] for p in P))
    for proj, t in TILES_1M:
        name = f'dem1m_{proj}_{t}.tif'; out = os.path.join(DEM, name)
        if os.path.exists(out): print('have', name); continue
        url = f'{S3}/1m/Projects/{proj}/TIFF/USGS_1M_10_{t}_{proj}.tif'; t0 = time.time(); s = cog_window(url, b, out, level=1)
        if s is None: print('no overlap', name); continue
        record(DEM, name, url=url, licence=PD, product='USGS 3DEP 1 meter DEM, NAVD88, EPSG:26910; 2 m overview, window ' + str([round(v) for v in b]) + ', values rounded to 1 cm'); print(name, s, f'{time.time() - t0:.0f} s', flush=True)


def dem1m_approaches():
    """the two landings of the San Mateo-Hayward Bridge and the freeways behind them (build_approaches.py)"""
    from pyproj import Transformer
    os.makedirs(DEM, exist_ok=True); tr = Transformer.from_crs(4269, 26910, always_xy=True)
    for tag, win, tiles in (('apW', [5540, 1980, 11560, 11560], (('CA_CaliforniaGaps_B23', 'x56y416'), ('CA_CaliforniaGaps_B23', 'x56y417'))), ('apE', [19000, -1500, 23100, 900], (('CA_AlamedaCounty_2021_B21', 'x57y417'),))):
        la0, lo0, la1, lo1 = ll_bbox(win); P = [tr.transform(lo, la) for la in (la0, la1) for lo in (lo0, lo1)]; b = (min(p[0] for p in P), min(p[1] for p in P), max(p[0] for p in P), max(p[1] for p in P))
        for proj, t in tiles:
            name = f'{tag}_{proj}_{t}.tif'; out = os.path.join(DEM, name)
            if os.path.exists(out): print('have', name); continue
            url = f'{S3}/1m/Projects/{proj}/TIFF/USGS_1M_10_{t}_{proj}.tif'; s = cog_window(url, b, out, level=1)
            if s is None: print('no overlap', name); continue
            record(DEM, name, url=url, licence=PD, product='USGS 3DEP 1 meter DEM, NAVD88, EPSG:26910; 2 m overview, window ' + str([round(v) for v in b])); print(name, s, flush=True)


def dem13():
    os.makedirs(DEM, exist_ok=True); out = os.path.join(DEM, 'dem13.tif')
    if os.path.exists(out): print('have dem13.tif'); return
    la0, lo0, la1, lo1 = ll_bbox(MID); url = f'{S3}/13/TIFF/current/n38w123/USGS_13_n38w123.tif'; s = cog_window(url, (lo0, la0, lo1, la1), out)
    record(DEM, 'dem13.tif', url=url, licence=PD, product='USGS 3DEP 1/3 arc-second DEM (current), NAVD88, NAD83; window of the MID ring'); print('dem13.tif', s, flush=True)


def dem1():
    os.makedirs(DEM, exist_ok=True); la0, lo0, la1, lo1 = ll_bbox(FAR)
    for t in ('n38w123', 'n38w122', 'n39w123', 'n39w122', 'n38w124', 'n39w124'):
        name = f'dem1_{t}.tif'; out = os.path.join(DEM, name)
        if os.path.exists(out): print('have', name); continue
        url = f'{S3}/1/TIFF/current/{t}/USGS_1_{t}.tif'; s = cog_window(url, (lo0, la0, lo1, la1), out)
        if s is None: print('no overlap', t); continue
        record(DEM, name, url=url, licence=PD, product='USGS 3DEP 1 arc-second DEM (current), NAVD88, NAD83; window of the FAR ring'); print(name, s, flush=True)


def worldcover():
    """ESA WorldCover 2021 v200, 10 m (one Cloud-Optimized GeoTIFF, EPSG:4326): full resolution over the NEAR window, the 40 m overview over the FAR one"""
    os.makedirs(LC, exist_ok=True); url = 'https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N36W123_Map.tif'
    import rasterio
    from rasterio.windows import from_bounds, Window
    for name, win, level in (('worldcover_near.tif', [NEAR[0] - 500, NEAR[1] - 500, NEAR[2] + 500, NEAR[3] + 500], 0), ('worldcover_far.tif', FAR, 2)):
        out = os.path.join(LC, name)
        if os.path.exists(out): print('have', name); continue
        la0, lo0, la1, lo1 = ll_bbox(win); kw = {'overview_level': level - 1} if level else {}
        with rasterio.open('/vsicurl/' + url, **kw) as d:
            w = from_bounds(max(lo0, d.bounds.left), la0, lo1, la1, transform=d.transform); w = Window(int(w.col_off), int(w.row_off), math.ceil(w.width), math.ceil(w.height)); a = d.read(1, window=w); T = d.window_transform(w)
            with rasterio.open(out + '.part', 'w', driver='GTiff', dtype='uint8', width=a.shape[1], height=a.shape[0], count=1, crs=d.crs, transform=T, tiled=True, blockxsize=512, blockysize=512, compress='deflate') as o: o.write(a, 1)
        os.replace(out + '.part', out)
        record(LC, name, url=url, licence='CC BY 4.0: (c) ESA WorldCover project / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium, https://esa-worldcover.org/en/data-access', product='ESA WorldCover 2021 v200, ' + ('10 m, NEAR window' if level == 0 else 'overview level %d, FAR window' % level)); print(name, a.shape, flush=True)


NLCD_COV = {'nlcd2021_landcover': 'mrlc_download__NLCD_2021_Land_Cover_L48', 'nlcd2021_impervious': 'mrlc_download__NLCD_2021_Impervious_L48'}
CC0 = 'CC0 1.0 (USGS data release doi:10.5066/P9JZ7AO3, NLCD 2021 Products ver. 2.0)'


def nlcd():
    from pyproj import Transformer
    import rasterio
    from rasterio.merge import merge
    os.makedirs(LC, exist_ok=True); la0, lo0, la1, lo1 = ll_bbox(FAR); tr = Transformer.from_crs(4269, 5070, always_xy=True)
    P = [tr.transform(lo, la) for la in np.linspace(la0, la1, 9) for lo in np.linspace(lo0, lo1, 9)]
    snap = lambda v, f: f((v - 15) / 30) * 30 + 15   # the NLCD grid: pixel edges at 15 mod 30
    X0, Y0 = snap(min(p[0] for p in P), math.floor), snap(min(p[1] for p in P), math.floor); X1, Y1 = snap(max(p[0] for p in P), math.ceil), snap(max(p[1] for p in P), math.ceil)
    n = 4; xs = [X0 + 30 * round((X1 - X0) / 30 * i / n) for i in range(n + 1)]; ys = [Y0 + 30 * round((Y1 - Y0) / 30 * i / n) for i in range(n + 1)]
    for name, cov in NLCD_COV.items():
        out = os.path.join(LC, name + '.tif')
        if os.path.exists(out): print('have', name); continue
        parts = []; td = os.path.join(LC, 'part'); os.makedirs(td, exist_ok=True)
        for j in range(n):
            for i in range(n):
                f = os.path.join(td, f'{name}_{i}_{j}.tif'); parts.append(f)
                if os.path.exists(f): continue
                q = [('service', 'WCS'), ('version', '2.0.1'), ('request', 'GetCoverage'), ('coverageId', cov), ('format', 'image/geotiff'), ('subset', f'X({xs[i]},{xs[i + 1]})'), ('subset', f'Y({ys[j]},{ys[j + 1]})')]
                for k in range(12):
                    try:
                        r = requests.get('https://www.mrlc.gov/geoserver/mrlc_download/wcs', params=q, headers={'User-Agent': UA}, timeout=180)
                        if r.ok and r.content[:2] in (b'II', b'MM'):
                            open(f + '.p', 'wb').write(r.content); rasterio.open(f + '.p').read(1); os.replace(f + '.p', f); break
                        print(name, i, j, r.status_code, r.content[:160], flush=True)
                    except Exception as e: print(name, i, j, 'retry', type(e).__name__, flush=True)
                    time.sleep(5 + 5 * k)
                else: raise SystemExit('NLCD part failed')
                print(name, i, j, 'ok', flush=True)
        D = [rasterio.open(f) for f in parts]; A, T = merge(D); prof = D[0].profile; prof.update(width=A.shape[2], height=A.shape[1], transform=T, compress='deflate', tiled=True, blockxsize=512, blockysize=512)
        with rasterio.open(out, 'w', **prof) as o: o.write(A)
        record(LC, name + '.tif', url='https://www.mrlc.gov/geoserver/mrlc_download/wcs coverageId=' + cov, licence=CC0, product='NLCD 2021 (EPSG:5070, 30 m) over the FAR ring'); print(name, A.shape, flush=True)


# ------------------------------------------------------------------------------------------------ OpenStreetMap (Overpass)
OVERPASS = ['https://ovp.dresel.systems/api-na/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.openstreetmap.fr/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter']   # (dresel: the North America extract, one state per night)
ODBL = 'ODbL 1.0 - contains information from OpenStreetMap (c) OpenStreetMap contributors, https://www.openstreetmap.org/copyright'
# name: (window [x0, z0, x1, z1], tiles per axis, query body with {b} = the bbox)
WIDE_NEAR = [-14000, -12000, 14000, 14000]
QUERIES = {
    'motorways': (FAR, 1, 'way[highway~"^(motorway|motorway_link|trunk|trunk_link)$"]({b});out tags geom;'),
    'coastline': ([-70000, -70000, 70000, 70000], 1, 'way[natural=coastline]({b});out tags geom;'),
    'water': (FAR, 3, '(way[natural=water]({b});way[landuse=reservoir]({b});way[landuse=salt_pond]({b}););out tags geom;relation[natural=water]({b});out body geom;'),
    'dams': (MID, 1, '(way[waterway=dam]({b});way[man_made=dam]({b});node[waterway=dam]({b}););out tags geom;'),
    'landuse': (WIDE_NEAR, 3, '(way[landuse]({b});way[leisure~"^(park|golf_course|pitch|nature_reserve|garden|track|stadium)$"]({b});way[amenity~"^(parking|school|university|college|hospital|grave_yard)$"]({b});way[natural~"^(wood|scrub|grassland|beach|bare_rock|cliff|wetland|sand)$"]({b}););out tags geom;(relation[landuse]({b});relation[leisure~"^(park|golf_course|nature_reserve)$"]({b});relation[natural~"^(wood|scrub|grassland|beach|wetland)$"]({b}););out body geom;'),
    'streets': (WIDE_NEAR, 4, 'way[highway~"^(primary|secondary|tertiary|unclassified|residential|living_street|primary_link|secondary_link|tertiary_link|service)$"]({b});out tags geom;'),
    'approach_bridges': ([5500, -1500, 23000, 11560], 1, 'way[bridge][bridge!=no][highway~"^(primary|secondary|tertiary|unclassified|residential|living_street|primary_link|secondary_link|tertiary_link)$"]({b});out tags geom;'),      # street bridges at the approaches of CA-92 (build_approaches.py)
    'tracks': (WIDE_NEAR, 1, 'way[highway~"^(track|path|footway|bridleway)$"][footway!=sidewalk][footway!=crossing]({b});out tags geom;'),
    'rail': (WIDE_NEAR, 1, 'way[railway~"^(rail|subway|light_rail)$"]({b});out tags geom;'),
    'buildings': (WIDE_NEAR, 5, 'way[building]({b});out tags geom;relation[building]({b});out body geom;'),
}


def osm(names=None):
    os.makedirs(OSM, exist_ok=True)
    for name, (win, n, body) in QUERIES.items():
        if names and name not in names: continue
        out = os.path.join(OSM, name + '.json')
        if os.path.exists(out): print('have osm', name); continue
        E, seen, base, used, parts = [], set(), set(), None, []; td = os.path.join(OSM, 'part'); os.makedirs(td, exist_ok=True)
        x0, z0, x1, z1 = win
        for j in range(n):
            for i in range(n):
                w = [x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * j / n, x0 + (x1 - x0) * (i + 1) / n, z0 + (z1 - z0) * (j + 1) / n]; la0, lo0, la1, lo1 = ll_bbox(w, 20)
                q = '[out:json][timeout:170];' + body.replace('{b}', f'{la0:.5f},{lo0:.5f},{la1:.5f},{lo1:.5f}'); f = os.path.join(td, f'{name}_{i}_{j}.json')
                if not os.path.exists(f):
                    for k in range(12):
                        ep = used or OVERPASS[k % len(OVERPASS)]
                        try:
                            r = requests.post(ep, data={'data': q}, headers={'User-Agent': UA}, timeout=240)
                            if r.ok and r.text.lstrip().startswith('{'):
                                J = r.json()
                                if J.get('remark') or (not J['elements'] and (n == 1 or k < 2)): raise ValueError(J.get('remark', 'no elements')[:120])   # (a tile over the Bay may be empty: accepted on the third answer)
                                J['endpoint'] = ep; J['query'] = q; json.dump(J, open(f + '.p', 'w')); os.replace(f + '.p', f); used = ep; break
                            print(name, i, j, ep.split('/')[2], r.status_code, flush=True)
                        except Exception as e: print(name, i, j, ep.split('/')[2], type(e).__name__, str(e)[:100], flush=True)
                        if k >= 5: used = None
                        time.sleep(6 + 6 * k)
                    else: raise SystemExit('overpass failed: ' + name)
                    time.sleep(1.5)
                J = json.load(open(f)); used = used or J['endpoint']; base.add(J['osm3s']['timestamp_osm_base'] + ' ' + J['endpoint'].split('/')[2])
                for e in J['elements']:
                    if (e['type'], e['id']) not in seen: seen.add((e['type'], e['id'])); E.append(e)
        json.dump({'timestamp_osm_base': sorted(base), 'query': body, 'window_world_m': win, 'elements': E}, open(out, 'w'))
        record(OSM, name + '.json', url='Overpass API: ' + ', '.join(sorted(base)), query=body, licence=ODBL, api_terms='https://wiki.openstreetmap.org/wiki/Overpass_API#Public_Overpass_API_instances', elements=len(E)); print('osm', name, len(E), sorted(base), os.path.getsize(out), flush=True)


def check():
    bad = 0
    for folder in (DEM, LC, OSM, LID):
        p = os.path.join(folder, 'SOURCES.json')
        if not os.path.exists(p): continue
        for n, e in json.load(open(p)).items():
            f = os.path.join(folder, n); ok = os.path.exists(f) and sha256(f) == e['sha256']; bad += not ok; print('ok  ' if ok else 'BAD ', os.path.relpath(f, CACHE))
    return bad


if __name__ == '__main__':
    a = [v for v in sys.argv[1:] if not v.startswith('--')]
    if '--check' in sys.argv: sys.exit(1 if check() else 0)
    todo = a or ['dem13', 'dem1', 'worldcover', 'dem1m', 'osm', 'nlcd']
    for t in todo:
        if t in QUERIES: osm([t])
        else: {'dem1m': dem1m, 'dem1m_approaches': dem1m_approaches, 'dem13': dem13, 'dem1': dem1, 'nlcd': nlcd, 'worldcover': worldcover, 'osm': osm}[t]()
