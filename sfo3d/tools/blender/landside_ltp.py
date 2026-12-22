"""The two Long-Term Parking garages of the 3-D landside asset. Heights, PV canopies, light well, helical ramps, stair towers and the
bridge between them: USGS 3DEP lidar (landside_lidar_measure.py --only ltp -> landside_lidar_obs.json#ltp) [obs]; outlines: SFO Museum
(data/sfo_airport.json); storey pitch 12 ft and exposed frame [pub / photo l2]; bay widths and band depths [inf]."""
import math

import numpy as np
from shapely import affinity
from shapely.geometry import Point, Polygon
from shapely.ops import unary_union

from landside_mesh import MB, boxm, cap, orient_all, polys, rings_of, tube
from landside_united import DN, UP, vwall

STOREY = 12 * 0.3048
HELIX = dict(R=13.3, r=5.6, r0=4.7, core_top=24.4, drop=3.6)      # outer radius (outline), core wall, void; one turn falls 3.6 m [obs]
# centre (world), bearing in the x-z plane (deg, atan2(dz, dx)) where the ramp leaves the deck level, turns
HELICES = [((-2211.8, -1901.8), -165.0), ((-2226.2, -2060.4), 90.0), ((-2164.5, -1928.5), -75.0)]
LINK = [(-2266.7, -1896.7), (-2237.4, -1910.6), (-2242.4, -1921.3), (-2271.8, -1907.4)]


def banded(mb, P, top, bands, wall, roof, deck, thk=0.35):
    """coarse parking garage: every facade in its spandrel / opening bands (flat), deck inside a parapet: 2 triangles per band and edge."""
    from landside_mesh import ring_band
    for p in polys(P):
        for ring in rings_of(p):
            s = 0.0
            for i in range(len(ring)):
                a, b = ring[i], ring[(i + 1) % len(ring)]; L = math.hypot(b[0] - a[0], b[1] - a[1])
                if L > .05:
                    for z0, z1, k in bands: mb.quad_wall(a, b, z0, z1, z0, z1, wall if k == 'solid' else 'interior', s, (6.0, 3.0))
                s += L
    ring, inner = ring_band(P, thk); cap(mb, ring, top, 'coping', 3.0)
    for q in polys(inner):
        for r in rings_of(q):
            for i in range(len(r)): mb.quad_wall(r[(i + 1) % len(r)], r[i], deck, top, deck, top, 'coping', 0.0, (3.0, 3.0))
        cap(mb, q, deck, roof, 12.0)


def helix(mb, F, c, th0, deck, lod):
    """a round exit ramp: continuous helical slab with an outer spandrel wall, the openings between the turns in shadow, and the
    core wall that stands above the deck; open void inside."""
    H = HELIX; C = np.array(F.L(*c)); n = 36 if lod == 0 else 18; turns = int(deck // H['drop']); R = H['R']
    pt = lambda r, th: C + r * np.array([math.cos(th), -math.sin(th)])            # bearing in world x-z -> local
    zt = lambda k: deck - H['drop'] * k / n
    for k in range(n):                                                            # top turn: the ramp surface seen from above
        t0, t1 = math.radians(th0) + 2 * math.pi * k / n, math.radians(th0) + 2 * math.pi * (k + 1) / n
        a, b, c_, d = pt(H['r'], t0), pt(R - .3, t0), pt(R - .3, t1), pt(H['r'], t1)
        mb.face_dir([(*a, zt(k)), (*b, zt(k)), (*c_, zt(k + 1)), (*d, zt(k + 1))], 'deck_far', [(0, k / 4), (1, k / 4), (1, (k + 1) / 4), (0, (k + 1) / 4)], UP)
    par, dn = 1.0, 0.45
    for i in range(turns + 1):
        for k in range(n):
            t0, t1 = math.radians(th0) + 2 * math.pi * k / n, math.radians(th0) + 2 * math.pi * (k + 1) / n; z0, z1 = zt(k) - H['drop'] * i, zt(k + 1) - H['drop'] * i
            p, q = pt(R, t0), pt(R, t1); o = np.array([p[0] + q[0], p[1] + q[1]]) / 2 - C
            if z1 + par < 0.3: continue
            lo0, lo1 = max(0.0, z0 - dn), max(0.0, z1 - dn)
            vwall(mb, tuple(p), tuple(q), lo0, z0 + par, lo1, z1 + par, 'precast', o, (6.0, 3.0), k * 2.3)
            pi, qi = pt(R - .3, t0), pt(R - .3, t1)
            if lod == 0:
                mb.face_dir([(*p, z0 + par), (*q, z1 + par), (*qi, z1 + par), (*pi, z0 + par)], 'coping', [(0, 0), (1, 0), (1, .1), (0, .1)], UP)
                if lo1 > 0.0: mb.face_dir([(*p, lo0), (*q, lo1), (*pt(R - 2.2, t1), lo1), (*pt(R - 2.2, t0), lo0)], 'soffit', [(0, 0), (1, 0), (1, 1), (0, 1)], DN)
            if i == 0: vwall(mb, tuple(pi), tuple(qi), z0, z0 + par, z1, z1 + par, 'coping', -o, (3.0, 3.0))
            top0, top1 = z0 - dn, z1 - dn; bot0, bot1 = max(0.0, z0 - H['drop'] + par), max(0.0, z1 - H['drop'] + par)     # shaded opening under this turn
            if top0 > bot0 + .1 or top1 > bot1 + .1:
                rr = R - (2.2 if lod == 0 else 0.0); vwall(mb, tuple(pt(rr, t0)), tuple(pt(rr, t1)), bot0 - (1.0 if lod == 0 and bot0 > 1 else 0), max(top0, bot0), bot1 - (1.0 if lod == 0 and bot1 > 1 else 0), max(top1, bot1), 'interior', o, (6.0, 6.0))
    m = 20 if lod == 0 else 10
    for k in range(m):                                                            # core wall and its void
        t0, t1 = 2 * math.pi * k / m, 2 * math.pi * (k + 1) / m; o = pt(1, (t0 + t1) / 2) - C
        vwall(mb, tuple(pt(H['r'], t0)), tuple(pt(H['r'], t1)), deck - H['drop'] - .3, H['core_top'], deck - H['drop'] - .3, H['core_top'], 'precast', o, (6.0, 3.0), k * 1.8)
        vwall(mb, tuple(pt(H['r0'], t0)), tuple(pt(H['r0'], t1)), 0.0, H['core_top'], 0.0, H['core_top'], 'precast', -o, (6.0, 3.0), k * 1.5)
        mb.face_dir([(*pt(H['r0'], t0), H['core_top']), (*pt(H['r'], t0), H['core_top']), (*pt(H['r'], t1), H['core_top']), (*pt(H['r0'], t1), H['core_top'])], 'coping', [(0, 0), (1, 0), (1, 1), (0, 1)], UP)
    cap(mb, orient_all(Point(*C).buffer(H['r0'], quad_segs=5)), 0.05, 'interior', 6.0)


def _rects(L, kind): return [np.array(r['rect'], float) for r in L[kind]]


def ltp1():
    import landside_geom as LG
    dim, k = LG.dim, 'ltp_garage_1'; O = LG.AT.OBS['ltp']['ltp1']; full = LG.clean(LG.sfom_union('Long-Term Parking Garage 1'), 0.05)
    deck = O['deck'][0]['plane']['h']; top = deck + LG.PARAPET_H; slabs = [deck - STOREY * i for i in (4, 3, 2, 1)]; mr = LG.LB[k]['footprint']['min_rect']; c0 = full.centroid
    B = LG.Bldg(k, 'Long-Term Parking Garage 1 (Bldg 795)', c0.x, c0.y, 'obs', ['ltp1_identity', 'ltp1_dof', 'ltp1_levels', 'ltp1_footprint', 'ltp1_roof_cars', 'ltp1_team'],
                dict(footprint=dim('SFO Museum outline', 'obs', 'BL-02 C'), deck=dim(round(deck, 2), 'obs', '3DEP lidar, 160 x 93 m deck, residual 0.06 m'), parapet_top=dim(round(top, 2), 'inf', 'deck + 1.07 m'),
                     levels=dim([round(z, 2) for z in slabs], 'inf', '12 ft storeys below the measured deck'), helices=dim(HELIX, 'obs', '3DEP lidar: three round ramps, one turn falls 3.6 m, core wall to 24.4 m'),
                     towers=dim('24.3 / 24.0 / 26.9 m', 'obs', '3DEP lidar; FAA DOF 86 / 91 ft')),
                inferred=['12-ft storeys', 'precast spandrels (architectural precast by Willis [pub])', 'openings between the ramp turns'], unknown=['number of levels'], not_modelled=['ramps inside the body'])
    F = B.F; P = F.poly(full); cut = unary_union([Point(*F.L(*c)).buffer(HELIX['R'] - .02, quad_segs=9) for c, _ in HELICES]); body = LG.largest(orient_all(P.difference(cut).buffer(-.4, join_style=2).buffer(.4, join_style=2)))
    tw = [r for r in O['high'] if r['fill'] > 0.8]; TP = []
    for r in tw:
        R = np.array(r['rect']); e0, e1 = R[1] - R[0], R[2] - R[1]; long = e0 if np.hypot(*e0) > np.hypot(*e1) else e1; w = min(np.hypot(*e0), np.hypot(*e1)); ln = np.hypot(*long); d = long / ln; c = R.mean(0)
        TP.append((orient_all(F.poly(Polygon(R)) if ln > 15 else affinity.scale(F.poly(Polygon(R)), 1, 1).buffer(-w * .3).buffer(w * .3, quad_segs=4)), 26.9 if ln > 15 else 24.2))
    axis = float(LG.LB[k]['roof_cars']['car_row_axis_heading_deg']); style = lambda a, b: dict(kind='open', pier_dx=LG.PIER_DX['ltp1'], solid='precast')
    inner, bands = LG.parking_structure(B, body, top, deck, slabs, style, axis, tuple(mr['centre']), name='ltp1_body', feature='garage body: precast spandrels, open levels, deck + parapet', spec=['ltp1_footprint'], dims=B.dims)
    hx, h2, t1, cm = MB('ltp1_helices'), MB('ltp1_L2h'), MB('ltp1_towers'), MB('ltp1_L2')
    for c, th in HELICES: helix(hx, F, c, th, deck, 0); helix(cm, F, c, th, deck, 2)
    banded(cm, orient_all(body.simplify(0.8)), top, bands, 'precast', 'deck_far', deck)
    for q, zt in TP:
        for mb in (t1, cm):
            from landside_mesh import walls
            walls(mb, q, 0.0, zt, 'precast', (6.0, 3.0)); cap(mb, q, zt, 'coping', 6.0)
    B.shells += [LG.Part('ltp1_helices', hx, 'shell', 'obs', 'three helical ramps with their core walls', ['ltp1_footprint']), LG.Part('ltp1_towers', t1, 'shell', 'obs', 'stair / elevator towers (lidar)', ['ltp1_dof'])]
    rc = LG.LB[k]['roof_cars']
    B.decks.append(dict(poly=inner, z=deck, axis=axis, origin=tuple(mr['centre']), key=k, density=rc['cars_per_1000m2'], count_src='ltp1_roof_cars: %d detected, %.1f per 1,000 m2 [obs, low]' % (rc['cars_detected'], rc['cars_per_1000m2']),
                        axis_src='car long axis %.0f deg [obs NAIP]' % axis, exclude=[q.buffer(1.0) for q, _ in TP]))
    B.coarse.append(LG.Part('ltp1_L2', cm, 'coarse', 'obs', 'LTP 1 (coarse)', ['ltp1_footprint'])); B.footprint_w = full; B.top = 26.9
    B.anchors = dict(parapet_top=round(top, 3), deck=round(deck, 3), levels=[round(z, 3) for z in slabs], towers=[dict(top=z) for _, z in TP], helices=[list(c) for c, _ in HELICES])
    return B


def ltp2():
    import landside_geom as LG
    dim, k = LG.dim, 'ltp_garage_2'; O = LG.AT.OBS['ltp']['ltp2']; full = LG.clean(LG.sfom_union('Long-Term Parking Garage 2'), 0.05); mr = LG.LB[k]['footprint']['min_rect']
    deck = O['deck'][0]['plane']['h']; top = deck + LG.PARAPET_H; slabs = [deck - STOREY * i for i in (4, 3, 2, 1)]
    PV = [r for r in O['high'] if math.hypot(*r['plane']['grad']) > 0.1]; TW = [r for r in O['high'] if math.hypot(*r['plane']['grad']) <= 0.1]
    B = LG.Bldg(k, 'Long-Term Parking Garage 2 (Bldg 794)', mr['centre'][0], mr['centre'][1], 'obs', ['ltp2_identity', 'ltp2_levels', 'ltp2_floor_height', 'ltp2_roof_deck_h', 'ltp2_roof_pv', 'ltp2_facade', 'ltp2_footprint', 'ltp2_roof_cars', 'ltp2_structure'],
                dict(footprint=dim('SFO Museum outline', 'obs', 'BL-02 C'), deck=dim(round(deck, 2), 'obs', '3DEP lidar, residual 0.04 m (5 x 12 ft = 18.29 [pub])'), levels=dim([round(z, 2) for z in slabs], 'pub', '12 ft floor-to-floor [pub] below the measured deck'),
                     parapet_top=dim(round(top, 2), 'inf', 'deck + 1.07 m'), pv=dim(['%.0f x %.1f m, centre %.2f m, tilt %.0f deg' % (max(r['size']), min(r['size']), r['plane']['h'], math.degrees(math.atan(math.hypot(*r['plane']['grad'])))) for r in PV], 'obs', '3DEP lidar planes, residual 0.01 m; same rows in NAIP 2024'),
                     well=dim(O['well'][0]['size'], 'obs', '3DEP lidar: light well open to the ground'), link=dim('deck 14.8-13.7 m, covered walk 17.7-16.6 m', 'obs', '3DEP lidar')),
                inferred=['exposed frame: columns every 9.1 m, spandrels', 'canopy columns every 7.8 m along the row centre', 'bridge girder depth'], unknown=[], not_modelled=['louvred corner towers'])
    F = B.F; link = F.poly(Polygon(LINK)); well = F.poly(Polygon(O['well'][0]['rect'])); P = F.poly(full)
    body = LG.largest(orient_all(P.difference(link.buffer(.3, join_style=2)).buffer(-.4, join_style=2).buffer(.4, join_style=2))); P = orient_all(body.difference(well))
    axis = float(LG.LB[k]['roof_cars']['car_row_axis_heading_deg']); style = lambda a, b: dict(kind='open', pier_dx=LG.PIER_DX['ltp2'], solid='concrete_lt')
    bands = LG.level_bands(slabs, top, deck=deck, up=1.10)
    inner, _ = LG.parking_structure(B, P, top, deck, slabs, style, axis, tuple(mr['centre']), name='ltp2_body', bands=bands, feature='exposed concrete frame, deep spandrels, open bays, deck + parapet, light well', spec=['ltp2_facade', 'ltp2_footprint'], dims=B.dims)
    pv0, pv1, ex, cm = MB('ltp2_pv0'), MB('ltp2_pv1'), MB('ltp2_annex'), MB('ltp2_L2')
    banded(cm, orient_all(P.simplify(0.6)), top, bands, 'concrete_lt', 'deck_far', deck)
    for r in PV:
        pl = r['plane']; zf = lambda x, z: pl['h'] + pl['grad'][0] * (x - pl['c'][0]) + pl['grad'][1] * (z - pl['c'][1]); R = np.array(r['rect']); T = [(*F.L(*p), zf(*p)) for p in R]; e = [np.hypot(*(R[(i + 1) % 4] - R[i])) for i in range(4)]
        uv = [(0, 0), (e[0] / 4, 0), (e[0] / 4, e[1] / 4), (0, e[1] / 4)]
        for mb, full_ in ((pv0, True), (pv1, True), (cm, False)):
            mb.face_dir(T, 'pv', uv, UP); mb.face_dir([(x, y, z - .22) for x, y, z in T], 'steel', uv, DN)
            for i in range(4):
                a, b = T[i], T[(i + 1) % 4]; m = np.array([a[0] + b[0], a[1] + b[1]]) / 2 - np.array([t[:2] for t in T]).mean(0); vwall(mb, a[:2], b[:2], a[2] - .22, a[2], b[2] - .22, b[2], 'steel', m)
        lo = 0 if e[0] > e[1] else 1; m0, m1 = (R[(lo + 3) % 4] + R[lo]) / 2, (R[(lo + 1) % 4] + R[(lo + 2) % 4]) / 2; L = np.hypot(*(m1 - m0)); n = max(2, int(round(L / 7.8)))
        for i in range(n):
            w = m0 + (m1 - m0) * (i + .5) / n; X, Y = F.L(*w)
            for mb, s in ((pv0, 8), (pv1, 4)): tube(mb, [(X, Y, deck), (X, Y, zf(*w) - .2)], 0.18, s, 'steel')
    from landside_mesh import walls
    for r in TW:                                                    # elevator lobby tower on the east face
        q = F.poly(Polygon(r['rect'])); z = r['plane']['h']
        for mb in (ex, cm):
            walls(mb, q, 0.0, z, 'concrete_lt', (4.0, 4.0)); cap(mb, q, z, 'roof_membrane', 6.0)
        d = np.array(q.exterior.coords[:]); i = max(range(4), key=lambda j: (np.hypot(*(d[j + 1] - d[j])), (d[j] + d[j + 1])[0])); a, b = d[i], d[i + 1]; L = np.hypot(*(b - a)); t = (b - a) / L; nn = np.array([t[1], -t[0]])
        for mb in (ex, cm): vwall(mb, tuple(a + t * 3 + nn * .06), tuple(b - t * 3 + nn * .06), 4.0, z - 1.5, 4.0, z - 1.5, 'station_glass', nn, (3.0, 3.0))
    # bridge to Garage 1: road deck falling east with a covered walk on its south side
    A = [np.array(F.L(*p)) for p in LINK]; s0, s1, n1, n0 = A        # south-west, south-east, north-east, north-west corners
    f = 5.0 / 11.8; u = (s1 - s0) / np.hypot(*(s1 - s0)); up = lambda p, q, t: p + (q - p) * t; S = (s0 - n0) / np.hypot(*(s0 - n0))
    zd = (14.85, 13.65)
    for mb in (ex, cm):
        w0, w1 = up(s0, n0, f), up(s1, n1, f); E = 0.6
        q = [(*(s0 - u * E), zd[0]), (*(s1 + u * E), zd[1]), (*(n1 + u * E), zd[1]), (*(n0 - u * E), zd[0])]; mb.face_dir(q, 'guideway', [(0, 0), (8, 0), (8, 3), (0, 3)], UP); mb.face_dir([(x, y, z - 1.4) for x, y, z in q], 'soffit', [(0, 0), (8, 0), (8, 3), (0, 3)], DN)
        vwall(mb, tuple(n0 - u * E), tuple(n1 + u * E), zd[0] - 1.4, zd[0] + 1.05, zd[1] - 1.4, zd[1] + 1.05, 'concrete_lt', -S, (4, 4)); vwall(mb, tuple(n0 + S * .25 - u * E), tuple(n1 + S * .25 + u * E), zd[0], zd[0] + 1.05, zd[1], zd[1] + 1.05, 'concrete_lt', S, (4, 4))
        mb.face_dir([(*(n0 - u * E), zd[0] + 1.05), (*(n1 + u * E), zd[1] + 1.05), (*(n1 + S * .25 + u * E), zd[1] + 1.05), (*(n0 + S * .25 - u * E), zd[0] + 1.05)], 'coping', [(0, 0), (8, 0), (8, .1), (0, .1)], UP)
        for a, b, d in ((s0, s1, S), (w0, w1, -S)):                  # covered walk: girder, dark glazed side, roof slab
            a, b = a - u * E, b + u * E
            vwall(mb, tuple(a), tuple(b), zd[0] - (1.4 if d is S else 0), zd[0] + 1.0, zd[1] - (1.4 if d is S else 0), zd[1] + 1.0, 'concrete_lt', d, (4, 4)); vwall(mb, tuple(a), tuple(b), zd[0] + 1.0, zd[0] + 2.5, zd[1] + 1.0, zd[1] + 2.5, 'station_glass', d, (3, 3)); vwall(mb, tuple(a), tuple(b), zd[0] + 2.5, zd[0] + 2.9, zd[1] + 2.5, zd[1] + 2.9, 'coping', d, (3, 3))
        mb.face_dir([(*(s0 - u * E), zd[0] + 2.9), (*(s1 + u * E), zd[1] + 2.9), (*(w1 + u * E), zd[1] + 2.9), (*(w0 - u * E), zd[0] + 2.9)], 'coping', [(0, 0), (8, 0), (8, 1), (0, 1)], UP)
    B.shells.append(LG.Part('ltp2_annex', ex, 'shell', 'obs', 'elevator tower and the bridge to Garage 1 (lidar)', ['ltp2_footprint']))
    B.details[0].append(LG.Part('ltp2_pv', pv0, 'detail', 'obs', 'PV canopies on the roof: rows, height and tilt from the lidar / NAIP', ['ltp2_roof_pv'])); B.details[1].append(LG.Part('ltp2_pv', pv1, 'detail', 'obs', 'PV canopies (LOD1)', ['ltp2_roof_pv']))
    rc = LG.LB[k]['roof_cars']
    B.decks.append(dict(poly=inner, z=deck, axis=axis, origin=tuple(mr['centre']), key=k, density=rc['cars_per_1000m2'], count_src='ltp2_roof_cars: %d detected, %.1f per 1,000 m2 [obs, low; PV hides cars]' % (rc['cars_detected'], rc['cars_per_1000m2']), axis_src='car long axis %.0f deg [obs NAIP]' % axis,
                        exclude=[F.poly(Polygon(r['rect'])).buffer(.6) for r in TW]))
    B.coarse.append(LG.Part('ltp2_L2', cm, 'coarse', 'obs', 'LTP 2 (coarse) + PV', ['ltp2_footprint'])); B.footprint_w = full; B.top = max(r['plane']['h'] for r in TW) if TW else deck + 5
    B.anchors = dict(deck=round(deck, 3), parapet_top=round(top, 3), levels=[round(z, 3) for z in slabs], pv=[dict(rect=r['rect'], plane=r['plane']) for r in PV], pv_rows=len(PV), link=LINK, well=O['well'][0]['rect'])
    return B
