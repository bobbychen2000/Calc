"""Zone 'backdrop': everything beyond the lot -- neighbour houses, their pools and decks, the far redwood clumps,
the far canopy and hills (part plant_context, group 'backdrop').  Split out of model/zones/planting.py (round 4) so
the lot's plants and the surroundings can be worked on separately; it reuses planting's builders and materials."""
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

MATERIALS = {}               # planting's MATERIALS hold the backdrop's names (pl_far_*, neighbours): zone 'planting' is built first

def _block(geo, c, size, ang, z0, eave, pitch, wall, roof, over=0.5, flat_top=None):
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
    geo.poly('pl_nb_stucco', [d, c2, b, a])                 # soffit


# neighbour buildings: (centre x, y), (length, width), angle deg, eave, pitch, wall, roof  -- from p28 ground rays
NEIGHBOURS = [
    dict(c=(5.0, -57.0), size=(22.0, 15.0), ang=-18, eave=6.3, pitch=22, wall='pl_nb_stucco', roof='pl_nb_tile'),   # A
    dict(c=(-9.5, -49.5), size=(12.0, 11.0), ang=-18, eave=3.4, pitch=22, wall='pl_nb_stucco', roof='pl_nb_tile'),  # A wing
    dict(c=(-33.0, -128.0), size=(28.0, 16.0), ang=35, eave=6.0, pitch=22, wall='pl_nb_stucco', roof='pl_nb_tile'),  # B
    dict(c=(-76.0, -31.0), size=(19.0, 13.0), ang=82, eave=6.0, pitch=30, wall='pl_nb_stucco', roof='pl_nb_slate'),  # D
    dict(c=(-73.0, 4.5), size=(12.0, 6.0), ang=70, eave=3.0, pitch=24, wall='pl_nb_stone', roof='pl_nb_slate'),     # E
]
NB_POOL = [(-55.1, -5.2), (-53.9, 8.9), (-58.1, 9.3), (-58.5, -3.8)]
NB_DECK = [(-52.7, -5.8), (-47.8, 9.6), (-61.9, 17.9), (-66.8, -1.8)]
CONIFER_CLUMPS = [(-105.0, -95.0), (95.0, 80.0), (-30.0, 120.0)]    # far redwood clumps (p28: beyond house B; NE; N)


def context():
    from shapely.geometry import Point, Polygon, box
    from shapely.ops import unary_union
    geo = Geo()
    rs = _seed('context')
    for nb in NEIGHBOURS:
        _block(geo, nb['c'], nb['size'], nb['ang'], ZFAR, nb['eave'], nb['pitch'], nb['wall'], nb['roof'])
    # the shake-roofed building at the SW corner (aerial: its roof runs off the bottom edge)
    bb = plan.site('site.structure_south')['bbox']
    p0 = np.asarray(plan.aerial_xy((bb[0], bb[1]), 2.6), float)
    p1 = np.asarray(plan.aerial_xy((bb[2], bb[1]), 2.6), float)
    L = float(np.linalg.norm(p1 - p0))
    W = 7.0
    cs = ((p0[0] + p1[0]) / 2, p0[1] - W / 2 + 0.5)
    _block(geo, cs, (L - 1.0, W - 1.0), math.degrees(math.atan2(p1[1] - p0[1], p1[0] - p0[0])), -1.0, 2.6, 24,
           'pl_nb_stucco', 'pl_nb_shake')
    # the western neighbour's pool, deck and lawn
    z = max(_far_z(p[0], p[1]) for p in NB_DECK + [(-47.5, -14), (-47.5, 20), (-68, 22), (-68, -12)]) + 0.06
    geo.poly('pl_nb_lawn', [(-47.5, -14, z - 0.02), (-47.5, 20, z - 0.02), (-68, 22, z - 0.02), (-68, -12, z - 0.02)][::-1])
    geo.poly('pl_nb_deck', [(p[0], p[1], z) for p in NB_DECK][::-1] if Polygon(NB_DECK).exterior.is_ccw is False
             else [(p[0], p[1], z) for p in NB_DECK])
    pool = NB_POOL if Polygon(NB_POOL).exterior.is_ccw else NB_POOL[::-1]
    geo.poly('pl_nb_water', [(p[0], p[1], z + 0.03) for p in pool])
    # trees around: none on the buildings, the neighbour's pool lawn, the street + lane (zone ground), the aerial's own
    # footprint.  p28 and the high orbit show a wooded neighbourhood, NOT a closed canopy: crowns of every size in
    # clumps, lawns, roofs and roads between them, tall dark conifers standing singly above the oaks.  (r1 laid equal
    # crowns on a grid: a carpet that swallowed the lot in the aerial view.)
    x0, y0, x1, y1 = plan.EXTENT
    keep = [box(x0, y0, x1, y1), Polygon(NB_DECK).buffer(3.0), box(-68, -14, -47.5, 22), _drive_keep(2.5)]
    for nb in NEIGHBOURS:
        keep.append(Point(nb['c']).buffer(max(nb['size']) * 0.62 + 2.5))
    keep.append(Point(cs).buffer(L * 0.6 + 1.5))
    # clearings: lawns / paddocks between the houses (p28: the open field NW, lawns round the neighbours)
    for cx, cy, rx, ry in ((-95, 60, 34, 22), (70, -75, 22, 30), (-70, -60, 16, 20), (88, 5, 14, 24), (20, 75, 20, 12),
                           (-20, -100, 26, 9), (-120, -20, 18, 26), (110, 90, 26, 18)):
        from shapely import affinity
        keep.append(affinity.scale(Point(cx, cy).buffer(1.0), rx, ry))
    keep = unary_union(keep)
    ring = box(x0 - 105, y0 - 105, x1 + 105, y1 + 105).difference(keep)
    mats = ['pl_leaf_dark', 'pl_leaf', 'pl_leaf', 'pl_leaf_light', 'pl_leaf_yellow']
    n = 0
    lotc = np.array([(x0 + x1) / 2, (y0 + y1) / 2])
    for q in _scatter(ring, 8.2, rs, jitter=0.48):       # r3b: 7.6 -> 8.2 (budget: birch strands, redwoods, roses)
        x, y = q
        d = max(abs(x - lotc[0]) - (x1 - x0) / 2, abs(y - lotc[1]) - (y1 - y0) / 2)
        # clumps and gaps: a slow field decides how many grid points carry a tree (15 .. 90 %)
        f = (math.sin(x / 23.0 + 1.3) * math.cos(y / 19.0 + 0.7) + 0.6 * math.sin((x + y) / 31.0 + 2.1)
             + 0.4 * math.sin((x - 2 * y) / 17.0))
        if rs.rand() > min(0.95, max(0.22, 0.66 + 0.27 * f)) - 0.10 * d / 105:
            continue
        zg = _far_z(x, y)
        u = rs.rand()
        clump = min(math.hypot(x - cx, y - cy) for cx, cy in CONIFER_CLUMPS) < 13.0
        if (clump and u < 0.75) or (d > 22 and u < 0.07):
            conifer(geo, q, rs.uniform(15, 24), rs.uniform(2.6, 3.8), rs, z=zg, tiers=2)
            n += 1
            continue
        if u < 0.36:
            h, r = rs.uniform(4.0, 7.0), rs.uniform(1.9, 3.0)            # small garden trees
        elif u < 0.86:
            h, r = rs.uniform(7.0, 11.5), rs.uniform(3.0, 4.6)           # the oaks
        else:
            h, r = rs.uniform(12.0, 16.0), rs.uniform(5.0, 6.6)          # a few big ones
        cap = sight_cap(x, y, r) - zg
        if cap < 4.0:
            continue
        if cap < h:
            r *= max(0.6, cap / h)
            h = cap
        belt_tree(geo, q, h, r, rs, mats[rs.randint(len(mats))], z=zg - 0.1, far=1 + (d > 28) + (d > 60))
        n += 1
    # a row of tall trees along the east side of the lane to the street (p28: tall bare crowns in a line there; zone
    # ground's lane runs x -40.6 .. -35.0 from y -42 to -89)
    for i, yy in enumerate((-50.0, -58.5, -66.0, -74.5, -82.0)):
        q = (-32.6 + rs.uniform(-0.4, 0.4), yy + rs.uniform(-1.0, 1.0))
        belt_tree(geo, q, rs.uniform(15.0, 18.5), rs.uniform(3.0, 3.7), rs, ('pl_leaf', 'pl_leaf_light')[i % 2],
                  z=_far_z(q[0], q[1]) - 0.1, form=2, far=2)
        n += 1
    # the four columnar poplars seen S / SE of the lot in the spring photos: their tips on frame 133.7 s's rays (an SfM
    # camera, 1 px) at the plan's south edge, (x, top z): p26 agrees within 20-35 px; p19 (model-fitted, the tips at its
    # wide-angle edge) puts them ~5 m nearer and ~3 m lower (r3b; r3's three stood 4-8 m too far east, 4 m too low)
    for x, top in ((18.8, 19.4), (13.5, 21.3), (10.1, 25.5), (6.3, 25.2)):
        q = (x, y0 - 0.5)
        zb = _far_z(q[0], q[1]) - 0.1
        poplar(geo, q, (top - zb) / 1.03, 1.5, rs, z=zb)
    # far canopy: a lumpy green annulus 110 .. 700 m out, tops 9-14 m
    R = [118.0, 170.0, 260.0, 420.0, 700.0]
    na = 56
    c = lotc
    grid = []
    for i, rr in enumerate(R):
        an = np.arange(na) * 2 * math.pi / na + (0.5 * math.pi / na if i % 2 else 0)
        zz = ZFAR + (9.0 + 5.0 * rs.rand(na)) * (1.0 if i else 0.0) + (0 if i else -0.5)
        grid.append(np.stack([c[0] + rr * np.cos(an), c[1] + rr * np.sin(an), zz], -1))
    V = np.vstack(grid)
    F = []
    for i in range(len(R) - 1):
        for j in range(na):
            a, b = i * na + j, i * na + (j + 1) % na
            F += [(a, a + na, b), (b, a + na, b + na)]
    _flat(geo, 'pl_far_canopy', V, np.array(F))
    # wooded hills on the horizon behind p28's camera (world +X +Y: the video's first shot shows them); p28 itself looks
    # toward -X -Y over flat land to a far shore, so the rim stays low there
    R2 = [700.0, 1100.0, 1700.0, 2400.0]
    na = 48
    an = np.arange(na) * 2 * math.pi / na
    az = np.degrees(an)                                         # 0 = +X, 90 = +Y
    w = 0.5 + 0.5 * np.cos(np.radians(az - 45.0))               # 1 toward +X +Y
    prof = (6 + 110 * w ** 2.5) * (0.75 + 0.5 * rs.rand(na))
    grid = []
    for i, rr in enumerate(R2):
        k = (0.0, 0.35, 1.0, 0.8)[i]
        zz = ZFAR + 10.0 + prof * k * (0.85 + 0.3 * rs.rand(na))
        grid.append(np.stack([c[0] + rr * np.cos(an), c[1] + rr * np.sin(an), zz], -1))
    V = np.vstack(grid)
    F = []
    for i in range(len(R2) - 1):
        for j in range(na):
            a, b = i * na + j, i * na + (j + 1) % na
            F += [(a, a + na, b), (b, a + na, b + na)]
    _flat(geo, 'pl_far_hill', V, np.array(F))
    return Part('plant_context', geo, group='backdrop', extras=dict(trees=n))



def build():
    return [context()]


if __name__ == '__main__':
    for p in build():
        print('%-14s %7d' % (p.name, p.ntri), p.extras)
