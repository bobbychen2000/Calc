"""Livery layouts of the C172 (172S): package L's draft for types/c172/layouts.py, pure data in the form of lib/livery.py.
Own designs of this project [inf: design values, drawn and judged on stand-in outlines]; no factory scheme, operator livery, lettering or number.
Points are inches in LEVEL axes, FS 0 = lower front face of the firewall, positive aft; WL 0 = main-tyre contact with the airframe level;
X0, Z0 (m) shift them to the builder's own datum.  Meant for: fuselage, fin, wheel fairings and the fairings of the main legs in livery_side, wings, tailplane and struts in livery_plan, spinner in slot_accent.
Check again on the real model: gap between the top line and the window sill, the fin's leading edge, and the pants line of "cheatline" (it follows the parked ground, seen in level axes)."""
from lib.livery import Curve, Layer, Layout, Zone

IN, X0, Z0 = 0.0254, 1.3132, 0.0


def side(*p, smooth=True):
    """Side view: (station, height) from nose to tail, so d > 0 is above the line."""
    return Curve.line([(a * IN + X0, b * IN + Z0) for a, b in p], smooth)


def plan(*p):
    """Plan view: (station, butt line) from front to rear, straight pieces, so d > 0 is outboard; the piece behind the wing belongs to the tailplane."""
    return Curve.line([(a * IN + X0, b * IN) for a, b in p], False)


TIPS = plan((0, 193), (100, 187), (150, 110), (196, 60.5), (250, 57))
RAKE = plan((14, 170), (96, 200), (150, 110), (196, 52), (250, 63))
CAPS = plan((0, 199), (100, 199), (150, 120), (190, 62), (250, 62))

# Where two colours meet, the later layer laps over the earlier one: two bands that only touch let the base colour through in the pixels on the edge, a pale hairline.
LAYOUTS = {
    "cheatline": Layout(
        note="three level lines of falling width under the windows, cut at a slant behind the nose bowl, turning up the fin parallel to its leading edge; two-tone wheel fairings",
        side=Zone([side((-60, 41.6), (-37, 43.6), (-15, 45.0), (15, 46.4), (50, 47.1), (100, 47.6), (145, 48.4), (176, 49.8), (194, 54.0), (207, 62.6), (220, 76.5), (233, 92), (250, 112.5)),
                   side((-60, 2.0), (90, 14.4), smooth=False),
                   side((-26, 0), (-14, 70), smooth=False)],
                  [Layer("tip", 0, lo=-.112, hi=0, j=2, hi2=0), Layer("ribbon", 0, lo=-.195, hi=-.140, j=2, hi2=0), Layer("pin", 0, lo=-.237, hi=-.223, j=2, hi2=0), Layer("tip", 1, hi=0)]),
        plan=Zone([TIPS], [Layer("tip", 0, lo=0), Layer("ribbon", 0, lo=-.085, hi=-.030)])),
    "sweep": Layout(
        note="colour below a line that leaves the cowl low, runs level along the sill and climbs into the fin; the ribbon on it widens aft",
        side=Zone([side((-60, 28), (-36, 30), (0, 33), (45, 36.2), (95, 39.8), (140, 44.0), (175, 48.6), (196, 54), (211, 63), (224, 76.5), (238, 94), (252, 112), (258, 120)),
                   side((-60, 28.8), (-36, 31.6), (0, 35.8), (45, 39.8), (95, 44.0), (140, 48.8), (172, 54.0), (191, 60.4), (205, 70), (217, 83), (230, 99), (243, 115), (249, 122.5))],
                  [Layer("ribbon", 1, hi=0), Layer("lower", 0, hi=0), Layer("pin", 0, lo=-.040, hi=-.027)]),
        plan=Zone([RAKE], [Layer("ribbon", 0, lo=-.07), Layer("tip", 0, lo=0), Layer("pin", 0, lo=-.105, hi=-.093)])),
    "split": Layout(
        note="straight two-tone from the spinner to the stabiliser root with one ribbon and one pin; fin cap",
        side=Zone([side((-60, 37.4), (260, 55.8), smooth=False), side((120, 150), (206, 87), (270, 97), smooth=False)],
                  [Layer("ribbon", 0, hi=.065), Layer("lower", 0, hi=0), Layer("pin", 0, lo=-.040, hi=-.027), Layer("tip", 1, lo=0), Layer("ribbon", 1, lo=-.075, hi=-.025)]),
        plan=Zone([CAPS], [Layer("tip", 0, lo=0)])),
}
