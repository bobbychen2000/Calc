"""Livery layouts of the C152 (152): package L's draft for types/c152/layouts.py, pure data in the form of lib/livery.py.
Own designs of this project [inf: design values, drawn and judged on stand-in outlines]; no factory scheme, operator livery, lettering or number.
Points are inches in LEVEL axes, FS 0 = lower front face of the firewall, positive aft; WL 0 = main-tyre contact with the airframe level;
X0, Z0 (m) shift them to the builder's own datum.  Meant for: fuselage, fin, wheel fairings and the fairings of the main legs in livery_side, wings, tailplane and struts in livery_plan, spinner in slot_accent.
Check again on the real model: gap between the top line and the window sill, the fin's leading edge, and the pants line of "cheatline" (it follows the parked ground, seen in level axes)."""
# each band is painted over the one before it: two bands that only touch would leave a hairline of the base colour between them
from lib.livery import Curve, Layer, Layout, Zone

IN, X0, Z0 = 0.0254, 1.209, 0.0
K = 1.063                                      # heights: the drawing these figures were set on is squeezed by 6 % (FACTS.md section 8)


def st(a):
    """x of a station (in); the tail stands 60 mm further forward than on that drawing (FACTS.md section 8)."""
    return a * IN + X0 - 0.060 * min(max((a - 130) / 45, 0.0), 1.0)


def side(*p, smooth=True):
    """Side view: (station, height) from nose to tail, so d > 0 is above the line."""
    return Curve.line([(st(a), b * IN * K + Z0) for a, b in p], smooth)


def plan(*p):
    """Plan view: (station, butt line) from front to rear, straight pieces, so d > 0 is outboard; the piece behind the wing belongs to the tailplane."""
    return Curve.line([(st(a), b * IN) for a, b in p], False)


TIPS = plan((0, 172), (90, 167), (140, 100), (176, 52), (225, 50))
RAKE = plan((10, 150), (84, 180), (140, 100), (176, 44), (225, 55))
CAPS = plan((0, 178), (100, 178), (140, 110), (170, 53), (225, 53))

LAYOUTS = {
    "cheatline": Layout(
        note="one broad and one narrow level line under the window, cut at a slant behind the nose bowl, turning up the fin; two-tone wheel fairings",
        side=Zone([side((-55, 36.6), (-33, 38.4), (-15, 39.8), (15, 41.4), (55, 42.2), (100, 42.6), (135, 43.4), (158, 45.2), (175, 49.8), (190, 59.6), (203.5, 73.6), (217, 90), (234, 111)),
                   side((-55, 2.3), (80, 12.0), smooth=False),
                   side((-24, 0), (-12, 70), smooth=False)],
                  [Layer("tip", 0, lo=-.125, hi=0, j=2, hi2=0), Layer("ribbon", 0, lo=-.185, hi=-.150, j=2, hi2=0), Layer("tip", 1, hi=0)]),
        plan=Zone([TIPS], [Layer("tip", 0, lo=0), Layer("ribbon", 0, lo=-.075, hi=-.030)])),
    "sweep": Layout(
        note="colour below a low, nearly level line that climbs into the fin; the ribbon on it widens aft",
        side=Zone([side((-55, 27), (-32, 28.4), (0, 30.6), (40, 33.2), (85, 36.0), (125, 39.2), (155, 42.2), (180, 47.0), (198, 57.4), (212.5, 72.6), (227, 90), (245, 112)),
                   side((-55, 27.8), (-32, 29.8), (0, 32.8), (40, 36.2), (85, 39.6), (125, 43.4), (153, 46.4), (174, 51.6), (191.5, 61.8), (206, 77), (220, 94), (237, 115))],
                  [Layer("ribbon", 1, hi=0), Layer("lower", 0, hi=0), Layer("pin", 0, lo=-.038, hi=-.026)]),
        plan=Zone([RAKE], [Layer("ribbon", 0, lo=-.06), Layer("tip", 0, lo=0), Layer("pin", 0, lo=-.092, hi=-.080)])),
    "split": Layout(
        note="straight two-tone from the spinner to the stabiliser with one ribbon and one pin; the rudder in colour, the ribbon along its hinge",
        side=Zone([side((-55, 34.4), (240, 49.2), smooth=False), side((192, 33), (230, 100), smooth=False)],
                  [Layer("ribbon", 0, hi=.06), Layer("tip", 1, hi=0), Layer("ribbon", 1, lo=.028, hi=.080), Layer("lower", 0, hi=0), Layer("pin", 0, lo=-.038, hi=-.026)]),
        plan=Zone([CAPS], [Layer("tip", 0, lo=0)])),
}
