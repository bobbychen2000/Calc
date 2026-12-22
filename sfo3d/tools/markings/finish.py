"""Last step for the taxiway edge lines: nothing on the runways, no bars taken for lines, painted corners closed, ends brought to the runway's edge.
A corner that is painted as a corner stays one (islands): both lines are led on straight to where they meet, if the picture shows paint on the way."""
import math
import numpy as np
from shapely.geometry import LineString, Point, Polygon
from paint import fit, resample, tangents
from shapely.strtree import STRtree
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
            a = [r['ends'][e] is not None and r['ends'][e][2] > 35 for e in (0, 1)]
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
                if on < (0.4 if L < 9 else 0.6): continue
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
            tried.add(key); W = []
            for back in (0, 4, 8):                  # (the last metres of an end may already point the wrong way)
                a, b = p[:len(p) - back], q[:len(q) - back]
                if min(len(a), len(b)) < 9: continue
                h = float(np.hypot(*(a[-1] - b[-1]))); w = K.join_way(P, a, b, max(16.0, float(np.abs(b[-1] - a[-1]).max()) + 8), max(34.0, 0.5 * h + 12))
                if w is None or len(w) < 2: continue
                L = float(np.hypot(*np.diff(w, axis=0).T).sum()); on = float((N.contrast(P, resample(w, 0.5), along=0.6) > 1.5).mean())
                if L > (2.0 * h + 4 if h < 17 or i == j else 1.25 * h + 6) or on < 0.6 or not LineString(np.vstack([a[-12:-1], w, b[-12:-1][::-1]])).is_simple: continue
                W.append((L * (1.6 - on) + 0.5 * back, back, w))
            if not W: continue
            _, back, w = min(W, key=lambda v: v[0])
            if back:
                for k, z in ((i, e), (j, f)): y = part(E[k], 0, len(E[k]['c']) - back) if z else part(E[k], back, len(E[k]['c'])); E[k].update({x: y[x] for x in ('c', 'w', 'obs')})
            tie(E, i, e, j, f, w[1:-1], True); n += 1; hit = True; break
        if not hit: break
    log('gaps closed over the paint: %d' % n)


def walk_on(P, E, log):
    """free ends on over the paint as far as it goes"""
    m = 0; k = 0
    for r in E:
        others = STRtree([LineString(o['c']) for o in E if o is not r])
        for e in (0, 1) * 4:
            if not free(r, e) or len(r['c']) < 24 or N.rwd(out(r, e)[-1:])[0] < 31.5: continue
            o = N.contrast(P, out(r, e)[-10:], along=1.0) > 1.5; z = 2 + (int(np.argmax(o[::-1])) if o.any() else 0); q = out(r, e)[:-z]; w = K.walk(P, q, 20.0)      # (from the last painted metre)
            if (w is None or len(w) < 5) and N.rwd(q[-1:])[0] < 75:        # faint paint on the last metres to a runway: without a corner, and only towards it
                w = K.walk(P, q, 20.0, 1.8)
                if w is not None and (len(w) < 8 or N.rwd(w[-1:])[0] > N.rwd(q[-1:])[0] - 4 or (lambda t: (t[4:] * t[:-4]).sum(1).min())(tangents(np.vstack([q[-6:-1], w]))) < math.cos(math.radians(50))): w = None
            if w is None or len(w) < 5: continue
            o = N.contrast(P, w, along=1.0) > 1.5; z = len(w)
            while z > 1 and not o[z - 1]: z -= 1
            v = N.contrast(P, q[-30:], along=2.0); near = [others.query(Point(*x).buffer(1.3), predicate='intersects').size > 0 or (len(q) > 30 and np.hypot(*(q[:-15] - x).T).min() < 1.3) for x in w[2:z]]; meets = any(near)
            if meets: z = min(z, 3 + int(np.argmax(near)))       # up to the line it runs into
            if z < 5 or o[:z].mean() < 0.6 or np.median(N.contrast(P, w[:z], along=2.0)) < 0.4 * np.median(v) or not LineString(np.vstack([q[-12:-1], w[:z]])).is_simple: continue
            s = part(r, 0, len(q)) if e else part(r, len(r['c']) - len(q), len(r['c'])); r.update({x: s[x] for x in ('c', 'w', 'obs')}); add(r, e, w[1:z], True); k += 1; m += z - 3
            if meets: break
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


def tidy(E):
    """steps of a few centimetres and points that go back (where two pieces were put together)"""
    for r in E:
        while len(r['c']) > 9:
            c = r['c']; d = np.diff(c, axis=0); l = np.hypot(*d.T); t = np.degrees(np.abs(np.arctan2(d[:-1, 0] * d[1:, 1] - d[:-1, 1] * d[1:, 0], (d[:-1] * d[1:]).sum(1)))); bad = np.flatnonzero((l < 0.35)); back = np.flatnonzero((t > 100) & (np.minimum(l[:-1], l[1:]) < 0.8) | (t > 160))
            if not len(bad) and not len(back): break
            i = int(back[0]) + 1 if len(back) else min(max(int(bad[0]), 1), len(c) - 2); keep = np.ones(len(c), bool); keep[i] = False
            for x in ('c', 'w', 'obs'): r[x] = np.asarray(r[x])[keep]


def loosen(E):
    """ends marked as joined although nothing is there any more"""
    T = [LineString(r['c']) for r in E]; k = 0
    for i, r in enumerate(E):
        for e in (0, 1):
            if r.get('closed') or r['ends'][e] is None or r['ends'][e][0] == -1: continue
            p = Point(*out(r, e)[-1])
            if min([t.distance(p) for j, t in enumerate(T) if j != i] or [9]) > 0.6: r['ends'][e] = None; k += 1
    return k


def cut(E, zone):
    """without the pieces inside a zone (taxiways that no longer exist)"""
    from shapely import contains_xy
    R = []
    for r in E:
        on = contains_xy(zone, r['c'][:, 0], r['c'][:, 1])
        if not on.any(): R.append(r); continue
        if r.get('closed'): k = int(np.argmax(on)); r = {**r, 'c': np.roll(r['c'], -k, 0), 'w': np.roll(r['w'], -k), 'obs': np.roll(r['obs'], -k)}; on = np.roll(on, -k)
        i = 0
        while i < len(on):
            j = i
            while j < len(on) and on[j] == on[i]: j += 1
            if not on[i] and j - i > 12: R.append(part(r, i, j))
            i = j
    return R


def astray(E, C, log):
    """free ends that have left the edge line: towards a centre line, or along a hold bar"""
    G = [LineString(r['c']) for r in C]; T = STRtree(G); H = [(LineString([a, b]), b - a) for a, b in K.HOLDS]; k = 0
    for r in E:
        for e in (0, 1):
            if r.get('closed') or len(r['c']) < 40: continue
            q = out(r, e)[::-1]; z = 0; near = [G[j] for j in T.query(LineString(q[:31]).buffer(16))]
            if near:
                d = np.array([min(g.distance(Point(*x)) for g in near) for x in q[:31]]); m = int(np.argmax(d))
                if d[0] < 7 and d[m] > d[0] + 5 or d[0] < 15 and 2 < m and (d[min(m, 8)] - d[0]) > 0.6 * min(m, 8) and d[m] > d[0] + 5: z = m
            for g, v in H:
                on = [g.distance(Point(*x)) < 4.5 for x in q[:31]]
                if on[0] and min(turn(q[0] - q[6], v), 180 - turn(q[0] - q[6], v)) < 30: z = max(z, int(np.argmin(on)) if not all(on) else 30)
            if z: k += 1; s = part(r, 0, len(q) - z) if e else part(r, z, len(q)); r.update({x: s[x] for x in ('c', 'w', 'obs')}); r['ends'][e] = None
    log('ends that had left the edge line: %d' % k)


def bend(a, x, b):
    """tangent-continuous curve from a to b with the corner x"""
    n = max(4, int(np.hypot(*(x - a)) + np.hypot(*(b - x)))); t = np.linspace(0, 1, n)[:, None]; return resample((1 - t) ** 2 * a + 2 * t * (1 - t) * x + t ** 2 * b, 1.0)


def mouths(E, zone, log):
    """where a taxiway is gone the edge line of the other one runs on past its old mouth (inferred)"""
    n = 0
    while True:
        F = [(i, e, out(r, e)) for i, r in enumerate(E) for e in (0, 1) if free(r, e) and len(r['c']) > 40 and np.hypot(*(r['c'][0] - r['c'][-1])) > 25 and zone.distance(Point(*out(r, e)[-1])) < 45]; best = None
        for x in range(len(F)):
            for y in range(x + 1, len(F)):
                (i, e, p), (j, f, q) = F[x], F[y]
                if i == j or np.hypot(*(p[-1] - q[-1])) > 90: continue
                for a in range(0, min(81, len(p) - 7), 4):
                    for b in range(0, min(81, len(q) - 7), 4):
                        u, v = p[-1 - a], q[-1 - b]; d = v - u
                        if not 8 < np.hypot(*d) < 170 or max(turn(u - p[-6 - a], d), turn(v - q[-6 - b], -d)) > 34: continue
                        w = a + b + 2 * (turn(u - p[-6 - a], d) + turn(v - q[-6 - b], -d))
                        if best is None or w < best[0]: best = (w, i, e, j, f, a, b)
        if best is None: break
        _, i, e, j, f, a, b = best; n += 1
        for k, z, m in ((i, e, a), (j, f, b)):
            if m: q = part(E[k], 0, len(E[k]['c']) - m) if z else part(E[k], m, len(E[k]['c'])); E[k].update({x: q[x] for x in ('c', 'w', 'obs')})
        p, q = out(E[i], e), out(E[j], f); L = float(np.hypot(*(q[-1] - p[-1]))); u, v = (p[-1] - p[-6]) / np.hypot(*(p[-1] - p[-6])), (q[-6] - q[-1]) / np.hypot(*(q[-6] - q[-1])); t = np.linspace(0, 1, int(L) + 2)[:, None]
        w = resample((2 * t ** 3 - 3 * t ** 2 + 1) * p[-1] + (t ** 3 - 2 * t ** 2 + t) * u * L + (3 * t ** 2 - 2 * t ** 3) * q[-1] + (t ** 3 - t ** 2) * v * L, 1.0)[1:-1]; tie(E, i, e, j, f, w, False)
    log('edge lines led on past the mouth of a taxiway that is gone: %d' % n)


def straight_gaps(P, E, C, log):
    """two ends of one straight line, with no taxiway in between"""
    n = 0; G = [LineString(r['c']) for r in C]
    while True:
        F = [(i, e, out(r, e)) for i, r in enumerate(E) for e in (0, 1) if free(r, e) and len(r['c']) > 20]; best = None
        for x in range(len(F)):
            for y in range(x + 1, len(F)):
                (i, e, p), (j, f, q) = F[x], F[y]; d = q[-1] - p[-1]; g = float(np.hypot(*d))
                if (i == j and len(p) < 4 * g + 20) or not 0.5 < g < 90 or best and g > best[0] or max(turn(p[-1] - p[-16], d), turn(q[-1] - q[-16], -d)) > (6 if g < 15 else 3): continue
                l = LineString([p[-1], q[-1]])
                if N.rwd(np.array([p[-1], q[-1]])).min() < 31 or any(o.distance(l) < 3 for o in G): continue
                best = (g, i, e, j, f)
        if best is None: break
        g, i, e, j, f = best; p, q = out(E[i], e)[-1], out(E[j], f)[-1]; w = resample(np.array([p, q]), 1.0)[1:-1]; n += 1; obs = float((N.contrast(P, w, along=2.0) > 1.5).mean()) > 0.5 if len(w) > 3 else True; tie(E, i, e, j, f, w, obs)
    log('straight gaps closed: %d' % n)


def shortcuts(P, E, log):
    """a detour over a bar where the paint also goes straight on (without a corner: a bar inside an island also leads from one side to the other)"""
    n = 0
    for r in E:
        i = 0
        while i < len(r['c']) - 6:
            c = r['c']; s = np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]; hit = False
            for j in range(min(len(c) - 1, i + 30), i + 5, -1):
                h = float(np.hypot(*(c[j] - c[i])))
                if 3.5 < h < 17 and s[j] - s[i] > 1.25 * h + 1.0 and painted(P, c[i], c[j]) > 0.75 and np.median(N.contrast(P, resample(np.array([c[i], c[j]]), 0.5), along=0.6)) > 0.4 * np.median(N.contrast(P, c[i:j + 1], along=0.6)) and max(turn(c[i] - c[max(0, i - 4)], c[j] - c[i]), turn(c[j] - c[i], c[min(len(c) - 1, j + 4)] - c[j])) < 45:
                    w = resample(np.array([c[i], c[j]]), 1.0)[1:-1]; m = len(w); r['c'] = np.vstack([c[:i + 1], w, c[j:]]); r['w'] = np.r_[np.asarray(r['w'])[:i + 1], np.full(m, 0.6), np.asarray(r['w'])[j:]]; r['obs'] = np.r_[np.asarray(r['obs'], bool)[:i + 1], np.ones(m, bool), np.asarray(r['obs'], bool)[j:]]; n += 1; hit = True; break
            i += 1
    log('detours over bars taken out: %d' % n)


def even(P, E, Lc=9.0):
    """from painted corner to painted corner one smooth curve on the middle of the paint (bars that touch the line pull on it: they count less)"""
    for r in E:
        c = r['c']; d = np.diff(c, axis=0)
        if len(c) < 12: continue
        a = np.array([turn(c[i] - c[max(0, i - 3)], c[min(len(c) - 1, i + 3)] - c[i]) for i in range(len(c))]); a[:3] = a[-3:] = 0; loc = np.array([a[i] >= a[max(0, i - 4):i + 5].max() for i in range(len(c))]); t = np.r_[0, [turn(x, y) for x, y in zip(d[:-1], d[1:])], 0]
        K0 = [0] + [int(i) for i in np.flatnonzero((a > 32) & loc & (np.maximum(t, np.maximum(np.r_[t[1:], 0], np.r_[0, t[:-1]])) > 20))] + [len(c) - 1]; K0 = sorted(set(K0)); c = c.copy()
        if r.get('closed') and len(K0) == 2: r['c'] = fit(c, c, np.ones(len(c)), Lc, closed=True); continue
        for i, j in zip(K0[:-1], K0[1:]):
            q = c[i:j + 1].copy()
            if len(q) < 8: continue
            w = np.ones(len(q)); f = q
            for _ in range(4): f = fit(q, q, w, Lc, ends=(50.0, 50.0)); e = np.hypot(*(f - q).T); w = 1 / (1 + (e / 0.12) ** 2)
            c[i:j + 1] = f
        r['c'] = c


def relocated(E, C, log, half=11.4, R=22.0):
    """edge lines of a taxiway that is younger than the picture (inferred: both sides at the half width of its pavement less the shoulder, with a bend into the edge lines it meets)"""
    n = 0
    for r in [r for r in C if np.mean(r['obs']) < 0.05 and len(r['c']) > 200]:
        c = r['c']; t = np.gradient(c, axis=0); t /= np.hypot(*t.T)[:, None]; nn = np.stack([-t[:, 1], t[:, 0]], 1); new = []
        for sd in (-1, 1):
            q = c + nn * half * sd; on = N.rwd(q) < 30.2; i = 0
            while i < len(q):
                j = i
                while j < len(q) and on[j] == on[i]: j += 1
                if not on[i] and j - i > 20: new.append([q[i:j], i > 0, j < len(q)])
                i = j
        for w, a, b in new:                                 # an end that is not at a runway: to the edge line it crosses
            hit = True
            for e, there in ((0, a), (1, b)):
                if there: continue
                l = LineString(w); best = None
                for o in E:
                    if o.get('closed'): continue
                    g = LineString(o['c']); x = l.intersection(g)
                    for p in getattr(x, 'geoms', [x]):
                        if p.is_empty: continue
                        s = l.project(p); s = l.length - s if e else s
                        if best is None or s > best[0]: best = (s, o, np.array([p.x, p.y]), g.project(p))
                if best is None: hit = False; continue
                s, o, X, u = best; m = int(s + R); w = w[:len(w) - m] if e else w[m:]; A = w[-1] if e else w[0]; mid = c[np.hypot(*(c - X).T).argmin()]
                far = [LineString(o['c']).interpolate(np.clip(u + v * R, 0, None)) for v in (-1, 1)]; far = [np.array([p.x, p.y]) for p in far]; k = int(np.argmax([np.hypot(*(p - mid)) for p in far])); f = bend(A, X, far[k]); w = np.vstack([w, f[1:]]) if e else np.vstack([f[::-1][:-1], w])
                o.setdefault('gaps', []).append(u + (R if k else -R))
            E.append({'c': resample(w, 1.0), 'w': np.full(len(resample(w, 1.0)), 0.3), 'obs': np.zeros(len(resample(w, 1.0)), bool), 'closed': False, 'ends': [(-1, 0.0, 0.0, 0)] * 2}); n += 1
    for o in [o for o in E if o.get('gaps')]:                 # open at the mouth
        g = sorted(o.pop('gaps')); s = np.r_[0, np.cumsum(np.hypot(*np.diff(o['c'], axis=0).T))]; i, j = int(np.searchsorted(s, g[0])), int(np.searchsorted(s, g[-1]))
        if len(g) < 2: continue
        a, b = part(o, 0, i + 1), part(o, j, len(s)); a['ends'][1] = b['ends'][0] = (-1, 0.0, 0.0, 0); E[:] = [r for r in E if r is not o] + [r for r in (a, b) if len(r['c']) > 5]
    log('edge lines of taxiways younger than the picture: %d' % n)


def run(P, E, log, C, zone):
    E = no_bars(off_runways(cut(E, zone))); k = tails(E); tidy(E); log('ends that had turned onto a bar: %d; no longer joined: %d' % (k, loosen(E))); astray(E, C, log); mouths(E, zone, log); straight_gaps(P, E, C, log); close_corners(P, E, log); last_gaps(P, E, log); walk_on(P, E, log); astray(E, C, log)
    close_corners(P, E, log); last_gaps(P, E, log); straight_gaps(P, E, C, log); E = cut(E, zone); to_runway(P, E, log); tidy(E); shortcuts(P, E, log); astray(E, C, log); E = no_bars([r for r in E if len(r['c']) >= 12 and not (len(r['c']) < 32 and all(free(r, e) for e in (0, 1)))]); relocated(E, C, log); even(P, E); return E
