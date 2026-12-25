"""Things that stand on the field, from the laser points -> work_heights/objects_raw.json (merged by write_readme.py into heights/objects_lidar.json).

Places and sizes are measured [obs, survey flown 2019-08-14/15]. What a thing is comes from its shape and its place (rules below) [inf],
except where a second source names it (NASR, AL-5015, NAIP): that source is given with the item.
usage: python3 -I objects.py"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *   # noqa: F403
from ground import bil, Y_OFF
from shapely.geometry import Polygon, LineString, Point
from shapely.ops import unary_union
from shapely import contains_xy
from scipy.spatial import cKDTree
from scipy.sparse.csgraph import connected_components
from scipy.sparse import coo_matrix

r2 = lambda v: round(float(v), 2)
G = np.load(os.path.join(WORK, 'ground1m.npz'))['g']; A = json.load(open(os.path.join(HWD, 'data', 'hwd_airport.json')))
HAG = lambda P: P['y'] - bil(G, WIN[0], WIN[1], 1.0, P['x'], P['z'])
GY = lambda x, z: float(bil(G, WIN[0], WIN[1], 1.0, [x], [z])[0]) + Y_OFF


def raised(zone, avoid, hmin=0.35, hmax=60):
    """all returns above the ground inside a polygon and outside the buildings: x z h ret nret inten"""
    out = []; x0, z0, x1, z1 = WIN
    for i in range(int(np.floor(x0 / CELL)), int(np.ceil(x1 / CELL))):
        for j in range(int(np.floor(z0 / CELL)), int(np.ceil(z1 / CELL))):
            P = load_points(max(x0, i * CELL), max(z0, j * CELL), min(x1, (i + 1) * CELL), min(z1, (j + 1) * CELL))
            if not len(P['x']): continue
            h = HAG(P); m = (h > hmin) & (h < hmax); m[m] = contains_xy(zone, P['x'][m], P['z'][m]); m[m] = ~contains_xy(avoid, P['x'][m], P['z'][m]); out.append(np.column_stack([P['x'][m], P['z'][m], h[m], P['ret'][m], P['nret'][m], P['inten'][m]]))
    return np.vstack(out)


def clusters(P, r):
    t = cKDTree(P[:, :2]); pr = t.query_pairs(r, output_type='ndarray'); n, l = connected_components(coo_matrix((np.ones(len(pr), np.uint8), (pr[:, 0], pr[:, 1])), shape=(len(P),) * 2), directed=False); o = np.argsort(l, kind='stable'); P = P[o]; st = np.searchsorted(l[o], np.arange(n + 1)); return [P[st[k]:st[k + 1]] for k in range(n)]


def boxfit(p):
    """footprint of a cluster along its principal axes: centre, length, width, heading of the long axis (0..180 deg true)"""
    c = p[:, :2].mean(0); d = p[:, :2] - c; V = np.linalg.eigh(np.cov(d.T) + 1e-9 * np.eye(2))[1]; a, b = d @ V[:, 1], d @ V[:, 0]; cc = c + V[:, 1] * (a.max() + a.min()) / 2 + V[:, 0] * (b.max() + b.min()) / 2
    return cc, float(np.ptp(a)), float(np.ptp(b)), math.degrees(math.atan2(V[0, 1], -V[1, 1])) % 180


# ---------------------------------------------------------------- signs, light units, wind cones, masts beside the runways and taxiways
FIX = json.load(open(os.path.join(HWD, 'js', 'world', 'fixtures_naip.json')))


def infield(P):
    rw = [Polygon(r['outline']['ring']) for r in A['runways']]; RU = unary_union(rw); T = [(t.get('ref'), LineString(t['pts'])) for t in A['taxiways'] if len(t['pts']) > 1]; TU = unary_union([l for _, l in T]); ap = unary_union([Polygon(a['ring']).buffer(0) for a in A['aprons']]); zone = unary_union([RU.buffer(75), TU.buffer(34)]).difference(ap.buffer(-1)); Q = P[contains_xy(zone, P[:, 0], P[:, 1]) & (P[:, 2] < 30)]; out = []; H = A['holds']
    for p in clusters(Q, 0.55):
        if len(p) < 4 or p[:, 2].max() < 0.45: continue
        c, L, W, hd = boxfit(p); top = float(p[:, 2].max()); mult = float((p[:, 4] > 1).mean()); q = Point(*c); dR = RU.distance(q); near = min(T, key=lambda t: t[1].distance(q)); dT = near[1].distance(q); al, ac = F.rwy_along_across('10R', *c); al2, ac2 = F.rwy_along_across('10L', *c); rel = (hd - F.rwy_axis('10R')['hdg']) % 180; perp = 90 - abs(rel - 90)
        kind = why = None; berm = (al > 1560 and (ac < -100 or ac > 95)) or al < 135 and ac > 75
        if 1.36 <= top <= 1.55 and 1.0 <= L <= 1.45 and perp > 70 and 36 < abs(ac) < 43: k = round((al if ac > 0 else F.rwy_axis('10R')['length'] - al) / 304.8); kind = 'distance_remaining_sign'; why = f"panel across the runway line, 1.4 to 1.5 m high, {abs(ac):.1f} m from the centre line of 10R/28L; NASR remark names lighted distance signs on this side; number by the rule 'thousands of feet left': {k}"
        elif top < 0.9 and L >= 0.95 and W <= 0.55 and mult <= 0.2 and len(p) >= 7 and dT < 27 and not berm: kind = 'guidance_sign'; h = min(H, key=lambda v: math.hypot(v['x'] - c[0], v['z'] - c[1])); dh = math.hypot(h['x'] - c[0], h['z'] - c[1]); why = f"thin low panel {dT:.0f} m from the line of taxiway {near[0]}"; hold = h['id'] if dh < 32 and perp < 25 and abs((c[0] - h['x']) * F.rwy_axis('10R')['right'][0] + (c[1] - h['z']) * F.rwy_axis('10R')['right'][1]) < 4 else None
        elif top < 0.75 and 0.3 <= L < 0.95 and W <= 0.5 and mult <= 0.2 and 5 < dR < 9: kind = 'runway_exit_sign'; why = f"small panel across the runway line, {dR:.1f} m outside the runway edge just before or after a taxiway"
        elif 0.8 <= top <= 1.4 and L < 1.5 and 32 < abs(ac) < 45 and min(abs(al - 251.65), abs(al - 1529.55)) < 14: kind = 'reil_unit'; why = 'one of a pair of small units on both sides of a displaced threshold; NASR and the Chart Supplement list REIL for this end'
        elif 1.4 <= top <= 1.8 and 2.2 <= L <= 4.6 and W < 1.0 and dT < 35 and not berm and dR < 90: kind = 'information_board'; why = 'thin board 1.5 m high beside a taxiway or run-up area; text unknown'
        for f in FIX['units']:
            if math.hypot(f['x'] - c[0], f['z'] - c[1]) < 2.5: kind = f['system'].split()[0].lower() + ('_unit' if L < 1.2 or 'VASI' in f['system'] else '_cabinet'); why = 'at the unit measured on NAIP 2024 (js/world/fixtures_naip.json, ' + f['id'] + ')'
        item = {'x': r2(c[0]), 'z': r2(c[1]), 'top_h': r2(top), 'length': r2(L), 'width': r2(W), 'axis_hdg': round(hd, 0), 'points': len(p), 'along_10R': round(float(al), 1), 'across_10R': round(float(ac), 1), 'nearest_taxiway': near[0], 'to_runway_edge': round(dR, 1), 'to_taxiway_line': round(dT, 1), 'kind': kind, 'kind_src': 'inf', 'why': why}
        if kind == 'guidance_sign' and hold: item['hold'] = hold
        if kind == 'distance_remaining_sign': item['number_by_rule'] = k
        if kind: out.append(item)
    return sorted(out, key=lambda o: (o['along_10R'], o['across_10R']))


# distance signs that gave no laser return: read on NAIP 2024 (dark shadow spot on a pale pad), shadow offset of the seven others taken off
DRS_NAIP = [(-245.2, -127.2), (19.6, 24.7), (-200.5, -8.6)]


def seen_2024(items):
    """is a thing of the 2019 survey still visible on NAIP 2024? Darkest spot (its shadow) and brightest spot (panel, pad) at the place against
    the ground around it, compared with the same numbers at 600 random places on the grass of the infield (5 % of those pass by chance)"""
    from PIL import Image; from scipy import ndimage; Image.MAX_IMAGE_PIXELS = None; J = json.load(open(os.path.join(HWD, 'refs/cache/naip/naip_2024_hwd_rgb.json'))); im = np.asarray(Image.open(os.path.join(HWD, 'refs/cache/naip/naip_2024_hwd_rgb.jpg')).convert('L')).astype(float); g = np.arange(-4, 4.01, 0.2); X, Z = np.meshgrid(g, g)

    def look(x, z, h):
        E, N = F.world_to_utm10_np((x + X).ravel(), (z + Z).ravel()); a = ndimage.map_coordinates(im, [(J['origin_N'] - N) / 0.6 - 0.5, (E - J['origin_E']) / 0.6 - 0.5], order=1).reshape(X.shape); d, b = np.hypot(X + 0.4 * h, Z + 0.1) < 1.0, np.hypot(X, Z) < 1.3; ring = (np.hypot(X, Z) > 2.2) & (np.hypot(X, Z) < 3.9); m = np.median(a[ring]); return float(m - np.sort(a[d])[:8].mean()), float(np.sort(a[b])[-12:].mean() - m)
    rw = unary_union([Polygon(r['outline']['ring']) for r in A['runways']]); T = unary_union([LineString(t['pts']).buffer(14) for t in A['taxiways'] if len(t['pts']) > 1]); pave = unary_union([rw.buffer(4), T] + [Polygon(a['ring']).buffer(4) for a in A['aprons']] + [Point(o['x'], o['z']).buffer(8) for o in items]); zone = rw.buffer(48).difference(pave); rng = np.random.default_rng(4); C = []; x0, z0, x1, z1 = zone.bounds
    while len(C) < 600:
        x, z = rng.uniform(x0, x1), rng.uniform(z0, z1)
        if zone.contains(Point(x, z)): C.append(look(x, z, 0.7))
    C = np.array(C); td, tb = np.percentile(C[:, 0], 97.5), np.percentile(C[:, 1], 97.5)
    for o in items: d, b = look(o['x'], o['z'], o['top_h']); o['naip_2024'] = {'dark': round(d), 'bright': round(b)}; o['seen_on_naip_2024'] = bool(d > td or b > tb)
    print('limits from the grass: dark', round(float(td), 1), 'bright', round(float(tb), 1), 'share of grass spots that pass', round(float(((C[:, 0] > td) | (C[:, 1] > tb)).mean()), 3)); return items


def circle():
    """segmented circle from the laser picture (painted panels are brighter than the asphalt disc)"""
    from scipy import ndimage; q = 0.1; n = 680; P = load_points(-60, -92, 8, -24); k = ((P['z'] + 92) / q).astype(int).clip(0, n - 1) * n + ((P['x'] + 60) / q).astype(int).clip(0, n - 1); f = P['ret'] == 1; N = np.bincount(k[f], minlength=n * n).reshape(n, n); S = np.bincount(k[f], P['inten'][f].astype(float), n * n).reshape(n, n); I = ndimage.uniform_filter(S, 3) / np.maximum(ndimage.uniform_filter(N.astype(float), 3), 1e-6); g = -60 + (np.arange(n) + .5) * q; X, Z = np.meshgrid(g, -92 + (np.arange(n) + .5) * q); c = np.array([-26.3, -58.2])
    for _ in range(6): r = np.hypot(X - c[0], Z - c[1]); m = (r < 16.45) & (r > 13.5) & (I > (np.median(I[r < 12]) + np.percentile(I[(r < 16.4) & (r > 14)], 97)) / 2); L, nl = ndimage.label(m, np.ones((3, 3))); a = ndimage.sum(m, L, range(1, nl + 1)) * q * q; ids = [i + 1 for i in range(nl) if a[i] > 1.5]; C = np.array([(X[L == i].mean(), Z[L == i].mean()) for i in ids]); w = np.linalg.lstsq(np.column_stack([2 * C, np.ones(len(C))]), (C ** 2).sum(1), rcond=None)[0]; c = w[:2]
    size = np.median([boxfit(np.column_stack([X[L == i], Z[L == i]]))[1:3] for i in ids], 0); az = np.sort(np.degrees(np.arctan2(C[:, 0] - c[0], -(C[:, 1] - c[1]))) % 360)
    return {'centre': [r2(v) for v in c], 'segments': len(ids), 'radius_to_segment_middle': r2(math.sqrt(w[2] + c @ c)), 'segment_length': r2(size[0]), 'segment_width': r2(size[1]), 'segment_middle_hdg': [round(float(v), 1) for v in az], 'asphalt_disc_radius': 17.0, 'height_of_segments': 'flush: 90 % of the returns within 0.04 m of the ground', 'colours': 'red and white (NAIP)', 'src': 'obs (laser picture, +-0.15 m)',
            'pattern_indicators': {'what': 'four L-shaped marks outside the ring, two north-west and two south-east; stroke about 0.85 m wide; first point nearest the ring, then the corner, then the end of the short leg', 'lines': [[[-39.7, -69.6], [-43.6, -72.0], [-42.7, -73.9]], [[-42.7, -64.7], [-47.1, -67.2], [-48.3, -64.9]], [[-9.7, -51.9], [-5.4, -49.3], [-4.2, -51.9]], [[-12.6, -46.9], [-8.1, -44.3], [-9.3, -42.2]]], 'src': 'obs (read on the laser picture, +-0.3 m)'}}


# named by hand after looking at the points, the photographs and the chart: (x, z, radius, kind, what, second source)
NAMED = [
    (-26.6, -57.5, 3.5, 'windsock', 'lighted wind cone in the segmented circle', 'OSM node, NASR, NAIP'), (268.7, 96.0, 2.5, 'wind_cone', 'unlit wind cone near 28R', 'AL-5015 symbol, NAIP'), (537.7, 440.1, 2.5, 'wind_cone', 'unlit wind cone near 28L', 'AL-5015 symbol, NAIP'),
    (260.1, 281.6, 2.5, 'instrument_mast', 'thin mast with arms near the top and two boxes at 1 to 2 m on a pad: probably a wind sensor; the chart shows a wind cone symbol here', 'AL-5015 symbol, NAIP (pad)'),
    (52.2, 8.2, 11.0, 'weather_station', 'instruments on a cross-shaped slab with a 10.6 m mast: the ASOS (the Chart Supplement lists an ASOS on the field)', 'NAIP (white cross 10.5 x 8 m)')]
HARD = [(251.65, 'REIL of 10R'), (1529.55, 'REIL of 28L')]
POLES = {(-22.5, -436.3): 'mast beside the terminal, many returns all the way up: flagpole or light mast', (70.9, -379.3): 'pole beside the tower lawn with a cross piece 1.9 m wide: antenna or lamp', (31.1, -440.5): 'pole beside the tower car park: lamp or antenna', (-60.2, -587.7): 'pole at the car park of the hangar at -70, -618', (382.8, -73.9): 'lamp pole at the corner of the APP Jet Center hangar, head 0.8 x 1.2 m: apron light', (350.7, -115.9): 'lamp pole north of the APP lounge, head 0.8 x 1.0 m: apron light', (322.0, -122.5): 'pole at the fuel pad in the north-east: lamp', (1.0, 517.8): 'pole on the former Air National Guard apron', (-3.9, 505.7): 'pole on the former Air National Guard apron, head 1.1 m', (-39.6, 498.4): 'pole on the former Air National Guard apron, head 1.0 m', (108.7, -409.6): 'street lamp, arm 2.5 m', (143.8, -526.2): 'street lamp, arm 2.2 m', (134.9, -637.1): 'street lamp, arm 3 m', (12.9, -702.6): 'pole at the north-west apron edge', (19.3, -465.4): 'pole between the hangar and the terminal', (472.7, -119.8): 'pole at the Absolute Aero ramp', (627.0, 89.9): 'low pole by the east hangars', (-59.9, -791.3): 'pole at the road north of hangar M'}


def named(P):
    out = []
    for x, z, r, k, what, src in NAMED:
        q = P[np.hypot(P[:, 0] - x, P[:, 1] - z) < r]; c = np.median(q[:, :2], 0); it = {'x': r2(c[0]), 'z': r2(c[1]), 'ground_y': r2(GY(*c)), 'top_h': r2(q[:, 2].max()), 'kind': k, 'what': what, 'kind_src': 'obs' if k in ('windsock',) else 'inf', 'second_source': src, 'points': len(q)}
        if k == 'weather_station': it['parts'] = [{'x': r2(b[0][0]), 'z': r2(b[0][1]), 'low_h': r2(p[:, 2].min()), 'top_h': r2(p[:, 2].max()), 'length': r2(b[1]), 'width': r2(b[2]), 'points': len(p)} for p in clusters(q, 0.45) if len(p) >= 4 for b in [boxfit(p)]]
        if k in ('windsock', 'wind_cone'):
            hi = q[q[:, 2] > q[:, 2].max() - 0.75]; lo = q[q[:, 2] < q[:, 2].max() - 0.9]; b = boxfit(hi); it.update(cone={'length_seen': r2(b[1]), 'width_seen': r2(b[2]), 'low_h': r2(hi[:, 2].min()), 'top_h': r2(hi[:, 2].max())}, mast=[r2(v) for v in np.median(lo[:, :2], 0)] if len(lo) >= 3 else None)
        if k == 'windsock': it['mast'] = [-26.32, -58.21]; it['mast_src'] = 'the one low return on the pole and the centre of the segmented circle agree; the sock pointed south of it and hung down to 3.5 m on the survey day'
        if k == 'instrument_mast': m = q[(q[:, 2] > 3) & (q[:, 2] < 9)]; it['mast'] = [r2(v) for v in np.median(m[:, :2], 0)]; it['arms_h'] = [9.3, 10.3]; it['boxes_h'] = [r2(v) for v in np.percentile(q[(q[:, 2] > 0.7) & (q[:, 2] < 2.6), 2], [2, 98])]
        out.append(it)
    for (x, z), what in POLES.items():
        q = P[np.hypot(P[:, 0] - x, P[:, 1] - z) < 0.7]; h = q[:, 2].max(); m = q[(q[:, 2] > 0.2 * h) & (q[:, 2] < 0.85 * h)]; c = np.median((m if len(m) > 2 else q)[:, :2], 0); w = P[(np.hypot(P[:, 0] - x, P[:, 1] - z) < 2.5) & (P[:, 2] > h - 1.2)]; out.append({'x': r2(c[0]), 'z': r2(c[1]), 'ground_y': r2(GY(*c)), 'top_h': r2(h), 'head_dx_dz': [r2(np.ptp(w[:, 0])), r2(np.ptp(w[:, 1]))], 'kind': 'pole', 'what': what, 'kind_src': 'inf', 'points': len(q)})
    return out


def terminal_bits():
    """two small canopies at the doors of the terminal and the footbridge from its terrace over the ditch to the ramp"""
    out = []
    for what, x, z, r, lo, hi in (('canopy at the south-west door of the terminal', -4.0, -431.0, 2.6, 2.0, 4.2), ('canopy at the north-east door of the terminal', 14.2, -442.3, 2.4, 2.0, 4.2)):
        P = load_points(x - r, z - r, x + r, z + r); h = HAG(P); m = (h > lo) & (h < hi) & (P['nret'] <= 2); q = max(clusters(np.column_stack([P['x'][m], P['z'][m], h[m]]), 0.35), key=len); c, L, W, hd = boxfit(q); out.append({'what': what, 'kind': 'canopy', 'x': r2(c[0]), 'z': r2(c[1]), 'length': r2(L), 'width': r2(W), 'axis_hdg': round(hd), 'top_h': r2(np.percentile(q[:, 2], 98)), 'edge_h': r2(np.percentile(q[:, 2], 5)), 'points': len(q), 'src': 'obs'})
    a, b = np.array([-7.6, -428.6]), np.array([-16.4, -414.6]); u = (b - a) / np.hypot(*(b - a)); n = np.array([-u[1], u[0]]); P = load_points(-22, -434, 0, -408); q = np.column_stack([P['x'], P['z']]) - a; s, t = q @ u, q @ n; y = P['y'] + Y_OFF; m = (np.abs(t) < 0.7) & (s > -1) & (s < 19) & (P['ret'] == 1); dk = [[r2(v), r2(np.median(y[m & (np.abs(s - v) < 0.5)]))] for v in np.arange(1.5, 18.1, 1.5)]; rail = (np.abs(t) > 0.8) & (np.abs(t) < 1.6) & (s > 1) & (s < 16) & (HAG(P) > 0.3) & (HAG(P) < 4); out.append({'what': 'footbridge from the terminal terrace over the ditch to the ramp', 'kind': 'footbridge', 'from': [r2(v) for v in a], 'to': [r2(v) for v in b], 'deck_y_along': dk, 'ground_y_along': [[v[0], r2(GY(*(a + u * v[0])))] for v in dk], 'rail_offset': r2(np.median(np.abs(t[rail]))) if rail.sum() > 10 else None, 'src': 'obs'}); return out


# ---------------------------------------------------------------- fuel places: every raised thing on two concrete pads
def pads(P):
    out = []
    for name, c, r, what in (('fuel_pad_south', (184.5, 444.0), 13.5, 'concrete pad with a low rim beside the south FBO; two long closed bodies in 2019 and at the same place on NAIP 2022 and 2024, so they are fixed tanks'), ('fuel_pad_north_east', (314.0, -135.0), 13.0, 'concrete pad north-west of the APP lounge; tank bodies change place between 2019, 2022 and 2024, so they are vehicles or trailers; fixed small equipment and a pole at its south-east side')):
        q = P[np.hypot(P[:, 0] - c[0], P[:, 1] - c[1]) < r]; it = []
        for p in clusters(q, 0.45):
            if len(p) < 8: continue
            b, L, W, hd = boxfit(p); it.append({'x': r2(b[0]), 'z': r2(b[1]), 'top_h': r2(np.percentile(p[:, 2], 99)), 'length': r2(L), 'width': r2(W), 'axis_hdg': round(hd), 'points': len(p)})
        out.append({'id': name, 'x': c[0], 'z': c[1], 'ground_y': r2(GY(*c)), 'what': what, 'kind': 'fuel_candidate', 'kind_src': 'inf', 'things': sorted(it, key=lambda o: -o['points'])[:14]})
    return out


# ---------------------------------------------------------------- control tower, in its own axes
def tower():
    r = np.array([b['ring'] for b in A['buildings'] if b['kind'] == 'control_tower'][0]); u = r[1] - r[0]; u = u / np.hypot(*u); n = np.array([-u[1], u[0]]); c0 = np.array([43.7, -411.2]); P = load_points(20, -432, 66, -388); gy = float(np.median(P['y'][(P['cls'] == 2) & (np.hypot(P['x'] - c0[0], P['z'] - c0[1]) < 16)])); h = P['y'] - gy; q = np.column_stack([P['x'], P['z']]) - c0; s, t = q @ u, q @ n

    def rect(m, lo=0.5, hi=99.5): return [float(np.percentile(s[m], lo)), float(np.percentile(s[m], hi)), float(np.percentile(t[m], lo)), float(np.percentile(t[m], hi))]

    def world(b): return [[r2(v) for v in c0 + u * a + n * d] for a, d in ((b[0], b[2]), (b[1], b[2]), (b[1], b[3]), (b[0], b[3]))]
    near = (np.abs(s + 1.3) < 7) & (np.abs(t - 1.5) < 7); med = lambda lo, hi, m=near: float(np.median(h[m & (h > lo) & (h < hi)]))
    roof = near & (h > 20.2) & (h < 20.65); cab = rect(roof, 0.2, 99.8); deck = near & (h > 15.6) & (h < 16.05); dk = rect(deck, 1, 99); wall = near & (h > 9) & (h < 14.5) & (s > -5.6) & (s < 2.9) & (t > -3) & (t < 5.7); mids = lambda v, lo, hi: float(np.median(v[wall & (v > lo) & (v < hi)])); sh = [mids(s, -5.4, -4.7), mids(s, 1.9, 2.7), mids(t, -2.8, -2.0), mids(t, 4.7, 5.5)]
    sill = near & (h > 17.4) & (h < 18.1); railw = near & (h > 16.7) & (h < 17.15) & ((s < dk[0] + 0.5) | (s > dk[1] - 0.5) | (t < dk[2] + 0.5) | (t > dk[3] - 0.5)); railr = near & (h > 21.2) & (h < 21.7); dome = (np.hypot(s + 1.2, t - 1.35) < 1.1) & (h > 20.9); d = np.hypot(s[dome] + 1.2, t[dome] - 1.35)
    ant = []
    for p in clusters(np.column_stack([s, t, h])[near & (h > 21.75) & ~((np.hypot(s + 1.2, t - 1.35) < 1.1))], 0.35):
        if len(p) >= 4: a, b = np.median(p[:, :2], 0); w = c0 + u * a + n * b; ant.append({'x': r2(w[0]), 'z': r2(w[1]), 'top_h': r2(p[:, 2].max()), 'points': len(p)})
    base = []
    for nm, lo, hi, box_, what in (('block_a', 5.9, 6.45, (-10.5, -1.8, -7, 3.2), 'two-storey block beside the shaft'), ('block_b', 2.7, 3.35, (-1.9, 5.8, -7, -2.5), 'low roof, north-east side'), ('canopy', 2.7, 3.35, (-6.5, 1.0, -8.3, -6.2), 'low roof or canopy, north side'), ('block_c', 2.6, 3.35, (-15.5, 3.6, 2.7, 13.6), 'single-storey block, south-west side')):
        m = (h > lo) & (h < hi) & (s > box_[0]) & (s < box_[1]) & (t > box_[2]) & (t < box_[3]); b = rect(m, 1, 99); sb = (s > b[0]) & (s < b[1]) & (t > b[2]) & (t < b[3]); up = sb & (h > hi + 0.25) & (h < hi + 2.5) & ~((s > sh[0] - 0.7) & (s < sh[1] + 0.7) & (t > sh[2] - 0.7) & (t < sh[3] + 0.7)); base.append({'id': nm, 'what': what, 'ring': world(b), 'size': [r2(b[1] - b[0]), r2(b[3] - b[2])], 'roof_h': r2(np.median(h[m])), 'units_on_roof_top_h': r2(np.percentile(h[up], 98)) if up.sum() > 20 else None, 'points': int(m.sum())})
    side = (s > dk[1] - 0.6) & (s < dk[1] + 2.0) & (t > dk[3] - 0.7) & (t < dk[3] + 1.9) & (h > 15.9) & (h < 17.6); lad = (np.abs(s + 1.2) < 1.2) & (t < dk[2] + 0.2) & (t > dk[2] - 1.2) & (h > 16.3) & (h < 21.6)
    w = lambda m: [r2(v) for v in c0 + u * float(np.median(s[m])) + n * float(np.median(t[m]))]
    return {'id': 'osm:way/204803620', 'src': 'obs', 'ground_y': r2(gy + Y_OFF), 'axis_u': [round(float(v), 4) for v in u], 'axis_hdg': round(math.degrees(math.atan2(u[0], -u[1])) % 180, 1),
            'shaft': {'ring': world(sh), 'size': [r2(sh[1] - sh[0]), r2(sh[3] - sh[2])], 'walls_seen_to_h': r2(np.percentile(h[sill], 95))},
            'walkway': {'ring': world(dk), 'size': [r2(dk[1] - dk[0]), r2(dk[3] - dk[2])], 'deck_h': r2(np.median(h[deck])), 'rail_h': r2(np.median(h[railw]))},
            'cab': {'ring': world(cab), 'size': [r2(cab[1] - cab[0]), r2(cab[3] - cab[2])], 'sill_h': r2(np.median(h[sill])), 'glass_from_h': r2(np.median(h[sill])), 'soffit_h': r2(med(19.55, 19.95)), 'roof_h': r2(np.median(h[roof])), 'roof_rail_h': r2(np.median(h[railr])), 'roof_rail_inset': r2((cab[1] - cab[0] - (np.percentile(s[railr], 99) - np.percentile(s[railr], 1))) / 2)},
            'beacon': {'x': w(dome)[0], 'z': w(dome)[1], 'top_h': r2(np.percentile(h[dome & (h < 22.8)], 99)), 'low_h': 21.6, 'diameter': r2(np.mean([np.ptp(np.percentile(v[dome & (h > 21.9) & (h < 22.6)], [3, 97])) for v in (s, t)])), 'what': 'drum in the middle of the cab roof on a stand 1.2 m high, with a thin rod above it', 'rod_top_h': r2(h[dome].max()), 'src': 'obs object, inf identity: AL-5015 marks the beacon at the tower and nothing else on the roof has that shape'},
            'antennas': sorted(ant, key=lambda a: -a['top_h']), 'dish_on_walkway': {'x': w(side)[0], 'z': w(side)[1], 'low_h': r2(np.percentile(h[side], 2)), 'top_h': r2(np.percentile(h[side], 98)), 'what': 'round thing some 1.3 m wide outside the south corner of the walkway rail: dish or siren [inf]', 'points': int(side.sum())}, 'ladder': {'x': w(lad)[0], 'z': w(lad)[1], 'from_h': 16.0, 'to_h': 21.4, 'what': 'caged ladder from the walkway to the roof', 'points': int(lad.sum())}, 'base': base,
            'osm_height_check': 'OSM height=15.85 is the walkway deck, not the top'}


# ---------------------------------------------------------------- rails that carry sliding doors past the corners of a hangar
def rails():
    B = json.load(open(os.path.join(WORK, 'buildings_raw.json'))); out = []
    for b in B:
        if not b.get('parts') or 'hangar' not in b['kind']: continue
        p0 = b['parts'][0]; r = np.array(p0['ring'])
        for k in range(len(r)):
            a, c = r[k], r[(k + 1) % len(r)]; L = float(np.hypot(*(c - a)))
            if L < 12: continue
            u = (c - a) / L; n = np.array([-u[1], u[0]]); cen = np.array(Polygon(r).centroid.coords[0]); o = 1 if (cen - a) @ n < 0 else -1; ends = []
            for e, s0 in ((0, a), (1, c)):
                d = -u if e == 0 else u; P = load_points(s0[0] - 11, s0[1] - 11, s0[0] + 11, s0[1] + 11); h = HAG(P); s = (P['x'] - s0[0]) * d[0] + (P['z'] - s0[1]) * d[1]; t = ((P['x'] - s0[0]) * n[0] + (P['z'] - s0[1]) * n[1]) * o; m = (s > 0.35) & (s < 10) & (t > -0.8) & (t < 1.1) & (h > 2.2) & (h < 7.5); run = 0.0
                for q in np.arange(0.35, 10, 0.4):
                    if ((s[m] >= q) & (s[m] < q + 0.4)).sum() >= 2: run = q + 0.4
                    else: break
                if run >= 1.1:
                    z = h[m][s[m] < run]; sp = (t > 1.3) & (t < 3.2) & (s > 0.35) & (s < run) & (h > 1.0); sp2 = (t < -1.0) & (t > -3) & (s > 0.35) & (s < run) & (h > 1.0)
                    if sp.sum() + sp2.sum() < 1.2 * m.sum(): ends.append({'end': e, 'length': r2(run), 'h': [r2(np.percentile(z, 5)), r2(np.percentile(z, 95))], 'points': int(len(z))})
            if ends:
                nn = n * o; out.append({'building': b['id'], 'name': b.get('name'), 'edge': k, 'facade_mid': [r2(v) for v in (a + c) / 2], 'facade_len': r2(L), 'faces_hdg': round(math.degrees(math.atan2(nn[0], -nn[1])) % 360), 'ends': ends})
    return out


def fences(P):
    f = json.load(open(os.path.join(HWD, 'refs', 'cache', 'osm', 'khwd_features.json')))['features']; out = []
    for w in f['fence']:
        if len(w.get('ll', [])) < 2: continue
        l = LineString([F.wgs84_to_world(*p) for p in w['ll']]); m = contains_xy(l.buffer(2.0), P[:, 0], P[:, 1]) & (P[:, 2] < 4); q = P[m]
        if len(q) < 50: out.append({'osm': w['osm']['id'], 'length_m': round(l.length), 'points': len(q)}); continue
        s = np.array([l.project(Point(a, b)) for a, b in q[:, :2]]); k = (s / 2).astype(int); tops = np.array([np.percentile(q[k == v, 2], 95) for v in np.unique(k) if (k == v).sum() >= 3]); out.append({'osm': w['osm']['id'], 'length_m': round(l.length), 'seen_share': r2(len(tops) / max(1, l.length / 2)), 'top_h_median': r2(np.median(tops)), 'top_h_p10_p90': [r2(v) for v in np.percentile(tops, [10, 90])], 'offset_to_osm_median': r2(np.median([l.distance(Point(a, b)) for a, b in q[::max(1, len(q) // 400), :2]]))})
    return out


def main():
    f = json.load(open(os.path.join(HWD, 'refs', 'cache', 'osm', 'khwd_features.json')))['features']; AP = Polygon([F.wgs84_to_world(*p) for p in f['aerodrome'][0]['ll']]).buffer(25); B = json.load(open(os.path.join(WORK, 'buildings_raw.json'))); BU = unary_union([Polygon(p['ring']).buffer(0.9) for b in B if b.get('parts') for p in b['parts']])
    P = raised(AP, BU); I = infield(P)
    for x, z in DRS_NAIP: al, ac = (float(v) for v in F.rwy_along_across('10R', x, z)); I.append({'x': x, 'z': z, 'top_h': 1.43, 'length': 1.26, 'width': 0.35, 'axis_hdg': 30.0, 'points': 0, 'along_10R': round(al, 1), 'across_10R': round(ac, 1), 'kind': 'distance_remaining_sign', 'kind_src': 'inf', 'why': 'dark spot on a pale pad on NAIP 2024 at the place the rule gives; size taken from the seven signs the laser saw', 'number_by_rule': round((al if ac > 0 else F.rwy_axis('10R')['length'] - al) / 304.8)})
    seen_2024(I); drop = [o for o in I if (o['kind'] == 'guidance_sign' and o['to_runway_edge'] > 115 and not (o['nearest_taxiway'] == 'A' and o['to_taxiway_line'] < 20)) or (o['kind'] == 'guidance_sign' and o['across_10R'] > 160)]; I = [o for o in I if o not in drop]; print('dropped, too far from the taxiways:', [(o['x'], o['z'], o['to_runway_edge']) for o in drop]); print('not seen on NAIP 2024:', [(o['kind'], o['x'], o['z'], o['naip_2024']) for o in I if not o['seen_on_naip_2024']]); print('distance signs', sorted((o['number_by_rule'], o['along_10R'], o['across_10R'], o['points']) for o in I if o['kind'] == 'distance_remaining_sign'))
    R = {'segmented_circle': circle(), 'infield': I, 'named': named(P), 'terminal': terminal_bits(), 'fuel_places': pads(P), 'tower': tower(), 'door_rails': rails(), 'fences': fences(P)}
    dump(os.path.join(WORK, 'objects_raw.json'), R)
    import collections
    print(collections.Counter(o['kind'] for o in I)); [print({k: v for k, v in o.items() if k not in ('why', 'kind_src')}) for o in I if o['kind'] not in ('guidance_sign', 'runway_exit_sign')]; print(json.dumps(R['tower'], indent=0)[:6000]); print(json.dumps(R['door_rails'])[:5000]); print(R['fences']); print(json.dumps(R['named'][:5])[:3000]); print(json.dumps(R['fuel_places'])[:3500])


if __name__ == '__main__': main()
