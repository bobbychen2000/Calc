"""lib/skids.py (owner: A2).  Invented numbers [inf].      build.py _demo --module=kits_skids [--opt=leg] --sheet"""
from __future__ import annotations

from lib import skids


def build(P, ctx):
    if "leg" in ctx.options:                                         # straight legs in fairings
        return [skids.skid_set(2.11, 2.04, ((1.62, 1.66), (3.01, 3.05)), 0.035, 1.02, toe=(0.35, 0.17), heel=(0.30, 0.0), struts="leg", fairing=(0.17, 0.055), z_attach=(0.51, 0.60), y_attach=0.53, lugs=(2.8,))]
    s = skids.skid_set(1.88, 2.19, (1.83, 3.20), 0.035, 1.29, toe=(0.21, 0.10), bow=0.12, z_attach=(0.42, 0.42), y_attach=0.45, cross_r=0.032, material="slot_upper", dampers=True,
                       steps=[dict(x=2.4, z=0.30, side=1, size=(0.7, 0.09))])
    return [s.take(skids.ground_wheels(1.88, 2.6))]
