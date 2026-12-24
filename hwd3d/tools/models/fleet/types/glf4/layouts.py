"""Livery layouts of the G-IV: own designs of this project [inf: design values], pure data in the form of lib/livery.py; no factory scheme, operator livery, lettering or number.
Level axes of params.py: side curves (x, z) from nose to tail, plan curves (x, |y|) from front to rear.  Where two bands meet the lower one runs on under the upper one (no hairline of the base colour)."""
from lib.livery import Curve, Layer, Layout, Zone

side = lambda *p, smooth=True: Curve.line(p, smooth)
plan = lambda *p: Curve.line(p, False)
TIP = plan((14.0, 11.40), (19.5, 11.40), (19.51, 14.0), (30.0, 14.0))
ROOT = plan((7.0, 2.17), (15.8, 2.17), (15.81, -1.0))                               # inboard of it the wing wears the lower colour of the hull beside it, the doors of the main legs included (not the tailplane)

LAYOUTS = {
    "waterline": Layout(
        note="a ribbon that leaves the point of the nose as a line, runs level under the windows and the engines and rises behind them; a fine line on each side of it; one raked band over the fin",
        side=Zone([side((-0.5, 0.640), (0.0, 0.650), (1.5, 0.765), (4.0, 0.825), (8.0, 0.835), (13.0, 0.830), (16.5, 0.840), (18.5, 0.945), (20.5, 1.190), (24.4, 1.700)),
                   side((-0.5, 0.620), (0.0, 0.625), (1.5, 0.675), (4.0, 0.680), (8.0, 0.665), (13.0, 0.640), (16.5, 0.630), (18.5, 0.705), (20.5, 0.900), (24.4, 1.320)),
                   side((19.0, 2.56), (21.5, 3.15), (24.0, 3.86), (25.3, 4.20), (26.5, 4.30)), side((19.70, 1.00), (19.71, 5.00), smooth=False)],
                  [Layer("ribbon", 0, hi=0.0, j=1, lo2=0.0), Layer("pin", 0, lo=0.034, hi=0.054), Layer("pin", 1, lo=-0.054, hi=-0.034),
                   Layer("tip", 2, lo=0.0, hi=0.62, j=3, hi2=0.0), Layer("pin", 2, lo=0.70, hi=0.76, j=3, hi2=0.0)]),
        plan=Zone([TIP], [Layer("tip", 0, lo=0)])),
    "crest": Layout(
        note="colour below a line that starts at the point of the nose, stays low along the cabin and under the engines and sweeps up behind them over the foot of the fin; a broad ribbon and a fine line on it",
        side=Zone([side((-0.5, 0.560), (0.0, 0.565), (3.0, 0.600), (7.0, 0.640), (11.0, 0.690), (15.0, 0.740), (17.2, 0.790), (18.5, 0.900), (19.7, 1.165), (21.0, 1.660), (22.5, 2.400), (26.0, 4.300))],
                  [Layer("lower", 0, hi=0.050), Layer("ribbon", 0, lo=-0.010, hi=0.100), Layer("pin", 0, lo=0.140, hi=0.165)]),
        plan=Zone([TIP, ROOT], [Layer("upper", 1, lo=0), Layer("pin", 1, lo=0.035, hi=0.065), Layer("tip", 0, lo=0)], base="lower")),
    "arc": Layout(
        note="light cabin and engines; behind them the tail cone and the fin in one colour, its edge an open curve from the belly to the top of the fin with two bands before it",
        side=Zone([side((18.0, -0.8), (18.6, 0.3), (19.25, 1.0), (19.95, 1.6), (20.85, 2.45), (22.2, 3.75), (24.2, 5.9))],
                  [Layer("tip", 0, hi=0.070), Layer("ribbon", 0, lo=-0.010, hi=0.150), Layer("pin", 0, lo=0.200, hi=0.235)]),
        plan=Zone([TIP], [Layer("tip", 0, lo=0)])),
}
