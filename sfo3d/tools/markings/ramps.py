"""Lines on the ramps where NAIP 2024 shows a parked aircraft instead of the paint: they go on from what is visible as one smooth curve. Stand lead-in lines
begin on the line they leave and end on the axis of the stand; taxilanes run on under the aircraft."""
import math
import numpy as np
from shapely.geometry import LineString, Point
from paint import arc, resample, tangents
import net as N
from finish import add, free, out, turn


def shown(P, c, yellow, gap=6, least=6):
    """where the picture shows the line: stretches of `least` metres and more, holes up to `gap` metres closed. (Whitish-bright: an aircraft; next to its
    blue shadow it looks yellow)"""
    on = (N.contrast(P, c, along=2.0) > N.PAINTED) & (P.straight(c, np.array([-0.3, 0.0, 0.3]), F=P.V, along=2.0)[0].mean(1) < 234); n = len(c); i = 0; runs = []
    while i < n:
        if not on[i]: i += 1; continue
        j = i
        while j + 1 < n and on[j + 1]: j += 1
        if runs and i - runs[-1][1] - 1 <= gap: runs[-1][1] = j
        else: runs.append([i, j])
        i = j + 1
    v = np.zeros(n, bool)
    for i, j in runs:
        if j - i + 1 >= least and yellow(P, c[i:j + 1]): v[i:j + 1] = True
    return v


def hermite(p, u, q, v):
    """curve from p (heading u) to q (heading v), a point every metre"""
    L = float(np.hypot(*(q - p))); t = np.linspace(0, 1, max(8, int(L * 2)))[:, None]
    return resample(p * (2 * t ** 3 - 3 * t ** 2 + 1) + u * L * (t ** 3 - 2 * t ** 2 + t) + q * (3 * t ** 2 - 2 * t ** 3) + v * L * (t ** 3 - t ** 2), 1.0)


def bend(c):
    """sharpest bend, 1/m (over 3 m)"""
    c = resample(c, 1.0)
    if len(c) < 5: return 0.0
    d = c[3:] - c[:-3]; a = np.unwrap(np.arctan2(d[:, 1], d[:, 0])); return float(np.abs(np.diff(a)).max()) if len(a) > 1 else 0.0


def put(r, i, j, h):
    """points i..j of line r give way to h (from point i to point j), not seen on the picture"""
    r['c'], r['w'], r['obs'] = np.vstack([r['c'][:i + 1], h[1:-1], r['c'][j:]]), np.r_[np.asarray(r['w'])[:i + 1], np.full(len(h) - 2, 0.3), np.asarray(r['w'])[j:]], np.r_[np.asarray(r['obs'], bool)[:i + 1], np.zeros(len(h) - 2, bool), np.asarray(r['obs'], bool)[j:]]


def off(a, b): l = LineString(b); return max(l.distance(Point(*p)) for p in a)


def start(S, C, log, back=8.0):
    """a stand line that begins on a line, leaves it and crosses it again: it begins at that crossing instead, tangent to the line"""
    L = [LineString(r['c']) for r in C]; n = 0
    for r in S:
        c = r['c']; s = LineString(c); p0 = Point(*c[0]); a = arc(c)
        for l in L:
            if l.distance(p0) > 1.0: continue
            d = np.array([l.distance(Point(*p)) for p in c]); g = s.intersection(l); far = np.flatnonzero(d > 1.2)
            if g.is_empty or not len(far): continue
            x = [float(s.project(Point(*q))) for h in getattr(g, 'geoms', [g]) for q in h.coords]; x = [v for v in x if v > a[far[0]] and d[a < v].max() < 10]
            if not x: continue
            k = int(np.searchsorted(a, max(x))) + int(back)
            if k > len(c) - 10: continue
            t = tangents(c)[k]; m = l.project(Point(*c[k - int(back)])); y = [np.array(l.interpolate(m + e).coords[0]) for e in (-1, 1)]; u = (y[1] - y[0]) / np.hypot(*(y[1] - y[0])); sg = 1.0 if u @ t > 0 else -1.0
            b = m - sg * back
            if not 1 < b < l.length - 1: continue
            q = np.array(l.interpolate(b).coords[0]); h = hermite(q, u * sg, c[k], t); f = len(h) - 1; n += 1; log('  line of stand %s begins at %.0f, %.0f (%.0f m of it lay beside the taxilane)' % (r['stand'], *q, max(x)))
            r['c'], r['w'], r['obs'] = np.vstack([h[:-1], c[k:]]), np.r_[np.full(f, 0.5), np.asarray(r['w'])[k:]], np.r_[np.ones(f, bool), np.asarray(r['obs'], bool)[k:]]; break
    log('stand lines with a new beginning: %d' % n)


def axis(P, S, stands, yellow, log):
    """the end of a stand line that an aircraft hides: from the last visible paint onto the axis of the stand, with a radius of 60 m or as wide as it goes"""
    n = m = 0
    for r in S:
        nose, f = stands[r['stand']]; c = r['c']; d = (nose - c) @ f; beyond = np.flatnonzero((d < -0.3) & (np.hypot(*(c - nose).T) < 40)); k = len(c)
        while k > 20 and k - 1 in beyond: k -= 1
        if k < len(c): m += 1; r.update({x: np.asarray(r[x])[:k] for x in ('c', 'w', 'obs')}); c, d = c[:k], d[:k]
        v = np.flatnonzero(shown(P, c, yellow))
        if not len(v) or v[-1] < 14: continue
        i = v[-1] - 3; rest = d[i]
        if len(c) - 1 - v[-1] < 14 or rest < 14: continue
        u = tangents(c)[i - 2]; best = None
        for a in np.arange(rest - 8, 3, -2.0):
            x = nose - f * a; h = hermite(c[i], u, x, f); b = bend(np.vstack([c[i - 4:i], h, x + f, x + 2 * f, x + 3 * f]))
            if best is None or b < best[0] - 1e-4: best = (b, a, h)
            if b < 1 / 60: break
        b, a, h = best; w = np.vstack([h, nose - f * np.linspace(a, 0, int(a) + 1)[1:, None]]); o = off(w[:-5], c); old = bend(c[i - 4:])
        if o > 6 or b > 0.85 * old: continue
        n += 1; log('  stand %s: %.0f m hidden, onto the axis %.0f m behind the nose, radius %.0f m (was %.0f), %.1f m aside' % (r['stand'], rest, a, 1 / max(b, 1e-3), 1 / max(old, 1e-3), o))
        r['c'], r['w'], r['obs'] = np.vstack([c[:i], w]), np.r_[np.asarray(r['w'])[:i], np.full(len(w), 0.3)], np.r_[np.asarray(r['obs'], bool)[:i], np.zeros(len(w), bool)]
    log('ends of stand lines led onto the axis: %d; cut at the nose: %d' % (n, m))


def under(P, R, yellow, keep, log):
    """a stretch hidden by an aircraft in the middle of a line: one curve from paint to paint"""
    n = 0
    for r in R:
        v = shown(P, r['c'], yellow); i = 0; J = []
        while i < len(v):
            if v[i]: i += 1; continue
            j = i
            while j + 1 < len(v) and not v[j + 1]: j += 1
            if i > 9 and j < len(v) - 10 and 8 <= j - i < 90: J.append((i - 3, j + 3))
            i = j + 1
        for i, j in reversed(J):
            c = r['c']; mid = c[(i + j) // 2]
            if N.rwd(c[i:j + 1]).min() < 32 or keep.distance(Point(*mid)) < 5: continue
            t = tangents(c); h = hermite(c[i], t[i], c[j], t[j]); o = off(h, c[i:j + 1]); a, b = bend(np.vstack([c[max(0, i - 4):i], h, c[j + 1:j + 5]])), bend(c[max(0, i - 4):j + 5])
            if not 0.2 < o < 4 or a > 0.9 * b: continue
            n += 1; log('  hidden stretch of %d m at %.0f, %.0f: radius %.0f m, was %.0f, %.1f m aside' % (j - i, *mid, 1 / max(a, 1e-3), 1 / max(b, 1e-3), o)); put(r, i, j, h)
    log('hidden stretches as one curve: %d' % n)


def aligned(P, C, yellow, log, reach=70):
    """a centre line that ends at an aircraft while the same line is visible again straight on: led on to it"""
    n = 0; V = [shown(P, r['c'], yellow) for r in C]; T = [tangents(r['c']) for r in C]
    for i, r in enumerate(C):
        for e in (0, 1):
            if r.get('closed') or not free(r, e) or len(r['c']) < 20: continue
            c = out(r, e); p = c[-1]
            if N.rwd(p[None])[0] < 33 or any(LineString(o['c']).distance(Point(*p)) < 1.0 for j, o in enumerate(C) if j != i): continue
            u = (c[-3] - c[-15]) / np.hypot(*(c[-3] - c[-15])); best = None
            for j, o in enumerate(C):
                if j == i: continue
                q = o['c'] - p; s = q @ u; k = np.flatnonzero((s > 4) & (s < reach) & (np.abs(q @ np.array([-u[1], u[0]])) < 0.4 + 0.02 * s) & (np.abs(T[j] @ u) > math.cos(math.radians(4))) & V[j])
                if len(k) and (best is None or s[k].min() < best[0]): x = k[int(s[k].argmin())]; best = (float(s[k].min()), j, x)
            if best is None: continue
            s, j, x = best; q = C[j]['c'][x]; t = T[j][x] * np.sign(T[j][x] @ u); h = hermite(p, u, q, t); y = P.at(P.Y, h[1:-1, 0], h[1:-1, 1]); var = float(np.std(y))
            log('  line ends at %.0f, %.0f and is visible again %.0f m on (brightness varies by %.0f)%s' % (*p, s, var, '' if var > 12 or s < 12 else ' -> stays'))
            if var > 12 or s < 12: add(r, e, h[1:], False); r['ends'][e] = (-1, 0.0, 0.0, 0); V[i], T[i] = shown(P, r['c'], yellow), tangents(r['c']); n += 1
    log('lines led on past an aircraft: %d' % n)


def meet(S, C, log, reach=18):
    """a stand line and a centre line that end a few metres apart, facing each other: joined"""
    n = 0
    for r in S:
        c = r['c']; p = c[0]
        if len(c) < 16 or any(LineString(o['c']).distance(Point(*p)) < 1.0 for o in C): continue
        u = (c[2] - c[12]) / np.hypot(*(c[2] - c[12])); best = None
        for o in C:
            for e in (0, 1):
                if o.get('closed') or len(o['c']) < 16: continue
                q = out(o, e); v = (q[-13] - q[-3]) / np.hypot(*(q[-13] - q[-3])); g = q[-1] - p; L = float(np.hypot(*g))
                if 1 <= L < reach and max(turn(u, g), turn(u, v)) < 28 and (best is None or L < best[0]): best = (L, q[-1], v)
        if best: h = hermite(best[1], -best[2], p, -u); r['c'], r['w'], r['obs'] = np.vstack([h[:-1], c]), np.r_[np.full(len(h) - 1, 0.3), np.asarray(r['w'])], np.r_[np.zeros(len(h) - 1, bool), np.asarray(r['obs'], bool)]; n += 1; log('  line of stand %s joined to the centre line %.0f m away at %.0f, %.0f' % (r['stand'], best[0], *p))
    log('stand lines joined to a centre line that ends before them: %d' % n)


def run(P, C, S, stands, yellow, keep, log):
    start(S, C, log); meet(S, C, log); axis(P, S, stands, yellow, log); aligned(P, C, yellow, log); under(P, C, yellow, keep, log); under(P, S, yellow, keep, log)
