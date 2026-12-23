"""Livery layouts of the Phenom 300: own designs of this project [inf: design values], pure data in the form of lib/livery.py; no factory scheme, operator livery, lettering or number.
Level axes of params.py: side curves (x, z) from nose to tail, plan curves (x, |y|) from front to rear."""
from lib.livery import Curve, Layer, Layout, Zone

side = lambda *p, smooth=True: Curve.line(p, smooth)
plan = lambda *p: Curve.line(p, False)
TIP = plan((8.0, 7.62), (11.6, 7.62), (11.61, 9.0), (20.0, 9.0))
ROOT = plan((4.0, 1.42), (9.6, 1.42), (9.61, -1.0))                                 # inboard of it the wing wears the lower colour of the hull beside it (not the tailplane)

LAYOUTS = {
    "waterline": Layout(
        note="a double line under the windows from the nose to the pylon, coloured fin with its line parallel to the leading edge",
        side=Zone([side((-0.5, 1.22), (0.6, 1.34), (2.0, 1.52), (3.5, 1.60), (8.5, 1.60), (10.6, 1.66), (12.4, 1.84), (14.6, 2.10)), side((9.9, 0.20), (10.5, 1.50), (11.7, 2.80), (13.6, 4.80))],
                  [Layer("ribbon", 0, lo=-0.085, hi=0.0), Layer("pin", 0, lo=-0.135, hi=-0.115), Layer("tip", 1, hi=0.0)]),
        plan=Zone([TIP], [Layer("tip", 0, lo=0)])),
    "crest": Layout(
        note="colour below a line that is low at the nose and rises into the pylon",
        side=Zone([side((-0.5, 0.95), (1.5, 1.02), (4.0, 1.20), (7.0, 1.50), (9.5, 1.95), (12.0, 2.65), (14.5, 3.60))], [Layer("lower", 0, hi=0), Layer("ribbon", 0, lo=-0.010, hi=0.07), Layer("pin", 0, lo=0.10, hi=0.115)]),
        plan=Zone([TIP, ROOT], [Layer("upper", 1, lo=0), Layer("pin", 1, lo=-0.050, hi=-0.030), Layer("tip", 0, lo=0)], base="lower")),
    "arc": Layout(
        note="light cabin, coloured tail cone and fin",
        side=Zone([side((9.1, 0.1), (9.8, 1.2), (10.9, 2.2), (12.5, 3.4), (14.0, 5.0))], [Layer("tip", 0, hi=0), Layer("ribbon", 0, lo=-0.010, hi=0.09)]),
        plan=Zone([TIP], [Layer("tip", 0, lo=0)])),
}
