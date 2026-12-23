#!/usr/bin/env python3
"""Close-up version of the 787 model (data/models/b788.sfom, drawn as 787-8 / -9 / -10) and of its liveries.

The converted FlightAirMap B788 (refs/cache/models_orig/b788.sfom, tools/convert_models.py) is right in its overall shape but
coarse: a 20-sided nacelle with a torn nozzle edge, a pylon and flap-track fairings made of a few flat triangles, a raked wing
tip of six sections with a stepped trailing edge, and a livery atlas of 24.5 px per metre. This tool keeps the fuselage, the
wing inboard of |z| = 25.4 (all flaps, ailerons and slats), the tailplane, the fin, the doors, the windows and every overall
dimension, and replaces the rest:

  nacelle   lip, inlet, fan case, fan cowl and fan nozzle with 20 shallow chevrons, core cowl, core nozzle, plug: surfaces of
            revolution with 200 segments, closed (the nozzle edge has a thickness and an inner wall; dark rings behind the fan)
  fan       GEnx-1B: 18 curved wide-chord blades with a metal leading edge, spinner with its white spiral (every United 787 has
            GEnx-1B engines; measured: docs/research/engines_777_787.md, test: tools/models/test_engines.mjs); behind it splitter lip, booster vanes, dark duct. Built so that js/anim/wheelspin.js findFans finds it (a hub and 18 equal parts)
  pylon     one lofted body from the top of the fan cowl to the wing's lower surface (zone 7)
  wing tip  a loft from the wing's own section at |z| = 25.4 to the tip: sweep growing smoothly, same tip point, one paint edge
  fairings  five closed canoe bodies per side in the places of the source's flat ones (zone 0, parts of their own; their
            boxes are written to head.hero.fairings for the flap animation)
  mast      fuel jettison mast per side at |z| 20.99, a round open tube in the place of the source's rod (fixed wing, head.hero.mast)
  atlas     a layout of its own (4096 px): fuselage sides about 110 px per metre, crown and keel less; the plug bands as before
  livery    tools/liveries/liveries.py painted into it (HeroCanvas): the swoop follows the fuselage's own smooth centre line
            (not the belly fairing or the antennas), line width measured across the line, fin colour ends at the fin root

What is read from a drawing (obs) and what is not (inf) is stated at every number below; the drawing is Boeing D6-58333 Rev Q
(787 ACAP, Oct 2025) §2.2.2 (general dimensions 787-9, 20 ft grid), measured on the page's own 201 dpi image (16.4 px per m,
so +-0.03 m), docs/ATTRIBUTION.md.

Usage: python3 tools/models/hero_787.py [--model] [--liveries [BRAND ...]] [--out DIR]      (default: both, in place)
Always starts from refs/cache/models_orig/b788.sfom, so it can be run again. Run after tools/convert_models.py b788; do not run
tools/liveries/atlas.py or tools/liveries/build.py --models b788 afterwards (they would write the coarse version back).
"""
import argparse, io, json, math, os, sys, time
import numpy as np
from PIL import Image
from scipy.interpolate import CubicSpline, PchipInterpolator
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'liveries'))
import atlas, common, sfom, windows
from paint import Canvas
from raster import raster

KEY = 'b788'
S_ATLAS = 4096                 # chart rectangles are in pixels of this size
S_NEUTRAL = 2048               # the neutral texture inside the .sfom
PAD = 12

# ------------------------------------------------------------------------------------------------ dimensions (model units = m / 1.00063)
XL = -17.59                    # inlet lip (source model; obs 20.80 m on the 787-9 with its 3.05 m forward plug = 17.75 m)
YC, ZC = -2.28, 9.73           # nacelle axis (source model; obs 9.91 m from the centre line at the lip: kept, as the wing's pylon station)
R_MAX = 1.9206                 # obs 3.87 m over the cowl in side view; the source's 3.84 m kept (dims.low = the lowest point of the nacelle)
R_LIP = 1.57                   # obs highlight radius (front view, inner circle)
R_THROAT = 1.37                # inf
R_FAN = 1.411                  # obs GEnx-1B fan diameter 111.1 in (GE Aerospace data sheet)
N_BLADE = 18                   # obs GEnx-1B (GE Aerospace)
N_CHEV = 20                    # obs: chevron pitch 0.46 m +- 0.05 at mid height in the side view, circumference 9.4 m at the nozzle
A_NOTCH, A_TIP = 5.42, 5.72    # chevron notches / tips aft of the lip (obs 5.5 / 5.8 on the drawing; source model 5.72)
NSEG = 200
Z_CUT = 25.4                   # wing kept as it is inboard of this (the outboard aileron ends at 24.9)
ZNAV = 28.98                   # section through the vertex the app takes for the navigation light
Z_PAINT = 26.9                 # paint edge of the tip = where the leading edge starts to sweep back (obs 3.2 m from the tip)


# ------------------------------------------------------------------------------------------------ small geometry kit
class Geo:
    """new surfaces: vertices with normal, texture coordinates (for source textures), zone; triangles with material name,
    livery part (atlas.PARTS), sub index and chart group; chart coordinates (metres) per vertex"""
    def __init__(self): self.P, self.N, self.UV, self.Z, self.Q, self.T, self.tri = [], [], [], [], [], [], []; self.nv = 0

    def add(self, P, N, tri, mat, zone, part=None, sub=0, grp=-1, Q=None, uv=None):
        P = np.asarray(P, float).reshape(-1, 3); N = np.asarray(N, float).reshape(-1, 3); n = len(P)
        N = N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
        tri = np.asarray(tri, np.int64).reshape(-1, 3)
        a = np.cross(P[tri[:, 1]] - P[tri[:, 0]], P[tri[:, 2]] - P[tri[:, 0]]); ar = np.linalg.norm(a, axis=1)
        tri = tri[ar > 1e-9]; a = a[ar > 1e-9]
        bad = (a * N[tri].sum(1)).sum(1) < 0; tri[bad] = tri[bad][:, [0, 2, 1]]      # winding follows the normals
        uv = np.zeros((n, 2)) if uv is None else np.asarray(uv, float).reshape(-1, 2); Q = np.zeros((n, 2)) if Q is None else np.asarray(Q, float).reshape(-1, 2)
        used = np.unique(tri); rm = np.full(n, -1); rm[used] = np.arange(len(used)); n = len(used)
        self.P.append(P[used]); self.N.append(N[used]); self.Z.append(np.full(n, zone)); self.UV.append(uv[used]); self.Q.append(Q[used])
        self.T.append(rm[tri] + self.nv); self.tri += [(mat, part, sub, grp)] * len(tri); self.nv += n

    def grid(self, P, ref, mat, zone, N=None, wrap=False, rows=None, **kw):
        """P (nu, nv, 3); ref: function(P) -> outward direction (only its sign is used); wrap: the v direction is closed (first
        = last column); rows: slice of rows to emit (normals always from the whole grid, so neighbours of another material
        shade as one surface)"""
        P = np.asarray(P, float)
        if N is None: N = grid_normals(P, wrap); s = np.sign((N * ref(P)).sum(-1).mean()) or 1.0; N = N * s
        r = rows if rows is not None else slice(0, P.shape[0]); P2, N2 = P[r], N[r]
        for k in ('Q', 'uv'):
            if kw.get(k) is not None: kw[k] = np.asarray(kw[k])[r]
        self.add(P2, N2, grid_tris(*P2.shape[:2]), mat, zone, **kw)
        return N

    def arrays(self):
        return (np.concatenate(self.P), np.concatenate(self.N), np.concatenate(self.UV), np.concatenate(self.Z), np.concatenate(self.Q), np.concatenate(self.T))


def grid_tris(nu, nv):
    i = np.arange(nu - 1)[:, None] * nv + np.arange(nv - 1)[None]
    a, b, c, d = i, i + 1, i + nv, i + nv + 1
    return np.concatenate([np.stack([a, c, b], -1).reshape(-1, 3), np.stack([b, c, d], -1).reshape(-1, 3)])


def grid_normals(P, wrap=False):
    if wrap:
        Q = np.concatenate([P[:, -2:-1], P, P[:, 1:2]], 1); dv = Q[:, 2:] - Q[:, :-2]
    else: dv = np.gradient(P, axis=1)
    du = np.gradient(P, axis=0) if P.shape[0] > 1 else np.zeros_like(P)
    N = np.cross(du, dv); L = np.linalg.norm(N, axis=-1)
    bad = L < 1e-9                                                         # a pole row: the mean of the next row's normals
    N = N / np.maximum(L, 1e-12)[..., None]
    for i in np.where(bad.all(1))[0]:
        j = i + 1 if i == 0 else i - 1; n = N[j].mean(0); N[i] = n / max(np.linalg.norm(n), 1e-9)
    return N


def ccos(n): return (1 - np.cos(np.linspace(0, np.pi, n))) / 2             # cosine spacing 0..1
def smooth(x): x = np.clip(x, 0, 1); return x * x * (3 - 2 * x)


# ------------------------------------------------------------------------------------------------ engine
def cowl_r(a):
    """outer radius of the nacelle, a m aft of the lip (obs: side view 1.94 at 0.9-1.3, 1.90 at 3.1, 1.82 at 4.05, 1.61 at 5.4,
    1.50 at the chevron tips; plan view 1.93 at 3.04, 1.82 at 4.26, 1.64 at 5.26)"""
    a = np.asarray(a, float)
    f = CubicSpline([2.1, 3.0, 3.9, 4.6, 5.2, 5.72, 6.0], [R_MAX, 1.913, 1.852, 1.762, 1.648, 1.520, 1.442], bc_type=((1, 0.0), 'natural'))
    e = R_LIP + (R_MAX - R_LIP) * np.sqrt(np.clip(1 - (1 - np.minimum(a, 2.1) / 2.1) ** 2, 0, 1))
    return np.where(a < 2.1, e, f(a))


def scarf(a, y):
    """the inlet plane leans 4 deg, the upper lip ahead (obs: 0.24 m over the lip's height in side view)"""
    return 0.07 * (R_LIP - y) * (1 - smooth(np.asarray(a) / 1.3))


def ring(zc, a, r, th, lean=True):
    """points of revolution: a, r (nu,) or (nu, nv) aft distance and radius, th (nv,) angle from the top towards starboard"""
    a = np.asarray(a, float); r = np.asarray(r, float)
    if a.ndim == 1: a = np.repeat(a[:, None], len(th), 1)
    if r.ndim == 1: r = np.repeat(r[:, None], len(th), 1)
    y = r * np.cos(th); z = r * np.sin(th)
    return np.stack([XL - a - (scarf(a, y) if lean else 0), YC + y, zc + z], -1)


def line(G, zc, a, th, w=0.010, r=None, lean=True, mat='seam', lift=0.0035):
    """a thin line of width w on the cowl (radius r(a)): stations a, angles th in degrees from the top"""
    a, th = np.broadcast_arrays(np.asarray(a, float), np.radians(np.asarray(th, float))); rr = (cowl_r if r is None else r)(a) + lift; y, z = rr * np.cos(th), rr * np.sin(th)
    C = np.stack([XL - a - (scarf(a, y) if lean else 0), YC + y, zc + z], -1); n = np.stack([0 * a, np.cos(th), np.sin(th)], -1); q = np.cross(n, np.gradient(C, axis=0)); q /= np.linalg.norm(q, axis=1, keepdims=True); P = np.stack([C - q * w / 2, C + q * w / 2]); G.grid(P, None, mat, 2, N=np.stack([n, n]))


def frame(G, zc, a0, a1, t0, t1, r=None, lean=True, w=0.008):
    """outline of a rectangular hatch"""
    u = np.linspace(0, 1, 5); line(G, zc, a0 + (a1 - a0) * u, t0, w, r, lean); line(G, zc, a0 + (a1 - a0) * u, t1, w, r, lean); line(G, zc, a0, t0 + (t1 - t0) * u, w, r, lean); line(G, zc, a1, t0 + (t1 - t0) * u, w, r, lean)


def seams(G, zc):
    """what lies on the painted cowl, 3 mm proud, so that the livery's texture keeps its layout: bare metal of the lip to 0.75 m, joints inlet | fan cowl | reverser
    and the ring of the sleeve (obs: docs/research/engines_777_787.md, X1 and X2), split at the keel with latches and hatches (obs; number and places inf)"""
    td = np.linspace(0, 360, NSEG + 1); th = np.radians(td); a = np.array([0.50, 0.56, 0.62, 0.69, 0.75]); P = ring(zc, a, cowl_r(a) + np.array([0, .003, .003, .003, .003]), th); N = grid_normals(P, True); ax = np.stack([0 * P[..., 0], P[..., 1] - YC, P[..., 2] - zc], -1); G.grid(P, None, 'lip', 2, N=N * np.sign((N * ax).sum(-1).mean()))
    for s, w in ((0.754, .008), (1.20, .011), (3.08, .012), (4.72, .008)): line(G, zc, np.full(NSEG + 1, s), td, w)
    for a0, a1 in ((1.22, 3.06), (3.10, 4.88)): line(G, zc, np.linspace(a0, a1, 14), 180, .010)
    for s in (1.45, 1.90, 2.35, 2.80, 3.40, 3.95, 4.45): line(G, zc, np.linspace(s - .07, s + .07, 2), 180, .055, mat='latch', lift=.005)
    for sd in (-1, 1): line(G, zc, np.linspace(1.22, 2.0, 7), sd * 11, .008); frame(G, zc, 1.50, 1.95, sd * 122, sd * 136); frame(G, zc, 3.30, 3.62, sd * 118, sd * 130); frame(G, zc, 2.35, 2.60, sd * 70, sd * 78)


def behind_fan(G, zc):
    """what one sees between the blades (obs: X3): the light lip of the splitter at r 0.88 m, inside it the booster's stator vanes from r 0.66 m, outside it the
    dark bypass duct. Everything ends in dark discs"""
    th = np.linspace(0, 2 * np.pi, NSEG // 4 + 1); q = np.linspace(-np.pi / 2, np.pi / 2, 5); a, r = 2.02 + .014 * (1 - np.cos(q)), 0.88 + .014 * np.sin(q)
    out = lambda P: np.stack([np.zeros(P.shape[:-1]), P[..., 1] - YC, P[..., 2] - zc], -1); inn = lambda P: -out(P); fwd = lambda P: np.broadcast_to([1.0, 0, 0], P.shape)
    C = np.stack([np.full(len(th), XL - 2.034), YC + .88 * np.cos(th), zc + .88 * np.sin(th)], -1); G.grid(ring(zc, a, r, th, False), lambda P: P - C[None], 'splitter', 2)
    G.grid(ring(zc, np.array([2.03, 2.95]), np.array([.894, .92]), th, False), out, 'dark', 2); G.grid(ring(zc, np.array([2.03, 2.40]), np.array([.866, .85]), th, False), inn, 'dark', 2); G.grid(ring(zc, np.array([1.90, 2.40]), np.array([.62, .655]), th, False), out, 'dark', 2)
    G.grid(ring(zc, np.full(2, 2.95), np.array([1.50, .90]), th, False), fwd, 'dark', 2); G.grid(ring(zc, np.full(2, 2.40), np.array([.87, .02]), th, False), fwd, 'dark', 2); G.grid(ring(zc, np.array([1.94, 2.4, 2.96]), np.array([1.43, 1.455, 1.495]), th, False), inn, 'dark', 2)
    # dark fairing round the front end of the pylon, which stands in the duct from a = 2.15 m on: front and both sides
    tb = np.radians(np.linspace(-34, 34, 9)); G.grid(ring(zc, np.full(2, 2.11), np.array([1.49, .90]), tb, False), fwd, 'dark', 2)
    for s in (0, -1): P = np.stack([ring(zc, np.full(2, a_), np.array([1.49, .90]), tb[[s]], False)[:, 0] for a_ in (2.11, 2.95)]); G.grid(P, lambda q_: np.broadcast_to([0, -abs(math.sin(tb[s])), math.copysign(math.cos(tb[s]), tb[s])], q_.shape), 'dark', 2)
    n = 64; k = np.arange(n) * 2 * np.pi / n
    for a_ in k:                                                            # stator vanes: thin plates turned 35 deg, the leading edge against the fan's turn
        P = np.array([[[XL - 2.09 - .10 * v, YC + rr * math.cos(a_ - .07 * v * .77 / rr), zc + rr * math.sin(a_ - .07 * v * .77 / rr)] for v in (0, 1)] for rr in (.64, .87)]); G.grid(P, lambda q_: np.broadcast_to([1.0, -.6 * math.sin(a_), .6 * math.cos(a_)], q_.shape), 'vane', 2)


def engine(G, zc, sub):
    """one engine. th grows clockwise seen from behind on both sides: the two engines are the same part, not mirror images"""
    th = np.linspace(0, 2 * np.pi, NSEG + 1)
    axis = lambda P: np.stack([np.zeros(P.shape[:-1]), P[..., 1] - YC, P[..., 2] - zc], -1)
    inward = lambda P: -axis(P)
    aft = lambda P: np.broadcast_to([-1.0, 0, 0], P.shape); fwd = lambda P: np.broadcast_to([1.0, 0, 0], P.shape)
    # chevrons: rounded triangles, 10 segments each, one point at the top of the nozzle (under the pylon)
    ph = (th * N_CHEV / (2 * np.pi)) % 1.0; w = np.abs(ph - 0.5) * 2         # 1 at a tip, 0 at a notch
    w = 0.5 - np.arcsin(0.93 * np.cos(np.pi * w)) / (2 * math.asin(0.93))    # rounded at both ends
    aE = A_NOTCH + (A_TIP - A_NOTCH) * w
    # lip + outer cowl in one grid (one shading), lip metal to a = 0.55 (inf)
    ln = 9; al = 0.55 * (np.linspace(0, 1, ln) ** 2.2); ac = np.concatenate([np.linspace(0.55, 2.1, 7)[1:], np.linspace(2.1, 4.9, 9)[1:]])
    A = np.repeat(np.concatenate([al, ac])[:, None], len(th), 1)
    last = [4.9 + (aE - 4.9) * t for t in (0.45, 0.8, 1.0)]
    A = np.concatenate([A, np.stack(last)], 0); R = cowl_r(A)
    R[-1] -= 0.012 * w; R[-2] -= 0.003 * w                                  # the chevron tips are bent into the stream a little
    P = ring(zc, A, R, th); N = grid_normals(P, True); N *= np.sign((N * axis(P)).sum(-1).mean())
    # inner side of the lip: a quarter ellipse from the highlight to the throat; the highlight's normal points forward
    ti = np.linspace(0, 1, 9)[1:] ** 1.6; ai = 0.55 * ti; ri = R_THROAT + (R_LIP - R_THROAT) * (1 - np.sqrt(1 - (1 - ti) ** 2))
    Pi = ring(zc, np.concatenate([[0], ai]), np.concatenate([[R_LIP], ri]), th); Ni = grid_normals(Pi, True); Ni *= np.sign((Ni * inward(Pi)).sum(-1).mean())
    N[0] = Ni[0] = np.array([1.0, 0.07, 0]) / math.hypot(1, 0.07)
    G.grid(P, axis, 'lip', 2, N=N, rows=slice(0, ln)); G.grid(Pi, inward, 'lip', 2, N=Ni)
    q = np.stack([A, np.repeat(th[None], len(A), 0) * R_MAX * 0.95], -1)
    G.grid(P, axis, 'paint', 2, N=N, rows=slice(ln - 1, None), part='eng', sub=sub, grp=('cowl', sub), Q=q)
    # fan case: throat -> fan -> dark ring with the outlet guide vanes' shadow behind the blades
    ab = np.array([0.55, 0.75, 1.0, 1.25, 1.42]); rb = np.array([R_THROAT, 1.374, 1.392, 1.413, 1.425])
    t1, t2 = th[::2], th[::4]                                             # (the coarser dark discs reach a few mm into the walls: no light at the joint)
    Pb = ring(zc, ab, rb, t1); G.grid(Pb, inward, 'liner', 2)
    G.grid(ring(zc, np.array([1.42, 1.95]), np.full(2, 1.425), t1), inward, 'case', 2)
    behind_fan(G, zc)
    seams(G, zc)
    # fan nozzle: edge (thickness 1.8 cm, inf), inner wall, dark ring at its front
    Pe = np.stack([P[-1], P[-1] - 0.018 * axis(P[-1]) / np.linalg.norm(axis(P[-1]), axis=-1, keepdims=True)]); G.grid(Pe, aft, 'nozzle', 2, N=np.broadcast_to([-1.0, 0, 0], Pe.shape))
    An = np.stack([3.1 + (aE - 3.1) * t for t in (0, 0.35, 0.65, 0.88, 1.0)]); rn = np.interp(An, [3.1, 4.2, 4.9], [1.64, 1.66, 1.62]); k = smooth((An - 4.3) / 0.9)
    Rn = rn * (1 - k) + (cowl_r(An) - 0.018) * k; Rn[-1] = R[-1] - 0.018
    Pn = ring(zc, An, Rn, th); G.grid(Pn, inward, 'nozzle', 2, wrap=True, N=None)
    G.grid(ring(zc, np.full(2, 3.1), np.array([1.65, 1.05]), t2, False), aft, 'dark', 2)
    # core cowl (metal), core nozzle (heat-tinted), its inner wall, the plug (obs: nozzle exit 6.3 m aft of the lip with r 0.70,
    # plug r 0.52 there, plug tip at 7.9 m; the rest inf)
    fc = PchipInterpolator([3.1, 3.9, 4.6, 5.2, 5.75, 6.3], [1.06, 1.11, 1.07, 0.955, 0.825, 0.70])
    for sd in (-1, 1):                                                      # hatches and seams of the core cowl (obs: rectangular outlines on X1; places inf)
        frame(G, zc, 4.98, 5.42, sd * 62, sd * 92, fc, False); frame(G, zc, 5.0, 5.36, sd * 112, sd * 136, fc, False); line(G, zc, np.linspace(4.2, 5.74, 8), sd * 22, .008, fc, False)
    line(G, zc, np.full(NSEG // 2 + 1, 5.75), np.degrees(t1), .012, fc, False)
    ax = np.concatenate([np.linspace(3.1, 5.75, 10), np.linspace(5.75, 6.3, 4)[1:]]); Pc = ring(zc, ax, fc(ax), t1, False); Nc = grid_normals(Pc, True); Nc *= np.sign((Nc * axis(Pc)).sum(-1).mean())
    G.grid(Pc, axis, 'core', 2, N=Nc, rows=slice(0, 10)); G.grid(Pc, axis, 'hot', 2, N=Nc, rows=slice(9, None))
    Pr = ring(zc, np.full(2, 6.3), np.array([0.70, 0.686]), t1, False); G.grid(Pr, aft, 'hot', 2, N=np.broadcast_to([-1.0, 0, 0], Pr.shape))
    G.grid(ring(zc, np.array([6.3, 6.0, 5.6]), np.array([0.686, 0.715, 0.73]), t1, False), inward, 'hotin', 2)
    G.grid(ring(zc, np.full(2, 5.6), np.array([0.738, 0.40]), t2, False), aft, 'dark', 2)
    fp = CubicSpline([5.6, 6.0, 6.3, 6.8, 7.3, 7.7, 7.85], [0.50, 0.535, 0.52, 0.40, 0.225, 0.075, 0.02])
    ap = np.concatenate([np.linspace(5.6, 7.7, 12), [7.78, 7.85, 7.862]]); rp = np.maximum(fp(np.minimum(ap, 7.85)), 0); rp[-1] = 0.0
    G.grid(ring(zc, ap, rp, t1, False), axis, 'hot', 2)
    fan(G, zc)
    # nacelle strake (chine) on the inboard side: a thin closed plate standing on the cowl (source: x -19.05..-20.78, 43 deg from
    # the top; shape inf)
    sg = np.sign(zc); ta = -sg * math.radians(56)
    s = np.linspace(0, 1, 13); a = 1.50 + 1.75 * s; h = 0.30 * np.sin(np.pi * np.clip(s, 0, 1) ** 0.75) ** 0.7 * (1 - 0.15 * s); h[0] = h[-1] = 0.0
    er = np.array([0, math.cos(ta), math.sin(ta)]); et = np.array([0, -math.sin(ta), math.cos(ta)]); r0 = cowl_r(a) - 0.02
    c = np.stack([XL - a, np.zeros(13), np.zeros(13)], -1) + np.array([0, YC, zc])
    for sd in (-1, 1):
        wd = 0.014 * np.sin(np.pi * np.clip(s, 0.02, 0.98)) ** 0.5
        base_ = c + er * r0[:, None] + et * (sd * (wd + 0.012))[:, None]; top_ = c + er * (r0 + h)[:, None] + et * (sd * wd * 0.35)[:, None]
        G.grid(np.stack([base_, (base_ + top_) / 2, top_]), lambda P, sd=sd: np.broadcast_to(et * sd, P.shape), 'paint', 2, part='eng', sub=sub, grp=('strake', sub, sd),
               Q=np.stack([np.stack([a, np.full(13, v) * 0.3], -1) for v in (0, 0.5, 1)]))
    ru = np.stack([c + er * (r0 + h)[:, None] + et * (sd * 0.014 * np.sin(np.pi * np.clip(s, 0.02, 0.98)) ** 0.5 * 0.35)[:, None] for sd in (-1, 1)])
    G.grid(ru, lambda P: np.broadcast_to(er, P.shape), 'paint', 2, part='eng', sub=sub, grp=('straketop', sub), Q=np.stack([np.stack([a, np.full(13, v)], -1) for v in (0, 0.03)]))


def fan(G, zc):
    """18 separate blades (closed, buried in the hub, not joined to it) and the hub with the spinner. The GEnx-1B turns clockwise seen from the front
    (obs: EASA IM.E.102; js/anim/wheelspin.js FAN_TURN), so the leading edge leads towards smaller angles. Blade as seen from the front (obs: X3,
    docs/research/engines_777_787.md): width and line of the leading edge over the radius, metal sheath over 18 % of the chord; chord and camber inf"""
    R0 = 0.485; nr = 13; t = np.linspace(0, 1, nr) ** 0.95; r = 0.44 + (R_FAN - 0.44) * t; q = r / R0
    wide = np.radians(np.interp(q, [1.09, 1.40, 1.79, 2.03, 2.34, 2.50, R_FAN / R0], [7.5, 8.4, 13.6, 16.7, 19.2, 20.0, 21.8])) * r
    wide = np.convolve(np.r_[wide[0], wide, wide[-1]], [.25, .5, .25], 'valid'); wide[[0, -1]] = math.radians(7.5) * r[0], math.radians(21.8) * r[-1]
    chord = np.interp(q, [0.9, 1.4, 2.0, 2.5, 2.92], [0.41, 0.44, 0.50, 0.56, 0.585]); camb = np.radians(np.interp(q, [0.9, 1.4, 2.0, 2.5, 2.92], [40, 33, 21, 11, 5]))
    lead_ = np.radians(PchipInterpolator([0.9, 1.0, 1.4, 1.79, 2.03, 2.34, 2.5, 2.81, 2.95], [6.2, 5.7, 3.2, 0.6, 0.0, 0.0, 0.4, 1.1, 1.6])(q)); thick = np.interp(t, [0, 0.4, 1], [0.034, 0.024, 0.012])
    u = np.array([0, 0.015, 0.07, 0.18, 0.36, 0.58, 0.80, 1.0]); nu = len(u); ns = 4   # (ns columns of metal sheath)
    cam = lambda q, k: (np.tan(k / 2) * 0.5) * (1 - (2 * q - 1) ** 2)       # camber line height / chord (small-angle arc)
    tk = lambda q: 2.6 * (np.sqrt(np.clip(q, 0, 1)) * (1 - q) * 0.62 + 0.10 * np.sin(np.pi * q))
    sec = []
    for j in range(nr):
        up = np.stack([u, cam(u, camb[j]) + tk(u) * thick[j] / 2 / chord[j] * 1.2 + 0.0016 / chord[j]], -1)
        lo = np.stack([u, cam(u, camb[j]) - tk(u) * thick[j] / 2 / chord[j] * 1.2 - 0.0016 / chord[j]], -1)
        c = np.concatenate([up, lo[::-1]]) * chord[j]                       # closed loop: LE -> TE on the suction side, back on the other
        # chordwise: aft and against the turn (+th); the suction side looks forward and against the turn. Stagger: the angle that gives the measured width
        tan_ = lambda g: c[:, 0] * math.sin(g) + c[:, 1] * math.cos(g); g = np.linspace(0, math.radians(80), 801); g = g[np.argmin([abs(np.ptp(tan_(v)) - wide[j]) for v in g])]
        ax = c[:, 0] * math.cos(g) - c[:, 1] * math.sin(g); sec.append(np.stack([ax, tan_(g) / r[j] - lead_[j], np.full(len(c), r[j]), np.full(len(c), g)], -1))
    sec = np.array(sec); mid_ = 0.5 * (sec[:, 0, 0] + sec[:, nu - 1, 0]); sec[..., 0] = -19.275 - (sec[..., 0] - mid_[:, None]) - 0.03 * np.sin(np.pi * t)[:, None]    # stacked at mid chord, bowed 3 cm aft (inf)
    n = sec.shape[1]
    for k in range(N_BLADE):
        a = sec[..., 1] + k * 2 * np.pi / N_BLADE; rr = sec[..., 2]
        P = np.stack([sec[..., 0], YC + rr * np.cos(a), zc + rr * np.sin(a)], -1)
        # two sides (one shading each), split at 18 % of the chord into metal sheath and dark composite
        for side in (0, 1):
            col = np.arange(nu) if side == 0 else np.arange(n - 1, nu - 1, -1)
            S = P[:, col]; oth = P[:, np.arange(n - 1, nu - 1, -1) if side == 0 else np.arange(nu)]
            Ns = grid_normals(S); sg = np.sign((Ns * (S - oth)).sum(-1)[:, 2:-1].mean()); Ns = Ns * sg
            lead = S[:, 0] - S[:, 2]; lead /= np.linalg.norm(lead, axis=-1, keepdims=True); Ns[:, 0] = Ns[:, 0] * 0.35 + lead * 0.94
            G.add(S[:, :ns], Ns[:, :ns], grid_tris(nr, ns), 'bladele', 2); G.add(S[:, ns - 1:], Ns[:, ns - 1:], grid_tris(nr, nu - ns + 1), 'blade', 2)
        for e, s in ((slice(0, 2), 0), (slice(nu - 1, nu + 1), 1)):         # closing strips at the two edges (3 mm)
            E = P[:, [0, n - 1]] if s == 0 else P[:, [nu - 1, nu]]
            d = (P[:, 0] - P[:, nu - 1]) * (1 if s == 0 else -1); G.add(E, np.repeat(d[:, None], 2, 1), grid_tris(nr, 2), 'bladele' if s == 0 else 'blade', 2)
        cap = np.concatenate([[P[-1].mean(0)], P[-1], P[-1][:1]]); G.add(cap, np.repeat([[0, math.cos(k * 2 * np.pi / N_BLADE), math.sin(k * 2 * np.pi / N_BLADE)]], len(cap), 0),
            [(0, i, i + 1) for i in range(1, n + 1)], 'blade', 2)
    # hub: spinner 1.58 base radii long (obs: X4), slightly blunt at the tip, then a cylinder
    nt = 72; ph = np.linspace(0, 2 * np.pi, nt + 1); LS = 1.58 * R0; XT = -19.12 + LS
    prof = lambda s: np.sqrt((1 - (1 - np.minimum(s, 1.0)) ** 1.34 + .02) ** 2 - .02 ** 2) / math.sqrt(1.02 ** 2 - .02 ** 2); xr = lambda s: (XT - LS * np.minimum(s, 1.0), R0 * prof(np.maximum(s, 0)))
    s = np.concatenate([np.linspace(0, 1, 27) ** 1.3, [1.06, 1.35]]); xs, rs = xr(s); xs[-2:] = (-19.18, -19.50); rs[-2:] = (0.488, 0.488)
    P = np.stack([np.repeat(xs[:, None], nt + 1, 1), YC + rs[:, None] * np.cos(ph), zc + rs[:, None] * np.sin(ph)], -1)
    N = grid_normals(P, True); ax = np.stack([np.full(P.shape[:2], 0.25), P[..., 1] - YC, P[..., 2] - zc], -1); N *= np.sign((N * ax).sum(-1).mean()); N[0] = (1, 0, 0)
    G.add(P, N, grid_tris(len(s), nt + 1), 'spinner', 2)
    # the white spiral (obs: X4 and X5 unrolled): a cap on the tip, from it a band of constant width 0.13 of the length that winds outward, counter-clockwise seen
    # from the front, through 380 deg to a square end; laid 3 mm over the spinner and joined to its tip vertex, so that it turns with it
    f = lambda s, a: np.stack([xr(s)[0], xr(s)[1] * np.cos(a), xr(s)[1] * np.sin(a)], -1); e = 1e-3
    def skin(s, a): d1, d2 = f(s + e, a) - f(np.maximum(s - e, 0), a), f(s, a + e) - f(s, a - e); m = np.cross(d2, d1); m *= np.where(m[..., :1] < 0, -1, 1) / np.maximum(np.linalg.norm(m, axis=-1, keepdims=True), 1e-12); m[s < 2e-3] = (1, 0, 0); return f(s, a) + 0.003 * m * np.clip(s / .02, 0, 1)[..., None] + np.array([0, YC, zc]), m
    w = np.radians(np.arange(0, 384, 4) / 380 * 380); so = PchipInterpolator(np.radians([0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330, 360, 384]), [.075, .125, .180, .220, .262, .302, .343, .385, .417, .441, .461, .482, .512, .545])(w); si = np.maximum(so - .13, 0)
    S = si + (so - si) * np.linspace(0, 1, 6)[:, None]; R, N = skin(S, np.broadcast_to(w, S.shape)); G.grid(R, None, 'swirl', 2, N=N)
    S = np.repeat(np.array([0, .014, .03, .055])[:, None], 37, 1); R, N = skin(S, np.broadcast_to(np.linspace(0, 2 * np.pi, 37), S.shape)); G.grid(R, None, 'swirl', 2, N=N)


# ------------------------------------------------------------------------------------------------ wing probes
class Wing:
    """vertical probes of the kept wing skin (source materials 9 / 10 / 3: metal leading edge, wing texture)"""
    def __init__(self, m, sel): self.P = m['pos'][m['idx'][sel]]; self.lo = self.P.min(1); self.hi = self.P.max(1); self.t = np.where(sel)[0]; self.m = m

    def ys(self, x, z):
        k = np.where((self.lo[:, 0] <= x) & (self.hi[:, 0] >= x) & (self.lo[:, 2] <= z) & (self.hi[:, 2] >= z))[0]
        if not len(k): return np.zeros(0), k
        a, b, c = self.P[k, 0], self.P[k, 1], self.P[k, 2]
        d = (b[:, 2] - c[:, 2]) * (a[:, 0] - c[:, 0]) + (c[:, 0] - b[:, 0]) * (a[:, 2] - c[:, 2]); d = np.where(np.abs(d) < 1e-12, 1e-12, d)
        u = ((b[:, 2] - c[:, 2]) * (x - c[:, 0]) + (c[:, 0] - b[:, 0]) * (z - c[:, 2])) / d; v = ((c[:, 2] - a[:, 2]) * (x - c[:, 0]) + (a[:, 0] - c[:, 0]) * (z - c[:, 2])) / d
        w = 1 - u - v; ok = (u > -1e-5) & (v > -1e-5) & (w > -1e-5)
        return (u * a[:, 1] + v * b[:, 1] + w * c[:, 1])[ok], self.t[k[ok]]

    def low(self, x, z): y = self.ys(x, z)[0]; return float(y.min()) if len(y) else np.nan
    def top(self, x, z): y = self.ys(x, z)[0]; return float(y.max()) if len(y) else np.nan

    def line(self, z, xs, f):
        """lower / upper surface along xs at butt line z, held beyond the edges of the wing"""
        y = np.array([f(x, z) for x in xs]); ok = ~np.isnan(y)
        return np.interp(-np.asarray(xs), -np.asarray(xs)[ok], y[ok]), ok


def section(yb, yt, hw, zc, x, n=33, eb=2.3, et=2.3):
    """closed cross-section (n points, first = last, from the top round) with bottom yb, top yt, half width hw: superellipses of
    exponent eb below and et above the widest line, which lies 45 % up"""
    a = np.linspace(0, 2 * np.pi, n); c, s = np.cos(a), np.sin(a); ym = yb + 0.45 * (yt - yb)
    e = np.where(c >= 0, et, eb); y = np.where(c >= 0, ym + (yt - ym) * np.abs(c) ** (2 / e), ym - (ym - yb) * np.abs(c) ** (2 / e))
    return np.stack([np.full(n, x), y, zc + hw * np.sign(s) * np.abs(s) ** (2 / e)], -1)


def loft(G, secs, mat, zone, **kw):
    P = np.array(secs); c = P.mean(1, keepdims=True); G.grid(P, lambda q: q - c, mat, zone, wrap=True, **kw); return P


def mirrored(G, build):
    """build(g) on the starboard side, copied to the port side"""
    for sg in (1, -1):
        g = Geo(); build(g, int(sg > 0))
        M = np.array([1, 1, sg])
        P, N, UV, Z, Q, T = g.arrays()
        if sg < 0: T = T[:, [0, 2, 1]]
        G.P.append(P * M); G.N.append(N * M); G.UV.append(UV); G.Z.append(Z); G.Q.append(Q); G.T.append(T + G.nv); G.nv += len(P)
        G.tri += g.tri


# ------------------------------------------------------------------------------------------------ pylon
def pylon(g, sub, W):
    """one closed body: rounded nose on top of the fan cowl 1.9 m aft of the lip (obs), 0.95 m wide (obs), its centre 0.11 m
    inboard of the engine axis (source; obs 0.15), its top 0.16 m above the cowl and running inside the wing at the leading
    edge, its lower edge from the core cowl down to y -1.80 behind the nozzle and up to the wing's lower surface at x -28.9
    (source and obs)"""
    z = ZC - 0.11; x0, x1 = -19.35, -28.92; ns = 41
    xs = np.concatenate([x0 - 1.9 * (1 - np.cos(np.linspace(0, np.pi / 2, 13))), np.linspace(-21.6, -28.2, 23), [-28.45, -28.65, -28.8, -28.88, x1]])
    lo, ok = W.line(z, xs, W.low); up, _ = W.line(z, xs, W.top); xle = xs[ok].max()
    cow = YC + np.sqrt(cowl_r(np.clip(XL - xs, 0, 5.72)) ** 2 - 0.11 ** 2)
    hw = 0.475 * np.sqrt(np.clip(1 - (1 - np.clip((x0 - xs) / 1.9, 0, 1)) ** 2, 0, 1)) * PchipInterpolator([19, 23.5, 25.0, 27.0, 28.4, 28.93], [1, 1, 0.86, 0.52, 0.20, 0.0])(-xs)
    crown = PchipInterpolator([19.3, 19.35, 19.9, 20.6, 21.4, 30], [0, 0, 0.075, 0.13, 0.155, 0.155])(-xs)
    inside = lo + np.minimum(0.55 * (up - lo), 0.30); xw = xle - 0.35; yw = float(np.interp(-xw, -xs, inside)) - 0.06; yc = float(np.interp(21.4, -xs, cow + crown))
    ytop = np.where(xs > -21.4, cow + crown, np.where(xs < xw, inside, yc + (yw - yc) * smooth((-xs - 21.4) / (-xw - 21.4))))
    ybot = PchipInterpolator([19.0, 19.35, 19.9, 21.0, 22.6, 23.4, 24.4, 25.6, 26.6, 27.6, 28.93], [cow[0] - 0.1, cow[0] - 0.12, -0.95, -1.20, -1.45, -1.62, -1.74, -1.80, -1.66, -1.30, float(lo[-1]) + 0.02])(-xs)
    ybot = np.minimum(ybot, ytop - 0.01)
    secs = [section(b, t, max(h, 1e-4), z, x, ns, eb=2.6, et=2.5) for x, b, t, h in zip(xs, ybot, ytop, hw)]
    P = np.array(secs); arc = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P[len(P) // 2], axis=0), axis=1))])
    loft(g, secs, 'paint', 7, part='pylon', sub=sub, grp=('pylon', sub), Q=np.stack([np.repeat(-xs[:, None], ns, 1), np.repeat(arc[None], len(xs), 0)], -1))


# ------------------------------------------------------------------------------------------------ flap-track fairings
# butt line, half width, front, aft end, depth below the wing skin at the deepest place (all from the source's flat bodies; obs
# on the ACAP plan view: three per side show behind the trailing edge at 8.73, 14.6 and 18.9 m from the centre line)
FAIRINGS = [dict(z=8.69, hw=0.245, x0=-26.70, x1=-31.29, d=0.47), dict(z=10.485, hw=0.155, x0=-28.30, x1=-30.32, d=0.20), dict(z=11.92, hw=0.15, x0=-28.70, x1=-30.46, d=0.19),
            dict(z=14.46, hw=0.28, x0=-29.31, x1=-33.19, d=0.40), dict(z=18.765, hw=0.285, x0=-31.44, x1=-34.96, d=0.38)]


def fairings(g, sub, W, uv, rec):
    for i, f in enumerate(FAIRINGS):
        t = ccos(23); xs = f['x0'] + (f['x1'] - f['x0']) * t; z = f['z']
        probe = np.concatenate([xs, np.linspace(f['x0'], f['x1'], 60)]); probe = np.unique(probe)[::-1]
        lo, ok = W.line(z, probe, W.low); up, _ = W.line(z, probe, W.top); xte = probe[ok].min()
        lo = np.interp(-xs, -probe, lo); up = np.interp(-xs, -probe, up)
        # smooth the skin line (steps of the flap gap), aft of the trailing edge it continues straight
        lin = np.polyfit(xs[(xs > xte + 0.05)], lo[(xs > xte + 0.05)], 2); base = np.polyval(lin, np.maximum(xs, xte)); base = np.minimum(base, lo + 0.02)
        th = np.maximum(np.interp(-xs, -probe, W.line(z, probe, W.top)[0]) - lo, 0)
        prof = np.where(t < 0.42, np.clip(1 - np.abs(1 - np.minimum(t, 0.42) / 0.42) ** 2.0, 0, 1) ** 0.80, np.clip(1 - ((t - 0.42) / 0.58) ** 2.0, 0, 1) ** 0.80)
        cover = np.clip(np.minimum(0.45 * th, 0.09), 0.0, None); aft = smooth((xte + 0.25 - xs) / 0.5)         # 0 under the wing, 1 behind the trailing edge
        ytip = np.polyval(lin, xte) - 0.30 * f['d']
        ytop = (base + cover) * (1 - aft) + (np.polyval(lin, xte) + 0.02 - (np.polyval(lin, xte) + 0.02 - ytip) * smooth((xte - xs) / max(xte - f['x1'], 0.05)) ** 1.0) * aft
        ybot = base - f['d'] * prof; k = smooth((t - 0.42) / 0.58) ** 1.3; ybot = ybot * (1 - k) + (ytip - 0.0) * k - 0.0
        ybot = np.where(t >= 0.42, np.minimum(ybot, ytop - 0.02 * (1 - t) - 0.002), ybot)
        hw = f['hw'] * prof ** 0.8
        front = t < 1e-9; ybot[front] = ytop[front] - 0.004; ytop[-1] = ytip + 0.002; ybot[-1] = ytip - 0.002
        ybot = np.minimum(ybot, ytop - 0.004)
        secs = [section(b, tt, max(h, 1e-4), z, x, 25, eb=2.25, et=2.3 + 5.0 * (1 - a_)) for x, b, tt, h, a_ in zip(xs, ybot, ytop, hw, aft)]
        P = loft(g, secs, 'wing', 0, uv=np.broadcast_to(uv, (len(xs), 25, 2)))
        rec.append(dict(i=i, side=sub, zc=z if sub else -z, hw=f['hw'], x=[round(float(P[..., 0].min()), 3), round(float(P[..., 0].max()), 3)],
                        y=[round(float(P[..., 1].min()), 3), round(float(P[..., 1].max()), 3)], xTE=round(float(xte), 3)))


def mast(g, sub, uv, rec):
    """fuel jettison mast behind the outer end of the outboard flap: a tube of 5 cm with an open end on the axis of the source's
    six-sided rod (its place and length kept), leaving the wing's lower skin just ahead of the trailing edge"""
    z, x0, x1, r = 20.99, -34.52, -35.312, 0.025; ax = lambda x: 1.099 + (x + 34.335) * 0.1905; a = np.linspace(0, 2 * np.pi, 29)
    ring = lambda x, q: np.stack([np.full(29, x), ax(x) + q * np.cos(a), z + q * np.sin(a)], -1); mid = lambda P: P - np.stack([P[..., 0], ax(P[..., 0]), np.full(P.shape[:2], z)], -1)
    out = np.stack([ring(x, q) for x, q in ((x0, 0.010), (x0 - 0.02, r), (-34.9, r), (x1 + 0.004, r), (x1, r - 0.004))])
    g.grid(out, mid, 'wing', 0, wrap=True, uv=np.broadcast_to(uv, out.shape[:2] + (2,)))
    g.grid(np.stack([ring(x1, r - 0.004), ring(x1 + 0.12, r - 0.005), ring(x1 + 0.121, 0.0005)]), lambda P: -mid(P), 'bore', 0, wrap=True)
    rec.append(dict(side=sub, zc=z if sub else -z, x=[x1, x0], r=r))


# ------------------------------------------------------------------------------------------------ wing tip
def tip(g, sub, m, W, rec):
    """loft from the cut section to the tip. Leading and trailing edge: straight continuation of the wing's edges (0.690 and 0.450
    m aft per m of span), bending from 26.6 / 27.4 on (obs: 3.2 / 2.2 m from the tip) to the source's own tip points; the last
    0.3 m of the leading edge turns streamwise (obs). The wing's own section keeps its shape, thinned towards the tip as in the
    source."""
    P, idx = m['pos'], m['idx']
    # boundary of the kept wing at the cut plane: segments of the outer skin, chained from the trailing edge over the top
    seg = m['cutseg']; ends = {}; adj = {}
    from scipy.spatial import cKDTree
    vs = np.unique([v for a, b, _ in seg for v in (a, b)]); D = cKDTree(P[vs]).query_ball_point(P[vs], 0.0015); rep = {int(v): int(vs[min(d)]) for v, d in zip(vs, D)}   # ends within 1.5 mm are one
    for a, b, mt in seg:
        ka, kb = rep[a], rep[b]
        if ka == kb: continue
        adj.setdefault(ka, []).append((kb, b, mt)); adj.setdefault(kb, []).append((ka, a, mt)); ends[ka] = a; ends[kb] = b
    kte = min(adj, key=lambda k: P[ends[k]][0]); loop = [kte]; prev = None; cur = kte
    # walk the outer loop: at a junction take the turn that keeps the inner (slat back) wall on the inside
    def walk(first):
        L = [kte, first]
        while L[-1] != kte and len(L) < 400:
            c, p = np.array(P[ends[L[-1]]][:2]), np.array(P[ends[L[-2]]][:2]); d0 = c - p; best = None
            for (k, v, mt) in adj[L[-1]]:
                if k == L[-2]: continue
                d1 = np.array(P[v][:2]) - c; ang = math.atan2(d0[0] * d1[1] - d0[1] * d1[0], d0 @ d1)     # + = left turn
                if best is None or ang * walk.s > best[0]: best = (ang * walk.s, k)
            if best is None: break
            L.append(best[1])
        return L
    nb = sorted(adj[kte], key=lambda e: -P[e[1]][1])                        # over the top first: towards -> LE the turns are to the right
    walk.s = 1.0; loop = walk(nb[0][0])
    V = np.array([ends[k] for k in loop]); B = P[V].copy(); Nb = m['nrm'][V]
    if loop[-1] != kte or abs(B[:, 0].max() - max(P[v][0] for v in vs)) > 0.002: raise RuntimeError('the outer loop of the wing cut was not closed')
    ile = int(np.argmax(B[:, 0])); xte, xle = B[0, 0], B[ile, 0]
    # resample: 27 points on top (TE -> LE), 23 below, dense at the leading edge; exact source corners are kept as polygon shape
    def side(A, n):
        d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(A[:, :2], axis=0), axis=1))]); t = np.linspace(0, 1, n); t = (0.35 * t + 0.65 * np.sin(t * np.pi / 2)); return np.stack([np.interp(t * d[-1], d, A[:, k]) for k in range(A.shape[1])], -1)
    # (the kept wing has hard edges at the leading and trailing edge: each side starts with its own normals there)
    own = {}
    for a, b, mt in seg: own[rep[a], rep[b]] = m['nrm'][a]; own[rep[b], rep[a]] = m['nrm'][b]
    Fu, Fd = np.concatenate([B[:ile + 1], Nb[:ile + 1]], 1), np.concatenate([B[ile:], Nb[ile:]], 1)
    Fu[0, 3:], Fu[-1, 3:] = own[loop[0], loop[1]], own[loop[ile], loop[ile - 1]]; Fd[0, 3:], Fd[-1, 3:] = own[loop[ile], loop[ile + 1]], own[loop[-1], loop[-2]]
    up = side(Fu, 29); dn = side(Fd[::-1], 25)[::-1]; Nlo = dn[0, 3:]
    R0 = np.concatenate([up, dn[1:]]); n = len(R0); nl = 28                 # index of the leading edge
    ch0 = xle - xte
    xc = (xle - R0[:, 0]) / ch0; yl = B[ile, 1]; yt = B[0, 1]; tc = (R0[:, 1] - (yl + (yt - yl) * xc)) / ch0
    # smoothed section (same extremes): Gaussian over the parameter, leading-edge neighbourhood kept
    from scipy.ndimage import gaussian_filter1d
    def sm(v): return np.concatenate([gaussian_filter1d(v[:nl + 1], 1.3, mode='nearest')[:-1], [v[nl]], gaussian_filter1d(v[nl:], 1.3, mode='nearest')[1:]])
    xs_, ts_ = sm(xc), sm(tc); xs_[[0, nl, -1]] = xc[[0, nl, -1]]; ts_[[0, nl, -1]] = tc[[0, nl, -1]]
    z0, z1 = Z_CUT, 29.772; xT1 = -39.855                                    # the source's tip: |z| 29.772, trailing edge at x -39.855
    # the source's own leading-edge / trailing-edge points, joined smoothly (straight up to 26.4 / 27.0)
    fl_ = CubicSpline([26.4, 26.72, 27.588, 28.409, 29.219, z1], [xle - 0.690 * (26.4 - z0), -35.114, -35.921, -36.961, -38.190, -39.318], bc_type=((1, -0.690), 'natural'))
    ft_ = CubicSpline([27.0, 28.4, z1], [xte - 0.4495 * (27.0 - z0), -38.482, xT1], bc_type=((1, -0.4495), 'natural'))
    fl = lambda z: np.where(z < 26.4, xle - 0.690 * (z - z0), fl_(z)); ft = lambda z: np.where(z < 27.0, xte - 0.4495 * (z - z0), ft_(z))
    ylf = CubicSpline([z0, 26.6, 28.0, 29.0, 29.6, z1], [yl, 1.853, 2.093, 2.276, 2.409, 2.450]); ytf = CubicSpline([z0, 26.6, 28.0, 29.0, 29.6, z1], [yt, 1.788, 2.049, 2.240, 2.400, 2.447])
    zr = 29.44; b = np.linspace(0, 1, 10)[1:]; k = float(fl_(zr, 1)); p0, p2 = float(fl(zr)), xT1 + 0.13; p1 = p0 + k * (z1 - zr)                                    # the leading edge turns streamwise
    zb, xb = (1 - b) ** 2 * zr + 2 * b * (1 - b) * z1 + b * b * z1, (1 - b) ** 2 * p0 + 2 * b * (1 - b) * p1 + b * b * p2
    zs = np.concatenate([[z0, 25.55, 25.8, 26.2, 26.55, Z_PAINT, 27.2, 27.5, 27.8, 28.1, 28.35, 28.6, 28.8, ZNAV, 29.12, 29.28, zr], zb]); nb_ = len(b)
    rnd = np.concatenate([np.ones(len(zs) - nb_), np.sqrt(np.clip(1 - b ** 2.2, 0, 1))]); xL = np.concatenate([fl(zs[:-nb_]), xb]); xT = ft(zs)
    ch = xL - xT; thk = np.interp(zs, [z0, 28.5, 29.0, 29.44], [1, 1.03, 0.88, 0.70]) * np.maximum(rnd, 0.02)
    w = smooth((zs - z0) / 0.7)[:, None]                                     # the polygon of the cut turns into the smooth section over 0.7 m
    XC = xc[None] * (1 - w) + xs_[None] * w; TC = (tc[None] * (1 - w) + ts_[None] * w)
    X = xL[:, None] - XC * ch[:, None]; Y = ylf(zs)[:, None] + (ytf(zs) - ylf(zs))[:, None] * XC + TC * ch[:, None] * thk[:, None]
    A = np.stack([X, Y, np.repeat(zs[:, None], n, 1)], -1); A[0] = R0[:, :3]
    c = A.mean(1, keepdims=True); Nn = np.zeros_like(A)
    for sl in (slice(0, nl + 1), slice(nl, n)):                              # upper and lower side separately: sharp trailing edge
        Ns = grid_normals(A[:, sl]); s = np.sign((Ns * (A[:, sl] - c)).sum(-1).mean()); Nn[:, sl] += Ns * s
    Nn[:, nl] /= 2; Nn /= np.maximum(np.linalg.norm(Nn, axis=-1, keepdims=True), 1e-9); Nn[-1] = Nn[-2]
    ws = smooth((zs - z0) / (Z_PAINT - z0))[:, None, None]; Nd = Nn.copy(); Nn = Nn * ws + R0[None, :, 3:] * (1 - ws)    # the hard leading edge fades out up to the paint edge
    Nd = np.concatenate([Nd[:, nl:nl + 1] * ws + Nlo * (1 - ws), Nn[:, nl + 1:]], 1)                                      # lower side, from the leading edge on
    Nn /= np.linalg.norm(Nn, axis=-1, keepdims=True); Nd /= np.linalg.norm(Nd, axis=-1, keepdims=True)
    # wing texture inboard of the paint edge: the source's own coordinates of the nearest skin point there
    ip = int(np.where(np.abs(zs - Z_PAINT) < 1e-6)[0][0]); UV = np.zeros(A.shape[:2] + (2,))
    for i in range(ip + 1):
        for j in range(n): UV[i, j] = tip_uv(m, A[i, j], j <= nl)
    # metal leading edge continues to the paint edge (source: the slat's metal strip runs there)
    met = [j for j in range(n) if xc[j] < 0.085 and j <= nl] + [j for j in range(nl + 1, n) if xc[j] < 0.075]; j0, j1 = min(met), max(met)
    for a, b, mt in ((0, j0 + 1, 'wing'), (j0, nl + 1, 'metal'), (nl, j1 + 1, 'metal'), (j1, n, 'wing')):
        g.add(A[:ip + 1, a:b], (Nd[:, a - nl:b - nl] if a >= nl else Nn[:, a:b])[:ip + 1], grid_tris(ip + 1, b - a), mt, 0, uv=UV[:ip + 1, a:b])
    arcv = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(A[ip], axis=0), axis=1))]); slant = zs[ip:]
    for a, b, k in ((0, nl + 1, 'up'), (nl, n, 'dn')):
        g.add(A[ip:, a:b], (Nd if a else Nn[:, a:b])[ip:], grid_tris(len(zs) - ip, b - a), 'paint', 0, part='tip', sub=sub, grp=('tip', sub, k), Q=np.stack([-A[ip:, a:b, 0], A[ip:, a:b, 2]], -1))
    rec.update(cut=Z_CUT, paint=Z_PAINT, z=round(float(A[..., 2].max()), 4), xLE=round(float(xL[-1]), 3), xTE=round(float(xT[-1]), 3))


def tip_uv(m, p, upper):
    """UV of the source wing skin above / below point p (the source mesh outboard of the cut, before it was removed)"""
    W = m['oldtip']; best = None
    for dx in (0, 0.02, -0.02, 0.06, -0.06, 0.15, -0.15):
        y, t = W.ys(p[0] + dx, min(p[2], 29.7))
        if len(y): best = (y, t, p[0] + dx); break
    if best is None: return np.array(m['wing_uv'])
    y, t, x = best; k = int(np.argmax(y) if upper else np.argmin(y)); T = W.m['idx'][t[k]]; A = W.m['pos'][T]; z = min(p[2], 29.7)
    M = np.array([[A[0, 0], A[1, 0], A[2, 0]], [A[0, 2], A[1, 2], A[2, 2]], [1, 1, 1]])
    try: b = np.linalg.solve(M, [x, z, 1])
    except np.linalg.LinAlgError: b = np.array([1, 0, 0])
    return b @ W.m['uv'][T]


# ------------------------------------------------------------------------------------------------ assembly
MATS = dict(       # material name -> sfom material (kind, zone filled in, colour linear, roughness, metalness). Zone-2 paint without the livery
    # atlas would take the engine colour of the livery when its colour is above 0.4 (js/three/aircraft.js), so the liners stay below
    lip=dict(kind='metal', color=[0.80, 0.80, 0.80], rough=0.25, metal=1.0), liner=dict(kind='paint', color=[0.36, 0.365, 0.37], rough=0.45, metal=0.0),
    case=dict(kind='dark', color=[0.030, 0.030, 0.031], rough=0.7, metal=0.0), dark=dict(kind='dark', color=[0.012, 0.012, 0.013], rough=0.8, metal=0.0),
    nozzle=dict(kind='dark', color=[0.045, 0.045, 0.047], rough=0.6, metal=0.2), core=dict(kind='metal', color=[0.62, 0.575, 0.50], rough=0.35, metal=1.0), seam=dict(kind='dark', color=[0.02, 0.02, 0.022], rough=0.7, metal=0.0), latch=dict(kind='dark', color=[0.22, 0.22, 0.225], rough=0.5, metal=0.3),
    splitter=dict(kind='dark', color=[0.34, 0.34, 0.33], rough=0.4, metal=0.6), vane=dict(kind='dark', color=[0.12, 0.12, 0.12], rough=0.5, metal=0.5),
    hot=dict(kind='dark', color=[0.30, 0.265, 0.225], rough=0.45, metal=0.85), hotin=dict(kind='dark', color=[0.05, 0.045, 0.04], rough=0.7, metal=0.5),
    blade=dict(kind='paint', color=[0.036, 0.037, 0.040], rough=0.42, metal=0.0), bladele=dict(kind='metal', color=[0.62, 0.63, 0.65], rough=0.3, metal=1.0),
    spinner=dict(kind='dark', color=[0.035, 0.036, 0.040], rough=0.40, metal=0.0), bore=dict(kind='dark', color=[0.03, 0.03, 0.032], rough=0.7, metal=0.0), swirl=dict(kind='dark', color=[0.80, 0.80, 0.79], rough=0.5, metal=0.0))


def components(P, idx, tol=0.002):
    q = np.round(P / tol).astype(np.int64); _, inv = np.unique(q, axis=0, return_inverse=True); T = inv.reshape(-1)[idx]; n = T.max() + 1
    g = coo_matrix((np.ones(2 * len(T)), (np.r_[T[:, 0], T[:, 1]], np.r_[T[:, 1], T[:, 2]])), shape=(n, n)); return connected_components(g, directed=False)[1][T[:, 0]]


def split_z(m, z0, sel):
    """split the selected triangles at the planes |z| = z0 (atlas.split_plane on swapped axes)"""
    for sg in (1, -1):
        mm = dict(m); mm['pos'] = m['pos'][:, [2, 1, 0]] * np.array([sg, 1, 1]); atlas.split_plane(mm, z0, sel(mm['pos'][:, [2, 1, 0]] * np.array([1, 1, sg]), mm['idx']))
        for k in ('nrm', 'uv', 'zone', 'idx', 'tri_mat'): m[k] = mm[k]
        m['pos'] = mm['pos'][:, [2, 1, 0]] * np.array([1, 1, sg])


def build_mesh():
    """source mesh with the coarse parts taken out and the new ones put in. Returns m (with tri_part / tri_sub / tri_grp / Q for
    the new triangles), the record for head.hero"""
    m = sfom.load(os.path.join(common.ORIG, KEY + '.sfom')); h = m['head']; A = common.app()
    m['wedit'] = atlas.edit_windows(m, KEY, A)
    P, idx, tm = m['pos'], m['idx'], m['tri_mat']; lab = components(P, idx); Z = m['zone'][idx[:, 0]]
    mats = h['mats']; tex = [h['textures'][q['tex']]['name'] if q['tex'] >= 0 else '' for q in mats]
    drop = np.zeros(len(idx), bool); wing = None; nw = 0
    for c in np.unique(lab):
        t = np.where(lab == c)[0]; V = P[idx[t]].reshape(-1, 3); lo, hi = V.min(0), V.max(0); az0, az1 = np.abs(V[:, 2]).min(), np.abs(V[:, 2]).max()
        if len(t) > 1000 and az1 > 25: wing = c; continue
        # the box and the inner skin of the closed nose-gear doors: their edges came through the skin as bright hairlines
        if hi[0] < -2.4 and lo[0] > -4.4 and az1 < 0.9 and hi[1] < -1.6: n_ = np.cross(P[idx[t, 1]] - P[idx[t, 0]], P[idx[t, 2]] - P[idx[t, 0]])[:, 1]; drop[t[(np.array(Z[t]) == 6) | (n_ > 0)]] = True; continue
        if set(Z[t]) <= {6}: continue                                        # lights stay
        if az0 > 7.7 and az1 < 11.8 and hi[0] < -17.4 and (lo[0] > -25.4 or 7 in Z[t]): drop[t] = True      # nacelle, fan, core, plug, strake, pylon
        elif az0 > 8.4 and az1 - az0 < 0.7 and hi[0] < -26 and lo[0] > -35.4 and set(tm[t]) == {10}: drop[t] = True    # flap-track fairings, the fuel jettison mast at |z| 21 (mast())
    # the clear covers of the two landing lights in each wing root: drawn as opaque dark glass they hid the lamps behind them, a black polygon on the leading edge (on G-ZBKR, 27 Dec 2022, one sees the lamps [obs])
    V = P[idx]; az = np.abs(V[:, :, 2]); q = np.isin(tm, [i for i, k in enumerate(mats) if k['kind'] == 'glass']) & (az.min(1) > 2.7) & (az.max(1) < 3.8) & (V[:, :, 0].min(1) > -19.5) & (V[:, :, 0].max(1) < -18.3); drop |= q
    m['idx'], m['tri_mat'] = idx[~drop], tm[~drop]; print(f'  {int(drop.sum())} source triangles out (engines, pylons, fairings), {int(q.sum())} landing-light covers')
    split_z(m, Z_ROOT, lambda P, I: (m['tri_mat'] == 10) & (P[I][:, :, 0].min(1) > -44))
    # wing tip: cut at |z| = Z_CUT, the part outboard goes (its skin is kept aside for the texture coordinates)
    winglike = lambda P, I: (np.abs(P[I][:, :, 2]).max(1) > Z_CUT) & (P[I][:, :, 0].min(1) > -40.5)
    zt = m['zone'][m['idx'][:, 0]]
    split_z(m, Z_CUT, lambda P, I: winglike(P, I) & (m['zone'][I[:, 0]] == 0))
    P, idx, tm = m['pos'], m['idx'], m['tri_mat']; C = P[idx].mean(1); z0 = m['zone'][idx[:, 0]] == 0
    out = z0 & (np.abs(C[:, 2]) > Z_CUT) & (C[:, 0] > -40.5)
    stb = out & (C[:, 2] > 0); src = {k: (v.copy() if isinstance(v, np.ndarray) else v) for k, v in m.items() if k in ('pos', 'nrm', 'uv', 'idx', 'tri_mat', 'zone', 'head')}
    m['oldtip'] = Wing(src, stb & np.isin(tm, (9, 10)))
    # segments of the cut on the kept side
    on = np.abs(P[:, 2] - Z_CUT) < 1e-6; m['cutseg'] = []
    for t in np.where(z0 & ~out & (C[:, 2] > 0) & on[idx].any(1))[0]:
        v = [i for i in idx[t] if on[i]]
        if len(v) == 2: m['cutseg'].append((v[0], v[1], int(tm[t])))
    keep = ~out; m['idx'], m['tri_mat'] = idx[keep], tm[keep]; print(f'  {int(out.sum())} wing-tip triangles out, {len(m["cutseg"])} edges on the starboard cut')
    idx, tm = m['idx'], m['tri_mat']; zt = m['zone'][idx[:, 0]]
    W = Wing(m, (zt == 0) & np.isin(tm, (3, 9, 10)) & (P[idx][:, :, 2].min(1) > 3.0) & (P[idx][:, :, 0].min(1) > -40.5))
    # a plain spot of the wing texture (the median colour of the lower skin) for the fairings
    low = [(x, z) for z in (13.0, 16.0, 20.0) for x in np.linspace(-29.5, -31.5, 9)]; im = np.asarray(m['textures'][1].convert('RGB')).astype(float); smp = []
    for x, z in low:
        y, t = W.ys(x, z)
        if not len(y): continue
        T = idx[t[int(np.argmin(y))]]; AA = P[T]; M = np.array([AA[:, 0], AA[:, 2], np.ones(3)])
        try: b = np.linalg.solve(M, [x, z, 1])
        except np.linalg.LinAlgError: continue
        u = b @ m['uv'][T]; c = im[int((u[1] % 1) * im.shape[0]) % im.shape[0], int((u[0] % 1) * im.shape[1]) % im.shape[1]]; smp.append((u, c))
    med = np.median([c for _, c in smp], 0); m['wing_uv'] = min(smp, key=lambda q: np.abs(q[1] - med).sum())[0]
    G = Geo(); rec = dict(v=1, fairings=[], mast=[], tip={}, engine=dict(blades=N_BLADE, chevrons=N_CHEV, segments=NSEG, fanR=R_FAN, axis=[YC, ZC], lip=XL))
    engine(G, -ZC, 0); engine(G, ZC, 1)
    mirrored(G, lambda g, s: pylon(g, s, W))
    mirrored(G, lambda g, s: fairings(g, s, W, m['wing_uv'], rec['fairings']))
    mirrored(G, lambda g, s: mast(g, s, m['wing_uv'], rec['mast']))
    mirrored(G, lambda g, s: tip(g, s, m, W, rec['tip']))
    # the source wing materials for the wing-textured new parts
    m['new_mats'] = [dict(q) for q in mats]; ids = {}
    ids['wing'] = 10; ids['metal'] = 9
    def mat_id(name, zone):
        if name in ids: return ids[name]
        d = dict(kind='paint', color=[1.0, 1.0, 1.0], rough=0.35, metal=0.0) if name == 'paint' else MATS[name]
        m['new_mats'].append(dict(kind=d['kind'], zone=zone, tex=-1, white=0.9, color=d['color'], rough=d['rough'], metal=d['metal'], alphaTest=False)); ids[name] = len(m['new_mats']) - 1; return ids[name]
    round_nose(m)
    P2, N2, UV2, Z2, Q2, T2 = G.arrays(); n0 = len(m['pos']); k0 = len(m['idx'])
    tmn = np.array([mat_id(t[0], int(Z2[T2[i, 0]])) for i, t in enumerate(G.tri)], np.int32)
    m['pos'] = np.concatenate([m['pos'], P2]); m['nrm'] = np.concatenate([m['nrm'], N2]); m['uv'] = np.concatenate([m['uv'], UV2]); m['zone'] = np.concatenate([m['zone'], Z2.astype(m['zone'].dtype)])
    m['Q'] = np.concatenate([np.zeros((n0, 2)), Q2]); m['idx'] = np.concatenate([m['idx'], T2 + n0]); m['tri_mat'] = np.concatenate([m['tri_mat'], tmn])
    m['tri_new'] = [None] * k0 + G.tri; h['mats'] = m['new_mats']
    print(f'  new: {len(P2)} vertices, {len(T2)} triangles; mesh {len(np.unique(m["idx"]))} vertices, {len(m["idx"])} triangles')
    return m, rec


# ------------------------------------------------------------------------------------------------ atlas
atlas.BAND_EPS = 0.0018        # the plug bands of the unstretched type (787-8) are as narrow as the 0.9 mm steps of the vertex format allow (they were 20 mm:
# a bright slit through the title and a window, their long texture pressed into less than a pixel)
if 'wroot' not in atlas.PARTS: atlas.PARTS.append('wroot'); atlas.PID['wroot'] = len(atlas.PARTS) - 1
Z_ROOT = 4.30                  # the app paints wing-textured skin inside the fuselage's envelope (|z| < 1.12 x 3.82) with the livery's plain
# fuselage colours and stripe; there the wing's own skin goes into the atlas, with its own look
DENS = dict(wroot=0.24, fus=1.0, fin=0.80, hstab=0.28, eng=0.46, pylon=0.30, tip=0.62, gdoor=0.30)       # texel density per part, 1 = fuselage side


def seat_beacon(m):
    """the lower beacon hangs a few cm clear of the belly on the source model: its upper vertices are drawn up to the skin (its
    lowest point, which the app takes for the light, stays)"""
    P, Z, idx = m['pos'], m['zone'], m['idx']; T = idx[(Z[idx] == 6).all(1)]
    v = np.unique(T); v = v[(np.abs(P[v, 2]) < 0.2) & (P[v, 1] < -3.0) & (P[v, 0] < -15) & (P[v, 0] > -40)]
    if not len(v): return
    skin = idx[(Z[idx] == 0).all(1)]; W = Wing(m, np.isin(np.arange(len(idx)), np.where((Z[idx] == 0).all(1))[0]) & (np.abs(P[idx][:, :, 2]).min(1) < 0.6))
    lo, hi = P[v, 1].min(), P[v, 1].max(); ys = [W.ys(x, z)[0] for x in np.linspace(P[v, 0].min(), P[v, 0].max(), 5) for z in (-0.05, 0.02, 0.05)]
    ys = [float(y.min()) for y in ys if len(y)]; top = max(ys) + 0.015
    print(f'  lower beacon: y {lo:.3f}..{hi:.3f}, belly skin {min(ys):.3f}..{max(ys):.3f}')
    if hi < top: P[v, 1] = lo + (P[v, 1] - lo) * (top - lo) / (hi - lo)


def fuselage_line(P, idx, L):
    """crown and keel of the fuselage tube alone (the source's own fuselage component: no belly fairing, antennas, fin): smooth
    curves over the station"""
    lab = components(P, idx); best = None
    for c in np.unique(lab):
        t = lab == c
        if t.sum() < 300: continue
        X = P[idx[t]][:, :, 0]
        if X.max() > -0.5 and X.min() < -0.9 * L: best = t
    if best is None: raise RuntimeError('fuselage component not found')
    V = P[idx[best]]; s = np.unique(np.concatenate([np.linspace(0, 3, 121), np.arange(3, L, 0.1), [L]])); top = np.full(len(s), np.nan); bot = top.copy()
    lo, hi = -V[:, :, 0].max(1), -V[:, :, 0].min(1)
    for i, st in enumerate(s):
        k = np.where((lo <= st) & (hi >= st))[0]
        if not len(k): continue
        ys = []
        for a, b in ((0, 1), (1, 2), (2, 0)):
            A, B = V[k, a], V[k, b]; da, db = -A[:, 0] - st, -B[:, 0] - st; q = (da * db <= 0) & (np.abs(da - db) > 1e-9); t = da[q] / (da[q] - db[q])
            Y = A[q, 1] + t * (B[q, 1] - A[q, 1]); Zz = A[q, 2] + t * (B[q, 2] - A[q, 2]); ys += list(zip(Y, np.abs(Zz)))
        if not ys: continue
        Y = np.array(ys); c = Y[Y[:, 1] < max(0.35, 0.12 * Y[:, 1].max())]; c = c if len(c) else Y; top[i], bot[i] = c[:, 0].max(), c[:, 0].min()
    ok = ~np.isnan(top); top = np.interp(s, s[ok], top[ok]); bot = np.interp(s, s[ok], bot[ok]); return s, top, bot


def round_nose(m, x1=-57.0, ang=4.5, rounds=2):
    """the coarse facets of the fuselage (16 to 18 deg from one to the next: letters and the line had a corner at each) made round: every edge between two smooth
    outer-skin triangles whose end normals differ by more than ang is split at the point of the cubic edge curve through the
    source's own vertices (point-normal triangles). The vertices of the source stay where they are; open edges, creases and the
    window frames stay straight, so nothing opens. The painted line follows this skin without a corner at each facet"""
    from collections import defaultdict
    from scipy.spatial import cKDTree
    P, N, UV, Z, I, tm = (np.array(m[k]) for k in ('pos', 'nrm', 'uv', 'zone', 'idx', 'tri_mat')); s_, t_, b_ = fuselage_line(P, I, m['head']['dims']['L']); lab = components(P, I)
    def outer(I_, own):
        A, B, C = P[I_[:, 0]], P[I_[:, 1]], P[I_[:, 2]]; F = np.cross(B - A, C - A); ar = np.linalg.norm(F, axis=1); F = F / np.maximum(ar, 1e-12)[:, None]; M = (A + B + C) / 3; yc = np.interp(-M[:, 0], s_, (t_ + b_) / 2)
        r = np.stack([np.zeros(len(M)), M[:, 1] - yc, M[:, 2]], 1); r /= np.maximum(np.linalg.norm(r, axis=1), 1e-6)[:, None]; r[:, 0] = np.clip(1 - (-M[:, 0]) / 2.5, 0, 1) * 1.5
        X = P[I_][:, :, 0]; return own & (ar > 1e-8) & ((F * r).sum(1) > 0.15) & (X.min(1) > x1), F, ar, M
    body = lab[np.where((Z[I[:, 0]] == 0) & (P[I][:, :, 0].max(1) > -0.3))[0]]; body = np.bincount(body).argmax(); own = (lab == body) & (Z[I[:, 0]] == 0)
    o, F, ar, M = outer(I, own)
    # panel corners of the nose underside that miss each other by up to 2 cm are brought together, edges that pass a corner get it
    v = np.unique(I[o]); v = v[(P[v, 1] < -1.5) & (P[v, 0] > -6.5)]; up = {int(a): int(a) for a in v}
    def root(a):
        while up[a] != a: a = up[a]
        return a
    for a, b in cKDTree(P[v]).query_pairs(0.025): up[root(int(v[a]))] = root(int(v[b]))
    g = defaultdict(list)
    for a in up: g[root(a)].append(a)
    mv = max(np.linalg.norm(P[q] - P[q].mean(0), axis=1).max() for q in g.values())
    for q in g.values(): P[q] = P[q].mean(0)
    ns = 0
    for _ in range(6):
        w = np.unique(np.round(P / 0.0005).astype(np.int64), axis=0, return_inverse=True)[1].reshape(-1); E = defaultdict(list); o = outer(I, own)[0]
        for t in np.where(o)[0]:
            for i in range(3): a, b = w[I[t, i]], w[I[t, (i + 1) % 3]]; E[(min(a, b), max(a, b))].append((t, i))
        v = np.unique(I[o]); v = v[(P[v, 1] < -1.5) & (P[v, 0] > -6.5)]; done, new, newm = set(), [], []
        for q in E.values():
            t, i = q[0]
            if len(q) > 1 or t in done: continue
            a, b, c = I[t, i], I[t, (i + 1) % 3], I[t, (i + 2) % 3]; e = P[b] - P[a]; L = np.linalg.norm(e)
            if L < 0.05 or P[a, 1] > -1.5: continue
            u = (P[v] - P[a]) @ e / L / L; d = np.linalg.norm(P[v] - P[a] - u[:, None] * e, axis=1); k = np.where((d < 0.02) & (u * L > 0.03) & ((1 - u) * L > 0.03))[0]
            if not len(k): continue
            k = k[np.argmin(np.abs(u[k] - 0.5))]; j = len(P); P = np.vstack([P, P[v[k]]]); n = N[a] * (1 - u[k]) + N[b] * u[k]; N = np.vstack([N, n / np.linalg.norm(n)]); UV = np.vstack([UV, UV[a] * (1 - u[k]) + UV[b] * u[k]]); Z = np.append(Z, Z[a])
            I[t] = (a, j, c); new.append((j, b, c)); newm.append(t); done.add(t); ns += 1
        if not new: break
        I = np.vstack([I, new]); tm = np.append(tm, tm[newm]); own = np.append(own, own[newm])
    n0 = len(I)
    for it in range(rounds):
        o, F, ar, M = outer(I, own); w = np.unique(np.round(P / 0.0005).astype(np.int64), axis=0, return_inverse=True)[1].reshape(-1)
        if it == 0: WN = np.zeros((w.max() + 1, 3)); ow = w; np.add.at(WN, w[I[o]].reshape(-1), np.repeat(F[o] * ar[o][:, None], 3, 0)); WN /= np.maximum(np.linalg.norm(WN, axis=1), 1e-9)[:, None]; pn = WN[w]
        # not the flight deck's glazing and its frames, nor the flat keel facet aft of the nose (skin_check.mjs measures 5 cm above it)
        sel = o & ((M[:, 1] < 0.15) | (M[:, 0] < -4.4)) & ((M[:, 0] > -10) | (M[:, 1] > np.interp(-M[:, 0], s_, b_) + 0.2)); E = defaultdict(list)
        for t in np.where(o)[0]:
            for i in range(3): a, b = w[I[t, i]], w[I[t, (i + 1) % 3]]; E[(min(a, b), max(a, b))].append((t, i))
        cut = {}
        for q in E.values():
            if len(q) != 2 or not (sel[q[0][0]] and sel[q[1][0]]) or F[q[0][0]] @ F[q[1][0]] < 0.82: continue
            t, i = q[0]; a, b = I[t, i], I[t, (i + 1) % 3]
            if pn[a] @ pn[b] > math.cos(math.radians(ang)) or np.linalg.norm(P[a] - P[b]) < 0.10: continue
            e = P[b] - P[a]; d = -((e @ pn[a]) * pn[a] - (e @ pn[b]) * pn[b]) / 8; l = np.linalg.norm(d); d *= min(1, 0.06 / max(l, 1e-9)); mid = (P[a] + P[b]) / 2 + d
            s2 = pn[a] + pn[b]; h = s2 - 2 * (e @ s2) / (e @ e) * e; h = s2 + 2 * h / np.linalg.norm(h); h /= np.linalg.norm(h)
            for t, i in q: cut[(t, i)] = (mid, h)
        nv, new, newm, keep = {}, [], [], np.ones(len(I), bool); aP, aN, aU, aZ, aW = [], [], [], [], []
        def vert(i, j, mid, h):
            k = (min(i, j), max(i, j))
            if k not in nv: nv[k] = len(P) + len(aP); n = N[i] + N[j]; aP.append(mid); aN.append(n / np.linalg.norm(n)); aU.append((UV[i] + UV[j]) / 2); aZ.append(Z[i]); aW.append(h)
            return nv[k]
        for t in sorted({t for t, _ in cut}):
            q = [i for i in range(3) if (t, i) in cut]; T = I[t]; V = {i: vert(int(T[i]), int(T[(i + 1) % 3]), *cut[(t, i)]) for i in q}; keep[t] = False
            if len(q) == 3: r = [(T[0], V[0], V[2]), (V[0], T[1], V[1]), (V[2], V[1], T[2]), (V[0], V[1], V[2])]
            elif len(q) == 1: i = q[0]; a, b, c = T[i], T[(i + 1) % 3], T[(i + 2) % 3]; r = [(a, V[i], c), (V[i], b, c)]
            else:
                i = q[0] if (q[0] + 1) % 3 == q[1] else q[1]; j = (i + 1) % 3; a, b, c = T[i], T[j], T[(i + 2) % 3]; r = [(V[i], b, V[j])]             # corner b between the two cut edges
                pos = lambda k: P[k] if k < len(P) else aP[k - len(P)]
                r += [(a, V[i], V[j]), (a, V[j], c)] if np.linalg.norm(pos(a) - pos(V[j])) < np.linalg.norm(pos(c) - pos(V[i])) else [(a, V[i], c), (V[i], V[j], c)]
            new += r; newm += [t] * len(r)
        if not new: break
        P, N, UV, Z, pn = np.vstack([P, aP]), np.vstack([N, aN]), np.vstack([UV, aU]), np.append(Z, aZ), np.vstack([pn, aW]); I = np.vstack([I[keep], np.array(new, I.dtype)]); tm = np.concatenate([tm[keep], tm[newm]]); own = np.concatenate([own[keep], own[newm]])
    print(f'  fuselage rounded: corners joined within {1000 * mv:.0f} mm, {ns} edges given a corner, {n0} -> {len(I)} triangles')
    m.update(pos=P.astype(m['pos'].dtype), nrm=N.astype(m['nrm'].dtype), uv=UV.astype(m['uv'].dtype), zone=Z.astype(m['zone'].dtype), idx=I.astype(m['idx'].dtype), tri_mat=tm.astype(m['tri_mat'].dtype))


def seal_seams(P, N, T, sel, w=0.015, sink=0.004):
    """the source's skin panels do not share vertices everywhere: hairline cracks of up to a few mm (nose underside). Every open edge
    with another edge beside it gets a 15 mm lip under its neighbour (sel: the outer skin only). Returns (P', N', source vertex of each new one, tris', owner)"""
    from collections import defaultdict
    from scipy.spatial import cKDTree
    q = np.round(P / 0.001).astype(np.int64); _, inv = np.unique(q, axis=0, return_inverse=True); inv = inv.reshape(-1); E = defaultdict(list)
    for t in np.where(sel)[0]:
        a = inv[T[t]]
        if len({*a.tolist()}) < 3: continue
        for i in range(3): E[(min(a[i], a[(i + 1) % 3]), max(a[i], a[(i + 1) % 3]))].append((t, i))
    E = list(E.values()); al = np.array([v[0] for v in E]); A, B = P[T[al[:, 0], al[:, 1]]], P[T[al[:, 0], (al[:, 1] + 1) % 3]]; nn = np.maximum(2, (np.linalg.norm(B - A, axis=1) / 0.02).astype(int) + 1); own = np.repeat(np.arange(len(E)), nn)
    u = (np.arange(len(own)) - np.repeat(np.cumsum(nn) - nn, nn) + 0.5) / nn[own]; S = A[own] + (B - A)[own] * u[:, None]; one = np.array([len(v) == 1 for v in E]); tree = cKDTree(S); q = np.flatnonzero(one[own]); ht = np.zeros(len(E))
    for k, nb in zip(q, tree.query_ball_point(S[q], 0.022)):
        if any(own[x] != own[k] for x in nb): ht[own[k]] += 1
    j1 = np.flatnonzero(one); op, hit, cnt = [E[j][0] for j in j1], ht[j1], nn[j1]
    nP, nN, src, tr, ow = [], [], [], [], []; base = len(P)
    for j, (t, i) in enumerate(op):
        if hit[j] < 0.6 * cnt[j]: continue
        ia, ib, ic = T[t, i], T[t, (i + 1) % 3], T[t, (i + 2) % 3]; a, b, c = P[ia], P[ib], P[ic]; e = b - a; L = np.linalg.norm(e)
        if L < 0.02: continue
        e = e / L; d = (a - c) - np.dot(a - c, e) * e; h_ = np.linalg.norm(d)
        if h_ < 1e-4: continue
        d /= h_; k = base + len(nP)
        for v in (ia, ib): nP.append(P[v] + w * d - sink * N[v]); nN.append(N[v]); src.append(v)
        tr += [(ib, ia, k), (ib, k, k + 1)]; ow += [t, t]
    return np.array(nP), np.array(nN), np.array(src, int), np.array(tr, np.int64), np.array(ow, int)


def skyline(charts, W, H):
    """bottom-left skyline packing, tallest first; sets x, y; False when a chart does not fit"""
    sky = [(0, 0, W)]
    for c in sorted(charts, key=lambda c: (-c['h'], -c['w'])):
        best = None
        for i, (x, y, w) in enumerate(sky):
            if x + c['w'] > W: continue
            yy, j, left = 0, i, c['w']
            while left > 0: yy = max(yy, sky[j][1]); left -= sky[j][2] if j != i else sky[j][2]; j += 1
            if yy + c['h'] <= H and (best is None or (yy + c['h'], x) < best[:2]): best = (yy + c['h'], x, yy)
        if best is None: return False
        t, x, y = best; c['x'], c['y'] = x, y; new = []
        for (sx, sy, sw) in sky:
            a, b = sx, sx + sw
            if b <= x or a >= x + c['w']: new.append((sx, sy, sw)); continue
            if a < x: new.append((a, sy, x - a))
            if b > x + c['w']: new.append((x + c['w'], sy, b - x - c['w']))
        new.append((x, t, c['w'])); new.sort(); sky = []
        for q in new:
            if sky and sky[-1][1] == q[1]: sky[-1] = (sky[-1][0], q[1], sky[-1][2] + q[2])
            else: sky.append(q)
    return True


def build_model(out=None):
    m, rec = build_mesh(); h = m['head']; A = common.app(); seat_beacon(m); k0 = sum(t is None for t in m['tri_new'])
    bands = atlas.plug_bands(KEY, A); tag = np.arange(len(m['idx'])); m['tag'] = tag
    # plug bands: only through the body (the new parts and the wing outboard of |z| 4.2 are not split)
    for b in bands:
        for d in (atlas.BAND_EPS / 2, -atlas.BAND_EPS / 2):
            P, idx = m['pos'], m['idx']; body = (np.abs(P[idx][:, :, 2]).max(1) < 4.2) & (m['tag'] < k0)
            x0 = -b['s'] + d; X = P[idx][:, :, 0] - x0; cr = (X.min(1) < -1e-7) & (X.max(1) > 1e-7) & body; keep = m['tag'][~cr]; ct = m['tag'][cr]; ncut = np.where(cr)[0]
            n1 = [2 if (np.abs(X[t]) < 1e-7).any() else 3 for t in ncut]
            atlas.split_plane(m, x0, body); m['tag'] = np.concatenate([keep, np.repeat(ct, n1)]).astype(int)
    m['Q'] = np.concatenate([m['Q'], np.zeros((len(m['pos']) - len(m['Q']), 2))])
    P, idx, UV, Nv, Z, tm = m['pos'], m['idx'], m['uv'], m['nrm'], m['zone'], m['tri_mat']; C = P[idx].mean(1); old = m['tag'] < k0
    band_of = np.full(len(idx), -1, np.int16)
    for i, b in enumerate(bands): band_of[(np.abs(C[:, 0] + b['s']) < atlas.BAND_EPS / 2) & old & (np.abs(P[idx][:, :, 2]).max(1) < 4.2)] = i
    # parts of the kept source triangles: atlas.classify on them alone (no engines left); the wing texture stays on the wing
    k = np.where(old)[0]; ms = dict(m); ms['idx'], ms['tri_mat'] = idx[k], tm[k]; env = common.Envelope(P, idx[k], Z, h['dims']['L'])
    part_, _, _, Nf_, area_ = atlas.classify(ms, env, common.features()[KEY], [])
    cx, cz = C[k, 0], np.abs(C[k, 2]); wt = tm[k] == 10
    part_[wt] = np.where((cx[wt] < -44) & (cz[wt] > 0.3), atlas.PID['hstab'], np.where((cx[wt] > -44) & (cz[wt] < Z_ROOT), atlas.PID['wroot'], 0)); part_[(part_ == atlas.PID['eng']) | (part_ == atlas.PID['pylon']) | (part_ == atlas.PID['tip'])] = 0
    Pb = atlas.band_positions(P, idx, band_of, bands); charts = atlas.build_charts(ms, part_, np.zeros(len(k), int), Nf_, area_, band_of[k], Pb)
    for c in charts: c['tris'] = k[c['tris']]; c['Q'] = None
    # fuselage charts in pieces between the plug bands (crown and keel: nose and tail pieces of higher density, the line crosses there)
    cuts = [b['s'] for b in bands]; out_c = []
    for c in charts:
        if c['part'] != 'fus' or c['band'] >= 0: out_c.append(c); continue
        q = cuts if c['dir'] in (4, 5) else [6.5] + cuts + [46.0]; s = -C[c['tris'], 0]; pc = np.searchsorted(q, s)
        for j in np.unique(pc): out_c.append(dict(c, tris=c['tris'][pc == j], piece=int(j), end=(c['dir'] not in (4, 5)) and j in (0, len(q))))
    charts = out_c
    grp = {}
    for t in np.where(~old)[0]:
        g = m['tri_new'][m['tag'][t]]
        if g[1] is not None: grp.setdefault(g[3], []).append(t)
    for g, tl in grp.items(): t = m['tri_new'][m['tag'][tl[0]]]; charts.append(dict(part=t[1], sub=t[2], dir=4 if t[2] else 5, layer=0, tris=np.array(tl), band=-1, Q=m['Q']))
    def dens(c):
        d = DENS[c['part']]
        if c['part'] == 'fus' and c['dir'] not in (4, 5): d *= 0.85 if c.get('end') else 0.38
        if c['part'] == 'fus' and c['layer'] > 0: d *= 0.4
        return d
    def coords(c, v): return c['Q'][v] if c['Q'] is not None else atlas.proj(atlas.cpos(c, P, Pb)[v], c['dir'])
    S = S_ATLAS
    for c in charts: Q = coords(c, np.unique(idx[c['tris']])); c['lo'] = Q.min(0); c['ext'] = np.ptp(Q, axis=0); c['dn'] = dens(c)
    lo_k, hi_k = 60.0, 160.0
    def tryk(kpm):
        for c in charts: c['k'] = kpm * c['dn']; c['w'], c['h'] = (int(math.ceil(e * c['k'])) + 2 * PAD for e in c['ext'])
        return max(c['w'] for c in charts) <= S and skyline(charts, S, S)
    for _ in range(12):
        md = (lo_k + hi_k) / 2
        if tryk(md): lo_k = md
        else: hi_k = md
    kpm = lo_k
    if not tryk(kpm): raise RuntimeError('atlas packing failed')
    use = sum(c['w'] * c['h'] for c in charts) / S / S
    print(f'  atlas: {len(charts)} charts, {kpm:.1f} px/m on the fuselage sides at {S} px, {100 * use:.0f} % used')
    # vertices per chart
    base = len(P); nP, nN, nU, nZ, sU = [P], [Nv], [UV], [Z], [UV]; tri_new = idx.copy(); tri_atlas = np.zeros(len(idx), bool)
    for c in charts:
        vs = np.unique(idx[c['tris']]); Q = coords(c, vs); u = (np.array([c['x'], c['y']]) + PAD + (Q - c['lo']) * c['k']) / S
        rm = np.full(len(P), -1); rm[vs] = base + np.arange(len(vs)); tri_new[c['tris']] = rm[idx[c['tris']]]; tri_atlas[c['tris']] = True
        nP.append(P[vs]); nN.append(Nv[vs]); nU.append(u); nZ.append(Z[vs]); sU.append(UV[vs]); base += len(vs)
    P2, N2, UV2, Z2, SUV = (np.concatenate(a) for a in (nP, nN, nU, nZ, sU))
    f = S_NEUTRAL / S; half = [dict(c, x=int(c['x'] * f), y=int(c['y'] * f), w=int(c['w'] * f), h=int(c['h'] * f), k=c['k'] * f) for c in charts]
    tex, alpha, info = atlas.bake_neutral(m, KEY, S_NEUTRAL, half, tri_new, tri_atlas, P2, SUV, UV2, env, A)
    # wing root: the wing texture as the app shows it outside the envelope (0.9 x brightness relative to its white level)
    q = np.where(tri_atlas & (tm == 10) & (np.abs(C[:, 2]) < Z_ROOT) & (C[:, 0] > -44))[0]; ti, bb = raster(UV2[tri_new[q]] * S_NEUTRAL, S_NEUTRAL, S_NEUTRAL); o_ = ti >= 0; V_ = tri_new[q[ti[o_]]]; suv = (SUV[V_] * bb[o_][..., None]).sum(1)
    wi = h['mats'][10]['tex']; im = np.asarray(m['textures'][wi].convert('RGB')).astype(np.float32) / 255; L_ = common.srgb_to_lin(atlas.sample_bilinear(im, suv[:, 0] % 1, suv[:, 1] % 1)) @ np.array([0.2126, 0.7152, 0.0722])
    tex[o_] = common.lin_to_srgb(0.9 * np.clip(L_ / max(h['textures'][wi]['white'], 0.2) ** 2.2, 0, 1.1))[:, None]; alpha[o_] = 1.0
    for c in half:
        if c['part'] == 'wroot': fill_charts(tex, o_, [c])
    fus = np.zeros(len(idx), bool)
    for c in charts:
        if c['part'] == 'fus': fus[c['tris']] = True
    sP, sN, src, sT, ow = seal_seams(P2, N2, tri_new, fus & old & ((Nv[idx].mean(1) * C * np.array([0, 1, 1])).sum(1) > 0)); print(f'  {len(sT) // 2} seams of the source skin sealed')
    P2, N2, UV2, Z2 = np.concatenate([P2, sP]), np.concatenate([N2, sN]), np.concatenate([UV2, UV2[src]]), np.concatenate([Z2, Z2[src]])
    tri_new, idx, tm, tri_atlas = np.concatenate([tri_new, sT]), np.concatenate([idx, idx[ow]]), np.concatenate([tm, tm[ow]]), np.concatenate([tri_atlas, tri_atlas[ow]])
    # materials, draws (as atlas.process)
    mats = h['mats']; used = sorted({mats[i]['tex'] for i in np.unique(tm[~tri_atlas]) if mats[i]['tex'] >= 0}); tr = {t: i + 1 for i, t in enumerate(used)}; nm = [dict(q, tex=tr.get(q['tex'], -1)) for q in mats]
    am = {}
    for z in np.unique(Z[idx[tri_atlas, 0]]):
        am[int(z)] = len(nm); nm.append(dict(kind='paint', zone=int(z), tex=0, white=atlas.WHITE, color=[1.0, 1.0, 1.0], rough=0.35, metal=0.0, alphaTest=False, atlas=True))
    tm2 = np.array([am[int(Z[idx[t, 0]])] if tri_atlas[t] else tm[t] for t in range(len(idx))])
    umat = np.unique(tm2); rmm = {int(a): i for i, a in enumerate(umat)}; nm = [nm[i] for i in umat]; tm2 = np.array([rmm[int(a)] for a in tm2])
    # stable order: by material, then by the parts' own order (the fan blades stay separate parts for findFans)
    o = np.argsort(tm2, kind='stable'); ts, ms_ = tri_new[o], tm2[o]; draws = []
    for mi in range(len(nm)):
        q = np.where(ms_ == mi)[0]; draws.append(dict(mat=mi, first=int(q[0] * 3), count=int(len(q) * 3), zone=int(nm[mi]['zone'])))
    uv = np.unique(ts); rm = -np.ones(len(P2), np.int64); rm[uv] = np.arange(len(uv)); P2, N2, UV2, Z2, ts = P2[uv], N2[uv], UV2[uv], Z2[uv], rm[ts]
    img = Image.fromarray((np.clip(np.concatenate([tex, alpha[..., None]], -1), 0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA'); buf = io.BytesIO(); img.save(buf, 'WEBP', quality=86, method=6, alpha_quality=90)
    tex_out = [dict(name='livery-atlas', fmt='webp', w=S_NEUTRAL, h=S_NEUTRAL, data=buf.getvalue(), alpha=False, white=atlas.WHITE)]
    for t in used: tt = dict(h['textures'][t]); tt['data'] = m['raw'][m['B'] + tt['offset']:m['B'] + tt['offset'] + tt['length']]; tex_out.append(tt)
    eng = [dict(yc=YC, zc=z, r=R_MAX, x0=round(XL - A_TIP, 3), x1=round(XL - 0.55, 3)) for z in (-ZC, ZC)]; dec = windows.decision(KEY, A)
    s_, t_, b_ = fuselage_line(P, idx[:len(old)][old], h['dims']['L'])
    np.savez(LINE_NPZ, s=s_, top=t_, bot=b_)
    meta = dict(v=2, size=S, pad=PAD, kpm=round(kpm, 3), white=atlas.WHITE, parts=atlas.PARTS, dirs=atlas.DIRS, eng=eng, winPainted=info['win'],
                windows=dict(mode=dec['mode'], why=dec['why'], ref=dec.get('ref'), removed=m['wedit'], painted=info['nwin']), bands=[dict(b, eps=atlas.BAND_EPS) for b in bands],
                charts=[dict(p=c['part'], s=int(c['sub']), d=int(c['dir']), l=int(c['layer']), x=int(c['x']), y=int(c['y']), w=int(c['w']), h=int(c['h']), k=round(float(c['k']), 4),
                             a0=round(float(c['lo'][0]), 4), b0=round(float(c['lo'][1]), 4), band=int(c['band'])) for c in charts],
                source=os.path.relpath(os.path.join(common.ORIG, KEY + '.sfom'), common.ROOT))
    h = dict(h); h['hero'] = rec; d0 = dict(h['dims']); head = atlas.write_sfom(KEY, h, P2, N2, UV2, Z2, ts, nm, draws, tex_out, meta, out)
    chk = dict(L=float(-P2[:, 0].min()), span=float(np.ptp(P2[:, 2])), low=float(P2[:, 1].min()), top=float(P2[:, 1].max())); print('  dims', {k_: round(v, 4) for k_, v in chk.items()}, 'head', {k_: round(d0[k_], 4) for k_ in ('L', 'span', 'low', 'H')})
    return head


# ------------------------------------------------------------------------------------------------ liveries
LINE_NPZ = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'hero_787_line.npz')      # crown and keel line of the body (16 KB, committed: --liveries works without --model)
HI_4096 = ('UAL',)             # brands whose hi texture keeps the full 4096 px (the film's aircraft); all others 2048
# doors (obs D6-58333 Rev Q 2.7.1 stations and 2.7.2 widths, heights scaled from the side view of 2.7.1 +-0.1 m): centre station,
# width, sill and top above the fuselage centre line of the model, side (0 both, +1 starboard, -1 port)
DOOR_ST = dict(b788=(6.30, 15.32, 32.39, 43.56, 11.00, 37.21, 41.66), b789=(6.30, 18.36, 35.43, 49.66, 11.00, 43.31, 47.75), b78x=(6.30, 21.41, 38.48, 55.14, 11.00, 46.36, 53.24))
DOOR_FORM = [(1.28, -0.50, 1.46, 0)] + [(1.257, -0.50, 1.46, 0)] * 3 + [(2.70, -2.40, -0.72, 1), (2.70, -2.40, -0.72, 1), (1.02, -1.95, -0.85, -1)]


class Curve(np.ndarray):
    """y(s) per texel that remembers its slope dy/ds (for line width and antialiasing) and how it crosses the keel under the nose"""
    def __array_finalize__(self, o): self.slope = getattr(o, 'slope', None); self.keel = getattr(o, 'keel', None)


class Dist(np.ndarray):
    """distance from a line (m) that remembers the texel size across it (for the antialiasing)"""
    def __array_finalize__(self, o): self.across = getattr(o, 'across', None)


class HeroCanvas(Canvas):
    """the livery painter's canvas for the close-up 787: part of the charts at a time (memory), its own fuselage centre line, and
    coverage from the real gradient of the painted function per texel (sharp and smooth on every chart)"""
    def __init__(self, base, charts, fin=None):
        for k in ('m', 'h', 'A', 'S', 'key', 'type', 'fit', 'doors', 'T', 'P', 'env', 'L', 'H', 'ycM', 'hhM', 'plan', 'winY', 'winH', 'eng'): setattr(self, k, getattr(base, k))
        S, A, m, P = self.S, self.A, self.m, self.P; self.plain_tip = False; C = A['charts']
        win = np.zeros((S, S), bool)
        for ci in charts: c = C[ci]; win[c['y']:c['y'] + c['h'], c['x']:c['x'] + c['w']] = True
        ok = win & (base.tid >= 0); self.ok = ok; self.flat = np.flatnonzero(ok.reshape(-1)); t = base.tid[ok]; b = base.bary[ok].astype(np.float32); V = base.TT[t]; f4 = np.float32
        self._tri = base.tri_id[t]; self._bary = b
        self.pos = np.einsum('nk,nkd->nd', b, P[V].astype(f4)); n = np.einsum('nk,nkd->nd', b, m['nrm'][V].astype(f4)); self.nrm = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-6)
        self.dsu, self.dsv, self.dyu, self.dyv = (-base.grad[t, 0, 0], -base.grad[t, 1, 0], base.grad[t, 0, 1], base.grad[t, 1, 1])     # per texel step in u / v
        self.dzu, self.dzv = base.grad[t, 0, 2], base.grad[t, 1, 2]
        ci = base.cm[ok]; self.chart = ci; self.part = np.array([c['p'] for c in C])[ci]; self.sub = np.array([c['s'] for c in C])[ci]; self.part_paint, self.sub_paint, self.junction = self.part, self.sub, []
        self.tex = (1.0 / np.array([c['k'] for c in C]))[ci].astype(f4)
        na = base.neu.reshape(-1, 4)[self.flat].astype(f4) / 255; self.neutral = na[:, :3]; al = na[:, 3]
        lum = self.neutral @ np.array([0.299, 0.587, 0.114], f4); self.detail0 = np.clip(common.srgb_to_lin(lum) / common.srgb_to_lin(A['white']), 0, 1.25).astype(f4)
        self.keep = (np.clip(1 - np.abs(al - 0.75) / 0.12, 0, 1) * (al > 0.55)).astype(f4); self.detail0[al < 0.5] = 1.0; self.cargo = False
        fus = self.part == 'fus'; self.detail0[fus] = 1.0; self.keep[fus & (np.abs(self.pos[:, 1] - base.winY) < 0.6)] = 0.0     # (the source texture only holds fragments of door outlines: drawn below)
        self.s, self.y, self.z = -self.pos[:, 0], self.pos[:, 1], self.pos[:, 2]
        self.top = np.interp(self.s, base.ls, base.lt).astype(f4); self.bot = np.interp(self.s, base.ls, base.lb).astype(f4); self.hw = np.interp(self.s, self.env.s, self.env.hw).astype(f4)
        self.yc = (self.top + self.bot) / 2; self.hh = np.maximum((self.top - self.bot) / 2, 0.02); self.eta = (self.y - self.yc) / self.hh; self.base = base
        nz = self.nrm[:, 2]; self.side = np.where(np.abs(self.z) > 0.08, np.sign(self.z), np.where(np.abs(nz) > 0.2, np.sign(nz), 1.0)).astype(f4)
        self.win = np.zeros(len(self.flat), f4); dirs = np.array([c['d'] for c in C])[ci]; side = np.flatnonzero(fus & np.isin(dirs, (4, 5)))
        self.win[side] = windows.window_mask(self.s[side], self.y[side], self.plan['win'], self.tex[side])
        self.detail0 *= 1 - self._doors(fus & np.isin(dirs, (4, 5)))
        if fin is None: self._fin(); self.fin_ = self.fin
        else:
            self.fin = self.fin_ = fin; sl = np.polyval(fin['le'], self.y); st = np.polyval(fin['te'], self.y); self.fu = (self.s - sl) / np.maximum(st - sl, 0.3); self.fv = (self.y - fin['yR']) / (fin['yT'] - fin['yR'])
        self.reset()

    def _doors(self, sel):
        """door outlines: a 14 mm gap line, darkness 0.5 (inf)"""
        out = np.zeros(len(self.flat), np.float32); q0 = np.flatnonzero(sel)
        for s0, (w, y0, y1, sd) in zip(DOOR_ST[self.type], DOOR_FORM):
            q = q0[(np.abs(self.s[q0] - s0) < w / 2 + 0.1) & (self.y[q0] > y0 - 0.1) & (self.y[q0] < y1 + 0.1) & ((self.side[q0] == sd) | (sd == 0))]
            r = 0.16; dx = np.abs(self.s[q] - s0) - (w / 2 - r); dy = np.abs(self.y[q] - (y0 + y1) / 2) - ((y1 - y0) / 2 - r)
            d = np.hypot(np.maximum(dx, 0), np.maximum(dy, 0)) + np.minimum(np.maximum(dx, dy), 0) - r
            out[q] = np.maximum(out[q], 0.5 * np.clip(0.5 - (np.abs(d) - 0.007) / self.tex[q], 0, 1))
        return out

    def paint(self, alpha, color, where=None): Canvas.paint(self, np.nan_to_num(np.asarray(alpha, np.float32), nan=0.0), color, where)

    # ---- curves with their slope
    def curve(self, pts, key='sn'):
        P = np.array(pts, float); f = PchipInterpolator(P[:, 0], P[:, 1], extrapolate=True); B = self.base; S = np.linspace(0, self.L, 6001); v = f(np.clip(S / self.L, P[0, 0], P[-1, 0]))
        if key == 'sn': t, b = np.interp(S, B.ls, B.lt), np.interp(S, B.ls, B.lb); y = (t + b) / 2 + v * np.maximum((t - b) / 2, 0.02)
        elif key == 'cabin': y = self.ycM + v * self.hhM
        elif key == 'win': y = self.winY + v * self.H
        else: y = v
        return self._curve(S, y, v if key == 'sn' else None)

    def _curve(self, S, y, v):
        """y(S) at the texels with its slope; v: the same as a share of the local section, for the crossing of the keel"""
        out = np.interp(self.s, S, y).view(Curve); out.slope = np.interp(self.s, S, np.gradient(y, S)); out.keel = self.base.keel(S, y, v) if v is not None and v[0] < -0.93 else None; return out

    def line(self, f):
        B = self.base; S = np.linspace(0, self.L, 6001); y = f(S); return self._curve(S, y, (y - (B.lt + B.lb) / 2) / np.maximum((B.lt - B.lb) / 2, 0.02))

    def along_skin(self, ycurve): d, t = self._dist(ycurve); d = np.asarray(d, float).view(Dist); d.across = t; return d

    def aa(self, d, q=None):
        t = getattr(d, 'across', None); return Canvas.aa(self, d, q) if t is None else np.clip(0.5 - np.asarray(d) / (t if q is None else t[q]), 0, 1)

    def _dist(self, ycurve):
        """distance on the skin from the curve (m, + above) and the texel size across it (m): F = y - f(s), its gradient within the
        surface; a line keeps its width where the skin turns under the nose or over the wing-root fairing"""
        k = getattr(ycurve, 'slope', None); k = np.zeros(len(self.s)) if k is None or np.shape(k) != np.shape(self.s) else np.asarray(k)
        g = np.sqrt(np.maximum(1 + k * k - (k * self.nrm[:, 0] + self.nrm[:, 1]) ** 2, 0.004)); d, t = (self.y - np.asarray(ycurve)) / g, np.maximum(np.hypot(self.dyu - k * self.dsu, self.dyv - k * self.dsv) / g, 1e-4)
        kl = getattr(ycurve, 'keel', None)
        if kl is not None:                                        # a line that runs into the keel under the nose crosses it square: there its distance in space
            Q, T, tree = kl; w = np.where(self.s < 0.22 * self.L, smooth((self.eta + 0.62) / 0.2), 1.0); q = np.flatnonzero(w < 1); sg = np.where(self.z[q] < 0, -1.0, 1.0); p = self.pos[q] * np.stack([sg * sg, sg * sg, sg], 1)
            n = self.nrm[q] * np.stack([sg * sg, sg * sg, sg], 1); c = tree.query(p)[1]; b = np.cross(T[c], n); b /= np.maximum(np.linalg.norm(b, axis=1, keepdims=True), 1e-3); dz = ((p - Q[c]) * b).sum(1); b[:, 2] *= sg
            tz = np.maximum(np.hypot(b[:, 1] * self.dyu[q] - b[:, 0] * self.dsu[q] + b[:, 2] * self.dzu[q], b[:, 1] * self.dyv[q] - b[:, 0] * self.dsv[q] + b[:, 2] * self.dzv[q]), 1e-4)
            d[q] = d[q] * w[q] + dz * (1 - w[q]); t[q] = t[q] * w[q] + tz * (1 - w[q])
            f = self.s < -Q[:, 0].max() - 0.3; d[f] = 10.0; t[f] = 1.0           # ahead of the crossing there is no line (it left a small arc on the radome)
        return d, t

    def below(self, ycurve, color, where=None, soft=0.0):
        if soft > 0: return Canvas.below(self, np.asarray(ycurve), color, where, soft)
        d, t = self._dist(ycurve); self.paint(np.clip(0.5 - d / t, 0, 1), color, where)

    def above(self, ycurve, color, where=None): d, t = self._dist(ycurve); self.paint(np.clip(0.5 + d / t, 0, 1), color, where)

    def band(self, ycurve, width, color, where=None):
        d, t = self._dist(ycurve); self.paint(np.clip(0.5 - (np.abs(d) - width / 2) / t, 0, 1), color, where)

    def engines(self, color, lip=None, lip_len=0.0, where=None): Canvas.engines(self, color, None, 0.0, where)      # (the metal lip is a part of its own)

    def _fit(self, img, hm):
        """art and titles are brought to the texel size first (area average): bilinear sampling of a much larger image leaves stairs"""
        k = np.median(self.tex) if not len(self.tex) else float(np.min(self.tex)); px = max(16, int(math.ceil(1.6 * hm / k)))
        return img.convert('RGBa').resize((max(1, round(img.size[0] * px / img.size[1])), px), Image.LANCZOS).convert('RGBA') if px < 0.8 * img.size[1] else img

    def decal(self, img, s0, yc, height, **kw): Canvas.decal(self, self._fit(img, height), s0, yc, height, **kw)
    def fin_decal(self, img, fu, fv, height, **kw):
        if self.fin is not None: Canvas.fin_decal(self, self._fit(img, height * (self.fin['yT'] - self.fin['yR'])), fu, fv, height, **kw)

    def texels(self):
        """(flat, rgba uint8) of the painted charts"""
        col = self.col * self.detail[:, None]; k = np.where(self.part == 'wroot', 1.0, self.keep)[:, None]; col = col * (1 - k) + common.srgb_to_lin(self.neutral) * k
        win = np.zeros_like(self.win) if self.cargo else self.win; col = col * (1 - win[:, None]) + common.srgb_to_lin(common.hex_rgb('#14181D')) * win[:, None]
        return (np.clip(np.concatenate([common.lin_to_srgb(col), (1 - 0.9 * win)[:, None]], 1), 0, 1) * 255 + 0.5).astype(np.uint8)


class Base:
    """what all chart groups of one type share"""
    def __init__(self, path, t):
        m = self.m = sfom.load(path); h = self.h = m['head']; A = self.A = h['atlas']; S = self.S = A['size']; self.key, self.type = KEY, t; app = common.app(); T = self.T = app['types'][t]; f = self.fit = T['fit']
        st = f['stretch'] or None; self.doors = [d / f['s'] for d in T['doors']]; P = self.P = common.apply_stretch(m['pos'], m['zone'], st)
        atl = np.array([q.get('atlas', False) for q in h['mats']])[m['tri_mat']]; self.tri_id = np.flatnonzero(atl); self.TT = TT = m['idx'][atl]; U = m['uv'][TT] * S; self.tid, self.bary = raster(U, S, S)
        self.cm = np.full((S, S), -1, np.int16)
        for i, c in enumerate(A['charts']): self.cm[c['y']:c['y'] + c['h'], c['x']:c['x'] + c['w']] = i
        E = P[TT]; du, dv = U[:, 1] - U[:, 0], U[:, 2] - U[:, 0]; dt = du[:, 0] * dv[:, 1] - du[:, 1] * dv[:, 0]; dt = np.where(np.abs(dt) < 1e-9, 1e-9, dt)[:, None]; a, b = E[:, 1] - E[:, 0], E[:, 2] - E[:, 0]
        self.grad = np.stack([(a * dv[:, 1:2] - b * du[:, 1:2]) / dt, (b * du[:, 0:1] - a * dv[:, 0:1]) / dt], 1).astype(np.float32)           # d position / d texel in u, v
        self.neu = np.asarray(m['textures'][0].convert('RGBA').resize((S, S), Image.BILINEAR))
        self.env = common.Envelope(P, m['idx'], m['zone'], float(-P[m['zone'] != 3][:, 0].min())); self.L = self.env.L; self.H = self.env.mainTop - self.env.mainBot; self.ycM = (self.env.mainTop + self.env.mainBot) / 2; self.hhM = self.H / 2
        self.plan = windows.plan(KEY, t, self.env, app); main = [w for w in self.plan['win'] if w['deck'] == 0]; self.winY = float(np.median([w['y'] for w in main])); self.winH = float(np.median([w['h'] for w in main])); self.eng = A['eng']
        d = np.load(LINE_NPZ); s, tp, bt = d['s'], d['top'], d['bot']
        ok = ~((s > 8) & (s < 40) & (bt > np.median(bt[(s > 8) & (s < 40)]) + 0.3))        # (the tube is open below where the wing box passes)
        for q in (tp, bt): ok &= np.abs(q - np.array([np.median(q[max(0, i - 4):i + 5]) for i in range(len(q))])) < 0.12 + 0.6 * np.exp(-s / 0.4)
        z0 = np.zeros(ok.sum()); lt = common.apply_stretch(np.stack([-s[ok], tp[ok], z0], -1), z0.astype(int), st); lb = common.apply_stretch(np.stack([-s[ok], bt[ok], z0], -1), z0.astype(int), st)
        g = np.linspace(0, self.L, 6001); ts, bs = np.interp(g, -lt[:, 0], lt[:, 1]), np.interp(g, -lb[:, 0], lb[:, 1])
        from scipy.ndimage import gaussian_filter1d
        w = smooth((g - 0.8) / 4.0)                                          # facets of the source mesh out, the nose kept
        self.ls = g; self.lt = ts * (1 - w) + gaussian_filter1d(ts, 90, mode='nearest') * w; self.lb = bs * (1 - w) + gaussian_filter1d(bs, 90, mode='nearest') * w

    def keel(self, S, y, v):
        """the curve near the keel under the nose in space (starboard half): from the level eta -0.75 up as drawn, below it s = s0 + c |z|^4,
        square to the keel. Returns points every 4 mm, their tangents and the search tree"""
        k = np.flatnonzero((v > -0.75) & (S < 0.22 * self.L))
        if not len(k) or v[k[0]] > -0.7: return None
        k = k[(v[k] < -0.4) & (np.cumsum(v[k] >= -0.4) == 0)][::10]; T = self.m['idx'][(self.m['zone'][self.m['idx'][:, 0]] == 0)]; V = self.P[T]; V = V[V[:, :, 0].max(1) > -0.25 * self.L]; lo, hi = -V[:, :, 0].max(1), -V[:, :, 0].min(1); Z_ = []
        for i in k:
            q = V[(lo <= S[i]) & (hi >= S[i])]; pt = []
            for a, b in ((0, 1), (1, 2), (2, 0)):
                A, B = q[:, a], q[:, b]; da, db = -A[:, 0] - S[i], -B[:, 0] - S[i]; c = (da * db <= 0) & (np.abs(da - db) > 1e-9); u = (da[c] / (da[c] - db[c]))[:, None]; pt.append(A[c] + u * (B[c] - A[c]))
            pt = np.concatenate(pt); pt = pt[pt[:, 1] < y[i] + 0.8]; o = np.argsort(pt[:, 1]); n = np.round(pt[o, 1] / 0.02); un, iv = np.unique(n, return_inverse=True)
            Z_.append(np.interp(y[i], np.bincount(iv, pt[o, 1]) / np.bincount(iv), np.maximum.accumulate(np.array([np.abs(pt[o, 2])[iv == j].max() for j in range(len(un))]))))
        from scipy.ndimage import gaussian_filter1d
        from scipy.spatial import cKDTree
        st, yt = S[k], y[k]; c_ = np.polyfit(st - st[0], Z_, 5); z = np.polyval(c_, st - st[0]); m1 = 1 / max(float(c_[-2]), 0.15); z1 = z[0]; zz = np.linspace(0, z1, 60)[:-1]
        sp = st[0] - m1 * z1 / 4 * (1 - (zz / z1) ** 4); W = Wing(dict(pos=self.P, idx=T, zone=self.m['zone']), np.arange(len(T))); W.P = V; W.lo, W.hi = V.min(1), V.max(1); yb = np.array([W.low(-a, b) for a, b in zip(sp, zz)]); ok = ~np.isnan(yb)
        Q = np.concatenate([np.stack([-sp, np.interp(zz, zz[ok], yb[ok]), zz], 1), np.stack([-st, yt, z], 1)])
        a = np.r_[0, np.cumsum(np.linalg.norm(np.diff(Q, axis=0), axis=1))]; g = np.arange(0, a[-1], 0.004); Q = np.stack([gaussian_filter1d(np.interp(g, a, Q[:, i]), 25, mode="nearest") for i in range(3)], 1); T = np.gradient(Q, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True)
        return Q, T, cKDTree(Q)

    def groups(self, cap=2.6e6):
        C = self.A['charts']; o = [i for i, c in enumerate(C) if c['p'] == 'fin']; out = [o]; cur, n = [], 0
        for i in sorted((i for i, c in enumerate(C) if c['p'] != 'fin'), key=lambda i: (C[i]['p'] != 'fus', C[i]['d'])):
            a = C[i]['w'] * C[i]['h']
            if cur and n + a > cap: out.append(cur); cur, n = [], 0
            cur.append(i); n += a
        return out + [cur]


def fill_charts(img, ok, charts):
    """pads of every chart = the nearest texel of the chart"""
    from scipy.ndimage import distance_transform_edt
    for c in charts:
        sl = (slice(c['y'], c['y'] + c['h']), slice(c['x'], c['x'] + c['w'])); o = ok[sl]
        if o.all() or not o.any(): continue
        i, j = distance_transform_edt(~o, return_distances=False, return_indices=True); img[sl] = img[sl][i, j]


def bake(brands=None, out=None):
    import build, liveries
    os.nice(5); path = os.path.join(out or common.MD, KEY + '.sfom'); path = path if os.path.exists(path) else os.path.join(common.MD, KEY + '.sfom'); lv = out or common.LIV; app = common.app()
    codes = brands or [c for c in liveries.LIVERIES if liveries.LIVERIES[c].get('types')] + [build.NEUTRAL]
    for sg, lst in build.jobs(codes, {KEY})[KEY].items():
        t = build.group_rep(app, KEY, lst); t0 = time.time(); B = Base(path, t); S = B.S; todo = sorted({b for b, _ in lst}); name = build.variant_name(app, KEY, sg, t); imgs = {}; fin = None
        class F: L, H, winY, winH, ycM = B.L, B.H, B.winY, B.winH, B.ycM
        if not out: build.save_frame(name, F)
        print(f'== {KEY} as {t}: {len(todo)} brands, base {time.time() - t0:.0f} s', flush=True)
        # one brand at a time keeps one picture in memory; the chart groups are rebuilt per brand set of 4
        for k in range(0, len(todo), 4):
            part = todo[k:k + 4]; imgs = {c: np.full((S * S, 4), (237, 237, 237, 255), np.uint8) for c in part}
            for g in B.groups():
                c = HeroCanvas(B, g, fin); fin = c.fin_
                for code in part:
                    c.reset(); c.cargo = code != build.NEUTRAL and bool(liveries.LIVERIES[code].get('cargo'))
                    if code != build.NEUTRAL: liveries.LIVERIES[code]['paint'](c)
                    imgs[code][c.flat] = c.texels()
                del c
            for code in part:
                im = imgs.pop(code).reshape(S, S, 4); fill_charts(im, B.tid >= 0, B.A['charts']); im = Image.fromarray(im, 'RGBA'); os.makedirs(os.path.join(lv, code), exist_ok=True); sz = []
                for res, n in build.SIZES.items():
                    n = S if res == 'hi' and code in HI_4096 else n; fn = os.path.join(lv, code, f'{name}-{res}.webp'); (im if n == S else im.resize((n, n), Image.BOX)).save(fn, 'WEBP', quality=build.QUALITY[res], method=5, alpha_quality=80); sz.append(os.path.getsize(fn) // 1024)
                print(f'   {code:6s} {name}: hi / mid / lo {sz} KB, {time.time() - t0:.0f} s', flush=True)
        del B
    if not out:
        # the frames of the other models are kept as the manifest has them (tools/liveries/out/ is a scratch folder)
        old = json.load(open(os.path.join(common.LIV, 'manifest.json'))).get('frames', {}); new = json.load(open(build.FRAMES))
        json.dump({**old, **new}, open(build.FRAMES, 'w'), indent=0, sort_keys=True); build.write_manifest()

if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('--model', action='store_true'); ap.add_argument('--liveries', nargs='*'); ap.add_argument('--out')
    a = ap.parse_args(); both = not a.model and a.liveries is None
    if a.out: os.makedirs(a.out, exist_ok=True)
    if a.model or both: build_model(a.out)
    if a.liveries is not None or both: bake(a.liveries or None, a.out)
