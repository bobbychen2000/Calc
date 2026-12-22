"""
Imports of the vendored "loftkit" kernel (tools/models/kernel: byte-for-byte copies of this repository's newest pc12/cad and
pc12/model modules, see its README) plus small SF50-specific helpers: airfoils, squircle / polygon SDFs, materials.
"""
from __future__ import annotations
import sys
from pathlib import Path

sys.dont_write_bytecode = True
KERNEL = Path(__file__).resolve().parents[1] / "kernel"
if str(KERNEL) not in sys.path:
    sys.path.insert(0, str(KERNEL))

import numpy as np                                                                    # noqa: E402
from cad.mesh import (Mesh, grid_surface, grid_normals, trim, band, boundary_loops, solidify, revolve,  # noqa: E402,F401
                      disk, sweep_tube, sweep_profile, cylinder, superellipsoid, box, planar_cap, cap_ring,
                      rotation_about, rotation_matrix, frame_matrix, loft)
from cad import sdf2d                                                                # noqa: E402,F401
from cad.glb import GLBBuilder, to_gl                                                # noqa: E402,F401
from model.lifting import Section, skin, strip, curve_patch, closed_body, bezier, cos_pts   # noqa: E402,F401
from model.airfoil import Airfoil, naca4_thickness, naca00                           # noqa: E402,F401
from model.parts import Part                                                         # noqa: E402,F401


# ------------------------------------------------------------------------------------------------ airfoils
def naca230_camber(x, m=0.2025, k1=15.957):
    """NACA 230 mean line (Abbott & von Doenhoff, eq. 6.6): design CL 0.3, max camber at 15 % chord."""
    x = np.clip(np.asarray(x, float), 0, 1)
    return np.where(x < m, k1 / 6.0 * (x ** 3 - 3 * m * x ** 2 + m * m * (3 - m) * x), k1 * m ** 3 / 6.0 * (1 - x))


def naca230xx(t, name=None):
    return Airfoil(name or f"NACA 230{int(round(t * 100)):02d}",
                   lambda x: naca4_thickness(np.clip(x, 0, 1), t, closed_te=True), naca230_camber)


# ------------------------------------------------------------------------------------------------ 2-D SDFs
def squircle(px, py, cx, cy, a, b, p):
    """Approximate signed distance (metres) to a super-ellipse |dx/a|^p + |dy/b|^p = 1."""
    u = np.abs(np.asarray(px, float) - cx) / a
    v = np.abs(np.asarray(py, float) - cy) / b
    r = (u ** p + v ** p) ** (1.0 / p)
    return (r - 1.0) * min(a, b)


def rounded_polygon_pts(corners, radii, n=10):
    """Closed outline through `corners` with circular fillets of the given radii (CCW or CW)."""
    C = np.asarray(corners, float)
    m = len(C)
    out = []
    for i in range(m):
        p0, p1, p2 = C[i - 1], C[i], C[(i + 1) % m]
        r = radii[i] if np.ndim(radii) else radii
        a = (p0 - p1) / np.linalg.norm(p0 - p1)
        b = (p2 - p1) / np.linalg.norm(p2 - p1)
        ang = np.arccos(np.clip(np.dot(a, b), -1, 1))
        d = r / np.tan(ang / 2)
        t0 = p1 + a * d
        t1 = p1 + b * d
        bis = (a + b) / np.linalg.norm(a + b)
        c = p1 + bis * (r / np.sin(ang / 2))
        a0 = np.arctan2(*(t0 - c)[::-1])
        a1 = np.arctan2(*(t1 - c)[::-1])
        da = (a1 - a0 + np.pi) % (2 * np.pi) - np.pi
        for k in range(n + 1):
            th = a0 + da * k / n
            out.append(c + r * np.array([np.cos(th), np.sin(th)]))
    return np.array(out)


def poly_sdf(px, py, pts):
    return sdf2d.polygon(px, py, pts)


def smax(a, b, k=0.02):
    h = np.maximum(k - np.abs(a - b), 0.0) / k
    return np.maximum(a, b) + h * h * k * 0.25


def smin(a, b, k=0.02):
    h = np.maximum(k - np.abs(a - b), 0.0) / k
    return np.minimum(a, b) - h * h * k * 0.25


# ------------------------------------------------------------------------------------------------ materials
# name -> (rgba linear, metallic, roughness[, ext]); ext = clearcoat / clearcoat_rough / specular (KHR_materials_*).
# Every entry whose name also exists in the newest pc12/model/assemble.py MATERIALS (branch claude/pc12-modeling-migration-jcghrf
# @ ce305b33) carries that file's values unchanged; the entries marked "sf50" are this model's own.  Names matter to the loader:
# paint_* / trim_* = paint shading, *glass* + alpha = glazing, tire* = tyres (ground contact), light_* / lens = lamps.
CC = dict(clearcoat=1.0, clearcoat_rough=0.03)
PAINT = dict(CC, specular=0.2)


def _lin(c):
    """sRGB design value -> linear (glTF baseColorFactor is linear)."""
    c = np.asarray(c, float)
    return tuple(float(v) for v in np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4).round(4))


def _hex(h):
    return _lin([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])


MATERIALS = {
    # ---- pc12 names and values
    "paint_white":   ((0.90, 0.905, 0.91), 0.0, 0.30, PAINT),
    "paint_silver":  ((0.42, 0.42, 0.43), 0.55, 0.36, PAINT),
    "paint_black":   ((0.012, 0.013, 0.015), 0.0, 0.30, dict(CC, specular=0.0)),
    "trim_black":    ((0.010, 0.010, 0.012), 0.0, 0.50, dict(specular=0.16)),
    "gloss_black":   ((0.008, 0.008, 0.010), 0.0, 0.10, dict(clearcoat=1.0, clearcoat_rough=0.06)),
    "seal":          ((0.010, 0.010, 0.012), 0.0, 0.50, dict(specular=0.16)),
    "seal_cabin":    ((0.05, 0.055, 0.06), 0.0, 0.12),
    "seam":          ((0.018, 0.018, 0.020), 0.0, 0.60, dict(specular=0.6)),
    # pc12 names, sf50 opacities: the Vision Jet's panes are tinted (photographs); pc12 has 0.30 / 0.45
    "glass_windshield": ((0.02, 0.02, 0.02, 0.50), 0.0, 0.02),
    "glass_cabin":   ((0.03, 0.035, 0.04, 0.62), 0.0, 0.02),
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
    "inlet_lip":     ((0.624, 0.6038, 0.5647), 1.0, 0.06),
    "inlet_dark":    ((0.018, 0.018, 0.022), 0.0, 0.85, dict(specular=0.6)),
    "vent_dark":     ((0.060, 0.062, 0.068), 0.0, 0.60, dict(specular=0.6)),
    "black":         ((0.028, 0.028, 0.032), 0.0, 0.50),
    "tire":          ((0.030, 0.030, 0.031), 0.0, 0.66, dict(specular=1.1)),
    "tire_tread":    ((0.028, 0.028, 0.029), 0.0, 0.58),
    "tire_groove":   ((0.014, 0.014, 0.015), 0.0, 0.85, dict(specular=0.8)),
    "gear_leg":      ((0.72, 0.73, 0.74), 0.0, 0.32, dict(clearcoat=0.6, clearcoat_rough=0.03, specular=0.2)),
    "chrome":        ((0.90, 0.91, 0.92), 1.0, 0.035),
    "gear_bay":      ((0.30, 0.31, 0.32), 0.0, 0.55, dict(specular=0.8)),
    "composite":     ((0.20, 0.21, 0.22), 0.1, 0.55),
    # lens: pc12's clear polycarbonate has a 0.85 base; this renderer multiplies it with the sky, which turned the SF50's large
    # leading-edge lens into a grey plate, so its clear cover is dark and thin (sf50 values)
    "lens":          ((0.050, 0.055, 0.060, 0.10), 0.0, 0.02),
    "light_red":     ((0.9, 0.05, 0.05), 0.0, 0.2),
    "light_green":   ((0.05, 0.8, 0.2), 0.0, 0.2),
    "light_white":   ((0.95, 0.95, 0.95), 0.0, 0.1),
    "leather":       ((0.45, 0.445, 0.435), 0.0, 0.55, dict(specular=0.8)),
    "leather_crew_shell": ((0.042, 0.044, 0.048), 0.0, 0.50, dict(specular=0.8)),
    "leather_glareshield": ((0.045, 0.045, 0.047), 0.0, 0.48, dict(specular=0.5)),
    "panel_dark":    ((0.040, 0.041, 0.044), 0.25, 0.48, dict(specular=0.5)),
    "screen":        ((0.004, 0.005, 0.007), 0.0, 0.05),
    "carpet":        ((0.016, 0.021, 0.046), 0.0, 0.95),
    "lining":        ((0.86, 0.84, 0.80), 0.0, 0.70),
    "lining_flightdeck": ((0.10, 0.098, 0.095), 0.0, 0.75),
    # ---- sf50: paint_white is also the livery's "upper" slot, so fittings that stay white in every palette have their own name
    "antenna_white": ((0.90, 0.905, 0.91), 0.0, 0.30, PAINT),
    # fan blades (bare titanium, a little brighter than "titanium"), light-grey erosion / diverter strips
    "fan":           ((0.42, 0.43, 0.45), 0.90, 0.30),
    "strip_grey":    ((0.55, 0.55, 0.54), 0.0, 0.45),
    "exhaust_tray":  ((0.50, 0.49, 0.47), 0.90, 0.30),
}
