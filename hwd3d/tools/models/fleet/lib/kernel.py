"""
Base of the fleet library (package A1): the vendored "loftkit" kernel (tools/models/kernel, byte-for-byte copies of this repository's
newest pc12 modules, never edited), sections, 2-D outlines, the material table and the records every kit hands on: Part, Bag, Opening.

FRAME (every function of lib/, docs/phase3_fleet_design.md 1.3): x = station, metres aft; y = butt line, + starboard; z = height, ground = 0.
Metres; angles in DEGREES in every signature (radians only inside); a rotation is right-handed about its axis.
  level axes    the airframe as it is lofted: water lines horizontal, any datum the type chooses
  parked axes   the aircraft standing on its gear, z = 0 on the ground: what is written to the file.  assemble.Attitude turns level into parked

  Bag      loose geometry: [(Mesh, material)] + lamp anchors.  What a kit function returns when it makes no part of its own
  Part     one node of the file: a Bag with an id, a parent and a pivot.  What a kit function returns when the piece moves or is named
  Opening  a hole in a skin: its signed field and what fills it.  Made by glazing / gear kits, consumed by Body.skin and Wing.skin

The one global: the tessellation quality PC12_RES of the kernel (cad/res.py), set by build.py before anything is imported (--fast = 1).
Grid steps go through grid_step(), so that a fast build is coarse everywhere.
"""
from __future__ import annotations
import sys
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable, Optional

sys.dont_write_bytecode = True
KERNEL = Path(__file__).resolve().parents[2] / "kernel"
if str(KERNEL) not in sys.path:
    sys.path.insert(0, str(KERNEL))

import numpy as np                                                                    # noqa: E402
from cad.mesh import (Mesh, grid_surface, grid_normals, trim, trim_fn, band, boundary_loops, solidify, revolve,  # noqa: E402,F401
                      disk, sweep_tube, sweep_profile, cylinder, superellipsoid, box, planar_cap, cap_ring,
                      rotation_about, rotation_matrix, frame_matrix, loft)
from cad import sdf2d, res                                                            # noqa: E402,F401
from cad.glb import GLBBuilder, to_gl                                                # noqa: E402,F401
from model.lifting import Section, skin, strip, curve_patch, closed_body, bezier, cos_pts   # noqa: E402,F401
from model.airfoil import Airfoil, naca4_thickness, naca00, naca4, cst_airfoil       # noqa: E402,F401
from model.parts import Part as _KernelPart                                          # noqa: E402

IN, FT = 0.0254, 0.3048
BIG = 10.0                       # "far outside" of a field, m (as surf.BIG)


# ------------------------------------------------------------------------------------------------ quality
def fast() -> bool:
    """True in a --fast build (PC12_RES = 1)."""
    return not res.on()


def grid_step(step: float) -> float:
    """Grid step (m) at the build's quality: as asked in a full build, twice that in a fast one."""
    return float(step) * (2.0 if fast() else 1.0)


def grid_count(n: int, least: int = 3) -> int:
    """Sample count at the build's quality: as asked in a full build, half of it in a fast one."""
    return max(int(least), int(n) if not fast() else int(round(n / 2)))


# ------------------------------------------------------------------------------------------------ sections (upper / lower in chord units)
def naca230_camber(x, m=0.2025, k1=15.957):
    """NACA 230 mean line (Abbott & von Doenhoff, eq. 6.6): design CL 0.3, max camber at 15 % chord."""
    x = np.clip(np.asarray(x, float), 0, 1)
    return np.where(x < m, k1 / 6.0 * (x ** 3 - 3 * m * x ** 2 + m * m * (3 - m) * x), k1 * m ** 3 / 6.0 * (1 - x))


def naca230xx(t, name=None):
    """NACA 230-series section of thickness t (0.12 = 12 %)."""
    return Airfoil(name or f"NACA 230{int(round(t * 100)):02d}",
                   lambda x: naca4_thickness(np.clip(x, 0, 1), t, closed_te=True), naca230_camber)


def naca4c(m, p, t, name=None):
    """NACA four-digit section with a closed trailing edge: naca4c(.02, .4, .12) = NACA 2412.  m = 0: symmetric."""
    if not m:
        return naca00(t, name, closed_te=True)

    def camber(x):
        x = np.clip(np.asarray(x, float), 0, 1)
        return np.where(x < p, m / p ** 2 * (2 * p * x - x ** 2), m / (1 - p) ** 2 * ((1 - 2 * p) + 2 * p * x - x ** 2))
    return Airfoil(name or f"NACA {round(m * 100)}{round(p * 10)}{round(t * 100):02d}",
                   lambda x: naca4_thickness(np.clip(x, 0, 1), t, closed_te=True), camber)


def airfoil_from_points(name, upper, lower):
    """Section through tabulated ordinates.  upper, lower: [(x, z)] in chord units, x rising from 0 to 1, both starting at the same leading-edge
    point.  Interpolated (pchip) over sqrt(x), so the nose is round.  The leading edge is moved to (0, 0)."""
    from scipy.interpolate import PchipInterpolator
    U, L = np.asarray(upper, float), np.asarray(lower, float)
    z0 = 0.5 * (U[0, 1] + L[0, 1])
    fu, fl = (PchipInterpolator(np.sqrt(np.clip(A[:, 0], 0, 1)), A[:, 1] - z0 * (1 - A[:, 0])) for A in (U, L))
    s = lambda x: np.sqrt(np.clip(np.asarray(x, float), 0, 1))
    return Airfoil(name, lambda x: 0.5 * (fu(s(x)) - fl(s(x))), lambda x: 0.5 * (fu(s(x)) + fl(s(x))))


# ------------------------------------------------------------------------------------------------ 2-D outlines and signed distances (negative inside)
def squircle(px, py, cx, cy, a, b, p):
    """Approximate signed distance (m) to the super-ellipse |dx/a|^p + |dy/b|^p = 1."""
    u = np.abs(np.asarray(px, float) - cx) / a
    v = np.abs(np.asarray(py, float) - cy) / b
    r = (u ** p + v ** p) ** (1.0 / p)
    return (r - 1.0) * min(a, b)


def rounded_polygon_pts(corners, radii, n=None):
    """Closed outline (m, 2) through `corners` with circular fillets of the given radii (one number or one per corner); CCW or CW.  n: chords per fillet; None: at least 10, more on a wide
    one, so that no chord lies more than 0.12 mm inside its arc."""
    C = np.asarray(corners, float)
    m = len(C)
    out = []
    for i in range(m):
        p0, p1, p2 = C[i - 1], C[i], C[(i + 1) % m]
        r = radii[i] if np.ndim(radii) else radii
        if r <= 0:
            out.append(p1)
            continue
        a = (p0 - p1) / np.linalg.norm(p0 - p1)
        b = (p2 - p1) / np.linalg.norm(p2 - p1)
        ang = np.arccos(np.clip(np.dot(a, b), -1, 1))
        d = r / np.tan(ang / 2)
        t0, t1 = p1 + a * d, p1 + b * d
        bis = (a + b) / np.linalg.norm(a + b)
        c = p1 + bis * (r / np.sin(ang / 2))
        a0, a1 = np.arctan2(*(t0 - c)[::-1]), np.arctan2(*(t1 - c)[::-1])
        da = (a1 - a0 + np.pi) % (2 * np.pi) - np.pi
        ch = n or max(10, int(np.ceil(abs(da) / np.sqrt(8 * 1.2e-4 / r))))
        for k in range(ch + 1):
            th = a0 + da * k / ch
            out.append(c + r * np.array([np.cos(th), np.sin(th)]))
    return np.array(out)


def smooth_closed(P, n=160, r=3):
    """Closed outline with softened corners: a dense polygon averaged r times along its length -> (n, 2)."""
    P = np.asarray(P, float)
    Q = np.vstack([P, P[:1]])
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(Q, axis=0), axis=1))]
    t = np.linspace(0, s[-1], n, endpoint=False)
    R = np.stack([np.interp(t, s, Q[:, 0]), np.interp(t, s, Q[:, 1])], 1)
    for _ in range(r):
        R = (np.roll(R, 1, 0) + 2 * R + np.roll(R, -1, 0)) / 4
    return R


def poly_sdf(px, py, pts):
    """Exact signed distance (m) to a simple closed polygon."""
    return sdf2d.polygon(px, py, pts)


class Outline:
    """A closed 2-D outline: a window, a door, a wheel well.  pts (n, 2) in the plane the user names (side view: x, z; plan: x, y).
    Outline.poly(corners, radii) | Outline.rrect(cx, cy, hx, hy, r) | Outline.smooth(corners)      .sdf(a, b) -> m, negative inside      .mid, .lo, .hi"""

    def __init__(self, pts):
        self.pts = np.asarray(pts, float)
        self.lo, self.hi = self.pts.min(0), self.pts.max(0)
        self.mid = 0.5 * (self.lo + self.hi)

    @classmethod
    def poly(cls, corners, radii=0.0, n=None):
        return cls(rounded_polygon_pts(corners, radii, n))

    @classmethod
    def rrect(cls, cx, cy, hx, hy, r, n=10):
        return cls(sdf2d.rrect_outline(cx, cy, hx, hy, r, n))

    @classmethod
    def smooth(cls, corners, n=160, r=3):
        return cls(smooth_closed(corners, n, r))

    def sdf(self, a, b):
        """Signed distance (m) of points (a, b), negative inside; grown by d: sdf(a, b) - d."""
        return poly_sdf(a, b, self.pts)


def smax(a, b, k=0.02):
    """Smooth maximum, blend width k (m)."""
    h = np.maximum(k - np.abs(a - b), 0.0) / k
    return np.maximum(a, b) + h * h * k * 0.25


def smin(a, b, k=0.02):
    """Smooth minimum, blend width k (m)."""
    h = np.maximum(k - np.abs(a - b), 0.0) / k
    return np.minimum(a, b) - h * h * k * 0.25


# ------------------------------------------------------------------------------------------------ small surface solvers on a mesh
def _laplacian(m):
    """(L, border): cotangent Laplacian (sparse, positive on the diagonal) of an open mesh whose coincident vertices are already joined, and the mask of its border vertices."""
    from scipy.sparse import coo_matrix, diags
    F, V = m.F, m.V
    I, J, W = [], [], []
    for k in range(3):
        a, b, c = F[:, k], F[:, (k + 1) % 3], F[:, (k + 2) % 3]
        u, v = V[a] - V[c], V[b] - V[c]
        cot = np.sum(u * v, 1) / np.maximum(np.linalg.norm(np.cross(u, v), axis=1), 1e-14)
        cot = np.clip(0.5 * cot, 1e-3, 1e3)                         # kept positive: no overshoot on slivers
        I += [a, b]
        J += [b, a]
        W += [cot, cot]
    n = m.nv
    A_ = coo_matrix((np.concatenate(W), (np.concatenate(I), np.concatenate(J))), shape=(n, n)).tocsr()
    edge = np.sort(np.vstack([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), 1)
    _, inv, cnt = np.unique(edge, axis=0, return_inverse=True, return_counts=True)
    border = np.bincount(F.ravel(), minlength=n) == 0                                  # a point no triangle uses (its slivers vanished in _join) has no equation: it stays where it is
    border[edge[cnt[inv.ravel()] == 1].ravel()] = True
    return diags(np.asarray(A_.sum(1)).ravel()) - A_, border


def _join(m):
    """(joined Mesh, index of every vertex of m in it)."""
    q = np.round(m.V / 1e-6).astype(np.int64)
    _, first, inv = np.unique(q, axis=0, return_index=True, return_inverse=True)
    inv = inv.ravel()
    F = inv[m.F]
    F = F[(F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])]
    return Mesh(m.V[first], F, m.N[first]), inv


def soap_film(m):
    """The minimal-looking surface through the rim of an open mesh: m with its inner vertices moved to the harmonic interpolation of the rim (the back wall of a lamp bay).  -> Mesh"""
    from scipy.sparse.linalg import spsolve
    q, inv = _join(m)
    L, b = _laplacian(q)
    V = q.V.copy()
    i, r = np.nonzero(~b)[0], np.nonzero(b)[0]
    if len(i):
        V[i] = spsolve(L[i][:, i].tocsc(), -(L[i][:, r] @ q.V[r])).reshape(len(i), 3)
    return Mesh(V[inv], m.F)


def dome(m):
    """A smooth bump over an open mesh: 0 with zero slope on its rim, 1 at its middle (the shape of a blown pane) -> (height (nv,), its gradient along the surface (nv, 3) in 1 / m)."""
    from scipy.sparse.linalg import spsolve
    q, inv = _join(m)
    L, b = _laplacian(q)
    P = q.V[q.F]
    ar = 0.5 * np.linalg.norm(np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]), axis=1)
    mass = np.bincount(q.F.ravel(), np.repeat(ar / 3, 3), q.nv)
    h = np.zeros(q.nv)
    i = np.nonzero(~b)[0]
    if len(i):
        h[i] = spsolve(L[i][:, i].tocsc(), mass[i])
    u = h / max(h.max(), 1e-12)
    u = u ** 1.5 * (2.5 - 1.5 * u)                                  # zero slope on the rim, flat in the middle
    n = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0])
    A2 = np.maximum(np.sum(n * n, 1), 1e-18)[:, None]
    g = sum(u[q.F[:, k]][:, None] * np.cross(n, P[:, (k + 2) % 3] - P[:, (k + 1) % 3]) for k in range(3)) / A2
    G = np.stack([np.bincount(q.F.ravel(), np.repeat(ar * g[:, k], 3), q.nv) for k in range(3)], 1) / np.maximum(np.bincount(q.F.ravel(), np.repeat(ar, 3), q.nv), 1e-18)[:, None]
    G[b] = 0.0
    e = np.vstack([q.F[:, [0, 1]], q.F[:, [1, 2]], q.F[:, [2, 0]]])
    for _ in range(4):                                              # triangle gradients are rough: even them out, the rim stays flat
        S = np.stack([np.bincount(e.ravel(), G[e[:, ::-1].ravel(), k], q.nv) for k in range(3)], 1) / np.maximum(np.bincount(e.ravel(), minlength=q.nv), 1)[:, None]
        G = np.where(b[:, None], 0.0, 0.5 * G + 0.5 * S)
    return u[inv], G[inv]


def raised(m, height):
    """m blown outward by `height` (m) at its middle, tangent to its rim.  -> Mesh with matching normals (UV kept)"""
    u, G = dome(m)
    N = m.N - height * (G - np.sum(G * m.N, 1)[:, None] * m.N)
    return Mesh(m.V + (height * u)[:, None] * m.N, m.F, N / np.linalg.norm(N, axis=1, keepdims=True), m.UV)


# ------------------------------------------------------------------------------------------------ materials
# name -> (rgba linear, metallic, roughness[, ext]); ext = clearcoat / clearcoat_rough / specular (KHR_materials_*).
# The names are the contract of docs/phase3_fleet_design.md 3.4.  A name that also exists in tools/models/sf50/sf50_kernel.py or in the newest
# pc12/model/assemble.py (@ ce305b33) carries that value unchanged; the entries under "fleet" are this library's own [inf: design values].
# There is no paint_* here on purpose: every painted face is livery_side, livery_plan or slot_*, coloured by the livery.
CC = dict(clearcoat=1.0, clearcoat_rough=0.03)
PAINT = dict(CC, specular=0.2)

SLOTS = ("upper", "lower", "ribbon", "pin", "tip", "accent")          # paint slots of a palette (design 3.1)

MATERIALS = {
    # ---- fleet: painted by the livery.  The factors only colour the plain .glb and pictures without a livery (palette Harbor)
    "livery_side":   ((0.90, 0.905, 0.91), 0.0, 0.30, PAINT),           # fuselage, cowl, fin, nacelles, pants, cabin and boom: side-view zone
    "livery_plan":   ((0.90, 0.905, 0.91), 0.0, 0.30, PAINT),           # wings, tailplane, struts: plan-view zone
    "slot_upper":    ((0.90, 0.905, 0.91), 0.0, 0.30, PAINT),           # one whole piece in one slot
    "slot_lower":    ((0.0065, 0.0150, 0.0520), 0.35, 0.44, PAINT),
    "slot_ribbon":   ((0.0550, 0.1850, 0.4300), 0.45, 0.38, PAINT),
    "slot_pin":      ((0.66, 0.69, 0.72), 0.25, 0.32, PAINT),
    "slot_tip":      ((0.0065, 0.0150, 0.0520), 0.35, 0.44, PAINT),
    "slot_accent":   ((0.0550, 0.1850, 0.4300), 0.45, 0.38, PAINT),
    # rivet rows wear the livery of the skin below; the suffix = the model axis the row runs along, on which the shader counts the domes (details.rivets)
    "rivet_row_x":   ((0.90, 0.905, 0.91), 0.0, 0.30, PAINT),
    "rivet_row_y":   ((0.90, 0.905, 0.91), 0.0, 0.30, PAINT),
    "rivet_row_z":   ((0.90, 0.905, 0.91), 0.0, 0.30, PAINT),
    # ---- glazing: the pc12 opacities (clear panes); a tinted type overrides them in TypeParams.materials
    "glass_windshield": ((0.02, 0.02, 0.02, 0.30), 0.0, 0.02),
    "glass_cabin":   ((0.03, 0.035, 0.04, 0.45), 0.0, 0.02),
    "glass_far":     ((0.020, 0.023, 0.027), 0.0, 0.08),                # fleet: opaque panes of L2 and L3, tuned per type
    "lens":          ((0.050, 0.055, 0.060, 0.10), 0.0, 0.02),
    # ---- pc12 / sf50 table, values unchanged
    "trim_black":    ((0.010, 0.010, 0.012), 0.0, 0.50, dict(specular=0.16)),
    "gloss_black":   ((0.008, 0.008, 0.010), 0.0, 0.10, dict(clearcoat=1.0, clearcoat_rough=0.06)),
    "seal":          ((0.010, 0.010, 0.012), 0.0, 0.50, dict(specular=0.16)),
    "seal_cabin":    ((0.05, 0.055, 0.06), 0.0, 0.12),
    "seam":          ((0.018, 0.018, 0.020), 0.0, 0.60, dict(specular=0.6)),
    "deice_boot":    ((0.012, 0.012, 0.014), 0.0, 0.25),
    "metal":         ((0.62, 0.64, 0.66), 0.85, 0.35),
    "metal_dark":    ((0.25, 0.26, 0.27), 0.8, 0.45),
    "brake_housing": ((0.80, 0.80, 0.79), 0.25, 0.45),
    "brake_disc":    ((0.10, 0.088, 0.075), 0.60, 0.55),
    "wheel_main":    ((0.24, 0.24, 0.25), 0.30, 0.60),
    "wheel":         ((0.62, 0.63, 0.64), 0.25, 0.35, dict(clearcoat=0.6, clearcoat_rough=0.03, specular=0.2)),
    "steel_dark":    ((0.085, 0.085, 0.09), 0.65, 0.45),
    "steel":         ((0.72, 0.73, 0.74), 0.9, 0.25),
    "cadmium":       ((0.50, 0.40, 0.18), 0.85, 0.40),
    "exhaust":       ((0.36, 0.33, 0.31), 0.8, 0.55),
    "exhaust_soot":  ((0.006, 0.006, 0.006), 0.0, 0.60, dict(specular=0.16)),
    "exhaust_polished": ((0.50, 0.42, 0.30), 1.0, 0.06),
    "titanium":      ((0.60, 0.60, 0.58), 0.8, 0.40),
    "inlet_lip":     ((0.624, 0.6038, 0.5647), 1.0, 0.06),              # polished: inlet lips, bare metal leading edges
    "inlet_dark":    ((0.018, 0.018, 0.022), 0.0, 0.85, dict(specular=0.6)),
    "vent_dark":     ((0.060, 0.062, 0.068), 0.0, 0.60, dict(specular=0.6)),
    "fan":           ((0.42, 0.43, 0.45), 0.90, 0.30),
    "fan_dark":      ((0.045, 0.047, 0.052), 0.15, 0.34),               # composite fan blade; the four of parts/fan.py, its values
    "fan_metal":     ((0.42, 0.43, 0.45), 0.90, 0.30),
    "spinner_grey":  ((0.10, 0.105, 0.115), 0.0, 0.32),
    "liner_grey":    ((0.34, 0.35, 0.36), 0.05, 0.55),
    "prop_blade":    ((0.015, 0.015, 0.017), 0.0, 0.45, dict(specular=0.5)),
    "prop_tip":      ((0.80, 0.80, 0.78), 0.0, 0.36),
    "erosion":       ((0.45, 0.45, 0.44), 1.0, 0.40),
    "black":         ((0.028, 0.028, 0.032), 0.0, 0.50),
    "tire":          ((0.030, 0.030, 0.031), 0.0, 0.66, dict(specular=1.1)),
    "tire_tread":    ((0.028, 0.028, 0.029), 0.0, 0.58),
    "tire_groove":   ((0.014, 0.014, 0.015), 0.0, 0.85, dict(specular=0.8)),
    "gear_leg":      ((0.72, 0.73, 0.74), 0.0, 0.32, dict(clearcoat=0.6, clearcoat_rough=0.03, specular=0.2)),
    "chrome":        ((0.90, 0.91, 0.92), 1.0, 0.035),
    "gear_bay":      ((0.30, 0.31, 0.32), 0.0, 0.55, dict(specular=0.8)),
    "composite":     ((0.20, 0.21, 0.22), 0.1, 0.55),
    "antenna_white": ((0.90, 0.905, 0.91), 0.0, 0.30, PAINT),
    "strip_grey":    ((0.55, 0.55, 0.54), 0.0, 0.45),
    "light_red":     ((0.9, 0.05, 0.05), 0.0, 0.2),
    "light_green":   ((0.05, 0.8, 0.2), 0.0, 0.2),
    "light_white":   ((0.95, 0.95, 0.95), 0.0, 0.1),
    "leather":       ((0.45, 0.445, 0.435), 0.0, 0.55, dict(specular=0.8)),
    "leather_dark":  ((0.30, 0.295, 0.29), 0.0, 0.55, dict(specular=0.8)),
    "leather_crew_shell": ((0.042, 0.044, 0.048), 0.0, 0.50, dict(specular=0.8)),
    "leather_glareshield": ((0.045, 0.045, 0.047), 0.0, 0.48, dict(specular=0.5)),
    "harness":       ((0.069, 0.072, 0.080), 0.0, 0.80, dict(specular=0.5)),
    "panel_dark":    ((0.040, 0.041, 0.044), 0.25, 0.48, dict(specular=0.5)),
    "screen":        ((0.004, 0.005, 0.007), 0.0, 0.05),
    "carpet":        ((0.016, 0.021, 0.046), 0.0, 0.95),
    "lining":        ((0.86, 0.84, 0.80), 0.0, 0.70),
    "lining_flightdeck": ((0.10, 0.098, 0.095), 0.0, 0.75),
    # ---- fleet: rotor and propeller blade bands, skid tubes (colours that belong to the part, not to the livery)
    "blade_black":   ((0.020, 0.020, 0.022), 0.0, 0.55, dict(specular=0.5)),
    "blade_white":   ((0.78, 0.78, 0.76), 0.0, 0.40),
    "blade_yellow":  ((0.72, 0.43, 0.025), 0.0, 0.40),
    "blade_red":     ((0.48, 0.018, 0.016), 0.0, 0.40),
    "blade_grey":    ((0.33, 0.34, 0.35), 0.0, 0.45),
    "skid_black":    ((0.022, 0.022, 0.024), 0.0, 0.60, dict(specular=0.5)),
}
LIVERY_MATERIALS = ("livery_side", "livery_plan", "rivet_row_x", "rivet_row_y", "rivet_row_z") + tuple("slot_" + s for s in SLOTS)
GLASS_MATERIALS = ("glass_windshield", "glass_cabin", "lens")


# ------------------------------------------------------------------------------------------------ records
LAMP_KINDS = ("navL", "navR", "tail", "tailL", "tailR", "beaconTop", "beaconBot", "strobeL", "strobeR", "strobeTail", "landL", "landR", "taxi")   # drawn by the app
_SWAP = {"navR": "navL", "tailR": "tailL", "strobeR": "strobeL", "landR": "landL", "navL": "navR", "tailL": "tailR", "strobeL": "strobeR", "landL": "landR"}


def moved_mesh(m: Mesh, M) -> Mesh:
    """m under a 4 x 4 matrix (a mirror flips the winding), its .AO channels (details.rivets) kept."""
    q = m.transformed(M)
    if getattr(m, "AO", None) is not None:
        q.AO = m.AO
    return q


MIRROR = np.diag([1.0, -1.0, 1.0, 1.0])


class Bag:
    """Loose geometry: .meshes [(Mesh, material)] and .anchors {lamp kind: {p, colour, src}}.  Falsy meshes are dropped; every method that adds returns
    self, every method that moves returns a new Bag."""

    def __init__(self, items=()):
        self.meshes, self.anchors = [], {}
        for m, mat in items:
            self.add(m, mat)

    def add(self, mesh: Optional[Mesh], material: str) -> "Bag":
        """Add a mesh in a material (a name of MATERIALS); None and empty meshes are dropped."""
        if mesh is not None and len(mesh.F):
            self.meshes.append((mesh, material))
        return self

    def take(self, *bags) -> "Bag":
        """Add everything of other Bags (or Parts: meshes and lamp anchors only)."""
        for b in bags:
            if b is None:
                continue
            self.meshes += list(b.meshes)
            self.anchors.update(b.anchors if isinstance(b, Bag) else b.info.get("light_anchors", {}))
        return self

    def lamp(self, kind: str, p, colour: str, src: str) -> "Bag":
        """Anchor of a lamp: `kind` of LAMP_KINDS (other names are kept in the file, not drawn), p = the light source (m), colour 'red' | 'green' | 'white',
        src = one line of basis with its [obs] / [inf] marks."""
        self.anchors[kind] = {"p": np.asarray(p, float).tolist(), "colour": colour, "src": src}
        return self

    def moved(self, M) -> "Bag":
        """Every mesh and anchor under the rigid 4 x 4 matrix M."""
        M = np.asarray(M, float)
        out = Bag((moved_mesh(m, M), mat) for m, mat in self.meshes)
        out.anchors = {k: dict(a, p=(M[:3, :3] @ np.asarray(a["p"], float) + M[:3, 3]).tolist()) for k, a in self.anchors.items()}
        return out

    def mirrored(self) -> "Bag":
        """Starboard -> port: y -> -y, lamp kinds R -> L, the green position lamp red.  (Kits build the RIGHT side.)"""
        out = Bag((moved_mesh(m, MIRROR), "light_red" if mat == "light_green" else mat) for m, mat in self.meshes)
        for k, a in self.anchors.items():
            p = np.asarray(a["p"], float) * [1, -1, 1]
            out.anchors[_SWAP.get(k, k)] = dict(a, p=p.tolist(), colour="red" if a["colour"] == "green" else a["colour"])
        return out

    def repainted(self, **swap) -> "Bag":
        """The same meshes with materials renamed: repainted(livery_side='slot_accent')."""
        out = Bag((m, swap.get(mat, mat)) for m, mat in self.meshes)
        out.anchors = dict(self.anchors)
        return out

    def tri_count(self) -> int:
        """Triangles of all meshes."""
        return sum(m.nf for m, _ in self.meshes)


@dataclass
class Part(_KernelPart):
    """The kernel's Part record (id, name, step, meshes, parent, pivot, group, qty, material_note, info ...) + three fleet fields:
      detail  True = small fitting (wick, vane, whip, step): left out of L2, L3 and the shadow level, excused from the silhouette test
      lod     None = detailed geometry, the source of L0, L1, L2 and S0; 'L3' = the far shape of lib/coarse.py, used for L3 only
      show    None | 'ground' | 'air' | 'slow' | 'fast' (js/aircraft/glb.js: drawn only then); the packer makes the round tyres of the air itself
    Make parts with assemble.new_part(id, ...), which fills name, step, group and parent from the table of design 2.2."""
    detail: bool = False
    lod: Optional[str] = None
    show: Optional[str] = None

    def take(self, *bags) -> "Part":
        """Add the meshes and lamp anchors of Bags (or Parts)."""
        for b in bags:
            if b is None:
                continue
            for m, mat in b.meshes:
                self.add(m, mat)
            a = b.anchors if isinstance(b, Bag) else b.info.get("light_anchors", {})
            if a:
                self.info.setdefault("light_anchors", {}).update(a)
        return self


@dataclass
class Opening:
    """A hole in a skin (window, wheel well, inlet, door gap) before it is cut.
      name   key of the piece in the dict that Body.skin / Wing.skin returns
      g      g(P (n, 3), uv (n, 2)) -> (n,) signed distance along the skin in metres, negative inside (use Surf.metric for a field of P alone)
      h      edge length (m) the skin is refined to along the rim
      info   what the maker needs again to fill the hole (glazing.glaze: pane material, frame width, post, reveal depth ...)"""
    name: str
    g: Callable
    h: float = 0.018
    info: dict = field(default_factory=dict)
