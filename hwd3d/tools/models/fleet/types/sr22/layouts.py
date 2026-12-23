"""Livery layouts of the SR22 (G5 on): package L's draft for types/sr22/layouts.py, pure data in the form of lib/livery.py.
Own designs of this project [inf: design values, drawn and judged on stand-in outlines]; no factory scheme, operator livery, lettering or number.
Points are inches in LEVEL axes, FS as printed (datum 100 in ahead of the firewall), positive aft; WL as drawn (propeller axis = WL 100; the unloaded ground line is at WL 49.9);
X0, Z0 (m) shift them to the builder's own datum.  Meant for: fuselage, fin, wheel fairings and the fairings of the main legs in livery_side, wings, tailplane and struts in livery_plan, spinner in slot_accent.
Check again on the real model: gap between the top line and the window sill, the fin's leading edge, and the pants line of "cheatline" (it follows the parked ground, seen in level axes).
Where two colours meet, the ribbon is painted first and the next colour laps over it: bands that only touch would let a hairline of the base colour through."""
from lib.livery import Curve, Layer, Layout, Zone

IN, X0, Z0 = 0.0254, 0.0, 0.0


def side(*p, smooth=True):
    """Side view: (station, height) from nose to tail, so d > 0 is above the line."""
    return Curve.line([(a * IN + X0, b * IN + Z0) for a, b in p], smooth)


def plan(*p):
    """Plan view: (station, butt line) from front to rear, straight pieces, so d > 0 is outboard; the piece behind the wing belongs to the tailplane."""
    return Curve.line([(a * IN + X0, b * IN) for a, b in p], False)


ROOT = plan((90, 50), (122, 48), (196, 36), (216, -30), (360, -40))
TIPS = plan((100, 206), (180, 200), (240, 130), (288, 64), (330, 62))
RAKE = plan((128, 188), (176, 208), (240, 130), (288, 58), (330, 66))
CAPS = plan((100, 207), (190, 207), (240, 130), (280, 66), (330, 66))

LAYOUTS = {
    "cheatline": Layout(
        note="a stripe that starts as a point behind the spinner, widens aft and turns up the fin, with two fine lines below it; coloured wheel fairings",
        side=Zone([side((30, 100.4), (54, 101.2), (75, 103.6), (105, 106.2), (150, 107.6), (210, 108.0), (250, 108.8), (275, 111.4), (293, 117.6), (306, 127), (318, 142), (330, 161), (340, 178)),
                   side((30, 100.2), (54, 100.4), (75, 101.2), (105, 102.4), (150, 103.0), (210, 103.2), (252, 103.8), (279, 106.0), (298, 111.8), (312, 121.4), (325, 137), (337, 156), (348, 175)),
                   side((30, 63.6), (200, 67.4), smooth=False)],
                  [Layer("tip", 0, hi=0, j=1, lo2=0), Layer("ribbon", 1, lo=-.072, hi=-.030), Layer("pin", 1, lo=-.110, hi=-.098), Layer("tip", 2, hi=0)]),
        plan=Zone([TIPS], [Layer("tip", 0, lo=0), Layer("ribbon", 0, lo=-.080, hi=-.030)])),
    "sweep": Layout(
        note="coloured keel under a slowly rising line that climbs into the fin; the ribbon on it widens aft; wing root in the keel colour up to a slanted pin line",
        side=Zone([side((30, 90.6), (55, 91.6), (100, 93.2), (150, 95.4), (200, 98.2), (245, 101.6), (275, 105.4), (295, 111), (310, 119.6), (322, 132.2), (333.5, 149), (344, 166), (351.6, 179)),
                   side((30, 91.4), (55, 92.8), (100, 95.6), (150, 98.8), (200, 102.6), (245, 107.2), (270, 110.4), (288.5, 114.8), (303.5, 122.8), (316, 136.6), (327.5, 155), (336.5, 172), (343, 183))],
                  [Layer("ribbon", 1, hi=0), Layer("lower", 0, hi=0), Layer("pin", 0, lo=-.042, hi=-.028)]),
        plan=Zone([ROOT, RAKE], [Layer("upper", 0, lo=0), Layer("pin", 0, lo=-.042, hi=-.028), Layer("ribbon", 1, lo=-.07), Layer("tip", 1, lo=0)], base="lower")),
    "split": Layout(
        note="coloured keel under one straight rising line with ribbon and pin; fin cap; wing root in the keel colour up to a slanted pin line",
        side=Zone([side((30, 91.0), (360, 106.0), smooth=False), side((200, 200), (308, 146), (360, 151), smooth=False)],
                  [Layer("ribbon", 0, hi=.055), Layer("lower", 0, hi=0), Layer("pin", 0, lo=-.038, hi=-.026), Layer("tip", 1, lo=0), Layer("ribbon", 1, lo=-.080, hi=-.028)]),
        plan=Zone([ROOT, CAPS], [Layer("upper", 0, lo=0), Layer("pin", 0, lo=-.038, hi=-.026), Layer("tip", 1, lo=0)], base="lower")),
}
