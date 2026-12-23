"""What a jet type uses beyond the other kits: wheels that turn, a flap that runs aft before it turns, track fairings whose tails droop with it, ground spoilers, an engine with a lofted fan.
Invented numbers [inf]; no real type.      build.py _demo --module=kits_jet --sheet"""
from __future__ import annotations

from lib import gear, nacelle, verify, wing
from lib.assemble import both
from lib.kernel import naca230xx
from lib.params import type_module


def make_wing():
    pf = wing.Planform([(0.0, 0.0, 2.60, 3.0, 0.0), (2.6, 0.28, 2.20, 3.10, -0.6)], [(0, naca230xx(0.13))])
    W = wing.Wing(pf)
    canoe = dict(x0=0.38, x1=1.10, depth=0.19, half=0.085, split=0.70, droop=22.0)
    W.flap = W.fowler_flap(0.10, 2.50, x_lo=0.68, x_lip=0.82, max=35.0, settings=(0, 10, 20, 35), travel=(0.34, 0.0), aft_first=2.0, tracks=[dict(y=0.75, **canoe), dict(y=1.85, **canoe)])
    W.spoiler(0.25, 2.35, 0.665, 0.795, open=50.0, n=2)                                        # ends 60 mm ahead of the lip: nearer, its recess would stand in the stowed flap
    return W


def build(P, ctx):
    W = make_wing()
    leg = gear.turning(type_module("_demo", "kits_gear").jet())
    n = nacelle.engine((-4.0, 1.6, 3.2), (-1.0, 0.0, 0.0), [(0.07, 0.405), (0.35, 0.455), (0.9, 0.47), (1.6, 0.445), (2.25, 0.37), (2.55, 0.325)], lip=dict(r=0.355, throat=0.325, x=(0.07, 0.11)), duct=dict(x=0.62, r=0.345),
                       fan=dict(dia=0.69, n=20, hub=0.32), nozzle=dict(x=(2.45, 2.62), r=(0.16, 0.29), plug=(0.10, 0.30), kind="mixed"))
    out = both(W.build()) + leg + n.build("R")
    ctx.checks += verify.movers_clear(out, P)
    return out
