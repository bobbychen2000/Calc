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
  fin       fin and rudder as one aerofoil section with the curved dorsal fillet, rudder hinge line in the livery
  fairings  flap-track fairings with round sections in the places of the old ones
  wells     dark walls and roofs in the wheel wells; the slot of the main leg in the wing gets a flush cover (its door goes
            with the leg, which the app hides once the gear is up)
  skin      the ram-air scoops' loose slivers are closed; the fuselage is subdivided along its own normals

Sources: [obs] Boeing 777-200LR/-300ER/F Airplane Characteristics for Airport Planning, D6-58329-2 Rev G, section 2.2.2 (inlet
station 25.76 m, engine butt line 9.61 m, nacelle diameter 13 ft 0 in, outline of nozzle, core and pylon measured on the
drawing), 2.7.1 and 2.7.5 (doors, fin outline; heights measured on the drawing); 22 blades and 128 in fan diameter: public GE Aerospace data. [inf] everything else: blade shape, inlet contour,
spinner, colours, wells.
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
    def __init__(self): self.P, self.N, self.UV, self.Z, self.T, self.M, self.n = [], [], [], [], [], [], 0

    def add(self, P, N, T, mat, zone, UV=None):
        P = np.asarray(P, float).reshape(-1, 3); N = np.asarray(N, float).reshape(-1, 3); T = np.asarray(T, int).reshape(-1, 3)
        N = N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
        # (no zero-area triangles: poles of a grid)
        q = np.round(P / 1e-5).astype(np.int64); a, b, c = q[T[:, 0]], q[T[:, 1]], q[T[:, 2]]
        T = T[~((a == b).all(1) | (b == c).all(1) | (a == c).all(1))]
        self.P.append(P); self.N.append(N); self.UV.append(np.zeros((len(P), 2)) if UV is None else np.asarray(UV, float).reshape(-1, 2))
        self.Z.append(np.full(len(P), zone, np.uint8)); self.T.append(T + self.n); self.M.append(np.full(len(T), mat, np.int32)); self.n += len(P)

    def grid(self, G, mat, zone, close=False, UV=None, flip=False, N=None):
        """quad grid G (rows, columns, 3); close: the columns wrap round. Normals by differences of the grid."""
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


def grid_normals(G, close):
    du = np.gradient(G, axis=0)
    dv = (np.roll(G, -1, 1) - np.roll(G, 1, 1)) if close else np.gradient(G, axis=1)
    # a pole (all points of a row equal) has no direction round: take the neighbour row's
    L = np.linalg.norm(dv, axis=-1).max(1)
    for r in np.where(L < 1e-7)[0]: dv[r] = dv[r + 1 if r == 0 else r - 1]
    N = np.cross(du, dv); return N / np.maximum(np.linalg.norm(N, axis=-1, keepdims=True), 1e-12)


def ring(n, a0=0.0): t = a0 + np.arange(n) * 2 * math.pi / n; return np.cos(t), np.sin(t)


def cant(s, dy):
    """the inlet face leans: its top is 0.11 m ahead of its bottom [obs]; fades out over the first metre"""
    return s - 0.04 * dy * np.clip(1 - s / 1.15, 0, 1) ** 2


def revolve(B, prof, mat, side, zone=ENG, seg=SEG, uv=None, outward=True, xc=X0, ghost=(0, 0)):
    """surface of revolution about the engine axis; prof = [(s aft of the inlet, r)] in metres. ghost: rows at the two ends that only
    shape the normals, so that the light runs on over a joint"""
    p = np.asarray(prof, float); c, s_ = ring(seg)
    dy = p[:, 1:2] * c[None]; dz = p[:, 1:2] * s_[None]; s = cant(p[:, 0:1], dy)
    G = np.stack([np.broadcast_to(xc - K * s, dy.shape), YC + K * dy, side * ZC + K * dz], -1)
    N = grid_normals(G, True)
    # outward = away from the axis, or forward where the surface faces along it
    t = np.gradient(p, axis=0); nr, ns = t[:, 0], -t[:, 1]            # (s, r) tangent -> normal (ns, nr), outward for s increasing
    want = np.stack([np.broadcast_to(-ns[:, None], dy.shape), nr[:, None] * c[None], nr[:, None] * s_[None]], -1) * (1 if outward else -1)
    if (N * want).sum() < 0: N = -N
    UV = None if uv is None else uv(dy, dz)
    k = slice(ghost[0], len(p) - ghost[1]); B.grid(G[k], mat, zone, True, None if UV is None else UV[k], N=N[k])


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


def nacelle(B, M, side):
    revolve(B, lip_profile(), M['lip'], side)
    J = 0.006                                                                # half width of the panel joints
    def cowl(s, e=(1, 1)): s = np.r_[s[:1] - 0.03 if e[0] else [], s, s[-1:] + 0.03 if e[1] else []]; revolve(B, np.stack([s, cowl_r(s)], -1), M['cowl'], side, ghost=e)
    def joint(s): r = float(cowl_r(s)); revolve(B, [(s - J, r), (s - J, r - 0.012), (s + J, r - 0.012), (s + J, r)], M['joint'], side)
    t = np.linspace(math.acos(1 - (0.40 + 2 * J) / 1.9), math.acos(1 - 1.70 / 1.9), 7); s = 1.9 * (1 - np.cos(t)); cowl(np.r_[s, np.linspace(1.70, 2.60 - J, 5)[1:]])
    joint(0.40 + J); joint(2.60); cowl(np.linspace(2.60 + J, 5.15, 11), (1, 0))
    # paint.py engines() draws a grey lip over the front 7 % of the cowl: that band falls on this ring, hidden in the metal lip
    s = np.array([0.02, 0.06, 0.12, 0.22, 0.385]); revolve(B, np.stack([s, cowl_r(s) - np.array([.018, .03, .03, .03, .03])], -1), M['cowl'], side, seg=48)
    # inlet: acoustic liner to the fan, then the dark case round the blades
    s = np.linspace(0.30, 1.13, 9); d = np.clip((s - 0.42) / 0.7, 0, 1); r = np.where(s < 0.42, 1.735 - 0.187 * np.sqrt(np.clip(1 - (1 - s / 0.42) ** 2, 0, 1)), 1.548 + 0.082 * (3 * d ** 2 - 2 * d ** 3))
    revolve(B, np.stack([s, r], -1), M['liner'], side, outward=False)
    revolve(B, [(1.13, 1.63), (1.62, 1.63), (1.72, 1.60), (1.74, 0.45)], M['black'], side, outward=False, seg=64)
    # fan nozzle: a plain round lip, duct wall, dark end of the duct
    revolve(B, [(5.15, 1.64), (5.153, 1.629), (5.15, 1.618)], M['edge'], side)
    revolve(B, [(5.15, 1.618), (4.80, 1.645), (4.40, 1.672), (3.90, 1.695), (3.40, 1.70), (3.0, 1.70)], M['duct'], side, outward=False)
    revolve(B, [(3.0, 1.70), (3.0, 1.27)], M['black'], side, seg=64)
    # core cowl, core nozzle, plug
    s = np.array([3.0, 3.6, 4.2, 4.7, 5.15, 5.5, 5.85, 6.10]); r = np.array([1.275, 1.29, 1.272, 1.232, 1.172, 1.105, 1.02, 0.945])
    revolve(B, np.stack([s, r], -1), M['core'], side)
    revolve(B, [(6.10, 0.945), (6.10, 0.933), (6.115, 0.933)], M['joint'], side)
    revolve(B, [(6.115, 0.935), (6.25, 0.905), (6.40, 0.872), (6.56, 0.838)], M['hot'], side)
    revolve(B, [(6.56, 0.838), (6.563, 0.830), (6.56, 0.822), (6.40, 0.838), (6.15, 0.855), (5.9, 0.86)], M['hotin'], side, outward=False)
    revolve(B, [(5.9, 0.86), (5.9, 0.60)], M['black'], side, seg=64)
    s = np.array([5.9, 6.2, 6.5, 6.75, 7.0, 7.25, 7.5, 7.7, 7.82, 7.88, 7.90]); r = np.array([0.615, 0.612, 0.575, 0.508, 0.42, 0.323, 0.222, 0.137, 0.078, 0.035, 0.0])
    revolve(B, np.stack([s, r], -1), M['hot'], side, seg=96)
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
LE_W = np.array([.035, .038, .042, .046, .050, .055, .062, .066])           # width of the metal leading edge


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
def loft(B, st, mat, zone, n=28, ex=4.0, side=1, zc=0.0, slope=0.0, m=4):
    """body from stations (x, y bottom, y top, half width) with superellipse sections; pointed or blunt ends"""
    from scipy.interpolate import PchipInterpolator as P_
    st = np.asarray(st, float); x = np.concatenate([np.linspace(a, b, m + 1)[:-1] for a, b in zip(st[:-1, 0], st[1:, 0])] + [[st[-1, 0]]])
    o = np.argsort(st[:, 0]); yb, yt, w = (P_(st[o, 0], st[o, k])(x) for k in (1, 2, 3))
    t = np.arange(n) * 2 * math.pi / n; ct, sn = np.cos(t), np.sin(t); q = 2 / ex
    cy = np.sign(ct) * np.abs(ct) ** q; cz = np.sign(sn) * np.abs(sn) ** q
    G = np.stack([np.broadcast_to(x[:, None], (len(x), n)), ((yb + yt) / 2)[:, None] + ((yt - yb) / 2)[:, None] * cy + slope * w[:, None] * cz * side, side * (zc + w[:, None] * cz)], -1)
    N = grid_normals(G, True); C = G.mean(1, keepdims=True); Q = G - C; Q[..., 0] = 0
    if (N * Q).sum() < 0: N = -N
    B.grid(G, mat, zone, True, N=N)


def pylon(B, M, side):
    s = lambda v: X0 - K * v; y = lambda v: YC + K * v
    top = lambda q: float(cowl_r(q))
    loft(B, [(s(2.46), y(top(2.5) - .25), y(top(2.5) - .02), 0.03 * K), (s(2.62), y(1.5), y(top(2.6) + .055), 0.17 * K), (s(2.95), y(1.2), y(top(2.9) + .13), 0.30 * K), (s(3.6), y(.95), y(2.10), 0.42 * K),
              (s(4.4), y(.80), y(2.18), 0.48 * K), (s(5.3), y(.72), y(2.22), 0.50 * K), (s(6.2), y(.68), y(2.10), 0.50 * K), (s(7.2), y(.60), y(2.0), 0.46 * K), (s(8.3), y(.54), y(1.95), 0.40 * K),
              (s(9.2), y(.62), y(1.90), 0.32 * K), (s(10.0), y(.90), y(1.86), 0.24 * K), (s(10.7), y(1.30), y(1.84), 0.15 * K), (s(11.35), y(1.75), y(1.90), 0.04 * K)], M['pylon'], PYLON, n=32, ex=3.4, side=side, zc=ZC)


def fairings(B, M, side):
    """round canoe fairings under the flaps' tracks, in the boxes of the three old ones [inf]"""
    for x0, x1, yl, yt, z, w, sl in ((-37.95, -34.9, -2.17, -1.25, 7.89, 0.27, 0.0), (-38.85, -36.3, -1.22, -0.42, 14.14, 0.27, 0.0), (-41.6, -39.4, -0.40, 0.25, 19.55, 0.21, 0.0)):
        L = x1 - x0; f = lambda u: x1 - L * u; b = lambda v: yt + (yl - yt) * v
        loft(B, [(f(0), b(.05), b(0), .02), (f(.05), b(.32), b(0), w * .42), (f(.16), b(.60), b(0), w * .72), (f(.34), b(.86), b(0), w * .95), (f(.55), b(1), b(0), w), (f(.74), b(.90), b(0), w * .86), (f(.88), b(.60), b(0), w * .58), (f(.96), b(.30), b(0), w * .3), (f(1), b(.08), b(0), .02)],
             M['fairing'], BASE, n=28, ex=2.3, side=side, zc=z)


# ---------------------------------------------------------------- fin
def fin(B, mat):
    """fin and rudder: a symmetrical aerofoil section on the old planform, with the curved dorsal fillet of the drawing
    [obs: outline of section 2.7.5: starts 4.5 m ahead of the leading edge at 1.7 m above the crown]; the old one was a
    wedge with a flat front and holes at its foot"""
    from scipy.interpolate import PchipInterpolator as P_
    le = P_([2.0, 3.05, 3.28, 3.42, 3.62, 3.86, 4.22, 4.82, 5.6, 8.0, 11.99, 12.20, 12.31, 12.36], [-58.0, -58.2, -59.9, -60.68, -61.28, -61.86, -62.35, -62.94, -63.69, -65.99, -69.81, -70.06, -70.32, -70.75])
    te = lambda y: -69.11 - (y - 2.3) * 0.3887; th = P_([2.0, 4.0, 12.0, 12.20, 12.31, 12.36], [.47, .455, .185, .155, .095, .012])
    u = 0.5 - 0.5 * np.cos(np.linspace(0, math.pi, 19)); t = 5 * (0.2969 * np.sqrt(u) - 0.126 * u - 0.3516 * u ** 2 + 0.2843 * u ** 3 - 0.1036 * u ** 4)
    ys = np.array([2.2, 2.9, 3.05, 3.12, 3.18, 3.24, 3.3, 3.36, 3.42, 3.5, 3.58, 3.66, 3.75, 3.85, 3.97, 4.1, 4.25, 4.45, 4.7, 5.0, 5.6, 6.8, 8.0, 9.4, 10.8, 11.99, 12.12, 12.22, 12.29, 12.335, 12.36]); G = []
    for y in ys:
        x = le(y) + (te(y) - le(y)) * u; z = t * th(y); G.append(np.stack([np.r_[x[::-1], x[1:]], np.full(2 * len(u) - 1, y), np.r_[z[::-1], -z[1:]]], -1))
    G = np.array(G); N = grid_normals(G, False)
    if N[5, 5, 2] < 0: N = -N
    B.grid(G, mat, FIN, N=N)


RUDDER = ((2.56, -66.50), (11.99, -71.77))                                    # hinge line (height, x) of the source model


def rudder_line(x, y, z, tex):
    a, b = RUDDER; d = np.abs(x - (a[1] + (y - a[0]) * (b[1] - a[1]) / (b[0] - a[0]))) * 0.87; hw = 0.013 * K
    return np.clip((hw - d) / tex + 0.5, 0, 1) * np.minimum(1, 2 * hw / tex + .25) * (y > 2.4) * (y < 12.1)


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
    t = np.linspace(0, 1, 400); a = math.radians(100) + t * math.radians(470); r = 0.03 + 0.30 * t ** 0.9; w = 0.012 + 0.075 * np.sin(np.pi * np.clip(t, 0, 1) ** 0.8) ** 0.9 * (0.5 + 0.5 * t)
    p = [(cx + pm * (ri + wi / 2) * math.cos(ai), cy - pm * (ri + wi / 2) * math.sin(ai)) for ri, wi, ai in zip(r, w, a)] + [(cx + pm * max(ri - wi / 2, 0) * math.cos(ai), cy - pm * max(ri - wi / 2, 0) * math.sin(ai)) for ri, wi, ai in zip(r[::-1], w[::-1], a[::-1])]
    d.polygon(p, fill=(232, 233, 232)); d.ellipse([cx - pm * .028, cy - pm * .028, cx + pm * .028, cy + pm * .028], fill=(232, 233, 232))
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
    d.rectangle([h, h, 2 * h, 2 * h], fill=(46, 48, 52))                    # blade composite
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
    opening flush with the fairing, and lay a flat dark inlet on it"""
    C = P[T].mean(1)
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
        # inlet: a narrow ramp opening into a slot 0.26 m wide, 3 mm proud of the skin
        t = np.array([-1.0, 0, 0]); t -= n * (t @ n); t /= np.linalg.norm(t); b = np.cross(n, t); o = ctr + n * 0.006
        pts = [(-.42, .012), (-.2, .035), (0.0, .075), (.16, .115), (.26, .12)]
        G = np.array([[o + t * u + b * w * e for e in (-1, 0, 1)] for u, w in np.stack([np.linspace(-.42, .26, 12), np.interp(np.linspace(-.42, .26, 12), *zip(*pts))], -1)])
        near_ = np.concatenate([P[T[near & ~k]], np.concatenate([Q, ctr[None]])[F]])                                      # laid on the skin
        for g in G.reshape(-1, 3):
            hts = []
            for a, b_, c in near_:
                e1, e2 = b_ - a, c - a; nn_ = np.cross(e1, e2); de = nn_ @ n
                if abs(de) < 1e-9: continue
                x_ = g + n * (((a - g) @ nn_) / de); w_ = np.linalg.solve(np.stack([e1, e2, nn_], 1), x_ - a)
                if w_[0] >= -1e-6 and w_[1] >= -1e-6 and w_[0] + w_[1] <= 1 + 1e-6: hts.append((x_ - g) @ n)
            hts = [v for v in hts if abs(v) < .15]
            if hts: g += n * (max(hts) + 0.012)
        add('inlet', G, np.broadcast_to(n, G.shape), None)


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
        if len(same) > 1:                                                    # cut pieces: each triangle to the first piece that holds it
            for j, o in enumerate(same):
                a, b = rng(o); k = left & (Q >= a - eps).all((1, 2)) & (Q <= b + eps).all((1, 2))
                if k.any(): put(dict(c, tris=c['tris'][k], piece=j), o); left &= ~k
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
             edge=mat('dark', ENG, (.30, .30, .30), metal=.6), duct=mat('dark', ENG, (.10, .10, .105)), core=mat('dark', ENG, (.36, .355, .345), metal=.55), hot=mat('dark', ENG, (.20, .18, .16), metal=.6), hotin=mat('dark', ENG, (.05, .045, .04)),
             blade=mat('paint', ENG, (1, 1, 1), .42, tex=TX), bladele=mat('metal', ENG, (.62, .63, .65)), spinner=mat('dark', ENG, (1, 1, 1), tex=TX), pylon=mat('paint', PYLON, (.8, .8, .8), .35), fairing=mat('paint', BASE, (.8, .8, .8), .35),
             tyre=mat('dark', GEAR, (1, 1, 1), tex=TX), hub=mat('dark', GEAR, (1, 1, 1), metal=.35, tex=TX), skin=mat('paint', BASE, (.8, .8, .8), .35), inlet=mat('dark', BASE, (.012, .012, .013)), wroot=mat('paint', BASE, (.9, .9, .9), .35, tex=0), fin=mat('paint', FIN, (.8, .8, .8), .35), well=mat('dark', BASE, (.032, .032, .032)), wellz=mat('dark', INT, (.030, .030, .030)))
    mats[M['wroot']]['white'] = 2.0
    B = Build()
    def add(what, G, nn, F):
        if what == 'fill': B.add(G, nn, F, M['skin'], BASE)
        else: B.grid(G, M['inlet'], BASE, N=np.array(nn))
    close_scoops(P, N, T, lab, drop, add); fin(B, M['fin']); sk = np.isin(lab, (17, 49)) & (tm == 1) & (Z[T[:, 0]] == BASE) & ~drop; Va = np.abs(P[T]); slab = (lab == 49) & (tm == 1) & (Va[..., 2].min(1) > 3.05) & (Va[..., 2].max(1) < 4.1) & (Va[..., 0].min(1) > 36.1) & (Va[..., 0].max(1) < 36.9) & (Va[..., 1].min(1) > 1.95); sk &= ~slab
    # (not beside windows, doors and wells: their straight edges stay where they are)
    from scipy.spatial import cKDTree
    near = cKDTree(P[np.unique(T[~sk & ~drop & np.isin(tm, [i for i, q in enumerate(h['mats']) if q['kind'] == 'glass' or q['zone'] in (GDOOR, INT)] + [17, 18, 19, 21, 25, M['well']])])])
    sk &= ~(near.query(P[T], distance_upper_bound=0.06)[0].min(1) < 0.06)
    B.add(*(lambda q: (q[0], q[1], q[3], 1, BASE, q[2]))(smooth_skin(P, N, UV, T, sk))); drop |= sk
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
    B.add(f.reshape(-1, 3), nf.reshape(-1, 3), np.arange(3 * wr.sum()).reshape(-1, 3), M['wroot'], BASE, uw[T[wr]].reshape(-1, 2)); drop |= wr
    for side in (1, -1): nacelle(B, M, side); fan(B, M, side); pylon(B, M, side); fairings(B, M, side); wells(B, M, side, uvw)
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
        atlas.source_path = lambda key: src; patch_atlas()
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
    LV.title_box(c, img, 0.335 * c.H, c.doors[0] + 1.7 * k, c.winY + 0.2 * k); fin = c.fin_proper()
    c.gradient([(0.0, U['united']), (0.3, U['united']), (0.5, '#002A86'), (0.75, '#0048B2'), (1.0, '#0872C6')], c.fv, where=fin)
    g = LV.art.united_globe(2048, bg=U['united'], tile=U['sky']); m = Image.new('RGBA', (2176, 2176), (255, 255, 255, 0)); m.paste(g, (64, 64))   # (empty rim: no
    c.fin_decal(m, 0.59, 0.10, 0.96 * 2176 / 2048, where=fin)                                                  #  smear where the ring touches the picture's edge)
    c.engines(U['united']); c.tips('#F3F3F3');             # (raked tips: wing colour [inf])
    c.hstab('#DADCDE'); c.pylons('#E4E6E8'); c.gear_doors(U['gray'])   # (belly doors: colour of the belly)


def livery(size=4096):
    """data/liveries/UAL/b77w-hi.webp at `size` px (mid and lo as usual) and the manifest"""
    import build, paint
    from paint import Canvas
    st = common.apply_stretch; common.apply_stretch = lambda P, *a: np.asarray(st(P, *a), np.float32)            # (half the memory: 4096 px is 4 x the usual bake)
    ld = sfom.load; sfom.load = lambda *a, **k: (lambda m: dict(m, nrm=m['nrm'].astype(np.float32), pos=m['pos'].astype(np.float32)))(ld(*a, **k))
    rs = paint.raster; paint.raster = lambda *a: (lambda t, b: (t, b.astype(np.float32)))(*rs(*a))
    c = Canvas(os.path.join(common.MD, KEY + '.sfom'), KEY, size); build.save_frame(KEY, c)
    f = c.part == 'fus'; c.detail0[:] = 1.0; c.detail0[f] = 1 - DOOR_DARK * door_lines(c.s[f], c.y[f], c.z[f], c.tex[f]); g = c.part == 'fin'; c.detail0[g] = 1 - DOOR_DARK * rudder_line(-c.s[g], c.y[g], c.z[g], c.tex[g]); c.keep[:] = 0; c.reset(); united(c)
    for x, a, b, w, r in MAIN:                                                # the doors' small windows
        q = np.flatnonzero(f & (np.abs(c.s - x * K) < .2) & (np.abs(c.y - c.winY) < .4) & (np.abs(c.z) > .5)); dx = np.abs(c.s[q] - x * K) - 0.02; dy = np.abs(c.y[q] - c.winY) - 0.08
        c.win[q] = np.maximum(c.win[q], np.clip(0.5 - (np.hypot(np.maximum(dx, 0), np.maximum(dy, 0)) - 0.05) / c.tex[q], 0, 1))
    img = c.finish(); base = os.path.join(common.LIV, 'UAL', KEY)
    for res, n, ql in (('hi', size, 90), ('mid', 1024, 86), ('lo', 512, 80)): (img if n == size else img.resize((n, n), Image.BOX)).save(f'{base}-{res}.webp', 'WEBP', quality=ql, method=6, alpha_quality=80)
    print('UAL', size, 'px,', os.path.getsize(base + '-hi.webp') // 1024, 'KB'); build.write_manifest()


if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('--out', default=None); ap.add_argument('--size', type=int, default=2048); ap.add_argument('--keep', default=None, help='also save the model before the atlas here')
    ap.add_argument('--livery', type=int, nargs='?', const=4096, help='only bake the United livery on the present model, at this size')
    ap.add_argument('--new-layout', action='store_true', help='pack the charts anew instead of keeping them where the committed liveries expect them')
    a = ap.parse_args(); NEW_LAYOUT = a.new_layout; livery(a.livery) if a.livery else process(a.out, a.size, a.keep)
