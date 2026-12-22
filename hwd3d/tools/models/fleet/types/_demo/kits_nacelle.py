"""lib/nacelle.py (owner: A2): both engines on their pylons at a piece of rear fuselage.  Invented numbers [inf].      build.py _demo --module=kits_nacelle [--opt=separate] --sheet"""
from __future__ import annotations

from lib import nacelle
from lib.assemble import new_part
from lib.body import Body


def build(P, ctx):
    b = Body(crown=[(5, 2.6), (8, 2.6), (10, 2.55), (12, 2.35), (14, 2.1)], keel=[(5, 0.6), (8, 0.6), (10, 0.75), (12, 1.15), (14, 1.6)], half=[(5, 0.85), (8, 0.85), (10, 0.75), (12, 0.5), (14, 0.2)],
             zmw=[(5, 1.56), (10, 1.6), (14, 1.82)], ends=("open", "open"))
    noz = dict(x=(2.95, 2.55), r=(0.17, 0.31), plug=(0.11, 0.30), kind="separate") if "separate" in ctx.options else dict(x=(2.45, 2.62), r=(0.16, 0.29), plug=(0.10, 0.30), kind="mixed")
    n = nacelle.Nacelle((9.04, 1.49, 2.09), (-1.0, 0.0, 0.02), [(0.07, 0.405), (0.35, 0.455), (0.9, 0.47), (1.6, 0.445), (2.25, 0.37), (2.55, 0.325)], lip=dict(r=0.355, throat=0.325, x=(0.07, 0.11)),
                        duct=dict(x=0.62, r=0.345), fan=dict(n=24, r=0.34, hub=0.105, spiral=True, turn="cw"), nozzle=noz, squash=[(0.07, 0.98, 1.0, 1.03, 2.05), (0.9, 0.93, 1.0, 1.06, 2.25), (2.55, 1, 1, 1, 2.0)],
                        scoop=[dict(at=(0.55, 200), size=(0.16, 0.09, 0.045)), dict(at=(1.7, 170), size=(0.08, 0.012, 0.09))])
    out = [new_part("fuselage").add(b.skin(step=0.08, x0=7.5)["skin"], "livery_side")]
    for s in "RL":
        out += n.build(s, seams=(0.45, 1.75, (0.45, 1.75, 100), (0.45, 1.75, 262))) + [nacelle.pylon(n, b, (2.1, 1.9), 0.26, 9.35, sweep=8.0, side=s, fairing=0.05)]
    return out
