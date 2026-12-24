"""Livery layouts of the Phenom 300: own designs of this project [inf: design values], pure data in the form of lib/livery.py; no factory scheme, operator livery, lettering or number.
Level axes of params.py: side curves (x, z) from nose to tail, plan curves (x, |y|) from front to rear."""
# Where two bands meet, the upper one lies on the lower one by half its width or more: with an overlap of a centimetre the ground colour shone through as a dotted line from 40 m away.
from lib.livery import Curve, Layer, Layout, Zone

side = lambda *p, smooth=True: Curve.line(p, smooth)
plan = lambda *p: Curve.line(p, False)
TIP = plan((8.0, 7.46), (11.6, 7.46), (11.61, 9.0), (20.0, 9.0))                # from the end of the aileron and of the bare metal on
ROOT = plan((4.0, 1.325), (9.6, 1.325), (9.61, -1.0))                              # inboard of the dark seal the wing's fairing wears the lower colour of the hull beside it (not the tailplane)

LAYOUTS = {
    "waterline": Layout(
        note="a slim ribbon in two colours that starts as a point behind the radome, runs level under the windows, broadens over the engine and sweeps up the fin; a pin line on each side of it",
        side=Zone([side((-0.5, 1.030), (0.55, 1.252), (2.0, 1.445), (3.6, 1.545), (5.5, 1.580), (7.4, 1.615), (9.0, 1.760), (10.4, 2.060), (11.7, 2.560), (12.9, 3.240), (13.9, 4.000), (14.9, 4.900)),
                   side((-0.5, 1.065), (0.55, 1.246), (2.0, 1.396), (3.6, 1.480), (5.5, 1.500), (7.4, 1.505), (9.0, 1.580), (10.4, 1.770), (11.7, 2.110), (12.9, 2.600), (13.9, 3.170), (14.9, 3.860)),
                   side((-0.5, 1.100), (0.55, 1.240), (2.0, 1.348), (3.6, 1.415), (5.5, 1.420), (7.4, 1.400), (9.0, 1.420), (10.4, 1.520), (11.7, 1.720), (12.9, 2.030), (13.9, 2.420), (14.9, 2.920)),
                   side((1.30, 2.600), (1.05, 1.515), (0.66, 1.300), (1.05, 1.085), (1.30, 0.200), smooth=False)],
                  [Layer("tip", 0, hi=0, j=2, lo2=0), Layer("ribbon", 1, hi=0, j=2, lo2=0), Layer("pin", 0, lo=0.034, hi=0.050, j=3, lo2=0), Layer("pin", 2, lo=-0.056, hi=-0.040, j=3, lo2=0)]),
        plan=Zone([TIP], [Layer("tip", 0, lo=0)])),
    "crest": Layout(
        note="colour below a line that is low at the nose and rises over the engine into the fin, a broad ribbon and a pin line on it",
        side=Zone([side((-0.5, 0.95), (1.5, 1.02), (4.0, 1.20), (7.0, 1.50), (9.5, 1.95), (12.0, 2.65), (14.5, 3.60))], [Layer("lower", 0, hi=0.035), Layer("ribbon", 0, lo=0, hi=0.07), Layer("pin", 0, lo=0.10, hi=0.115)]),
        plan=Zone([TIP, ROOT], [Layer("upper", 1, lo=0), Layer("tip", 0, lo=0)], base="lower")),
    "arc": Layout(
        note="light cabin, coloured tail cone and fin behind three raked bands that grow thinner toward the cabin",
        side=Zone([side((9.3, 0.1), (10.0, 1.2), (11.1, 2.2), (12.7, 3.4), (14.2, 5.0))], [Layer("tip", 0, hi=0), Layer("ribbon", 0, lo=0.070, hi=0.200), Layer("tip", 0, lo=0.260, hi=0.320), Layer("pin", 0, lo=0.370, hi=0.395)]),
        plan=Zone([TIP], [Layer("tip", 0, lo=0)])),
}
