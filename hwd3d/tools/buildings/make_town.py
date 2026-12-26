"""The town around the airport -> data/buildings/town.js (generated; two runs give the same bytes).

Houses and halls: outlines of OpenStreetMap (fetch_osm_town.py), heights and roof shape from the USGS laser survey of 2019 (fetch_town_points.py) as the
10th and 90th percentile of the points inside the outline above the ground around it (trees above a roof left out), colour of the roof from USDA NAIP 2024 (fetch_town_photo.py).
A house without enough laser points gets the usual height for its size and is marked (counted in `stats`). Buildings of data/buildings/buildings.js
and the ones that are gone are left out. No house without an outline from a source.
Trees: laser points more than 3 m above the ground, outside every outline, where the photograph is green in the near infrared. Place, height and rough
width are measured, the shape is not. No tree on the airport's own pavement. Points on the wires of power lines are taken out first (see "power lines" below).
Everything is packed into one bit stream as base64 (js/world/town.js unpacks it): places to 0.25 m, heights to 0.1 m, colours from a table of 64.
The downloads are not kept. These three bring the same files back, byte for byte (tried on 2026-12-26, two minutes): fetch_osm_town.py --at=2026-12-25T14:07:21Z --part=buildings, fetch_town_points.py, fetch_town_photo.py.
usage: hwd3d/out/phase4/pyenv_heights/bin/python3 -I make_town.py"""
import base64, json, math, os, re, sys
import numpy as np
import shapely
from shapely.geometry import Polygon
from scipy.ndimage import distance_transform_edt, map_coordinates
from scipy.spatial import cKDTree
HERE = os.path.dirname(os.path.abspath(__file__)); HWD = os.path.abspath(os.path.join(HERE, '..', '..')); sys.path.insert(0, HERE); sys.path.insert(0, os.path.join(HWD, 'tools', 'common'))
import hwd_frame as F                       # noqa: E402
from outline import ccw, dejog, iou, rect   # noqa: E402
DL = os.path.join(HWD, 'out', 'phase4', 'dl', 'town'); OUT = os.path.join(HWD, 'data', 'buildings', 'town.js')
R_MAX, CH, Q, MAXTREE = 4000.0, 500.0, 0.25, int(os.environ.get('TREES', 20000))
SHL = (0.205, -0.055)                       # laser frame -> FAA frame


def js_data(path, name):
    s = open(path, encoding='utf-8').read(); return json.loads(s[re.search(r'export const ' + name + r'\s*=\s*', s).end():].strip().rstrip(';'))


# ------------------------------------------------------------------------------------------------ laser points
P = np.load(os.path.join(DL, 'points.npz')); px, pz, py, pg = P['x'].astype(float) + SHL[0], P['z'].astype(float) + SHL[1], P['y'].astype(float), P['ground']
C = 10.0; X0, Z0 = -4060.0, -3560.0; NX, NZ = int(8120 / C) + 1, int(7120 / C) + 1
ci = np.clip(((px - X0) / C).astype(int), 0, NX - 1); cj = np.clip(((pz - Z0) / C).astype(int), 0, NZ - 1); key = cj * NX + ci
o = np.argsort(key[pg]); kg, yg = key[pg][o], py[pg][o]; st = np.searchsorted(kg, np.arange(NX * NZ + 1)); G = np.full(NX * NZ, np.nan)
for k in np.nonzero(st[1:] > st[:-1])[0]: G[k] = np.median(yg[st[k]:st[k + 1]])
G = G.reshape(NZ, NX); bad = np.isnan(G); idx = distance_transform_edt(bad, return_distances=False, return_indices=True); G = G[tuple(idx)]
ground = lambda x, z: map_coordinates(G, [(np.asarray(z) - Z0) / C - 0.5, (np.asarray(x) - X0) / C - 0.5], order=1, mode='nearest')
ph = py - ground(px, pz); order = np.argsort(key); ks = key[order]; start = np.searchsorted(ks, np.arange(NX * NZ + 1)); print('points', len(px), 'covered cells', round(1 - bad.mean(), 3))


def near_points(x0, z0, x1, z1):
    i0, i1 = [int(np.clip((v - X0) / C, 0, NX - 1)) for v in (x0, x1)]; j0, j1 = [int(np.clip((v - Z0) / C, 0, NZ - 1)) for v in (z0, z1)]
    return np.concatenate([order[start[j * NX + i0]:start[j * NX + i1 + 1]] for j in range(j0, j1 + 1)])


# ------------------------------------------------------------------------------------------------ photograph
import rasterio   # noqa: E402
M = json.load(open(os.path.join(DL, 'photo.json'))); IM = np.zeros((4, M['h'], M['w']), np.uint8)
for q in M['parts']:
    with rasterio.open(os.path.join(DL, q['file'])) as ds: a = ds.read(); IM[:, q['row']:q['row'] + a.shape[1], q['col']:q['col'] + a.shape[2]] = a[:4]
xs, zs = np.array([-4000, 4000, -4000, 4000, 0.0]), np.array([-3500, -3500, 3500, 3500, 0.0]); U = np.array([F.ll_to_utm10(*F.world_to_ll(a, b)[:2])[:2] for a, b in zip(xs, zs)]); A = np.c_[xs, zs, np.ones(5), xs * zs]
fe, fn = np.linalg.lstsq(A, U[:, 0], rcond=None)[0], np.linalg.lstsq(A, U[:, 1], rcond=None)[0]; assert max(np.abs(A @ fe - U[:, 0]).max(), np.abs(A @ fn - U[:, 1]).max()) < 0.6
def pix(x, z): x, z = np.asarray(x, float), np.asarray(z, float); e = fe[0] * x + fe[1] * z + fe[2] + fe[3] * x * z; n = fn[0] * x + fn[1] * z + fn[2] + fn[3] * x * z; return (M['origin_N'] - n) / M['px'] - 0.5, (e - M['origin_E']) / M['px'] - 0.5
def photo(x, z, order=1): r, c = pix(x, z); return np.stack([map_coordinates(IM[b], [r, c], order=order, mode='nearest', output=float) for b in range(4)], -1)
lin = lambda v: np.where(v / 255 <= 0.04045, v / 255 / 12.92, ((v / 255 + 0.055) / 1.055) ** 2.4)
def albedo(rgb):   # as the ground of the app takes the photograph (js/live/world.js: gain, balance, saturation)
    v = lin(rgb); y = (v * [0.2126, 0.7152, 0.0722]).sum(-1, keepdims=True); return np.clip((y + (v - y) * 0.92) * [1.24, 1.32, 1.38] * 0.55, 0.01, 0.80)


# ------------------------------------------------------------------------------------------------ outlines
B = js_data(os.path.join(HWD, 'data', 'buildings', 'buildings.js'), 'BUILDINGS'); own = {b['id'].split('/')[-1] for b in B['buildings']} | {g['id'].split('/')[-1] for g in B['gone']} | {B['tower']['id'].split('/')[-1]}
OWN = shapely.unary_union([Polygon(p['ring']).buffer(0.6) for b in B['buildings'] for p in b['parts']] + [Polygon(q['ring']).buffer(0.6) for q in B['tower']['base']] + [Polygon(t['ring']).buffer(0.5) for t in B['things'] if 'ring' in t]); shapely.prepare(OWN)
O = json.load(open(os.path.join(DL, 'osm_buildings.json'))); rings = []; seen = set(); left = dict(small=0, own=0, far=0, broken=0, bare=0)
def add(i, geo):
    if len(geo) < 4 or i in seen: return
    seen.add(i); q = []
    for v in geo[:-1] if geo[0] == geo[-1] else geo: x, z = F.wgs84_to_world(v['lat'], v['lon'])[:2]; q.append((x, z))
    p = Polygon(q)
    if not p.is_valid: p = p.buffer(0)
    if p.geom_type != 'Polygon' or p.is_empty: left['broken'] += 1; return
    c = p.centroid
    if math.hypot(c.x, c.y) > R_MAX or abs(c.y) > 3480: left['far'] += 1; return
    if str(i) in own or OWN.intersects(p) and OWN.intersection(p).area > 0.15 * p.area: left['own'] += 1; return
    if p.area < 14: left['small'] += 1; return
    rings.append((i, p))
for e in O['elements']:
    if e['type'] == 'way': add(e['id'], e['geometry'])
    else:
        for m in e.get('members', []):
            if m.get('role') == 'outer' and m.get('geometry'): add(m['ref'], m['geometry'])
rings.sort(key=lambda t: t[0]); print('outlines', len(rings), left)
# overlapping outlines: the larger one stays
T = shapely.STRtree([p for _, p in rings]); drop = set()
for a, b in T.query([p for _, p in rings], predicate='intersects').T:
    if a < b and rings[a][1].intersection(rings[b][1]).area > 0.3 * min(rings[a][1].area, rings[b][1].area): drop.add(a if rings[a][1].area < rings[b][1].area else b)
rings = [r for i, r in enumerate(rings) if i not in drop]; print('overlapping left out', len(drop))
# do the outlines fit the laser? best common shift of roofs (points above 2.2 m inside minus outside)
hi = (ph > 2.2) & (ph < 12); hx, hz = px[hi], pz[hi]; GR = np.zeros((7120, 8120), np.float32); np.add.at(GR, (np.clip((hz - Z0).astype(int), 0, 7119), np.clip((hx - X0).astype(int), 0, 8119)), 1.0)
from rasterio.features import rasterize   # noqa: E402
MASK = rasterize([(p, 1) for _, p in rings], out_shape=GR.shape, transform=rasterio.transform.from_origin(X0, 0, 1, -1) if False else rasterio.Affine(1, 0, X0, 0, 1, Z0)).astype(np.float32)
best = max(((float((np.roll(np.roll(MASK, dz, 0), dx, 1) * GR).sum()), dx, dz) for dx in range(-3, 4) for dz in range(-3, 4))); print('outline to laser: best shift', best[1:], 'm, points on roofs', round(best[0] / GR.sum(), 3))
SX, SZ = float(best[1]), float(best[2])
def densest(h, w): j = np.searchsorted(h, h + w, 'right'); i = int(np.argmax(j - np.arange(len(h)))); return h[i:j[i]]   # h is sorted


def spots(b, p):
    b = p if b.is_empty else b; x0, z0, x1, z1 = b.bounds; g = np.stack(np.meshgrid(np.linspace(x0, x1, 12), np.linspace(z0, z1, 12)), -1).reshape(-1, 2); g = g[shapely.contains_xy(b, g[:, 0], g[:, 1])]; return g if len(g) else np.array([[p.centroid.x, p.centroid.y]])


HOUSE = []; used = np.zeros(len(px), bool); nolaser = banded = 0; shapes = {'flat': 0, 'gable': 0, 'hip': 0, 'crown': 0}
for i, p in rings:
    if SX or SZ: p = shapely.affinity.translate(p, SX, SZ)
    q = [tuple(v) for v in p.exterior.coords[:-1]]; e = max(zip(q, q[1:] + q[:1]), key=lambda s: math.dist(*s)); l = math.dist(*e); u = ((e[1][0] - e[0][0]) / l, (e[1][1] - e[0][1]) / l)
    a = math.degrees(math.atan2(u[1], u[0])) % 90; a = round(a * 2) / 2 % 90; u = (math.cos(math.radians(a)), math.sin(math.radians(a)))   # axis to 0.5 degrees
    ring, kind = None, 'free'
    try:
        c = rect(q, u)
        if iou(q, c) > 0.93: ring, kind = c, 'rect'
        elif len(q) >= 5:
            c = dejog(q, u, 1.0)
            if len(c) >= 6 and len(c) <= 60 and Polygon(c).is_valid and iou(q, c) > 0.90: ring, kind = c, 'right'
    except (ValueError, IndexError, ZeroDivisionError): pass
    if ring is None: s = p.simplify(0.5); ring = [tuple(v) for v in (s.exterior.coords[:-1] if s.geom_type == 'Polygon' else q)][:60]
    ring = ccw(ring); pp = Polygon(ring)
    if not pp.is_valid or pp.area < 12: left['broken'] += 1; continue
    x0, z0, x1, z1 = pp.bounds; k = near_points(x0 - 1.5, z0 - 1.5, x1 + 1.5, z1 + 1.5); outer = pp.buffer(1.3); shapely.prepare(outer); used[k[shapely.contains_xy(outer, px[k], pz[k])]] = True
    inn = pp.buffer(-0.7); inn = pp if inn.is_empty else inn; shapely.prepare(inn); m = k[shapely.contains_xy(inn, px[k], pz[k])]; h = ph[m]; roof = h > 1.6; W = 2 * pp.area / max(1.0, pp.length / 2)
    if len(h) >= 3 and (h < 1.0).mean() > 0.6:                                      # bare ground at the flight of 2019: kept only where the photograph of 2024 shows a roof
        inside, ring_ = [photo(*g_.T)[:, :3] for g_ in (spots(pp.buffer(-0.8), pp), spots(pp.buffer(4).difference(pp.buffer(1)), pp))]
        if np.abs(np.median(inside, 0) - np.median(ring_, 0)).mean() < 40: left['bare'] += 1; continue
    if roof.sum() >= 5 and roof.mean() > 0.35:
        h = np.sort(h[roof]); lo, up = np.quantile(h, 0.10), np.quantile(h, 0.90); src = 1; side = 4 * pp.area / pp.length; side = min(side, *(math.dist(s, t) for s, t in zip(ring, ring[1:] + ring[:1]))) if kind == 'rect' else side
        # trees above a roof and porches below it: when the spread is more than a roof of this width can have, only the densest band of heights counts
        if pp.area < 900 and up - lo > 0.24 * side: h = densest(h, 0.24 * side); lo, up = np.quantile(h, 0.10), np.quantile(h, 0.90); banded += 1
        elif pp.area >= 900 and up - lo > max(1.5, 0.12 * side): lo = up = float(np.median(densest(h, 1.5))); banded += 1; h = np.array([lo])   # a hall with roofs of several heights: the one with the most points, flat
    else: lo, up = (2.9, 4.2) if pp.area < 420 else (5.0, 5.4); src = 0; nolaser += 1
    # half the width of the narrowest arm: how far the slopes can run in
    n0 = len(ring); d = 0.0
    for t in (1, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 7, 8):
        b = pp.buffer(-t, join_style='mitre', mitre_limit=20)
        if b.is_empty or b.geom_type != 'Polygon' or len(b.exterior.coords) - 1 != n0: break
        d = t
    rise = up - lo; form = 'flat'
    if rise > 0.75 and pp.area < 2500 and (kind == 'rect' or d >= 1):
        form = 'crown'
        if kind == 'rect':
            E = sorted(((math.dist(s, t), s, t) for s, t in zip(ring, ring[1:] + ring[:1])), key=lambda v: -v[0]); L = E[0][0]; v = ((E[0][2][0] - E[0][1][0]) / L, (E[0][2][1] - E[0][1][1]) / L); c = np.mean(ring, 0); w2 = E[-1][0] / 2; r = m[(ph[m] > 1.6) & (ph[m] < up + 0.4)]
            s, t = (px[r] - c[0]) * v[0] + (pz[r] - c[1]) * v[1], -(px[r] - c[0]) * v[1] + (pz[r] - c[1]) * v[0]; end = (np.abs(s) > L / 2 - 0.55 * w2) & (np.abs(t) < 0.45 * w2)
            form = 'gable' if end.sum() >= 2 and np.median(ph[r][end]) > lo + 0.55 * rise else 'hip'
    if form == 'flat': lo = up = float(np.median(h)) if src else lo
    else: lo = max(2.1, lo - 0.12 * rise); up = up + 0.10 * rise                 # the percentiles cut the lowest and the highest strip of a slope
    lo, up = min(max(lo, 2.0), 45.0), min(max(up, 2.0), 50.0); shapes[form] += 1
    b = pp.buffer(-1.6); b = pp if b.is_empty else b; x0, z0, x1, z1 = b.bounds; g = np.stack(np.meshgrid(np.linspace(x0, x1, 7), np.linspace(z0, z1, 7)), -1).reshape(-1, 2); g = g[shapely.contains_xy(b, g[:, 0], g[:, 1])]; g = g if len(g) else np.array([[pp.representative_point().x, pp.representative_point().y]])
    col = np.median(photo(g[:, 0], g[:, 1]), 0); HOUSE.append(dict(ring=ring, kind=kind, a=a, lo=lo, up=up, form=form, d=d, col=col, src=src, area=pp.area, id=i))
print('houses', len(HOUSE), shapes, 'without laser', nolaser, 'heights from the densest band', banded, 'corners', sum(len(h['ring']) for h in HOUSE), {k: sum(h['kind'] == k for h in HOUSE) for k in ('rect', 'right', 'free')})

# ------------------------------------------------------------------------------------------------ power lines
# A wire above a lawn is green on the photograph and high above the ground: until 2026-12-26 it became a row of trees. A point lies on a wire when nothing is found under it between 2.5 m and 0.4 of its height,
# when at least 10 points within 25 m lie on one flat curve through it (0.7 m to the side, 0.35 m in height, over more than 26 m, no gap of 8 m), and few beside this curve (that would be a roof or a ramp).
# From there each wire is followed over what stands under it. Wires more than 18 m up, 30 m of them or more, are a line on pylons: there no point above 11 m within 11 m of a wire counts, so that a pylon or the
# wire above a real tree gives no tree of 30 m either. A real tree there is drawn at most 11 m high.
def wires():
    P = np.nonzero(~used & ~pg & (ph > 12) & (ph < 70))[0]; X, Y = np.c_[px[P], pz[P]], ph[P]; low = np.nonzero(~pg & (ph > 2.5) & (ph < 28))[0]; KL = cKDTree(np.c_[px[low], pz[low]]); free = np.zeros(len(P), bool)
    for s in range(0, len(P), 100000): free[s:s + 100000] = [not (ph[low[k]] < 0.4 * h).any() for h, k in zip(Y[s:s + 100000], KL.query_ball_point(X[s:s + 100000], 3.5))]
    a = np.radians(np.arange(180.0)); C_, S_ = np.cos(a), np.sin(a); on = np.zeros(len(P), bool); dr = np.zeros(len(P), int); slope, sag = np.arange(-0.16, 0.161, 0.02)[:, None, None], np.array([0, 0.0008, 0.0016])[None, :, None]
    def look(which, among):   # which of these points lie on a wire made of those?
        K = cKDTree(X[among])
        for i, k in zip(which, K.query_ball_point(X[which], 25.0)):
            if len(k) < 10: continue
            k = among[k]; q, y = X[k] - X[i], Y[k] - Y[i]; m = np.abs(y) < 4; q, y = q[m], y[m]; w = q[:, 1:] * C_ - q[:, :1] * S_; j = int((np.abs(w) < 0.7).sum(0).argmax()); l = q[:, 0] * C_[j] + q[:, 1] * S_[j]; w = np.abs(w[:, j]); t = w < 0.7
            if t.sum() < 10: continue
            r = np.abs(y - slope * l - sag * l * l); f = r[:, :, t] < 0.35; n = f.sum(2); b = np.unravel_index(int(n.argmax()), n.shape); g = np.sort(l[t][f[b]])
            dr[i] = j; on[i] = len(g) >= 10 and g[-1] - g[0] > 26 and np.diff(g).max() < 8 and ((w > 1.0) & (w < 2.6) & (r[b] < 1)).sum() < 0.4 * len(g)
    look(np.nonzero(free)[0], np.nonzero(free)[0]); seen = free.copy(); n0 = int(on.sum())
    for _ in range(6):        # over a tree or a shed the test for empty air fails: go on from what is found
        k = np.nonzero(~seen & (Y > 18))[0]; k = k[cKDTree(X[on]).query(X[k], distance_upper_bound=60.0)[0] < 60.0] if len(k) and on.any() else k[:0]
        if not len(k): break
        seen[k] = True; look(k, np.arange(len(P)))
    X, Y, dr = X[on], Y[on], dr[on]; out = np.zeros(len(px), bool); cand = np.nonzero(~used & ~pg & (ph > 9))[0]; at = np.c_[px[cand], pz[cand], ph[cand]]
    out[cand[cKDTree(np.c_[X, Y]).query(at, distance_upper_bound=1.6)[0] < 1.6]] = True                     # the wires
    T_ = np.nonzero(Y > 18)[0]; K = cKDTree(X[T_]); seen = np.zeros(len(T_), bool); tall = []; lines = []
    for s in range(len(T_)):
        if seen[s]: continue
        seen[s] = True; chain = [s]
        for q in chain:
            for r in K.query_ball_point(X[T_[q]], 60.0):
                if not seen[r]: seen[r] = True; chain.append(r)
        A = X[T_[chain]]
        if len(chain) >= 20 and max(np.ptp(A[:, 0]), np.ptp(A[:, 1])) > 30: tall += chain; lines.append([len(chain)] + [int(v) for v in np.r_[A.min(0), A.max(0)]])
    strip = np.zeros(len(px), bool)
    if tall: t = T_[tall]; u = np.c_[C_[dr[t]], S_[dr[t]]]; strip[cand[cKDTree(np.concatenate([X[t] + u * o for o in range(-30, 31, 5)])).query(at[:, :2], distance_upper_bound=11.0)[0] < 11.0]] = True   # 30 m on along each wire: past a pylon
    out |= strip & (ph > 11); print('power lines: points on wires', n0, 'and over trees and sheds', int(on.sum()) - n0, 'left out', int(out.sum()), 'lines on pylons (points, box)', lines); return out


# ------------------------------------------------------------------------------------------------ trees
WIRE = wires()
PAV = js_data(os.path.join(HWD, 'data', 'ground', 'pavement.js'), 'PAVEMENT') if os.path.exists(os.path.join(HWD, 'data', 'ground', 'pavement.js')) else None
polys = [Polygon(r[0], r[1:]).buffer(0) if isinstance(r, list) else Polygon(r['ring']).buffer(0) for k in ('airside', 'concrete') for r in ((PAV or {}).get(k) or [])]; PV = shapely.unary_union(polys).buffer(0.8) if polys else None
v = np.nonzero(~used & ~pg & ~WIRE & (ph > 3.0) & (ph < 38) & (np.hypot(px, pz) < R_MAX))[0]; c4 = photo(px[v], pz[v], 1); nd = (c4[:, 3] - c4[:, 0]) / (c4[:, 3] + c4[:, 0] + 1); green = nd > 0.10; v, c4 = v[green], c4[green]
out = ~shapely.contains_xy(OWN, px[v], pz[v]);
if PV is not None: shapely.prepare(PV); out &= ~shapely.contains_xy(PV, px[v], pz[v])
v, c4 = v[out], c4[out]; tx, tz, th = px[v], pz[v], ph[v]; KD = cKDTree(np.c_[tx, tz]); o = np.lexsort((tz, tx, -np.round(th, 1))); taken = np.zeros(len(v), bool); TREES = []
for i in o:
    if taken[i]: continue
    r0 = min(6.5, 0.20 * th[i] + 1.4); nb = np.array(KD.query_ball_point([tx[i], tz[i]], r0 * 1.35)); r = nb[~taken[nb]]; taken[KD.query_ball_point([tx[i], tz[i]], r0 * 1.15)] = True
    if len(nb) < 3 or len(r) < 2: continue
    low = np.hypot(tx[r] - tx[i], tz[r] - tz[i]); R = float(np.clip(np.quantile(low, 0.85) * 1.05, 1.1, 7.5)); cx, cz = float(np.mean(tx[r])), float(np.mean(tz[r]))
    if PV is not None and shapely.contains_xy(PV, cx, cz): continue   # the points stand beside the pavement, their middle on it
    TREES.append((cx, cz, float(th[i]), R, np.median(c4[r], 0), len(r)))
print('trees', len(TREES))
def weight(t): d = max(200.0, PV.distance(shapely.Point(t[0], t[1])) if PV is not None else math.hypot(t[0], t[1]) - 700); return 1e6 * t[2] * t[3] / (d * d)   # as large as it looks from the nearest pavement of the airport
TREES.sort(key=lambda t: (-round(weight(t), 3), t[0], t[1])); allt = len(TREES); TREES = TREES[:MAXTREE]

# ------------------------------------------------------------------------------------------------ colours: table of 64 by k-means in display space
K = np.array([h['col'][:3] for h in HOUSE]); rng = np.random.default_rng(7); cen = K[rng.choice(len(K), 64, replace=False)].astype(float)
for _ in range(40):
    lab = cKDTree(cen).query(K)[1]; cen = np.array([K[lab == j].mean(0) if (lab == j).any() else cen[j] for j in range(64)])
cen = cen[np.argsort(cen.sum(1))]; lab = cKDTree(cen).query(K)[1]; pal = np.round(albedo(cen), 3).tolist(); cnt = np.bincount(lab, minlength=64); rank = np.argsort(-cnt); inv = np.argsort(rank); pal = [pal[i] for i in rank]; lab = inv[lab]
tc = np.array([t[4][:3] for t in TREES]); tcen = tc[rng.choice(len(tc), 8, replace=False)]
for _ in range(40): tl = cKDTree(tcen).query(tc)[1]; tcen = np.array([tc[tl == j].mean(0) if (tl == j).any() else tcen[j] for j in range(8)])
tl = cKDTree(tcen).query(tc)[1]; ta = albedo(tcen); ty = (ta * [0.2126, 0.7152, 0.0722]).sum(1, keepdims=True); tpal = np.round(np.clip((ty + (ta - ty) * 1.5) * [0.78, 0.84, 0.80], 0.01, 0.8), 3).tolist()   # haze taken out of the leaves [inf]: more colour, a little darker


# ------------------------------------------------------------------------------------------------ bit stream
class Bits:
    def __init__(s): s.b = bytearray(); s.a = 0; s.n = 0
    def put(s, v, n):
        for i in range(n - 1, -1, -1):
            s.a = s.a << 1 | (v >> i & 1); s.n += 1
            if s.n == 8: s.b.append(s.a); s.a = 0; s.n = 0
    def rice(s, v, k):   # v >= 0
        q = v >> k
        if q >= 20: s.put((1 << 20) - 1, 20); s.put(v, 18); return
        s.put(((1 << q) - 1) << 1, q + 1); s.put(v & ((1 << k) - 1), k)
    def sr(s, v, k): s.rice(2 * v if v >= 0 else -2 * v - 1, k)
    def end(s):
        while s.n: s.put(0, 1)
        return bytes(s.b)
def morton(x, z):
    r = 0
    for i in range(9): r |= (x >> i & 1) << 2 * i | (z >> i & 1) << 2 * i + 1
    return r
BT = Bits(); q4 = lambda v: int(round(v / Q)); chunks = {}
for h, c in zip(HOUSE, lab): p = np.mean(h['ring'], 0); chunks.setdefault((int(math.floor(p[0] / CH)), int(math.floor(p[1] / CH))), [[], []])[0].append((h, int(c)))
for t, c in zip(TREES, tl): chunks.setdefault((int(math.floor(t[0] / CH)), int(math.floor(t[1] / CH))), [[], []])[1].append((t, int(c)))
FORM = {'flat': 0, 'gable': 1, 'hip': 2, 'crown': 3}; DSTEP = (0, 1, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 7, 8); bh = 0; ncorner = 0
BT.put(len(chunks), 12)
for (ix, iz) in sorted(chunks):
    HS, TS = chunks[(ix, iz)]; BT.put(ix + 16, 6); BT.put(iz + 16, 6); BT.put(len(HS), 12); BT.put(len(TS), 12); ox, oz = ix * CH, iz * CH; lx = lz = 1000; la = 0; n0 = len(BT.b)
    HS.sort(key=lambda t: morton(max(0, min(511, int(t[0]['ring'][0][0] - ox))), max(0, min(511, int(t[0]['ring'][0][1] - oz)))))
    for h, c in HS:
        r = h['ring']; a = int(round(h['a'] * 2))
        if h['kind'] != 'free':   # first corner: the one whose side runs along the axis (0 to 90 degrees)
            ux, uz = math.cos(math.radians(h['a'])), math.sin(math.radians(h['a'])); i = max(range(len(r)), key=lambda i: ((r[(i + 1) % len(r)][0] - r[i][0]) * ux + (r[(i + 1) % len(r)][1] - r[i][1]) * uz) / math.dist(r[i], r[(i + 1) % len(r)])); r = r[i:] + r[:i]
        x, z = q4(r[0][0] - ox), q4(r[0][1] - oz); BT.sr(x - lx, 6); BT.sr(z - lz, 6); lx, lz = x, z; n = len(r); ncorner += n
        k = {'rect': 0, 'right': 1, 'free': 2}[h['kind']]; BT.rice(k, 0); L = [math.dist(p, q) for p, q in zip(r, r[1:] + r[:1])]
        if k < 2: da = (a - la + 90) % 180 - 90; BT.sr(da, 3); la = a
        if k == 0: BT.rice(max(1, q4(L[0])), 5); BT.rice(max(1, q4(L[1])), 5)
        elif k == 1:
            BT.rice(n // 2 - 3, 1)
            for j in range(n - 2):
                if j:   # turn at corner j: 1 = to the inside (convex)
                    v0, v1 = (r[j][0] - r[j - 1][0], r[j][1] - r[j - 1][1]), (r[j + 1][0] - r[j][0], r[j + 1][1] - r[j][1]); BT.put(1 if v0[0] * v1[1] - v0[1] * v1[0] > 0 else 0, 1)
                BT.rice(max(1, q4(L[j])), 4)
        else:
            BT.rice(n - 3, 2); px_, pz_ = x, z
            for p in r[1:]: X, Z = q4(p[0] - ox), q4(p[1] - oz); BT.sr(X - px_, 5); BT.sr(Z - pz_, 5); px_, pz_ = X, Z
        BT.put(FORM[h['form']], 2); lo = int(round(h['lo'] * 10)); BT.put(int(lo >= 48), 1); BT.sr(lo - 27, 2) if lo < 48 else BT.rice(lo - 48, 4)
        if h['form'] != 'flat': BT.rice(max(0, int(round(h['up'] * 10)) - lo), 3)
        if h['form'] == 'crown': BT.put(DSTEP.index(h['d']), 4)
        BT.put(int(c), 6)
    bh += len(BT.b) - n0; TS.sort(key=lambda t: morton(int(t[0][0] - ox), int(t[0][1] - oz))); lx = lz = 0
    for t, c in TS: x, z = int((t[0] - ox) * 2), int((t[1] - oz) * 2); BT.sr(x - lx, 5); BT.sr(z - lz, 5); lx, lz = x, z; BT.rice(max(0, int(round(t[2] * 2)) - 6), 3); BT.put(int(min(7, max(0, round(t[3] - 1)))), 3); BT.put(int(c), 3)
data = BT.end(); txt = base64.b64encode(data).decode(); pm, om, sm = json.load(open(os.path.join(DL, 'points.json'))), json.load(open(os.path.join(DL, 'osm_meta.json'))), M
stats = {'houses': len(HOUSE), 'height_obs': len(HOUSE) - nolaser, 'height_inf': nolaser, 'corners': ncorner, 'forms': shapes, 'trees': len(TREES), 'trees_found': allt, 'left_out': left | {'overlapping': len(drop)}, 'outline_shift_m': [SX, SZ]}
HEAD = f'''// Houses, halls and trees around Hayward Executive Airport, out to 4 km. Generated by tools/buildings/make_town.py. Do not edit.
// Outlines: (c) OpenStreetMap contributors, ODbL 1.0, https://opendatacommons.org/licenses/odbl/1-0/ (state of {om['parts'][0]['osm_base'][:10]}, sha256 {om['parts'][0]['sha256'][:16]}).
// Heights and trees: USGS 3DEP CA_AlamedaCo_2_2021, flown August 2019, public domain ({pm['nodes']} nodes, sha256 of their sums {pm['sha256_of_node_sha256'][:16]}).
// Roof and tree colours: USDA NAIP, 2.4 m a pixel, public domain (sha256 {sm['parts'][0]['sha256'][:16]} ...). Walls, windows and the shape of the trees are inferred.
// The bit stream: see make_town.py (writer) and js/world/town.js (reader).
export const TOWN = '''
open(OUT, 'w', encoding='utf-8').write(HEAD + json.dumps({'chunk': CH, 'step': Q, 'src': {'outline': 'obs', 'height': 'obs', 'roof_colour': 'obs', 'walls': 'inf', 'tree_place': 'obs', 'tree_shape': 'inf'}, 'stats': stats, 'roofs': pal, 'leaves': tpal, 'dstep': DSTEP, 'data': txt}, separators=(',', ':')) + ';\n')
print(stats, 'bytes', os.path.getsize(OUT), 'houses', bh, 'trees', len(data) - bh, 'bits a house', round(bh * 8 / len(HOUSE), 1))
