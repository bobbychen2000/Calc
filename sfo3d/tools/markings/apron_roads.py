#!/usr/bin/env python3
"""The vehicle service roads round Boarding Areas A and G (on along the ramp to F, E and D, and round the remote stands south-west of A) -> data/sfo_aproads.json / .js
(strips: tools/markings/build_surface.py draws them as asphalt of its own; lines: js/live/markings.js paints them).

data/sfo_landside.json has these roads as OpenStreetMap ways with a width measured stretch by stretch (3.75 to 17 m, in turn), which gave wavy
bands. On USDA NAIP 2024 (public domain, 0.6 m, laid on the runway grid) they are strips of even width between painted lines: white on the side of
the stands, the yellow boundary line of the movement area on the side of the taxiways, white dashes in the middle, white zipper lines where they
cross a taxilane. The centre lines below are read by eye (to 1-2 m); then either edge is moved to its painted line: colour across the road, median over 12 m
along it, highest ridge (white: in blue, yellow: in red less blue) within 1.6 m, three rounds, each from the smoothed middle of the last; stretches hidden by aircraft or
vehicles are bridged, and the edge is smoothed over some 20 m. Inner corners at junctions are rounded with the radius seen in the picture (9 m).
Sizes of the lines: FAA AC 150/5340-1M, 5.2.5 (vehicle roadway: 6 in edge lines, dashes 15 ft with 25 ft gaps, as in the picture: period 12.2 m, dashes 5 m) and 5.4.5
(non-movement area boundary: a solid and a dashed 6 in line).

  python3 tools/markings/apron_roads.py [--overlay DIR]

Needs refs/cache/naip/naip_2024_sfo_utm10n.tif (tools/imagery/naip_fetch.py), shapely, scipy."""
import json, os, sys
import cv2, numpy as np
from scipy.ndimage import median_filter, gaussian_filter1d
from shapely.geometry import LineString, Polygon, Point
from shapely.ops import unary_union
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from apron_slabs import grid
from hold_signs import ROOT, patch

# centre line in s, t; what is painted on the left and on the right (w white, y yellow, z zipper, - nothing: a fence; a list where it changes: up to which point)
ROADS = {
    'from D round E, F and G to A': dict(w=7.0, left='w', right=[('w', (-274, -770)), ('y', (-1346.4, -566)), ('w', None)], c=[(-447, -756.3), (-432, -756.8), (-421, -761.5), (-412, -768), (-403, -771.3), (-390, -771.8), (-316, -771.6), (-285, -771.2), (-274, -770), (-266.3, -766.3), (-262.7, -759.5), (-262.1, -751), (-262.1, -490), (-262.6, -430),
        (-262.7, -402.4), (-263.7, -383.2), (-266.8, -364), (-272.8, -344.8), (-281.2, -325.6), (-293.2, -307.6), (-307.6, -290.8), (-322, -276.4), (-338.8, -263.2), (-355.6, -252.4), (-372.4, -244.5), (-394, -237.3), (-418, -233.3), (-470, -232.3), (-560, -233.3), (-860, -233.4), (-1209, -233.2), (-1228, -235.5), (-1240, -240),
        (-1251.2, -246), (-1261, -253), (-1277.6, -266.2), (-1288.6, -279), (-1296.3, -287.8), (-1320.5, -310.2), (-1331.5, -321.2), (-1341.8, -334.4), (-1347.6, -343.2), (-1349.3, -352), (-1349.3, -453.2), (-1348.7, -470.8), (-1346.9, -501.6), (-1346.4, -530), (-1346.4, -566), (-1346.5, -650.2)]),
    'round A': dict(w=7.8, left='w', right='w', c=[(-1021.3, -650.2), (-1424, -650.2), (-1432, -651.2), (-1438.6, -654.9), (-1454, -671.4), (-1467.2, -686.8), (-1480.4, -700), (-1491.4, -713.2), (-1500.2, -726.4), (-1506.4, -741.8), (-1508.6, -757.2), (-1507.9, -772.6), (-1504.6, -790.2),
        (-1498, -805.6), (-1488.1, -819.9), (-1476, -834.2), (-1462.8, -847.4), (-1454, -852.4), (-1444, -853.8), (-1185, -854), (-1160, -856), (-1105, -857.5)]),
    'south of G': dict(w=7.5, left='w', right='w', c=[(-1348.4, -481.2), (-1016.5, -481.2)]),
    'from G to A, middle': dict(w=7.6, left='w', right='w', c=[(-1141.3, -481.2), (-1141.5, -515), (-1147, -560), (-1153.5, -604), (-1155.8, -650.2)]),
    'from G to A, east': dict(w=7.8, left='w', right='w', c=[(-1016.5, -481.2), (-1016.7, -520), (-1019.5, -560), (-1021, -600), (-1021.3, -650.2)]),
    'across the taxilane at G': dict(w=7.5, left='z', right='z', c=[(-1317, -305), (-1333.1, -283.3), (-1354, -255.5), (-1367.2, -238.3), (-1381.8, -221.8), (-1397.8, -206.6), (-1408, -198.6), (-1420, -191.9), (-1431, -186), (-1445, -178.8), (-1458, -175), (-1468.5, -174.1)]),
    'across the taxilane at A': dict(w=7.6, left='z', right='z', c=[(-1461, -679), (-1466.5, -665), (-1475.2, -654.1), (-1482.2, -647), (-1508, -621.8), (-1520, -609.8)]),
    'between G and F': dict(w=7.6, left='w', right='w', c=[(-923.3, -233.4), (-923.3, -345), (-919, -358), (-908, -367), (-890, -370.6), (-810, -370.7)]),
    'west of F': dict(w=7.8, left='w', right='w', c=[(-810, -370.7), (-810.3, -233.4)]),
    'across the taxilane south of A': dict(w=8.6, left='z', right='z', c=[(-1451.4, -854), (-1452.6, -862), (-1454.6, -870), (-1460.7, -897), (-1466, -920), (-1469.6, -936), (-1472.8, -953)]),
    'north of the remote stands and along the fence': dict(w=6.0, left=[('w', (-1493, -936)), ('z', (-1472, -957)), ('w', (-1447, -992.5)), ('-', None)], right=[('w', (-1481, -947.3)), ('-', None)], c=[(-1636.8, -888), (-1637.5, -880), (-1637, -873.5), (-1633.5, -866.5), (-1626, -859), (-1618, -851.9), (-1612.5, -849.2), (-1607, -848.4), (-1601.8, -849.5), (-1596.5, -853), (-1590.5, -858.3), (-1573, -875.5), (-1541, -908.4), (-1532, -917.4), (-1524, -923),
        (-1511, -928.8), (-1498.5, -933.7), (-1492.5, -936.6), (-1485.5, -942.7), (-1478.5, -949.8), (-1471.5, -957), (-1462.5, -969.5), (-1453.7, -983.5), (-1447, -992), (-1438.5, -1000.5), (-1428, -1010.5), (-1419.5, -1017.6), (-1410, -1020.8), (-1400, -1021.3), (-1262, -1021.3)]),
    'south of the remote stands': dict(w=6.4, left='-', right='w', c=[(-1471, -959), (-1480, -967.7), (-1494, -981.7), (-1506, -993.2), (-1513, -996.8), (-1521.5, -996.6), (-1529, -992), (-1537, -984), (-1545, -978.2), (-1553, -975.1), (-1568, -970.7), (-1576, -967), (-1582, -961.7), (-1594, -949.4), (-1609, -934.3), (-1618, -925.2), (-1628.5, -914), (-1633, -906.7), (-1635.5, -897), (-1636.8, -888), (-1637.5, -880), (-1637, -873.5)]),
}
LANDSIDE = [229, 252, 253, 254, 1112, 1150, 1151, 1152]          # roads of data/sfo_landside.json (index) that these are: 'from G to A, middle' and those round the remote stands
PLAIN = [255, 256, 257, 1027, 1279]          # others there that cross the open asphalt of the yard: asphalt like the rest, no strips of the picture in it
PADS = [(-1560, -920)]                      # stands inside a ring of road, laid with the same asphalt as the road (NAIP grey 181, roads 178, asphalt around 204 to 209): part of the strip
FENCE_CORNERS = [(-1470.5, -970, 5)]          # s, t, radius: corners at junctions along a fence, nothing painted
CORNERS = [          # s, t: corners at the junction east of the remote stands that are painted wider than a fillet; the outer points lie on the painted line, the others inside the road
    [(-1493, -934.0), (-1490, -934.7), (-1485.5, -935), (-1481, -933.8), (-1477, -931.5), (-1474.5, -929.5), (-1473, -927), (-1472, -924.5), (-1467, -935), (-1478, -944), (-1491, -938)],
    [(-1485.2, -947.2), (-1483.5, -949.0), (-1482, -953), (-1481.2, -957), (-1481.1, -960), (-1481.6, -962.8), (-1483.5, -965.5), (-1486, -968), (-1484, -973), (-1474, -963), (-1474, -957), (-1482, -946)]]
ZIPPER_CORNERS = [(-1478, -930, 13), (-1446, -861, 8), (-1460.5, -858, 6)]          # s, t, radius: corners at junctions with zipper lines, elsewhere they are white
FILLET, STEP = 9.0, 2.0


def spline(P, step):
    """through the points: centripetal Catmull-Rom, straight where they lie in a line"""
    P = np.array(P, float); Q = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]]); out = [P[0]]
    for i in range(1, len(Q) - 2):
        p = Q[i - 1:i + 3]; t = np.r_[0, np.cumsum(np.sqrt(np.hypot(*np.diff(p, axis=0).T)))]; n = max(1, int(round(np.hypot(*(p[2] - p[1])) / step)))
        for u in np.linspace(t[1], t[2], n + 1)[1:]:
            A = [((t[k + 1] - u) * p[k] + (u - t[k]) * p[k + 1]) / (t[k + 1] - t[k]) for k in range(3)]; B = [((t[k + 2] - u) * A[k] + (u - t[k]) * A[k + 1]) / (t[k + 2] - t[k]) for k in range(2)]; out.append(((t[2] - u) * B[0] + (u - t[1]) * B[1]) / (t[2] - t[1]))
    q = np.array(out); s = np.r_[0, np.cumsum(np.hypot(*np.diff(q, axis=0).T))]; u = np.linspace(0, s[-1], int(round(s[-1] / step)) + 1); return np.stack([np.interp(u, s, q[:, 0]), np.interp(u, s, q[:, 1])], 1)


def normals(q): t = np.gradient(q, axis=0); t /= np.hypot(*t.T)[:, None]; return t, np.stack([-t[:, 1], t[:, 0]], 1)          # left of travel (s right, t up)


def smooth(p, sd): return gaussian_filter1d(p, sd / STEP, axis=0, mode='nearest') if len(p) > 4 else p
def even(p, step): s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]; u = np.linspace(0, s[-1], int(round(s[-1] / step)) + 1); return np.stack([np.interp(u, s, p[:, 0]), np.interp(u, s, p[:, 1])], 1)


def painted(R, side, q):
    """kind of line at every station of q"""
    if isinstance(R[side], str): return np.full(len(q), R[side])
    k = np.empty(len(q), '<U1'); a = 0
    for v, p in R[side]: b = len(q) if p is None else int(np.hypot(*(q - p).T).argmin()); k[a:b] = v; a = b
    return k


def edges(R, w):
    """left and right edge, moved to the painted lines; -> centre line, edges, share of the length where a line was seen, move of the edges from the lines read by eye"""
    q = q0 = spline(R['c'], STEP)
    for reach in (1.6, 1.0, 0.7):          # (each time from the smoothed middle of the two edges found before)
        t, n = normals(q); px = 0.2; half = 8.0; C = np.stack([patch(w(*p), w(*a), half, px / 2 + .3, .3, px)[0] for p, a in zip(q, t)]).astype(np.float32)          # (stations, across, bgr): right of travel is +
        o = -half + (np.arange(C.shape[1]) + .5) * px; k = int(12 / STEP) | 1; pad = np.pad(C, ((k // 2, k // 2), (0, 0), (0, 0)), mode='edge'); C = np.median(np.stack([pad[i:i + len(q)] for i in range(k)]), 0); out = {}; seen = {}
        for side, sg in (('left', -1), ('right', 1)):
            kind = painted(R, side, q)[:, None]; f = np.where(kind != 'y', C[..., 0], C[..., 2] - C[..., 0]); f = cv2.GaussianBlur(f, (0, 0), sigmaX=.25 / px, sigmaY=.01); at = lambda x: np.stack([np.interp(x, o, r) for r in f]); X = sg * R['w'] / 2 + np.arange(-reach, reach + .01, .1); rid = at(X) - np.where(kind != 'z', np.maximum(at(X - .9), at(X + .9)), (at(X - 1.1) + at(X + 1.1)) / 2)
            j = rid.argmax(1); v = rid.max(1); d = np.where((v > 3.0) & (j > 0) & (j < len(X) - 1) & (kind[:, 0] != '-'), X[j] - sg * R['w'] / 2, np.nan); i = np.arange(len(d)); m = np.isfinite(d); base = np.interp(i, i[m], d[m]) if m.sum() > 3 else np.zeros(len(d))
            base = smooth(median_filter(base, size=min(len(base) | 1, 15), mode='nearest'), 8.0); out[side] = q - n * (sg * R['w'] / 2 + base)[:, None]; seen[side] = m.sum() / max(1, (kind != '-').sum())
        c = even(smooth((out['left'] + out['right']) / 2, 3.5), STEP); q = c if reach > .7 else q
    T = LineString(q0); return q, {k: even(smooth(v, 3.0), STEP) for k, v in out.items()}, seen, np.median([abs(T.distance(Point(p)) - R['w'] / 2) for v in out.values() for p in v])


def simple(p, tol=0.03): return [[round(float(v), 2) for v in a] for a in LineString(p).simplify(tol).coords]


def main():
    V, U = grid(); w = lambda s, t: np.array([s * V[0] + t * U[0], -(s * V[1] + t * U[1])]); W = lambda p: [[round(float(v), 2) for v in w(*a)] for a in p]; E = {}
    for name, R in ROADS.items():
        q, e, seen, mv = edges(R, w); E[name] = dict(R=R, q=q, e=e, poly=Polygon(np.vstack([e['left'], e['right'][::-1]])).buffer(0)); L, T = LineString(e['left']), LineString(e['right']); wd = np.array([L.distance(Point(p)) for p in e['right']])
        print('%-34s %4.0f m, width %.1f m (%.1f to %.1f), line seen left %3.0f %% right %3.0f %%, median move %.2f m' % (name, STEP * (len(q) - 1), np.median(wd), *np.percentile(wd, (2, 98)), 100 * seen['left'], 100 * seen['right'], mv))
    U0 = unary_union([r['poly'].buffer(.02, join_style=2) for r in E.values()] + [Polygon(c).buffer(0) for c in CORNERS]); net = U0.buffer(FILLET, quad_segs=24).buffer(-FILLET, quad_segs=24); lines = []; whole = unary_union([net] + [Polygon(h) for g in getattr(net, 'geoms', [net]) for h in g.interiors if any(Polygon(h).contains(Point(p)) for p in PADS)]); strips = list(getattr(whole, 'geoms', [whole]))
    # painted edges: the outline of the whole, with the kind of line of the nearest edge measured (corners at junctions: white); nothing across an open end
    ends = unary_union([LineString([r['e']['left'][k], r['e']['right'][k]]).buffer(.6) for n, r in E.items() for k in (0, -1) if not any(o['poly'].buffer(-1).contains(Point(r['q'][k])) for m, o in E.items() if m != n)]); inside = lambda n: unary_union([r['poly'].buffer(.5) for m, r in E.items() if m != n]); left = net.boundary.difference(ends)
    runs = lambda e, k, v: [LineString(e[i]) for i in np.split(np.arange(len(e)), np.flatnonzero(np.diff((k == v).astype(int))) + 1) if len(i) > 1 and k[i[0]] == v]
    kinds = {v: unary_union([l for r in E.values() for s in ('left', 'right') for l in runs(r['e'][s], painted(r['R'], s, r['e'][s]), v)]).buffer(.35) for v in 'yz-'}; kinds['z'] = unary_union([kinds['z']] + [Point(a, b).buffer(c) for a, b, c in ZIPPER_CORNERS]); left = left.difference(unary_union([kinds['-'].difference(unary_union([Polygon(c).buffer(.5) for c in CORNERS]))] + [Point(a, b).buffer(c) for a, b, c in FENCE_CORNERS]).difference(kinds['z']))
    for k in 'yz':
        g = left.intersection(kinds[k]); left = left.difference(kinds[k]); lines += [('edge' if k == 'w' else {'y': 'boundary', 'z': 'zipper'}[k], l) for l in parts(g) if l.length > 4]
    lines += [('edge', l) for l in parts(left) if l.length > 1.5]
    # zipper lines go on across the taxilane, where no strip is drawn; middle dashes stop at junctions
    for n, r in E.items():
        g = LineString(r['q']).difference(unary_union([m['poly'].buffer(FILLET / 2) for k, m in E.items() if k != n])); lines += [('centre', l) for l in parts(g) if l.length > 12]
    LS = json.load(open(os.path.join(ROOT, 'data', 'sfo_landside.json')))['airside_paths']; st = lambda p: np.stack([np.array(p)[:, 0] * V[0] - np.array(p)[:, 1] * V[1], np.array(p)[:, 0] * U[0] - np.array(p)[:, 1] * U[1]], 1); near = net.buffer(8.0)
    paths = [i for i, r in enumerate(LS) if r.get('drawn') and r.get('w') and (l := LineString(st(r['pts']))).intersection(near).length > 0.5 * l.length]
    out = dict(frame='world x east, z south, metres (js/geo.js)', built_by='tools/markings/apron_roads.py', note="vehicle service roads on the ramp. strips: outlines (holes as further rings); lines: 'edge' and 'centre' white, 'boundary' yellow (movement area on its left), 'zipper' white; paths, roads: which airside_paths and roads of sfo_landside (index) are not drawn as imaged any more", src='obs',
        sources='USDA NAIP 2024 (public domain); sizes of the lines: FAA AC 150/5340-1M', paths=paths, roads=LANDSIDE + PLAIN, strips=[[W(simple(r.coords)) for r in [p.exterior, *p.interiors]] for p in strips], lines=[dict(kind=k, pts=W(simple(orient(k, l, E)))) for k, l in lines])
    s = json.dumps(out, separators=(',', ':')); open(os.path.join(ROOT, 'data', 'sfo_aproads.json'), 'w').write(s + '\n'); open(os.path.join(ROOT, 'data', 'sfo_aproads.js'), 'w').write('// Generated by tools/markings/apron_roads.py - do not edit.\nexport const SFO_APROADS = ' + s + ';\n')
    print('data/sfo_aproads: %d strips, %.1f km of lines (%s), %d kB' % (len(strips), sum(l.length for _, l in lines) / 1000, ', '.join('%d %s' % (sum(k == v for k, _ in lines), v) for v in ('edge', 'boundary', 'zipper', 'centre')), len(s) // 1024))
    if '--overlay' in sys.argv: overlay(sys.argv[sys.argv.index('--overlay') + 1], w, net, lines)


def parts(g):
    from shapely.ops import linemerge
    if g.is_empty: return []
    if g.geom_type != 'LineString': g = linemerge([l for l in getattr(g, 'geoms', [g]) if l.geom_type == 'LineString'])
    return [g] if g.geom_type == 'LineString' else list(g.geoms)


def orient(kind, l, E):
    """boundary lines run so that the taxiways lie on their left"""
    p = np.array(l.coords)
    if kind == 'boundary': m = len(p) // 2; m = max(1, m); d = p[m] - p[m - 1]; c = (p[m] + p[m - 1]) / 2 + 3 * np.array([-d[1], d[0]]) / np.hypot(*d); p = p[::-1] if any(r['poly'].contains(Point(c)) for r in E.values()) else p
    return p


def overlay(d, w, net, lines):
    col = dict(edge=(255, 0, 255), boundary=(0, 0, 255), zipper=(255, 160, 0), centre=(0, 200, 0))
    for k, (s0, t0, a, b) in enumerate([(-1530, -880, 440, 240), (-1400, -660, 400, 240), (-1400, -430, 420, 220), (-1000, -400, 420, 190), (-600, -500, 360, 290), (-330, -790, 100, 310), (-1500, -330, 200, 180), (-1660, -1040, 230, 200), (-1470, -1040, 230, 200)]):
        px = .25; im = patch(w(s0 + a / 2, t0 + b / 2), w(0, 1), a / 2, b / 2, b / 2, px).astype(np.float32); im = np.clip((im - 200) * 2.5 + 128, 0, 255).astype(np.uint8)
        for kind, l in lines: cv2.polylines(im, [np.round(np.stack([(np.array(l.coords)[:, 0] - s0) / px, (t0 + b - np.array(l.coords)[:, 1]) / px], -1) * 8).astype(np.int32)], False, col[kind], 1, cv2.LINE_AA, 3)
        cv2.imwrite(os.path.join(d, 'roads_%d.png' % k), im)


if __name__ == '__main__': main()
