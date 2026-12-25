"""Evidence for hangar doors in the laser points -> work_heights/doors_raw.json: ledges in front of a facade (the fold line and truss of a
closed bi-fold door, or an open door), measured along every facade of every hangar. objects.py finds the rails of sliding doors.
usage: python3 -I doors.py"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *   # noqa: F403
from ground import bil
from shapely.geometry import Polygon, Point
from shapely.ops import unary_union
from shapely import contains_xy


def facade(r, k, P, h, eave, cen, others, tall=True):
    a, c = r[k], r[(k + 1) % len(r)]; L = float(np.hypot(*(c - a))); u = (c - a) / L; n = np.array([-u[1], u[0]]); o = 1 if (cen - a) @ n < 0 else -1; s = (P['x'] - a[0]) * u[0] + (P['z'] - a[1]) * u[1]; d = ((P['x'] - a[0]) * n[0] + (P['z'] - a[1]) * n[1]) * o; m = (s > 0) & (s < L) & (d > 0.3) & (d < 7.0) & (h > 1.7) & (h < eave - 0.55); m[m] = ~contains_xy(others, P['x'][m], P['z'][m]); return a, u, n * o, L, s[m], d[m], h[m], P['nret'][m]


def runs(s, L, gap=1.2, step=0.5):
    b = np.zeros(int(L / step) + 1, bool); v, c = np.unique((s / step).astype(int), return_counts=True); b[v[c >= 2]] = True; out = []; i = 0
    while i < len(b):
        if b[i]:
            j = i; last = i
            while j < len(b) and (j - last) * step <= gap:
                if b[j]: last = j
                j += 1
            out.append((i * step, min(L, (last + 1) * step))); i = last + 1
        else: i += 1
    return out


def main():
    G = np.load(os.path.join(WORK, 'ground1m.npz'))['g']; B = json.load(open(os.path.join(WORK, 'buildings_raw.json'))); out = []; polys = {b['id']: unary_union([Polygon(p['ring']).buffer(0.3) for p in b['parts']]) for b in B if b.get('parts')}
    for b in B:
        if not b.get('parts') or 'hangar' not in b['kind'] and b['id'] not in ('osm:way/204801541', 'osm:way/204802917', 'osm:way/204802918', 'osm:way/204802919', 'osm:way/204800995'): continue
        p = b['parts'][0]; r = np.array(p['ring']); q = Polygon(r); x0, z0, x1, z1 = q.buffer(9).bounds; P = load_points(x0, z0, x1, z1); h = P['y'] - bil(G, WIN[0], WIN[1], 1.0, P['x'], P['z']); eave = min(p['roof']['eave_h']); others = unary_union([g for i, g in polys.items() if i != b['id']] + [Polygon(t['ring']).buffer(0.3) for t in b['parts'][1:]]); cen = np.array(q.centroid.coords[0])
        for k in range(len(r)):
            if np.hypot(*(r[(k + 1) % len(r)] - r[k])) < 9: continue
            a, u, n, L, s, d, hh, nr = facade(r, k, P, h, eave, cen, others)
            if len(s) < 25: continue
            hb = np.arange(1.7, eave, 0.25); cnt = np.array([len(np.unique((s[(hh >= v) & (hh < v + 0.5) & (d < 2.2)] / 0.5).astype(int))) for v in hb]) * 0.5 / L   # share of the facade with points in a 0.5 m high band
            t = int(np.argmax(cnt)); v = hb[t]; m = (hh >= v - 0.15) & (hh < v + 0.65)
            if cnt[t] < 0.16: continue
            R = []
            for s0, s1 in runs(s[m], L):
                w = m & (s >= s0) & (s <= s1)
                if s1 - s0 < 2.5 or w.sum() < 10: continue
                R.append({'from': round(s0, 1), 'to': round(s1, 1), 'h': round(float(np.median(hh[w])), 2), 'spread': round(float(np.percentile(hh[w], 90) - np.percentile(hh[w], 10)), 2), 'reach': round(float(np.percentile(d[w], 95)), 2), 'one_return_share': round(float((nr[w] == 1).mean()), 2), 'points': int(w.sum())})
            if R: out.append({'building': b['id'], 'name': b.get('name'), 'edge': k, 'from_corner': [round(float(x), 2) for x in a], 'along': [round(float(x), 4) for x in u], 'faces_hdg': round(math.degrees(math.atan2(n[0], -n[1])) % 360), 'facade_len': round(L, 1), 'eave_h': eave, 'share': round(float(cnt[t]), 2), 'ledges': R})
    dump(os.path.join(WORK, 'doors_raw.json'), out)
    for o in out: print(o['name'] or o['building'], 'faces', o['faces_hdg'], 'len', o['facade_len'], 'eave', o['eave_h'], 'share', o['share'], [(l['from'], l['to'], 'h', l['h'], 'sp', l['spread'], 'reach', l['reach'], '1r', l['one_return_share'], l['points']) for l in o['ledges']][:9])


if __name__ == '__main__': main()
