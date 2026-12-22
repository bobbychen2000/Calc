"""
How a folding leg fits into its aeroplane: the lower skin round it, the opening and its doors, the well, the folding brace, and a check of all of it over the whole travel.

THE RULE FOR A DOOR ON THE LEG.  A plate that lies in the skin while the gear is up, G metres under the retraction bearing, turns with the leg round that bearing.  With the leg down it stands G metres outboard of the leg,
and on the way it goes through the skin's level at every distance up to G tan(angle / 2) outboard of the bearing.  So (1) the skin must come close to the bearing at the leg, although it lies deeper under the folded
wheels: `under()`;  (2) the opening must reach G + the thickness outboard of the bearing;  (3) rods must hold the plate to the leg;  (4) what is left of the opening outboard of the bearing is shut by a door of its own,
hinged at the outer edge.  A plate at the depth of the wheels (0.6 m) stands 0.6 m beside the leg and cuts through the wing.

Model axes; `swing` angles as a pivot's: degrees about an axis, 0 = gear down.
"""
from __future__ import annotations

import numpy as np

from lib import gear as G
from lib.details import rbox
from lib.kernel import Bag, Mesh, planar_cap, rotation_about
from lib.surf import Surf, cut, refine
from lib.verify import crossings

A = np.array


# ------------------------------------------------------------------------------------------------ the skin
def ramp(t, a=0.25, b=0.10):
    """0 .. 1 with a straight middle and round ends (share a at the start, b at the end)."""
    t, m = np.clip(t, 0.0, 1.0), 1.0 / (1.0 - 0.5 * (a + b))
    return np.where(t < a, m * t * t / (2 * a), np.where(t > 1 - b, 1 - m * (1 - t) ** 2 / (2 * b), m * (t - 0.5 * a)))


def under(z_leg, z_wheels, y_leg, y_wheels, xlim, ylim):
    """Lower skin of a wing root: z_leg from y = -y_leg outward, z_wheels from y = -y_wheels inward (the belly fairing), a ramp between.  -> Surf over (x, y), its outside down"""
    z = lambda y: z_leg + (z_wheels - z_leg) * ramp((-y - y_leg) / max(y_wheels - y_leg, 1e-6))
    S = Surf(lambda uv: np.stack([uv[:, 0], uv[:, 1], z(uv[:, 1])], 1), sign=-1.0, ulim=tuple(xlim), vlim=tuple(ylim))
    S.z = lambda y: z(np.asarray(y, float))
    return S


def sheet(S, opening, pad=(0.35, 0.35, 0.35, 1.30)):
    """The skin round an opening (margins fore, aft, port, starboard in metres) with the hole cut out.  -> Mesh"""
    lo, hi = opening.lo - [pad[0], pad[2]], opening.hi + [pad[1], pad[3]]
    m = S.grid(np.linspace(lo[0], hi[0], 25), np.linspace(lo[1], hi[1], 41))
    g = S.metric(lambda Q: opening.sdf(Q[:, 0], Q[:, 1]))
    m = cut(S, refine(S, m, [(g, 0.03)], levels=4), g)[1]
    return Mesh(m.V, m.F, m.N)


def well(S, opening, roof, liner="gear_bay", frame=0.03, crease=0.8):
    """Liner over an opening: walls that stand exactly on its outline, a flat roof at the height `roof`, two frames across it.  (lib.gear.well() takes its walls from the rim of a cut mesh, a few millimetres off in the
    corners, and rounds the shading of sharp ones.)  -> Bag"""
    P = opening.pts if np.sum(opening.pts[:, 0] * np.roll(opening.pts[:, 1], -1) - np.roll(opening.pts[:, 0], -1) * opening.pts[:, 1]) > 0 else opening.pts[::-1]
    P = P[np.linalg.norm(P - np.roll(P, 1, 0), axis=1) > 1e-6]
    E = np.roll(P, -1, 0) - P
    n = np.stack([-E[:, 1], E[:, 0]], 1) / np.linalg.norm(E, axis=1)[:, None]                                  # of each piece of wall, into the well (outline counter-clockwise)
    V, N, F = [], [], []
    for i in range(len(P)):
        ends = [n[i] + n[j] if n[i] @ n[j] > crease else n[i] for j in (i - 1, (i + 1) % len(P))]
        k = max(1, int(np.ceil(np.linalg.norm(E[i]) / 0.10)))                                                   # the skin may slope along a straight piece
        for a in range(k):
            q = P[i] + E[i] * np.array([[a / k], [(a + 1) / k]])
            z0 = S.P(q)[:, 2]
            o = len(V)
            V += [[*q[0], z0[0]], [*q[1], z0[1]], [*q[1], roof], [*q[0], roof]]
            m = [e / np.linalg.norm(e) for e in ends]
            w = [(1 - a / k) * m[0] + a / k * m[1], (1 - (a + 1) / k) * m[0] + (a + 1) / k * m[1]]
            N += [[*(v / np.linalg.norm(v)), 0.0] for v in (w[0], w[1], w[1], w[0])]
            F += [[o, o + 2, o + 1], [o, o + 3, o + 2]]
    b = Bag([(Mesh(A(V), A(F), A(N)), liner), (planar_cap(np.c_[P, np.full(len(P), roof)], (0, 0, -1.0)), liner)])
    for i in range(1, 3):
        x = opening.lo[0] + (opening.hi[0] - opening.lo[0]) * i / 3
        t = (x - P[:, 0]) / np.where(np.abs(E[:, 0]) < 1e-9, np.inf, E[:, 0])
        y = np.sort((P[:, 1] + t * E[:, 1])[(t >= 0) & (t < 1) & (np.abs(E[:, 0]) >= 1e-9)])
        if len(y) > 1:
            b.add(rbox([x, 0.5 * (y[0] + y[-1]), roof - 0.5 * frame], (0.012, y[-1] - y[0], frame), 0.002, None, 1), liner)
    return b


# ------------------------------------------------------------------------------------------------ the travel
def swing(V, T, axis, deg, n=25):
    """Points in n positions of the leg from down (0) to up (deg).  -> (n, len(V), 3)"""
    return np.stack([V @ (M := rotation_about(axis, np.radians(a), T))[:3, :3].T + M[:3, 3] for a in np.linspace(0.0, deg, n)])


def verts(bag):
    return np.vstack([m.V for m, _ in bag.meshes])


def lean(way, hinge, reach, clear=0.035):
    """How far past the vertical (deg) a door must open that hangs from `hinge` = (y, z) at the outer edge and is `reach` long, so that points `way` (n, 3) of a leg passing inboard of it stay `clear` metres away."""
    dy, dz = way[:, 1] - hinge[0], hinge[1] - way[:, 2]
    r = np.hypot(dy, dz)
    k = (dz > 0) & (r > 1.2 * clear) & (r < reach + clear)
    need = np.degrees(np.arctan2(dy[k], dz[k]) + np.arcsin(clear / r[k])) if k.any() else np.zeros(1)
    return float(np.clip(np.ceil(need.max()), 4.0, 85.0))


# ------------------------------------------------------------------------------------------------ the brace
def folding_brace(T, foot, fold, axis, deg, hold, off, over, spread=0.80):
    """Places a two-link brace that folds clear above the leg: it holds the leg `hold` metres down its line T -> foot, `off` metres from that line on the side the leg folds to (unit vector `fold`), and hangs on the
    airframe `spread` x hold to that side, `over` metres above the line of the folded leg.  The links are unequal by 0.8 of the shortest distance of their ends, which keeps the knee low; `bend` is the mean of the
    knee's sides over the travel, so that the knee never changes sides (lib.gear.solve_knee takes the side where knee @ bend > 0).  -> dict(P0, P1, L1, L2, bend, rise)"""
    T, foot, fold, z = A(T), A(foot), A(fold), A([0, 0, 1.0])
    u = (foot - T) / np.linalg.norm(foot - T)
    f = fold - (fold @ u) * u
    P1 = T + hold * u + off * f / np.linalg.norm(f)
    us = rotation_about(axis, np.radians(deg))[:3, :3] @ u                                                      # the leg's line when it is up
    P0 = T + spread * hold * fold + (spread * hold * us[2] / (us @ fold) + over) * z
    P0[0 if abs(fold[1]) > 0.5 else 1] = P1[0 if abs(fold[1]) > 0.5 else 1]                                     # both ends in one plane square to the axis
    way = swing(P1[None], T, axis, deg, 181)[:, 0] - P0
    D = np.linalg.norm(way, axis=1)
    total, diff = 1.004 * D[0], 0.8 * D.min()
    L1, L2 = 0.5 * (total - diff), 0.5 * (total + diff)
    side = np.cross(A(axis, float), way / D[:, None])
    side *= np.sign(side[-1] @ z)
    bend = side[0] / np.linalg.norm(side[0]) + side[-1] / np.linalg.norm(side[-1])
    bend /= np.linalg.norm(bend)
    if D.max() > D[0] + 1e-6 or (side @ bend).min() < 0.05:
        raise ValueError(f"brace: the links do not fold with the leg held {hold:.2f} m below its bearing")
    a = (L1 ** 2 - L2 ** 2 + D ** 2) / (2 * D)
    knee = P0 + way / D[:, None] * a[:, None] + side * np.sqrt(np.maximum(L1 ** 2 - a ** 2, 0.0))[:, None]
    return dict(P0=P0, P1=P1, L1=float(L1), L2=float(L2), bend=bend.tolist(), top=float(knee[:, 2].max()))


# ------------------------------------------------------------------------------------------------ the check
def _soup(meshes):
    T = [m.V[m.F] for m, mat in meshes if m.nf and not mat.startswith(("seam", "rivet_row"))]
    return np.concatenate(T) if T else np.zeros((0, 3, 3))


def faults(parts, steps=13, depth=0.0015):
    """Goes through the travel of a gear made by builders.gear_main or gear_nose and looks where solid things pass through each other: leg, wheels, brace and doors through the skin round the opening (it reaches 1.3 m
    outboard, also when skin=0) and through the walls and the roof of the well; doors through the leg, the wheels, the brace and each other; the brace through the leg, away from its lug.
    -> [(text, metres)], the worst place of each pair"""
    from . import gltf
    top = next(p for p in parts if p.pivot and p.pivot["kind"] == "gear")
    skin = top.info.get("skin")
    rb = top.info.get("lug", 0.0)
    worst = {}

    def look(a, b, X, Y, g, free=None):
        P, d = crossings(X, Y)
        if free is not None and len(P):
            k = np.linalg.norm(P - free[0], axis=1) > free[1]
            P, d = P[k], d[k]
        if len(d) and d.max() > max(depth, worst.get((a, b), (0,))[0]):
            i = int(d.argmax())
            worst[a, b] = (float(d[i]), g, P[i])
    turn = max([0.0] + [p.pivot.get("max_deg", 0.0) for p in parts if p.pivot and p.pivot["kind"] == "steer"])
    for state in [{"gear": float(g)} for g in np.linspace(1.0, 0.0, steps)] + ([{"gear": 1.0, "steer": v} for v in (-turn, -0.5 * turn, 0.5 * turn, turn)] if turn else []):
        g, Q = state["gear"], gltf.posed(parts, state)
        q = {k: _soup([t for p in Q if f(p) for t in p.meshes]) for k, f in (
            ("the leg", lambda p: p.id.startswith(("gear_main", "gear_nose", "nose_steer"))), ("a wheel", lambda p: p.id.startswith("wheel")), ("the brace", lambda p: p.id.startswith("brace")))}
        doors = {f"door {p.id[10:]}": _soup(p.meshes) for p in Q if p.id.startswith("gear_door")}
        well = _soup([t for p in Q if p.id == "well" for t in p.meshes if t[1] != "livery_side"])
        for k, X in {**q, **doors}.items():
            if skin is not None and len(X):
                look(k, "the skin beside the opening", X, skin, g)
            if len(well) and len(X):
                look(k, "the wall or the roof of the well", X, well, g)
        names = list(doors)
        for i, k in enumerate(names):
            for j, X in q.items():
                if len(X):
                    look(k, j, doors[k], X, g)
            for j in names[i + 1:]:
                look(k, j, doors[k], doors[j], g)
        if len(q["the brace"]):
            up = next(p for p in parts if p.pivot and p.pivot["kind"] == "brace" and p.pivot["role"] == "upper")
            B = (gltf.pose(parts, state)[up.pivot["gear"]] @ np.r_[up.pivot["B0"], 1])[:3]
            look("the brace", "the leg", q["the brace"], q["the leg"], g, (B, rb))
            look("the brace", "a wheel", q["the brace"], q["a wheel"], g)
    return [(f"{a} goes through {b}: {1000 * d:.0f} mm with the gear at {g:.2f} (x {P[0]:.2f}, y {P[1]:.2f}, {P[2]:.2f} m up)", d) for (a, b), (d, g, P) in worst.items()]


def _gap(P, T):
    """Smallest distance of points (n, 3) from triangles (k, 3, 3)."""
    a, ab, ac = T[:, 0], T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]
    best = np.inf
    for p in np.array_split(P, max(1, len(P) * len(T) // 400_000)):
        for o, u, v in ((a, ab, ac), (a, ab, None), (a, ac, None), (T[:, 1], ac - ab, None)):                  # the face, then its three edges
            q = p[:, None] - o[None]
            uu, qu = np.sum(u * u, 1), np.sum(q * u, 2)
            if v is None:
                s = np.clip(qu / np.maximum(uu, 1e-18), 0, 1)
                d = q - s[..., None] * u
            else:
                vv, uv, qv = np.sum(v * v, 1), np.sum(u * v, 1), np.sum(q * v, 2)
                k = np.maximum(uu * vv - uv * uv, 1e-18)
                s, t = (qu * vv - qv * uv) / k, (qv * uu - qu * uv) / k
                d = np.where(((s >= 0) & (t >= 0) & (s + t <= 1))[..., None], q - s[..., None] * u - t[..., None] * v, 9.0)
            best = min(best, float(np.sqrt(np.sum(d * d, 2).min())))
    return best


def pieces(bag, touch=0.004):
    """The loose pieces of a Bag or a Part: meshes are split where they do not hang together; two pieces that go through each other or come within `touch` metres are one.  -> [vertices (n, 3) of each piece], largest
    first"""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    T = np.concatenate([m.V[m.F] for m, _ in bag.meshes])
    F = np.unique(np.round(T.reshape(-1, 3) / 2e-4).astype(np.int64), axis=0, return_inverse=True)[1].reshape(-1, 3)      # corners in the same place are one, whatever mesh they come from
    group = lambda i, j, n: connected_components(coo_matrix((np.ones(len(i)), (i, j)), (n, n)), directed=False)
    n, lab = group(np.r_[F[:, 0], F[:, 1]], np.r_[F[:, 1], F[:, 2]], F.max() + 1)
    bits = [T[lab[F[:, 0]] == k] for k in range(n)]
    lo, hi = A([b.min((0, 1)) for b in bits]) - touch, A([b.max((0, 1)) for b in bits]) + touch
    box = lambda X, i: X[((X.max(1) >= lo[i]) & (X.min(1) <= hi[i])).all(1)]

    def one(i, j):
        if (lo[i] > hi[j]).any() or (lo[j] > hi[i]).any():
            return False
        if len(crossings(bits[i], bits[j])[0]):
            return True
        X, Y = box(bits[i], j), box(bits[j], i)
        return len(X) > 0 and len(Y) > 0 and min(_gap(np.unique(X.reshape(-1, 3), axis=0), Y), _gap(np.unique(Y.reshape(-1, 3), axis=0), X)) < touch
    pair = A([(i, j) for i in range(n) for j in range(i + 1, n) if one(i, j)] or [(0, 0)])
    n, lab = group(pair[:, 0], pair[:, 1], n)
    return sorted((np.concatenate([bits[i].reshape(-1, 3) for i in np.nonzero(lab == k)[0]]) for k in range(n)), key=len, reverse=True)
