"""The camera's free space for the viewer (web/viewer/nav.js): what the orbit / pan / zoom camera may not enter.

The house has no interiors, so its closed rooms (both storeys and the garage), its roofs and the ground are solid; the
open porches and patios under their roofs are free.  Everything is taken from the house zone's own data at build time
(model/zones/house.py: the roof planes as built from survey/roof_3d.json, the footprints of the closed storeys, the
porch ceiling), so the volume follows the house lane's edits.  model/build.py writes meta()'s result into the meta file
as 'nav'.  Four kinds of solid, in world metres (x right along the street, y into the lot, z up):

  rooms    closed columns: a plan polygon (outer rings + holes, even-odd), from zlo up to the roof over each plan point
           (the highest roof plane covering it) -- G = the ground storey's closed outline from below the ground, U = the
           upper storey from its floor slab's underside (it overhangs the open recesses / court / bays)
  ceilings the wraparound porch's flat ceiling inside its column line: solid from the ceiling up to the roof above
  planes   every roof plane as built: a slab from (plane - thickness) to (plane + PAD_TOP) over its plan polygon
  boxes    oriented boxes (plan centre, axis, half sizes, z range) of the other solid pieces a camera could stand in:
           the yard's structures and furniture, the roof details (chimneys, solar arrays, vents, gutters) and the
           house's pieces outside the volume above (porch columns, beams, railings, the balcony) -- one box per
           connected piece of each material mesh (the kit's primitives)
  terrain  a height field (cm, int16, base64) of the ground, the steps, walls and pool coping and the house's low floors
           (porches, patios, steps): per 0.5 m cell the highest surface, dilated by one cell and limited to a slope of
           TERRAIN_SLOPE (so its vertical distance, x TERRAIN_K, is a lower bound of the true one)

The viewer keeps the camera MARGIN away from all of them.  sdf() below is the same distance as nav.js (for the tests
and for the build's check that every named view and photo camera starts free).
"""
import base64

import numpy as np
from scipy import ndimage
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import ConvexHull

MARGIN = 0.30            # camera -> nearest solid (metres)
PAD_TOP = 0.12           # roof slab above the plane: shingles, ridge caps, flashing
PAD_BOT = 0.02
CELL = 0.5               # terrain cells
TERRAIN_SLOPE = 0.8      # the terrain field's slope limit (raised next to walls / steps)
TERRAIN_K = 1.0 / np.sqrt(1.0 + TERRAIN_SLOPE ** 2)
CAP = 3.0                # distances are capped here (a lower bound stays a lower bound)
LOW = 1.3                # house pieces whose top is below this go into the terrain field (floors, steps, stoops)
BOX_PARTS = ('yard_', 'chimneys', 'solar', 'roof_vents', 'skylights', 'gutters', 'roof_caps', 'conduits')
TRUNK_PARTS = ('plant_',)  # tree trunks: the bark pieces of the planting that stand on the ground are boxed too (the
TRUNK_MAT = 'pl_bark'      # crowns and leaf cards stay open: the camera may pass through foliage, not through a trunk)
TRUNK_LOW = 2.5            # a bark piece starting this near the terrain: a trunk, a stem or a limb at eye height
TRUNK_MIN = (0.03, 0.5)    # ... boxed when at least this thick (half-width) and this long
TERRAIN_PARTS = ('ground_terrain', 'ground_steps', 'ground_walls', 'ground_details', 'ground_far', 'pool_shell',
                 'pool_water')
SPLIT_LEN = 0.3          # a piece whose box it fills poorly is boxed in halves (down to boxes this half-long) ...
FILL_MIN = 0.45          # ... until it fills them this well (model/nav.py _fill)
SPLIT_DEPTH = 7
TOP_CELL = 0.5           # the columns' fallback top: a raster where no roof plane covers the plan point
TOP_FINE = 0.125
CEIL_T = 0.10            # the porch ceiling's thickness over its underside (where no roof covers it)
LOWER_EAVE = 5.0         # a roof plane whose eave is below this is a one-storey roof (eaves 3.0-3.6 / 4.8; two-storey 6.45+)
FAR_CELL = 4.0           # the far terrain grid (ground_far, the backdrop's far terrain) round the fine one
FAR_REACH = 270.0        # metres beyond the fine grid: the pan clamp (target) + the controls' 220 m maxDistance


# ---------------------------------------------------------------------------------------------------------------------
# the house's solids
# ---------------------------------------------------------------------------------------------------------------------
def _rings(geom, amin=0.05):
    gs = [geom] if geom.geom_type == 'Polygon' else [g for g in getattr(geom, 'geoms', []) if g.geom_type == 'Polygon']
    out = []
    for g in gs:
        if g.area < amin:
            continue
        out.append(np.array(g.exterior.coords)[:-1])
        out += [np.array(h.coords)[:-1] for h in g.interiors]
    return out


def house_solids():
    """Rooms, ceilings and roof planes from the house zone (model/zones/house.py), as the house builds them."""
    from model.kit import Geo
    from model.zones import house as H
    planes = H._planes()
    H.entry_gable(Geo(), planes)                     # appends the entry gable's two planes (as build() does)
    roofs = [p['rp'] for p in planes if p['src']['id'] != 'swp'] + H.swp_pieces(planes)
    fp = H.footprints(planes)
    from shapely.ops import unary_union
    rooms = [dict(name='ground', rings=_rings(fp['G']), zlo=-20.0),
             dict(name='upper', rings=_rings(fp['U']), zlo=float(H.Z2 - H.SLAB_T))]
    porch = unary_union(H.porch_floor_plan(fp))
    ceilings = [dict(name='porch', rings=_rings(porch), zlo=float(H.COL_TOP + H.BEAM_H - 0.03))]
    pl = []
    for rp in roofs:
        a, b, c = (float(v) for v in rp.abc)
        R = np.asarray(rp.xy, float)
        pl.append(dict(name=rp.name, ring=R, abc=(a, b, c), t=float(rp.t),
                       cos=float(1.0 / np.sqrt(1.0 + a * a + b * b)),
                       lo=bool((a * R[:, 0] + b * R[:, 1] + c).min() < LOWER_EAVE)))
    rooms[0]['lo'] = 1                      # the ground floor and the porches stop at the one-storey roofs over them
    for col in ceilings:
        col['lo'] = 2
    for col in rooms + ceilings:
        col['top'] = _top_raster(col, pl)
    # (a porch ceiling with no roof plane over it -- the two holes in the porch roof, a house defect -- is solid up to
    # its neighbours' one-storey roof, as if the roof were there: with only the soffit's own 10 cm the camera could
    # dive into the hole and was boxed in there between the field's jumps)
    return dict(rooms=rooms, ceilings=ceilings, planes=pl)


def _top_raster(col, planes):
    """A room column's top where no roof plane covers its plan point (a crack between two planes): the NEAREST covered
    point's roof height, as a raster of TOP_CELL cells (max over each cell of the TOP_FINE samples), read bilinearly.
    (A porch ceiling with no roof over it -- two holes in the porch roof, x -20.9..-19.7 / y -7.4..-6.3 and
    x -14.4..-13.8 / y -18.1..-17.5, where the soffit is the top -- is solid to its own top 'ztop'.)  One global height
    (the highest ridge, 8.4 m) had stood thin pillars of air up to 5 m over the porch and garage roofs."""
    R = np.vstack(col['rings'])
    lo = np.floor(R.min(0) / TOP_CELL) * TOP_CELL - TOP_CELL
    hi = R.max(0) + TOP_CELL
    nx = int(np.ceil((hi[0] - lo[0]) / TOP_CELL)) + 1
    ny = int(np.ceil((hi[1] - lo[1]) / TOP_CELL)) + 1
    k = int(round(TOP_CELL / TOP_FINE))
    X, Y = np.meshgrid(lo[0] + (np.arange(nx * k) + 0.5) * TOP_FINE, lo[1] + (np.arange(ny * k) + 0.5) * TOP_FINE)
    top, _ = _roof_top(planes, X.ravel(), Y.ravel(), lo=col.get('lo', 0))
    top = top.reshape(X.shape)
    miss = np.isnan(top)
    if miss.all():
        top = np.full(X.shape, col['zlo'] + 3.0)
    elif miss.any():
        idx = ndimage.distance_transform_edt(miss, return_distances=False, return_indices=True)
        top = top[idx[0], idx[1]]
    Z = top.reshape(ny, k, nx, k).max(axis=(1, 3))
    return dict(x0=float(lo[0]), y0=float(lo[1]), dx=TOP_CELL, nx=nx, ny=ny, z=np.round(Z, 2))


def _bilinear(G, x, y):
    """Raster G (cell centres x0 + (j + 0.5) dx), edge-clamped, at points x, y."""
    x, y = np.asarray(x, float), np.asarray(y, float)
    fx = np.clip((x - G['x0']) / G['dx'] - 0.5, 0, G['nx'] - 1.001)
    fy = np.clip((y - G['y0']) / G['dx'] - 0.5, 0, G['ny'] - 1.001)
    i, j = fy.astype(int), fx.astype(int)
    ty, tx = fy - i, fx - j
    Z = G['z']
    return (Z[i, j] * (1 - tx) * (1 - ty) + Z[i, j + 1] * tx * (1 - ty) + Z[i + 1, j] * (1 - tx) * ty
            + Z[i + 1, j + 1] * tx * ty)


# ---------------------------------------------------------------------------------------------------------------------
# distances (vectorised: points (n, 3)); nav.js computes the same
# ---------------------------------------------------------------------------------------------------------------------
def _sd_poly(rings, P):
    """Signed plan distance of points P (n, 2) to the even-odd polygon `rings` (negative inside) + nearest points."""
    n = len(P)
    best = np.full(n, np.inf)
    near = np.zeros((n, 2))
    inside = np.zeros(n, bool)
    x, y = P[:, 0], P[:, 1]
    for R in rings:
        A, B = R, np.roll(R, -1, 0)
        for (ax, ay), (bx, by) in zip(A, B):
            dx, dy = bx - ax, by - ay
            L2 = dx * dx + dy * dy
            if L2 < 1e-12:
                continue
            t = np.clip(((x - ax) * dx + (y - ay) * dy) / L2, 0, 1)
            qx, qy = ax + t * dx, ay + t * dy
            d = np.hypot(x - qx, y - qy)
            m = d < best
            best[m] = d[m]
            near[m, 0], near[m, 1] = qx[m], qy[m]
            c = ((ay > y) != (by > y)) & (x < dx * (y - ay) / (dy if abs(dy) > 1e-30 else 1e-30) + ax)
            inside ^= c
    return np.where(inside, -best, best), near


def _inside_ring(R, x, y):
    inside = np.zeros(np.shape(x), bool)
    A, B = R, np.roll(R, -1, 0)
    for (ax, ay), (bx, by) in zip(A, B):
        dy = by - ay
        c = ((ay > y) != (by > y)) & (x < (bx - ax) * (y - ay) / (dy if abs(dy) > 1e-30 else 1e-30) + ax)
        inside ^= c
    return inside


def _roof_top(planes, x, y, lo=0):
    """Highest roof plane over plan points (x, y) and its cos(pitch); nan where none covers.  lo 1: the highest
    ONE-STOREY roof plane where one covers the point, else the highest of all (the ground-floor column: a two-storey
    eave overhanging a one-storey roof had stood it up to the upper eave there -- an invisible wall over the lower roof
    whose top jumped 2 m between two plan points, and a camera sliding up the lower roof stepped into it); lo 2: the
    one-storey planes only (the porch ceilings: under a hole in the porch roof the upper eave is no top)."""
    if lo:
        x, y = np.asarray(x, float), np.asarray(y, float)
        top, cs = _roof_top([p for p in planes if p.get('lo')], x, y)
        miss = np.isnan(top)
        if lo == 1 and miss.any():
            top[miss], cs[miss] = _roof_top(planes, x[miss], y[miss])
        return top, cs
    top = np.full(np.shape(x), np.nan)
    cs = np.ones(np.shape(x))
    for p in planes:
        a, b, c = p['abc']
        R = p['ring']
        m = (x >= R[:, 0].min() - 1e-6) & (x <= R[:, 0].max() + 1e-6) & (y >= R[:, 1].min() - 1e-6) & (y <= R[:, 1].max() + 1e-6)
        if not m.any():
            continue
        ins = np.zeros(np.shape(x), bool)
        ins[m] = _inside_ring(R, x[m], y[m])
        z = a * x + b * y + c
        up = ins & ~(z <= top)                          # nan compares false: the first plane always wins
        top[up] = z[up]
        cs[up] = p['cos']
    return top, cs


def _extrude(d2, dz):
    out = np.hypot(np.maximum(d2, 0), np.maximum(dz, 0))
    return out + np.minimum(np.maximum(d2, dz), 0)


def _sd_column(col, planes, P, fallback):
    d2, q = _sd_poly(col['rings'], P[:, :2])
    # the roof over the point (inside) or over its nearest boundary point nudged 5 cm inward (outside)
    xy = P[:, :2].copy()
    out = d2 > 0
    if out.any():
        v = q[out] - P[out, :2]
        L = np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1e-9)
        xy[out] = q[out] + v / L * 0.05
    top, cs = _roof_top(planes, xy[:, 0], xy[:, 1], lo=col.get('lo', 0))
    miss = np.isnan(top)
    if miss.any():
        top[miss] = (_bilinear(col['top'], xy[miss, 0], xy[miss, 1]) if 'top' in col
                     else col['ztop'] if 'ztop' in col else fallback)
        cs[miss] = 1.0
    dz = np.maximum(col['zlo'] - P[:, 2], (P[:, 2] - top) * cs)
    return _extrude(d2, dz)


def _sd_slab(p, P):
    d2, _ = _sd_poly([p['ring']], P[:, :2])
    a, b, c = p['abc']
    zc = a * P[:, 0] + b * P[:, 1] + c
    mid = zc + (PAD_TOP - p['t'] - PAD_BOT) / 2
    half = (p['t'] + PAD_TOP + PAD_BOT) / 2
    dz = (np.abs(P[:, 2] - mid) - half) * p['cos']
    return _extrude(d2, dz)


def sd_house(S, P, cap=CAP):
    P = np.asarray(P, float).reshape(-1, 3)
    d = np.full(len(P), cap)
    fb = max(float(np.max(p['abc'][0] * p['ring'][:, 0] + p['abc'][1] * p['ring'][:, 1] + p['abc'][2]))
             for p in S['planes'])
    for col in S['rooms'] + S['ceilings']:
        d = np.minimum(d, _sd_column(col, S['planes'], P, fb))
    for p in S['planes']:
        d = np.minimum(d, _sd_slab(p, P))
    return d


def sd_boxes(B, P, cap=CAP):
    """B: (m, 8) rows cx, cy, ux, uy, hx, hy, z0, z1."""
    P = np.asarray(P, float).reshape(-1, 3)
    d = np.full(len(P), cap)
    for cx, cy, ux, uy, hx, hy, z0, z1 in B:
        dx, dy = P[:, 0] - cx, P[:, 1] - cy
        qx = np.abs(dx * ux + dy * uy) - hx
        qy = np.abs(-dx * uy + dy * ux) - hy
        qz = np.abs(P[:, 2] - (z0 + z1) / 2) - (z1 - z0) / 2
        o = np.sqrt(np.maximum(qx, 0) ** 2 + np.maximum(qy, 0) ** 2 + np.maximum(qz, 0) ** 2)
        d = np.minimum(d, o + np.minimum(np.maximum(np.maximum(qx, qy), qz), 0))
    return d


def terrain_z(T, x, y):
    """The terrain field: the fine grid over the lot; outside it the far grid (and the fine grid's edge falling at the
    slope limit, so the two meet without a step down)."""
    x, y = np.asarray(x, float), np.asarray(y, float)
    z = _bilinear(T, x, y)
    F = T.get('far')
    if F is None:
        return z
    xa, xb = T['x0'] + 0.5 * T['dx'], T['x0'] + (T['nx'] - 0.5) * T['dx']
    ya, yb = T['y0'] + 0.5 * T['dx'], T['y0'] + (T['ny'] - 0.5) * T['dx']
    out = np.hypot(np.maximum(np.maximum(xa - x, x - xb), 0), np.maximum(np.maximum(ya - y, y - yb), 0))
    return np.where(out > 0, np.maximum(z - TERRAIN_SLOPE * out, _bilinear(F, x, y)), z)


def sdf(N, P):
    """The viewer's distance (nav.js dist) for world points P (n, 3): N = the dict meta() builds (with arrays)."""
    P = np.asarray(P, float).reshape(-1, 3)
    d = sd_house(N['house'], P)
    if len(N['boxes']):
        d = np.minimum(d, sd_boxes(N['boxes'], P))
    if N['terrain'] is not None:
        d = np.minimum(d, (P[:, 2] - terrain_z(N['terrain'], P[:, 0], P[:, 1])) * TERRAIN_K)
    return d


# ---------------------------------------------------------------------------------------------------------------------
# boxes and terrain from the built parts
# ---------------------------------------------------------------------------------------------------------------------
def _components(m):
    """Connected pieces of one material mesh (vertices welded by position): [(vertices (k, 3), triangles (f, 3, 3))]."""
    V = np.round(m.V, 4)
    u, inv = np.unique(V, axis=0, return_inverse=True)
    F = inv.reshape(-1)[m.F]
    n = len(u)
    r = np.r_[F[:, 0], F[:, 1], F[:, 2]]
    c = np.r_[F[:, 1], F[:, 2], F[:, 0]]
    k, lab = connected_components(coo_matrix((np.ones(len(r)), (r, c)), shape=(n, n)), directed=False)
    vo = np.argsort(lab, kind='stable')
    vs = np.split(vo, np.cumsum(np.bincount(lab, minlength=k))[:-1])
    fl = lab[F[:, 0]]
    fo = np.argsort(fl, kind='stable')
    fs = np.split(fo, np.cumsum(np.bincount(fl, minlength=k))[:-1])
    return [(u[vi], u[F[fi]]) for vi, fi in zip(vs, fs)]


def _obb(P):
    """Minimum-area plan rectangle of points P (k, 3) with their z range: cx, cy, ux, uy, hx, hy, z0, z1."""
    Q = P[:, :2]
    try:
        H = Q[ConvexHull(Q).vertices]
    except Exception:                                # degenerate (a line in plan): its extent along the line
        H = Q
    best = None
    for i in range(len(H)):
        e = H[(i + 1) % len(H)] - H[i]
        L = float(np.hypot(*e))
        if L < 1e-6:
            continue
        u = e / L
        v = np.array([-u[1], u[0]])
        a, b = H @ u, H @ v
        A = (a.max() - a.min()) * (b.max() - b.min())
        if best is None or A < best[0] - 1e-9:
            best = (A, u, a.min(), a.max(), b.min(), b.max())
    if best is None:
        u, a0, a1, b0, b1 = np.array([1.0, 0.0]), Q[:, 0].min(), Q[:, 0].max(), Q[:, 1].min(), Q[:, 1].max()
    else:
        _, u, a0, a1, b0, b1 = best
    v = np.array([-u[1], u[0]])
    cc = u * (a0 + a1) / 2 + v * (b0 + b1) / 2
    return [cc[0], cc[1], u[0], u[1], max((a1 - a0) / 2, 0.01), max((b1 - b0) / 2, 0.01), P[:, 2].min(), P[:, 2].max()]


def _surface_points(T, step=0.1):
    """Points on triangles T (m, 3, 3) on a barycentric lattice <= step apart."""
    e = np.max(np.linalg.norm(T - np.roll(T, 1, 1), axis=2), axis=1)
    k = np.clip(np.ceil(e / step).astype(int), 1, 64)
    out = []
    for kk in np.unique(k):
        ii, jj = np.meshgrid(np.arange(kk + 1), np.arange(kk + 1))
        m = ii + jj <= kk
        w = np.c_[ii[m], jj[m]] / kk
        W = np.c_[1 - w.sum(1), w]
        out.append(np.einsum('qa,mad->mqd', W, T[k == kk]).reshape(-1, 3))
    return np.vstack(out)


def _fill(Q, box):
    """How much of a box its piece fills: per 0.2 m plan cell (in the box's frame) the piece's own z range, summed,
    over the box's volume (a beam, a post, a railing ~1; a hip cap up the roof, an L of beams, a table top over its
    legs well under 1)."""
    cx, cy, ux, uy, hx, hy, z0, z1 = box
    a = (Q[:, 0] - cx) * ux + (Q[:, 1] - cy) * uy
    b = -(Q[:, 0] - cx) * uy + (Q[:, 1] - cy) * ux
    i = np.floor((a + hx) / 0.2).astype(int)
    j = np.floor((b + hy) / 0.2).astype(int)
    key = i * 100000 + j
    order = np.argsort(key, kind='stable')
    k, z = key[order], Q[order, 2]
    cut = np.r_[0, np.nonzero(np.diff(k))[0] + 1, len(k)]
    zr = np.maximum.reduceat(z, cut[:-1]) - np.minimum.reduceat(z, cut[:-1]) + 0.05
    vol = max(2 * hx, 0.2) * max(2 * hy, 0.2) * (z1 - z0 + 0.05)
    return float(zr.sum() * 0.04 / vol)


def _fit(Q, depth=0):
    """Boxes round the points Q of one piece: one box where it fills it (FILL_MIN), else the piece halved along the
    box's longer plan axis, again (a long sloped piece -- a hip cap, a conduit up the roof, a slide, a stringer -- and
    an L of beams in pieces: one box round it would stand a fin / a block of air over the roof, under the slide or
    inside the porch)."""
    box = _obb(Q)
    if depth >= SPLIT_DEPTH or max(box[4], box[5]) < SPLIT_LEN or len(Q) < 8 or _fill(Q, box) >= FILL_MIN:
        return [box]
    cx, cy, ux, uy, hx, hy = box[:6]
    if hy > hx:
        ux, uy = -uy, ux
    s = (Q[:, 0] - cx) * ux + (Q[:, 1] - cy) * uy
    m = 0.5 * (s.min() + s.max())
    lo, hi = Q[s <= m + 0.02], Q[s >= m - 0.02]
    if len(lo) < 2 or len(hi) < 2 or len(lo) == len(Q) or len(hi) == len(Q):
        return [box]
    return _fit(lo, depth + 1) + _fit(hi, depth + 1)


def _boxes_of(P, T):
    """Boxes round one connected piece (its vertices P, triangles T)."""
    box = _obb(P)
    if max(box[4], box[5]) < SPLIT_LEN:
        return [box]
    return _fit(np.vstack([P, _surface_points(T)]))


def boxes(parts, S):
    rows = []
    for p in parts:
        house = p.name == 'house'
        if not (house or p.name.startswith(BOX_PARTS)):
            continue
        if house:
            # walls, windows, roofs, the ceiling lie inside / on the solids above, floors and steps in the terrain field:
            # the triangles that do not (all three corners and the centre within 0.12 m of a solid) are boxed -- the
            # porch columns, beams, railings, the balcony, the gable's frieze beam (a whole welded piece dropped when
            # 85 % of it lay on the solids had left that beam out: the camera came within 0.04 m of it)
            comps = []
            for m in p.geo.meshes():
                T = m.V[m.F]
                T = T[T[:, :, 2].max(1) >= LOW]
                if not len(T):
                    continue
                Q = np.concatenate([T, T.mean(1, keepdims=True)], 1).reshape(-1, 3)
                d = sd_house(S, Q, cap=1.0).reshape(-1, 4)
                T = T[(d >= 0.12).any(1)]
                if len(T):
                    V = T.reshape(-1, 3)
                    from model.kit import Mesh
                    comps += [C for C in _components(Mesh(m.mat, V, None, None, np.arange(len(V)).reshape(-1, 3)))
                              if len(C[0]) >= 2]
        else:
            comps = [C for m in p.geo.meshes() for C in _components(m) if len(C[0]) >= 2]
        for P, T in comps:
            rows += _boxes_of(P, T)
    return np.array(rows, float).reshape(-1, 8)


def _scatter(tri, x0, y0, nx, ny, Z, cell=CELL):
    """Highest point of triangles tri (m, 3, 3) per cell: points on a barycentric lattice <= cell / 3 apart."""
    e = np.max(np.linalg.norm(tri - np.roll(tri, 1, 1), axis=2), axis=1)
    k = np.clip(np.ceil(e / (cell / 3)).astype(int), 1, 64)
    for kk in np.unique(k):
        T = tri[k == kk]
        ii, jj = np.meshgrid(np.arange(kk + 1), np.arange(kk + 1))
        m = ii + jj <= kk
        w = np.c_[ii[m], jj[m]] / kk
        W = np.c_[1 - w.sum(1), w]                                   # (q, 3)
        for a in range(0, len(T), 20000):
            pts = np.einsum('qa,mad->mqd', W, T[a:a + 20000]).reshape(-1, 3)
            j = np.floor((pts[:, 0] - x0) / cell).astype(int)
            i = np.floor((pts[:, 1] - y0) / cell).astype(int)
            ok = (i >= 0) & (i < ny) & (j >= 0) & (j < nx)
            np.maximum.at(Z, (i[ok], j[ok]), pts[ok, 2])


def _raster_big(tri, x0, y0, nx, ny, Z, cell):
    """Triangles larger than a cell (ground_far's 40 m ring and its 900 m frame) evaluated at every cell's centre and
    corners inside them: the lattice of _scatter is capped at 64 steps a side and leaves such cells empty."""
    e = np.max(np.linalg.norm(tri - np.roll(tri, 1, 1), axis=2), axis=1)
    off = np.array([(0.5, 0.5), (0, 0), (1, 0), (0, 1), (1, 1)]) * cell
    for T in tri[e > cell]:
        a, b, c = T
        j0 = max(int(np.floor((T[:, 0].min() - x0) / cell)) - 1, 0)
        j1 = min(int(np.floor((T[:, 0].max() - x0) / cell)) + 1, nx - 1)
        i0 = max(int(np.floor((T[:, 1].min() - y0) / cell)) - 1, 0)
        i1 = min(int(np.floor((T[:, 1].max() - y0) / cell)) + 1, ny - 1)
        if j1 < j0 or i1 < i0:
            continue
        J, I = np.meshgrid(np.arange(j0, j1 + 1), np.arange(i0, i1 + 1))
        v0, v1 = b[:2] - a[:2], c[:2] - a[:2]
        den = v0[0] * v1[1] - v1[0] * v0[1]
        if abs(den) < 1e-12:
            continue
        for ox, oy in off:
            px = x0 + J * cell + ox - a[0]
            py = y0 + I * cell + oy - a[1]
            u = (px * v1[1] - v1[0] * py) / den
            v = (v0[0] * py - px * v0[1]) / den
            m = (u >= -1e-9) & (v >= -1e-9) & (u + v <= 1 + 1e-9)
            if m.any():
                z = a[2] + u * (b[2] - a[2]) + v * (c[2] - a[2])
                np.maximum.at(Z, (I[m], J[m]), z[m])


def _field(Z, cell, extra=None):
    """Empty cells take the nearest cell's height (then, where given, the higher of that and `extra`), then a one-cell
    dilation and the slope limit (a lower bound)."""
    miss = ~np.isfinite(Z)
    if miss.all():
        return None
    if miss.any():
        idx = ndimage.distance_transform_edt(miss, return_distances=False, return_indices=True)
        Z = Z[idx[0], idx[1]]
    if extra is not None:
        Z = np.fmax(Z, extra)
    Z = ndimage.maximum_filter(Z, size=3, mode='nearest')
    ny, nx = Z.shape
    s = TERRAIN_SLOPE * cell
    for _ in range(400):
        Zp = np.pad(Z, 1, mode='edge')
        cand = Z.copy()
        for di in (-1, 0, 1):
            for dj in (-1, 0, 1):
                if di or dj:
                    sh = Zp[1 + di:1 + di + ny, 1 + dj:1 + dj + nx]
                    cand = np.maximum(cand, sh - s * np.hypot(di, dj))
        if np.all(cand <= Z + 1e-6):
            break
        Z = cand
    return Z


def _far_backdrop(X, Y):
    """The backdrop's far terrain (zone backdrop: the viewer ray-marches the same law) where it stands, else nan."""
    try:
        from model.zones import backdrop as BD
        r = np.hypot(X - BD.CX, Y - BD.CY)
        z = np.full(X.shape, np.nan)
        m = r >= BD.RS - 4
        if m.any():
            z[m] = BD.terrain(X[m], Y[m])
        return z
    except Exception as e:                                          # noqa: BLE001
        print('nav: no far terrain from the backdrop (%s)' % e)
        return np.full(X.shape, np.nan)


def terrain(parts):
    tris, base = [], []
    for p in parts:
        if p.name in TERRAIN_PARTS:
            for m in p.geo.meshes():
                tris.append(m.V[m.F])
                if p.name == 'ground_terrain':
                    base.append(m.V)
        elif p.name == 'house':                                     # the porch / patio floors, steps and stoops
            for m in p.geo.meshes():
                T = m.V[m.F]
                nz = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0])
                up = (nz[:, 2] > 0.5 * np.linalg.norm(nz, axis=1)) & (T[:, :, 2].max(1) < LOW)
                tris.append(T[up])
    if not base:
        return None
    B = np.vstack(base)
    tri = np.vstack(tris)
    x0, y0 = np.floor(B[:, 0].min()), np.floor(B[:, 1].min())
    nx = int(np.ceil((B[:, 0].max() - x0) / CELL)) + 1
    ny = int(np.ceil((B[:, 1].max() - y0) / CELL)) + 1
    Z = np.full((ny, nx), -np.inf)
    _scatter(tri, x0, y0, nx, ny, Z)
    _raster_big(tri, x0, y0, nx, ny, Z, CELL)
    Z = _field(Z, CELL)
    if Z is None:
        return None
    Zc = np.round(Z * 100).astype(np.int16)
    out = dict(x0=float(x0), y0=float(y0), dx=CELL, nx=nx, ny=ny, z=Zc / 100.0, zc=Zc)
    # the far grid: the camera may pan its target to the pan clamp and stand 220 m from it (ground_far's ring and flat,
    # the street, the backdrop's far terrain); beyond the fine grid's edge (-0.97 m there) it had gone 0.2 m under the
    # visible ground
    fx0 = np.floor((x0 - FAR_REACH) / FAR_CELL) * FAR_CELL
    fy0 = np.floor((y0 - FAR_REACH) / FAR_CELL) * FAR_CELL
    fnx = int(np.ceil((x0 + nx * CELL + FAR_REACH - fx0) / FAR_CELL)) + 1
    fny = int(np.ceil((y0 + ny * CELL + FAR_REACH - fy0) / FAR_CELL)) + 1
    F = np.full((fny, fnx), -np.inf)
    _scatter(tri, fx0, fy0, fnx, fny, F, FAR_CELL)
    _raster_big(tri, fx0, fy0, fnx, fny, F, FAR_CELL)
    X, Y = np.meshgrid(fx0 + (np.arange(fnx) + 0.5) * FAR_CELL, fy0 + (np.arange(fny) + 0.5) * FAR_CELL)
    zb = _far_backdrop(X, Y)
    for dx, dy in ((0, 0), (-0.5, -0.5), (0.5, -0.5), (-0.5, 0.5), (0.5, 0.5)):    # its highest point in the cell
        if dx or dy:
            zb = np.fmax(zb, _far_backdrop(X + dx * FAR_CELL, Y + dy * FAR_CELL))
    F = _field(F, FAR_CELL, extra=zb)
    if F is not None:
        Fc = np.round(F * 100).astype(np.int16)
        out['far'] = dict(x0=float(fx0), y0=float(fy0), dx=FAR_CELL, nx=fnx, ny=fny, z=Fc / 100.0, zc=Fc)
    return out


# ---------------------------------------------------------------------------------------------------------------------
# the meta
# ---------------------------------------------------------------------------------------------------------------------
def trunks(parts, T):
    """Boxes round the tree trunks, stems and low limbs (TRUNK_PARTS / TRUNK_MAT pieces that start within TRUNK_LOW
    of the terrain T): the camera had flown through trunks at eye height (the planting had no solids)."""
    rows = []
    if T is None:
        return rows
    for p in parts:
        if not p.name.startswith(TRUNK_PARTS):
            continue
        for m in p.geo.meshes():
            if not str(m.mat).startswith(TRUNK_MAT):
                continue
            for P, Tr in _components(m):
                if len(P) < 3:
                    continue
                c = P.mean(0)
                if P[:, 2].min() > float(terrain_z(T, c[0], c[1])) + TRUNK_LOW or np.ptp(P, axis=0).max() < TRUNK_MIN[1]:
                    continue
                b = _obb(P)
                if max(b[4], b[5]) < TRUNK_MIN[0]:
                    continue
                rows += _boxes_of(P, Tr)
    return rows


def build(parts):
    S = house_solids()
    T = terrain(parts)
    B = boxes(parts, S)
    tb = np.array(trunks(parts, T), float).reshape(-1, 8)
    return dict(house=S, boxes=np.vstack([B, tb]) if len(tb) else B, terrain=T, n_trunk=len(tb))


def _flat(R, nd=3):
    return [round(float(v), nd) for v in np.asarray(R, float).reshape(-1)]


def _grid_out(G):
    """A raster for the meta: origin, cell, size and its heights as int16 centimetres (base64)."""
    zc = G['zc'] if 'zc' in G else np.round(np.asarray(G['z']) * 100).astype(np.int16)
    return dict(x0=G['x0'], y0=G['y0'], dx=G['dx'], nx=G['nx'], ny=G['ny'],
                z=base64.b64encode(np.asarray(zc).astype('<i2').tobytes()).decode('ascii'))


def _grid_in(t):
    z = np.frombuffer(base64.b64decode(t['z']), '<i2').reshape(t['ny'], t['nx']) / 100.0
    return dict(x0=t['x0'], y0=t['y0'], dx=t['dx'], nx=t['nx'], ny=t['ny'], z=z)


def _col_out(c):
    out = dict(name=c['name'], zlo=c['zlo'], rings=[_flat(R) for R in c['rings']], lo=int(c.get('lo', 0)))
    if 'top' in c:
        out['top'] = _grid_out(c['top'])
    if 'ztop' in c:
        out['ztop'] = round(c['ztop'], 3)
    return out


def _col_in(c):
    out = dict(name=c['name'], zlo=c['zlo'], rings=[np.array(R).reshape(-1, 2) for R in c['rings']],
               lo=int(c.get('lo', 0)))
    if 'top' in c:
        out['top'] = _grid_in(c['top'])
    if 'ztop' in c:
        out['ztop'] = c['ztop']
    return out


def to_meta(N):
    S = N['house']
    out = dict(v=1, margin=MARGIN, cap=CAP, padTop=PAD_TOP, padBot=PAD_BOT, terrainK=float(TERRAIN_K),
               terrainSlope=TERRAIN_SLOPE,
               rooms=[_col_out(c) for c in S['rooms']], ceilings=[_col_out(c) for c in S['ceilings']],
               planes=[dict(name=p['name'], ring=_flat(p['ring']), abc=[round(v, 6) for v in p['abc']], t=p['t'],
                            cos=round(p['cos'], 5), lo=int(p.get('lo', False))) for p in S['planes']],
               boxes=_flat(N['boxes'], 3))
    T = N['terrain']
    if T is not None:
        out['terrain'] = _grid_out(T)
        if 'far' in T:
            out['terrain']['far'] = _grid_out(T['far'])
    return out


def from_meta(M):
    """The dict sdf() takes, read back from the meta (tests)."""
    S = dict(rooms=[_col_in(c) for c in M['rooms']], ceilings=[_col_in(c) for c in M['ceilings']],
             planes=[dict(name=p['name'], ring=np.array(p['ring']).reshape(-1, 2), abc=tuple(p['abc']), t=p['t'],
                          cos=p['cos'], lo=bool(p.get('lo', 0))) for p in M['planes']])
    T = None
    if 'terrain' in M:
        T = _grid_in(M['terrain'])
        if 'far' in M['terrain']:
            T['far'] = _grid_in(M['terrain']['far'])
    return dict(house=S, boxes=np.array(M['boxes'], float).reshape(-1, 8), terrain=T)


def meta(parts, cams=None, views=None):
    """model/build.py: the 'nav' entry of the meta.  Prints the named views / photo cameras that start inside the
    margin (the viewer leaves a view as it is until the user moves it, then eases it out).  Never fails the build: on
    an error it prints it and returns None (the viewer then has no limits)."""
    try:
        return _meta(parts, cams, views)
    except Exception as e:                                          # noqa: BLE001
        import traceback
        traceback.print_exc()
        print('nav: FAILED (%s) -- the meta has no camera limits' % e)
        return None


def _meta(parts, cams, views):
    import time
    t0 = time.time()
    N = build(parts)
    M = to_meta(N)
    starts = {}
    for k, v in (views or {}).items():
        starts['view ' + k] = v['pos']
    for k, c in (cams or {}).items():
        starts[k] = c['C']
    if starts:
        P = np.array(list(starts.values()), float)
        d = sdf(N, P)
        bad = [(k, float(x)) for k, x in zip(starts, d) if x < MARGIN]
        for k, x in bad:
            print('nav: %s starts %.2f m from a solid (margin %.2f)' % (k, x, MARGIN))
    T = N['terrain']
    print('nav: %d room rings, %d roof planes, %d boxes (%d round trunks / limbs), terrain %s, far %s (%.1f s)' % (
        sum(len(c['rings']) for c in N['house']['rooms']), len(N['house']['planes']), len(N['boxes']), N.get('n_trunk', 0),
        'none' if T is None else '%d x %d' % (T['nx'], T['ny']),
        'none' if T is None or 'far' not in T else '%d x %d' % (T['far']['nx'], T['far']['ny']), time.time() - t0))
    return M
