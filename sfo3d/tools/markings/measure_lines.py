#!/usr/bin/env python3
"""Compare every painted taxi line of the app with the paint on NAIP 2024 (tools/markings/paint.py) and print
  offset   distance of the line from the paint, every metre of line (also between its points): median / 95 % / worst, and the share without paint
  corners  points of the drawn line where it turns by more than 3 / 10 / 20 degrees, the worst, and the largest heading change per metre within 2 m
  ends     ends that touch no other line, and how many of these have paint going on beyond them (a line that stops too early)
for the whole airfield and for named areas (runway crossings, ramps of Boarding Areas E, F and G) and along aircraft tracks.

  python3 tools/markings/measure_lines.py                              data/sfo_markings.json (the lines drawn today)
  python3 tools/markings/measure_lines.py --old                        data/sfo_details.json + sfo_stands.json (the lines drawn until Dec 2026)
  ... --track UAL857=track.json ...                                    [[x, z], ...] of the nose wheel: lines it follows, lines within 60 m, and how far the wheel is off the line
  ... --list 20                                                        the worst places of each kind with coordinates
  ... --json out.json
"""
import argparse, json, math, os, sys
import numpy as np
from shapely.geometry import LineString, Point, Polygon
from shapely.strtree import STRtree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from paint import Paint, ROOT, resample, arc, tangents
sys.path.insert(0, os.path.join(ROOT, 'tools'))
import geo_frame as GF

RW = []
for a, b in (('10L', '28R'), ('10R', '28L'), ('1L', '19R'), ('1R', '19L')):
    pa, pb = (np.array(GF.ll_to_world(GF.RWY_ENDS[k]['lat'], GF.RWY_ENDS[k]['lon'])) for k in (a, b)); L = float(np.hypot(*(pb - pa))); RW.append((a + '/' + b, pa, (pb - pa) / L, L))
def rwd(p):
    """distance from the nearest runway centreline (inside its length)"""
    best = 1e9
    for _, a, d, L in RW:
        v = p - a; al = v[..., 0] * d[0] + v[..., 1] * d[1]; cr = np.abs(-v[..., 0] * d[1] + v[..., 1] * d[0]); best = np.minimum(best, np.where((al > 0) & (al < L), cr, 1e9))
    return best


def load(old):
    if old:
        D = json.load(open(os.path.join(ROOT, 'data', 'sfo_details.json'))); S = json.load(open(os.path.join(ROOT, 'data', 'sfo_stands.json')))
        C = [np.array(c) for c, m in zip(D['centerlines'], D['centerlineMeta']) if m.get('drawn', True)]; return C, [np.array(e) for e in D['edges']], [np.array(s['leadin']) for s in S['stands'] if s.get('leadin') and len(s['leadin']) > 1], D['holds']
    M = json.load(open(os.path.join(ROOT, 'data', 'sfo_markings.json'))); D = json.load(open(os.path.join(ROOT, 'data', 'sfo_details.json')))
    cl = lambda l: np.array(l['pts'] + l['pts'][:1] if l.get('closed') else l['pts'])
    return [cl(l) for l in M['centre']], [cl(l) for l in M['edge']], [np.array(l) for l in M['leadin'].values()], D['holds'] + M.get('holds', [])


def corners(c):
    d = np.diff(c, axis=0); l = np.hypot(d[:, 0], d[:, 1]); d = d[l > 0.02]; h = np.unwrap(np.arctan2(d[:, 1], d[:, 0])); t = np.degrees(np.abs(np.diff(h)))
    if np.allclose(c[0], c[-1]) and len(h) > 2: t = np.r_[t, abs((math.degrees(h[0] - h[-1]) + 180) % 360 - 180)]
    c2 = resample(c, 0.25); 
    if len(c2) < 12: return t, 0.0, c[0]
    h = np.unwrap(np.arctan2(*np.diff(c2, axis=0).T[::-1])); g = np.degrees(np.abs(h[8:] - h[:-8])) / 2.0; k = int(g.argmax()); return t, float(g[k]), c2[k + 4]


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--old', action='store_true'); ap.add_argument('--track', action='append', default=[]); ap.add_argument('--list', type=int, default=0); ap.add_argument('--json'); o = ap.parse_args()
    C, E, L, holds = load(o.old); P = Paint(); tracks = {t.split('=')[0]: np.array(json.load(open(t.split('=')[1]))) for t in o.track}
    lines = [('centre', c) for c in C] + [('edge', c) for c in E] + [('lead-in', c) for c in L]; rows = []
    G = [LineString(c) for _, c in lines]; tree = STRtree(G); hg = [LineString([h['a'], h['b']]) for h in holds]
    ends = []
    for i, (kind, c) in enumerate(lines):
        r = resample(c, 1.0)
        if len(r) < 3: continue
        off, pk = P.offsets(r); rows.append((kind, i, r, off, pk))
        if np.hypot(*(c[0] - c[-1])) < 0.05: continue
        for e, q, t in ((0, c[0], -tangents(r)[0]), (1, c[-1], tangents(r)[-1])):
            pt = Point(*q); near = min([G[j].distance(pt) for j in tree.query(pt.buffer(8)) if j != i] or [9.0])
            if kind == 'lead-in' and e == 1: near = 0.0        # the stop point of a stand
            if kind == 'edge': near = min(near, min(h.distance(pt) for h in hg), abs(float(rwd(q[None])[0]) - 29.7))
            if near < 0.6: continue
            ext = q[None] + t[None] * np.arange(0.5, 8.1, 0.5)[:, None]; oe, pe = P.offsets(ext, half=1.2); go = bool(np.mean(~np.isnan(oe)) > 0.7); ends.append((kind, i, q, near, go))
    cg = [G[i] for i, (k, _) in enumerate(lines) if k != 'edge']; ct = STRtree(cg)
    ramps = {}
    try:
        S = json.load(open(os.path.join(ROOT, 'data', 'sfo_stands.json')))
        for a in 'EFG':
            q = np.array([s['nose'] for s in S['stands'] if s['letter'] == a]); ramps['ramps of Boarding Area ' + a] = Polygon([(x, z) for x, z in q]).convex_hull.buffer(90)
    except Exception: pass
    areas = {'whole airfield': lambda p: np.ones(len(p), bool), 'runway crossings (30-110 m from a runway centreline)': lambda p: (rwd(p) > 30) & (rwd(p) < 110), 'on the runways': lambda p: rwd(p) < 30}
    from shapely import contains_xy
    for n, g in ramps.items(): areas[n] = (lambda g: lambda p: contains_xy(g, p[:, 0], p[:, 1]))(g)
    for n, t in tracks.items():
        T = LineString(resample(t, 5.0)); near, wide = T.buffer(5), T.buffer(60)
        areas[n + ': lines under the track (5 m)'] = (lambda g: lambda p: contains_xy(g, p[:, 0], p[:, 1]))(near); areas[n + ': lines within 60 m'] = (lambda g: lambda p: contains_xy(g, p[:, 0], p[:, 1]))(wide)
    out = {}
    co = [(k, i, *corners(lines[i][1])) for k, i, *_ in rows]
    for an, f in areas.items():
        out[an] = {}
        for kind in ('centre', 'edge', 'lead-in'):
            O, n, ang, per = [], 0, [], []
            for (k, i, r, off, pk), (_, _, t, g, gp) in zip(rows, co):
                if k != kind: continue
                m = f(r); n += int(m.sum()); O.append(np.abs(off[m & ~np.isnan(off)]))
                if m.any():
                    c = lines[i][1]; mc = f(c); q = t if len(t) == len(c) - 1 else t[:max(0, len(c) - 2)]; mm = mc[1:1 + len(q)] if len(mc) >= len(q) + 1 else np.ones(len(q), bool); ang += list(q[:len(mm)][mm[:len(q)]])
                    if f(np.array(gp)[None])[0]: per.append(g)
            if n < 5: continue
            O = np.concatenate(O) if O else np.zeros(0); ang = np.array(ang) if ang else np.zeros(1); e = [x for x in ends if x[0] == kind and f(np.array(x[2])[None])[0]]
            r = out[an][kind] = {'m': n, 'no_paint_%': round(100 * (1 - len(O) / n), 1), 'offset_median': round(float(np.median(O)), 3) if len(O) else None, 'offset_95': round(float(np.percentile(O, 95)), 2) if len(O) else None, 'offset_worst': round(float(O.max()), 2) if len(O) else None,
                'corners_gt3': int((ang > 3).sum()), 'gt10': int((ang > 10).sum()), 'gt20': int((ang > 20).sum()), 'worst_corner': round(float(ang.max()), 1), 'deg_per_m_max': round(max(per or [0]), 1), 'loose_ends': len(e), 'of_these_paint_goes_on': sum(x[4] for x in e)}
            print('%-52s %-8s %6d m | offset med %5.3f  95%% %5.2f  worst %5.2f m, no paint %4.1f %% | corners >3/10/20 deg %5d %4d %4d, worst %5.1f, max %5.1f deg/m | loose ends %3d (paint goes on: %d)' % (an[:52], kind, n, r['offset_median'] or 0, r['offset_95'] or 0, r['offset_worst'] or 0, r['no_paint_%'], r['corners_gt3'], r['gt10'], r['gt20'], r['worst_corner'], r['deg_per_m_max'], len(e), r['of_these_paint_goes_on']))
    for n, t in tracks.items():
        t = resample(t, 1.0); d = np.array([min([cg[j].distance(Point(*q)) for j in ct.query(Point(*q).buffer(12))] or [99.0]) for q in t]); m = (rwd(t) > 31) & (d < 99)
        r = out[n + ': nose wheel off the line'] = {'m': int(m.sum()), 'median': round(float(np.median(d[m])), 2), 'p95': round(float(np.percentile(d[m], 95)), 2), 'worst': round(float(d[m].max()), 2)}
        print('%-52s %6d m of track off the runways: nearest line median %.2f  95 %% %.2f  worst %.2f m' % (n + ': nose wheel', r['m'], r['median'], r['p95'], r['worst']))
    # hold lines: where the centre line crosses the bar, at what angle, and how much line there is behind it for the enhanced centre line (45.7 m)
    H = []
    for h in holds:
        bar = LineString([h['a'], h['b']]); a, b = np.array(h['a']), np.array(h['b']); mid = (a + b) / 2; best = None
        for j, (k, c) in enumerate(lines):
            if k != 'centre' or not G[j].intersects(bar): continue
            x = G[j].intersection(bar); x = np.array((x if x.geom_type == 'Point' else list(getattr(x, 'geoms', [x.centroid]))[0]).coords[0]); s = G[j].project(Point(*x)); u = np.array(G[j].interpolate(min(G[j].length, s + 1.5)).coords[0]) - np.array(G[j].interpolate(max(0, s - 1.5)).coords[0]); v = np.array(h['dir']); q = float(np.hypot(*(x - np.array(h['p']))))
            ang = float(np.degrees(np.arccos(min(1.0, abs(u @ v) / np.hypot(*u))))); back = G[j].length - s if u @ v < 0 else s
            if best is None or q < best[0]: best = (q, ang, back)
        H.append((h, best))
    on = [b for _, b in H if b]; q, g, bk = (np.array([b[i] for b in on]) for i in range(3))
    print('hold lines: %d, crossed by a centre line %d; crossing to the surveyed point median %.2f  95 %% %.2f  worst %.2f m; angle off square median %.2f  95 %% %.1f  worst %.1f deg; %d with less than 45.7 m of line behind' % (len(H), len(on), np.median(q), np.percentile(q, 95), q.max(), np.median(g), np.percentile(g, 95), g.max(), (bk < 45.7).sum()))
    out['holds'] = [{'p': h['p'], 'twy': h.get('twy'), 'rwy': h['rwy'], 'src': h['src'], 'secondary': bool(h.get('secondary')), 'off': b and round(b[0], 2), 'angle': b and round(b[1], 1), 'back': b and round(b[2], 1)} for h, b in H]
    if o.list:
        for r in sorted(out['holds'], key=lambda r: -(r['angle'] if r['angle'] is not None else 99))[:12]: print('  hold', r)
        W = []
        for k, i, r, off, pk in rows:
            a = np.where(np.isnan(off), 0, np.abs(off))
            while a.max() > 0.5: j = int(a.argmax()); W.append((k, i, float(a[j]), r[j])); a[max(0, j - 15):j + 16] = 0
        print('worst offsets:'); [print('  %-8s %4d %5.2f m at %.0f, %.0f' % (k, i, a, *q)) for k, i, a, q in sorted(W, key=lambda x: -x[2])[:o.list]]
        print('sharpest places:'); [print('  %-8s %4d %5.1f deg/m, corner %.0f at %.0f, %.0f' % (k, i, g, t.max() if len(t) else 0, *q)) for k, i, t, g, q in sorted(co, key=lambda x: -x[3])[:o.list]]
        print('ends that stop although the paint goes on:')
        for k, i, q, n, g in [e for e in ends if e[4]][:o.list]: print('  %-8s %4d at %.0f, %.0f (next line %.1f m)' % (k, i, *q, n))
        out['ends'] = [{'kind': k, 'i': i, 'at': [round(float(v), 1) for v in q], 'next': round(n, 1), 'paint_goes_on': g} for k, i, q, n, g in ends]
    if o.json: json.dump(out, open(o.json, 'w'), indent=1)


if __name__ == '__main__': main()
