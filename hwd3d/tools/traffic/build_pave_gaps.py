#!/usr/bin/env python3
"""Asphalt the map leaves out between two pieces of mapped pavement -> hwd3d/js/live/pave_gaps.js (hwd3d Phase 2, round 7, Q8).

Why: the scene draws pavement where data/hwd_airport.json has it (runways, taxi ribbons at default widths, OSM aprons, helipads). Between an
apron's edge and the taxilane beside it the map leaves strips and corners 3-15 m wide, where the ground shader drew the photograph under its dry-grass
detail: grey-brown patches with sharp edges on one continuous asphalt surface. USDA NAIP 2024 shows asphalt there, and the ground physics knows it
already (js/aircraft/pave_naip.js, the NAIP grey test).
Rule [inf]: a gap = cells of pave_naip.js that a morphological closing of the mapped pavement (radius CLOSE_M) covers - so they lie BETWEEN mapped
pavement, or in the inside corner of a junction - after an opening of 2 m (no ragged slivers), in parts of >= MIN_M2. The outer shoulders of runways
and taxiways and the car parks stay the photograph. Outlines are smoothed (+-1.5 m) and overlap the mapped pavement by 0.5 m, so no seam is left.
Inputs (read only): js/aircraft/pave_naip.js, data/hwd_airport.json. Output: polygons in world metres. Deterministic (no time stamp).
usage: python3 -I hwd3d/tools/traffic/build_pave_gaps.py [--check]    (--check: builds and compares with the committed file)
"""
import json, os, sys
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); HWD = os.path.normpath(os.path.join(HERE, '..', '..'))
OUT = os.path.join(HWD, 'js', 'live', 'pave_gaps.js')
CLOSE_M, OPEN_M, MIN_M2, SMOOTH_M, LAP_M = 20.0, 2, 12.0, 1.5, 0.5
# not asphalt, by eye on NAIP 2024: the shadow in the hedge north of the helipads' car park, and a parked jet's shadow on its edge
EXCLUDE = [(-127.0, -484.0), (-171.0, -491.0)]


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
    out, area = [], 0.0
    for p in sorted(getattr(gap, 'geoms', [gap]), key=lambda q: (round(q.bounds[1], 2), round(q.bounds[0], 2))):
        if p.is_empty or p.geom_type != 'Polygon' or p.intersection(cells).area < MIN_M2: continue
        if any(p.buffer(4).contains(Point(q)) for q in EXCLUDE): continue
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
