"""Zone 'planting' of house 2: every plant of the lot and the surroundings (white model: low-poly lumpy crowns).

SEASON: the video's (spring, in leaf), not the winter aerial's bare limbs.  Positions come from survey/site.json (aerial
p29 pixels; a crown's pixel is taken at the crown's own height, model/plan.py), crown heights from the aerial rays drawn
into the high oblique p28 (out/tmp/planting/tracks.py) and the spring orbit frames; where neither shows a top the
height is a typical one for the species (marked 'typ' in TREES).

Parts:
  plant_trees     the site trees.  Forms as the photographs show them (FORMS / TREES hold each tree's evidence):
                  the crape myrtles of the patio (vase_tree: one tan trunk, a flat-topped vase of limbs, small leaf
                  tufts at the branch ends only -- the house shows through), the Japanese maples (open_tree with
                  `fine` pads: layered sprays on ascending limbs; the three-stemmed one in the terrace planter, the
                  domes by the stairs / the arbor / in the lawn planter, the upright coral-bark maple left of the
                  fireplace), the white-birch group of THREE trunks right of the entry (birch: thin arching limbs,
                  hanging strands 0.1-0.2 m wide and 1-3 m long in their own material, a ragged curtain down to ~1.8 m),
                  the layered dogwood by the porch, the big spreading
                  tree at the motor court's NW corner, five open fruit trees on the orchard terrace, the square grey
                  planter with a standard tree on the north porch (planter_tree).
                  Every crown keeps CLEAR (0.42 m) from the house and never reaches under a roof (the house zone's
                  mesh is the obstacle: _obstacle / house_bad; lumps are shrunk, pushed off or dropped).
  plant_shrubs    the 10 round shrubs, the three hedges (a row of clipped balls west of the synthetic lawn, the hedge
                  mass along the gravel path, the tall west boundary screen), the bed plants: small mounds on the
                  mulch where the aerial shows them (BED_PLANTS / BED_SHRUBS, aerial pixels) or at the density the
                  ground photographs show (BED_SCATTER), the ten tree roses and the low tufts lining the curved SE
                  walk (STANDARDS / WALK_TUFTS), the broad shrub and the lavender of the west porch bed, and the two
                  loose shrubs flanking the entry steps.  No plant stands inside a retaining wall (off_walls)
  plant_belts     the tree belts inside the aerial's footprint: north (dark evergreen oaks; a low line NW of the
                  pool; the big live oak behind the fireplace), east (leafy trees 10-14 m and four tall evergreens
                  beside the orchard / lawn, REDWOODS), south (the yellow-green screen with a few birches, 8-10 m SW of
                  the front lawn), west (a lower screen), each with a closed hedge / understorey along its lot side;
                  a belt stops at a retaining wall's high face and its hedge overhangs the face by 0.3 m at most
                  (behind_walls); four crown forms and a spread of sizes (belt_tree), none on the driveway's run to
                  the lot edge; kept under the sight lines of the views that see the yard (SIGHT_EYES / SIGHT_SKIP)
  plant_context   beyond the aerial: neighbour buildings seen in p28 (positions = p28 rays on the ground plane, +-2 m:
                  the tile-roofed house south of the lot and the one across its road, the shake-roofed building at the
                  SW corner, the grey-roofed house and the pool + pool house to the west), trees around them in
                  clumps with clearings between (small garden trees, oaks, a few big crowns, single tall conifers and
                  three far conifer clumps; two coarse lumps each beyond 60 m; none on zone ground's street / lane, a
                  row of tall trees along the lane's east side), standing on the far ground as zone ground lays it
                  (_far_z), three columnar poplars, a far canopy and wooded hills on the horizon.

Crowns are lumps (displaced icospheres) with SHARED vertices and smooth normals (r3, the looks lane's request: the
foliage look shades the round form, not facets; the GLB is half the size); trunks are round-shaded tapered tubes.
Everything is seeded.
"""
from __future__ import annotations

import math
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, HERE)
from model import plan  # noqa: E402
from model.kit import Geo, Part  # noqa: E402

MATERIALS = {
    'pl_leaf': dict(color=(0.085, 0.20, 0.035), roughness=0.95),          # fresh mid green
    'pl_leaf_light': dict(color=(0.16, 0.30, 0.05), roughness=0.95),      # spring / yellow-green
    'pl_leaf_dark': dict(color=(0.035, 0.085, 0.025), roughness=0.95),    # evergreen oaks, clipped shrubs
    'pl_leaf_yellow': dict(color=(0.34, 0.38, 0.05), roughness=0.95),     # the street screen's yellow-green shrubs
    'pl_leaf_maple': dict(color=(0.20, 0.25, 0.06), roughness=0.95),      # Japanese maples (green-bronze in spring)
    'pl_leaf_red': dict(color=(0.30, 0.07, 0.04), roughness=0.95),        # the red-leaved maple
    'pl_leaf_conifer': dict(color=(0.022, 0.060, 0.030), roughness=0.95),
    # round 4 (blobs lane): the hedges' own bodies (their look: a leaf-textured core under the fringe cards, calibrated
    # on p22 / p18 apart from the belts' trees and the backdrop, which share pl_leaf / _light / _dark)
    'pl_leaf_hedge': dict(color=(0.050, 0.075, 0.025), roughness=0.95),      # dark olive clipped evergreens (p18, 159.5 s)
    'pl_leaf_hedge_yg': dict(color=(0.13, 0.17, 0.035), roughness=0.95),     # the yellow-green screen behind the north wall (p22)
    'pl_leaf_birch': dict(color=(0.17, 0.30, 0.07), roughness=0.9),       # the weeping birch's hanging strands (r3b:
    #   their own name, so the look can make them a bright, back-lit, fine-leafed veil -- hero ~(102, 112, 73) sRGB)
    'pl_rose': dict(color=(0.62, 0.16, 0.24), roughness=0.9),             # rose blooms on the tree roses (p27, p01)
    # round 5 (planting judge): the tree roses' blooms in four colours (p27: pink, cerise, pale yellow, cream heads)
    'pl_rose_cerise': dict(color=(0.55, 0.05, 0.16), roughness=0.9),
    'pl_rose_yellow': dict(color=(0.80, 0.62, 0.22), roughness=0.9),
    'pl_rose_cream': dict(color=(0.82, 0.76, 0.62), roughness=0.9),
    # round 5 (planting judge): the lot's BELTS in their own names (the backdrop keeps pl_leaf / _dark / _light): darker
    # (x ~0.75) and less yellow than the site trees' crowns (v015000 b* 16-18 against 6-9, p28 p90 1.2-1.5 x the photo)
    'pl_leaf_belt': dict(color=(0.07, 0.15, 0.04), roughness=0.95),
    'pl_leaf_belt_dark': dict(color=(0.03, 0.065, 0.025), roughness=0.95),
    'pl_leaf_belt_light': dict(color=(0.11, 0.20, 0.05), roughness=0.95),
    'pl_leaf_belt_yellow': dict(color=(0.14, 0.18, 0.06), roughness=0.95),
    'pl_blossom': dict(color=(0.80, 0.80, 0.72), roughness=0.95),         # the white-flowering porch tree
    'pl_bark': dict(color=(0.11, 0.09, 0.07), roughness=1.0),
    'pl_bark_white': dict(color=(0.74, 0.72, 0.66), roughness=0.9),       # birch
    'pl_bark_tan': dict(color=(0.42, 0.33, 0.24), roughness=0.9),         # crape myrtle
    # round 4 (cards checker): bark looks that draw true-size marks on the stems' own bark UVs (_trunk; looks/cards.js)
    'pl_bark_white_paper': dict(color=(0.72, 0.71, 0.67), roughness=0.75),  # the birches: chalk white, black lenticels,
    #   a dark fissured foot (the name keeps the pl_bark_white prefix: stage.js treats the birch group's stems as open)
    'pl_bark_crape': dict(color=(0.38, 0.305, 0.225), roughness=0.7),      # the patio crape myrtles: pale grey-tan, mottled
    'pl_planter': dict(color=(0.30, 0.30, 0.28), roughness=0.8),          # the square grey planter (p23)
    'pl_nb_stucco': dict(color=(0.72, 0.68, 0.60), roughness=0.9),
    'pl_nb_tile': dict(color=(0.52, 0.25, 0.12), roughness=0.9),          # clay tile roofs
    'pl_nb_shake': dict(color=(0.30, 0.24, 0.17), roughness=0.95),        # weathered wood shakes
    'pl_nb_slate': dict(color=(0.22, 0.23, 0.25), roughness=0.9),
    'pl_nb_stone': dict(color=(0.45, 0.38, 0.30), roughness=0.9),
    'pl_nb_deck': dict(color=(0.62, 0.59, 0.52), roughness=0.9),
    'pl_nb_water': dict(color=(0.05, 0.25, 0.60), roughness=0.1),
    'pl_nb_lawn': dict(color=(0.10, 0.22, 0.04), roughness=1.0),
    'pl_far_canopy': dict(color=(0.045, 0.10, 0.04), roughness=1.0),
    'pl_far_hill': dict(color=(0.10, 0.15, 0.11), roughness=1.0),
}

# ---- the site trees: kind, crown-top height above the ground (m), how the height was found ------------------------
#   kind: big / fruit / blossom; the others are built by their FORMS entry (the kind is a label); the birches: BIRCHES
TREES = {
    'tree_big_nw': ('big', 12.0, 'p28 ray: crown 5..11.5 m'),
    'tree_lawn1': ('round', 5.0, 'typ (young ornamental)'),
    'tree_court_recess': ('round', 4.5, 'typ'),
    'tree_porch': ('blossom', 3.0, 'hero rays: crown top 2.7 m over the lawn datum, under the porch beam; hero: blossom 1.7 m, twigs 2.4 m wide; foot: frame 27.4 s x hero (-22.2, -18.5)'),
    'tree_patio_nw': ('round', 5.8, 'p21 (in leaf): top 5.2 deg up at 22.6 m = 5.6 m, 2.9 m wide; p28 ~5 m (137.2 s, at the wide frame edge, reads taller)'),
    'tree_patio_a': ('multi', 7.2, 'p28 ray ~7 m (above the two-storey eave 6.4)'),
    'tree_patio_b': ('multi', 7.0, 'p28 ray ~6.5-7 m'),
    'jmaple_upper': ('maple_coral', 6.3, 'p22 pole at the trunk: top 6.3 m over the bed; bare aerial: radial lean 108 px = 5.5-6.9 m'),
    'jmaple_stairs': ('maple', 5.2, 'p28 ray ~4.5 m; p21 (in leaf): top 18 deg up at 5.5 m = 5.4 m; p22: 5.1 m'),
    'jmaple_planter': ('maple_tall', 5.7, 'p20: top row ~150-165 at the trunk = z 5.9; p26: 6.0 m over the bed (z 6.45): built top z ~6.2 (r3 had 7.3; r3b: the pads no longer poke over h)'),
    'jmaple_arbor_se': ('maple', 5.4, 'orbit frame: about the arbor + 1.5 m'),
    'tree_planter_lawn': ('maple', 6.1, 'p18 pole at its foot (20.1 m): top 6.0-6.2 m, crown 6.8 m wide; foot = the bare limbs\' hub in the aerial (1740, 1168), inside the planter; frame 158.3 s'),
    'tree_play_ne': ('light', 5.0, 'p28'),
    'fruit_1': ('fruit', 4.0, 'p28 ray 3.5-4 m'),
    'fruit_2': ('fruit', 3.6, 'p28 ray'),
    'fruit_3': ('fruit', 3.8, 'p28 ray'),
    'fruit_4': ('fruit', 3.6, 'p28 ray'),
    'fruit_5': ('fruit', 3.6, 'p28 ray'),
    'tree_north_yg': ('light', 5.5, 'typ'),
}
LEAFY = 1.12            # crowns in leaf are this much wider than the bare limbs outlined in the winter aerial
#   (not the fruit trees / the porch tree / the birches: the in-leaf frames and hero show them compact)

SHIFT = {}
# The white-birch GROUP right of the entry is THREE trunks (r3; r2 built two clumps of three, the right one 1.5-2 m too
# far south-east).  Feet: T1 (the thick one) and T2 (slim, nearest the lawn) lie on the rays of the hero and p01 cameras
# through the trunks; the range comes from the bare winter aerial, where each trunk's image runs along those rays and
# ends at its foot (T1 at px (792, 1339), T2's thin stem at (775, 1390)).  T3 = the upright trunk whose shaded foot is at
# px (810, 1436) by the roof corner (its image is exactly radial), on p01's ray (x 2129) at 11.7 m.
# Heights: p18 (in leaf, from the SE over the roof; poles at the feet): the group's rounded top 13.7 m on T1's pole,
# 12.8 m at T3's; front drone frame 15.0 s: 12-13 m; p01 (level camera) cuts the crowns off at its top edge = 10.6 m
# at the trunks' range; p28: white limbs to 10-11 m, twigs to ~12 m; T3's radial image in the aerial (267 px) = 13 m.
# (The r2 judge's "9-10 m" fits none of them.)  Crown: p18: 8 m wide for the group and broad up to ~11 m, a domed
# top; hero / p01: the curtain's left edge 2.7-2.9 m NW of T1; p01: > 3 m beyond T3 to the right.
BIRCHES = [
    dict(name='birch_T1', foot=(-17.85, -22.40), h=13.6, r=2.9, tr=0.19, lean=(-0.7, 0.3), limbs=26, skirt=1.7),
    dict(name='birch_T2', foot=(-18.10, -23.68), h=11.5, r=2.3, tr=0.11, lean=(-0.5, -0.4), limbs=15, skirt=1.75),
    dict(name='birch_T3', foot=(-17.10, -24.80), h=12.8, r=3.0, tr=0.12, lean=(0.3, -0.5), limbs=23, skirt=1.8),
]
# the square grey planter with a standard tree: p21 (spring) shows it on the north porch's paving beside the corner
# column, 38 px (0.7 m) south of the column's centre, its rim 27 px (0.5 m) above the column's foot at the same range;
# p23 (winter, from under the roof) shows it beyond the column to its right, a 0.46 m rim (105 px a face at 45 deg).
# (p23's fitted camera puts it 2.6 m further NE, on the lawn: the well-registered p21 wins.)
PLANTER_TREE = (-11.0, 5.9)
# r3b: the tall evergreens east of the orchard / lawn: ((x, y), top z over the pool deck, base radius) -- the three
# spires triangulated from p19 / p26 / p27 (residuals 11-41 px on the model-fitted cameras): (29.3, -15.3) z 16.8,
# (30.3-31.2, -18.7) z 15.2-15.6, (30.5, -21.9) z 12.5; no fourth (p27 shows broadleaf crowns beyond them)
REDWOODS = [((29.3, -15.2), 16.7, 2.7), ((30.6, -18.7), 15.3, 2.4), ((30.6, -21.9), 12.6, 2.2)]
SOUTH_SCREEN = (-38.0, -20.0)       # x range of the south belt raised to 8-10 m with 2 m of overhang (frame 15.0 s)
OAK_LOW = 4.2                       # world z the fireplace oak's lower shoulders come down to (p22)

# Views that are known to see these surfaces unobstructed by the boundary trees (camera centres in world metres, from
# the registered p28 and the orbit frames at 159.5 s / 125.0 s / 144.0 s): belt and backdrop trees stay under the
# sight lines from these eyes to the surfaces (plant heights are otherwise statistical there).
SIGHT_EYES = [(50.6, 33.6, 38.1), (33.0, 14.3, 30.3), (9.1, -47.0, 29.1), (-5.5, -47.9, 38.5)]     # p28 as re-fitted (r3)
SIGHT_TARGETS = ['site.play_area', 'site.garden_enclosure', 'site.pool_water', 'site.lawn_synthetic', 'site.orchard',
                 'site.patio_pool']


# ---- primitives -----------------------------------------------------------------------------------------------------
_ICO = {}


def _ico(level):
    if level in _ICO:
        return _ICO[level]
    t = (1 + 5 ** 0.5) / 2
    V = [(-1, t, 0), (1, t, 0), (-1, -t, 0), (1, -t, 0), (0, -1, t), (0, 1, t), (0, -1, -t), (0, 1, -t),
         (t, 0, -1), (t, 0, 1), (-t, 0, -1), (-t, 0, 1)]
    F = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6),
         (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7),
         (9, 8, 1)]
    V = [np.array(v, float) / np.linalg.norm(v) for v in V]
    for _ in range(level):
        mid, F2 = {}, []

        def m(a, b):
            k = (min(a, b), max(a, b))
            if k not in mid:
                p = V[a] + V[b]
                V.append(p / np.linalg.norm(p))
                mid[k] = len(V) - 1
            return mid[k]
        for a, b, c in F:
            ab, bc, ca = m(a, b), m(b, c), m(c, a)
            F2 += [(a, ab, ca), (b, bc, ab), (c, ca, bc), (ab, bc, ca)]
        F = F2
    _ICO[level] = (np.array(V), np.array(F))
    return _ICO[level]


def _flat(geo, mat, V, F):
    """Emit triangles flat-shaded (own vertices per face)."""
    P = V[F].reshape(-1, 3)
    a, b, c = P[0::3], P[1::3], P[2::3]
    n = np.cross(b - a, c - a)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
    N = np.repeat(n, 3, axis=0)
    geo.mesh(mat).add(P, N, P[:, :2].copy(), np.arange(len(P)).reshape(-1, 3))


def _smooth(geo, mat, V, F):
    """Emit a lump with SHARED vertices and smooth (area-weighted) vertex normals: the foliage and bark looks shade the
    round form, not the facets (the looks lane's request, r3), and the GLB carries a fifth of the vertices."""
    V = np.asarray(V, float)
    F = np.asarray(F, int)
    T = V[F]
    fn = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0])
    N = np.zeros_like(V)
    for k in range(3):
        np.add.at(N, F[:, k], fn)
    ln = np.linalg.norm(N, axis=1, keepdims=True)
    N = np.where(ln > 1e-12, N / np.maximum(ln, 1e-12), (0.0, 0.0, 1.0))
    geo.mesh(mat).add(V, N, V[:, :2].copy(), F)


# ---- the house as an obstacle ------------------------------------------------------------------------------------------
# Crowns keep CLEAR m from every house surface and never reach under a roof (review r2: crowns ran through the balcony,
# its railing and the eaves).  The obstacle is the house zone's own mesh (read-only: house.build()), sampled every
# 0.1 m: a KD-tree for distances + a grid of the highest house surface per 0.2 m cell for "under a roof".
CLEAR = 0.42
_OBS = {}


def _obstacle():
    if 'tree' in _OBS:
        return _OBS
    _OBS['tree'] = None
    try:
        from scipy.spatial import cKDTree
        from model.zones import house
        P = []
        st = np.random.RandomState(3)
        for part in house.build():
            for m in part.geo.meshes():
                V = np.asarray(m.V, float)
                T = V[np.asarray(m.F, int).reshape(-1, 3)]
                a, b, c = T[:, 0], T[:, 1], T[:, 2]
                ar = 0.5 * np.linalg.norm(np.cross(b - a, c - a), axis=1)
                idx = np.repeat(np.arange(len(T)), np.maximum(1, (ar / 0.01).astype(int)))
                u, v = st.rand(len(idx)), st.rand(len(idx))
                f = u + v > 1
                u[f], v[f] = 1 - u[f], 1 - v[f]
                P += [a[idx] + u[:, None] * (b - a)[idx] + v[:, None] * (c - a)[idx], V]
        P = np.vstack(P)
        lo, hi = P.min(0), P.max(0)
        g = 0.2
        H = np.full((int((hi[1] - lo[1]) / g) + 3, int((hi[0] - lo[0]) / g) + 3), -1e9)
        i, j = ((P[:, 1] - lo[1]) / g).astype(int) + 1, ((P[:, 0] - lo[0]) / g).astype(int) + 1
        for di in (-1, 0, 1):                               # one cell wider: the eave's edge counts as roof
            for dj in (-1, 0, 1):
                np.maximum.at(H, (i + di, j + dj), P[:, 2])
        _OBS.update(tree=cKDTree(P), P=P, lo=lo, hi=hi, g=g, H=H)
    except Exception as e:                                  # the house zone does not build: plant unguarded
        print('planting: no house obstacle (%s)' % e)
    return _OBS


def house_bad(V, clear=CLEAR, roof_z=2.0):
    """Which points are closer than `clear` to the house, or (above roof_z) stand under one of its roofs."""
    V = np.asarray(V, float).reshape(-1, 3)
    o = _obstacle()
    bad = np.zeros(len(V), bool)
    if o['tree'] is None:
        return bad
    near = np.all(V > o['lo'] - 1.0, axis=1) & np.all(V[:, :2] < o['hi'][:2] + 1.0, axis=1)
    if not near.any():
        return bad
    W = V[near]
    d, _ = o['tree'].query(W, distance_upper_bound=clear + 0.05)
    b = d < clear
    i = np.clip(((W[:, 1] - o['lo'][1]) / o['g']).astype(int) + 1, 0, o['H'].shape[0] - 1)
    j = np.clip(((W[:, 0] - o['lo'][0]) / o['g']).astype(int) + 1, 0, o['H'].shape[1] - 1)
    b |= (o['H'][i, j] > W[:, 2]) & (W[:, 2] > roof_z)
    bad[near] = b
    return bad


# ---- the retaining walls (zone ground's, read-only) -------------------------------------------------------------------
# r3b: the belt hedges stood 1.2-2 m in front of the north block wall and buried it (p22 / p23 / p24 show its face bare
# with the hedge behind the cap, ~0.2-0.3 m of overhang), and shrubs / bed plants sat inside wall bodies.  Every wall
# piece of ground's own wall lines: its high side (the ground beside it, both sides sampled), its top.
_WALLS = {}


def _walls():
    if 'segs' in _WALLS:
        return _WALLS
    _WALLS.update(segs=[], fp=None)
    try:
        from model.zones import ground
        ground._grid()
        for sp in ground._G['walls']:
            L = np.asarray(sp['line'], float)[:, :2]
            w = float(sp['w'])
            for a, b in zip(L[:-1], L[1:]):
                d = b - a
                ln = float(np.linalg.norm(d))
                if ln < 1e-6:
                    continue
                d = d / ln
                n = np.array([-d[1], d[0]])
                m = (a + b) / 2
                o = w / 2 + 0.8
                zp, zm = _gz(*(m + n * o)), _gz(*(m - n * o))
                if abs(zp - zm) < 0.15:                     # level both sides: a free-standing / planter edge
                    hi, zhi, zlo = None, max(zp, zm), min(zp, zm)
                else:
                    hi = n if zp > zm else -n
                    zhi, zlo = max(zp, zm), min(zp, zm)
                top = sp['top']
                top = float(top) if isinstance(top, (int, float)) else zhi + 0.1
                _WALLS['segs'].append(dict(a=a, b=b, d=d, len=ln, w=w, hi=hi, top=max(top, zhi), zlo=zlo,
                                           name=sp['name']))
        _WALLS['fp'] = ground.wall_footprints()
    except Exception as e:                                  # zone ground does not build: plant unguarded
        print('planting: no ground walls (%s)' % e)
    return _WALLS


def _seg_near(q, reach):
    """Wall pieces within `reach` of the plan point q: (piece, closest point on its line, distance to the line)."""
    q = np.asarray(q, float)[:2]
    out = []
    for s in _walls()['segs']:
        u = float(np.dot(q - s['a'], s['d']))
        if u < -s['w'] / 2 or u > s['len'] + s['w'] / 2:   # beyond this piece's ends (the next piece takes it)
            continue
        c = s['a'] + s['d'] * u
        dist = float(np.linalg.norm(q - c))
        if dist < reach + s['w'] / 2:
            out.append((s, c, dist))
    return out


WALL_HANG = 0.22            # r4b: how far a crown that reaches over a retaining wall hangs down its face below the cap


def behind_walls(q, r, over=0.28, hang=WALL_HANG):
    """Push a crown centre q (radius r) to the HIGH side of any retaining wall near it so that it overhangs the wall's
    visible (LOW) face by `over` at most (a hedge / belt crown on the bank behind the wall, p22 / p18).  Returns (q, the
    lowest height the crown may reach = the wall top - hang where it overhangs, else None).
    (r4b, checker: 'over' had been measured from the HIGH face -- with the walls' 0.4 m bodies every crown stopped
    0.08-0.12 m short of the cap's front edge and the cap line ran clean)"""
    q = np.asarray(q, float)[:2].copy()
    zmin = None
    for _ in range(3):
        moved = False
        for s, c, dist in _seg_near(q, r + 0.6):
            if s['hi'] is None:
                continue
            behind = float(np.dot(q - c, s['hi'])) + s['w'] / 2      # from the LOW face, + = toward the bank
            need = r - over
            if behind < need:
                q = q + s['hi'] * (need - behind)
                moved = True
            if behind < r + 0.1:
                zt = s['top'] - hang
                zmin = zt if zmin is None else max(zmin, zt)
        if not moved:
            break
    return q, zmin


def _wall_obstacle(z0):
    """Footprints of the wall pieces standing above the level z0 (+0.1): a plant on a bed at z0 may overhang the cap of
    the retaining wall that holds its bed up, never the body of a wall that rises beside it.  Cached per 5 cm."""
    from shapely.geometry import LineString
    from shapely.ops import unary_union
    from shapely.prepared import prep
    W = _walls()
    key = round(z0 / 0.05)
    cache = W.setdefault('obs', {})
    if key not in cache:
        g = unary_union([LineString([sg['a'], sg['b']]).buffer(sg['w'] / 2, cap_style=2) for sg in W['segs']
                         if sg['top'] > z0 + 0.1] + _fireplace_fp())
        cache[key] = (g, prep(g))
    return cache[key]


def _fireplace_fp():
    """(round 5) zone yard's outdoor fireplace -- its stone body and hearth wall, on yard's fitted frame -- as a wall
    obstacle: the red shrub beyond its NW end had stood 0.1 m into the body once yard refitted it (p24)."""
    W = _walls()
    if 'fire' not in W:
        W['fire'] = []
        try:
            from shapely.geometry import Polygon
            from model.zones import yard
            Lf = yard._fp_frame()
            for x0, y0, x1, y1 in ((-1.30, 0.0, 1.30, 1.25), (-2.03, -0.54, 2.36, 0.02)):
                W['fire'].append(Polygon([Lf.pt(x, y)[:2] for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))]))
        except Exception:
            pass
    return W['fire']


def _bed_level(q):
    """The level of the bed a plan point belongs to: its ground's, or the low side's if it stands in a wall body."""
    near = [sg for sg, c, d in _seg_near(q, 0.0) if d < sg['w'] / 2]
    return min(sg['zlo'] for sg in near) if near else _gz(*q)


def off_walls(q, r, clear=0.06):
    """A shrub / bed plant whose footprint (radius r) meets the body of a wall that rises above its bed moves to the
    nearest spot (within 1 m) ON ITS OWN BED'S LEVEL whose distance from those walls is r + clear: it stands on that bed,
    not inside a wall or on the ground beyond it.  Where the bed is too narrow (two walls converge) it takes the
    roomiest spot within 1 m and the caller shrinks it to wall_room()."""
    from shapely.geometry import Point
    q = np.asarray(q, float)[:2].copy()
    if not _walls()['segs']:
        return q
    z0 = _bed_level(q)
    fp, _ = _wall_obstacle(z0)
    need = r + clear
    if fp.is_empty or fp.distance(Point(q)) >= need - 1e-6:
        return q
    best, room = q, -1.0
    for rad in np.arange(0.05, 1.01, 0.05):
        n = max(12, int(2 * math.pi * rad / 0.08))
        an = np.arange(n) * 2 * math.pi / n
        for a in an:
            c = q + rad * np.array([math.cos(a), math.sin(a)])
            if abs(_gz(*c) - z0) >= 0.15:
                continue
            dd = fp.distance(Point(c))
            if dd >= need:
                return c
            if dd > room:
                best, room = c, dd
    return best


def wall_room(q):
    """Distance from the plan point q to the nearest wall rising above its bed (inf without walls)."""
    from shapely.geometry import Point
    if not _walls()['segs']:
        return float('inf')
    fp, _ = _wall_obstacle(_bed_level(q))
    return float('inf') if fp.is_empty else float(fp.distance(Point(np.asarray(q, float)[:2])))


def _probe(V, F):
    """Vertices + edge midpoints + face centres of a mesh (what the guard tests)."""
    T = V[F]
    return np.vstack([V, T.mean(1), (T[:, 0] + T[:, 1]) / 2, (T[:, 1] + T[:, 2]) / 2, (T[:, 2] + T[:, 0]) / 2])


def _jag(U, c, jag, notch):
    """Round 5 (planting judge: 'smooth moss-covered boulders, closed ellipsoid outlines'): a radial scale per unit
    direction U -- 2 octaves of 3-D noise (+-jag) and 2-4 NOTCHES (dents notch deep, ~25-35 deg wide: the gaps between a
    crown's limbs) -- from a stream seeded by the centre c alone (the plant streams stay as they were)."""
    c = np.asarray(c, float)
    rj = np.random.RandomState(int(abs(c[0] * 7919.0 + c[1] * 104729.0 + c[2] * 1301.0)) % 2147483629)
    e = np.zeros(len(U))
    for f, a in ((2.3, 1.0), (4.6, 0.5)):
        e += a * np.sin(f * (U @ rj.normal(size=3)) + rj.uniform(0, 6.28)) * np.cos(f * 0.8 * (U @ rj.normal(size=3))
                                                                                 + rj.uniform(0, 6.28))
    e /= max(float(np.abs(e).max()), 1e-6)
    s = 1.0 + jag * e
    if notch > 0:
        for _ in range(rj.randint(2, 5)):
            d = _unit(rj.normal(size=3) * (1.0, 1.0, 0.6))
            w = np.exp(-(1.0 - U @ d) / rj.uniform(0.06, 0.12))
            s *= 1.0 - notch * rj.uniform(0.7, 1.15) * w
    return np.maximum(s, 0.35)


def blob(geo, mat, c, r, rs, level=1, lump=0.22, zmin=None, guard=True, R=None, jag=0.0, notch=0.0):
    """A lumpy ellipsoid: centre c, radii r (scalar or 3), smooth-shaded.  zmin: nothing hangs below this height.
    R: 3 x 3, its columns are the directions of the three radii (a hanging spray, a pad along its branch).
    guard: near the house it is shrunk / pushed away until it is clear (dropped if it cannot be); returns True if
    it was placed.  jag / notch (round 5, opt-in): a ragged hull (_jag)."""
    U, F = _ico(level)
    r = np.broadcast_to(np.asarray(r, float), (3,))
    d = np.zeros(len(U))
    for f, a in ((1.7, 1.0), (3.3, 0.55)):
        k = rs.normal(size=3)
        k2 = rs.normal(size=3)
        d += a * np.sin(f * (U @ k) + rs.uniform(0, 6.28)) * np.cos(f * 0.7 * (U @ k2) + rs.uniform(0, 6.28))
    c = np.asarray(c, float)
    D = U * (1.0 + lump * d)[:, None] * r
    if jag or notch:
        D = D * _jag(U, c, jag, notch)[:, None]
    if R is not None:
        D = D @ np.asarray(R, float).T
    V = D + c
    if guard:
        o = _obstacle()
        if o['tree'] is not None and np.all(c > o['lo'] - 8.0) and np.all(c[:2] < o['hi'][:2] + 8.0):
            low = c[2] + r[2] < 1.6                         # bed plants / low shrubs may stand against a wall
            k = 1.0
            for it in range(9):
                V = D * k + c
                if zmin is not None:
                    V[:, 2] = np.maximum(V[:, 2], zmin)
                if not house_bad(_probe(V, F), 0.06 if low else CLEAR).any():
                    break
                k *= 0.84
                q = o['P'][o['tree'].query(c)[1]]
                v = (c - q) * (1.0, 1.0, 0.3)
                n = np.linalg.norm(v)
                if n > 1e-6 and not low:
                    c = c + v / n * 0.12 * r.max()
            else:
                return False
    if zmin is not None:
        V[:, 2] = np.maximum(V[:, 2], zmin)
    _smooth(geo, mat, V, F)
    return True


def _frame(d, flat_up=True):
    """Rotation whose first column is the unit direction d; the second is level (so a flat pad stays level across)."""
    d = np.asarray(d, float)
    d = d / np.linalg.norm(d)
    s = np.cross((0.0, 0.0, 1.0), d)
    s = np.array([1.0, 0.0, 0.0]) if np.linalg.norm(s) < 1e-6 else s / np.linalg.norm(s)
    return np.stack([d, s, np.cross(d, s)], 1)


def tube(geo, mat, pts, radii, n=6):
    """Tapered tube along a polyline (round-shaded, closed tip)."""
    pts = np.asarray(pts, float)
    radii = np.broadcast_to(np.asarray(radii, float), (len(pts),))
    rings = []
    for i, p in enumerate(pts):
        d = pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]
        d /= np.linalg.norm(d)
        u = np.cross(d, (0.0, 0.0, 1.0))
        u = np.array([1.0, 0, 0]) if np.linalg.norm(u) < 1e-6 else u / np.linalg.norm(u)
        v = np.cross(d, u)
        an = np.arange(n) * 2 * math.pi / n
        rings.append(p + radii[i] * (np.cos(an)[:, None] * u + np.sin(an)[:, None] * v))
    V = np.vstack(rings + [pts[-1][None]])
    F = []
    for i in range(len(pts) - 1):
        for j in range(n):
            a, b = i * n + j, i * n + (j + 1) % n
            F += [(a, a + n, b), (b, a + n, b + n)]         # outward for this ring orientation (checked below)
    top = (len(pts) - 1) * n
    F += [(top + j, len(V) - 1, top + (j + 1) % n) for j in range(n)]
    F = np.array(F)
    # orient outward: compare the first face normal with the direction away from the axis
    a, b, c = V[F[0]]
    if np.dot(np.cross(b - a, c - a), (a + b + c) / 3 - (pts[0] + pts[1]) / 2) < 0:
        F = F[:, ::-1]
    _smooth(geo, mat, V, F)


def _trunk(geo, mat, pts, radii, n=8, v0=0.0):
    """A round-shaded tube with BARK UVs: u round the stem in metres (the seam vertex doubled), v along it in metres
    from v0 at its first point (the bark looks of looks/cards.js draw true-size marks on them).  Open at its tip."""
    pts = np.asarray(pts, float)
    radii = np.broadcast_to(np.asarray(radii, float), (len(pts),))
    sl = np.r_[0.0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]
    an = np.arange(n + 1) * 2 * math.pi / n
    V, N, UV = [], [], []
    for i, p in enumerate(pts):
        d = pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]
        d /= np.linalg.norm(d)
        u = np.cross(d, (0.0, 0.0, 1.0))
        u = np.array([1.0, 0, 0]) if np.linalg.norm(u) < 1e-6 else u / np.linalg.norm(u)
        v = np.cross(d, u)
        rad = np.cos(an)[:, None] * u + np.sin(an)[:, None] * v
        V.append(p + radii[i] * rad)
        N.append(rad)
        UV.append(np.stack([an * max(float(radii[i]), 0.004), np.full(n + 1, v0 + sl[i])], -1))
    V, N, UV = np.vstack(V), np.vstack(N), np.vstack(UV)
    m = n + 1
    F = []
    for i in range(len(pts) - 1):
        for j in range(n):
            a, b = i * m + j, i * m + j + 1
            F += [(a, a + m, b), (b, a + m, b + m)]
    F = np.array(F)
    a, b, c = V[F[0]]
    if np.dot(np.cross(b - a, c - a), (a + b + c) / 3 - (pts[0] + pts[1]) / 2) < 0:
        F = F[:, ::-1]
    geo.mesh(mat).add(V, N, UV, F)


def cone(geo, mat, c, r, z0, z1, rs, n=8):
    an = np.arange(n) * 2 * math.pi / n + rs.uniform(0, 1)
    rr = r * (1 + 0.15 * rs.normal(size=n))
    ring = np.stack([c[0] + rr * np.cos(an), c[1] + rr * np.sin(an), np.full(n, z0)], -1)
    V = np.vstack([ring, [(c[0], c[1], z1)]])
    F = np.array([(j, (j + 1) % n, n) for j in range(n)])
    _flat(geo, mat, V, F)


def _gz(x, y):
    return float(plan.ground_z(x, y))


# ---- leaf cards (round 4) ---------------------------------------------------------------------------------------------
# The near plants' foliage is alpha-tested CARDS (out/tmp/round4/foliage_verdict.md: approach A won the design panel):
# small bent quads carrying an atlas of leaf sprays that the viewer draws at load (web/viewer/looks/cards.js), instead of
# displaced icosphere lumps.  The birches hang strands of crossed tall cards from the r3b skeleton's limbs, the crape
# myrtles carry clusters of cards along their branch ends (no core), the Japanese maples / the dogwood lay sprays of
# cards in each layered pad, the oak and the shrubs keep a shrunk lump (their old material: a leafy core, not black)
# under a shell of cards, the bed perennials are tufts of cards.  The belts, hedges and the backdrop stay lumps.
# Card UVs (model/plants.py convention): fract(u, v) = the atlas coordinate (v = 0 at the card's root), floor(u) = a tint
# class 0..7, floor(v) = a shade class 0..7 (7 open sky .. 0 deep inside the crown); vertex normals are bent outward
# from the crown (the shader must not flip them on back faces).  Every card draw comes from a second random stream per
# plant (_rs2): the skeletons' own draws -- and so every other plant's -- are those of r3b.  PLANT_CARDS=0 in the
# environment builds the r3b lumps instead (before / after comparisons).
CARDS = os.environ.get('PLANT_CARDS', '1') != '0'
C_BIRCH, C_PATIO, C_MAPLE, C_SHRUB, C_OAK = ('pl_leaf_card_birch', 'pl_leaf_card_patio', 'pl_leaf_card_maple',
                                             'pl_leaf_card_shrub', 'pl_leaf_card_oak')
C_HEDGE = 'pl_leaf_card_hedge'          # round 4 (blobs lane): the hedges' fringe cards
C_BELT = 'pl_leaf_card_belt'            # round 5: the belts' fringe (the hedge atlas; a darker tone, a phone-tier LOD)
CARD_LAYOUT = {C_BIRCH: (4, 2), C_PATIO: (2, 2), C_MAPLE: (2, 2), C_SHRUB: (4, 2), C_OAK: (2, 2), C_HEDGE: (2, 2),
               C_BELT: (2, 2)}      # atlas cells
CARD_MARGIN = 0.006
# the GLB's plain factors (other glTF viewers: no atlas there, the cards show as tinted quads)
for _n, _c in ((C_BIRCH, (0.30, 0.36, 0.15)), (C_PATIO, (0.34, 0.40, 0.17)), (C_MAPLE, (0.22, 0.30, 0.08)),
               (C_SHRUB, (0.15, 0.22, 0.08)), (C_OAK, (0.06, 0.09, 0.035)), (C_HEDGE, (0.09, 0.12, 0.04)),
               (C_BELT, (0.07, 0.10, 0.045))):
    MATERIALS[_n] = dict(color=_c, roughness=0.8, double=True)
# shrub atlas cells (looks/cards.js): 0 round green leaves, 1 bronze-red, 2 lavender, 3 grassy blades, 4 white
# blossom on twigs (the dogwood), 5 dark glossy green, 6 lime green, 7 a perennial with pink flowers (the beds' blooms); maple: 0 green-bronze palmate sprays, 1 lime,
# 2 yellow-green, 3 a sparse tip spray; oak: 0-2 dense small evergreen leaves, 3 a sparse edge spray
# (r4 checker: pl_leaf_maple on the bed mounds had drawn rusty bronze mounds -- lime now; bronze only for pl_leaf_red,
# the true accent shrubs; cell 0 = the beds' fine grey / yellow-green perennials)
SHRUB_CELL = {'pl_leaf': 0, 'pl_leaf_red': 1, 'pl_leaf_light': 2, 'pl_leaf_dark': 5, 'pl_leaf_maple': 6,
              'pl_blossom': 7, 'pl_leaf_yellow': 6}
MAPLE_CELL = {'pl_leaf_maple': 0, 'pl_leaf_light': 1, 'pl_leaf_yellow': 2, 'pl_leaf': 0}


def _unit(v):
    v = np.asarray(v, float)
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def _sstep(x, lo, hi):
    t = min(1.0, max(0.0, (float(x) - lo) / (hi - lo)))
    return t * t * (3 - 2 * t)


def _rs2(*key):
    """The card stream of one plant: seeded from its position / name, never from its skeleton's stream."""
    s = 0
    for k in key:
        s = (s * 7919 + (sum(ord(ch) * (i + 3) for i, ch in enumerate(k)) if isinstance(k, str) else int(round(float(k) * 1000)))) % 2147483629
    return np.random.RandomState(s)


def _eat_blob(rs):
    """Consume the random draws blob() makes (a card crown in its place keeps the plant's stream as r3b had it)."""
    for _ in range(2):
        rs.normal(size=3)
        rs.normal(size=3)
        rs.uniform(0, 6.28)
        rs.uniform(0, 6.28)


def _ell_normals(centre, radii, up=0.2, local=None, k_local=0.0):
    """Shading normals of cards: outward from an ellipsoid crown (centre, radii), lifted by `up`, optionally blended with
    the outward direction from a local (cluster / pad) centre."""
    centre, radii = np.asarray(centre, float), np.asarray(radii, float)

    def f(V):
        d = _unit((V - centre) / radii ** 2)
        if local is not None and k_local > 0:
            d = _unit((1 - k_local) * d + k_local * _unit(V - np.asarray(local, float)))
        return _unit(d + np.array([0.0, 0.0, up]))
    return f


def _shade(c, crown_c, crown_r, base=1.5, k_out=5.0, k_up=1.2, jit=0.8, rs=None):
    """Shade class 0..7 of a card at c: deep inside the crown dark, its outer / upper shell open to the sky."""
    q = (np.asarray(c, float) - crown_c) / crown_r
    rho = float(np.linalg.norm(q))
    e = q[2] / max(rho, 1e-6)
    s = base + k_out * _sstep(rho, 0.25, 0.95) + k_up * _sstep(e, -0.3, 0.8)
    if rs is not None:
        s += rs.uniform(-jit, jit)
    return int(np.clip(round(s), 0, 7))


class _Cards:
    """The leaf cards of one plant (or one bed), per material; flush() writes them into a Geo, a card that comes
    within `clear` of the house (house_bad) or lies inside one of the `bury` ellipsoids dropped."""

    def __init__(self):
        self.q = {}
        self.n = 0

    def line(self, mat, C, side, W, cell, tint, shade, nfn, w0=1.0, flip=False, tag=None):
        """One card along the centre line C (rows + 1 points, its root first), W wide across the unit vector `side`
        (narrowed to w0 x W at the root over its first third)."""
        nx, ny = CARD_LAYOUT[mat]
        C = np.asarray(C, float)
        k = len(C) - 1
        t = np.linspace(0, 1, k + 1)
        w = W * (w0 + (1 - w0) * np.minimum(t * 3, 1.0)) * 0.5
        side = np.asarray(side, float)
        V = np.concatenate([C - w[:, None] * side, C + w[:, None] * side])
        fu = np.concatenate([np.zeros(k + 1), np.ones(k + 1)])
        if flip:
            fu = 1 - fu
        fv = np.concatenate([t, t])
        ci, rj = cell % nx, cell // nx
        m = CARD_MARGIN
        u = (ci + m + fu * (1 - 2 * m)) / nx + int(tint)
        v = 1 - (rj + 1) / ny + (m + fv * (1 - 2 * m)) / ny + int(shade)
        a = np.arange(k)
        b = a + k + 1
        F = np.concatenate([np.stack([a, b, b + 1], -1), np.stack([a, b + 1, a + 1], -1)])
        self.q.setdefault(mat, []).append((V, nfn(V), np.stack([u, v], -1), F, tag))
        self.n += 1

    def card(self, mat, root, axis, side, L, W, cell, tint, shade, nfn, rows=1, curl=0.0, droop=0.0, flip=False,
             w0=1.0, tag=None):
        """A card from `root` along the unit `axis` (length L), bent by curl (along its own normal) / droop (down)."""
        axis, side = _unit(axis), _unit(side)
        nrm = _unit(np.cross(axis, side))
        t = np.linspace(0, 1, rows + 1)
        C = (np.asarray(root, float)[None] + np.outer(t * L, axis) - np.outer(droop * (t * L) ** 2, (0, 0, 1))
             + np.outer(curl * (t * L) ** 2, nrm))
        self.line(mat, C, side, W, cell, tint, shade, nfn, w0=w0, flip=flip, tag=tag)

    def extend(self, other):
        for mat, L in other.q.items():
            self.q.setdefault(mat, []).extend(L)
        self.n += other.n
        other.q, other.n = {}, 0

    def flush(self, geo, clear=None, bury=None, shrink=0.5):
        self.cull(clear, bury, shrink)
        kept = 0
        for mat, Ls in self.q.items():
            if not Ls:
                continue
            V = np.vstack([c[0] for c in Ls])
            N = np.vstack([c[1] for c in Ls])
            UV = np.vstack([c[2] for c in Ls])
            off = np.cumsum([0] + [len(c[0]) for c in Ls[:-1]])
            F = np.vstack([c[3] + o for c, o in zip(Ls, off)])
            geo.mesh(mat).add(V, N, UV, F)
            kept += len(Ls)
        self.q = {}
        self.n = 0
        return kept

    def cull(self, clear=None, bury=None, shrink=0.5):
        """clear: a card with a point within `clear` of the house (house_bad) is narrowed to `shrink` x its width about
        its centre line, dropped if it still is.  bury: [(centre, radii, tag)] -- a card whose middle lies inside one
        of these ellipsoids (x 0.85) of another tag is dropped (cards buried in a neighbouring lump / mound)."""
        kept = 0
        for mat, L in self.q.items():
            keep = np.ones(len(L), bool)
            if clear is not None:
                def bad_of(L_):
                    P = np.vstack([c[0] for c in L_])
                    b = house_bad(P, clear)
                    idx = np.repeat(np.arange(len(L_)), [len(c[0]) for c in L_])
                    return np.bincount(idx, weights=b.astype(float), minlength=len(L_)) > 0
                bad = bad_of(L)
                if bad.any() and shrink:
                    for i in np.nonzero(bad)[0]:
                        V = L[i][0]
                        h = len(V) // 2
                        C = (V[:h] + V[h:]) / 2
                        D = (V[h:] - V[:h]) / 2 * shrink
                        L[i] = (np.concatenate([C - D, C + D]),) + tuple(L[i][1:])
                    sub = [L[i] for i in np.nonzero(bad)[0]]
                    bad2 = bad_of(sub)
                    bad[np.nonzero(bad)[0]] = bad2
                keep &= ~bad
            if bury:
                M = np.array([c[0].mean(0) for c in L])
                tg = [c[4] for c in L]
                for e in bury:
                    bc, br, bt = e[:3]
                    D = M - np.asarray(bc, float)
                    if len(e) > 3 and e[3] is not None:            # a turned ellipsoid: its axes as columns
                        D = D @ np.asarray(e[3], float)
                    inside = np.sum((D / (np.asarray(br, float) * 0.85)) ** 2, axis=1) < 1.0
                    for i in np.nonzero(inside)[0]:
                        if tg[i] != bt:
                            keep[i] = False
            self.q[mat] = [c for c, k in zip(L, keep) if k]
            kept += len(self.q[mat])
        self.n = kept
        return kept


def _shell(cards, mat, cells, rs2, c, radii, n, size, nfn, crown=None, R=None, tilt=(0.15, 0.6), top=0.8, out=(0.9, 1.08),
           zmin=None, shade=None, tag=None, wk=1.0, tints=None, w0=1.0):
    """n cards over an ellipsoid shell (centre c, radii; R: its axes as columns), loosely tangent -- tilted `tilt` rad out
    of it, a random roll --, from its top down to the fraction `top` of its depth below the middle (golden-angle
    spiral).  The shade class follows the crown (crown = (centre, radii)) or the shell's own height."""
    c, radii = np.asarray(c, float), np.asarray(radii, float)
    R = np.eye(3) if R is None else np.asarray(R, float)
    k = np.arange(n) + 0.5
    zz = np.clip(1 - (k / n) * (1 + top) + rs2.uniform(-0.06, 0.06, n), -1, 1)
    ph = k * 2.399963 + rs2.uniform(0, 6.28) + rs2.uniform(-0.3, 0.3, n)
    rr = np.sqrt(np.maximum(1 - zz * zz, 0))
    D = np.stack([rr * np.cos(ph), rr * np.sin(ph), zz], -1)
    for i in range(n):
        d = D[i]
        p = c + R @ (d * radii * rs2.uniform(*out))
        s = size * rs2.uniform(0.75, 1.3)
        nrm = _unit(R @ (d / radii))
        h = np.cross((0.0, 0.0, 1.0), nrm)
        h = _unit(h) if np.linalg.norm(h) > 1e-6 else np.array([1.0, 0.0, 0.0])
        ax = _unit(np.cross(nrm, h))
        ang = rs2.uniform(0, 6.28)
        ax = _unit(ax * math.cos(ang) + np.cross(nrm, ax) * math.sin(ang))
        side = _unit(np.cross(nrm, ax))
        tl = rs2.uniform(*tilt)
        ax = _unit(ax * math.cos(tl) + nrm * math.sin(tl))
        root = p - ax * s * 0.5
        if zmin is not None and min(root[2], (root + ax * s)[2]) < zmin:
            continue
        if crown is not None:
            sh = _shade(p, crown[0], crown[1], rs=rs2)
        else:
            lo, hi = shade or (2, 7)
            sh = int(np.clip(round(lo + (hi - lo) * _sstep(d[2], -0.5, 0.7)) + rs2.randint(-1, 2), 0, 7))
        cell = cells[rs2.randint(len(cells))]
        tint = rs2.randint(8) if tints is None else int(np.clip(tints + rs2.randint(-1, 2), 0, 7))
        cards.card(mat, root, ax, side, s, s * wk, cell, tint, sh, nfn, flip=rs2.rand() < 0.5, w0=w0, tag=tag)


def _ell_area(a, b, c):
    p = 1.6075
    return 4 * math.pi * (((a * b) ** p + (a * c) ** p + (b * c) ** p) / 3) ** (1 / p)


def _lump_cards(geo, cards, core_mat, mat, cells, c, r, rs, rs2, size, density=0.9, core=0.82, level=1, lump=0.22,
                zmin=None, crown=None, tag=None, guard=True, top=0.8, tilt=(0.15, 0.6), R=None, tints=None):
    """A leafy lump as cards: the lump itself shrunk to `core` x its radii in its old material (the leafy core: the
    foliage look, not a black blob; core 0: none), under a shell of cards of `size` m at `density` per size^2 of its
    surface.  Consumes the plant stream `rs` exactly as blob() does.  Returns True if the core was placed (or no core)."""
    r = np.broadcast_to(np.asarray(r, float), (3,))
    ok = True
    if core > 0:
        ok = blob(geo, core_mat, c, r * core, rs, level=level, lump=lump, zmin=zmin, guard=guard, R=R)
    else:
        _eat_blob(rs)
    if not ok:
        return False
    n = max(3, int(_ell_area(*(r * 0.95)) / (size * size) * density))
    cc = np.asarray(c, float)
    nfn = _ell_normals(cc - (0, 0, r[2] * 0.25), r * (1, 1, 1.1), up=0.25) if crown is None else \
        _ell_normals(crown[0], crown[1], up=0.2, local=cc, k_local=0.45)
    _shell(cards, mat, cells, rs2, cc, r * 0.95, n, size, nfn, crown=crown, R=R, top=top, tilt=tilt,
           zmin=None if zmin is None else zmin + 0.02, tag=tag, tints=tints)
    return True


def _pad_cards(cards, mat, cell, c, radii, R, nfn, rs2, n=6, size=(0.75, 1.0), fan=0.9, droop=0.2, crown=None,
               tip_cell=None, tilt=(-0.25, 0.2), lift=0.4, tint=None):
    """A flat leaf PAD as cards (a Japanese maple's layered spray): n cards in the pad's plane (R's first two columns;
    the first = the limb's direction, sprays fan out along it by +-fan rad), two thirds on its upper face, the rest
    under it, drooping at their tips.  Returns the cards' count."""
    c, radii, R = np.asarray(c, float), np.asarray(radii, float), np.asarray(R, float)
    d0, s0, n0 = R[:, 0], R[:, 1], R[:, 2]
    for i in range(n):
        up = i < max(1, round(n * 2 / 3))
        a = rs2.uniform(-fan, fan)
        ax = d0 * math.cos(a) + s0 * math.sin(a)
        tl = rs2.uniform(*tilt)
        ax = _unit(ax * math.cos(tl) + n0 * math.sin(tl))
        L = radii[0] * rs2.uniform(*size)
        root = (c + d0 * radii[0] * rs2.uniform(-0.85, 0.05) + s0 * radii[1] * rs2.uniform(-0.55, 0.55)
                + n0 * radii[2] * (lift if up else -0.35) * rs2.uniform(0.6, 1.2))
        sd = _unit(np.cross(n0, ax))
        sh = _shade(root + ax * L * 0.5, crown[0], crown[1], rs=rs2) if crown is not None else (6 if up else 3)
        ce = tip_cell if (tip_cell is not None and rs2.rand() < 0.22) else cell
        cards.card(mat, root, ax, sd, L, L * rs2.uniform(0.8, 0.95), ce, rs2.randint(8) if tint is None else tint, sh,
                   nfn, rows=2, droop=droop, flip=rs2.rand() < 0.5)
    return n


# round 4 (blobs lane): a hedge keeps its blob body (the mass, its form under the clump shader) and gets leaf cards
# along its top and side silhouettes -- a ragged leafy outline instead of a balloon's (the r4 judges: hedges read as
# cauliflower / balloons; 0.5 m cards all over read as ivy).  Body material -> (the hedge's own body material, fringe
# atlas cells: 0 yellow-green, 1 mid green, 2 dark olive, 3 dark blue-green).
HEDGE_BODY = {'pl_leaf_light': ('pl_leaf_hedge_yg', (0,)), 'pl_leaf': ('pl_leaf_hedge', (1, 2)),
              'pl_leaf_dark': ('pl_leaf_hedge', (2, 3))}
HEDGE_FRINGE = dict(size=0.75, density=1.3, top=-0.2, tilt=(0.52, 1.05), out=(0.86, 0.97))   # card size (m; x
#   0.75-1.3 = 0.56-0.98), cards per size^2 of the shell's upper part, tilt out of the surface (rad: half of each card
#   stands 0.15-0.35 m proud -- r4 first try 0.35-0.85 lay flat on the bodies and drew no outline).  r4b (checker: the
#   fringe sparse, flat on the core like decals, the outline still a smooth sausage chain): 0.75 m cards at 1.3 per
#   size^2 over the UPPER 40 % of a mound (top -0.2), their middles 3-14 % inside the core (out): pivoted in the core,
#   tilted 30-60 deg out of it, so 15-35 cm of leaves stand past its outline
HEDGE_OVER = 0.35           # r4b: a hedge mound on a wall's bank reaches this far past the wall's low face (p22 / p18)
HEDGE_STEP = 2.3            # mound spacing x r along the hedge (was 1.55 for round mounds: the long ones still overlap)
HEDGE_ALONG = 2.1           # a hedge mound is this much longer along the hedge's line than across it (r4: the round
#   mounds read as a row of eggs in the close views; long overlapping ones run into one wall with a bumpy top)


def _hedge_fringe(cards, cells, c, radii, rs2, zmin=None, tag=None, density=None, size=None, top=None, R=None,
                  shade=(3, 7), mat=C_HEDGE):
    """Fringe cards over a hedge mound (centre c, radii; R: its axes as columns) from its top down to `top` of its depth
    below the middle, tilted out of the surface so that about half of each card stands proud of it; one tint class per
    mound (+-1 a card).  Cards that would reach below zmin are left out.  Returns the number placed."""
    F = HEDGE_FRINGE
    size = F['size'] if size is None else size
    top = F['top'] if top is None else top
    c, radii = np.asarray(c, float), np.asarray(radii, float)
    Rm = np.eye(3) if R is None else np.asarray(R, float)
    area = _ell_area(*radii) * (1 + top) / 2
    n = max(2, int(round(area / (size * size) * (F['density'] if density is None else density))))
    c0, rr = c - (0, 0, radii[2] * 0.25), radii * (1, 1, 1.1)

    def nfn(V):                    # outward from the (turned) ellipsoid, lifted toward the sky
        d = _unit((((V - c0) @ Rm) / rr ** 2) @ Rm.T)
        return _unit(d + np.array([0.0, 0.0, 0.3]))
    n0 = cards.n
    _shell(cards, mat, cells, rs2, c, radii * 0.97, n, size, nfn, R=Rm, tilt=F['tilt'], top=top, out=F['out'],
           zmin=None if zmin is None else zmin + 0.03, shade=shade, tag=tag, tints=int(rs2.randint(8)))
    return cards.n - n0


def clipped_hedge(geo, mat, p0, p1, half_w, height, rs2, step=0.25, n_sec=16, p_exp=2.7, wobble=0.035, neck=(2.0, 0.05),
                  end=0.55):
    """A CLIPPED hedge as ONE swept body (r4b, checker at p18: the row of balls read as separate domes; the photo shows
    one hedge with a near-level top): from p0 to p1 (plan points) a superellipse section |y / a|^p + |z / b|^p = 1 (half
    width a = half_w, half height b = 0.56 height about 0.45 height over the ground: a flat-ish top, rounded shoulders,
    its foot a little under the ground), rounded at both ends over `end` m; its surface swells / sinks by +-wobble (m,
    low-frequency noise along it and round it) and necks in by neck[1] every ~neck[0] m (the clipped plants' joints).
    Returns the line's frame (centre points along it, unit direction) for the fringe."""
    p0, p1 = np.asarray(p0, float)[:2], np.asarray(p1, float)[:2]
    d = p1 - p0
    L = float(np.linalg.norm(d))
    d = d / L
    nrm = np.array([-d[1], d[0]])
    k = max(4, int(math.ceil(L / step)))
    T = np.linspace(0.0, L, k + 1)
    th = np.linspace(-math.pi, math.pi, n_sec, endpoint=False)          # round the section; 0 = the hedge's side
    cy, cz = np.cos(th), np.sin(th)
    ey = np.sign(cy) * np.abs(cy) ** (2.0 / p_exp)
    ez = np.sign(cz) * np.abs(cz) ** (2.0 / p_exp)
    ph = rs2.uniform(0, 6.28, 6)
    fr = rs2.uniform(0.7, 1.6, 3)
    V = []
    for t in T:
        q = p0 + d * t
        z0 = _gz(q[0], q[1])
        u = min(t, L - t) / end
        cap = math.sqrt(max(0.0, 1.0 - (1.0 - min(u, 1.0)) ** 2)) if u < 1.0 else 1.0
        jn = 1.0 - neck[1] * (0.5 + 0.5 * math.cos(2 * math.pi * t / neck[0] + ph[5])) ** 4
        w = (wobble * (math.sin(fr[0] * t + ph[0]) * 0.6 + math.sin(fr[1] * 2.3 * t + ph[1]) * 0.4)
             + wobble * 0.5 * np.sin(2 * th + ph[2] + fr[2] * t) * np.cos(3 * th + ph[3]))
        a = (half_w * jn + w) * max(cap, 0.08)
        b = (0.56 * height * (0.97 + 0.03 * jn) + w) * max(cap, 0.25) ** 0.5
        zc = z0 + 0.45 * height
        P = np.stack([np.repeat(q[0], n_sec) + nrm[0] * ey * a, np.repeat(q[1], n_sec) + nrm[1] * ey * a,
                      np.maximum(zc + ez * b, z0 - 0.06)], -1)
        V.append(P)
    V = np.concatenate(V)
    F = []
    n = n_sec
    for i in range(k):
        for j in range(n):
            a0, a1 = i * n + j, i * n + (j + 1) % n
            b0, b1 = a0 + n, a1 + n
            F += [(a0, b0, b1), (a0, b1, a1)]
    # pole caps at both ends (the end rings are already shrunk to the cap's tip)
    c0 = V[:n].mean(0)
    c1 = V[-n:].mean(0)
    i0, i1 = len(V), len(V) + 1
    V = np.vstack([V, c0, c1])
    for j in range(n):
        F.append((i0, j, (j + 1) % n)[::-1])
        F.append((i1, k * n + j, k * n + (j + 1) % n))
    F = np.asarray(F, int)
    T3 = V[F]
    fn = np.cross(T3[:, 1] - T3[:, 0], T3[:, 2] - T3[:, 0])
    cen = V.mean(0)
    if np.sum(fn * (T3.mean(1) - cen)) < 0:                   # wound outward
        F = F[:, ::-1]
    _smooth(geo, mat, V, F)
    return p0, d, L


def _resample(P, k):
    """k points evenly spaced along a polyline by length."""
    return np.array([_along(P, f)[0] for f in np.linspace(0, 1, k)])


def _catmull(P, sub=2):
    """A Catmull-Rom curve through the points P (sub pieces a span): a limb that bends instead of kinking."""
    P = np.asarray(P, float)
    Q = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
    out = [P[0]]
    for i in range(1, len(Q) - 2):
        p0, p1, p2, p3 = Q[i - 1], Q[i], Q[i + 1], Q[i + 2]
        for s in range(1, sub + 1):
            t = s / sub
            out.append(0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t
                              + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
    return np.array(out)


# ---- tree builders (base = (x, y) on the terrain; h = crown top above the ground; r = crown radius) ----------------
def round_tree(geo, xy, h, r, rs, leaf='pl_leaf', bark='pl_bark', level=2, clear=None, nsat=4, tr=None, lump=0.22,
               lean=0.03):
    x, y = xy
    z = _gz(x, y)
    clear = 0.38 * h if clear is None else clear
    tr = tr or max(0.05, 0.022 * h)
    lean = rs.normal(scale=0.03 * h, size=2) * (lean / 0.03)
    top = np.array([x + lean[0], y + lean[1], z + 0.72 * h])
    tube(geo, bark, [(x, y, z - 0.1), (x + lean[0] * 0.4, y + lean[1] * 0.4, z + clear), top], [tr, tr * 0.75, tr * 0.25],
         n=6)
    ch = h - clear                                           # crown depth
    cz = z + clear + 0.52 * ch
    blob(geo, leaf, (top[0], top[1], cz), (0.78 * r, 0.78 * r, 0.50 * ch), rs, level=level, lump=lump)
    for i in range(nsat):
        a = rs.uniform(0, 6.28) if nsat < 3 else (i + rs.uniform(-0.3, 0.3)) * 6.283 / nsat
        k = rs.uniform(0.45, 0.62)
        rr = r * rs.uniform(0.42, 0.55)
        c = (top[0] + k * r * math.cos(a), top[1] + k * r * math.sin(a), cz + rs.uniform(-0.22, 0.12) * ch)
        blob(geo, leaf, c, (rr, rr, rr * rs.uniform(0.65, 0.85)), rs, level=1, lump=lump)
        if i % 2 == 0 and r > 1.8:
            tube(geo, bark, [(x, y, z + clear * 0.9), c], [tr * 0.5, tr * 0.15], n=5)


def multi_tree(geo, xy, h, r, rs, leaf='pl_leaf', bark='pl_bark_tan', stems=4, spread=0.55, level=2, crown=0.42,
               tr=0.07, droop=0.0):
    """Multi-stem vase (crape myrtle, birch clump): stems fan out from the base, each carrying part of the crown."""
    x, y = xy
    z = _gz(x, y)
    a0 = rs.uniform(0, 6.28)
    tops = []
    for i in range(stems):
        a = a0 + i * 6.283 / stems + rs.uniform(-0.3, 0.3)
        k = spread * r * rs.uniform(0.7, 1.0)
        hh = h * rs.uniform(0.80, 0.92)
        b = np.array([x + 0.12 * math.cos(a), y + 0.12 * math.sin(a), z - 0.1])
        m = np.array([x + 0.45 * k * math.cos(a), y + 0.45 * k * math.sin(a), z + 0.45 * hh])
        t = np.array([x + k * math.cos(a), y + k * math.sin(a), z + hh])
        tube(geo, bark, [b, m, t], [tr, tr * 0.7, tr * 0.2], n=5)
        tops.append(t)
    cz = z + h * (1 - crown * 0.55)
    blob(geo, leaf, (x, y, cz), (0.62 * r, 0.62 * r, 0.50 * crown * h * 1.15), rs, level=level)
    for t in tops:
        rr = r * rs.uniform(0.40, 0.52)
        blob(geo, leaf, (t[0], t[1], t[2] - 0.75 * rr - droop * h * 0.1), (rr, rr, rr * (0.9 + droop)), rs, level=1)


def big_tree(geo, xy, h, r, rs, leaf=('pl_leaf', 'pl_leaf_light'), low=0, low_z=4.0, zbase=None, card=None):
    """The very large spreading tree: a 0.5 m trunk forking at ~3 m into heavy limbs, a wide domed crown.  low > 0:
    that many lower shoulder lumps on the outer limbs whose foliage comes down to `low_z` above the ground (the oak
    behind the fireplace, p22: the crown reaches down to the chimney's top, not a ball on a bare trunk).
    card = (size m, density): round 4, every lump a leafy core (0.82 x, its old material) under a shell of oak cards
    (C_OAK), the cards buried in a neighbouring lump dropped; the stream's draws stay r3b's."""
    x, y = xy
    z = _gz(x, y) if zbase is None else zbase
    cm = card if CARDS else None
    if cm:
        rs2 = _rs2('big', x, y)
        cards = _Cards()
        cc = np.array([x, y, z + 0.60 * h])
        crn = np.array([r * 1.05, r * 1.05, 0.45 * h])
        bury = []

    def lump(m, c, rr, level):
        if not cm:
            blob(geo, m, c, rr, rs, level=level)
            return
        rr = np.broadcast_to(np.asarray(rr, float), (3,))
        cells = [0, 0, 1, 1, 3] if m == 'pl_leaf_dark' else [2, 2, 1, 3]
        tag = len(bury)
        if _lump_cards(geo, cards, m, C_OAK, cells, c, rr, rs, rs2, cm[0], density=cm[1], core=0.82, level=level,
                       crown=(cc, crn), tag=tag, top=0.7):
            bury.append((np.asarray(c, float), rr, tag))
    a1 = rs.uniform(0, 6.28)
    for i in range(low):
        a = a1 + i * 6.283 / low + rs.uniform(-0.3, 0.3)
        k = r * rs.uniform(0.50, 0.70)
        rr = r * rs.uniform(0.30, 0.38)
        hz = 0.62 * rr
        c = np.array([x + k * math.cos(a), y + k * math.sin(a), z + low_z + hz * rs.uniform(0.9, 1.15)])
        mid = np.array([x + 0.4 * k * math.cos(a), y + 0.4 * k * math.sin(a), z + 3.4])
        tube(geo, 'pl_bark', [(x, y, z + 2.6), mid, c], [0.16, 0.10, 0.04], n=5)
        lump(leaf[i % len(leaf)], c, (rr, rr, hz), 1)
    fork = np.array([x, y, z + 3.0])
    tube(geo, 'pl_bark', [(x, y, z - 0.2), (x, y, z + 1.2), fork], [0.34, 0.26, 0.24], n=8)
    lump(leaf[0], (x, y, z + 0.66 * h), (0.55 * r, 0.55 * r, 0.30 * h), 2)
    n = 7
    a0 = rs.uniform(0, 6.28)
    for i in range(n):
        a = a0 + i * 6.283 / n + rs.uniform(-0.2, 0.2)
        k = r * rs.uniform(0.55, 0.68)
        rr = r * rs.uniform(0.38, 0.46)
        c = np.array([x + k * math.cos(a), y + k * math.sin(a), z + h * rs.uniform(0.50, 0.62)])
        mid = (fork + c) / 2 + (0, 0, 0.6)
        tube(geo, 'pl_bark', [fork, mid, c], [0.17, 0.11, 0.04], n=5)
        lump(leaf[0] if i % 3 else leaf[1], c, (rr, rr, rr * 0.72), 1)
    for i in range(4):                                                  # the crown's upper tier
        a = a0 + 0.5 + i * 6.283 / 4
        rr = r * 0.36
        lump(leaf[0], (x + 0.3 * r * math.cos(a), y + 0.3 * r * math.sin(a), z + h - rr * 0.78), (rr, rr, rr * 0.75), 1)
    if cm:
        cards.flush(geo, clear=0.4, bury=bury)


def _prof(t, tw):
    """Crown radius profile (0..1) at the fraction t of the crown's depth; widest at tw."""
    if t < tw:
        return 0.35 + 0.65 * (max(t, 0.0) / tw) ** 0.7
    return max(0.22, math.sqrt(max(0.0, 1.0 - ((t - tw) / (1.0 - tw)) ** 2)))


def limb(geo, bark, a, c, r0, sag=0.12, n=5):
    """A limb from a to c, arched upward; skipped (False) where it would pass through the house."""
    a, c = np.asarray(a, float), np.asarray(c, float)
    L = np.linalg.norm(c - a)
    m = a + (c - a) * 0.55 + (0, 0, sag * L)
    m[:2] = a[:2] + (c[:2] - a[:2]) * 0.42                  # steep first, then out: a vase
    pts = [a, m, c]
    probe = np.vstack([a + (m - a) * t for t in (0.5, 1.0)] + [m + (c - m) * t for t in (0.33, 0.66, 1.0)])
    if house_bad(probe, 0.15).any():
        return False
    tube(geo, bark, pts, [r0, r0 * 0.6, r0 * 0.22], n=n)
    return True


def open_tree(geo, foot, h, r, rs, leaf='pl_leaf', bark='pl_bark', clear=None, fork=None, tw=0.5, n=10, cl=0.32,
              flat=0.7, tr=None, off=(0.0, 0.0), lump=0.22, shell=0.9, leaf2=None, stems=1, level=1, fine=0, pad=0.3,
              rise=0.5, splay=(0.25, 0.4), skin=0, skin_r=(0.17, 0.24), card=None, tiers=0):
    """An open-limbed tree: a trunk to the fork, ascending limbs, each carrying one leaf cluster.  The clusters lie on
    the crown's envelope (centre line foot -> foot + off, from `clear` to h above the ground, radius r * _prof, widest
    at the fraction tw of its depth) and stay inside it; cl = cluster radius / r, n clusters: small cl = airy (the
    planter maple), large = a closed crown (the Japanese maples in leaf).  fine > 0: each cluster is that many
    thin PADS fanned along its limb (radii 1 : 0.72 : pad, tilted with the limb by `rise`): the layered sprays of a
    Japanese maple, sky between them (p20 / p21; r3: one round blob per limb read as a lollipop).  skin > 0: that many
    more thin leaf pads tile the envelope itself (golden-angle spiral, flat across its normal): a CLOSED crown in leaf
    seen from close by (r3b: the lawn planter's maple fills p20's left quarter from 1.5-5 m; its clusters alone left
    90 % of that strip open).  Clusters and limbs that would come within CLEAR of the house are shrunk, pushed off or
    dropped.
    card = (material, {leaf material: atlas cell}, tip cell): round 4, the pads as leaf CARDS (_pad_cards) -- the
    stream's draws stay r3b's, the cards' own come from a second stream."""
    foot = np.asarray(foot, float)
    off = np.asarray(off, float)
    z = _gz(foot[0], foot[1])
    clear = 0.4 * h if clear is None else clear
    cm = card if CARDS else None
    if cm:
        rs2 = _rs2('open', foot[0], foot[1], h)
        cards = _Cards()
        psz = MAPLE_PAD if cm[0] == C_MAPLE else (0.85, 1.15)      # round 5: the maples' sprays larger (denser)
        ccr = np.array([foot[0] + off[0] * 0.6, foot[1] + off[1] * 0.6, z + 0.5 * (clear + h)])
        crn = np.array([r * 1.05, r * 1.05, 0.5 * (h - clear) + 0.3])
    fork = 0.6 * clear if fork is None else fork
    tr = tr or max(0.05, 0.02 * h)
    zb, zt = z + clear, z + h
    forks = []
    if stems == 1:
        F = np.array([foot[0] + off[0] * 0.2, foot[1] + off[1] * 0.2, z + fork])
        tube(geo, bark, [(foot[0], foot[1], z - 0.15), (foot[0] + off[0] * 0.08, foot[1] + off[1] * 0.08, z + fork * 0.5),
                         F], [tr, tr * 0.85, tr * 0.75], n=6)
        forks.append(F)
    else:
        a0 = rs.uniform(0, 6.28)
        for i in range(stems):
            a = a0 + i * 6.283 / stems + rs.uniform(-0.3, 0.3)
            k = rs.uniform(*splay) * r
            F = np.array([foot[0] + off[0] * 0.2 + k * math.cos(a), foot[1] + off[1] * 0.2 + k * math.sin(a),
                          z + fork * rs.uniform(0.9, 1.25)])
            b = (foot[0] + 0.1 * math.cos(a), foot[1] + 0.1 * math.sin(a), z - 0.15)
            tube(geo, bark, [b, (np.asarray(b) + F) / 2 + (0, 0, 0.1 * fork), F], [tr, tr * 0.85, tr * 0.7], n=5)
            forks.append(F)
    a0 = rs.uniform(0, 6.28)
    order = rs.permutation(n)
    placed = 0
    att = [(f, tr * 0.6) for f in forks] if cm else None      # round 4: where the next limb may branch off
    for i in range(n):
        t = 0.10 + 0.84 * (order[i] + rs.uniform(0.2, 0.8)) / n
        a = a0 + i * 2.39996 + rs.uniform(-0.35, 0.35)
        pr = _prof(t, tw)
        rr = cl * r * rs.uniform(0.8, 1.22) * (0.72 + 0.28 * pr)
        k = max(0.0, r * pr - rr * 1.05) * rs.uniform(shell, 1.0)
        ax = foot[:2] + off * (0.2 + 0.8 * t)
        zc = min(zb + t * (zt - zb), zt - rr * flat * 1.05)
        c = np.array([ax[0] + k * math.cos(a), ax[1] + k * math.sin(a), zc])
        F = min(forks, key=lambda f: np.linalg.norm(f[:2] - c[:2]))
        m = leaf2 if (leaf2 and rs.rand() < 0.3) else leaf
        g = Geo()
        if fine:
            d = c - F
            d[2] *= rise
            d /= max(np.linalg.norm(d), 1e-6)
            ok = 0
            gc = _Cards() if cm else None
            for j in range(fine):
                a = rs.uniform(-0.7, 0.7)                    # fanned about the limb's direction
                dj = np.array([d[0] * math.cos(a) - d[1] * math.sin(a), d[0] * math.sin(a) + d[1] * math.cos(a), d[2]])
                rj = rr * rs.uniform(0.62, 0.86)
                cj = c + dj * rr * rs.uniform(-0.5, 0.6) + (0, 0, rr * rs.uniform(-0.4, 0.4))
                Rj = _frame(dj)                              # the tilted pad's half height: never over h (r3b)
                ez = (1.0 + lump) * rj * math.sqrt(Rj[2, 0] ** 2 + (0.72 * Rj[2, 1]) ** 2 + (pad * Rj[2, 2]) ** 2)
                cj[2] = min(cj[2], zt - ez)
                if cm:
                    lm = leaf2 if (leaf2 and rs.rand() < 0.3) else leaf
                    _eat_blob(rs)
                    pc = _Cards()
                    _pad_cards(pc, cm[0], cm[1].get(lm, 0), cj, (rj, rj * 0.72, rj * pad), Rj,
                               _ell_normals(ccr, crn, up=0.2, local=cj, k_local=0.3), rs2, n=7, size=psz,
                               crown=(ccr, crn), tip_cell=cm[2])
                    if pc.cull(0.3):
                        gc.extend(pc)
                        ok += 1
                    continue
                ok += blob(g, leaf2 if (leaf2 and rs.rand() < 0.3) else leaf, cj, (rj, rj * 0.72, rj * pad), rs,
                           level=0, lump=lump, R=Rj)
            if not ok:
                continue
        elif cm:                                          # round 4: a leafy core under a shell of cards
            gc = _Cards()
            if not _lump_cards(g, gc, m, cm[0], [cm[1].get(m, 0)] * 3 + ([cm[2]] if cm[2] is not None else []), c,
                               (rr, rr, rr * flat), rs, rs2, cm[3] if len(cm) > 3 else 0.7,
                               density=cm[5] if len(cm) > 5 else 1.0, core=cm[4] if len(cm) > 4 else 0.8,
                               level=level, lump=lump, crown=(ccr, crn), top=0.75):
                continue
        elif not blob(g, m, c, (rr, rr, rr * flat), rs, level=level, lump=lump):
            continue
        if cm:
            if not _limb_card(geo, bark, att, c - (0, 0, 0.25 * rr * flat), tr, rs2):
                continue
        elif not limb(geo, bark, F, c - (0, 0, 0.25 * rr * flat), tr * 0.42):
            continue
        for me in g.meshes():
            geo.mesh(me.mat).add(me.V, me.N, me.UV, me.F)
        if cm:
            cards.extend(gc)
        placed += 1
    for i in range(skin):
        t = 0.06 + 0.92 * (i + 0.5) / skin
        a = a0 + 0.7 + i * 2.39996 + rs.uniform(-0.15, 0.15)
        pr = _prof(t, tw)
        rp = r * rs.uniform(*skin_r)
        ax = foot[:2] + off * (0.2 + 0.8 * t)
        nv = np.array([math.cos(a), math.sin(a), (2.0 * t - 1.0) * 1.3])
        nv /= np.linalg.norm(nv)
        t1 = np.cross((0.0, 0.0, 1.0), nv)
        t1 = np.array([1.0, 0.0, 0.0]) if np.linalg.norm(t1) < 1e-6 else t1 / np.linalg.norm(t1)
        Rm = np.stack([t1, np.cross(nv, t1), nv], 1)
        ez = 1.15 * rp * math.hypot(0.85 * Rm[2, 1], 0.38 * Rm[2, 2])   # the tilted pad's half height: never over h
        c = np.array([ax[0] + (r * pr - 0.3 * rp) * math.cos(a), ax[1] + (r * pr - 0.3 * rp) * math.sin(a),
                      min(zb + t * (zt - zb), zt - ez)])
        if cm:
            lm = leaf2 if (leaf2 and rs.rand() < 0.3) else leaf
            _eat_blob(rs)
            R2 = np.stack([Rm[:, 0], Rm[:, 1], Rm[:, 2]], 1)
            _pad_cards(cards, cm[0], cm[1].get(lm, 0), c, (rp, 0.85 * rp, 0.38 * rp), R2,
                       _ell_normals(ccr, crn, up=0.2, local=c - nv * rp, k_local=0.3), rs2, n=5, fan=3.1,
                       size=(0.8, 1.1), droop=0.1, crown=(ccr, crn), tip_cell=cm[2], tilt=(-0.15, 0.15), lift=0.3)
            continue
        blob(geo, leaf2 if (leaf2 and rs.rand() < 0.3) else leaf, c, (rp, 0.85 * rp, 0.38 * rp), rs, level=0,
             lump=lump, R=Rm)
    if cm and tiers:
        # round 5 (planting judge, p20: the lawn planter's maple 0.55 leaf against 0.85, sky 0.15 against 0.07): an
        # INNER fill of level pads in `tiers` horizontal layers through the crown (a Japanese maple's layered sprays)
        for it in range(tiers):
            t = 0.18 + 0.62 * it / max(tiers - 1, 1)
            pr = _prof(t, tw)
            ax = foot[:2] + off * (0.2 + 0.8 * t)
            for j in range(int(round(MAPLE_TIER_PADS * (0.6 + 0.8 * pr)))):
                a = rs2.uniform(0, 6.28)
                rho = r * pr * rs2.uniform(0.2, 0.78)
                rp = r * rs2.uniform(0.2, 0.3)
                c = np.array([ax[0] + rho * math.cos(a), ax[1] + rho * math.sin(a),
                              min(zb + t * (zt - zb) + rs2.normal(scale=0.12), zt - 0.3)])
                Rm = _frame(np.array([math.cos(a), math.sin(a), 0.0]))
                _pad_cards(cards, cm[0], cm[1].get(leaf, 0), c, (rp, 0.8 * rp, 0.3 * rp), Rm,
                           _ell_normals(ccr, crn, up=0.2, local=c, k_local=0.25), rs2, n=5, fan=1.4, size=psz,
                           droop=0.12, crown=(ccr, crn), tip_cell=cm[2], tilt=(-0.12, 0.15), lift=0.3)
    if cm:
        cards.flush(geo, clear=0.3)
    return placed


MAPLE_PAD = (1.0, 1.35)     # round 5: a maple pad card's length x the pad's radius (r4: 0.85-1.15)
MAPLE_TIER_PADS = 7         # round 5: pads a tier of a maple's inner fill (x 0.6-1.4 by the crown's width there)
LIMB_N4 = 0.028             # (round 5: 0.02 -> 0.028, budget) r4b: a card tree's limb thinner than this (m, its root radius) is a four-sided tube
LIMB_SHORT = 0.9            # r4b: ... and one shorter than this (m) bends in three pieces instead of six


def _limb_card(geo, bark, att, c, tr, rs2):
    """Round 4 (cards checker r2: straight dark limbs radiating from one hub, like an umbrella's frame): a limb to the
    cluster at c branching off the nearest attach point below it -- a fork, or a point along a limb already placed --,
    so the crown branches at two or three heights; curved (a Catmull-Rom through a bent, slightly wandering middle),
    0.6 x the r3b limb's thickness, tapering; skipped (False) where it would pass through the house.  Its own points
    join the attach list."""
    c = np.asarray(c, float)
    best, bs = None, 1e9
    for p, rp in att:
        d = float(np.linalg.norm(c - p))
        if d < 0.3:
            continue
        sc = d + 2.5 * max(0.0, p[2] - c[2] + 0.15) + 0.6 * (rp < tr * 0.2)
        if sc < bs:
            best, bs = (p, rp), sc
    if best is None:
        best = att[0]
    a, rp = np.asarray(best[0], float), best[1]
    L = float(np.linalg.norm(c - a))
    r0 = max(0.008, min(rp * 0.8, 0.25 * tr))
    w = rs2.normal(scale=0.06 * L, size=3)
    w[2] *= 0.3
    m1 = a + (c - a) * (0.3, 0.3, 0.45) + (0, 0, 0.06 * L) + w * 0.5
    m2 = a + (c - a) * (0.65, 0.65, 0.8) + (0, 0, 0.05 * L) + w
    P = _catmull(np.array([a, m1, m2, c]), 2 if L > LIMB_SHORT else 1)   # r4b: a short limb's bend in 3 pieces (budget)
    if house_bad(P[1:], 0.15).any():
        return False
    rad = np.interp(np.linspace(0, 1, len(P)), (0, 0.5, 1), (r0, r0 * 0.6, max(0.004, r0 * 0.3)))
    tube(geo, bark, P, rad, n=5 if r0 >= LIMB_N4 else 4)        # r4b: twigs under 2 cm four-sided (the budget)
    for f in (0.35, 0.6, 0.8):
        q, _ = _along(P, f)
        att.append((q, float(np.interp(f, (0, 0.5, 1), (r0, r0 * 0.6, r0 * 0.3)))))
    return True


def _along(P, f):
    """The point at the fraction f of a polyline's length, and the direction there."""
    P = np.asarray(P, float)
    L = np.linalg.norm(np.diff(P, axis=0), axis=1)
    t = f * L.sum()
    for i, l in enumerate(L):
        if t <= l or i == len(L) - 1:
            return P[i] + (P[i + 1] - P[i]) * min(1.0, t / max(l, 1e-9)), (P[i + 1] - P[i]) / max(l, 1e-9)
        t -= l


def _strands(geo, mat, S, rs, n=3):
    """Many thin hanging strands as one smooth-shaded mesh: S = [(points (k, 3), radii (k,))]; each a k-ring prism
    (triangular by default, a random twist) open at both ends -- 2 n (k - 1) triangles a strand."""
    V, F = [], []
    nv = 0
    for P, R in S:
        P = np.asarray(P, float)
        k = len(P)
        th0 = rs.uniform(0, 6.28)
        an = th0 + np.arange(n) * 2 * math.pi / n
        for i in range(k):
            d = P[min(i + 1, k - 1)] - P[max(i - 1, 0)]
            d /= max(np.linalg.norm(d), 1e-9)
            u = np.cross(d, (1.0, 0.0, 0.0))
            u = np.cross(d, (0.0, 1.0, 0.0)) if np.linalg.norm(u) < 1e-6 else u
            u /= np.linalg.norm(u)
            v = np.cross(d, u)
            V.append(P[i] + R[i] * (np.cos(an)[:, None] * u + np.sin(an)[:, None] * v))
        for i in range(k - 1):
            for j in range(n):
                a_, b_ = nv + i * n + j, nv + i * n + (j + 1) % n
                F += [(a_, b_, a_ + n), (b_, b_ + n, a_ + n)]     # outward: (u, v, d) is right-handed
        nv += k * n
    if F:
        _smooth(geo, mat, np.vstack(V), np.array(F))


def birch(geo, foot, h, r, rs, tr=0.15, lean=(0.0, 0.0), limbs=14, skirt=1.75, level=0):
    """One trunk of the white-birch group (hero / p01 / the bare aerial): a white trunk rising to the top with a slight
    lean, thin white limbs that leave it steeply between 0.27 h and 0.94 h, arch out (the low ones up to r, the top ones
    short) and carry HANGING STRANDS (r3b: the checker read r3's 0.45 m blades as a curtain of giant shards): from
    anchors along each limb, bundles of 2-3 narrow strands (0.1-0.16 m wide, 1-2.5 m long, a slight outward sweep)
    at staggered heights -- a fine weeping veil with sky between the strands, its ragged lower edge from `skirt` m
    over the ground (frame 25.0 s / hero: 1.7-1.9 m); the outer strands of the low limbs hang longest.  A few small
    tufts at the top (never a point).  Material pl_leaf_birch (the look's bright back-lit veil).  Strands / limbs that
    would touch the house are dropped."""
    foot = np.asarray(foot, float)
    lean = np.asarray(lean, float)
    z = _gz(foot[0], foot[1])
    sway = rs.normal(scale=0.12, size=(2, 2))
    T = np.array([(foot[0], foot[1], z - 0.15),
                  (foot[0] + 0.12 * lean[0] + sway[0, 0], foot[1] + 0.12 * lean[1] + sway[0, 1], z + 0.30 * h),
                  (foot[0] + 0.45 * lean[0] + sway[1, 0], foot[1] + 0.45 * lean[1] + sway[1, 1], z + 0.62 * h),
                  (foot[0] + 0.80 * lean[0], foot[1] + 0.80 * lean[1], z + 0.86 * h),
                  (foot[0] + lean[0], foot[1] + lean[1], z + 0.985 * h)])
    if CARDS:                             # round 4: the paper bark's own UVs, a smooth stem (no kinks at the knots)
        TC = _catmull(T, 3)
        _trunk(geo, 'pl_bark_white_paper', TC, np.interp(np.linspace(0, 1, len(TC)), np.linspace(0, 1, 5),
                                                         [tr, tr * 0.80, tr * 0.52, tr * 0.24, tr * 0.06]), n=10, v0=-0.15)
    else:
        tube(geo, 'pl_bark_white', T, [tr, tr * 0.80, tr * 0.52, tr * 0.24, tr * 0.06], n=8)

    def trunk_at(zz):
        k = int(np.searchsorted(T[:, 2], zz)) - 1
        k = min(max(k, 0), len(T) - 2)
        return T[k] + (T[k + 1] - T[k]) * (zz - T[k, 2]) / (T[k + 1, 2] - T[k, 2])

    a0 = rs.uniform(0, 6.28)
    S, SC, LIMBS = [], [], []
    for i in range(limbs):
        t = (i + rs.uniform(0.15, 0.85)) / limbs                     # 0 = the lowest limb .. 1 = the top
        Sx = trunk_at(z + h * (0.27 + 0.67 * t))
        a = a0 + i * 2.39996 + rs.uniform(-0.4, 0.4)
        d = np.array([math.cos(a), math.sin(a), 0.0])
        reach = r * (1.0 - 0.5 * t ** 2.2) * rs.uniform(0.72, 1.05)      # broad to ~0.8 h, a domed top (p18)
        up = reach * rs.uniform(0.45, 0.8)
        L3 = np.array([Sx, Sx + d * reach * 0.45 + (0, 0, up), Sx + d * reach * 0.82 + (0, 0, up * 0.95),
                       Sx + d * reach + (0, 0, up * 0.62)])
        if house_bad(L3[1:], 0.25).any():
            continue
        if CARDS:                         # round 4: thinner limbs that bend instead of kinking (verdict graft)
            LC = _catmull(L3, 2)
            _trunk(geo, 'pl_bark_white_paper', LC, np.interp(np.linspace(0, 1, len(LC)), (0, 0.33, 0.67, 1),
                                                             (0.034 * (1 - 0.45 * t), 0.02, 0.012, 0.005)), n=5,
                   v0=float(Sx[2] - z))
            LIMBS.append((L3, d, reach, t))
        else:
            tube(geo, 'pl_bark_white', L3, [0.045 * (1 - 0.45 * t), 0.03, 0.02, 0.008], n=4)
        k = 9 if reach > 2.2 else (7 if reach > 1.5 else (5 if reach > 0.9 else 3))
        side = np.array([-d[1], d[0], 0.0])
        for j in range(k):
            f = 0.18 + 0.82 * (j + rs.uniform(0.2, 1.0)) / k
            P, _ = _along(L3, min(f, 1.0))
            for m in range(2 if rs.rand() < 0.5 else 3):
                Ls = rs.uniform(1.0, 3.4) * (1.0 - 0.45 * t) * (0.55 + 0.6 * f)   # the outer strands hang longest
                Ls = min(2.5, max(1.0, Ls))                                      # 1-2.5 m (checker r3)
                A = P + side * rs.uniform(-0.18, 0.18) + d * rs.uniform(-0.12, 0.12) + (0, 0, 0.04)
                bot = max(A[2] - Ls, z + skirt + abs(rs.normal(scale=0.6)))
                Ls = A[2] - bot
                if Ls < 0.5:
                    continue
                out = d * rs.uniform(0.04, 0.14) * Ls + side * rs.normal(scale=0.05) * Ls
                Q = np.array([A, A + out * 0.45 + (0, 0, -0.5 * Ls), A + out + (0, 0, -Ls)])
                if house_bad(Q, 0.3).any():
                    continue
                wk = rs.uniform(0.75, 1.2)
                S.append((Q, np.array([0.028, 0.068, 0.02]) * wk))
                SC.append((Q, Ls, d, side, wk))
    if not CARDS:
        _strands(geo, 'pl_leaf_birch', S, rs)
        for i in range(4):                                           # the top: small upright tufts round the leader
            a = a0 + i * 1.7
            rr = rs.uniform(0.32, 0.5)
            c = T[-1] + (0.35 * math.cos(a) * i / 3, 0.35 * math.sin(a) * i / 3, -rr * (0.9 + 0.9 * i))
            blob(geo, 'pl_leaf_birch', c, (rr, rr, rr * 1.5), rs, level=0, lump=0.28)
        return len(S)
    # round 5 (planting judge: 'a weeping willow curtain', the upper crown opaque, a straight hem at the porch roof):
    # no long strands -- CLUMPS of short hanging sprays (BIRCH_SPRAY: 0.45-0.95 m, a few low outer ones longer: a
    # ragged hem per stem) at 2-4 places along each limb's outer part, sky and the white limbs between the clumps; the
    # top's upright sprays as before.  Atlas (looks/cards.js) 4 x 2 cells of 1 : 2: 0-5 hanging sprays, 6 an upright
    # spray, 7 a sparse twig.  The skeleton's draws are r3b's (the strands' list above is drawn and left).
    for _ in S:
        rs.uniform(0, 6.28)                                          # _strands' twist draws
    rs2 = _rs2('birch5', foot[0], foot[1])
    cc = trunk_at(z + 0.63 * h)
    crn = np.array([r * 1.05, r * 1.05, 0.40 * h])
    nfn = _ell_normals(cc, crn, up=0.15)
    cards = _Cards()
    B = BIRCH_SPRAY
    hem = z + B['hem'] * rs2.uniform(0.9, 1.15)                      # this stem's lowest leaves (ragged below)
    for L3, d, reach, t in LIMBS:
        side0 = np.array([-d[1], d[0], 0.0])
        nc = 2 + int(reach > 1.4) + int(reach > 2.3)
        fs = np.sort(rs2.uniform(B['f0'], 1.0, nc))
        for f in fs:
            P, dv = _along(L3, float(f))
            n = int(round(B['per_clump'] * (0.7 + 0.5 * f) * rs2.uniform(0.7, 1.3)))
            for _ in range(n):
                A = (P + side0 * rs2.normal(scale=0.22) + dv * rs2.normal(scale=0.18)
                     + (0, 0, rs2.uniform(-0.12, 0.10)))
                out = _unit(np.r_[A[:2] - cc[:2], 0.0] + 1e-9)
                top = t > 0.8 and rs2.rand() < 0.5
                Ls = rs2.uniform(*B['len'])
                if t < 0.45 and f > 0.6 and rs2.rand() < B['long']:  # the low outer limbs: some longer pendants
                    Ls *= rs2.uniform(1.3, 1.6)
                if top:
                    ax = _unit(out * rs2.uniform(0.4, 0.9) + (0, 0, rs2.uniform(0.3, 0.9)) + rs2.normal(scale=0.25, size=3))
                else:
                    ax = _unit(out * rs2.uniform(0.15, 0.6) + (0, 0, -1.0) + rs2.normal(scale=0.22, size=3))
                    Ls = min(Ls, A[2] - (hem - abs(rs2.normal(scale=0.5))))
                if Ls < 0.3:
                    continue
                sd = _unit(np.cross(ax, rs2.normal(size=3)) + 1e-9)
                sh = _shade(A + ax * Ls * 0.5, cc, crn, base=2.0, k_out=4.5, k_up=1.0, rs=rs2)
                cell = 6 if top else int(rs2.randint(6))
                cards.card(C_BIRCH, A, ax, sd, Ls, Ls * B['w'] * rs2.uniform(0.85, 1.15), cell, rs2.randint(8), sh,
                           nfn, rows=2, droop=0.0 if top else rs2.uniform(0.0, 0.2), curl=rs2.uniform(-0.15, 0.15),
                           flip=rs2.rand() < 0.5, w0=0.7)
    for i in range(4):                                               # the top: small upright sprays round the leader
        a = a0 + i * 1.7
        rr = rs.uniform(0.32, 0.5)
        c = T[-1] + (0.35 * math.cos(a) * i / 3, 0.35 * math.sin(a) * i / 3, -rr * (0.9 + 0.9 * i))
        _eat_blob(rs)
        for j in range(5):
            b = rs2.uniform(0, 6.28)
            tl = rs2.uniform(0.1, 0.55)
            ax = np.array([math.sin(tl) * math.cos(b), math.sin(tl) * math.sin(b), math.cos(tl)])
            L = rr * rs2.uniform(1.8, 2.4)
            root = c + (rs2.uniform(-0.3, 0.3) * rr, rs2.uniform(-0.3, 0.3) * rr, -rr * 1.1)
            cards.card(C_BIRCH, root, ax, (-math.sin(b), math.cos(b), 0.0), L, 0.5 * L, 6 if j % 2 else 7,
                       rs2.randint(8), rs2.randint(6, 8), nfn, rows=2, curl=0.08, flip=rs2.rand() < 0.5)
    cards.flush(geo, clear=0.22)
    return len(S)


# round 5: the birches' clumped sprays (birch): length range (m), width / length (the atlas cell is 1 : 2), sprays a
# clump (x 0.7-1.2 along the limb), the share of the low outer limbs' sprays that hang longer, the hem (m over the foot)
# (first r5 cut 0.45-0.95 m / hem 2.6 m: at p01 the crown read thin, bare white stems below ~3 m where the photo's
# leaves come down to the porch rail ~1.5 m -- larger sprays, the hem 1.7 m, clumps from 0.2 of each limb)
BIRCH_SPRAY = dict(len=(0.6, 1.2), w=0.55, per_clump=11, long=0.3, hem=1.7, f0=0.2)


def vase_tree(geo, foot, h, r, rs, off=(0.0, 0.0), fork=1.8, tr=0.13, limbs=4, leaf='pl_leaf_light', leaf2='pl_leaf',
              bark='pl_bark_tan', tuft=(0.22, 0.36), per_end=2, low=None):
    """A crape myrtle as p21 / p23 show the patio trees: ONE smooth tan trunk forking at `fork` m into 3-4 HEAVY limbs
    (r 0.06-0.08, r3b: r3's bundle of ten thin sticks from one point read wrong) that rise steeply to ~0.6 h, each
    forking into 2-3 branches that fan out to a broad, nearly flat-topped vase and fork once more into the twigs that
    carry small leaf tufts at their ends and along their last metre -- about 40 % of the crown's outline is leaves, the
    house shows through.  r = the crown's radius at its top, about foot + off; h = the tallest twigs.  A branch that
    would touch the house is shortened (0.75, 0.55 of its reach) before it is dropped, so the crown keeps its centre."""
    foot = np.asarray(foot, float)
    cxy = foot[:2] + np.asarray(off, float)
    z = _gz(foot[0], foot[1])
    if CARDS and bark == 'pl_bark_tan':
        bark = 'pl_bark_crape'                             # round 4: the pale grey-tan mottled bark (looks/cards.js)
    F = np.array([foot[0], foot[1], z + fork])
    tube(geo, bark, [(foot[0], foot[1], z - 0.15), (foot[0], foot[1], z + 0.55 * fork), F], [tr * 1.15, tr, tr * 0.95],
         n=8)
    a0 = rs.uniform(0, 6.28)
    ends = []
    heavy = []

    def branch(A, E, r0, r1, n=5, k=(0.34, 0.55, 0.66, 0.84)):
        for s_ in (1.0, 0.75, 0.55):
            E_ = A + (E - A) * (s_, s_, 1.0) if s_ < 1 else E
            M1 = A + (E_ - A) * (k[0], k[0], k[1])
            M2 = A + (E_ - A) * (k[2], k[2], k[3])
            P = np.array([A, M1, M2, E_])
            if not house_bad(P[1:], 0.2).any():
                tube(geo, bark, P, [r0, r0 * 0.72 + r1 * 0.28, r0 * 0.4 + r1 * 0.6, r1], n=n)
                return P
        return None

    def toward(a, rho, zf):
        return np.array([cxy[0] + rho * math.cos(a), cxy[1] + rho * math.sin(a), z + h * zf])

    for i in range(limbs):
        a = a0 + i * 6.283 / limbs + rs.uniform(-0.3, 0.3)
        # the heavy limb: steep, to 0.55-0.65 h, out to 0.35-0.5 r
        E1 = toward(a, r * rs.uniform(0.35, 0.5), rs.uniform(0.55, 0.65))
        E1[:2] = F[:2] + (E1[:2] - F[:2])
        P1 = branch(F, E1, rs.uniform(0.065, 0.08), 0.045, n=6, k=(0.25, 0.45, 0.6, 0.8))
        if P1 is None:
            continue
        heavy.append(P1)
        nb = 2 if rs.rand() < 0.5 else 3
        for j in range(nb):
            a2 = a + (j - (nb - 1) / 2) * rs.uniform(0.45, 0.7) + rs.uniform(-0.15, 0.15)
            E2 = toward(a2, r * rs.uniform(0.62, 0.9), rs.uniform(0.80, 0.92))
            P2 = branch(P1[-1], E2, 0.04, 0.02, n=5)
            if P2 is None:
                continue
            for m in range(2):
                A3, _ = _along(P2, rs.uniform(0.55, 0.8))
                a3 = a2 + (m - 0.5) * rs.uniform(0.35, 0.6)
                E3 = toward(a3, r * rs.uniform(0.8, 1.05), rs.uniform(0.9, 1.0))
                if np.linalg.norm(E3[:2] - cxy) > r * 1.08:
                    E3[:2] = cxy + (E3[:2] - cxy) * r * 1.08 / np.linalg.norm(E3[:2] - cxy)
                P3 = branch(A3, E3, 0.018, 0.008, n=4)
                if P3 is not None:
                    ends.append(P3)
            ends.append(P2)
    nt = 0
    if not CARDS:
        for P in ends:
            for j in range(per_end):
                f = 1.0 - 0.22 * j - rs.uniform(0.0, 0.10)
                c, d = _along(P, f)
                rr = rs.uniform(*tuft) * (1.0 if j == 0 else 0.85)
                side = np.array([-d[1], d[0], 0.0])
                side = side / max(np.linalg.norm(side), 1e-6)
                c = c + side * rs.uniform(-0.3, 0.3) * (j > 0) + (0, 0, rr * 0.2)
                nt += blob(geo, leaf if rs.rand() < 0.75 else leaf2, c, (rr, rr, rr * 0.8), rs, level=0, lump=0.3)
        return nt
    # round 4 (cards checker r2: the first pass's dense caps on the branch ends read as broccoli on bare poles): open,
    # vase-shaped crowns -- leaf CLUSTERS of cards spaced along the last 1.5-2 m of every branch (every ~0.43 m, a fifth
    # of them left out: holes between the clusters, the branches showing through) and one past its tip, more on the
    # upper half of the heavy limbs (the lower foliage), each 6-7 cards (L 1.05-1.45 x its radius 0.32-0.5 m) splayed out
    # and down as well as up (the foliage hangs along the limbs); the patio atlas (cells 0-2 leaf clusters, 3 a spray)
    for P in ends:                                         # the r3b tufts' draws (the stream stays r3b's)
        for j in range(per_end):
            rs.uniform(0.0, 0.10), rs.uniform(*tuft), rs.uniform(-0.3, 0.3), rs.rand()
            _eat_blob(rs)
    rs2 = _rs2('vase', foot[0], foot[1])
    cc = np.array([cxy[0], cxy[1], z + 0.72 * h])
    crn = np.array([r * 1.05, r * 1.05, 0.42 * h])
    cards = _Cards()

    def cluster(c, d, R, cells, n=6):
        side = _unit(np.array([-d[1], d[0], 0.0]) + 1e-6)
        c = c + side * rs2.uniform(-0.25, 0.25) * R + (0, 0, R * rs2.uniform(-0.1, 0.2))
        if c[2] > z + h:
            c[2] = z + h - 0.1
        out = c - cc
        out[2] = 0.0
        out = _unit(out + 1e-6)
        nfn = _ell_normals(cc, crn, up=0.2, local=c, k_local=0.45)
        for i in range(n):
            ax = _unit(0.65 * out + np.array([0.0, 0.0, rs2.uniform(-0.45, 0.5)]) + rs2.normal(scale=0.5, size=3))
            rl = rs2.uniform(0, 6.28)
            sd = _unit(np.cross(ax, (0.0, 0.0, 1.0)) + 1e-6)
            sd = _unit(sd * math.cos(rl) + np.cross(ax, sd) * math.sin(rl))
            L = R * rs2.uniform(1.05, 1.45)
            root = c - ax * L * rs2.uniform(0.3, 0.5) + rs2.uniform(-0.25, 0.25, 3) * R
            sh = _shade(root + ax * L * 0.5, cc, crn, base=1.8, k_out=4.5, k_up=1.3, rs=rs2)
            cards.card(C_PATIO, root, ax, sd, L, L * rs2.uniform(0.85, 1.0), cells[rs2.randint(len(cells))],
                       rs2.randint(8), sh, nfn, flip=rs2.rand() < 0.5, droop=rs2.uniform(0.0, 0.25))

    for P in ends:
        Lp = float(np.linalg.norm(np.diff(P, axis=0), axis=1).sum())
        tip, dt = _along(P, 1.0)
        cluster(tip + dt * 0.2 + (0, 0, 0.05), dt, rs2.uniform(0.38, 0.5), [0, 1, 2, 3], n=7)
        nt += 1
        s0 = Lp - rs2.uniform(1.5, 2.0)
        s = Lp - rs2.uniform(0.25, 0.4)
        while s > max(s0, 0.15 * Lp):
            if rs2.rand() > 0.22:
                c, d = _along(P, s / Lp)
                cluster(c, d, rs2.uniform(0.36, 0.48) * (0.8 + 0.2 * s / Lp), [0, 1, 2])
                nt += 1
            s -= rs2.uniform(0.36, 0.5)
    for P in heavy:                                        # the lower foliage along the heavy limbs' upper half
        for f in (0.55, 0.74, 0.92):
            if rs2.rand() < 0.7:
                c, d = _along(P, f + rs2.uniform(-0.06, 0.06))
                cluster(c, d, rs2.uniform(0.32, 0.44), [0, 2, 3], n=6)
                nt += 1
    if low is not None:
        # round 5 (planting judge: p22's camera stands under this crown, the render showed open sky overhead): one LOW
        # limb reaching out over the terrace -- (azimuth deg, reach m, height of its end m over the foot)
        az, reach, zl = low
        dl = np.array([math.cos(math.radians(az)), math.sin(math.radians(az)), 0.0])
        A = np.array([foot[0], foot[1], z + fork - 0.15])
        E = A + dl * reach
        E[2] = z + zl
        M1 = A + dl * reach * 0.35 + (0, 0, 0.55 * (E[2] - A[2]) + 0.25)
        M2 = A + dl * reach * 0.7 + (0, 0, 0.9 * (E[2] - A[2]) + 0.15)
        P = np.array([A, M1, M2, E])
        if not house_bad(P[1:], 0.2).any():
            tube(geo, bark, P, [0.055, 0.042, 0.03, 0.015], n=6)
            Lp = float(np.linalg.norm(np.diff(P, axis=0), axis=1).sum())
            s = Lp * 0.42
            while s < Lp + 0.3:
                c, d = _along(P, min(s / Lp, 1.0))
                if s > Lp:
                    c = c + d * (s - Lp)
                cluster(c - (0, 0, 0.12), d, rs2.uniform(0.36, 0.48), [0, 1, 2], n=7)
                nt += 1
                s += rs2.uniform(0.3, 0.42)
    cards.flush(geo, clear=0.25)
    return nt


def planter_tree(geo, c, rs, side=0.46, foot=0.36, height=0.50, crown=(1.43, 0.54, 0.31)):
    """The square grey planter with a small standard tree on the north porch's paving by its corner column (p21 / p23:
    a 0.46 m square rim, 0.5 m high, tapering to its foot; a staked, leaning stem; a round head of dark glossy leaves
    1.1 m wide, 0.6 m deep, its middle 0.93 m above the rim, bronze new growth).  crown = (centre above the foot,
    radius, half depth)."""
    x, y = c
    z = max(_gz(x, y), plan.NCP_FLOOR)
    a, b = foot / 2, side / 2
    lo = [np.array([x + sx * a, y + sy * a, z - 0.02]) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    hi = [np.array([x + sx * b, y + sy * b, z + height]) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    for i in range(4):
        j = (i + 1) % 4
        geo.poly('pl_planter', [lo[i], lo[j], hi[j], hi[i]])
    t = 0.035                                                     # the rim and the soil inside it
    inn = [np.array([x + sx * (b - t), y + sy * (b - t), z + height]) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    for i in range(4):
        j = (i + 1) % 4
        geo.poly('pl_planter', [hi[i], hi[j], inn[j], inn[i]])
    geo.poly('pl_bark', [q - (0, 0, 0.05) for q in inn])
    for i in range(4):
        j = (i + 1) % 4
        geo.poly('pl_planter', [inn[j], inn[i], inn[i] - (0, 0, 0.05), inn[j] - (0, 0, 0.05)])
    zc, rc, hc = crown
    top = np.array([x + 0.22, y + 0.05, z + zc - 0.5 * hc])
    tube(geo, 'pl_bark', [(x + 0.02, y, z + height - 0.06), (x + 0.12, y + 0.02, z + 0.5 * (height + zc)), top], [0.024, 0.02, 0.016], n=5)
    tube(geo, 'pl_bark_tan', [(x - 0.10, y - 0.02, z + height - 0.06), (x + 0.26, y + 0.06, z + zc - 0.1)], [0.018, 0.018], n=4)
    blob(geo, 'pl_leaf_dark', (top[0], top[1], z + zc), (rc, rc, hc), rs, level=1, lump=0.2)
    for i in range(5):
        an = i * 1.2566 + rs.uniform(0, 0.6)
        rr = rs.uniform(0.15, 0.22)
        blob(geo, 'pl_leaf_maple' if i % 2 else 'pl_leaf_dark',
             (top[0] + 0.62 * rc * math.cos(an), top[1] + 0.62 * rc * math.sin(an), z + zc + rs.uniform(0.0, 0.6) * hc),
             (rr, rr, rr * 0.8), rs, level=0, lump=0.25)


def conifer(geo, xy, h, r, rs, z=None, tiers=3):
    x, y = xy
    z = _gz(x, y) if z is None else z
    tube(geo, 'pl_bark', [(x, y, z - 0.2), (x, y, z + 0.3 * h)], [0.02 * h, 0.014 * h], n=5)
    for i in range(tiers):
        f0 = 0.18 + 0.60 * i / tiers
        f1 = min(1.0, f0 + 0.95 / tiers + 0.08)
        cone(geo, 'pl_leaf_conifer', (x, y), r * (1 - 0.62 * i / tiers), z + f0 * h, z + f1 * h, rs, n=7)


def redwood(geo, xy, h, r, rs, z=None, tiers=8, base=0.2, n=14):
    """A tall evergreen (coast redwood / cedar, p26 / p27 / p19): a straight stem, a narrow column of foliage from
    base x h up to a thin tip.  Round 5 (planting judge: r4c's skirts of revolution read as tiered lampshades with dark
    hem bands): a slim core column, ragged (+-20 % radius, notched), and REDWOOD_SPRAYS drooping spray lumps at random
    heights and azimuths round it -- level, flat, dipping outward (more so low down), the column's radius r (1 - 0.8 t)
    at the height t of the foliage; no tiers.  (tiers / n: kept for the r4c signature.)"""
    x, y = xy
    z = _gz(x, y) if z is None else z
    tube(geo, 'pl_bark', [(x, y, z - 0.2), (x, y, z + 0.5 * h), (x, y, z + 0.9 * h)],
         [0.022 * h, 0.014 * h, 0.005 * h], n=5)
    rs2 = _rs2('redwood5', x, y)
    z0, z1 = z + base * h, z + 0.97 * h
    # the core: two stacked ragged columns (the lower wider)
    blob(geo, 'pl_leaf_conifer', (x, y, z0 + 0.32 * (z1 - z0)), (0.55 * r, 0.55 * r, 0.36 * (z1 - z0)), rs2, level=1,
         lump=0.2, jag=0.2, notch=0.25)
    blob(geo, 'pl_leaf_conifer', (x, y, z0 + 0.72 * (z1 - z0)), (0.32 * r, 0.32 * r, 0.30 * (z1 - z0)), rs2, level=1,
         lump=0.2, jag=0.2, notch=0.25)
    ns = int(round(REDWOOD_SPRAYS * (0.8 + 0.2 * h / 16.0)))
    for i in range(ns):
        t = (i + rs2.uniform(0.0, 1.0)) / ns                            # 0 the foliage's foot .. 1 its tip
        t = t ** 0.85
        zc = z0 + t * (z1 - z0) * 0.94
        rad = r * (1.0 - 0.80 * t) * rs2.uniform(0.8, 1.2)
        a = rs2.uniform(0, 6.28)
        L = rad * rs2.uniform(0.42, 0.6)
        k = rad - L * rs2.uniform(0.55, 0.85)
        dip = rs2.uniform(0.15, 0.35) + 0.35 * (1.0 - t)                 # the low sprays droop more
        d = np.array([math.cos(a) * math.cos(dip), math.sin(a) * math.cos(dip), -math.sin(dip)])
        Rm = _frame(d)
        c = (x + k * math.cos(a), y + k * math.sin(a), zc)
        blob(geo, 'pl_leaf_conifer', c, (L, L * rs2.uniform(0.6, 0.85), L * rs2.uniform(0.22, 0.32)), rs2, level=0,
             lump=0.28, R=Rm)
    cone(geo, 'pl_leaf_conifer', (x, y), 0.14 * r, z1 - 0.06 * h, z + h, rs, n=6)


REDWOOD_SPRAYS = 34         # round 5: drooping spray lumps a redwood (x 0.8-1.0 by its height)


def fruit_tree(geo, c, h, r, rs, z=None):
    """An orchard tree in leaf (p18, frame 140.5 s): a short trunk forking at ~0.2 h into three spreading limbs.
    Round 5 (planting judge, v140500: smooth domes on stalks, L p50 96 against 71): built like the crape myrtles --
    FRUIT_CLUMPS clumps of leaf cards (no core) on the limbs and their side branches, the crown's radius +-25 %, gaps
    between the clumps, the shrub atlas's green / lime cells in the lower shade classes (darker, ~0.75 x)."""
    x, y = c[0], c[1]
    z = _gz(x, y) if z is None else z
    rs2 = _rs2('fruit5', x, y)
    r = r * rs2.uniform(0.78, 1.22)
    zf, zc = z + 0.20 * h, z + h - 0.30 * h
    tube(geo, 'pl_bark', [(x, y, z - 0.15), (x, y, z + 0.1 * h), (x, y, zf)], [0.07, 0.064, 0.058], n=6)
    cc = np.array([x, y, zc])
    crn = np.array([r * 1.05, r * 1.05, 0.34 * h])
    cards = _Cards()
    a0 = rs.uniform(0, 6.28)
    ends = []
    for k in range(3):
        a = a0 + k * 2.094 + rs.uniform(-0.3, 0.3)
        e = np.array([x + 0.6 * r * math.cos(a), y + 0.6 * r * math.sin(a), zc - 0.05 * h])
        m = np.array([(x + e[0]) / 2, (y + e[1]) / 2, (zf + e[2]) / 2 + 0.06 * h])
        tube(geo, 'pl_bark', [(x, y, zf), m, e], [0.05, 0.036, 0.02], n=5)
        ends.append((m, e, a))
    ncl = int(rs2.randint(*FRUIT_CLUMPS))
    for i in range(ncl):
        m, e, a = ends[i % 3]
        f = rs2.uniform(0.35, 1.25)
        p = m + (e - m) * min(f, 1.0) if f <= 1.0 else e + (e - m) * (f - 1.0) * 0.8
        a2 = a + rs2.uniform(-0.9, 0.9)
        p = p + np.array([math.cos(a2), math.sin(a2), 0.0]) * r * rs2.uniform(0.0, 0.35) + (0, 0, h * rs2.uniform(-0.04, 0.16))
        rr = r * rs2.uniform(0.28, 0.4)
        rad = np.array([rr, rr, rr * 0.75])
        nfn = _ell_normals(cc, crn, up=0.2, local=p, k_local=0.45)
        n = max(5, int(_ell_area(*(rad * 0.95)) / 0.11 * 0.9))
        _shell(cards, C_SHRUB, [0, 0, 6], rs2, p, rad * 0.95, n, 0.34, nfn, crown=None, top=0.6, tilt=(0.2, 0.7),
               shade=(1, 5), tints=None)
    cards.flush(geo, clear=0.1)


FRUIT_CLUMPS = (6, 11)      # round 5: leaf-card clumps an orchard tree


def poplar(geo, xy, h, r, rs, z=None):
    x, y = xy
    z = _gz(x, y) if z is None else z
    tube(geo, 'pl_bark', [(x, y, z - 0.2), (x, y, z + 0.3 * h)], [0.2, 0.15], n=5)
    blob(geo, 'pl_leaf', (x, y, z + 0.58 * h), (r, r, 0.43 * h), rs, level=1, lump=0.12)


BELT_JAG = (0.30, 0.22)        # round 5: the lot belts' crown hulls -- noise +-30 %, notches 22 % deep (_jag)
BELT_FRINGE = dict(size=0.6, density=0.42, top=-0.05)      # their leaf-card fringe near the lot (x the tree's share)
BELT_CELLS = {'pl_leaf_belt_dark': (2, 3), 'pl_leaf_belt': (1, 2), 'pl_leaf_belt_light': (0, 1),
              'pl_leaf_belt_yellow': (0, 1)}


def _belt_crown(geo, xy, h, r, rs, leaf, z, form, cards, bury, fringe):
    """Round 5 (planting judge: the belts read as rows of separate round heads / moss boulders): a lot-belt tree whose
    lumps have RAGGED hulls (BELT_JAG: noise + notches, level 1 throughout) and, near the lot (fringe > 0), a fringe
    of leaf cards over their upper part in the crown's own colour (BELT_CELLS) -- a leafy, broken outline.  The forms
    are r3b's (0 round, 1 broad, 2 upright, 3 high-crowned), the stream's draws as before."""
    x, y = xy
    form = rs.choice(4, p=(0.34, 0.26, 0.2, 0.2)) if form is None else form
    lump = rs.uniform(0.16, 0.30)
    jg, nt = BELT_JAG
    lumps = []
    fine = fringe > 0.02 or r >= 3.8          # away from the lot a small tree's shoulders are 20-face lumps (budget)

    def put(c, rad, level=1):
        if lumps and not fine:
            level = 0
        if blob(geo, leaf, c, rad, rs, level=level, lump=lump, jag=jg if level else 0.12, notch=nt if level else 0.0):
            lumps.append((np.asarray(c, float), np.asarray(np.broadcast_to(rad, (3,)), float)))
    if form == 0:
        tube(geo, 'pl_bark', [(x, y, z - 0.2), (x, y, z + 0.45 * h)], [0.025 * h, 0.012 * h], n=4)
        put((x, y, z + 0.57 * h), (0.78 * r, 0.78 * r, 0.44 * h))
        a0 = rs.uniform(0, 6.28)
        for i in range(3):
            a = a0 + i * 2.094 + rs.uniform(-0.3, 0.3)
            rr = r * rs.uniform(0.46, 0.64)
            zc = z + h * rs.uniform(0.30, 0.55)
            put((x + 0.55 * r * math.cos(a), y + 0.55 * r * math.sin(a), zc), (rr, rr, min(rr, zc - z - 0.6)))
    elif form == 1:
        tube(geo, 'pl_bark', [(x, y, z - 0.2), (x, y, z + 0.5 * h)], [0.035 * h, 0.02 * h], n=5)
        put((x, y, z + 0.70 * h), (0.82 * r, 0.82 * r, 0.32 * h))
        a0 = rs.uniform(0, 6.28)
        for i in range(5):
            a = a0 + i * 6.283 / 5 + rs.uniform(-0.3, 0.3)
            rr = r * rs.uniform(0.42, 0.58)
            zc = z + h * rs.uniform(0.48, 0.66)
            put((x + 0.68 * r * math.cos(a), y + 0.68 * r * math.sin(a), zc), (rr, rr, 0.72 * rr))
    elif form == 2:
        tube(geo, 'pl_bark', [(x, y, z - 0.2), (x, y, z + 0.35 * h)], [0.022 * h, 0.012 * h], n=4)
        put((x, y, z + 0.60 * h), (0.62 * r, 0.62 * r, 0.42 * h))
        a0 = rs.uniform(0, 6.28)
        for i in range(2):
            a = a0 + i * 3.14 + rs.uniform(-0.6, 0.6)
            rr = r * rs.uniform(0.38, 0.50)
            zc = z + h * rs.uniform(0.34, 0.5)
            put((x + 0.45 * r * math.cos(a), y + 0.45 * r * math.sin(a), zc), (rr, rr, 1.3 * rr))
    else:
        top = np.array([x + rs.normal(scale=0.04 * h), y + rs.normal(scale=0.04 * h), z + 0.8 * h])
        tube(geo, 'pl_bark', [(x, y, z - 0.2), (x, y, z + 0.42 * h), top], [0.03 * h, 0.022 * h, 0.008 * h], n=5)
        a0 = rs.uniform(0, 6.28)
        for i in range(6):
            a = a0 + i * 2.39996
            t = (i + 0.5) / 6
            rr = r * rs.uniform(0.42, 0.60)
            k = r * (0.62 - 0.45 * abs(t - 0.4)) * rs.uniform(0.6, 1.0)
            put((top[0] + k * math.cos(a), top[1] + k * math.sin(a), z + h * (0.50 + 0.42 * t) - 0.5 * rr),
                (rr, rr, 0.75 * rr))
    if cards is not None and fringe > 0.02:
        cells = BELT_CELLS.get(leaf, (1, 2))
        F = BELT_FRINGE
        for c, rad in lumps:
            tag = 'belt%d' % len(bury)
            _hedge_fringe(cards, cells, c, rad, _rs2('beltfr', c[0], c[1], c[2]), zmin=z + 0.3, tag=tag,
                          size=F['size'] * (1.0 + 0.25 * _sstep(rad.max(), 2.0, 3.5)), density=F['density'] * fringe,
                          top=F['top'], mat=C_BELT)
            bury.append((c, rad, tag, None))
    return lumps


def belt_tree(geo, xy, h, r, rs, leaf, z=None, form=None, far=False, cards=None, bury=None, fringe=0.0):
    """A cheap backdrop / belt tree.  Forms (drawn at random unless given), so that a belt is not a row of copies:
    0 round (a crown with three shoulders, closed to ~1 m over the ground), 1 broad oak (a low wide dome with lobes
    round its rim), 2 upright oval, 3 high-crowned (a bare stem to 0.4 h, loose clusters).  far: 0 in the lot's belts, 1 / 2 / 3 = the
    surroundings by distance (fewer shoulders, coarser lobes)."""
    x, y = xy
    z = _gz(x, y) if z is None else z
    if not far:
        return _belt_crown(geo, (x, y), h, r, rs, leaf, z, form, cards, bury, fringe)
    form = rs.choice(4, p=(0.34, 0.26, 0.2, 0.2)) if form is None else form
    lump = rs.uniform(0.16, 0.30)
    lv = 0 if (far or r < 2.2) else 1
    if far >= 3:                                # 60 m and more beyond the lot: two coarse lumps on a stem (r3 budget)
        tube(geo, 'pl_bark', [(x, y, z - 0.2), (x, y, z + 0.45 * h)], [0.03 * h, 0.015 * h], n=4)
        k = (0.74, 0.86, 0.6, 0.7)[form]
        blob(geo, leaf, (x, y, z + (0.57, 0.68, 0.6, 0.64)[form] * h), (k * r, k * r, (0.44, 0.32, 0.42, 0.36)[form] * h),
             rs, level=0, lump=0.6 * lump)
        a = a0 = rs.uniform(0, 6.28)
        rr = r * rs.uniform(0.5, 0.66)
        blob(geo, leaf, (x + 0.5 * r * math.cos(a), y + 0.5 * r * math.sin(a), z + h * rs.uniform(0.36, 0.56)),
             (rr, rr, 0.85 * rr), rs, level=0, lump=0.6 * lump)
        return
    a0 = rs.uniform(0, 6.28)
    if form == 0:
        tube(geo, 'pl_bark', [(x, y, z - 0.2), (x, y, z + 0.45 * h)], [0.025 * h, 0.012 * h], n=4)
        blob(geo, leaf, (x, y, z + 0.57 * h), (0.74 * r, 0.74 * r, 0.44 * h), rs, level=1, lump=lump)
        for i in range(3 if far < 2 else 1):
            a = a0 + i * 2.094 + rs.uniform(-0.3, 0.3)
            rr = r * rs.uniform(0.42, 0.60)
            zc = z + h * rs.uniform(0.30, 0.55)
            blob(geo, leaf, (x + 0.5 * r * math.cos(a), y + 0.5 * r * math.sin(a), zc),
                 (rr, rr, min(rr, zc - z - 0.6)), rs, level=lv, lump=lump)
    elif form == 1:
        tube(geo, 'pl_bark', [(x, y, z - 0.2), (x, y, z + 0.5 * h)], [0.035 * h, 0.02 * h], n=5)
        blob(geo, leaf, (x, y, z + 0.70 * h), (0.80 * r, 0.80 * r, 0.30 * h), rs, level=1, lump=lump)
        n = 5 if not far else (4 if far < 2 else 1)
        for i in range(n):
            a = a0 + i * 6.283 / n + rs.uniform(-0.3, 0.3)
            rr = r * rs.uniform(0.40, 0.55)
            zc = z + h * rs.uniform(0.48, 0.66)
            blob(geo, leaf, (x + 0.68 * r * math.cos(a), y + 0.68 * r * math.sin(a), zc), (rr, rr, 0.7 * rr), rs,
                 level=lv, lump=lump)
    elif form == 2:
        tube(geo, 'pl_bark', [(x, y, z - 0.2), (x, y, z + 0.35 * h)], [0.022 * h, 0.012 * h], n=4)
        blob(geo, leaf, (x, y, z + 0.60 * h), (0.58 * r, 0.58 * r, 0.42 * h), rs, level=1, lump=lump)
        for i in range(2 if far < 2 else 1):
            a = a0 + i * 3.14 + rs.uniform(-0.6, 0.6)
            rr = r * rs.uniform(0.36, 0.48)
            zc = z + h * rs.uniform(0.34, 0.5)
            blob(geo, leaf, (x + 0.42 * r * math.cos(a), y + 0.42 * r * math.sin(a), zc), (rr, rr, 1.3 * rr), rs,
                 level=lv, lump=lump)
    else:
        top = np.array([x + rs.normal(scale=0.04 * h), y + rs.normal(scale=0.04 * h), z + 0.8 * h])
        tube(geo, 'pl_bark', [(x, y, z - 0.2), (x, y, z + 0.42 * h), top], [0.03 * h, 0.022 * h, 0.008 * h], n=5)
        n = 6 if not far else (4 if far < 2 else 2)
        for i in range(n):
            a = a0 + i * 2.39996
            t = (i + 0.5) / n
            rr = r * rs.uniform(0.40, 0.58)
            k = r * (0.62 - 0.45 * abs(t - 0.4)) * rs.uniform(0.6, 1.0)
            blob(geo, leaf, (top[0] + k * math.cos(a), top[1] + k * math.sin(a), z + h * (0.50 + 0.42 * t) - 0.5 * rr),
                 (rr, rr, 0.75 * rr), rs, level=1 if i < (3 if not far else 1) else lv, lump=lump)


_SIGHT = {}
# r3b: the east belt (the tall evergreens beside the orchard / lawn in p26 / p27 / p19 / 133.7 s, which p28 and the
# 159.5 s orbit see standing over the lawn's and the orchard's east ends) keeps only the NE eyes' lines to the play area,
# the garden and the pool: SIGHT_SKIP = belt -> (eye indices, targets) left out of its cap
SIGHT_SKIP = {'east': ((0, 1), ('site.lawn_synthetic', 'site.orchard'))}


def _sight_pts(eid):
    if eid not in _SIGHT:
        T = []
        ring = np.asarray(plan.site_ring(eid), float)
        ring = np.vstack([ring, ring[:1]])
        for a, b in zip(ring[:-1], ring[1:]):
            n = max(1, int(np.linalg.norm(b[:2] - a[:2]) / 1.5))
            for k in range(n):
                q = a + (b - a) * k / n
                T.append((q[0], q[1], _gz(q[0], q[1])))
        _SIGHT[eid] = np.array(T)
    return _SIGHT[eid]


def sight_cap(x, y, r, skip=None):
    """Highest crown top at (x, y) (crown radius r) that stays under every SIGHT_EYES -> SIGHT_TARGETS line
    (skip: (eye indices, targets) whose lines are not kept)."""
    cap = 1e9
    p = np.array([x, y])
    for ie, e in enumerate(SIGHT_EYES):
        e = np.asarray(e, float)
        tg = [t for t in SIGHT_TARGETS if not (skip and ie in skip[0] and t in skip[1])]
        if not tg:
            continue
        S = np.vstack([_sight_pts(t) for t in tg])
        d = S[:, :2] - e[:2]
        L2 = (d ** 2).sum(1)
        t = np.clip(((p - e[:2]) * d).sum(1) / L2, 0.0, 1.0)
        lat = np.linalg.norm(e[:2] + t[:, None] * d - p, axis=1)
        zl = e[2] + t * (S[:, 2] - e[2])
        m = (lat < r + 0.4) & (t > 0.02) & (t < 0.999)
        if m.any():
            cap = min(cap, float(zl[m].min()) - 0.3)
    return cap


# ---- survey access --------------------------------------------------------------------------------------------------
def _crown(eid, h, zc=None):
    """World (x, y) of a tree / shrub and its crown radius: the aerial's crown centre taken at the crown's height."""
    e = plan.site('site.' + eid)
    a = e['attrs']
    uv = np.asarray(a.get('crown_center') or np.mean(a['crown_poly'], 0), float)
    rp = a.get('crown_radius_px') or a.get('radius_px')
    c = np.asarray(plan.aerial_xy(uv, 0.0), float)
    for _ in range(2):
        z = _gz(c[0], c[1]) + (0.65 * h if zc is None else zc)
        c = np.asarray(plan.aerial_xy(uv, z), float)
    e2 = np.asarray(plan.aerial_xy(uv + (rp, 0), z), float)
    return c, float(np.linalg.norm(e2 - c))


def _seed(name):
    return np.random.RandomState(sum(ord(ch) * (i + 7) for i, ch in enumerate(name)) % 100000)


# Forms.  r = the crown's radius in leaf (m, the envelope: nothing reaches beyond it), foot = the trunk's foot where a
# photo shows it (foot_px: aerial pixel of the foot, taken at the ground's height); the crown's centre line runs from
# the foot to the aerial's crown centre.
#   tree_patio_a / _b  crape myrtles (kind 'vase').  p21: ONE pale trunk forking at 2.3 m (a, 169 px at 18.6 m) / 1.3 m
#                      (b) into steep limbs, a broad flat-topped vase of bare limbs with small leaf tufts at their ends;
#                      tops 7.2 / 7.0 m (the tallest twigs 512 px over a's foot); feet = the trunks' bases in the winter
#                      aerial (1132, 788) / (1224, 868), which p21's foot rays confirm (0.3 m).  r3b: the crown centred
#                      on the trunk (a: north reach 3.1 m, as the checker measured; r3's 'off' south shift dropped), 3-4
#                      primary limbs r 0.065-0.08 each forking twice (vase_tree)
#   tree_patio_nw      p21: foot ray (1745, 1070) -> (-8.85, 4.57); p23 (bare, 6.8 m away): the trunk forks at ~2.1 m
#                      into steep limbs, the vase 3.2-3.8 m wide; top 5.6-5.8 m; r3b: its crown centred on the trunk
#   jmaple_planter     p20: three green-grey stems from one foot, on p20's ray (2300, 1164) inside the planter's west
#                      bulge = (8.25, -6.35); long ascending limbs with layered sprays, sky between them; left edge
#                      2.5 m from the trunk at 9.4 m; top 6.2 m over the planter (p20: 19.9 deg up); p21's left edge
#   jmaple_stairs      p21's right edge (trunk outside the frame, 5.4 m from the camera): a closed layered dome whose
#                      left edge stands at az 24.8 deg at 3.2 m (r 2.5), 33.5 deg at 4.4 m (r 1.8), 39.5 deg at 5.4 m
#                      (r 1.2); foliage down to ~2.2 m; p22: lime green, x 680-905 of 1100, top 5.3 m.  r3b: its foot on
#                      the stair bed (9.15, 1.5), z ~0.43 (the checker's rays), the crown leaning SW to (8.6, 1.1)
#   jmaple_upper       the upright yellow-green tree left of the fireplace in p22 (a coral-bark maple: pink-red bare
#                      twigs in the winter aerial, r2 had it red-leaved and 3 m): foot at the low end of the bare crown,
#                      aerial px (1424, 243), in the upper terrace bed; 3.2 m wide in p22, bare to ~2 m
#   tree_planter_lawn  p20's left foreground: palmate leaves = a large green Japanese maple in the lawn's planter;
#                      p18 (21.7 m away): a broad low dome 6.8 m wide, top 6.0-6.2 m, foliage down to ~1.7 m; r3b: foot =
#                      the bare limbs' hub in the aerial (1740, 1165) at z 1.5-2.5 = (10.5, -16.6), inside the planter
#                      (r3 had it 2 m off, on the lawn), the crown about it
#   tree_porch         the dogwood left of the entry steps (hero / p01, r3b): 1.9-2.2 m wide, layered near-horizontal
#                      branches (flat pads), foot (-22.2, -18.5)
FORMS = {
    'tree_patio_a': dict(kind='vase', r=3.1, foot_px=(1132, 788), fork=2.3, tr=0.15, limbs=4, low=(30.0, 2.7, 3.05)),
    'tree_patio_b': dict(kind='vase', r=2.6, foot_px=(1224, 868), fork=1.35, tr=0.15, limbs=4),
    'tree_patio_nw': dict(kind='vase', r=1.8, foot=(-8.85, 4.57), fork=2.1, tr=0.10, limbs=3, tuft=(0.2, 0.34)),
    'jmaple_planter': dict(r=2.4, foot=(8.25, -6.35), clear=1.1, fork=1.0, tw=0.55, n=26, cl=0.24, flat=0.65, tr=0.075,
                           off=(0.1, 0.3), shell=0.6, lump=0.3, stems=3, splay=(0.08, 0.16), fine=4, pad=0.34, rise=0.35,
                           leaf='pl_leaf_maple', leaf2='pl_leaf_light', card=(C_MAPLE, MAPLE_CELL, 3), tiers=3),
    # (round 5, planting judge: the crown ~1 m further toward the pool's NE corner -- leaning over the stair bed)
    'jmaple_stairs': dict(r=2.65, foot=(9.15, 1.5), crown=(8.05, 0.3), clear=1.5, fork=0.8, tw=0.3, n=40, cl=0.36, flat=0.8, tr=0.10, shell=0.72,
                          leaf='pl_leaf_light', leaf2='pl_leaf_maple', lump=0.26, fine=5, pad=0.42, rise=0.2,
                          card=(C_MAPLE, MAPLE_CELL, 3), tiers=3),
    'jmaple_arbor_se': dict(k=1.05, clear=1.6, fork=0.7, tw=0.25, n=30, cl=0.31, flat=0.8, tr=0.09, shell=0.72,
                            leaf='pl_leaf_maple', lump=0.2, fine=4, pad=0.34, rise=0.2, card=(C_MAPLE, MAPLE_CELL, 3)),
    # round 5 (planting judge: p23 / p24 show a bare multi-stem CRAPE MYRTLE here, not a maple): a small crape myrtle in
    # leaf -- the pale mottled bark, the patio trees' leaf-cluster cards
    'jmaple_upper': dict(kind='vase', r=1.9, foot_px=(1424, 243), fork=1.1, tr=0.08, limbs=3, tuft=(0.2, 0.32)),
    'tree_planter_lawn': dict(r=3.4, foot=(10.5, -16.6), clear=1.7, fork=1.4, tw=0.3, n=38, cl=0.30, flat=0.75, shell=0.75,
                              leaf='pl_leaf_light', leaf2='pl_leaf_maple', fine=4, pad=0.42, rise=0.3, skin=60,
                              card=(C_MAPLE, MAPLE_CELL, 3), tiers=4),
    'tree_porch': dict(r=1.2, foot=(-22.2, -18.5), clear=1.15, fork=0.85, tw=0.6, n=13, cl=0.34, flat=0.5, shell=0.75,
                       level=0, tr=0.04, fine=3, pad=0.3, rise=0.12, leaf='pl_blossom', leaf2='pl_leaf_light',
                       lump=0.25, card=(C_SHRUB, {'pl_blossom': 4, 'pl_leaf_light': 6}, None)),
    # (round 5, planting judge at v025000: a dark pom-pom, RGB 42 53 20 against 94 92 70): an open crown of yellow-green
    # spring cards (the lime cell), no core
    'tree_lawn1': dict(k=1.1, clear=1.9, fork=1.5, tw=0.45, n=11, cl=0.36, flat=0.8, shell=0.7, leaf='pl_leaf_light',
                       card=(C_SHRUB, {'pl_leaf': 6, 'pl_leaf_light': 6}, None, 0.6, 0.0, 1.25)),
    'tree_court_recess': dict(k=1.1, clear=1.8, fork=1.4, tw=0.45, n=7, cl=0.42, flat=0.8, shell=0.6,
                              card=(C_SHRUB, {'pl_leaf': 0, 'pl_leaf_light': 6}, None, 0.7)),
    'tree_play_ne': dict(k=1.1, clear=1.9, fork=1.5, tw=0.45, n=8, cl=0.42, flat=0.8, shell=0.6, leaf='pl_leaf_light'),
    'tree_north_yg': dict(k=1.1, clear=2.0, fork=1.6, tw=0.45, n=8, cl=0.42, flat=0.8, shell=0.6, leaf='pl_leaf_light'),
}


def _foot_px(uv):
    """World (x, y) of an aerial pixel on the ground (the ray met with the terrain)."""
    q = np.asarray(plan.aerial_xy(uv, 0.0), float)
    for _ in range(3):
        q = np.asarray(plan.aerial_xy(uv, _gz(q[0], q[1])), float)
    return q


def site_trees():
    geo = Geo()
    for name, (kind, h, _) in TREES.items():
        rs = _seed(name)
        c, r = _crown(name, h, zc=3.0 if kind == 'big' else None)
        c = c + SHIFT.get(name, (0.0, 0.0))
        if name in FORMS:
            f = dict(FORMS[name])
            foot = c
            if 'foot_px' in f:
                foot = _foot_px(f.pop('foot_px'))
                if 'r' in f and f.get('kind') != 'vase':
                    c = foot                                 # a crown the aerial shows bare / leaning: about its foot
            elif 'foot' in f:
                foot = c = np.asarray(f.pop('foot'), float)
            if 'crown' in f:                                 # a crown leaning off its foot (jmaple_stairs)
                c = np.asarray(f.pop('crown'), float)
            rr = f.pop('r', None) or r * f.pop('k', 1.0)
            f.pop('k', None)
            if f.pop('kind', None) == 'vase':
                vase_tree(geo, foot, h, rr, rs, **f)
                continue
            off = np.asarray(f.pop('off', (0.0, 0.0)), float) + (c - foot)
            open_tree(geo, foot, h, rr, rs, off=off, **f)
        elif kind == 'big':
            big_tree(geo, c, h, r * LEAFY, rs, card=(1.1, 1.3))
        elif kind == 'fruit':
            # p18 (in leaf, 16 m away): low forks, spreading limbs, a crown as wide as the bare one of the aerial
            # (fruit_1: 4 m), loose leaf clumps -- not the tight balls r2 read off the orbit frames
            # r4c (checker at 140.5 s / p18: 'stacked dumplings'): ONE wide, flattened, irregular crown with three
            # side lobes at its own height on a short trunk and three spreading limbs
            fruit_tree(geo, c, h, 0.95 * r, rs)
        elif kind == 'blossom':
            # hero / p01: a thin stem, a few bare ascending twigs with small tufts of white blossom, sky between them
            open_tree(geo, c, h, 0.9 * r, rs, leaf='pl_blossom', clear=0.42 * h, fork=0.38 * h, tw=0.5, n=9, cl=0.30,
                      flat=0.7, shell=0.5, level=0, tr=0.035, fine=2, pad=0.5, rise=0.5)
        else:
            round_tree(geo, c, h, r * LEAFY, rs, level=2 if r > 2.5 else 1)
    nb = 0
    for b in BIRCHES:
        b = dict(b)
        nb += birch(geo, b.pop('foot'), b.pop('h'), b.pop('r'), _seed(b.pop('name')), **b)
    planter_tree(geo, PLANTER_TREE, _seed('planter_tree'))
    return Part('plant_trees', geo, group='trees', extras=dict(birch_sprays=nb))


# ---- shrubs, hedges, bed plants -----------------------------------------------------------------------------------
SHRUBS = {   # height / radius; material
    'shrub_north_a': (1.5, 'pl_leaf_dark'), 'shrub_north_b': (1.5, 'pl_leaf_light'), 'shrub_north_c': (1.5, 'pl_leaf'),
    'shrub_north_big': (1.6, 'pl_leaf_light'), 'shrub_orchard_w': (1.6, 'pl_leaf_light'),
    'shrub_orchard_e': (1.5, 'pl_leaf_light'), 'shrub_play_east': (1.6, 'pl_leaf'),
    'shrub_walk_1': (1.5, 'pl_leaf_dark'), 'shrub_walk_2': (1.5, 'pl_leaf_dark'),
    'shrub_front_south': (1.5, 'pl_leaf_yellow'),
}


ENTRY_SHRUBS = [(-20.6, -19.4), (-19.0, -21.3)]
# Bed plants (r3: the judge found the front beds a dense shrub mass; the aerial shows mulch with small plants).
# Where the winter aerial has the bed in the sun, every plant is where the aerial shows it: BED_PLANTS = aerial pixels
# (x, y, radius) of the green dots on the mulch (found by colour inside the surveyed bed outlines, checked on overlays;
# the radius is the dot's core, the plant is drawn (r + 2.5 px) x 1.25: a perennial in spring).  BED_SHRUBS = the larger
# single shrubs: the two clipped balls left of the SE walk and the red-leaved shrubs of the upper terrace (p23).
# STANDARDS (r3b) = the ten bare-stemmed shrubs along the curved SE walk: tree roses (p27 / p01 in spring: a ~0.95 m
# clear stem, a loose head 1.0-1.3 m wide round ~1.45 m, top 1.9-2.2 m, blooms on it); WALK_TUFTS = the low strappy
# tufts lining both edges of that walk (p27: ~0.3 m high, every ~0.45 m).
# Beds the aerial has in the shade (the front beds under the house's shadow, the rear terraces) are scattered at the
# density the ground photographs show: BED_SCATTER = bed -> (grid step m, share kept, (r min, r max)); None = bare.
BED_PLANTS = {
    'bed_front_south': [(1238, 1484, 5), (1253, 1465, 4), (1259, 1482, 4), (1273, 1463, 4), (1283, 1479, 5),
        (1311, 1475, 5), (1312, 1456, 4), (1375, 1448, 4), (1383, 1444, 3), (1384, 1420, 5),
        (1399, 1406, 5), (1404, 1430, 7), (1414, 1387, 7), (1433, 1355, 7), (1435, 1393, 6),
        (1441, 1376, 5), (1443, 1335, 6), (1451, 1352, 8), (1459, 1339, 4)],
    'bed_se_wing': [(1186, 1379, 3), (1188, 1371, 4), (1216, 1325, 3), (1221, 1404, 5), (1241, 1322, 3),
        (1253, 1412, 4), (1273, 1408, 3), (1295, 1404, 5), (1333, 1313, 3), (1362, 1322, 3),
        (1377, 1352, 6), (1378, 1285, 5), (1379, 1297, 4), (1384, 1312, 6), (1387, 1330, 6),
        (1393, 1317, 3)],
    'bed_lawn1_corner': [(425, 1002, 3), (431, 1016, 9), (438, 983, 4), (444, 1003, 5), (465, 1011, 7), (466, 981, 6)],
    'bed_drive_corner': [(242, 1321, 5), (247, 1298, 4), (259, 1283, 6), (259, 1312, 4), (282, 1282, 6)],
    'bed_patio_nw': [(1013, 472, 3), (1015, 478, 3), (1016, 439, 3), (1019, 465, 3), (1024, 475, 3), (1042, 479, 3)],
    'bed_patio_tree': [(1122, 943, 3), (1142, 926, 3), (1144, 909, 3), (1147, 946, 5), (1179, 870, 3), (1214, 837, 3),
        (1279, 938, 4)],
}
BED_SHRUBS = [   # aerial px x, y, radius px; height m; material
    (1413, 1196, 24, 1.1, 'pl_leaf'), (1415, 1258, 26, 1.2, 'pl_leaf'),
    (1335, 157, 13, 0.9, 'pl_leaf_red'), (1405, 192, 12, 0.85, 'pl_leaf_red'), (1550, 327, 13, 0.9, 'pl_leaf_red'),
]
STANDARDS = [(1187, 1501), (1247, 1493), (1290, 1487), (1344, 1478), (1410, 1558), (1427, 1413), (1341, 1367),
             (1313, 1390), (1273, 1401), (1236, 1407)]                 # aerial px of the tree roses' stems
WALK_TUFTS = ('site.walk_rear_curved', 0.28, 0.45, 0.30)               # walk, offset from its edge, spacing, height
# the west porch bed (p01, r3b): a broad leafy shrub ~1.9 m wide, 1.2 m high left of the entry steps, under the porch's
# eave next to the dogwood, and lavender / perennials 0.5-0.7 m high along the porch's foot (the mulch strip between
# bed_porch's surveyed outline and the porch skirt); PORCH_FOOT = that strip's box (x0, y0, x1, y1), grid step
PORCH_SHRUB = ((-23.9, -16.9), 0.95, 1.2)
PORCH_FOOT = ([(-25.0, -17.4, -24.1, -15.6), (-24.1, -17.4, -20.9, -16.75)], 0.62)   # (zone ground's bluestone band
#                                                                       along the porch east of x -24.1 is left clear)
KEEP_OFF_BOXES = [(-12.4, 1.7, -10.4, 5.3)]     # zone yard's patio furniture over bed_patio_nw's west end
PAVED = ('walk', 'stepping_stones', 'step', 'steps', 'path', 'slab', 'patio')    # site types no plant stands on
BED_SCATTER = {
    'bed_porch': (0.8, 0.92, (0.30, 0.44), (0.5, 0.7)),   # r3b: p01's lavender stands 0.5-0.7 m (4th: height range)
    'bed_birch': (0.8, 0.92, (0.30, 0.44), (0.5, 0.7)),
    'bed_landing': (0.95, 0.85, (0.24, 0.40)),            # hero / p01: lavender and perennials, mulch between them
    'bed_front_south': (1.5, 0.55, (0.20, 0.34)),         # only its shaded west part (x < FRONT_SOUTH_SHADE)
    'bed_south_strip': (1.7, 0.5, (0.2, 0.34)), 'bed_se_wing': None, 'bed_lawn1_corner': None,
    'bed_drive_corner': None, 'bed_lawn_south': None, 'bed_nw_tree': (2.2, 0.4, (0.22, 0.36)),
    'bed_west': (1.7, 0.5, (0.24, 0.42)), 'bed_garage': (1.2, 0.6, (0.22, 0.36)),
    'bed_court_recess': (1.1, 0.7, (0.22, 0.38)), 'bed_maple_round': (1.2, 0.6, (0.22, 0.36)),
    'bed_north_side': (1.7, 0.5, (0.24, 0.42)),
    'bed_upper_terrace': (0.95, 0.9, (0.2, 0.32)),        # the aerial: rows of grassy tufts at ~0.9 m
    'bed_lounge': (1.0, 0.85, (0.2, 0.34)), 'bed_lawn_terrace': (1.0, 0.9, (0.2, 0.32)),      # p23: lavender / grasses
    'bed_patio_nw': (1.1, 0.6, (0.24, 0.42)), 'bed_rear_courtyard': (0.95, 0.8, (0.24, 0.42)),
    'bed_patio_tree': (0.95, 0.8, (0.24, 0.42)),          # p21: lavender, low dark shrubs under the crape myrtles
    'bed_maple_stairs': (1.0, 0.8, (0.24, 0.42)),
}
# round 5 (planting judge, hero: the front beds dark broadleaf green, L p50 48 / 92 against 73 / 125): the beds before the
# porch are grey-green perennials, lavender and salvia in flower -- (materials -> shrub cells 2 lavender, 7 in flower,
# 0 fine grey / yellow-green, 6 lime), weights
FRONT_BEDS = ('bed_landing', 'bed_porch', 'bed_birch')
FRONT_MIX = (('pl_leaf_light', 'pl_blossom', 'pl_leaf', 'pl_leaf_maple'), (0.36, 0.36, 0.2, 0.08))
FRONT_SOUTH_SHADE = -6.3        # world x of the house's shadow edge across bed_front_south in the aerial (px 1167)


def _tuft_cards(cards, cell, base, r, hh, rs2, n=6, tilt=(0.15, 0.5), tag=None):
    """An upright tuft (lavender, strappy perennials, grasses): n cards from one root, splayed outward."""
    base = np.asarray(base, float)
    nfn = _ell_normals(base + (0, 0, 0.2 * hh), (r, r, hh), up=0.35)
    b0 = rs2.uniform(0, 6.28)
    for i in range(n):
        b = b0 + i * 6.283 / n + rs2.uniform(-0.35, 0.35)
        tl = rs2.uniform(*tilt)
        ax = np.array([math.sin(tl) * math.cos(b), math.sin(tl) * math.sin(b), math.cos(tl)])
        root = base + (rs2.uniform(-0.2, 0.2) * r, rs2.uniform(-0.2, 0.2) * r, -0.03)
        L = hh * rs2.uniform(0.95, 1.15) / max(0.6, math.cos(tl))
        W = 2.0 * r * rs2.uniform(0.75, 0.95)
        cards.card(C_SHRUB, root, ax, (-math.sin(b), math.cos(b), 0.0), L, W, cell, rs2.randint(8),
                   int(np.clip(4 + 3 * (i % 2) + rs2.randint(-1, 2), 0, 7)), nfn, rows=1, flip=rs2.rand() < 0.5, tag=tag)


def _mound_cards(cards, mat, base, r, hh, rs2, tag=None):
    """A bed plant as cards: lavender (pl_leaf_light) an upright tuft, the others a ragged dome of cards with the mulch
    showing between them (no core: verdict, the black core dots)."""
    cell = SHRUB_CELL.get(mat, 0)
    base = np.asarray(base, float)
    if cell == 2:
        _tuft_cards(cards, 2, base, r, hh, rs2, n=6, tag=tag)
        return True
    c = base + (0, 0, 0.25 * hh)
    radii = np.array([r, r, 0.75 * hh])
    nfn = _ell_normals(c - (0, 0, 0.2 * hh), radii, up=0.25)
    cells = {0: [0, 0, 6], 1: [1, 1, 0], 5: [5, 5, 0], 7: [7, 7, 0], 6: [6, 6, 0]}.get(cell, [cell])
    _shell(cards, C_SHRUB, cells, rs2, c, radii * 0.95, 9, max(0.25, 1.1 * r), nfn, tilt=(0.3, 0.8), top=0.25,
           zmin=base[2] - 0.02, shade=(3, 7), tag=tag)
    return True


def _ball(geo, mat, x, y, r, h, rs, level=1, lump=0.12):
    z = _gz(x, y)
    blob(geo, mat, (x, y, z + 0.45 * h), (r, r, 0.56 * h), rs, level=level, lump=lump, zmin=z - 0.05)


def standard(geo, q, rs, cards=None, rs2=None):
    """A tree rose: a thin clear stem 0.9-1.0 m, a loose leafy head 1.0-1.3 m wide round ~1.45 m, a few blooms."""
    x, y = q
    z = _gz(x, y)
    hs = rs.uniform(0.9, 1.0)
    rh, rz = rs.uniform(0.50, 0.63), rs.uniform(0.46, 0.54)
    zc = z + hs + rz * rs.uniform(0.95, 1.1)
    c = np.array([x + rs.uniform(-0.04, 0.04), y + rs.uniform(-0.04, 0.04), zc])
    tube(geo, 'pl_bark', [(x, y, z - 0.05), (x, y, z + 0.5 * hs), c - (0, 0, 0.2)], [0.022, 0.019, 0.015], n=5)
    if cards is not None:                               # round 4: a leafy core under a shell of cards, card lobes
        crown = (c, np.array([rh, rh, rz]) * 1.05)      # (round 5: denser, rounder -- density x 1.45, core 0.85)
        _lump_cards(geo, cards, 'pl_leaf', C_SHRUB, [0, 0, 6], c, (0.82 * rh, 0.82 * rh, 0.8 * rz), rs, rs2, 0.34,
                    density=1.6, core=0.85, level=1, lump=0.18, crown=crown, top=0.9)
    else:
        blob(geo, 'pl_leaf', c, (0.82 * rh, 0.82 * rh, 0.8 * rz), rs, level=1, lump=0.26)
    a0 = rs.uniform(0, 6.28)
    for i in range(4):                                  # loose lobes: the head is ragged, not a clipped ball
        a = a0 + i * 1.571 + rs.uniform(-0.4, 0.4)
        rr = rs.uniform(0.24, 0.31)
        k = rh - rr * 0.9
        cl = (c[0] + k * math.cos(a), c[1] + k * math.sin(a), c[2] + rs.uniform(-0.18, 0.22))
        if cards is not None:
            _lump_cards(geo, cards, None, C_SHRUB, [0, 6] if i % 2 else [0, 0], cl, (rr, rr, rr * 0.9), rs, rs2, 0.3,
                        density=1.5, core=0, crown=crown, top=0.8)
        else:
            blob(geo, ('pl_leaf', 'pl_leaf_light')[i % 2], cl, (rr, rr, rr * 0.9), rs, level=0, lump=0.3)
    for i in range(7):                                  # (r3b's bloom draws: the stream stays as it was)
        rs.uniform(0, 6.28), rs.uniform(-0.2, 0.9), rs.uniform(0.06, 0.085)
        _eat_blob(rs)
    # round 5 (planting judge, p27: 18 blooms of median 106 px against the photo's 52 of 19 px): 12-20 small FLATTENED
    # blooms (r 3.5-5 cm) a head, in the head's own colour with a few of a second (ROSE_COLOURS), on its sunny upper side
    rb2 = _rs2('rose5', x, y)
    cols = ROSE_COLOURS[rb2.randint(len(ROSE_COLOURS))]
    for i in range(rb2.randint(12, 21)):
        a = rb2.uniform(0, 6.28)
        e = rb2.uniform(-0.25, 1.0)
        d = np.array([math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e)])
        p = c + d * (rh * 0.92, rh * 0.92, rz * 0.97)
        rb = rb2.uniform(0.035, 0.05)
        Rm = _frame(_unit(np.cross(d, (0.0, 0.0, 1.0)) + 1e-6))
        Rm = np.stack([Rm[:, 0], np.cross(d, Rm[:, 0]), d], 1)          # flat across the head's surface
        blob(geo, cols[0] if rb2.rand() < 0.78 else cols[1], p, (rb, rb, rb * 0.55), rb2, level=0, lump=0.22, R=Rm)
    return c


ROSE_COLOURS = [('pl_rose', 'pl_rose_cream'), ('pl_rose_cerise', 'pl_rose'), ('pl_rose_yellow', 'pl_rose_cream'),
                ('pl_rose_cream', 'pl_rose_yellow'), ('pl_rose', 'pl_rose_cerise')]


def _poly(eid, z=0.8):
    from shapely.geometry import Polygon
    p = Polygon(np.asarray(plan.aerial_ring(plan.site(eid)['poly'], z), float))
    return p if p.is_valid else p.buffer(0)


def _scatter(pg, step, rs, jitter=0.35):
    """Jittered grid points inside a shapely polygon."""
    from shapely.geometry import Point
    from shapely.prepared import prep
    if pg.is_empty:
        return np.zeros((0, 2))
    pp = prep(pg)
    x0, y0, x1, y1 = pg.bounds
    out = []
    for i, x in enumerate(np.arange(x0 + step * 0.5, x1, step)):
        for y in np.arange(y0 + step * (0.5 if i % 2 else 0.25), y1, step * 0.92):
            q = (x + rs.uniform(-jitter, jitter) * step, y + rs.uniform(-jitter, jitter) * step)
            if pp.contains(Point(q)):
                out.append(q)
    return np.array(out).reshape(-1, 2)


def shrubs():
    from shapely.geometry import Point
    from shapely.ops import unary_union
    geo = Geo()
    # round 4 (blobs lane): the hedges in their own body material with fringe cards (_hedge_fringe); hcards / hbury
    hcards, hbury = (_Cards(), []) if CARDS else (None, None)
    hmat = 'pl_leaf_hedge' if CARDS else 'pl_leaf_dark'
    for name, (k, mat) in SHRUBS.items():
        rs = _seed(name)
        c, r = _crown(name, 1.5, zc=1.0)
        if 'orchard' in name or 'play' in name:
            r *= 0.85                                    # tight clipped balls in the in-leaf frames
        c = off_walls(c, 0.5 * r)                        # r3b: its stem off any wall body, on its own bed's level
        if CARDS and mat in HEDGE_BODY:
            # r4c (checker at 140.5 s: the orchard / play balls pale mint lumps with black holes): the clipped shrubs
            # as the hedges -- a body in the hedges' leaf material under a fringe of leaf cards (a ragged leafy outline)
            bm, cells = HEDGE_BODY[mat]
            _ball(geo, bm, c[0], c[1], r, k * r, rs, level=1, lump=0.14)      # (the fringe draws the outline)
            z = _gz(c[0], c[1])
            q = (c[0], c[1], z + 0.45 * k * r)
            tag = 'shr_%s_%d' % (name, len(hbury))
            rad = (r, r, 0.56 * k * r)
            _hedge_fringe(hcards, cells, q, rad, _rs2(name, c[0], c[1]), tag=tag, size=0.5, density=0.75,
                          top=-0.1, zmin=z + 0.1)
            hbury.append((np.asarray(q, float), np.asarray(rad, float), tag, None))
        else:
            _ball(geo, mat, c[0], c[1], r, k * r, rs, level=2)

    def fringe(c, radii, cells, key, **kw):
        if hcards is not None:
            tag = 'shr_%s_%d' % (key, len(hbury))
            _hedge_fringe(hcards, cells, c, radii, _rs2(key, c[0], c[1]), tag=tag, **kw)
            hbury.append((np.asarray(c, float), np.asarray(radii, float), tag, kw.get('R')))
    # the row of ~6 clipped balls along the synthetic lawn's west edge (r4: p18 shows ONE clipped hedge, the balls run
    # into each other -- 0.62 x the spacing, was 0.52: they only touched)
    rs = _seed('hedge_lawn_west')
    pg = _poly('site.hedge_lawn_west', 0.9)
    x0, y0, x1, y1 = pg.bounds
    if CARDS:      # r4b (checker at p18: separate domes; the photo: one clipped hedge, a near-level top): one swept body
        hh, hw = 1.3, 0.78
        xm = (x0 + x1) / 2
        p0, d, L = clipped_hedge(geo, hmat, (xm, y0 + 0.2), (xm, y1 - 0.2), hw, hh, _rs2('hedge_lawn_west_body'))
        R = np.stack([np.append(d, 0.0), np.array([-d[1], d[0], 0.0]), np.array([0.0, 0.0, 1.0])], 1)
        npc = 6
        for i in range(npc):
            q = p0 + d * L * (i + 0.5) / npc
            z = _gz(q[0], q[1])
            fringe((q[0], q[1], z + 0.45 * hh), (L / npc * 0.62, hw, 0.56 * hh), (2, 3), 'hedge_lawn_west',
                   size=0.5, density=0.8, top=-0.15, zmin=z + 0.1, R=R)
    else:
        n = 6
        for i in range(n):
            y = y0 + (i + 0.5) * (y1 - y0) / n
            r = min(1.1, (y1 - y0) / n * 0.52)
            x = (x0 + x1) / 2 + rs.uniform(-0.1, 0.1)
            _ball(geo, hmat, x, y, r, 1.35, rs, level=1, lump=0.08)
    # the hedge mass along the gravel path: overlapping mounds over its outline
    rs = _seed('hedge_path')
    pg = _poly('site.hedge_path', 1.0)
    # (r4b, checker at frame 130.0 s: 0.85 m balls 1.1-1.45 m high filled the frame's lower third, where the video shows
    # ~1 m clipped balls and low planting: 0.52 m balls 0.75-0.95 m high inside the outline)
    # (r4c: level 1 -- the 20-face lumps read as faceted rocks in the frame's foreground -- at 0.95 m spacing)
    # round 5 (planting judge, v140500: 'a pearl necklace of balls', body L p50 69 against 47): ONE continuous mass of
    # overlapping lumps 0.4-1.2 m across, 0.4-1.0 m high, ragged hulls, a fringe of the dark hedge cells
    rp = _rs2('hedge_path5')
    for q in _scatter(pg.buffer(-0.42), 0.68, rs, jitter=0.4):
        hh = rp.uniform(0.4, 1.0)
        rr = rp.uniform(0.3, 0.6)
        z = _gz(q[0], q[1])
        a = rp.uniform(0, 6.28)
        R = np.stack([np.array([math.cos(a), math.sin(a), 0.0]), np.array([-math.sin(a), math.cos(a), 0.0]),
                      np.array([0.0, 0.0, 1.0])], 1)
        rad = (rr * rp.uniform(1.0, 1.5), rr, 0.56 * hh)
        if blob(geo, hmat, (q[0], q[1], z + 0.45 * hh), rad, rp, level=1, lump=0.15, zmin=z - 0.05, R=R, jag=0.18,
                notch=0.12):
            fringe((q[0], q[1], z + 0.45 * hh), rad, (2, 3), 'hedge_path', size=0.4, density=0.45, top=0.0, zmin=z,
                   R=R, shade=(1, 5))
    # the west boundary screen: tall shrubs / small trees beside the driveway
    rs = _seed('hedge_west')
    ring = np.asarray(plan.aerial_ring(plan.site('site.hedge_west_boundary')['poly'], 2.0), float)
    xm = ring[:, 0].mean()
    y = ring[:, 1].min() + 1.0
    while y < ring[:, 1].max():
        h = rs.uniform(3.0, 5.0)
        r = rs.uniform(1.3, 1.9)
        x = xm - 0.6 + rs.uniform(-0.4, 0.4)
        z = _gz(x, y)
        m = 'pl_leaf_dark' if rs.rand() < 0.6 else 'pl_leaf'
        body, cells = HEDGE_BODY[m] if CARDS else (m, None)
        if blob(geo, body, (x, y, z + 0.5 * h), (r, r, 0.55 * h), rs, level=1, lump=0.2, zmin=z):
            fringe((x, y, z + 0.5 * h), (r, r, 0.55 * h), cells, 'hedge_west', zmin=z)
        y += r * 1.5
    if hcards is not None:
        hcards.flush(geo, clear=0.06, bury=hbury)
    # bed plants: low mounds (lavender / perennials) where the aerial shows them, scattered where it cannot (see
    # BED_PLANTS / BED_SCATTER); clear of the trees' feet and the surveyed shrubs
    from shapely.geometry import Polygon
    keep_off = []
    for name in list(TREES) + list(SHRUBS):
        c, r = _crown(name, 2.0, zc=1.0)
        keep_off.append(Point(c).buffer(0.45 if name in TREES else r + 0.2))
    keep_off += [Point(b['foot']).buffer(0.4) for b in BIRCHES] + [Point(PLANTER_TREE).buffer(0.5)]
    big = []
    for u, v, rp, hh, mat in BED_SHRUBS:
        r = (rp + 1.5) * 0.0302 * 1.12
        q = off_walls(_foot_px((u, v)), 1.25 * r)       # r3b: the red shrubs had stood inside the terrace wall
        k = min(1.0, (wall_room(q) - 0.06) / (1.25 * r))  # where the terrace strip is narrower than it (the fireplace
        r, hh = r * max(0.3, k), hh * (1.0 + 0.5 * (1.0 - k))  # end, 0.3-0.5 m in the model): a slim, taller shrub
        big.append((q, r, hh, mat))
        keep_off.append(Point(q).buffer(r + 0.15))
    stds = [off_walls(_foot_px(uv), 0.3) for uv in STANDARDS]
    keep_off += [Point(q).buffer(0.32) for q in stds]
    keep_off.append(Point(PORCH_SHRUB[0]).buffer(PORCH_SHRUB[1] + 0.1))
    from shapely.geometry import box
    keep_off += [box(*b) for b in KEEP_OFF_BOXES]
    paved = []
    for e in plan.SITE.values():
        if e['type'] in PAVED and 'poly' in e:
            try:
                paved.append(Polygon(np.asarray(plan.site_ring(e['id']), float)[:, :2]).buffer(0))
            except Exception:
                pass
        elif e['type'] in PAVED and 'polyline' in e:       # the side-yard stepping stones (zone ground's slabs)
            try:
                from shapely.geometry import LineString
                from model.zones import ground
                paved.append(LineString(np.asarray(ground._px(e['polyline']), float)[:, :2]).buffer(0.45))
            except Exception:
                pass
    paved = unary_union(paved) if paved else Polygon()
    keep_off = unary_union(keep_off + [_poly('site.hedge_path'), _poly('site.hedge_lawn_west')])
    mats = ['pl_leaf_light', 'pl_leaf', 'pl_leaf_light', 'pl_leaf_dark', 'pl_leaf_maple', 'pl_blossom']    # lavender, perennials
    nb = 0

    cards = _Cards() if CARDS else None                  # round 4: the bed plants / shrubs near the house as cards
    rs2 = _rs2('bed_cards')

    def mound(q, r, rs, hh=None, front=False):
        hh = (rs.uniform(0.95, 1.5) * r if rs.rand() < 0.85 else rs.uniform(1.6, 2.2) * r) if hh is None else hh
        q = off_walls(q, 1.15 * r)                      # r3b: never inside a wall body; on its bed's level
        r = min(r, max(0.12, (wall_room(q) - 0.06) / 1.15))
        z = _gz(q[0], q[1])
        m = mats[rs.randint(len(mats)) if rs.rand() < 0.9 else 5]
        if cards is not None:
            _eat_blob(rs)
            if front:                                   # round 5: the front beds' grey-green perennials in flower
                m = FRONT_MIX[0][int(np.searchsorted(np.cumsum(FRONT_MIX[1]), rs2.rand() * sum(FRONT_MIX[1])))]
            elif m == 'pl_blossom' and rs2.rand() > 0.4:  # (r4 checker: a quarter of the mounds pink) ~10 % in flower
                m = 'pl_leaf'
            return _mound_cards(cards, m, (q[0], q[1], z), r, hh, rs2)
        return blob(geo, m, (q[0], q[1], z + 0.25 * hh), (r, r, 0.75 * hh), rs, level=0, lump=0.15, zmin=z - 0.03)

    rs = _seed('bed_plants')
    for eid, L in BED_PLANTS.items():
        for u, v, rp in L:
            q = _foot_px((u, v))
            if keep_off.contains(Point(q)):
                continue
            nb += mound(q, (rp + 2.5) * 0.0302 * 1.25, rs)
    for q in stds:                                         # r3b: the tree roses along the curved SE walk
        standard(geo, q, rs, cards, rs2)
    q, r, hh = PORCH_SHRUB                                  # r3b: the broad leafy shrub of the west porch bed
    big.append((np.asarray(q, float), r, hh, 'pl_leaf'))
    for q, r, hh, mat in big:                               # the single shrubs: a ball with a shoulder or two
        z = _gz(q[0], q[1])
        if cards is not None:                               # round 4: a leafy core under a shell of cards
            cl = [0, 0, 6] if mat == 'pl_leaf' else [1, 1, 0]
            crown = (np.array([q[0], q[1], z + 0.5 * hh]), np.array([r * 1.3, r * 1.3, 0.6 * hh]))
            sz = float(np.clip(0.45 * r, 0.25, 0.42))
            _lump_cards(geo, cards, mat, C_SHRUB, cl, (q[0], q[1], z + 0.5 * hh), (r, r, 0.55 * hh), rs, rs2, sz,
                        density=1.1, core=0.7, level=1, lump=0.2, zmin=z - 0.03, crown=crown, top=0.7)
            for i in range(2):
                a = rs.uniform(0, 6.28)
                rr = r * rs.uniform(0.5, 0.65)
                cs = (q[0] + 0.55 * r * math.cos(a), q[1] + 0.55 * r * math.sin(a), z + hh * rs.uniform(0.45, 0.8))
                _lump_cards(geo, cards, mat, C_SHRUB, cl, cs, (rr, rr, rr * 0.9), rs, rs2, sz, density=1.1,
                            core=0.75, level=0, lump=0.25, zmin=z - 0.03, crown=crown, top=0.7)
            continue
        blob(geo, mat, (q[0], q[1], z + 0.5 * hh), (r, r, 0.55 * hh), rs, level=1, lump=0.2, zmin=z - 0.03)
        for i in range(2):
            a = rs.uniform(0, 6.28)
            rr = r * rs.uniform(0.5, 0.65)
            blob(geo, mat, (q[0] + 0.55 * r * math.cos(a), q[1] + 0.55 * r * math.sin(a), z + hh * rs.uniform(0.45, 0.8)),
                 (rr, rr, rr * 0.9), rs, level=0, lump=0.25, zmin=z - 0.03)
    beds = {}
    for e in plan.SITE.values():
        if e['type'] != 'planting_bed' or 'poly' not in e:
            continue
        try:
            beds[e['id']] = Polygon(np.asarray(plan.site_ring(e['id']), float)[:, :2]).buffer(0)
        except Exception:
            continue
    for eid, pg in beds.items():
        spec = BED_SCATTER.get(eid.split('.')[-1], (1.1, 0.7, (0.24, 0.42)))
        if spec is None:
            continue
        step, share, (r0, r1) = spec[:3]
        hr = spec[3] if len(spec) > 3 else None
        rs = _seed(eid)
        pg = pg.buffer(-0.35).difference(keep_off)
        if eid.endswith('bed_front_south'):
            from shapely.geometry import box
            pg = pg.intersection(box(-1e3, -1e3, FRONT_SOUTH_SHADE, 1e3))
        fr = eid.split('.')[-1] in FRONT_BEDS
        for q in _scatter(pg, step, rs, jitter=0.4):
            if rs.rand() > share:
                continue
            nb += mound(q, rs.uniform(r0, r1), rs, None if hr is None else rs.uniform(*hr), front=fr)
    # r3b: the porch's foot (p01: lavender / perennials 0.5-0.7 m right up to the porch skirt, mulch between them)
    boxes, fstep = PORCH_FOOT
    rs = _seed('porch_foot')
    o = _obstacle()
    strip = unary_union([box(*b) for b in boxes]).difference(keep_off).difference(paved.buffer(0.2))
    for q in _scatter(strip, fstep, rs, jitter=0.35):
        r = rs.uniform(0.30, 0.42)
        zq = _gz(q[0], q[1])
        if o['tree'] is not None and o['tree'].query([q[0], q[1], zq + 0.3])[0] < r + 0.12:
            continue
        nb += mound(q, r, rs, rs.uniform(0.5, 0.7), front=True)
    # r3b: the low strappy tufts along both edges of the curved SE walk (p27), only where a bed lies beside it
    eid, off, step, th = WALK_TUFTS
    wk = Polygon(np.asarray(plan.site_ring(eid), float)[:, :2]).buffer(0)
    inbed = unary_union([g for k, g in beds.items() if g.distance(wk) < 0.5]).buffer(-0.05)
    avoid = unary_union([wk.buffer(off - 0.1), paved.buffer(0.2)] + [Point(q).buffer(0.22) for q in stds] +
                        [Point(q).buffer(r) for q, r, hh, m in big])
    rs = _seed('walk_tufts')
    nt = 0
    for g in getattr(wk.buffer(off), 'geoms', [wk.buffer(off)]):
        for ring in [g.exterior] + list(g.interiors):
            d = rs.uniform(0, step)
            while d < ring.length:
                p = ring.interpolate(d)
                d += step * rs.uniform(0.9, 1.1)
                if not inbed.contains(p) or avoid.contains(p):
                    continue
                q = off_walls((p.x, p.y), 0.26)
                zq = _gz(q[0], q[1])
                rr = rs.uniform(0.17, 0.22)
                m = ('pl_leaf', 'pl_leaf', 'pl_leaf_dark', 'pl_leaf_light')[rs.randint(4)]
                if cards is not None:                       # round 4: strappy tufts of cards
                    _eat_blob(rs)
                    _tuft_cards(cards, 3, (q[0], q[1], zq), rr, th * 1.1, rs2, n=4, tilt=(0.2, 0.6))
                else:
                    blob(geo, m, (q[0], q[1], zq + 0.4 * th), (rr, rr, 0.6 * th), rs, level=0, lump=0.3, zmin=zq - 0.03)
                nt += 1
    # the ~1 m shrubs flanking the entry steps (hero rays at the steps' range), kept inside the beds
    allbeds = unary_union(list(beds.values())) if beds else None
    rs = _seed('entry_shrubs')
    for q in ENTRY_SHRUBS:
        pt = Point(q)
        if allbeds is not None and not allbeds.buffer(-0.4).contains(pt):
            from shapely.ops import nearest_points
            pt = nearest_points(allbeds.buffer(-0.4), pt)[0]
        # hero: loose, airy shrubs (a rose bush left, a 1.2 m shrub right of the steps), not clipped balls
        zq = _gz(pt.x, pt.y)
        crown = (np.array([pt.x, pt.y, zq + 0.6]), np.array([0.8, 0.8, 0.7]))
        for i in range(6):
            a = i * 1.047 + rs.uniform(-0.3, 0.3)
            k = rs.uniform(0.15, 0.45)
            rr = rs.uniform(0.28, 0.40)
            cs = (pt.x + k * math.cos(a), pt.y + k * math.sin(a), zq + rs.uniform(0.3, 0.8))
            if cards is not None:                           # round 4 (checker r2: the cabbage balls): open UPRIGHT sprays
                _eat_blob(rs)                               # of the fine perennial / rose leaves, mulch between them
                _tuft_cards(cards, (0, 7, 0, 6, 0, 7)[i], (cs[0], cs[1], zq), rr * 0.85, 0.45 + (cs[2] - zq) * 0.8,
                            rs2, n=4, tilt=(0.05, 0.45))
            else:
                blob(geo, 'pl_leaf_light' if i % 3 else 'pl_leaf', cs, (rr, rr, rr * 1.1), rs, level=0, lump=0.3,
                     zmin=zq - 0.03)
    if cards is not None:
        cards.flush(geo, clear=0.06)
    return Part('plant_shrubs', geo, group='plants', extras=dict(bed_plants=nb, standards=len(stds), walk_tufts=nt))


# ---- tree belts inside the aerial's footprint -----------------------------------------------------------------------
def _belt(geo, pg, step, rs, pick, inner, skip=None, over=None, avoid=(), cards=None, bury=None):
    """Trees on a jittered grid inside the belt polygon (one in seven left out, sizes spread: a belt is a ragged
    screen, not a row of equal crowns); a crown may overhang the lot side by over(q) (1 m) at most, stays under the
    sight lines of the views that see the yard (sight_cap; skip: lines not kept) and behind a retaining wall's face
    (r3b: by 0.3 m at most).  avoid: ((x, y), r) spots left to other trees."""
    from shapely.geometry import Point
    n = 0
    for q in _scatter(pg.buffer(-0.8), step, rs, jitter=0.42):
        kind, h, r, leaf = pick(q, rs)
        if rs.rand() < BELT_DROP:
            continue
        if any(math.hypot(q[0] - a[0], q[1] - a[1]) < ra for a, ra in avoid):
            continue
        # round 5 (planting judge, v015000 / p28 / v140500: rows of separate equal round heads, the ground between them):
        # heights +-30 %, radii +-40 %, and never under 0.6 x the spacing -- neighbouring crowns overlap by >= 30 % of
        # their radius --, the high-crowned form (a bare stem to 0.4 h) only at a belt's edges
        h, r = h * rs.uniform(0.72, 1.3), max(r * rs.uniform(0.62, 1.4), BELT_OVERLAP * step * rs.uniform(0.95, 1.12))
        d_in = pg.boundary.distance(Point(q))
        r = min(r, max(1.4, d_in + (1.0 if over is None else over(q)))) if _near_lot(q, pg) else r
        q, _ = behind_walls(q, 1.1 * r, 0.3)
        cap = sight_cap(q[0], q[1], r, skip) - _gz(q[0], q[1])
        if cap < 3.5:
            continue
        if cap < h:
            r *= max(0.7, cap / h)
            h = cap
        if kind == 'birch':
            multi_tree(geo, q, h, r, rs, leaf='pl_leaf_light', bark='pl_bark_white', stems=3, spread=0.4, crown=0.6,
                       level=1, tr=0.08)
        else:
            form = None if d_in < 2.5 else int(rs.choice(3, p=(0.42, 0.33, 0.25)))
            lot = _near_lot(q, pg)
            fr = (1.0 - _sstep(d_in, 5.0, 12.0)) if (lot and cards is not None) else 0.0
            belt_tree(geo, q, h, r, rs, BELT_MAT.get(leaf, leaf), form=form, cards=cards, bury=bury, fringe=fr)
            # the understorey: a low dark mass under the crown (the photos' belts are closed to the ground)
            ru = _rs2('under', q[0], q[1])
            zg = _gz(q[0], q[1])
            rr, hu = r * ru.uniform(0.6, 0.85), ru.uniform(1.3, 2.4)
            cu = (q[0] + ru.normal(scale=0.25 * r), q[1] + ru.normal(scale=0.25 * r), zg + 0.42 * hu)
            blob(geo, 'pl_leaf_hedge', cu, (rr * 1.15, rr, 0.6 * hu), ru, level=0, lump=0.2, zmin=zg - 0.05, jag=0.2)
        n += 1
    return n


BELT_DROP = 0.05            # round 5: share of a belt's grid points left out (r3b 0.14: holes to the ground)
BELT_OVERLAP = 0.6          # round 5: a belt crown's radius >= this x the grid spacing
BELT_MAT = {'pl_leaf': 'pl_leaf_belt', 'pl_leaf_dark': 'pl_leaf_belt_dark', 'pl_leaf_light': 'pl_leaf_belt_light',
            'pl_leaf_yellow': 'pl_leaf_belt_yellow'}


def _hedge(geo, pg, rs, mats, h0, h1, skip=None, cards=None, bury=None, name='hedge'):
    """The closed understorey / clipped hedge along a belt's lot side: mounds to the ground, 2.5-4 m high.  Round 4:
    each mound in the hedges' own body material, with fringe cards (cards; their mounds' ellipsoids go into bury)."""
    n = 0
    inner = pg.buffer(-0.75)        # r3: the mounds hang 0.4-0.75 m over the belt's edge = over the retaining walls'
    for g in getattr(inner, 'geoms', [inner]):     # tops, as p22 / p18 show (the walls stood bare and too light)
        if g.is_empty:
            continue
        ext = g.exterior
        d = 0.0
        while d < ext.length:
            q = ext.interpolate(d)
            q = (q.x, q.y)
            ta, tb = ext.interpolate(max(d - 0.5, 0.0)), ext.interpolate(min(d + 0.5, ext.length))
            r = rs.uniform(1.15, 1.5)
            d += r * (HEDGE_STEP if cards is not None else 1.55)
            if not _near_lot(q, pg, 4.0):
                continue
            # r3b: on the bank behind a retaining wall, its face showing (p22 / p23 / p24): the mound overhangs the
            # face by 0.28 m at most and stops at the wall's cap (it had stood 1.2 m in front of the north wall)
            q, ztop = behind_walls(q, r, HEDGE_OVER)
            z = _gz(q[0], q[1])
            zmin = z - 0.05 if ztop is None else max(z - 0.05, ztop)
            h = min(rs.uniform(h0, h1), sight_cap(q[0], q[1], r, skip) - z)
            if h < 1.2:
                continue
            m = mats[rs.randint(len(mats))]
            if name == 'hedge_n' and m == 'pl_leaf' and _rs2('hedge_n_yg', q[0], q[1]).rand() < 0.6:
                m = 'pl_leaf_light'       # r4c (checker at p22 / p24: the north screen is a lit yellow-green wall, not olive)
            c, radii, R = (q[0], q[1], z + 0.42 * h), (r, r, 0.60 * h), None
            body, cells = HEDGE_BODY.get(m, (m, (1,))) if cards is not None else (m, None)
            if cards is not None:      # r4: long along the hedge's line (HEDGE_ALONG), one wall with a bumpy top
                t = np.array([tb.x - ta.x, tb.y - ta.y, 0.0])
                if np.linalg.norm(t) > 1e-6:
                    t = _unit(t)
                    R = np.stack([t, np.array([-t[1], t[0], 0.0]), np.array([0.0, 0.0, 1.0])], 1)
                    radii = (r * HEDGE_ALONG, r, 0.60 * h)
            if blob(geo, body, c, radii, rs, level=1, lump=0.12, zmin=zmin, R=R) and cards is not None:
                tag = '%s%d' % (name, n)
                _hedge_fringe(cards, cells, c, radii, _rs2(name, q[0], q[1]), zmin=zmin, tag=tag, R=R)
                bury.append((np.asarray(c, float), np.asarray(radii, float), tag, R))
            n += 1
    return n


# round 4 (blobs lane): low evergreen shrubs on the bank at the top of the terrace's upper wall that hang over its cap
# and down its face, where p22 shows them (u 560-880 between the maple and the fireplace, u 1090-1250 right of it: the
# wall line's world points by projection through p22's camera); the screen (hedge_n) stands back on the bank behind.
# (wall name, from, to (plan points near the wall line), shrub radius range (m), height range (m))
BANK_SHRUBS = [('site.wall_north', (-3.7, 14.05), (-0.5, 13.95), (0.5, 0.7), (0.7, 1.0)),      # p22 u 0-300: low dark shrubs on the bank
               ('site.wall_terrace_upper', (-0.3, 13.6), (1.2, 12.1), (0.5, 0.7), (0.7, 1.0)),
               ('site.wall_terrace_upper', (1.2, 12.1), (3.9, 9.5), (0.55, 0.8), (0.9, 1.3)),
               # (round 6 request: the 4th stretch had projected into the fireplace's body -- on terrace_upper_se now)
               ('terrace_upper_se', (7.8, 5.75), (9.6, 3.9), (0.55, 0.75), (0.8, 1.2))]
BANK_OVER = 0.40            # how far a bank shrub reaches past the wall's face (m; r4c: 0.32 -> 0.40)
BANK_HANG = 0.55            # how far it hangs down the face below the cap (m; r4c: 0.30 -> 0.55 -- p22 shows the upper
#                             wall's face half hidden by the shrubs over it, the render a bare dark band)
BANK_CORE = 0.72            # round 5: the bank shrubs' dark core x their radii, under the shrub cards
BANK_CARD = 0.42            # ... their card size (m), cards per size^2 of the shell, atlas cells (0 grey / yellow-green
BANK_DENSITY = 1.15         #     perennial, 7 perennial in flower, 2 lavender)
BANK_CELLS = [0, 0, 7, 2, 0, 7]
BANK_STEP = 0.9             # spacing x r along the wall (r4b: was 1.7 -- bare bank between the mounds in p22 / p24; r4c: 1.15 -> 0.9, checker: still sparse)


def _bank_shrubs(geo, cards, bury):
    """BANK_SHRUBS: mounds along a stretch of a retaining wall's high side, overhanging its face (+ fringe cards)."""
    rs = _seed('bank_shrubs')
    segs = _walls()['segs']
    n = 0
    for name, p0, p1, rr, hh in BANK_SHRUBS:
        S = [sg for sg in segs if sg['name'] == name and sg['hi'] is not None]
        if not S:
            continue
        p0, p1 = np.asarray(p0, float), np.asarray(p1, float)
        L = float(np.linalg.norm(p1 - p0))
        t = 0.3
        while t < L - 0.3:
            q = p0 + (p1 - p0) * t / L
            sg = min(S, key=lambda g: float(np.linalg.norm(q - (g['a'] + g['d'] * np.clip(np.dot(q - g['a'], g['d']), 0, g['len'])))))
            u = float(np.clip(np.dot(q - sg['a'], sg['d']), 0, sg['len']))
            r = rs.uniform(*rr)
            h = rs.uniform(*hh)
            # r4b (checker): the crown's low side BANK_OVER past the wall's LOW face (the line 'a' is the wall's middle;
            # r4 had put it 0.08 m behind the low face, over the cap) -- it hangs down the face to BANK_HANG
            c2 = sg['a'] + sg['d'] * u + sg['hi'] * (r - sg['w'] / 2 - BANK_OVER) + sg['d'] * rs.uniform(-0.15, 0.15)
            top = sg['top']
            c = (c2[0], c2[1], top + 0.38 * h)
            radii = (r * 1.15, r, 0.62 * h)
            R = np.stack([np.append(sg['d'], 0.0), np.append(sg['hi'], 0.0), np.array([0.0, 0.0, 1.0])], 1)
            core = BANK_CORE if cards is not None else 1.0
            if blob(geo, 'pl_leaf_hedge' if cards is not None else 'pl_leaf_dark', c, np.asarray(radii) * core, rs,
                    level=1, lump=0.18, zmin=top - BANK_HANG, R=R) and cards is not None:
                # round 5 (planting judge, p22 (0,400)-(470,470): a dark flat saturated band, L p90 53 against 121, sat
                # 0.68 against 0.41): grey-green perennials and lavender as SHRUB cards over a small dark core, lit on
                # top, hanging over the cap and down the wall's face in sprays
                tag = 'bank%d' % n
                rs2 = _rs2('bank5', c[0], c[1])
                rad = np.asarray(radii, float)
                c0 = np.asarray(c, float)

                def nfn(V, c0=c0, rad=rad, R=R):
                    d = _unit((((V - c0) @ R) / rad ** 2) @ R.T)
                    return _unit(d + np.array([0.0, 0.0, 0.35]))
                nc = max(6, int(_ell_area(*rad) * 0.8 / (BANK_CARD ** 2) * BANK_DENSITY))
                _shell(cards, C_SHRUB, BANK_CELLS, rs2, c0, rad * 0.98, nc, BANK_CARD, nfn, R=R, tilt=(0.25, 0.75),
                       top=0.9, out=(0.88, 1.06), zmin=top - BANK_HANG - 0.3, shade=(3, 7), tag=tag)
                bury.append((c0, rad * core, tag, R))
            n += 1
            t += r * BANK_STEP
    return n


def _clip_walls(pg, depth=8.0):
    """The belt polygon less the ground on the LOW side of every retaining wall it mostly stands behind (from the
    wall's high face out to `depth`)."""
    from shapely.geometry import Polygon
    from shapely.ops import unary_union
    cut = []
    for s in _walls()['segs']:
        if s['hi'] is None:
            continue
        a, b, n = s['a'], s['b'], s['hi']
        f0, f1 = a + n * s['w'] / 2 - s['d'] * 0.3, b + n * s['w'] / 2 + s['d'] * 0.3
        low = Polygon([f0, f1, f1 - n * depth, f0 - n * depth])
        high = Polygon([f0, f1, f1 + n * depth, f0 + n * depth])
        if pg.intersection(high).area > max(1.0, pg.intersection(low).area):
            cut.append(low)
    return pg.difference(unary_union(cut)) if cut else pg


def _near_lot(q, pg, margin=2.5):
    x0, y0, x1, y1 = plan.EXTENT
    # the polygon's boundary nearest to q is the lot side unless q is closer to the aerial's edge
    return min(q[0] - x0, x1 - q[0], q[1] - y0, y1 - q[1]) > margin


def _street():
    """Zone ground's street and the lane to the driveway (read-only): centre line points, widths, the lane's x."""
    try:
        from model.zones import ground
        S = dict(ground.STREET)
    except Exception:
        S = dict(line=((0.9, -102.1), (-34.7, -89.9)), w=6.5, lane_w=4.5, reach=260.0)
    dr = np.asarray(plan.site_ring('site.driveway'), float)[:, :2]
    south = dr[dr[:, 1] < dr[:, 1].min() + 1.5]
    S['ax'] = (float(south[:, 0].min()) - 2.0, float(south[:, 0].max()) + 0.5)       # the apron at the lot's edge
    S['xl'] = float(south[:, 0].min() + south[:, 0].max()) / 2
    S['y_top'] = float(south[:, 1].max())
    return S


def _drive_keep(margin=1.2):
    """Where no tree stands: the driveway, its run to the lot's south edge, the lane to the street, the street."""
    from shapely.geometry import LineString, Polygon, box
    from shapely.ops import unary_union
    S = _street()
    P0, P1 = np.array(S['line'][0], float), np.array(S['line'][1], float)
    u = (P1 - P0) / np.linalg.norm(P1 - P0)
    J = P0 + u * (S['xl'] - P0[0]) / u[0]
    y0 = plan.EXTENT[1]
    parts = [Polygon(np.asarray(plan.site_ring('site.driveway'), float)[:, :2]).buffer(0).buffer(0.3),
             box(S['ax'][0] - margin, y0 - 0.5, S['ax'][1] + margin, S['y_top'] + 0.5),
             box(S['xl'] - S['lane_w'] / 2 - margin - 1.0, J[1] - 1.0, S['xl'] + S['lane_w'] / 2 + margin + 1.0, y0 + 0.5),
             LineString([J - u * S['reach'], J + u * S['reach']]).buffer(S['w'] / 2 + margin + 1.5)]
    return unary_union(parts)


ZFAR = -0.4                 # zone 'ground': level of the far ground


def _far_z(x, y, zm=None):
    """The ground outside the aerial's footprint, as zone ground lays it (its _far): from the lot edge's level down
    to the far level over a 40 m ring, radially from the footprint's centre."""
    zm = ZFAR if zm is None else zm
    x0, y0, x1, y1 = plan.EXTENT
    c = np.array([(x0 + x1) / 2, (y0 + y1) / 2])
    hin = np.array([(x1 - x0) / 2, (y1 - y0) / 2])
    v = np.array([x, y], float) - c
    k_in = float(np.min(hin / np.maximum(np.abs(v), 1e-9)))
    k_out = float(np.min((hin + 40.0) / np.maximum(np.abs(v), 1e-9)))
    if k_in >= 1:
        return _gz(x, y)
    if k_out <= 1:
        return zm
    e = c + v * k_in
    t = (1 - k_in) / (k_out - k_in)
    return _gz(e[0], e[1]) * (1 - t) + zm * t


def belts():
    from shapely.geometry import box, Polygon
    from shapely.ops import unary_union
    geo = Geo()
    lot = box(-38.0, -30.0, 26.0, 12.0)

    def north(q, rs):
        u = rs.rand()
        if q[0] > 4 and q[0] < 16:                      # the broad dark live-oak canopy NE of the pool / fireplace
            return 'oak', rs.uniform(9.0, 12.0), rs.uniform(3.6, 4.6), 'pl_leaf_dark'
        if -16 < q[0] <= 4:                             # p21: only a low tree line shows north-west of the pool
            return 'oak', rs.uniform(4.5, 6.5), rs.uniform(2.4, 3.2), ('pl_leaf', 'pl_leaf_light')[rs.randint(2)]
        return 'oak', rs.uniform(7.0, 11.0), rs.uniform(2.8, 4.0), ('pl_leaf_dark', 'pl_leaf', 'pl_leaf_light')[
            rs.randint(3) if u > 0.4 else 0]

    def east(q, rs):
        # r3b: a tall screen over the lawn, by stretch from the skylines of p19 / p26 / p27 (rays to the belt): north of
        # y -12 (beside the play area) 8-11 m -- the tops read 9.6-12.4 m over the deck there, 10-14 m put crowns in
        # those photos' sky --, 10-14 m round the redwoods, 12-15 m south of y -26 (p27: 14-17 m over the deck)
        u = rs.rand()
        lo, hi = (8.0, 11.0) if q[1] > -12.0 else ((12.0, 15.0) if q[1] < -26.0 else (10.0, 14.0))
        return 'oak', rs.uniform(lo, hi), rs.uniform(3.0, 4.2), ('pl_leaf_dark', 'pl_leaf', 'pl_leaf_yellow')[
            0 if u < 0.5 else 1 if u < 0.85 else 2]

    def south(q, rs):
        u = rs.rand()
        if u < 0.08:
            return 'birch', rs.uniform(9, 11), rs.uniform(2.2, 2.8), None
        if SOUTH_SCREEN[0] <= q[0] <= SOUTH_SCREEN[1]:  # r3b: the screen SW of the front lawn, 8-10 m (frame 15.0 s)
            return 'oak', rs.uniform(8.0, 10.0), rs.uniform(2.8, 3.6), ('pl_leaf', 'pl_leaf_dark', 'pl_leaf_light')[
                0 if u < 0.5 else 1 if u < 0.8 else 2]
        return 'oak', rs.uniform(5.0, 8.5), rs.uniform(2.4, 3.4), ('pl_leaf_yellow', 'pl_leaf_light', 'pl_leaf')[
            0 if u < 0.5 else 1 if u < 0.8 else 2]

    def south_over(q):
        return 2.0 if SOUTH_SCREEN[0] <= q[0] <= SOUTH_SCREEN[1] else 1.0

    # the aerial's footprint ends inside the belts: carry each belt on to the edge of plan.EXTENT
    x0, y0, x1, y1 = plan.EXTENT
    img = Polygon(np.asarray(plan.aerial_ring([(0, 0), (2500, 0), (2500, 1875), (0, 1875)], 4.0), float)).buffer(0.01)
    rest = box(x0, y0, x1, y1).difference(img)
    ix0, iy0, ix1, iy1 = img.bounds
    pn = unary_union([_poly('site.trees_north', 5.0), rest.intersection(box(x0, iy1 - 0.5, x1, y1))])
    pe = unary_union([_poly('site.trees_east', 5.0), rest.intersection(box(ix1 - 0.5, y0, x1, iy1 - 0.5))])
    ps = unary_union([_poly('site.trees_south', 4.0), rest.intersection(box(x0, y0, ix1 - 0.5, iy0 + 0.5))])
    pw = rest.intersection(box(x0, iy0 + 0.5, ix0 + 0.5, iy1 - 0.5))
    # nothing on the driveway, its hidden run to the lot's south edge, the lane beyond (zone ground: STREET)
    free = _drive_keep()
    pn, pe, ps, pw = (g.difference(free) for g in (pn, pe, ps, pw))
    # r3b: a belt that reaches over a retaining wall onto its LOW side stops at the wall's high face (trees_north ran
    # ~2 m past the north wall: its hedge buried the wall's face, which p22 / p23 / p24 show bare)
    pn, pe, ps, pw = (_clip_walls(g) for g in (pn, pe, ps, pw))

    def west(q, rs):                                    # the aerial's left edge: a hedge screen with small trees
        return 'oak', rs.uniform(5.0, 8.5), rs.uniform(2.2, 3.2), ('pl_leaf_dark', 'pl_leaf', 'pl_leaf_light')[
            rs.randint(3)]
    n = 0
    # r3b: the tall evergreens east of the orchard / lawn (p27: a conifer tip 16 m over its foot at (29, -15), checked on
    # p26 / p19 / frame 133.7 s; p28: the dark evergreen mass there), standing over the belt (no sight cap: p28 and the
    # 159.5 s orbit see them over the lawn's and the orchard's east ends)
    rs = _seed('redwoods')
    for (x, y), top, r in REDWOODS:
        redwood(geo, (x, y), top - _gz(x, y), r, rs)
        n += 1
    avoid = [((x, y), r + 1.2) for (x, y), top, r in REDWOODS]
    bcards, bbury = (_Cards(), []) if CARDS else (None, None)       # round 5: the belt crowns' fringe cards
    for pg, step, name, pick, kw in ((pn, 4.4, 'belt_n', north, {}),
                                     (pe, 4.3, 'belt_e', east, dict(skip=SIGHT_SKIP['east'], avoid=avoid)),
                                     (ps, 3.9, 'belt_s', south, dict(over=south_over)), (pw, 4.6, 'belt_w', west, {})):
        for g in getattr(pg, 'geoms', [pg]):
            if g.area > 4.0:
                n += _belt(geo, g, step, _seed(name), pick, lot, cards=bcards, bury=bbury, **kw)
    if bcards is not None:
        bcards.flush(geo, clear=0.3, bury=bbury)
    # the screens are closed down to the ground: a hedge / understorey mass along each belt's lot side (frame 125.0 s:
    # a yellow-green hedge wall behind the north retaining wall; 159.5 s: a dark clipped hedge along the south side)
    nh = 0
    hcards, hbury = (_Cards(), []) if CARDS else (None, None)
    for pg, name, mats, h0, h1, sk in ((pn, 'hedge_n', ('pl_leaf_light', 'pl_leaf_light', 'pl_leaf'), 2.8, 4.0, None),
                                       (pe, 'hedge_e', ('pl_leaf', 'pl_leaf_dark'), 2.5, 3.6, SIGHT_SKIP['east']),
                                       (ps, 'hedge_s', ('pl_leaf_dark', 'pl_leaf_dark', 'pl_leaf'), 2.5, 3.6, None)):
        for g in getattr(pg, 'geoms', [pg]):
            if g.area > 4.0:
                nh += _hedge(geo, g, _seed(name), mats, h0, h1, sk, cards=hcards, bury=hbury, name=name)
    nb = _bank_shrubs(geo, hcards, hbury) if CARDS else 0
    if hcards is not None:
        hcards.flush(geo, clear=0.06, bury=hbury)
    # the big live oak NE of the fireplace (r3): p22 sees its dark dome behind the fireplace, 11.4 m wide, top 12 m over
    # the pool deck at its range (25 m); in p28 it hides the fireplace and the pool's north corner (the aerial's
    # canopy pixel (1680, 180) meets p28's crown top at 8 m, 3.5 m SW of the stem).  It stands above the sight lines
    # that keep the belt low elsewhere.
    # r3b: its lower shoulders come down to ~4.2 m (p22: the crown meets the chimney's top behind it, not a ball on a
    # bare trunk)
    big_tree(geo, (10.0, 12.0), 12.0 - _gz(10.0, 12.0), 5.6, _seed('oak_fireplace'), leaf=('pl_leaf_dark', 'pl_leaf'),
             low=5, low_z=OAK_LOW - _gz(10.0, 12.0), card=(1.1, 1.3))
    # frame 137.2 s (from the fireplace toward the SW): a rounded ~10 m crown and a tall dark evergreen at the frame's
    # left edge, both in the south belt behind the arbor (directions from that frame, range = the belt)
    rs = _seed('south_extra')
    belt_tree(geo, (-3.2, -35.5), 10.0, 4.0, rs, 'pl_leaf_belt')
    z = _gz(3.6, -33.0)
    tube(geo, 'pl_bark', [(3.6, -33.0, z - 0.2), (3.6, -33.0, z + 8.0)], [0.3, 0.15], n=5)
    blob(geo, 'pl_leaf_belt_dark', (3.6, -33.0, z + 9.0), (3.2, 3.2, 7.0), rs, level=2, lump=0.2, jag=0.22, notch=0.18)
    blob(geo, 'pl_leaf_belt_dark', (4.6, -33.8, z + 6.0), (2.6, 2.6, 4.2), rs, level=1, lump=0.2, jag=0.22, notch=0.18)
    return Part('plant_belts', geo, group='trees', extras=dict(trees=n + 3, hedge=nh, bank=nb))


# ---- context: neighbours, surrounding trees, far canopy, hills -----------------------------------------------------

def build():
    return [site_trees(), shrubs(), belts()]       # the neighbours / far canopy / hills: zone 'backdrop'


VIEWS = {
    'aerial': dict(label='Aerial', pos=(-58.0, -62.0, 38.0), target=(-12.0, -8.0, 2.0), fov=42, fit='dolly'),
}

if __name__ == '__main__':
    for p in build():
        print('%-14s %7d' % (p.name, p.ntri), p.extras)
