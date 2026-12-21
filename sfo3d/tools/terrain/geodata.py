"""OSM (Overpass JSON) and app data as shapely geometry in world coordinates, and rasterisation helpers."""
import json, math, os, re
import numpy as np, cv2
from shapely.geometry import Polygon, MultiPolygon, LineString, Point, box
from shapely.ops import polygonize, unary_union, linemerge
from shapely import make_valid
from common import *   # noqa: F403


def ll2w(la, lo):
    """WGS 84 (OSM) arrays -> world x, z (NAD83(2011) frame, js/geo.js DATUM)"""
    la = np.asarray(la, float); lo = np.asarray(lo, float); x, z = GF.ll_to_world_np(la, lo); x0, z0 = GF.ll_to_world(37.6188056, -122.3754167); x1, z1 = GF.wgs84_to_world(37.6188056, -122.3754167)
    return x + (x1 - x0), z + (z1 - z0)


def osm(name):
    p = os.path.join(OSM, name + '.json')
    if not os.path.exists(p): return None
    return json.load(open(p))['elements']


def way_xz(e):
    g = e['geometry']; x, z = ll2w([p['lat'] for p in g], [p['lon'] for p in g]); return np.column_stack([x, z])


def rel_poly(e):
    """multipolygon relation -> shapely geometry"""
    L = {'outer': [], 'inner': []}
    for m in e.get('members', []):
        if m['type'] == 'way' and m.get('geometry') and len(m['geometry']) > 1: L['inner' if m.get('role') == 'inner' else 'outer'].append(LineString(way_xz(m)))
    O = list(polygonize(unary_union(L['outer']))) if L['outer'] else []
    if not O: return None
    g = unary_union(O)
    if L['inner']:
        I = list(polygonize(unary_union(L['inner'])))
        if I: g = g.difference(unary_union(I))
    return g


def polys(name, pred=lambda t: True):
    """[(tags, geometry, id)] of closed ways and multipolygon relations"""
    out = []
    for e in osm(name) or []:
        t = e.get('tags', {})
        if not pred(t): continue
        try:
            if e['type'] == 'way':
                a = way_xz(e)
                if len(a) < 4 or np.hypot(*(a[0] - a[-1])) > 0.5: continue
                g = Polygon(a)
            elif e['type'] == 'relation': g = rel_poly(e)
            else: continue
            if g is None or g.is_empty: continue
            if not g.is_valid: g = make_valid(g)
            out.append((t, g, e['type'][0] + str(e['id'])))
        except Exception as ex: print('skip', e['type'], e['id'], type(ex).__name__)
    return out


def rings(g):
    if g is None or g.is_empty: return
    if g.geom_type == 'Polygon': yield g
    elif hasattr(g, 'geoms'):
        for q in g.geoms: yield from rings(q)


def raster(win, s, geoms, dtype=np.uint8, value=1, out=None):
    """fill polygons on the node grid of a window (node (0, 0) = window corner, spacing s); sub-node precision 1/16"""
    nx, nz = round((win[2] - win[0]) / s) + 1, round((win[3] - win[1]) / s) + 1
    A = np.zeros((nz, nx), np.uint8) if out is None else out; SH = 4; f = lambda c: np.round((np.asarray(c)[:, :2] - [win[0], win[1]]) / s * (1 << SH)).astype(np.int32)
    B = box(win[0] - 5 * s, win[1] - 5 * s, win[2] + 5 * s, win[3] + 5 * s)
    for g in geoms:
        if not g.intersects(B): continue
        for p in rings(g if B.contains(g) else g.intersection(B)):
            if p.interiors:
                T = np.zeros_like(A); cv2.fillPoly(T, [f(p.exterior.coords)] + [f(r.coords) for r in p.interiors], 1, shift=SH); A[T > 0] = value
            else: cv2.fillPoly(A, [f(p.exterior.coords)], value, shift=SH)
    return A


def lines_raster(win, s, lines, width_m, value=255, out=None):
    nx, nz = round((win[2] - win[0]) / s) + 1, round((win[3] - win[1]) / s) + 1; A = np.zeros((nz, nx), np.uint8) if out is None else out; SH = 4
    for l, w in zip(lines, width_m if hasattr(width_m, '__len__') else [width_m] * len(lines)):
        q = np.round((np.asarray(l)[:, :2] - [win[0], win[1]]) / s * (1 << SH)).astype(np.int32)
        cv2.polylines(A, [q], False, value, max(1, int(round(w / s))), cv2.LINE_8, SH)
    return A


def sea_land():
    """(land polygons, water polygons) of the ocean + Bay from the OSM coastline (land on the left of the way), over +-70 km"""
    import pickle
    p = os.path.join(WORK, 'coast.pkl')
    if os.path.exists(p) and os.path.getmtime(p) > os.path.getmtime(os.path.join(OSM, 'coastline.json')): return pickle.load(open(p, 'rb'))
    R = box(-68000, -68000, 68000, 68000); W = [way_xz(e) for e in osm('coastline') if e['type'] == 'way']
    L = unary_union([LineString(a) for a in W] + [R.exterior]); F = [q for q in polygonize(L) if R.buffer(1).contains(q.representative_point())]
    from shapely.strtree import STRtree
    T = STRtree(F); vote = np.zeros(len(F))
    for a in W:   # both sides of a few segments per way: world z is south, so 'left of the way' in (east, north) is (dz, -dx) here
        n = len(a) - 1
        for i in sorted({0, n // 4, n // 2, 3 * n // 4, n - 1}):
            d = a[i + 1] - a[i]; l = np.hypot(*d)
            if l < 0.5: continue
            m = (a[i] + a[i + 1]) / 2; o = np.array([d[1], -d[0]]) / l * min(1.0, l / 4)
            for sgn in (1, -1):
                q = Point(m + sgn * o)
                for k in T.query(q):
                    if F[k].contains(q): vote[k] += sgn; break
    land = [f for f, v in zip(F, vote) if v > 0]; sea = [f for f, v in zip(F, vote) if v < 0]; und = [f for f, v in zip(F, vote) if v == 0]
    print('coastline faces: land', len(land), 'sea', len(sea), 'undecided', len(und), [round(f.area / 1e6, 1) for f in und][:9])
    r = (land, sea + und); os.makedirs(WORK, exist_ok=True); pickle.dump(r, open(p, 'wb')); return r


def js_data(rel, key):
    """the object literal of a generated data module: export const KEY = {...};"""
    s = open(os.path.join(ROOT, rel)).read(); i = s.index(key + ' = ') + len(key) + 3; return json.JSONDecoder().raw_decode(s[i:])[0]


def airport_land():
    """AIRPORT_LAND_ST of js/geo.js as a world polygon"""
    s = open(os.path.join(ROOT, 'js', 'geo.js')).read(); i = s.index('AIRPORT_LAND_ST = ['); b = s[i:s.index('];', i)]
    P = [tuple(map(float, m)) for m in re.findall(r'\[\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*\]', b)]; assert len(P) == 16, len(P)
    return Polygon([GF.st_to_world(s_, t_) for s_, t_ in P])


def airport_buildings():
    """[(name, polygon)] footprints that stand on the airfield level: the 3-D assets' ground rings and the first-pass complex"""
    I = js_data('data/buildings3d/integration.js', 'B3D_INTEGRATION'); P = I['physics']; out = []
    for r, y, u in zip(P['rings'], P['y'], P['unit']):
        if y[0] <= 9.1: out.append((P['units'][u].rsplit('/', 1)[0], Polygon(r[0]).buffer(0)))
    for u in I['units']['landside']:
        b = u['box']
        if not u['unit'].startswith('airtrain'): out.append(('landside/' + u['unit'], box(b[0], b[2], b[3], b[5])))
    B = json.load(open(os.path.join(ROOT, 'data', 'sfo_buildings.json')))
    for p in B['parts']:
        for r in p['rings']: out.append(('first-pass/' + p['name'], Polygon([q[:2] for q in r]).buffer(0)))
    A = json.load(open(os.path.join(ROOT, 'data', 'sfo_airport.json')))
    for b in A['structures'] + A['terminals'] + A['boardingAreas']:
        for q in b['polys']: out.append(('airport/' + b['name'], Polygon(q[0]).buffer(0)))
    return [(n, g) for n, g in out if not g.is_empty]
