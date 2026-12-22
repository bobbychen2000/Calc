"""lib/details.py (owner: A2): fittings in rows on a plate, 0.3 m apart, and the surface lines on a body.  Invented numbers [inf].      build.py _demo --module=kits_details --sheet"""
from __future__ import annotations
import numpy as np

from lib import details as D
from lib.assemble import new_part
from lib.body import Body
from lib.kernel import Outline, box

SRC = "[inf] smoke test"
UP = (0.0, 0.0, 1.0)


def build(P, ctx):
    at = lambda k: np.array([0.3 * (k % 7), 0.3 * (k // 7), 0.07])
    row = [D.antenna_blade(at(0), UP), D.antenna_whip(at(1), UP, L=0.25), D.antenna_vee(at(2) + [0, 0, 0.05], L=0.2), D.puck(at(3), UP), D.pitot(at(4), UP, "L"), D.pitot(at(5), UP, "blade"), D.pitot(at(6), UP, "probe"),
           D.pitot(at(7), UP, "nose"), D.aoa_vane(at(8), UP), D.wick(at(9)), D.tie_ring(at(10), UP), D.fuel_cap(at(11), UP), D.handle(at(12), UP), D.handle(at(13), UP, kind="lever"),
           D.handle(at(14), UP, kind="ring"), D.hinge(at(15), UP), D.louvre(at(16), UP, hood="slot_upper"), D.louvre(at(17), UP, n_slots=0, size=(0.13, 0.05)), D.stall_tab(at(18), UP),
           D.vortex_generators([at(19) + [0, 0.04 * i, 0] for i in range(4)], UP), D.screws([at(20) + [0.03 * i, 0, 0] for i in range(4)], UP), D.step(at(21) + [0, 0, 0.25], (0, 1, 0)),
           D.step(at(22) + [0, 0, 0.25], (0, 1, 0), kind="pad"), D.step(at(23), UP, kind="peg")]
    lamps = [D.beacon(at(24), UP, "beaconTop", src=SRC), D.strobe(at(25), UP, "strobeTail", src=SRC), D.nav_lamp(at(26), UP, "navR", teardrop=0.12, src=SRC), D.nav_lamp(at(27), UP, "navL", src=SRC),
             D.landing_lamp(at(28) + [0, 0, 0.10], (-1, 0, 0), "landR", housing="pod", src=SRC), D.landing_lamp(at(29) + [0, 0, 0.12], (-1, 0, 0), "taxi", housing="bracket", src=SRC)]
    fit, lam = new_part("details_fittings", detail=True).take(*row), new_part("details_lamps").take(*lamps)
    fit.add(box([0.9, 0.6, 0.045], (2.1, 1.5, 0.05)), "slot_upper")
    # panel lines and rivet rows on a body: a ring seam, a door outline, stringer and frame rows
    b, t = Body(**P.body), np.linspace(0, 1, 97)
    f = new_part("fuselage").add(b.skin()["skin"], "livery_side")
    f.take(D.seam(b, np.stack([np.full(97, 4.1), t], 1)), D.outline_seam(b, Outline.rrect(2.75, 1.15, 0.40, 0.42, 0.06), "side", 1), D.outline_seam(b, Outline.rrect(4.75, 1.28, 0.22, 0.16, 0.03), "side", -1))
    for s in (0.18, 0.32):
        f.take(D.rivets(b, np.stack([np.linspace(4.2, 6.8, 60), np.full(60, s)], 1), axis="x"))
    f.take(D.rivets(b, np.stack([np.full(97, 5.2), t], 1), axis="z"))
    P1, N1 = b.on_side(3.05, 1.42, 1)
    f.take(D.handle(P1, N1, kind="flush"))
    M = np.eye(4)
    M[1, 3] = 3.0
    from lib.kernel import Bag
    g = new_part("fuselage").take(Bag(f.meshes).moved(M))
    return [fit, lam, g]
