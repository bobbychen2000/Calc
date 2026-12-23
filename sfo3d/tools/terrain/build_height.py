#!/usr/bin/env python3
"""Stage 2: the shipped height field. refs/cache/terrain_work/{near,mid,far}.npy + OSM + airport data -> refs/cache/terrain_work/height.npz

Rings (y in world metres, node grids, node (0, 0) = window corner), finest first; js/world/terrain.js height() reads the finest one that
covers the point:   r0 5 m NEAR   r1 30 m +-20.48 km   r2 120 m +-61.44 km   (phone: r0 20 m, r1 60 m, r2 240 m)
Patches: the dams at 2.5 m (js: tested before the rings).
What is changed against 3DEP:
  - the airfield is the flat surveyed plane y = GROUND_Y (all airport models stand on it): the airport polygon of js/geo.js where 3DEP is
    not more than FLAT_DEV above it, and every airport building footprint + FLAT_PAD m; blended to 3DEP over BLEND m (no step)
  - water: sea and Bay (OSM coastline; the NAIP 2024 seawall inside its coverage) and lagoons get a bed below 0, falling with the distance
    from the shore; land is at least LAND_MIN above the water plane y = 0
  - lakes with their own level (LAKES): the level is measured (mode of 3DEP inside the shore line), the bed lies below it
"""
import sys, time
import numpy as np, cv2
from scipy import ndimage as ndi
from geodata import *   # noqa: F403

FLAT_DEV, FLAT_PAD, BLEND, LAND_MIN = 2.6, 18.0, 160.0, 0.6
DAMS = {'San Andreas Dam': (-3110, 4490, 380), 'Lower Crystal Springs Dam': (1200, 9964, 300), 'Pilarcitos Dam': None}


def gauss(a, s): return ndi.gaussian_filter(a, s, mode='nearest', truncate=3) if s > 0 else a


def lake_list(near, mid):
    """water polygons above the Bay plane with a measured level. The shore ring is traced on the hydro-flattened 3DEP water surface itself, so
    it closes against the dams; name, level_y, ring(s)"""
    out = []; P = polys('water', lambda t: t.get('water') not in ('river', 'stream', 'canal', 'wastewater', 'basin', 'moat')) + polys('landuse', lambda t: t.get('landuse') == 'reservoir')
    seen = []
    for t, g, i in sorted(P, key=lambda q: -q[1].area):
        if g.area < 3000: continue
        b = g.bounds; c = g.representative_point()
        if any(s.contains(c) for s in seen): continue
        inn = NEAR[0] < b[0] and NEAR[1] < b[1] and b[2] < NEAR[2] and b[3] < NEAR[3]; inm = MID[0] < b[0] and MID[1] < b[1] and b[2] < MID[2] and b[3] < MID[3]
        if not inn and (not inm or g.area < 60000): continue
        A, win, s = (near, NEAR, 2.5) if inn else (mid, MID, 10.0)
        pad = 60 if inn else 150; i0, i1 = int((b[0] - pad - win[0]) / s), int((b[2] + pad - win[0]) / s) + 1; j0, j1 = int((b[1] - pad - win[1]) / s), int((b[3] + pad - win[1]) / s) + 1
        i0, j0 = max(0, i0), max(0, j0); W = [win[0] + i0 * s, win[1] + j0 * s, win[0] + (min(i1, A.shape[1]) - 1) * s, win[1] + (min(j1, A.shape[0]) - 1) * s]; a = np.asarray(A[j0:j1, i0:i1])
        m = raster(W, s, [g.buffer(-1.5 * s)])[:a.shape[0], :a.shape[1]] > 0
        if m.sum() < 40: continue
        q = np.round(a[m] / 0.05).astype(int); v, n = np.unique(q, return_counts=True); k = v[n.argmax()]; near_k = np.abs(q - k) <= 2; frac = near_k.mean(); lev = float(np.median(a[m][near_k]))
        if frac < 0.6 or lev < 1.2: continue      # not a flat water surface in 3DEP, or a tidal lagoon (water plane y = 0)
        w = (np.abs(a - lev) < 0.06); lab, _ = ndi.label(w); cnt = np.bincount(lab[m & w]); cnt[0] = 0; w = np.isin(lab, np.nonzero(cnt * s * s > max(2500, 0.03 * g.area))[0]); w = ndi.binary_fill_holes(ndi.binary_opening(w, iterations=1)) & ~(a > lev + 0.5)
        cs, h = cv2.findContours((w * 255).astype(np.uint8), cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE); R = []
        for c_, hh in zip(cs, h[0] if h is not None else ()):
            if hh[3] >= 0 or len(c_) < 8: continue
            r = c_[:, 0, :].astype(float) * s + [W[0], W[1]]; R.append(Polygon(r).buffer(s / 2, join_style=1).simplify(s * 0.6))
        R = [max(rings(q_), key=lambda v_: v_.area) for q_ in R if q_.area > 2500]
        if not R: continue
        seen.append(g)
        for q_ in R: out.append({'name': t.get('name', ''), 'osm': i, 'level': lev, 'flat': round(float(frac), 3), 'ring': q_, 'area': q_.area, 'osm_area': g.area})
    return out


def compose(A, win, s, flat, blend_to, naip, lagoons, lakes, sea, lo=(LAND_MIN, 0.6)):
    """3DEP grid -> game height field on the same grid; lo: least height of the land above y = 0 at the shore, and what is added to it 40 m inland"""
    h = np.array(A, np.float32); water = raster(win, s, sea) > 0; lag = raster(win, s, lagoons) > 0
    # a lagoon / slough polygon is water where 3DEP is at the Bay level there (a salt pond or a drained basin above it stays land)
    water |= lag & (h < 1.6)
    if naip is not None:
        cov, land = naip; water = np.where(cov, ~land, water)
    d_w = ndi.distance_transform_edt(water) * s; d_l = ndi.distance_transform_edt(~water) * s
    # airfield plane
    if flat is not None:
        d = ndi.distance_transform_edt(~flat) * s; k = np.clip(d / blend_to, 0, 1); k = k * k * (3 - 2 * k); base = np.where(water, 0, h); h = GROUND_Y + (base - GROUND_Y) * k
    land_h = np.maximum(h, lo[0] + np.clip(d_l / 40, 0, 1) * lo[1] * (1 - (0 if flat is None else np.clip(1 - d / 200, 0, 1))))
    bed = -(0.9 + np.minimum(d_w * 0.05, 5.0)); 
    if flat is not None: bed = np.where(d < 60, np.minimum(bed, -2.6), bed)     # vertical seawall of the airfield
    h = np.where(water, bed, land_h).astype(np.float32)
    if lakes:
        for L in lakes:
            b = L['ring'].bounds; i0, i1 = max(0, int((b[0] - 3 * s - win[0]) / s)), int((b[2] + 3 * s - win[0]) / s) + 2; j0, j1 = max(0, int((b[1] - 3 * s - win[1]) / s)), int((b[3] + 3 * s - win[1]) / s) + 2
            if i1 <= 0 or j1 <= 0 or i0 >= h.shape[1] or j0 >= h.shape[0]: continue
            i1, j1 = min(i1, h.shape[1]), min(j1, h.shape[0]); W = [win[0] + i0 * s, win[1] + j0 * s, win[0] + (i1 - 1) * s, win[1] + (j1 - 1) * s]
            m = raster(W, s, [L['ring']]) > 0; dd = ndi.distance_transform_edt(m) * s; q = h[j0:j1, i0:i1]
            q[m] = np.minimum(q[m], L['level'] - 0.4 - np.minimum(dd[m] * 0.15, 12.0)); q[~m & (np.abs(q - L['level']) < 0.35)] = L['level'] + 0.35
    return h, water


def summits(coarse, win, S, fine, s, R):
    """lift the node nearest to a local summit of the fine grid to its height (a point-sampled coarse grid cuts the tops)"""
    k = int(R / s); mx = ndi.maximum_filter(fine, size=2 * k + 1); j, i = np.nonzero((fine == mx) & (fine > 60)); n = 0
    J, I = np.round(j * s / S).astype(int), np.round(i * s / S).astype(int)
    for a, b, v in zip(J, I, fine[j, i]):
        if a < coarse.shape[0] and b < coarse.shape[1] and coarse[a, b] < v: coarse[a, b] = v; n += 1
    return n


def carve(H, W, flat, s=2.5, log=print, win=NEAR, D=None):
    """seat the near grid under the road ribbons (build_roads.py, roads.npz): CUT m below the paved surface out to its edge + 3 m, blended to
    the measured ground over the next 8 m; under decks the ground stays below the soffit. Returns the mask of the seated nodes.
    win, D (st, sb, ways): another window with its roads (build_approaches.seat)"""
    from scipy.spatial import cKDTree
    D = np.load(os.path.join(WORK, 'roads.npz')) if D is None else D; st, sb, ways = D['st'].astype(float), D['sb'].astype(float), D['ways']; CUT, FL, BL = 0.24, 3.0, 8.0; P = []
    for o, n, *_ in ways:
        a = st[o:o + n]; b = sb[o:o + n]
        for i in range(n - 1):
            L = np.hypot(*(a[i + 1, :2] - a[i, :2])); k = max(1, int(np.ceil(L / 2.0))); t = np.arange(k + (i == n - 2)) / k; t = t[:, None]; q = a[i] * (1 - t) + a[i + 1] * t; w = b[i, :2] * (1 - t) + b[i + 1, :2] * t; d = (a[i + 1, :2] - a[i, :2]) / max(L, 1e-6)
            P.append(np.column_stack([q, w / 10, np.full(len(q), int(b[i, 2]) & 1), np.tile(d, (len(q), 1))]))
    P = np.vstack(P); T = cKDTree(P[:, :2]); m = np.zeros(H.shape, np.uint8)
    q = np.round((P[:, :2] - [win[0], win[1]]) / s).astype(int); ok = (q[:, 0] >= 0) & (q[:, 1] >= 0) & (q[:, 0] < H.shape[1]) & (q[:, 1] < H.shape[0]); m[q[ok, 1], q[ok, 0]] = 1; m = cv2.dilate(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (21, 21))) > 0
    j, i = np.nonzero(m); X = np.column_stack([win[0] + i * s, win[1] + j * s]); seat = np.zeros(H.shape, bool); h0 = H[j, i].astype(float); tgt = np.full(len(j), np.inf); wt = np.zeros(len(j)); tb = np.zeros(len(j)); cap = np.full(len(j), np.inf)
    for c in range(0, len(j), 200000):
        dd, ii = T.query(X[c:c + 200000], k=32, distance_upper_bound=26.0); ii = np.minimum(ii, len(P) - 1); Q = P[ii]; r = X[c:c + 200000][:, None, :] - Q[..., :2]; lon = np.abs((r * Q[..., 7:9]).sum(-1)); lat = -r[..., 0] * Q[..., 8] + r[..., 1] * Q[..., 7]
        e = np.maximum(0, np.maximum(-lat - Q[..., 4], lat - Q[..., 5])) + np.where(np.isfinite(dd) & (lon < 2.6), 0, 99); y = Q[..., 2] + Q[..., 3] * np.clip(lat, -Q[..., 4], Q[..., 5]); g = Q[..., 6] == 0
        w = np.clip(1 - (e - FL) / BL, 0, 1) * g; w = w * w * (3 - 2 * w); full = (w >= 0.999); t = np.where(full, y, np.inf).min(1); u = c + np.arange(len(w)); f = np.isfinite(t)
        b = np.argmax(w, 1); tgt[u] = np.where(f, t, np.where(w.max(1) > 0, y[np.arange(len(w)), b], np.inf)); wt[u] = np.where(f, 1, w.max(1))
        cap[u] = np.where(~g & (e < 1.5), y - 0.45, np.inf).min(1)
    ff = flat[j, i]; v = np.where(np.isfinite(tgt) & ~ff, (tgt - CUT) * wt + h0 * (1 - wt), h0); v = np.where(np.isfinite(tgt), v, h0); v = np.where(ff, v, np.minimum(v, cap)); H[j, i] = v; seat[j, i] = (wt >= 0.999) & ~ff
    log(f'seated under the roads: {seat.sum() * s * s / 1e6:.2f} km2; change p50 {np.percentile(np.abs(v - h0)[wt > 0.99], 50):.2f} p95 {np.percentile(np.abs(v - h0)[wt > 0.99], 95):.2f} max {np.abs(v - h0).max():.1f} m'); W &= ~(seat & (H > 0)); return seat


def main():
    t0 = time.time(); T = lambda m: print(f'{time.time() - t0:6.1f} s  {m}', flush=True)
    near, mid, far = (np.load(os.path.join(WORK, n + '.npy'), mmap_mode='r') for n in ('near', 'mid', 'far'))
    land, sea = sea_land(); T('coastline')
    lag = [g for t, g, i in polys('water') if t.get('water') not in ('wastewater',) and g.area > 800] + [g for t, g, i in polys('landuse', lambda t: t.get('landuse') in ('salt_pond',))]
    lakes = lake_list(near, mid); T(f'{len(lakes)} lakes')
    for L in lakes[:14]: print('   ', L['name'] or L['osm'], 'level y', round(L['level'], 2), 'NAVD88', round(L['level'] - DY, 2), 'flat', L['flat'], 'km2', round(L['area'] / 1e6, 3), 'osm', round(L['osm_area'] / 1e6, 3))
    # airfield plane mask on the near grid
    s = 2.5; ap = airport_land(); bl = airport_buildings(); F = raster(NEAR, s, [ap]) > 0; sm = cv2.blur(np.asarray(near), (17, 17)); F &= sm - GROUND_Y < FLAT_DEV; F = ndi.binary_opening(F, iterations=6)   # (ditches inside the airport belong to the plane; the Millbrae / San Bruno slope does not)
    lab, n = ndi.label(F); F = lab == np.bincount(lab[lab > 0]).argmax(); F = ndi.binary_fill_holes(F); F |= raster(NEAR, s, [g.buffer(FLAT_PAD) for _, g in bl]) > 0
    SH = js_data('data/sfo_shore.js', 'SHORE'); c = SH['coverage']; cov = raster(NEAR, s, [box(*c)]) > 0; cov &= ~(raster(NEAR, s, [Polygon(r) for r in SH.get('nodata') or []]) > 0); nl = raster(NEAR, s, [Polygon(r) for r in SH['rings']]) > 0
    F &= ~(cov & ~nl); T(f'airfield plane {F.sum() * s * s / 1e6:.2f} km2')
    H, W = compose(near, NEAR, s, F, BLEND, (cov, nl), lag, lakes, sea); T('near')
    np.save(os.path.join(WORK, 'near_game.npy'), H); np.save(os.path.join(WORK, 'near_water.npy'), W); np.save(os.path.join(WORK, 'near_flat.npy'), F)
    import build_roads
    build_roads.run(H, near, W, F); T('roads'); seat = carve(H, W, F); T('carved'); np.save(os.path.join(WORK, 'near_seat.npy'), seat); np.save(os.path.join(WORK, 'near_final.npy'), H)
    Hm, Wm = compose(mid, MID, 10.0, None, 0, None, lag, [L for L in lakes], sea); T('mid')
    # the near result pasted into the mid grid (same surface where they overlap)
    i0, j0 = round((NEAR[0] - MID[0]) / 10), round((NEAR[1] - MID[1]) / 10); B = np.where(seat, H, cv2.blur(H, (3, 3))); n10 = B[::4, ::4]; w10 = W[::4, ::4]; n10 = np.where(w10 != (n10 < 0), H[::4, ::4], n10); Hm[j0:j0 + n10.shape[0], i0:i0 + n10.shape[1]] = n10
    big = [L for L in lakes if L['area'] > 60000]
    P1 = [L['ring'] for L in big]; Hf, Wf = compose(far, FAR, 30.0, None, 0, None, [g for g in lag if g.area > 8000], big, sea); T('far')
    out = {}
    n5 = B[::2, ::2]; w5 = W[::2, ::2]; out['r0'] = np.where(w5 != (n5 < 0), H[::2, ::2], n5)     # 5 m
    r1 = Hm[::3, ::3].copy(); T(f"r1 summits {summits(r1, MID, 30.0, Hm, 10.0, 90)}"); out['r1'] = r1
    # far: 30 m composed grid, the mid grid pasted in; then every 4th node
    k0 = round((MID[0] - FAR[0]) / 30); m30 = Hm[::3, ::3]; o = np.arange(m30.shape[0]) * 30 + MID[0] - FAR[0]
    # (MID spans 40.96 km = 1365.33 cells of 30 m from a corner at 1365.33: resample)
    X = (FAR[0] + 30.0 * np.arange(Hf.shape[1]) - MID[0]) / 10.0; ii = np.nonzero((X >= 0) & (X <= Hm.shape[1] - 1))[0]; xi = np.round(X[ii]).astype(int); Hf[np.ix_(ii, ii)] = Hm[np.ix_(xi, xi)]
    r2 = Hf[::4, ::4].copy(); T(f"r2 summits {summits(r2, FAR, 120.0, Hf, 30.0, 360)}"); out['r2'] = r2
    # phone rings
    L0 = Hm[j0:j0 + n10.shape[0], i0:i0 + n10.shape[1]]; out['l0'] = L0[::2, ::2].copy(); l1 = Hm[::6, ::6].copy(); summits(l1, MID, 60.0, Hm, 10.0, 180); out['l1'] = l1; l2 = Hf[::8, ::8].copy(); summits(l2, FAR, 240.0, Hf, 30.0, 720); out['l2'] = l2
    # patches: the airfield and its seawall (NAIP shore, 2.5 m; phone 5 m), the dams
    PT = [{'name': 'airfield', 'x0': -2700.0, 'z0': -2500.0, 's': s}]; i, j = int((-2700 - NEAR[0]) / s), int((-2500 - NEAR[1]) / s); out['p0'] = H[j:j + 2097, i:i + 2049].copy()
    for n, d in DAMS.items():
        if d is None: continue
        x, z, r = d; x0, z0 = round((x - r - NEAR[0]) / 10) * 10 + NEAR[0], round((z - r - NEAR[1]) / 10) * 10 + NEAR[1]; i, j = int((x0 - NEAR[0]) / s), int((z0 - NEAR[1]) / s); m = int(2 * r / s) // 4 * 4; out['p%d' % len(PT)] = H[j:j + m + 1, i:i + m + 1].copy(); PT.append({'name': n, 'x0': x0, 'z0': z0, 's': s})
    np.savez(os.path.join(WORK, 'height.npz'), **out)
    json.dump({'patches': PT, 'lakes': [{**{k: v for k, v in L.items() if k != 'ring'}, 'ring': [[round(p[0], 2), round(p[1], 2)] for p in L['ring'].exterior.coords[:-1]]} for L in lakes]}, open(os.path.join(WORK, 'height.json'), 'w'))
    for k, v in out.items(): print('  ', k, v.shape, round(float(v.min()), 2), round(float(v.max()), 1))
    T('saved')


if __name__ == '__main__': main()
