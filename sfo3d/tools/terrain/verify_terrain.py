#!/usr/bin/env python3
"""Pass / fail numbers of the terrain (exit code 1 when one fails): python3 tools/terrain/verify_terrain.py [--fast]
Sources of truth: the 3DEP rasters in refs/cache/dem (not the grids built from them), the 3DEP point service (EPQS, cached), the lidar tiles of the
bridges, OSM. The drawn side comes from the shipped files: data/terrain/*.bin through field.py and, for the mesh, floors and roads, through the
page's own code in Node (test_runtime.mjs). Without refs/cache only the checks that need no source run (the others print SKIP)."""
import glob, subprocess, sys, tempfile, urllib.request
import numpy as np
from geodata import *   # noqa: F403
from field import Field
import pack

R = []; NODE = os.environ.get('NODE', 'node')


def check(name, ok, info='', src=True):
    R.append(ok); print(('PASS' if ok else 'FAIL') + ' | ' + name + (' | ' + str(info) if info != '' else ''), flush=True)


def skip(name): print('SKIP | ' + name + ' | refs/cache not here')


def have(p): return os.path.exists(p)


def epqs(P):
    """3DEP point service heights (NAVD88 m) at NAD83 lat / lon, cached in refs/cache/dem/epqs.json"""
    f = os.path.join(DEM, 'epqs.json'); C = json.load(open(f)) if have(f) else {}; out = []
    for la, lo in P:
        k = f'{la:.6f},{lo:.6f}'
        if k not in C:
            try: C[k] = float(json.load(urllib.request.urlopen(urllib.request.Request(f'https://epqs.nationalmap.gov/v1/json?x={lo:.6f}&y={la:.6f}&wkid=4269&units=Meters&includeDate=false', headers={'User-Agent': UA}), timeout=40))['value'])
            except Exception: C[k] = None
        out.append(C[k])
    os.makedirs(DEM, exist_ok=True); json.dump(C, open(f, 'w'), indent=0); return np.array([np.nan if v is None else v for v in out])


def main():
    F = Field('height_hi.bin'); H, S = pack.read(os.path.join(OUT, 'height_hi.bin')); rng = np.random.default_rng(3); size = {f: os.path.getsize(os.path.join(OUT, f)) for f in sorted(os.listdir(OUT)) if f.endswith(('.bin', '.webp', '.json'))}
    check('size of data/terrain <= 60 MB', sum(size.values()) < 60e6, f'{sum(size.values()) / 1e6:.1f} MB: ' + ', '.join(f'{k} {v / 1e6:.2f}' for k, v in size.items()))
    # ---- heights against the 3DEP rasters
    raw = os.path.join(WORK, 'near.npy'); seat = os.path.join(WORK, 'near_seat.npy')
    if have(raw):
        A = np.load(raw, mmap_mode='r'); st = np.load(seat); wa = np.load(os.path.join(WORK, 'near_water.npy')); fl = np.load(os.path.join(WORK, 'near_flat.npy')); d = ndi_dist(~fl) * 2.5; n = 400000; j, i = rng.integers(0, A.shape[0], n), rng.integers(0, A.shape[1], n)
        LK = raster(NEAR, 2.5, [Polygon(_ring(H, S, L)).buffer(8) for L in H['lakes']]) > 0; sk = cv2.dilate(st.astype(np.uint8), np.ones((9, 9), np.uint8)) > 0; m = ~wa[j, i] & ~sk[j, i] & (d[j, i] > 175) & ~LK[j, i] & (np.asarray(A[j, i]) > 1.3); e = F(NEAR[0] + i[m] * 2.5, NEAR[1] + j[m] * 2.5) - A[j[m], i[m]]
        check('near ring (5 m, 17.6 x 21.1 km) against the 3DEP 1 m grid: rms <= 0.6 m, p95 <= 1.0 m (land, off roads / airfield)', np.sqrt(np.mean(e ** 2)) <= 0.6 and np.percentile(np.abs(e), 95) <= 1.0, f'n {m.sum()}, bias {e.mean():+.3f}, rms {np.sqrt(np.mean(e ** 2)):.3f}, p95 {np.percentile(np.abs(e), 95):.3f}, max {np.abs(e).max():.1f} m')
        q = sk[j, i] & ~wa[j, i] & ~fl[j, i]; e = F(NEAR[0] + i[q] * 2.5, NEAR[1] + j[q] * 2.5) - A[j[q], i[q]]; check('ground under / beside the motorways: median within 0.5 m of 3DEP', abs(np.median(e)) < 0.5, f'median {np.median(e):+.2f} (seated 0.24 m below the paved surface), p95 |e| {np.percentile(np.abs(e), 95):.2f} m')
        G = os.path.join(WORK, 'approaches_ground.npz')
        if have(G):
            G = np.load(G); q = G['near'] & (G['raw'] > 0.35); j_, i_ = np.nonzero(q); e = F(G['win'][0] + i_ * 5.0, G['win'][1] + j_ * 5.0) - G['raw'][q]; check('ground under / beside the freeways behind the San Mateo-Hayward Bridge (5 m nodes): median within 0.3 m of 3DEP 1 m, p95 <= 1 m', abs(np.median(e)) < 0.3 and np.percentile(np.abs(e), 95) <= 1.0, f'n {q.sum()}, median {np.median(e):+.2f}, p95 |e| {np.percentile(np.abs(e), 95):.2f} m')
        for nm, W, s, lim in (('mid', MID, 10.0, 3.5), ('far', FAR, 30.0, 16.0)):
            B = np.load(os.path.join(WORK, nm + '.npy'), mmap_mode='r'); j, i = rng.integers(0, B.shape[0], n), rng.integers(0, B.shape[1], n); x, z = W[0] + i * s, W[1] + j * s; y = np.asarray(B[j, i]); I = NEAR if nm == 'mid' else MID; m = (y > 2.5) & ~((x > I[0]) & (x < I[2]) & (z > I[1]) & (z < I[3])); e = F(x[m], z[m]) - y[m]
            check(f'{nm} ring against 3DEP: rms <= {lim} m', np.sqrt(np.mean(e ** 2)) <= lim, f'n {m.sum()}, bias {e.mean():+.2f}, rms {np.sqrt(np.mean(e ** 2)):.2f}, p95 {np.percentile(np.abs(e), 95):.2f} m')
    else: skip('heights against the 3DEP rasters')
    # ---- 3DEP point service: the climb corridor and named places
    N = {'San Bruno Mountain summit': (37.687500, -122.434700), 'Sign Hill': (37.664900, -122.416200), 'Sweeney Ridge': (37.610300, -122.455300), 'Montara Mountain N peak': (37.562200, -122.478300), 'Mount Tamalpais E peak': (37.929100, -122.577800), 'Mount Diablo': (37.881600, -121.914200)}
    P = [v for v in N.values()]; t = np.linspace(0, 1, 24); cx, cz = -2600 + t * -7800, -1500 + t * -3600; P += [GF.world_to_ll(float(a), float(b)) for a, b in zip(cx, cz)]; h = epqs(P)
    X = np.array([GF.ll_to_world(*p) for p in P]); y = F(X[:, 0], X[:, 1]) - DY; ok = ~np.isnan(h)
    if ok.sum() > 10:
        k = len(N); e = (y - h)[k:]; e = e[~np.isnan(e)]; check('climb corridor (24 points from the 28R departure end to the coast) against the USGS point service: p90 <= 1.5 m', np.percentile(np.abs(e), 90) <= 1.5, f'median {np.median(e):+.2f}, p90 {np.percentile(np.abs(e), 90):.2f}, max {np.abs(e).max():.2f} m')
        for a, b, c in list(zip(N, y, h))[:3]: check(f'{a}: within 3 m of 3DEP', abs(b - c) <= 3, f'{b:.1f} / {c:.1f} m NAVD88')
    else: skip('3DEP point service (offline)')
    # ---- far peaks (30 / 120 m rings): highest point of the same 300 m window in the source DEM and in the shipped field; the error at the single point is printed too
    tif = [os.path.join(ROOT, 'refs', 'cache', 'dem', 'dem13.tif')] + sorted(glob.glob(os.path.join(ROOT, 'refs', 'cache', 'dem', 'dem1_*.tif')))
    if all(have(q) for q in tif) and len(tif) > 1:
        from build_grids import sampler
        smp = [sampler(q) for q in tif]; a_ = np.linspace(-150, 150, 31)
        for (nm, ll), lim in zip(list(N.items())[3:], (8, 8, 25)):
            X0 = GF.ll_to_world(*ll); x, z = np.meshgrid(X0[0] + a_, X0[1] + a_); la, lo_ = world_ll_grid(x.ravel(), z.ravel()); ref = np.full(x.size, np.nan)
            for f in smp: r = np.asarray(f(np.asarray(la), np.asarray(lo_)), float); ref = np.where(np.isnan(ref), r, ref)
            o = F(x, z).ravel() - DY; check(f'{nm}: summit within {lim} m of the source DEM', abs(o.max() - np.nanmax(ref)) <= lim, f'highest in 300 m window {o.max():.1f} / {np.nanmax(ref):.1f} m NAVD88; at the point {o[480]:.1f} / {ref[480]:.1f}; rms in window {np.sqrt(np.nanmean((o - ref) ** 2)):.1f} m')
    else: skip('far peaks')
    # ---- the airfield plane, its edge, the buildings
    ap = airport_land(); BL = airport_buildings(); lo = hi = 0; bad = []
    for nm, g in BL:
        b = g.bounds; xx, zz = np.meshgrid(np.arange(b[0], b[2] + 2, 2.5), np.arange(b[1], b[3] + 2, 2.5)); from shapely import contains_xy; m = contains_xy(g, xx, zz); q = F(xx[m], zz[m]) if m.any() else F(*[np.array([v]) for v in g.representative_point().coords[0]])
        if q.max() > 3.03 or q.min() < 2.95: bad.append((nm, round(float(q.min()), 2), round(float(q.max()), 2)))
    check('no airport building or parking structure is buried or floats: ground = 3.00 (+-0.05) under every footprint', not bad, f'{len(BL)} footprints' + (f', bad {bad[:6]}' if bad else ''))
    gp = [(n, g) for n, g in BL if 'garage' in n.lower() or 'parking' in n.lower() or 'ltp' in n.lower()]; q = [float(F(*[np.array([v]) for v in g.representative_point().coords[0]])[0]) for n, g in gp]; check('parking structures on the ground (the long-term garages were ~30 m under the old terrain)', len(gp) > 0 and max(q) < 3.03, f'{len(gp)}: ' + ', '.join(sorted({n for n, _ in gp}))[:150])
    if have(raw):
        E = np.load(os.path.join(WORK, 'near_final.npy'), mmap_mode='r'); band = (d > 0) & (d < 170) & ~wa & ~cv2.dilate(st.astype(np.uint8), np.ones((9, 9), np.uint8)).astype(bool); a = np.asarray(E); s1 = np.abs(np.diff(a, axis=1))[:, :-1]; bb = band[:, 1:-1] & band[:, :-2]; r0 = np.abs(np.diff(np.asarray(A), axis=1))[:, :-1]; first = (d > 0) & (d <= 5) & ~wa & ~cv2.dilate(st.astype(np.uint8), np.ones((9, 9), np.uint8)).astype(bool)
        check('field edge: the first 5 m outside the airfield plane are within 0.10 m of it', np.abs(a[first] - 3).max() <= 0.10 or np.percentile(np.abs(a[first] - 3), 99.5) <= 0.10, f'p99.5 {np.percentile(np.abs(a[first] - 3), 99.5):.3f}, max {np.abs(a[first] - 3).max():.3f} m, n {first.sum()}')
        x1 = s1[bb]; x0 = r0[bb]; check('field edge: no step in the 170 m blend (2.5 m steps: p99.9 not above 3DEP itself + 0.15 m)', np.percentile(x1, 99.9) <= np.percentile(x0, 99.9) + 0.15, f'ours p99.9 {np.percentile(x1, 99.9):.2f}, 3DEP {np.percentile(x0, 99.9):.2f} m')
    # ---- lakes and dams
    for nm, lev in (('San Andreas Lake', 134.35), ('Lower Crystal Springs Reservoir', 84.88), ('Upper Crystal Springs Reservoir', 84.86), ('Lake Merced', 5.56), ('Pilarcitos Lake', 211.20)):
        q = [L for L in H['lakes'] if L['name'] == nm]; check(f'{nm}: {lev} m NAVD88', q and abs(max(q, key=lambda L: L['area'])['navd88'] - lev) < 0.1, q and max(q, key=lambda L: L['area'])['navd88'])
    # the shore closes against the dam: walking the crest, water on one side, falling ground on the other
    for nm, (x, z, r), lname in (('San Andreas Dam', (-3110, 4490, 380), 'San Andreas Lake'), ('Lower Crystal Springs Dam', (1200, 9964, 300), 'Lower Crystal Springs Reservoir')):
        L = max((L for L in H['lakes'] if L['name'] == lname), key=lambda L: L['area']); g = Polygon(_ring(H, S, L)); xx, zz = np.meshgrid(np.arange(x - r, x + r, 4.0), np.arange(z - r, z + r, 4.0)); y = F(xx, zz); low = y < L['level'] - 0.5; lab, n = __import__('scipy.ndimage', fromlist=['x']).label(low); from shapely import contains_xy; inn = contains_xy(g.buffer(6), xx, zz); wet = set(np.unique(lab[inn & low])) - {0}; leak = np.isin(lab, list(wet)) & ~inn
        check(f'{nm}: closed (no ground below the lake level connects the reservoir with the valley)', not leak.any(), f'crest y {np.percentile(y[~low], 50):.1f}, valley y {y.min():.1f}, leak cells {int(leak.sum())}')
    # ---- roads and bridges
    if have(os.path.join(LID, 'br')) and have(os.path.join(WORK, 'roads.npz')):
        D = np.load(os.path.join(WORK, 'roads.npz')); st_, sb, ways, ids = D['st'], D['sb'], D['ways'], D['osm']; from roadnet import network, b3d_ways; W = [w for w in network() if w['bridge']]; drawn = {int(i) for i in ids}; g3 = b3d_ways(); IN = box(NEAR[0], NEAR[1], NEAR[2], NEAR[3]).buffer(-20); miss = [w['id'] for w in W if w['id'] not in drawn and w['id'] not in g3 and IN.contains(LineString(w['xz']))]
        check('every OSM road bridge of the near window has a deck (none left as an undecked pit)', not miss, f'{len(W)} bridges, {sum(w["id"] in g3 for w in W)} of them in roadways.glb, missing {miss[:5]}')
        er, cl = [], []
        for w, i in zip(ways, ids):
            o, n = int(w[0]), int(w[1]); f = os.path.join(LID, 'br', f'{i}.npz')
            if not have(f): continue
            Q = np.load(f)
            if not len(Q['x']): continue
            c17, c2 = Q['c'] == 17, Q['c'] == 2
            for k in range(o, o + n):
                if not sb[k, 2] & 1: continue
                near = np.hypot(Q['x'] - st_[k, 0], Q['z'] - st_[k, 1]) < 3.0; a = near & c17 & (np.abs(Q['y'] - st_[k, 1 + 1]) < 2.5); b = near & c2 & (Q['y'] < st_[k, 2] - 3)
                if a.sum() >= 6:
                    er.append(float(st_[k, 2] - np.median(Q['y'][a])))
                    if b.sum() >= 4: cl.append(float(np.median(Q['y'][a]) - np.median(Q['y'][b])))
        er, cl = np.array(er), np.array(cl); far_ = np.abs(er) < 9; check('deck heights against the lidar deck returns: |median| <= 0.15 m, rms <= 0.45 m', abs(np.median(er)) <= 0.15 and np.sqrt(np.mean(er ** 2)) <= 0.45, f'{len(er)} stations, median {np.median(er):+.3f}, rms {np.sqrt(np.mean(er ** 2)):.3f}, p95 {np.percentile(np.abs(er), 95):.2f} m (decks over the raised airfield edge stand up to 1.5 m higher)'); print(f'     | lidar deck minus lidar ground below: median {np.median(cl):.1f} m, p05 {np.percentile(cl, 5):.1f} m, {len(cl)} stations')
    else: skip('deck heights against lidar')
    # ---- the page's own code
    env = dict(os.environ); J = {}
    for ln in subprocess.run([NODE, os.path.join(HERE, 'test_runtime.mjs'), 'high', 'low'], capture_output=True, text=True, env=env).stdout.splitlines():
        if ln.startswith('{'): j_ = json.loads(ln); J[j_['tier']] = j_
    T = J['high']; check('mesh (high): no cracks between tiles', T['cracks']['worst'] < 0.02, T['cracks']); E = {e['km']: e for e in T['meshErr']}; check('mesh (high) against the height field: rms <= 0.3 / 1.2 / 3.5 / 14 m at 0-3 / 3-8 / 8-20 / 20-60 km', all(E[k]['rms'] <= v for k, v in (('0-3', 0.3), ('3-8', 1.2), ('8-20', 3.5), ('20-60', 14))), ', '.join(f"{k} km {e['rms']}" for k, e in E.items())); print('     | mesh', T['mesh'], '| roads', T['roads'])
    check('taxiway centrelines lie on y = 3.00 and no floor lifts an aircraft there', T['taxi']['lo'] == 3 and T['taxi']['hi'] == 3 and T['taxi']['lifted'] == 0, T['taxi']); check('floors: never below the drawn ground, the water or a deck (20,000 points)', T['floors']['below'] == 0)
    check('drawn lake surfaces face up (the water material culls back faces)', T['lakeDown'] == 0, f"{T['lakeDown']} triangles face down")
    check('roads: the page lifts no more than 10 stations by over 1 m above the measured profile (mesh too coarse beside them)', T['roads']['lift1'] <= 10, f"{T['roads']['lift1']} of {T['roads']['stations']} stations, largest lift {T['roads']['liftMax']} m")
    check('slopes that close the open ends of streets: nothing of them above the drawn ground', T['toes']['segments'] > 0 and T['toes']['above'] == 0, T['toes'])
    check('road surface above the drawn ground: <= 0.5 % of the points covered', T['poke']['share'] <= 0.005, T['poke']); check('no barrier stands inside another carriageway', T['barriers']['inCarriageway'] == 0, T['barriers'])
    check('bridge over road: surface to soffit p05 >= 4.6 m (15 ft)', T['crossings']['p05'] >= 4.6, f"{T['crossings']['n']} crossings, p05 {T['crossings']['p05']} m; lowest surface distances (m, slab, x, z) {T['crossings']['minSurface'][:3]}")
    if 'low' in J: check('low tier loads: mesh, roads, floors', J['low']['floors']['below'] == 0 and J['low']['cracks']['worst'] < 0.02, J['low']['mesh'])
    check('gores between the edge lines at merges and diverges', T['roads'].get('gores', 0) > 100, T['roads'].get('gores'))
    C = T.get('city')
    if C:
        check('buildings: none stands on a motorway, ramp or street bridge', C['onRoad'] == 0, f"{C['buildings']} buildings"); check('buildings: <= 0.05 % have their roof less than 1 m above the drawn ground', C['buried'] <= C['buildings'] * 5e-4, f"{C['buried']}, at {C['buriedAt'][:3]} (height above ground, corners, x, z)")
        check('trees on a carriageway: <= 0.2 %', C['treesOnRoad'] <= C['treesTested'] * 2e-3, f"{C['treesOnRoad']} of {C['treesTested']}"); print(f"INFO | walls carried down more than 1 m below the surveyed foot to reach the drawn ground: {C['footAboveGround']}, largest {C['worst'][:3]}")
    city_checks(check)
    HR, SR = pack.read(os.path.join(OUT, 'roads.bin')); x, z, y = (np.cumsum(SR[k]) * 0.01 for k in 'xzy'); rx, rz = (float(v[0]) for v in ll2w([37.5836963], [-122.2516258])); q = [i for w in SR['ways'][-2:] for i in range(w[0], w[0] + w[1])]; k = min(q, key=lambda i: math.hypot(x[i] - rx, z[i] - rz)); clr = y[k] - SR['sb'].reshape(-1, 4)[k, 3] / 10 - 0.90
    check('San Mateo-Hayward Bridge: 41.1 m (135 ft) above MHW at the channel span (NOAA ENC; every other height of it is inf)', abs(clr - 41.1) < 0.3, f'{clr:.2f} m at {math.hypot(x[k] - rx, z[k] - rz):.0f} m from the charted racon')
    print(f'{sum(R)}/{len(R)} checks passed'); sys.exit(0 if all(R) else 1)


def city_checks(check):
    """data/terrain/city.bin and the land images"""
    import shapely
    from shapely import contains_xy
    if not have(os.path.join(OUT, 'city.bin')) or not have(os.path.join(OUT, 'land.json')): return
    HC, SC = pack.read(os.path.join(OUT, 'city.bin')); st = HC['stats']; n = st['obs'] + st['inf']; check('buildings: height and roof measured in the lidar for >= 95 % (rest tagged or typical height, flag inf)', st['obs'] / n >= .95, f"obs {st['obs']}, inf {st['inf']}, not drawn because nothing stood there in 2023: {st['nodata']}")
    hd = SC['head'].reshape(-1, 5); ch = SC['chunks'].reshape(-1, 5); xz = SC['xz'].reshape(-1, 2) / 10.; h = v = 0; P = []
    for c in ch:
        for _ in range(c[2]): f = hd[h]; q = xz[v:v + f[2]].mean(0); P.append((HC['x0'] + c[0] * HC['chunk'] + q[0], HC['z0'] + c[1] * HC['chunk'] + q[1], f[0] >> 15, f[0] & 15)); h += f[0] >> 5 & 1023; v += f[2]
    P = np.array(P); inside = contains_xy(airport_land().buffer(-15), P[:, 0], P[:, 1]); own = shapely.STRtree([g for n, g in airport_buildings()]); q = P[inside & (P[:, 3] != 5), :2]; hit = np.unique(own.query(shapely.points(q), 'intersects')[0])
    # city.js leaves out, when it loads, every solid whose middle lies on a building with its own model (modelled(): asset rings, boxes of the landside units); what it would still draw twice is a fault
    I = js_data('data/buildings3d/integration.js', 'B3D_INTEGRATION'); skipped = shapely.union_all([Polygon(r[0]).buffer(0) for r in I['physics']['rings']] + [box(u['box'][0], u['box'][2], u['box'][3], u['box'][5]) for u in I['units']['landside'] if not u['unit'].startswith('airtrain')])
    twice = hit[~contains_xy(skipped, q[hit, 0], q[hit, 1])] if len(hit) else hit; dup = len(twice)
    check('buildings inside the airport: all flagged, none drawn on a building with its own model (js/three/city.js skips those)', P[inside, 2].all() and dup == 0, f'{int(inside.sum())} solids inside, {len(hit)} on own models and skipped by the page, {dup} drawn twice, {len(P)} in all, sections read to the end: {h == len(hd) and v == len(xz)}')
    L = json.load(open(os.path.join(OUT, 'land.json'))); cem = [(t.get('name'), g) for t, g, i in polys('landuse') if t.get('landuse') == 'cemetery' or t.get('amenity') == 'grave_yard'] if osm('landuse') else []
    im = {}; out = []
    def look(x, z):
        for l in L['layers']:
            w = l['window']
            if w[0] < x.min() and x.max() < w[2] and w[1] < z.min() and z.max() < w[3]:
                if l['file'] not in im: im[l['file']] = cv2.imread(os.path.join(OUT, l['file']))[..., ::-1]
                a = im[l['file']]; return (a[((z - w[1]) / (w[3] - w[1]) * L['n']).astype(int), ((x - w[0]) / (w[2] - w[0]) * L['n']).astype(int)] / 255.) ** 2
        return None
    rng = np.random.default_rng(5)
    for nm, g in sorted(cem, key=lambda q: -q[1].area):   # the lawn cemeteries under the climb (even-odd area >= 20 ha, near window); the small ones are mostly stone and paths, Skylawn is open hillside
        if g.area < 2e5 or not box(*NEAR).contains(g): continue
        b = g.bounds; x, z = rng.uniform(b[0], b[2], 6000), rng.uniform(b[1], b[3], 6000); m = contains_xy(g, x, z)
        if m.sum() < 200: continue
        a = look(x[m], z[m])
        if a is not None: a = np.median(a, 0); out.append((nm, round(g.area / 1e4, 1), round(float(a[1] / a[0]), 2)))
    if out: check('cemeteries >= 20 ha under the climb are lawn: green over red >= 1.0 (median)', min(o[2] for o in out) >= 1.0, f'(name, ha, G / R) {out}')
    cov = os.path.join(WORK, 'cover.npz')
    if have(cov):
        from build_cover import CLASSES
        c0 = np.load(cov)['c0']; x, z = rng.uniform(-8000, -1800, 200000), rng.uniform(-5800, 500, 200000); k = c0[((z - NEAR[1]) / (NEAR[3] - NEAR[1]) * 4096).astype(int), ((x - NEAR[0]) / (NEAR[2] - NEAR[0]) * 4096).astype(int)]; r = {}
        for n_ in ('grass', 'shrub', 'tree'):
            m = k == CLASSES.index(n_)
            if m.sum() > 100: r[n_] = float((look(x[m], z[m]) @ [.2126, .7152, .0722]).mean())
        if 'grass' in r: check('dry grass albedo 0.13 - 0.20, darker for scrub, darkest under trees (class means of the climb corridor)', .13 <= r['grass'] <= .20 and r['grass'] > r['shrub'] > r['tree'], {q: round(w, 3) for q, w in r.items()})


def ndi_dist(m):
    from scipy import ndimage as ndi
    return ndi.distance_transform_edt(m)


def _ring(H, S, L): return S['lakeV'].reshape(-1, 2)[L['v'][0]:L['v'][0] + L['v'][1]]


if __name__ == '__main__': main()
