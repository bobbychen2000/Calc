#!/usr/bin/env python3
"""Stage 4: land-cover class maps -> data/terrain/cover_hi.bin (2048^2), cover_lo.bin (1024^2)

Class-index maps (one byte per texel): the NEAR window (hi: four quadrants, 4.3 x 5.2 m per texel; lo: one map), MID and FAR; js/world/terrain_data.js turns them into the weight
textures of the ground material (its table CLASS_W, so the look can be tuned without rebuilding). Sources, later ones on top:
  ESA WorldCover 2021 (10 m near, 40 m far; tree / shrub / grass / crop / built / bare / water / wetland)
  NLCD 2021 (30 m): splits WorldCover 'tree' into forest and chaparral
  OSM landuse, leisure, natural, amenity polygons (NEAR + 2 km only): sharp edges for parks, golf, cemeteries, commerce, parking, beaches
  OSM coastline and water polygons, NAIP 2024 seawall (through the height field: water = below the Bay plane)
Residential land = OSM landuse=residential, or >= 18 % built within 150 m.
"""
import sys, time
import numpy as np, cv2, rasterio
from geodata import *   # noqa: F403
import pack

CLASSES = ['sea', 'lake', 'tree', 'shrub', 'grass', 'turf', 'crop', 'bare', 'wetland', 'residential', 'commercial', 'paved', 'beach', 'saltpond', 'urban_tree', 'urban_grass', 'cemetery', 'golf', 'school', 'quarry', 'airfield']
C = {n: i for i, n in enumerate(CLASSES)}
WC = {10: 'tree', 20: 'shrub', 30: 'grass', 40: 'crop', 50: 'residential', 60: 'bare', 70: 'bare', 80: 'lake', 90: 'wetland', 95: 'wetland', 100: 'grass', 0: 'sea'}


def grid(win, n):
    px = (win[2] - win[0]) / n; pz = (win[3] - win[1]) / n; return np.meshgrid(win[0] + px * (np.arange(n) + 0.5), win[1] + pz * (np.arange(n) + 0.5))


def ras(win, n, geoms, value, out):
    f = np.array([n / (win[2] - win[0]), n / (win[3] - win[1])]); SH = 4; q = lambda c: np.round(((np.asarray(c)[:, :2] - [win[0], win[1]]) * f - 0.5) * 16).astype(np.int32); B = box(win[0] - 200, win[1] - 200, win[2] + 200, win[3] + 200)
    for g in geoms:
        if not g.intersects(B): continue
        for p in rings(g):
            if p.interiors: T = np.zeros_like(out); cv2.fillPoly(T, [q(p.exterior.coords)] + [q(r.coords) for r in p.interiors], 1, shift=SH); out[T > 0] = value
            else: cv2.fillPoly(out, [q(p.exterior.coords)], value, shift=SH)


def main():
    t0 = time.time(); T = lambda m: print(f'{time.time() - t0:6.1f} s  {m}', flush=True); D = np.load(os.path.join(WORK, 'height.npz')); near_h = np.load(os.path.join(WORK, 'near_game.npy'), mmap_mode='r'); flat = np.load(os.path.join(WORK, 'near_flat.npy'), mmap_mode='r')
    LU = polys('landuse'); WA = polys('water'); T(f'{len(LU)} land-use polygons'); land, sea = sea_land()
    lakes = [Polygon(L['ring']) for L in json.load(open(os.path.join(WORK, 'height.json')))['lakes']]
    sel = lambda f: [g for t, g, i in LU if f(t)]
    G = {
        'residential_zone': sel(lambda t: t.get('landuse') == 'residential'),
        'commercial': sel(lambda t: t.get('landuse') in ('commercial', 'industrial', 'retail', 'railway', 'garages', 'port', 'depot')),
        'turf': sel(lambda t: t.get('leisure') in ('park', 'garden', 'pitch') or t.get('landuse') in ('recreation_ground', 'village_green')), 'pitch': sel(lambda t: t.get('leisure') in ('pitch', 'stadium', 'track')),
        'golf': sel(lambda t: t.get('leisure') == 'golf_course'), 'cemetery': sel(lambda t: t.get('landuse') == 'cemetery' or t.get('amenity') == 'grave_yard'),
        'school': sel(lambda t: t.get('amenity') in ('school', 'university', 'college', 'hospital')), 'paved': sel(lambda t: t.get('amenity') == 'parking'),
        'beach': sel(lambda t: t.get('natural') in ('beach', 'sand')), 'quarry': sel(lambda t: t.get('landuse') in ('quarry', 'landfill')), 'saltpond': [g for t, g, i in WA if t.get('landuse') == 'salt_pond' or t.get('water') == 'salt_pond' or 'salt' in t.get('name', '').lower()],
    }
    print({k: (len(v), round(sum(g.area for g in v) / 1e6, 2)) for k, v in G.items()})
    MW = [(way_xz(e), e['tags']) for e in osm('motorways')]
    def make(win, n, level):
        X, Z = grid(win, n); la, lo = world_ll_grid(X, Z); f = 'worldcover_near.tif' if level == 0 else 'worldcover_far.tif'
        with rasterio.open(os.path.join(LC, f)) as d: a = d.read(1); Tf = d.transform
        k = max(1, int(round(((win[2] - win[0]) / n) / (Tf.a * 88285))))     # area majority is not needed: the texel is about one pixel; coarser maps sample the k x k mode by a vote of 5
        c = np.floor((lo - Tf.c) / Tf.a).astype(int); r = np.floor((la - Tf.f) / Tf.e).astype(int); ok = (c >= 0) & (r >= 0) & (c < a.shape[1]) & (r < a.shape[0]); v = np.zeros(X.shape, np.uint8); v[ok] = a[r[ok], c[ok]]
        lut = np.zeros(256, np.uint8)
        for k_, n_ in WC.items(): lut[k_] = C[n_]
        M = lut[v]; px = (win[2] - win[0]) / n; built = (v == 50).astype(np.float32); w = int(300 / px) | 1; dens = cv2.boxFilter(built, -1, (max(3, w), max(3, w)))
        zone = np.zeros_like(M)
        if level < 2: ras(win, n, G['residential_zone'], 1, zone); ras(win, n, G['school'], 1, zone); ras(win, n, G['commercial'], 2, zone)
        # WorldCover calls the coastal scrub of San Bruno Mountain and the coast range 'tree': where NLCD 2021 (30 m, 3 x 3 vote) maps shrub or
        # grass and no forest, a WorldCover tree is chaparral
        with rasterio.open(os.path.join(LC, 'nlcd2021_landcover.tif')) as d: nl = d.read(1); Tn = d.transform
        forest = cv2.blur(np.isin(nl, (41, 42, 43, 90)).astype(np.float32), (3, 3)); scrub = cv2.blur(np.isin(nl, (52, 71)).astype(np.float32), (3, 3)); from pyproj import Transformer
        Xa, Ya = Transformer.from_crs(4269, 5070, always_xy=True).transform(lo, la); cc, rr = ((Xa - Tn.c) / Tn.a - 0.5).astype(np.float32), ((Ya - Tn.f) / Tn.e - 0.5).astype(np.float32)
        fo, sc = cv2.remap(forest, cc, rr, cv2.INTER_LINEAR), cv2.remap(scrub, cc, rr, cv2.INTER_LINEAR); M[(M == C['tree']) & (sc > fo)] = C['shrub']; M[(M == C['grass']) & (fo > 0.6)] = C['shrub']
        urb = (dens > 0.18) | (zone > 0)
        M[np.isin(M, (C['tree'], C['shrub'])) & urb & (dens > 0.10) & (v == 10)] = C['urban_tree']; M[np.isin(M, (C['grass'], C['shrub'], C['crop'], C['bare'])) & urb & (dens > 0.10)] = C['urban_grass']
        if level < 2:
            M[(zone == 2) & np.isin(M, (C['residential'], C['bare'], C['urban_grass']))] = C['commercial']
            Q = np.zeros_like(M)
            for name in ('turf', 'school', 'golf', 'cemetery', 'pitch', 'beach', 'quarry', 'paved'):
                if name == 'paved' and level == 1: continue
                cl = {'pitch': 'turf'}.get(name, name); Q[:] = 0; ras(win, n, G[name], 1, Q)
                if name == 'turf': m = (Q > 0) & ((M == C['urban_grass']) | ((M == C['grass']) & (dens > 0.03)))         # a park inside the town is watered; open-space 'parks' in the hills keep their measured cover
                elif name == 'school': m = (Q > 0) & (M == C['urban_grass'])
                elif name in ('golf', 'cemetery'): m = (Q > 0) & (M != C['tree']) & (M != C['urban_tree'])
                elif name == 'quarry': m = (Q > 0) & np.isin(M, (C['bare'], C['grass'], C['urban_grass'], C['residential']))
                else: m = Q > 0
                M[m] = C[cl]
        # motorways where no ribbon mesh is drawn (outside the near window)
        if level > 0:
            Q = np.zeros_like(M); fx = n / (win[2] - win[0])
            for a_, t in MW:
                if t['highway'] in ('motorway', 'trunk') and 'tunnel' not in t: cv2.polylines(Q, [np.round((a_ - [win[0], win[1]]) * fx * 16).astype(np.int32)], False, 1, 1, cv2.LINE_8, 4)
            M[(Q > 0) & (M != C['sea'])] = C['paved']
        # water: from the height field (< 0), lakes, small ponds
        h = {0: lambda: cv2.remap(np.asarray(near_h), ((X - NEAR[0]) / 2.5).astype(np.float32), ((Z - NEAR[1]) / 2.5).astype(np.float32), cv2.INTER_LINEAR), 1: lambda: cv2.remap(D['r1'], ((X - MID[0]) / 30).astype(np.float32), ((Z - MID[1]) / 30).astype(np.float32), cv2.INTER_LINEAR), 2: lambda: cv2.remap(D['r2'], ((X - FAR[0]) / 120).astype(np.float32), ((Z - FAR[1]) / 120).astype(np.float32), cv2.INTER_LINEAR)}[level]()
        S = np.zeros_like(M); ras(win, n, sea, 1, S); wet = (h < 0) | ((S > 0) & (h < 0.9)); dry = ~wet & ((M == C['lake']) | (M == C['sea'])); M[dry] = C['bare'] if level else C['wetland']
        Q = np.zeros_like(M); ras(win, n, [g for t, g, i in WA if g.area > 1500], 1, Q); M[(Q > 0) & ~wet] = C['lake']; Q[:] = 0; ras(win, n, G['saltpond'], 1, Q); M[(Q > 0) & ~wet] = C['saltpond']; Q[:] = 0; ras(win, n, lakes, 1, Q); M[Q > 0] = C['lake']; M[wet] = C['sea']
        if level == 0:
            fl = cv2.remap(np.asarray(flat).astype(np.uint8), ((X - NEAR[0]) / 2.5).astype(np.float32), ((Z - NEAR[1]) / 2.5).astype(np.float32), cv2.INTER_NEAREST); ap = np.zeros_like(M); ras(win, n, [airport_land()], 1, ap); M[(fl > 0) & (ap > 0) & ~wet] = C['airfield']
        T(f'level {level}: ' + ', '.join(f'{CLASSES[i]} {100 * q / M.size:.1f}' for i, q in enumerate(np.bincount(M.ravel(), minlength=len(CLASSES))) if q)); return M
    cx, cz = (NEAR[0] + NEAR[2]) / 2, (NEAR[1] + NEAR[3]) / 2; QUAD = [[NEAR[0], NEAR[1], cx, cz], [cx, NEAR[1], NEAR[2], cz], [NEAR[0], cz, cx, NEAR[3]], [cx, cz, NEAR[2], NEAR[3]]]
    meta = {'kind': 'cover', 'classes': CLASSES, 'src': 'ESA WorldCover 2021 v200 (CC BY 4.0), NLCD 2021 (CC0), OpenStreetMap contributors (ODbL), USGS 3DEP'}
    for name, n in (('cover_hi.bin', 2048), ('cover_lo.bin', 1024)):
        mid, far = make(MID, n, 1), make(FAR, n, 2)
        if n == 2048: a = make(NEAR, 2 * n, 0); M = [a[:n, :n], a[:n, n:], a[n:, :n], a[n:, n:], mid, far]; W = QUAD + [MID, FAR]; np.savez(os.path.join(WORK, 'cover.npz'), c0=a, c1=mid, c2=far)
        else: M = [make(NEAR, n, 0), mid, far]; W = [NEAR, MID, FAR]
        pack.write(os.path.join(OUT, name), {**meta, 'windows': W}, [('c%d' % l, 'u8', m, {}) for l, m in enumerate(M)])


if __name__ == '__main__': main()
