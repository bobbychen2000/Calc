"""Last look at the finished lines: edge lines that had been led across a taxiway along a hold bar or a dotted boundary line, ends that stop although the
paint goes on, and centre lines interrupted at a hold bar."""
import math
import numpy as np
from scipy.ndimage import maximum_filter1d
from scipy.sparse import coo_matrix, diags
from scipy.sparse.linalg import spsolve
from scipy.spatial import cKDTree
from shapely import STRtree
from shapely.geometry import LineString, Point
from paint import arc, fit, resample, tangents
import net as N
from finish import add, free, out, painted, part, tie, turn

ON = lambda P, c, along=1.0: N.contrast(P, c, along=along)


def across(P, E, C, log, reach=95.0):
    """no edge line crosses a centre line: the stretch between the two corners where it left the edge of the taxiway is taken out. Where that stretch is
    the bar of a runway hold line which the hold data do not have, the bar is returned"""
    bars = []; gone = []; n = 0; G = [LineString(np.vstack([out(r, 0)[-1:] + (out(r, 0)[-1] - out(r, 0)[-5]) * 2.5, out(r, 0)[::-1], out(r, 1)[-1:] + (out(r, 1)[-1] - out(r, 1)[-5]) * 2.5]) if len(r['c']) > 12 else r['c']) for r in C]; T = STRtree(G); todo = list(E); R = []
    while todo:
        r = todo.pop(); c = r['c']; g = LineString(np.vstack([c, c[:1]]) if r.get('closed') else c); at = None
        for j in T.query(g):
            x = g.intersection(G[j])
            if x.is_empty: continue
            p = np.array(getattr(x, 'geoms', [x])[0].coords[0]); i = int(np.hypot(*(c - p).T).argmin()); d, s, _ = N.nearest(p, C[j]['c'])
            if N.rwd(p[None])[0] < 31 or r.get('closed') or not 1 < i < len(c) - 2: continue
            at = i; break
        if at is None: R.append(r); continue
        def corner(step):
            i = at
            while 3 < i < len(c) - 4 and abs(i - at) < reach:
                i += step
                if turn(c[i] - c[max(0, i - 4)], c[min(len(c) - 1, i + 4)] - c[i]) > 24:
                    k = max(range(max(3, i - 5), min(len(c) - 3, i + 6)), key=lambda m: turn(c[m] - c[max(0, m - 4)], c[min(len(c) - 1, m + 4)] - c[m])); return k
            return None if 3 < i < len(c) - 4 else (0 if step < 0 else len(c) - 1)
        i, j = corner(-1), corner(1)
        if i is None: i = max(0, at - 12)
        if j is None: j = min(len(c) - 1, at + 12)
        q = c[i:j + 1]; w = q[-1] - q[0]; L = float(np.hypot(*w)); u = w / max(L, 1e-9); mid = q.mean(0); v = float(np.median(ON(P, q, 2.0))); n += 1
        if L > 20 and N.rwd(mid[None])[0] < 110 and abs(N.rwd(q[:1])[0] - N.rwd(q[-1:])[0]) < 3 and v > 12: bars.append(bar(P, q[0], u, L))
        log('  edge line across a taxiway: %.0f m at %.0f, %.0f taken out (paint %.1f)' % (L, *mid, v))
        gone.append(LineString(q[4:-4] if len(q) > 12 else q))
        for a, b, e in ((0, i, 1), (j + 1, len(c), 0)):
            if b - a > 8: s = part(r, a, b); s['ends'][e] = None; todo.append(s)
    E[:] = R; log('edge lines taken off taxiways: %d' % n); return bars, gone


def bar(P, a, u, L):
    """the ends of a hold bar and its heading: as far as the paint goes both ways"""
    o = np.array([-u[1], u[0]]); s = np.arange(-20.0, L + 20.0, 0.5); v = np.max([P.at(P.Y, a[0] + u[0] * s + o[0] * k, a[1] + u[1] * s + o[1] * k) for k in np.arange(-0.6, 0.61, 0.3)], 0); base = np.median(np.min([P.at(P.Y, a[0] + u[0] * s + o[0] * k, a[1] + u[1] * s + o[1] * k) for k in (-4.0, 4.0)], 0))
    on = v - base > 0.3 * np.median(v[(s > 3) & (s < L - 3)] - base); i = j = int(np.searchsorted(s, L / 2))
    while i > 0 and on[max(0, i - 3):i].any(): i -= 1
    while j < len(s) - 1 and on[j + 1:j + 4].any(): j += 1
    return a + u * s[i], a + u * s[j]


def through(P, C, log):
    """two ends of one centre line on both sides of a hold bar, or of a few metres without paint"""
    n = 0; lone = lambda i, p: not any(LineString(o['c']).distance(Point(*p)) < 1.0 for j, o in enumerate(C) if j != i)
    F = [(i, e, out(r, e)) for i, r in enumerate(C) for e in (0, 1) if free(r, e) and len(r['c']) > 12]; W = [r for i, r in enumerate(C) if any(i == f[0] and lone(i, f[2][-1]) for f in F)]
    while True:
        F = [(i, e, out(r, e)) for i, r in enumerate(C) for e in (0, 1) if free(r, e) and len(r['c']) > 12 and any(r is w for w in W) and lone(i, out(r, e)[-1])]; best = None
        for x in range(len(F)):
            for y in range(x + 1, len(F)):
                (i, e, p), (j, f, q) = F[x], F[y]; d = q[-1] - p[-1]; g = float(np.hypot(*d))
                if i == j or not 0.5 < g < 26 or best and g > best[0] or N.rwd(((p[-1] + q[-1]) / 2)[None])[0] < 31 or max(turn(p[-3] - p[-13] if len(p) > 13 else p[-1] - p[0], d), turn(q[-3] - q[-13] if len(q) > 13 else q[-1] - q[0], -d)) > 8: continue
                best = (g, i, e, j, f)
        if best is None: break
        g, i, e, j, f = best; p, q = out(C[i], e)[-1], out(C[j], f)[-1]; w = resample(np.array([p, q]), 1.0)[1:-1]; n += 1; log('  centre line joined over %.0f m at %.0f, %.0f' % (g, *((p + q) / 2))); tie(C, i, e, j, f, w, len(w) > 3 and float((ON(P, w, 2.0) > 1.5).mean()) > 0.5)
    log('centre lines joined across a hold bar or a gap: %d' % n)


def curve(c):
    """mean bend, radians per metre"""
    return 0.0 if len(c) < 9 else math.remainder(math.atan2(*(c[-1] - c[-5])[::-1]) - math.atan2(*(c[4] - c[0])[::-1]), 2 * math.pi) / (len(c) - 5)


def onward(P, R, stops, log, never=(), holds=(), yellow=lambda P, c: True, most=150, runway=30.2):
    """free ends on along the paint, metre by metre, with a bend of at most 7 degrees per metre, up to the line they meet or the runway's edge"""
    n = m = 0; T = [LineString(s) for s in stops]; tree = STRtree(T); along = [(LineString([a, b]), (np.array(b) - a) / np.hypot(*(np.array(b) - a))) for a, b in holds]
    for r in R:
        for e in (0, 1):
            if r.get('closed') or r.get('stand') and e or len(r['c']) < 16: continue
            q = out(r, e); a0 = N.rwd(q[-1:])[0]; x = Point(*q[-1])
            if a0 < runway + 0.6 or sum(T[j].distance(x) < 1.0 for j in tree.query(x.buffer(1.0))) > 1: continue        # (at the runway already, or on another line)
            back = 4; p = q[:-back]; ref = np.median(ON(P, q[-40:-back], 2.0)); thr = max(1.3, min(0.3 * ref, 3.5)); L = [p[-1]]; k0 = curve(p[-14:]); h = math.atan2(*(p[-1] - p[-6])[::-1]) + 2.5 * k0; own = LineString(q[:-12]) if len(q) > 14 else None; end = None; low = 1.0
            def ahead(x0, h0, k0):
                best = None
                for d in np.radians(np.arange(-7, 7.1, 1.0)):          # arcs of 4.5 m
                    a = h0 + d * np.arange(0.25, 4.5, 0.5); w = x0 + np.cumsum(np.stack([np.cos(a), np.sin(a)], 1) * 0.5, 0); c = ON(P, w, 0.8); v = float(np.mean(np.clip(c, -0.3 * ref, 2.5 * ref))) - 0.2 * ref * abs(d - k0) / math.radians(7)
                    if best is None or v > best[0]: best = (v, d, w[1], float((c > 0.6 * thr * low).mean()))
                return best if best[0] > thr * low and best[3] > 0.6 else None      # (at the foot of a bar the paint beside the line is brighter for 2 m)
            while len(L) < most + back:
                b = ahead(L[-1], h, k0); g = 0; over = any(l.distance(Point(*L[-1])) < 7 for l, u in along); low = 0.55 if over else 1.0          # (over a hold bar, up to 9 m)
                while b is None and g < (9 if over else 4):         # past the foot of a bar, a joint, a tyre mark
                    g += 1; best = None
                    for kk in (k0, k0 / 2, 0.0) if over else (k0,):
                        a = h + kk * np.arange(0.5, g, 1.0); w_ = L[-1] + np.cumsum(np.stack([np.cos(a), np.sin(a)], 1), 0); b_ = ahead(w_[-1], h + kk * g, kk)
                        if b_ and (best is None or b_[0] > best[0][0]): best = (b_, w_, kk)
                    if best: b, w, k0 = best
                if over and b is not None and ref > 6: ref = 6.0; thr = 1.8          # (on the runway's side of a hold bar the paint is often worn)
                if b is None: break
                if g: L += list(w); h += k0 * g
                h += b[1]; k0 += 0.5 * (b[1] - k0); x = b[2]; L.append(x)
                if N.rwd(x[None])[0] < runway or any(g.distance(Point(*x)) < 1.5 for g in never) or any(abs(math.cos(h) * u[0] + math.sin(h) * u[1]) > 0.8 and l.distance(Point(*x)) < 1.6 for l, u in along): L.pop(); break        # (nor along a hold bar)
                if len(L) > back:
                    near = [j for j in tree.query(Point(*x).buffer(0.8)) if T[j].distance(Point(*x)) < 0.8 and T[j].distance(Point(*q[-1])) > 0.8]
                    if near or own is not None and own.distance(Point(*x)) < 0.8: end = near; break
            k = len(L) - 1 - back
            if k < 3 or not yellow(P, np.array(L[back:])): continue
            w = np.array(L[1:]); s = part(r, 0, len(p)) if e else part(r, len(q) - len(p), len(q)); r.update({x: s[x] for x in ('c', 'w', 'obs')}); add(r, e, w, True)
            f = out(r, e); z = min(len(f), len(w) + 12); y = f[-z:]; o = np.ones(len(y)); o[:4] = 20; f = fit(y, y, o, 7.0, ends=(50.0, 1.0)); c = out(r, e).copy(); c[-z:] = f; c = pull(c, T[end[0]], 8.0) if end else c; r['c'] = c if e else c[::-1]; n += 1; m += k
            if end is not None: r['ends'][e] = (-1, 0.0, 0.0, 0)
            log('  on over the paint: %d m from %.0f, %.0f to %.0f, %.0f%s' % (k, *q[-1], *w[-1], ', meets a line' if end is not None else ''))
    log('ends led on over the paint: %d, %d m' % (n, m))


def hold(a, b):
    """record of a runway hold line like those of data/sfo_details.json, from the two solid lines of its bar"""
    a, b = np.asarray(a, float), np.asarray(b, float); mid = (a + b) / 2; u = (b - a) / np.hypot(*(b - a)); d = np.array([-u[1], u[0]])
    if N.rwd(mid[None] + d)[0] > N.rwd(mid[None])[0]: d = -d
    a, b = a + d * 0.61, b + d * 0.61; mid = (a + b) / 2; name, *_ = min(N.RW, key=lambda r: abs(float((mid - r[1]) @ [-r[2][1], r[2][0]])) if 0 < (mid - r[1]) @ r[2] < r[3] else 1e9)
    f = lambda v, n=2: [round(float(x), n) for x in v]; return {'p': f(mid), 'a': f(a), 'b': f(b), 'dir': f(d, 4), 'rwy': name, 'twy': None, 'w': round(float(np.hypot(*(b - a))), 1), 'dist': round(float(N.rwd(mid[None])[0]), 2), 'src': 'naip', 'kind': 'runway'}


def run(P, C, S, E, zone, holds, yellow, log):
    """-> hold lines that the hold data do not have"""
    bars, gone = across(P, E, C, log); through(P, C, log); onward(P, E, [r['c'] for r in E], log, never=gone + [zone] + [LineString(r['c']).buffer(3) for r in C], holds=bars + holds, yellow=yellow)
    onward(P, C, [r['c'] for r in C + S], log, never=[zone], yellow=yellow); return [hold(*b) for b in bars]


def pull(c, l, fade):
    """the end of c onto line l, the last metres along with it"""
    g = np.array(l.interpolate(l.project(Point(*c[-1]))).coords[0]) - c[-1]; s = arc(c); f = np.clip(1 - (s[-1] - s) / fade, 0, 1); return c + g * (f * f * (3 - 2 * f))[:, None]


def calm(C, S, log, Lc=40.0, most=0.12, reach=0.35):
    """small waves out of the centre and stand lines (where two lines merge the trace leans a little towards the other one; a long lens shows it as a
    bend): the third derivative is held down, which leaves straight lines and arcs of any radius alone, and no point moves more than about `most` metres.
    Ends that lay on another line are put back on it."""
    R = C + S; L = [LineString(r['c']) for r in R]; tree = STRtree(L); on = []; moved = []
    for i, r in enumerate(R):
        if r.get('closed'): continue
        for e in (0, 1):
            p = Point(*r['c'][-1 if e else 0]); J = [int(j) for j in tree.query(p.buffer(reach)) if j != i]; J = [j for j in J if L[j].distance(p) < reach]
            if J: on.append((i, e, min(J, key=lambda j: L[j].distance(p))))
    for r in R:
        c = np.asarray(r['c'], float); s = arc(c); k = [0]
        for j in range(1, len(c)):
            if s[j] - s[k[-1]] > 0.4: k.append(j)
        if len(k) < 12: continue
        x = s[k]; q = c[k]; n = len(k); a = np.arange(n - 3); V = np.stack([6 / np.prod([x[a + m] - x[a + o] for o in range(4) if o != m], 0) for m in range(4)]); T = coo_matrix((V.ravel(), (np.tile(a, 4), (a + np.arange(4)[:, None]).ravel())), (n - 3, n)).tocsr()
        K = (Lc / (2 * math.pi)) ** 6 * (T.T @ T); W = np.ones(n); W[:2] = W[-2:] = 1e5
        for _ in range(12):
            y = spsolve((K + diags(W)).tocsc(), W[:, None] * q); g = np.hypot(*(y - q).T)
            if g.max() < most * 1.15: break
            W *= np.clip(maximum_filter1d(g, 9) / most, 1, 5) ** 2
        u = y - q; r['c'] = c + np.stack([np.interp(s, x, u[:, m]) for m in (0, 1)], 1); moved.append(np.hypot(*(r['c'] - c).T))
    L = [LineString(r['c']) for r in R]
    for i, e, j in on: r = R[i]; r['c'] = pull(r['c'], L[j], 12.0) if e else pull(r['c'][::-1], L[j], 12.0)[::-1]
    v = np.concatenate(moved); log('centre and stand lines calmed: moved median %.3f, 95 %% %.3f, most %.2f m; %d ends back on their lines' % (np.median(v), np.percentile(v, 95), v.max(), len(on)))


def settle(P, E, bars, log, Lc=11.0, runway=30.2):
    """with the bars known: every edge line once more onto the middle of its paint, from corner to corner, without the metres at the feet of the bars
    (a bar pulls the measured middle up to 0.4 m to its side)"""
    tips(P, E, log); T = tied(E); B = cKDTree(np.array(bars)[:, :2]); moved = []; o = np.arange(-0.8, 0.81, 0.1); m = len(o)
    for r in E:
        closed = r.get('closed'); K0 = knots(r['c'], B); round_ = closed and K0 is not None and len(K0) == 2
        if closed and K0 is not None and len(K0) > 2:          # a closed line begins at one of its corners
            k = K0[1]; r['c'], r['w'], r['obs'] = np.roll(r['c'], -k, 0), np.roll(r['w'], -k), np.roll(r['obs'], -k); K0 = [0] + [i - k for i in K0[2:-1]] + [len(r['c'])]
        c0 = np.vstack([r['c'], r['c'][:1]]) if closed else r['c'].copy()
        if K0 is None: continue
        if closed: K0[-1] = len(c0) - 1
        c = c0.copy(); ob = np.asarray(r['obs'], bool); ob = np.r_[ob, ob[:1]] if closed else ob; ob = inferred(ob, ON(P, c0) > 1.5)
        for i, j in zip(K0[:-1], K0[1:]):
            if j - i < 8: continue
            q = c[i:j + 1]
            for _ in range(2):
                t = tangents(q); n = np.stack([-t[:, 1], t[:, 0]], 1); I = P.straight(q, np.r_[o - 1.2, o, o + 1.2], along=1.0)[0]; v = I[:, m:2 * m] - np.maximum(I[:, :m], I[:, 2 * m:]) - 2.0 * np.abs(o); k = v.argmax(1); v = v[np.arange(len(q)), k]; w = np.clip((v - 1.0) / 6.0, 0, 1)
                near = B.query(q)[0] < 2.0; near[:3] |= i > 0 or bool(closed and not round_); near[-3:] |= j < len(c) - 1 or bool(closed and not round_)          # (nor right at a corner)
                w = np.where(ob[i:j + 1], np.where(near, 0.004, np.maximum(w, 0.02)), 3.0); z = q + n * (o[k] * (~near & (v > 1.3) & ob[i:j + 1]))[:, None]
                if round_: q = fit(q[:-1], z[:-1], w[:-1], Lc, closed=True); q = np.vstack([q, q[:1]])
                else:
                    z[0], z[-1] = q[0], q[-1]          # corners stay, free ends move sideways to where the paint leads
                    for x, u in ((0, slice(None)), (-1, slice(None, None, -1))):
                        good = np.flatnonzero((~near & (v > 1.3) & ob[i:j + 1])[u][:14])
                        if not closed and (i == 0 if x == 0 else j == len(c) - 1) and len(good) > 4: z[x] = q[x] + n[x] * float(np.clip(np.polyval(np.polyfit(good, o[k][u][good], 1), 0), -1.0, 1.0))
                    q = fit(q, z, w, Lc, ends=(50.0, 50.0))
            c[i:j + 1] = q
        moved.append(np.hypot(*(c - c0).T)); r['c'] = c[:-1] if closed else c
    for i, e, j in T: r = E[i]; c = pull(out(r, e), LineString(E[j]['c']), 15.0); r['c'] = c if e else c[::-1]          # ends on another line stay on it
    for r in E:          # and ends at the edge of a runway stay there
        for e in (0, 1):
            if r.get('closed'): continue
            c = out(r, e).copy(); a = N.rwd(c[-5:])
            k = (a[0] - a[-1]) / 4; g = (a[-1] - runway) / max(k, 0.01); u = (c[-1] - c[-5]) / np.hypot(*(c[-1] - c[-5]))
            if abs(a[-1] - runway) > 1.7 or k < 0.07 or abs(g) < 0.05: continue
            if g > 1.5: add(r, e, c[-1] + u * np.linspace(0, g, int(g) + 2)[1:, None], True)
            elif g > -3: c[-4:] += u * g * np.array([0.25, 0.5, 0.75, 1.0])[:, None]; r['c'] = c if e else c[::-1]
    d = np.concatenate(moved); log('edge lines settled without the feet of the bars: moved median %.2f, 95 %% %.2f, most %.2f m' % (np.median(d), np.percentile(d, 95), d.max()))


def tied(E):
    """ends that lie on another line: (line, end, the other line)"""
    L = [LineString(np.vstack([r['c'], r['c'][:1]]) if r.get('closed') else r['c']) for r in E]; t = STRtree(L); o = []
    for i, r in enumerate(E):
        for e in (0, 1):
            if r.get('closed'): continue
            p = Point(*r['c'][-e]); j = [int(j) for j in t.query(p.buffer(0.5)) if j != i and L[j].distance(p) < 0.5]
            if j: o.append((i, e, min(j, key=lambda j: L[j].distance(p))))
    return o


def tips(P, E, log):
    """corners that a bar standing in them has bent: a line that runs in along a bar and back goes straight on, a short leg at the end of a line that is a bar is
    left out, and a corner that is cut off lies where its two sides meet, if the paint is there"""
    def put(r, i, j, v):
        c = r['c']; r['w'], r['obs'] = (np.r_[np.asarray(r[x])[:i + 1], np.full(len(v), y), np.asarray(r[x])[j:]] for x, y in (('w', 0.5), ('obs', True))); r['c'] = np.vstack([c[:i + 1], v, c[j:]])
    mark = lambda w: float(np.minimum(ON(P, w, along=0.6), 6).mean()); n = [0, 0, 0]
    for r in E:
        if len(r['c']) < 40: continue
        if r.get('closed'):          # a closed line begins where it bends least
            c = np.vstack([r['c'][-40:], r['c'], r['c'][:40]]); d = tangents(c); a = np.array([sum(turn(d[k], d[k + 4]) for k in range(i, i + 40, 4)) for i in range(18, len(r['c']) + 18)]); k = int(a.argmin())
            for x in ('c', 'w', 'obs'): r[x] = np.roll(np.asarray(r[x]), -k, 0)
        i = 4
        while i < len(r['c']) - 10:
            c = r['c']
            for j in range(min(len(c) - 5, i + 34), i + 9, -1):
                h = float(np.hypot(*(c[j] - c[i])))
                if 3.5 < h < 12 and arc(c[i:j + 1])[-1] > 2 * h + 4 and painted(P, c[i], c[j]) > 0.8 and mark(resample(c[[i, j]], 0.5)) > 4: log('  edge line in and out along a bar at %.0f, %.0f' % tuple(c[(i + j) // 2])); put(r, i, j, resample(c[[i, j]], 1.0)[1:-1]); n[0] += 1; break
            i += 1
        for e in (0, 1):
            if r.get('closed') or len(r['c']) < 40: continue
            c = out(r, e)[::-1]; a = [turn(c[i] - c[max(0, i - 4)], c[i + 5] - c[i]) for i in range(4, 10)]; i = int(np.argmax(a)) + 4
            if a[i - 4] < 55: continue
            n[1] += 1; log('  bar at the end of an edge line at %.0f, %.0f left out' % tuple(c[0])); m = len(c)
            for x in ('c', 'w', 'obs'): r[x] = np.asarray(r[x])[i:] if e == 0 else np.asarray(r[x])[:m - i]
        c = r['c']; g = 6; a = np.array([turn(c[i - g] - c[i - g - 5], c[i + g + 5] - c[i + g]) if g + 5 <= i < len(c) - g - 5 else 0 for i in range(len(c))])
        for i in reversed([i for i in np.flatnonzero(a > 50) if a[i] >= a[max(0, i - 8):i + 9].max()]):
            c = r['c']; A, B = c[max(0, i - 16):i - g + 1], c[i + g:i + 17]
            if min(len(A), len(B)) < 6: continue
            L = [line(A), line(B[::-1])]; (p, u), (q, v) = L; k = u[0] * v[1] - u[1] * v[0]
            if abs(k) < 0.17: continue
            s, t = ((q - p)[0] * v[1] - (q - p)[1] * v[0]) / k, ((q - p)[0] * u[1] - (q - p)[1] * u[0]) / k; x = p + u * s; off = float(np.hypot(*(c[i - g:i + g + 1] - x).T).min())
            if not (1 < s < 16 and 1 < t < 16) or off < 0.3: continue
            w = np.vstack([resample(np.array([c[i - g], x]), 0.5), resample(np.array([x, c[i + g]]), 0.5)[1:]]); new, old = mark(w), mark(resample(c[i - g:i + g + 1], 0.5)); ok = new > max(2.0, old - 0.7) and mark(w[np.hypot(*(w - x).T) < off + 1]) > 1.5
            if ok: log('  corner set out to %.0f, %.0f (%.1f m), paint %.1f, before %.1f' % (*x, off, new, old)); a_, b_ = resample(np.array([c[i - g], x]), 1.0), resample(np.array([x, c[i + g]]), 1.0); put(r, i - g, i + g, np.vstack([a_[1:], b_[1:-1]])); n[2] += 1
    log('edge lines in along a bar and back: %d, bars at their ends: %d, corners set out: %d' % tuple(n))


def line(q):
    """straight line through the points of q: (its last point, direction)"""
    m = q.mean(0); u = np.linalg.svd(q - m)[2][0]; u = u if u @ (q[-1] - q[0]) > 0 else -u; return m + u * ((q[-1] - m) @ u), u


def inferred(ob, paint):
    """False on the stretches of more than 25 m that are inferred and show no paint: they stay as they are"""
    ob = ob.copy(); i = 0
    while i < len(ob):
        if ob[i]: i += 1; continue
        j = i
        while j < len(ob) and not ob[j]: j += 1
        if j - i < 25 or paint[i:j].mean() > 0.5: ob[i:j] = True
        i = j
    return ob


def knots(c, B):
    """places of the painted corners along a line, with both ends; at the foot of a bar only where the line further on also has another heading"""
    if len(c) < 12: return None
    d = np.diff(c, axis=0); a = np.array([turn(c[i] - c[max(0, i - 3)], c[min(len(c) - 1, i + 3)] - c[i]) for i in range(len(c))]); a[:3] = a[-3:] = 0; loc = np.array([a[i] >= a[max(0, i - 4):i + 5].max() for i in range(len(c))]); t = np.r_[0, [turn(x, y) for x, y in zip(d[:-1], d[1:])], 0]
    far = lambda i: turn(c[max(1, i - 2)] - c[max(0, i - 8)], c[min(len(c) - 1, i + 8)] - c[min(len(c) - 2, i + 2)])
    return sorted({0, len(c) - 1} | {int(i) for i in np.flatnonzero((a > 32) & loc & (np.maximum(t, np.maximum(np.r_[t[1:], 0], np.r_[0, t[:-1]])) > 20)) if B.query(c[i])[0] > 2 or far(i) > 0.75 * a[i]})
