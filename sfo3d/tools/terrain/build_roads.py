#!/usr/bin/env python3
"""Stage 2b: motorways, trunk roads, their ramps and the street bridges as ribbons with a measured height profile
-> refs/cache/terrain_work/roads.npz (used by build_height.py to seat the ground under them) and data/terrain/roads.bin.

One height per station (<= STEP m apart; OSM nodes shared between ways share one unknown), solved by sparse robust least squares from
  - at grade: the game ground surface (3DEP; build_height.py) averaged across the paved width,
  - bridges:  the median of the lidar returns classed 'bridge deck' (17) in the paved width around the station (fetch_lidar.py);
              where a deck was classed as ground: the returns next to the straight line between its ends; + the lift of the game ground
              against 3DEP (the airfield plane stands up to ~2 m above the real apron),
  - vertical curvature close to 0 (SIG_C), also over the joints of ways that continue each other,
  - overlapping surfaces at the same level (merges, gores, split carriageways) at the same height.
Cross slope: the lateral slope of the same samples, smoothed. A bridge station without lidar returns near the solution is 'inf'.
"""
import sys, time
import numpy as np, scipy.sparse as sp
from scipy.sparse.linalg import spsolve
from scipy.spatial import cKDTree
from scipy import ndimage as ndi
from shapely import contains_xy
from roadnet import *   # noqa: F403
import pack

STEP = 8.0
TAPER = 40.0
SIG_C = {'motorway': 0.0005, 'trunk': 0.0009, 'motorway_link': 0.0016, 'trunk_link': 0.0016}      # 1/m; streets 0.004
F_BRIDGE, F_OBS, F_LCOV, F_RCOV, F_LBAR, F_RBAR, F_STREET, F_TOE = 1, 2, 4, 8, 16, 32, 64, 128      # F_TOE: slope that closes an open end into the ground (build_approaches.close_ends): not lifted by the page, no seat, no check


def smooth_line(a, before, after):
    """centripetal Catmull-Rom through the OSM nodes, sampled at <= STEP m; the nodes stay stations. Returns xz, index of the node or -1"""
    P = np.vstack([before if before is not None else 2 * a[0] - a[1], a, after if after is not None else 2 * a[-1] - a[-2]]); O, K = [], []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1:i + 3]; L = np.hypot(*(p2 - p1)); n = max(1, int(np.ceil(L / STEP))); t = np.arange(n) / n
        d = [max(1e-3, np.hypot(*(q - p))) ** 0.5 for p, q in ((p0, p1), (p1, p2), (p2, p3))]
        m1 = ((p1 - p0) / d[0] - (p2 - p0) / (d[0] + d[1]) + (p2 - p1) / d[1]) * d[1]; m2 = ((p2 - p1) / d[1] - (p3 - p1) / (d[1] + d[2]) + (p3 - p2) / d[2]) * d[1]
        u = t[:, None]; q = (2 * u ** 3 - 3 * u ** 2 + 1) * p1 + (u ** 3 - 2 * u ** 2 + u) * m1 + (-2 * u ** 3 + 3 * u ** 2) * p2 + (u ** 3 - u ** 2) * m2
        q0 = p1 + (p2 - p1) * u; dev = np.hypot(*(q - q0).T).max(); q = q if dev < 6 else q0; O.append(q); K += [i - 1] + [-1] * (n - 1)
    O.append(P[-2][None]); K.append(len(a) - 1); return np.vstack(O), np.array(K)


def tangents(xz):
    t = np.gradient(xz, axis=0); return t / np.maximum(1e-6, np.hypot(*t.T))[:, None]


class Grid:
    def __init__(s, a, win=NEAR, d=2.5): s.a, s.w, s.d = a, win, d
    def __call__(s, x, z): return ndi.map_coordinates(s.a, [(np.asarray(z) - s.w[1]) / s.d, (np.asarray(x) - s.w[0]) / s.d], order=1, mode='nearest')


def b3d_levels(d=1.0):
    """top heights of the airport's own roadway model on a 1 m plan grid: (grid of the highest, of the lowest surface, origin)"""
    T = b3d_roadways(); N = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]); T = T[np.abs(N[:, 1]) > 0.8 * np.linalg.norm(N, axis=1)]; o = T.reshape(-1, 3).min(0)[[0, 2]] - 3; s = np.ceil((T.reshape(-1, 3).max(0)[[0, 2]] - o) / d).astype(int) + 4
    hi = np.full((s[1], s[0]), -99, np.float32); lo = np.full((s[1], s[0]), 999, np.float32); m = T[:, :, 1].mean(1)
    for k in np.argsort(m): cv2.fillConvexPoly(hi, np.round((T[k][:, [0, 2]] - o) / d * 16).astype(np.int32), float(m[k]), cv2.LINE_8, 4)
    for k in np.argsort(-m): cv2.fillConvexPoly(lo, np.round((T[k][:, [0, 2]] - o) / d * 16).astype(np.int32), float(m[k]), cv2.LINE_8, 4)
    return hi, lo, o, d


def clusters(y, gap=1.2):
    y = np.sort(y); c = np.split(y, np.nonzero(np.diff(y) > gap)[0] + 1); return [(float(np.median(q)), len(q)) for q in c]


def solve(game, raw, water, flat, log=print, win=NEAR, srcs=('motorways', 'streets'), skip=(), pins=()):
    """win, srcs, skip (OSM ids), pins [(x, z, y)] (heights that are known at a station): build_approaches.py solves other windows with the same rows"""
    t0 = time.time(); W = [w for w in network(win, srcs=srcs) if w['id'] not in skip]; X0, Z0, X1, Z1 = win; G = Grid(game, win); lift = np.where(water, 0, np.clip(game - raw, 0, 3)); lift = cv2.blur(lift.astype(np.float32), (25, 25)); LF = Grid(lift, win)
    # ends -> ways that continue there
    E = defaultdict(list)
    for k, w in enumerate(W): E[key(w['xz'][0])].append((k, 0)); E[key(w['xz'][-1])].append((k, 1))
    def cont(k, end):
        a = W[k]['xz']; p, q = (a[0], a[1]) if end == 0 else (a[-1], a[-2]); d = (p - q) / max(1e-6, np.hypot(*(p - q))); best = None
        for j, e in E[key(p)]:
            if j == k: continue
            b = W[j]['xz']; r = b[1] if e == 0 else b[-2]; c = np.dot(r - p, d) / max(1e-6, np.hypot(*(r - p)))
            if c > 0.85 and (best is None or c + 0.1 * (W[j]['rank'] == W[k]['rank']) > best[0]): best = (c + 0.1 * (W[j]['rank'] == W[k]['rank']), r)
        return None if best is None else best[1]
    S = []; NID = {}; nid = 0      # stations; shared unknowns
    for k, w in enumerate(W):
        a = w['xz']; before, after = cont(k, 0), cont(k, 1); w['ext'] = [0, 0]
        if w['street']:      # a short approach on the ground on both sides (the street itself is only painted)
            d0 = (a[0] - a[1]) / np.hypot(*(a[0] - a[1])); d1 = (a[-1] - a[-2]) / np.hypot(*(a[-1] - a[-2]))
            if before is None and len(E[key(a[0])]) == 1: a = np.vstack([a[0] + d0 * 12, a[0] + d0 * 6, a]); w['ext'][0] = 2
            if after is None and len(E[key(a[-1])]) == 1: a = np.vstack([a, a[-1] + d1 * 6, a[-1] + d1 * 12]); w['ext'][1] = 2
        q, kn = smooth_line(a, before, after); br = np.full(len(q), w['bridge'])
        if w['ext'][0]: br[:np.nonzero(kn == 2)[0][0]] = False
        if w['ext'][1]: br[np.nonzero(kn == len(a) - 3)[0][0] + 1:] = False
        m = (q[:, 0] > X0 + 4) & (q[:, 0] < X1 - 4) & (q[:, 1] > Z0 + 4) & (q[:, 1] < Z1 - 4)
        lab, n = ndi.label(m)
        for c in range(1, n + 1):
            i = np.nonzero(lab == c)[0]
            if len(i) < 2: continue
            ids = []
            for t in i:
                if kn[t] >= 0:
                    kk = key(a[kn[t]])
                    if kk not in NID: NID[kk] = nid; nid += 1
                    ids.append(NID[kk])
                else: ids.append(nid); nid += 1
            S.append({'way': k, 'xz': q[i], 'id': np.array(ids), 'br': br[i], 'w': w['w']})
    n = nid
    # the airport's own roadway model (roadways.glb) draws these stretches: cut here, and the ribbons meet its deck height at the seam
    hi, lo, o, d_ = b3d_levels(); IDS = b3d_ways()
    for s in S:
        i, j = np.round((s['xz'][:, 0] - o[0]) / d_).astype(int), np.round((s['xz'][:, 1] - o[1]) / d_).astype(int); m = (i >= 0) & (j >= 0) & (i < hi.shape[1]) & (j < hi.shape[0]); ii, jj = np.where(m, i, 0), np.where(m, j, 0); s['yb'] = np.where(m & (hi[jj, ii] > -90) & (hi[jj, ii] - lo[jj, ii] < 1.6), hi[jj, ii], np.nan); m &= hi[jj, ii] > -90
        gl = G(s['xz'][:, 0], s['xz'][:, 1]); low = ~s['br']; u = low & m & (lo[jj, ii] - gl < 5); s['yb'][low] = np.nan; s['yb'][u] = lo[jj, ii][u]; m &= ~low | u      # (a surface level road under one of its decks is not cut)
        s['cut'] = ndi.binary_closing(np.pad(m, 4, mode='edge'), iterations=3)[4:-4] if W[s['way']]['id'] in IDS else np.zeros(len(i), bool)
    log(f'{len(W)} ways, {len(S)} strips, {sum(len(s["id"]) for s in S)} stations, {n} unknown heights')
    # observations
    g_i, g_y, g_s = [], [], []; b_i = []; b_c = []; c_i, c_y = [], []
    for s in S:
        w = W[s['way']]; t = tangents(s['xz']); s['t'] = t; nr = np.column_stack([-t[:, 1], t[:, 0]]); s['n'] = nr      # n = to the right of the way (x east, z south: right of (tx, tz) is (-tz, tx))
        half = w['w'] / 2; off = np.linspace(-0.92, 0.92, 7) * half; P = s['xz'][:, None, :] + nr[:, None, :] * off[None, :, None]; gy = G(P[..., 0], P[..., 1]); s['gy'] = gy.mean(1); med = np.median(gy, 1)
        A = np.column_stack([np.ones(7), off]); s['gt'] = np.linalg.lstsq(A, gy.T, rcond=None)[0][1]; s['tw'] = np.where(s['br'], 0.0, 1.0)
        # distance to the next bridge station: less trust in the ground next to an abutment
        d = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(s['xz'], axis=0).T))]); s['d'] = d; bd = d[s['br']]; near = np.full(len(d), 999.0) if not len(bd) else np.abs(d[:, None] - bd[None]).min(1); s['nb'] = near
        cd = d[s['cut']]; s['nc'] = np.full(len(d), 999.0) if not len(cd) else np.abs(d[:, None] - cd[None]).min(1)
        for i in np.nonzero(s['cut'] & ~np.isnan(s['yb']))[0]: c_i.append(s['id'][i]); c_y.append(float(s['yb'][i]))
        for i in np.nonzero(~s['br'] & ~s['cut'])[0]: g_i.append(s['id'][i]); g_y.append(med[i] if w['w'] > 9 else s['gy'][i]); g_s.append(0.30 + (0.9 if near[i] < 9 else 0.3 if near[i] < 18 else 0))
        s['lt'] = np.full(len(d), np.nan); s['obs'] = np.zeros(len(d), bool)
        if s['br'].any():
            f = os.path.join(LID, 'br', f"{w['id']}.npz"); D = np.load(f) if os.path.exists(f) else None
            if D is None or not len(D['x']): continue
            p = np.column_stack([D['x'], D['z']]).astype(float); y = D['y'].astype(float); c = D['c']; T = cKDTree(s['xz']); dd, ii = T.query(p); rel = p - s['xz'][ii]; lat = (rel * nr[ii]).sum(1); lon = (rel * t[ii]).sum(1); ok = (np.abs(lat) < half - 0.3) & (np.abs(lon) < STEP)
            lf = LF(s['xz'][:, 0], s['xz'][:, 1])
            m17 = ok & (c == 17)
            for i in np.nonzero(s['br'] & ~s['cut'])[0]:
                j = m17 & (ii == i); src = 17
                if j.sum() < 6: j = ok & (ii == i) & np.isin(c, (1, 2)); src = 2
                if j.sum() < 6: continue
                cl = [(m + lf[i], k) for m, k in clusters(y[j]) if k >= max(5, 0.08 * j.sum())]
                if cl: b_i.append(s['id'][i]); b_c.append((s, i, cl, src, lat[j], y[j] + lf[i]))
    if len(pins):
        T = cKDTree(np.array([p[:2] for p in pins]))
        for s in S:
            d, j = T.query(s['xz'])
            for i in np.nonzero(d < 0.05)[0]: c_i += [s['id'][i]] * 3; c_y += [float(pins[j[i]][2])] * 3
    # curvature rows
    R = []; GR = []; inc = defaultdict(list)
    for s in S:
        h = W[s['way']]['tags']['highway']; sg = SIG_C.get(h, 0.004); ids, d = s['id'], s['d']
        for i in range(1, len(ids) - 1):
            a, b = d[i] - d[i - 1], d[i + 1] - d[i]; GR.append((ids[i - 1], ids[i], 1 / (max(a, 1.0) * 0.09))); L = max(3.0, (a + b) / 2); a, b = max(a, 1.0), max(b, 1.0); R.append((ids[i - 1], ids[i], ids[i + 1], 1 / a, -(1 / a + 1 / b), 1 / b, 1 / (sg * L) * min(1, L / STEP) ** 0.5))
        inc[ids[0]].append((s, ids[1], s['xz'][1] - s['xz'][0], sg)); inc[ids[-1]].append((s, ids[-2], s['xz'][-2] - s['xz'][-1], sg))
    for c, L_ in inc.items():
        for a in range(len(L_)):
            for b in range(a + 1, len(L_)):
                (sa, ia, da, ga), (sb, ib, db, gb) = L_[a], L_[b]; la, lb = np.hypot(*da), np.hypot(*db)
                if np.dot(da, db) / (la * lb) < -0.85: h1, h2 = max(1, la), max(1, lb); R.append((ia, c, ib, 1 / h1, -(1 / h1 + 1 / h2), 1 / h2, 1 / (max(ga, gb) * max(3, (h1 + h2) / 2))))
    # weak level rows (free ends)
    def assemble(b_y, b_w, g_w, cpl):
        r, c, v, y = [], [], [], []; k = 0
        for a, b, d, p, q, u, w_ in R: r += [k] * 3; c += [a, b, d]; v += [p * w_, q * w_, u * w_]; y.append(0); k += 1
        for a, b, w_ in GR: r += [k] * 2; c += [a, b]; v += [w_, -w_]; y.append(0); k += 1
        for i, yy in zip(c_i, c_y): r.append(k); c.append(i); v.append(12.0); y.append(yy * 12.0); k += 1
        for i, yy, s_, w_ in zip(g_i, g_y, g_s, g_w): r.append(k); c.append(i); v.append(w_ / s_); y.append(yy * w_ / s_); k += 1
        for (i, yy, w_) in zip(b_i, b_y, b_w): r.append(k); c.append(i); v.append(w_ / 0.12); y.append(yy * w_ / 0.12); k += 1
        for i, js, ws, rhs, w_ in cpl:
            r += [k] * (1 + len(js)); c += [i] + list(js); v += [w_] + [-q * w_ for q in ws]; y.append(rhs * w_); k += 1
        for i in range(n): r.append(k); c.append(i); v.append(1e-4); y.append(1e-4 * 20); k += 1
        A = sp.csr_matrix((v, (r, c)), (k, n)); return spsolve((A.T @ A).tocsc(), A.T @ np.array(y))
    gy, gs = np.array(g_y), np.array(g_s); gi = np.array(g_i); bi = np.array(b_i)
    # start: the cluster with the most returns (street bridges: the one nearest to the ground level at the ends)
    y0 = np.zeros(n); by = np.array([max(cl, key=lambda q: q[1])[0] if src == 17 else np.nan for _, _, cl, src, _, _ in b_c]); bw = np.where(np.isnan(by), 0, 1.0); by = np.nan_to_num(by); gw = np.ones(len(gi)); cpl = []
    for it in range(9):
        Y = assemble(by, bw, gw, cpl); r = np.abs(Y[gi] - gy) / gs; gw = np.where(r < 1.5, 1, np.sqrt(1.5 / np.maximum(r, 1.5)))
        for q, (s, i, cl, src, la, yy) in enumerate(b_c):
            d = [abs(m - Y[s['id'][i]]) for m, k in cl]; j = int(np.argmin(d)); lim = (3.0, 2.0, 1.5, 1.2, 1.0, 0.8, 0.7, 0.6, 0.6)[it] * (1 if src == 17 else 0.7); by[q] = cl[j][0]; rr = d[j] / 0.4
            bw[q] = (1.0 if rr < 1 else (1 / rr) ** 0.5) * (1 if src == 17 else 0.4) if d[j] < lim or it < 2 and src == 17 and len(cl) == 1 else 0.0
            if it < 2 and bw[q] == 0 and src == 17: bw[q] = 0.15
            if s['nc'][i] < 160: bw[q] *= (s['nc'][i] / 160) ** 2 * 0.3
        if it in (3, 5, 7): cpl = couple(S, W, Y)
    # cross slopes
    for q, (s, i, cl, src, la, yy) in enumerate(b_c):
        if bw[q] <= 0: continue
        s['obs'][i] = True; m = np.abs(yy - by[q]) < 1.0
        if m.sum() > 12 and np.ptp(la[m]) > 0.5 * s['w']: s['lt'][i] = np.polyfit(la[m], yy[m], 1)[0]
    for s in S:
        t = np.where(s['br'], s['lt'], np.where(s['nb'] < 10, np.nan, s['gt'])); ok = ~np.isnan(t) & (np.abs(t) < 0.13); s['y'] = Y[s['id']]
        if W[s['way']]['street'] or not ok.any(): s['tilt'] = np.zeros(len(t)); continue
        v, wg = np.where(ok, t, 0), ok.astype(float); sg = 3.0; s['tilt'] = np.clip(ndi.gaussian_filter1d(v, sg, mode='nearest') / np.maximum(1e-3, ndi.gaussian_filter1d(wg, sg, mode='nearest')), -0.1, 0.1)
    R_ = Y[gi] - gy; br_r = np.array([by[q] - Y[b_c[q][0]['id'][b_c[q][1]]] for q in range(len(b_c)) if bw[q] > 0] or [0.0])
    log(f'at grade: rms to the ground {np.sqrt(np.mean(R_ ** 2)):.3f} m, p95 {np.percentile(np.abs(R_), 95):.3f} | decks: {len(br_r)} stations with lidar, rms {np.sqrt(np.mean(br_r ** 2)):.3f} m, p95 {np.percentile(np.abs(br_r), 95):.3f} | {time.time() - t0:.0f} s')
    return W, S


def couple(S, W, Y):
    """rows that tie overlapping surfaces of the same level: y_a(station) = y_b(foot point)"""
    X = np.vstack([s['xz'] for s in S]); sid = np.concatenate([np.full(len(s['id']), k) for k, s in enumerate(S)]); loc = np.concatenate([np.arange(len(s['id'])) for s in S]); T = cKDTree(X); out = []
    for k, s in enumerate(S):
        y = Y[s['id']]; N = T.query_ball_point(s['xz'], s['w'] / 2 + 12)
        for i, c in enumerate(N):
            best = {}
            for j in c:
                q = sid[j]
                if q == k: continue
                d = np.hypot(*(X[j] - s['xz'][i]))
                if q not in best or d < best[q][0]: best[q] = (d, loc[j])
            for q, (d, j) in best.items():
                b = S[q]; r = s['xz'][i] - b['xz'][j]; lat = float(r @ b['n'][j]); lon = float(r @ b['t'][j])
                if abs(lat) > (b['w'] + s['w']) / 2 + 0.5 or abs(lon) > STEP: continue
                j2 = min(max(j + (1 if lon > 0 else -1), 0), len(b['id']) - 1); h = max(1e-3, np.hypot(*(b['xz'][j2] - b['xz'][j]))); u = min(1, abs(lon) / h) if j2 != j else 0
                yb = Y[b['id'][j]] * (1 - u) + Y[b['id'][j2]] * u
                if s['id'][i] in (b['id'][j], b['id'][j2]) or abs(yb - y[i]) > 1.6 or b['br'][j] != s['br'][i] and abs(yb - y[i]) > 0.8: continue
                ti = b.get('tilt'); out.append((s['id'][i], (b['id'][j], b['id'][j2]), (1 - u, u), 0.0, 1 / 0.10))
    return out


# deck of the San Mateo-Hayward Bridge at its two landings, measured by build_approaches.py --measure: median of the lidar returns within 6 m of the
# axis, (distance from the western / before the eastern end of the OSM way, y). West: CA_CaliforniaGaps_3_B23 (2023), class 17; both carriageways
# equal within 2 cm. East: ARRA-CA_SanFranCoast_2010 (the only survey with returns on the deck), eastbound and westbound; the pavement behind the
# abutment agrees with CA_AlamedaCo_2_2021 within 0.1 m
SMB_W = ((0, 5.70), (20, 6.32), (40, 6.97), (60, 7.63), (80, 8.23), (100, 8.89), (120, 9.51), (140, 10.14), (160, 10.77), (180, 11.40), (200, 11.96))
SMB_E = {42248740: ((0, 4.21), (20, 4.22), (40, 4.25), (60, 4.26), (100, 4.26), (140, 4.27), (200, 4.26)), 156047241: ((0, 4.17), (20, 4.19), (40, 4.23), (80, 4.23), (120, 4.24), (140, 4.19), (160, 4.15), (200, 4.13))}
SMB_IDS = (42248740, 156047241)


def smb_profile(way, s, sc, length, top, HI=3058.0, sag=120.0):
    """deck height at the distances s from the western end; sc: middle of the channel span. (y, observed)"""
    ws, wy = np.array(SMB_W, float).T; e = np.array(SMB_E[way], float); end = length - s; g = (wy[-1] - wy[0]) / (ws[-1] - ws[0]); H = sc - ws[-1]; low = float(np.median(e[:, 1]))
    L = 4 * (H - (top - wy[-1]) / g)      # the measured grade runs on into a parabola that meets the published clearance in mid channel: its length follows
    u = np.abs(s - sc); drop = lambda gr: np.where(u > L / 2, gr * (u - L / 4), gr * u * u / L); y = top - drop(g); ge = (top - low) / (HI - sc - L / 4); ye = top - drop(ge)
    v = np.clip(HI + sag - s, 0, None); ye = np.where(s > HI + sag, low, np.where(s > HI - sag, low + ge * v * v / (4 * sag), ye))      # sag curve at the foot of the eastern grade
    y = np.where(s < sc, y, ye); y = np.where(s <= ws[-1], np.interp(s, ws, wy), y); m = end <= e[-1, 0]; t = np.clip((end - e[-1, 0]) / 200, 0, 1); y = np.where(m, np.interp(end, e[:, 0], e[:, 1]), np.where(end < e[-1, 0] + 200, e[-1, 1] * (1 - t) + low * t, y)); return y, (s <= ws[-1]) | m


def smb(W):
    """San Mateo-Hayward Bridge (CA-92). Measured (lidar): the deck of its first 200 m at both landings, SMB_W, SMB_E. Published: 41.1 m vertical and 201.1 m
    horizontal clearance (NOAA ENC, US harbour band, VERCLR / HORCLR; Coast Pilot 7: 135 ft), the racon at the middle of the channel span, spans 750 / 375 /
    292 ft, 9 x 208 ft west and 10 of 186-208 ft east of them, high-rise 1.9 mi, trestle 871 spans in 5.1 mi (MTC fact sheet, Wikipedia). MHW y = MSL (0.99
    NAVD88) + 0.907 (NOAA 9414458) = 0.90. Inferred (src inf): girder depths, the profile between the landings (measured western grade, clearance in mid
    channel, the trestle level at the height of its measured eastern end)"""
    MHW, CLR, DEEP, HI = 0.90, 41.1, 4.6, 3058.0; S, P = [], []; rx, rz = (float(v[0]) for v in ll2w([37.5836963], [-122.2516258]))
    for e in osm('motorways'):
        if e['id'] not in SMB_IDS: continue
        t = e['tags']; a = way_xz(e); w, n, l, r = width(t); W.append({'id': e['id'], 'tags': t, 'xz': a, 'bridge': True, 'w': w, 'lanes': n, 'ls': l, 'rs': r, 'rank': 0, 'street': False, 'oneway': True})
        q, kn = smooth_line(a, None, None); d = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(q, axis=0).T))]); west = q[0, 0] < q[-1, 0]; s = d if west else d[-1] - d      # distance from the west end
        sc = float(s[np.argmin(np.hypot(q[:, 0] - rx, q[:, 1] - rz))]); y, ob = smb_profile(e['id'], s, sc, float(d[-1]), MHW + CLR + DEEP)
        tt = tangents(q); u = np.abs(s - sc); dep = np.where(u < 318, DEEP, np.where(s < HI, 2.8, 0.9)); m = len(q); S.append({'way': len(W) - 1, 'xz': q, 'id': np.arange(m), 'br': np.ones(m, bool), 'w': w, 't': tt, 'n': np.column_stack([-tt[:, 1], tt[:, 0]]), 'd': d, 'obs': ob, 'tilt': np.zeros(m), 'y': y, 'dep': dep, 'smb': True})
        FT = 0.3048; at = [-HI]; k = [sc + o * FT for o in (-375 - 375 - 292 - 208 * 9 + 208 * i for i in range(10))] + [sc + o * FT for o in (-375 - 375, -375, 375, 375 + 375, 375 + 375 + 292)] + [sc + (1042 + 200 * i) * FT for i in range(1, 11)]
        lo_, hi_ = k[0], max(k); k += list(np.arange(lo_ - 36, 20, -36)) + list(np.arange(hi_ + 36, HI, 36)); big = [(v, 1) for v in k] + [(v, 0) for v in np.arange(HI + 5, d[-1] - 20, 5.1 * 1609.34 / 871)]
        o = np.argsort(s)
        for v, b in big:
            x, z, yy, dp = (float(np.interp(v, s[o], c[o])) for c in (q[:, 0], q[:, 1], y, dep)); i = int(np.argmin(np.abs(s - v))); nx, nz = S[-1]['n'][i]
            for lat in ((-4.4, 4.4) if b else (-6.5, -2.2, 2.2, 6.5)): P.append((x + nx * lat, z + nz * lat, yy - dp + 0.1, 1.5 if b and dp > 3 else 1.1 if b else 0.3))
    return S, P


def piers(S, W, log=print, g=None):
    """columns under the decks (inferred: the plans are not public data): spans of about 30 m, up to 75 m and thicker columns under high decks, never on
    another carriageway"""
    X = np.vstack([s['xz'] for s in S]); sid = np.concatenate([np.full(len(s['id']), k) for k, s in enumerate(S)]); loc = np.concatenate([np.arange(len(s['id'])) for s in S]); T = cKDTree(X); g = g or Grid(np.load(os.path.join(WORK, 'near_game.npy'))); P = []
    def free(k, p, r, y):
        for j in T.query_ball_point(p, 26):
            q = sid[j]
            if q == k: continue
            b = S[q]; e = p - b['xz'][loc[j]]; lon, lat = float(e @ b['t'][loc[j]]), float(e @ b['n'][loc[j]])
            if abs(lon) < STEP and abs(lat) < b['w'] / 2 + r + 0.6 and b['y'][loc[j]] < y - 1.0: return False
        return True
    for k, s in enumerate(S):
        if s.get('smb'): continue
        br = np.nonzero(s['br'])[0]
        if len(br) < 4: continue
        last = s['d'][br[0]]; end = s['d'][br[-1]]; r = 0.75 if s['w'] > 9 else 0.6; lats = [0.0] if s['w'] < 11 else [-s['w'] * 0.27, s['w'] * 0.27] if s['w'] < 22 else [-s['w'] * 0.33, 0.0, s['w'] * 0.33]
        r0 = r
        for i in br[1:-1]:
            hd = max(0.0, float(s['y'][i] - s['gy'][i])); span = min(75.0, 26 + max(0.0, hd - 9) * 1.6); r = r0 * min(2.2, max(1.0, hd / 12))
            if s['d'][i] - last < span or end - s['d'][i] < span * 0.55: continue
            C = [s['xz'][i] + s['n'][i] * l for l in lats]; y = s['y'][i]; gy = g(np.array([c[0] for c in C]), np.array([c[1] for c in C]))
            if y - max(gy) < 3.2 or not all(free(k, c, r, y) for c in C): continue
            for c, l in zip(C, lats): P.append((c[0], c[1], y + s['tilt'][i] * l - s['dep'][i] + 0.1, r))
            last = s['d'][i]
    log('columns', len(P)); return P


def tapers(S, W):
    """half width per station: where a way continues in a wider one, the wider pavement runs on and narrows over TAPER m (lane drops, exits, entries)"""
    E = defaultdict(list)
    for k, s in enumerate(S):
        s['h'] = np.full(len(s['id']), s['w'] / 2)
        if W[s['way']]['street'] or s.get('smb'): continue
        E[key(s['xz'][0])].append((k, 0, s['xz'][0] - s['xz'][1])); E[key(s['xz'][-1])].append((k, -1, s['xz'][-1] - s['xz'][-2]))
    n = 0
    for c in E.values():
        for k, e, u in c:
            s = S[k]; wide = [S[j]['w'] for j, _, v in c if j != k and np.dot(u, v) < -0.85 * np.hypot(*u) * np.hypot(*v) and S[j]['w'] > s['w'] + 0.4]
            if not wide: continue
            t = np.clip(np.abs(s['d'] - s['d'][e]) / TAPER, 0, 1); s['h'] = np.maximum(s['h'], s['w'] / 2 + (max(wide) - s['w']) / 2 * (1 - t * t * (3 - 2 * t))); n += 1
    return n


def edges(S, W, log=print):
    """per station: right and left half width (medians and gaps between carriageways closed), covered edges, barriers, clearances"""
    X = np.vstack([s['xz'] for s in S]); sid = np.concatenate([np.full(len(s['id']), k) for k, s in enumerate(S)]); loc = np.concatenate([np.arange(len(s['id'])) for s in S]); T = cKDTree(X)
    log('tapered joints', tapers(S, W))
    for s in S: s['wl'] = s['h'].copy(); s['wr'] = s['h'].copy(); s['fl'] = np.where(s['br'], F_BRIDGE, 0) | np.where(s['obs'] | ~s['br'], F_OBS, 0) | (F_STREET if W[s['way']]['street'] else 0)
    def at(k, i, p, y, rmax=30):
        """surfaces under / over point p: [(strip, station, signed lateral, height there)]"""
        o = {}
        for j in T.query_ball_point(p, rmax):
            q = sid[j]
            if q == k: continue
            d = np.hypot(*(X[j] - p))
            if q not in o or d < o[q][0]: o[q] = (d, loc[j])
        r = []
        for q, (d, j) in o.items():
            b = S[q]; e = p - b['xz'][j]; lon = float(e @ b['t'][j]); lat = float(e @ b['n'][j])
            if abs(lon) < STEP * 0.75: r.append((q, j, lat, b['y'][j] + b['tilt'][j] * lat))
        return r
    ext = 0
    for k, s in enumerate(S):
        w = W[s['way']]; mw = w['tags']['highway'] in ('motorway', 'trunk')
        for i in range(len(s['id'])):
            for sd, wk, cv, bar in ((-1, 'wl', F_LCOV, F_LBAR), (1, 'wr', F_RCOV, F_RBAR)):
                h = s['h'][i]; p = s['xz'][i] + s['n'][i] * sd * h; y = s['y'][i] + s['tilt'][i] * sd * h; cov = False; gap = 99
                for q, j, lat, yy in at(k, i, p, y):
                    b = S[q]
                    if abs(yy - y) > 1.3: continue
                    if abs(lat) <= b['h'][j] - 0.05: cov = True; break
                    # facing carriageway: its edge gap m away
                    if mw and W[b['way']]['tags']['highway'] == w['tags']['highway'] and sd == -1 and float(b['t'][j] @ s['t'][i]) < -0.8 and b['br'][j] == s['br'][i]: gap = min(gap, abs(lat) - b['h'][j])
                if cov: s['fl'][i] |= cv
                elif gap < 9 and w['oneway']: s[wk][i] = h + gap / 2 + 0.05; s['fl'][i] |= bar | cv; ext += 1      # paved median with a concrete barrier
                elif s['br'][i]: s['fl'][i] |= bar
    # second pass with the final widths: no barrier may stand inside another carriageway
    drop = 0
    for k, s in enumerate(S):
        for sd, wk, cv, bar in ((-1, 'wl', F_LCOV, F_LBAR), (1, 'wr', F_RCOV, F_RBAR)):
            for i in np.nonzero(s['fl'] & bar)[0]:
                u = sd * (s[wk][i] - 0.2); p = s['xz'][i] + s['n'][i] * u; y = s['y'][i] + s['tilt'][i] * u
                if any(abs(yy - y) < 1.2 and -S[q]['wl'][j] + 0.35 < lat < S[q]['wr'][j] - 0.35 for q, j, lat, yy in at(k, i, p, y)): s['fl'][i] = (s['fl'][i] & ~bar) | cv; drop += 1
    log('median stations', ext, 'barriers dropped', drop)


def save(W, S, P, path=None):
    U = {}; names = []
    def nm(t):
        q = t.get('name') or t.get('ref') or t.get('destination') or ''
        if q not in U: U[q] = len(names); names.append(q)
        return U[q]
    st = np.vstack([np.column_stack([s['xz'], s['y'], s['tilt']]) for s in S]).astype(np.float32); sb = np.vstack([np.column_stack([np.round(np.clip(s['wl'], 0, 25) * 10), np.round(np.clip(s['wr'], 0, 25) * 10), s['fl'], np.round(s['dep'] * 10)]) for s in S]).astype(np.uint8)
    o = 0; R = []
    for s in S:
        w = W[s['way']]; R.append([o, len(s['id']), w['lanes'], w['rank'], round(w['ls'] * 10), round(w['rs'] * 10), int(w['oneway']), nm(w['tags']), {'concrete': 1, 'asphalt': 0}.get(w['tags'].get('surface'), int(w['tags']['highway'] == 'motorway'))]); o += len(s['id'])
    xq = np.round((st[:, 0] + 16384) * 0 + st[:, 0] * 100).astype(np.int32); zq = np.round(st[:, 1] * 100).astype(np.int32)
    dl = lambda a: np.concatenate([a[:1], np.diff(a)]).astype(np.int32)       # delta coded: small numbers compress
    pack.write(path or os.path.join(OUT, 'roads.bin'), {'kind': 'roads', 'names': names, 'src': 'alignment, lanes: OpenStreetMap contributors (ODbL); heights: USGS 3DEP DEM and lidar CA_CaliforniaGaps_3_B23 (public domain)'}, [
        ('x', 'i32', dl(xq), {'delta': 1, 'q': 0.01}), ('z', 'i32', dl(zq), {'delta': 1, 'q': 0.01}), ('y', 'i32', dl(np.round(st[:, 2] * 100).astype(np.int32)), {'delta': 1, 'q': 0.01}), ('tilt', 'i16', np.round(st[:, 3] * 1e4).astype(np.int16), {'q': 1e-4}), ('sb', 'u8', sb, {}), ('ways', 'i32', np.array(R, np.int32), {}), ('piers', 'f32', np.array(P, np.float32), {})])
    np.savez(os.path.join(WORK, 'roads.npz'), st=st, sb=sb, ways=np.array(R, np.int64), osm=np.array([W[s['way']]['id'] for s in S]))


def run(game, raw, water, flat, log=print):
    W, S = solve(game, raw, water, flat, log)
    # the stretches of roadways.glb are dropped (one station overlaps)
    out = []; cut = 0
    for s in S:
        a = s['cut']; cut += a.sum()
        lab, n = ndi.label(~a)
        for c in range(1, n + 1):
            q = np.nonzero(lab == c)[0]; q = np.arange(max(0, q[0] - 1), min(len(a), q[-1] + 2))
            if len(q) >= 2: out.append({**s, **{k: s[k][q] for k in ('xz', 'id', 'br', 't', 'n', 'gy', 'gt', 'd', 'nb', 'nc', 'obs', 'tilt', 'y', 'lt')}})
    log(f'{cut} stations drawn by roadways.glb')
    for s in out: s['dep'] = np.full(len(s['id']), 0.9 if W[s['way']]['street'] else 1.7 if s['w'] > 10 else 1.4)
    Q, P = smb(W); out += Q; edges(out, W, log); P += piers(out, W, log); save(W, out, P); return W, out


if __name__ == '__main__':
    g = np.load(os.path.join(WORK, 'near_game.npy')); W, S = run(g, np.load(os.path.join(WORK, 'near.npy'), mmap_mode='r'), np.load(os.path.join(WORK, 'near_water.npy')), np.load(os.path.join(WORK, 'near_flat.npy')))
