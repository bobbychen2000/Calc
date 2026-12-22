#!/usr/bin/env python3
"""Painted lines of the airfield as smooth curves -> data/sfo_markings.json / .js (drawn by js/live/markings.js).

  centre    taxiway and taxilane centre lines and the lead-on / lead-off lines on the runways. OSM and the FAA hold data say where a line is and what
            it joins; its position is the yellow paint on USDA NAIP 2024 (net.py, paint.py)
  edge      taxiway edge lines (double yellow), followed on NAIP 2024 from their strongest points on; the SFO Museum taxiway outline only tells
            edge lines from other lines
  leadin    stand lead-in lines by stand name (data/sfo_stands.json), on the paint where aircraft and shadows leave it visible
  bars      the yellow bars across the paved shoulders outside the edge lines (centre, direction, length, width), one by one from NAIP 2024
  holds     runway hold lines seen on NAIP 2024 that data/sfo_details.json does not have
Per line: pts (world x, z; metres; at most 1.5 cm from the fitted curve), inf = [from, to] stretches (metres along) where NAIP shows no paint:
short gaps (patches, dirt, parked aircraft, hold bars) and everything built after May 2024. All else is observed.
Measured with tools/markings/measure_lines.py. Needs refs/cache/naip and refs/cache/osm (tools/imagery, tools/xcheck).

  python3 tools/markings/build_markings.py [--resume | --finish] [--debug FILE.pkl] | --write FILE.pkl
  python3 tools/markings/mend.py      afterwards: the corrections of the independent check
"""
import json, math, os, pickle, sys, time
import cv2, numpy as np
from scipy.interpolate import CubicSpline
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union
from shapely.strtree import STRtree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from paint import Paint, ROOT, Walker, arc, fit, resample, ridge_points, tangents, thin, X0, Z0, RES
import net as N, corners as K, finish as F, last, ramps

DATA = os.path.join(ROOT, 'data'); load = lambda n: json.load(open(os.path.join(DATA, n)))
# NAIP 2024 (20 May 2024) shows taxiways A / B torn up here; OSM has the finished lines (drawn on the 2025 San Francisco orthoimagery): they count as mapped
WORKS = Polygon([(-900, -345), (-640, -345), (-560, -205), (-640, -110), (-790, -150), (-900, -270)])


def run(c, w, obs, ways=(), ref=None, **k): return {'c': c, 'w': w, 'obs': obs, 'ways': list(ways), 'ref': ref, **k}


def centre_lines(P, log=print):
    from shapely import contains_xy
    W = N.ways(); nodes, segs = N.network(W); C = N.chains(W, segs); log('ways %d, pieces %d, through-lines and branches %d' % (len(W), len(segs), len(C))); R = []
    for c in C:
        p = resample(c['pts'], 1.0); s = arc(p); f = s[-1] / c['parts'][-1][1]; naip = np.zeros(len(p), bool)
        for a, b, i in c['parts']: naip[(s >= a * f - 0.5) & (s <= b * f + 0.5)] = W[i][3]
        naip &= ~contains_xy(WORKS, p[:, 0], p[:, 1]); g, w = N.on_paint(P, p, naip)
        if len(naip) != len(g): naip = np.interp(np.linspace(0, 1, len(g)), np.linspace(0, 1, len(naip)), naip.astype(float)) > 0.5
        runs, ok = N.split_painted(P, g, naip); L = arc(g); f = c['parts'][-1][1] / max(1e-9, L[-1])
        for a, b in runs:
            if b - a < 6: continue
            q = g[a:b]
            if naip[a:b].any(): q, ww = N.on_paint(P, q, naip[a:b], half=(0.9, 0.6), Lc=(15.0, 13.0))
            else: ww = np.full(b - a, 0.05)
            if len(ww) != len(q): ww = np.interp(np.linspace(0, 1, len(q)), np.linspace(0, 1, len(ww)), ww)
            o = np.interp(np.linspace(0, 1, len(q)), np.linspace(0, 1, b - a), (ok & naip)[a:b].astype(float)) > 0.5
            ws = [W[i] for x, y, i in c['parts'] if y > L[a] * f + 1 and x < L[b - 1] * f - 1]; rf = [w_[1] for w_ in ws if w_[1]]
            R.append(run(q, ww, o, sorted({w_[0] for w_ in ws}), max(set(rf), key=rf.count) if rf else None))
    log('painted runs %d, %.1f km' % (len(R), sum(len(r['c']) for r in R) / 1000)); return R


def lead_ins(P, log=print):
    """stand lead-in lines, from the taxilane to the nose position of the stand"""
    out = []
    for s in load('sfo_stands.json')['stands']:
        if not s.get('leadin') or len(s['leadin']) < 2 or s.get('leadin_src'): continue        # (leadin_src: the stand was laid out anew after NAIP 2024)
        p = np.array(s['leadin'], float); h = math.radians(s['hdg']); f = np.array([math.sin(h), -math.cos(h)]); nose = np.array(s['nose'], float)
        if np.hypot(*(p[0] - nose)) < np.hypot(*(p[-1] - nose)): p = p[::-1]
        c = resample(p, 1.0)
        if len(c) < 8: continue
        c, w = N.on_paint(P, c, np.ones(len(c), bool), half=(3.0, 1.4, 0.8), Lc=(22.0, 15.0, 12.0)); ok = N.contrast(P, c) > N.PAINTED
        # the last 12 m lie on the axis of the stand, where the aircraft parks
        q = c.copy(); ww = np.where(ok, w, 0.0) + 0.004; d = (nose - c) @ f; near = (d < 12) & (np.hypot(*(c - nose).T) < 25); q[near] = nose - f * d[near][:, None]; ww[near] = 1.0; c = fit(c, q, ww, 12.0)
        out.append(run(c, np.where(near, 1.0, w * ok), ok, [], None, stand=s['name']))
    log('stand lead-in lines %d, %.1f km' % (len(out), sum(len(r['c']) for r in out) / 1000)); return out


def extend(P, R, U, log=print, thr=4.0, gap=7.0):
    """ends where the paint goes on beyond the line found so far"""
    w = Walker(P, thr=thr, gap=gap); n = m = 0
    for r in sorted(R, key=lambda r: -len(r['c'])):
        if r.get('closed'): continue
        for e in (0, 1):
            c = r['c'] if e else r['c'][::-1]; own = c[-40:]
            def stop(p, h): return np.hypot(*(own - p).T).min() > 2 and U.has(p, h)
            if (r.get('stand') and e) or not r['obs'][-1 if e else 0]: continue
            A = w.walk(list(c[-12:]), 0.0, stop=stop)
            if len(A) < 4 or not yellow(P, np.vstack([c[-2:], A])): continue
            A = np.array(A); n += 1; m += len(A); q = np.vstack([c, A]); ww = np.r_[r['w'] if e else r['w'][::-1], np.full(len(A), 0.6)]; o = np.r_[r['obs'] if e else r['obs'][::-1], np.ones(len(A), bool)]
            r['c'], r['w'], r['obs'] = (q, ww, o) if e else (q[::-1], ww[::-1], o[::-1]); U.mark(A)
    log('paint goes on at %d ends, %d m' % (n, m))


def yellow(P, c, least=0.38):
    """yellow paint, not white: the yellowness of the line stands out by more than 0.38 of its brightness (white runway lines 0.08-0.3, yellow 0.46 and more)"""
    c = np.asarray(c)
    if len(c) < 3: return True
    o = np.array([-1.6, -1.4, -1.2, -1.0, -0.2, 0, 0.2, 1.0, 1.2, 1.4, 1.6]); f = lambda I: I[:, 4:7].mean(1) - 0.5 * (I[:, :4].mean(1) + I[:, 7:].mean(1)); y, v = f(P.straight(c, o, along=4.0)[0]), f(P.straight(c, o, F=P.V, along=4.0)[0])
    return bool(np.median(y / np.maximum(8, v)) > least and np.median(y) > 3)


def rest(P, U, mask, log=print, thr=8.0, least=12):
    """painted lines that are on no map: from the strongest ridge points that are not on a line yet"""
    Q = ridge_points(P, thr); r, c = ((Q[:, 1] - Z0) / RES).astype(int), ((Q[:, 0] - X0) / RES).astype(int); Q = Q[mask[r, c] > 0]; Q = Q[np.argsort(-Q[:, 2])]; w = Walker(P); out = []
    for x, z, v, a in Q:
        if U.has((x, z), a): continue
        s = w.probe(np.array([x, z]), a)
        if s is None or U.has(s[0], a): U.mark([[x, z], [x + 0.1 * math.cos(a), z + 0.1 * math.sin(a)]], 1.0); continue
        stop = lambda p, h: U.has(p, h); A = w.walk([s[0]], a, stop=stop)
        if len(A) > 30 and np.hypot(*(A[-1] - s[0])) < 0.01: L = [s[0]] + A[:-1]; closed = True
        else: F = [s[0]] + A; B = w.walk(F[::-1][-12:] if len(F) > 3 else [s[0]], a + math.pi, stop=stop); L = B[::-1] + F; closed = False
        L = np.array(L) if len(L) > 1 else np.array([s[0], s[0] + [0.5 * math.cos(a), 0.5 * math.sin(a)]]); U.mark(L)
        if len(L) >= least and yellow(P, L): out.append(run(L, np.ones(len(L)), np.ones(len(L), bool), closed=closed))
    log('unmapped painted lines: %d, %.1f km' % (len(out), sum(len(r['c']) for r in out) / 1000)); return out


def reroute(S, K, log=print):
    """a stand's line whose beginning NAIP does not show, while a painted curve (K) leads to its visible part: it begins with that curve. -> K without those"""
    used = set(); n = 0
    for r in S:
        c = r['c']; best = None
        for k, q in enumerate(K):
            if k in used or q.get('closed'): continue
            for e in (0, 1):
                p, t = q['c'][0 if e == 0 else -1], N.direction(q['c'], e); d, s, f = N.nearest(p, c)
                if d > 3.0: continue
                i = int(round(s)); i = min(max(i, 1), len(c) - 2); u = c[i + 1] - c[i - 1]; u /= np.hypot(*u)
                if u @ t > math.cos(math.radians(35)) and i > 8 and r['obs'][:i].mean() < 0.35 and len(q['c']) > 12 and (best is None or len(q['c']) > best[0]): best = (len(q['c']), k, e, i)
        if best is None:        # or the curve ends just before the line begins
            t0 = N.direction(c, 0)
            for k, q in enumerate(K):
                if k in used or q.get('closed') or len(q['c']) < 12: continue
                for e in (0, 1):
                    p, t = q['c'][0 if e == 0 else -1], N.direction(q['c'], e); g = c[0] - p; f = g @ t
                    if t @ t0 < -math.cos(math.radians(22)) and -4 < f < 18 and abs(g @ [-t[1], t[0]]) < 0.8 + 0.12 * max(0, f) and best is None: best = (0, k, e, int(max(0, math.ceil(-f))) + 1)
        if best is None: continue
        _, k, e, i = best; q = K[k]; a = q['c'] if e else q['c'][::-1]; j = min(len(c) - 4, i + int(max(0, np.ceil((a[-1] - c[i]) @ (c[i + 1] - c[i - 1]) / 2))) + 3); used.add(k); n += 1
        m = max(0, int(round(np.hypot(*(c[j] - a[-1])))) - 1); mid = a[-1] + (c[j] - a[-1]) * (np.arange(1, m + 1) / (m + 1))[:, None]
        g = np.vstack([a, mid.reshape(-1, 2), c[j:]]); w = np.r_[np.ones(len(a)), np.zeros(m), np.where(r['obs'][j:], r['w'][j:], 0.02)]; o = np.r_[np.ones(len(a), bool), np.zeros(m, bool), r['obs'][j:]]; w[-14:] = 1.0; r['c'] = fit(g, g, w, 13.0); r['w'] = w; r['obs'] = o
    log('stand lines that begin with another painted curve: %d' % n); return [q for k, q in enumerate(K) if k not in used]


def lines_on(E, O):
    """lines that go straight on from an edge line, or meet its end in a corner, are edge lines too"""
    for _ in range(5):
        X = [(r['c'][0 if e == 0 else -1], N.direction(r['c'], e)) for r in E if not r.get('closed') for e in (0, 1)]; T = N.cKDTree([x[0] for x in X]); new = []
        for r in O:
            if len(r['c']) < 14 or r.get('closed'): continue
            for e in (0, 1):
                p, t = r['c'][0 if e == 0 else -1], N.direction(r['c'], e)
                if any(X[j][1] @ t < -math.cos(math.radians(16)) and abs((X[j][0] - p) @ [-t[1], t[0]]) < 1.0 for j in T.query_ball_point(p, 14.0)) or any(X[j][1] @ t < 0.3 for j in T.query_ball_point(p, 6.5)): new.append(r); break
        E = E + new; O = [r for r in O if not any(r is x for x in new)]
        if not new: break
    return E, O


def uncrossed(r, C):
    """no edge line crosses a centre line. A line with several crossings is the boundary of the movement area or a holding line; a long one that
    crosses once has been led on too far: the pieces on both sides of the crossing are kept"""
    g = LineString(r['c']); at = []
    for q in C:
        lo, hi = q['c'].min(0), q['c'].max(0)
        if (lo > r['c'].max(0)).any() or (hi < r['c'].min(0)).any(): continue
        h = LineString(q['c']); x = g.intersection(h)
        for p in getattr(x, 'geoms', [x]):
            if not p.is_empty and min(g.project(p.centroid), g.length - g.project(p.centroid)) > 5 and min(h.project(p.centroid), h.length - h.project(p.centroid)) > 8: at.append(g.project(p.centroid))
    if not at: return [r]
    at = sorted(at); at = [a for i, a in enumerate(at) if i == 0 or a - at[i - 1] > 12]
    if g.length < 120 or len(at) > 1 and g.length / len(at) < 250: return []
    s = arc(r['c']); cut = [-1e9] + at + [1e9]; return [F.part(r, i, j) for a, b in zip(cut[:-1], cut[1:]) for i, j in [(int(np.searchsorted(s, a + 8)), int(np.searchsorted(s, b - 8)))] if j - i > 26]


def across(r, C):
    """a short line right across a taxiway: a holding or boundary line, no edge"""
    if len(r['c']) > 70: return False
    g = LineString(r['c']); a = r['c'][-1] - r['c'][0]
    for q in C:
        lo, hi = q['c'].min(0), q['c'].max(0)
        if (lo > r['c'].max(0)).any() or (hi < r['c'].min(0)).any() or not g.intersects(LineString(q['c'])): continue
        d, s, f = N.nearest(np.array(g.intersection(LineString(q['c'])).centroid.coords[0]), q['c']); k = int(min(max(s, 1), len(q['c']) - 2)); u = q['c'][k + 1] - q['c'][k - 1]
        if abs(a @ u) < 0.7 * np.hypot(*a) * np.hypot(*u): return True
    return False


def trim(P, R):
    """free ends stop where the paint stops"""
    for r in R:
        if r.get('closed') or len(r['c']) < 12: continue
        v = N.contrast(P, r['c'], along=1.5) > N.PAINTED; n = len(v)
        for e in (1, 0):
            if r['ends'][e] is not None or r.get('stand') and e == 1 or not r['obs'][-1 if e else 0]: continue
            q = v if e == 0 else v[::-1]; k = 0
            while k < min(15, n - 8) and not (q[k] and q[k + 1:k + 4].mean() > 0.6): k += 1
            if k < min(15, n - 8) and k: s = slice(k, None) if e == 0 else slice(None, len(r['c']) - k); r['c'], r['w'], r['obs'] = r['c'][s], r['w'][s], r['obs'][s]; v = v[s]


def shapes():
    A = load('sfo_airport.json'); D = load('sfo_details.json'); tw = unary_union([Polygon(p[0], p[1:]).buffer(0) for t in A['taxiways'] for p in t['polys']]); rw = unary_union([Polygon(p[0], p[1:]).buffer(0) for t in A['runways'] for p in t['polys']])
    ap = unary_union([Polygon(a[0], a[1:]).buffer(0) if isinstance(a[0][0], list) else Polygon(a).buffer(0) for a in D['apron']])
    old = [Polygon(r['ring']) for r in D['pavementRetired'] + D['pavementRetiredParts'] if r.get('ring')]; gone = [LineString(r['trace']) for r in D['centerlineRetired'] if r.get('trace')]
    return tw, rw, ap, unary_union([g.buffer(3) for g in old] + [g.buffer(40) for g in gone]), D


def raster(g, grow=4.0):
    m = np.zeros((int((1900.0 - Z0) / RES), int((2050.0 - X0) / RES)), np.uint8)
    for q in getattr(g.buffer(grow), 'geoms', [g.buffer(grow)]): cv2.fillPoly(m, [np.round((np.array(q.exterior.coords) - [X0, Z0]) / RES).astype(np.int32)], 1); [cv2.fillPoly(m, [np.round((np.array(h.coords) - [X0, Z0]) / RES).astype(np.int32)], 0) for h in q.interiors]
    return m


JOIN = dict(face=22.0, near=6.0, merge_deg=20.0, bend=(35.0, 0.5, 0.3))


def edge_lines(P, C, L, tw, ap, outline, log):
    # edge lines lie on the outline of the taxiways and run along it
    E, O = [], []
    for r in L:
        c = r['c'][::4]; d = np.median([outline.distance(Point(*p)) for p in c]); t = np.median([along(outline, p, u) for p, u in zip(c, tangents(r['c'])[::4])]); off = ap.disjoint(Point(*r['c'][len(r['c']) // 2])); (E if t < 25 and (d < 4.5 or (off and d < 13 and len(r['c']) >= 14 and np.median(N.rwd(r['c'])) > 32)) else O).append(r)
    works = lambda r: WORKS.contains(Point(*r['c'][len(r['c']) // 2]))
    E = [r for r in E if not works(r)]; O = [r for r in O if not works(r)]
    A = [r for r in O if len(r['c']) >= 12 and N.dist_all(r['c'], outline) < 16 and len(stripes(P, [r])) > len(r['c']) / 45]; E += A; O = [r for r in O if not any(r is x for x in A)]        # bars stand on it: an edge line
    E, O = lines_on(E, O); keep = lambda E: [q for r in K.bars_out(E) if not across(r, C) for q in uncrossed(r, C)]; E = keep(E)
    EJ = JOIN; N.join(E, log, **EJ); UE = N.Used(P.R.shape)
    for r in E: UE.mark(r['c'])
    extend(P, E, UE, log, thr=3.0, gap=14.0); E, O = lines_on(keep(E), O); N.drop_doubles(E); N.join(E, log, **EJ)
    for _ in range(2): E = K.close(P, keep(E), log); N.drop_doubles(E)
    N.join(E, log, corners=True, Lc=0, **EJ); E = [r for r in keep(E) if len(r['c']) >= 26 or r.get('closed') or (len(r['c']) >= 9 and all(x is not None for x in r['ends']))]
    return E, O


def main():
    t0 = time.time(); log = lambda *a: print('%5.1f' % (time.time() - t0), *a, flush=True);
    if '--write' in sys.argv: D = pickle.load(open(sys.argv[sys.argv.index('--write') + 1], 'rb')); return write(D['C'], D['E'], D['S'], D['bars'], D['holds'], log)      # the files again from a --debug file
    P = Paint(); tw, rw, ap, gone, D = shapes(); outline = tw.boundary; from shapely.prepared import prep; pg = prep(gone)
    holds = [LineString([h['a'], h['b']]) for h in D['holds']]; HT = STRtree(holds)
    K.HOLDS[:] = [(np.array(h['a'], float), np.array(h['b'], float)) for h in D['holds']]
    def bar(r):          # a hold bar
        g = LineString(r['c'][[0, -1]]); 
        if len(r['c']) > 80: return False
        for j in HT.query(g.buffer(4)):
            h = holds[j]; a, b = np.diff(np.array(h.coords), axis=0)[0], r['c'][-1] - r['c'][0]
            if abs(a @ b) > 0.95 * np.hypot(*a) * np.hypot(*b) and h.distance(g.centroid) < 3: return True
        return False
    cache = os.path.join(ROOT, 'refs', 'cache', 'markings', 'found.pkl')
    stage = cache.replace('found', 'edges')
    if '--finish' in sys.argv: C, S, L = [], [], []
    elif '--resume' in sys.argv: C, S, L = pickle.load(open(cache, 'rb'))        # (work on the later steps only)
    else:
        U = N.Used(P.R.shape); C = centre_lines(P, log); N.drop_doubles(C)
        for r in C: U.mark(r['c'])
        extend(P, C, U, log); S = lead_ins(P, log)
        for r in S: U.mark(r['c'][r['obs']] if r['obs'].sum() > 5 else r['c'])
        extend(P, S, U, log)
        for h in holds: q = np.array(h.coords); U.mark(q, 5.0)
        L = rest(P, U, raster(unary_union([tw, rw, ap])), log); L = [r for r in L if not any(pg.contains(Point(*r['c'][k])) for k in (0, len(r['c']) // 2, -1)) and not bar(r)]
        L += [r for r in rest(P, U, raster(outline, 5.0), log, thr=4.5) if not pg.contains(Point(*r['c'][len(r['c']) // 2])) and not bar(r)]
        pickle.dump((C, S, L), open(cache, 'wb'))
    if '--finish' in sys.argv: C, S, E, O = pickle.load(open(stage, 'rb'))
    else: K.take(P, [r['c'] for r in C + S]); E, O = edge_lines(P, C, L, tw, ap, outline, log); pickle.dump((C, S, E, O), open(stage, 'wb'))
    EJ = JOIN; K.take(P, [r['c'] for r in C + S])
    A, O = F.edge_after_all(P, O, C, outline, stripes); E += A; N.join(E, log, corners=True, Lc=0, **EJ); zone = unary_union([Polygon(r['ring']).buffer(3) for r in D['pavementRetired'] + D['pavementRetiredParts'] if r.get('ring')] + [LineString(r['trace']).buffer(18) for r in D['centerlineRetired'] if r.get('trace')]); E = F.run(P, E, log, C + S, zone)
    # what is left and runs into a centre line is a line to taxi on: lead-on and lead-off lines, crossings, lead-in lines without a stand in the data
    keep = []; O = [r for r in O if len(r['c']) >= 15 and not r.get('closed')]
    for _ in range(3):
        T = STRtree([LineString(r['c']) for r in C + S + keep]); G = C + S + keep; new = []
        for r in O:
            good = False
            for e in (0, 1):
                p = r['c'][0 if e == 0 else -1]; t = N.direction(r['c'], e)
                for j in T.query(Point(*p).buffer(6.0)):
                    d, s, f = N.nearest(p, G[j]['c'])
                    if d > 6.0: continue
                    q = G[j]['c']; k = int(min(max(s, 2), len(q) - 3)) if len(q) > 5 else 0; u = q[min(len(q) - 1, k + 2)] - q[max(0, k - 2)]
                    if abs(u @ t) > math.cos(math.radians(40)) * np.hypot(*u): good = True
            on = N.rwd(r['c']) < N.HW
            if good or (on.mean() > 0.4 and len(r['c']) > 60): new.append(r)
        O = [r for r in O if not any(r is x for x in new)]; keep += new
        if not new: break
    left = reroute(S, keep + O, log); O = [r for r in O if any(r is x for x in left)]; keep = [r for r in keep if any(r is x for x in left)]; C += keep; N.drop_doubles(C); N.join(C, log, others=S, near=5.0); onward(P, S, C, E, O, log); N.join(S, log, others=C, near=5.0); unkink(S); trim(P, C)
    C = [r for r in C if len(r['c']) >= 14 or r['ends'][0] is not None and r['ends'][1] is not None]
    F.lead_on_ends(P, C, log); found = last.run(P, C, S, E, zone, [(np.array(h['a'], float), np.array(h['b'], float)) for h in D['holds']], yellow, log); ramps.run(P, C, S, {s['name']: (np.array(s['nose'], float), np.array([math.sin(math.radians(s['hdg'])), -math.cos(math.radians(s['hdg']))])) for s in load('sfo_stands.json')['stands']}, yellow, WORKS, log); last.calm(C, S, log); log('hold lines that are not in the hold data: %s' % [h['p'] for h in found])
    log('centre lines %d, %.1f km (%d found on the picture only, %.1f km)' % (len(C), sum(len(r['c']) for r in C) / 1000, len(keep), sum(len(r['c']) for r in keep) / 1000))
    log('edge lines %d, %.1f km; other lines %d, %.1f km' % (len(E), sum(len(r['c']) for r in E) / 1000, len(O), sum(len(r['c']) for r in O) / 1000))
    last.settle(P, E, stripes(P, E), log); bars = stripes(P, E); log('bars across the shoulders: %d' % len(bars))
    if '--debug' in sys.argv: pickle.dump({'C': C, 'S': S, 'E': E, 'O': O, 'bars': bars, 'holds': found}, open(sys.argv[sys.argv.index('--debug') + 1], 'wb'))
    write(C, E, S, bars, found, log)


def onward(P, S, C, E, O, log=print):
    """a stand's line whose beginning lies free: back over the paint to the line it leaves, up to 100 m, where the paint can be followed all the way"""
    taken, holds = K.TAKEN[0], K.HOLDS[:]; K.TAKEN[0] = None; n = 0
    for r in E + [r for r in O if len(r['c']) > 100]: q = r['c'][::14]; K.HOLDS += [(a, b) for a, b in zip(q[:-1], q[1:]) if np.hypot(*(b - a)) > 5]        # crossed, never followed (O: the boundary of the ramps, solid and dashed yellow)
    for r in S:
        G = [q['c'] for q in C] + [q['c'] for q in S if q is not r]; T = STRtree([LineString(g) for g in G])
        def met(p, t, d0):
            """the line that p lies on, running the same way there (or ending there)"""
            best = (d0, None)
            for j in T.query(Point(*p).buffer(d0)):
                d, s, _ = N.nearest(p, G[j]); k = int(min(max(s, 2), len(G[j]) - 3)); u = G[j][k + 2] - G[j][k - 2]
                if d < best[0] and (abs(u @ t) > math.cos(math.radians(50)) * np.hypot(*u) or s < 3 or s > len(G[j]) - 4): best = (d, j)
            return best[1]
        c = r['c'][::-1]
        if len(c) < 20 or met(c[-1], N.direction(c, 1), 0.9) is not None: continue
        q = c[:-2]; m = len(q); end = None
        while end is None and len(q) - m < 100:
            w = K.walk(P, q, 20.0, 1.8)
            if w is None or len(w) < 4: break
            back = np.nonzero(np.hypot(*(w[:, None] - q[None, :-12]).transpose(2, 0, 1)).min(1) < 1.5)[0] if len(q) > 12 else []
            if len(back): w = w[:back[0]]        # (not back along itself)
            for i in range(1, len(w)):
                t = w[i] - w[max(0, i - 3)]
                if len(q) - m + i > 3 and met(w[i], t / max(1e-9, np.hypot(*t)), 1.2) is not None: end = i; break
            q = np.vstack([q, w[1:] if end is None else w[1:end + 1]])
            if len(back) and end is None: break
        if end is None: continue
        o = N.contrast(P, q[m - 1:], along=1.0); ob = np.convolve(np.pad(o, 4, mode='edge'), np.ones(9) / 9, 'valid') > 1.5
        if (o > 1.5).mean() < 0.7 or np.median(o) < 3: continue
        g = np.vstack([q, q[-1:]])[:-1][::-1]; a = len(q) - m; w = np.r_[np.where(ob[1:], 1.0, 0.05)[::-1], r['w'][2:]]; r['obs'] = np.r_[ob[1:][::-1], r['obs'][2:]]; w[:3] = 1.0; r['c'] = fit(g, g, np.maximum(w, 0.02), 8.0); r['w'] = w; n += 1
    K.TAKEN[0] = taken; K.HOLDS[:] = holds; log('stand lines led back over the paint to the line they leave: %d' % n)


def unkink(S, most=30.0):
    """the first metres of a stand's line after it was joined: points where it folds back are taken out, the rest is smoothed over 4 m"""
    for r in S:
        n = len(r['c'])
        for _ in range(20):
            d = np.diff(r['c'][:20], axis=0); a = np.arctan2(d[:, 1], d[:, 0]); t = np.abs((np.diff(a) + np.pi) % (2 * np.pi) - np.pi); i = int(t.argmax())
            if t[i] < math.radians(most): break
            keep = np.arange(len(r['c'])) != i + 1; r['c'], r['w'], r['obs'] = r['c'][keep], r['w'][keep], r['obs'][keep]
        if len(r['c']) < n: w = np.full(len(r['c']), 0.3); w[20:] = 5.0; r["c"] = fit(r["c"], r["c"], w, 4.0, ends=(50.0, 50.0))


def stripes(P, E):
    """the yellow bars on the shoulder outside an edge line: [x, z of the inner end, direction x, z, length]. Along the edge line every bar is a peak
    of the yellowness averaged over 1.5-6 m from the line; direction and place are then fitted, the length read along the bar"""
    out = []; ctr = np.zeros((0, 2)); st = 0.25
    for r in E:
        new = []; c = resample(np.vstack([r['c'], r['c'][:1]]) if r.get('closed') else r['c'], st); t = tangents(c); n = np.stack([-t[:, 1], t[:, 0]], 1)
        for sd in (-1, 1):
            o = np.arange(1.5, 6.01, 0.5) * sd; X = c[:, 0:1] + n[:, 0:1] * o[None]; Z = c[:, 1:2] + n[:, 1:2] * o[None]; m = P.at(P.Y, X, Z).mean(1); k = int(1.6 / st); q = np.pad(m, k, mode='edge'); v = m - np.maximum(q[:-2 * k], q[2 * k:])
            for i in np.argsort(-v):
                if v[i] < 9: break
                if v[max(0, i - 12):i + 13].max() > v[i]: continue
                best = (0,)
                for a in np.radians(np.arange(-40, 41, 4.0)):
                    d = (n[i] * math.cos(a) + t[i] * math.sin(a)) * sd; e = np.array([-d[1], d[0]])
                    for f in np.arange(-1.5, 1.51, 0.25):
                        b = c[i] + t[i] * f; L = np.arange(1.0, 6.01, 0.5); w = [P.at(P.Y, b[0] + d[0] * L + e[0] * g, b[1] + d[1] * L + e[1] * g) for g in (-1.4, 0, 1.4)]; z = float((w[1] - np.maximum(w[0], w[2])).mean())
                        if z > best[0]: best = (z, b, d, e)
                if best[0] < 10: continue
                z, b, d, e = best; L = np.arange(0.5, 14.01, 0.25); w = [P.at(P.Y, b[0] + d[0] * L + e[0] * g, b[1] + d[1] * L + e[1] * g) for g in (-1.4, 0, 1.4)]; h = (w[1] - np.maximum(w[0], w[2])) > 0.4 * z; j = 6
                if h[2:8].mean() < 0.8: continue
                while j < len(L) and h[j:j + 3].any(): j += 1
                ln = float(L[min(j, len(L) - 1)])
                if not 3.0 <= ln <= 12.0: continue
                q = b + d * ln / 2
                if len(ctr) and np.hypot(*(ctr - q).T).min() < 2.0: continue
                ctr = np.vstack([ctr, q]); new.append((i, sd, [round(float(x), 3) for x in (*b, *d, ln)]))
        # they stand on the outer side only: the side with more of them within 60 m
        for i, sd, x in new:
            if sum(b for a, b, _ in new if abs(a - i) * st < 60) * sd >= 0: out.append(x)
    return out


def write(C, E, S, bars, holds, log):
    def line(r, tol=0.005):
        c = np.vstack([r['c'], r['c'][:1]]) if r.get('closed') else r['c']; keep = np.r_[True, np.hypot(*np.diff(c, axis=0).T) > 0.05]; keep[-1] = True; c = c[keep]
        if len(c) > 2 and np.hypot(*(c[-1] - c[-2])) < 0.05: c = np.delete(c, -2, 0)
        if len(c) > 3:                              # the curve between the points (1 m apart), from corner to corner: no kinks in the tight bends
            d = np.diff(c, axis=0); t = np.degrees(np.abs(np.arctan2(d[:-1, 0] * d[1:, 1] - d[:-1, 1] * d[1:, 0], (d[:-1] * d[1:]).sum(1)))); K0 = [0] + [i + 1 for i in np.flatnonzero(t > 32)] + [len(c) - 1]; out = [c[:1]]
            for i, j in zip(K0[:-1], K0[1:]):
                q = c[i:j + 1]; v = arc(q); out.append(CubicSpline(v, q, bc_type='periodic' if r.get('closed') and len(K0) == 2 else 'natural')(np.linspace(0, v[-1], int(v[-1] / 0.25) + 2)[1:-1]) if len(q) > 3 else q[1:-1]); out.append(c[j:j + 1])
            c = np.vstack(out)
        s = arc(r['c']); ob = np.asarray(r['obs'], bool); inf = []; i = 0
        while i < len(ob):
            if ob[i]: i += 1; continue
            j = i
            while j < len(ob) and not ob[j]: j += 1
            if j - i > 3: inf.append([round(float(s[i])), round(float(s[j - 1]))])
            i = j
        d = {'pts': [[round(float(x), 3), round(float(z), 3)] for x, z in thin(c, tol)], 'obs': round(float(ob.mean()), 2)}
        if inf: d['inf'] = inf
        if r.get('ref'): d['ref'] = r['ref']
        if r.get('ways'): d['osm'] = r['ways']
        if r.get('closed'): d['closed'] = True
        return d
    cl, ed = [line(r) for r in sorted(C, key=lambda r: tuple(r['c'][0]))], [line(r) for r in sorted(E, key=lambda r: tuple(r['c'][0]))]; km = lambda L: round(sum(len(r['c']) for r in L) / 1000, 1)
    J = {'frame': 'world x east, z south, metres (js/geo.js)', 'built_by': 'tools/markings/build_markings.py',
         'sources': 'position of the lines: USDA NAIP 2024 (public domain, 20 May 2024, 0.6 m, resampled to 0.5 m); which lines exist and what they join: OpenStreetMap contributors (ODbL), SFO Museum taxiway outlines (CDLA-Permissive-1.0)',
         'note': "obs = share of the line NAIP 2024 shows; inf = [from, to] stretches in metres along the line that are inferred. Widths and spacing are drawn by js/live/markings.js (FAA AC 150/5340-1M). bars = yellow bars across the paved shoulders [x, z at the edge line, direction x, z, length]; holds = runway hold lines that data/sfo_details.json does not have",
         'km': {'centre': km(C), 'edge': km(E), 'leadin': km(S)}, 'centre': cl, 'edge': ed, 'leadin': {r['stand']: line(r)['pts'] for r in S}, 'leadinObs': {r['stand']: line(r)['obs'] for r in S}, 'bars': bars, 'holds': holds}
    t = json.dumps(J, separators=(',', ':')); open(os.path.join(DATA, 'sfo_markings.json'), 'w').write(t); open(os.path.join(DATA, 'sfo_markings.js'), 'w').write('// generated by tools/markings/build_markings.py - ODbL 1.0: contains information from OpenStreetMap (c) OpenStreetMap contributors; lines measured on USDA NAIP 2024 (public domain); see docs/ATTRIBUTION.md\nexport const SFO_MARKINGS = ' + t + ';\n')
    log('data/sfo_markings: centre %d lines, edge %d, lead-in %d, bars %d; %d points, %d kB' % (len(cl), len(ed), len(S), len(bars), sum(len(l['pts']) for l in cl + ed), len(t) // 1024))


def along(line, p, u):
    """angle (degrees) between direction u and the outline next to p"""
    s = line.project(Point(*p)); a, b = line.interpolate(max(0, s - 2)), line.interpolate(s + 2); v = np.array([b.x - a.x, b.y - a.y]); l = np.hypot(*v); return 90.0 if l < 0.5 or l > 5 else math.degrees(math.acos(min(1.0, abs(float(v @ u)) / l)))


if __name__ == '__main__': main()
