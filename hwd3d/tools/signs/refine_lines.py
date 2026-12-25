#!/usr/bin/env python3
"""Lays the traced lines of report D once more on the laser picture, smoothly.

    python3 -I -B tools/signs/refine_lines.py <lidar_intensity_020m.png> <out.json>

Report D followed each line point by point; where paint is worn or another line crosses, its points jump by up to 1 m, which shows as a wave from eye height.
Here every line is walked in steps of 0.5 m; across it, from -1.3 to +1.3 m, the likeness with its own profile (single, double, blocks) is taken from the laser
picture, averaged along 3 m, and the best smooth path through these values is found (dynamic programming, price for a change of the offset). Where nothing is
seen the path runs straight on. Points that several lines shared stay shared.
Input lines: report D itself (out/phase4/paint_parking.json), not data/signs/facts.json, which holds the result. The picture is the 0.2 m brightness grid of the USGS survey (report D, section 0; not in the
repository, 17 MB). Output: {id: [[x, z], ...]} on the FAA survey, _dash = the rhythm of the lines of long dashes, and how far each line moved.
"""
import json, math, os, sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter1d, map_coordinates
from shapely.geometry import LineString, Point

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))); Image.MAX_IMAGE_PIXELS = None
STEP, OFF, DO = 0.5, 1.3, 0.05
# the road along the west hangars: report D took its right row for the left one, and the edge of the paving for the right one; both rows as seen on the laser picture and on NAIP 2024, field axes (s, t)
AX = math.radians(29.857); XZ = lambda s, t: [s * math.cos(AX) - t * math.sin(AX), s * math.sin(AX) + t * math.cos(AX)]
ROADS_ANEW = {i: [XZ(a, t), XZ(b, t)] for i, a, b, t in (('RD01', -567.6, -511.9, -201.0), ('RD19', -567.6, -511.9, -194.25), ('RD02', -457.6, -437.4, -201.0), ('RD20', -457.6, -437.4, -194.25), ('RD18', -385.7, -342.3, -202.2), ('RD21', -385.7, -342.3, -194.4),
                                                        ('RD04', -98.4, 38.4, -201.1), ('RD04b', 78.4, 154.1, -201.3), ('RD03', -300.0, -138.2, -201.1), ('RD06', -298.8, -138.2, -194.3), ('RD07', -98.4, 38.4, -194.3), ('RD08', 78.4, 154.1, -194.4), ('RD05', 194.9, 357.6, -201.1), ('RD09', 194.9, 357.6, -194.3))}
ROADS_ANEW.update({'RD12': [XZ(*p) for p in ((-488.1, -384.8), (-454.5, -366.1), (-420, -346.6), (-415, -343.8), (-411.5, -342), (-407.5, -339.4), (-403.8, -335), (-401.0, -330), (-400.1, -323.3))], 'RD12b': [XZ(-400.0, -221.5), XZ(-400.0, -212.0)],
              'RD13': [XZ(*p) for p in ((-483.7, -378.5), (-450, -359.7), (-420, -343.3), (-413.9, -340), (-409.4, -336.9), (-405.6, -330), (-404.2, -323.8), (-403.4, -312), (-403.3, -260), (-403.3, -212))],
              'RD16': [XZ(*p) for p in ((534, -127.6), (546, -126.4), (558, -125.4), (566, -124.7), (574, -124.3), (740, -124.4))], 'RD17': [XZ(*p) for p in ((534, -124.25), (546, -123), (558, -122), (564, -121.4), (572, -120.9), (740, -121.1))],
              'RD11': [XZ(*p) for p in ((-498.0, -391.5), (-442.8, -487.0), (-400.2, -560.4))], 'RD26': [XZ(*p) for p in ((-494.7, -390.3), (-438.8, -487.0), (-396.7, -560.4))]})
# the lines of long dashes, laid by hand along the axis of their taxiway where report D had slipped onto the neighbour line
DASHED_ANEW = {'EL164': [XZ(*p) for p in ((-574.2, -201.2), (-573.7, -198), (-571.5, -192.5), (-567, -188.6), (-561, -187.1), (-555, -187.0), (-410.8, -187.0))],
                'EL165': [XZ(-346.9, 181.75), XZ(-308.9, 181.75)], 'EL166': [XZ(-222.3, 181.85), XZ(-138.8, 181.85)], 'EL167': [XZ(238.3, 151.35), XZ(417.2, 151.35)], 'EL168': [XZ(700.4, -42.6), XZ(743, -42.6)],
                'EL163': [XZ(*p) for p in ((-705.8, -157.9), (-702.7, -161.1), (-697.9, -166.3), (-694.6, -170), (-689.2, -175.8), (-686.3, -178.8), (-680.4, -182.7), (-676.3, -184.8), (-670, -186.2), (-660, -186.85), (-617, -186.85), (-606, -187.6), (-600.5, -190.6), (-597.3, -196), (-596.8, -201.1))]}
# edge lines that report D has not, seen on the laser picture (rough course; the walk along the picture lays them)
EDGES_ADDED = {'EL_k': [XZ(*p) for p in ((966.6, 22.6), (965.6, 24.8), (963.8, 27.2), (961, 29.1), (957.6, 30.3))], 'EL_l': [XZ(921.2, -42.7), XZ(939, -42.7)],
               'EL_a': [XZ(*p) for p in ((-810, 82.1), (-807.6, 79.7), (-805, 77.9), (-802.1, 76.9), (-797.9, 76.4), (-789.6, 76.3))], 'EL_b': [XZ(*p) for p in ((-634, -88), (-619, -88))],
               'EL_c': [XZ(*p) for p in ((-306.3, -207), (-306.2, -204), (-305.8, -200), (-305, -196.5), (-303.8, -193.5))], 'EL_e': [XZ(*p) for p in ((361.5, -187.1), (363.5, -187.5), (365.5, -189.5), (366.6, -192), (366.7, -195), (366, -197.5), (364.4, -200.2))],
               'EL_f': [XZ(*p) for p in ((-95, 182.2), (-84, 182), (-77, 181.8), (-72, 181.3), (-67, 180), (-63, 178.3), (-59.5, 176), (-56.5, 173.3), (-54.5, 170.8), (-53, 168), (-52, 165))], 'EL_j': [XZ(*p) for p in ((185.8, -314.5), (185.8, -262))]}
EDGES_CUT = {'EL016': (-1e9, -347.5), 'EL002': (939.0, 1e9)}                        # kept only between these s: beyond them the report followed the border of the paving
# read by eye on the laser picture (+-0.15 m) where the walk loses the line
EDGES_FIXED = {'EL_m': ((748.5, 137.5), (753, 138.6), (758, 139.1), (766.1, 139.3)), 'EL_n': ((623.4, -99.2), (624.8, -98.9), (626, -98), (626.6, -96.6), (626.8, -94), (626.8, -80.5), (627.1, -78.6), (627.9, -76.9), (629.5, -75.3)),
               'EL_o': ((209.9, 106.8), (209.2, 110), (208.9, 113), (208.9, 116), (209.3, 119), (210.2, 121.8), (212.0, 125.2))}
EDGES_WRONG = ('EL012', 'EL032', 'EL068', 'EL131')             # no paint there: the border of the paving
NEAR = ('RD06', 'RD07', 'RD08', 'RD09', 'RD19', 'RD20', 'RD21')          # rows of blocks 0.8 m beside a taxiway edge line


def straighten(R, least=18.0):
    """Painters stretch a string: where a walked line (a point every 0.5 m) is straight for 18 m and more it becomes straight; a jump onto a neighbour line at a junction does not count (points
    more than 0.25 m off the common line are left out of the fit). Curves stay as walked."""
    n = len(R); k = int(least / STEP)
    if n < k: return R
    out = R.copy(); i = 0; runs = []
    def fit(i, j):
        P = R[i:j]; w = np.ones(len(P), bool)
        for tol in (1.2, .5, .25, .25):
            c = P[w].mean(0); u = np.linalg.svd(P[w] - c, full_matrices=False)[2][0]; d = (P - c) @ np.array([-u[1], u[0]]); w = np.abs(d) < tol
            if w.mean() < .6: return None
        return c, u, d, w
    while i + k <= n:
        f = fit(i, i + k)
        if f is None or f[3].mean() < .8 or not (f[3][:6].mean() > .5): i += 4; continue
        j = i + k; best = f
        while j < n:
            q = min(n, j + 8); g = fit(i, q)
            if g is None or g[3][-20:].mean() < .5: break
            j, best = q, g
        c, u, d, w = best; m = np.array([-u[1], u[0]]); e = len(w) - 1
        while e > 0 and not w[e]: e -= 1
        b = 0
        while not w[b]: b += 1
        out[i + b:i + e + 1] = R[i + b:i + e + 1] - d[b:e + 1, None] * m; runs.append((i + b, i + e, c, u)); i = i + e + 1
    for (a0, a1, c, u), (b0, b1, c2, u2) in zip(runs, runs[1:]):                               # the same string on both sides of a junction: straight through it
        m = np.array([-u[1], u[0]]); m2 = np.array([-u2[1], u2[0]])
        if b0 - a1 < 80 and abs(u @ u2) > .99996 and abs((out[b0] - c) @ m) < .3 and abs((out[a1] - c2) @ m2) < .3: q = np.linspace(0, 1, b0 - a1 + 1)[:, None]; out[a1:b0 + 1] = out[a1] * (1 - q) + out[b0] * q
    E0, E1 = out[0].copy(), out[-1].copy(); out = np.c_[gaussian_filter1d(out[:, 0], 2, mode='nearest'), gaussian_filter1d(out[:, 1], 2, mode='nearest')]; out[0], out[-1] = E0, E1; return out


def lines_of_report():
    d = json.load(open(ROOT + '/out/phase4/paint_parking.json')); g = lambda L, **q: [dict(t, id=t['id'].replace('osm:way/', 'w')) for t in L]
    return dict(d_taxi=g(d['taxi_lines']), d_lead=g(d['lead_lines']), d_edge=g(d['edge_lines']['lines']), d_boundary=g(d['non_movement_boundary']['lines']), d_roads=g(d['vehicle_roads']['lines']), d_apron=g(d['apron_lines']['lines']),
                d_heli_lanes=[dict(t, id='HL%02d' % i) for i, t in enumerate(d['helicopter_marks']['helicopter_ramp']['lines']) if t['colour'] == 'yellow'])


def phase(samp, pts):
    """Rhythm of a line of long dashes: [period, painted part, metres along the line where a dash begins, difference in brightness between dash and gap]. The black between the dashes is darker than the pavement."""
    L = LineString(pts); s = np.arange(0.05, L.length, 0.1); P = np.array([L.interpolate(q).coords[0] for q in s]); T = np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1)[:, None]; N = np.c_[-T[:, 1], T[:, 0]]
    v = np.maximum(samp(*(P + N * .15).T), samp(*(P - N * .15).T)); v = v - gaussian_filter1d(v, 60, mode='nearest'); best = None
    for per in np.arange(11.4, 12.81, 0.02):
        for on in (4.3, 4.6, 4.9):
            for a in np.arange(0, per, 0.1):
                m = (s - a) % per < on; c = float(v[m].mean() - v[~m].mean()) if m.any() and (~m).any() else -9
                if best is None or c > best[3]: best = [round(float(per), 2), on, round(float(a), 2), round(c, 1)]
    return best


def main():
    pic = np.asarray(Image.open(sys.argv[1]).convert('L')).astype(np.float32); f = lines_of_report()
    samp = lambda X, Z: map_coordinates(pic, [(np.asarray(Z) + 0.055 + 840) / .2 - .5, (np.asarray(X) - 0.205 + 900) / .2 - .5], order=1, mode='nearest')
    offs = np.arange(-OFF, OFF + 1e-6, DO)
    # rows sampled across the line for each profile: (offset, weight); the last number: brightness or distance from the background counts
    PROF = {'line': ([(-.55, -.5), (-.4, -.25), (0, 1), (.4, -.25), (.55, -.5), (-.05, .25), (.05, .25)], False), 'double': ([(-.65, -.5), (-.15, .5), (.15, .5), (.65, -.5)], False),
            'dash': ([(-.65, -.5), (-.15, .5), (.15, .5), (.65, -.5)], True), 'zipper': ([(-.75, -.5), (-.15, .5), (.15, .5), (.75, -.5)], False), 'wide': ([(-.6, -.5), (-.08, .5), (.08, .5), (.6, -.5)], False)}
    def field(Q, N, offs, prof):
        """How much the picture looks like the line, for every step along it and every offset across it"""
        O = offs[None, :]; g = lambda o: gaussian_filter1d(samp(Q[:, :1] + N[:, :1] * (O + o), Q[:, 1:] + N[:, 1:] * (O + o)), 3, axis=0, mode='nearest'); rows, absolute = PROF.get(prof, ([], False))
        if prof == 'edge':                                                                  # between asphalt and grass: the FIRST rise from the asphalt outward is the inner side of the paint; between two pavings: a ridge
            ridge = field(Q, N, offs, 'double'); far = np.array([[samp(Q[:, 0] + N[:, 0] * sg * o, Q[:, 1] + N[:, 1] * sg * o) for o in (1.6, 2.0, 2.4, 2.8)] for sg in (-1, 1)]); far = gaussian_filter1d(np.median(far, 1), 6, axis=1, mode='nearest'); d = far[1] - far[0]
            rise = lambda sg: np.minimum((g(-.1) + g(0) + g(.1)) / 3 - np.minimum(g(-sg * .45), g(-sg * .55)), 14) + 1.5 * np.clip(ridge, 0, 12) - 3 * sg * O
            return np.where(d[:, None] > 9, rise(1), np.where(d[:, None] < -9, rise(-1), ridge))
        mid = sum(w * g(o) for o, w in rows if w > 0) / sum(w for _, w in rows if w > 0); far = [abs(o) for o, w in rows if w < -.3][0]
        if prof in ('double', 'dash'): L, R = np.minimum.reduce([g(-o) for o in (.4, .5, .6)]), np.minimum.reduce([g(o) for o in (.4, .5, .6)])          # beside an edge line lies a strip of bare asphalt, 0.3 m and wider, then grass
        else: L, R = g(-far), g(far)
        up = mid - np.maximum(L, R); return np.maximum(up, np.minimum(L, R) - mid) if absolute else up                                                       # brighter than BOTH sides; a black gap is darker than both
    def refine(pts, prof, stiff, lim=OFF, seen=False):
        L = LineString(pts); n = max(3, int(round(L.length / STEP)) + 1); s = np.linspace(0, L.length, n); P = np.array([L.interpolate(q).coords[0] for q in s]); offs = np.arange(-max(lim, OFF), max(lim, OFF) + 1e-6, DO)
        if L.length < 2.5: return pts, 0.0
        Q = np.c_[gaussian_filter1d(P[:, 0], 3, mode='nearest'), gaussian_filter1d(P[:, 1], 3, mode='nearest')]; Q[0], Q[-1] = P[0], P[-1]                  # 1.5 m
        T = np.gradient(Q, axis=0); T /= np.linalg.norm(T, axis=1)[:, None]; N = np.c_[-T[:, 1], T[:, 0]]
        U = np.clip(field(Q, N, offs, prof), 0, 40) - 0.6 * offs[None, :] ** 2; U[:, np.abs(offs) > lim] = -1e3
        D = (offs[:, None] - offs[None, :]) ** 2 * stiff; C = U[0].copy(); B = np.zeros((n, len(offs)), np.int16)
        for i in range(1, n): M = C[None, :] - D; B[i] = M.argmax(1); C = M.max(1) + U[i]
        k = int(C.argmax()); o = np.zeros(n)
        for i in range(n - 1, -1, -1): o[i] = offs[k]; k = B[i, k]
        o = gaussian_filter1d(o, 3, mode='nearest'); R = Q + N * o[:, None]; R = np.c_[gaussian_filter1d(R[:, 0], 1.5, mode='nearest'), gaussian_filter1d(R[:, 1], 1.5, mode='nearest')]; R[0], R[-1] = Q[0] + N[0] * o[0], Q[-1] + N[-1] * o[-1]
        if seen: return R
        if prof in ('line', 'zipper', 'wide', 'dash'): R = straighten(R)
        d = [LineString(R).distance(LineString([p, p + 1e-6]).centroid) for p in P[::4]]; return [[round(float(a), 3), round(float(b), 3)] for a, b in LineString(R).simplify(0.015).coords], float(max(d))
    def chains(lines):
        """Edge lines whose ends face each other over less than 16 m are one line; the picture then says where paint lies in the gap"""
        L = {t['id']: [list(p) for p in t['pts']] for t in lines}; ang = lambda a, b: math.atan2(b[1] - a[1], b[0] - a[0]); dif = lambda a, b: abs((a - b + math.pi) % (2 * math.pi) - math.pi); parts = {i: [i] for i in L}
        while True:
            best = None; K = list(L)
            for i in K:
                for j in K:
                    if i >= j: continue
                    for fi in (0, 1):
                        for fj in (0, 1):
                            A, B = L[i][::-1] if fi else L[i], L[j][::-1] if fj else L[j]; d = math.dist(A[-1], B[0])
                            if d > 16: continue
                            u, v = ang(A[-3] if len(A) > 2 else A[0], A[-1]), ang(B[0], B[2] if len(B) > 2 else B[-1]); w = ang(A[-1], B[0]) if d > 1 else (u if dif(u, v) < 1 else 9)
                            if max(dif(u, w), dif(w, v)) < .75 and (best is None or d < best[0]): best = (d, i, j, A + B)
            if not best: return L, parts
            _, i, j, P = best; del L[j]; L[i] = P; parts[i] += parts.pop(j)
    out, moved = {}, {}; jobs = []
    for t in f['d_taxi']:
        if t['src'] == 'obs': jobs.append((t['id'], t['pts'], 'line', 900))
    for t in f['d_lead']: jobs.append((t['id'], t['pts'], 'line', 9000, .3)) if t['src'] == 'obs' else None          # they run 1.1 m beside the white centre line
    for t in f['d_edge']:
        if t['style'] != 'solid': jobs.append((t['id'], DASHED_ANEW.get(t['id'], t['pts']), 'double' if t['style'] == 'single dash' else 'dash', 20000 if len(DASHED_ANEW.get(t['id'], '123')) == 2 else 6000, .3 if t['id'] in DASHED_ANEW else .8))
    for t in f['d_boundary']:
        if t['id'] in ('NM01', 'NM11'): jobs.append((t['id'], t['pts'], 'double', 6000))
        elif t['id'] in ('NM07', 'NM08', 'NM09', 'NM10'): jobs.append((t['id'], t['pts'], 'line', 30000, .25))          # the row of blocks of the road lies 0.8 m beside it
    for t in ROADS_ANEW: jobs.append((t, ROADS_ANEW[t], 'zipper', 5000 if len(ROADS_ANEW[t]) > 2 else 40000, .8 if len(ROADS_ANEW[t]) > 2 else .3))
    for t in [t for t in f['d_roads'] if t['id'] not in ROADS_ANEW]: jobs.append((t['id'], t['pts'], 'zipper', 5000, .45 if t['id'] in NEAR else 1.0))
    for t in f['d_heli_lanes']: jobs.append((t['id'], t['pts'], 'wide', 900))
    for t in f['d_apron']: jobs.append((t['id'], t['pts'], 'line', 900)) if 'NE pad' not in t['kind'] and not t['kind'].startswith('pale') and t['id'] != 'AP074' else None
    for t in f['d_edge']:
        if t['id'] in EDGES_CUT: t['pts'] = [p for p in t['pts'] if EDGES_CUT[t['id']][0] < p[0] * math.cos(AX) + p[1] * math.sin(AX) < EDGES_CUT[t['id']][1]]
    solid, parts = chains([t for t in f['d_edge'] if t['style'] == 'solid' and t['id'] not in EDGES_WRONG] + [dict(id=i, pts=p) for i, p in EDGES_ADDED.items()]); edges = []; dropped = []; was = [t['pts'] for t in f['d_edge'] if t['style'] == 'solid' and t['id'] not in EDGES_WRONG]
    for i, p in solid.items():
        R = refine(p, 'edge', 500, 1.7, True); R = refine([list(q) for q in R], 'edge', 1200, .5, True); T = np.gradient(R, axis=0); T /= np.linalg.norm(T, axis=1)[:, None] + 1e-9; v = field(R, np.c_[-T[:, 1], T[:, 0]], np.array([-.1, 0, .1]), 'edge').max(1); old = np.array([min(LineString(q).distance(Point(*r)) for q in was) < 2 for r in R[::4]]).repeat(4)[:len(R)]
        ok = (v > 3) | (old & (v > 1)); runs = []; k = 0
        while k < len(ok):
            j = k
            while j < len(ok) and ok[j] == ok[k]: j += 1
            runs.append([bool(ok[k]), k, j]); k = j
        for r in runs:                                                       # a worn piece of less than 7 m between two seen ones is paint; seen specks of less than 2 m are not
            if not r[0] and (r[2] - r[1]) * STEP < 7: r[0] = True
        m = np.zeros(len(ok), bool)
        for r in runs: m[r[1]:r[2]] = r[0]
        E0, E1 = R[0].copy(), R[-1].copy(); R = np.c_[gaussian_filter1d(R[:, 0], 4, mode='nearest'), gaussian_filter1d(R[:, 1], 4, mode='nearest')]; R[0], R[-1] = E0, E1; R = straighten(R)                              # 2 m: a painter's curve has no kinks
        k = 0; n = 0
        while k < len(m):
            j = k
            while j < len(m) and m[j] == m[k]: j += 1
            if m[k] and (j - k) * STEP >= 3 and ok[k:j].mean() > .35: edges.append(dict(id=i if n == 0 else f'{i}_{n}', pts=[[round(float(a), 3), round(float(b), 3)] for a, b in LineString(R[k:j]).simplify(.015).coords])); n += 1
            k = j
        if not n: dropped.append((i, round(LineString(p).length, 1)))
    edges += [dict(id=i, pts=[[round(v, 3) for v in XZ(*q)] for q in p]) for i, p in EDGES_FIXED.items()]
    out['_edges'] = edges; print('edge lines:', len(solid), 'chains from', sum(len(v) for v in parts.values()), 'pieces ->', len(edges), 'lines,', round(sum(LineString(e['pts']).length for e in edges)), 'm; was', round(sum(LineString(t['pts']).length for t in f['d_edge'] if t['style'] == 'solid')), 'm; nothing seen:', dropped)
    for i, p, prof, st, *lim in jobs: out[i], moved[i] = refine(p, prof, st, *lim)
    # shared ends stay shared
    ends = {}
    for i, p, *_ in jobs:
        for k in (0, -1): ends.setdefault((round(p[k][0], 2), round(p[k][1], 2)), []).append((i, k))
    n = 0
    for v in ends.values():
        if len(v) < 2: continue
        m = np.mean([out[i][k] for i, k in v], 0); n += 1
        for i, k in v: out[i][k] = [round(float(m[0]), 3), round(float(m[1]), 3)]
    out['_dash'] = {t['id']: phase(samp, out[t['id']]) for t in f['d_edge'] if t['style'].startswith('dashed 4.5')}
    json.dump(out, open(sys.argv[2], 'w'), separators=(',', ':')); a = np.array(list(moved.values())); print(len(out) - 2, 'lines, shared ends', n, '; largest move of a line: median', round(float(np.median(a)), 2), 'm, 90 %', round(float(np.quantile(a, .9)), 2), 'm, most', round(float(a.max()), 2)); print('moved most:', sorted(moved.items(), key=lambda q: -q[1])[:12])


if __name__ == '__main__': main()
