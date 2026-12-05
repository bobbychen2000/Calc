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
TERR = dict(z0=ZFAR, aNE=0.60, aSW=3.86, foot=(135.0, 0.13), flat=(650.0, 1180.0), B=(41.0, 0.0, -41.0),
            B2=(22.0, 11.0, 18.0), rim=1840.0, rh=(1520.0, 200.0), H=(95.0, 205.0, 0.22))
RS, RR, HMAX = 126.0, 150.0, 15.0              # sheet: from RS (on the ground) to full height at RR; crown layer depth


def terrain(x, y):
    T = TERR
    x = np.asarray(x, float)
    y = np.asarray(y, float)
    dx, dy = x - CX, y - CY
    r = np.hypot(dx, dy)
    a = np.arctan2(dy, dx)
    wne = np.maximum(0.0, np.cos(a - T['aNE'])) ** 2
    wsw = np.maximum(0.0, np.cos(a - T['aSW'])) ** 2
    ss = lambda e0, e1, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - e0) / (e1 - e0), 0.0, 1.0))
    b = T['B'][0] + T['B'][1] * wsw + T['B'][2] * wne
    rh = T['rh'][0] + T['rh'][1] * wsw
    b2 = T['B2'][0] + T['B2'][1] * wsw + T['B2'][2] * wne
    base = (T['z0'] + T['foot'][1] * wne * np.maximum(0.0, r - T['foot'][0]) + b * ss(T['flat'][0], T['flat'][1], r)
            + b2 * np.clip((r - T['flat'][1]) / (rh - T['flat'][1]), 0.0, 1.0))
    n = 0.5 * np.sin(5 * a + 1.3) + 0.3 * np.sin(11 * a + 4.1) + 0.2 * np.sin(23 * a + 0.7)
    h = T['z0'] + (T['H'][0] + T['H'][1] * wne) * (1 + T['H'][2] * n)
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
    dict(id='A1', c=(7.5, -68.5), size=(18.0, 17.0), ang=-44, eave=4.8, pitch=22, wall='pl_nb_stucco', roof='pl_nb_tile'),
    dict(id='A2', c=(-3.6, -55.3), size=(13.8, 10.0), ang=-19.5, eave=4.4, pitch=22, wall='pl_nb_stucco', roof='pl_nb_tile'),
    dict(id='B', c=(-14.0, -122.0), size=(20.0, 14.0), ang=-30, eave=6.2, pitch=22, wall='pl_nb_stucco', roof='pl_nb_tile'),
    dict(id='Bw', c=(-40.8, -138.5), size=(12.0, 10.0), ang=-30, eave=3.6, pitch=0.5, wall='pl_nb_stucco', roof='pl_far_roof_light'),
    dict(id='D1', c=(-67.5, -35.3), size=(23.5, 11.0), ang=90, eave=6.0, pitch=30, wall='pl_nb_stucco', roof='pl_nb_slate'),
    dict(id='D2', c=(-59.5, -32.5), size=(11.0, 6.0), ang=90, eave=3.5, pitch=28, wall='pl_nb_stucco', roof='pl_nb_slate'),
    dict(id='E', c=(-78.9, 2.8), size=(9.3, 6.5), ang=82, eave=3.0, pitch=24, wall='pl_nb_stone', roof='pl_nb_slate'),
]
NB_POOL = [(-67.9, -10.0), (-65.3, 7.5), (-70.4, 6.5), (-70.6, -8.8)]      # p28's corners cast at the deck's level
NB_DECK = [(-62.5, -13.0), (-61.0, 10.5), (-74.0, 11.5), (-75.5, -13.0)]
NB_LAWN = [(-48.0, -16.0), (-48.0, 21.0), (-62.0, 22.0), (-62.0, -16.0)]
POOLS = [dict(ring=NB_POOL, z=0.33)]
# mid-distance houses on p28 (roof centres cast at 3 m; size / roof by look): x, y, length, width, angle, eave, roof
MID_HOUSES = [
    (-146.3, -395.0, 18, 11, -30, 5.5, 'tile'), (-149.0, -348.4, 16, 10, 60, 4.0, 'tile'), (-105.9, -369.3, 20, 12, -30, 3.2, 'grey'),
    (-77.1, -195.3, 24, 11, -40, 3.0, 'grey'), (-141.9, -248.6, 15, 10, -35, 3.2, 'light'), (-180.7, -176.0, 22, 10, -35, 3.0, 'grey'),
    (-133.8, -70.6, 20, 9, -20, 3.0, 'grey'), (-106.7, -24.4, 18, 8, 80, 2.8, 'grey'), (-108.8, -0.3, 11, 8, 75, 2.8, 'light'),
    (-101.5, 9.5, 9, 6, 80, 2.8, 'grey'), (-123.6, 14.7, 12, 8, 80, 3.0, 'grey'), (-235.9, -106.9, 20, 11, -30, 3.2, 'light'),
    (-339.1, -72.1, 24, 12, -30, 3.5, 'grey'), (-128.3, -164.8, 18, 11, -40, 3.2, 'tile'), (-42.4, -185.8, 18, 12, -30, 4.5, 'tile'),
]
# the open land p28 shows: the freeway (a straight NS band ~600 m W of the lot) and the green fields either side of it;
# the road between A and B
FIELDS = [[(-198.0, -127.0), (-262.0, -178.0), (-292.0, -190.0), (-300.0, -120.0), (-330.0, 2.0), (-255.0, -4.0),
           (-198.0, -61.0)],
          [(-340.0, -150.0), (-430.0, -250.0), (-610.0, -60.0), (-350.0, 6.0)]]
ROADS = [(40.0, [(-235.0, -700.0), (-270.0, -330.0), (-300.0, -120.0), (-335.0, 0.0), (-380.0, 160.0), (-440.0, 420.0)]),
         (7.0, [(30.0, -128.0), (2.6, -102.0), (-18.6, -80.6), (-36.0, -62.0)])]
CONIFER_CLUMPS = [(-105.0, -95.0), (95.0, 80.0), (-30.0, 120.0), (-160.0, -120.0), (-60.0, -230.0), (120.0, -140.0),
                  (180.0, 60.0), (-210.0, 40.0)]


# p28's camera (world metres) and the near half of the big field W of the lot that it sees over the trees (rows 215-260
# of the 2000-px comparison): the ring's crowns and the far field's first ~70 m toward it stay under those sight lines
# (r5: the field's near half had been hidden behind 12-16 m crowns at 150-200 m that p28 shows as lawns and bare trees)
P28_EYE = (50.6, 33.6, 38.1)
FIELD_VIEW_CLEAR = [(-165.0, -80.0, 38.0, 30.0, 27.0)]       # (x, y, half length, half width, angle deg)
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
    """The surveyed mid houses' eave corners and centres (p28 shows them over bare winter crowns)."""
    global _HOUSE_PTS
    if _HOUSE_PTS is None:
        P = []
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


def neighbours(geo):
    from shapely.geometry import Polygon
    for nb in NEIGHBOURS:
        z0 = min(ground(*p) for p in [nb['c']]) - 0.3
        _block(geo, nb['c'], nb['size'], nb['ang'], z0, z0 + 0.3 + nb['eave'], nb['pitch'], nb['wall'], nb['roof'])
    # the shake-roofed building at the SW corner (aerial: its roof runs off the bottom edge)
    bb = plan.site('site.structure_south')['bbox']
    p0 = np.asarray(plan.aerial_xy((bb[0], bb[1]), 2.6), float)
    p1 = np.asarray(plan.aerial_xy((bb[2], bb[1]), 2.6), float)
    L = float(np.linalg.norm(p1 - p0))
    W = 7.0
    cs = ((p0[0] + p1[0]) / 2, p0[1] - W / 2 + 0.5)
    _block(geo, cs, (L - 1.0, W - 1.0), math.degrees(math.atan2(p1[1] - p0[1], p1[0] - p0[0])), -1.0, 2.6, 24,
           'pl_nb_stucco', 'pl_nb_shake')
    # the western neighbour's pool, deck and lawn (p28: the pool in front of the stone pool house E)
    ccw = lambda P: P if Polygon(P).exterior.is_ccw else P[::-1]
    geo.poly('pl_nb_lawn', [(p[0], p[1], _far_z(p[0], p[1]) + 0.04) for p in ccw(NB_LAWN)])
    z = POOLS[0]['z']
    geo.poly('pl_nb_deck', [(p[0], p[1], z - 0.03) for p in ccw(NB_DECK)])
    geo.poly('pl_nb_water', [(p[0], p[1], z) for p in ccw(NB_POOL)])
    # mid-distance houses (hazed with the far field)
    for x, y, L, W, ang, eave, roof in MID_HOUSES:
        z0 = ground(x, y) - 0.4
        _block(geo, (x, y), (L, W), ang, z0, z0 + 0.4 + eave, 24 if roof != 'light' else 6, 'pl_far_wall',
               'pl_far_roof_' + roof, soffit=None)
    return cs, L


def near_trees(geo, rs, cs, L):
    """The ring of real trees round the lot out to RR: crowns of every size in clumps, roofs, lawns and roads between
    them (only the surveyed ones), tall dark conifers singly and in clumps; the far field takes over beyond."""
    from shapely.geometry import Point, box
    from shapely.ops import unary_union
    keep = [box(X0, Y0, X1, Y1), Point(cs).buffer(L * 0.6 + 1.5)] + _keepouts()
    keep = unary_union(keep)
    ring = Point(CX, CY).buffer(RR + 4.0, 48).difference(keep)
    mats = ['pl_leaf_dark', 'pl_leaf', 'pl_leaf', 'pl_leaf_light', 'pl_leaf_yellow']
    n = 0
    for q in _scatter(ring, 8.4, rs, jitter=0.48):
        x, y = q
        d = max(abs(x - CX) - (X1 - X0) / 2, abs(y - CY) - (Y1 - Y0) / 2)
        rr = math.hypot(x - CX, y - CY)
        # clumps and gaps: a slow field decides how many grid points carry a tree
        f = (math.sin(x / 23.0 + 1.3) * math.cos(y / 19.0 + 0.7) + 0.6 * math.sin((x + y) / 31.0 + 2.1)
             + 0.4 * math.sin((x - 2 * y) / 17.0))
        # (r5: +0.04, and no wide gaps within 30 m of the lot: the orbit frames show the canopy closed round it)
        if rs.rand() > min(0.97, max(0.29 if d > 30 else 0.62, 0.74 + 0.27 * f)) - 0.08 * d / 105:
            continue
        zg = ground(x, y)
        u = rs.rand()
        clump = min(math.hypot(x - cx, y - cy) for cx, cy in CONIFER_CLUMPS) < 14.0
        if (clump and u < 0.75) or (d > 22 and u < 0.08):
            conifer(geo, q, rs.uniform(16, 26), rs.uniform(2.6, 3.8), rs, z=zg, tiers=2)
            n += 1
            continue
        if u < 0.32:
            h, r = rs.uniform(4.5, 7.5), rs.uniform(2.0, 3.2)            # small garden trees
        elif u < 0.86:
            h, r = rs.uniform(7.5, 12.0), rs.uniform(3.2, 4.8)           # the oaks
        else:
            h, r = rs.uniform(12.0, 16.0), rs.uniform(5.0, 6.6)          # a few big ones
        # (r5) grown so the canopy closes as in the orbit frames instead of showing the ground between the trees (the
        # outer ring's two-lump crowns cover less than r)
        r *= 1.25 if d > 16 else 1.12
        cap = min(sight_cap(x, y, r), view_cap(x, y, r)) - zg
        if cap < 4.0:
            continue
        if cap < h:
            r *= max(0.6, cap / h)
            h = cap
        # the outer part of the ring (beyond ~25 m from the lot) as two-lump crowns (r4: the far field's crowns meet them)
        belt_tree(geo, q, h, r, rs, mats[rs.randint(len(mats))], z=zg - 0.1, far=1 + (d > 16) + (d > 34 or rr > RR - 30))
        n += 1
    # (r4: the row of tall trees along the lane is gone -- p28 shows them BARE, lacy poplars through which house A shows;
    # as leafy columns they hid A.  The far field's bare crowns carry the winter trees.)
    # the four columnar poplars seen S / SE of the lot in the spring photos (frame 133.7 s's rays; r3b)
    for x, top in ((18.8, 19.4), (13.5, 21.3), (10.1, 25.5), (6.3, 25.2)):
        q = (x, Y0 - 0.5)
        zb = _far_z(q[0], q[1]) - 0.1
        # (r5) as planting.poplar, but the light leaf: p19 shows them airy, light green (pl_leaf drew dark columns)
        h = (top - zb) / 1.03
        tube(geo, 'pl_bark', [(q[0], q[1], zb - 0.2), (q[0], q[1], zb + 0.3 * h)], [0.2, 0.15], n=5)
        blob(geo, 'pl_leaf_light', (q[0], q[1], zb + 0.58 * h), (1.5, 1.5, 0.43 * h), rs, level=1, lump=0.12)
    return n


def far_conifers(geo, rs):
    """Tall conifers standing over the far field's broadleaf canopy (p28: dark spires singly and in clumps, redwood
    groves): real cones, so their silhouettes stand above the crowns the viewer draws; 150 .. 750 m out."""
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
    for k in range(60):                                # singly, thinning out with distance (r5: 130 read as a
                                                       # forest of spikes over the canopy; p28 shows a few)
        a = rs.uniform(0, 6.283)
        d = RR + 6 + (750 - RR) * rs.rand() ** 1.6
        pts.append((CX + d * math.cos(a), CY + d * math.sin(a), 0.0))
    for x, y, grove in pts:
        if keep.contains(Point(x, y)):
            continue
        z = float(terrain(x, y)) - 0.3
        h = rs.uniform(22, 34) if grove else rs.uniform(16, 28)
        cap = view_cap(x, y, 0.2 * h) - z      # (r5) not over p28's sight lines to the field / mid houses
        if cap < 0.6 * h:
            continue
        h = min(h, cap)
        r = h * rs.uniform(0.17, 0.22)                 # (r5: broader, redwood-like; 0.13-0.17 read as spikes)
        m = 'pl_far_conifer'
        cone(geo, m, (x, y), r, z + 0.18 * h, z + 0.62 * h, rs, n=6)
        cone(geo, m, (x, y), 0.68 * r, z + 0.5 * h, z + h, rs, n=5)
        n += 1
    return n


def _ring_radii():
    R = [RS, RS + 8.0, RR, RR + 14.0]
    while R[-1] < TERR['rim']:
        R.append(min(TERR['rim'], R[-1] * 1.13))
    return R


def far_sheet():
    """The far field's bounding sheet: on the ground at RS, the crown layer's top (terrain + HMAX) from RR out to the
    rim; the viewer marches each pixel's ray down through the layer (looks/backdrop.js)."""
    geo = Geo()
    R = _ring_radii()
    na = 120
    an = np.arange(na) * 2 * math.pi / na
    rows = []
    for i, r in enumerate(R):
        x, y = CX + r * np.cos(an), CY + r * np.sin(an)
        k = min(1.0, max(0.0, (r - RS) / (RR - RS)))
        z = terrain(x, y) + HMAX * k + (2.5 if r > RR + 1 else 0.0)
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
    # smooth normals (the viewer's march takes the terrain's own normal; these only serve the white model's clay)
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
    clear = []
    for nb in NEIGHBOURS:
        clear.append([nb['c'][0], nb['c'][1], nb['size'][0] / 2 + 3.0, nb['size'][1] / 2 + 3.0, nb['ang']])
    for x, y, L, W, ang, _e, _r in MID_HOUSES:
        clear.append([x, y, L / 2 + 4.0, W / 2 + 4.0, ang])
    clear += [list(c) for c in FIELD_VIEW_CLEAR]
    # (r5) a yard in front of each surveyed mid house toward p28's camera: the far field's crowns there had hidden the
    # houses p28 shows over bare winter trees
    for x, y, L, W, ang, _e, _r in MID_HOUSES:
        d = np.array(P28_EYE[:2]) - (x, y)
        d /= np.linalg.norm(d)
        c = np.array((x, y)) + d * 16.0
        clear.append([c[0], c[1], 14.0, max(L, W) / 2 + 3.0, math.degrees(math.atan2(d[1], d[0]))])
    rnd = lambda v: [round(float(t), 2) for t in v]
    bd = dict(c=rnd((CX, CY)), rs=RS, rr=RR, hmax=HMAX,
              terr=dict(z0=TERR['z0'], aNE=TERR['aNE'], aSW=TERR['aSW'], foot=rnd(TERR['foot']), flat=rnd(TERR['flat']),
                        B=rnd(TERR['B']), B2=rnd(TERR['B2']), rim=TERR['rim'], rh=rnd(TERR['rh']), H=rnd(TERR['H'])),
              mask=dict(c=rnd((CX, CY)), half=720.0, n=1024),
              clear=[rnd(c) for c in clear], fields=[rnd(np.ravel(f)) for f in FIELDS],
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
