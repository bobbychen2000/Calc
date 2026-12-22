"""lib/prop.py, cowling and exhaust_stub (owner: A2).  Invented numbers [inf]; no real type.      build.py _demo --module=kits_cowling --sheet"""
from __future__ import annotations

from lib import prop
from lib.body import Body
from lib.kernel import Outline


def build(P, ctx):
    b = Body(crown=[(0.40, 1.24), (0.60, 1.30), (1.05, 1.36), (1.90, 1.42)], keel=[(0.40, 0.64), (0.60, 0.53), (1.05, 0.46), (1.90, 0.43)], half=[(0.40, 0.42), (0.60, 0.47), (1.05, 0.53), (1.90, 0.55)],
             zmw=[(0.40, 1.02), (1.90, 0.97)], n_top=2.5, n_bot=[(0.40, 2.3), (1.90, 2.8)], ends=("open", "open"))
    inlet = lambda s: Outline.poly([(s * 0.165, 0.97), (s * 0.345, 0.98), (s * 0.355, 1.11), (s * 0.295, 1.155), (s * 0.175, 1.155)], (0.03, 0.045, 0.05, 0.04, 0.03))
    return prop.cowling(b, inlets=[inlet(-1), inlet(1)], chin=dict(outline=Outline.rrect(0.0, 0.65, 0.107, 0.053, 0.015)), exhaust=[dict(p=(0.78, 0.25, 0.56), d=(0.25, 0.0, -1.0), r=0.028, L=0.16, cut=20.0)],
                        louvres=[dict(x=1.22, z=0.70, side=1, n=6, size=(0.09, 0.007), pitch=0.02)], flaps=[(1.10, 1.33, -0.16, 0.16, 12.0)], lamps=[dict(y=0.0, z=0.80, r=0.05, kind="taxi")], bowl=0.11,
                        spinner_r=0.150, spinner_x=0.385, spinner_z=1.064, split_z=1.00, x_back=1.38)
