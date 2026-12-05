"""Zone 'backdrop': everything beyond the lot -- neighbour houses, their pools and decks, the near ring of trees, far
conifers and houses, and the FAR FIELD (round 4): one bounding sheet over the land from ~130 m out to the horizon
(part plant_far) that the viewer fills per pixel (web/viewer/looks/backdrop.js: crowns, houses, streets, fields,
the bay and the hills ray-marched as a height field, then hazed into the sky dome).  The sheet carries the far
field's whole description in its extras (terrain law, surveyed fields / roads / clearings), so the viewer and this
builder share one source.

Survey: p28 (high oblique from the NE, February) through its registered camera -- the neighbours' eave corners and the
mid-distance houses, the freeway and the fields cast onto their heights (nbsurvey, scratch); the approach frame 15.0 s
(looking NE: the wooded hillside with houses and the forested ridge behind) for the hills.  The far camera rays of
p28 are ~1 deg off in pitch (the bay sits 0.65 deg ABOVE the camera's horizontal): the far terrain is laid so that
the bay and the hills land on the photo's rows through that camera ('flats' rise to the bay's level)."""
from __future__ import annotations

import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
from model import plan  # noqa: E402
from model.kit import Geo, Part  # noqa: E402
from model.zones import planting as PL  # noqa: E402
from model.zones.planting import *  # noqa: E402,F401,F403
from model.zones.planting import _drive_keep, _far_z, _flat, _scatter, _seed  # noqa: E402,F401

MATERIALS = {
    # far conifers / houses: the viewer hazes them with the far field (looks/backdrop.js); the GLB colours stand in elsewhere
    'pl_far_conifer': dict(color=(0.035, 0.055, 0.04), roughness=0.9),
    'pl_far_wall': dict(color=(0.62, 0.60, 0.55), roughness=0.9),
    'pl_far_roof_grey': dict(color=(0.20, 0.20, 0.21), roughness=0.85),
    'pl_far_roof_tile': dict(color=(0.42, 0.22, 0.13), roughness=0.85),
    'pl_far_roof_light': dict(color=(0.45, 0.43, 0.40), roughness=0.85),
    # (r10) the neighbours' openings and the pool coping
    'pl_nb_window': dict(color=(0.03, 0.035, 0.04), roughness=0.3),
    'pl_nb_door': dict(color=(0.06, 0.045, 0.035), roughness=0.6),
    'pl_nb_garage': dict(color=(0.62, 0.60, 0.56), roughness=0.8),
    'pl_nb_coping': dict(color=(0.60, 0.58, 0.54), roughness=0.9),
    'pl_nb_tile_pale': dict(color=(0.46, 0.32, 0.25), roughness=0.9),      # B's weathered tile (p28 196 166 152)
}

X0, Y0, X1, Y1 = plan.EXTENT
CX, CY = (X0 + X1) / 2, (Y0 + Y1) / 2          # the lot's centre: the far field is laid round it

# ---- the far terrain (the viewer evaluates the same law: looks/backdrop.js bdTerrain) -----------------------------------
# a = azimuth about the lot's centre (0 = +X, 90 deg = +Y).  wNE: toward the approach frame's ridge (az 52 deg), wSW:
# toward p28's bay (az 221 deg).  Toward the ridge the land climbs from 135 m out (r5; it climbed from 170 m: the
# approach frame's wooded hillside with houses ~1.9 deg up at ~400 m, ~4.7 deg at ~1 km, the ridge 5.5-8.6 deg; the
# climb starts outside RS, so the sheet's inner ring stays on the flat far ground); elsewhere it is level to
# 650 m, the distant flats rise to B by 1180 m and on by B2 to the hills' foot rh (toward the bay: marsh, then the
# bay, a strip tilted up to the hills' foot so that its far side shows over its width as in p28, rows 278-295 through
# p28's camera); from rh the hills rise to the rim's skyline H (toward the bay 74-116 m: p28 rows 216-278).
# (r10) B2 toward the bay 33 -> 22 m: the bay had landed 16-24 px above p28's (rows 294-307 at az 221: z 47 at 1380 m,
# 59 at 1690 m).  tilt: p28's far rays are not only ~1 deg off in pitch but rolled -- the rows of the flats / bay / hill
# foot over the bay's sector need the distant rise x (1 + 0.0045 d + 0.00005 d^2), d = deg from 221.2 (0.92 at 195 deg,
# 1.16 at 248; fitted on the photo rows of 5 azimuths x 4 radii), full within 40 deg, faded out by 62.  bay: the water
# from 1380 m to the hills' foot - 30 m (the shader's bdLand; p28 rows 307 .. 294).
TERR = dict(z0=ZFAR, aNE=0.60, aSW=3.86, foot=(135.0, 0.13, 1100.0, 0.5), flat=(650.0, 1180.0), B=(41.0, 0.0, -41.0),
            B2=(22.0, 0.0, 18.0), rim=1840.0, rh=(1520.0, 200.0), H=(95.0, 205.0, 0.22),
            tilt=(221.2, 40.0, 62.0, 0.0045, 0.00005), bay=(1380.0, 30.0))
# (round 5) THE RIM TABLE: the skyline, p28's pitch correction and the near rise, every 1.5 deg round the full circle
# (NK knots from azimuth 0 = +X; the viewer reads the same table as a 240 x 1 float texture, bd.terr.tab).
#   0 the rim's skyline height: the sine law (H) with two measured stretches blended in over 6 deg -- p28's own skyline
#     (rows 230-290 cast through its REFITTED camera onto the rim cylinder, medians of 3) and the approach frame's
#     (15.0 s, cols 0-1362: the forested ridge NE, 55-300 m; the knots past 82 deg are cut by near crowns and left out).
#     The approach frame's ridge stood ~1.1 deg high on the law (round-5 far-field judge).
#   1, 2 p28's refit: the camera lane's refitted p28 looks 0.74-1.08 deg lower along the far rays than the camera every
#     far feature was surveyed / fitted on (the bay had sat 0.65 deg ABOVE the old camera's horizontal).  The far
#     ground is dropped by dz = -(tan d(a) . dcam - e(a)) (dcam = plan distance from p28's eye), faded in over 100-380 m:
#     a point of the old fit seen through the old camera at pixel uv lies on the new camera's ray through uv (residuals
#     < 0.5 m), so the fields, the freeway, the flats, the bay and the hills keep their rows in p28 and their plan places.
#     Stored as tan d x w and e x w (w: the sector, 186-249 deg blended over 6 deg).
#   3 the NEAR RISE toward the north / north-east: the approach frame's neighbours and vineyard stand on a hillside that
#     rises from the lot -- their bases' rays from the drone (23.6 m up) put the ground ~11-19 m up at 70-180 m, ~28 m
#     at 170 m due north, ~34 m at 220 m NE (house sizes 12-30 m; heights by storeys agree).  Z x cos(a - 62 deg)^2,
#     over NEAR['r'] (it begins at the sheet's inner ring, where zone ground's flat far ground meets it), 60 % of it
#     fading again over NEAR['out'] (the far hillside keeps the old law: a house at 720 m sits on it).
NK = 240
P28_RIM = (187.5, 1.5, [82.7, 80.8, 75.3, 72.0, 62.1, 60.8, 59.1, 57.5, 55.7, 54.9, 54.9, 56.8, 60.3, 66.7, 71.4, 71.4,
                        69.6, 68.2, 67.9, 67.6, 66.5, 66.5, 64.4, 64.4, 69.6, 69.6, 65.5, 62.4, 58.5, 58.5, 61.8, 62.6,
                        64.9, 64.9, 60.2, 59.4, 59.4, 59.4, 60.1, 61.5, 62.2, 63.6])
V15_RIM = (25.5, 1.5, [302.6, 302.3, 298.7, 298.7, 301.3, 301.3, 300.5, 293.2, 286.8, 276.5, 271.9, 266.9, 255.6, 254.3,
                       253.3, 253.4, 253.3, 248.5, 246.7, 246.7, 247.7, 247.7, 245.3, 243.8, 243.0, 243.8, 241.8, 241.8,
                       220.0, 215.2, 205.1, 196.8, 188.1, 188.1, 188.5, 188.5, 185.8, 185.8, 185.8])
P28_DROP = (186.0, 3.0, [0.741, 0.791, 0.785, 0.781, 0.784, 0.788, 0.797, 0.809, 0.822, 0.832, 0.846, 0.86, 0.874,
                         0.894, 0.909, 0.926, 0.949, 0.972, 0.992, 1.017, 1.045, 1.077],
            [1.82, 2.35, 2.22, 2.1, 2.04, 1.98, 1.98, 2.01, 2.03, 2.01, 2.03, 2.05, 2.05, 2.14, 2.14, 2.16, 2.25, 2.33,
             2.37, 2.46, 2.57, 2.71], (100.0, 380.0))
NEAR = dict(z=27.0, a=62.0, p=2.0, r=(80.0, 165.0), out=(300.0, 700.0, 0.6))
_TAB = None


def _ss(e0, e1, v):
    t = np.clip((np.asarray(v, float) - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def rim_table():
    """(NK, 4): skyline height, tan(drop) x w, e x w, near-rise height -- at azimuths 0, 1.5, ... deg."""
    global _TAB
    if _TAB is None:
        T = TERR
        deg = np.arange(NK) * 360.0 / NK
        a = np.radians(deg)
        wne = np.maximum(0.0, np.cos(a - T['aNE'])) ** 2
        n = 0.5 * np.sin(5 * a + 1.3) + 0.3 * np.sin(11 * a + 4.1) + 0.2 * np.sin(23 * a + 0.7)
        h = T['z0'] + (T['H'][0] + T['H'][1] * wne) * (1 + T['H'][2] * n)
        for a0, st, P in (P28_RIM, V15_RIM):
            P = np.asarray(P, float)
            a1 = a0 + st * (len(P) - 1)
            pv = np.interp(deg, a0 + st * np.arange(len(P)), P)
            w = _ss(a0 - 6.0, a0, deg) * (1.0 - _ss(a1, a1 + 6.0, deg))
            h = h + (pv - h) * w
        a0, st, dl, ee, _r = P28_DROP
        g = a0 + st * np.arange(len(dl))
        w = _ss(g[0] - 6.0, g[0], deg) * (1.0 - _ss(g[-1], g[-1] + 6.0, deg))
        td = np.tan(np.radians(np.interp(deg, g, dl))) * w
        ev = np.interp(deg, g, ee) * w
        near = NEAR['z'] * np.maximum(0.0, np.cos(np.radians(deg - NEAR['a']))) ** NEAR['p']
        _TAB = np.stack([h, td, ev, near], -1)
    return _TAB


def _tab_at(deg):
    tab = rim_table()
    u = np.asarray(deg, float) / (360.0 / NK)
    i0 = np.floor(u).astype(int)
    f = (u - i0)[..., None]
    return tab[i0 % NK] * (1 - f) + tab[(i0 + 1) % NK] * f


# (r10) the far field starts at 88 m (was 126): the mesh ring could not close the canopy between the lot and 150 m
# within the zone's 50k triangles (p28 / the orbit show it closed); the shader's crowns take over from RR
RS, RR, HMAX = 88.0, 104.0, 15.0               # sheet: from RS (on the ground) to full height at RR; crown layer depth


def terrain(x, y):
    T = TERR
    x = np.asarray(x, float)
    y = np.asarray(y, float)
    dx, dy = x - CX, y - CY
    r = np.hypot(dx, dy)
    a = np.arctan2(dy, dx)
    wne = np.maximum(0.0, np.cos(a - T['aNE'])) ** 2
    wsw = np.maximum(0.0, np.cos(a - T['aSW'])) ** 2
    ss = _ss
    b = T['B'][0] + T['B'][1] * wsw + T['B'][2] * wne
    rh = T['rh'][0] + T['rh'][1] * wsw
    b2 = T['B2'][0] + T['B2'][1] * wsw + T['B2'][2] * wne
    deg = np.mod(np.degrees(a), 360.0)
    tc, tw0, tw1, tl, tq = T['tilt']
    dl = np.mod(deg - tc + 180.0, 360.0) - 180.0
    f = 1.0 + (1.0 - ss(tw0, tw1, np.abs(dl))) * (tl * dl + tq * dl * dl)
    row = _tab_at(deg)
    h, td, ev, near = row[..., 0], row[..., 1], row[..., 2], row[..., 3]
    dcam = np.hypot(x - P28_EYE[0], y - P28_EYE[1])
    # (round 5) the climb toward the ridge halves from foot[2] out: at 0.13 to the rim the ground itself had stood 10 m
    # over the measured ridge (a skyline 8-13 px high in the approach frame)
    rf = np.minimum(r, T['foot'][2]) + T['foot'][3] * np.maximum(0.0, r - T['foot'][2])
    base = (T['z0'] + T['foot'][1] * wne * np.maximum(0.0, rf - T['foot'][0])
            + f * (b * ss(T['flat'][0], T['flat'][1], r) + b2 * np.clip((r - T['flat'][1]) / (rh - T['flat'][1]), 0.0, 1.0))
            + near * ss(*NEAR['r'], r) * (1.0 - NEAR['out'][2] * ss(NEAR['out'][0], NEAR['out'][1], r))
            - (td * dcam - ev) * ss(*P28_DROP[4], r))
    return base + (np.maximum(h, base + 10.0) - base) * ss(rh, T['rim'], r)


def ground(x, y):
    """Where the backdrop stands: zone ground's far ground near the lot, the far terrain beyond."""
    r = math.hypot(x - CX, y - CY)
    return float(_far_z(x, y)) if r < RS - 4 else float(terrain(x, y))


# ---- neighbour buildings ----------------------------------------------------------------------------------------------
def _block(geo, c, size, ang, z0, eave, pitch, wall, roof, over=0.5, flat_top=None, soffit='pl_nb_stucco'):
    """An oriented box with a hip roof (ridge along its long side).  flat_top: cut the hip off at this height."""
    ca, sa = math.cos(math.radians(ang)), math.sin(math.radians(ang))
    ex, ey = np.array([ca, sa, 0.0]), np.array([-sa, ca, 0.0])
    o = np.array([c[0], c[1], 0.0])
    lx, ly = size[0] / 2, size[1] / 2
    P = lambda x, y, z: o + ex * x + ey * y + np.array([0, 0, z])
    geo.obox(wall, o, ex, ey, np.array([0, 0, 1.0]), (-lx, -ly, z0), (lx, ly, eave), faces='xXyY')
    lx, ly = lx + over, ly + over
    rise = ly * math.tan(math.radians(pitch))
    run = ly
    if flat_top is not None and eave + rise > flat_top:
        k = (flat_top - eave) / rise
        rise, run = flat_top - eave, ly * k
    a, b, c2, d = P(-lx, -ly, eave), P(lx, -ly, eave), P(lx, ly, eave), P(-lx, ly, eave)
    ra, rb, rc, rd = (P(-lx + run, -ly + run, eave + rise), P(lx - run, -ly + run, eave + rise),
                      P(lx - run, ly - run, eave + rise), P(-lx + run, ly - run, eave + rise))
    for q in ([a, b, rb, ra], [b, c2, rc, rb], [c2, d, rd, rc], [d, a, ra, rd]):
        if np.linalg.norm(q[2] - q[3]) < 1e-6:
            geo.poly(roof, q[:3])
        else:
            geo.poly(roof, q)
    if np.linalg.norm(ra - rd) > 1e-6:
        geo.poly(wall if flat_top is not None else roof, [ra, rb, rc, rd])
    if soffit:
        geo.poly(soffit, [d, c2, b, a])


# Neighbours surveyed on p28 (eave corners cast onto their eave heights; +-2 m).  A: the tile-roofed Mediterranean house
# SW of the lot (a main block and the wing toward the street), B: the white two-storey with tile beyond it, D: the big
# grey slate house W of the lot, E: the stone pool house with its pool and deck, W of the lot.
NEIGHBOURS = [
    dict(id='A1', c=(7.5, -68.5), size=(18.0, 17.0), ang=-44, eave=4.8, pitch=22, wall='pl_nb_stucco', roof='pl_nb_tile',
         floors=2, garage=(-1, 0.25)),
    dict(id='A2', c=(-3.6, -55.3), size=(13.8, 10.0), ang=-19.5, eave=4.4, pitch=22, wall='pl_nb_stucco', roof='pl_nb_tile',
         floors=1),
    dict(id='B', c=(-14.0, -122.0), size=(20.0, 14.0), ang=-30, eave=6.2, pitch=22, wall='pl_nb_stucco', roof='pl_nb_tile_pale',
         floors=2),
    dict(id='Bw', c=(-40.8, -138.5), size=(12.0, 10.0), ang=-30, eave=3.6, pitch=0.5, wall='pl_nb_stucco', roof='pl_far_roof_light',
         floors=1),
    dict(id='D1', c=(-67.5, -35.3), size=(23.5, 11.0), ang=90, eave=6.0, pitch=30, wall='pl_nb_stucco', roof='pl_nb_slate',
         floors=2),
    dict(id='D2', c=(-59.5, -32.5), size=(11.0, 6.0), ang=90, eave=3.5, pitch=28, wall='pl_nb_stucco', roof='pl_nb_slate',
         floors=1),
    # (r10) E re-cast on p28 / frame 160.5 s: 8.6 x 6.5 m, its eaves 2.65 m over the deck (0.30), a steep slate hip; the
    # three arched doors on its pool side (+x)
    dict(id='E', c=(-80.3, 2.2), size=(8.6, 6.5), ang=90.7, eave=2.35, pitch=35, wall='pl_nb_stone', roof='pl_nb_slate',
         floors=0, base=0.30),
]
# (r10) the pool re-cast as the rectangle p28 / frame 160.5 s show (~6.6 x 16 m; the r5 quad was half as wide), its
# coping round it, the deck from the pool house to the lawn
NB_POOL = [(-65.5, -8.5), (-64.3, 7.4), (-70.9, 7.9), (-72.1, -8.0)]
NB_DECK = [(-63.0, -10.5), (-63.0, 12.5), (-77.5, 12.5), (-77.5, -10.5)]
NB_LAWN = [(-48.0, -16.0), (-48.0, 21.0), (-62.0, 22.0), (-62.0, -16.0)]
POOLS = [dict(ring=NB_POOL, z=0.33)]
# D's chimneys (p28: two stacks over the slate roof's west slope, tops cast at 9.0 / 8.5 m)
D_CHIMNEYS = [(-68.6, -33.9, 9.0), (-68.8, -28.7, 8.5)]
# mid-distance houses on p28 (roof centres cast at 3 m; size / roof by look): x, y, length, width, angle, eave, roof
# (r10: the two cast into the field / onto the freeway -- (-235.9, -106.9), (-339.1, -72.1) -- are gone: p28 shows open
# grass there)
# (round 5) re-cast for p28's refitted camera: each point seen through the old camera (on the old terrain) cast through
# the new one onto the new terrain (out/tmp scratch recast.py) -- 3-50 m, the near ones most
MID_HOUSES = [
    (-149.7, -390.0, 18, 11, -30, 5.5, 'tile'), (-151.4, -344.1, 16, 10, 60, 4.0, 'tile'), (-91.0, -317.9, 20, 12, -30, 3.2, 'grey'),
    (-71.7, -181.7, 24, 11, -40, 3.0, 'grey'), (-135.5, -235.3, 15, 10, -35, 3.2, 'light'), (-170.7, -165.4, 22, 10, -35, 3.0, 'grey'),
    (-127.4, -66.6, 20, 9, -20, 3.0, 'grey'), (-103.5, -23.2, 18, 8, 80, 2.8, 'grey'), (-106.1, -0.1, 11, 8, 75, 2.8, 'light'),
    (-99.4, 9.3, 9, 6, 80, 2.8, 'grey'), (-120.4, 14.2, 12, 8, 80, 3.0, 'grey'),
    (-120.0, -153.9, 18, 11, -40, 3.2, 'tile'), (-38.9, -171.8, 18, 12, -30, 4.5, 'tile'),
] + NE_HOUSES
# the open land p28 shows: the freeway (a straight NS band ~600 m W of the lot) and the green fields either side of it
# (r10: the 7 m road between A and B is gone -- the band p28 shows there is zone ground's street, and the drawn road
# crossed a yard with a hot tub)
FIELDS = [[(-187.2, -119.3), (-254.8, -172.0), (-288.2, -186.4), (-293.3, -116.9), (-301.8, 1.8), (-238.3, -3.6),
           (-188.1, -57.3)],
          [(-338.2, -148.8), (-430.4, -249.0), (-600.2, -62.6), (-318.2, 5.3)]]
ROADS = [(40.0, [(-235.5, -672.8), (-271.2, -327.3), (-293.3, -116.9), (-305.9, 0.0), (-334.1, 133.8), (-380.0, 160.0),
                 (-440.0, 420.0)])]
CONIFER_CLUMPS = [(-105.0, -95.0), (95.0, 80.0), (-30.0, 120.0), (-160.0, -120.0), (-60.0, -230.0), (120.0, -140.0),
                  (180.0, 60.0), (-210.0, 40.0)]


# p28's camera (world metres) and the near half of the big field W of the lot that it sees over the trees (rows 215-260
# of the 2000-px comparison): the ring's crowns and the far field's first ~70 m toward it stay under those sight lines
# (r5: the field's near half had been hidden behind 12-16 m crowns at 150-200 m that p28 shows as lawns and bare trees)
P28_EYE = (51.3, 33.7, 39.1)          # (round 5) the camera lane's refitted p28
_FIELD_PTS = None


def _field_pts():
    global _FIELD_PTS
    if _FIELD_PTS is None:
        from shapely.geometry import Point, Polygon
        poly = Polygon(FIELDS[0])
        x0, y0, x1, y1 = poly.bounds
        pts = [(x, y) for x in np.arange(x0, x1, 10.0) for y in np.arange(y0, y1, 10.0) if poly.contains(Point(x, y))]
        _FIELD_PTS = np.array([(x, y, float(terrain(x, y))) for x, y in pts])
    return _FIELD_PTS


_HOUSE_PTS = None


def _house_pts():
    """The surveyed mid houses' eave corners and centres (p28 shows them over bare winter crowns); (r10) and the
    neighbours' walls -- p28 shows A's, D's and E's facades over their gardens (the denser ring had hidden A)."""
    global _HOUSE_PTS
    if _HOUSE_PTS is None:
        P = []
        for nb in NEIGHBOURS:
            if nb['id'] in ('Bw', 'B'):
                continue
            ca, sa = math.cos(math.radians(nb['ang'])), math.sin(math.radians(nb['ang']))
            x, y = nb['c']
            L, W = nb['size']
            zf = nb.get('base', float(ground(x, y)))
            for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1), (0, -1), (0, 1), (-1, 0), (1, 0)):
                P.append((x + ca * sx * L / 2 - sa * sy * W / 2, y + sa * sx * L / 2 + ca * sy * W / 2, zf + 0.55 * nb['eave']))
        for x, y, L, W, ang, eave, _r in MID_HOUSES:
            ca, sa = math.cos(math.radians(ang)), math.sin(math.radians(ang))
            zg = float(ground(x, y)) + eave
            P.append((x, y, zg + 1.0))
            for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                P.append((x + ca * sx * L / 2 - sa * sy * W / 2, y + sa * sx * L / 2 + ca * sy * W / 2, zg))
        _HOUSE_PTS = np.array(P)
    return _HOUSE_PTS


def view_cap(x, y, r):
    """Highest crown top at (x, y) that stays under p28's sight lines to the field's near half and to the surveyed mid
    houses (r5: the ring's crowns and the conifer groves had hidden most of the houses p28 shows)."""
    S = np.vstack([_field_pts(), _house_pts()])
    e = np.asarray(P28_EYE)
    d = S[:, :2] - e[:2]
    t = np.clip(((np.array([x, y]) - e[:2]) * d).sum(1) / (d ** 2).sum(1), 0.0, 1.0)
    lat = np.linalg.norm(e[:2] + t[:, None] * d - np.array([x, y]), axis=1)
    m = (lat < r + 0.5) & (t > 0.3) & (t < 0.98)
    return float((e[2] + t * (S[:, 2] - e[2]))[m].min()) - 0.3 if m.any() else 1e9


def _keepouts():
    from shapely.geometry import Point, Polygon, box, LineString
    from shapely import affinity
    k = [Polygon(NB_DECK).buffer(2.0), Polygon(NB_LAWN), _drive_keep(2.5)]
    for nb in NEIGHBOURS:      # (A's garden is open in p28: low hedges and a few bare trees only)
        g = 7.0 if nb['id'] in ('A1', 'A2') else 2.0
        r = box(-nb['size'][0] / 2 - g, -nb['size'][1] / 2 - g, nb['size'][0] / 2 + g, nb['size'][1] / 2 + g)
        k.append(affinity.translate(affinity.rotate(r, nb['ang']), *nb['c']))
    for x, y, L, W, ang, _e, _r in MID_HOUSES:
        r = box(-L / 2 - 1.0, -W / 2 - 1.0, L / 2 + 1.0, W / 2 + 1.0)
        k.append(affinity.translate(affinity.rotate(r, ang), x, y))
    for w, pts in ROADS:
        k.append(LineString(pts).buffer(w / 2 + 1.5))
    for f in FIELDS:
        k.append(Polygon(f))
    return k


def _face_quad(geo, mat, base, t, n, s0, s1, z0, z1, off=0.04):
    """A quad on a vertical face: base = a point of the face at z 0, t = its horizontal axis, n = its outward normal."""
    b = np.asarray(base, float) + n * off
    P = lambda s, z: b + t * s + np.array([0.0, 0.0, z])
    geo.poly(mat, [P(s0, z0), P(s1, z0), P(s1, z1), P(s0, z1)])


def _arch(geo, mat, base, t, n, s, w, z0, z1, off=0.04, k=6):
    """An arched opening on a face: centre s, width w, from z0 to the arch's top z1 (a half round over the jambs)."""
    b = np.asarray(base, float) + n * off
    r = w / 2
    zs = z1 - r
    pts = [b + t * (s - r) + [0, 0, z0], b + t * (s + r) + [0, 0, z0]]
    for i in range(k + 1):
        a = math.pi * i / k
        pts.append(b + t * (s + r * math.cos(a)) + [0, 0, zs + r * math.sin(a)])
    geo.poly(mat, pts[:2] + pts[2:])


def _openings(geo, nb, z0, zf):
    """(r10) windows (dark glass), a front door and a garage door on a neighbour's walls: p28 shows every house with its
    rows of dark windows; the r5 blocks were blank."""
    ca, sa = math.cos(math.radians(nb['ang'])), math.sin(math.radians(nb['ang']))
    ex, ey = np.array([ca, sa, 0.0]), np.array([-sa, ca, 0.0])
    o = np.array([nb['c'][0], nb['c'][1], 0.0])
    lx, ly = nb['size'][0] / 2, nb['size'][1] / 2
    rs = _seed('open' + nb['id'])
    eave = zf + nb['eave']
    rows = [(zf + 0.9, zf + 2.2)]
    if nb.get('floors', 1) >= 2 and eave - zf > 5.0:
        rows.append((zf + 3.6, zf + min(4.9, nb['eave'] - 0.5)))
    garage = nb.get('garage')
    for k, (n, half, along) in enumerate(((ey, ly, lx), (-ey, ly, lx), (ex, lx, ly), (-ex, lx, ly))):
        t = np.cross([0.0, 0.0, 1.0], n)
        base = o + n * half
        m = max(1, int((2 * along - 2.0) / 3.4))
        step = (2 * along - 2.0) / m
        door = rs.randint(m) if k == 0 else -1
        for i in range(m):
            s = -along + 1.0 + step * (i + 0.5)
            if garage and k == (0 if garage[0] < 0 else 1) and abs(s / along - garage[1]) < 0.3:
                continue
            for j, (za, zb) in enumerate(rows):
                if i == door and j == 0:
                    _face_quad(geo, 'pl_nb_door', base, t, n, s - 0.55, s + 0.55, zf + 0.05, zf + 2.25)
                elif rs.rand() < 0.86:
                    w = 0.65 if rs.rand() < 0.6 else 1.1
                    _face_quad(geo, 'pl_nb_window', base, t, n, s - w, s + w, za, zb)
        if garage and k == (0 if garage[0] < 0 else 1):
            s = garage[1] * along
            _face_quad(geo, 'pl_nb_garage', base, t, n, s - 2.6, s + 2.6, zf + 0.02, zf + 2.4)


def _dormer(geo, nb, zf, s, side=-1, w=2.4, h=1.5):
    """A gable dormer on a hip block's long slope (side -1: the -y slope), s along the ridge."""
    ca, sa = math.cos(math.radians(nb['ang'])), math.sin(math.radians(nb['ang']))
    ex, ey = np.array([ca, sa, 0.0]), np.array([-sa, ca, 0.0])
    o = np.array([nb['c'][0], nb['c'][1], 0.0])
    ly = nb['size'][1] / 2 + 0.5
    tp = math.tan(math.radians(nb['pitch']))
    eave = zf + nb['eave']
    n = ey * side
    d0 = 1.3                                            # the face's distance in from the eave line
    zr = eave + d0 * tp
    face = o + ex * s + n * (ly - d0)
    back = o + ex * s + n * (ly - d0 - 3.2)
    zt = zr + h
    zg = zt + w / 2 * 0.9
    for sg in (-1, 1):
        p = [face + ex * sg * w / 2 + [0, 0, zr - 0.15], back + ex * sg * w / 2 + [0, 0, zr - 0.15],
             back + ex * sg * w / 2 + [0, 0, zt], face + ex * sg * w / 2 + [0, 0, zt]]
        geo.poly(nb['wall'], p if sg > 0 else p[::-1], flip=False)
    fp = [face + ex * (-w / 2) + [0, 0, zr - 0.15], face + ex * (w / 2) + [0, 0, zr - 0.15], face + ex * (w / 2) + [0, 0, zt],
          face + [0, 0, zg], face + ex * (-w / 2) + [0, 0, zt]]
    geo.poly(nb['wall'], fp if np.dot(np.cross(fp[1] - fp[0], fp[2] - fp[0]), n) > 0 else fp[::-1])
    _face_quad(geo, 'pl_nb_window', face, ex, n, -0.55, 0.55, zr + 0.25, zt - 0.2, off=0.03)
    ov = 0.25
    for sg in (-1, 1):
        e0, e1 = face + n * ov + ex * sg * (w / 2 + ov) + [0, 0, zt - 0.1], back + ex * sg * (w / 2 + ov) + [0, 0, zt - 0.1]
        r0, r1 = face + n * ov + [0, 0, zg + 0.1], back + [0, 0, zg + 0.1]
        q = [e0, e1, r1, r0]
        geo.poly(nb['roof'], q if np.cross(q[1] - q[0], q[2] - q[0])[2] > 0 else q[::-1])


def neighbours(geo):
    from shapely.geometry import Polygon
    for nb in NEIGHBOURS:
        zg = ground(*nb['c'])
        z0 = zg - 0.3
        zf = nb.get('base', zg)
        _block(geo, nb['c'], nb['size'], nb['ang'], z0, zf + nb['eave'], nb['pitch'], nb['wall'], nb['roof'])
        if nb['id'] == 'E':
            # the pool house: three arched doors on the pool side (glazed, dark), between stone piers
            ca, sa = math.cos(math.radians(nb['ang'])), math.sin(math.radians(nb['ang']))
            ex, ey = np.array([ca, sa, 0.0]), np.array([-sa, ca, 0.0])
            n = -ey if (-ey)[0] > 0 else ey
            base = np.array([nb['c'][0], nb['c'][1], 0.0]) + n * nb['size'][1] / 2
            t = np.cross([0.0, 0.0, 1.0], n)
            for s in (-2.6, 0.0, 2.6):
                _arch(geo, 'pl_nb_door', base, t, n, s, 1.6, zf + 0.02, zf + 2.15)
        elif nb.get('floors', 1) >= 1:
            _openings(geo, nb, z0, zf)
        if nb['id'] == 'D1':
            for x, y, top in D_CHIMNEYS:
                geo.obox('pl_nb_stucco', (x, y, 0.0), (1, 0, 0), (0, 1, 0), (0, 0, 1), (-0.5, -0.4, zf + 5.0), (0.5, 0.4, top))
                geo.obox('pl_nb_slate', (x, y, 0.0), (1, 0, 0), (0, 1, 0), (0, 0, 1), (-0.6, -0.5, top), (0.6, 0.5, top + 0.12),
                         faces='xXyYzZ')
            _dormer(geo, nb, zf, -4.0, side=-1)
            _dormer(geo, nb, zf, 4.5, side=-1)
    # the shake-roofed building at the SW corner (aerial: its roof runs off the bottom edge)
    bb = plan.site('site.structure_south')['bbox']
    p0 = np.asarray(plan.aerial_xy((bb[0], bb[1]), 2.6), float)
    p1 = np.asarray(plan.aerial_xy((bb[2], bb[1]), 2.6), float)
    L = float(np.linalg.norm(p1 - p0))
    W = 7.0
    cs = ((p0[0] + p1[0]) / 2, p0[1] - W / 2 + 0.5)
    _block(geo, cs, (L - 1.0, W - 1.0), math.degrees(math.atan2(p1[1] - p0[1], p1[0] - p0[0])), -1.0, 2.6, 24,
           'pl_nb_stucco', 'pl_nb_shake')
    # the western neighbour's pool, its coping, deck and lawn (p28: the pool in front of the stone pool house E)
    ccw = lambda P: P if Polygon(P).exterior.is_ccw else P[::-1]
    geo.poly('pl_nb_lawn', [(p[0], p[1], _far_z(p[0], p[1]) + 0.04) for p in ccw(NB_LAWN)])
    z = POOLS[0]['z']
    pool = Polygon(NB_POOL)
    cop = pool.buffer(0.45, join_style=2)
    ring = [(p[0], p[1], z - 0.03) for p in ccw(list(cop.exterior.coords)[:-1])]
    geo.poly('pl_nb_deck', [(p[0], p[1], z - 0.03) for p in ccw(NB_DECK)], holes=[ring])
    geo.poly('pl_nb_coping', [(p[0], p[1], z + 0.05) for p in ccw(list(cop.exterior.coords)[:-1])],
             holes=[[(p[0], p[1], z + 0.05) for p in ccw(NB_POOL)]])
    geo.poly('pl_nb_water', [(p[0], p[1], z) for p in ccw(NB_POOL)])
    # mid-distance houses (hazed with the far field): (r10) darker walls with window bands, a drive to each
    for x, y, L2, W2, ang, eave, roof in MID_HOUSES:
        z0 = ground(x, y) - 0.4
        _block(geo, (x, y), (L2, W2), ang, z0, z0 + 0.4 + eave, 24 if roof != 'light' else 6, 'pl_far_wall',
               'pl_far_roof_' + roof, soffit=None)
        nb = dict(id='m%.0f' % x, c=(x, y), size=(L2, W2), ang=ang, eave=eave, floors=2 if eave > 4.0 else 1)
        _openings(geo, nb, z0, z0 + 0.4)
    return cs, L


def _ring_crown(geo, q, h, r, rs, leaf, zg, level):
    """(r10) the ring's crowns by distance from the lot: 0 belt_tree's lumps (by the fences), 1 two coarse lumps on a
    stem, 2 one lump (sometimes two) on a 3-sided stem -- low and broad (h / w <= 1 beyond the fences)."""
    x, y = q
    if level == 0:
        belt_tree(geo, q, h, r, rs, leaf, z=zg - 0.1, far=2)
    elif level == 1:
        belt_tree(geo, q, h, r, rs, leaf, z=zg - 0.1, far=3)
    else:
        tube(geo, 'pl_bark', [(x, y, zg - 0.2), (x, y, zg + 0.5 * h)], [0.025 * h, 0.012 * h], n=3)
        zc = zg + h - 0.42 * h
        blob(geo, leaf, (x, y, zc), (0.9 * r, 0.9 * r, 0.42 * h), rs, level=0, lump=0.18)
        if rs.rand() < 0.45:
            a = rs.uniform(0, 6.283)
            rr = r * rs.uniform(0.45, 0.65)
            blob(geo, leaf, (x + 0.6 * r * math.cos(a), y + 0.6 * r * math.sin(a), zg + h * rs.uniform(0.42, 0.62)),
                 (rr, rr, 0.8 * rr), rs, level=0, lump=0.18)


def near_trees(geo, rs, cs, L):
    """The ring of real trees round the lot out to RR: crowns of every size in clumps, roofs, lawns and roads between
    them (only the surveyed ones), tall dark conifers singly and in clumps; the far field takes over beyond.
    (r10) denser and less regular: 6.5 m spacing at ~0.8 acceptance, crowns x0.7-1.4, overhanging the fences by 2-3 m
    (bounded by the sight lines), two offset rows along the east fence (p28 / the orbit: the canopy closed to the
    fence; r5 left a 4-6 m bare strip there and one regular column)."""
    from shapely.geometry import Point, box
    from shapely.ops import unary_union
    keep = [box(X0, Y0, X1, Y1), Point(cs).buffer(L * 0.6 + 1.5)] + _keepouts()
    keep = unary_union(keep)
    ring = Point(CX, CY).buffer(RR + 4.0, 48).difference(keep)
    mats = ['pl_leaf_dark', 'pl_leaf_dark', 'pl_leaf', 'pl_leaf', 'pl_leaf_light']      # (r10: darker, as p28)
    pts = list(_scatter(ring, 6.5, rs, jitter=0.5))
    # the east fence: a row 0.8-2 m out (its crowns overhang the fence) and an offset row 5-7 m out
    for k, (dx, dy) in enumerate(((1.4, 0.0), (6.0, 3.25))):
        for y in np.arange(Y0 + 2.0 + dy, Y1, 6.5):
            q = (X1 + dx + rs.uniform(-0.6, 0.6), y + rs.uniform(-1.2, 1.2))
            if not keep.contains(Point(q)) or k == 0:
                pts.append(q)
    n = 0
    for q in pts:
        x, y = q
        d = max(abs(x - CX) - (X1 - X0) / 2, abs(y - CY) - (Y1 - Y0) / 2)
        if d < 0.5:
            continue
        rr = math.hypot(x - CX, y - CY)
        f = (math.sin(x / 23.0 + 1.3) * math.cos(y / 19.0 + 0.7) + 0.6 * math.sin((x + y) / 31.0 + 2.1)
             + 0.4 * math.sin((x - 2 * y) / 17.0))
        if rs.rand() > min(0.96, max(0.55, 0.80 + 0.22 * f)):
            continue
        zg = ground(x, y)
        u = rs.rand()
        clump = min(math.hypot(x - cx, y - cy) for cx, cy in CONIFER_CLUMPS) < 14.0
        if (clump and u < 0.75) or (d > 22 and u < 0.06):
            conifer(geo, q, rs.uniform(16, 26), rs.uniform(2.6, 3.8), rs, z=zg, tiers=2)
            n += 1
            continue
        if u < 0.30:
            h, r = rs.uniform(4.5, 7.5), rs.uniform(2.2, 3.4)            # small garden trees
        elif u < 0.86:
            h, r = rs.uniform(7.0, 11.0), rs.uniform(3.4, 5.0)           # the oaks
        else:
            h, r = rs.uniform(10.0, 14.0), rs.uniform(5.0, 6.8)          # a few big ones
        k = rs.uniform(0.7, 1.4)
        r *= k
        h *= 0.85 + 0.15 * k
        h = min(h, 2.0 * r + 1.0)                                         # broad crowns, h / w <= ~1
        cap = min(sight_cap(x, y, r), view_cap(x, y, r)) - zg
        if cap < 4.0:
            continue
        if cap < h:
            r *= max(0.6, cap / h)
            h = cap
        lvl = 0 if d < 14 else (1 if d < 40 else 2)
        _ring_crown(geo, q, h, r, rs, mats[rs.randint(len(mats))], zg, lvl)
        n += 1
    # the four columnar poplars seen S / SE of the lot in the spring photos (frame 133.7 s's rays; r3b).  (r10d) a
    # trunk over the lower third, then a narrow RAGGED column: four long lobes overlapping up the axis, each a little
    # off it and narrowing upward (r10's seven separate balls on a stick read as bead strings in p28, r5's one smooth
    # spindle as a pickle in p19 / the play view); ~2.6-3.0 m across low down as p19 shows them (r10d's 1.6-2.1 m read
    # as cypresses there), mid green with the light spring green at the top
    for x, top in ((18.8, 19.4), (13.5, 21.3), (10.1, 25.5), (6.3, 25.2)):
        q = (x, Y0 - 0.5)
        zb = _far_z(q[0], q[1]) - 0.1
        h = top - zb
        tube(geo, 'pl_bark', [(q[0], q[1], zb - 0.2), (q[0], q[1], zb + 0.90 * h)], [0.22, 0.05], n=5)
        for i, (f, kr) in enumerate(((0.40, 1.0), (0.53, 0.95), (0.66, 0.84), (0.78, 0.68), (0.89, 0.46))):
            a = rs.uniform(0, 6.283)
            o = rs.uniform(0.2, 0.45) * kr
            rr = rs.uniform(1.25, 1.50) * kr
            zc = zb + h * (f + rs.uniform(-0.015, 0.015))
            blob(geo, 'pl_leaf' if i < 3 else 'pl_leaf_light', (q[0] + o * math.cos(a), q[1] + o * math.sin(a), zc),
                 (rr, rr * rs.uniform(0.8, 1.0), 0.10 * h), rs, level=0, lump=0.30)
    return n


def far_conifers(geo, rs):
    """Tall conifers standing over the far field's broadleaf canopy (p28: dark spires singly and in clumps, redwood
    groves): real cones, so their silhouettes stand above the crowns the viewer draws; 110 .. 750 m out.
    (r10) irregular spires -- three stacked tiers of jittered radius / height, slightly off the axis, a soft top -- in
    loose groups of 2-5 (the r5 pairs of smooth cones read as flat party hats)."""
    from shapely.geometry import Point
    from shapely.ops import unary_union
    from shapely.prepared import prep
    keep = prep(unary_union(_keepouts()))
    n = 0
    pts = []
    for cx, cy in CONIFER_CLUMPS:                       # the clumps beyond the near ring
        if math.hypot(cx - CX, cy - CY) < RR:
            continue
        for k in range(rs.randint(6, 11)):
            a, d = rs.uniform(0, 6.283), 12.0 * math.sqrt(rs.rand())
            pts.append((cx + d * math.cos(a), cy + d * math.sin(a), 1.0))
    for k in range(14):                                # loose groups, thinning out with distance
        a = rs.uniform(0, 6.283)
        d = RR + 10 + (750 - RR) * rs.rand() ** 1.6
        gx, gy = CX + d * math.cos(a), CY + d * math.sin(a)
        for j in range(rs.randint(2, 6)):
            b, e = rs.uniform(0, 6.283), rs.uniform(3.0, 9.0)
            pts.append((gx + e * math.cos(b), gy + e * math.sin(b), 0.0))
    for x, y, grove in pts:
        if keep.contains(Point(x, y)):
            continue
        z = float(terrain(x, y)) - 0.3
        h = rs.uniform(22, 34) if grove else rs.uniform(15, 27)
        cap = view_cap(x, y, 0.2 * h) - z      # (r5) not over p28's sight lines to the field / mid houses
        if cap < 0.6 * h:
            continue
        h = min(h, cap)
        r = h * rs.uniform(0.16, 0.21)
        m = 'pl_far_conifer'
        ox, oy = rs.normal(0, 0.04 * r, 2)
        # (r10d) five shorter tiers, radii jittered +-20 %: a ragged pine / redwood outline (three tiers read as
        # stacked party hats -- Christmas trees -- in the approach frame and over p28's mid canopy)
        for i, (zf0, zf1, kr) in enumerate(((0.14, 0.42, 1.0), (0.30, 0.56, 0.84), (0.46, 0.70, 0.68), (0.62, 0.84, 0.50),
                                            (0.76, 0.99, 0.30))):
            j = rs.uniform(0.80, 1.20)
            cone(geo, m, (x + ox * i, y + oy * i), kr * r * j, z + (zf0 + rs.uniform(-0.04, 0.04)) * h,
                 z + (zf1 + rs.uniform(-0.03, 0.03)) * h, rs, n=6 if i < 2 else (5 if i < 4 else 4))
        n += 1
    return n


def _ring_radii():
    R = [RS, RS + 8.0, RR, RR + 14.0]
    while R[-1] < TERR['rim']:
        R.append(min(TERR['rim'], R[-1] * 1.13))
    return R


def _yard(c, rad, rs, n=11, off=(0.0, 0.0)):
    """(r10) an irregular clearing: a wobbly ring round c (radius rad +- 25 %), instead of r5's rectangles."""
    a = np.arange(n) * 2 * math.pi / n + rs.uniform(0, 1)
    k = 1.0 + 0.25 * np.sin(2 * a + rs.uniform(0, 6.28)) + 0.12 * rs.uniform(-1, 1, n)
    return [(c[0] + off[0] + rad * k[i] * math.cos(a[i]), c[1] + off[1] + rad * k[i] * math.sin(a[i])) for i in range(n)]


def far_sheet():
    """The far field's bounding sheet: on the ground at RS, the crown layer's top (terrain + HMAX) from RR out to the
    rim; the viewer marches each pixel's ray down through the layer (looks/backdrop.js)."""
    geo = Geo()
    R = _ring_radii()
    na = 128
    an = np.arange(na) * 2 * math.pi / na
    rows = []
    for i, r in enumerate(R):
        x, y = CX + r * np.cos(an), CY + r * np.sin(an)
        k = min(1.0, max(0.0, (r - RS) / (RR - RS)))
        # (r10) the highest terrain over each vertex's two facets (the skyline is the rim's: a sheet edge drawn between
        # azimuth samples had cut it into steps), plus a margin that grows toward the rim
        zt = terrain(x, y)
        for s in (-0.5, -0.25, 0.25, 0.5):
            a2 = an + s * 2 * math.pi / na
            zt = np.maximum(zt, terrain(CX + r * np.cos(a2), CY + r * np.sin(a2)))
        z = zt + HMAX * k + (2.5 + 6.0 * (r / TERR['rim']) ** 2 if r > RR + 1 else 0.0)
        if i == 0:
            z = np.array([_far_z(px, py) for px, py in zip(x, y)]) - 0.05
        rows.append(np.stack([x, y, z], -1))
    V = np.vstack(rows)
    F = []
    for i in range(len(R) - 1):
        for j in range(na):
            a, b = i * na + j, i * na + (j + 1) % na
            F += [(a, b, a + na), (b, b + na, a + na)]
    F = np.array(F)
    # smooth normals (the viewer's march takes the terrain's own normal; these only serve as a fallback)
    P = V[F]
    fn = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0])
    N = np.zeros_like(V)
    for k in range(3):
        np.add.at(N, F[:, k], fn)
    N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
    if (N[:, 2] < 0).mean() > 0.5:
        F = F[:, ::-1]
        N = -N
    geo.mesh('pl_far_canopy').add(V, N, V[:, :2].copy(), F)
    rs = _seed('sheet')
    clear = []
    for nb in NEIGHBOURS:
        clear.append([nb['c'][0], nb['c'][1], nb['size'][0] / 2 + 3.0, nb['size'][1] / 2 + 3.0, nb['ang']])
    for x, y, L, W, ang, _e, _r in MID_HOUSES:
        clear.append([x, y, L / 2 + 2.0, W / 2 + 2.0, ang])
    # (r10) irregular yards round the mid houses (a little toward p28's camera, which sees them over bare winter
    # crowns) and an irregular meadow edge on the big field's near half -- r5's straight 28 m / 76 m rectangles read
    # as bald patches cut for one view
    polys = []
    for x, y, L, W, ang, _e, _r in MID_HOUSES:
        d = np.array(P28_EYE[:2]) - (x, y)
        d /= np.linalg.norm(d)
        polys.append(_yard((x, y), max(L, W) / 2 + 7.0, rs, off=tuple(d * 6.0)))
    polys.append(_yard((-160.0, -78.0), 30.0, rs, n=15))
    rnd = lambda v: [round(float(t), 2) for t in v]
    bd = dict(c=rnd((CX, CY)), rs=RS, rr=RR, hmax=HMAX,
              terr=dict(z0=TERR['z0'], aNE=TERR['aNE'], aSW=TERR['aSW'], foot=rnd(TERR['foot']), flat=rnd(TERR['flat']),
                        B=rnd(TERR['B']), B2=rnd(TERR['B2']), rim=TERR['rim'], rh=rnd(TERR['rh']), H=rnd(TERR['H']),
                        tilt=rnd(TERR['tilt']), bay=rnd(TERR['bay']), nk=NK, tab=rnd(np.ravel(rim_table() * [1, 1e4, 1, 1])),
                        near=rnd(NEAR['r'] + NEAR['out']), drop=rnd(P28_DROP[4]), eye=rnd(P28_EYE[:2])),
              mask=dict(c=rnd((CX, CY)), half=720.0, n=1024),
              clear=[rnd(c) for c in clear], clearPolys=[rnd(np.ravel(p)) for p in polys],
              fields=[rnd(np.ravel(f)) for f in FIELDS],
              roads=[[w] + rnd(np.ravel(p)) for w, p in ROADS],
              pools=[rnd(np.ravel(p['ring'])) for p in POOLS])
    return Part('plant_far', geo, group='backdrop', extras=dict(bd=bd))


def context():
    geo = Geo()
    rs = _seed('context')
    cs, L = neighbours(geo)
    n = near_trees(geo, rs, cs, L)
    n += far_conifers(geo, rs)
    return Part('plant_context', geo, group='backdrop', extras=dict(trees=n))


def build():
    return [context(), far_sheet()]


if __name__ == '__main__':
    for p in build():
        print('%-14s %7d' % (p.name, p.ntri), p.extras.get('trees', ''))
