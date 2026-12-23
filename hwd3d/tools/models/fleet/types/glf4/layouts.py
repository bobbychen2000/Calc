"""Livery layouts of the G-IV: own designs of this project [inf: design values], pure data in the form of lib/livery.py; no factory scheme, operator livery, lettering or number.
Level axes of params.py: side curves (x, z) from nose to tail, plan curves (x, |y|) from front to rear."""
from lib.livery import Curve, Layer, Layout, Zone

side = lambda *p, smooth=True: Curve.line(p, smooth)
plan = lambda *p: Curve.line(p, False)
TIP = plan((14.0, 11.40), (19.5, 11.40), (19.51, 14.0), (30.0, 14.0))
ROOT = plan((7.0, 1.95), (15.6, 1.95), (15.61, -1.0))                               # inboard of it the wing wears the lower colour of the hull beside it (not the tailplane)

LAYOUTS = {
    "waterline": Layout(
        note="three level lines of falling width under the windows, fanning out over the tail cone; coloured fin above a line parallel to its leading edge",
        side=Zone([side((-0.5, 0.62), (0.8, 0.76), (2.5, 0.88), (5.0, 0.92), (13.0, 0.92), (17.5, 0.98), (21.0, 1.22), (24.8, 1.62)), side((16.2, -0.50), (17.5, 1.10), (19.8, 2.95), (22.6, 6.10))],
                  [Layer("ribbon", 0, lo=-0.150, hi=0.0), Layer("pin", 0, lo=-0.225, hi=-0.190), Layer("tip", 1, hi=0.0)]),
        plan=Zone([TIP], [Layer("tip", 0, lo=0)])),
    "crest": Layout(
        note="colour below a line that is low at the radome and rises into the pylon",
        side=Zone([side((-0.5, 0.46), (2.0, 0.50), (6.0, 0.62), (11.0, 0.86), (15.5, 1.40), (20.0, 2.45), (25.0, 4.10))], [Layer("lower", 0, hi=0), Layer("ribbon", 0, lo=-0.010, hi=0.11), Layer("pin", 0, lo=0.16, hi=0.18)]),
        plan=Zone([TIP, ROOT], [Layer("upper", 1, lo=0), Layer("pin", 1, lo=-0.080, hi=-0.050), Layer("tip", 0, lo=0)], base="lower")),
    "arc": Layout(
        note="light cabin, coloured tail cone and fin",
        side=Zone([side((15.2, -0.8), (16.2, 0.5), (18.0, 1.9), (20.8, 3.4), (24.0, 5.9))], [Layer("tip", 0, hi=0), Layer("ribbon", 0, lo=-0.010, hi=0.14)]),
        plan=Zone([TIP], [Layer("tip", 0, lo=0)])),
}
