"""lib/prop.py, propeller: spinner, blade, propeller (owner: A2).  Invented numbers [inf]; no real type.      build.py _demo --module=kits_prop [--opt=constant] --sheet"""
from __future__ import annotations

from lib import prop

BANDS = [(0.955, 1.0, "prop_tip"), (0.935, 0.955, "blade_red"), (0.915, 0.935, "prop_tip")]


def build(P, ctx):
    hub = (0.0, 0.0, 1.15)
    if "constant" in ctx.options:                                    # three painted blades, constant speed, swept tips
        s = prop.spinner(0.175, 0.40, n=3, blade_r=0.050, back=0.07, nose=0.35)
        b = prop.blade(0.99, [(0.12, 0.085, 1.0), (0.20, 0.12, 0.5), (0.32, 0.17, 0.2), (0.50, 0.195, 0.12), (0.75, 0.17, 0.09), (0.92, 0.13, 0.07), (1.0, 0.11, 0.06)],
                       [(0.12, 45), (0.3, 38), (0.5, 28), (0.75, 18.5), (1.0, 12.5)], section="naca16", tip="swept", r0=0.10, bands=[(0.97, 0.985, "blade_white")])
        return prop.propeller(3, hub, spinner=s, blade=b, pitch="constant", feather=15.0, reverse=0.0, rpm=2400)
    s = prop.spinner(0.145, 0.36, n=2, blade_r=0.052, back=0.055, nose=0.25, material="chrome")      # two metal blades, fixed pitch
    b = prop.blade(0.95, [(0.12, 0.115, 0.55), (0.25, 0.135, 0.30), (0.45, 0.155, 0.125), (0.70, 0.150, 0.082), (0.90, 0.125, 0.065), (1.0, 0.105, 0.058)],
                   [(0.12, 40), (0.25, 37), (0.5, 26.5), (0.75, 18), (1.0, 13.5)], tip="round", bands=BANDS)
    return prop.propeller(2, hub, spinner=s, blade=b, pitch="fixed", rpm=2400, azimuth=25.0)
