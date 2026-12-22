#!/usr/bin/env python3
"""Stage 2c: the freeways that carry on from the two ends of the San Mateo-Hayward Bridge -> data/terrain/roads.bin (in place, run after build_roads.py).

build_roads.py covers the NEAR window (x <= 5600). Both landings of the bridge lie outside it, so its deck ended in the air. This stage
  - replaces the two bridge strips (deck heights measured at the landings, build_roads.smb),
  - adds CA-92 from the western landing through Foster City to the edge of NEAR, US-101 and the 92 / 101 interchange with their ramps and the street
    bridges over them (WEST window), and CA-92 from the eastern landing past the toll plaza to the first interchange (EAST window),
  - keeps every strip of the NEAR window as it is, byte for byte.
Heights: the solver of build_roads.py on the 3DEP 1 m DEM (2.5 m nodes) and the lidar returns on the decks (class 17). A way that crosses the edge of
NEAR starts at the last station of the shipped strip, at its height; a way that leaves the bridge starts at the measured deck.

    python3 tools/terrain/fetch_sources.py motorways approach_bridges dem1m_approaches; python3 tools/terrain/build_approaches.py --lidar
    python3 tools/terrain/build_approaches.py [--measure]      (--measure: only print the deck heights at the landings; needs --lidar once)
"""
import glob, sys
from build_roads import *   # noqa: F403
import build_grids

WEST, EAST = [5556, 2000, 11512, 11520], [19300, -1400, 22040, 560]; EDGE = NEAR[2] - 4.0; SRC = ('motorways', 'approach_bridges'); RD = os.path.join(OUT, 'roads.bin')
EAST_LID = ('east_ARRA-CA_SanFranCoast_2010.npz', 'east_CA_AlamedaCo_2_2021.npz')


def ground(win, pattern, s=2.5, lid=()):
    fs = [build_grids.sampler(p) for p in sorted(glob.glob(os.path.join(DEM, pattern)))]; assert fs, 'no DEM ' + pattern; nx, nz = round((win[2] - win[0]) / s) + 1, round((win[3] - win[1]) / s) + 1; H = np.full((nz, nx), np.nan, np.float32); xs = win[0] + s * np.arange(nx)
    for j in range(0, nz, 256):
        X, Z = np.meshgrid(xs, win[1] + s * np.arange(j, min(nz, j + 256))); la, lo = world_ll_grid(X, Z); h = np.full(X.shape, np.nan, np.float32)
        for f in fs:
            m = np.isnan(h)
            if m.any(): h[m] = f(la[m], lo[m])
        H[j:j + 256] = h + DY
    for f in lid:      # the 1 m DEM has no (or wrong) values on the first 170 m behind the eastern abutment: median of the ground returns per 2.5 m cell instead
        D = np.load(os.path.join(LID, f)); m = (D['c'] == 2) & (D['y'] < 12); i, j = np.round((D['x'][m] - win[0]) / s).astype(int), np.round((D['z'][m] - win[1]) / s).astype(int); k = j * nx + i; o = np.lexsort((D['y'][m], k)); k, y = k[o], D['y'][m][o]; u, a, c = np.unique(k, return_index=True, return_counts=True)
        L = np.full(H.size, np.nan); L[u] = y[a + c // 2]; L = L.reshape(H.shape); d, q = ndi.distance_transform_edt(np.isnan(L), return_indices=True); L = np.where(d < 2.5, L[tuple(q)], np.nan); H = np.where(np.isnan(L), H, L).astype(np.float32)
    n = int(np.isnan(H).sum()); print('ground', win, H.shape, 'without data', n)
    if n: H[np.isnan(H)] = -0.48      # (open water of the Bay)
    return H


def shipped():
    """roads.bin without the strips of an earlier run of this stage and without the bridge: header, arrays, ways, columns"""
    H, S = pack.read(RD); W = S['ways'].reshape(-1, 9).astype(np.int64); A = {'x': np.cumsum(S['x'].astype(np.int64)), 'z': np.cumsum(S['z'].astype(np.int64)), 'y': np.cumsum(S['y'].astype(np.int64)), 'tilt': np.asarray(S['tilt']), 'sb': S['sb'].reshape(-1, 4)}
    P = S['piers'].reshape(-1, 4); keep = np.array([A['x'][o:o + n].max() < EDGE * 100 for o, n in W[:, :2]]); k = np.nonzero(keep)[0]; assert (np.diff(k) == 1).all(), 'the strips of the NEAR window come first'
    n = int(W[k[-1], 0] + W[k[-1], 1]); return H, {q: v[:n] for q, v in A.items()}, W[k], P[P[:, 0] < EDGE]


def approach(win, dem, pins, log, lid=()):
    g = ground(win, dem, lid=lid); z = np.zeros(g.shape, bool); W, S = solve(g, g, z, z, log, win=win, srcs=SRC, skip=SMB_IDS, pins=pins); return W, S, Grid(g, win)


def cut_near(S, ship):
    """only the part outside the NEAR window; the first station of the rest is the last one of the shipped strip, at its height"""
    T = cKDTree(np.column_stack([ship['x'], ship['z']]) * 0.01); out = []; seam = []
    for s in S:
        lab, n = ndi.label(s['xz'][:, 0] >= EDGE)
        for c in range(1, n + 1):
            q = np.nonzero(lab == c)[0]; q = np.arange(max(0, q[0] - 1), min(len(lab), q[-1] + 2))
            if len(q) < 2: continue
            r = {**s, **{k: s[k][q].copy() for k in ('xz', 'id', 'br', 't', 'n', 'gy', 'gt', 'd', 'nb', 'nc', 'obs', 'tilt', 'y', 'lt')}}
            for e in (0, -1):
                if r['xz'][e, 0] >= EDGE: continue
                d, j = T.query(r['xz'][e])
                if d > 0.05: seam.append((round(d, 2), r['xz'][e].round(1).tolist()))
                if d > 0.3: continue
                r['xz'][e] = ship['x'][j] * 0.01, ship['z'][j] * 0.01
                w = np.clip(1 - np.abs(r['d'] - r['d'][e]) / 60, 0, 1); r['y'] = r['y'] + (ship['y'][j] * 0.01 - r['y'][e]) * w; r['tilt'] = r['tilt'] + (ship['tilt'][j] * 1e-4 - r['tilt'][e]) * w
            out.append(r)
    return out, seam


def measure():
    """median height of the returns within 6 m of the axis and 3 m of the station, at the landings"""
    E = {e['id']: e for e in osm('motorways')}
    for i in SMB_IDS:
        a = way_xz(E[i]); a = a if a[0, 0] < a[-1, 0] else a[::-1]
        for f, p, t in ((f'br/{i}.npz', a[0], a[1] - a[0]), ('east_ARRA-CA_SanFranCoast_2010.npz', a[-1], a[-2] - a[-1]), ('east_CA_AlamedaCo_2_2021.npz', a[-1], a[-2] - a[-1])):
            D = np.load(os.path.join(LID, f)); t = t / np.hypot(*t); r = np.column_stack([D['x'], D['z']]) - p; s, n = r @ t, r @ np.array([-t[1], t[0]]); o = []
            for k in range(-40, 221, 20):
                m = (np.abs(s - k) < 3) & (np.abs(n) < 6) & (D['y'] < 40) & (~np.isin(D['c'], (7, 18))) & ((D['c'] == 17) | (k <= 0) | ~(D['c'] == 17).any()); o.append(f'{k}: {np.median(D["y"][m]):.2f}' if m.sum() > 5 else f'{k}: -')
            print(i, f, ' '.join(o))


def lidar():
    import fetch_lidar as FL
    W = [w for w in network(WEST, srcs=SRC) if w['bridge']]; FL.main(W)
    for e in (FL.EPT_COAST, FL.EPT_EAST): FL.area([19150, -60, 19560, 330], e)


def close_ends(S, W, A, log, first):
    """The street bridges are drawn without the streets behind them, and the drawn terrain out here is coarser than their embankments: an end that meets
    no other road stood up to 4.8 m above it. Such an end gets 10 m of slope down into the ground (1 : 1.6, inferred)."""
    X = np.vstack([np.column_stack([A['x'], A['z'], A['y']]) * 0.01, *[np.column_stack([s['xz'], s['y']]) for s in S]]); K = np.concatenate([np.full(len(A['x']), -1), *[np.full(len(s['id']), k) for k, s in enumerate(S)]]); T = cKDTree(X[:, :2]); out = []; toes = 0
    for k, s in enumerate(S):
        if k >= first or not W[s['way']]['street']: out.append(s); continue
        s = {**s}
        for e in (0, -1):
            p = s['xz'][e]; j = np.array(T.query_ball_point(p, 18)); j = j[K[j] != k]
            if len(j) and (np.abs(X[j, 2] - s['y'][e]) < 0.8).any(): continue
            t = p - s['xz'][1 if e == 0 else -2]; t = t / np.hypot(*t); d = np.array([0.3, 3.2, 6.4, 9.9]); toes += 1; j = lambda a, b: np.concatenate([b[::-1], a]) if e == 0 else np.concatenate([a, b])
            s.update(xz=j(s['xz'], p + d[:, None] * t), y=j(s['y'], s['y'][e] - (d - 0.3) / 1.6 - 0.02), **{q: j(s[q], np.repeat(s[q][e:e + 1] if e == 0 else s[q][-1:], 4)) for q in ('tilt', 'wl', 'wr', 'dep')}, fl=j(s['fl'], np.full(4, F_STREET, s['fl'].dtype)), id=j(s['id'], np.repeat(s['id'][:1], 4)))
        out.append(s)
    log(toes, 'open ends of street bridges closed with a slope'); return out


def run(log=print):
    H, A, W0, P0 = shipped(); names = list(H['names']); log(len(W0), 'strips of the NEAR window kept,', len(A['x']), 'stations')
    ends = {i: way_xz(next(e for e in osm('motorways') if e['id'] == i)) for i in SMB_IDS}; pw, pe = [], []
    for i, a in ends.items(): a = a if a[0, 0] < a[-1, 0] else a[::-1]; pw.append((*a[0], SMB_W[0][1])); pe.append((*a[-1], SMB_E[i][0][1]))
    near = [(x * 0.01, z * 0.01, y * 0.01) for x, z, y in zip(A['x'], A['z'], A['y']) if x > WEST[0] * 100]
    Ww, Sw, Gw = approach(WEST, 'apW_*.tif', pw + near, log); We, Se, Ge = approach(EAST, 'apE_*.tif', pe, log, EAST_LID); Sw, seam = cut_near(Sw, A); log('seam stations moved to the shipped one (m, x z; none beyond 0.3 m)', seam)
    W = Ww + We; S = Sw + [{**s, 'way': s['way'] + len(Ww)} for s in Se]
    for s in S: s['dep'] = np.full(len(s['id']), 0.9 if W[s['way']]['street'] else 1.7 if s['w'] > 10 else 1.4)
    nw = len(Sw); Q, P = smb(W); S += Q; edges(S, W, log); P += piers(S[:nw], W, log, Gw) + piers(S[nw:], W, log, Ge)
    S = close_ends(S, W, A, log, nw + len(Se))
    # joined to the shipped strips
    x = np.concatenate([A['x'], *[np.round(s['xz'][:, 0] * 100).astype(np.int64) for s in S]]); z = np.concatenate([A['z'], *[np.round(s['xz'][:, 1] * 100).astype(np.int64) for s in S]]); y = np.concatenate([A['y'], *[np.round(s['y'] * 100).astype(np.int64) for s in S]])
    tl = np.concatenate([A['tilt'], *[np.round(s['tilt'] * 1e4).astype(np.int16) for s in S]]); sb = np.vstack([A['sb'], *[np.column_stack([np.round(np.clip(s['wl'], 0, 25) * 10), np.round(np.clip(s['wr'], 0, 25) * 10), s['fl'], np.round(s['dep'] * 10)]).astype(np.uint8) for s in S]]); R = []; o = len(A['x'])
    for s in S:
        w = W[s['way']]; t = w['tags']; q = t.get('name') or t.get('ref') or t.get('destination') or ''
        if q not in names: names.append(q)
        R.append([o, len(s['id']), w['lanes'], w['rank'], round(w['ls'] * 10), round(w['rs'] * 10), int(w['oneway']), names.index(q), {'concrete': 1, 'asphalt': 0}.get(t.get('surface'), int(t['highway'] == 'motorway'))]); o += len(s['id'])
    dl = lambda a: np.concatenate([a[:1], np.diff(a)]).astype(np.int32)
    pack.write(RD, {'kind': 'roads', 'names': names, 'src': 'alignment, lanes: OpenStreetMap contributors (ODbL); heights: USGS 3DEP DEM and lidar CA_CaliforniaGaps_3_B23, CA_AlamedaCounty_2021_B21, ARRA-CA_SanFranCoast_2010 (public domain)'}, [
        ('x', 'i32', dl(x), {'delta': 1, 'q': 0.01}), ('z', 'i32', dl(z), {'delta': 1, 'q': 0.01}), ('y', 'i32', dl(y), {'delta': 1, 'q': 0.01}), ('tilt', 'i16', tl, {'q': 1e-4}), ('sb', 'u8', sb, {}), ('ways', 'i32', np.vstack([W0, np.array(R)]).astype(np.int32), {}), ('piers', 'f32', np.vstack([P0, np.array(P)]).astype(np.float32), {})])
    os.makedirs(WORK, exist_ok=True); np.savez(os.path.join(WORK, 'approaches.npz'), osm=np.array([W[s['way']]['id'] for s in S]), first=len(W0)); log(len(S), 'strips added,', sum(len(s['id']) for s in S), 'stations,', len(P), 'columns'); return W, S


if __name__ == '__main__':
    if '--lidar' in sys.argv: lidar()
    if '--measure' in sys.argv: measure()
    else: run()
