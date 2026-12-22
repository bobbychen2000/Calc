"""Edge lines round tight corners (islands, fillets of 3-10 m) and to their last painted metre: cheapest way over the paint from a free end, in place and
heading, with at most 30 degrees of turn per metre. The bars across the shoulders leave the line at a right angle, so no such way leads onto them."""
import math
import cv2, numpy as np
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import dijkstra
from paint import arc, fit, resample, tangents
import net as N

K, CELL = 24, 0.5; U = np.array([[math.cos(2 * math.pi * k / K), math.sin(2 * math.pi * k / K)] for k in range(K)]); STEP = np.round(U / CELL).astype(int)      # moves of 1 m
HOLDS = []        # hold bars [(a, b)]: edge lines run through them, never along them
TAKEN = [None]    # raster of the centre and stand lines (picture's cells): no edge line runs there


def field(P, p, half):
    """paint along each heading at each cell of a window round p: 0 = none .. 1 = clear line; the bars across the shoulders are taken out"""
    m = int(10.0 / CELL); n = int(half / CELL) + m; g = np.arange(-n, n + 1) * CELL; X, Z = np.meshgrid(p[0] + g, p[1] + g); C = np.zeros((K // 2, len(g), len(g)), np.float32)
    for k in range(K // 2):
        t = U[k]; o = np.array([-t[1], t[0]]); v = []
        for q in (-1.3, -1.0, 0.0, 1.0, 1.3): v.append(sum(P.at(P.Y, X + o[0] * q + t[0] * a, Z + o[1] * q + t[1] * a) for a in (-0.7, 0.0, 0.7)) / 3)
        C[k] = v[2] - np.maximum((v[0] + v[1]) / 2, (v[3] + v[4]) / 2)
    F = np.clip((C - 1.5) / 7.0, 0, 1); bars(C, F); F[:, N.rwd(np.stack([X, Z], -1)) < 29.9] = 0
    if TAKEN[0] is not None: r, c = P.rc(X, Z); M = TAKEN[0]; F[:, M[np.clip(np.rint(r).astype(int), 0, M.shape[0] - 1), np.clip(np.rint(c).astype(int), 0, M.shape[1] - 1)] > 0] = 0
    for a, b in HOLDS:
        v = b - a; L = np.hypot(*v); v = v / L; q = np.stack([X - a[0], Z - a[1]], -1); near = (np.abs(-q[..., 0] * v[1] + q[..., 1] * v[0]) < 2.2) & (np.abs(q @ v - L / 2) < L / 2 + 2)
        if near.any(): k = int(round(math.atan2(v[1], v[0]) / (2 * math.pi / K))); F[np.ix_([(k + d) % (K // 2) for d in (-2, -1, 0, 1, 2)], *[np.arange(n_) for n_ in near.shape])] *= ~near
    return g[m:-m], F[:, m:-m, m:-m]   # (10 m more all round, so that no line seems to end at the window)


def bars(C, F):
    """a bar: straight paint over 5.5 m that stops within 10 m, and at its foot a line crosses (paint on both sides of the foot, square to the bar).
    Only the paint along the bar's own heading is taken out, the line at its foot stays whole"""
    n = C.shape[1]; pad = 24; W = np.pad(C, ((0, 0), (pad, pad), (pad, pad)), constant_values=-9.0); I, J = np.mgrid[0:n, 0:n] + pad; at = lambda A, d, a: A[I + int(round(d[1] * a / CELL)), J + int(round(d[0] * a / CELL))]
    kill = np.zeros((K // 2, n + 2 * pad, n + 2 * pad), bool); wide = np.stack([cv2.dilate(w, np.ones((3, 3), np.uint8)) for w in W]); near = lambda k, r: np.max([wide[(k + d) % (K // 2)] for d in range(-r, r + 1)], 0)
    for m in range(72):
        k = int(round(m / 3)) % K; a5 = math.radians(5 * m); t = np.array([math.cos(a5), math.sin(a5)]); o = np.array([-t[1], t[0]]); A = W[k % (K // 2)]; run = np.min([at(A, t, a) for a in (1.2, 2.2, 3.2, 4.2, 5.2, 6.0)], 0); hit = run > 5
        if not hit.any(): continue
        B, Q = near(k, 1), near(k + K // 4, 2); end = np.max([at(B, t, a) for a in (9.2, 10.0, 10.8)], 0) < 0.35 * run; back = at(B, t, -2.2) < 0.5 * run; sides = np.minimum(at(Q, o, 2.0), at(Q, o, -2.0))
        for i, j in zip(*np.nonzero(hit & end & back & (sides > 4) & (sides > 0.12 * run))):
            for a in np.arange(1.7, 9.0, CELL):
                y, x = int(round(i + pad + t[1] * a / CELL)), int(round(j + pad + t[0] * a / CELL))
                for d in range(-3, 4): kill[(k + d) % (K // 2), y - 1:y + 2, x - 1:x + 2] = True
    F[kill[:, pad:-pad, pad:-pad]] = 0


def take(P, L, wide=2.2):
    M = np.zeros(P.Y.shape, np.uint8)
    for c in L: r, q = P.rc(c[:, 0], c[:, 1]); cv2.polylines(M, [np.round(np.stack([q, r], 1) * 16).astype(np.int32)], False, 1, max(1, int(round(wide / 0.5))), 8, 4)
    TAKEN[0] = M


def ways(P, p, u, half=16.0, reach=34.0):
    """(cells, headings, cost, steps, previous) of all ways from p with heading u"""
    g, F = field(P, p, half); n = len(g); h0 = int(round(math.atan2(u[1], u[0]) / (2 * math.pi / K))) % K; idx = lambda k, i, j: (k * n + i) * n + j; I, J = np.mgrid[0:n, 0:n]; row, col, val = [], [], []
    for k in range(K):
        for dk in (-2, -1, 0, 1, 2):
            m = (k + dk) % K; i, j = I + STEP[m][1], J + STEP[m][0]; ok = (i >= 0) & (j >= 0) & (i < n) & (j < n); L = np.hypot(*(STEP[m] * CELL)); f = F[m % (K // 2)]
            row.append(idx(k, I[ok], J[ok])); col.append(idx(m, i[ok], j[ok])); val.append(L * (0.04 + 1.0 - f[i[ok], j[ok]] + (0.0, 0.06, 0.3)[abs(dk)]))
    A = csr_matrix((np.concatenate(val), (np.concatenate(row), np.concatenate(col))), shape=(K * n * n,) * 2); s = idx(h0, n // 2, n // 2)
    D, pr = dijkstra(A, indices=s, return_predecessors=True, limit=reach); return g, F, D, pr, n


def join_way(P, p, q, half=16.0, reach=34.0):
    """the cheapest way over the paint from the end of p to the end of q (both curves run towards the gap), or None"""
    d = q[-1] - p[-1]; g, F, D, pr, n = ways(P, p[-1], (lambda v: v / np.hypot(*v))(p[-1] - p[-5]), half, reach); v = q[-5] - q[-1]; i, j = int(round(d[1] / CELL)) + n // 2, int(round(d[0] / CELL)) + n // 2; h = int(round(math.atan2(v[1], v[0]) / (2 * math.pi / K))) % K
    if np.abs(d).max() > half - 1: return None
    b = min((D[(((h + a) % K) * n + i + di) * n + j + dj], (((h + a) % K) * n + i + di) * n + j + dj) for a in (-2, -1, 0, 1, 2) for di in (-1, 0, 1) for dj in (-1, 0, 1))
    if not b[0] < reach: return None
    x = to_xz(trace(pr, b[1]), p[-1], g, n); x[0], x[-1] = p[-1], q[-1]; return smooth(P, x, Lc=5.0) if len(x) > 4 else x


def walk(P, p, half, price=3.5):
    """on from the end of p over the paint: the way that gains most (its length less `price` times its cost), or None"""
    g, F, D, pr, n = ways(P, p[-1], (lambda v: v / np.hypot(*v))(p[-1] - p[-5]), half, 16.0); s = np.where(np.isfinite(D))[0]; to = np.arange(len(D)); ok = pr >= 0; to[ok] = pr[ok]; k = np.arange(len(D))
    ln = np.where(ok, np.hypot((k % n - to % n) * CELL, ((k // n) % n - (to // n) % n) * CELL), 0.0)
    for _ in range(8): ln, to = ln + ln[to], to[to]
    sc = ln[s] - price * D[s]
    if not len(s) or sc.max() < 3: return None
    x = to_xz(trace(pr, s[sc.argmax()]), p[-1], g, n); return smooth(P, np.vstack([p[-6:-1], x]), Lc=6.0, ends=(50.0, 0.0))[5:] if len(x) > 5 else None


def trace(pr, e):
    q = [e]
    while pr[q[-1]] >= 0: q.append(pr[q[-1]])
    return q[::-1]


def to_xz(q, p, g, n): q = np.array(q); return np.stack([p[0] + g[q % n], p[1] + g[(q // n) % n]], 1)


def smooth(P, c, Lc=8.0, ends=(50.0, 50.0)):
    """from cells to the middle of the paint"""
    a, b = c[0].copy(), c[-1].copy()
    for _ in range(3):
        c = resample(c, 1.0); 
        if len(c) < 5: return c
        t = tangents(c); nn = np.stack([-t[:, 1], t[:, 0]], 1); o = np.arange(-0.9, 0.91, 0.1); I = P.straight(c, np.r_[o - 1.2, o, o + 1.2], along=1.0)[0]; m = len(o); r = I[:, m:2 * m] - np.maximum(I[:, :m], I[:, 2 * m:]) - 2.0 * np.abs(o); k = r.argmax(1); v = r[np.arange(len(c)), k]; w = np.clip((v - 1.0) / 6.0, 0, 1)
        q = c + nn * (o[k] * (w > 0))[:, None]; q[0], q[-1] = a, b; c = fit(c, q, w, Lc=Lc, ends=ends)
    return c


def close(P, E, log=print, half=16.0):
    """free ends of edge lines: joined to the free end the paint leads to, else led on to where it stops"""
    free = [(i, e) for i, r in enumerate(E) if not r.get('closed') for e in (0, 1) if r['ends'][e] is None]; pos = {q: E[q[0]]['c'][0 if q[1] == 0 else -1] for q in free}; pre = {q: N.direction(E[q[0]]['c'], q[1], 4.0) for q in free}; way, best = {}, {}
    for q in free:
        p, u = pos[q], pre[q]; g, F, D, pr, n = ways(P, p, u, half); way[q] = {}
        for z in free:
            d = pos[z] - p
            if z == q or np.abs(d).max() > half - 1: continue
            i, j = int(round(d[1] / CELL)) + n // 2, int(round(d[0] / CELL)) + n // 2; h = int(round(math.atan2(-pre[z][1], -pre[z][0]) / (2 * math.pi / K))) % K; b = min((D[(((h + a) % K) * n + i + di) * n + j + dj], (((h + a) % K) * n + i + di) * n + j + dj) for a in (-2, -1, 0, 1, 2) for di in (-1, 0, 1) for dj in (-1, 0, 1))
            if b[0] > 30: continue
            x = to_xz(trace(pr, b[1]), p, g, n); L = float(np.hypot(*np.diff(x, axis=0).T).sum()) if len(x) > 1 else 0.0
            if b[0] < 0.42 * L + (2.6 if np.hypot(*d) < 9 else 1.2) and L < 46 and (q[0] != z[0] or L > 2): way[q][z] = (b[0] - 0.3 * L, x, L)
        s = np.where(np.isfinite(D))[0]; to = np.arange(len(D)); ok = pr >= 0; to[ok] = pr[ok]; k = np.arange(len(D)); ln = np.where(ok, np.hypot((k % n - to % n) * CELL, ((k // n) % n - (to // n) % n) * CELL), 0.0)
        for _ in range(7): ln, to = ln + ln[to], to[to]        # length of the way to each state
        sc = ln[s] - 3.5 * D[s]; best[q] = to_xz(trace(pr, s[sc.argmax()]), p, g, n) if len(s) and sc.max() > 1.5 else None      # (factor 3.5: a bar across the shoulder does not pay for the bend that leads onto it)
    link = {}
    for _, q, z in sorted((v[0], q, z) for q in way for z, v in way[q].items()):
        if q in link or z in link or q not in way[z]: continue
        link[q] = (z, way[q][z][1]); link[z] = (q, way[q][z][1][::-1])
    # put the pieces of each chain together
    out, seen = [], set()
    for i, r in enumerate(E):
        if i in seen: continue
        a, e = i, 0
        while (a, e) in link:                       # back to the first piece
            b, f = link[(a, e)][0]; a, e = b, 1 - f
            if a == i: break
        c, w, o, ends, J, wy = [], [], [], [None, None], [], []; first = (a, e); ends[0] = E[a]['ends'][e]
        while True:
            seen.add(a); q = E[a]; f = lambda v: v if e == 0 else v[::-1]; c += list(f(q['c'])); w += list(f(q['w'])); o += list(f(q['obs'])); wy += list(q.get('ways', [])); z = (a, 1 - e)
            if z not in link: ends[1] = q['ends'][1 - e]; closed = q.get('closed', False); break
            (b, k), x = link[z]; J.append((len(c), len(c) + max(0, len(x) - 2))); c += list(x[1:-1]); w += [0.6] * max(0, len(x) - 2); o += [True] * max(0, len(x) - 2)
            if (b, k) == first: closed = True; break
            a, e = b, k
        c, w, o = np.array(c), np.array(w, float), np.array(o, bool)
        if closed and J:                            # no joint at the seam
            k = max(8, min(j[0] for j in J) // 2); c, w, o = np.roll(c, -k, 0), np.roll(w, -k), np.roll(o, -k); J = [((a - k), (b - k)) for a, b in J]
        for a, b in sorted(J, reverse=True):
            a, b = max(0, a - 7), min(len(c), b + 7); m = c[a:b]; m = m[np.r_[True, np.hypot(*np.diff(m, axis=0).T) > 0.3]]; m = smooth(P, m); v = np.convolve(np.pad((N.contrast(P, m, along=1.0) > 1.5).astype(float), 2, mode='edge'), np.ones(5) / 5, 'valid') > 0.45
            c, w, o = np.vstack([c[:a], m, c[b:]]), np.r_[w[:a], v * 0.6, w[b:]], np.r_[o[:a], v, o[b:]]
        out.append({**r, 'c': c, 'w': w, 'obs': o, 'ways': wy, 'ends': ends, 'closed': bool(closed)})
    # ends without a partner: on to the last paint
    more = 0
    ids = {tuple(np.round(pos[q], 6)): q for q in free if q not in link}
    for r in out:
        if r['closed']: continue
        for e in (0, 1):
            q = ids.get(tuple(np.round(r['c'][-1 if e else 0], 6))); x = best.get(q) if q else None
            if x is None or len(x) < 3 or len(r['c']) < 9: continue
            f = (lambda v: v) if e else (lambda v: v[::-1]); a = f(r['c']); c = smooth(P, np.vstack([a[-7:], x[1:]]), ends=(50.0, 0.0)); o = N.contrast(P, c, along=1.0) > 1.5; k = len(c)
            while k > 6 and not o[k - 1]: k -= 1
            if k <= 7: continue
            more += k - 7; r['c'], r['w'], r['obs'] = f(np.vstack([a[:-7], c[:k]])), f(np.r_[f(r['w'])[:-7], np.full(k, 0.6)]), f(np.r_[f(r['obs'])[:-7], o[:k]])
    log('tight corners: %d of %d free ends joined over the paint, %d closed lines, %d m of paint added at other ends' % (len(link), len(free), sum(r['closed'] for r in out), more)); return out


def bars_out(E):
    """a bar across the shoulder taken for a line: short, straight, and no other line goes on from it"""
    X = [(r['c'][0 if e == 0 else -1], N.direction(r['c'], e)) for r in E if not r.get('closed') for e in (0, 1)]; T = N.cKDTree([x[0] for x in X]); out = []
    for r in E:
        c = r['c']
        if not r.get('closed') and len(c) < 15 and np.hypot(*(c[-1] - c[0])) > 0.97 * arc(c)[-1]:
            on = [any(X[j][1] @ N.direction(c, e) < -math.cos(math.radians(35)) for j in T.query_ball_point(c[0 if e == 0 else -1], 4.0)) for e in (0, 1)]
            if not any(on): continue
        out.append(r)
    return out
