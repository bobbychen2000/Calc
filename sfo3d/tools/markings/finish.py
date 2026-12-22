"""Last step for the taxiway edge lines: nothing on the runways, no bars taken for lines, painted corners closed, ends brought to the runway's edge.
A corner that is painted as a corner stays one (islands): both lines are led on straight to where they meet, if the picture shows paint on the way."""
import math
import numpy as np
from shapely.geometry import LineString, Point, Polygon
from paint import fit, resample
import net as N, corners as K

turn = lambda a, b: math.degrees(math.acos(max(-1.0, min(1.0, float(a @ b) / max(1e-9, float(np.hypot(*a) * np.hypot(*b)))))))
free = lambda r, e: not r.get('closed') and r['ends'][e] is None
out = lambda r, e: r['c'][::-1] if e == 0 else r['c']          # so that end e comes last


def part(r, i, j):
    q = {**r, 'c': r['c'][i:j], 'w': np.asarray(r['w'])[i:j], 'obs': np.asarray(r['obs'])[i:j], 'closed': False, 'ends': [r['ends'][0] if i == 0 and not r.get('closed') and 'ends' in r else None, r['ends'][1] if j == len(r['c']) and not r.get('closed') and 'ends' in r else None]}
    return q


def off_runways(E, w=30.2):
    R = []
    for r in E:
        on = N.rwd(r['c']) < w - 0.4
        if not on.any(): R.append(r); continue
        if r.get('closed'): k = int(np.argmax(on)); r = {**r, 'c': np.roll(r['c'], -k, 0), 'w': np.roll(r['w'], -k), 'obs': np.roll(r['obs'], -k)}; on = np.roll(on, -k)
        i = 0
        while i < len(on):
            j = i
            while j < len(on) and on[j] == on[i]: j += 1
            if not on[i] and j - i > 6: R.append(part(r, i, j))
            i = j
    return R


def no_bars(E):
    """hairpins, and short pieces that stand on another line (bars, chevrons)"""
    R = []
    for r in E:
        c = r['c']; n = len(c)
        if not r.get('closed') and n < 60 and np.hypot(*(c[0] - c[-1])) < 5 and Polygon(c).buffer(0).area < 25: continue
        if not r.get('closed') and n < 40:
            a = [r['ends'][e] is not None and r['ends'][e][2] > 50 for e in (0, 1)]
            if any(a) and all(a[e] or r['ends'][e] is None for e in (0, 1)): continue
        R.append(r)
    return R


def tails(E):
    """a free end that turns more than 55 degrees within the last 9 m has gone onto a bar"""
    k = 0
    for r in E:
        for e in (0, 1):
            if not free(r, e) or len(r['c']) < 24: continue
            q = out(r, e)[::-1]; t = [turn(q[0] - q[i], q[i + 1] - q[i + 6]) for i in range(2, 10)]; i = int(np.argmax(t))
            if t[i] < 55: continue
            i += 3; k += 1; s = part(r, 0, len(r['c']) - i) if e else part(r, i, len(r['c'])); r.update({x: s[x] for x in ('c', 'w', 'obs')})
    return k


def painted(P, a, b):
    c = resample(np.array([a, b]), 0.5)
    if len(c) < 3: return 1.0
    v = N.contrast(P, c, along=0.6); return float((v > 1.5).mean())


def add(r, e, pts, obs):
    f = (lambda v: v[::-1]) if e == 0 else (lambda v: v); r['c'], r['w'], r['obs'] = f(np.vstack([out(r, e), pts])), f(np.r_[f(np.asarray(r['w'])), np.full(len(pts), 0.6)]), f(np.r_[f(np.asarray(r['obs'], bool)), np.full(len(pts), bool(obs))])


def tie(E, i, e, j, f, mid, obs):
    """line i from its end e over the points mid to end f of line j"""
    a = E[i]
    if len(mid): add(a, e, mid, obs)
    if i == j: a['closed'] = True; a['ends'] = [None, None]; return
    b = E[j]; g = (lambda v: v) if f == 0 else (lambda v: v[::-1]); h = (lambda v: v[::-1]) if e == 0 else (lambda v: v)
    c = {**a, 'c': np.vstack([out(a, e), g(b['c'])]), 'w': np.r_[h(np.asarray(a['w'])), g(np.asarray(b['w']))], 'obs': np.r_[h(np.asarray(a['obs'])), g(np.asarray(b['obs']))], 'ways': list(a.get('ways', [])) + list(b.get('ways', [])), 'ends': [a['ends'][1 - e], b['ends'][1 - f]], 'closed': False}
    E[i] = c; del E[j]


def close_corners(P, E, log):
    n = 0
    while True:
        F = [(i, e, out(r, e)) for i, r in enumerate(E) for e in (0, 1) if free(r, e) and len(r['c']) > 9]; best = None
        for x in range(len(F)):
            for y in range(x + 1, len(F)):
                (i, e, p), (j, f, q) = F[x], F[y]; d = q[-1] - p[-1]; g = np.hypot(*d)
                if g > 17 or (i == j and len(p) < 20): continue
                u, v = p[-1] - p[-5], q[-1] - q[-5]; u, v = u / np.hypot(*u), v / np.hypot(*v); D = u[0] * v[1] - u[1] * v[0]; a = turn(u, -v)
                if g < 0.6: s = t = 0.0; X = (p[-1] + q[-1]) / 2
                elif abs(D) < 0.2:                      # one goes on into the other
                    if a > 90 or abs(u[0] * d[1] - u[1] * d[0]) > 1.0 + 0.1 * g: continue
                    s = t = g / 2; X = (p[-1] + q[-1]) / 2
                else: s = (d[0] * v[1] - d[1] * v[0]) / D; t = (d[0] * u[1] - d[1] * u[0]) / D; X = p[-1] + u * s
                if not (-4 < s < 13 and -4 < t < 13): continue
                L = abs(s) + abs(t); on = (max(s, 0) * painted(P, p[-1], X) + max(t, 0) * painted(P, q[-1], X)) / max(1e-6, max(s, 0) + max(t, 0)) if max(s, t) > 0.7 else 1.0
                if on < 0.6: continue
                if best is None or L < best[0]: best = (L, i, e, j, f, s, t, X)
        if best is None: break
        L, i, e, j, f, s, t, X = best; n += 1
        for k, z, l in ((i, e, s), (j, f, t)):          # back to the corner where a line has gone past it
            m = int(math.ceil(max(0.0, -l)))
            if m: q = part(E[k], 0, len(E[k]['c']) - m) if z else part(E[k], m, len(E[k]['c'])); E[k].update({x: q[x] for x in ('c', 'w', 'obs')})
        p, q = out(E[i], e)[-1], out(E[j], f)[-1]; mid = np.vstack([resample(np.array([p, X]), 1.0)[1:] if np.hypot(*(X - p)) > 0.4 else X[None], resample(np.array([X, q]), 1.0)[1:-1] if np.hypot(*(X - q)) > 1.2 else np.zeros((0, 2))]); tie(E, i, e, j, f, mid, True)
    log('corners of edge lines closed: %d' % n)


def last_gaps(P, E, log):
    """what is left: over the paint, with every bend it makes (short straight pieces at an island's nose; past a hold bar)"""
    n = 0; tried = set(); unit = lambda v: v / np.hypot(*v)
    while True:
        F = [(i, e, out(r, e)) for i, r in enumerate(E) for e in (0, 1) if free(r, e) and len(r['c']) > 9]; todo = []; hit = False
        for x, (i, e, p) in enumerate(F):
            for j, f, q in F[x + 1:]:
                d = q[-1] - p[-1]; g = float(np.hypot(*d))
                if not 0.5 < g < 62 or (i == j and len(p) < 40): continue
                if g > 17 and not (i == j and g < 40) and min(unit(p[-1] - p[-5]) @ unit(d), -(unit(q[-1] - q[-5]) @ unit(d))) < 0.45: continue
                todo.append((g, i, e, j, f))
        for g, i, e, j, f in sorted(todo):
            p, q = out(E[i], e), out(E[j], f); key = tuple(np.round(np.r_[p[-1], q[-1]], 1))
            if key in tried or N.rwd(np.array([p[-1], q[-1]])).max() < 34: continue
            tried.add(key); w = K.join_way(P, p, q, max(16.0, float(np.abs(q[-1] - p[-1]).max()) + 8), max(34.0, 0.5 * g + 12))
            if w is None: continue
            L = float(np.hypot(*np.diff(w, axis=0).T).sum())
            if L > (2.0 * g + 4 if g < 17 or i == j else 1.25 * g + 6) or (N.contrast(P, resample(w, 0.5), along=0.6) > 1.5).mean() < 0.6: continue
            tie(E, i, e, j, f, w[1:-1], True); n += 1; hit = True; break
        if not hit: break
    log('gaps closed over the paint: %d' % n)


def walk_on(P, E, log):
    """free ends on over the paint as far as it goes"""
    m = 0; k = 0
    for r in E:
        for e in (0, 1) * 4:
            if not free(r, e) or len(r['c']) < 24 or N.rwd(out(r, e)[-1:])[0] < 31.5: continue
            o = N.contrast(P, out(r, e)[-10:], along=1.0) > 1.5; z = 2 + (int(np.argmax(o[::-1])) if o.any() else 0); q = out(r, e)[:-z]; w = K.walk(P, q, 20.0)      # (from the last painted metre)
            if w is None or len(w) < 5: continue
            o = N.contrast(P, w, along=1.0) > 1.5; z = len(w)
            while z > 1 and not o[z - 1]: z -= 1
            if z < 5 or o[:z].mean() < 0.6: continue
            s = part(r, 0, len(q)) if e else part(r, len(r['c']) - len(q), len(r['c'])); r.update({x: s[x] for x in ('c', 'w', 'obs')}); add(r, e, w[1:z], True); k += 1; m += z - 3
    log('ends led on over the paint: %d, %d m' % (k, m))


def to_runway(P, E, log, w=30.2):
    n = 0
    for r in E:
        for e in (0, 1):
            if not free(r, e) or len(r['c']) < 9: continue
            q = out(r, e); u = q[-1] - q[-6]; u = u / np.hypot(*u); a, b = N.rwd(q[-1:])[0], N.rwd(q[-1:] + u)[0]; v = a - b
            if not (w + 0.3 < a < w + 9 and 0.3 < v <= 1.01): continue
            L = (a - w) / v
            if L > 11: continue
            z = resample(np.array([q[-1], q[-1] + u * L]), 1.0)[1:]; add(r, e, z, painted(P, q[-1], z[-1]) > 0.5); r['ends'][e] = (-1, 0.0, 0.0, 0); n += 1
    log('ends brought to the edge of a runway: %d' % n)


def lead_on_ends(P, C, log):
    """lead-on lines end side by side next to the runway's centre line: a last piece that swings over to the other one is cut off
    and the line led on straight along the runway as far as its paint goes"""
    k = 0; m = 0
    for r in C:
        for e in (0, 1):
            q = out(r, e)[::-1]
            if r.get('closed') or len(q) < 60 or N.rwd(q[:1])[0] > 6: continue
            ax = min(N.RW, key=lambda r: N.nearest(q[0], np.array([r[1], r[1] + r[2] * r[3]]))[0])[2]; off = lambda v: min(turn(v, ax), 180 - turn(v, ax))
            bad = [i for i in range(3, 26) if off(q[max(0, i - 3)] - q[i]) > off(q[i + 4] - q[i + 14]) + 5]
            if not bad: continue
            i = max(bad) + 3; k += 1; s = part(r, 0, len(q) - i) if e else part(r, i, len(q)); r.update({x: s[x] for x in ('c', 'w', 'obs')}); r['ends'][e] = None
            q = out(r, e); u = q[-1] - q[-8]; ax = ax if ax @ u > 0 else -ax; w = q[-1] + ax * np.arange(0, 61)[:, None]; d = np.min([np.array([LineString(o['c']).distance(Point(*x)) for x in w]) for o in C if o is not r and LineString(o['c']).distance(LineString(w)) < 0.6] or [np.full(61, 9.0)], 0)
            v = np.median([N.contrast(P, w + np.array([-ax[1], ax[0]]) * a, along=2.0) for a in (-0.15, 0.0, 0.15)], 0) > 1.5; z = 1
            while z < 60 and v[z:z + 8].mean() > 0.6 and d[z] > 0.6: z += 1
            while z > 1 and not v[z - 1]: z -= 1
            if z > 4: add(r, e, w[1:z], True); m += z - 1
    log('lead-on lines cut where they swing over: %d, %d m led on straight' % (k, m))


def edge_after_all(P, O, C, outline, bars):
    """lines from the runway's edge out to the hold line and beyond, away from every centre line: edges of a connector although the outline runs elsewhere"""
    H = [LineString(r['c']) for r in C]; A = []
    for r in O:
        c = r['c']; d = N.rwd(c); g = LineString(c)
        if len(c) < 20 or np.median(N.contrast(P, c, along=1.0)) < 12 or min(h.distance(g) for h in H) < 5: continue
        if d.min() < 34 and 46 < d.max() < 120 or N.dist_all(c, outline) < 20 and len(bars(P, [r])) >= 2: r['c'] = fit(c, c, np.maximum(np.asarray(r['w'], float), 0.05), 14.0); A.append(r)
    return A, [r for r in O if not any(r is a for a in A)]


def run(P, E, log):
    E = no_bars(off_runways(E)); k = tails(E); log('ends that had turned onto a bar: %d' % k); close_corners(P, E, log); last_gaps(P, E, log); walk_on(P, E, log); close_corners(P, E, log); last_gaps(P, E, log); to_runway(P, E, log); return no_bars([r for r in E if len(r['c']) >= 20 or all(x is not None for x in r['ends'])])
