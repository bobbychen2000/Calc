"""lib/gear.py (owner: A2).  Invented numbers [inf]; no real type.      build.py _demo --module=kits_gear [--opt=low | --opt=jet] --sheet
  (none)   spring_leg, wheel_set (tyre, wheel, brake), pant, oleo_nose          high-wing single
  low      oleo_main, wheel_set, castor_nose                                    low-wing single
  jet      main_leg, retract_leg, leg_door, gear_door, brace, well              retractable, single main and twin nose wheels"""
from __future__ import annotations
import numpy as np

from lib import gear
from lib.assemble import both, new_part
from lib.kernel import Outline
from lib.surf import Surf


def single():
    ax = (3.0, 1.20, 0.198)
    fairing, _ = gear.pant(ax, 0.90, 0.32, 0.42, cut_z=0.125, nose_x=0.44, tail="blunt", top=0.575, split_z=0.235, tyre_size=(0.445, 0.16), max_x=0.42, tail_w=0.5)
    leg = gear.spring_leg((2.95, 0.50, 0.62), ax, [(0.0, 0.032, 0.032, 2.0), (1.0, 0.020, 0.020, 2.0)], bow=0.02, fairing=dict(length=0.62, chord=0.11, t=0.045), step=dict(at=0.66, size=(0.13, 0.07)))
    main = new_part("gear_main_R").take(leg, gear.wheel_set(ax, 0.445, 0.16, 0.1524, n=56))
    nose = gear.oleo_nose((1.42, 0.0, 0.95), (1.27, 0.0, None), fork="two", tyre_d=0.36, tyre_w=0.126, rim_d=0.127, lamp=dict(p=(1.29, 0.0, 0.66), r=0.035),
                          bar=[((1.37, s * 0.05, 0.62), (1.74, s * 0.14, 0.70)) for s in (-1, 1)])
    return both([main, new_part("pant_main_R").take(fairing)]) + nose


def low():
    ax = (3.0, 1.35, 0.195)
    main = new_part("gear_main_R").take(gear.oleo_main((3.0, 1.25, 0.80), ax, 0.036, 0.027, 0.11, fairing=dict(length=0.2, chord=0.14, t=0.085)), gear.wheel_set(ax, 0.445, 0.16, 0.1524))
    return both([main]) + gear.castor_nose((1.60, 0.0, 0.80), (1.05, 0.0, 0.44), (1.18, 0.0, None), [(0.0, 0.034, 0.034, 2.0), (1.0, 0.025, 0.025, 2.0)], 0.36, 0.126, 0.127, bow=0.02)


def jet():
    # a flat piece of lower skin (0.95 m above the ground) stands in for the wing: a door on the leg, a well above it
    skin = Surf(lambda uv: np.stack([uv[:, 0], uv[:, 1], 0.95 + 0.02 * uv[:, 1]], 1), sign=-1.0, ulim=(2.4, 4.2), vlim=(0.0, 2.4))
    T, ax = np.array([3.30, 1.70, 1.05]), np.array([3.45, 1.80, 0.28])
    door = gear.leg_door(skin, Outline.rrect(3.24, 1.38, 0.10, 0.24, 0.05), T, (1, 0, 0), -90.0)
    leg = gear.main_leg("trailing", T, ax, 0.62, 0.203, 0.305, knee=(3.22, 1.66, 0.48), r=0.036).take(door)
    br = gear.brace("main_R", "gear_main_R", T + [0.0, -0.55, 0.02], T + [0.0, -0.03, -0.30], 0.34, 0.36, (1, 0, 0), (0, 0, 1))
    wheel = Outline.rrect(3.45, 0.93, 0.36, 0.34, 0.33)
    inner = gear.gear_door("main_R", skin, wheel, ((3.05, 0.60, 0.962), (3.85, 0.60, 0.962)), open=-85.0, seq="transit", rest=0.6)
    main = gear.retract_leg("gear_main_R", T, (1, 0, 0), -90.0, leg, doors=[inner], braces=[br])
    main[0].info["note"] = "the wheel well belongs to the wing: gear.well() is added to details_well here"
    N = np.array([0.6, 0.0, 1.15])
    nose = gear.retract_leg("gear_nose", N, (0, 1, 0), 95.0, gear.oleo_nose(N, (0.60, 0.0, 0.26), "twin", r_cyl=0.050, r_piston=0.036, stroke_shown=0.12, tyre_d=0.54, tyre_w=0.184, rim_d=0.254, twin=0.33,
                                                                             lamp=[dict(p=(0.48, y, 0.80), r=0.045) for y in (-0.09, 0.09)]))
    return both(main) + nose + [new_part("details_well").take(gear.well(skin, wheel, 0.25))]


def build(P, ctx):
    return jet() if "jet" in ctx.options else low() if "low" in ctx.options else single()
