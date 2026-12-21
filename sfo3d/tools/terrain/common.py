"""Shared constants and helpers of the terrain pipeline (tools/terrain/*.py): cache folder, world windows, vertical datum.

World frame: tools/geo_frame.py (x east, z south, y up, m; origin = FAA ARP; NAD83(2011) local tangent plane).
Vertical:    y = H_NAVD88 - FIELD_ELEV_M + GROUND_Y, i.e. the FAA field elevation 13.1 ft (NASR APT_BASE; FAA airport surveys
             are NAVD 88, AC 150/5300-18C 2.2.2) is the flat airfield level GROUND_Y = 3. The Bay plane y = 0 is then
             H = 0.993 m NAVD88, local mean sea level within 0.03 m (NOAA CO-OPS: MSL - NAVD88 = 0.97-1.01 m at the seven
             nearest stations with both datums, 1983-2001 epoch).
"""
import hashlib, json, os, sys, time
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
import geo_frame as GF   # noqa: E402

CACHE = os.environ.get('SFO_CACHE') or os.path.join(ROOT, 'refs', 'cache')
DEM, LC, OSM, LID = (os.path.join(CACHE, d) for d in ('dem', 'landcover', 'osm_terrain', 'lidar'))
WORK = os.path.join(CACHE, 'terrain_work')           # intermediate arrays (derived, never committed)
OUT = os.path.join(ROOT, 'data', 'terrain')
UA = 'terrain-tool/1.0'                                # generic: no personal or project information

FIELD_ELEV_M, GROUND_Y = 13.1 * 0.3048, 3.0
DY = GROUND_Y - FIELD_ELEV_M                           # y = H + DY (-0.99288)

# world windows [x0, z0, x1, z1]
NEAR = [-12000.0, -9600.0, 5600.0, 11520.0]            # climb corridor, San Bruno Mtn, Sweeney, Skyline, Crystal Springs dam
MID = [-20480.0, -20480.0, 20480.0, 20480.0]
FAR = [-61440.0, -61440.0, 61440.0, 61440.0]


def sha256(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for b in iter(lambda: f.read(1 << 20), b''): h.update(b)
    return h.hexdigest()


def record(folder, name, **info):
    """add / replace one entry of <folder>/SOURCES.json"""
    p = os.path.join(folder, 'SOURCES.json'); S = json.load(open(p)) if os.path.exists(p) else {}
    f = os.path.join(folder, name)
    e = dict(info); e['sha256'] = sha256(f); e['bytes'] = os.path.getsize(f); e.setdefault('retrieved', time.strftime('%Y-%m-%dT%H:%MZ', time.gmtime()))
    S[name] = e
    with open(p + '.tmp', 'w') as fh: json.dump(S, fh, indent=1, sort_keys=True); fh.write('\n')
    os.replace(p + '.tmp', p)


def ll_bbox(win, pad=300.0):
    """NAD83 lat/lon bounds (lat0, lon0, lat1, lon1) of a world window, padded (m)"""
    x0, z0, x1, z1 = win; P = []
    for x in (x0 - pad, (x0 + x1) / 2, x1 + pad):
        for z in (z0 - pad, (z0 + z1) / 2, z1 + pad): P.append(GF.world_to_ll(x, z))
    la = [p[0] for p in P]; lo = [p[1] for p in P]
    return min(la), min(lo), max(la), max(lo)


def world_ll_grid(x, z):
    """arrays of world x, z -> NAD83 lat, lon (numpy)"""
    return GF.world_to_ll_np(x, z)
