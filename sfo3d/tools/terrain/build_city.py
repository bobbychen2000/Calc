#!/usr/bin/env python3
"""Stage 8: buildings and trees of the land around the airport -> data/terrain/city.bin (read by js/three/city.js)

Buildings  OSM footprints (ODbL). Height and roof shape are measured in the 3DEP lidar (fetch_lidar_dsm.py; survey of 2023) wherever at least 8 roof points
           fall inside a footprint (flag OBS): a flat, gable or hip roof is fitted to the points (rows of houses keep their own ridges), plant rooms and roof
           units >= 12 m2 stand on the roof where the lidar has them. Without points: OSM height / levels, else a typical height (flag INF). A footprint
           without any roof point where the survey covers the ground is not drawn (not built in 2023 or gone).
Trees      crown tops = local maxima of the lidar surface above ground, 3 - 45 m, green in NAIP 2024, outside footprints and carriageways; crown radius from the
           drop of the surface around the top. Measured one by one inside TREES; the images show the others.
Airport    buildings inside the airport without a model of their own are drawn too (West Field, north field, United base; lidar height required). Up to 800 m around
           the airport the flag AIRPORT is set: js/three/city.js leaves these out wherever data/buildings3d/integration.js has a footprint, so a building modelled later does not stand there twice. No trees inside the airport.
Excluded   footprints on a motorway.
usage: build_city.py [preview.png]"""
import sys, time
from scipy import ndimage
import shapely
from naip import *   # noqa: F403
import pack
from build_cover import CLASSES

HAG = os.path.join(WORK, 'hag'); FULL = [-12600.0, -9600.0, 5600.0, 11520.0]; TREES = [-10200.0, -6800.0, 1800.0, 3200.0]; CH = 600.0
F_INF, F_APT, KIND = 1, 1 << 15, ['house', 'flats', 'works', 'office', 'civic', 'unit']


def lod_y(x, z, D={}):
    if not D: D['a'] = np.load(os.path.join(WORK, 'near_game.npy'), mmap_mode='r'); D['m'] = np.load(os.path.join(WORK, 'mid.npy'), mmap_mode='r')
    def bil(a, w, s): u = np.clip((x - w[0]) / s, 0, a.shape[1] - 1.001); v = np.clip((z - w[1]) / s, 0, a.shape[0] - 1.001); i, j = u.astype(int), v.astype(int); u, v = u - i, v - j; return (a[j, i] * (1 - u) + a[j, i + 1] * u) * (1 - v) + (a[j + 1, i] * (1 - u) + a[j + 1, i + 1] * u) * v
    x, z = np.asarray(x, float), np.asarray(z, float); n = (x > NEAR[0]) & (x < NEAR[2] - 3) & (z > NEAR[1]) & (z < NEAR[3] - 3); return np.where(n, bil(D['a'], NEAR, 2.5), bil(D['m'], MID, 10.0))


def frame(P):
    r = np.asarray(P.minimum_rotated_rectangle.exterior.coords)[:4]; e = r[1] - r[0], r[2] - r[1]; L = np.hypot(*e[0]), np.hypot(*e[1])
    if L[0] < L[1]: e, L = (e[1], e[0]), (L[1], L[0])
    return r.mean(0), e[0] / max(L[0], 1e-6), L[0] / 2, L[1] / 2


def roof(P, pts):
    """pts: x, z, y of the lidar inside P -> (kind, params, eave function); 0 flat, 1 gable along the long axis, 2 gable along the short axis, 3 hip"""
    y = pts[:, 2]; med = np.median(y); k = y < np.percentile(y, 90) + 1; c, e, a, b = frame(P); fill = P.area / max(4 * a * b, 1e-6)
    u = (pts[:, 0] - c[0]) * e[0] + (pts[:, 1] - c[1]) * e[1]; v = -(pts[:, 0] - c[0]) * e[1] + (pts[:, 1] - c[1]) * e[0]
    def fit(f):
        m = np.abs(y - med) < 4
        for _ in range(4):
            if m.sum() < 8: return 1e9, med, 0
            A = np.column_stack([np.ones(m.sum()), f[m]]); q, *_ = np.linalg.lstsq(A, y[m], rcond=None); r = y - q[0] - q[1] * f; s = max(.12, np.sqrt(np.mean(r[m] ** 2))); m = (r < 1.6 * s) & (r > -2.5 * s)
        return np.sqrt(np.mean(r[m] ** 2)) + .35 * (1 - m.mean()), q[0], q[1]
    s0, h0, _ = fit(np.zeros_like(u)); best = (0, s0, h0, 0.0)
    if P.area < 1500 and len(y) >= 14 and fill > .55:
        for t, f in ((1, -np.abs(v)), (2, -np.abs(u)), (3, np.minimum(a - np.abs(u), b - np.abs(v)))):
            s, h, q = fit(f)
            if t == 3 and (fill < .75 or a - b < .8): continue
            if .10 < q < 1.3 and s < .82 * s0 - .02 and s < best[1] - (.03 if best[0] else 0): best = (t, s, h, q)
    return best, (c, e, a, b)


def mesh(P, best, fr):
    """footprint + roof -> rings [(xz, y)], extra vertices, triangles (indices into rings then extra)"""
    t, _, h, q = best; (c, e, a, b) = fr; f = np.array([-e[1], e[0]])
    uv = lambda p: ((p[:, 0] - c[0]) * e[0] + (p[:, 1] - c[1]) * e[1], (p[:, 0] - c[0]) * f[0] + (p[:, 1] - c[1]) * f[1])
    def top(p):
        u, v = uv(p)
        return np.full(len(p), h) if t == 0 else h - q * np.abs(v) if t == 1 else h - q * np.abs(u) if t == 2 else h + q * np.maximum(np.minimum(a - np.abs(u), b - np.abs(v)), -.3)
    W = lambda u, v: c + np.multiply.outer(np.atleast_1d(u), e) + np.multiply.outer(np.atleast_1d(v), f); R = [np.asarray(r.coords)[:-1] for r in [P.exterior, *P.interiors]]; R = [r for r in R if len(r) > 2]; big = 1e3
    if t == 0: parts = [P]
    else:
        cut = {1: [[(-big, 0), (big, 0), (big, big), (-big, big)], [(-big, -big), (big, -big), (big, 0), (-big, 0)]], 2: [[(0, -big), (big, -big), (big, big), (0, big)], [(-big, -big), (0, -big), (0, big), (-big, big)]],
               3: [[(-a - big, -b - big), (a + big, -b - big), (a - b, 0), (b - a, 0)], [(-a - big, b + big), (b - a, 0), (a - b, 0), (a + big, b + big)], [(-a - big, -b - big), (b - a, 0), (-a - big, b + big)], [(a + big, -b - big), (a + big, b + big), (a - b, 0)]]}[t]
        parts = [g for m in cut for g in rings(P.intersection(Polygon([W(*k)[0] for k in m]))) if g.area > .3]
    V = {}; L = []; key = lambda p: (round(p[0] * 10), round(p[1] * 10)); rr = []
    walls = {1: [(0, 1)], 2: [(1, 0)], 3: []}.get(t, [])
    for r in R:            # ring with the points where a ridge crosses it
        o = []
        u, v = uv(r)
        for i in range(len(r)):
            j = (i + 1) % len(r); o.append(r[i]); s = v if t == 1 else u
            if walls and s[i] * s[j] < 0 and min(abs(s[i]), abs(s[j])) > .15: k = s[i] / (s[i] - s[j]); o.append(r[i] + k * (r[j] - r[i]))
        o = np.array(o); idx = []
        for p in o:
            k = key(p)
            if k not in V: V[k] = len(L); L.append(p); idx.append(V[k])
        rr.append(len(idx))
    if sum(rr) != len(L): return None
    T = []; n0 = len(L)
    for g in parts:
        for q3 in shapely.constrained_delaunay_triangles(g).geoms:
            p3 = np.asarray(q3.exterior.coords)[:3]; i3 = []
            for p in p3:
                k = key(p); m = V.get(k)
                if m is None:
                    for d in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, -1), (1, -1), (-1, 1)):
                        m = V.get((k[0] + d[0], k[1] + d[1]))
                        if m is not None: break
                if m is None: m = V[k] = len(L); L.append(p)
                i3.append(m)
            if len(set(i3)) == 3: T += i3
    L = np.array(L); return rr, L, top(L), n0, np.array(T, int).reshape(-1, 3)


def main():
    t0 = time.time(); T = lambda m: print(f'{time.time() - t0:6.1f} s  {m}', flush=True)
    I3 = js_data('data/buildings3d/integration.js', 'B3D_INTEGRATION')['physics']; own = [g for _, g in airport_buildings()] + [Polygon(r[0]).buffer(0) for r in I3['rings']]; OW = shapely.STRtree(own)
    land = airport_land().buffer(-2); around = land.buffer(800); BL = polys('buildings'); T(f'{len(BL)} footprints'); LU = polys('landuse'); full = box(*FULL)
    M = [(LineString(way_xz(e)), e['tags']) for e in osm('motorways') if e['tags'].get('highway') in ('motorway', 'motorway_link', 'trunk') and 'tunnel' not in e['tags']]; mway = shapely.STRtree([g.buffer(4) for g, t in M])
    cov = np.load(os.path.join(WORK, 'cover.npz')); cN, cM_ = cov['c0'], cov['c1']
    def cls(x, z): return CLASSES[cN[int((z - NEAR[1]) / (NEAR[3] - NEAR[1]) * 4096), int((x - NEAR[0]) / (NEAR[2] - NEAR[0]) * 4096)]] if NEAR[0] < x < NEAR[2] and NEAR[1] < z < NEAR[3] else CLASSES[cM_[int((z - MID[1]) / 20), int((x - MID[0]) / 20)]]
    S = []; stat = dict(airport=0, motorway=0, far_small=0, tiny=0)
    for t, g, i in BL:
        for P in rings(g):
            if P.area < 16: stat['tiny'] += 1; continue
            c = P.representative_point()
            apt = land.contains(c)
            if apt and P.area < 40 or shapely.union_all([own[k].intersection(P) for k in OW.query(P)]).area > .15 * P.area: stat['airport'] += 1; continue
            if not full.contains(c) and P.area < 500: stat['far_small'] += 1; continue
            if any(mway.geometries[k].intersection(P).area > .15 * P.area for k in mway.query(P)) and t.get('building') != 'bridge': stat['motorway'] += 1; continue
            P = P.simplify(.25)
            if P.geom_type != 'Polygon' or P.area < 14: stat['tiny'] += 1; continue
            S.append((t, shapely.geometry.polygon.orient(P), i, apt, around.contains(c)))
    T(f'{len(S)} kept; {stat}')
    # lidar points per footprint, crown maxima per tile
    meta = json.load(open(os.path.join(HAG, 'meta.json'))); W0, TS = meta['win'], meta['tile']; G = shapely.STRtree([q[1] for q in S]); PT = {}; trees = []; seen = {}
    roads = [way_xz(e) for e in osm('motorways')] + [way_xz(e) for e in osm('streets') if e['tags'].get('highway') not in ('service', 'footway', 'path', 'track')]; RT = shapely.STRtree([LineString(r) for r in roads if len(r) > 1])
    for tj in range(meta['nz']):
        for ti in range(meta['nx']):
            f = os.path.join(HAG, f'{ti}_{tj}.npy')
            if not os.path.exists(f): continue
            q = np.load(f); x0, z0 = W0[0] + ti * TS, W0[1] + tj * TS; x, z, h = x0 + q[:, 0] / 30., z0 + q[:, 1] / 30., q[:, 2] / 100.; n = int(TS); I = np.zeros((n, n), np.int32); fx = lambda c: np.round(((np.asarray(c)[:, :2] - [x0, z0]) - .5) * 16).astype(np.int32)
            for k in G.query(box(x0, z0, x0 + TS, z0 + TS)):
                P = S[k][1]; cv2.fillPoly(I, [fx(P.exterior.coords)] + [fx(r.coords) for r in P.interiors], int(k) + 1, shift=4); seen[int(k)] = 1
            J = I.copy(); er = cv2.erode((I > 0).astype(np.uint8), np.ones((3, 3), np.uint8)); hz = np.zeros_like(er); hz[:, 1:-1] = (I[:, 2:] == I[:, :-2]) & (I[:, 1:-1] == I[:, 2:]); vz = np.zeros_like(er); vz[1:-1] = (I[2:] == I[:-2]) & (I[1:-1] == I[2:]); J[(er == 0) | (hz == 0) | (vz == 0)] = 0
            i, j = np.minimum(x - x0, n - 1).astype(int), np.minimum(z - z0, n - 1).astype(int); b = J[j, i]; y = h + lod_y(x, z)
            m = b > 0; bb = b[m]; o = np.argsort(bb, kind='stable'); D = np.column_stack([x[m], z[m], y[m], h[m]])[o]; u, st = np.unique(bb[o], return_index=True)
            for a_, s_, e_ in zip(u, st, [*st[1:], len(bb)]): PT.setdefault(int(a_) - 1, []).append(D[s_:e_])
            if x0 + TS > TREES[0] and x0 < TREES[2] and z0 + TS > TREES[1] and z0 < TREES[3]:
                # surface of the vegetation at 1 m
                m = (I[j, i] == 0) & (h > 2.5) & (h < 48); C = np.zeros((n, n), np.float32); np.maximum.at(C, (j[m], i[m]), h[m])
                im = window([x0, z0, x0 + TS, z0 + TS], 1.0).astype(np.float32); nd = cv2.blur((im[..., 3] - im[..., 0]) / (im[..., 3] + im[..., 0] + 1), (3, 3)); bad = np.zeros((n, n), np.uint8)
                for k in RT.query(box(x0, z0, x0 + TS, z0 + TS)): cv2.polylines(bad, [fx(RT.geometries[k].coords)], False, 1, 5, cv2.LINE_8, 4)
                C[(nd < .02) | (bad > 0)] = 0; F = cv2.dilate(C, np.ones((3, 3), np.uint8)); F = np.where(C > 0, C, np.where(cv2.blur((C > 0).astype(np.float32), (3, 3)) > .3, F, 0)); Sm = cv2.GaussianBlur(F, (0, 0), 1.1)
                mx = np.zeros((n, n), bool)
                for lo, hi, r in ((2, 6, 2), (6, 12, 3), (12, 20, 4), (20, 60, 5)): mx |= (Sm == cv2.dilate(Sm, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1,) * 2))) & (Sm > lo) & (Sm <= hi)
                jj, ii = np.nonzero(mx & (F > 2.8)); H_ = np.maximum(F[jj, ii], Sm[jj, ii])
                # crown radius: first ring whose mean falls under 55 % of the top
                R_ = np.full(len(jj), 6.5); alive = np.ones(len(jj), bool); Pz = np.pad(Sm, 8)
                for r in range(1, 8):
                    a = np.linspace(0, 2 * np.pi, 12, endpoint=False); s = np.mean([Pz[jj + 8 + int(round(r * math.sin(t))), ii + 8 + int(round(r * math.cos(t)))] for t in a], 0); m = alive & (s < .55 * H_); R_[m] = r - .1; alive &= ~m
                R_ = np.clip(R_, .9, .45 * H_ + 1.2); col = cv2.GaussianBlur(im[..., :3], (0, 0), 1.0)[jj, ii]; xx, zz = x0 + ii + .5, z0 + jj + .5
                k = (H_ > 2.8) & (xx > TREES[0]) & (xx < TREES[2]) & (zz > TREES[1]) & (zz < TREES[3]); trees.append(np.column_stack([xx, zz, H_, R_, col])[k])
        T(f'lidar row {tj}: {len(PT)} footprints with points, {sum(map(len, trees))} trees')
    TR = np.vstack(trees); inland = shapely.contains_xy(land, TR[:, 0], TR[:, 1]); TR = TR[~inland]
    # buildings
    OUT_, cnt = [], dict(airport=0, obs=0, inf=0, nodata=0, flat=0, gable=0, hip=0, units=0, failed=0); rng = np.random.default_rng(3); hh = []
    for k, (t, P, i, apt, near_) in enumerate(S):
        p = np.vstack(PT[k]) if k in PT else np.zeros((0, 4)); c = P.representative_point(); g = lod_y(np.asarray(P.exterior.coords)[:, 0], np.asarray(P.exterior.coords)[:, 1]); gm = float(np.median(g)); cl = cls(c.x, c.y); flag = 0
        need = 8 if P.area > 60 else 5
        if len(p) >= need and np.median(p[:, 3]) > 1.9:
            best, fr = roof(P, p); cnt['obs'] += 1
        else:
            hv = None
            try: hv = float(str(t.get('height', '')).split()[0].replace('m', '')) if t.get('height') else None
            except ValueError: pass
            if hv is None and t.get('building:levels'):
                try: hv = float(t['building:levels']) * 3.2 + 1
                except ValueError: pass
            if apt or hv is None and (P.area > 45 and seen.get(k)): cnt['nodata'] += 1; continue   # surveyed ground, nothing standing on it
            best = (0, 0, gm + (hv or (3.2 if P.area < 60 else 5.5)), 0.0); fr = frame(P); flag = F_INF; cnt['inf'] += 1
        h = best[2] - gm
        if h > 200 or h < 1.5: continue
        kd = t.get('building', 'yes'); A = P.area
        kind = 4 if kd in ('school', 'church', 'hospital', 'university', 'civic', 'public', 'government') else 3 if h > 13 and (kd in ('office', 'commercial', 'hotel') or cl in ('commercial', 'paved')) else 2 if kd in ('industrial', 'warehouse', 'commercial', 'retail', 'hangar', 'supermarket') or cl in ('commercial', 'paved') and A > 150 or A > 2500 else 1 if kd in ('apartments', 'dormitory', 'hotel') or A > 420 or h > 11 else 0
        if apt and kind < 2: kind = 2
        r = mesh(P, best, fr)
        if r is None: r = mesh(P.buffer(0).simplify(.6), (0, 0, best[2] if best[0] in (0,) else best[2] - (best[3] * fr[3] * .5 if best[0] == 1 else 0), 0.0), fr)
        if r is None or not len(r[4]) or len(r[1]) > 1500: cnt['failed'] += 1; continue
        cnt[('flat', 'gable', 'gable', 'hip')[best[0]]] += 1; hh.append(h); OUT_.append((c.x, c.y, kind, flag, r, float(g.min()) - .5, near_)); cnt['airport'] += bool(apt)
        # roof units: points well above a flat roof
        if best[0] == 0 and A > 300 and not flag and len(p) > 40:
            m = (p[:, 2] > best[2] + 1.3) & (p[:, 2] < best[2] + 14); b = P.bounds; s = 2.0; nx, nz = int((b[2] - b[0]) / s) + 2, int((b[3] - b[1]) / s) + 2; B = np.zeros((nz, nx), np.uint8); ii, jj = ((p[m, 0] - b[0]) / s).astype(int), ((p[m, 1] - b[1]) / s).astype(int); B[jj, ii] = 1; lab, nl = ndimage.label(B, np.ones((3, 3)))
            for l in range(1, nl + 1):
                q = lab[jj, ii] == l
                if (lab == l).sum() < 3 or q.sum() < 4: continue
                pp = p[m][q]; R = shapely.MultiPoint(pp[:, :2]).buffer(.5).minimum_rotated_rectangle.intersection(P)
                if R.geom_type != 'Polygon' or R.area < 9 or R.area > .8 * A: continue
                yy = float(np.percentile(pp[:, 2], 70)); r2 = mesh(shapely.geometry.polygon.orient(R.simplify(.3)), (0, 0, yy, 0.0), frame(R))
                if r2 is not None and len(r2[4]): OUT_.append((c.x, c.y, 5, 0, r2, best[2] - .3, near_)); cnt['units'] += 1
    T(f'{len(OUT_)} solids: {cnt}; height p10 / 50 / 90 / 99.9 {np.round(np.percentile(hh, [10, 50, 90, 99.9]), 1)}')
    # packing: solids sorted by chunk; positions in dm from the chunk corner, heights as height codes of the terrain (5 cm)
    ox, oz = WIN_[0], WIN_[1]; ck = lambda x, z: (int((z - oz) // CH), int((x - ox) // CH)); OUT_.sort(key=lambda b: ck(b[0], b[1])); chunks = []; hd, vx, vy, tri = [], [], [], []
    for b in OUT_:
        c = ck(b[0], b[1])
        if not chunks or chunks[-1][:2] != [c[1], c[0]]: chunks.append([c[1], c[0], 0, 0, 0])
        chunks[-1][2] += 1; rr, L, y, n0, tr = b[4]; chunks[-1][3] += len(L); chunks[-1][4] += len(tr); cx, cz = ox + c[1] * CH, oz + c[0] * CH
        hd.append([b[2] | b[3] << 4 | len(rr) << 5 | (F_APT if b[6] else 0), n0, len(L), len(tr), pack.quant(b[5])]); hd += [[n, 0, 0, 0, 0] for n in rr[:-1]] if len(rr) > 1 else []
        vx.append(np.round((L - [cx, cz]) * 10)); vy.append(pack.quant(y)); tri.append(tr.ravel())
    tc = np.floor((TR[:, 1] - oz) / CH).astype(int) * 1000 + np.floor((TR[:, 0] - ox) / CH).astype(int); o = np.argsort(tc, kind='stable'); TR, tc = TR[o], tc[o]; u, n = np.unique(tc, return_counts=True); tch = np.column_stack([u % 1000, u // 1000, n])
    txz = np.column_stack([np.round((TR[:, 0] - ox - (tc % 1000) * CH) * 10), np.round((TR[:, 1] - oz - (tc // 1000) * CH) * 10)]); col = np.round(np.sqrt(0.60 * np.clip((TR[:, 4:7] - 8) / 247, 0, 1) ** 2.5) * 255); size = np.column_stack([np.clip(np.round(TR[:, 2] * 5), 1, 255), np.clip(np.round(TR[:, 3] * 20), 1, 255)])
    pack.write(os.path.join(OUT, 'city.bin'), {'kind': 'city', 'chunk': CH, 'x0': ox, 'z0': oz, 'kinds': KIND, 'src': 'OpenStreetMap contributors (ODbL 1.0) footprints; heights, roofs and trees measured in USGS 3DEP lidar CA_CaliforniaGaps_3_B23 (public domain); tree colours USDA NAIP 2024 (public domain)', 'stats': {**cnt, 'trees': len(TR), 'solids': len(OUT_)}},
               [('chunks', 'i32', np.array(chunks), {}), ('head', 'u16', np.array(hd), {}), ('xz', 'i16', np.vstack(vx), {}), ('y', 'u16', np.concatenate(vy), {}), ('tri', 'u16', np.concatenate(tri), {}),
                ('tchunks', 'i32', tch, {}), ('txz', 'u16', txz, {}), ('tsize', 'u8', size, {}), ('tcol', 'u8', col, {})])
    np.savez(os.path.join(WORK, 'city_trees.npz'), t=TR); T(f'{len(TR)} trees, height p10 / 50 / 90 {np.round(np.percentile(TR[:, 2], [10, 50, 90]), 1)}, radius {np.round(np.percentile(TR[:, 3], [10, 50, 90]), 1)}')
    if len(sys.argv) > 1:
        w = [-2350, -2250, -1050, -200]; s = .7; im = window(w, s, "naip12")[..., 2::-1].copy(); f = lambda c: np.round(((np.asarray(c) - [w[0], w[1]]) / s - .5) * 16).astype(np.int32); colr = [(0, 255, 255), (0, 255, 0), (255, 0, 255), (255, 0, 0), (255, 255, 0), (0, 0, 255)]
        for b in OUT_:
            if w[0] < b[0] < w[2] and w[1] < b[1] < w[3]:
                L, tr = b[4][1], b[4][4]
                for q in tr: cv2.polylines(im, [f(L[q])], True, colr[b[2]], 1, cv2.LINE_AA, 4)
        for x, z, h, r, *_ in TR:
            if w[0] < x < w[2] and w[1] < z < w[3]: cv2.circle(im, tuple(int(v) for v in f([x, z])), int(r / s * 16), (0, 140, 255), 1, cv2.LINE_AA, 4)
        cv2.imwrite(sys.argv[1], im)


WIN_ = [-13800.0, -12000.0]
if __name__ == '__main__': main()
