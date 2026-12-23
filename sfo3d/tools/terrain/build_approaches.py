#!/usr/bin/env python3
"""Stage 2c: the freeways that carry on from the two ends of the San Mateo-Hayward Bridge -> data/terrain/roads.bin (in place, run after build_roads.py),
and the ground under and beside them -> refs/cache/terrain_work/approaches_ground.npz (5 m nodes; build_lod.py ships it as section a0 of height_hi.bin).

build_roads.py covers the NEAR window (x <= 5600). Both landings of the bridge lie outside it, so its deck ended in the air. This stage
  - replaces the two bridge strips (deck heights measured at the landings, build_roads.smb),
  - adds CA-92 from the western landing through Foster City to the edge of NEAR, US-101 and the 92 / 101 interchange with their ramps and the street
    bridges over them (WEST window), and CA-92 from the eastern landing past the toll plaza to the first interchange (EAST window),
  - keeps the lines and heights of the NEAR window's strips byte for byte; only where they meet a new strip (x > 5556) their half widths, cover and
    barrier flags are those of both sides of the edge together (close_seam: a barrier ended inside the next strip's pavement).
Heights: the solver of build_roads.py on the 3DEP 1 m DEM (2.5 m nodes) and the lidar returns on the decks (class 17). A way that crosses the edge of
NEAR starts at the last station of the shipped strip, at its height; a way that leaves the bridge starts at the measured deck.

    python3 tools/terrain/fetch_sources.py motorways approach_bridges dem1m_approaches; python3 tools/terrain/build_approaches.py --lidar
    python3 tools/terrain/build_approaches.py [--seat | --measure]      (--seat: only the ground; --measure: only print the deck heights at the landings; needs --lidar once)
"""
import glob, sys
from build_roads import *   # noqa: F403
import build_grids

WEST, EAST = [5556, 2000, 11512, 11520], [19300, -1400, 22040, 560]; EDGE = NEAR[2] - 4.0; SEAT = [5600, 4720, 11400, 11550]; FULL, FADE, LOW = 60.0, 200.0, 0.3; SRC = ('motorways', 'approach_bridges'); RD = os.path.join(OUT, 'roads.bin')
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
    H, S = pack.read(RD); W = S['ways'].reshape(-1, 9).astype(np.int64); A = {'x': np.cumsum(S['x'].astype(np.int64)), 'z': np.cumsum(S['z'].astype(np.int64)), 'y': np.cumsum(S['y'].astype(np.int64)), 'tilt': np.asarray(S['tilt']), 'sb': S['sb'].reshape(-1, 4).copy()}
    P = S['piers'].reshape(-1, 4); keep = np.array([A['x'][o:o + n].max() < EDGE * 100 for o, n in W[:, :2]]); k = np.nonzero(keep)[0]; assert (np.diff(k) == 1).all(), 'the strips of the NEAR window come first'
    n = int(W[k[-1], 0] + W[k[-1], 1]); return H, {q: v[:n] for q, v in A.items()}, W[k], P[P[:, 0] < EDGE]


def approach(win, dem, pins, log, lid=()):
    g = ground(win, dem, lid=lid); z = np.zeros(g.shape, bool); W, S = solve(g, g, z, z, log, win=win, srcs=SRC, skip=SMB_IDS, pins=pins); return W, S, Grid(g, win)


PART = ('xz', 'id', 'br', 't', 'n', 'gy', 'gt', 'd', 'nb', 'nc', 'obs', 'tilt', 'y', 'lt', 'dep', 'h', 'wl', 'wr', 'fl')      # what a strip has per station after edges()


def runs(m):
    """the stretches of a strip where m holds, one more station at each end"""
    lab, n = ndi.label(m); R = [np.nonzero(lab == c)[0] for c in range(1, n + 1)]; return [r for r in (np.arange(max(0, q[0] - 1), min(len(m), q[-1] + 2)) for q in R) if len(r) > 1]


def cut_near(S, ship):
    """only the part outside the NEAR window; the first station of the rest is the last one of the shipped strip, at its height"""
    T = cKDTree(np.column_stack([ship['x'], ship['z']]) * 0.01); out = []; seam = []
    for s in S:
        for q in runs(s['xz'][:, 0] >= EDGE):
            r = {**s, **{k: s[k][q].copy() for k in PART}}
            for e in (0, -1):
                if r['xz'][e, 0] >= EDGE: continue
                d, j = T.query(r['xz'][e])
                if d > 0.05: seam.append((round(d, 2), r['xz'][e].round(1).tolist()))
                if d > 0.3: continue
                r['xz'][e] = ship['x'][j] * 0.01, ship['z'][j] * 0.01
                w = np.clip(1 - np.abs(r['d'] - r['d'][e]) / 60, 0, 1); r['y'] = r['y'] + (ship['y'][j] * 0.01 - r['y'][e]) * w; r['tilt'] = r['tilt'] + (ship['tilt'][j] * 1e-4 - r['tilt'][e]) * w
            out.append(r)
    return out, seam


def close_seam(S, W, A, W0, names, log):
    """Edges, medians and barriers across the edge of NEAR. build_roads.py knew no road behind that edge, so on its last stations the median to the facing
    carriageway stayed open, a lane drop had no taper and the barrier ended inside the pavement of the next strip. S: the ways of the WEST window after edges(),
    not yet cut; they begin 36 m before the edge. There every shipped station gets the wider of the two pavements, the cover that either stage found and the
    barrier that goes with it. Heights and positions of the shipped strips stay as they are."""
    Q = {}; n = 0; name = lambda t: t.get('name') or t.get('ref') or t.get('destination') or ''
    for s in S:
        w = W[s['way']]; k = (w['lanes'], w['rank'], round(w['ls'] * 10), round(w['rs'] * 10), name(w['tags']))
        for i in np.nonzero(s['xz'][:, 0] < EDGE)[0]: Q.setdefault(k, []).append((s, i))
    for r in W0:
        for i in range(r[0], r[0] + r[1]):
            x, z = A['x'][i] * 0.01, A['z'][i] * 0.01
            if x < WEST[0]: continue
            a, b = max(r[0], i - 1), min(r[0] + r[1] - 1, i + 1); t = np.array([A['x'][b] - A['x'][a], A['z'][b] - A['z'][a]], float); t /= np.hypot(*t); c = [(s, j) for s, j in Q.get((*r[2:6], names[r[7]]), ()) if np.hypot(*(s['xz'][j] - (x, z))) < 0.3 and t @ s['t'][j] > 0.9]
            if not c: continue
            s, j = c[0]; old = A['sb'][i].copy(); f, g = int(old[2]), int(s['fl'][j]); new = [max(old[0], round(s['wl'][j] * 10)), max(old[1], round(s['wr'][j] * 10))]
            for cv, bar in ((F_LCOV, F_LBAR), (F_RCOV, F_RBAR)):
                if g & cv and not f & cv: f = f & ~bar | g & (cv | bar)
            A['sb'][i, :3] = *new, f
            if (A['sb'][i] != old).any(): n += 1; log(f'  shipped station at {x:.1f} {z:.1f}: widths, flags {old[:3].tolist()} -> {A["sb"][i, :3].tolist()}')
    log(n, 'stations of the NEAR strips closed at the seam')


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
    """The street bridges are drawn without the streets behind them. An end that meets no other road goes down into the ground: a step of 0.3 m like the
    edges of a pavement (the ground is seated 0.24 m below it), then 10 m of slope (1 : 1.6, inferred) that only shows where the drawn terrain is coarser than
    the embankment (build_lod.py splits it there). Marked F_TOE: js/world/terrain_roads.js does not lift these stations."""
    X = np.vstack([np.column_stack([A['x'], A['z'], A['y']]) * 0.01, *[np.column_stack([s['xz'], s['y']]) for s in S]]); K = np.concatenate([np.full(len(A['x']), -1), *[np.full(len(s['id']), k) for k, s in enumerate(S)]]); T = cKDTree(X[:, :2]); out = []; toes = 0
    for k, s in enumerate(S):
        if k >= first or not W[s['way']]['street']: out.append(s); continue
        s = {**s}
        for e in (0, -1):
            p = s['xz'][e]; j = np.array(T.query_ball_point(p, 18)); j = j[K[j] != k]
            if len(j) and (np.abs(X[j, 2] - s['y'][e]) < 0.8).any(): continue
            t = p - s['xz'][1 if e == 0 else -2]; t = t / np.hypot(*t); d = np.array([0.3, 3.2, 6.4, 9.9]); toes += 1; j = lambda a, b: np.concatenate([b[::-1], a]) if e == 0 else np.concatenate([a, b])
            s.update(xz=j(s['xz'], p + d[:, None] * t), y=j(s['y'], s['y'][e] - (d - 0.3) / 1.6 - 0.3), **{q: j(s[q], np.repeat(s[q][e:e + 1] if e == 0 else s[q][-1:], 4)) for q in ('tilt', 'wl', 'wr', 'dep')}, fl=j(s['fl'], np.full(4, F_STREET | F_TOE, s['fl'].dtype)), id=j(s['id'], np.repeat(s['id'][:1], 4)))
        out.append(s)
    log(toes, 'open ends of street bridges closed with a slope'); return out


def run(log=print):
    H, A, W0, P0 = shipped(); names = list(H['names']); log(len(W0), 'strips of the NEAR window kept,', len(A['x']), 'stations')
    ends = {i: way_xz(next(e for e in osm('motorways') if e['id'] == i)) for i in SMB_IDS}; pw, pe = [], []
    for i, a in ends.items(): a = a if a[0, 0] < a[-1, 0] else a[::-1]; pw.append((*a[0], SMB_W[0][1])); pe.append((*a[-1], SMB_E[i][0][1]))
    near = [(x * 0.01, z * 0.01, y * 0.01) for x, z, y in zip(A['x'], A['z'], A['y']) if x > WEST[0] * 100]
    Ww, Sw, Gw = approach(WEST, 'apW_*.tif', pw + near, log); We, Se, Ge = approach(EAST, 'apE_*.tif', pe, log, EAST_LID)
    W = Ww + We; Se = [{**s, 'way': s['way'] + len(Ww)} for s in Se]
    for s in Sw + Se: s['dep'] = np.full(len(s['id']), 0.9 if W[s['way']]['street'] else 1.7 if s['w'] > 10 else 1.4)
    Q, P = smb(W); edges(Sw + Se + Q, W, log); close_seam(Sw, W, A, W0, names, log)
    Sw, seam = cut_near(Sw, A); log('seam stations moved to the shipped one (m, x z; none beyond 0.3 m)', seam); nw = len(Sw); S = Sw + Se + Q; P += piers(S[:nw], W, log, Gw) + piers(S[nw:], W, log, Ge)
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


def strips():
    """the strips of roads.bin without the slopes of close_ends: st (x, z, y, tilt), sb, ways (first station, count, lanes, rank)"""
    H, S = pack.read(RD); W = S['ways'].reshape(-1, 9).astype(int); st = np.column_stack([*(np.cumsum(S[k].astype(np.int64)) * 0.01 for k in 'xzy'), S['tilt'] * 1e-4]); sb = S['sb'].reshape(-1, 4); R = []
    for o, n, l, r in W[:, :4]:
        i = o + np.nonzero(sb[o:o + n, 2] & F_TOE == 0)[0]; R.append([i[0], len(i), l, r]); assert i[-1] - i[0] == len(i) - 1
    return {'st': st, 'sb': sb, 'ways': np.array(R)}


def seat(log=print, s=2.5):
    """The ground under and beside the roads of the WEST window, 5 m nodes, for height_hi.bin (between the 5 m ring of NEAR and the 30 m ring): the 3DEP 1 m DEM
    seated under the paved surfaces as in NEAR (build_height.carve), within FULL m of an axis; from there to FADE m it goes over into the 30 m ring, so nothing
    else changes. -> refs/cache/terrain_work/approaches_ground.npz"""
    import build_height as BH
    D = strips(); x0, z0, x1, z1 = SEAT; raw = ground(SEAT, 'apW_*.tif', s); ld, sea = sea_land(); lag = [g for t, g, i in polys('water') if t.get('water') not in ('wastewater',) and g.area > 800] + [g for t, g, i in polys('landuse', lambda t: t.get('landuse') == 'salt_pond')]
    # (the land keeps its measured height down to LOW above the water plane: much of Foster City lies lower than the 1.2 m that the rings give to all land)
    H, W = BH.compose(raw, SEAT, s, None, 0, None, lag, [], sea, lo=(LOW, 0.0)); P = D['st'][:, :2]; near = (P[:, 0] > x0 - 40) & (P[:, 0] < x1 + 40) & (P[:, 1] > z0 - 40) & (P[:, 1] < z1 + 40)
    w = [(o, n) for o, n in D['ways'][:, :2] if near[o:o + n].any()]; m = BH.carve(H, W, np.zeros(H.shape, bool), s, log, SEAT, {**D, 'ways': np.array(w)})
    B = np.where(m, H, cv2.blur(H, (3, 3)))[::2, ::2]; h, wt = H[::2, ::2], W[::2, ::2]; h = np.where(wt != (B < 0), h, B); s *= 2      # as r0 in build_height.py
    # from FULL to FADE m from an axis into the 30 m ring; at x = x0 the last column of the 5 m ring
    L = np.load(os.path.join(WORK, 'height.npz')); r1, r0 = L['r1'], L['r0']; X, Z = np.meshgrid(x0 + s * np.arange(h.shape[1]), z0 + s * np.arange(h.shape[0])); r1 = ndi.map_coordinates(r1, [(Z - MID[1]) / 30, (X - MID[0]) / 30], order=1)
    A = lines_raster(SEAT, s, [P[o:o + n] for o, n in w], s) == 0; d = ndi.distance_transform_edt(A) * s; f = np.clip((FADE - d) / (FADE - FULL), 0, 1); f *= np.clip(np.minimum(x1 - X, np.minimum(Z - z0, z1 - Z)) / 40, 0, 1); f = f * f * (3 - 2 * f)
    k = np.round((Z[:, 0] - NEAR[1]) / 5).astype(int); e = np.where(k < r0.shape[0], r0[np.minimum(k, r0.shape[0] - 1), -1], r1[:, 0]); t = np.clip(1 - (X - x0) / 60, 0, 1); h = h + (e - h[:, 0])[:, None] * t * t * (3 - 2 * t)
    h = (r1 + (h - r1) * f).astype(np.float32); np.savez(os.path.join(WORK, 'approaches_ground.npz'), a0=h, win=np.array(SEAT), s=s, seat=m[::2, ::2], near=f > .99, raw=raw[::2, ::2]); log('ground beside the approaches', h.shape, f'{(f > 0).mean() * 100:.0f} % of the window changed, by p50 {np.percentile(np.abs(h - r1)[f > .99], 50):.2f} p95 {np.percentile(np.abs(h - r1)[f > .99], 95):.2f} m'); return h


if __name__ == '__main__':
    if '--lidar' in sys.argv: lidar()
    if '--measure' in sys.argv: measure()
    elif '--seat' in sys.argv: seat()
    else: run(); seat()
