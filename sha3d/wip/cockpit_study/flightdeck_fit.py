#!/usr/bin/env python3
"""Makes the rows of js/aircraft/flightdeck_types.js: cockpit windows and nose surface of one aircraft type in the form js/aircraft/flightdeck.js cuts (docs/phase4/flightdeck.md "Another type").

  node tools/aircraft/flightdeck_nose.mjs <model> <ICAO> > nose.json        the skin of the model's nose as r(station, angle), metres (this file calls it itself)
  python3 tools/aircraft/flightdeck_fit.py a320 [--in out/film/cockpit] [--write]

In:   panes_<type>.json  outlines of the panes in metres of the real aircraft (x forward from the nose tip, y up from the body's axis, z starboard), measured on photographs or the maker's drawing; not in the repository
      types/cams_<type>.json, types/sil_<type>.json, types/real_<type>.json  (Airbus) cameras of those photographs, the outline of the nose in them, the nose surface solved together with the cameras
Out:  per pane a plane (point, normal), a slight bulge, corners in that plane, bow of every edge, lengths of the roundings; the nose surface r(x, angle) as a table; `lift`: how far the model's own nose has to be moved
Method, panes: least squares; a flat pane is fitted in the photographs (the solved outline lies on a bent skin, the pane is a plate), a curved one in space.
Method, skin: least squares through the outline of the nose in the photographs (lines of sight that touch it), the solved nose (weak), the model's nose where nothing was measured, the pane planes; the crown behind the windows may only get flatter."""
import sys, json, os, subprocess, numpy as np
from scipy.interpolate import CubicSpline, RectBivariateSpline
from scipy.optimize import least_squares
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, '../..')
unit = lambda v: v / np.linalg.norm(v)
X = np.array([.05, .08, .12, .17, .23, .3, .38, .47, .56, .65, .75, .85, .96, 1.06, 1.17, 1.27, 1.38, 1.49, 1.59, 1.7, 1.8, 1.91, 2.01, 2.22, 2.43, 2.64, 2.85, 3.06, 3.27, 3.48, 3.69, 3.9, 4.11, 4.32, 4.53, 4.74, 4.95, 5.16, 5.37, 5.58, 5.79, 6.])
TH = np.r_[np.arange(0, 121, 7.5), 135, 150, 165, 180]; NX, NT = len(X), len(TH)

CFG = {
  # order of the corners: from the lower forward one counter-clockwise seen from outside. flat: the pane is a plate
  'a320': dict(file='a320', flat=[1, 1, 1], names=['windshield', 'sliding window', 'aft window'], panes=[['W1b', 'W2', 'W3', 'W4', 'W1a'], ['S1', 'S2', 'S3', 'S4', 'S5'], ['F5', 'F1', 'F2', 'F3', 'F4']], models=[('a320', 'A320'), ('a319', 'A319'), ('a321', 'A321')], tip=-.604, front=1.30, top=(1.79, .884)),
  'a333': dict(file='a333', flat=[1, 1, 1], names=['windshield', 'sliding window', 'aft window'], panes=[['Wx4', 'W2', 'W3', 'W4', 'Wx3'], ['S1b', 'S1t', 'S2b', 'S2t', 'S3', 'S4', 'S5'], ['F5', 'F1', 'F2', 'F3', 'F4']], models=[('a333', 'A333')], tip=-.139, front=1.2, top=(1.75, 1.42)),
  'a359': dict(file='a359', flat=[0, 0, 0], names=['windshield', 'lateral window', 'aft window'], panes=[['W1b', 'W2', 'W3', 'W4', 'W1a'], ['S1', 'S2', 'Sx1', 'S4'], ['F6', 'F1', [-3.60, .96, 1.52], [-3.80, .36, 1.80]]], models=[('a359', 'A359')], tip=-1.489, front=1.55, top=(2.26, 1.0)),
  'b738': dict(file='738', flat=[1, 1, 1], names=['windshield', 'side 2', 'side 3'], panes=None, models=[('b738', 'B738')], tip=None, front=1.40, top=(1.83, .82)),
}
# ---------------------------------------------------------------- one pane
class Pane:
    """the outline js/aircraft/flightdeck.js makePane draws: polygon with parabolic edges and conic roundings, on a plane with a bulge"""
    def __init__(s, c, n, bulge=np.zeros(6)): s.c = np.array(c, float); s.n = unit(np.array(n, float)); s.U = unit(np.cross([0, 1, 0], s.n)); s.V = np.cross(s.n, s.U); s.b = np.array(bulge, float)
    def h(s, q): u, v = q[..., 0], q[..., 1]; b = s.b; return b[0] * u * u + b[1] * u * v + b[2] * v * v + b[3] * u + b[4] * v + b[5]
    def at(s, q): q = np.asarray(q); return s.c + q[..., :1] * s.U + q[..., 1:2] * s.V + s.h(q)[..., None] * s.n
    def uv(s, p): d = np.asarray(p) - s.c; return np.stack([d @ s.U, d @ s.V], -1)
def ring(C, bow, ta, tb, off=0., ne=14, nf=9):
    k = len(C); C = np.asarray(C, float); D = np.roll(C, -1, 0) - C; L = np.hypot(*D.T); M = np.stack([D[:, 1], -D[:, 0]], 1) / L[:, None]
    tan = lambda i, t: unit(D[i] + 4 * bow[i] * (1 - 2 * t) * M[i])
    def x2(p, a, q, b): d = a[0] * b[1] - a[1] * b[0]; t = ((q[0] - p[0]) * b[1] - (q[1] - p[1]) * b[0]) / d; return p + a * t
    turn = np.array([np.arccos(np.clip(tan(i - 1, 1) @ tan(i, 0), -1, 1)) for i in range(k)]); P = []
    for i in range(k): a, b = tan(i - 1, 1), tan(i, 0); P.append(x2(C[i] + off * np.array([a[1], -a[0]]), a, C[i] + off * np.array([b[1], -b[0]]), b))
    P = np.array(P); DP = np.roll(P, -1, 0) - P; LP = np.hypot(*DP.T); MP = np.stack([DP[:, 1], -DP[:, 0]], 1) / LP[:, None]
    T = lambda i, base: max(.008, base + off * np.tan(turn[i] / 2)); pt = lambda i, t: P[i] + DP[i] * t + 4 * bow[i] * t * (1 - t) * MP[i]; out = []
    for i in range(k):
        j = (i + 1) % k; s0, s1 = T(i, tb[i]) / LP[i], 1 - T(j, ta[j]) / LP[i]; out += [pt(i, s0 + (s1 - s0) * q / ne) for q in range(ne)]
        p, sj = pt(i, s1), T(j, tb[j]) / LP[j]; r = pt(j, sj); A = x2(p, tan(i, s1), r, tan(j, sj)); W = np.cos(turn[j] / 2)
        for q in range(nf): f = q / nf; a, b, e = (1 - f) ** 2, 2 * W * f * (1 - f), f * f; out.append((a * p + b * A + e * r) / (a + b + e))
    return np.array(out)
def near(P, C):
    """distance of the points P from the closed polyline C"""
    A = C; D = np.roll(C, -1, 0) - C; L2 = (D ** 2).sum(1) + 1e-15; W = P[:, None] - A[None]; t = np.clip((W * D[None]).sum(-1) / L2, 0, 1); return np.linalg.norm(W - t[..., None] * D[None], axis=-1).min(1)
class Photo:
    def __init__(s, c): s.R = np.array(c['R']); s.C = np.array(c['C']); s.f = c['f']; s.c = np.array(c['size']) / 2; s.panes = c['panes']
    def proj(s, P): q = (P - s.C) @ s.R.T; return s.c + s.f * q[..., :2] / q[..., 2:3]
    def ray(s, uv): d = np.c_[(np.asarray(uv, float) - s.c) / s.f, np.ones(len(uv))] @ s.R; return d / np.linalg.norm(d, axis=1, keepdims=True)
def fit_pane(O, C3, R0, flat, views):
    """O: solved outline (n, 3); C3: corners; R0: their radii; views: [(photo, side)]"""
    c = O.mean(0); n = np.linalg.svd(O - c)[2][2]; n *= np.sign(n[0]); P = Pane(c, n)
    if not flat: q = P.uv(O); e = (O - c) @ P.n; A = np.c_[q[:, 0] ** 2, q[:, 0] * q[:, 1], q[:, 1] ** 2, q, np.ones(len(q))]; P.b = np.linalg.lstsq(np.r_[A, np.diag([.05, .05, .05, 0, 0, 0])], np.r_[e, np.zeros(6)], rcond=None)[0]
    k = len(C3); C = P.uv(C3); D = np.roll(C, -1, 0) - C; a = np.degrees(np.arctan2(D[:, 1], D[:, 0])); turn = (a - np.roll(a, 1) + 180) % 360 - 180; assert (turn > -15).all(), turn
    t0 = np.clip(np.array(R0) * np.tan(np.radians(np.clip(turn, 5, 130)) / 2), .01, .2); L = np.hypot(*D.T)
    x0 = np.r_[C.ravel(), np.zeros(k), t0, t0, np.zeros(3)]; up = np.r_[np.full(2 * k, np.inf), np.full(k, .14), .46 * np.roll(L, 1), .46 * L, [.12, .12, .05]]; lo = np.r_[np.full(2 * k, -np.inf), np.full(k, -.03), np.full(2 * k, .008), [-.12, -.12, -.05]]
    x0 = np.clip(x0, lo + 1e-6, up - 1e-6); T = [(f, sd, f.proj(O * [1, 1, sd]), f.f / np.linalg.norm(f.C - c)) for f, sd in views] if flat else []
    def make(x): t = x[-3:]; return (Pane(P.c + P.n * t[2], P.n + P.U * t[0] + P.V * t[1], P.b) if flat else P), x[:2 * k].reshape(k, 2), x[2 * k:3 * k], x[3 * k:4 * k], x[4 * k:5 * k]
    def res(x):
        Q, C_, b, ta, tb = make(x); K = ring(C_, b, ta, tb); S = Q.at(K); r = [near(Q.uv(O), K) * (.25 if T else 1), (x[2 * k:3 * k]) * .02, (x[3 * k:4 * k] - x[4 * k:5 * k]) * .02, x[-3:] * .02]
        for f, sd, uv, s in T: r.append(near(uv, f.proj(S * [1, 1, sd])) / s / np.sqrt(len(T)))
        return np.concatenate(r)
    z = least_squares(res, x0, bounds=(lo, up), x_scale=np.r_[np.full(2 * k, .01), np.full(3 * k, .01), [.01, .01, .01]], max_nfev=200).x; Q, C_, b, ta, tb = make(z); K = ring(C_, b, ta, tb); S = Q.at(K)
    e3 = near(O, S); e2 = [near(uv, f.proj(S * [1, 1, sd])) / s for f, sd, uv, s in T]; print('   off the solved outline rms %.2f max %.2f cm%s' % (100 * np.sqrt((e3 ** 2).mean()), 100 * e3.max(), '; seen in the photographs rms %s cm' % ' '.join('%.2f' % (100 * np.sqrt((e ** 2).mean())) for e in e2) if e2 else ''))
    return Q, C_, b, ta, tb
# ---------------------------------------------------------------- the nose surface
class Table:
    """r(x aft, angle from the crown) on the nodes X x TH, natural cubic splines both ways as js/aircraft/flightdeck_nose.js"""
    def __init__(s, tip): s.yc = np.array([tip * min(1, max(0, 1 - x / 6)) for x in X]); s.yf = CubicSpline(X, s.yc, bc_type='natural'); s.bx = CubicSpline(X, np.eye(NX), bc_type='natural'); s.bt = CubicSpline(np.r_[-TH[4:0:-1], TH], np.eye(NT + 4), bc_type='natural')
    def Bt(s, t):
        w = s.bt(np.clip(np.abs(np.atleast_1d(t)), 0, 180)); o = w[:, 4:].copy()
        for i in range(4): o[:, 4 - i] += w[:, i]
        return o
    def row(s, x, t, dx=0): x = np.atleast_1d(x).astype(float); t = np.broadcast_to(np.atleast_1d(t), x.shape); return (s.bx(x, dx)[:, :, None] * s.Bt(t)[:, None, :]).reshape(len(x), -1)
    def polar(s, p): p = np.asarray(p); y = p[..., 1] - s.yf(-p[..., 0]); return -p[..., 0], np.degrees(np.arctan2(np.abs(p[..., 2]), y)), np.hypot(y, p[..., 2])
def soft(t): t = np.clip(t, 0, 1); return t * t * (3 - 2 * t)
def fit_skin(T, panes, wide, file, real, photos, sil, cfg, log=True):
    A, B, W, tag = [], [], [], []
    def add(x, t, r, w, name): A.append(T.row(x, t)); B.append(np.atleast_1d(r)); W.append(np.broadcast_to(w, np.shape(np.atleast_1d(r))).astype(float)); tag.append((name, np.atleast_1d(x), np.broadcast_to(np.atleast_1d(t), np.shape(np.atleast_1d(x)))))
    def gap(p):   # metres from a point of the skin to the nearest frame
        return np.min([[(lambda K, q: near(q[None], K)[0] * (-1 if inside(K, q) else 1))(K, P.uv(p)) for (P, K) in panes]])
    gx, gt = np.meshgrid(np.r_[X[X < 1], np.arange(1.0, 6.01, .1)], np.arange(0, 181, 5.), indexing='ij'); gx, gt = gx.ravel(), gt.ravel(); f = file(gx, gt); re = real(gx, gt) if real else f
    y = T.yf(gx); d = np.array([gap(np.array([-a, yy + r * np.cos(np.radians(t)), r * np.sin(np.radians(t))])) if .9 < a < 4.4 and t < 100 else 9 for a, t, r, yy in zip(gx, gt, re, y)])
    below = soft((gt - 105) / 40); base = re * (1 - below) + f * below; w = (.30 if real else .8) * soft((d - .04) / .30); crown = real is not None
    if crown: w = w * np.where((gt < 40) & (gx > .8) & (gx < 3.8), .12, 1)       # (there the solved nose waves; the outlines in the photographs say more)
    k = w > 0; add(gx[k], gt[k], base[k], w[k], 'solved' if real else 'file')
    for (P, K), wd in zip(panes, wide):
        g = np.stack(np.meshgrid(np.arange(-.8, .8, .05), np.arange(-.8, .8, .05), indexing='ij'), -1).reshape(-1, 2); q = np.array([v for v in g if inside(K, v) or near(v[None], K)[0] < wd + .03]); x, t, r = T.polar(P.at(q)); add(x, t, r, 2.5, 'pane')
    R = file(np.repeat(X, NT), np.tile(TH, NX)); act = None
    S, Sb = [], []
    for t in np.arange(0, 181, 7.5):
        for x in np.r_[np.arange(.9, 6, .1)]: S.append(T.row(x, t, 2) * .010 * (.35 if x < 1.4 or x > 3.4 else 1)); Sb.append([0])
        for u in np.arange(.25, 1.0, .03): S.append(sum(c * T.row((u + s * .03) ** 2, t) / (u + s * .03) for s, c in ((-1, 1), (0, -2), (1, 1))) / .0009 * .004); Sb.append([0])   # (the round tip: r / sqrt(x) is what is smooth)
    for x in np.r_[np.arange(.08, .95, .09), np.arange(1, 6, .1)]:
        for t in np.arange(0, 181, 5.): S.append((T.row(x, t + 5) if t < 180 else T.row(x, 175)) * .010 / .0076 + T.row(x, abs(t - 5)) * .010 / .0076 - 2 * T.row(x, t) * .010 / .0076); Sb.append([0])
    S = np.concatenate(S); Sb = np.concatenate(Sb); A0, B0, W0 = np.concatenate(A), np.concatenate(B), np.concatenate(W)
    # behind the top of the windscreens the crown may only get flatter going aft
    AC, PV = [], []
    for t in (0, 7.5, 15, 22.5, 30, 37.5, 45):
        for x in np.arange(cfg['top'][0] + .22 + .012 * t, 6.0, .08): AC.append(T.row(x, t, 2)[0]); PV.append(-float(T.yf(x, 2)) * np.cos(np.radians(t)) - .015)
    AC, PV = np.array(AC), np.array(PV); act = np.zeros(len(PV), bool); info = []
    for it in range(14 if sil else 6):
        At, Bt, Wt = [A0], [B0], [W0]; info = []
        for k, uv in (sil or {}).items():
            ph = photos[k]; D = ph.ray(uv); s = np.linspace(-9, 9, 721) + np.linalg.norm(ph.C - np.array([-3, 0, 0])); P = ph.C + D[:, None] * s[None, :, None]; x, t, r = T.polar(P); ok = (x > .06) & (x < 5.6); xi = np.clip(x, .05, 6)
            rs = RectBivariateSpline(X, np.radians(TH), R.reshape(NX, NT), kx=3, ky=3).ev(xi, np.radians(t)); g = np.where(ok, r - rs, 9); j = g.argmin(1); i = np.arange(len(D)); m = (g[i, j] < .2) & (np.abs(j - 360) < 350)
            if not m.any(): continue
            i, j = i[m], j[m]; At.append(T.row(x[i, j], t[i, j])); Bt.append(r[i, j]); ww = np.where(t[i, j] > 120, .25, 1.6) * np.exp(-(g[i, j] / .12) ** 2) * min(1, ph.f / np.linalg.norm(ph.C) / 200); Wt.append(ww); info.append((k, x[i, j], t[i, j], g[i, j]))
        M = np.concatenate(At); V = np.concatenate(Bt); Q = np.concatenate(Wt)[:, None]
        R = np.linalg.lstsq(np.r_[M * Q, S, np.eye(NX * NT) * 2e-3, AC[act] * .1], np.r_[V * Q[:, 0], Sb, file(np.repeat(X, NT), np.tile(TH, NX)) * 2e-3, PV[act] * .1], rcond=None)[0]; bad = AC @ R > PV + .004; 
        if not (bad & ~act).any() and it > 5: break
        act |= bad
    if log:
        e = A0 @ R - B0; j = 0
        for (n, x, t), b in zip(tag, B): q = e[j:j + len(b)]; w = W0[j:j + len(b)] > (0 if n == 'pane' else .2); j += len(b); print('   %-7s n %5d  rms %.2f cm  worst %.1f' % (n, w.sum(), 100 * np.sqrt((q[w] ** 2).mean()), 100 * np.abs(q[w]).max()) if w.any() else '')
        for k, x, t, g in info: print('   outline in %s: %d places, rms %.2f cm, worst %.1f (x %.1f .. %.1f, angle %.0f .. %.0f)' % (k, len(x), 100 * np.sqrt((g ** 2).mean()), 100 * np.abs(g).max(), x.min(), x.max(), t.min(), t.max()))
        c = lambda x: float(T.yf(x)) + float(T.row(x, 0)[0] @ R); xx = np.arange(.6, 5.9, .2); print('   crown', ' '.join('%.2f' % c(x) for x in xx)); print('   slope', ' '.join('%.0f' % np.degrees(np.arctan((c(x + .1) - c(x - .1)) / .2)) for x in xx[1:-1]))
    return R.reshape(NX, NT)
def inside(K, q):
    a, b = K, np.roll(K, -1, 0); c = (a[:, 1] > q[1]) != (b[:, 1] > q[1]); return bool((c & (q[0] < (b[:, 0] - a[:, 0]) * (q[1] - a[:, 1]) / np.where(c, b[:, 1] - a[:, 1], 1) + a[:, 0])).sum() & 1)
# ---------------------------------------------------------------- one type
def file_nose(model, icao, tip): return json.loads(subprocess.run(['node', os.path.join(HERE, 'flightdeck_nose.mjs'), model, icao, str(tip)], capture_output=True, text=True, check=True).stdout)
def surf(o, key='r'): f = RectBivariateSpline(np.array(o['x']), np.array(o['th']), np.array(o[key]), kx=1, ky=1); return lambda x, t: f.ev(np.clip(x, o['x'][0], o['x'][-1]), np.clip(np.abs(t), 0, 180))
num = lambda v, d=3: (lambda s: ('-' if s.startswith('-') else '') + (s.lstrip('-').lstrip('0') if s.lstrip('-').startswith('0.') else s.lstrip('-')) if float(s) else '0')(('%.*f' % (d, v)).rstrip('0').rstrip('.'))
arr = lambda a, d=3: '[' + ', '.join(num(v, d) if np.isscalar(v) or isinstance(v, np.generic) else arr(v, d) for v in a) + ']'
LX, LT = np.array([0, .15, .4, .7, 1.0, 1.3, 1.6, 1.9, 2.2, 2.5, 2.8, 3.1, 3.4, 3.8, 4.2, 4.7, 5.3, 6.0, 6.8]), np.array([0, 10, 20, 30, 40, 50, 60, 75, 90, 105, 120, 140])
def run(name, src):
    c = CFG[name]; D = json.load(open(os.path.join(src, 'panes_%s.json' % c['file']))); g = lambda n: json.load(open(os.path.join(src, 'types/%s_%s.json' % (n, name)))); air = c['tip'] is not None
    photos = {k: Photo(v) for k, v in g('cams').items()} if air else {}; m0 = file_nose(*c['models'][0], c['tip'] if air else 0) if air else file_nose(*c['models'][0], 'mid'); tip = c['tip'] if air else m0['tip']; T = Table(tip); out = {'panes': [], 'names': c['names']}; P2 = []
    for i, p in enumerate(D['panes']):
        O = np.array(p['outline']); print(name, p['name'])
        if air: K = {q['name']: q for q in p['corners']}; C3 = np.array([K[a]['at'] if isinstance(a, str) else a for a in c['panes'][i]]); R0 = [K[a]['radius'] if isinstance(a, str) else .25 for a in c['panes'][i]]
        else: e = p['edges']; f = 'post' if 'post' in e else 'fwd'; o = [e[f][1], e['up'][1], e['up'][0], e['low'][1]]; C3 = np.array([p['corners'][a]['at'] for a in o]); R0 = [p['corners'][a]['radius_m'] for a in o]
        v = [(ph, sd) for ph in photos.values() for n, sd in ph.panes if n == p.get('id')]; Q, C, b, ta, tb = fit_pane(O, C3, R0, c['flat'][i], v); out['panes'].append((Q, C, b, ta, tb)); P2.append((Q, ring(C, b, ta, tb)))
    for a in range(len(P2)):   # posts
        for b in range(a + 1, len(P2)): A_, B_ = P2[a][0].at(P2[a][1]), P2[b][0].at(P2[b][1]); print('   %s to %s: at least %.1f cm' % (c['names'][a], c['names'][b], 100 * np.sqrt(((A_[:, None] - B_[None]) ** 2).sum(-1).min())))
    print('   between the windshields %.1f cm' % (200 * P2[0][0].at(P2[0][1])[:, 2].min()))
    real = surf(dict(g('real'), r=g('real')['real'])) if air else None; f0 = surf(m0); R = fit_skin(T, P2, [.03] * 3 if air else [.055] * 3, f0, real, photos, g('sil') if air else None, c); out.update(yc=T.yc, r=R, T=T)
    Rt = RectBivariateSpline(X, TH, R, kx=3, ky=3)
    for m, icao in c['models']:
        o = file_nose(m, icao, tip); fm = surf(o); gx, gt = np.meshgrid(LX, LT, indexing='ij'); fade = (1 - soft((gx - 4.6) / 1.6)) * (1 - soft((gt - 100) / 40)); d = (Rt.ev(np.clip(gx, .05, 6), gt) - fm(np.clip(gx, .05, 6), gt)) * fade; out.setdefault('lift', {})[m] = d; out.setdefault('scale', {})[m] = o['scale']
        x, t = np.meshgrid(np.arange(.1, 5, .1), np.arange(0, 100, 5.), indexing='ij'); q = Rt.ev(x, t) - fm(x, t); print('   %s: own nose against the table: mean %.1f rms %.1f worst %.1f cm' % (m, 100 * q.mean(), 100 * np.sqrt((q ** 2).mean()), 100 * np.abs(q).max()))
    return out
def text(name, o):
    P = ['      { c: %s, n: %s, corners: [%s],\n        bow: %s, ta: %s, tb: %s, bulge: %s }' % (arr(Q.c), arr(Q.n, 4), ', '.join(arr(v) for v in C), arr(b), arr(ta), arr(tb), arr(Q.b, 4)) for Q, C, b, ta, tb in o['panes']]
    return dict(panes='[\n' + ',\n'.join(P) + ']', skin='{\n      x: %s,\n      yc: %s,\n      theta: %s,\n      r: [\n%s] }' % (arr(X), arr(o['yc']), arr(TH, 1), ',\n'.join('        ' + arr(r) for r in o['r'])), lift={m: arr(np.round(d * 1000), 0) for m, d in o['lift'].items()}, scale=o['scale'])
if __name__ == '__main__':
    src = os.path.join(ROOT, 'out/film/cockpit'); a = [v for v in sys.argv[1:] if not v.startswith('--')]
    if '--in' in sys.argv: src = sys.argv[sys.argv.index('--in') + 1]; a.remove(src)
    for name in a or CFG:
        o = run(name, src); json.dump(text(name, o), open(os.path.join(src, 'types/row_%s.json' % name), 'w'))
