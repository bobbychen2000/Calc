"""Checks of the landside asset against references the builder does not read: the lidar roof grid (landside_lidar_grid.json, 4 m), the OSM
building outlines and AirTrain tracks (landside_osm.json), and rules (nothing floats, closed ends, doors on the apron faces in every LOD,
painted cladding not metal). Called by verify_landside.py; the measured deck ends go to the manifest."""
import json
import math
import os

import numpy as np
import shapely
from shapely.affinity import translate
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union

HERE = os.path.dirname(os.path.abspath(__file__)); GY = 3.0
OSM = json.load(open(os.path.join(HERE, 'landside_osm.json')))['ways']
WAYS = {k: [p['way'] for p in v['parts']] for k, v in json.load(open(os.path.join(HERE, 'landside_sections.json')))['buildings'].items()}
SHIFT = (1.25, 0.5)                                   # SFO Museum outlines -> lidar / OSM frame (measured offset, docs/research/buildings3d.md)
# share of the lidar grid the model must match within TOL: everything built from the lidar; the rest is reported with its measured offset
TOL, SHARE = 0.8, {k: 0.90 for k in list(WAYS) + ['superbay', 'united_moc', 'ltp_garage_1', 'ltp_garage_2', 'rental_car_center', 'cac']}
SHARE.update(ual_b15=0.80, ltp_garage_1=0.88, ual_shops_w=0.85)
CAR = (0.9, 3.4)                                      # a parked car or van on a deck in the lidar: observed minus model
# doors: key -> [(outward bearing deg, min door area m2)] per face, heading of the face normal (x east, z south)
DOORS = {'superbay': [(117.7, 2900.0), (297.7, 2900.0)], 'united_moc': [(246.6, 4500.0)], 'ual_b15': [(63.2, 2200.0)]}
CLAD = ('hangar_wall', 'moc_wall', 'shop_wall', 'office_wall', 'hangar_door', 'cac_panel', 'moc_beam', 'fascia')


LOD2_GAP = 3.6
# the two tracks between the domestic garage and the international terminal: cut at both ends where the guideway enters the terminal connectors
# (other assets carry them there); centroids x, z
CARRIED = [(-1144.5, 213.0), (-1153.0, 202.0)]


def mk(p): return p['mat'].split('@')[0].split('.')[0]


def tris(nodes, mats=None):
    t = [p['P'][p['T']] for m in nodes for p in m['prims'] if mats is None or mk(p) in mats]
    return np.concatenate(t) if t else np.zeros((0, 3, 3))


def tops(T, X, Z):
    """height of the highest surface of the triangles T at the points (X, Z), NaN = none."""
    pts = shapely.points(X, Z); tr = shapely.STRtree(pts); out = np.full(len(X), -np.inf)
    n = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]); T = T[np.abs(n[:, 1]) > 1e-4]
    if len(T):
        P = shapely.polygons(shapely.linearrings(np.concatenate([T, T[:, :1]], 1)[:, :, [0, 2]])); it, ip = tr.query(P, predicate='intersects'); q = T[it]
        d1, d2 = q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]; w = np.c_[X[ip], Z[ip]] - q[:, 0][:, [0, 2]]; det = d1[:, 0] * d2[:, 2] - d1[:, 2] * d2[:, 0]
        a = (w[:, 0] * d2[:, 2] - w[:, 1] * d2[:, 0]) / det; b = (d1[:, 0] * w[:, 1] - d1[:, 2] * w[:, 0]) / det; np.maximum.at(out, ip, q[:, 0, 1] + a * d1[:, 1] + b * d2[:, 1])
    out[np.isinf(out)] = np.nan; return out - GY


def floating(T, gap=0.35, step=0.7):
    """triangles that hang in the air: parts (welded at 2 cm) not connected to the ground through parts within `gap` m -> [(area, centroid)]."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    if not len(T): return []
    q = np.round(T.reshape(-1, 3) / 0.02).astype(np.int64); _, vi = np.unique(q, axis=0, return_inverse=True); vi = vi.reshape(-1, 3); nv = vi.max() + 1
    _, cv = connected_components(coo_matrix((np.ones(len(vi) * 2), (np.r_[vi[:, 0], vi[:, 1]], np.r_[vi[:, 1], vi[:, 2]])), shape=(nv, nv)), directed=False); ct = cv[vi[:, 0]]
    ar = 0.5 * np.linalg.norm(np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]), axis=1); nc = cv.max() + 1; lo = np.full(nc, np.inf); np.minimum.at(lo, ct, T[:, :, 1].min(1) - GY)
    P, C = [], []
    for t, c in zip(T, ct):
        L = max(np.linalg.norm(t[1] - t[0]), np.linalg.norm(t[2] - t[0]), np.linalg.norm(t[2] - t[1])); k = min(int(L / step) + 1, 160); a, b = np.meshgrid(np.arange(k + 1), np.arange(k + 1)); m = a + b <= k
        P.append(t[0] + (a[m] / k)[:, None] * (t[1] - t[0]) + (b[m] / k)[:, None] * (t[2] - t[0])); C.append(np.full(int(m.sum()), c))
    # parts meet where their surface samples lie in the same or neighbouring voxels (edge gap / 1.5: contact up to ~gap, never beyond 2 x)
    P, C = np.concatenate(P), np.concatenate(C); vx = np.floor((P - P.min(0)) / (gap / 1.5)).astype(np.int64) + 1; m1, m2 = vx[:, 1].max() + 2, vx[:, 2].max() + 2
    key = lambda v: (v[:, 0] * m1 + v[:, 1]) * m2 + v[:, 2]
    u = np.unique(np.c_[key(vx), C], axis=0); kk, cc = u[:, 0], u[:, 1]; e = [np.c_[cc[:-1], cc[1:]][kk[:-1] == kk[1:]]]
    fk, fi = np.unique(kk, return_index=True); fc = cc[fi]                                             # one part per voxel: the others in it are linked by e[0]
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for dz in (-1, 0, 1):
                o = (dx * m1 + dy) * m2 + dz
                if o <= 0: continue
                q = np.searchsorted(fk, fk + o); q[q == len(fk)] = 0; hit = fk[q] == fk + o; e.append(np.c_[fc[hit], fc[q[hit]]])
    e = np.concatenate(e); e = np.unique(e[e[:, 0] != e[:, 1]], axis=0)
    _, g = connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(nc, nc)), directed=False); ok = np.zeros(g.max() + 1, bool); ok[g[lo < 0.15]] = True
    bad = ~ok[g[ct]]; out = []
    for c in np.unique(g[ct[bad]]):
        m = g[ct] == c; out.append((round(float(ar[m].sum()), 2), [round(float(v), 1) for v in T[m].reshape(-1, 3).mean(0) - (0, GY, 0)]))
    return sorted(out, reverse=True)


def run(C, S, by, root, j):
    rec = {}
    mats = {m.get('name', '').split('@')[0].split('.')[0]: m for m in j.get('materials', [])}
    nodes = lambda k, lod: [m for nm, m in by.get(k, []) if m['lod'] in (None, lod) and m['inst'] is None and '_cars' not in nm]
    f = os.path.join(HERE, 'landside_lidar_grid.json'); G = json.load(open(f))['buildings'] if os.path.exists(f) else {}
    C.add('lidar roof grid present', len(G), 15, ok=len(G) >= 15, src='landside_lidar_grid.json', unit='buildings')
    rec['lidar'] = {}
    for k, g in G.items():
        if k not in by or not g['p']: continue
        q = np.array(g['p'], float); deck = k.startswith(('ltp', 'rental', 'central', 'garage'))
        for lod in (0, 1, 2):
            z = tops(tris(nodes(k, lod)), q[:, 0], q[:, 1]); d = q[:, 2] - z; ok = np.abs(d) <= TOL
            if deck: ok |= (d > CAR[0]) & (d < CAR[1])
            share = float(ok.mean()); need = SHARE.get(k); med = float(np.nanmedian(-d)) if np.isfinite(d).any() else float('nan'); rec['lidar'].setdefault(k, {})['lod%d' % lod] = dict(share=round(share, 3), median_diff=round(med, 2), n=len(q), hole=int(np.isnan(z).sum()))
            if need: C.add(f'{k} LOD{lod}: roof = 3DEP lidar within {TOL} m (share of {len(q)} grid points)', share, need, ok=share >= need, src='landside_lidar_grid.json (4-m grid; parked cars on decks allowed)', unit='')
    # footprints against OSM
    AIR = json.load(open(os.path.join(HERE, '..', '..', 'data', 'sfo_airport.json')))['structures']
    for k, w in list(WAYS.items()) + [('superbay', None)]:
        if k not in by: continue
        if w: O = unary_union([Polygon(OSM[i]['pts']).buffer(0) for i in w if i in OSM])
        else: O = translate(unary_union([Polygon(q[0], q[1:]).buffer(0) for f_ in AIR if f_['name'] == 'Super Bay Hangar Building' for q in f_['polys']]), *SHIFT)
        if O.is_empty: continue
        for lod in (0, 2):
            T = tris(nodes(k, lod)); n = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]); T = T[np.abs(n[:, 1]) > 1e-4]; F = unary_union(list(shapely.buffer(shapely.polygons(shapely.linearrings(np.concatenate([T, T[:, :1]], 1)[:, :, [0, 2]])), 0.01)))
            tol = 0.09 if k == 'superbay' else 0.04
            C.add(f'{k} LOD{lod}: plan outside the OSM outline + 0.6 m (share)', F.difference(O.buffer(0.6)).area / O.area, 0.0, tol, 'OSM ' + ', '.join(w) if w else 'SFO Museum outline + the measured offset', ''); C.add(f'{k} LOD{lod}: OSM outline not covered (share)', O.difference(F.buffer(0.6)).area / O.area, 0.0, tol, 'OSM', '')
    # nothing floats
    # nothing floats: the whole asset pooled (garages, the BART station and the Hyatt carry the guideway); LOD2 leaves out thin posts, so
    # PV canopies and roof poles may stand up to LOD2_GAP above what carries them (< 1.5 px at the 1500-m switch, 50-deg lens, 1440 lines)
    rec['floating'] = {}
    for lod in (0, 1, 2):
        T = np.concatenate([tris(nodes(k, lod)) for k in by]); r = [x for x in floating(T, *((0.35, 0.7) if lod < 2 else (LOD2_GAP, 0.7))) if x[0] > (0.02 if lod == 0 else 3.0)]
        r = [x for x in r if not any(abs(x[1][0] - q[0]) < 4 and abs(x[1][2] - q[1]) < 4 for q in CARRIED)]; rec['floating']['lod%d' % lod] = r[:20]
        C.add(f'LOD{lod}: parts not connected to the ground (gap > {0.35 if lod < 2 else LOD2_GAP} m)', len(r), 0, ok=not r, src='connected parts of the whole asset; %s' % (r[:6] or 'none'), unit='parts')
    # hangar doors per face and LOD
    rec['doors'] = {}
    for k, faces in DOORS.items():
        if k not in by: continue
        for lod in (0, 1, 2):
            T = tris(nodes(k, lod), ('hangar_door',)); n = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]); a = 0.5 * np.linalg.norm(n, axis=1); b = np.degrees(np.arctan2(n[:, 0], -n[:, 2])) % 360
            for brg, need in faces:
                s = float(a[np.abs((b - brg + 180) % 360 - 180) < 25].sum()); rec['doors'].setdefault(k, {}).setdefault('lod%d' % lod, {})[str(brg)] = round(s)
                C.add(f'{k} LOD{lod}: door leaves on the {brg:.0f}-deg face', s, need, ok=s >= need, src='door openings [obs l3 / NAIP]', unit='m2')
            tb = tris(nodes(k, lod), ('door_track', 'moc_beam')); C.add(f'{k} LOD{lod}: door header / track band', float(len(tb)), 1, ok=len(tb) > 0, src='rule', unit='triangles')
    lum = lambda c: 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
    for nm in CLAD:
        m = mats.get(nm)
        if not m: continue
        p = m.get('pbrMetallicRoughness', {}); C.add(f'material {nm}: painted cladding, metalness 0', float(p.get('metallicFactor', 1.0)), 0.0, 0.0, 'rule', '')
        if nm in ('hangar_wall', 'moc_wall', 'cac_panel'): C.add(f'material {nm}: albedo 0.55-0.70 (not primer white)', lum(p.get('baseColorFactor', [1, 1, 1])), 0.63, 0.08, 'rule', '')
    rec['deck_ends'] = deck_ends(C, S, by, nodes)
    return rec


TERMINI = [('663272147', 'LTP terminus'), ('663272146', 'LTP terminus')]


def track_ends():
    """free ends of the OSM AirTrain tracks west of x -1700 (nodes that belong to one track way only and lie on no other track). South of z 430 the OSM extract ends, not the track (the guideway goes on to the terminals)."""
    L = {i: LineString(w['pts']) for i, w in OSM.items() if w['tags'].get('railway') in ('monorail', 'light_rail', 'rail', 'subway') and len(w['pts']) > 1}; out = []
    for i, l in L.items():
        for e in (l.coords[0], l.coords[-1]):
            if e[0] < -1700 and not e[1] > 430 and all(o.distance(Point(e)) > 0.5 for j_, o in L.items() if j_ != i): out.append((i, e, l))
    return out


def deck_ends(C, S, by, nodes):
    """every free end of track: the guideway reaches it, is closed by an end face, is carried by a column (or a building) within 12 m, and
    the ground lies under it."""
    recs = []
    at = lambda lod: [m for k in by if (k or '').startswith('airtrain') for m in nodes(k, lod)]
    bld = lambda lod: tris([m for k in by if k and not k.startswith('airtrain') for m in nodes(k, lod)])
    for lod in (0, 1, 2):
        T = tris(at(lod), ('guideway', 'guideway_deck', 'running_pad', 'walkway', 'platform', 'coping', 'soffit', 'concrete')); n = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]); a = 0.5 * np.linalg.norm(n, axis=1); n = n / np.maximum(2 * a, 1e-12)[:, None]; c = T.mean(1); BT = bld(lod); bc = BT.mean(1) if len(BT) else np.zeros((0, 3))
        for way, e, l in track_ends():
            p = np.array(e); q = np.array(l.coords[1] if tuple(l.coords[0]) == tuple(e) else l.coords[-2]); d = (p - q) / np.hypot(*(p - q)); s = np.arange(-30.0, 6.0, 0.25)
            top = tops(T[np.hypot(c[:, 0] - p[0], c[:, 2] - p[1]) < 80], p[0] + d[0] * s, p[1] + d[1] * s); on = np.isfinite(top) & (top > 1.0); inside = bool(len(BT) and np.isfinite(tops(BT[np.hypot(bc[:, 0] - p[0], bc[:, 2] - p[1]) < 200], np.array([p[0]]), np.array([p[1]]))[0]))
            end = float(s[on].max()) if on.any() else -99.0
            near = np.hypot(c[:, 0] - (p[0] + d[0] * end), c[:, 2] - (p[1] + d[1] * end)) < 5.0; cap = float(a[near & (n[:, 0] * d[0] + n[:, 2] * d[1] > 0.8)].sum())
            foot = T[(T[:, :, 1].min(1) - GY < 0.1)].reshape(-1, 3); r = float(np.hypot(foot[:, 0] - p[0], foot[:, 2] - p[1]).min()) if len(foot) else 99.0
            recs.append(dict(lod=lod, way=way, x=round(e[0], 1), z=round(e[1], 1), end=round(end, 2), in_building=inside, end_face_m2=round(cap, 1), column_m=round(r, 1), deck=round(float(top[on][-1]), 2) if on.any() else None))
    for lod in (0, 1, 2):
        R = [r for r in recs if r['lod'] == lod]; out = [r for r in R if not r['in_building']]
        C.add(f'AirTrain LOD{lod}: free track ends west of the terminals reached by the deck ({len(R)} ends, {len(R) - len(out)} inside the maintenance facility)', sum(1 for r in R if r['end'] >= -1.5 or r['in_building']), len(R), 0, 'OSM tracks (ODbL)', 'ends')
        C.add(f'AirTrain LOD{lod}: open-air deck ends closed by an end face', sum(1 for r in out if r['end_face_m2'] >= 1.0), len(out), 0, 'no open box ends', 'ends')
        C.add(f'AirTrain LOD{lod}: open-air deck ends carried by a column within 12 m', max([r['column_m'] for r in out], default=0.0), 12.0, ok=all(r['column_m'] <= 12.0 for r in out), src='no deck ends in mid-air')
    return recs
