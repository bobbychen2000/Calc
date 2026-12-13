"""The house: roofs solved from the aerial survey (survey/roof_3d.json, model/roof_solve.py), walls and facades under them.

Blocks (survey/roof.json): two-storey core with a flat deck on top, the balcony gable BG (E), west wing WW with its
west gable WG, front gable FG (SW, over the entry), south wing BC; one-storey garage wing (NW) and north wing, the
patio wing PB (SE), the wraparound porch (W / SW / S / E) and the north porch NCP.
Plan: U = the upper storey's wall outline (its eave outline set in by the overhang, the balcony cut out), G = the
ground storey's closed outline (U + the one-storey blocks + PB's room, minus the roofed open floors: the BG patio,
the dining recess under NC, the set-back wall under the core's diagonal NE face).  Ground walls rise to the upper
floor (Z2) or the one-storey roof above them, upper walls from Z2 to the two-storey roofs.  OPENINGS are given as plan
points on those walls (read through the registered / fitted cameras); the wall they lie on cuts and mounts them.
Front (street side, faces SW): the diagonal porch leg is the entry gable; columns from p01 through its fitted camera
(survey/pairs_world.json -> cams_world.json), mirrored about the entry's axis.  Rear: measured on p28 / p21.
Outward normals: massing_kit.wall() faces to the RIGHT of a -> b, so rings are walked counter-clockwise.
"""
import json
import os

import numpy as np
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union

from model.kit import Geo, Part
from model.massing_kit import RoofPlane, roof_planes, roof_underside, wall, wall_top
from model import plan

HERE = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ROOF = json.load(open(os.path.join(HERE, 'survey', 'roof_3d.json')))

OVERHANG = {1: 0.50, 2: 0.60}            # eave line -> wall face, plan metres
UNDER = 0.85                             # a roof hidden under an upper eave runs on this far uphill (into the wall)
Z_GROW_MAX = 5.9                         # a one-storey roof grown on under the upper eaves stops below them
Z_BASE = -2.5                            # walls start below every ground level; the terrain covers them
Z2 = 3.45                                # upper floor level: the upper walls start here, the ground walls stop under it
SLAB_T = 0.25
FLOOR = plan.FLOOR                       # main floor above the pool deck
# wraparound porch floor: round 3 measured it 0.14 m under plan.FRONT_PORCH_FLOOR (0.42) through the level p01 camera --
# the four step nosings (v 1222 / 1237 / 1252 / 1265, walk 1280) fit a floor at 0.21-0.25 over the walk at -0.25..-0.31,
# the front run's bottom rail ends at z 0.31 (a 4 cm gap above the floor), and hero's 4 risers read ~0.14 m each:
# 0.28 (4 risers of ~0.14 over the walk at -0.27); the front door's sill 0.35 (p01 ray on the door wall)
PORCH_FLOOR = 0.28
# covered rear patios (BG, the NC recess, PB), round 3 rear: two ~0.14 m risers above the deck everywhere, as on the
# front porch -- p20: PB's east steps ~0.30 in all; frame 137200 + p21: the recess floor at the BG / recess corner 0.24,
# the BG north post's base 0.31-0.34; yard's dining set ~0.25.  plan.REAR_PATIO_FLOOR (0.15) is the old value
PATIO_FLOOR = 0.28
WALL = 'siding_shingle'
TRIM = 'trim_cream'
FRAME = 'frame_bronze'
MATERIALS = {
    'trim_cream': dict(color=(0.84, 0.80, 0.70), roughness=0.6),            # cream casings, fascia, columns, railings
    'frame_bronze': dict(color=(0.030, 0.026, 0.022), roughness=0.5, metallic=0.3),
    'door_espresso': dict(color=(0.035, 0.022, 0.016), roughness=0.5),
    'vent_louvre': dict(color=(0.22, 0.20, 0.19), roughness=0.8),          # dark brown louvres (hero FG vent ~55/53/56)
    'trim_taupe': dict(color=(0.50, 0.44, 0.33), roughness=0.6),            # porch column capitals (p01: ~0.6 x the shaft)
    # round 3b (lead's request for the looks): the same cedar shingle on the walls UNDER THE FRONT PORCH ROOF only, named
    # apart so the looks can tint it (hero: warm taupe 83 77 67 in the porch's bounce light; the stain is the same)
    'siding_shingle_taupe': dict(color=(0.20, 0.18, 0.15), roughness=0.85),
    # the front porch floor slab and the entry treads: dark thermal-finish bluestone (hero / p01; the rear keeps 'bluestone')
    'bluestone_thermal': dict(color=(0.17, 0.18, 0.20), roughness=0.75),
}
WALL_PORCH = 'siding_shingle_taupe'
TREAD = 'bluestone_thermal'
TAUPE = 'trim_taupe'
# ---- measured plan (p28 / p21 rays onto the floors, metres) ----------------------------------------------------------
BG_X_WALL = -11.0                        # BG upper wall (balcony doors): flush with the NC east wall
# round 3 rear: the BG posts triangulated on frame 137200 + p21 (north post base (-8.67, 0.42), 2.5 / 3.1 px) and checked
# in frame 133400 (looking south: x -9.15 projects 36 px right of the photo's shaft, -8.67 on it); their y from p21
# (-4.37 / 0.49): the gable's eave corners after the roof shift are at y -4.87 / 1.13, x -7.8 (a 0.9 m overhang)
BG_X_POST = -8.67
BG_Y = (-4.37, 0.49)
BG_X_GROUND = -12.4                      # ground-floor wall under BG (the BG patio is ~3.7 m deep)
BG_X_EDGE = BG_X_POST + 0.40             # the BG patio's east edge: two risers down to the deck (frame 137200)
# the NC dining recess: a deep loggia under the NC upper storey, open to the east and to the north porch.  Its back
# wall with the 4-panel doors stands behind the p23 camera (fitted at x -15.30: its rays put the deep beam 3.4 m east
# and the corner column at (-11.6, 6.7), both as measured from the other photos) and behind yard's 12-seat set (east
# chair backs at x -11.95, the set 2.3 m wide); p21's door group ends at y 4.6 on that wall.  The name REAR_X_GROUND
# is kept for the recess's back wall (yard reads it as the recess slab's x0)
REAR_X_GROUND = -15.6
NC_Y_S = 1.29                            # the recess's south side: its corner on frame 137200 + p21 at (-11.95, 1.29)
# round 6 (judge r1): the NE corner column triangulated on p21 / p28 / frames 153500 / 156500 at (-11.505, 6.721) (its
# shaft's centre within 2-3 px in p21 and 153500 now); shaft 0.39 square (p21 28 px at 22.7 m -> 0.38, 153500 17 px at
# 21.3 m -> 0.41, p23's 183 px -> 0.41; it was 0.48)
NC_COL = (-11.505, 6.721)
NC_COL_S = 0.39
# the header over the recess's open east side and the north porch beam: ONE deep header on the column line (p23: its
# inner face starts at the column's centre, u 539, and runs unbroken south out of the frame; the west-going beam the same
# member), bottom = the capital's top.  Heights from the two cameras that see the band frontally: p21 2.94-3.03 / 3.35-3.40
# (rays on x -11.0 / -11.5, u 1500-1700), frame 153500 2.97-3.00 / 3.33-3.38 -- the balcony floor's fascia bottom (2.97)
# is the same line.  (p23 alone puts the capital's top at 3.40 and the ceiling at 3.80 -- 0.42 m above both: that
# camera stands ~0.4 m too high for near points, see the cameras lane's inbox; its RELATIVE reading, a 0.40 m deep inner
# face from the capital to a flat ceiling, is kept.)
NC_HDR = (2.97, 3.37)
NC_COL_TOP = NC_HDR[0]
REAR_CEIL = NC_HDR[1]                    # the recess / BG patio ceiling under the upper storey: flush with the header top
NC_STEPS = (1.90, 3.90)                  # two risers down to the deck in front of the table (p21 u 1547-1667)
NC_EDGE = -10.70                         # the recess floor's east edge there (p21: the steps' foot at ~-10.0)
NC_Y_N = 5.72                            # NC north wall (the upper storey's, after the round-3 roof shift: 5.71-5.76)
# round 3 rear (checker r3 #10): the recess's north end and the north porch's west part are CLOSED -- a ground-floor
# bump-out in grey shingle (x0, y0, x1, y1).  p21 sees a sunlit, level-coursed shingle wall with a wall lantern beside
# the door group (u 1647-1742, its foot level at v 1013), where the model showed the lawn through an open porch: on
# z 0.30 its foot ray lies at x -13.78 (p21) / -13.82 (frame 153500, 0.9 m lower: the two heights agree only near z 0.3);
# p28 sees its corner board at (-13.8, 7.2) (a ray x -13.8 -> y 7.19-7.30) and its north face lit under the porch
# roof's north eave as far as the chimney, and no column at either of the porch's two assumed west columns (-14.0 /
# -16.9, 6.72), which p21 would show in front of that wall (u 1691-1712).  Its south face runs just north of the NC door
# group (casing to y 4.91); the dining set's north chair (-12.9, 5.0) stays east of it.  West end under the porch
# roof's end (x -17.07).
NC_BUMP = (-17.05, 5.00, -13.80, 7.15)
DIAG = ((-10.8, -7.7), (-7.7, -10.7))    # the core's NE-facing 45 deg upper wall; the ground wall below is set back
DIAG_BACK = 1.5
# round 3 rear (checker r3): the enclosed part's north wall stands at y -13.52 -- the window / door trim corners
# triangulated on the SfM frames 137200 + 154700 (+ 133400 for the door), residuals 0-2 px, at y -13.44 .. -13.59
PB_ROOM = (-9.0, -17.9, -0.6, -13.52)    # the enclosed part of the patio wing (x0, y0, x1, y1)
PB_COL_Y = -11.33                        # column line of its covered patio
# PB's two-bay colonnade, round 3 (checker r3): column silhouettes fitted in four frames -- the NE column 0.37 square at
# (-0.42, -11.36) (137200 / 154700 / 133400 / 136000, residuals 1-4 px), the NW pier ~0.65 at (-7.10, -11.26) (154700 +
# p21 widths, 137200 / 133400 single edges, 2-5 px).  Both on a plain base block ~0.30 tall and ~0.10 wider (base top
# z 0.73-0.75 in 137200 / 154700; p20 / p21: ~0.33), a plain cap block under the beam; beam 3.08-3.46 (154700 / 133400)
PB_COLS = ((-0.42, -11.36, 0.37), (-7.10, -11.26, 0.65))
PB_BEAM = (3.08, 3.46)
# the PB colonnade / court floor is at the main floor, not the BG patio's: the NE column's base sits on z 0.42-0.44
# (137200 / 154700), the north door's threshold 0.48 / 0.58 (154700 + 133400), the court doors' 0.43 (137200)
PB_FLOOR = 0.44
PB_STEP_X = (-3.20, -0.15)               # the NE corner's steps: along the north edge from x -3.2, round the corner,
PB_STEP_Y = (-13.60, -10.85)             # and down the east edge to y -13.6 (p20: two risers, stone faces, bluestone)
# round 6 (yard's request, p21): along the steps' run the floor reaches y -10.85 -- the tall tapered planter north of the
# NE column stands ON it (p21: its foot on the floor, the top nosing in front of it; foot triangulated by yard on p21 +
# frame 137200 at (-0.79, -11.01)); west of the run (x < PB_STEP_X[0]) the floor's north face stays at y -11.10, where
# the bed meets it (ground r5: p21 / 154700)
PB_FLOOR_Y_N = -11.10
COURT_STEPS = ((-8.285, -9.615), 2.40)   # the court's two risers down its NE edge, centred on its doors (137200: 2.3-2.6 m)
# front colonnade (p01: the 4 west-run columns as pairs of the camera fit, rms 7 px): the column line stands ~1.15 m
# inside the eave (deep overhang with exposed rafter tails), the box beam's underside at 3.12
# round 3: p01 is keystone-corrected (a LEVEL camera with a shifted principal point fits its 14 roof pairs at 5.9 px, the
# tilted pinhole at 12.8 px).  Through it the four west-run shafts fall on one line x -23.05 at EVEN 3.0 m bays
# (y -15.4 / -12.4 / -9.4 / -6.4; the old 2.6 m bays needed a slanted line), the corner on the front line y -15.42, the
# capital tops at z 3.06-3.09 (hero, at the entry: the beam top level with the entry gable's rake ends)
COL_X_W, COL_Y_S, COL_Y_N = -23.05, -15.42, -6.42
COL_BAY_W = 3.0                          # west-run bays
COL_X_MIRROR = -23.0                     # the south leg's column line is the mirror of the old west line (no photograph)
COL_TOP = 3.06                           # underside of the porch box beam = top of the column capitals
BEAM_H = 0.34                            # beam face 0.35 m deep (hero: 75 px at 213 px/m)
PIER_H = 0.83                            # stone pier over the porch floor (p01 front run: stone top z 1.11, floor 0.28)
PIER_BAND = 0.08                         # a cream band flush with the stone on top of it (p01: 1.11-1.19; hero 20 px)
PIER_CAP = 0.055                         # then the cream cap slab 0.72 wide; the shaft stands on it (no plinth: hero)
PORCH_INSET = 1.0                        # eave -> porch floor edge / column line of the wraparound porch


def _upper_outline():
    """Plan outline of the two-storey roofs (their eave lines), where hidden one-storey roof may run on."""
    polys = [Polygon(np.array(p['poly'])[:, :2]).buffer(0.005, join_style=2) for p in ROOF['planes'] if p['storey'] == 2]
    return unary_union(polys)


def _halfplane(own, other, shift=0.15):
    """Plan half-plane on `own`'s side of its valley with `other` (the two planes' true intersection line), reaching
    `shift` metres past it into the other's side (there `own` runs on under the other plane: a buried valley)."""
    a1, b1, c1 = own
    a2, b2, c2 = other
    g = np.array([a1 - a2, b1 - b2], float)
    gn = float(np.hypot(*g))
    nn = g / gn                                       # own - other grows along nn: own is the higher one on its side
    p0 = nn * (-(shift * gn) - (c1 - c2)) / gn        # own - other = -shift * gn on the boundary
    d = np.array([-nn[1], nn[0]])
    return Polygon([p0 - d * 60, p0 + d * 60, p0 + d * 60 + nn * 60, p0 - d * 60 + nn * 60])


def _grow_under(P, edges, plane, upper, walls, valley_planes=None):
    """A one-storey roof's 'under_upper_eave' edges are where the aerial loses it under a two-storey eave -- displaced
    by up to ~2 m from the true eave by the aerial's parallax (the upper roof is 3-4 m higher).  Sweep those edges
    up-slope to the upper walls (0.25 m into them) and grow the plane under the upper roof, so no strip is left open
    between the visible roof and the walls (round 3: holes beside the west gable and under the north wing's eave)."""
    a, b, c = plane
    pp = Polygon(P[:, :2])
    up = np.array([a, b], float)
    nu = np.hypot(*up)
    parts = [pp.buffer(UNDER, join_style=2).intersection(upper.buffer(-0.02))]
    if nu > 1e-6:
        up = up / nu
        n = len(P)
        for k, kind in enumerate(edges):
            if not kind.startswith('under_upper'):
                continue
            e0, e1 = P[k, :2], P[(k + 1) % n, :2]
            parts.append(Polygon([e0, e1, e1 + up * 4.5, e0 + up * 4.5]).buffer(0))
            d = e1 - e0                                  # and straight out of the edge (edges along the slope)
            if np.hypot(*d) > 0.05:
                nn = np.array([d[1], -d[0]]) / np.hypot(*d)
                if pp.contains(Point(*((e0 + e1) / 2 + nn * 0.05))):
                    nn = -nn
                if nn @ up > -0.2:
                    parts.append(Polygon([e0, e1, e1 + nn * 4.5, e0 + nn * 4.5]).buffer(0))
    grow = unary_union(parts).intersection(upper.buffer(2.2, join_style=2)).difference(walls.buffer(-0.25, join_style=2))
    # stay on this plane's side of its hips / valleys (their lines run on up to the walls): no spill over a neighbour
    ctr = np.array(pp.representative_point().coords[0])
    n = len(P)
    for k, kind in enumerate(edges):
        if kind not in ('hip', 'valley', 'ridge') or (kind == 'valley' and valley_planes):
            continue
        e0, e1 = P[k, :2], P[(k + 1) % n, :2]
        d = e1 - e0
        if np.hypot(*d) < 0.05:
            continue
        d = d / np.hypot(*d)
        nn = np.array([-d[1], d[0]])
        if (ctr - e0) @ nn < 0:
            nn = -nn
        hp = Polygon([e0 - d * 30, e1 + d * 30, e1 + d * 30 + nn * 30, e0 - d * 30 + nn * 30])
        grow = grow.intersection(hp.buffer(0.02))
    for other in (valley_planes or []):                 # valleys cut along the planes' true intersection instead
        grow = grow.intersection(_halfplane(plane, other))
    if nu > 1e-6:                                    # and below the two-storey eaves (6.4): never through them
        zc = Z_GROW_MAX - c
        o = up * zc / nu
        side = np.array([-up[1], up[0]])
        grow = grow.intersection(Polygon([o - side * 60, o + side * 60, o + side * 60 - up * 60, o - side * 60 - up * 60]))
    g = pp.union(grow).buffer(0.01, join_style=2).buffer(-0.01, join_style=2)
    if g.geom_type != 'Polygon':
        g = max(g.geoms, key=lambda q: q.area if q.intersects(pp) else 0.0)
    return g.simplify(0.01)


# round 3b: SP's surveyed valley edge with SWP runs NNW (-19.07, -16.52) -> (-19.26, -15.78) and then disappears under
# the front gable's eave, while the two planes really meet along a 45 deg line running NE to the triple-window wall:
# cut along the edge, SP's grown part stopped at x ~-19.6 and a 0.44 m2 notch stayed open against that wall (v27400).
# SP is grown to the true intersection (+0.15 m under SWP) instead.
VALLEY_TRUE = {'sp': ('swp',)}
# round 3 rear: cw_n's edge (-17.9, 5.35) -> (-18.1, 7.22) is tagged under_upper_eave, but north of the upper wall (y
# 5.72) it is the chimney / north-porch side: grown straight out of it the plane spilled 4.5 m east over the north
# porch (to x -13.4, standing up to 0.16 m above ncp_n).  The strip under the two-storey eave (to the upper walls at x
# -19.22 / y 4.17, which roof_details asked for) is kept
GROW_CUT = {'cw_n': Polygon([(-17.86, 5.30), (-5.0, 5.30), (-5.0, 12.0), (-18.08, 12.0), (-18.08, 7.22)])}
# round 5: the south chimney (roof_details.CHIMNEYS['chimney_s'], stack x -8.95 .. -7.98) stands 0.35 m proud of the
# upper east wall (x -8.33) and the two-storey eave runs 0.25 m on beyond its east face: built whole, BC_E's eave
# (skin, fascia, soffit) cut across the stone.  p18 / p28 show the stone running on up through the eave line, the eave
# and its gutter stopping at the stone either side: the plane is notched round the stack -- its east face 0.01 m
# inside the stone, its north / south edges 0.01 m inside the stone's faces (no coplanar faces), so the fascia turns
# along them as short returns that die into the stone; roof_details' gutters follow the built eave edges and split.
CHIMNEY_NOTCH = {'bc_e': ('chimney_s', (-8.95, -7.98, -18.89, -18.05))}


def _notch_box(pid):
    """The plan box cut out of plane pid round its chimney (roof_details' stack when available)."""
    name, st = CHIMNEY_NOTCH[pid]
    try:
        from model.zones import roof_details
        st = roof_details.chimney_stack(roof_details.CHIMNEYS[name])
    except Exception:                                              # noqa: BLE001
        pass
    x0, x1, y0, y1 = st
    return Polygon([(x1 - 0.01, y0 + 0.01), (x1 + 2.0, y0 + 0.01), (x1 + 2.0, y1 - 0.01), (x1 - 0.01, y1 - 0.01)])


def _planes():
    out = []
    upper = _upper_outline()
    walls2 = upper.buffer(-OVERHANG[2], join_style=2)
    for p in ROOF['planes']:
        P = np.array(p['poly'], float)
        a, b, c = p['plane']
        Q = P
        if p['storey'] == 1 and any(k.startswith('under_upper') for k in p['edges']):
            # grow the plane under the upper roof (hidden there), so it runs into the upper walls
            g = _grow_under(P, p['edges'], p['plane'], upper, walls2,
                            [q['plane'] for q in ROOF['planes'] if q['id'] in VALLEY_TRUE.get(p['id'], ())])
            if p['id'] in GROW_CUT:
                g = g.difference(GROW_CUT[p['id']])
                if g.geom_type != 'Polygon':
                    g = max(g.geoms, key=lambda q: q.area)
            xy = np.array(g.exterior.coords)[:-1]
            Q = np.c_[xy, a * xy[:, 0] + b * xy[:, 1] + c]
        if p['id'] in ('ncp_n', 'ncp_e'):
            # roof_3d.json runs them to the upper wall's face; here 0.12 m on into the wall
            xy = P[:, :2].copy()
            k, w = (1, NC_Y_N) if p['id'] == 'ncp_n' else (0, BG_X_WALL)
            xy[np.abs(xy[:, k] - w) < 0.15, k] = w - 0.12
            Q = np.c_[xy, a * xy[:, 0] + b * xy[:, 1] + c]
        elif p['id'] in ('gb_w', 'gb_e'):
            Q = garage_gable()[p['id']]
        elif p['id'] == 'g_s':
            Q = P[:3]                    # no notch: the (lower) gable runs into this plane and is buried where it is lower
        if p['id'] in CHIMNEY_NOTCH:
            g = Polygon(Q[:, :2]).buffer(0).difference(_notch_box(p['id']))
            if g.geom_type != 'Polygon':
                g = max(g.geoms, key=lambda q: q.area)
            xy = np.array(g.exterior.coords)[:-1]
            k = np.linalg.lstsq(np.c_[Q[:, :2], np.ones(len(Q))], Q[:, 2], rcond=None)[0]   # the plane RoofPlane fits
            Q = np.c_[xy, k[0] * xy[:, 0] + k[1] * xy[:, 1] + k[2]]
        mat = 'roof_flat' if p['flat'] else 'roof_shingle'
        out.append(dict(rp=RoofPlane(p['id'], Q, mat=mat, thickness=0.22, storey=p['storey'], fascia=TRIM), src=p))
    return out


def garage_gable():
    """The garage's south gable (roof_3d.json: symmetric, its valleys on g_s).  Both planes are run on north at full
    width to the valley apex's y, buried under g_s (no open valley seam); + apex / rake feet for the trim."""
    P = {p['id']: np.array(p['poly']) for p in ROOF['planes'] if p['id'] in ('gb_w', 'gb_e')}
    apex, fw, fe = P['gb_w'][1], P['gb_w'][2], P['gb_e'][2]          # ridge front, rake feet
    yb = P['gb_w'][0][1]
    gw, ge = P['gb_w'].copy(), P['gb_e'].copy()
    gw[3, 1] = yb
    ge[1, 1] = yb
    return {'gb_w': gw, 'gb_e': ge, 'apex': apex, 'foot_w': fw, 'foot_e': fe}


def _aerial_xy(uv, z):
    from model import frame
    from tools import cams as CAMS
    cam = frame.world_cams()['photos/p29_ddf5dc.jpg']
    o, d = CAMS.ray(cam, [uv])
    t = (z - o[2]) / d[0][2]
    return (o + t * d[0])[:2]


ENTRY_PITCH = 26.0                       # p01 / hero: rise 100 px over a half-width of 212 px, seen frontally


def entry_frame():
    """The diagonal entry leg: M = middle of its outer eave, t along the eave (to the right seen from the street),
    n into the house, half = half the gable's width (the leg's whole length), eave height."""
    swp = next(np.array(p['poly']) for p in ROOF['planes'] if p['id'] == 'swp')
    L, R = swp[4, :2], swp[3, :2]                                    # outer eave: left / right rake feet
    M = (L + R) / 2
    t = (R - L) / np.linalg.norm(R - L)
    n = np.array([-t[1], t[0]])
    return M, t, n, float(np.linalg.norm(R - L)) / 2, float(swp[3:5, 2].mean())


def swp_pieces(planes):
    """The diagonal porch roof SWP round the entry gable: its plane (grown under the front gable's eave to the walls)
    minus the plan triangle where the gable stands above it -- the gable's valleys run from its eave corners up to the
    ridge, dep = (half - |u|) tan(pitch) / swp's slope along n.  (Round 3: SWP had been left out whole, which opened a
    hole beside the gable down to the ground-floor wall tops, seen from the drone.)"""
    sp = next(p for p in planes if p['src']['id'] == 'swp')['rp']
    M, t, n, half, eave = entry_frame()
    a, b, c = sp.abc
    slope = a * n[0] + b * n[1]
    k = np.tan(np.radians(ENTRY_PITCH)) / max(slope, 0.05)
    w = half + 0.03
    tri = Polygon([M + t * u + n * d for u, d in ((-w, -1.5), (w, -1.5), (w, 0.0), (0.0, k * w), (-w, 0.0))])
    rest = Polygon(sp.xy).buffer(0).difference(tri)
    rest = rest.buffer(-0.06, join_style=2).buffer(0.06, join_style=2)   # no slivers along the gable's side eaves
    out = []
    for i, g in enumerate(_rings(rest, 0.05)):
        xy = np.array(g.exterior.coords)[:-1]
        out.append(RoofPlane('swp_%d' % i, np.c_[xy, a * xy[:, 0] + b * xy[:, 1] + c], mat=sp.mat, thickness=sp.t,
                             storey=1, fascia=TRIM))
    return out


def entry_gable(geo, planes):
    """The entry gable over the front steps: the whole diagonal porch leg is one gable facing SW (aerial: its outer eave
    is the gable foot, 4.2 m wide), ridge running NE under the front gable FG's eave into its wall."""
    M, t, n, half, eave = entry_frame()
    rise = half * np.tan(np.radians(ENTRY_PITCH))
    E = lambda q, z: np.array([q[0], q[1], z])                        # noqa: E731
    a0, a1 = M, M + n * 3.1
    zt, ze = eave + rise, eave
    for sgn in (1, -1):
        pts = [E(a0, zt), E(a1, zt), E(a1 + t * sgn * half, ze), E(a0 + t * sgn * half, ze)]
        planes.append(dict(rp=RoofPlane('entry_gable_%d' % sgn, pts, mat='roof_shingle', thickness=0.18, storey=1,
                                        fascia=TRIM),
                           src={'id': 'entry_gable', 'block': 'porch_1st', 'storey': 1}))
    # pediment over the two entry columns (hero, seen frontally): a shingled field from the beam top up to the rakes'
    # underside, a king-post corbel from the apex down to the beam, a corbel on each end of the beam (over the column,
    # from the rake down past the beam onto the capital) and a bracket under each rake end
    tn = np.tan(np.radians(ENTRY_PITCH))
    t3, n3 = np.array([t[0], t[1], 0.0]), np.array([n[0], n[1], 0.0])
    c = M + n * 0.55
    us = lambda u: eave - 0.18 + (half - abs(u)) * tn                 # noqa: E731  rake underside at lateral u
    zbt = COL_TOP + BEAM_H
    x1 = half - (zbt - us(half)) / tn
    za = us(0.0) + 0.01
    tri = [E(c - t * x1, zbt), E(c + t * x1, zbt), E(c, za)]
    # round 5 (looks lane): the pediment's shingles are the porch walls' taupe (hero / p01: brown-taupe between the
    # beam and the rakes, the grey of the upper storey above) -- named, not tinted by a position box in the look
    geo.poly(WALL_PORCH, tri[::-1])
    geo.poly(WALL_PORCH, tri)
    corbel(geo, E(c, za - 0.01), -n3, t3, L=za - 0.01 - zbt, D=0.20, w=0.18)
    for sgn in (-1, 1):
        q = M + t * sgn * 1.25 + n * (0.6 - 0.19)                     # hero: 0.16 wide, down past the capital by 0.17
        corbel(geo, E(q, us(1.25) + 0.01), -n3, t3, L=us(1.25) + 0.01 - (COL_TOP - 0.37), D=0.24, w=0.17)
        f = M + t * sgn * (1.25 + 0.10) + n * 0.6
        knee_brace(geo, E(f, COL_TOP - 0.25), t3 * sgn, n3, size=0.40, t=0.09)


# =====================================================================================================================
# small builders: columns, beams, railings, windows, doors
# =====================================================================================================================
def _frame(a, b):
    a, b = np.asarray(a, float)[:2], np.asarray(b, float)[:2]
    L = float(np.linalg.norm(b - a))
    r = np.array([(b - a)[0] / L, (b - a)[1] / L, 0.0])
    return r, np.array([r[1], -r[0], 0.0]), L                  # right, out (to the right of a -> b), length


def _lbox(geo, mat, o, r, n, lo, hi, faces='xXyYzZ'):
    """Box in a wall frame (r right, n out, z up).  That frame is LEFT-handed (r x n = -z), which would turn every face
    inside out in Geo.obox: build it in the right-handed frame (r, -n, z) instead; face letters y / Y keep their meaning
    (y = the side toward the house, Y = the side facing out)."""
    (x0, y0, z0), (x1, y1, z1) = lo, hi
    nn = -np.asarray(n, float)
    geo.obox(mat, o, r, nn, (0, 0, 1), (x0, -y1, z0), (x1, -y0, z1), faces.translate(str.maketrans('yY', 'Yy')))


def beam(geo, a, b, z0, z1, t=0.20, mat=TRIM, e0=None, e1=None):
    """Box beam from a to b; e0 / e1 = how far it runs past its ends (default half its thickness)."""
    r, n, L = _frame(a, b)
    e0 = t / 2 if e0 is None else e0
    e1 = t / 2 if e1 is None else e1
    _lbox(geo, mat, (a[0], a[1], 0.0), r, n, (-e0, -t / 2, z0), (L + e1, t / 2, z1))


def column_sq(geo, x, y, z0, z1, s=0.28, ang=0.0, mat=TRIM):
    """Plain square post with a base block and a stepped capital (rear porches, the balcony)."""
    ex, ey = (np.cos(ang), np.sin(ang), 0.0), (-np.sin(ang), np.cos(ang), 0.0)
    h = s / 2
    geo.obox(mat, (x, y, 0), ex, ey, (0, 0, 1), (-h - 0.04, -h - 0.04, z0), (h + 0.04, h + 0.04, z0 + 0.22), 'xXyYZ')
    geo.obox(mat, (x, y, 0), ex, ey, (0, 0, 1), (-h, -h, z0 + 0.22), (h, h, z1 - 0.14), 'xXyY')
    geo.obox(mat, (x, y, 0), ex, ey, (0, 0, 1), (-h - 0.05, -h - 0.05, z1 - 0.14), (h + 0.05, h + 0.05, z1), 'xXyYz')


def column_craft(geo, x, y, z0, z1, ang=0.0, pier=0.62, pier_h=PIER_H, s0=0.45, s1=0.36, ground=None):
    """Tapered square Craftsman column (cream) on a ledgestone pier (the wraparound porch; hero / p01, round 3): the stone
    pier with a flush cream band and a cream cap slab 0.72 wide on top, the shaft standing straight on the slab (no base
    plinth) and tapering s0 -> s1 (hero, entry column: 90 -> 72 px over a 125 px pier, a 144 px slab), a taupe capital
    (neck, block, cap plate: ~1.3 x the shaft top, 0.20 m tall) under the beam."""
    ex, ey = np.array([np.cos(ang), np.sin(ang), 0.0]), np.array([-np.sin(ang), np.cos(ang), 0.0])
    o = np.array([x, y, 0.0])
    zb = z0 - 1.0 if ground is None else min(ground, z0) - 0.3
    sq = lambda half, za, zz, mat, faces='xXyY': geo.obox(mat, o, ex, ey, (0, 0, 1), (-half, -half, za),  # noqa: E731
                                                         (half, half, zz), faces)
    h = pier / 2
    zp = z0 + pier_h
    sq(h, zb, zp, 'stone_veneer')
    sq(h + 0.005, zp, zp + PIER_BAND, TRIM, 'xXyYz')                     # flush cream band
    sq(h + 0.05, zp + PIER_BAND, zp + PIER_BAND + PIER_CAP, TRIM, 'xXyYzZ')   # cap slab, 5 cm proud
    za, zt = zp + PIER_BAND + PIER_CAP, z1 - 0.20
    c0 = [o + ex * sx * s0 / 2 + ey * sy * s0 / 2 + (0, 0, za) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    c1 = [o + ex * sx * s1 / 2 + ey * sy * s1 / 2 + (0, 0, zt) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    for i in range(4):
        j = (i + 1) % 4
        geo.poly(TRIM, [c0[i], c0[j], c1[j], c1[i]])
    sq(s1 / 2 + 0.012, zt, zt + 0.04, TAUPE, 'xXyYz')                     # capital: neck, block, cap plate
    sq(s1 / 2 + 0.035, zt + 0.04, zt + 0.15, TAUPE, 'xXyYz')
    sq(s1 / 2 + 0.06, zt + 0.15, z1, TAUPE, 'xXyYz')


def corbel(geo, top, out, along, L=0.86, D=0.22, w=0.18, mat=TRIM):
    """Craftsman corbel / bracket block: `top` = the middle of its top edge on the face it hangs on, `out` = unit
    horizontal out of that face, `along` = across its width.  Side profile: D proud at the top, stepping in to 0.5 D
    over its lower part, L long."""
    top, out, along = (np.asarray(v, float) for v in (top, out, along))
    side = np.cross(along, (0, 0, 1.0))
    sg = 1.0 if side @ out > 0 else -1.0
    prof = [(0, 0), (D, 0), (D, -0.10), (0.78 * D, -0.16), (0.78 * D, -0.45 * L), (0.5 * D, -0.62 * L), (0.5 * D, -L),
            (0, -L)]
    geo.prism(mat, [(sg * a, b) for a, b in prof], top - along * w / 2, top + along * w / 2, up=(0, 0, 1.0))


def railing(geo, a, b, z0, h=0.80, gap=0.122, mat=TRIM, inset=0.0, bw=0.048, bot=(0.06, 0.14)):
    """Porch railing between plan points a and b (floor at z0): a flat cap board on the top rail, a bottom rail held off
    the floor (bot = its underside / top over the floor), plain square balusters bw wide at `gap` centres."""
    r, n, L = _frame(a, b)
    L -= 2 * inset
    if L < 0.25:
        return
    o = np.array([a[0], a[1], 0.0]) + r * inset
    _lbox(geo, mat, o, r, n, (0, -0.06, z0 + h - 0.035), (L, 0.06, z0 + h), 'yYzZ')            # cap board
    _lbox(geo, mat, o, r, n, (0, -0.04, z0 + h - 0.11), (L, 0.04, z0 + h - 0.035), 'yYz')      # top rail
    _lbox(geo, mat, o, r, n, (0, -0.04, z0 + bot[0]), (L, 0.04, z0 + bot[1]), 'yYzZ')          # bottom rail
    k = max(1, int(round(L / gap)))
    hb = bw / 2
    for i in range(k):
        s = (i + 0.5) * L / k
        _lbox(geo, mat, o, r, n, (s - hb, -hb, z0 + bot[1]), (s + hb, hb, z0 + h - 0.11), 'xXyY')


# the wraparound porch's railing (p01 through the level camera on the front run's plane, round 3): cap board top level
# with the piers' cream band (z 1.20 = 0.92 over the floor), square balusters ~0.07 at 0.165-0.175 m centres (12 in the
# front run's 2.1 m between piers), the bottom rail 0.04-0.17 over the floor
FRONT_RAIL = dict(h=0.92, gap=0.168, bw=0.068, bot=(0.04, 0.17))


def _bx(geo, mat, o, r, n, x0, x1, z0, z1, y0, y1, faces='xXyYzZ'):
    _lbox(geo, mat, o, r, n, (x0, y0, z0), (x1, y1, z1), faces)


def window(geo, o, r, n, w, h, units=1, divided=True, casing=0.11, sill=True, glass='glass', zm_frac=0.58, rows=2,
           head=None, arch=None, mull=0.0):
    """This house's window in a hole w x h (o = its lower-left corner on the wall face, r right, n out): cream casing,
    `units` dark-bronze units side by side, each a 2 x 2 divided upper part over one large lower lite (zm_frac = the
    divider's height; rows = 1: one row of top lights, a transom band).  head: the head trim's full height over the
    frame (a flat head casing under a projecting cap moulding; default c + 0.02, one board); arch: the rise of a
    segmental head casing over the hole (its top an arc), instead of the flat head.  mull: a cream casing this wide
    between the units (separate units side by side, round 6: hero's triple / the FG twin, p26's PB north window), each
    unit then (w - (units - 1) mull) / units wide."""
    c = casing
    _bx(geo, TRIM, o, r, n, -c, 0, -0.02, h + c, -0.02, 0.035)
    _bx(geo, TRIM, o, r, n, w, w + c, -0.02, h + c, -0.02, 0.035)
    if arch:
        # segmental head (p18, the south wing's gable bay): a cream band from the hole's head up to an arc through
        # its ends, c deep at the springing, c + arch at the crown
        x0, x1 = -c - 0.03, w + c + 0.03
        R_ = ((x1 - x0) ** 2 / 4 + arch ** 2) / (2 * arch)
        xm, zc = (x0 + x1) / 2, h + c + arch - R_
        arc = [(x, zc + np.sqrt(max(R_ ** 2 - (x - xm) ** 2, 0.0))) for x in np.linspace(x0, x1, 13)]
        sec = [(-x0, h), (-x1, h)] + [(-x, z) for x, z in arc[::-1]]
        geo.prism(TRIM, sec, o - n * 0.02, o + n * 0.05, up=(0, 0, 1.0))
    elif head:
        _bx(geo, TRIM, o, r, n, -c - 0.01, w + c + 0.01, h, h + head - 0.045, -0.02, 0.045)       # head casing
        _bx(geo, TRIM, o, r, n, -c - 0.04, w + c + 0.04, h + head - 0.045, h + head, -0.02, 0.07)  # cap moulding
    else:
        _bx(geo, TRIM, o, r, n, -c - 0.03, w + c + 0.03, h, h + c + 0.02, -0.02, 0.05)
    if sill:
        _bx(geo, TRIM, o, r, n, -c - 0.03, w + c + 0.03, -0.07, 0.0, -0.02, 0.07)
    geo.poly(glass, [o + r * 0 - n * 0.06, o + r * w - n * 0.06, o + r * w - n * 0.06 + (0, 0, h), o - n * 0.06 + (0, 0, h)])
    uw = (w - (units - 1) * mull) / units
    f = 0.05
    for i in range(units):
        x0, x1 = i * (uw + mull), i * (uw + mull) + uw
        if mull > 0 and i > 0:
            _bx(geo, TRIM, o, r, n, x0 - mull, x0, -0.02, h + 0.005, -0.03, 0.035)          # the casing between units
        for (xa, xb, za, zb) in ((x0, x0 + f, 0, h), (x1 - f, x1, 0, h), (x0 + f, x1 - f, 0, f), (x0 + f, x1 - f, h - f, h)):
            _bx(geo, FRAME, o, r, n, xa, xb, za, zb, -0.06, -0.015, 'xXyYzZ'.replace('y', ''))
        if divided:
            zm = h * zm_frac
            _bx(geo, FRAME, o, r, n, x0 + f, x1 - f, zm - 0.022, zm + 0.022, -0.06, -0.03, 'YzZ')
            _bx(geo, FRAME, o, r, n, (x0 + x1) / 2 - 0.012, (x0 + x1) / 2 + 0.012, zm + 0.022, h - f, -0.06, -0.04, 'xXY')
            if rows > 1:
                zq = (zm + h - f) / 2
                _bx(geo, FRAME, o, r, n, x0 + f, x1 - f, zq - 0.012, zq + 0.012, -0.06, -0.04, 'YzZ')


def door(geo, o, r, n, w, h, leaves=1, kind='glass', casing=0.11, mat=None, lights=0):
    """Doors in a hole w x h: 'glass' = full-lite dark-framed leaves (French doors), 'wood' = the espresso entry door
    (three small top lights), 'solid' = a plain painted slab."""
    c = casing
    if kind == 'unit':
        return door_unit(geo, o, r, n, w, h, casing)
    cm = 'door_espresso' if kind == 'wood' else TRIM
    _bx(geo, cm, o, r, n, -c, 0, 0, h + c, -0.02, 0.035)
    _bx(geo, cm, o, r, n, w, w + c, 0, h + c, -0.02, 0.035)
    _bx(geo, cm, o, r, n, -c - 0.03, w + c + 0.03, h, h + c + 0.02, -0.02, 0.05)
    lw = w / leaves
    if kind == 'glass':
        geo.poly('glass', [o - n * 0.07, o + r * w - n * 0.07, o + r * w - n * 0.07 + (0, 0, h), o - n * 0.07 + (0, 0, h)])
        f = 0.10
        for i in range(leaves):
            x0, x1 = i * lw, (i + 1) * lw
            for (xa, xb, za, zb) in ((x0, x0 + f, 0, h), (x1 - f, x1, 0, h), (x0 + f, x1 - f, 0, 0.22), (x0 + f, x1 - f, h - f, h)):
                _bx(geo, FRAME, o, r, n, xa, xb, za, zb, -0.07, -0.02, 'xXYzZ')
            for k in range(lights):
                zz = 0.22 + (h - f - 0.22) * (k + 1) / (lights + 1)
                _bx(geo, FRAME, o, r, n, x0 + f, x1 - f, zz - 0.012, zz + 0.012, -0.07, -0.045, 'YzZ')
    else:
        m = mat or ('door_espresso' if kind == 'wood' else 'frame_bronze')
        for i in range(leaves):
            x0, x1 = i * lw, (i + 1) * lw
            _bx(geo, m, o, r, n, x0 + 0.005, x1 - 0.005, 0, h, -0.09, -0.03, 'xXY')
            if kind == 'wood':                                 # three small lights under the top rail
                for k in range(3):
                    xa = x0 + 0.14 + k * (lw - 0.28) / 3 + 0.02
                    xb = xa + (lw - 0.28) / 3 - 0.04
                    geo.poly('glass', [o + r * xa - n * 0.028 + (0, 0, h - 0.50), o + r * xb - n * 0.028 + (0, 0, h - 0.50),
                                       o + r * xb - n * 0.028 + (0, 0, h - 0.16), o + r * xa - n * 0.028 + (0, 0, h - 0.16)])


def door_unit(geo, o, r, n, w, h, c, leaf=1.00, side=0.21, side_at=0.71):
    """The front door unit in a hole w x h (p01 / hero, round 3b): an espresso frame filling the hole, the leaf recessed
    in its middle with three tall top lights (0.28-0.84 m under the head), a sidelight glass at +-side_at (0.34 m over the
    sill -- a bottom panel -- to 0.27 m under the head), a flat espresso casing c wide round the hole and a projecting
    head cap over it (hero: 0.24 m of dark stile + casing outside each sidelight's glass; no cream casing)."""
    E = 'door_espresso'
    _bx(geo, E, o, r, n, -c, 0, 0, h + c, -0.02, 0.025)
    _bx(geo, E, o, r, n, w, w + c, 0, h + c, -0.02, 0.025)
    _bx(geo, E, o, r, n, -c, w + c, h, h + c, -0.02, 0.025)
    _bx(geo, E, o, r, n, -c - 0.03, w + c + 0.03, h + c, h + c + 0.035, -0.02, 0.055)      # head cap
    m = w / 2
    x0, x1 = m - leaf / 2, m + leaf / 2
    za, zb = 0.34, h - 0.27                                           # sidelight glass
    for sg in (-1, 1):
        g0, g1 = sorted((m + sg * (side_at - side / 2), m + sg * (side_at + side / 2)))
        geo.poly('glass', [o + r * g0 - n * 0.05, o + r * g1 - n * 0.05, o + r * g1 - n * 0.05 + (0, 0, h),
                           o + r * g0 - n * 0.05 + (0, 0, h)])
        f0, f1 = (0.0, g0) if sg < 0 else (g1, w)                      # jamb outside the sidelight
        m0, m1 = (g1, x0) if sg < 0 else (x1, g0)                      # mullion between it and the leaf
        for a_, b_ in ((f0, f1), (m0, m1)):
            _bx(geo, E, o, r, n, a_, b_, 0, h, -0.06, -0.01, 'xXY')
        _bx(geo, E, o, r, n, g0, g1, 0, za, -0.06, -0.01, 'Y')
        _bx(geo, E, o, r, n, g0, g1, zb, h, -0.06, -0.01, 'Y')
    _bx(geo, E, o, r, n, x0, x1, h - 0.10, h, -0.06, -0.01, 'Y')         # head over the leaf
    lz0, lz1 = h - 0.84, h - 0.28                                    # the leaf: a slab with three tall lights
    _bx(geo, E, o, r, n, x0 + 0.005, x1 - 0.005, 0, lz0, -0.10, -0.04, 'xXY')
    _bx(geo, E, o, r, n, x0 + 0.005, x1 - 0.005, lz1, h - 0.10, -0.10, -0.04, 'xXY')
    _bx(geo, E, o, r, n, x0 + 0.005, x0 + 0.17, lz0, lz1, -0.10, -0.04, 'xXY')
    _bx(geo, E, o, r, n, x1 - 0.17, x1 - 0.005, lz0, lz1, -0.10, -0.04, 'xXY')
    geo.poly('glass', [o + r * x0 - n * 0.09 + (0, 0, lz0), o + r * x1 - n * 0.09 + (0, 0, lz0),
                       o + r * x1 - n * 0.09 + (0, 0, lz1), o + r * x0 - n * 0.09 + (0, 0, lz1)])
    lw = (leaf - 0.34) / 3
    for k in (1, 2):                                                 # two muntins between the three lights
        xm = x0 + 0.17 + lw * k
        _bx(geo, E, o, r, n, xm - 0.025, xm + 0.025, lz0, lz1, -0.10, -0.06, 'xXY')
    _bx(geo, E, o, r, n, x0 + 0.17, x1 - 0.17, lz0 - 0.05, lz0, -0.10, -0.03, 'YzZ')   # a shelf under the lights


def garage_door(geo, o, r, n, w, h):
    """Carriage-style sectional door: cream panels with a row of small top lights, cream casing."""
    c = 0.12
    _bx(geo, TRIM, o, r, n, -c, 0, 0, h + c, -0.02, 0.04)
    _bx(geo, TRIM, o, r, n, w, w + c, 0, h + c, -0.02, 0.04)
    _bx(geo, TRIM, o, r, n, -c - 0.03, w + c + 0.03, h, h + c + 0.03, -0.02, 0.055)
    _bx(geo, 'door_garage', o, r, n, 0, w, 0, h, -0.14, -0.08, 'Y')
    for i in range(1, 4):                                      # section joints
        _bx(geo, 'door_garage', o, r, n, 0.04, w - 0.04, h * i / 4 - 0.25, h * i / 4 - 0.02, -0.08, -0.065, 'xXYzZ')
    k = max(2, int(round(w / 0.62)))
    for i in range(k):
        xa, xb = 0.12 + i * (w - 0.24) / k + 0.05, 0.12 + (i + 1) * (w - 0.24) / k - 0.05
        geo.poly('glass', [o + r * xa - n * 0.062 + (0, 0, h - 0.48), o + r * xb - n * 0.062 + (0, 0, h - 0.48),
                           o + r * xb - n * 0.062 + (0, 0, h - 0.12), o + r * xa - n * 0.062 + (0, 0, h - 0.12)])
        _bx(geo, TRIM, o, r, n, xa - 0.05, xa, h - 0.50, h - 0.10, -0.08, -0.055, 'xXY')
    _bx(geo, TRIM, o, r, n, 0.04, w - 0.04, h - 0.10, h - 0.02, -0.08, -0.055, 'YzZ')


def gable_vent(geo, o, r, n, w, h):
    """Triangular louvred gable vent (base w, height h; o = the middle of its base) with a king post and cream trim; the
    louvres dark taupe-brown like the field behind them (p01 / hero, round 3b: dark louvre fields in cream frames)."""
    A, B, C = o - r * w / 2, o + r * w / 2, o + np.array([0, 0, h])
    geo.poly('vent_louvre', [A + n * 0.03, B + n * 0.03, C + n * 0.03])
    k = max(3, int(h / 0.11))
    for i in range(1, k):
        t = i / k
        geo.prism('vent_louvre', [(-0.012, -0.012), (0.012, -0.012), (0.012, 0.012), (-0.012, 0.012)],   # dark slats
                  A + (C - A) * t * 0 + r * (w / 2 * t) + (0, 0, h * t) + n * 0.045, B - r * (w / 2 * t) + (0, 0, h * t) + n * 0.045, cap=False)
    for P, Q in ((A, B), (A, C), (B, C)):
        geo.prism(TRIM, [(-0.05, -0.02), (0.05, -0.02), (0.05, 0.03), (-0.05, 0.03)], P + n * 0.05, Q + n * 0.05, up=n, cap=False)
    geo.prism(TRIM, [(-0.05, -0.03), (0.05, -0.03), (0.05, 0.03), (-0.05, 0.03)], o + n * 0.06, C + n * 0.06, up=n, cap=False)


def curved_bracket(geo, top, out, along, L=0.60, H=0.95, t=0.10, w=0.13, d=0.16, mat=TRIM):
    """Heavy Craftsman gable bracket (p01, the west gable): a horizontal outrigger d deep from the wall out L under the
    rake (top = the middle of its top edge on the wall face) and a curved strut t thick, a quarter ellipse from the wall
    H under the outrigger's top up into the outrigger's outer part, bowed toward the corner."""
    top, out, along = (np.asarray(v, float) for v in (top, out, along))
    side = np.cross(along, (0, 0, 1.0))
    sg = 1.0 if side @ out > 0 else -1.0
    geo.prism(mat, [(sg * a, b) for a, b in [(0, 0), (L, 0), (L, -d), (0, -d)]],
              top - along * w / 2, top + along * w / 2, up=(0, 0, 1.0))
    a0, b0 = 0.82 * L, H - d * 0.5                                    # ellipse centred at (0.82 L, -H)
    th = np.linspace(0, np.pi / 2, 13)
    inner = [(0.82 * L - a0 * np.cos(q), -H + b0 * np.sin(q)) for q in th]
    outer = [(0.82 * L - (a0 + t) * np.cos(q), -H + (b0 + t) * np.sin(q)) for q in th][::-1]
    prof = [(max(x, -0.02), z) for x, z in inner + outer]
    geo.prism(mat, [(sg * a, b) for a, b in prof], top - along * w * 0.4, top + along * w * 0.4, up=(0, 0, 1.0))


def knee_brace(geo, p, n, side, size=0.75, t=0.11):
    """Craftsman knee brace under a rake: p = the foot on the wall face, n = out of the wall, side = unit vector along the
    wall; an upright on the wall, an outrigger under the rake and the diagonal between."""
    p, n = np.asarray(p, float), np.asarray(n, float)
    sec = [(-t / 2, -t / 2), (t / 2, -t / 2), (t / 2, t / 2), (-t / 2, t / 2)]
    geo.prism(TRIM, sec, p + n * t / 2, p + n * t / 2 + (0, 0, size), up=side)
    geo.prism(TRIM, sec, p + (0, 0, size - t / 2), p + n * size + (0, 0, size - t / 2), up=(0, 0, 1))
    geo.prism(TRIM, sec, p + n * t / 2 + (0, 0, 0.06), p + n * (size - 0.08) + (0, 0, size - t), up=side, cap=False)


# =====================================================================================================================
# footprints and walls
# =====================================================================================================================
def _footprint(planes, blocks, storey, inset=None):
    """Eave outline of the given blocks (plan union of their visible planes) set in by the overhang."""
    polys = [Polygon(np.array(p['src']['poly'])[:, :2]).buffer(0.02) for p in planes
             if 'poly' in p['src'] and p['src']['block'] in blocks]
    u = unary_union(polys).buffer(0.25, join_style=2).buffer(-0.25, join_style=2)     # close slivers between planes
    return u.buffer(-(OVERHANG[storey] if inset is None else inset), join_style=2)


def _rings(geom, amin=1.0):
    gs = [geom] if geom.geom_type == 'Polygon' else [g for g in getattr(geom, 'geoms', []) if g.geom_type == 'Polygon']
    return [g for g in gs if g.area > amin]


def _simplify(g):
    return g.buffer(0.08, join_style=2).buffer(-0.16, join_style=2).buffer(0.08, join_style=2).simplify(0.12)


def footprints(planes):
    """U = upper-storey wall outline, G = ground-storey closed outline, plus the open (roofed) floors."""
    st2 = {p['src']['block'] for p in planes if p['src']['storey'] == 2}
    f2 = _footprint(planes, st2, 2)
    U = f2.difference(box(BG_X_WALL, BG_Y[0] - 1.5, BG_X_WALL + 6, BG_Y[1] + 1.5))            # the balcony is open
    f1 = _footprint(planes, {'garage_wing', 'north_wing'}, 1)
    (ax, ay), (bx, by) = DIAG
    d = DIAG_BACK * 0.7071
    diag = Polygon([(ax + 0.3, ay + 0.3), (bx + 0.3, by + 0.3), (bx - d, by - d), (ax - d, ay - d)])
    rear_open = unary_union([box(BG_X_GROUND, BG_Y[0], BG_X_WALL + 6, NC_Y_S),            # the BG patio
                             box(REAR_X_GROUND, NC_Y_S, BG_X_WALL + 6, NC_Y_N)])          # the NC dining recess
    both = unary_union([f2, f1])
    bridge = both.buffer(0.8, join_style=2).buffer(-0.8, join_style=2).intersection(box(-23.5, -3.2, -16.0, 9.0))
    G = unary_union([both, bridge, box(*PB_ROOM)]).difference(unary_union([rear_open, diag]))
    # round 3b: the ground storey does not follow two of the upper storey's jogs.  p01 (level camera) sees W1's glass run
    # across where the west gable bay's south side would be (and both window heads on one plane, x -21.26), and W4's
    # glazed doors run on along y -21.5 past the south wing's 0.37 m bump-out at x -12.27; the upper bays overhang there
    G = G.difference(unary_union([box(-21.75, -12.80, -21.26, -9.75), box(-12.32, -22.3, -9.30, -21.52)]))
    # round 3 rear: after the two-storey roof shift (+0.17 m north) the south wing's upper wall west of the bump-out lies
    # at y -21.30, so W4's wall (y -21.5, x -13.21 .. -9.34) is filled out to that line again
    G = G.union(box(-13.21, -21.52, -12.0, -21.25))
    bx0, by0, bx1, by1 = NC_BUMP
    G = G.union(box(REAR_X_GROUND - 0.02, by0, bx1, NC_Y_N + 0.02)).union(box(bx0, NC_Y_N - 0.06, bx1, by1))
    patio_pb = unary_union([box(PB_ROOM[0], PB_ROOM[3], PB_STEP_X[1], PB_FLOOR_Y_N),
                            box(PB_STEP_X[0], PB_ROOM[3], PB_STEP_X[1], PB_STEP_Y[1])])     # the NE corner at the steps
    patio_pb = patio_pb.union(diag).difference(G)
    patio_bg = unary_union([box(BG_X_GROUND, BG_Y[0] - 0.35, BG_X_EDGE, BG_Y[1] + 0.35),
                            box(BG_X_GROUND, BG_Y[1], NC_EDGE, NC_Y_S + 0.01),
                            box(REAR_X_GROUND, NC_Y_S, NC_EDGE, NC_Y_N)]).difference(G)   # N of BG: the recess only
    return dict(f2=f2, U=_simplify(U), G=_simplify(G), patio_pb=patio_pb, patio_bg=patio_bg, diag=diag,
                rear_open=rear_open)


def garage_sill():
    """One slab level for the three garage doors: just above the motor court's highest point in front of them."""
    pts = [op[2] for op in OPENINGS if op[0] == 'garage']
    return max(float(plan.ground_z(x - 0.6, y)) for x, y in pts) + 0.03


def garage_wainscot(geo, fp):
    """Stone wainscot with a cream water table round the garage's south gable bay, up to the window sill (p01)."""
    g = min(_rings(fp['G']), key=lambda q: q.bounds[0])              # the garage / north-wing ring
    # round 3b: the stone stops at the bay's east corner (p01: the cap ends at u ~267 on the corner, 258-267) -- only the
    # 0.48 m return, not 0.44 m of the recessed wall beyond it
    x0, y0, x1, y1 = -28.6, g.bounds[1] - 0.1, -24.83, -2.6
    bay = g.intersection(box(x0, y0, x1, y1))
    if bay.is_empty:
        return
    sill = next(op[3] for op in OPENINGS if op[0] == 'win' and op[2] == GARAGE_WIN)
    ztop = sill - 0.07 - 0.07                                        # under the window's sill board
    cut = box(x0 - 1, y1 - 0.02, x1 + 1, y1 + 2)                     # open toward the house side: no back face proud
    for mat, d, za, zb in (('stone_veneer', 0.07, None, ztop), (TRIM, 0.10, ztop, ztop + 0.07)):
        b = bay.buffer(d, join_style=2).difference(cut)
        ring = np.array(b.exterior.coords)[:-1]
        zg = float(np.min(plan.ground_z(ring[:, 0], ring[:, 1]))) - 0.3
        geo.extrude(mat, ring, zg if za is None else za, zb, cap_bottom=za is not None)


# the front gable's infill (round 5b; hero / p01 through the camera lane's BA-fitted cameras, rays on the FG wall plane:
# the twin window's frame top 6.13 and head cap top 6.33 (model 6.12 / 6.25 before the head trim), one shingle course,
# the beam 6.455-6.545 between the tall corbels, the louvres from its top to the inner rake boards (their faces
# ~0.11-0.12 m deep: 6.89-7.01 / 7.02-7.13 at u -+0.7, the photo's apex ~0.1 m SE of the model's), blades ~5 cm apart)
# OPEN (round 5b, not changed): on the same wall plane both photos put the king post's centre at u +0.15 and the twin
# window's mullion at u +0.14 / +0.15 (the model: 0 / +0.05), the left tall corbel at -1.34 (as built); the BA apex is
# 0.12 m lower, 0.11 m SE and 0.17 m further out than roof_3d's, and the aerial's white rake trim lies 0.10-0.13 m
# outside the FG polygon: the FG block wants a re-solve (apex ~7.61, centre line ~0.13 m SE, rake overhang ~0.75)
# together with its valleys / junction into swf_a, swf_b and bc_n -- then this infill and the twin window follow it.
FG_BEAM = (6.455, 6.545)
FG_BEAM_OUT = 0.05
FG_BOARD = 0.12              # inner rake board's face, down from the rake soffit
FG_BOARD_OUT = 0.035
FG_LOUVRE = 0.05


def _wall_ring(geo, ring, z0, planes, storey, outer=True, log=None, porch=None):
    """porch: plan of the front porch floor -- a ground-storey wall facing it (the probe 0.3 m out of the wall's middle
    half inside it) is WALL_PORCH, the walls under the front porch roof (the looks tint only those)."""
    ring = np.asarray(ring, float)
    cw = not Polygon(ring).exterior.is_ccw
    if cw == outer:
        ring = ring[::-1]                # counter-clockwise outer rings: wall() normals (right of a -> b) face out
    for i in range(len(ring)):
        a, b = ring[i], ring[(i + 1) % len(ring)]
        r, n, L = _frame(a, b)
        if L < 0.05:
            continue
        holes, items = [], []
        for op in OPENINGS:
            kind, st, pt, zs, w, h = op[:6]
            if st != storey:
                continue
            if zs is None:
                zs = garage_sill()
            v = np.asarray(pt, float) - a
            s, dist = float(v @ r[:2]), float(v @ n[:2])
            if abs(dist) < 0.45 and w / 2 + 0.05 < s < L - w / 2 - 0.05:
                holes.append((s - w / 2, zs, s + w / 2, zs + h))
                items.append((op, s - w / 2, zs))
        mat = WALL
        if porch is not None and L > 0.3:
            probe = [Point(*(a + (b - a) * f + n[:2] * 0.3)) for f in (0.3, 0.5, 0.7)]
            if sum(porch.contains(q) for q in probe) >= 2:
                mat = WALL_PORCH
        # (round 5b: the front gable's wall is grey shingle all the way up -- what read as a taupe field above its
        # beam is the louvre infill, gable_trim / fg_infill)
        wall(geo, mat, a, b, z0, planes, holes=holes, reveal_mat=TRIM, reveal=0.07)
        for op, s0, zs in items:
            kind, st, pt, _, w, h = op[:6]
            kw = op[6] if len(op) > 6 else {}
            o = np.array([a[0], a[1], zs]) + r * s0
            if kind == 'win':
                window(geo, o, r, n, w, h, **kw)
            elif kind == 'door':
                door(geo, o, r, n, w, h, **kw)
            elif kind == 'garage':
                garage_door(geo, o, r, n, w, h)
            if log is not None:
                log.append(op)


def walls(geo, fp, planes):
    p1 = [p['rp'] for p in planes if p['src']['storey'] == 1]
    p2 = [p['rp'] for p in planes if p['src']['storey'] == 2]
    slabs = []
    done = []
    # round 6: the upper storey's underside is a painted white ceiling wherever it is seen (the recess, the BG patio,
    # the court: p23 / p21), not shingle; over the recess and the BG patio's west part it is REAR_CEIL (flush with the
    # header on the NE column's line), elsewhere Z2 - SLAB_T.  The raised part reaches 0.06 m past the ground walls round
    # it, so those walls rise to it (roof_underside takes the lowest slab over a point)
    hi_zone = fp['rear_open'].intersection(box(-40, -40, BG_X_WALL + 0.06, 40)).buffer(0.06, join_style=2)
    S = fp['U'].union(box(BG_X_WALL - 0.1, BG_Y[0] - 0.1, BG_X_POST + 0.1, BG_Y[1] + 0.1))
    for part, zb in ((S.difference(hi_zone), Z2 - SLAB_T), (S.intersection(hi_zone), REAR_CEIL)):
        for g in _rings(part, 0.05):
            ring = np.array(g.exterior.coords)[:-1]
            slabs.append(RoofPlane('slab', np.c_[ring, np.full(len(ring), Z2)], thickness=Z2 - zb))
    for g in _rings(fp['U']):
        gin = g.buffer(-0.015, join_style=2)
        for part, zb, side in ((gin.difference(hi_zone), Z2 - SLAB_T, WALL), (gin.intersection(hi_zone), REAR_CEIL, TRIM)):
            for q in _rings(part, 0.02):
                geo.extrude(side, np.array(q.exterior.coords)[:-1], zb, Z2, cap_top=False, mat_bottom='soffit_white')
        _wall_ring(geo, np.array(g.exterior.coords)[:-1], Z2, p2, 'u', log=done)
        for hh in g.interiors:
            _wall_ring(geo, np.array(hh.coords)[:-1], Z2, p2, 'u', outer=False, log=done)
    porch = unary_union(porch_floor_plan(fp)).buffer(0.05)
    for g in _rings(fp['G']):
        _wall_ring(geo, np.array(g.exterior.coords)[:-1], Z_BASE, p1 + slabs, 'g', log=done, porch=porch)
        for hh in g.interiors:
            _wall_ring(geo, np.array(hh.coords)[:-1], Z_BASE, p1 + slabs, 'g', outer=False, log=done, porch=porch)
    missing = [op for op in OPENINGS if op not in done]
    for op in missing:
        print('house: opening not placed', op[:3])
    return p1, p2


# =====================================================================================================================
# rear: balcony gable BG, the recess under NC, the north porch NCP, the court, the patio wing PB
# =====================================================================================================================
def _steps(geo, band, z_top, n=2, go=0.35, foot=None, nose=0.03):
    """n steps down from a floor at z_top: band(k0, k1) = the plan polygon of the strip k0..k1 metres out of the floor's
    edge.  Stone-veneer risers under bluestone treads (p20 / frame 137200: tan stone faces, blue-grey treads), equal
    risers down to the terrain at `foot` (a plan point at the foot)."""
    zg = float(plan.ground_z(*foot)) if foot is not None else 0.0
    rise = (z_top - zg) / (n + (0 if foot is not None else 0))
    for i in range(1, n + 1):
        zi = z_top - i * rise
        if zi <= zg + 0.02:
            break
        g = band((i - 1) * go, i * go)
        ring = np.array(g.exterior.coords)[:-1]
        geo.extrude('stone_veneer', ring, zg - 0.30, zi - 0.05, cap_top=False)
        t = band((i - 1) * go - 0.01, i * go + nose)
        geo.extrude('bluestone', np.array(t.exterior.coords)[:-1], zi - 0.05, zi)


def _rear_column(geo, x, y, z0, z1, s, plinth=0.28, cap_mat=TRIM):
    """PB / recess column: a plinth ~0.06 wider than the shaft, a square shaft and a stepped capital (p20 / p23)."""
    h = s / 2
    geo.box(TRIM, (x - h - 0.06, y - h - 0.06, z0 - 0.02), (x + h + 0.06, y + h + 0.06, z0 + plinth), 'xXyYZ')
    geo.box(TRIM, (x - h - 0.025, y - h - 0.025, z0 + plinth), (x + h + 0.025, y + h + 0.025, z0 + plinth + 0.05), 'xXyYZ')
    geo.box(TRIM, (x - h, y - h, z0 + plinth + 0.05), (x + h, y + h, z1 - 0.17), 'xXyY')
    geo.box(cap_mat, (x - h - 0.03, y - h - 0.03, z1 - 0.17), (x + h + 0.03, y + h + 0.03, z1 - 0.09), 'xXyYz')
    geo.box(cap_mat, (x - h - 0.07, y - h - 0.07, z1 - 0.09), (x + h + 0.07, y + h + 0.07, z1), 'xXyYz')


BG_FRIEZE = (0.12, 0.34)                 # the gable's frieze beam: top over the gable's eave, depth (p21, checker r3:
#                                          the white band at v 662-686 = z 6.29-6.63; it was 0.30 lower)
BG_COLLAR_Z = 7.03                       # the collar's underside (p21: on the photo's band within ~2 px)
# the louvred vent's frame (p21, in the gable's plane): outside 2 x 1.45 wide on the collar, its rakes at 31 deg (slope
# 0.60), its apex on the soffit line (z 7.85-7.90).  The model's soffit at the gable face lies 0.15 (apex) - 0.3 m (sides)
# lower than the photo's (roof pitch 27 deg from the solve against a ~24 deg soffit line in p21), so the frame keeps the
# photo's slope and apex-on-the-soffit and its width follows: 2 x 1.22 m, a shingle margin round it as in the photo
BG_VENT_SLOPE = 0.60


def _pb_column(geo, x, y, z0, z1, s, base=0.30, cap=0.10):
    """PB colonnade column (round 3 rear, checker r3): a plain square base block ~0.30 tall and 0.10 wider than the
    shaft (137200 / 154700: base top at z 0.73-0.75 over the floor's 0.44; p20 / p21), a square shaft and a plain cap
    block under the beam (no stepped capital, no tall plinth)."""
    h = s / 2
    geo.box(TRIM, (x - h - 0.05, y - h - 0.05, z0 - 0.02), (x + h + 0.05, y + h + 0.05, z0 + base), 'xXyYZ')
    geo.box(TRIM, (x - h, y - h, z0 + base), (x + h, y + h, z1 - cap), 'xXyY')
    geo.box(TRIM, (x - h - 0.04, y - h - 0.04, z1 - cap), (x + h + 0.04, y + h + 0.04, z1), 'xXyYz')


def bg_gable_infill(geo, xp, y0, y1, zh, p2):
    """The balcony gable's face (p21 / frame 137200): a shingle panel set 0.10 m back behind the frieze beam (built by
    rear()), and in it a triangular LOUVRED VENT in a cream frame -- its bottom rail is the 'collar' (underside z 7.03),
    two rakes parallel to the bargeboards up to an apex just under them, a wide king post, dark louvres in the triangle
    (p21 at ~62 px / m: trim ~0.10, king post ~0.20; the frame's size: BG_VENT_SLOPE; round 3 rear)."""
    ym = (y0 + y1) / 2
    zc = BG_COLLAR_Z
    a, b = np.array([xp - 0.10, y0 - 0.3]), np.array([xp - 0.10, y1 + 0.3])
    # round 5 (roof_details' check): the panel's top is the GABLE's underside only (bg_n / bg_s); its ends past the
    # gable's valleys had taken the core roof behind (z 7.8) and stood 0.9-1.2 m through the bg roof and an a4 module
    L = float(b[1] - a[1])
    ss = np.linspace(0.0, L, 121)
    zz = []
    for s_ in ss:
        q = a + (b - a) * min(max(s_, 0.02), L - 0.02) / L
        z_ = roof_underside(p2, q[0], q[1], zh)
        zz.append(zh if z_ is None else z_)
    zz = np.array(zz)
    top = np.c_[ss, zz]
    keep = [0] + [i for i in range(1, len(ss) - 1) if abs(zz[i - 1] + zz[i + 1] - 2 * zz[i]) > 1e-4] + [len(ss) - 1]
    P = lambda s_, z_: np.array([a[0], a[1] + s_, z_])                 # noqa: E731
    geo.poly(WALL, [P(0, zh), P(L, zh)] + [P(ss[i], zz[i]) for i in reversed(keep)], uv_u=np.array([0, 1.0, 0]),
             uv_o=P(0, 0.0))                                           # the shingle panel
    zk = float(np.max(top[:, 1])) - 0.02                              # the frame's outside apex: under the soffit
    hw = (zk - zc) / BG_VENT_SLOPE                                     # its outside half width on the collar
    t = 0.10                                                           # trim width
    xf = xp - 0.06                                                     # trim: 0.08 proud of the panel
    slope = (zk - zc) / hw
    k_in = t * np.sqrt(1 + slope ** 2) / slope                         # the rakes' inside, along the bottom
    hi = hw - k_in - t / slope                                         # inside half width at the rail's top
    zi = zk - t * np.sqrt(1 + slope ** 2)                              # inside apex
    A, B = (np.array([xp - 0.09, ym + sd * hi, zc + t]) for sd in (-1, 1))
    C = np.array([xp - 0.09, ym, zi])
    geo.poly('vent_louvre', [A, B, C])                                 # the dark field, 1 cm proud of the panel
    n_sl = max(3, int((zi - zc - t) / 0.10))
    for i in range(1, n_sl):
        f = i / n_sl
        z = zc + t + (zi - zc - t) * f
        w = hi * (1 - f)
        geo.prism('vent_louvre', [(-0.012, -0.012), (0.012, -0.012), (0.012, 0.012), (-0.012, 0.012)],
                  (xp - 0.075, ym - w, z), (xp - 0.075, ym + w, z), up=(0, 0, 1.0), cap=False)       # louvre slats
    sec = [(-t / 2, -0.04), (t / 2, -0.04), (t / 2, 0.04), (-t / 2, 0.04)]
    geo.prism(TRIM, [(-0.04, -t / 2), (0.04, -t / 2), (0.04, t / 2), (-0.04, t / 2)],
              (xf, ym - hw, zc + t / 2), (xf, ym + hw, zc + t / 2), up=(0, 0, 1.0))            # bottom rail = collar
    for sd in (-1, 1):                                                 # the rakes, from the rail's ends to the apex
        z0 = zc + t / 2                                                # starts inside the rail: no tip below it
        p0 = np.array([xf, ym + sd * (hw - t / (2 * slope) * np.sqrt(1 + slope ** 2) - (z0 - zc) / slope), z0])
        p1 = np.array([xf, ym, zk - t / 2 * np.sqrt(1 + slope ** 2)])
        geo.prism(TRIM, sec, p0, p1, up=(1.0, 0, 0))
    geo.prism(TRIM, [(-0.09, -0.04), (0.09, -0.04), (0.09, 0.04), (-0.09, 0.04)],
              (xf, ym, zc + t), (xf, ym, zi + 0.02), up=(1.0, 0, 0))                          # king post


def rear(geo, fp, planes, eaves):
    p2 = [p['rp'] for p in planes if p['src']['storey'] == 2]
    y0, y1 = BG_Y
    xp, xw = BG_X_POST, BG_X_WALL
    zf = Z2 + 0.12                                              # balcony floor
    # balcony floor + its cream fascia band, posts below and above, header beams, the gable face
    geo.box('bluestone', (xw - 0.05, y0 - 0.14, zf - 0.06), (xp + 0.14, y1 + 0.14, zf))
    geo.box(TRIM, (xw - 0.05, y0 - 0.20, zf - 0.60), (xp + 0.20, y1 + 0.20, zf - 0.06), 'xXyYz')      # p21: ~0.55 deep
    zh = eaves['balcony_gable_2st'] + BG_FRIEZE[0]                  # the frieze's top (p21: 6.63)
    zd = zh - BG_FRIEZE[1]                                           # its underside = the upper posts' heads (6.29)
    for y in (y0, y1):
        column_sq(geo, xp, y, PATIO_FLOOR, zf - 0.60, s=0.42)             # p21 / frame 134000: 0.40-0.45
        column_sq(geo, xp, y, zf, zd, s=0.38)
        beam(geo, (xw, y), (xp, y), zd, zh, t=0.22)
        railing(geo, (xw, y), (xp, y), zf, h=1.0, inset=0.13)          # p21: cap ~0.96 over the floor, 0.17 m pitch
    beam(geo, (xp, y0), (xp, y1), zd, zh, t=0.24, e0=0.45, e1=0.45)   # frieze across the gable
    railing(geo, (xp, y0), (xp, y1), zf, h=1.0, inset=0.13)
    bg_gable_infill(geo, xp, y0, y1, zh, [p['rp'] for p in planes if p['src']['id'] in ('bg_n', 'bg_s')])
    for y, sd in ((y0, -1), (y1, 1)):
        knee_brace(geo, (xp + 0.12, y, zh - 0.92), (1, 0, 0), (0, sd, 0), size=0.78)
    # BG patio: two risers down to the deck along its east edge (frame 137200)
    ya, yb = y0 - 0.35, y1 + 0.35
    _steps(geo, lambda k0, k1: box(BG_X_EDGE + k0, ya - k1 * 0, BG_X_EDGE + k1, yb), PATIO_FLOOR,
           foot=(BG_X_EDGE + 0.9, (ya + yb) / 2))
    # the NC dining recess: two risers in front of the table (p21); its header is built with the north porch's column
    zb = Z2 - SLAB_T
    _steps(geo, lambda k0, k1: box(NC_EDGE + k0, NC_STEPS[0], NC_EDGE + k1, NC_STEPS[1]), PATIO_FLOOR,
           foot=(NC_EDGE + 0.9, sum(NC_STEPS) / 2))
    # the court: beam and column
    (ax, ay), (bx, by) = DIAG
    cc = (ax + 0.25, ay - 0.25)
    column_sq(geo, cc[0], cc[1], PB_FLOOR, zb, s=0.30, ang=np.pi / 4)
    beam(geo, DIAG[0], DIAG[1], zb - 0.10, Z2, t=0.24, e1=-0.45)      # stops short of the PB roof at the far end
    beam(geo, cc, (xp, y0), zb - 0.05, Z2, t=0.20)
    # patio wing PB: a two-bay colonnade along its pool side and down its east side (round 3 rear), floor, steps
    zb0, zb1 = PB_BEAM
    for x, y, sz in PB_COLS:
        _pb_column(geo, x, y, PB_FLOOR, zb0, sz)
    ne, nw = PB_COLS
    beam(geo, ne[:2], nw[:2], zb0, zb1, t=0.30, e0=0.30, e1=0.10)
    beam(geo, ne[:2], (ne[0], PB_ROOM[3]), zb0, zb1, t=0.30, e0=0.30, e1=0.0)
    for key, zf_ in (('patio_pb', PB_FLOOR), ('patio_bg', PATIO_FLOOR)):
        for g in _rings(fp[key], 0.3):
            geo.extrude('stone_veneer', np.array(g.exterior.coords)[:-1], zf_ - 0.9, zf_, mat_top='bluestone',
                        cap_bottom=False)
    xe, yn = PB_STEP_X[1], PB_STEP_Y[1]                         # the floor's NE corner
    _steps(geo, lambda k0, k1: unary_union([box(PB_STEP_X[0], yn + k0, xe + k1, yn + k1),
                                            box(xe + k0, PB_STEP_Y[0], xe + k1, yn + k1)]),
           PB_FLOOR, foot=(xe + 0.9, yn + 0.9))
    # the court (in front of its doors on the set-back diagonal wall): two risers down its NE edge (137200)
    (cx_, cy_), cw = COURT_STEPS
    al, m = np.array([-0.7071, 0.7071]), np.array([0.7071, 0.7071])
    c0 = np.array([cx_, cy_])
    _steps(geo, lambda k0, k1: Polygon([c0 - al * cw / 2 + m * k0, c0 + al * cw / 2 + m * k0,
                                        c0 + al * cw / 2 + m * k1, c0 - al * cw / 2 + m * k1]),
           PB_FLOOR, foot=tuple(c0 + m * 0.9))
    # the PB east door's stoop (sill 0.25 over the terrain at ~-0.09): a landing and one step
    dy = -17.15
    xd = PB_ROOM[2]
    zl = 0.22
    geo.extrude('stone_veneer', [(xd - 0.05, dy - 0.70), (xd + 0.85, dy - 0.70), (xd + 0.85, dy + 0.70),
                                 (xd - 0.05, dy + 0.70)], zl - 0.6, zl - 0.05, cap_top=False)
    geo.extrude('bluestone', [(xd - 0.05, dy - 0.72), (xd + 0.88, dy - 0.72), (xd + 0.88, dy + 0.72),
                              (xd - 0.05, dy + 0.72)], zl - 0.05, zl)
    _steps(geo, lambda k0, k1: box(xd + 0.85 + k0, dy - 0.70, xd + 0.85 + k1, dy + 0.70), zl, n=1,
           foot=(xd + 1.6, dy))
    # north porch NCP: its NE corner column (p21 / p28 / frames 153500 / 156500), its floor
    # round 3 rear: the porch is only the bay east of the bump-out (NC_BUMP): its one column, beams to the walls
    # round 6 (judge r1, p23): ONE header of one depth from the column west to the bump-out and south along the recess's
    # open side (it was a 0.26 stub to y 5.60, then a separate beam under the upper wall at x -11.0 with sky between);
    # a flat white ceiling on the beams' tops over the porch bay inside the column line, level with the recess's
    # (as the front porch: porch_soffit); the capital a taupe cove (p23)
    za, zt = NC_HDR
    _rear_column(geo, NC_COL[0], NC_COL[1], plan.NCP_FLOOR, za, NC_COL_S, cap_mat=TAUPE)
    beam(geo, NC_COL, (NC_BUMP[2] + 0.02, NC_COL[1]), za, zt, t=0.24, e0=0.12, e1=0.0)
    beam(geo, NC_COL, (NC_COL[0], BG_Y[1] + 0.20), za, zt, t=0.24, e0=0.12, e1=0.0)
    # the porch's flat ceiling, flush with the recess ceiling (REAR_CEIL = zt) it continues (p23: one white plane)
    # (it runs 4 cm in under the slab -- whose edge ends 1.5 cm short of NC_Y_N -- so no slit lets the sun through,
    # 2 mm under the slab's underside so the two do not fight)
    geo.extrude('soffit_white', [(NC_BUMP[2], NC_Y_N - 0.04), (NC_COL[0], NC_Y_N - 0.04), (NC_COL[0], NC_COL[1]),
                                 (NC_BUMP[2], NC_COL[1])], zt - 0.002, zt + 0.04, cap_top=False)
    xe = NC_COL[0] + NC_COL_S / 2 + 0.15
    xw = NC_BUMP[2] - 0.05
    geo.extrude('bluestone', [(xw, NC_Y_N), (xe, NC_Y_N), (xe, NC_COL[1] + 0.40), (xw, NC_COL[1] + 0.40)],
                plan.NCP_FLOOR - 0.9, plan.NCP_FLOOR)
    # stone-clad section at the north end of PB's east face (p28 / p18 / frame 137200)
    x1 = PB_ROOM[2]
    geo.box('stone_veneer', (x1 - 0.2, PB_ROOM[3] - 1.5, -0.4), (x1 + 0.06, PB_ROOM[3] + 0.06, zb0 - 0.02), 'XyY')


# =====================================================================================================================
# porches
# =====================================================================================================================
def _outer_edges(poly, closed, tol=0.35):
    """Edges of a porch footprint that do not run along the closed house (the open sides)."""
    out = []
    ring = np.array(poly.exterior.coords)[:-1]
    if Polygon(ring).exterior.is_ccw:
        ring = ring[::-1]
    for i in range(len(ring)):
        a, b = ring[i], ring[(i + 1) % len(ring)]
        if np.linalg.norm(b - a) < 0.4:
            continue
        if closed.distance(Point((a + b) / 2)) > tol:
            out.append((a, b))
    return out


def porch_auto(geo, poly, closed, z_floor, eave_z, craft=True, rail=False, span=3.2, skip=None):
    """A roof on columns: columns at the ends of every open edge and every ~span metres, a box beam, the floor
    (stone skirt, bluestone top).  skip: a plan region whose columns / beams are built elsewhere."""
    top = (COL_TOP + BEAM_H) if craft else eave_z - 0.24
    seen = []
    for a, b in _outer_edges(poly, closed):
        r, n, L = _frame(a, b)
        if skip is not None and skip.contains(Point((a + b) / 2)):
            continue
        k = max(1, int(round(L / span)))
        pts = [a + (b - a) * t for t in np.arange(k + 1) / k]
        ang = float(np.arctan2(r[1], r[0]))
        for p in pts:
            if closed.distance(Point(p)) < 0.5 or any(np.linalg.norm(p - q) < 0.6 for q in seen):
                continue
            seen.append(p)
            if skip is not None and skip.contains(Point(p)):
                continue
            if craft:
                column_craft(geo, p[0], p[1], z_floor, COL_TOP, ang, ground=plan.ground_z(p[0], p[1]))
            else:
                column_sq(geo, p[0], p[1], z_floor, top - 0.30, ang=ang)
        beam(geo, a, b, COL_TOP if craft else top - 0.30, top, t=0.30 if craft else 0.26)
        if rail:
            for i in range(k):
                railing(geo, pts[i], pts[i + 1], z_floor, inset=0.32)
    g = np.array(poly.exterior.coords)[:-1]
    zg = float(np.min(plan.ground_z(g[:, 0], g[:, 1])))
    geo.extrude('stone_veneer', g, min(zg, z_floor - 0.5) - 0.3, z_floor, mat_top='bluestone', cap_bottom=False)
    return seen


def front_columns():
    """The wraparound porch's columns on its street sides (p01 through the fitted camera): west run, SW corner, the
    bend left of the entry, the two entry columns, and their mirror images about the entry's axis; then the south and
    east legs (aerial: the porch roof runs on round the south wing to the patio wing's south wall; column line 1 m
    inside the eave like the front, even bays; p18 sees the east leg's three shafts)."""
    M, t, n, half, eave = entry_frame()
    c = M[0] - M[1]
    mir = lambda q: (q[1] + c, q[0] - c)                              # noqa: E731  (reflection in the entry's axis)
    xw, ys = COL_X_W, COL_Y_S
    west = [(xw, ys + COL_BAY_W * k) for k in (3, 2, 1)]            # p01: 3 + the corner, 3.0 m bays
    sw, bl = (xw, ys), (-18.67, ys)                                  # bl: p01 / hero bearings onto the south line
    el, er = tuple(M - t * 1.25 + n * 0.6), tuple(M + t * 1.25 + n * 0.6)
    se0 = mir((COL_X_MIRROR, ys))
    south = [(x, se0[1]) for x in np.linspace(se0[0], COL_X_E, 4)[1:]]
    # round 3 rear (checker r3): p18 shows the east leg with THREE shafts -- the SE corner, one midway and one at its
    # north end under the eave corner it shares with PB (p18 u ~563 / ~678 / ~783); even bays from the corner to y -18.4
    east = [(COL_X_E, float(y)) for y in np.linspace(se0[1], EAST_LEG_END, 3)[1:]]
    return west + [sw, bl, el, er, mir(bl), se0] + south + east


COL_X_E = -6.60                          # east leg's column line (eave -5.6)
EAST_LEG_END = -18.40                    # its northernmost column, 0.5 m short of PB's south wall (p18)
PORCH_END_N = (-19.2, COL_Y_N)           # the west leg's north end: the beam returns to the west wall (x -19.16) here
PORCH_END_E = (COL_X_E, PB_ROOM[1])      # the east leg ends on the patio wing's south wall
FLOOR_OUT = 0.10                         # porch floor edge outside the column line
SLAB_EDGE = 0.08                         # the bluestone floor slab's edge over the stone skirt
ENTRY_EDGE = 0.60 - FLOOR_OUT            # floor edge at the entry, metres inside the gable's outer eave line M


def porch_floor_plan(fp=None):
    """Plan of the wraparound porch floor: everything between the column line (+ FLOOR_OUT) and the ground-storey
    walls, from the west leg's north end round the entry, the south wing and the east leg to the patio wing."""
    cols = front_columns()
    line = [PORCH_END_N] + cols + [PORCH_END_E]
    # close through the house (anchors inside the ground outline G): only the part outside the walls is floor
    inner = [(COL_X_E, -17.0), (-11.0, -17.0), (-14.5, -15.5), (-18.5, -12.0), (-18.5, COL_Y_N)]
    P = Polygon(line + inner).buffer(0)
    if P.geom_type != 'Polygon':
        P = max(P.geoms, key=lambda g: g.area)
    G = (fp or footprints(_planes()))['G']
    # the west leg's north end and the east end stay square: buffer, then cut back at both ends
    f = P.buffer(FLOOR_OUT, join_style=2).difference(G.buffer(-0.12, join_style=2))
    f = f.intersection(box(-30.0, -30.0, COL_X_E + FLOOR_OUT, COL_Y_N + FLOOR_OUT))
    parts = [g for g in _rings(f, 0.5)]
    return parts


def porch_floor(geo, fp):
    """The floor slab (bluestone, its dark edge ~8 cm, 4 cm proud) straight on the stone skirt, which runs down into the
    ground (plan.ground_z along its edge).  Hero / p01 (round 3): no cream fascia under the slab -- the railing's wide
    bottom rail, a dark bluestone edge, then the ledgestone."""
    zf = PORCH_FLOOR
    for g in porch_floor_plan(fp):
        ring = np.array(g.exterior.coords)[:-1]
        holes = [np.array(h.coords)[:-1] for h in g.interiors]
        zg = float(np.min(plan.ground_z(ring[:, 0], ring[:, 1])))
        geo.extrude('stone_veneer', ring, zg - 0.35, zf - SLAB_EDGE, holes=holes, cap_top=False, cap_bottom=False)
        gn = g.buffer(0.04, join_style=2)
        geo.extrude(TREAD, np.array(gn.exterior.coords)[:-1], zf - SLAB_EDGE, zf,
                    holes=[np.array(h.coords)[:-1] for h in gn.interiors])


def front_porch(geo, eaves):
    M, t, n, half, eave = entry_frame()
    cols = front_columns()
    zf = PORCH_FLOOR
    top = COL_TOP + BEAM_H
    corners = (3, 4, 7, 8, 11)
    for i, q in enumerate(cols):
        a, b = cols[max(i - 1, 0)], cols[min(i + 1, len(cols) - 1)]
        ang = float(np.arctan2(b[1] - a[1], b[0] - a[0])) if i not in corners else 0.0
        if i in (5, 6):                     # the entry pair stands square to the gable (hero / v27400), not to its neighbours
            ang = float(np.arctan2(t[1], t[0]))
        column_craft(geo, q[0], q[1], zf, COL_TOP, ang, ground=plan.ground_z(q[0], q[1]))
    line = [PORCH_END_N] + cols + [PORCH_END_E]                     # both ends return to a wall
    for i in range(len(line) - 1):
        a, b = line[i], line[i + 1]
        beam(geo, a, b, COL_TOP, top, t=0.30)
        if i != 6 and 0 < i < len(line) - 2:                        # no railing across the steps / at the wall returns
            railing(geo, a, b, zf, inset=0.31, **FRONT_RAIL)
    railing(geo, cols[-1], PORCH_END_E, zf, inset=0.31, **FRONT_RAIL)   # east leg: railed up to the patio wing
    # entry: box beam under the pediment; the stair (4 risers) and its two rails with a panelled newel at each foot
    el, er = np.array(cols[5]), np.array(cols[6])
    beam(geo, el, er, COL_TOP, top, t=0.34)
    entry_stair(geo, M, t, n, zf)


ENTRY_WALK = plan.FRONT_WALK              # the walk at the stair's foot (-0.24: 4 risers of 0.13 from the floor 0.28; hero, ground r5)
STAIR_GO = 0.32                          # tread going
STAIR_HW = (-1.34, 1.32)                 # stair body / treads, along t from the gable's axis M (under both rails)
STAIR_TREAD = 0.065                      # bluestone tread slab over the recessed ledgestone riser (hero)
STAIR_NOSE = 0.03
NEWEL_T = (-1.37, 1.32)                  # newel centres along t (v27400 / hero: the stair is centred on the door, t -0.05;
                                         # round 5b: the BA hero puts the left body 6 px, the right ~20 px right of r5's)
NEWEL_N = 1.05                           # newel centres, metres out from the floor's nosing
NEWEL_W = 0.43                           # panelled body (hero 103 px at 240 px/m)
NEWEL_CAP = (0.87, 0.95, 1.06)           # cap slab underside / top, hipped cap apex (p01 / hero rays; v27400 apex)
RAIL_T = (-1.27, 1.25)                   # stair rails along t (on the entry piers' line; they land on the newels' inner half)
RAIL_TOP = (1.19, 1.08)                  # cap-board top at the pier's face (under its cap slab) / at the newel's back
                                         # (v27400: the rail runs from the newel's cap up to the pier slab's underside)


def _newel(geo, q, t3, n3, zb, z_walk):
    """Panelled square newel (v27400 / hero): a bluestone plinth on the walk, a cream body with a recessed panel on every
    face (corner boards, a base and a frieze band), a cap slab and a low hipped (pyramid) cap."""
    o = np.array([q[0], q[1], 0.0])
    up = (0, 0, 1)
    h = NEWEL_W / 2
    z0, zc, zt, za = z_walk + 0.10, NEWEL_CAP[0], NEWEL_CAP[1], NEWEL_CAP[2]
    geo.obox(TREAD, o, t3, n3, up, (-0.25, -0.25, zb), (0.25, 0.25, z0), 'xXyYZ')
    geo.obox(TRIM, o, t3, n3, up, (-h + 0.015, -h + 0.015, z0), (h - 0.015, h - 0.015, zc), 'xXyY')   # recessed panels
    geo.obox(TRIM, o, t3, n3, up, (-h, -h, z0), (h, h, z0 + 0.16), 'xXyY')                            # base band
    geo.obox(TRIM, o, t3, n3, up, (-h, -h, zc - 0.13), (h, h, zc), 'xXyYz')                           # frieze band
    k = 0.075
    for sx in (-1, 1):
        for sy in (-1, 1):
            xa, xb = sorted((sx * h, sx * (h - k)))
            ya, yb = sorted((sy * h, sy * (h - k)))
            geo.obox(TRIM, o, t3, n3, up, (xa, ya, z0 + 0.16), (xb, yb, zc - 0.13), 'xXyY')
    geo.obox(TRIM, o, t3, n3, up, (-0.26, -0.26, zc), (0.26, 0.26, zt))                               # cap slab
    c = [o + t3 * sx * 0.24 + n3 * sy * 0.24 + (0, 0, zt) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    apex = o + (0, 0, za)
    for i in range(4):
        geo.poly(TRIM, [c[i], c[(i + 1) % 4], apex])


def entry_stair(geo, M, t, n, zf):
    """The entry stair under the gable (hero / v27400, round 3c): 4 equal risers from the porch floor down to the walk,
    each step a bluestone tread slab (6.5 cm, 3 cm nosing) over a ledgestone riser body set back under it; the bodies run
    down into the ground.  A rail each side from the entry pier's face (cap top under the pier's cap slab) down onto the
    newel at the foot: cap board 0.14 wide, top and bottom rails, square balusters as the porch railing."""
    t3, n3 = np.array([t[0], t[1], 0.0]), np.array([n[0], n[1], 0.0])
    up = (0, 0, 1)
    edge = M + n * (ENTRY_EDGE - 0.04)                               # the porch floor's nosing under the gable
    eo = np.array([edge[0], edge[1], 0.0])
    zfoot = float(plan.ground_z(*(edge - n * 1.30)))
    zb = min(plan.FRONT_WALK, zfoot, ENTRY_WALK) - 0.3
    rise = (zf - ENTRY_WALK) / 4
    t0, t1 = STAIR_HW
    for k in range(1, 4):
        ztop = zf - rise * k
        front = -STAIR_GO * k
        back = front + STAIR_GO + 0.06                               # under the step above (the first: into the skirt)
        geo.obox('stone_veneer', eo, t3, n3, up, (t0, front, zb), (t1, back, ztop - STAIR_TREAD), 'xXyY')
        geo.obox(TREAD, eo, t3, n3, up, (t0 - STAIR_NOSE, front - STAIR_NOSE, ztop - STAIR_TREAD),
                 (t1 + STAIR_NOSE, back - 0.04, ztop))
    nb = -NEWEL_N + NEWEL_W / 2                                      # the newel's back face
    for tn in NEWEL_T:
        _newel(geo, edge + t * tn - n * NEWEL_N, t3, n3, zb, ENTRY_WALK)
    # rails: pier face (the entry piers stand 0.17 m outside the nosing) -> newel back face, run 0.10 into the newel
    na = 0.60 - 0.31 - (ENTRY_EDGE - 0.04)                           # pier face, along n from the nosing (-0.17)
    nz = nb - 0.10
    slope = (RAIL_TOP[1] - RAIL_TOP[0]) / (nb - na)
    ztop = lambda v: RAIL_TOP[0] + slope * (v - na)                  # noqa: E731
    nose = lambda v: zf + rise * v / STAIR_GO                        # noqa: E731  (the treads' nosing line)
    zbot = lambda v: nose(v) + 0.10                                  # noqa: E731  (bottom rail underside)
    for tr in RAIL_T:
        P = lambda v, z: eo + t3 * tr + n3 * v + (0, 0, z)           # noqa: E731
        ni = na + 0.05                                               # into the pier
        geo.prism(TRIM, [(-0.07, -0.035), (0.07, -0.035), (0.07, 0.0), (-0.07, 0.0)], P(ni, ztop(ni)), P(nz, ztop(nz)),
                  up=up)                                             # cap board
        geo.prism(TRIM, [(-0.04, -0.11), (0.04, -0.11), (0.04, -0.035), (-0.04, -0.035)], P(ni, ztop(ni)),
                  P(nz, ztop(nz)), up=up)                            # top rail
        geo.prism(TRIM, [(-0.04, 0.0), (0.04, 0.0), (0.04, 0.08), (-0.04, 0.08)], P(ni, zbot(ni)), P(nb, zbot(nb)),
                  up=up)                                             # bottom rail
        L = na - nb
        m = max(1, int(round(L / FRONT_RAIL['gap'])))
        hb = FRONT_RAIL['bw'] / 2
        for i in range(m):
            v = na - (i + 0.5) * L / m
            geo.obox(TRIM, eo, t3, n3, up, (tr - hb, v - hb, zbot(v) + 0.06), (tr + hb, v + hb, ztop(v) - 0.10), 'xXyY')


def porch_soffit(geo, fp, planes):
    """Under the wraparound porch roof (p01 / hero): a flat cream ceiling at the beam top inside the column line, the
    beam's face carried up to the sloped soffit outside it (the frieze), and exposed rafter tails under the soffit
    between the beam and the eave (heavy shaped ends under the gutter at 0.80 m centres: p01 on the west eave 0.77-0.94,
    mean 0.81, the first ~0.15 m from the hip corner; hero on the front eave 0.79-0.80 -- round 3b, were 0.34-0.45)."""
    top = COL_TOP + BEAM_H
    for g in porch_floor_plan(fp):
        gc = g.buffer(0.05, join_style=2)
        geo.extrude('soffit_white', np.array(gc.exterior.coords)[:-1], top - 0.03, top,
                    holes=[np.array(h.coords)[:-1] for h in gc.interiors], cap_top=False)
    p1 = [p['rp'] for p in planes if p['src']['storey'] == 1]
    cols = front_columns()
    line = [PORCH_END_N] + cols + [PORCH_END_E]
    for i in range(len(line) - 1):
        if i == 6:                                                    # the entry: under the pediment
            continue
        a, b = np.asarray(line[i], float), np.asarray(line[i + 1], float)
        r, n, L = _frame(a, b)
        o = n[:2] * 0.151
        a2, b2 = a + o - r[:2] * 0.15, b + o + r[:2] * 0.15
        prof = wall_top(p1, a2, b2, top - 0.01, default=top - 0.01)     # no roof over it: no frieze
        L2 = float(np.linalg.norm(b2 - a2))
        P3 = lambda s_, z_: np.array([a2[0], a2[1], 0.0]) + r * s_ + np.array([0, 0, z_])     # noqa: E731
        ring = [P3(0, top - 0.01), P3(L2, top - 0.01)] + [P3(s_, min(z_, top + 0.55)) for s_, z_ in reversed(prof)]
        geo.poly(TRIM, ring)
    # rafter tails along the porch eaves (not the diagonal entry leg: the pediment's beam is there)
    line_ls = LineString([tuple(q) for q in line])
    for p in planes:
        src = p['src']
        if src.get('block') != 'porch_1st' or src.get('id') in ('swp', 'entry_gable') or 'edges' not in src:
            continue
        rp = p['rp']
        P = np.array(src['poly'], float)
        dn = rp.downhill
        tn = np.tan(np.radians(rp.pitch))
        inside = Polygon(P[:, :2]).buffer(0.01)
        for k, kind in enumerate(src['edges']):
            if kind != 'eave':
                continue
            A, B = P[k, :2], P[(k + 1) % len(P), :2]
            L = float(np.linalg.norm(B - A))
            e = (B - A) / L
            e0, e1 = TAIL_PHASE.get(src['id'], (0.15, 0.15))
            m = max(1, int(round((L - e0 - e1) / 0.80)))
            for j in range(m + 1):
                s0 = e0 + (L - e0 - e1) * j / m if L > 0.6 else L / 2
                q = A + e * s0
                # inward run: to the beam's outer face (+0.25 into it), at most 1.6 m
                dist = line_ls.distance(Point(q))
                run = min(1.6, max(0.3, dist - 0.15 + 0.25))
                seg = LineString([tuple(q - dn * 0.02), tuple(q - dn * run)]).intersection(inside.buffer(-0.05))
                if seg.is_empty or seg.length < 0.18:             # the jack tails by the hips are short
                    continue
                if seg.geom_type != 'LineString':
                    seg = min(seg.geoms, key=lambda g: g.distance(Point(q)))
                run = min(run, float(np.max(np.linalg.norm(np.array(seg.coords) - q, axis=1))))
                rafter_tail(geo, q, -dn, e, rp.z(*q) - rp.t, tn, run, w=0.09, d=0.19)


# where the tails were read along an eave: the first / last tail's distance from the eave edge's ends (default 0.15)
# -- hero on the front run (sp, from the valley end): x -19.54 .. -23.51, 0.47 / 0.65 from its ends
TAIL_PHASE = {'sp': (0.47, 0.65)}


def rafter_tail(geo, q, inward, along, z_us, tn, run, w=0.055, d=0.13):
    """One exposed rafter tail under a sloped soffit: q = plan point on the eave line, inward = unit plan vector up the
    slope, z_us = soffit height at q, tn = slope; a shaped (rounded-off) lower end 3 cm inside the fascia."""
    q, inward, along = np.asarray(q, float), np.asarray(inward, float), np.asarray(along, float)
    inv3 = np.array([inward[0], inward[1], 0.0])
    side = np.cross(np.array([along[0], along[1], 0.0]), (0, 0, 1.0))
    sg = 1.0 if side @ inv3 > 0 else -1.0
    r0 = 0.03
    zt = lambda r: z_us + r * tn + 0.01                               # noqa: E731  top: just into the soffit
    prof = [(r0, zt(r0)), (r0, zt(r0) - 0.06), (r0 + 0.03, zt(r0 + 0.03) - d + 0.025), (r0 + 0.08, zt(r0 + 0.08) - d),
            (run, zt(run) - d), (run, zt(run))]
    a = np.array([q[0], q[1], 0.0]) - np.array([along[0], along[1], 0.0]) * w / 2
    b = a + np.array([along[0], along[1], 0.0]) * w
    geo.prism(TRIM, [(sg * r, z) for r, z in prof], a, b, up=(0, 0, 1.0))


def upper_tails(geo, planes, fp):
    """The two-storey eaves facing the street (W / SW / S; hero / p01, round 3): exposed shaped rafter tails ~0.6 m apart
    from the fascia back into the upper wall, a cream frieze band (the blocking between the rafters) on the wall right
    under the soffit, and two round screened vents (~7 cm) in it between every pair of tails."""
    from shapely.ops import nearest_points
    Ub = _rings(fp['U'])
    street = np.array([-0.7071, -0.7071])
    for p in planes:
        src = p['src']
        if src.get('storey') != 2 or 'edges' not in src or src.get('flat'):
            continue
        rp = p['rp']
        dn = rp.downhill
        if dn @ street < 0.2:
            continue
        P = np.array(src['poly'], float)
        tn = np.tan(np.radians(rp.pitch))
        for k, kind in enumerate(src['edges']):
            if kind not in ('eave', 'eave_over_lower_roof'):
                continue
            A, B = P[k, :2], P[(k + 1) % len(P), :2]
            L = float(np.linalg.norm(B - A))
            if L < 1.6:
                continue
            e = (B - A) / L
            for j, other in ((k, (k - 1) % len(P)), ((k + 1) % len(P), (k + 1) % len(P))):
                # a heavier diagonal tail under each hip corner (hero: the upper-left corner), along the hip
                if src['edges'][other] != 'hip':
                    continue
                Cn = P[j, :2]
                Hn = P[(j - 1) % len(P), :2] if j == k else P[(j + 1) % len(P), :2]
                hd = (Hn - Cn) / max(np.linalg.norm(Hn - Cn), 1e-6)
                th = float(-(rp.abc[0] * hd[0] + rp.abc[1] * hd[1]))     # rise along the hip, inward
                rafter_tail(geo, Cn, hd, np.array([-hd[1], hd[0]]), rp.z(*Cn) - rp.t, -th, OVERHANG[2] * 1.41 + 0.1,
                            w=0.14, d=0.22)
            m = max(2, int(round((L - 1.0) / 0.60)) + 1)
            ss = np.linspace(0.5, L - 0.5, m)
            prev = None
            for s0 in ss:
                q = A + e * s0
                walls = [nearest_points(g.exterior, Point(*(q - dn * OVERHANG[2])))[0] for g in Ub]
                wp = min(walls, key=lambda w_: w_.distance(Point(*(q - dn * OVERHANG[2]))))
                wq = np.array(wp.coords[0])
                if np.linalg.norm(wq - (q - dn * OVERHANG[2])) > 0.25:
                    prev = None
                    continue
                run = float((q - wq) @ dn) + 0.12
                if run < 0.3 or run > 1.2:
                    prev = None
                    continue
                z_us = rp.z(*q) - rp.t
                rafter_tail(geo, q, -dn, e, z_us, tn, run, w=0.10, d=0.17)
                zw = z_us + (run - 0.12) * tn                         # soffit at the wall face
                if prev is not None:
                    wa, za = prev
                    d3 = np.array([dn[0], dn[1], 0.0])
                    a3 = np.array([wa[0], wa[1], 0.0]) + d3 * 0.015
                    b3 = np.array([wq[0], wq[1], 0.0]) + d3 * 0.015
                    u = b3 - a3
                    Lb = float(np.linalg.norm(u[:2]))
                    if 0.3 < Lb < 1.0:
                        r3 = np.array([u[0], u[1], 0.0]) / Lb
                        geo.obox(TRIM, a3, r3, d3, (0, 0, 1), (0.05, -0.02, min(za, zw) - 0.17),
                                 (Lb - 0.05, 0.02, min(za, zw) + 0.01), 'xXyYz')
                        for f in (0.38, 0.62):
                            c3 = a3 + r3 * Lb * f + np.array([0, 0, min(za, zw) - 0.08])
                            ring = [(0.035 * np.cos(t_), 0.035 * np.sin(t_)) for t_ in np.linspace(0, 2 * np.pi, 9)[:-1]]
                            geo.prism('vent_louvre', ring, c3 + d3 * 0.02, c3 + d3 * 0.026, up=r3)
                prev = (wq, zw)


def gable_trim(geo, planes):
    """Louvred vents, king posts and brackets on the street gables: the front gable FG (hero: a king-post corbel through
    the vent, a tall corbel on the wall under each rake end, a curved bracket under each eave end), the west gable WG
    (p01: two heavy curved brackets) and the garage gable (p01: a king-post block and a tall corbel under each rake end)."""
    P = {p['id']: np.array(p['poly']) for p in ROOF['planes']}
    up = np.array([0, 0, 1.0])

    def face(apex, foot_l, foot_r, inset, vent_w, vent_h, drop, brace=0.7, corbels=False, thick=0.22):
        """apex / feet = the rake's roof points; the wall face lies `inset` behind the rake."""
        a, l, r = (np.asarray(v, float) for v in (apex, foot_l, foot_r))
        rr = (r - l) * [1, 1, 0]
        rr = rr / np.linalg.norm(rr)
        n = np.array([rr[1], -rr[0], 0.0])                           # out of the wall
        mid = np.array([(l[0] + r[0]) / 2, (l[1] + r[1]) / 2, 0.0]) - n * (inset - 0.02)
        ze = (l[2] + r[2]) / 2
        hr = np.linalg.norm((r - l)[:2]) / 2
        tn = (a[2] - ze) / hr
        us = lambda u: ze + (hr - abs(u)) * tn - thick               # noqa: E731  rake underside at lateral u
        if corbels is not True:                                      # the front gable: fg_infill() instead
            gable_vent(geo, mid + up * (ze + drop), rr, n, vent_w, vent_h)
        half = hr - inset - 0.02                                     # wall half-width
        if corbels == 'garage':
            # p01 (rays on the wall, round 3): a king-post block 0.20 wide from the apex down through the vent to its
            # base, and a tall corbel under each rake end 0.29 m inside the wall's end, its foot ~0.59 under the eave
            corbel(geo, mid + up * us(0.0), n, rr, L=us(0.0) - (ze + drop), D=0.14, w=0.20)
            for sgn in (-1, 1):
                u = half - 0.29
                corbel(geo, mid + rr * sgn * u + up * (us(u) + 0.01), n, rr, L=us(u) + 0.01 - (ze - 0.59), D=0.26,
                       w=0.21)
            return
        if corbels == 'curved':
            # p01 (round 3): two heavy curved brackets under the rakes near the wall's ends, an outrigger from the wall
            # out to the fascia right under the rake soffit and a curved strut ~0.9 m down the wall; no apex brace
            for sgn in (-1, 1):
                u = half - 0.18
                curved_bracket(geo, mid + rr * sgn * u + up * (us(u) + 0.01), n, rr, L=inset - 0.06, H=0.95)
            return
        if not corbels:
            for sgn in (-1, 1):
                knee_brace(geo, mid + rr * sgn * (hr - 0.62) + up * (ze - brace - 0.30), n, rr * sgn, size=brace)
            knee_brace(geo, mid + up * (a[2] - brace - 0.42), n, rr, size=brace)
            return
        uc = half - 0.28                                             # the tall corbels' centres
        for sgn in (-1, 1):
            corbel(geo, mid + rr * sgn * uc + up * (us(uc) + 0.01), n, rr, L=0.94, D=0.22, w=0.19)
            knee_brace(geo, mid + rr * sgn * (half - 0.05) + up * (ze - 0.55), rr * sgn, n, size=0.45, t=0.10)
        fg_infill(mid, rr, n, us, uc - 0.095)

    def fg_infill(mid, rr, n, us, ui):
        """The front gable's infill (round 5b, hero / p01 through the BA-fitted cameras, rays on the wall plane): a
        horizontal beam between the tall corbels one shingle course over the twin window's head cap (z 6.455-6.545),
        grey shingle below it; above it dark louvres fill the whole triangle from the beam up to two inner rake boards
        (0.12 m faces right under the rake soffit, parallel to the rakes, from the corbels to the king post), the king
        post from the apex down to the beam.  No shingle field above the beam (the 'taupe' was the louvres)."""
        z0, z1 = FG_BEAM
        P3 = lambda u, z, d: mid + rr * u + up * z + n * d                        # noqa: E731
        bt = lambda u: us(u) + 0.01                                               # noqa: E731  board top (soffit)
        bb = lambda u: us(u) - FG_BOARD                                           # noqa: E731  board underside
        # beam: a box between the corbels' inner faces (into them), FG_BEAM_OUT proud
        o = P3(-ui - 0.02, 0.0, 0.0)
        _bx(geo, TRIM, o, rr, n, 0.0, 2 * ui + 0.04, z0, z1, -0.02, FG_BEAM_OUT, 'yYzZ')
        # louvre field: a dark backing in the triangle and horizontal blades across it, set back behind the boards
        uk = 0.08                                                                 # king post half-width + gap
        tri = [P3(-ui, z1, 0.004), P3(ui, z1, 0.004), P3(ui, bb(ui), 0.004), P3(0.0, bb(0.0), 0.004),
               P3(-ui, bb(ui), 0.004)]
        geo.poly('vent_louvre', tri)
        blade = [(0.006, 0.010), (0.004, 0.0), (0.034, -0.022), (0.036, -0.012)]
        z = z1 + 0.035
        while z < bb(uk) - 0.02:
            uz = min(ui, (hr_ - (z + thick_ + FG_BOARD - ze_) / tn_) - 0.01)
            if uz > uk + 0.03:
                for s0, s1 in ((-uz, -uk), (uk, uz)):
                    geo.prism('vent_louvre', blade, P3(s0, z, 0.0), P3(s1, z, 0.0), up=up, cap=False)
            z += FG_LOUVRE
        # inner rake boards: a face FG_BOARD_OUT proud from the soffit down FG_BOARD, its underside and its end
        for sgn in (-1, 1):
            us_ = np.linspace(uk - 0.02, ui + 0.02, 6) * sgn
            top = [P3(u, bt(u), FG_BOARD_OUT) for u in us_]
            bot = [P3(u, bb(u), FG_BOARD_OUT) for u in us_]
            face_ = bot + top[::-1]
            geo.poly(TRIM, face_ if sgn > 0 else face_[::-1])
            for i in range(len(us_) - 1):
                q = [P3(us_[i], bb(us_[i]), 0.0), P3(us_[i + 1], bb(us_[i + 1]), 0.0), bot[i + 1], bot[i]]
                geo.poly(TRIM, q if sgn > 0 else q[::-1])
        corbel(geo, mid + up * us(0.0), n, rr, L=us(0.0) - z1, D=0.17, w=0.15)   # king post

    fg = P['fg_nw'], P['fg_se']
    # the infill's rake underside law (face() sets them for the FG call)
    a_, l_, r_ = fg[0][4], fg[0][0], fg[1][3]
    ze_, hr_ = (l_[2] + r_[2]) / 2, np.linalg.norm((r_ - l_)[:2]) / 2
    tn_, thick_ = (a_[2] - ze_) / hr_, 0.22
    face(fg[0][4], fg[0][0], fg[1][3], OVERHANG[2], 2.3, 0.75, 0.18, corbels=True)
    wg = P['wg_n'], P['wg_s']
    face(wg[0][3], wg[0][0], wg[1][3], OVERHANG[2], 1.3, 0.5, 0.30, corbels='curved')   # feet N -> S: faces west
    gg = garage_gable()
    # garage gable vent (p01): frame base z ~3.57, 2.15 wide, its top under the king-post block at ~4.19
    face(gg['apex'], gg['foot_w'], gg['foot_e'], OVERHANG[1], 2.15, 0.62, 0.16, corbels='garage')


# openings: (kind, storey, plan point on the wall, sill z, width, height, options).  Front: p01 through the fitted
# camera onto the wall planes; rear: p21 / p28.  Sills hidden by railings are assumed 0.55 m above the floor.
F0 = FLOOR
GARAGE_WIN = (-26.53, -3.45)
# front door unit (round 3b): hero (2.6 px, frontal) and the level p01 agree in plan within ~3 cm on the entry wall: the
# outer dark casing spans 2.01-2.11 m centred 0.13 m right of the round-3 point; heights differ by a constant 0.07 between
# the two cameras (hero: threshold 0.29, head cap 2.60; p01 0.34 / 2.68) -- the mean is taken: sill 0.31, head 2.61
FRONT_DOOR = (-16.195, -16.495)
OPENINGS = [
    # ---- street side -------------------------------------------------------------------------------------------
    ('win', 'g', (-18.90, -13.71), F0 + 0.55, 2.40, 1.80, dict(units=3)),              # W2 behind the left front run
    # W1 (round 3b, p01 at 4x on the plane x -21.26): ONE four-unit window under the west gable -- the right casing's
    # outer edge at y -13.35 (u 801), the right unit's glass to -13.20, a mullion at -12.39 (u 760-766), the left
    # window's casing at -9.66 / glass from -9.98 (u 667-680) seen left of the corner column; both heads on one line
    # (cap top 2.93-2.97 on x -21.26): glass -9.98 .. -13.20 in four 0.80 m units.  The ground storey's west face runs
    # flush at x -21.26 under the gable bay (footprints(): no jog -- W1's glass runs across where the bay's side was)
    ('win', 'g', (-21.26, -11.59), F0 + 0.55, 3.22, 1.80, dict(units=4)),
    # the front door unit (p01 rays on the entry wall + hero, round 3): one dark frame 1.86 x 2.34 (sill 0.33, head 2.67)
    # set straight into the shingles (dark casing) -- the leaf 1.02 with three tall top lights, a narrow sidelight (0.22 glass) at +-0.70
    # round 3b: hole 1.90 x 2.30 (sill 0.31, head 2.61), flat dark casing 0.10 (outer 2.10: hero 2.11, p01 2.01)
    ('door', 'g', FRONT_DOOR, PORCH_FLOOR + 0.03, 1.90, 2.30, dict(kind='unit', casing=0.10)),
    # W3 right of the entry (p01: glass ~6 % wider than 2.30, the left casing kept): hole -17.85 .. -20.41 (round 5b:
    # hero through the BA camera and p01's round-4 reading put the right casing ~0.12 m further south)
    ('win', 'g', (-13.23, -19.13), F0 + 0.55, 2.56, 1.80, dict(units=3)),
    # W4 (round 3b): a French-door pair on the south wing's SOUTH wall right of the corner strip (p01 u 1888-1955 on y
    # -21.5: frame from x -13.22, meeting stiles at -12.24, the right leaf hidden by the SW corner column; hero 2325-2470;
    # head level with W3's, p01 2.60-2.70); the west wall there is plain shingle in both photos
    ('door', 'g', (-12.24, -21.50), PORCH_FLOOR + 0.03, 1.68, 2.30, dict(kind='glass', leaves=2)),
    # round 5 (hero fitted 2.6 px at 5x on the dark frame's corners, frame 25000, the camera lane's 15000 / 25000):
    # the triple's head is right (hero within 3 px) but its frame's foot stands 0.15 m higher (hero 28-30 px at
    # 189 px/m both ends; 25000 7 px at 48 px/m), and it sits 0.06 m further west (hero 11 / 24 px, 25000 6 / 0 px):
    # sill 4.60, head 6.10.  The FG twin (hero): head 0.07 and foot 0.14 m higher, 0.04 m to the NW, width kept
    # (frame 1012-1345 px = 1.88 m) -- the two upper windows and the west gable pair share one sill / head band
    # round 5b (hero through the BA camera): both have a flat head casing under a projecting cap, 0.19-0.21 m over the
    # frame (the twin: frame top 6.13, cap top 6.33; the triple: cap top ~6.27 over 6.06-6.10), not one 0.13 board
    # round 6 (judge r1, hero at 2x): both are separate units with a ~0.10 m cream casing between them, each unit a
    # 2 x 2 upper sash over one lower pane (the triple's meeting rail at ~0.53 of the glass, hero)
    ('win', 'u', (-19.32, -13.71), 4.60, 2.50, 1.50, dict(units=3, head=0.20, mull=0.10, zm_frac=0.55)),  # triple, upper left
    ('win', 'u', (-16.24, -16.45), 4.62, 1.85, 1.50, dict(units=2, head=0.20, mull=0.10)),   # twin in the front gable
    # west gable (round 3b, p01 at 4x on x -21.61): a PAIR of double-hung units, the mullion at y -11.18, glass -10.47 ..
    # -11.97, casings to -10.05 / -12.16; sill / head as before (the sill board at v 838, the head cap at v 705-722)
    ('win', 'u', (-21.59, -11.22), 4.65, 1.50, 1.50, dict(units=2)),
    # garage gable (p01, level camera, rays on the wall y -3.40, +0.08 for the camera's 6 px there): frame x -27.35..-25.73,
    # z 1.41..2.96; flat casings ~0.17 wide, the stone wainscot's water table right under the sill
    ('win', 'g', GARAGE_WIN, 1.41, 1.62, 1.55, dict(units=2, casing=0.16)),
    # the south wing's gable bay, its south face (y -21.65; round 5b, LOW CONFIDENCE): p18 alone sees it (p01 / hero /
    # frame 25000: behind the birch), at a grazing 10 deg -- a tall window with a segmental head casing, frame ~1.5 m
    # (its head ~0.2 m under the eave line, the arch's crown at ~6.45), 15 of the face's 30 px: x -10.4 .. -11.4 is a
    # reading good to ~0.5 m along the wall (centred under the gable is the other choice), 1.0 wide
    ('win', 'u', (-10.90, -21.65), 4.75, 1.00, 1.55, dict(arch=0.10)),
    ('garage', 'g', (-30.45, 5.60), None, 2.60, 2.30, {}),                              # 3 garage doors on the motor
    ('garage', 'g', (-30.45, 2.40), None, 2.60, 2.30, {}),                              # court (assumed sizes: no
    ('garage', 'g', (-30.45, -0.80), None, 2.60, 2.30, {}),                             # photograph shows them)
    # ---- pool side ---------------------------------------------------------------------------------------------
    ('door', 'u', (BG_X_WALL, -1.85), Z2 + 0.12, 4.30, 2.50, dict(kind='glass', leaves=4)),   # balcony doors
    ('door', 'g', (BG_X_GROUND, -3.06), PATIO_FLOOR + 0.03, 1.00, 2.40, dict(kind='glass')),      # BG patio door
    ('win', 'g', (BG_X_GROUND, -0.87), 0.90, 2.50, 1.75, dict(units=3)),                # BG patio window
    # NC doors on the recess's back wall (p21: the group's north end at y 4.6-4.9, head ~2.5)
    ('door', 'g', (REAR_X_GROUND, 3.25), PATIO_FLOOR + 0.03, 3.10, 2.45, dict(kind='glass', leaves=4)),
    ('win', 'u', (BG_X_WALL, 4.80), 4.45, 1.00, 1.65, {}),                              # NC east, upper
    ('win', 'u', (-13.60, NC_Y_N), 4.40, 2.40, 1.45, dict(units=3)),                    # NC north, upper
    ('win', 'u', (-9.39, -9.03), 4.90, 2.40, 1.45, dict(units=3)),                      # court, the diagonal wall
    ('win', 'u', (-10.79, -6.55), 4.70, 0.90, 1.35, {}),                                # court, CC east wall
    ('door', 'g', (-9.61, -10.94), PB_FLOOR + 0.02, 1.70, 2.40, dict(kind='glass', leaves=2)),     # French doors
    # PB's north wall (round 3 rear, checker r3; trim corners triangulated on 137200 + 154700, the door also on 133400):
    # a 3-unit window with a band of top lights, outer trim x -3.61 .. -6.31, head trim top 3.12-3.17, sill board's
    # underside 1.17; the narrow one (154700 on the wall plane) -7.68 .. -8.64 at the same heights; the glazed door's
    # casing -0.85 .. -1.92, its head trim 3.12-3.14 (the door sits right of the NE column, not behind it)
    # round 6 (judge r1; p26 at 3x, 2500 px: the frames' 'band of top lights' was the upper sashes): double-hung units
    # side by side with a cream casing between them, each a 2 x 2 upper sash over one large pane, the meeting rail at
    # ~0.48 of the glass.  Its x stays on the SfM frames (133400: casings at u 776 / 849 vs the model's 774.7 / 847.9;
    # p26 reads the door / window 0.23-0.30 m further west while its PB column matches: p26's camera, cameras lane)
    ('win', 'g', (-4.96, PB_ROOM[3]), 1.22, 2.42, 1.79, dict(units=3, zm_frac=0.48, mull=0.12)),
    ('win', 'g', (-8.16, PB_ROOM[3]), 1.22, 0.68, 1.79, dict(zm_frac=0.82, rows=1)),
    ('door', 'g', (-1.385, PB_ROOM[3]), PB_FLOOR + 0.02, 0.87, 2.54, dict(kind='glass', casing=0.10)),
    ('door', 'g', (PB_ROOM[2], -17.15), 0.25, 0.92, 2.25, dict(kind='solid')),          # PB east wall
]


def build():
    planes = _planes()
    geo = Geo()
    entry_gable(geo, planes)
    roof_planes(geo, [p['rp'] for p in planes if p['src']['id'] != 'swp'] + swp_pieces(planes))
    fp = footprints(planes)
    walls(geo, fp, planes)
    eaves = ROOF['eaves']
    rear(geo, fp, planes, eaves)
    gable_trim(geo, planes)
    upper_tails(geo, planes, fp)
    front_porch(geo, eaves)
    porch_floor(geo, fp)
    porch_soffit(geo, fp, planes)
    garage_wainscot(geo, fp)
    return [Part('house', geo, group='house')]
