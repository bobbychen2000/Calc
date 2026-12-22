#!/usr/bin/env python3
"""Asphalt the map leaves out between two pieces of mapped pavement -> hwd3d/js/live/pave_gaps.js (hwd3d Phase 2, round 7, Q8).

Why: the scene draws pavement where data/hwd_airport.json has it (runways, taxi ribbons at default widths, OSM aprons, helipads). Between an
apron's edge and the taxilane beside it the map leaves strips and corners 3-15 m wide, where the ground shader drew the photograph under its dry-grass
detail: grey-brown patches with sharp edges on one continuous asphalt surface. USDA NAIP 2024 shows asphalt there, and the ground physics knows it
already (js/aircraft/pave_naip.js, the NAIP grey test).
Rule [inf]: a gap = cells of pave_naip.js that a morphological closing of the mapped pavement (radius CLOSE_M) covers - so they lie BETWEEN mapped
pavement, or in the inside corner of a junction - after an opening of 2 m (no ragged slivers), in parts of >= MIN_M2. The outer shoulders of runways
and taxiways and the car parks stay the photograph. Outlines are smoothed (+-1.5 m) and overlap the mapped pavement by 0.5 m, so no seam is left.
Two additions (iteration 3), read from the photograph itself (refs/cache/naip/naip_2024_hwd_rgb.jpg):
- THROATS: wide fillets where a taxiway meets a runway reach farther than that closing, and the darker asphalt left over showed as a wedge along the turn-off.
  From each seed, set by eye inside such a lobe, the photograph's connected area of the seed's own colour (+-T_COL of 255 per band) inside a closing of
  THROAT_M m, opened by 3 m (it ends at the painted edge line) [inf].
- islands: undrawn patches of < ISLAND_M2 that the drawn pavement encloses, where the photograph is not coloured like grass (saturation < ISLAND_SAT) [inf].
Inputs (read only): js/aircraft/pave_naip.js, data/hwd_airport.json, refs/cache/naip/. Output: polygons in world metres. Deterministic (no time stamp).
usage: python3 -I hwd3d/tools/traffic/build_pave_gaps.py [--check]    (--check: builds and compares with the committed file)
"""
import json, os, sys
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); HWD = os.path.normpath(os.path.join(HERE, '..', '..'))
OUT = os.path.join(HWD, 'js', 'live', 'pave_gaps.js')
CLOSE_M, OPEN_M, MIN_M2, SMOOTH_M, LAP_M = 20.0, 2, 12.0, 1.5, 0.5
# not asphalt, by eye on NAIP 2024: the shadow in the hedge north of the helipads' car park, and a parked jet's shadow on its edge
EXCLUDE = [(-127.0, -484.0), (-171.0, -491.0)]
# seeds inside the asphalt lobes of runway throats and blast pads that the closing above leaves out, by eye on NAIP 2024 (world x, z)
THROATS = [(-272.0, -134.0), (158.0, 106.0), (178.0, 118.0), (142.0, 186.0), (118.0, 165.0), (804.0, 553.0), (-677.0, -375.0), (-743.0, -338.0)]
THROAT_M, T_COL, ISLAND_M2, ISLAND_SAT = 50.0, 13.0, 300.0, 0.25


def photo():
    """-> f(X, Z): the NAIP 2024 mosaic at world points, bilinear, RGB 0-255 (world -> pixel: a least-squares affine fit of hwd_frame.py over the field)"""
    from scipy import ndimage as N
    from PIL import Image
    sys.path.insert(0, os.path.join(HWD, 'tools', 'common')); import hwd_frame as F
    D = os.path.join(HWD, 'refs', 'cache', 'naip'); gj = json.load(open(os.path.join(D, 'naip_2024_hwd_rgb.json'), encoding='utf-8'))
    e0, n1, g = gj['origin_E'], gj['origin_N'], gj['pixel_size_m']; W, P = [], []
    for x in np.linspace(-1200, 1200, 7):
        for z in np.linspace(-1000, 1000, 7):
            E, n = F.ll_to_utm10(*F.world_to_ll(x, z)); W.append((x, z, 1.0)); P.append(((E - e0) / g - 0.5, (n1 - n) / g - 0.5))
    co = np.linalg.lstsq(np.array(W), np.array(P), rcond=None)[0]; Image.MAX_IMAGE_PIXELS = None
    im = np.asarray(Image.open(os.path.join(D, 'naip_2024_hwd_rgb.jpg')).convert('RGB')).astype(np.float32)
    def f(X, Z):
        u, v = X * co[0, 0] + Z * co[1, 0] + co[2, 0], X * co[0, 1] + Z * co[1, 1] + co[2, 1]
        return np.stack([N.map_coordinates(im[..., c], [v, u], order=1, mode='nearest') for c in range(3)], -1)
    return f


def cells_of(m, x0, z0, st):
    """the True cells of a raster as one shape"""
    from shapely.geometry import box
    from shapely.ops import unary_union
    out = []
    for j in range(m.shape[0]):
        r = np.diff(np.r_[0, m[j].astype(np.int8), 0])
        for q, w in zip(np.where(r == 1)[0], np.where(r == -1)[0]): out.append(box(x0 + q * st, z0 + j * st, x0 + w * st, z0 + (j + 1) * st))
    return unary_union(out)


def lobes(V):
    """THROATS: the asphalt beyond the drawn pavement V at each seed"""
    from scipy import ndimage as N
    from shapely import contains_xy
    f, st, H, out = photo(), 0.5, 60.0, []
    def disc(r): k = int(r / st); y, x = np.mgrid[-k:k + 1, -k:k + 1]; return x * x + y * y <= (r / st) ** 2 + 0.5
    for sx, sz in THROATS:
        X, Z = np.meshgrid(np.arange(sx - H, sx + H, st) + st / 2, np.arange(sz - H, sz + H, st) + st / 2); I = f(X, Z); mv = contains_xy(V, X, Z)
        c = np.median(I[np.hypot(X - sx, Z - sz) < 2.0], 0); m = (np.abs(N.uniform_filter(I, (3, 3, 1)) - c).max(-1) < T_COL) & ~mv
        m = N.binary_opening(N.binary_closing(m | mv, disc(1.5)), disc(3.0))
        pad = int(130 / st); D = N.distance_transform_edt(~np.pad(mv, pad)) * st <= THROAT_M
        m &= (N.distance_transform_edt(D) * st > THROAT_M)[pad:-pad, pad:-pad] & ~mv; lab, _ = N.label(m); q = lab[int(H / st), int(H / st)]
        if not q: raise SystemExit('no asphalt lobe at the seed (%g, %g)' % (sx, sz))
        g = cells_of(N.binary_fill_holes(lab == q), sx - H, sz - H, st).buffer(4).buffer(-4)   # (a painted chevron at its edge)
        out.append(g.buffer(0.36).union(V.intersection(g.buffer(8))).buffer(2).buffer(-4).buffer(2).difference(V.buffer(-LAP_M)).intersection(g.buffer(1.5)).buffer(-0.35).buffer(0.35).simplify(0.12))
    return out


def islands(V):
    """enclosed undrawn patches of < ISLAND_M2 that are not coloured like grass"""
    from shapely.geometry import Polygon
    from shapely import contains_xy
    f, out = photo(), []
    for p in getattr(V, 'geoms', [V]):
        for r in p.interiors:
            q = Polygon(r)
            if not 1.0 < q.area < ISLAND_M2: continue
            x0, z0, x1, z1 = q.bounds; X, Z = np.meshgrid(np.arange(x0 + 0.25, x1, 0.5), np.arange(z0 + 0.25, z1, 0.5)); m = contains_xy(q, X, Z)
            if not m.any(): continue
            c = np.median(f(X[m], Z[m]), 0)
            if (c.max() - c.min()) / c.max() < ISLAND_SAT: out.append(q.buffer(LAP_M, join_style=2))
    return out


def mapped(A):
    """the pavement the scene draws (js/live/airport.js paintAirportMap, js/shaders/ground.js runways)"""
    from shapely.geometry import Polygon, LineString
    pav = [Polygon(r['outline']['ring']) for r in A['runways']] + [Polygon(x['ring']).buffer(0) for x in A['aprons']] + [Polygon(x['ring']) for x in A['helipads']]
    for k in ('taxiways', 'taxilanes'):
        for w in A[k]:
            W = w.get('width') or {}
            m = W.get('naip_grey_width_m') if W.get('naip_src') == 'obs' and W.get('naip_grey_width_m') else (W.get('default_m') or (7.62 if w['kind'] == 'taxilane' else 10.67))
            pav.append(LineString(w['pts']).buffer(m / 2))
    return pav


def build():
    from scipy import ndimage as N
    from shapely.geometry import box, Point
    from shapely.ops import unary_union
    from PIL import Image, ImageDraw
    s = open(os.path.join(HWD, 'js', 'aircraft', 'pave_naip.js'), encoding='utf-8').read()
    P = json.loads(s[s.index('PAVE_NAIP = ') + 12:].rstrip().rstrip(';'))
    nx, nz, x0, z0 = P['nx'], P['nz'], P['x0'], P['z0']
    M = np.zeros((nz, nx), bool)
    for j, r in enumerate(P['rows']):
        for k in range(0, len(r), 2): M[j, r[k]:r[k] + r[k + 1]] = True
    A = json.load(open(os.path.join(HWD, 'data', 'hwd_airport.json'), encoding='utf-8')); pav = mapped(A)
    im = Image.new('1', (nx, nz), 0); d = ImageDraw.Draw(im)
    for g in pav:
        for p in getattr(g, 'geoms', [g]):
            d.polygon([(x - x0 - 0.5, z - z0 - 0.5) for x, z in p.exterior.coords], fill=1)
    O = np.asarray(im, dtype=bool)
    pad = 30; Op = np.pad(O, pad); D = N.distance_transform_edt(~Op) <= CLOSE_M; C = (N.distance_transform_edt(D) > CLOSE_M)[pad:-pad, pad:-pad]
    y, x = np.mgrid[-OPEN_M:OPEN_M + 1, -OPEN_M:OPEN_M + 1]
    G = C & N.binary_opening(O | M, x * x + y * y <= OPEN_M * OPEN_M + 0.5) & M & ~O
    lab, n = N.label(G, np.ones((3, 3))); sz = N.sum(G, lab, np.arange(1, n + 1)); G = np.isin(lab, 1 + np.where(sz >= MIN_M2)[0])
    cells = []
    for j in range(nz):
        r = np.diff(np.r_[0, G[j].astype(np.int8), 0]); a = np.where(r == 1)[0]; b = np.where(r == -1)[0]
        for q, w in zip(a, b): cells.append(box(x0 + q, z0 + j, x0 + w, z0 + j + 1))
    cells = unary_union(cells); V = unary_union([p.buffer(0) for p in pav]); near = V.intersection(cells.buffer(12))
    U = cells.buffer(0.71).union(near)      # (0.71 m: the raster seam between the 1-m cells and the drawn outline)
    U = U.buffer(SMOOTH_M).buffer(-2 * SMOOTH_M).buffer(SMOOTH_M).buffer(-0.35)
    gap = U.difference(V.buffer(-LAP_M)).intersection(cells.buffer(2.0)).buffer(-0.35).buffer(0.35).simplify(0.12)
    P1 = [p for p in getattr(gap, 'geoms', [gap]) if p.geom_type == 'Polygon' and not p.is_empty and p.intersection(cells).area >= MIN_M2 and not any(p.buffer(4).contains(Point(q)) for q in EXCLUDE)]
    P2 = [p for g in lobes(unary_union([V, *P1])) for p in getattr(g, 'geoms', [g]) if p.geom_type == 'Polygon' and p.area >= MIN_M2]
    P3 = islands(unary_union([V, *P1, *P2])); out, area = [], 0.0
    for p in sorted(P1 + P2 + P3, key=lambda q: (round(q.bounds[1], 2), round(q.bounds[0], 2))):
        out.append([[[round(a, 2), round(b, 2)] for a, b in q.coords[:-1]] for q in [p.exterior, *p.interiors]]); area += p.difference(V).area
    return out, round(area)


def main():
    polys, area = build(); n = sum(len(r) for p in polys for r in p)
    txt = ('// generated by tools/traffic/build_pave_gaps.py - do not edit. Asphalt that USDA NAIP 2024 (public domain) shows between two pieces of the mapped\n'
           '// pavement of data/hwd_airport.json (gaps between an apron and the taxilane beside it, inside corners of junctions) [inf: the closing rule]:\n'
           '// drawn as pavement by js/live/airport.js; js/live/paving.js answers gapAt(x, z). Polygons: [outer ring, holes ...], world x, z (m).\n'
           '// Derived in part from OSM (c) OpenStreetMap contributors, ODbL 1.0 (https://opendatacommons.org/licenses/odbl/1-0/).\n'
           'export const PAVE_GAPS = ' + json.dumps({'area_m2': area, 'polys': polys}, separators=(',', ':')) + ';\n')
    if '--check' in sys.argv:
        same = open(OUT, encoding='utf-8').read() == txt; print('pave_gaps.js', 'reproduced byte for byte' if same else 'DIFFERS'); sys.exit(0 if same else 1)
    open(OUT, 'w', encoding='utf-8').write(txt); print('wrote', OUT, len(txt), 'bytes;', len(polys), 'polygons,', n, 'points,', area, 'm2 outside the mapped pavement')


if __name__ == '__main__':
    main()
