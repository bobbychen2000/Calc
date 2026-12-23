"""Livery layouts of the C182 (182T): package L's draft for types/c182/layouts.py, pure data in the form of lib/livery.py.
Own designs of this project [inf: design values, drawn and judged on stand-in outlines]; no factory scheme, operator livery, lettering or number.
Points are inches in LEVEL axes, FS 0 = lower front face of the firewall, positive aft; WL 0 = main-tyre contact with the airframe level;
X0, Z0 (m) shift them to the builder's own datum.  Meant for: fuselage, fin, wheel fairings and the fairings of the main legs in livery_side, wings, tailplane and struts in livery_plan, spinner in slot_accent.
Check again on the real model: gap between the top line and the window sill, the fin's leading edge, and the pants line of "cheatline" (it follows the parked ground, seen in level axes)."""
# each band is painted over the one before it: two bands that only touch would leave a hairline of the base colour between them
from lib.livery import Curve, Layer, Layout, Zone

IN, X0, Z0 = 0.0254, 1.684, 0.0


def side(*p, smooth=True):
    """Side view: (station, height) from nose to tail, so d > 0 is above the line."""
    return Curve.line([(a * IN + X0, b * IN + Z0) for a, b in p], smooth)


def plan(*p):
    """Plan view: (station, butt line) from front to rear, straight pieces, so d > 0 is outboard; the piece behind the wing belongs to the tailplane."""
    return Curve.line([(a * IN + X0, b * IN) for a, b in p], False)


TIPS = plan((0, 193), (100, 187), (150, 110), (199, 62), (255, 59))
RAKE = plan((14, 168), (96, 202), (150, 110), (199, 54), (255, 66))
CAPS = plan((0, 198), (100, 198), (150, 120), (190, 63), (255, 63))

LAYOUTS = {
    "cheatline": Layout(
        note="a stripe that starts as a point behind the spinner, widens aft and turns up the fin, with two fine lines below it; two-tone wheel fairings",
        side=Zone([side((-66, 42.6), (-47, 43.2), (-25, 45.6), (10, 48.4), (50, 49.6), (100, 50.2), (150, 51.2), (182, 53.0), (201, 57.6), (215, 66.6), (229, 81), (243, 98.5), (262, 124)),
                   side((-66, 42.4), (-47, 42.4), (-25, 42.6), (10, 43.6), (50, 44.2), (100, 44.4), (150, 44.9), (184, 46.6), (205, 51.4), (221, 61.4), (236, 77), (250, 95), (269, 121)),
                   side((-66, -0.6), (95, 15.4), smooth=False)],
                  [Layer("tip", 0, hi=0, j=1, lo2=0), Layer("ribbon", 1, lo=-.075, hi=-.030), Layer("pin", 1, lo=-.114, hi=-.101), Layer("tip", 2, hi=0)]),
        plan=Zone([TIPS], [Layer("tip", 0, lo=0), Layer("ribbon", 0, lo=-.085, hi=-.030)])),
    "sweep": Layout(
        note="colour below a line that dips under the cowl, rises along the sill and climbs into the fin; the ribbon on it widens aft",
        side=Zone([side((-66, 36), (-46, 34.6), (-20, 32.6), (15, 32.2), (55, 34.2), (100, 38.8), (150, 45.2), (187, 51.4), (209, 58.0), (225.5, 68.8), (240, 84), (255, 102), (272, 124)),
                   side((-66, 36.8), (-46, 35.8), (-20, 34.8), (15, 35.2), (55, 37.8), (100, 43.2), (150, 50.4), (182, 56.8), (201, 63.4), (216.5, 74.4), (231, 90), (246, 108), (261, 127))],
                  [Layer("ribbon", 1, hi=0), Layer("lower", 0, hi=0), Layer("pin", 0, lo=-.042, hi=-.028)]),
        plan=Zone([RAKE], [Layer("ribbon", 0, lo=-.07), Layer("tip", 0, lo=0), Layer("pin", 0, lo=-.105, hi=-.093)])),
    "split": Layout(
        note="straight two-tone from the spinner to the tail with one ribbon and one pin; slanted fin cap",
        side=Zone([side((-66, 39.4), (280, 61.4), smooth=False), side((140, 160), (222, 88.5), (282, 113.5), smooth=False)],
                  [Layer("ribbon", 0, hi=.065), Layer("lower", 0, hi=0), Layer("pin", 0, lo=-.040, hi=-.027), Layer("tip", 1, lo=0), Layer("ribbon", 1, lo=-.085, hi=-.028)]),
        plan=Zone([CAPS], [Layer("tip", 0, lo=0)])),
}
