"""Livery layouts of the P28A (PA-28-181): package L's draft for types/p28a/layouts.py, pure data in the form of lib/livery.py.
Own designs of this project [inf: design values, drawn and judged on stand-in outlines]; no factory scheme, operator livery, lettering or number.
Points are inches in LEVEL axes, FS as printed (datum 78.4 in ahead of the leading edge of the straight wing), positive aft; Z 0 = main-tyre contact with the fuselage level;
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


ROOT = plan((30, 52), (76, 51), (144, 44), (170, -30), (300, -40))
TIPS = plan((60, 196), (150, 190), (200, 120), (240, 62), (285, 60))
RAKE = plan((84, 176), (134, 198), (200, 120), (240, 54), (285, 63))
CAPS = plan((60, 194), (150, 194), (200, 120), (240, 64), (285, 64))

LAYOUTS = {
    "cheatline": Layout(
        note="three level lines of falling width under the windows, cut at a slant behind the nose bowl, turning up the fin; two-tone wheel fairings",
        side=Zone([side((-25, 41.0), (5, 42.8), (30, 44.8), (60, 46.4), (110, 47.0), (160, 47.6), (198, 49.0), (218, 53.4), (231, 62), (242, 75), (253, 91), (268, 113)),
                   side((-20, 4.0), (150, 17.6), smooth=False),
                   side((12, 0), (24, 70), smooth=False)],
                  [Layer("tip", 0, lo=-.100, hi=0, j=2, hi2=0), Layer("ribbon", 0, lo=-.170, hi=-.124, j=2, hi2=0), Layer("pin", 0, lo=-.208, hi=-.195, j=2, hi2=0), Layer("tip", 1, hi=0)]),
        plan=Zone([TIPS], [Layer("tip", 0, lo=0), Layer("ribbon", 0, lo=-.080, hi=-.030)])),
    "sweep": Layout(
        note="a wave: ribbon and colour start as fine lines at the spinner, widen over the wing and fill the tail; the belly stays light",
        side=Zone([side((-25, 36.0), (5, 36.8), (40, 38.2), (80, 39.6), (120, 41.2), (160, 44.2), (197, 49.0), (219, 55.8), (235, 66.4), (247.5, 80), (259, 94), (279, 119)),
                   side((-25, 36.8), (5, 38.2), (40, 40.4), (80, 42.6), (120, 45.0), (160, 49.0), (186, 54.0), (204, 62.0), (217, 73.6), (229, 88), (249, 114)),
                   side((-25, 35.4), (5, 35.4), (40, 35.8), (80, 36.2), (120, 36.4), (160, 37.0), (210, 39.4), (250, 42.6), (290, 46.4))],
                  [Layer("ribbon", 1, hi=0, j=0, lo2=-.008), Layer("lower", 0, hi=0, j=2, lo2=0), Layer("pin", 0, lo=-.040, hi=-.027, j=2, lo2=0)]),
        plan=Zone([RAKE], [Layer("ribbon", 0, lo=-.07), Layer("tip", 0, lo=0), Layer("pin", 0, lo=-.105, hi=-.093)])),
    "split": Layout(
        note="straight two-tone from the spinner to the tail with one ribbon and one pin; fin cap; the wing root ahead of and over the glove in the lower colour up to a pin line",
        side=Zone([side((-25, 41.6), (290, 50.4), smooth=False), side((160, 140), (238, 84), (290, 88), smooth=False)],
                  [Layer("ribbon", 0, hi=.055), Layer("lower", 0, hi=0), Layer("pin", 0, lo=-.038, hi=-.026), Layer("tip", 1, lo=0), Layer("ribbon", 1, lo=-.080, hi=-.028)]),
        plan=Zone([ROOT, CAPS], [Layer("upper", 0, lo=0), Layer("pin", 0, lo=-.038, hi=-.026), Layer("tip", 1, lo=0)], base="lower")),
}
