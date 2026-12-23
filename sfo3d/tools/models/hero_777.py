#!/usr/bin/env python3
"""777-300ER close-up model: replaces the coarse parts of the converted FlightGear airframe (data/models/b77w.sfom) with
parts built here, then runs the livery atlas (tools/liveries/atlas.py) on the result.

  python3 tools/models/hero_777.py            -> data/models/b77w.sfom (+ manifest.json entry)
  python3 tools/liveries/build.py --models b77w   bakes the liveries on the new atlas (run it afterwards), then
  python3 tools/models/hero_777.py --livery       the United livery at 4096 px with the smooth line (build.py writes a 2048 px one)

Input: refs/cache/models_orig/b77w.sfom, the converted model before the atlas; it is not changed. `atlas.py b77w` alone
would bring the old engines back: use this file for b77w.

New parts (dimensions in metres of the real aircraft; the model is s = 1 / 0.99316 of that):
  nacelle   surfaces of revolution, 128 segments: polished inlet lip, fan cowl, reverser cowl, plain round fan nozzle (the
            GE90-115B has no chevrons), fan duct, core cowl, core nozzle, plug. Every open end is closed by a dark ring.
  fan       22 blades with twist, camber, sweep and thickness, metal leading edge; spinner with the white spiral
  pylon     a smooth body from the top of the nacelle to the wing (zone 7)
  wheels    12 main and 2 nose wheels, 40 segments, same axles, diameters and widths
  fin       fin and rudder as one aerofoil section, outline and small fillet measured; the texture layout keeps the old outline (Build.grid ref)
  fairings  flap-track fairings as long canoes that run out behind the trailing edge, places and sizes measured
  root      round leading edge between fuselage and slat with the landing light, inner slat round as well, ram-air inlet
  wells     dark walls and roofs in the wheel wells; the slot of the main leg in the wing gets a flush cover (its door goes
            with the leg, which the app hides once the gear is up)
  skin      the ram-air scoops' loose slivers are closed; the fuselage is subdivided along its own normals

Sources: [obs] Boeing 777-200LR/-300ER/F Airplane Characteristics for Airport Planning, D6-58329-2 Rev G, section 2.2.2 (inlet
station 25.76 m, engine butt line 9.61 m, nacelle diameter 13 ft 0 in, outline of nozzle, core and pylon measured on the
drawing), 2.7.1 and 2.7.5 (doors, fin outline; heights measured on the drawing); 22 blades and 128 in fan diameter: public GE Aerospace data. [inf] everything else: blade shape, inlet contour,
spinner, colours, wells. Joints, fan tone, fin, fairings, inlet: docs/research/engines_777_787.md; test: tools/models/test_engines.mjs.
"""
import argparse, io, json, math, os, sys, tempfile
import numpy as np
from PIL import Image, ImageDraw

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'liveries'))
import sfom, common, atlas   # noqa: E402

KEY = 'b77w'
SRC = os.path.join(common.ORIG, KEY + '.sfom')
K = 1 / 0.99316                                   # model units per metre (js/aircraft/fit.js s of the 777-300ER)
X0, YC, ZC = -25.76 * K, -2.79 * K, 9.61 * K      # inlet face, engine axis height, butt line [obs]
SEG = 128
BASE, FIN, ENG, GEAR, GDOOR, PYLON, INT = 0, 1, 2, 3, 4, 7, 8


# ---------------------------------------------------------------- mesh pieces
class Build:
    """collects surfaces: vertex arrays per (material); a vertex belongs to one material (the app bakes it in)"""
    def __init__(self): self.P, self.N, self.UV, self.Z, self.T, self.M, self.n = [], [], [], [], [], [], 0; self.swap = []

    def add(self, P, N, T, mat, zone, UV=None):
        P = np.asarray(P, float).reshape(-1, 3); N = np.asarray(N, float).reshape(-1, 3); T = np.asarray(T, int).reshape(-1, 3)
        N = N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
        # (no zero-area triangles: poles of a grid)
        q = np.round(P / 1e-5).astype(np.int64); a, b, c = q[T[:, 0]], q[T[:, 1]], q[T[:, 2]]
        T = T[~((a == b).all(1) | (b == c).all(1) | (a == c).all(1))]
        self.P.append(P); self.N.append(N); self.UV.append(np.zeros((len(P), 2)) if UV is None else np.asarray(UV, float).reshape(-1, 2))
        self.Z.append(np.full(len(P), zone, np.uint8)); self.T.append(T + self.n); self.M.append(np.full(len(T), mat, np.int32)); self.n += len(P)

    def grid(self, G, mat, zone, close=False, UV=None, flip=False, N=None, ref=None):
        """quad grid G (rows, columns, 3); close: the columns wrap round. Normals by differences of the grid.
        ref: (grid, normals) of the shape the texture layout was made for (hero_777_layout.json): the atlas sees that one, and the real
        shape takes its place when the file is written (`reshape`), so every point keeps its place in the liveries' textures"""
        if ref is not None:
            R0, N0 = (np.asarray(q, float) for q in ref); self.grid(R0, mat, zone, close, UV, N=N0); self.swap.append((zone, R0.reshape(-1, 3), N0.reshape(-1, 3), np.asarray(G, float).reshape(-1, 3), np.asarray(N, float).reshape(-1, 3))); return N
        G = np.asarray(G, float); R, C = G.shape[:2]
        if N is None: N = grid_normals(G, close)
        if flip: N = -N
        j = np.arange(C if close else C - 1); jn = (j + 1) % C; i = np.arange(R - 1)[:, None]
        a, b, c, d = i * C + j, i * C + jn, (i + 1) * C + jn, (i + 1) * C + j
        T = np.concatenate([np.stack([a, b, c], -1).reshape(-1, 3), np.stack([a, c, d], -1).reshape(-1, 3)])
        # winding after the normals
        fn = np.cross(G.reshape(-1, 3)[T[:, 1]] - G.reshape(-1, 3)[T[:, 0]], G.reshape(-1, 3)[T[:, 2]] - G.reshape(-1, 3)[T[:, 0]])
        w = (fn * N.reshape(-1, 3)[T].sum(1)).sum(1) < 0; T[w] = T[w][:, ::-1]
        self.add(G, N, T, mat, zone, UV); return N

    def arrays(self):
        return [np.concatenate(a) for a in (self.P, self.N, self.UV, self.Z, self.T, self.M)]


def reshape(swap, P, N, Z):
    """positions and normals of the painted parts go from the atlas's shape to the real one"""
    from scipy.spatial import cKDTree
    P, N = P.copy(), N.copy()
    for z in sorted({s[0] for s in swap}):
        R0, N0, R1, N1 = (np.concatenate([s[k] for s in swap if s[0] == z]) for k in (1, 2, 3, 4)); N0, N1 = (q / np.maximum(np.linalg.norm(q, axis=1, keepdims=True), 1e-9) for q in (N0, N1))
        i = np.flatnonzero(Z == z); d, j = cKDTree(np.c_[R0, 0.02 * N0]).query(np.c_[P[i], 0.02 * N[i]], distance_upper_bound=0.004); k = np.isfinite(d); P[i[k]] = R1[j[k]]; N[i[k]] = N1[j[k]]
        print(f'  zone {z}: {k.sum()} vertices take their real shape, {len(np.unique(j[k]))} of {len(np.unique(np.round(R0, 4), axis=0))} points')
    return P, N


def grid_normals(G, close):
    du = np.gradient(G, axis=0)
    dv = (np.roll(G, -1, 1) - np.roll(G, 1, 1)) if close else np.gradient(G, axis=1)
    # a pole (all points of a row equal) has no direction round: take the neighbour row's
    L = np.linalg.norm(dv, axis=-1).max(1)
    for r in np.where(L < 1e-7)[0]: dv[r] = dv[r + 1 if r == 0 else r - 1]
    N = np.cross(du, dv); return N / np.maximum(np.linalg.norm(N, axis=-1, keepdims=True), 1e-12)


def ring(n, a0=0.0): t = a0 + np.arange(n) * 2 * math.pi / n; return np.cos(t), np.sin(t)


LEAN = 0.07
def cant(s, dy, k=None):
    """the inlet face leans: its top is 0.24 m ahead of its bottom [obs: 0.2-0.3 m on the close-up G1 of docs/research/engines_777_787.md];
    fades out over the first metre"""
    return s - (LEAN if k is None else k) * dy * np.clip(1 - s / 1.15, 0, 1) ** 2


def revolve(B, prof, mat, side, zone=ENG, seg=SEG, uv=None, outward=True, xc=X0, ghost=(0, 0), lean0=None):
    """surface of revolution about the engine axis; prof = [(s aft of the inlet, r)] in metres. ghost: rows at the two ends that only
    shape the normals, so that the light runs on over a joint. lean0: lean of the inlet in the texture layout"""
    p = np.asarray(prof, float); c, s_ = ring(seg)
    dy = p[:, 1:2] * c[None]; dz = p[:, 1:2] * s_[None]
    # outward = away from the axis, or forward where the surface faces along it
    t = np.gradient(p, axis=0); nr, ns = t[:, 0], -t[:, 1]            # (s, r) tangent -> normal (ns, nr), outward for s increasing
    want = np.stack([np.broadcast_to(-ns[:, None], dy.shape), nr[:, None] * c[None], nr[:, None] * s_[None]], -1) * (1 if outward else -1)
    def shape(k):
        G = np.stack([np.broadcast_to(xc - K * cant(p[:, 0:1], dy, k), dy.shape), YC + K * dy, side * ZC + K * dz], -1); N = grid_normals(G, True); return G, -N if (N * want).sum() < 0 else N
    G, N = shape(None)
    UV = None if uv is None else uv(dy, dz)
    k = slice(ghost[0], len(p) - ghost[1]); B.grid(G[k], mat, zone, True, None if UV is None else UV[k], N=N[k], ref=None if lean0 is None else tuple(q[k] for q in shape(lean0)))


# ---------------------------------------------------------------- nacelle
def lip_profile():
    t = np.linspace(1.281, 0, 11)[:-1]; inner = np.stack([0.42 * (1 - np.cos(t)), 1.735 - 0.187 * np.sin(t)], -1)
    t = np.linspace(0, math.acos(1 - 0.40 / 1.9), 9); outer = np.stack([1.9 * (1 - np.cos(t)), 1.735 + 0.245 * np.sin(t)], -1)
    return np.concatenate([inner, outer])


def cowl_r(s):
    """outer radius of the nacelle at station s: ellipse to the largest diameter (3.96 m [obs]), then a cubic to the nozzle"""
    s = np.asarray(s, float); u = np.clip((s - 1.9) / 3.25, 0, 1)
    fore = 1.735 + 0.245 * np.sqrt(np.clip(1 - (1 - np.minimum(s, 1.9) / 1.9) ** 2, 0, 1))
    aft = (2 * u ** 3 - 3 * u ** 2 + 1) * 1.98 + (3 * u ** 2 - 2 * u ** 3) * 1.64 + (u ** 3 - u ** 2) * 3.25 * -0.17
    return np.where(s < 1.9, fore, aft)


JOINTS = (1.10, 3.08)                              # inlet | fan cowl | reverser cowl [obs: 1.08-1.10 and 2.94-3.15, docs/research/engines_777_787.md]


def line_on(B, mat, side, s, a, w=0.010, r=None, lift=0.004):
    """a thin dark line on a body of revolution (a seam, a hatch's outline): stations s, angles a (deg, 0 = top, + = away from the
    fuselage), w = width, r = radius over s (the cowl's by default)"""
    s, a = np.broadcast_arrays(np.asarray(s, float), np.radians(np.asarray(a, float))); r = (cowl_r if r is None else r)(s) + lift; dy, dz = r * np.cos(a), r * np.sin(a) * side
    C = np.stack([X0 - K * cant(s, dy), YC + K * dy, side * ZC + K * dz], -1); n = np.stack([0 * s, np.cos(a), np.sin(a) * side], -1); d = np.gradient(C, axis=0); q = np.cross(n, d); q /= np.maximum(np.linalg.norm(q, axis=1, keepdims=True), 1e-9)
    B.grid(np.stack([C - q * w / 2 * K, C + q * w / 2 * K]), mat, ENG, N=np.stack([n, n]))


def hatch(B, mat, side, s0, s1, a0, a1, w=0.008, r=None):
    """outline of a rectangular hatch"""
    u = np.linspace(0, 1, 4)
    line_on(B, mat, side, s0 + (s1 - s0) * u, a0, w, r); line_on(B, mat, side, s0 + (s1 - s0) * u, a1, w, r); line_on(B, mat, side, s0, a0 + (a1 - a0) * u, w, r); line_on(B, mat, side, s1, a0 + (a1 - a0) * u, w, r)


CORE = np.array([3.0, 3.6, 4.2, 4.7, 5.15, 5.5, 5.85, 6.10]), np.array([1.275, 1.29, 1.272, 1.232, 1.172, 1.105, 1.02, 0.945])


def nacelle(B, M, side):
    revolve(B, lip_profile(), M['lip'], side)
    J = 0.006                                                                # half width of the panel joints
    def cowl(s, e=(1, 1)): s = np.r_[s[:1] - 0.03 if e[0] else [], s, s[-1:] + 0.03 if e[1] else []]; revolve(B, np.stack([s, cowl_r(s)], -1), M['cowl'], side, ghost=e, lean0=0.04)
    def joint(s): r = float(cowl_r(s)); revolve(B, [(s - J, r), (s - J, r - 0.012), (s + J, r - 0.012), (s + J, r)], M['joint'], side)
    q = lambda a, b, n: 1.9 * (1 - np.cos(np.linspace(math.acos(1 - a / 1.9), math.acos(1 - b / 1.9), n))); j1, j2 = JOINTS
    joint(0.40 + J); cowl(q(0.40 + 2 * J, j1 - J, 5)); joint(j1); cowl(np.r_[q(j1 + J, 1.70, 4), np.linspace(1.70, j2 - J, 6)[1:]]); joint(j2); cowl(np.linspace(j2 + J, 5.15, 9), (1, 0))
    # paint.py engines() draws a grey lip over the front 7 % of the cowl: that band falls on this ring, hidden in the metal lip
    s = np.array([0.02, 0.06, 0.12, 0.22, 0.385]); revolve(B, np.stack([s, cowl_r(s) - np.array([.018, .03, .03, .03, .03])], -1), M['cowl'], side, seg=48, lean0=0.04)
    # cowl halves: split at the keel with its latches, hinge line beside the pylon [obs: lines and hatches on G1 and N577NA; the number of
    # latches inf]; pressure-relief and oil hatches [obs: rectangles on the side, sizes inf]
    for a, b in ((j1 + .02, j2 - .02), (j2 + .02, 5.08)): line_on(B, M['joint'], side, np.linspace(a, b, 12), 180, .010)
    for s in (1.35, 1.80, 2.30, 2.80, 3.35, 3.80, 4.25, 4.70):
        e = np.array([[(s + ds, 180 + da) for ds in (-.075, .075)] for da in (-1.0, 1.0)]); a = np.radians(e[..., 1]); r = cowl_r(e[..., 0]) + .006
        G = np.stack([X0 - K * cant(e[..., 0], r * np.cos(a)), YC + K * r * np.cos(a), side * ZC + K * r * np.sin(a) * side], -1); B.grid(G, M['latch'], ENG, N=np.broadcast_to([0, -1.0, 0], G.shape).copy())
    for sg in (1, -1): line_on(B, M['joint'], side, np.linspace(j1 + .02, 1.95, 6), sg * 9, .008)
    for sg in (1, -1): hatch(B, M['joint'], side, 1.55, 2.05, sg * 118, sg * 131); hatch(B, M['joint'], side, 3.45, 3.80, sg * 128, sg * 138)
    hatch(B, M['joint'], side, 2.35, 2.65, 62, 70)
    # inlet: acoustic liner, black case ring with its bolt heads, rub strip over the blades' tips [obs: G1, G2], then the dark duct
    s = np.linspace(0.30, 0.95, 8); d = np.clip((s - 0.42) / 0.7, 0, 1); r = np.where(s < 0.42, 1.735 - 0.187 * np.sqrt(np.clip(1 - (1 - s / 0.42) ** 2, 0, 1)), 1.548 + 0.082 * (3 * d ** 2 - 2 * d ** 3))
    revolve(B, np.stack([s, r], -1), M['liner'], side, outward=False)
    revolve(B, [(0.95, r[-1]), (0.955, r[-1] + .008), (1.15, 1.632)], M['case'], side, outward=False)
    n = 44; a = np.arange(n) * 2 * math.pi / n; o = np.array([[-1, -1], [-1, 1], [1, 1], [1, -1]]) * .011
    for sb in (1.00, 1.10):                                                  # bolt heads: small light squares, 4 mm proud
        rb = np.interp(sb, [.955, 1.15], [r[-1] + .008, 1.632]) - .004; ab = a[:, None] + o[None, :, 1] / rb + (sb > 1.05) * math.pi / n; ss = np.broadcast_to(sb + o[None, :, 0], ab.shape); P = np.stack([X0 - K * cant(ss, rb * np.cos(ab)), YC + K * rb * np.cos(ab), side * ZC + K * rb * np.sin(ab)], -1)
        i = np.arange(n)[:, None] * 4; B.add(P, -np.stack([0 * ab, np.cos(ab), np.sin(ab)], -1), np.concatenate([i + [0, 1, 2], i + [0, 2, 3]]), M['bolt'], ENG)
    revolve(B, [(1.15, 1.632), (1.34, 1.634), (1.56, 1.634)], M['strip'], side, outward=False)
    revolve(B, [(1.546, 1.645), (1.552, 1.629), (1.72, 1.62), (2.05, 1.60)], M['duct'], side, outward=False, seg=64)
    revolve(B, [(2.05, 1.602), (2.06, 1.1), (2.07, 0.45)], M['black'], side, outward=False, seg=64)
    revolve(B, [(2.09, 0.48), (2.10, 0.02)], M['black'], side, outward=False, seg=48)      # (its middle, a part of its own: a full disc would be taken for the fan, js/anim/wheelspin.js)
    # fan nozzle: a plain round lip, duct wall, dark end of the duct
    revolve(B, [(5.15, 1.64), (5.153, 1.629), (5.15, 1.618)], M['edge'], side)
    revolve(B, [(5.15, 1.618), (4.80, 1.645), (4.40, 1.672), (3.90, 1.695), (3.40, 1.70), (3.0, 1.70)], M['duct'], side, outward=False)
    revolve(B, [(3.0, 1.70), (3.0, 1.27)], M['black'], side, seg=64)
    # core cowl: bare metal with its two big doors and the hatches in them [obs: B1, N577NA; places inf], nozzle ring, dark plug
    revolve(B, np.stack(CORE, -1), M['core'], side); from scipy.interpolate import PchipInterpolator as P_; rc = P_(*CORE)
    for sg in (1, -1):
        line_on(B, M['joint'], side, np.linspace(3.9, 6.06, 9), sg * 24, .008, rc); hatch(B, M['joint'], side, 5.28, 5.78, sg * 66, sg * 96, .008, rc); hatch(B, M['joint'], side, 5.30, 5.62, sg * 118, sg * 140, .008, rc)
    line_on(B, M['joint'], side, np.linspace(3.9, 6.06, 9), 180, .008, rc)
    revolve(B, [(6.10, 0.945), (6.10, 0.933), (6.115, 0.933)], M['joint'], side)
    revolve(B, [(6.115, 0.935), (6.25, 0.905), (6.40, 0.872), (6.56, 0.838)], M['ring'], side)
    revolve(B, [(6.56, 0.838), (6.563, 0.830), (6.56, 0.822), (6.40, 0.838), (6.15, 0.855), (5.9, 0.86)], M['hotin'], side, outward=False)
    revolve(B, [(5.9, 0.86), (5.9, 0.60)], M['black'], side, seg=64)
    s = np.array([5.9, 6.2, 6.5, 6.75, 7.0, 7.25, 7.5, 7.7, 7.82, 7.88, 7.90]); r = np.array([0.615, 0.612, 0.575, 0.508, 0.42, 0.323, 0.222, 0.137, 0.078, 0.035, 0.0])
    revolve(B, np.stack([s, r], -1), M['plug'], side, seg=96)
    # chine on the inboard shoulder of the cowl: a thin plate with thickness
    a = math.radians(-side * 42); er = np.array([0, math.cos(a), math.sin(a)]); et = np.array([0, -math.sin(a), math.cos(a)])
    S = np.linspace(0, 1, 7); h = 0.20 * np.minimum(S / 0.62, 1) ** 0.85; sx = 1.55 + 1.05 * S; rb = cowl_r(sx) - 0.02
    def pt(i, k, e): return np.array([X0 - K * sx[i], YC, side * ZC]) + K * ((rb[i] + 0.02 + h[i] * k if k else rb[i]) * er + e * et)
    for e in (1, -1):
        G = np.array([[pt(i, k, e * w) for i in range(7)] for k, w in ((0, 0.014), (0.55, 0.010), (1, 0.004))])
        B.grid(G, M['cowl'], ENG, N=np.broadcast_to(e * et, G.shape).copy())
    G = np.array([[pt(i, 1, e * 0.004) for i in range(7)] for e in (1, -1)]); B.grid(G, M['cowl'], ENG, N=np.broadcast_to(er, G.shape).copy())
    G = np.array([[pt(6, k, e * w) for k, w in ((0, 0.014), (0.55, 0.010), (1, 0.004))] for e in (1, -1)]); B.grid(G, M['cowl'], ENG, N=np.broadcast_to([-1.0, 0, 0], G.shape).copy())


# ---------------------------------------------------------------- fan
R_ = np.array([0.45, 0.60, 0.80, 1.00, 1.20, 1.40, 1.55, 1.612])             # radius, m
CHORD = np.array([0.40, 0.44, 0.50, 0.56, 0.60, 0.615, 0.60, 0.57])
STAG = np.array([12, 20, 31, 41, 49, 56, 60.5, 62.0])                       # stagger from the axis, deg
CAMB = np.array([45, 38, 28, 20, 14, 9, 6, 5.0])                            # camber turning, deg
SWEEP = np.array([0, -.01, -.03, -.045, -.045, -.01, .05, .09])             # shift along the chord, + aft
THICK = np.array([.050, .044, .036, .029, .023, .018, .014, .012])
LE_W = np.array([.060, .065, .085, .100, .105, .110, .115, .115])           # width of the metal leading edge [obs: 0.04 m at the root to 0.10 m outside, seen from the front on G2; 0.07 on G3]


def fan(B, M, side, blades=22, ns=20):
    from scipy.interpolate import PchipInterpolator as P_
    f = {k: P_(R_, v) for k, v in dict(c=CHORD, st=STAG, ca=CAMB, sw=SWEEP, th=THICK, le=LE_W).items()}
    r = R_[0] + (R_[-1] - R_[0]) * (1 - (1 - np.linspace(0, 1, ns)) ** 1.6); rows = []; nle = 2; nc = 6
    for ri in r:
        c, st, ca, sw, th, le = (float(f[k](ri)) for k in ('c', 'st', 'ca', 'sw', 'th', 'le'))
        u = np.concatenate([[0, 0.22 * le / c, le / c], le / c + (1 - le / c) * (0.5 - 0.5 * np.cos(np.linspace(0.35, math.pi, nc) - 0.35 * np.linspace(1, 0, nc)))[1:]])
        u[-1] = 1
        # camber line: the angle falls from stagger + camber / 2 to stagger - camber / 2; the leading edge leads in the
        # direction of rotation (+ angle: counter-clockwise from the front, js/anim/wheelspin.js)
        uu = np.linspace(0, 1, 60); be = np.radians(st + ca * (0.5 - uu)); xs = np.concatenate([[0], np.cumsum(np.cos((be[1:] + be[:-1]) / 2)) / 59]) * c
        yt = -np.concatenate([[0], np.cumsum(np.sin((be[1:] + be[:-1]) / 2)) / 59]) * c
        xm, ym = np.interp(0.5, uu, xs), np.interp(0.5, uu, yt); b0 = math.radians(st)
        x = np.interp(u, uu, xs) - xm + sw * math.cos(b0); y = np.interp(u, uu, yt) - ym - sw * math.sin(b0); bu = np.interp(u, uu, be)
        t = th * 0.5 * 2 * 5 * (0.2969 * np.sqrt(u) - 0.126 * u - 0.3516 * u ** 2 + 0.2843 * u ** 3 - 0.1015 * u ** 4); t[-1] = 0.0012
        nx, ny = np.sin(bu), np.cos(bu)                                        # normal of the camber line, to +rotation / aft
        s1 = np.stack([1.36 + x + nx * t, y + ny * t], -1); s2 = np.stack([1.36 + x - nx * t, y - ny * t], -1)
        L = np.concatenate([s1[::-1], s2[1:]])                                 # trailing edge, one side, leading edge, other side, trailing edge
        rows.append(np.stack([L[:, 0], np.full(len(L), ri), L[:, 1] / ri], -1))
    A = np.array(rows); nu = len(u); mid = nu - 1                               # (span, loop, (s, r, angle))
    def place(A, th0):
        th = A[..., 2] + th0; return np.stack([X0 - K * A[..., 0], YC + K * A[..., 1] * np.cos(th), side * ZC + K * A[..., 1] * np.sin(th)], -1)
    G0 = place(A, 0); N0 = grid_normals(G0, False)
    # outward: away from the middle of the section
    if (N0 * (G0 - G0.mean(1, keepdims=True))).sum() < 0: N0 = -N0
    v = np.broadcast_to(0.55 + 0.4 * ((r - r[0]) / (r[-1] - r[0]))[:, None], A.shape[:2]); uvw = np.stack([0.55 + 0.4 * np.linspace(0, 1, A.shape[1])[None].repeat(ns, 0), v], -1)
    for k in range(blades):
        a = 2 * math.pi * k / blades; c, s = math.cos(a), math.sin(a)
        G = place(A, a); N = np.stack([N0[..., 0], c * N0[..., 1] - s * N0[..., 2], s * N0[..., 1] + c * N0[..., 2]], -1)
        for lo, hi, m in ((0, mid - nle, 'blade'), (mid - nle, mid + nle, 'bladele'), (mid + nle, A.shape[1] - 1, 'blade')):
            B.grid(G[:, lo:hi + 1], M[m], ENG, N=N[:, lo:hi + 1], UV=uvw[:, lo:hi + 1])
    # spinner and blade platforms: one part, planar texture (the spiral)
    u = np.concatenate([[0, .012, .035, .07, .12], np.linspace(.2, 1, 9)]); s = 0.36 + 0.76 * u; rs = 0.50 * (1 - (1 - u) ** 1.5) ** 0.72
    prof = np.concatenate([np.stack([s, rs], -1), [(1.13, 0.507), (1.30, 0.545), (1.50, 0.585), (1.66, 0.60)]])
    revolve(B, prof, M['spinner'], side, seg=64, uv=lambda dy, dz: np.stack([0.25 - dz / 1.24 * 0.5 * 1.0, 0.25 - dy / 1.24 * 0.5], -1))


# ---------------------------------------------------------------- lofted bodies (pylon, flap-track fairings)
def loft(B, st, mat, zone, n=28, ex=4.0, side=1, zc=0.0, slope=0.0, m=4, st0=None):
    """body from stations (x, y bottom, y top, half width) with superellipse sections; pointed or blunt ends. st0: the stations of
    the texture layout, as many as st"""
    if st0 is not None: S = Build(); Q = []; [Q.append(loft(S, q, mat, zone, n, ex, side, zc, slope, m)) for q in (st0, st)]; B.grid(Q[1][0], mat, zone, True, N=Q[1][1], ref=Q[0]); return Q[1]
    from scipy.interpolate import PchipInterpolator as P_
    st = np.asarray(st, float); x = np.concatenate([np.linspace(a, b, m + 1)[:-1] for a, b in zip(st[:-1, 0], st[1:, 0])] + [[st[-1, 0]]])
    o = np.argsort(st[:, 0]); yb, yt, w = (P_(st[o, 0], st[o, k])(x) for k in (1, 2, 3))
    t = np.arange(n) * 2 * math.pi / n; ct, sn = np.cos(t), np.sin(t); q = 2 / ex
    cy = np.sign(ct) * np.abs(ct) ** q; cz = np.sign(sn) * np.abs(sn) ** q
    G = np.stack([np.broadcast_to(x[:, None], (len(x), n)), ((yb + yt) / 2)[:, None] + ((yt - yb) / 2)[:, None] * cy + slope * w[:, None] * cz * side, side * (zc + w[:, None] * cz)], -1)
    N = grid_normals(G, True); C = G.mean(1, keepdims=True); Q = G - C; Q[..., 0] = 0
    if (N * Q).sum() < 0: N = -N
    B.grid(G, mat, zone, True, N=N); return G, N


def pylon(B, M, side):
    s = lambda v: X0 - K * v; y = lambda v: YC + K * v
    top = lambda q: float(cowl_r(q))
    # the ridge leaves the fan cowl at 1.85 m and stands 0.29 m above its crown at 2.9-3.0 m [obs: B1, G1, N577NA]
    back = [(s(3.6), y(.95), y(2.10), 0.42 * K), (s(4.4), y(.80), y(2.18), 0.48 * K), (s(5.3), y(.72), y(2.22), 0.50 * K), (s(6.2), y(.68), y(2.10), 0.50 * K), (s(7.2), y(.60), y(2.0), 0.46 * K), (s(8.3), y(.54), y(1.95), 0.40 * K),
            (s(9.2), y(.62), y(1.90), 0.32 * K), (s(10.0), y(.90), y(1.86), 0.24 * K), (s(10.7), y(1.30), y(1.84), 0.15 * K), (s(11.35), y(1.75), y(1.90), 0.04 * K)]
    old = [(s(2.46), y(top(2.5) - .25), y(top(2.5) - .02), 0.03 * K), (s(2.62), y(1.5), y(top(2.6) + .055), 0.17 * K), (s(2.95), y(1.2), y(top(2.9) + .13), 0.30 * K)] + back
    new = [(s(1.72), y(top(1.72) - .25), y(top(1.72) - .03), 0.04 * K), (s(2.10), y(1.6), y(top(2.1) + .095), 0.21 * K), (s(2.70), y(1.3), y(2.195), 0.34 * K), (s(3.6), y(.95), y(2.225), 0.39 * K), (s(4.4), y(.80), y(2.225), 0.43 * K), (s(5.3), y(.72), y(2.20), 0.465 * K)] + back[3:]      # (one crest without a saddle up to the wing [obs: N577NA])
    loft(B, new, M['pylon'], PYLON, n=32, ex=3.4, side=side, zc=ZC, st0=old)
    # heat shield: the dark lower edge of the pylon behind the nozzle [obs: B1, N577NA: about 3 m long, 0.4 m deep at the nozzle, running out aft]
    loft(B, [(s(5.0), y(.70), y(1.42), .515 * K), (s(6.2), y(.665), y(1.32), .515 * K), (s(7.2), y(.585), y(1.10), .475 * K), (s(8.3), y(.525), y(.86), .41 * K), (s(9.2), y(.60), y(.72), .25 * K), (s(9.5), y(.70), y(.73), .10 * K)], M['shield'], ENG, n=32, ex=3.4, side=side, zc=ZC)


# flap-track fairings in metres of the real aircraft: front end, tip, butt line, depth under the wing, half width, trailing edge (x, y), points of the wing's
# lower side (of the model), and the box of the old one (texture layout) in model units
# [obs: docs/research/engines_777_787.md: tips and butt lines Boeing section 2.2.2; front ends, depth and the joint at 42 % of the length on the photograph
#  of N2749U of 8 Oct 2023 with a fitted camera, +- 0.3 m; round, slim and pointed on N577NA; width inf (0.46 m in Boeing's front view)]
CANOE = ((-36.30, -40.75, 8.32, .66, .27, (-40.15, -.90), ((-40.0, -.90), (-38.8, -1.05), (-37.6, -1.19), (-36.4, -1.36), (-35.2, -1.48)), (-37.95, -34.9, -2.17, -1.25, 7.89, .27)),
         (-37.30, -42.00, 13.73, .62, .26, (-41.18, -.17), ((-41.0, -.21), (-39.8, -.40), (-38.6, -.54), (-36.2, -.57)), (-38.85, -36.3, -1.22, -.42, 14.14, .27)),
         (-39.90, -43.80, 19.14, .55, .24, (-43.13, .39), ((-42.9, .35), (-41.7, .17), (-40.5, .12), (-39.3, .11)), (-41.6, -39.4, -.40, .25, 19.55, .21)))


def fairings(B, M, side):
    """the canoes over the flaps' tracks: they grow out of the wing's lower side and run out behind the trailing edge to a point"""
    u = np.array([0, .06, .14, .25, .36, .47, .58, .70, .81, .90, .96, 1]); dep = np.array([.02, .13, .32, .58, .80, .95, 1, .97, .86, .74, .66, .60]); top = np.array([0, 0, 0, 0, 0, 0, 0, 0, 0, .16, .36, .56]); wid = np.array([.06, .32, .57, .80, .93, 1, 1, .95, .80, .56, .33, .05])
    from scipy.interpolate import PchipInterpolator as P_
    U0 = [0, .05, .16, .34, .55, .74, .88, .96, 1]; old = [.05, .32, .60, .86, 1, .90, .60, .30, .08], [.074, .42, .72, .95, 1, .86, .58, .3, .074]; v = np.linspace(0, 1, 33) ** .9          # (the old one's rows and columns: same places in the texture layout)
    for x0, x1, z, d, w, (xt, yt), low, (o1, o0, yl, yh, zo, wo) in CANOE:
        x = x0 + (x1 - x0) * u; L = np.array(sorted(low)); behind = x < xt; y = np.where(behind, yt, np.interp(x, L[:, 0], L[:, 1])); yb = y - d * dep
        yy = np.where(behind, yt - d * np.maximum(top, .04), np.minimum(y + .10, y + .02 + .12 * np.clip((x - xt) / .8, 0, 1)))            # (inside the wing up to its trailing edge)
        a = loft(Build(), [(o0 + (o1 - o0) * ui, yh + (yl - yh) * bi, yh, wo * wi if 0 < i < 8 else .02) for i, (ui, bi, wi) in enumerate(zip(U0, *old))], 0, BASE, 28, 2.3, side, zo)
        f = np.arange(28) * 2 * math.pi / 28; cy, cz = (np.sign(q) * np.abs(q) ** (2 / 2.3) for q in (np.cos(f), np.sin(f))); yb, yy, hw = (P_(u, q)(v)[:, None] for q in (yb, yy, w * wid))
        G = np.stack([np.broadcast_to((x0 + (x1 - x0) * v)[:, None], (33, 28)), (yb + yy) / 2 + (yy - yb) / 2 * cy, side * (z + hw * cz)], -1) * K; N = grid_normals(G, True); Q = G - G.mean(1, keepdims=True); Q[..., 0] = 0
        B.grid(G, M['fairing'], BASE, True, N=N if (N * Q).sum() > 0 else -N, ref=a)


def glove(B, M, side, uv):
    """leading edge between the fuselage and the slat's inner end: the source has five flat facets there. Its corners lie on the true outline, so
    a spline through them gives the round nose of the photographs; with the lens of the landing light at the slat's end [obs: N577NA]"""
    from scipy.interpolate import make_interp_spline
    R = np.array([[(-28.39, -.724, 3.03), (-27.832, -.828, 3.03), (-27.141, -1.066, 3.03), (-26.846, -1.294, 3.03), (-26.665, -1.532, 3.03), (-26.846, -1.833, 3.03), (-27.141, -1.999, 3.03), (-28.034, -2.108, 3.03)],
                  [(-28.49, -.802, 3.27), (-27.92, -.905, 3.27), (-27.252, -1.119, 3.27), (-26.99, -1.315, 3.27), (-26.785, -1.552, 3.27), (-26.95, -1.80, 3.27), (-27.252, -1.984, 3.27), (-28.122, -2.067, 3.27)],
                  [(-28.85, -.785, 4.02), (-28.36, -.865, 4.02), (-27.775, -1.046, 4.03), (-27.625, -1.235, 4.15), (-27.505, -1.441, 4.262), (-27.60, -1.68, 4.15), (-27.775, -1.871, 4.03), (-28.54, -1.955, 4.02)]])
    v = np.linspace(0, 1, 9); rows, fs = [], []
    for r in R:
        d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(r, axis=0), axis=1) ** .7)]; f = make_interp_spline(d / d[-1], r, k=3); rows.append(f(np.linspace(0, 1, 41))); fs.append((f, d / d[-1]))
    G = np.array([rows[0] + (rows[1] - rows[0]) * t for t in (0, .5)] + [rows[1] + (rows[2] - rows[1]) * t for t in v]); G[..., 2] *= side
    N = grid_normals(G, False); N = -N if N[4, 20, 0] < 0 else N; G = G + N * np.r_[np.full(8, .008), .006, .004, .002][:, None, None]; B.grid(G, M['wroot'], BASE, N=N, UV=np.broadcast_to(uv, G.shape[:2] + (2,)))
    # lens: a dark oval 0.34 x 0.17 m just above the nose, with a small glint
    c, n = G[8, 17], N[8, 17]; s = G[9, 17] - G[7, 17]; s /= np.linalg.norm(s); q = np.cross(n, s); a = np.arange(20) * math.pi / 10
    for k, (rx, ry, mat) in enumerate(((.17, .085, 'lens'), (.045, .035, 'lamp'))):
        P = np.array([c] + [c + s * rx * math.cos(i) + q * ry * math.sin(i) for i in a]); g = G.reshape(-1, 3); gn = N.reshape(-1, 3)
        for p_ in P: j = np.argsort(((g - p_) ** 2).sum(1))[:4]; w = 1 / (((g[j] - p_) ** 2).sum(1) + 1e-6); m = (gn[j] * w[:, None]).sum(0) / w.sum(); p_ += m * (((g[j] - p_) @ m * w).sum() / w.sum() + .010 + .004 * k)
        F = np.array([(0, i + 1, (i + 1) % 20 + 1) for i in range(20)]); F = F if np.cross(P[1] - P[0], P[2] - P[0]) @ n > 0 else F[:, ::-1]; B.add(P, np.broadcast_to(n, P.shape), F, M[mat], BASE)
    q = np.linspace(fs[2][1][2], fs[2][1][6], 25); a, b = fs[1][0](q), fs[2][0](q); return np.array([a + (b - a) * t for t in (.90, .95, 1.0)])     # what the slat lies on


def inner_slat(B, side, mat, root):
    """the slat between root and engine: the source's plate of flat facets with the same outer corners, round, its inner end laid over the root's leading edge and closed. It stays a part of its
    own in zone 3, as js/aircraft/highlift.js looks for it"""
    from scipy.interpolate import make_interp_spline
    r = np.array([(-30.847, -.705, 8.452), (-30.622, -.817, 8.452), (-30.533, -.908, 8.452), (-30.513, -.976, 8.452), (-30.634, -1.088, 8.452), (-30.847, -1.2, 8.452)])
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(r, axis=0), axis=1) ** .7)]; out = make_interp_spline(d / d[-1], r, k=3)(np.linspace(0, 1, 25)); out[:, 2] = 8.452
    n = grid_normals(root, False); n = -n if n[1, 12, 0] < 0 else n; s = root + n * (.015 + .017 * np.sin(np.linspace(0, math.pi, 25)))[:, None]      # 15 to 32 mm over the root's end
    G = np.array([s[1], s[2]] + [s[2] + (out - s[2]) * q for q in np.linspace(0, 1, 7)[1:]]); G[..., 2] *= side; N = grid_normals(G, False); N = -N if N[3, 12, 0] < 0 else N; uv = np.full(G.shape[:2] + (2,), .5); B.grid(G, mat, GEAR, N=N, UV=uv)
    R = np.stack([G[0], G[0] - N[0] * .045]); B.grid(R, mat, GEAR, N=np.broadcast_to([.3, 0, -.95 * side], R.shape).copy(), UV=np.full(R.shape[:2] + (2,), .5))


def ram_inlet(B, M, side, P, F):
    """ram-air inlet at the front lower corner of the belly fairing: a flush ramp 2.0 x 0.40 m in the skin's colour (drawn: the shadow under its upper edge, the lit lower wall) and a rounded dark mouth
    at its rear end [obs: N577NA on the ground and landing: 1.96 and 2.1 m long against the windows' pitch, mouth 20-35 %; width +- 0.1 m, place +- 0.3 m]. Laid on the skin P, F"""
    c = P[F]; F = F[(np.abs(c.mean(1) - [-27.3, -3.05, side * 2.6]) < [2.2, .7, .9]).all(1)]; A = P[F[:, 0]]; e1, e2 = P[F[:, 1]] - A, P[F[:, 2]] - A; fn = np.cross(e1, e2)
    fc = fn / np.maximum(np.linalg.norm(fn, axis=1, keepdims=True), 1e-9); fc *= np.where(fc[:, 2:3] * side < 0, -1, 1); w = np.linalg.norm(fn, axis=1) * (np.linalg.norm(c[(np.abs(c.mean(1) - [-27.3, -3.05, side * 2.6]) < [2.2, .7, .9]).all(1)].mean(1) - [-27.3, -3.06, side * 2.65], axis=1) < .8); n = (fc * w[:, None]).sum(0); n /= np.linalg.norm(n)
    t = np.array([-math.cos(math.radians(6)), -math.sin(math.radians(6)), 0]); t -= n * (t @ n); t /= np.linalg.norm(t); b = np.cross(n, t); b = -b if b[1] > 0 else b; o = np.array([-26.38, -2.86, side * 2.66])   # t aft, b down
    def lay(g, h):
        de = fn @ n; ok = np.abs(de) > 1e-9; s = np.where(ok, ((A - g) * fn).sum(1) / np.where(ok, de, 1), 9); x = g + s[:, None] * n - A; d11, d12, d22 = (e1 * e1).sum(1), (e1 * e2).sum(1), (e2 * e2).sum(1); q1, q2 = (x * e1).sum(1), (x * e2).sum(1); D = np.maximum(d11 * d22 - d12 ** 2, 1e-15)
        u, v = (d22 * q1 - d12 * q2) / D, (d11 * q2 - d12 * q1) / D; k = ok & (u > -1e-4) & (v > -1e-4) & (u + v < 1.0001) & (np.abs(s) < .5); return g + n * ((s[k].max() if k.any() else 0) + h), k.any()
    miss = 0; up = .5 * n + [0, 1, 0]; up /= np.linalg.norm(up)                 # the lower wall faces up: bright on every photograph
    # (material, lift, stations aft, upper and lower bound across the ramp) all in metres: shadow under the upper edge, deeper towards the mouth, lit lower wall, rounded mouth
    e = np.array([0, .012, .04, .08]); q_ = .08 - np.sqrt(np.maximum(.08 ** 2 - (.08 - e) ** 2, 0)); mu = np.r_[1.58 + e, 1.98 - e[::-1]]; mr = np.r_[q_, q_[::-1]]
    for mat, h, pu, v0, v1 in (('shade', .013, (.02, .9, 1.62), (0, 0, 0), (.006, .05, .11)), ('dusk', .015, (1.1, 1.35, 1.48, 1.62), (0, 0, 0, 0), (.004, .06, .15, .335)), ('wall', .016, (.06, .6, 1.62), (.394, .365, .335), (.40, .40, .40)), ('inlet', .017, mu, mr, .40 - mr)):
        us = np.unique(np.r_[np.linspace(pu[0], pu[-1], max(2, int((pu[-1] - pu[0]) / (.16 if mat != 'dusk' else .3)))), pu]); lo, hi = np.interp(us, pu, v0), np.interp(us, pu, v1); r = np.linspace(0, 1, 7 if mat in ('inlet', 'dusk') else 2)
        G = np.array([[lay(o + (t * u_ + b * (l + (h_ - l) * q)) * K, h)[0] for q in r] for u_, l, h_ in zip(us, lo, hi)]); miss += sum(not lay(o + (t * u_ + b * l) * K, h)[1] for u_, l in zip(us, lo)); B.grid(G, M[mat], BASE, N=np.broadcast_to(up if mat == 'wall' else n, G.shape).copy())
    print('  ram-air inlet', side, 'points beside the skin', miss)


# ---------------------------------------------------------------- fin
CROWN_FIN = ((-58.0, 3.084), (-59.0, 3.053), (-60.0, 3.013), (-61.0, 2.967), (-62.0, 2.939))                       # crown under the fin's front, m
FILLET = np.array([(-1.0, 1.0), (-.10, .62), (0, .54), (.03, .46), (.06, .40), (.10, .33), (.15, .27), (.20, .20), (.30, .12), (.40, .08), (.50, .055), (.70, .035), (1.0, .015), (1.3, 0.), (20, 0.)])


def fin_edges(y):
    """leading and trailing edge of the real fin at height y, metres [obs: docs/research/engines_777_787.md: Boeing's side view (section 2.2.2) and the
    cameras fitted to N2749U (8 Oct 2023) and N2639U (24 May 2026) agree within 0.3 m, mean of the three; the small fillet is the mean of five photographs]"""
    le = -62.30 - (y - 4.0) * 0.975; c = np.array(CROWN_FIN)[::-1]
    for _ in range(4): e = np.interp(y - np.interp(le, c[:, 0], c[:, 1]), *FILLET.T); le = -62.30 - (y - 4.0) * 0.975 + e
    return le, -69.70 - (y - 4.0) * 0.394


FIN_TIP = 12.80                                    # m above the axis [obs: 12.83 in section 2.2.2, 12.9 in the clearances of 2.3.2, 12.7 on the photograph]


def fin(B, mat):
    """fin and rudder: a symmetrical aerofoil section. The texture layout and the liveries know the old outline (too far forward, too low, with the
    long fillet of the drawing in section 2.7.5, which is on no photograph): the same rows and shares of the chord go to the real outline"""
    from scipy.interpolate import PchipInterpolator as P_
    le = P_([2.0, 3.05, 3.28, 3.42, 3.62, 3.86, 4.22, 4.82, 5.6, 8.0, 11.99, 12.20, 12.31, 12.36], [-58.0, -58.2, -59.9, -60.68, -61.28, -61.86, -62.35, -62.94, -63.69, -65.99, -69.81, -70.06, -70.32, -70.75])
    te = lambda y: -69.11 - (y - 2.3) * 0.3887; th = P_([2.0, 4.0, 12.0, 12.20, 12.31, 12.36], [.47, .455, .185, .155, .095, .012])
    u = 0.5 - 0.5 * np.cos(np.linspace(0, math.pi, 19)); t = 5 * (0.2969 * np.sqrt(u) - 0.126 * u - 0.3516 * u ** 2 + 0.2843 * u ** 3 - 0.1036 * u ** 4)
    ys = np.array([2.2, 2.9, 3.05, 3.12, 3.18, 3.24, 3.3, 3.36, 3.42, 3.5, 3.58, 3.66, 3.75, 3.85, 3.97, 4.1, 4.25, 4.45, 4.7, 5.0, 5.6, 6.8, 8.0, 9.4, 10.8, 11.99, 12.12, 12.22, 12.29, 12.335, 12.36])
    y0 = 3.0; f = (FIN_TIP - y0) / (12.36 / K - y0); y1 = np.where(ys / K > y0, y0 + (ys / K - y0) * f, ys / K)               # real heights, m
    def shape(row): G = np.array([(lambda x, z, y: np.stack([np.r_[x[::-1], x[1:]], np.full(2 * len(u) - 1, y), np.r_[z[::-1], -z[1:]]], -1))(*row(i)) for i in range(len(ys))]); N = grid_normals(G, False); return G, -N if N[5, 5, 2] < 0 else N
    # the tip's rounding: how far the old leading edge falls behind its straight line there
    back = lambda y: np.minimum(0, le(y) - (-69.81 - (y - 11.99) * 0.958)) * (y > 11.99)
    def real(i): a, b = fin_edges(y1[i]); a += back(ys[i]) / K; return (a + (b - a) * u) * K, t * th(ys[i]), y1[i] * K
    G, N = shape(real); B.grid(G, mat, FIN, N=N, ref=shape(lambda i: (le(ys[i]) + (te(ys[i]) - le(ys[i])) * u, t * th(ys[i]), ys[i])))
    def follow(P, N):
        """a small part of the source that sits on the fin (static wicks, fairings of the rudder tab's hinges) goes along with the outline, unbent:
        on the same share of the chord, behind the trailing edge at the same distance from it"""
        c = P.mean(0); a = P[P[:, 0].argmax()]; q = lambda y: y0 + (y / K - y0) * f; r = lambda x, y: (x - le(y)) / (te(y) - le(y))
        if r(*c[:2]) < 1: (a0, b0), x, y = fin_edges(q(c[1])), c[0], c[1]; d = [(a0 + (b0 - a0) * r(x, y)) * K - x, q(y) * K - y, 0]
        else: d = [fin_edges(q(a[1]))[1] * K - te(a[1]), q(a[1]) * K - a[1], 0]
        B.swap.append((FIN, P, N, P + d, N)); return d
    return follow


RUDDER = ((2.56, -66.50), (11.99, -71.77))                                    # hinge line (height, x) of the source model: the neutral skin is painted on the old outline
RUDDER_REAL = ((4.06, -67.89), (12.50, -72.71))                               # on the finished fin: 69 % of the chord, as on the photograph of N2639U (united_globe.py GLOBE); the liveries are painted there


def rudder_line(x, y, z, tex, at=RUDDER, top=12.1):
    a, b = at; d = np.abs(x - (a[1] + (y - a[0]) * (b[1] - a[1]) / (b[0] - a[0]))) * 0.87; hw = 0.013 * K
    return np.clip((hw - d) / tex + 0.5, 0, 1) * np.minimum(1, 2 * hw / tex + .25) * (y > 2.4) * (y < top)


# ---------------------------------------------------------------- main gear wells
SLOT = [[(-36.20, -2.22, 3.06), (-36.23, -2.12, 3.27), (-36.37, -2.00, 4.01), (-36.16, -1.96, 4.52), (-36.44, -1.83, 5.20), (-36.79, -1.66, 6.03)],
        [(-38.11, -1.94, 3.06), (-38.02, -1.88, 3.27), (-37.72, -1.82, 4.01), (-37.63, -1.76, 4.52), (-37.52, -1.68, 5.20), (-37.38, -1.58, 6.03)]]


def wells(B, M, side, uv):
    """the slot of the leg in the wing gets a panel 3 cm above the skin (the real slot is closed by the door on the leg; the
    app hides the leg with its door once the gear is up, js/three/aircraft.js, which left a hole); dark panels close the gaps
    between the well's roof and the hinge line of its door"""
    G = np.array(SLOT); G[..., 1] += 0.03; G[..., 2] *= side; B.grid(G, M['wroot'], BASE, N=np.broadcast_to([0, -1.0, 0], G.shape).copy(), UV=np.broadcast_to(uv, G.shape[:2] + (2,)))
    for q in ([(-34.58, -1.97, 2.965), (-36.21, -1.97, 3.035), (-36.21, -1.60, 3.035), (-34.58, -1.90, 2.965)], [(-38.10, -1.97, 3.035), (-39.28, -1.97, 2.965), (-39.28, -1.86, 2.965), (-38.10, -1.40, 3.035)]):
        G = np.array(q)[[0, 1, 3, 2]].reshape(2, 2, 3); G[..., 2] *= side; B.grid(G, M['wellz'], INT, N=np.broadcast_to([0, 0, -float(side)], G.shape).copy())


# ---------------------------------------------------------------- wheels
def wheel(B, M, x, y, z, R, W, inner=0, seg=40):
    """tyre and rims about the axle (x, y); W = half width; inner = side (+1 / -1 in z) of the other wheel on the axle: there the
    dark brake fills the rim"""
    c, s = ring(seg); k = R / 0.654; w = W / 0.264
    def turn(prof, mat, uv):
        p = np.asarray(prof, float); G = np.stack([x + p[:, :1] * k * c, y + p[:, :1] * k * s, np.broadcast_to(z + p[:, 1:2] * w, (len(p), seg))], -1)
        N = grid_normals(G, True); t = np.gradient(p, axis=0); want = np.stack([-t[:, 1:2] * c, -t[:, 1:2] * s, np.broadcast_to(t[:, :1], (len(p), seg))], -1)
        if (N * want).sum() < 0: N = -N
        if uv == 'hub': UV = np.stack([0.75 + 0.235 * p[:, :1] / 0.325 * c, 0.25 - 0.235 * p[:, :1] / 0.325 * s], -1)
        elif uv == 'brake': UV = np.broadcast_to([0.75, 0.75], G.shape[:2] + (2,)).copy()          # (the dark blade composite)
        else: UV = np.stack([np.broadcast_to(0.02 + 0.10 * (p[:, :1] - 0.3) / 0.36, (len(p), seg)), np.broadcast_to(0.60 + 0.3 * (p[:, 1:2] + 0.27) / 0.54, (len(p), seg))], -1)
        B.grid(G, mat, GEAR, True, UV, N=N)
    h = [(.318, .185), (.335, .222), (.40, .258), (.48, .264), (.56, .250), (.615, .218), (.642, .165), (.654, .100)]
    turn(h + [(a, -b) for a, b in h[::-1]], M['tyre'], 'tyre')
    for q in (1, -1):                                                        # flange, dish, hub cap; brake on the inner side
        rim = [(.318, .185), (.312, .205), (.298, .207), (.288, .190), (.268, .135)]
        if q == inner: turn([(a, b * q) for a, b in rim][:: q], M['hub'], 'hub'); turn([(a, b * q) for a, b in ((.268, .135), (.246, .138), (.243, .205), (.236, .212), (.165, .216), (.158, .250), (.0, .252))][:: q], M['hub'], 'brake')
        else: turn([(a, b * q) for a, b in rim + [(.150, .118), (.120, .150), (.055, .165), (.0, .167)]][:: q], M['hub'], 'hub')


def wheels_of(m, lab):
    """axle, radius, half width of every wheel of the source (parts of the wheel material: 352 triangles, round)"""
    out, comps = [], []
    for l in np.unique(lab[m['tri_mat'] == 16]):
        k = lab == l
        if k.sum() != 352: continue
        V = m['pos'][m['idx'][k]].reshape(-1, 3); lo, hi = V.min(0), V.max(0); c = (lo + hi) / 2; out.append((c[0], c[1], c[2], (hi[1] - lo[1]) / 2, (hi[2] - lo[2]) / 2)); comps.append(l)
    return out, comps


# ---------------------------------------------------------------- texture of the parts of its own
def part_texture(S=1024):
    """quarters: spinner with the white spiral | wheel rim; tyre | blade composite (sRGB)"""
    Q = 4; H = S // 2; h = H * Q; im = Image.new('RGB', (S * Q // 1, S * Q // 1), (30, 31, 33)); d = ImageDraw.Draw(im)
    # spinner: centre (0.25, 0.25), 1.24 m across a quarter; the spiral widens from the centre outwards, one and a quarter turns
    cx = cy = h / 2; pm = h / 1.24; d.rectangle([0, 0, h, h], fill=(27, 28, 30))
    # [obs: G1, G2, G3: a round blob at the tip, then a crescent clockwise seen from the front; radii in parts of the spinner's 0.50 m]
    q = np.linspace(0, 270, 300); a = np.radians(75 - q); r = .5 * np.interp(q, [0, 25, 50, 80, 110, 150, 190, 230, 270], [.075, .13, .22, .32, .372, .392, .398, .422, .465]); w = .5 * np.interp(q, [0, 25, 50, 80, 110, 150, 270], [.030, .042, .07, .11, .13, .135, .135])
    at = lambda r, a: (cx - pm * r * math.sin(a), cy - pm * r * math.cos(a))    # angle from the top, + = counter-clockwise seen from the front
    d.polygon([at(ri + wi / 2, ai) for ri, wi, ai in zip(r, w, a)] + [at(ri - wi / 2, ai) for ri, wi, ai in zip(r[::-1], w[::-1], a[::-1])], fill=(232, 233, 232)); d.ellipse([cx - pm * .042, cy - pm * .042, cx + pm * .042, cy + pm * .042], fill=(232, 233, 232))
    # wheel rim: centre (0.75, 0.25), radius 0.235 of the picture = 0.325 m
    cx = h * 1.5; cy = h / 2; pr = 0.235 * S * Q / 0.325; disc = lambda r, col, x=0, y=0: d.ellipse([cx + (x - r) * pr, cy + (y - r) * pr, cx + (x + r) * pr, cy + (y + r) * pr], fill=col)
    d.rectangle([h, 0, 2 * h, h], fill=(24, 24, 25)); disc(.325, (150, 152, 154)); disc(.292, (120, 122, 124)); disc(.284, (168, 170, 172)); disc(.268, (142, 144, 146))
    for i in range(18):                                                      # cooling holes and the bolt circle
        a = 2 * math.pi * i / 18; x, y = .222 * math.cos(a), .222 * math.sin(a); ux, uy = math.cos(a), math.sin(a)
        d.polygon([(cx + (x + ux * p_ - uy * q_) * pr, cy + (y + uy * p_ + ux * q_) * pr) for p_, q_ in ((-.024, -.013), (-.016, -.018), (.018, -.023), (.026, -.016), (.026, .016), (.018, .023), (-.016, .018), (-.024, .013))], fill=(22, 22, 24))
        disc(.0065, (205, 206, 208), .168 * math.cos(a + .17), .168 * math.sin(a + .17))
    disc(.150, (120, 122, 125)); disc(.143, (176, 178, 180)); disc(.105, (150, 152, 154)); disc(.098, (185, 187, 189)); disc(.048, (118, 120, 123)); disc(.042, (196, 198, 200))
    # tyre: rubber, slightly lighter side walls towards the bead; grooves in the tread
    d.rectangle([0, h, h, 2 * h], fill=(33, 33, 34)); u0, u1 = 0.02 * S * Q, 0.12 * S * Q
    for v in np.linspace(0.60 + 0.3 * 0.16, 0.60 + 0.3 * 0.84, 5)[0:5]: d.rectangle([u0 + (u1 - u0) * .93, (v - .003) * S * Q, u1 * 1.1, (v + .003) * S * Q], fill=(12, 12, 13))
    # blade composite: across = round the section (0.55 trailing edge, 0.75 leading edge, 0.95 trailing edge), down = root to tip. Nearly black
    # at the root, the soft grey sheen of the resin on the outer half, a dark metal cap at the tip [obs: G2, B7; tones set in the app's light]
    n = 256; v, uu = np.meshgrid(np.linspace(0, 1, n), np.linspace(-1, 1, n), indexing='ij'); e = 1 - np.abs(uu); q = np.interp(v, [0, .15, .45, .75, 1], [30, 40, 58, 74, 66]) * (1 - .22 * np.exp(-((e - .08) / .10) ** 2) + .16 * np.exp(-((e - .55) / .22) ** 2))
    q[v > .975] = 88; c = np.stack([q * .955, q * .985, q * 1.05], -1).clip(0, 255).astype(np.uint8)
    d.rectangle([h, h, 2 * h, 2 * h], fill=(46, 48, 52)); im.paste(Image.fromarray(c).resize((int(.4 * S * Q), int(.4 * S * Q)), Image.BICUBIC), (int(.55 * S * Q), int(.55 * S * Q))); d.rectangle([.745 * S * Q, .55 * S * Q, .755 * S * Q, .95 * S * Q], fill=(46, 48, 52))
    d.rectangle([1.93 * h, 1.93 * h, 2 * h, 2 * h], fill=(255, 255, 255))   # plain white (wing root)
    return im.resize((S, S), Image.LANCZOS)


# ---------------------------------------------------------------- the airframe's own parts
def components(m):
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    q = np.unique(np.round(m['pos'] / 0.0005).astype(np.int64), axis=0, return_inverse=True)[1].reshape(-1); T = q[m['idx']]; n = q.max() + 1
    return connected_components(coo_matrix((np.ones(2 * len(T)), (np.r_[T[:, 0], T[:, 1]], np.r_[T[:, 1], T[:, 2]])), shape=(n, n)), directed=False)[1][T[:, 0]]


def close_scoops(P, N, T, lab, drop, add):
    """the two ram-air scoops at the nose of the belly fairing are ten loose slivers a side: take them out, close the
    opening flush with the fairing (ram_inlet draws the real one)"""
    C = P[T].mean(1); lids = []
    for side in (1, -1):
        k = (lab == 49) & (C[:, 0] < -26.1) & (C[:, 0] > -27.0) & (C[:, 1] < -2.90) & (C[:, 1] > -3.18) & (C[:, 2] * side > 2.55) & (C[:, 2] * side < 2.75)
        V = P[T]; k &= np.all((V[..., 0] < -26.1) & (V[..., 0] > -27.01) & (V[..., 1] < -2.90) & (V[..., 1] > -3.18) & (V[..., 2] * side > 2.55) & (V[..., 2] * side < 2.83), axis=1)
        # (skin triangles beside the opening have a corner outside this box)
        drop |= k; near = (lab == 49) & ~drop & (np.abs(C - [-26.5, -3.0, side * 2.7]) < [1.6, .6, .6]).all(1)
        q = np.round(P / 0.0025).astype(np.int64); E = {}
        for t in T[near]:
            for a, b in ((0, 1), (1, 2), (2, 0)):
                i, j = tuple(q[t[a]]), tuple(q[t[b]]); e = frozenset((i, j)); E.setdefault(e, []).append((i, j, t[a], t[b]))
        nx = {}; inb = lambda i: -27.02 < i[0] * .0025 < -26.09 and i[1] * .0025 < -2.90 and 2.55 < i[2] * .0025 * side < 2.84
        for e, l in E.items():
            if len(l) == 1 and inb(l[0][0]) and inb(l[0][1]):
                i, j, a, b = l[0]; nx.setdefault(i, []).append((j, b)); nx.setdefault(j, []).append((i, a))
        if not nx: print('  no scoop opening', side); continue
        s = next(iter(nx)); L = []; seen = {s}; c = s
        while True:
            n = [x for x in nx[c] if x[0] not in seen]
            if not n: break
            c = n[0][0]; seen.add(c); L.append(n[0][1])
        ring_ = [v for v in L] + [next(v for j, v in nx[c] if j == s)] if any(j == s for j, _ in nx[c]) else L
        print('  scoop', side, 'triangles', int(k.sum()), 'opening', len(ring_), 'corners')
        Q = P[ring_]; n = N[ring_].sum(0); n /= np.linalg.norm(n)
        nn = np.concatenate([N[ring_], n[None]]); ctr = Q.mean(0); m = len(Q)
        F = np.array([[i, (i + 1) % m, m] for i in range(m)]); G = np.concatenate([Q, ctr[None]])
        f = np.cross(G[F[:, 1]] - G[F[:, 0]], G[F[:, 2]] - G[F[:, 0]]) @ n; F[f < 0] = F[f < 0][:, ::-1]
        add('fill', G, nn, F)
        lids.append((G, F))
    return lids


# ---------------------------------------------------------------- atlas: what goes in, and at which density
LAYOUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'hero_777_layout.json'); NEW_LAYOUT = False


def frozen(charts, P, idx, S, Pb, dens):
    """the rectangles of LAYOUT for these charts: same part, side, direction and band, the one whose rectangle holds the chart and whose
    corner lies nearest to its own; charts the old packing had cut are cut at the same stations"""
    L = json.load(open(LAYOUT)); f = S / L['size']; pad = atlas.PAD; old = [dict(c, used=False) for c in L['charts']]; out = []; loose = []
    q = lambda c: atlas.proj(atlas.cpos(c, P, Pb)[idx[c['tris']]], c['dir'])
    rng = lambda o: (np.array([o['a0'], o['b0']]), np.array([o['a0'] + (o['w'] - 2 * L['pad']) / o['k'], o['b0'] + (o['h'] - 2 * L['pad']) / o['k']]))
    def put(c, o): c['lo'] = np.array([o['a0'], o['b0']]); c['k'] = o['k'] * f; c['x'], c['y'], c['w'], c['h'] = (int(o[k] * f) for k in 'xywh'); o['used'] = True; out.append(c)
    for c in sorted(charts, key=lambda c: -len(c['tris'])):
        Q = q(c); lo, hi = Q.reshape(-1, 2).min(0), Q.reshape(-1, 2).max(0); band = int(c.get('band', -1)); eps = 0.02
        C = [o for o in old if not o['used'] and (o['p'], o['s'], o['d'], o['band']) == (c['part'], int(c['sub']), int(c['dir']), band)]
        G = [o for o in C if (rng(o)[0] <= lo + eps).all() and (rng(o)[1] >= hi - eps).all()]
        if G: put(c, min(G, key=lambda o: np.abs(rng(o)[0] - lo).sum() + np.abs(rng(o)[1] - hi).sum() + 0.5 * (o['l'] != c['layer']))); continue
        same = sorted((o for o in C if o['l'] == c['layer']), key=lambda o: o['a0']); left = np.ones(len(c['tris']), bool)
        if len(same) > 1:                                                    # cut pieces
            u0 = rng(same[0])[0][0]; ext = rng(same[-1])[1][0] - u0; want = np.clip(((Q[..., 0].mean(1) - u0) / ext * len(same)).astype(int), 0, len(same) - 1); got = np.full(len(left), -1)
            fits = [(Q >= rng(o)[0] - eps).all((1, 2)) & (Q <= rng(o)[1] + eps).all((1, 2)) for o in same]       # (the pieces overlap: packed() cut by the triangles' middle)
            for j in range(len(same)): got[(got < 0) & fits[j] & (want == j)] = j
            for j in range(len(same)): got[(got < 0) & fits[j]] = j
            for j, o in enumerate(same):
                if (got == j).any(): put(dict(c, tris=c['tris'][got == j], piece=j), o)
            left = got < 0
        if left.any(): loose.append(dict(c, tris=c['tris'][left]))
    occ = np.zeros((S, S), bool)
    for o in old: a = [int(o[k] * f) for k in 'xywh']; occ[a[1]:a[1] + a[3], a[0]:a[0] + a[2]] = True
    for c in loose:
        Q = q(c).reshape(-1, 2); c['lo'] = Q.min(0); k = L['kpm'] * f * dens(c)
        while True:
            w, h = (np.ptp(Q, 0) * k).astype(int) + 1 + 2 * pad; I = np.pad(occ.cumsum(0).cumsum(1), ((1, 0), (1, 0))); fr = I[h:, w:] - I[:-h, w:] - I[h:, :-w] + I[:-h, :-w] == 0
            if fr.any(): break
            k *= 0.85
        y, x = np.argwhere(fr)[0]; c.update(k=k, x=int(x), y=int(y), w=int(w), h=int(h)); occ[y:y + h, x:x + w] = True; out.append(c)
        print(f"  layout: new chart {c['part']} direction {c['dir']} layer {c['layer']}, {len(c['tris'])} triangles, {w} x {h} px at {x}, {y}, {k:.1f} px/m")
    print(f"  layout frozen: {len(out) - len(loose)} charts in their old places, {len(loose)} new, {sum(not o['used'] for o in old)} old places empty")
    return out, L['kpm'] * f


def packed(charts, P, idx, S, Pb, dens):
    ext = [atlas.proj(atlas.cpos(c, P, Pb)[idx[c['tris']]], c['dir']).reshape(-1, 2).ptp(0) for c in charts]
    kpm = math.sqrt(S * S * 0.92 / sum(e[0] * e[1] * dens(c) ** 2 for c, e in zip(charts, ext)))
    while True:
        cs = []
        for c in charts:                                                 # cut what is wider than the picture
            Q = atlas.proj(atlas.cpos(c, P, Pb)[idx[c['tris']]], c['dir']); w = np.ptp(Q[..., 0]) * kpm * dens(c); mx = S - 2 * atlas.PAD - 2
            if w <= mx: cs.append(c); continue
            n = int(math.ceil(w / (mx * 0.94))); a = Q[..., 0].mean(1); cut = np.minimum(((a - Q[..., 0].min()) / np.ptp(Q[..., 0]) * n).astype(int), n - 1)
            cs += [dict(c, tris=c['tris'][cut == j], piece=j) for j in range(n) if (cut == j).any()]
        for c in cs:
            Q = atlas.proj(atlas.cpos(c, P, Pb)[idx[c['tris']]], c['dir']).reshape(-1, 2); c['lo'] = Q.min(0); c['k'] = kpm * dens(c); w, h = np.ptp(Q, 0) * c['k']
            c['w'], c['h'] = int(math.ceil(w)) + 2 * atlas.PAD, int(math.ceil(h)) + 2 * atlas.PAD
        if skyline(cs, S): return cs, kpm
        kpm *= 0.985


def patch_atlas():
    """b77w-specific: the wing root stays out, and the charts seen edge-on or hidden take less room, so the fuselage sides,
    the titles and the fin get the texels (22 -> about 37 px/m at 2048)"""
    classify0 = atlas.classify
    def classify(m, env, feat, seeds=None):
        r = classify0(m, env, feat, seeds); part = r[0]
        part[np.array([q['white'] >= 2 for q in m['head']['mats']])[m['tri_mat']]] = 0                      # wing root and leg slots: no livery
        part[(part == atlas.PID['fin']) & (m['zone'][m['idx'][:, 0]] != FIN)] = atlas.PID['fus']          # (the tail cone's top)
        return r
    dens0 = dict(fus=1.0, fin=1.0, hstab=0.35, eng=0.55, pylon=0.35, tip=0.45, gdoor=0.45)
    def dens(c): return dens0[c['part']] * (1 if c['part'] != 'fus' else 0.3 if c['layer'] else 0.62 if c['dir'] < 4 else 1)
    def pack(charts, P, idx, S, Pb=None):
        """the texture layout is frozen (hero_777_layout.json, 22 Dec 2026): the liveries are painted on it, so every chart goes back to
        its own rectangle, scale and origin; a chart that is new gets a free place. `--new-layout` packs anew (kpm as large as it fits)"""
        if os.path.exists(LAYOUT) and not NEW_LAYOUT: return frozen(charts, P, idx, S, Pb, dens)
        return packed(charts, P, idx, S, Pb, dens)
    bp = atlas.band_positions; atlas.band_positions = lambda P, idx, bo, bands: bp(P, idx, bo, [dict(b, dmax=min(b['dmax'], 0.15)) for b in bands])
    # (the 2 cm plug bands have charts as wide as the longest plug: on the unstretched aircraft the texture shrinks 50 times
    # across them and the livery's line breaks there; the price: two windows of the 777-9 on each side are blurred)
    atlas.classify = classify; atlas.pack = pack; atlas.bake_neutral = neutral_doors; atlas.source_images = lambda key: {}      # (the source checkout is not kept)


# doors of the 777-300ER: (station of the middle, bottom, top, width, corner radius) in metres, heights from the fuselage
# centre line [obs: D6-58329-2 Rev G sections 2.7.1, 2.7.2, 2.7.5, heights measured on the drawing of 2.7.5]
MAIN = [(x, -0.52, 1.36, 1.07, 0.13) for x in (6.74, 17.07, 32.92, 46.46, 59.67)]
CARGO = [(11.80, -2.62, -0.69, 2.74, 0.10), (51.38, -2.66, -0.73, 1.83, 0.10), (56.45, -2.50, -1.30, 0.93, 0.10)]      # starboard only


def door_lines(s, y, z, tex, doors_at=None):
    """coverage (0..1) of the gaps round the doors at surface points (station, height, side; model units); tex: texel size"""
    out = np.zeros(len(s)); hw = 0.011 * K
    for j, (x, a, b, w, r) in enumerate(MAIN + CARGO):
        x = (doors_at[j] if doors_at is not None and j < len(MAIN) else x * K); q = (np.abs(s - x) < w * K) & (y > (a - .2) * K) & (y < (b + .2) * K) & ((z > 0) if j >= len(MAIN) else (np.abs(z) > .5))
        if not q.any(): continue
        dx = np.abs(s[q] - x) - (w / 2 - r) * K; dy = np.abs(y[q] - (a + b) / 2 * K) - ((b - a) / 2 - r) * K
        d = np.abs(np.hypot(np.maximum(dx, 0), np.maximum(dy, 0)) + np.minimum(np.maximum(dx, dy), 0) - r * K)
        t = tex[q] if np.ndim(tex) else tex; out[q] = np.maximum(out[q], np.clip((hw - d) / t + 0.5, 0, 1) * np.minimum(1, 2 * hw / t + 0.25))
    return out


def neutral_doors(m, key, S, charts, tri_new, tri_atlas, P2, SUV, UV2, env, A, bake0=atlas.bake_neutral):
    """the neutral skin with door outlines drawn from the figures instead of the source texture's broken, blurred ones"""
    atlas.detail_maps = lambda m, orig=None: {}
    tex, alpha, info = bake0(m, key, S, charts, tri_new, tri_atlas, P2, SUV, UV2, env, A)
    T = np.where(tri_atlas)[0]; tid, bary = atlas.raster(UV2[tri_new[T]] * S, S, S); ci = np.full(len(tri_new), -1); k = np.array([c['k'] for c in charts])
    for i, c in enumerate(charts): ci[c['tris']] = i if c['part'] in ('fus', 'fin') and c['band'] < 0 else -1
    ok = tid >= 0; tt = T[tid[ok]]; f = ci[tt] >= 0; ix = np.flatnonzero(ok.reshape(-1))[f]; pos = (P2[tri_new[tt[f]]] * bary[ok][f][..., None]).sum(1)
    L = door_lines(-pos[:, 0], pos[:, 1], pos[:, 2], 1 / k[ci[tt[f]]]); fi = np.array([c['part'] == 'fin' for c in charts])[ci[tt[f]]]; L[fi] = rudder_line(*pos[fi].T, 1 / k[ci[tt[f]]][fi]); t = tex.reshape(-1, 3); t[ix] *= (1 - DOOR_DARK * L * (alpha.reshape(-1)[ix] > .9))[:, None]
    return t.reshape(tex.shape), alpha, info


DOOR_DARK = 0.38


def skyline(cs, S):
    """bottom-left packing on a skyline; sets x, y; False when it does not fit"""
    sky = [(0, 0, S)]                                                         # (x, height, width)
    for c in sorted(cs, key=lambda c: (-c['h'], -c['w'])):
        w, h = c['w'], c['h']; best = None
        for i in range(len(sky)):
            x = sky[i][0]
            if x + w > S: break
            y = 0; j = i; r = w
            while r > 0: y = max(y, sky[j][1]); r -= sky[j][2]; j += 1
            if y + h <= S and (best is None or (y + h, x) < best[:2]): best = (y + h, x, y)
        if best is None: return False
        t, x, y = best; c['x'], c['y'] = x, y; new = []
        for (a, b, d) in sky:                                                # the new top replaces what it covers
            if a + d <= x or a >= x + w: new.append((a, b, d)); continue
            if a < x: new.append((a, b, x - a))
            if a + d > x + w: new.append((x + w, b, a + d - x - w))
        new.append((x, t, w)); new.sort(); sky = [new[0]]
        for a, b, d in new[1:]:
            if b == sky[-1][1]: sky[-1] = (sky[-1][0], b, sky[-1][2] + d)
            else: sky.append((a, b, d))
    return True


def smooth_skin(P, N, UV, T, sel, n=3, hard=12.0):
    """curved subdivision (PN triangles, n x n) of the triangles `sel`: the silhouette of nose, tail and fairing loses its
    corners. An edge bends only where both its triangles are in the set and share their normals; openings, seams and creases
    stay on their straight edges, so the parts around them still fit. Returns P, N, UV, T of the new surface."""
    Q = np.unique(np.round(P / 0.0005).astype(np.int64), axis=0, return_inverse=True)[1].reshape(-1); F = T[sel]; E = {}
    for t, f in enumerate(F):
        for a, b in ((0, 1), (1, 2), (2, 0)): E.setdefault((min(Q[f[a]], Q[f[b]]), max(Q[f[a]], Q[f[b]])), []).append((t, f[a], f[b]) if Q[f[a]] < Q[f[b]] else (t, f[b], f[a]))
    unit = lambda v: v / np.maximum(np.linalg.norm(v), 1e-9); ch = math.cos(math.radians(hard)); C = {}
    for e, l in E.items():
        i, j = l[0][1], l[0][2]; A, B_ = P[i], P[j]; a, b = A + (B_ - A) / 3, B_ + (A - B_) / 3
        if len(l) == 2 and N[l[0][1]] @ N[l[1][1]] > ch and N[l[0][2]] @ N[l[1][2]] > ch and N[l[0][1]] @ N[l[0][2]] > 0.5:
            na, nb = unit(N[l[0][1]] + N[l[1][1]]), unit(N[l[0][2]] + N[l[1][2]]); a = a - ((B_ - A) @ na) / 3 * na; b = b - ((A - B_) @ nb) / 3 * nb
        C[e] = (a, b)
    uvw = [((n - i - j) / n, i / n, j / n) for i in range(n + 1) for j in range(n + 1 - i)]; at = {(round(u * n), round(v * n)): k for k, (w, u, v) in enumerate(uvw)}; W = np.array(uvw)
    tri = [(at[(i, j)], at[(i + 1, j)], at[(i, j + 1)]) for i in range(n) for j in range(n - i)] + [(at[(i + 1, j)], at[(i + 1, j + 1)], at[(i, j + 1)]) for i in range(n - 1) for j in range(n - 1 - i)]
    w, u, v = W.T; oP, oN, oU, oT = [], [], [], []
    for f in F:
        c = [P[k] for k in f]; e = []
        for a, b in ((0, 1), (1, 2), (2, 0)):
            q0, q1 = Q[f[a]], Q[f[b]]; r = C[(min(q0, q1), max(q0, q1))]; e.append(r if q0 < q1 else r[::-1])
        E_ = sum(e[k][0] + e[k][1] for k in range(3)) / 6; ctr = E_ + (E_ - (c[0] + c[1] + c[2]) / 3) / 2
        pn = np.outer(w ** 3, c[0]) + np.outer(u ** 3, c[1]) + np.outer(v ** 3, c[2]) + 3 * (np.outer(w * w * u, e[0][0]) + np.outer(w * u * u, e[0][1]) + np.outer(u * u * v, e[1][0]) + np.outer(u * v * v, e[1][1]) + np.outer(v * v * w, e[2][0]) + np.outer(v * w * w, e[2][1])) + 6 * np.outer(w * u * v, ctr); fl = W @ np.array(c)
        g = np.clip((-1.2 - fl[:, 1]) / 1.0, 0, 1) * np.exp(-((fl[:, 0] + 54.4) / 2.6) ** 2); oP.append(fl + (pn - fl) * (1 - 0.4 * g)[:, None])      # (the tail's keel: within 15 cm of js/aircraft/skin_data.js)
        oN.append(W @ N[f]); oU.append(W @ UV[f]); oT.append(np.array(tri) + len(W) * len(oT))
    return np.concatenate(oP), np.concatenate(oN), np.concatenate(oU), np.concatenate(oT)


def weld(P, N, UV, Z, T, M, keep):
    """one vertex for equal position, normal, texture point, zone and material"""
    mv = np.zeros(len(P), int); mv[T] = M[:, None]
    own = np.where(np.isin(Z, (GEAR, GDOOR)) & keep, np.arange(len(P)), -1)                                               # the source's gear keeps its vertex counts (js/live/models.js gearLegs takes medians)
    k = np.concatenate([np.round(P / 2e-4), np.round(N * 127), np.round(UV * 8192), Z[:, None], mv[:, None], own[:, None]], 1).astype(np.int64); _, f, inv = np.unique(k, axis=0, return_index=True, return_inverse=True); inv = inv.reshape(-1)
    T = inv[T]; ok = (T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 0] != T[:, 2]); return P[f], N[f], UV[f], Z[f], T[ok], M[ok]


def process(out=None, size=2048, keep=None):
    m = sfom.load(SRC); h = m['head']; P, N, UV, Z, T, tm = m['pos'], m['nrm'], m['uv'], m['zone'], m['idx'], m['tri_mat'].copy(); lab = components(m); C = P[T].mean(1)
    box = {l: (P[T[lab == l]].reshape(-1, 3).min(0), P[T[lab == l]].reshape(-1, 3).max(0)) for l in np.unique(lab)}
    drop = np.zeros(len(T), bool)
    # engines (zone 2), inlet lips (metal, zone 0), the pylons (material 2 above the engines), the old flap-track fairings
    drop |= Z[T[:, 0]] == ENG; drop |= tm == 22
    for l, (lo, hi) in box.items():
        z = (abs(lo[2]) + abs(hi[2])) / 2; k = lab == l
        if tm[k][0] == 2 and 9.6 < z < 10.2 and hi[0] > -30: drop |= k
        if tm[k][0] == 1 and k.sum() in (28, 42) and hi[0] - lo[0] < 2.6 and hi[2] - lo[2] < 0.7 and 7 < z < 20: drop |= k
        if hi[0] - lo[0] < 1.0 and -27.3 < lo[0] < -27.0 and lo[1] < -3.1 and 2.4 < z < 2.8 and k.sum() < 13: drop |= k      # loose pieces of the port scoop
    V = P[T]; drop |= (lab == 17) & (V[..., 1].max(1) > 3.15) & (V[..., 0].max(1) < -58.4) & (np.abs(V[..., 2]).max(1) < .6)   # fin and rudder
    wh, wc = wheels_of(m, lab); drop |= np.isin(lab, wc)
    mats = [dict(x) for x in h['mats']]; texs = []
    for t, im in zip(h['textures'], m['textures']): b = io.BytesIO(); im.save(b, 'WEBP', quality=90, method=6); texs.append(dict(t, fmt='webp', data=b.getvalue()))
    b = io.BytesIO(); part_texture().save(b, 'WEBP', quality=90, method=6); TX = len(texs)
    texs.append(dict(name='fan-gear777.webp', fmt='webp', w=1024, h=1024, alpha=False, white=1.0, data=b.getvalue()))
    def mat(kind, zone, color, rough=0.5, metal=0.0, tex=-1):
        mats.append(dict(kind=kind, zone=zone, tex=tex, white=1.0, color=list(color), rough=rough, metal=metal, alphaTest=False)); return len(mats) - 1
    M = dict(lip=mat('metal', ENG, (.80, .81, .82)), cowl=mat('paint', ENG, (.8, .8, .8), .35), joint=mat('dark', ENG, (.02, .02, .022)), liner=mat('dark', ENG, (.42, .43, .44)), black=mat('dark', ENG, (.006, .006, .007)),
             edge=mat('dark', ENG, (.30, .30, .30), metal=.6), duct=mat('dark', ENG, (.030, .030, .032)), core=mat('dark', ENG, (.44, .425, .39), metal=.7), ring=mat('dark', ENG, (.34, .32, .29), metal=.7), plug=mat('dark', ENG, (.085, .08, .075), metal=.4), shield=mat('dark', ENG, (.075, .075, .078), metal=.3), case=mat('dark', ENG, (.018, .018, .019)), bolt=mat('dark', ENG, (.20, .20, .20), metal=.5), strip=mat('dark', ENG, (.075, .068, .06)), latch=mat('dark', ENG, (.22, .22, .225), metal=.3), hotin=mat('dark', ENG, (.022, .020, .018)),
             blade=mat('paint', ENG, (1, 1, 1), .42, tex=TX), bladele=mat('metal', ENG, (.62, .63, .65)), spinner=mat('dark', ENG, (1, 1, 1), tex=TX), pylon=mat('paint', PYLON, (.8, .8, .8), .35), fairing=mat('paint', BASE, (.8, .8, .8), .35),
             tyre=mat('dark', GEAR, (1, 1, 1), tex=TX), hub=mat('dark', GEAR, (1, 1, 1), metal=.35, tex=TX), skin=mat('paint', BASE, (.8, .8, .8), .35), inlet=mat('dark', BASE, (.012, .012, .013)), lamp=mat('dark', BASE, (.55, .55, .54), metal=.5), lens=mat('dark', BASE, (.03, .03, .032)), shade=mat('dark', BASE, (.33, .33, .33)), dusk=mat('dark', BASE, (.13, .13, .13)), wall=mat('dark', BASE, (.62, .62, .61)), wroot=mat('paint', BASE, (.9, .9, .9), .35, tex=0), fin=mat('paint', FIN, (.8, .8, .8), .35), well=mat('dark', BASE, (.032, .032, .032)), wellz=mat('dark', INT, (.030, .030, .030)))
    mats[M['wroot']]['white'] = 2.0
    B = Build()
    def add(what, G, nn, F): B.add(G, nn, F, M['skin'], BASE)
    lids = close_scoops(P, N, T, lab, drop, add); follow = fin(B, M['fin']); on_fin = [np.unique(T[lab == l]) for l, (lo, hi) in box.items() if hi[0] < -68 and lo[1] > 3.4 and hi[1] < 12.3 and max(-lo[2], hi[2]) < .2 and hi[0] - lo[0] < .6]
    print('  on the fin:', '; '.join('%.2f aft, %.2f up' % (-d[0], d[1]) for d in (follow(P[v], N[v]) for v in on_fin)), 'model units'); sk = np.isin(lab, (17, 49)) & (tm == 1) & (Z[T[:, 0]] == BASE) & ~drop; Va = np.abs(P[T]); slab = (lab == 49) & (tm == 1) & (Va[..., 2].min(1) > 3.05) & (Va[..., 2].max(1) < 4.1) & (Va[..., 0].min(1) > 36.1) & (Va[..., 0].max(1) < 36.9) & (Va[..., 1].min(1) > 1.95); sk &= ~slab
    # (not beside windows, doors and wells: their straight edges stay where they are)
    from scipy.spatial import cKDTree
    near = cKDTree(P[np.unique(T[~sk & ~drop & np.isin(tm, [i for i, q in enumerate(h['mats']) if q['kind'] == 'glass' or q['zone'] in (GDOOR, INT)] + [17, 18, 19, 21, 25, M['well']])])])
    sk &= ~(near.query(P[T], distance_upper_bound=0.06)[0].min(1) < 0.06)
    sm = smooth_skin(P, N, UV, T, sk); B.add(sm[0], sm[1], sm[3], 1, BASE, sm[2]); rest = T[np.isin(lab, (17, 49)) & (tm == 1) & ~sk & ~drop]; drop |= sk
    lay = [(sm[0], sm[3]), (P, rest)] + lids; off = np.cumsum([0] + [len(q[0]) for q in lay]); LP, LF = np.concatenate([q[0] for q in lay]), np.concatenate([np.asarray(q[1]) + o for q, o in zip(lay, off)])
    # the wing's inner triangles reach into the fuselage's outline and took the livery's line and belly colour: they keep the
    # wing's own skin (white level 2 = not recoloured by the livery, js/three/aircraft.js; 0.9 = what it draws the wing with)
    wr = (tm == 1) & np.isin(lab, (27, 28)) & (np.abs(C[:, 2]) < 6.5) & (np.abs(P[T][..., 2]).max(1) < 8.6) & ~drop; uw = UV.copy()
    un = wr & (C[:, 2] > 3.3) & (N[T].sum(1)[:, 1] < 0) & (C[:, 0] < -35); uvw = UV[T[un]].reshape(-1, 2).mean(0)
    wr |= (tm == 1) & np.isin(lab, (27, 28)) & (np.abs(P[T][..., 2]).min(1) < 3.6) & ~drop          # (long ones that only start at the root)
    uw[T[slab].ravel()] = uvw; wr |= slab                                  # (a small plate at the front of the leg slot, painted like the belly)
    # (the small faces on top of the root's leading edge get their own flat normals: seen along the wing, the source's rounded
    # ones pointed away from the camera there and the shader, which turns such normals round, drew the faces dark)
    f = P[T[wr]]; nf = N[T[wr]].copy(); g = np.cross(f[:, 1] - f[:, 0], f[:, 2] - f[:, 0]); g /= np.linalg.norm(g, axis=1, keepdims=True) + 1e-12
    q = (np.abs(f[..., 2]).max(1) < 4.1) & (f[..., 0].max(1) > -29) & (g[:, 1] > .7); nf[q] = g[q][:, None]
    B.add(f.reshape(-1, 3), nf.reshape(-1, 3), np.arange(3 * wr.sum()).reshape(-1, 3), M['wroot'], BASE, uw[T[wr]].reshape(-1, 2)); drop |= wr; wr_ = wr
    gl = wr_ & (C[:, 0] > -28.5) & (np.abs(C[:, 2]) < 4.2); uvg = np.median(UV[T[gl]].reshape(-1, 2), 0)
    V = P[T]; sl = (tm == 12) & (np.abs(V[..., 2]).min(1) > 3.9) & (np.abs(V[..., 2]).max(1) < 8.6) & (V[..., 0].max(1) < -27) & (V[..., 0].min(1) > -31.2) & (V[..., 1].min(1) > -2); print('  inner slats:', sl.sum(), 'triangles redrawn'); drop |= sl
    for side in (1, -1): inner_slat(B, side, 12, glove(B, M, side, uvg)); ram_inlet(B, M, side, LP, LF); nacelle(B, M, side); fan(B, M, side); pylon(B, M, side); fairings(B, M, side); wells(B, M, side, uvw)
    for w in wh: o = [v[2] - w[2] for v in wh if abs(v[0] - w[0]) < .1 and abs(v[2] - w[2]) > .1]; wheel(B, M, *w, inner=int(np.sign(min(o, key=abs))))
    tm[tm == 18] = M['well']; tm[tm == 21] = M['well']; P = P.copy(); v = np.unique(T[m['tri_mat'] == 21]); P[v, 1] += 0.06; P[v, 2] *= 0.95; v = np.unique(T[m['tri_mat'] == 17]); P[v] += 0.02 * N[v]      # walls of the wheel wells: dark, not painted with the livery; the cockpit's lining further inside (it stuck out at a window corner)
    keep_t = ~drop; used = np.unique(T[keep_t]); rm = np.full(len(P), -1); rm[used] = np.arange(len(used))
    bp, bn, bu, bz, bt, bm = B.arrays()
    P2 = np.concatenate([P[used], bp]); N2 = np.concatenate([N[used], bn]); U2 = np.concatenate([UV[used], bu]); Z2 = np.concatenate([Z[used], bz]); T2 = np.concatenate([rm[T[keep_t]], bt + len(used)]); M2 = np.concatenate([tm[keep_t], bm])
    P2, N2, U2, Z2, T2, M2 = weld(P2, N2, U2, Z2, T2, M2, np.arange(len(P2)) < len(used))
    o = np.argsort(M2, kind='stable'); T2, M2 = T2[o], M2[o]
    draws = [dict(mat=int(i), first=int(np.where(M2 == i)[0][0] * 3), count=int((M2 == i).sum() * 3), zone=int(mats[i]['zone'])) for i in np.unique(M2)]
    with tempfile.TemporaryDirectory() as d:
        atlas.write_sfom(KEY, h, P2, N2, U2, Z2, T2, mats, draws, texs, None, outdir=d); src = os.path.join(d, KEY + '.sfom')
        if keep: open(keep, 'wb').write(open(src, 'rb').read())
        atlas.source_path = lambda key: src; patch_atlas(); write = atlas.write_sfom
        def real(key, h, P, N, UV, Z, tri, mats, draws, tex, meta, outdir=None):
            P, N = reshape(B.swap, P, N, Z); h = dict(h, dims=dict(h['dims'], H=round(float(P[:, 1].max()), 5)))     # (the measured fin is taller than the old one: js/aircraft/fit.js must not stretch it to the published height a second time)
            meta['source'] = os.path.relpath(SRC, common.ROOT); return write(key, h, P, N, UV, Z, tri, mats, draws, tex, meta, outdir)      # (the source's own name, not the scratch file's: the same input gives the same file)
        atlas.write_sfom = real
        head = atlas.process(KEY, size, None, out)
    print('parts:', len(bt), 'new triangles,', int(keep_t.sum()), 'kept,', int(drop.sum()), 'replaced'); return head


# ---------------------------------------------------------------- United livery at 4096 px
SWOOP = [(2.4, -3.25), (3.3, -2.52), (4.4, -2.12), (5.9, -1.80), (8.25, -1.46), (12.0, -1.18), (14.5, -1.085), (20.7, -0.96), (29.7, -1.30), (39.6, -1.77),
         (45.8, -1.80), (52.0, -1.43), (58.2, -0.74), (61.2, -0.13), (64.4, 0.75), (67.3, 1.77), (69.2, 2.55), (74.6, 4.6)]
# (station, height) in model units: the official graphic's curve (liveries.py UA_SWOOP, fractions of the local section) on the
# 777's own crown and keel lines without the antennas and the fin, which made the line step


def united(c):
    """liveries.py _united() with a smooth swoop of constant width along the skin, that closes under the chin"""
    import liveries as LV
    from scipy.interpolate import PchipInterpolator
    from scipy.ndimage import gaussian_filter1d
    U = LV.UA; c.paint(1.0, U['white']); fus = c.fuselage(); q = np.array(SWOOP)
    g = np.arange(q[0, 0], q[-1, 0], 0.05); v = gaussian_filter1d(PchipInterpolator(q[:, 0], q[:, 1])(g), 18, mode='nearest'); dv = np.gradient(v, g)
    s = np.clip(c.s, g[0], g[-1]); f = c.y - np.interp(s, g, v); gx = np.interp(s, g, dv); n = c.nrm      # f(x, y) = y - v(-x)
    gn = gx * n[:, 0] + n[:, 1]; gt = np.sqrt(np.maximum(gx ** 2 + 1 - gn ** 2, 0.02))
    # behind the nose one slope per station: the belly fairing and the fuselage inside it share texels, their own slopes made the line step
    q = fus & (np.abs(f) < .12); b = np.clip(((s - g[0]) / 0.05).astype(int), 0, len(g) - 1); ct = np.bincount(b[q], minlength=len(g)); mean = np.bincount(b[q], gt[q], len(g)) / np.maximum(ct, 1)
    gs = gaussian_filter1d(np.interp(g, g[ct > 0], mean[ct > 0]), 24, mode='nearest'); w = np.clip((s - 10) / 3, 0, 1); d = f / (gt * (1 - w) + np.interp(s, g, gs) * w)   # distance along the skin
    c.paint(c.aa(d), U['gray'], where=fus); c.paint(c.aa(np.abs(d) - 0.05 * c.H / 3.9), U['rhapsody'], where=fus)
    k = c.H / 3.9; img = LV.text_image('UNITED', LV.font('Montserrat', 800), 800, U['united'], spacing=0.16, stretch=1.08)
    LV.title_box(c, img, 0.335 * c.H, c.doors[0] + 1.7 * k, c.winY + 0.2 * k); LV.united_globe_art.blue_tail(c, U)
    c.engines(U['united']); c.tips('#F3F3F3');             # (raked tips: wing colour [inf])
    c.hstab('#DADCDE'); c.pylons('#E4E6E8'); c.gear_doors(U['gray'])   # (belly doors: colour of the belly)


# N2639U in the 2010 "Globe" livery, measured on the photograph of 24 May 2026 (starboard side; camera fitted on 14 door corners with
# 1.1 px rms, 1 px = 3.4 cm); metres: station aft of the nose, height above the fuselage centre line. Port side as starboard, titles
# read from the front on both sides [inf]
LINE = [(0.0, -0.66), (2.64, -0.67), (5.5, -0.71), (8.5, -0.73), (62.0, -0.73), (74.0, -0.73)]; LINE_W = 0.12
TITLE = (10.09, 11.95, 0.90, 2.18)               # front, length, foot and head of UNITED
STAR = (4.62, 0.74, 0.60); FLAG = (57.25, 1.295, 0.31)      # centre station and height, size
HINGE_LINE = (lambda a, b: (-a[1] + a[0] * (b[1] - a[1]) / (b[0] - a[0]), (a[1] - b[1]) / (b[0] - a[0])))(*RUDDER_REAL)      # station at height 0, stations per height


def globe(c):
    """the 2010 "Globe" livery on the 777-300ER"""
    import liveries as LV
    U = LV.UG; c.paint(1.0, U['white']); fus = c.fuselage(); q = np.array(LINE) * K; y = np.interp(c.s, q[:, 0], q[:, 1]); n = c.nrm[:, 1]; t = np.sqrt(np.maximum(1 - n * n, 0.05))
    d = (c.y - y) / t; c.paint(c.aa(d), U['gray'], where=fus); c.paint(c.aa(np.abs(d) - LINE_W * K / 2), U['line'], where=fus)
    # the letters are as tall as a sign painter lays them, along the skin: their picture is mapped by the arc of the round section
    R = 3.10 * K; arc = lambda v: R * np.arcsin(np.clip(v / R, -1, 1)); a, b = arc(TITLE[2] * K), arc(TITLE[3] * K); h = (TITLE[3] - TITLE[2]) * K; v = (b - arc(c.y)) / (b - a)
    side = fus & (np.abs(c.z) > .5) & (c.y < 2.4 * K); LV.place(c, LV.art.united_title(color=U['blue']), TITLE[0] * K, c.y - h / 2 + v * h, h, TITLE[1] * K, where=side)
    c.decal(LV.art.star_alliance(), STAR[0] * K, STAR[1] * K, STAR[2] * K, mode='mirror', where=side, s_anchor='center')
    LV.place(c, LV.art.us_flag(), FLAG[0] * K, FLAG[1] * K, FLAG[2] * K, mode='mirror', where=side, s_anchor='center')
    LV.united_globe_art.gold_tail(c, U, HINGE_LINE)
    c.engines(U['cowl']); c.tips('#F3F3F3'); c.hstab('#DADCDE'); c.pylons('#E4E6E8'); c.gear_doors(U['gray'])


def livery(size=4096, brands=('UAL', 'UAL-G')):
    """data/liveries/<brand>/b77w-hi.webp at `size` px (mid and lo as usual) and the manifest"""
    import build, paint
    from paint import Canvas
    st = common.apply_stretch; common.apply_stretch = lambda P, *a: np.asarray(st(P, *a), np.float32)            # (half the memory: 4096 px is 4 x the usual bake)
    ld = sfom.load; sfom.load = lambda *a, **k: (lambda m: dict(m, nrm=m['nrm'].astype(np.float32), pos=m['pos'].astype(np.float32)))(ld(*a, **k))
    rs = paint.raster; paint.raster = lambda *a: (lambda t, b: (t, b.astype(np.float32)))(*rs(*a))
    c = Canvas(os.path.join(common.MD, KEY + '.sfom'), KEY, size); build.save_frame(KEY, c)
    f = c.part == 'fus'; c.detail0[:] = 1.0; c.detail0[f] = 1 - DOOR_DARK * door_lines(c.s[f], c.y[f], c.z[f], c.tex[f]); g = c.part == 'fin'; c.detail0[g] = 1 - DOOR_DARK * rudder_line(-c.s[g], c.y[g], c.z[g], c.tex[g], RUDDER_REAL, 12.6); c.keep[:] = 0
    for x, a, b, w, r in MAIN:                                                # the doors' small windows
        q = np.flatnonzero(f & (np.abs(c.s - x * K) < .2) & (np.abs(c.y - c.winY) < .4) & (np.abs(c.z) > .5)); dx = np.abs(c.s[q] - x * K) - 0.02; dy = np.abs(c.y[q] - c.winY) - 0.08
        c.win[q] = np.maximum(c.win[q], np.clip(0.5 - (np.hypot(np.maximum(dx, 0), np.maximum(dy, 0)) - 0.05) / c.tex[q], 0, 1))
    for brand in brands:
        c.reset(); {'UAL': united, 'UAL-G': globe}[brand](c); img = c.finish(); base = os.path.join(common.LIV, brand, KEY)
        for res, n, ql in (('hi', size, 90), ('mid', 1024, 86), ('lo', 512, 80)): (img if n == size else img.resize((n, n), Image.BOX)).save(f'{base}-{res}.webp', 'WEBP', quality=ql, method=6, alpha_quality=80)
        print(brand, size, 'px,', os.path.getsize(base + '-hi.webp') // 1024, 'KB')
    build.write_manifest()


if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('--out', default=None); ap.add_argument('--size', type=int, default=2048); ap.add_argument('--keep', default=None, help='also save the model before the atlas here')
    ap.add_argument('--livery', type=int, nargs='?', const=4096, help='only bake the United liveries on the present model, at this size')
    ap.add_argument('--new-layout', action='store_true', help='pack the charts anew instead of keeping them where the committed liveries expect them')
    ap.add_argument('--brands', default='UAL,UAL-G'); a = ap.parse_args(); NEW_LAYOUT = a.new_layout; livery(a.livery, a.brands.split(',')) if a.livery else process(a.out, a.size, a.keep)
