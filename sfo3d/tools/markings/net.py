"""Taxiway centre lines: network of the mapped lines -> long through-lines and branches -> smooth curves on the paint (paint.py).

OSM draws a taxiway curve with a handful of points; the old build (tools/build_airfield_details.py) moved those chords onto the paint and drew
them, cut at every runway edge: corners of up to 37 degrees and 170 loose ends. Here the ways only say WHERE a line is and what it joins:
  1. ways are split where they share a node, and at each node the two pieces that go straight on are joined to one through-line
  2. every through-line is followed on NAIP 2024 (Paint.follow) and one smooth curve is fitted to the painted points of its whole length
  3. a branch is continued along the line it leaves for 25 m, fitted with it, and ends where the two are one line: a tangent merge as painted
  4. what NAIP shows no paint for is not drawn, except short gaps (patches, dirt, hold bars) and what was built after 2024
"""
import json, math, os, sys
import numpy as np
from scipy.spatial import cKDTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from paint import ROOT, arc, fit, resample, tangents, _len
sys.path.insert(0, os.path.join(ROOT, 'tools'))
import geo_frame as GF

PAIR_MAX = 38.0      # degrees: more than this is not "straight on"
MERGE_MAX = 60.0     # a branch that leaves at less than this merges with the line, otherwise it meets it
OSMD = os.path.join(ROOT, 'refs', 'cache', 'osm')
# the end of this way cuts across the striped shoulder; the paint runs straight on to the runway (tools/build_airfield_details.py PAINT_REROUTES)
REROUTE = {23718429: {'cut': (-452.0, -384.8), 'to': (-664.0, -381.9)}}

RW = []
for a_, b_ in (('10L', '28R'), ('10R', '28L'), ('1L', '19R'), ('1R', '19L')):
    pa, pb = (np.array(GF.ll_to_world(GF.RWY_ENDS[k]['lat'], GF.RWY_ENDS[k]['lon'])) for k in (a_, b_)); L_ = float(np.hypot(*(pb - pa))); RW.append((a_ + '/' + b_, pa, (pb - pa) / L_, L_))
HW = 30.48


def rwd(p, pad=0.0):
    """distance from the nearest runway centreline (1e9 beyond the runway's length)"""
    p = np.asarray(p, float); best = np.full(p.shape[:-1], 1e9)
    for _, a, d, L in RW:
        v = p - a; al = v[..., 0] * d[0] + v[..., 1] * d[1]; cr = np.abs(-v[..., 0] * d[1] + v[..., 1] * d[0]); best = np.minimum(best, np.where((al > -pad) & (al < L + pad), cr, 1e9))
    return best


def ways():
    O = json.load(open(os.path.join(OSMD, 'ksfo_osm_parsed.json'))); D = json.load(open(os.path.join(ROOT, 'data', 'sfo_details.json'))); up = D['osmBase']['updates']; out = []
    ex = {e['id']: e for e in json.load(open(os.path.join(OSMD, up['file'])))['elements'] if e['type'] == 'way'}
    for w in O['taxiways']:
        if w['id'] in up['retired'] or w['tags'].get('construction') == 'yes' or len(w['pts']) < 2: continue
        out.append((w['id'], w['tags'].get('ref'), [GF.wgs84_to_world(*p) for p in w['pts']], True))
    late = {m['osm_id'] for m in D['centerlineMeta'] if m.get('src') == 'osm_update'}
    ref = {m['osm_id']: m.get('ref') for m in D['centerlineMeta']}
    for i in up['added']: out.append((i, ref.get(i), [GF.wgs84_to_world(g['lat'], g['lon']) for g in ex[i]['geometry']], i not in late))
    for k, (i, r, p, n) in enumerate(out):
        if i in REROUTE:
            q = np.array(p); R = REROUTE[i]; j = int(np.hypot(*(q - R['cut']).T).argmin()); rev = np.hypot(*(q[0] - R['to'])) < np.hypot(*(q[-1] - R['to']))
            keep = q[j:][::-1] if rev else q[:j + 1]; far = q[:j + 1][::-1] if rev else q[j:]; on = np.where(rwd(far) < HW)[0]
            out[k] = (i, r, [tuple(v) for v in keep] + [R['to']], n)
            if len(on) and len(far) - on[0] >= 2: out.append((i, r, [tuple(v) for v in far[on[0]:]], n))
    return out


def network(W, snap=2.5):
    """-> node positions, pieces [(way index, points, node at start, node at end)]"""
    P = [np.array(w[2], float) for w in W]
    # an end that lies next to another line without sharing a node with it: the node is put into that line
    for i, p in enumerate(P):
        for e in (0, -1):
            q = p[e]; best = (snap, None)
            if any(j != i and np.hypot(*(o - q).T).min() < 0.05 for j, o in enumerate(P)): continue
            for j, o in enumerate(P):
                if j == i: continue
                d = np.diff(o, axis=0); L2 = np.maximum((d ** 2).sum(1), 1e-9); t = np.clip(((q - o[:-1]) * d).sum(1) / L2, 0, 1); dd = np.hypot(*(o[:-1] + d * t[:, None] - q).T); k = int(dd.argmin())
                if dd[k] < best[0]: best = (float(dd[k]), (j, k))
            if best[1]:
                j, k = best[1]; o = P[j]; kk = [m for m in (k, k + 1) if np.hypot(*(o[m] - q)) < 1.0]
                if kk: p[e] = o[kk[0]]
                else: P[j] = np.insert(o, k + 1, q, axis=0)
    key = lambda q: (round(q[0], 1), round(q[1], 1)); cnt = {}; allp = np.vstack(P); T = cKDTree(allp); lab = np.arange(len(allp))
    for a, b in T.query_pairs(0.12): lab[max(a, b)] = min(lab[a], lab[b])
    for k in range(len(lab)): lab[k] = lab[lab[k]]
    o = 0; idx = []
    for p in P: idx.append(lab[o:o + len(p)]); o += len(p)
    use = {}
    for l in idx:
        for k, v in enumerate(l): use[v] = use.get(v, 0) + (1 if k in (0, len(l) - 1) else 2)
    nodes = {v for v, n in use.items() if n >= 2 and not (n == 2 and all(v not in (l[0], l[-1]) for l in idx if v in l))} | {l[k] for l in idx for k in (0, -1)}
    segs = []
    for i, (p, l) in enumerate(zip(P, idx)):
        cut = [k for k in range(len(l)) if l[k] in nodes]
        for a, b in zip(cut, cut[1:]):
            if _len(p[a:b + 1]) > 0.3: segs.append((i, p[a:b + 1], int(l[a]), int(l[b])))
    return allp, segs


def heading(p, end, reach=14.0):
    """direction in which piece p leaves its start (end 0) or its end (end 1), over the first `reach` metres"""
    q = p if end == 0 else p[::-1]; s = arc(q); r = min(reach, s[-1]); v = np.array([np.interp(r, s, q[:, 0]), np.interp(r, s, q[:, 1])]) - q[0]; return v / max(1e-9, np.hypot(*v))


def chains(W, segs):
    at = {}
    for k, (_, p, a, b) in enumerate(segs): at.setdefault(a, []).append((k, 0)); at.setdefault(b, []).append((k, 1))
    mate = {}
    for n, L in at.items():
        H = {x: heading(segs[x[0]][1], x[1]) for x in L}; c = []
        for i, x in enumerate(L):
            for y in L[i + 1:]:
                if x[0] == y[0]: continue
                d = math.degrees(math.acos(np.clip(-(H[x] @ H[y]), -1, 1))); wx, wy = W[segs[x[0]][0]], W[segs[y[0]][0]]
                if d < PAIR_MAX: c.append((d - (8 if wx[0] == wy[0] else 0) - (3 if wx[1] and wx[1] == wy[1] else 0), x, y))
        for _, x, y in sorted(c, key=lambda v: v[0]):
            if x not in mate and y not in mate: mate[x] = y; mate[y] = x
    done, out = set(), []
    for k0 in range(len(segs)):
        if k0 in done: continue
        k, e = k0, 0; seen = set()        # back to the start of the chain
        while (k, e) in mate and k not in seen: seen.add(k); k2, e2 = mate[(k, e)]; k, e = k2, 1 - e2
        ch = []; k, e = (k, e); 
        while k not in done:
            done.add(k); i, p, a, b = segs[k]; ch.append((k, p if e == 0 else p[::-1])); x = (k, 1 - e)
            if x not in mate: break
            k, e = mate[x]
        pts = np.vstack([ch[0][1]] + [c[1][1:] for c in ch[1:]]); s = [0.0]
        for _, p in ch: s.append(s[-1] + _len(p))
        n0 = segs[ch[0][0]][2] if np.allclose(ch[0][1][0], segs[ch[0][0]][1][0]) else segs[ch[0][0]][3]; n1 = segs[ch[-1][0]][3] if np.allclose(ch[-1][1][-1], segs[ch[-1][0]][1][-1]) else segs[ch[-1][0]][2]
        out.append({'pts': pts, 'parts': [(s[j], s[j + 1], segs[c[0]][0]) for j, c in enumerate(ch)], 'nodes': (n0, n1), 'closed': n0 == n1 and np.hypot(*(pts[0] - pts[-1])) < 0.2 and len(ch) > 1})
    return out


def on_paint(P, c, naip, half=(4.0, 1.8, 1.0), Lc=(30.0, 20.0, 15.0), closed=False, full=22.0, anchor=None):
    """smooth curve on the paint near c; naip: per point, may the picture be used -> curve, weights of its points"""
    c = fit(c, c, np.full(len(c), 0.05), 34.0, ends=(20, 20) if not closed else (0, 0), closed=closed); w = np.zeros(len(c))
    for h, L in zip(half, Lc):
        c = resample(c, 1.0, closed) if not closed else c; n = len(c)
        if len(naip) != n: naip = np.interp(np.linspace(0, 1, n), np.linspace(0, 1, len(naip)), np.asarray(naip, float)) > 0.5
        off, pk = P.follow(c, half=h); t = tangents(c); nn = np.stack([-t[:, 1], t[:, 0]], 1); q = c + nn * off[:, None]; w0 = np.clip((pk - 4) / full, 0, 1) * naip; w = w0.copy()
        q = np.where(w0[:, None] > 0, q, c); hold = 0.004; g = c
        for _ in range(4):
            wt = w + hold * (w0 <= 0); g = fit(c, q, wt, L, closed=closed); r = ((q - g) * nn).sum(1); w = w0 / (1 + (r / 0.25) ** 2)
        c = g
    return c, w


def nearest(p, line, T=None):
    T = T or cKDTree(line); d, k = T.query(p); best = None
    for a in (k - 1, k):
        if 0 <= a < len(line) - 1:
            u = line[a + 1] - line[a]; t = np.clip(((p - line[a]) @ u) / max(1e-12, u @ u), 0, 1); f = line[a] + u * t; e = float(np.hypot(*(p - f)))
            if best is None or e < best[0]: best = (e, a + t, f)
    return best


def dist_to(P, line):
    d = np.diff(line, axis=0); T = cKDTree(line); _, k = T.query(P); out = np.full(len(P), 1e9)
    for o in (-1, 0):
        a = np.clip(k + o, 0, len(line) - 2); u = d[a]; t = np.clip(((P - line[a]) * u).sum(1) / np.maximum(1e-12, (u * u).sum(1)), 0, 1); out = np.minimum(out, np.hypot(*(P - line[a] - u * t[:, None]).T))
    return out


# ---------------------------------------------------------------- painted runs, joins
import cv2
from paint import NDIR, RES, X0, Z0, Walker, ridge_points, thin
PAINTED = 2.5      # contrast of the line against both its sides 1.4 m away (counts of 255): bare pavement stays below 1.9 at 99 %, the lines above 8 at 90 %


def dist_all(c, g):
    from shapely.geometry import Point
    return max(g.distance(Point(*p)) for p in c[::6])


def contrast(P, c, along=4.0):
    o = np.array([-1.6, -1.4, -1.2, -1.0, -0.2, 0, 0.2, 1.0, 1.2, 1.4, 1.6]); I, _, _ = P.straight(c, o, along=along); return I[:, 4:7].mean(1) - np.maximum(I[:, :4].mean(1), I[:, 7:].mean(1))


class Used:
    """where lines have been found already, by direction (a line that crosses is not in the way)"""
    K = 9
    def __init__(self, shape): self.m = [np.zeros(shape, np.uint8) for _ in range(self.K)]
    def mark(self, L, wide=2.4):
        L = np.asarray(L); d = np.diff(L, axis=0); a = np.arctan2(d[:, 1], d[:, 0]) % math.pi; px = np.round(((L - [X0, Z0]) / RES - 0.5) * 16).astype(np.int32); t = max(1, int(round(wide / RES)))
        for i in range(len(d)): cv2.line(self.m[int(a[i] / math.pi * self.K) % self.K], tuple(map(int, px[i])), tuple(map(int, px[i + 1])), 1, t, 8, 4)
    def has(self, p, h):
        i, j = int((p[1] - Z0) / RES), int((p[0] - X0) / RES); k = (h % math.pi) / math.pi * self.K
        return any(self.m[int(math.floor(k + e)) % self.K][i, j] for e in (-0.8, 0.0, 0.8))


def split_painted(P, c, naip, on_gap=8.0, off_gap=34.0, cover_gap=95.0, least=8.0):
    """-> [(start, stop)], ok: the stretches of curve c to draw. Between painted stretches the line goes on over a short gap, and over a long one
    if something stands on it (aircraft, vehicles and their shadows: more than half of the +-4 m strip is 25 counts brighter or darker than the
    pavement before and after it; bare pavement without paint: under a quarter)"""
    v = contrast(P, c); on = rwd(c) < HW; ok = (v > PAINTED) | ~naip; n = len(c); st = arc(c)[-1] / max(1, n - 1)
    V = P.straight(c, np.arange(-4.0, 4.1, 1.0), F=P.V, along=0)[0]; m = np.median(V, axis=1)
    def hidden(a, b): base = np.r_[m[max(0, a - 40):a], m[b:b + 40]]; return len(base) > 5 and (np.abs(V[a:b] - np.median(base)) > 25).mean() > 0.55
    runs = []; i = 0
    while i < n:
        if not ok[i]: i += 1; continue
        j = i
        while True:
            while j + 1 < n and ok[j + 1]: j += 1
            k = j + 1
            while k < n and not ok[k]: k += 1
            if k >= n: break
            g = (k - j) * st; m_ = min(n, k + 5); lim = on_gap if on[j:k + 1].mean() > 0.5 else cover_gap if off_gap < g <= cover_gap and hidden(j + 1, k) else off_gap
            if g <= lim and ok[k:m_].mean() > 0.7: j = k; continue
            break
        if (j - i) * st >= least and ok[i:j + 1].mean() > 0.3: runs.append([i, j + 1])
        i = j + 1
    if runs:            # the first and last stretch may be hidden too
        a, b = runs[0][0], runs[-1][1]
        if 4 < a * st <= cover_gap and hidden(0, a) and not on[:a].any(): runs[0][0] = 0
        if 4 < (n - b) * st <= cover_gap and hidden(b, n) and not on[b:].any(): runs[-1][1] = n
    return [tuple(r) for r in runs], ok


def direction(c, e, reach=3.0):
    """direction of travel out of end e of a curve"""
    q = c[::-1] if e == 0 else c; k = min(len(q) - 1, 4); v = q[-1] - q[-1 - k]; return v / max(1e-9, np.hypot(*v))


def join(R, log=print, near=3.0, merge_deg=50.0, face=9.0, corners=False, others=(), bend=(18.0, 0.35, 0.12), Lc=14.0):
    """R: runs {'c', 'w', 'obs', ...}: ends that lie on or near another run are joined to it, in place. face: two ends that face each other over
    less than this become one line; bend: how far two such ends may be out of line (degrees, metres, metres per metre between them); corners: ends of two lines that meet at an angle get their common corner; others: lines that may be joined to but stay as they are"""
    from shapely.geometry import LineString, Point
    from shapely.strtree import STRtree
    stat = {'one line': 0, 'merge': 0, 'meet': 0, 'free': 0}
    # 1. two ends that face each other become one line
    while True:
        E = [(i, e, r['c'][0 if e == 0 else -1], direction(r['c'], e)) for i, r in enumerate(R) if r is not None and not r.get('closed') for e in (0, 1)]
        if not E: break
        T = cKDTree([x[2] for x in E]); C = []
        for a, b in T.query_pairs(face):
            A, B = E[a], E[b]; g = B[2] - A[2]; d = float(np.hypot(*g)); 
            if A[0] == B[0] and len(R[A[0]]['c']) < 60: continue
            if A[3] @ B[3] > -math.cos(math.radians(bend[0])): continue
            lat = abs(A[3][0] * g[1] - A[3][1] * g[0]); fwd = A[3] @ g
            if lat > bend[1] + bend[2] * max(0, fwd) or fwd < -6: continue
            C.append((d + 4 * lat, a, b))
        if not C: break
        taken = set(); did = False
        for _, a, b in sorted(C):
            A, B = E[a], E[b]
            if A[0] in taken or B[0] in taken: continue
            taken |= {A[0], B[0]}; did = True; ra, rb = R[A[0]], R[B[0]]; stat['one line'] += 1
            if A[0] == B[0]: ra['closed'] = True; c = ra['c']; k = max(0, int(round(-(A[3] @ (B[2] - A[2]))))) if A[1] == 1 else max(0, int(round(-(B[3] @ (A[2] - B[2])))));  ra['c'], ra['w'], ra['obs'] = (v[:len(c) - k] for v in (ra['c'], ra['w'], ra['obs'])); continue
            fa = (lambda v: v[::-1]) if A[1] == 0 else (lambda v: v); fb = (lambda v: v) if B[1] == 0 else (lambda v: v[::-1])
            ca, cb = fa(ra['c']), fb(rb['c']); t = direction(ca, 1); over = int(max(0, math.ceil(-(t @ (cb[0] - ca[-1]))))); k = min(over, len(cb) - 2); parts = []
            gap = float(np.hypot(*(cb[k] - ca[-1]))); m = max(0, int(round(gap)) - 1); mid = ca[-1] + (cb[k] - ca[-1]) * (np.arange(1, m + 1) / (m + 1))[:, None]
            ra['c'] = np.vstack([ca, mid.reshape(-1, 2), cb[k:]]); ra['w'] = np.r_[fa(ra['w']), np.zeros(m), fb(rb['w'])[k:]]; ra['obs'] = np.r_[fa(ra['obs']), np.zeros(m, bool), fb(rb['obs'])[k:]]
            ra['ways'] = ra['ways'] + [w for w in rb['ways'] if w not in ra['ways']]; ra['ref'] = ra['ref'] or rb['ref']; R[B[0]] = None
        if not did: break
    R[:] = [r for r in R if r is not None]; own_n = len(R); R += list(others)
    if Lc:
        for r in R[:own_n]: r['c'] = fit(r['c'], r['c'], np.maximum(r['w'], 0.02), Lc, closed=r.get('closed', False))
    # 2. ends on other lines
    ends = []
    G = [LineString(np.vstack([r['c'], r['c'][:1]]) if r.get('closed') else r['c']) for r in R]; T = STRtree(G)
    for i, r in enumerate(R):
        r['ends'] = [None, None]
        if r.get('closed') or i >= own_n: continue
        for e in (0, 1):
            p = r['c'][0 if e == 0 else -1]; t = direction(r['c'], e); best = None
            for j in T.query(Point(*p).buffer(near)):
                if j == i: continue
                d, s, f = nearest(p, np.asarray(G[j].coords)); 
                if d > near: continue
                q = np.asarray(G[j].coords); k = int(min(max(s, 2), len(q) - 3)) if len(q) > 5 else 0; u = q[min(len(q) - 1, k + 2)] - q[max(0, k - 2)]; u = u / np.hypot(*u); a = math.degrees(math.acos(min(1.0, abs(float(u @ t)))))
                own = len(r['c']); other = G[j].length; sc = d + 0.03 * a - (0.2 if other > own else 0)
                if best is None or sc < best[0]: best = (sc, j, d, a, 1 if u @ t > 0 else -1)
            if best is None: stat['free'] += 1
            else: r['ends'][e] = best[1:]
    base = [np.asarray(g.coords).copy() for g in G]; order = sorted(range(own_n), key=lambda i: -len(R[i]['c']))
    if corners:
        for i in order:
            for e in (0, 1):
                x = R[i]['ends'][e]
                if x is None: continue
                j = x[0]; q = R[j]['c']; p = R[i]['c'][0 if e == 0 else -1]; d = [float(np.hypot(*(q[k] - p))) for k in (0, -1)]; f = int(np.argmin(d))
                if R[j].get('closed') or d[f] > 6.5 or R[j]['ends'][f] is None or R[j]['ends'][f][0] != i: continue
                t, u = direction(R[i]['c'], e), direction(q, f); M = np.stack([t, -u], 1); pq = q[0 if f == 0 else -1]
                if abs(np.linalg.det(M)) < 0.25: continue
                a = np.linalg.solve(M, pq - p)
                if abs(a[0]) > 8 or abs(a[1]) > 8: continue
                v = p + t * a[0]; stat['corner'] = stat.get('corner', 0) + 1
                for r_, e_, t_ in ((R[i], e, t), (R[j], f, u)):
                    c = r_['c'] if e_ else r_['c'][::-1]; k = len(c)
                    while k > 3 and (v - c[k - 1]) @ t_ < 0.2: k -= 1
                    c = np.vstack([c[:k], v]); ww = r_['w'] if e_ else r_['w'][::-1]; oo = r_['obs'] if e_ else r_['obs'][::-1]; ww = np.r_[ww[:k], 0.5]; oo = np.r_[oo[:k], True]
                    r_['c'], r_['w'], r_['obs'] = (c, ww, oo) if e_ else (c[::-1], ww[::-1], oo[::-1]); r_['ends'][e_] = None
    def flip(r): r['c'], r['w'], r['obs'], r['ends'] = r['c'][::-1], r['w'][::-1], r['obs'][::-1], r['ends'][::-1]
    for i in order:
        r = R[i]
        for e in (0, 1):
            x = r['ends'][e]
            if x is None: continue
            j, d0, ang, sg = x; q = base[j]
            if e == 0: flip(r)
            c = r["c"]; n = len(c)
            if n < 6: r["ends"][e] = None; (flip(r) if e == 0 else None); continue
            if ang > merge_deg:         # meets it: straight on (or back) to the crossing
                t = direction(c, 1); a = LineString([c[max(0, n - 12)], c[-1] + t * (near + 5)]) ; g = LineString([c[-1] - t * 8, c[-1] + t * 8]).intersection(LineString(q))
                if not g.is_empty:
                    g = min(getattr(g, 'geoms', [g]), key=lambda v: v.distance(Point(*c[-1]))); g = np.array(g.centroid.coords[0]); f = float((g - c[-1]) @ t)
                    if f < 0: k = max(3, n + int(math.floor(f))); r['c'], r['w'], r['obs'] = c[:k], r['w'][:k], r['obs'][:k]
                    m = max(1, int(round(np.hypot(*(g - r['c'][-1]))))); z = r['c'][-1] + (g - r['c'][-1]) * (np.arange(1, m + 1) / m)[:, None]
                    r['c'] = np.vstack([r['c'], z]); r['w'] = np.r_[r['w'], np.zeros(m)]; r['obs'] = np.r_[r['obs'], np.full(m, bool(r['obs'][-1]))]; stat['meet'] += 1
            else:                       # runs into it
                D = dist_to(c, q); k = n - 1; lo = max(0, n - 90)
                far = [v for v in range(lo, n) if D[v] > 0.55]; k = (far[-1] + 1) if far else lo
                k = max(4, min(k, n - 1)); d, s, f = nearest(c[k], q); Lq = resample(q, 1.0); d, s, f = nearest(c[k], Lq); s = int(round(s)); dirn = sg
                slope = max(0.02, (D[max(0, k - 8)] - D[k]) / 8.0) if k >= 8 else 0.05; z0 = int(np.clip(D[k] / slope, 3, 25)); seq = Lq[s:s + z0 + 26] if dirn > 0 else Lq[max(0, s - z0 - 25):s + 1][::-1]
                if len(seq) < 6: r['ends'][e] = None; stat['free'] += 1; (flip(r) if e == 0 else None); continue
                z0 = min(z0, max(1, len(seq) - 4)); cc = np.vstack([c[:k], seq]); w = np.r_[np.maximum(r['w'][:k], 0.01), np.zeros(len(seq))]; w[k + z0:] = 2.0; w[max(0, k - 2):k] *= 0.3
                a = max(0, k - 60); g = fit(cc[a:], cc[a:], w[a:], 13.0, ends=(50.0 if a else 0.0, 0.0)); 
                if a: b = np.clip(np.arange(len(g)) / 25.0, 0, 1)[:, None]; g = cc[a:] * (1 - b) + g * b
                g = np.vstack([cc[:a], g]); D2 = dist_to(g, q); z = [v for v in range(max(1, k - 20), len(g)) if D2[v] > 0.03]; z = min((z[-1] + 1) if z else k, len(g) - 1); g = g[:z + 1]; g[-1] = nearest(g[-1], q)[2]
                m = len(g); r['c'] = g; r['w'] = np.r_[r['w'][:k], np.zeros(max(0, m - k))][:m]; r['obs'] = np.r_[r['obs'][:k], np.full(max(0, m - k), bool(r['obs'][min(k, n - 1)]))][:m]; stat['merge'] += 1
            if e == 0: flip(r)
    del R[own_n:]; log('ends:', stat); return R


def drop_doubles(R, d=0.5, least=8.0):
    """stretches of a line that lie on a longer line are taken out (all but 12 m at an end that leaves it: the merge)"""
    order = sorted(range(len(R)), key=lambda i: -len(R[i]['c'])); out = []; kept = []
    for i in order:
        r = R[i]; c = r['c']; D = np.full(len(c), 9.0); lo, hi = c.min(0) - 1, c.max(0) + 1
        for q in kept:
            if (q.min(0) > hi).any() or (q.max(0) < lo).any(): continue
            D = np.minimum(D, dist_to(c, q))
        on = D < d
        if not on.any(): out.append(r); kept.append(c); continue
        k = 0; n = len(c); free = ~on
        while k < n:                                   # short stretches between do not count
            if on[k]:
                j = k
                while j < n and on[j]: j += 1
                if j - k < 14 and k > 0 and j < n: free[k:j] = True
                k = j
            else: k += 1
        k = 0
        while k < n:
            if not free[k]: k += 1; continue
            j = k
            while j < n and free[j]: j += 1
            if j - k >= least: a, b = max(0, k - 6), min(n, j + 6); x = dict(r); x['c'], x['w'], x['obs'] = c[a:b], r['w'][a:b], r['obs'][a:b]; x['closed'] = bool(r.get('closed')) and b - a == n; out.append(x); kept.append(x['c'])
            k = j
    R[:] = out; return R
