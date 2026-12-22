"""Rental Car Center and Consolidated Administration Campus of the 3-D landside asset: levels, terraces, ramps and wings from USGS 3DEP
lidar (CA_CaliforniaGaps_3_B23, read on 1-m transects, heights above the local grade) [obs]; outlines: SFO Museum; the bay widths,
window bands and columns are inferred [inf] unless noted."""
import math

import numpy as np
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union

from landside_mesh import MB, boxm, cap, orient_all, polys, rings_of, tube, walls
from landside_ltp import banded
from landside_united import DN, UP, vwall

# ------------------------------------------------------------------------------------------------ Rental Car Center
RCC = dict(slabs=(3.1, 6.1, 9.15), deck=12.4, wing=16.1, wing_w=12.0, box=17.8, t1=17.0, t2=35.0)      # [obs lidar]
N0, NV = np.array([-2200.0, -1159.5]), np.array([-0.393, 0.9195])                                   # north face and its inward normal
R0, RU, RV = np.array([-2165.0, -945.0]), np.array([0.45668, -0.88963]), np.array([0.88963, 0.45668])   # east ramp: axis (down = +a), across
# ramp surface along the axis [obs]: the south arm dives under the deck, the main ramp runs from the roof deck to the ground in the north
ARM = [(1.0, 11.8), (6.0, 11.2), (12.0, 10.6), (22.5, 9.4)]
RAMP = [(22.5, 12.35), (30, 12.15), (38, 11.9), (42, 11.4), (54, 10.0), (60, 9.4), (72, 8.85), (78, 8.2), (96, 6.35), (102, 6.0), (108, 5.75), (120, 4.65), (132, 3.45), (138, 3.2), (174, 3.15),
        (180, 2.8), (186, 2.0), (200, 0.05)]
RAMP_B = (-13.0, 1.6)
BRIDGES = [((-9.0, 1.0), 12.3), ((22.5, 39.0), 12.3), ((58.0, 75.5), 9.1), ((94.5, 111.0), 6.0), ((132.5, 147.5), 3.05)]
BODY_E = ((0.0, -16.5), (144.0, -26.0))                                                               # east face of the decks: (a, b) of two points


def _r(a, b): return tuple(R0 + RU * a + RV * b)


def _strip(mb, F, prof, b0, b1, wall, top, h=1.0, thk=1.0, ends=(True, True), sides=(True, True)):
    """sloped road strip: surface, soffit, solid parapets on both sides, end caps; never below the ground."""
    L = lambda a, b: np.array(F.L(*_r(a, b)))
    for (a0, z0), (a1, z1) in zip(prof[:-1], prof[1:]):
        q = [L(a0, b0), L(a0, b1), L(a1, b1), L(a1, b0)]; zz = (z0, z0, z1, z1); lo = [max(0.0, z - thk) for z in zz]; n = L(0, 1) - L(0, 0)
        mb.face_dir([(*p, z) for p, z in zip(q, zz)], top, [(b0 / 6, a0 / 6), (b1 / 6, a0 / 6), (b1 / 6, a1 / 6), (b0 / 6, a1 / 6)], UP)
        if min(lo) > .01: mb.face_dir([(*p, z) for p, z in zip(q, lo)], 'soffit', [(0, 0), (1, 0), (1, 1), (0, 1)], DN)
        for i, j, s, on in ((1, 2, 1, sides[1]), (0, 3, -1, sides[0])):
            if not on: continue
            vwall(mb, tuple(q[i]), tuple(q[j]), lo[i], zz[i] + h, lo[j], zz[j] + h, wall, n * s, (4, 4), a0)
            p2, q2 = q[i] - n * s * .25, q[j] - n * s * .25
            vwall(mb, tuple(p2), tuple(q2), zz[i], zz[i] + h, zz[j], zz[j] + h, wall, -n * s, (4, 4), a0); mb.face_dir([(*q[i], zz[i] + h), (*q[j], zz[j] + h), (*q2, zz[j] + h), (*p2, zz[i] + h)], 'coping', [(0, 0), (1, 0), (1, .1), (0, .1)], UP)
    for k, on in ((0, ends[0]), (-1, ends[1])):
        a, z = prof[k]
        if on and z > .3: vwall(mb, tuple(L(a, b0)), tuple(L(a, b1)), max(0, z - thk), z, max(0, z - thk), z, wall, (L(1, 0) - L(0, 0)) * (-1 if k == 0 else 1), (4, 4))


def rcc():
    import landside_geom as LG
    dim, DL, AT, FT = LG.dim, LG.DL, LG.AT, LG.FT
    k = 'rental_car_center'; full = LG.clean(LG.sfom_union('Rental Car Center'), 0.05); mr = LG.LB[k]['footprint']['min_rect']
    deck, par = RCC['deck'], LG.PARAPET_H; top = 54 * FT; hp = AT.RCC_PLATFORM; zw0, zw1, zb1, lean = hp - 0.4, hp + 2.6, hp + 4.4, 1.2
    B = LG.Bldg(k, 'Rental Car Center (Bldg 780)', mr['centre'][0], mr['centre'][1], 'obs',
                ['rcc_identity', 'rcc_levels', 'rcc_height', 'rcc_dof', 'rcc_facade', 'rcc_footprint', 'rcc_roof_cars', 'rcc_height_check'],
                dict(footprint=dim('SFO Museum outline + ramp foot', 'obs', 'BL-02 E; 3DEP lidar'), deck=dim(deck, 'obs', '3DEP lidar: roof deck, flat to 0.1 m'), levels=dim(list(RCC['slabs']), 'obs', 'north terraces 6.1 / 9.15 m and ramp bridges 3.05 / 6.0 / 9.1 m, 3DEP lidar'),
                     wing_top=dim(round(top, 3), 'pub', 'DOF 54 ft x3 = west wing (lidar roof 16.1)'), west_wall=dim(dict(ribbon=[round(zw0, 2), round(zw1, 2)], band_top=round(zb1, 2), louvre_lean=lean), 'inf', 'photo l5 order; heights inf'),
                     ramps=dim('12.35 -> 0 m over 178 m', 'obs', '3DEP lidar')),
                inferred=['west-wall band heights', 'canted louvre screen lean 1.2 m', 'open parking facades', 'ramp columns', 'rental lanes 3.0 m / cars every 5.6 m'], unknown=['what "66 ft" measures', 'facades other than the west wall'],
                conflicts=['54 ft [DOF] is the west wing, not the parking deck (12.4 m [obs])'], not_modelled=['QTA building 782 (own outline)'])
    F = B.F; P = F.poly(full); big = 600.0
    ring_w = [tuple(q) for q in np.array(full.exterior.coords)[:-1]]
    iN = int(np.argmin([math.dist(q, DL.RCC_N) for q in ring_w])); iS = int(np.argmin([math.dist(q, DL.RCC_S) for q in ring_w])); n = len(ring_w)
    s1 = [ring_w[(iN + i) % n] for i in range(((iS - iN) % n) + 1)]; s2 = [ring_w[(iS + i) % n] for i in range(((iN - iS) % n) + 1)]
    west_w = LineString(s1 if min(q[0] for q in s1) < min(q[0] for q in s2) else s2); west = LineString([F.L(*q) for q in west_w.coords])
    NT = np.array([NV[1], -NV[0]]); half = lambda s0, s1_: Polygon([tuple(N0 + NT * t + NV * s) for t, s in ((-big, s0), (big, s0), (big, s1_), (-big, s1_))])
    e0, e1 = np.array(_r(*BODY_E[0])), np.array(_r(*BODY_E[1])); d = (e1 - e0) / np.hypot(*(e1 - e0)); w = np.array([-abs(d[1]), -d[0]]) if d[1] < 0 else np.array([-d[1], d[0]])
    west_of = Polygon([tuple(e0 - d * 60), tuple(e1 + d * 6.0), tuple(e1 + d * 6.0 + w * big), tuple(e0 - d * 60 + w * big)]); south = Polygon([_r(-60, -30), _r(1, -30), _r(1, 60), _r(-60, 60)])      # the south-east corner lies on the roof deck level [obs]
    wing_w = LG.largest(full.intersection(west_w.buffer(RCC['wing_w'], join_style=2, cap_style=2)).intersection(half(RCC['t2'], big)).buffer(-.3, join_style=2).buffer(.3, join_style=2))
    main_w = LG.largest(full.intersection(half(RCC['t2'], big)).intersection(unary_union([west_of, south])).difference(wing_w).buffer(-.3, join_style=2).buffer(.3, join_style=2))
    main_w = LG.largest(main_w.difference(Polygon([_r(1, -13), _r(1, 30), _r(60, 30), _r(60, -13)])).buffer(0))
    t1_w, t2_w = (LG.largest(full.intersection(half(a, b)).buffer(-.3, join_style=2).buffer(.3, join_style=2)) for a, b in ((-20.0, RCC['t1']), (RCC['t1'], RCC['t2'])))
    axis = float(LG.LB[k]['roof_cars']['car_row_axis_heading_deg']); org = tuple(mr['centre']); rc = LG.LB[k]['roof_cars']
    lev = list(RCC['slabs']); parts = [('rcc_body', main_w, deck, lev, {'t2': 9.15}), ('rcc_terrace2', t2_w, 9.15, lev[:2], {'t1': 6.1}), ('rcc_terrace1', t1_w, 6.1, lev[:1], {})]
    lo_of = {'rcc_body': (t2_w, 9.15), 'rcc_terrace2': (t1_w, 6.1), 'rcc_terrace1': (None, 0)}; hi_of = {'rcc_body': [wing_w], 'rcc_terrace2': [main_w, wing_w], 'rcc_terrace1': [t2_w]}
    cm, wg, lv, rp, cols = MB('rcc_L2'), MB('rcc_wing'), MB('rcc_louvres'), MB('rcc_ramps'), MB('rcc_ramp_piers')
    for nm, pw, dz, sl, _ in parts:
        Q = F.poly(pw); lo, lz = lo_of[nm]; his = hi_of[nm]

        def style(a, b, lo=lo, lz=lz, his=his):
            m = Point(*F.W((a[0] + b[0]) / 2, (a[1] + b[1]) / 2))
            if any(h.distance(m) < 0.45 for h in his): return dict(kind='none')
            if lo is not None and lo.distance(m) < 0.45: return dict(kind='open', pier_dx=LG.PIER_DX['rcc'], solid='concrete', z0=lz)
            return dict(kind='open', pier_dx=LG.PIER_DX['rcc'], solid='concrete')
        inner, bands = LG.parking_structure(B, Q, dz + par, dz, sl, style, axis, org, name=nm, lanes=True, feature='parking levels: concrete spandrels, open levels, deck + parapet (rental lanes)', spec=['rcc_footprint'], dims=B.dims if nm == 'rcc_body' else None)
        B.decks.append(dict(poly=inner, z=dz, axis=axis, origin=org, key=k, density=rc['cars_per_1000m2'], lanes=True, axis_src='nose-to-tail lanes at %.0f deg [obs NAIP]' % axis,
                            count_src='rcc_roof_cars: %d detected, %.1f per 1,000 m2 (densest roof) [obs, low]' % (rc['cars_detected'], rc['cars_per_1000m2']), exclude=[]))
        banded(cm, orient_all(Q.simplify(0.4)), dz + par, bands, 'concrete', 'deck_far', dz)
    wing_w = LG.largest(orient_all(wing_w.simplify(1.5))); W = F.poly(wing_w); lft = lambda p, q, m: west.distance(Point(*p)) < 0.4 and west.distance(Point(*q)) < 0.4
    for a, b, s0 in LG.ring_edges(W):                                         # west wing: station wall towards the guideway, plain wall above the deck
        n, L = LG.edge_normal(a, b); m = np.array([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]); wm = Point(*F.W(*(m + n * .5)))
        if not lft(a, b, m):
            z0 = deck if main_w.contains(wm) else 9.15 if t2_w.contains(wm) else 0.0
            for mb in (wg, cm): mb.quad_wall(a, b, z0, top, z0, top, 'concrete', s0, (4.0, 4.0))
            continue
        for mb in (wg, cm):
            for z0, z1, mt in ((0.0, zw0, 'concrete_board'), (zw0, zw1, 'ribbon'), (zw1, zb1, 'concrete_board')): mb.quad_wall(a, b, z0, z1, z0, z1, mt, s0, LG.TILES[mt], v0=z0 if mt == 'ribbon' else 0.0)
            A2, B2 = np.array(a) + n * lean, np.array(b) + n * lean
            mb.face([(a[0], a[1], zb1), (b[0], b[1], zb1), (B2[0], B2[1], top), (A2[0], A2[1], top)], 'louvre', [(s0 / 3, 0), ((s0 + L) / 3, 0), ((s0 + L) / 3, top - zb1), (s0 / 3, top - zb1)])
            mb.face([(A2[0], A2[1], top), (B2[0], B2[1], top), (b[0], b[1], top), (a[0], a[1], top)], 'coping', [(0, 0), (1, 0), (1, 0.1), (0, 0.1)])
        for z in np.arange(zb1 + 0.15, top - 0.05, 0.20):                      # blades every 0.2 m, 0.12 m deep [obs photo l5]
            off = n * (lean * (z - zb1) / (top - zb1) + 0.02); p0, p1 = np.array(a) + off, np.array(b) + off; q0, q1 = p0 + n * 0.12, p1 + n * 0.12
            lv.face_dir([(*p0, z), (*p1, z), (*q1, z - 0.05), (*q0, z - 0.05)], 'louvre_blade', [(0, 0), (L / 3, 0), (L / 3, 0.1), (0, 0.1)], (n[0] * 0.05, n[1] * 0.05, 0.12))
        for s in np.arange(4.5, L - 1.0, 9.0):
            d_ = (np.array(b) - np.array(a)) / L; boxm(lv, np.array(a) + d_ * s + n * 0.15, d_, 0.6, 0.3, (zw0, zw1), 'concrete_board', LG.TILES['concrete_board'], top=False)
    bx = [box(-2280.0, -1136.2, -2272.0, -1129.0), box(-2273.0, -1111.5, -2267.4, -1100.5), box(-2266.4, -1043.8, -2262.2, -1039.0)]   # raised boxes on the wing [obs]
    bx = [orient_all(F.poly(b).intersection(W.buffer(-.4))) for b in bx]
    for mb in (wg, cm):
        ring, inn = LG.ring_band(W, 0.3); cap(mb, ring, top, 'coping', 1.0)
        for q in polys(inn):
            for r in rings_of(q):
                for i in range(len(r)): mb.quad_wall(r[(i + 1) % len(r)], r[i], RCC['wing'], top, RCC['wing'], top, 'coping', 0, (3, 3))
            cap(mb, q, RCC['wing'], 'roof_membrane', 8.0)
        for q in bx:
            if not q.is_empty: walls(mb, q, RCC['wing'], RCC['box'], 'concrete', (4.0, 4.0)); cap(mb, q, RCC['box'], 'roof_membrane', 4.0)
    face_b = lambda a: BODY_E[0][1] + (BODY_E[1][1] - BODY_E[0][1]) * (a - BODY_E[0][0]) / (BODY_E[1][0] - BODY_E[0][0])
    for mb in (rp, cm):
        _strip(mb, F, ARM, *RAMP_B, 'concrete', 'deck_far', ends=(False, True)); _strip(mb, F, RAMP, *RAMP_B, 'concrete', 'deck_far')
        for (a0, a1), z in BRIDGES[1:]:
            q = [np.array(F.L(*_r(a, b))) for a, b in ((a0, face_b(a0) - .2), (a1, face_b(a1) - .2), (a1, RAMP_B[0] + .1), (a0, RAMP_B[0] + .1))]; ar = lambda a: float(np.interp(a, *zip(*RAMP))); zz = (z, z, ar(a1), ar(a0))
            mb.face_dir([(*p, zt) for p, zt in zip(q, zz)], 'deck_far', [(0, 0), (3, 0), (3, 2), (0, 2)], UP); mb.face_dir([(*p, zt - 1.0) for p, zt in zip(q, zz)], 'soffit', [(0, 0), (3, 0), (3, 2), (0, 2)], DN)
            for i, j, s in ((0, 3, -1), (1, 2, 1)): 
                nn = (np.array(F.L(*_r(1, 0))) - np.array(F.L(*_r(0, 0)))) * s; vwall(mb, tuple(q[i]), tuple(q[j]), max(0, zz[i] - 1.0), zz[i] + 1.0, max(0, zz[j] - 1.0), zz[j] + 1.0, 'concrete', nn, (4, 4)); vwall(mb, tuple(q[i] - nn * .25), tuple(q[j] - nn * .25), zz[i], zz[i] + 1.0, zz[j], zz[j] + 1.0, 'concrete', -nn, (4, 4))
    n_col = 0
    for a in np.arange(27.0, 176.0, 12.0):                                     # two columns per bent under the ramp [inf]
        z = float(np.interp(a, *zip(*RAMP))) - 1.0
        for b in (-9.5, -2.0):
            X, Y = F.L(*_r(a, b)); tube(cols, [(X, Y, 0.0), (X, Y, z)], 0.45, 8, 'concrete'); tube(cm, [(X, Y, 0.0), (X, Y, z)], 0.45, 4, 'concrete'); n_col += 1
    for a in (4.0, 14.0):
        for b in (-9.5, -2.0):
            X, Y = F.L(*_r(a, b)); z = float(np.interp(a, *zip(*ARM))) - 1.0
            for mb, s in ((cols, 8), (cm, 4)): tube(mb, [(X, Y, 0.0), (X, Y, z)], 0.45, s, 'concrete')
    B.shells += [LG.Part('rcc_wing', wg, 'shell', 'obs', 'west wing over the station (lidar roof 16.1 m, DOF 54 ft)', ['rcc_facade']), LG.Part('rcc_ramps', rp, 'shell', 'obs', 'east ramp with its bridges to the levels (lidar)', ['rcc_footprint'])]
    B.details[0].append(LG.Part('rcc_louvres', lv, 'detail', 'obs', 'louvre blades and pilasters of the west wall (photo l5; module inf)', ['rcc_facade']))
    for i in (0, 1): B.details[i].append(LG.Part('rcc_ramp_piers', cols, 'detail', 'inf', 'ramp columns (positions inf)', ['rcc_footprint']))
    B.coarse.append(LG.Part('rcc_L2', cm, 'coarse', 'obs', 'RCC (coarse)', ['rcc_footprint']))
    foot = Polygon([_r(140, RAMP_B[0]), _r(140, RAMP_B[1]), _r(200, RAMP_B[1]), _r(200, RAMP_B[0])]); B.footprint_w = LG.largest(unary_union([full, foot]).buffer(.05).buffer(-.05)); B.top = RCC['box']
    B.anchors = dict(deck=deck, terraces=[6.1, 9.15], wing_top=round(top, 3), wing_roof=RCC['wing'], platform=hp, ribbon=[zw0, zw1], band_top=zb1, ramp=[[*_r(a, -6.0), z] for a, z in RAMP], west_chord=[list(DL.RCC_N), list(DL.RCC_S)])
    return B


# ------------------------------------------------------------------------------------------------ Consolidated Administration Campus
CAC = dict(roof=21.5, par=22.1, low=7.1, low_par=7.6, plant=25.4)                                       # [obs lidar]
CAC_LOW = [(-2004.6, -496.0), (-1996.8, -462.3), (-2044.4, -448.7), (-2043.6, -441.6), (-2047.3, -437.7), (-2050.4, -440.3), (-2070.0, -411.0), (-2040.0, -395.0), (-1900.0, -440.0), (-1930.0, -540.0)]
CAC_PLANT = [([(-2032.5, -476.2), (-2008.5, -486.6), (-2004.4, -478.0), (-2014.0, -469.6), (-2029.4, -463.4)], 24.2), ([(-2028.4, -472.6), (-2015.6, -476.2), (-2014.6, -469.4), (-2026.6, -465.4)], 25.4),
             ([(-2052.4, -455.6), (-2047.4, -451.8), (-2052.0, -446.4), (-2057.0, -450.2)], 22.9)]


def cac():
    import landside_geom as LG
    dim = LG.dim; k = 'cac'; full = LG.clean(LG.sfom_union('Consolidated Administration Campus'), 0.05); mr = LG.LB[k]['footprint']['min_rect']; C = CAC
    B = LG.Bldg(k, 'Consolidated Administration Campus', mr['centre'][0], mr['centre'][1], 'obs', ['cac_identity', 'cac_stories', 'cac_floor_height', 'cac_height', 'cac_form', 'cac_footprint'],
                dict(footprint=dim('SFO Museum outline', 'obs', 'BL-02 F'), roof=dim(C['roof'], 'obs', '3DEP lidar: bent four-storey bar'), low=dim(C['low'], 'obs', '3DEP lidar: east wing and south podium'), plant=dim(C['plant'], 'obs', '3DEP lidar'), floors=dim(4, 'pub', 'four storeys')),
                inferred=['window band 1.8 m per floor (reduced window-to-wall ratio [pub])', 'louvre fins every 1.5 m, 0.6 m deep (S / W faces)', 'light panel cladding (colour inf)'], unknown=['cladding material / colour', 'window layout'],
                not_modelled=['pedestrian bridge to the north (in NAIP 2024, not in the 2023 lidar)'])
    F = B.F; low_w = LG.largest(full.intersection(Polygon(CAC_LOW)).buffer(-.2, join_style=2).buffer(.2, join_style=2)); bar_w = LG.largest(full.difference(low_w.buffer(.02)).buffer(-.2, join_style=2).buffer(.2, join_style=2))
    sh, det, d1, cm = MB('cac_body'), MB('cac_louvres'), MB('cac_louvres1'), MB('cac_L2')
    for pw, zr, zp, nf, other, oz in ((bar_w, C['roof'], C['par'], 4, low_w, C['low']), (low_w, C['low'], C['low_par'], 1, bar_w, None)):
        P = F.poly(pw); fh = (zr - .5) / nf
        for a, b, s0 in LG.ring_edges(P):
            n, L = LG.edge_normal(a, b); m = np.array([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]); hid = other.distance(Point(*F.W(*m))) < .3 and L > .6
            if hid and oz is None: continue
            z = oz if hid else 0.0
            for i in range(nf):
                w0, w1 = fh * i + (1.1 if nf > 1 else 1.4), fh * i + (3.2 if nf > 1 else 4.6)
                if w0 < z: continue
                for mb in (sh, cm):
                    mb.quad_wall(a, b, z, w0, z, w0, 'cac_panel', s0, (3.0, 3.0)); mb.quad_wall(a, b, w0, w1, w0, w1, 'glass_cac', s0, (3.0, 3.0))
                z = w1
            for mb in (sh, cm): mb.quad_wall(a, b, z, zp, z, zp, 'cac_panel', s0, (3.0, 3.0))
            if 155 <= math.degrees(math.atan2(n[0], n[1])) % 360 <= 295 and L > 3.0 and nf > 1:   # south / west faces: louvre fins [pub]
                d = (np.array(b) - np.array(a)) / L; f0 = (oz if hid else 3.0) + .6
                for mb, st, w in ((det, 1.5, .08), (d1, 4.5, .15)):
                    for s in np.arange(st / 2, L - .5, st): boxm(mb, np.array(a) + d * s + n * 0.32, n, 0.6, w, (f0, zr), 'louvre_blade', (1, 1))
        ring, inn = LG.ring_band(P, 0.3)
        for mb in (sh, cm):
            cap(mb, ring, zp, 'coping', 1.0)
            for q in polys(inn):
                for r in rings_of(q):
                    for i in range(len(r)): mb.quad_wall(r[(i + 1) % len(r)], r[i], zr, zp, zr, zp, 'coping', 0, (3, 3))
                cap(mb, q, zr, 'roof_membrane', 8.0)
    for ring_, zt in CAC_PLANT:
        q = F.poly(Polygon(ring_))
        for mb in (sh, cm): walls(mb, q, C['roof'], zt, 'plant', (3, 3)); cap(mb, q, zt, 'roof_membrane', 4.0)
    B.shells.append(LG.Part('cac_body', sh, 'shell', 'obs', 'four-storey bent bar with window bands, low east wing / podium, roof plant', ['cac_form', 'cac_footprint'], B.dims))
    B.details[0].append(LG.Part('cac_louvres', det, 'detail', 'pub', 'exterior louvres S / W (module inf)', ['cac_form'])); B.details[1].append(LG.Part('cac_louvres', d1, 'detail', 'pub', 'exterior louvres (LOD1, every 3rd fin)', ['cac_form']))
    B.coarse.append(LG.Part('cac_L2', cm, 'coarse', 'obs', 'CAC (coarse)', ['cac_footprint'])); B.footprint_w = full; B.top = C['plant']
    B.anchors = dict(roof=C['roof'], parapet_top=C['par'], low=C['low'], bar=[list(p) for p in bar_w.exterior.coords], low_ring=[list(p) for p in low_w.exterior.coords])
    return B
