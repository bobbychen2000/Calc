"""Buildings of the field and its edge from the laser points -> heights/buildings_lidar.json (heights, roofs, outlines, parapets, things on roofs).

Input: data/hwd_airport.json (which building is where), the point cells, ground1m.npz. Method: bld_lib.py. Heights h are metres above the
building's `ground_y` (median of the bare earth in a 1.5 m wide ring around the outline); absolute y = ground_y + h (NAVD 88 as NASR, see
ground.py). usage: python3 -I buildings.py [id part ...]   (pictures of every building: work_heights/b_*.png)"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *   # noqa: F403
import bld_lib as BL
from ground import bil, Y_OFF
from PIL import Image, ImageDraw
from shapely.geometry import Polygon, Point
from shapely import contains_xy
from shapely.ops import unary_union

# things that stand on the field or at its edge but are not in data/hwd_airport.json; found as smooth raised surfaces of the laser raster.
# (id, what, kind, seeds x z, seen on NAIP 2024)
EXTRA = [
    ('lidar:fbo_ne_lounge', 'low building with a raised middle at the west end of the APP Jet Center hangar', 'fbo_building', [(371.8, -92.4), (379.0, -83.0), (375.8, -97.4), (371.1, -100.6), (366.4, -88.1)], True),
    ('lidar:fbo_ne_east', 'lean-to at the east end of the Absolute Aero hangar', 'annex', [(464.8, -134.6)], True),
    ('lidar:annex_244_w', 'small annex, west side of the hangar at 244, -239', 'annex', [(224.2, -232.8)], True),
    ('lidar:annex_244_e', 'small annex, east side of the hangar at 244, -239', 'annex', [(259.9, -238.8)], True),
    ('lidar:annex_440_e', 'narrow annex or canopy, east side of the hangar at 440, -46', 'annex', [(450.6, -52.3)], True),
    ('lidar:vault_house', 'small building in a walled yard at the bend of the road; use unknown (lighting vault or pump house) [inf]', 'utility', [(170.0, -417.5)], True),
    ('lidar:vault_box', 'box on the yard beside it (generator or tank) [inf]', 'utility', [(177.7, -431.0)], True),
    ('lidar:shed_168', 'container or shed row at the south-west fence', 'shed', [(-168.0, 350.2)], True),
    ('lidar:shed_176', 'container or shed row at the south-west fence', 'shed', [(-176.0, 350.4)], True),
    ('lidar:shed_159', 'small flat building at the south-west fence', 'shed', [(-158.9, 378.0)], True),
    ('lidar:shed_123', 'container at the south-west fence', 'shed', [(-123.0, 392.8)], True),
    ('lidar:guard_hangar', 'large hangar with a curved roof on the former Air National Guard site, 10 to 60 m outside the aerodrome outline', 'box_hangar', [(-30.0, 555.0), (-57.0, 545.5), (-2.2, 529.6), (-30.0, 523.5), (-30.0, 586.0)], True),
    ('osm:way/1185317145', 'flat building beside the large hangar', 'building', [(-89.2, 533.0)], True),
    ('lidar:guard_trailers', 'long low building between the two', 'building', [(-62.4, 526.6)], True),
]
GONE = {'osm:way/204798809': 'no building in the 2019 laser data and none on NAIP 2024 (asphalt)', 'osm:way/204798812': 'no building in the 2019 laser data and none on NAIP 2024 (asphalt)'}
SEARCH = 2.0      # how far outside the mapped ring a part may start


def local(x0, z0, x1, z1, G):
    P = load_points(x0, z0, x1, z1); h = P['y'] - bil(G, WIN[0], WIN[1], 1.0, P['x'], P['z']); return P, h


def parapet(ring, B, P, h):
    """per edge of the outline: is there a rim that stands above the roof surface? -> [{edge, h, cover}]"""
    out = []; r = np.asarray(ring); c = Polygon(ring).representative_point()
    for k in range(len(r)):
        a, b = r[k], r[(k + 1) % len(r)]; L = np.hypot(*(b - a))
        if L < 3: continue
        u = (b - a) / L; n = np.array([-u[1], u[0]]); s = (P['x'] - a[0]) * u[0] + (P['z'] - a[1]) * u[1]; d = (P['x'] - a[0]) * n[0] + (P['z'] - a[1]) * n[1]; m = (s > 0.3) & (s < L - 0.3) & (np.abs(d) < 0.55)
        if m.sum() < 20: out.append({'edge': k, 'len': round(float(L), 1), 'cover': None}); continue
        over = h[m] - BL.roof_at(B, P['x'][m], P['z'][m]); q = (over > 0.18) & (over < 3.0); bins = int(max(3, L / 0.75)); w = np.clip((s[m] / L * bins).astype(int), 0, bins - 1); has = np.zeros(bins, bool); top = []
        for v in np.unique(w[q]):
            z = h[m][q & (w == v)]
            if len(z) >= 2: has[v] = True; top.append(np.percentile(z, 90))
        cov = float(has.mean()); out.append({'edge': k, 'len': round(float(L), 1), 'cover': round(cov, 2), 'h': round(float(np.median(top)), 2) if cov > 0.35 else None})
    return out


def on_roof(ring, B, P, h, T, x0, z0):
    """things that stand more than 0.35 m above the roof surface, at least 0.8 m inside the outline"""
    pin = Polygon(ring).buffer(-0.8); nz, nx = T.shape; X, Z = np.meshgrid(x0 + (np.arange(nx) + 0.5) * BL.Q, z0 + (np.arange(nz) + 0.5) * BL.Q); m = contains_xy(pin, X, Z); d = np.where(m & (T > -5), T - BL.roof_at(B, X, Z), 0); L, n = BL.ndimage.label(d > 0.35, np.ones((3, 3))); out = []
    for k, sl in enumerate(BL.ndimage.find_objects(L)):
        q = L[sl] == k + 1; a = int(q.sum()) * BL.Q ** 2
        if a < 0.25: continue
        jj, ii = np.nonzero(q); xs = x0 + (ii + sl[1].start + 0.5) * BL.Q; zs = z0 + (jj + sl[0].start + 0.5) * BL.Q; out.append({'x': round(float(xs.mean()), 1), 'z': round(float(zs.mean()), 1), 'dx': round(float(np.ptp(xs)) + BL.Q, 1), 'dz': round(float(np.ptp(zs)) + BL.Q, 1), 'area': round(a, 1), 'above_roof': round(float(np.percentile(d[sl][q], 90)), 2)})
    return sorted(out, key=lambda o: -o['area'])


def part(mask, T, P, h, habs, x0, z0, G, guess):
    """-> list of parts of one connected roof surface (compound roofs are cut), empty for rims and other thin things"""
    m2 = BL.ndimage.binary_opening(mask, BL.np.ones((5, 5), bool)); m2 = BL.ndimage.binary_dilation(m2, iterations=1) & mask
    if m2.sum() * BL.Q ** 2 < 5: return []
    lab, n = BL.ndimage.label(m2); m2 = lab == 1 + int(np.argmax(np.bincount(lab[lab > 0])[1:])); O = BL.outline(m2, x0, z0, guess=guess); poly = Polygon(O['ring']).buffer(0)
    if O['iou'] < 0.8 and poly.area < 60: return []
    inn = poly.buffer(-0.5); inn = poly if inn.is_empty else inn; ix = np.clip(np.floor((P['x'] - x0) / BL.Q).astype(int), 0, mask.shape[1] - 1); iz = np.clip(np.floor((P['z'] - z0) / BL.Q).astype(int), 0, mask.shape[0] - 1)
    ok = (P['ret'] == 1) & BL.ndimage.binary_dilation(m2)[iz, ix] & (h > T[iz, ix] - 0.6) & contains_xy(inn, P['x'], P['z'])
    if ok.sum() < 60: return []
    out = []
    for ring, B in BL.split(P['x'][ok], P['z'][ok], habs[ok], O['ring'], O['deg']):
        pg = Polygon(ring).buffer(0); K = np.array(B['knots']); n_ = int(contains_xy(pg, P['x'][ok], P['z'][ok]).sum())
        out.append(({'ring': [[round(float(a), 2), round(float(b), 2)] for a, b in ring], 'outline_kind': O['kind'], 'outline_iou': O['iou'], 'area_m2': round(pg.area, 1),
         'roof': {'kind': BL.kind_of(B), 'centre': [round(B['c'][0], 2), round(B['c'][1], 2)], 'ridge_axis': [round(float(B['u'][0]), 4), round(float(B['u'][1]), 4)], 'ridge_hdg_deg': round(math.degrees(math.atan2(B['u'][0], -B['u'][1])) % 180, 1), 'profile': B['knots'], 'slope_along_ridge': round(B['e'], 4), 'ridge_h': round(float(K[:, 1].max()), 2), 'eave_h': [round(float(K[0, 1]), 2), round(float(K[-1, 1]), 2)], 'rmse': round(B['rmse'], 3), 'median_abs_residual': round(B['mad'], 3), 'points': n_}}, B))
    return out


def picture(name, x0, z0, T, parts, extra, ring0):
    hi = max(5.0, float(np.percentile(T[T > 0], 99)) if (T > 0).any() else 5); v = np.clip(T / hi, 0, 1); im = (np.stack([v, v, v], -1) * 200).astype(np.uint8); im[T < -5] = (60, 0, 60); k = max(1, int(900 / max(T.shape))); I = Image.fromarray(im).resize((T.shape[1] * k, T.shape[0] * k), Image.NEAREST); d = ImageDraw.Draw(I); f = lambda r: [((a - x0) / BL.Q * k, (b - z0) / BL.Q * k) for a, b in r]
    if ring0 is not None: d.polygon(f(ring0), outline=(80, 120, 255))
    for n, p in enumerate(parts):
        d.polygon(f(p['ring']), outline=(255, 230, 0)); R = p['roof']; c, u = np.array(R['centre']), np.array(R['ridge_axis']); nn = np.array([-u[1], u[0]]); L = max(3.0, math.sqrt(p['area_m2']) / 2)
        for q in R['profile'][1:-1]: a = c + nn * q[0]; d.line(f([a - u * L, a + u * L]), fill=(255, 60, 60))
        d.text(f([c])[0], f"{n}:{R['kind']} {R['eave_h'][0]}/{R['ridge_h']}/{R['eave_h'][1]} rm{R['rmse']}", fill=(0, 255, 160))
        for q in p.get('parapet', []):
            if q.get('h'): e = p['ring'][q['edge']], p['ring'][(q['edge'] + 1) % len(p['ring'])]; d.line(f(e), fill=(255, 120, 0), width=3)
        for q in p.get('on_roof', []): a = f([(q['x'], q['z'])])[0]; d.ellipse([a[0] - 3, a[1] - 3, a[0] + 3, a[1] + 3], outline=(0, 200, 255))
    d.text((3, 3), name, fill=(255, 255, 0)); I.save(os.path.join(WORK, 'b_' + name.replace(':', '_').replace('/', '_') + '.png'))


def measure(bid, name, kind, ring0, seeds, G, src):
    pts = np.array(ring0 if ring0 is not None else seeds); m = 12 if ring0 is None else 9; ext = 0 if ring0 is not None else 24
    x0, z0 = np.floor(pts.min(0) - m - ext); x1, z1 = np.ceil(pts.max(0) + m + ext); P, h = local(x0, z0, x1, z1, G); nx, nz = int((x1 - x0) / BL.Q), int((z1 - z0) / BL.Q); T = BL.fill_small(BL.raster(P, h, x0, z0, nx, nz)); L = BL.label(T, hmin=1.9, amin=4.0); X, Z = np.meshgrid(x0 + (np.arange(nx) + 0.5) * BL.Q, z0 + (np.arange(nz) + 0.5) * BL.Q)
    pick = []
    if ring0 is not None:
        p0 = Polygon(ring0).buffer(0); pb = p0.buffer(SEARCH); inb = contains_xy(pb, X, Z); in0 = contains_xy(p0, X, Z)
        for k in range(1, L.max() + 1):
            q = L == k; a = q.sum()
            if (q & in0).sum() > 0.45 * a or (q & in0).sum() * BL.Q ** 2 > 0.25 * p0.area: pick.append(k)
    else:
        for sx, sz in seeds:
            k = L[int((sz - z0) / BL.Q), int((sx - x0) / BL.Q)]
            if k and k not in pick: pick.append(int(k))
    guess = None
    if ring0 is not None:
        r = np.array(ring0); e = np.roll(r, -1, 0) - r; e = e[np.hypot(*e.T).argmax()]; guess = math.degrees(math.atan2(e[1], e[0])) % 90
    if not pick: return None
    # one level for the whole building: the bare earth in a ring 1 to 2.5 m outside the raised surfaces; roofs are fitted in absolute heights
    U = np.isin(L, pick); near = BL.ndimage.binary_dilation(U, iterations=10) & ~BL.ndimage.binary_dilation(U, iterations=4); GL = bil(G, WIN[0], WIN[1], 1.0, X, Z); g = GL[near]; gy = float(np.median(g)); habs = P['y'] - gy; TA = np.where(T > -5, T + GL - gy, T); parts = []
    for k in pick:
        q = L == k; rough = float(np.median(np.abs(T - BL.ndimage.median_filter(T, 5))[BL.ndimage.binary_erosion(q)])) if BL.ndimage.binary_erosion(q).any() else 9
        if rough > 0.12 or q.sum() * BL.Q ** 2 < 5: continue
        for d, B in part(q, T, P, h, habs, x0, z0, G, guess): d['parapet'] = parapet(d['ring'], B, P, habs); d['on_roof'] = on_roof(d['ring'], B, P, habs, TA, x0, z0); parts.append(d)
    parts.sort(key=lambda d: -d['area_m2'])
    if not parts: return None
    U = unary_union([Polygon(p['ring']).buffer(0.05) for p in parts])
    picture(bid, x0, z0, TA, parts, None, ring0)
    top = max([p['roof']['ridge_h'] for p in parts] + [q['h'] for p in parts for q in p['parapet'] if q.get('h')])
    R = {'id': bid, 'name': name, 'kind': kind, 'src': src, 'ground_y': round(gy + Y_OFF, 2), 'ground_y_range': [round(float(np.percentile(g, 5)) + Y_OFF, 2), round(float(np.percentile(g, 95)) + Y_OFF, 2)], 'top_h': round(top, 2), 'parts': parts}
    if ring0 is not None:
        p0 = Polygon(ring0).buffer(0); un = U.buffer(-0.05); R['mapped_outline'] = {'area_m2': round(p0.area, 1), 'iou_with_lidar': round(p0.intersection(un).area / p0.union(un).area, 3), 'centre_shift_m': round(float(np.hypot(p0.centroid.x - un.centroid.x, p0.centroid.y - un.centroid.y)), 2), 'max_edge_distance_m': round(max(p0.hausdorff_distance(un), 0), 2)}
    return R


def main(only):
    G = np.load(os.path.join(WORK, 'ground1m.npz'))['g']; A = json.load(open(os.path.join(HWD, 'data', 'hwd_airport.json'))); out = []
    J = [(b['id'], b.get('name'), b['kind'], b['ring'], None) for b in A['hangars'] + A['buildings'] if b.get('ring')] + [(i, w, k, None, s) for i, w, k, s, _ in EXTRA]
    for bid, name, kind, ring, seeds in J:
        if only and not any(o in bid for o in only): continue
        if bid in GONE: out.append({'id': bid, 'name': name, 'kind': kind, 'src': 'obs', 'exists': False, 'evidence': GONE[bid]}); continue
        R = measure(bid, name, kind, ring, seeds, G, 'obs')
        if R is None: print('NOTHING', bid, name); continue
        out.append(R); m = R.get('mapped_outline', {}); print(bid, name or '', kind, 'gy', R['ground_y'], 'top', R['top_h'], '|', '; '.join(f"{p['roof']['kind']} {p['area_m2']:.0f}m2 {p['roof']['eave_h'][0]}/{p['roof']['ridge_h']}/{p['roof']['eave_h'][1]} rm{p['roof']['rmse']} {p['outline_kind'][0]}{p['outline_iou']} par{sorted({q['h'] for q in p['parapet'] if q.get('h')})}" for p in R['parts']), '|', m.get('iou_with_lidar'), m.get('max_edge_distance_m'), flush=True)
    if not only: dump(os.path.join(WORK, 'buildings_raw.json'), out)


if __name__ == '__main__': main(sys.argv[1:])
