"""lib/interior.py (owner: A2): what shows through the glass of a four-seater, and a helicopter's controls beside it.  Invented numbers [inf].      build.py _demo --module=kits_interior --sheet"""
from __future__ import annotations
import numpy as np

from lib import interior
from lib.assemble import new_part
from lib.body import Body
from lib.kernel import Opening, Outline
from lib.surf import cut


def build(P, ctx):
    b, z = Body(**P.body), 0.78
    ck = new_part("cockpit_interior").take(
        interior.panel(b, 2.02, 1.10, 1.50, displays=[(-0.24, 1.33, 0.28, 0.19), (0.13, 1.33, 0.28, 0.19)], lean=6.0, gauges=[(-0.03, 1.24 + 0.09 * k, 0.035) for k in range(3)]),
        interior.glareshield(b, 1.62, 1.98, 1.52), interior.yoke((2.22, -0.24, 1.24)), interior.yoke((2.22, 0.24, 1.24)), interior.seat((2.32, -0.26, z)), interior.seat((2.32, 0.26, z)),
        interior.headset_hook((2.35, 0.0, 1.60)))
    st = new_part("cabin_seats", qty=2).take(interior.bench((3.20, 0.0, z), 0.98, places=2))
    pane = lambda c, s: b.metric(lambda Q, o=Outline.poly(c, 0.05): np.where(Q[:, 1] * s > 0.1, o.sdf(Q[:, 0], Q[:, 2]), 1.0))
    win = [Opening(f"w{k}{s}", pane(c, s)) for k, c in enumerate(([(2.32, 1.50), (2.40, 1.84), (3.00, 1.86), (3.06, 1.48)], [(3.18, 1.48), (3.18, 1.84), (3.62, 1.78), (3.78, 1.52)])) for s in (-1, 1)]
    li = new_part("cabin_lining").take(interior.cabin_lining(b, 2.1, 4.0, z - 0.01, openings=win, bulkheads=(4.0,)))
    ck.take(interior.cyclic((1.2, 1.6, 0.05)), interior.collective((1.4, 2.2, 0.20)), interior.stick((1.2, 2.6, 0.05)), interior.bulkhead(b, 4.4, door=Outline.rrect(0.0, 1.3, 0.15, 0.30, 0.05)))
    skin = cut(b.surf, b.skin(step=0.06, around=96)["skin"], lambda Q, uv: Q[:, 2] - 1.22)[0]         # the lower half of the hull, to see where everything stands
    return [new_part("fuselage").add(skin, "livery_side"), ck, st, li]
