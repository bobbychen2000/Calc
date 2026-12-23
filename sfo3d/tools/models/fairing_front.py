#!/usr/bin/env python3
"""The front of the wing-to-body fairing of the two close-up models (data/models/b77w.sfom, b788.sfom) runs out into the body.

In the sources the fairing is a shell of its own that comes out of the round body: on the 777 with a hard step (0.35 m within 0.2 m of the station), on the
787 in flat facets half a metre long. This step works on the finished file, so the charts of the textures stay where they are and no livery has to be
painted again: every new corner lies on the straight texture map of the triangle it came from. It is called at the end of hero_777.py and hero_787.py --model.

How: body and fairing are read as heights over the body's axis (station x, angle round the axis); s = distance from the line where the fairing leaves the body.
Between s = -a (on the body) and s = b (on the fairing) the height is the smoothest surface that meets both without a kink (biharmonic). The fairing's
own triangles are divided and moved onto it, a skirt with the body's texture carries it out over the body. On the 787 the shell itself is made round first:
its heights are smoothed over `soft` metres, no more than a few centimetres anywhere, and its edge under the wing root (`join`) is a curve instead of straight pieces. a, b, soft: inf, chosen against the shape on photographs of
777-300ER N2749U and 787-9 N22995 (the fairing's front is a soft edge there); everything aft of `x1` stays as it is.

Usage: python3 tools/models/fairing_front.py [b77w b788]      (a file that has it already is left alone)"""
import os, sys
import numpy as np
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.sparse.linalg import spsolve
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(os.path.dirname(HERE), 'liveries'))
import atlas, common, sfom

# seed points of body and fairing, height of the axis, stations x1 (nothing changes aft of it) .. x0, full blend from x1 + ramp on, a, b, soft (m), half range of the angle, longest edge (m), cells of the skirt (3 cm steps)
CASES = {'b77w': dict(body=(-8, 2.8, 0), shell=(-26.5, -3.3, 0), yc=0.0, x1=-28.6, x0=-22.6, ramp=1.6, a=0.80, b=0.40, soft=0.0, T=1.75, wing=9.0, edge=0.10, cell=3),
         'b788': dict(body=(-8, 2.8, 0), shell=(-20, -3.2, 0.5), yc=-0.07, x1=-19.2, x0=-14.2, ramp=1.5, a=0.45, b=0.35, soft=0.16, T=1.75, wing=0.62, edge=0.30, cell=5,
                      join=((-19.264, -1.521, 3.191), (-20.495, -1.925, 2.959), (-22.098, -2.176, 2.997), (-26.22, -1.95, 3.09)))}
D = 0.03; R0 = 3.0                                    # grid: 3 cm along the body and round it
STEP = lambda a, b, x: np.clip((x - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((x - a) / (b - a), 0, 1))


class Grid:
    """heights of a set of triangles over the axis (y = yc, z = 0): r[station, angle], and the triangle that lies there"""
    def __init__(g, c): g.yc = c['yc']; g.xs = np.arange(c['x1'], c['x0'], D); g.th = np.arange(-c['T'], c['T'] + 1e-6, D / R0)
    def polar(g, P): y = P[..., 1] - g.yc; return P[..., 0], np.arctan2(P[..., 2], -y), np.hypot(y, P[..., 2])
    def point(g, x, a, r): return np.stack([x, g.yc - r * np.cos(a), r * np.sin(a)], -1)
    def at(g, F, x, a, order=1): return map_coordinates(F, [(np.asarray(x) - g.xs[0]) / D, (np.asarray(a) - g.th[0]) / (D / R0)], order=order, mode='nearest')
    def heights(g, V, ids):
        r = np.full((len(g.xs), len(g.th)), -1.0); own = np.full(r.shape, -1)
        for t in ids:
            p = V[t]; X, A, _ = g.polar(p)
            if X.max() < g.xs[0] or X.min() > g.xs[-1] or np.ptp(A) > 2.5: continue
            i0, i1 = np.searchsorted(g.xs, [X.min(), X.max()]); j0, j1 = np.searchsorted(g.th, [A.min() - .03, A.max() + .03]); n = np.cross(p[1] - p[0], p[2] - p[0]); l = np.linalg.norm(n)
            if i1 <= i0 or j1 <= j0 or l < 1e-9: continue
            x, a = np.meshgrid(g.xs[i0:i1], g.th[j0:j1], indexing='ij'); d = np.stack([0 * x, -np.cos(a), np.sin(a)], -1); o = np.stack([x, 0 * x + g.yc, 0 * x], -1); m = d @ n; m = np.where(np.abs(m) < 1e-9, 1e-9, m)
            q = ((p[0] - o) @ n) / m; H = o + q[..., None] * d; inn = q > 1.0
            for u, v in ((0, 1), (1, 2), (2, 0)): inn &= np.cross(p[v] - p[u], H - p[u]) @ n > -1e-6 * l
            w = r[i0:i1, j0:j1]; k = inn & (q > w); w[k] = q[k]; own[i0:i1, j0:j1][k] = t
        return r, own


def fill(r, own):
    """holes of the body under the fairing: the value ahead of them at the same angle"""
    r, own = r.copy(), own.copy(); ok = r > 0; i = distance_transform_edt(~ok, sampling=(1, 50), return_distances=False, return_indices=True); return r[tuple(i)], own[tuple(i)]


def smoothest(H, band):
    """fills the cells of `band` with the surface of least bending (biharmonic) that meets the cells around it in height and slope"""
    n = int(band.sum()); at = np.full(H.shape, -1); at[band] = np.arange(n); I, J = np.nonzero(band); rows, cols, val, rhs = [], [], [], np.zeros(n)
    for di, dj, w in ((0, 0, 20), (1, 0, -8), (-1, 0, -8), (0, 1, -8), (0, -1, -8), (1, 1, 2), (1, -1, 2), (-1, 1, 2), (-1, -1, 2), (2, 0, 1), (-2, 0, 1), (0, 2, 1), (0, -2, 1)):
        a, b = np.clip(I + di, 0, H.shape[0] - 1), np.clip(J + dj, 0, H.shape[1] - 1); k = at[a, b]; q = k >= 0; rows.append(np.flatnonzero(q)); cols.append(k[q]); val.append(np.full(q.sum(), float(w))); rhs[~q] -= w * H[a[~q], b[~q]]
    H = H.copy(); H[band] = spsolve(coo_matrix((np.concatenate(val), (np.concatenate(rows), np.concatenate(cols))), shape=(n, n)).tocsc(), rhs); return H


def divide(P, N, UV, src, T, M, want, L):
    """splits every edge longer than L of the triangles for which want(corners) holds at its middle, on both sides alike, until none is left"""
    for _ in range(8):
        E = np.stack([T, np.roll(T, -1, 1)], -1).reshape(-1, 2); long = np.linalg.norm(P[E[:, 0]] - P[E[:, 1]], axis=1) > L; long &= want((P[E[:, 0]] + P[E[:, 1]]) / 2) | want(P[E[:, 0]]) | want(P[E[:, 1]]); long = long.reshape(-1, 3)
        if not long.any(): break
        Q = np.sort(E, 1)[long.reshape(-1)]; U, inv = np.unique(Q, axis=0, return_inverse=True); inv = inv.reshape(-1); base = len(P); mid = np.full(T.shape, -1); mid[long] = base + inv
        n = N[U[:, 0]] + N[U[:, 1]]; P = np.vstack([P, (P[U[:, 0]] + P[U[:, 1]]) / 2]); N = np.vstack([N, n / np.maximum(np.linalg.norm(n, axis=1), 1e-9)[:, None]]); UV = np.vstack([UV, (UV[U[:, 0]] + UV[U[:, 1]]) / 2]); src = np.append(src, src[U[:, 0]])
        out, om = [T[~long.any(1)]], [M[~long.any(1)]]
        for t in np.flatnonzero(long.any(1)):
            a, b, c = T[t]; m = mid[t]; k = long[t].sum()
            if k == 3: r = [(a, m[0], m[2]), (m[0], b, m[1]), (m[2], m[1], c), (m[0], m[1], m[2])]
            elif k == 1: i = int(np.argmax(long[t])); a, b, c = T[t][[i, (i + 1) % 3, (i + 2) % 3]]; r = [(a, m[i], c), (m[i], b, c)]
            else:
                i = (int(np.argmin(long[t])) + 1) % 3; a, b, c = T[t][[i, (i + 1) % 3, (i + 2) % 3]]; u, v = m[i], m[(i + 1) % 3]; r = [(u, b, v)] + ([(a, u, v), (a, v, c)] if np.linalg.norm(P[a] - P[v]) < np.linalg.norm(P[c] - P[u]) else [(a, u, c), (u, v, c)])
            out.append(np.array(r)); om.append(np.full(len(r), M[t]))
        T, M = np.vstack(out), np.concatenate(om)
    return P, N, UV, src, T, M


def affine(V, W, t, X):
    """texture point of X on the straight map of triangle t (corners V, texture points W), also a little outside of it"""
    a, b, c = V[t, 0], V[t, 1], V[t, 2]; u, v, w = b - a, c - a, X - a; uu, uv, vv = (u * u).sum(-1), (u * v).sum(-1), (v * v).sum(-1); wu, wv = (w * u).sum(-1), (w * v).sum(-1); d = uu * vv - uv * uv; s, q = (vv * wu - uv * wv) / d, (uu * wv - uv * wu) / d
    return lambda K: K[t, 0] + s[..., None] * (K[t, 1] - K[t, 0]) + q[..., None] * (K[t, 2] - K[t, 0])


def join(P, N, UV, Z, T, M, chain, log=print):
    """the edge between the fairing's side and the underside of the wing root runs through the corners of `chain` in a curve instead of in straight pieces: its edges
    are divided every 15 cm and the new corners laid on the curve, for the triangles of both sides alike"""
    from scipy.interpolate import CubicSpline
    n0, far = len(T), 0
    for side in (-1, 1):
        K = np.array(chain) * [1, 1, side]; K = np.array([P[np.argmin(np.abs(P - k).sum(1))] for k in K]); assert np.abs(K - np.array(chain) * [1, 1, side]).max() < 0.02
        u = np.r_[0, np.cumsum(np.linalg.norm(np.diff(K, axis=0), axis=1))]; f = CubicSpline(u, K, bc_type='natural')
        for i in range(len(K) - 1):
            n = int(np.ceil((u[i + 1] - u[i]) / 0.15)); t = np.arange(1, n) / n; X = f(u[i] + t * (u[i + 1] - u[i])); far = max(far, np.linalg.norm(X - K[i] - t[:, None] * (K[i + 1] - K[i]), axis=1).max())
            at = [np.abs(P[T] - k).max(-1) < 0.0013 for k in (K[i], K[i + 1])]; hit = np.flatnonzero(at[0].any(1) & at[1].any(1)); A = np.linalg.norm(np.cross(P[T[hit, 1]] - P[T[hit, 0]], P[T[hit, 2]] - P[T[hit, 0]]), axis=1); hit = hit[A > 1e-6]
            assert len(hit) == 2, len(hit); new, nm = [], []
            for h in hit:
                a, b = int(np.argmax(at[0][h])), int(np.argmax(at[1][h])); o = 3 - a - b; a, b, o = T[h, a], T[h, b], T[h, o]; fwd = tuple(T[h]) in ((a, b, o), (b, o, a), (o, a, b)); r = len(P) + np.arange(n - 1)
                nn = N[a] + t[:, None] * (N[b] - N[a]); U = affine(P[T], None, np.full(n - 1, h), X)(UV[T]); P = np.vstack([P, X]); N = np.vstack([N, nn / np.linalg.norm(nn, axis=1)[:, None]]); UV = np.vstack([UV, U]); Z = np.append(Z, np.full(n - 1, Z[a], Z.dtype))
                e = np.r_[a, r, b]; new += [(e[j], e[j + 1], o) if fwd else (e[j + 1], e[j], o) for j in range(n)]; nm += [M[h]] * n
            keep = np.ones(len(T), bool); keep[hit] = False; T, M = np.vstack([T[keep], new]), np.concatenate([M[keep], nm])
    log('  join with the wing root: %d triangles more, the curve leaves the straight pieces by %.3f m at most' % (len(T) - n0, far)); return P, N, UV, Z, T, M


def build(m, c, log=print):
    P, N, UV, Z, T, M = (np.array(m[k]) for k in ('pos', 'nrm', 'uv', 'zone', 'idx', 'tri_mat')); g = Grid(c)
    if 'join' in c: P, N, UV, Z, T, M = join(P, N, UV, Z, T, M, c['join'], log)
    w = np.unique(np.round(P / 0.0012).astype(np.int64), axis=0, return_inverse=True)[1].reshape(-1); W = w[T]; q = Z[T[:, 0]] == 0; J = W[q]; n = w.max() + 1
    lab = connected_components(coo_matrix((np.ones(3 * len(J)), (J.ravel(), np.roll(J, -1, 1).ravel())), shape=(n, n)), False)[1][W[:, 0]]; lab[~q] = -1; V = P[T]; C = V.mean(1)
    pick = lambda p: np.bincount(lab[q & (np.abs(C - np.array(p)).max(1) < 0.5)]).argmax(); near = (C[:, 0] > c['x1'] - 4) & (C[:, 0] < c['x0'] + 4); fb, fs = (np.flatnonzero((lab == pick(c[k])) & near) for k in ('body', 'shell'))
    rb, ob = g.heights(V, fb); hole = rb < 0; rb, ob = fill(rb, ob); rf, _ = g.heights(V, fs); X, A = np.meshgrid(g.xs, g.th, indexing='ij'); amp = STEP(c['x1'], c['x1'] + c['ramp'], X)
    h = np.where(rf > 0, rf - rb, np.nan); h0 = h
    if c['soft']:                                      # the 787's facets: heights averaged over `soft` metres, without the wing (its lower skin stands far out)
        k = np.isfinite(h) & (h < c['wing'] + 9 * (np.abs(A) < 1.05)); a = gaussian_filter(np.where(k, h, 0), c['soft'] / D); b = gaussian_filter(k.astype(float), c['soft'] / D); h1 = a / np.maximum(b, 1e-6); f = amp * k * (1 - STEP(1.15, 1.35, np.abs(A))); h = np.where(k, h + f * (h1 - h), h)
        log('  shell made round: moved by %.3f m at most, %.3f m on average' % (np.nanmax(np.abs(h - h0)), np.nanmean(np.abs(h - h0)[f > .5])))
    inn = np.isfinite(h) & (h > 0); s = np.where(inn, distance_transform_edt(inn) - 0.5, 0.5 - distance_transform_edt(~inn)) * D
    band = (s > -c['a'] * amp) & (s < c['b'] * amp) & (amp > 0.02); band[[0, 1, -2, -1]] = False; H = smoothest(np.where(inn, h, 0), band); H[band] = np.maximum(H[band], 0)
    Hx, Ha = np.gradient(H, D, D / R0); Ha /= np.maximum(rb + H, 1); log('  blend: %d cells, greatest height over the old skins %.3f m' % (band.sum(), np.max((H - np.where(inn, h, 0))[band])))
    turn = lambda n, x, a: (lambda v: v / np.linalg.norm(v, axis=-1, keepdims=True))(n - g.at(Hx, x, a)[..., None] * np.array([1.0, 0, 0]) - g.at(Ha, x, a)[..., None] * np.stack([0 * a, np.sin(a), np.cos(a)], -1))
    # normal of the body under a point: of its triangle there, between the corners' normals
    def body_n(x, a, t):
        r = g.at(rb, x, a); n_ = affine(V, None, t, g.point(x, a, r))(N[T]); return n_ / np.linalg.norm(n_, axis=-1, keepdims=True)
    own = lambda x, a: ob[np.clip(np.round((x - g.xs[0]) / D).astype(int), 0, len(g.xs) - 1), np.clip(np.round((a - g.th[0]) / (D / R0)).astype(int), 0, len(g.th) - 1)]
    # the fairing's own triangles, divided to `edge` metres where they move, and moved
    lim = (s < c['b'] * amp + 0.10) & (amp > 0.02) if not c['soft'] else ((s < c['b'] * amp + 0.10) | (f > 0.01)) & (amp > 0.02); lim = lim.astype(float)
    def want(p): x, a, r = g.polar(p); return (x > g.xs[0]) & (x < g.xs[-1]) & (np.abs(a) < c['T']) & (g.at(lim, x, a) > 0.5)
    isf = np.zeros(len(T), bool); isf[fs] = True; v = V[fs].reshape(-1, 3); isf[fs] = (want(v) | want(V[fs].mean(1).repeat(3, 0))).reshape(-1, 3).any(1) | want((V[fs][:, [0, 1, 2]] + V[fs][:, [1, 2, 0]]).reshape(-1, 3) / 2).reshape(-1, 3).any(1)
    # (also the neighbours of divided edges)
    e = np.sort(np.stack([W, np.roll(W, -1, 1)], -1), -1).reshape(-1, 2); key = e[:, 0] * n + e[:, 1]; isf |= np.isin(key, key[np.repeat(isf, 3)]).reshape(-1, 3).any(1) & (lab == lab[fs[0]])
    # corners at the same place with other normals or texture points stay apart, but are moved alike: the shift depends on the place alone
    P2, N2, UV2, src, T2, M2 = divide(P, N, UV, np.arange(len(P)), T[isf], M[isf], want, c['edge']); u = np.unique(T2); x, a, r = g.polar(P2[u]); k = (x > g.xs[0]) & (x < g.xs[-1]) & (np.abs(a) < c['T']) & (np.abs(r - g.at(np.where(rf > 0, rf, rb), x, a)) < 0.12); u, x, a, r = u[k], x[k], a[k], r[k]
    sv, av = g.at(s, x, a), g.at(amp, x, a); hv = g.at(np.where(np.isfinite(h0), h0, 0), x, a); Hs = g.at(H, x, a); inb = (sv < c['b'] * av) & (av > 0.02) & (sv > -0.4); d = np.where(inb, Hs - (r - g.at(rb, x, a)), 0) - np.where(inb & (sv < 0), 0.004, 0)
    if c['soft']: dh = np.where(np.isfinite(h0), h - h0, 0); d = np.where(inb, d, g.at(dh, x, a) * (sv > 0))
    P2[u] = g.point(x, a, r + d); nb = turn(body_n(x, a, own(x, a)), x, a); f2 = (STEP(0.55, 1.0, np.clip(sv / np.maximum(c['b'] * av, 1e-3), 0, 1)) if not c['soft'] else np.where(inb, 0, 1 - g.at(f, x, a)))[:, None]; f2 = np.where((av > 0.02)[:, None], f2, 1); nn = nb * (1 - f2) + N2[u] * f2; N2[u] = nn / np.linalg.norm(nn, axis=1, keepdims=True)
    log('  fairing: %d triangles became %d, moved by %.3f m at most' % (isf.sum(), len(T2), np.abs(d).max()))
    # the skirt over the body, cells of `cell` grid steps
    n_ = c['cell']; i, j = np.meshgrid(np.arange(0, len(g.xs) - n_, n_), np.arange(0, len(g.th) - n_, n_), indexing='ij'); take = np.zeros(i.shape, bool); use = band & (s < 0.06)
    for di in range(n_ + 1):
        for dj in range(n_ + 1): take |= use[i + di, j + dj]
    i, j = i[take], j[take]; q4 = np.stack([np.stack([i, j], -1), np.stack([i + n_, j], -1), np.stack([i + n_, j + n_], -1), np.stack([i, j + n_], -1)], 1); tr = np.concatenate([q4[:, [0, 1, 2]], q4[:, [0, 2, 3]]]); xi, ai = g.xs[tr[..., 0]], g.th[tr[..., 1]]
    cx, ca = xi.mean(1), ai.mean(1); t = own(cx, ca); hs = H[tr[..., 0], tr[..., 1]]; ss = s[tr[..., 0], tr[..., 1]]; rr = rb[tr[..., 0], tr[..., 1]]; edge = ~band[tr[..., 0], tr[..., 1]]
    S = g.point(xi, ai, rr + hs - 0.004 * ((ss > 0) | edge)); on = g.point(xi, ai, rr); T3 = np.repeat(t[:, None], 3, 1); U = affine(V, None, T3, on)(UV[T]); nb = body_n(xi, ai, T3); NS = turn(nb, xi, ai)
    ok = np.cross(S[:, 1] - S[:, 0], S[:, 2] - S[:, 0]); flip = (ok * NS.mean(1)).sum(1) < 0; o = np.where(flip[:, None], [[0, 2, 1]], [[0, 1, 2]]); r_ = np.arange(len(S))[:, None]; S, U, NS = S[r_, o], U[r_, o], NS[r_, o]
    k = np.concatenate([np.round(S.reshape(-1, 3) / 1e-4), np.round(U.reshape(-1, 2) * 16384), np.round(NS.reshape(-1, 3) * 64), np.repeat(M[t], 3)[:, None]], 1).astype(np.int64); _, fi, inv = np.unique(k, axis=0, return_index=True, return_inverse=True); base = len(P2)
    log('  skirt: %d triangles' % len(S)); keep = ~isf; Tn = np.vstack([T[keep], T2, inv.reshape(-1, 3) + base]); Mn = np.concatenate([M[keep], M2, M[t]]); Pn, Nn, Un = np.vstack([P2, S.reshape(-1, 3)[fi]]), np.vstack([N2, NS.reshape(-1, 3)[fi]]), np.vstack([UV2, U.reshape(-1, 2)[fi]]); Zn = np.concatenate([Z[src], np.zeros(len(fi), Z.dtype)])
    order = np.argsort(np.array([[d_['mat'] for d_ in m['head']['draws']].index(x_) for x_ in Mn]), kind='stable'); return Pn, Nn, Un, Zn, Tn[order], Mn[order]


def patch(path):
    key = os.path.basename(path)[:-5]; m = sfom.load(path, False); h = dict(m['head'])
    if key not in CASES or h.get('fairingFront'): print(f'  {key}: fairing front as it is'); return
    print(f'  {key}: front of the wing-to-body fairing'); P, N, UV, Z, T, M = build(m, CASES[key]); h['fairingFront'] = 1
    draws = [dict(d, first=int(np.flatnonzero(M == d['mat'])[0]) * 3, count=int((M == d['mat']).sum()) * 3) for d in h['draws']]
    tex = [dict(t, data=bytes(m['raw'][m['B'] + t['offset']:m['B'] + t['offset'] + t['length']])) for t in h['textures']]
    atlas.write_sfom(key, h, P, N, UV, Z, T, h['mats'], draws, tex, h.get('atlas'), os.path.dirname(os.path.abspath(path)))


if __name__ == '__main__':
    for k in sys.argv[1:] or CASES: patch(os.path.join(common.MD, k + '.sfom'))
