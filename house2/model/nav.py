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
BOX_PARTS = ('yard_', 'chimneys', 'solar', 'roof_vents', 'skylights', 'gutters')
TERRAIN_PARTS = ('ground_terrain', 'ground_steps', 'ground_walls', 'ground_details', 'pool_shell', 'pool_water')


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
        pl.append(dict(name=rp.name, ring=np.asarray(rp.xy, float), abc=(a, b, c), t=float(rp.t),
                       cos=float(1.0 / np.sqrt(1.0 + a * a + b * b))))
    return dict(rooms=rooms, ceilings=ceilings, planes=pl)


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


def _roof_top(planes, x, y):
    """Highest roof plane over plan points (x, y) and its cos(pitch); nan where none covers."""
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
    top, cs = _roof_top(planes, xy[:, 0], xy[:, 1])
    miss = np.isnan(top)
    top[miss], cs[miss] = fallback, 1.0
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
    x, y = np.asarray(x, float), np.asarray(y, float)
    fx = np.clip((x - T['x0']) / T['dx'] - 0.5, 0, T['nx'] - 1.001)
    fy = np.clip((y - T['y0']) / T['dx'] - 0.5, 0, T['ny'] - 1.001)
    i, j = fy.astype(int), fx.astype(int)
    ty, tx = fy - i, fx - j
    Z = T['z']
    return (Z[i, j] * (1 - tx) * (1 - ty) + Z[i, j + 1] * tx * (1 - ty) + Z[i + 1, j] * (1 - tx) * ty
            + Z[i + 1, j + 1] * tx * ty)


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
    """Connected pieces of one material mesh (vertices welded by position): [(vertices (k, 3), faces)]."""
    V = np.round(m.V, 4)
    u, inv = np.unique(V, axis=0, return_inverse=True)
    F = inv.reshape(-1)[m.F]
    n = len(u)
    r = np.r_[F[:, 0], F[:, 1], F[:, 2]]
    c = np.r_[F[:, 1], F[:, 2], F[:, 0]]
    k, lab = connected_components(coo_matrix((np.ones(len(r)), (r, c)), shape=(n, n)), directed=False)
    return [u[lab == i] for i in range(k)]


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


def boxes(parts, S):
    rows = []
    for p in parts:
        house = p.name == 'house'
        if not (house or p.name.startswith(BOX_PARTS)):
            continue
        comps = [P for m in p.geo.meshes() for P in _components(m) if len(P) >= 2]
        if house:
            comps = [P for P in comps if P[:, 2].max() >= LOW]          # floors, steps: the terrain field
            if comps:                       # walls, windows, roofs, the ceiling: inside / on the solids above
                d = sd_house(S, np.vstack(comps), cap=1.0)
                cut = np.cumsum([len(P) for P in comps])[:-1]
                comps = [P for P, dd in zip(comps, np.split(d, cut)) if np.mean(dd < 0.12) <= 0.85]
        rows += [_obb(P) for P in comps]
    return np.array(rows, float).reshape(-1, 8)


def _scatter(tri, x0, y0, nx, ny, Z):
    """Highest point of triangles tri (m, 3, 3) per CELL: points on a barycentric lattice <= CELL / 3 apart."""
    e = np.max(np.linalg.norm(tri - np.roll(tri, 1, 1), axis=2), axis=1)
    k = np.clip(np.ceil(e / (CELL / 3)).astype(int), 1, 64)
    for kk in np.unique(k):
        T = tri[k == kk]
        ii, jj = np.meshgrid(np.arange(kk + 1), np.arange(kk + 1))
        m = ii + jj <= kk
        w = np.c_[ii[m], jj[m]] / kk
        W = np.c_[1 - w.sum(1), w]                                   # (q, 3)
        pts = np.einsum('qa,mad->mqd', W, T).reshape(-1, 3)
        j = np.floor((pts[:, 0] - x0) / CELL).astype(int)
        i = np.floor((pts[:, 1] - y0) / CELL).astype(int)
        ok = (i >= 0) & (i < ny) & (j >= 0) & (j < nx)
        np.maximum.at(Z, (i[ok], j[ok]), pts[ok, 2])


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
    x0, y0 = np.floor(B[:, 0].min()), np.floor(B[:, 1].min())
    nx = int(np.ceil((B[:, 0].max() - x0) / CELL)) + 1
    ny = int(np.ceil((B[:, 1].max() - y0) / CELL)) + 1
    Z = np.full((ny, nx), -np.inf)
    _scatter(np.vstack(tris), x0, y0, nx, ny, Z)
    miss = ~np.isfinite(Z)
    if miss.all():
        return None
    if miss.any():                                                  # empty cells: the nearest cell's height
        idx = ndimage.distance_transform_edt(miss, return_distances=False, return_indices=True)
        Z = Z[idx[0], idx[1]]
    Z = ndimage.maximum_filter(Z, size=3, mode='nearest')
    # slope limit: Z(c) >= Z(c') - s |c - c'| (8-neighbour passes until nothing rises)
    s = TERRAIN_SLOPE * CELL
    for _ in range(200):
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
    Zc = np.round(Z * 100).astype(np.int16)
    return dict(x0=float(x0), y0=float(y0), dx=CELL, nx=nx, ny=ny, z=Zc / 100.0, zc=Zc)


# ---------------------------------------------------------------------------------------------------------------------
# the meta
# ---------------------------------------------------------------------------------------------------------------------
def build(parts):
    S = house_solids()
    return dict(house=S, boxes=boxes(parts, S), terrain=terrain(parts))


def _flat(R, nd=3):
    return [round(float(v), nd) for v in np.asarray(R, float).reshape(-1)]


def to_meta(N):
    S = N['house']
    out = dict(v=1, margin=MARGIN, cap=CAP, padTop=PAD_TOP, padBot=PAD_BOT, terrainK=float(TERRAIN_K),
               rooms=[dict(name=c['name'], zlo=c['zlo'], rings=[_flat(R) for R in c['rings']]) for c in S['rooms']],
               ceilings=[dict(name=c['name'], zlo=c['zlo'], rings=[_flat(R) for R in c['rings']]) for c in S['ceilings']],
               planes=[dict(name=p['name'], ring=_flat(p['ring']), abc=[round(v, 6) for v in p['abc']], t=p['t'],
                            cos=round(p['cos'], 5)) for p in S['planes']],
               boxes=_flat(N['boxes'], 3))
    T = N['terrain']
    if T is not None:
        out['terrain'] = dict(x0=T['x0'], y0=T['y0'], dx=T['dx'], nx=T['nx'], ny=T['ny'],
                              z=base64.b64encode(T['zc'].astype('<i2').tobytes()).decode('ascii'))
    return out


def from_meta(M):
    """The dict sdf() takes, read back from the meta (tests)."""
    S = dict(rooms=[dict(name=c['name'], zlo=c['zlo'], rings=[np.array(R).reshape(-1, 2) for R in c['rings']])
                    for c in M['rooms']],
             ceilings=[dict(name=c['name'], zlo=c['zlo'], rings=[np.array(R).reshape(-1, 2) for R in c['rings']])
                       for c in M['ceilings']],
             planes=[dict(name=p['name'], ring=np.array(p['ring']).reshape(-1, 2), abc=tuple(p['abc']), t=p['t'],
                          cos=p['cos']) for p in M['planes']])
    T = None
    if 'terrain' in M:
        t = M['terrain']
        z = np.frombuffer(base64.b64decode(t['z']), '<i2').reshape(t['ny'], t['nx']) / 100.0
        T = dict(x0=t['x0'], y0=t['y0'], dx=t['dx'], nx=t['nx'], ny=t['ny'], z=z)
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
    print('nav: %d room rings, %d roof planes, %d boxes, terrain %s (%.1f s)' % (
        sum(len(c['rings']) for c in N['house']['rooms']), len(N['house']['planes']), len(N['boxes']),
        'none' if N['terrain'] is None else '%d x %d' % (N['terrain']['nx'], N['terrain']['ny']), time.time() - t0))
    return M
