"""lib/rotor.py (owner: A2): main rotor, mast, tail boom, tail rotor, gearbox, guard.  Invented numbers [inf].      build.py _demo --module=kits_rotor [--opt=articulated | --opt=bearingless | --opt=shroud] --sheet"""
from __future__ import annotations

from lib import rotor
from lib.assemble import new_part

W, Y = "blade_white", "blade_yellow"


def build(P, ctx):
    hub = (2.3, 0.0, 3.2)
    if "bearingless" in ctx.options:
        m = rotor.main_rotor("bearingless", 4, 5.4, 0.32, -10.0, tip="swept", droop=2.5, cone=3.0, hub=hub, rpm=385, root=0.45, azimuth=45.0, hub_kw=dict(material="metal", link=0.35, cap=(0.16, 0.07)))
    elif "articulated" in ctx.options:
        m = rotor.main_rotor("articulated", 3, 5.3, 0.30, -9.0, droop=3.0, cone=3.0, hub=hub, rpm=390, root=0.45, hinge=0.16)
    else:
        m = rotor.main_rotor("teeter", 2, 5.0, [(0.1, 0.25), (0.57, 0.25), (0.58, 0.27), (1.0, 0.27)], -6.0, droop=2.3, cone=3.0, hub=hub, rpm=400, root=0.32, bands=[(0, 0.6, Y), (0.6, 0.76, W), (0.76, 1.0, Y)],
                             under=[(0.94, 1.0, Y)], tab=(0.74, 0.12, 0.03), hub_kw=dict(link=0.42))
    boom, _ = rotor.boom([(4.0, 1.70), (6.5, 1.65), (8.5, 1.62)], [(4.0, 1.12), (6.5, 1.25), (8.5, 1.36)], [(4.0, 0.22), (6.5, 0.145), (8.5, 0.10)], 4.0, frames=(5.0, 6.0, 7.0), rivets=True)
    if "shroud" in ctx.options:
        t = rotor.tail_rotor(10, 0.50, 0.08, (8.9, 0.0, 1.75), ratio=9.0, root=0.16, shroud=dict(r=0.52, width=0.2), material="blade_grey")
        return m + [t, boom]
    t = rotor.tail_rotor(2, 0.73, 0.13, (8.2, -0.27, 2.0), axis=(0, 1, 0), ratio=6.0, root=0.14, azimuth=20.0, bands=[(0.3, 0.43, W), (0.56, 0.69, W), (0.82, 1.0, W)])
    guard = rotor.tail_guard([(6.93, -0.05, 1.75), (7.58, -0.30, 1.29), (8.97, -0.30, 1.39)], 0.015, bands=[(i / 12, (i + 1) / 12, ("blade_red", W)[i % 2]) for i in range(12)], bend=0.35, brackets=[((7.95, -0.30, 1.32), (7.95, -0.05, 1.42), 0.008)])
    return m + [t, boom, new_part("mast").take(rotor.mast((2.3, 0, 2.55), hub, 0.036, links=3, swashplate=0.30, boot=dict(r=0.11, h=0.10))),
                new_part("details_tail").take(guard, rotor.gearbox((8.25, -0.10, 2.0), (0.26, 0.095), fairing=(0.22, 0.075)))]
