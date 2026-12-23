#!/usr/bin/env python3
"""Corrections from the independent check of the drawn lines, on top of build_markings.py -> data/sfo_markings.json / .js

  python3 tools/markings/build_markings.py && python3 tools/markings/mend.py      (once after every build; a second run finds its work done and changes nothing)

Every entry was found by comparing the lines with USDA NAIP 2024 at 5-14 pixels a metre. The points are read off the picture to about 0.5 m and only say
where to look: the line itself is then followed on the paint and smoothed as in build_markings.py. Stretches without visible paint are kept as `inf`.
"""
import json, math, os, sys
import numpy as np
from scipy.interpolate import CubicSpline
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from paint import ROOT, Paint, arc, fit, resample, tangents, thin
import net as N
from build_markings import stripes

DATA = os.path.join(ROOT, 'data'); F = os.path.join(DATA, 'sfo_markings')

# a line that stops although the paint goes on: where it ends now, the way on, how it ends (None free, 'meets' the line there at an angle, 'runs into' it,
# 'runway' at the white edge line), metres of the old end that are drawn again, shortest wave kept (m)
ON = [
    ('centre', (-1694.0, -24.8), [(-1698.3, -23.3), (-1706.3, -23.1), (-1713, -23.9), (-1721, -26.4), (-1726.3, -29.3), (-1733, -33.6), (-1738.3, -38.7), (-1743, -44.7), (-1746.3, -50), (-1748, -54.7)], 'meets', 6, 8),
    ('centre', (-1202.7, 79.6), [(-1199.6, 87.8), (-1196.5, 96.5), (-1193.5, 103.5), (-1190.5, 111.5)], None, 6, 10),
    ('centre', (-1073.5, -10.4), [(-1072.7, -4.2), (-1073.5, 1.9), (-1075.8, 8.1), (-1076.3, 13), (-1075, 18), (-1071.2, 28), (-1068.8, 35.8), (-1067.3, 40.4)], None, 6, 9),
    ('centre', (-1119.9, 5.0), [(-1121, -3.5), (-1119.5, 5), (-1116.5, 14.5), (-1110.4, 32)], None, 11, 14),
    ('centre', (-862.7, -127.5), [(-867.3, -129.8), (-873, -134.2), (-878.1, -138.8), (-883.8, -145), (-887.5, -154.4), (-889, -158.8)], 'meets', 6, 9),
    ('centre', (-844.6, -82.5), [(-831.3, -74.8), (-817.5, -67.3)], None, 6, 30),
    ('centre', (-1089.2, -353.1), [(-1091.7, -357.8), (-1095, -362.8)], 'meets', 6, 9),
    ('centre', (-1115.4, -307.1), [(-1121.1, -301.1), (-1123.9, -296.7)], 'runs into', 6, 9),
    ('centre', (-642.4, -120.5), [(-644.9, -126.4), (-648, -129.4)], 'meets', 6, 7),
    ('edge', (-932.9, -430.7), [(-931.1, -433.9), (-929.4, -438.9), (-928.3, -443.3), (-927.8, -448.9), (-927.8, -454.4), (-928.3, -460.0)], 'runway', 6, 9),
    ('leadin', (-1213.2, -281.3), [(-1203.5, -301.5), (-1195.7, -317.9), (-1186.6, -335.0), (-1171.4, -363.0)], None, 6, 30),
    ('centre', (-1381.0, -1918.0), [(-1373.3, -1923.7), (-1361.7, -1931.2), (-1357.5, -1933.4)], None, 6, 30),
    # lead-on lines that changed over the runway centre line to the line on its other side
    ('centre', (-665.9, -616.0), [(-698.0, -636.0), (-694.6, -633.9)], None, 42, 14),
    ('centre', (907.5, 214.3), [(932.0, 223.6), (927.5, 221.3)], 'runs into', 32, 14),
    ('centre', (937.5, 230.6), [(941.0, 233.0), (943.0, 235.5)], 'runs into', 4, 12),
    ('centre', (-1529.1, -1070.6), [(-1513.5, -1066.4), (-1530.4, -1074.5)], 'runs into', 24, 25),
    ('centre', (-443.1, 1280.4), [(-456.9, 1311.0), (-451.9, 1301.0), (-446.2, 1290.4), (-440.6, 1280.4)], None, 47, 25),
    ('centre', (-456.6, 1304.6), [(-448.6, 1290.0), (-443.1, 1280.4)], None, 6, 25),
]
# a new line: its points; True: closed, 'runway': its end at the white edge line, a number: shortest wave kept (m); corners (kept sharp)
NEW = [
    ('centre', [(-1519.7, -1066.1), (-1511.0, -1061.8), (-1493.5, -1052.4), (-1487.0, -1048.5)], 60.0, ()),
    ('centre', [(-1161.2, 34.1), (-1147.8, 41.6), (-1138.8, 47.1), (-1135, 50.3), (-1125, 59), (-1115.6, 67.5), (-1108.1, 73.5)], False, ()),
    ('centre', [(-1169.3, 72.2), (-1160.4, 81.2), (-1148.1, 95.8), (-1138.8, 107.3)], False, ()),
    ('edge', [(-904.8, -402.8), (-902, -408.3), (-898.1, -413.9), (-893.9, -418.3), (-889.2, -421.7), (-884.8, -423.6), (-878.1, -424.8), (-870.3, -425.2), (-862.6, -424.9), (-857, -424.1), (-852.6, -423.1)], 'runway', ()),
    ('edge', [(-1541.9, -140.2), (-1515.2, -148.6), (-1529.7, -134.1)], True, (0, 1, 2)),
    ('edge', [(-1477.0, -152.3), (-1473.0, -149.9), (-1472.7, -145.5), (-1477.3, -136.8), (-1481.5, -134.4), (-1485.5, -136.9), (-1485.6, -141.4), (-1481.2, -149.8)], True, ()),
]
# bars that begin in the corner of an island (stripes() looks beside straight edges only): from, to
BARS = [((-1541.4, -140.2), (-1534.2, -139.9)), ((-1529.7, -134.4), (-1531.4, -141.3))]
# a line that goes on without paint: cut there, keeping the side of the second point
CUT = [('edge', (107.4, -316.7), (110.2, -335)), ('edge', (402.3, -253.0), (402, -245)), ('centre', (-730.8, -83.3), (-712, -73)), ('leadin', (-1076.4, -314.4), (-1072, -275)),
    ('centre', (-283.9, 129.9), (-250, 98))]            # taxiway J begins at B: what came before belongs to the old J (below)
# no line there: a red safety line, a second line beside a stand's own that wanders off along its stop marks, and the old taxiway J between A and B: painted
# in the picture of May 2024, taken away since (data/sfo_details.json centerlineRetired: OSM changeset 189525528; an island on FAA AL-375 cycle 2611)
GONE = [('centre', (-1583.7, -14.7)), ('centre', (-824.0, -79.6)), ('centre', (-328.8, 178.2))]
# straight between two places: the paint is hidden (an airliner stands on it), the line had bent round it
STRAIGHT = [('centre', (-1085.5, -685.2), (-1009.0, -688.4))]
# the tip of an island where the line had followed a bar: its corners, in the order of the line
TIP = [((-631.2, -170.5), (-636.7, -165.0), (-638.4, -157.1))]
# two islands that are one today, with the inferred ground between them (data/sfo_paint.js, `src` inferred: the old J on FAA AL-375 cycle 2611)
JOINED = [((-344.1, 113.1), (-302.3, 176.7))]
# an island that reached across a taxiway built after the picture: it ends at that taxiway's edge (inferred). A point of its outline, the taxiway's ref, half its width
SHORT = [((-366.2, 279.1), 'W', 11.6)]
# a stand's second line that had been bent onto the first: along its own paint instead. Where it ends now, its way from the line it leaves
MOVED = [('centre', (-915.1, 0.2), [(-911.9, -66.9), (-913.7, -63.0), (-913.5, -58.8), (-911.9, -52.5), (-912.9, -42.5), (-914, -35), (-915.5, -26), (-916.8, -17.8), (-918, -11.8), (-920, 0.7)])]
# a stand's line drawn beside the painted one that the network has: it begins where that one ends
AFTER = [('E4', (-739.4, 88.5))]
# the rest of a hold line that data/sfo_details.json has only as far as the taxiway edge: from, to
HOLDS = [((-917.0, -406.0), (-898.1, -396.9), '10R/28L')]


def seen(P, c): v = N.contrast(P, c, along=1.5); return np.convolve(np.pad((v > 2.5).astype(float), 3, mode='edge'), np.ones(7) / 7, 'valid') > 0.5


def on_line(P, c, w0, Lc=8.0, half=(1.6, 0.9), ends=(50.0, 50.0), closed=False):
    """c (1 m steps) onto the paint; w0 > 0: a point that stays where it is, with this weight"""
    for h in half:
        off, pk = P.follow(c, half=h); t = tangents(c); n = np.stack([-t[:, 1], t[:, 0]], 1); w = np.clip((pk - 3) / 15, 0, 1); q = c + n * off[:, None]; k = w0 > 0
        q[k] = c[k]; w[k] = w0[k]; q = np.where(w[:, None] > 0, q, c); g = c; v = w
        for _ in range(4): g = fit(c, q, np.maximum(v, 0.01), Lc, ends=ends, closed=closed); r = ((q - g) * n).sum(1); v = np.where(k, w, w / (1 + (r / 0.25) ** 2))
        c = g
    return c


def curve(c, closed=False):
    """the curve through the points (1 m apart), 0.25 m steps, from corner to corner"""
    c = np.vstack([c, c[:1]]) if closed else c; c = c[np.r_[True, np.hypot(*np.diff(c, axis=0).T) > 0.05]]; d = np.diff(c, axis=0); t = np.degrees(np.abs(np.arctan2(d[:-1, 0] * d[1:, 1] - d[:-1, 1] * d[1:, 0], (d[:-1] * d[1:]).sum(1)))); K = [0] + [i + 1 for i in np.flatnonzero(t > 32)] + [len(c) - 1]; out = [c[:1]]
    for i, j in zip(K[:-1], K[1:]):
        q = c[i:j + 1]; v = arc(q); out += [CubicSpline(v, q, bc_type='periodic' if closed and len(K) == 2 else 'natural')(np.linspace(0, v[-1], int(v[-1] / 0.25) + 2)[1:-1]) if len(q) > 3 else q[1:-1], c[j:j + 1]]
    return np.vstack(out)


def entry(P, c, old=None, closed=False):
    ob = seen(P, resample(c, 1.0)); inf = []; i = 0
    while i < len(ob):
        j = i
        while j < len(ob) and not ob[j]: j += 1
        if j - i > 3: inf.append([i, j - 1])
        i = max(j, i + 1)
    d = {'pts': [[round(float(x), 3), round(float(z), 3)] for x, z in thin(curve(c, closed), 0.005)], 'obs': round(float(ob.mean()), 2)}
    if inf: d['inf'] = inf
    for k in ('ref', 'osm'):
        if old and k in old: d[k] = old[k]
    if closed: d['closed'] = True
    return d


class Lines:
    def __init__(self, J): self.J = J; self.lead = J['leadin']
    def items(self, kind): return list(self.lead.items()) if kind == 'leadin' else list(enumerate(self.J[kind]))
    def pts(self, kind, l): return np.array(l if kind == 'leadin' else l['pts'], float)
    def near(self, kind, p, most=0.6, but=None):
        """the line that runs past p: (key, points, place along it in points, distance)"""
        best = (most, None)
        for k, l in self.items(kind):
            if but is not None and k == but: continue
            c = self.pts(kind, l); d, s, _ = N.nearest(np.array(p, float), c)
            if d < best[0]: best = (d, (k, c, s))
        return best[1]
    def end(self, kind, p):
        """the line that ends at p, turned so that it ends there: (key, points, was it turned)"""
        for k, l in self.items(kind):
            c = self.pts(kind, l)
            for e in (0, -1):
                if np.hypot(*(c[e] - p)) < 0.3: return k, c[::-1] if e == 0 else c, e == 0
    def put(self, P, kind, k, c):
        if kind == 'leadin': self.lead[k] = entry(P, c)['pts']; self.J['leadinObs'][k] = entry(P, c)['obs']
        else: self.J[kind][k] = entry(P, c, self.J[kind][k], self.J[kind][k].get('closed'))


def into(L, kind, k, c, p):
    """the last metres run into the line that passes p, tangent: a few of its points, the way c was going"""
    a = [q for q in ([L.near('centre', p, 5.0, k if kind == 'centre' else None), L.near('leadin', p, 5.0)] if kind != 'edge' else [L.near('edge', p, 5.0, k)]) if q]
    _, g, s = min(a, key=lambda q: N.nearest(np.array(p, float), q[1])[0]); g = resample(g, 1.0); i = int(np.hypot(*(g - p).T).argmin()); u = g[min(len(g) - 1, i + 2)] - g[max(0, i - 2)]
    d = 1 if u @ (np.array(p) - c[0]) > 0 else -1; j = np.arange(i + 5 * d, i + 14 * d, d); return g[j[(j >= 0) & (j < len(g))]]


def to_runway(c):
    """straight on to the white edge line, or cut there"""
    d = N.rwd(c); i = np.flatnonzero((d < 30.15) & (np.arange(len(c)) > len(c) - 15))
    if len(i): return c[:i[0]]
    u = (c[-1] - c[-4]) / np.hypot(*(c[-1] - c[-4])); return np.vstack([c] + [c[-1:] + u * s for s in np.arange(0.5, 12, 0.5) if N.rwd((c[-1] + u * s)[None])[0] > 30.6])


def main():
    J = json.load(open(F + '.json')); P = Paint(); L = Lines(J); n = 0; fresh = []; log = lambda *a: print(*a, flush=True)
    for kind, p, way, how, back, Lc in ON:
        r = L.end(kind, np.array(p))
        if r is None: log('done before:', kind, p); continue
        k, c, turned = r; c = resample(c, 1.0); m = max(0, len(c) - back - 9); head = c[:m]; q = [c[m:len(c) - back], np.array(way, float)]
        if how == 'meets':          # straight on to the line, a few metres at most
            g = L.near('centre', way[-1], 9.0, k)[1]; u = q[1][-1] - q[1][-2]; u = u / np.hypot(*u); d = np.array([N.nearest(q[1][-1] + u * s, g)[0] for s in np.arange(0, 12, 0.1)]); s = 0.1 * (np.argmax(d < 0.15) if (d < 0.15).any() else d.argmin()); q.append(N.nearest(q[1][-1] + u * s, g)[2][None])
        if how == 'runs into': g = into(L, kind, k, q[1], way[-1]); q.append(g)
        q = resample(np.vstack(q), 1.0); w = np.zeros(len(q)); w[:4] = 20.0
        if how == 'runs into': w[-(len(g) - 1):] = 20.0
        q = on_line(P, q, w, Lc=Lc, ends=(50.0, 50.0 if how else 1.0))
        if how == 'runs into': q = q[:-max(1, len(g) - 5)]
        if how == 'meets': e = N.nearest(q[-1], g); q[-1] = e[2]
        if how == 'runway': q = to_runway(q)
        c = np.vstack([head, q]); L.put(P, kind, k, c[::-1] if turned else c); n += 1; log('led on: %s to %.1f, %.1f' % (kind, *c[-1]))
        if kind == 'edge': fresh.append(k)
    for kind, way, how, corners in NEW:
        way = np.array(way, float); r = L.near(kind, way[len(way) // 2], 2.0)
        if r: log('done before: new', kind, way[0]); continue
        if corners:                             # straight sides between painted corners
            V = np.vstack([way, way[:1]]); S = []
            for a, b in zip(V[:-1], V[1:]): c = resample(np.array([a, b]), 0.5); off, pk = P.peaks(c, np.zeros(len(c)), win=0.9); t = tangents(c); q = c + np.stack([-t[:, 1], t[:, 0]], 1) * off[:, None]; q = q[4:-4][pk[4:-4] > 5]; o = q.mean(0); u = np.linalg.svd(q - o)[2][0]; S.append((o, u))
            c = [np.linalg.solve(np.stack([S[i - 1][1], -S[i][1]], 1), S[i][0] - S[i - 1][0])[0] * S[i - 1][1] + S[i - 1][0] for i in range(len(S))]; c = np.array(c); assert np.hypot(*(c - way).T).max() < 2.0, c
            c = np.vstack([np.linspace(c[i], c[(i + 1) % len(c)], 9)[:-1] for i in range(len(c))])
        else:
            closed = how is True; c = resample(way, 1.0, closed); c = fit(c, c, np.ones(len(c)), 6.0, closed=closed) if closed else fit(c, c, np.ones(len(c)), 6.0, ends=(5, 5)); c = on_line(P, c, np.zeros(len(c)), Lc=6.0 if closed else how if isinstance(how, float) else 9.0, ends=(0, 0) if closed else (1, 1), closed=closed)
        if how == 'runway': c = to_runway(c)
        J[kind].append(entry(P, c, closed=how is True)); n += 1; log('new: %s at %.1f, %.1f, %.0f m, paint %.0f %%' % (kind, *c[0], arc(c)[-1], 100 * J[kind][-1]['obs']))
        if kind == 'edge': fresh.append(len(J[kind]) - 1)
    for kind, p, keep in CUT:
        r = L.near(kind, p, 1.5)
        if r is None: log('done before: cut', p); continue
        k, c, s = r; i = N.nearest(np.array(keep, float), c)[1]; f = N.nearest(np.array(p, float), c)[2]; c2 = np.vstack([c[:int(math.floor(s)) + 1], f]) if i < s else np.vstack([f, c[int(math.floor(s)) + 1:]])
        if arc(c)[-1] - arc(c2)[-1] < (4.5 if kind == 'edge' else 0.5): log('done before: cut', p); continue
        if kind == 'edge': c2 = to_runway(resample(c2, 1.0)) if i < s else to_runway(resample(c2, 1.0)[::-1])[::-1]
        L.put(P, kind, k, c2); n += 1; log('cut: %s at %.1f, %.1f, %.0f m less' % (kind, *f, arc(c)[-1] - arc(c2)[-1]))
    for kind, a, b in STRAIGHT:
        k, c, _ = L.near(kind, a, 1.5); c = resample(c, 1.0); i, j = sorted(int(round(N.nearest(np.array(q, float), c)[1])) for q in (a, b)); w = np.ones(len(c)) * 4; w[i:j + 1] = 0; q = np.arange(i - 50, j + 51); q = q[(q >= 0) & (q < len(c))]
        e = c[q].copy(); e[w[q] == 0] = np.stack([np.interp(q[w[q] == 0], [i, j], [c[i, x], c[j, x]]) for x in (0, 1)], 1); g = fit(e, e, np.maximum(w[q], 0.0005), 45.0, ends=(80, 80)); move = np.hypot(*(g - c[q]).T).max()
        if move < 0.8: log('done before: straight', a); continue
        c[q] = g; L.put(P, kind, k, c); n += 1; log('straight between %s and %s: moved up to %.1f m' % (a, b, move))
    for V in TIP:
        V = np.array(V); k, c, _ = L.near('edge', V[0], 1.5); c = resample(c, 1.0, bool(J['edge'][k].get('closed')))
        if J['edge'][k].get('closed'): c = np.roll(c, len(c) // 2 - int(np.hypot(*(c - V[1]).T).argmin()), axis=0)      # the seam on the far side
        i, j = (int(np.hypot(*(c - q).T).argmin()) for q in (V[0], V[-1]))
        if min(np.hypot(*(np.array(J['edge'][k]['pts']) - V[1]).T)) < 0.3: log('done before: tip', V[1]); continue
        if i > j: V, i, j = V[::-1], j, i
        L.put(P, 'edge', k, np.vstack([c[:i - 3]] + [np.linspace(a, b, 9)[:-1] for a, b in zip(V[:-1], V[1:])] + [V[-1:], c[j + 4:]])); n += 1; log('tip of an island at %.1f, %.1f' % tuple(V[1]))
    for kind, p, way in MOVED:
        r = L.end(kind, np.array(p))
        if r is None: log('done before: moved', p); continue
        k, c, turned = r; c = resample(c, 1.0); q = resample(np.vstack([c[:1], way]), 1.0); w = np.zeros(len(q)); w[0] = 20.0; q = on_line(P, q, w, Lc=8.0, half=(1.2, 0.8), ends=(50.0, 1.0)); L.put(P, kind, k, q[::-1] if turned else q); n += 1; log('onto its own paint: %s from %.1f, %.1f' % (kind, *q[0]))
    for s, p in AFTER:
        c = resample(np.array(J['leadin'][s], float), 1.0); r = L.end('centre', np.array(p))
        if r is None or np.hypot(*(c[0] - p)) < 1.0: log('done before: after', s); continue
        g = resample(r[1], 1.0); i = int(N.nearest(np.array(p, float), c)[1]) + 14; q = np.vstack([g[-6:], c[i:]]); m = 5; q = resample(q, 1.0); w = np.full(len(q), 0.02); w[:6] = 20.0; w[12:] = 1.0; q = fit(q, q, w, 14.0, ends=(50, 50))[m:]; L.put(P, 'leadin', s, q); n += 1; log('stand line begins where the painted one ends:', s)
    for a, b, rw in HOLDS:
        if any(np.hypot(*(np.array(h['b']) - b)) < 1.5 for h in J['holds']): log('done before: hold', a); continue
        near = min(json.load(open(os.path.join(DATA, 'sfo_details.json')))['holds'], key=lambda h: min(np.hypot(*(np.array(h[e]) - a)) for e in 'ab')); e = min('ab', key=lambda e: np.hypot(*(np.array(near[e]) - a))); a = np.array(near[e], float); u = np.array(near[e]) - np.array(near['b' if e == 'a' else 'a']); u = u / np.hypot(*u); b = a + u * float((np.array(b) - a) @ u); m = (a + b) / 2
        r2 = lambda v: [round(float(x), 2) for x in v]; J['holds'].append({'p': r2(m), 'a': r2(a), 'b': r2(b), 'dir': near['dir'], 'rwy': rw, 'twy': near.get('twy'), 'w': round(float(np.hypot(*(b - a))), 1), 'dist': near['dist'], 'src': 'naip', 'kind': 'runway', 'part': 'the rest of the hold line that ends at a'}); n += 1; log('hold line on to %.1f, %.1f' % tuple(b))
    for kind, p in GONE:
        r = L.near(kind, p, 0.8)
        if r is None: log('done before: gone', p); continue
        del J[kind][r[0]]; n += 1; log('taken out: %s at %.1f, %.1f, %.0f m' % (kind, *p, arc(r[1])[-1]))
    if fresh:
        E = [{'c': resample(np.array(J['edge'][k]['pts'], float), 1.0), 'closed': False} for k in fresh]; B = np.array([[b[0] + b[2] * b[4] / 2, b[1] + b[3] * b[4] / 2] for b in J['bars']])
        add = [b for b in stripes(P, E) if np.hypot(*(B - [b[0] + b[2] * b[4] / 2, b[1] + b[3] * b[4] / 2]).T).min() > 2.0]; J['bars'] += add; log('bars added: %d' % len(add), [b[:2] for b in add])
    for a, b in BARS:
        a, b = np.array(a), np.array(b); l = float(np.hypot(*(b - a))); u = (b - a) / l
        if min(np.hypot(q[0] + q[2] * q[4] / 2 - (a + b)[0] / 2, q[1] + q[3] * q[4] / 2 - (a + b)[1] / 2) for q in J['bars']) > 2.0: J['bars'].append([round(float(x), 3) for x in (*a, *u, l)]); n += 1; log('bar at %.1f, %.1f' % tuple(a))
    from shapely.geometry import LineString, Point, Polygon
    from shapely.ops import unary_union
    def reshape(k, R, old):         # an island's new outline R (the painted parts of the old ones stay where they are), without the bars that stood on what is gone
        c = resample(np.array(R.exterior.coords), 1.0, True); d = np.min([np.abs([o.exterior.distance(Point(*q)) for q in c]) for o in old], 0); c = fit(c, c, np.where(d < 0.4, 4.0, 0.02), 9.0, closed=True); L.put(P, 'edge', k, c); R = Polygon(c)
        out = [b for b in J['bars'] if (lambda a, m: any(o.buffer(1).contains(m) for o in old) and not (R.contains(m) and R.exterior.distance(a) < 1.5))(Point(b[0], b[1]), Point(b[0] + b[2] * b[4] / 2, b[1] + b[3] * b[4] / 2))]; J['bars'] = [b for b in J['bars'] if b not in out]; return len(out)
    for a, b in JOINED:
        i, j = (L.near('edge', q, 1.5)[0] for q in (a, b))
        if i == j: log('done before: joined', a); continue
        t = open(os.path.join(DATA, 'sfo_paint.js')).read(); t = json.loads(t[t.index('PAINT = ') + 8:].rstrip().rstrip(';')); E = [Polygon(J['edge'][k]['pts']) for k in (i, j)]
        G = [Polygon(p[0] if isinstance(p[0][0], list) else p).buffer(0) for p, s in zip(t['polys'], t['src']) if s.startswith('inferred')]; G = [g.buffer(2.5).simplify(1.0).buffer(-1.5) for g in G if all(g.distance(e) < 3 for e in E)]; assert G
        R = unary_union(E + G).buffer(20, quad_segs=16).buffer(-25, quad_segs=16).buffer(5, quad_segs=16); m = reshape(i, R, E); del J['edge'][j]; n += 1; log('two islands in one at %.1f, %.1f: %.0f m2, %d bars less' % (*a, R.area, m))
    for a, ref, w in SHORT:
        k = L.near('edge', a, 3.0)[0]; E = Polygon(J['edge'][k]['pts']); W = min((LineString(l['pts']) for l in J['centre'] if l.get('ref') == ref), key=lambda l: l.distance(E))
        if W.distance(E) > w - 0.5: log('done before: short', a); continue
        R = max(getattr(E.difference(W.buffer(w)), 'geoms', [E.difference(W.buffer(w))]), key=lambda g: g.area).buffer(-6, quad_segs=16).buffer(6, quad_segs=16); m = reshape(k, R, [E]); n += 1; log('island ends at taxiway %s, %.1f, %.1f: %.0f m2 less, %d bars less' % (ref, *a, E.area - R.area, m))
    if not n: return log('nothing to do')
    km = lambda L_: round(sum(arc(np.array(c, float))[-1] for c in L_) / 1000, 1); J['km'] = {'centre': km(l['pts'] for l in J['centre']), 'edge': km(l['pts'] for l in J['edge']), 'leadin': km(J['leadin'].values())}
    J['built_by'] = 'tools/markings/build_markings.py, tools/markings/mend.py'; t = json.dumps(J, separators=(',', ':')); head = open(F + '.js').read().split('export const', 1)[0]
    open(F + '.json', 'w').write(t); open(F + '.js', 'w').write(head + 'export const SFO_MARKINGS = ' + t + ';\n'); log('%d corrections written' % n)


if __name__ == '__main__': main()
