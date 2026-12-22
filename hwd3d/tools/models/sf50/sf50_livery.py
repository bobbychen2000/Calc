"""
SF50 liveries: ORIGINAL designs of this project (OD5: no logo, no lettering, no registration) in the spirit of current
light-jet factory paint -- two-tone bodies whose dividing line sweeps up from the nose into the tail, a metallic ribbon that
widens aft, fine pin-stripes, contrast tips.  Nothing here is traced from a real scheme.

A LAYOUT is geometry: one main curve z = D(x) in side view and offsets from it (perpendicular distance, metres), plus which
slot the wings, tips, nacelle and tail wear.  A PALETTE maps the slots to paint materials.  The builder trims the slots into
the skins (sf50_surf.regions), so any palette of the same layout is a pure material change: sf50_meta.json `liveries` lists
the palettes with their linear PBR values (a runtime may override the GLB factors by material name; nothing is re-meshed).

Slots: upper (body above the curve), lower (below it, wings, tail), ribbon, pin (pin-stripes), tip (wing-tip and tail-tip caps).
"""
from __future__ import annotations
import numpy as np

import sf50_geom as G
from sf50_kernel import MATERIALS, PAINT, _hex

# ---- paints of the slots (linear base, metallic, roughness, clear coat).  Metallic paints carry a moderate metallic factor and
# a rough base under a sharp clear coat, as the pc12 livery does.
PAINTS = {
    "pearl_white":  (MATERIALS["paint_white"][0], 0.0, 0.30),
    "midnight":     ((0.0065, 0.0150, 0.0520), 0.35, 0.44),      # near-black navy
    "deep_blue":    ((0.0066, 0.0340, 0.2050), 0.30, 0.50),      # = pc12 paint_blue
    "sky_metal":    ((0.0550, 0.1850, 0.4300), 0.45, 0.38),
    "graphite":     ((0.0200, 0.0220, 0.0270), 0.40, 0.44),
    "silver":       ((0.42, 0.42, 0.43), 0.55, 0.36),            # = pc12 paint_silver
    "ice_silver":   ((0.66, 0.69, 0.72), 0.25, 0.32),
    "copper":       ((0.470, 0.165, 0.058), 0.60, 0.34),
    "candy_red":    ((0.330, 0.0060, 0.0130), 0.35, 0.40),
    "teal":         ((0.0060, 0.0750, 0.0920), 0.35, 0.42),
    "champagne":    ((0.52, 0.42, 0.27), 0.45, 0.36),
}

# side-view curves (FS, WL)
LAYOUTS = {
    # two-tone body: the line leaves the nose low, sweeps up under the windows, over the pylon and across the nacelle tail
    "crest": dict(
        D=[(0.85, 1.045), (1.30, 1.062), (2.00, 1.128), (3.00, 1.245), (4.00, 1.362), (5.00, 1.470), (5.80, 1.572),
           (6.50, 1.700), (7.00, 1.838), (7.35, 1.985), (7.62, 2.160), (7.86, 2.420), (8.10, 2.80)],
        ribbon=[(0.85, 0.010), (1.60, 0.016), (2.60, 0.030), (4.00, 0.056), (5.20, 0.088), (6.30, 0.130), (7.20, 0.180), (8.2, 0.200)],
        pins=[(0.024, 0.0085)],            # gap below the ribbon, width
        wing="lower", tip="ribbon", tail="lower", belly=None),
    # light cabin and wings between a coloured nose and a coloured tail: one arc cuts the nose behind the windshield base, dips
    # below the belly and rises again behind the wing over the tail cone
    "arc": dict(
        D=[(0.85, 5.991), (1.20, 4.782), (1.60, 3.612), (2.00, 2.653), (2.20, 2.246), (2.40, 1.885), (2.60, 1.568), (2.80, 1.292),
           (3.00, 1.055), (3.40, 0.691), (4.00, 0.385), (4.60, 0.314), (5.20, 0.420), (5.70, 0.600), (6.20, 0.850), (6.60, 1.110),
           (6.95, 1.390), (7.25, 1.680), (7.50, 1.960), (7.70, 2.220), (7.88, 2.500), (8.10, 2.90)],
        ribbon=[(0.85, 0.090), (3.40, 0.060), (5.20, 0.060), (6.20, 0.090), (7.00, 0.120), (7.60, 0.150), (8.2, 0.170)],
        pins=[(-0.050, 0.026), (-0.098, 0.010)],   # negative: above the curve
        wing="upper", tip="lower", tail="lower", belly=None),
}

PALETTES = {
    "crest": {
        "azure":    dict(upper="pearl_white", lower="midnight", ribbon="sky_metal", pin="ice_silver", tip="sky_metal"),
        "ember":    dict(upper="candy_red", lower="graphite", ribbon="ice_silver", pin="ice_silver", tip="candy_red"),
        "copper":   dict(upper="pearl_white", lower="graphite", ribbon="copper", pin="ice_silver", tip="copper"),
        "lagoon":   dict(upper="ice_silver", lower="teal", ribbon="pearl_white", pin="champagne", tip="pearl_white"),
        "cobalt":   dict(upper="deep_blue", lower="graphite", ribbon="ice_silver", pin="sky_metal", tip="deep_blue"),
    },
    "arc": {
        "azure":    dict(upper="pearl_white", lower="midnight", ribbon="sky_metal", pin="midnight", tip="midnight"),
        "ember":    dict(upper="pearl_white", lower="graphite", ribbon="candy_red", pin="candy_red", tip="candy_red"),
        "lagoon":   dict(upper="pearl_white", lower="teal", ribbon="champagne", pin="teal", tip="teal"),
    },
}
DEFAULT = ("crest", "copper")
SLOTS = ("upper", "lower", "ribbon", "pin", "tip")
SLOT_MATERIAL = dict(upper="paint_white", lower="paint_lower", ribbon="paint_ribbon", pin="paint_pin", tip="paint_tip")   # GLB material names


class Livery:
    def __init__(self, layout=DEFAULT[0], palette=DEFAULT[1]):
        self.layout, self.palette = layout, palette
        L = LAYOUTS[layout]
        self.L = L
        self._D = G.pchip(L["D"])
        self._dD = self._D.derivative()
        self._w = G.pchip(L["ribbon"])
        self.x0 = L["D"][0][0]
        for s in SLOTS:
            c, met, rough = PAINTS[PALETTES[layout][palette][s]]
            MATERIALS[SLOT_MATERIAL[s]] = (c, met, rough, PAINT)

    # ---- fields of a point (n, 3): negative inside
    def dist(self, P):
        """Signed perpendicular distance (m) above the main curve, in side view."""
        x, z = P[:, 0], P[:, 2]
        x = np.clip(x, 0.85, 8.10)
        d = self._dD(x)
        return (z - self._D(x)) / np.sqrt(1 + d * d)

    def width(self, P):
        return self._w(np.clip(P[:, 0], self.x0, 8.2))

    def rules(self, surf):
        """Body paint on a skin (surf is kept in the signature for schemes that need surface distances).  All offsets are the
        perpendicular distance in SIDE VIEW, the same on every surface, so the ribbon and the pins run on without a step where the
        cowl shoulders, the root fairings and the doors meet the fuselage.
        -> rules [(material, g(P, uv))] in order of precedence, base material, lines to imprint, refinement fields [(g, h)]"""
        S = SLOT_MATERIAL
        d = lambda P, uv: self.dist(P)
        w = self.width
        rules, lines = [], [lambda P, uv: d(P, uv) + 0.5 * w(P)]
        for gap, q in self.L["pins"]:
            c = (lambda P, uv, g=gap, q=q: d(P, uv) + w(P) + g + 0.5 * q) if gap >= 0 else (lambda P, uv, g=gap: d(P, uv) + g)
            rules.append((S["pin"], lambda P, uv, c=c, q=q: np.abs(c(P, uv)) - 0.5 * q))
            lines.append(c)
        rules.append((S["ribbon"], lambda P, uv: np.maximum(d(P, uv), -d(P, uv) - w(P))))
        rules.append((S["lower"], d))
        ref = [(d, 0.035), (lambda P, uv: d(P, uv) + w(P), 0.035)] + [(c, 0.035) for c in lines[1:]]
        return rules, S["upper"], lines, ref

    # ---- V-tail (right side frame): s = metres along the span, xf = chord fraction.  The light tip is swept: its edge climbs aft
    def tail_line(self, s, xf):
        return s - (1.42 + 0.86 * np.clip(xf, 0, 1) ** 1.35)

    TAIL_BAND, TAIL_PIN = 0.150, (0.022, 0.0085)

    def tail_rules(self, sx):
        """sx(P, uv) -> (s, xf).  [(material, g(P, uv))], base material; and the centre lines to imprint."""
        S = SLOT_MATERIAL
        d = lambda P, uv: self.tail_line(*sx(P, uv)) * 0.80              # ~ perpendicular distance
        gap, pw = self.TAIL_PIN
        c = -gap - 0.5 * pw
        rules = [(S["pin"], lambda P, uv: np.abs(d(P, uv) - c) - 0.5 * pw),
                 (S["ribbon"], lambda P, uv: np.maximum(-d(P, uv), d(P, uv) - self.TAIL_BAND)),
                 (S["upper"], lambda P, uv: self.TAIL_BAND - d(P, uv))]
        return rules, self.tail_material(), [lambda P, uv: d(P, uv) - c], [(lambda P, uv: d(P, uv), 0.03), (lambda P, uv: d(P, uv) - self.TAIL_BAND, 0.03)]

    def wing_material(self):
        return SLOT_MATERIAL[self.L["wing"]]

    def tail_material(self):
        return SLOT_MATERIAL[self.L["tail"]]

    def tip_material(self):
        return SLOT_MATERIAL["tip"]

    def table(self):
        """Every palette of every layout with its linear PBR values (sf50_meta.json `liveries`)."""
        out = {}
        for ly, pals in PALETTES.items():
            out[ly] = {}
            for name, m in pals.items():
                out[ly][name] = {SLOT_MATERIAL[s]: dict(paint=m[s], base=[round(float(v), 4) for v in PAINTS[m[s]][0]],
                                                        metallic=PAINTS[m[s]][1], roughness=PAINTS[m[s]][2]) for s in SLOTS}
        return out


LIVERY = Livery()


def select(layout, palette):
    global LIVERY
    LIVERY = Livery(layout, palette)
    return LIVERY


del _hex
