"""Paint of the smoke test: one layout of each kind the shader must draw (two-tone with ribbon and pins; tapering ribbon between two curves; closed areas).  Level axes, metres.
Where two colours meet, the later layer laps over the earlier one: bands that only touch show the base colour between them as a pale hairline."""
from lib.livery import Curve, Layer, Layout, Zone

TIPS = Zone([Curve.line([(2.0, 4.72), (4.5, 4.72)])], [Layer("tip", 0, lo=0.0), Layer("pin", 0, lo=-0.045, hi=-0.030)])
WATER = Curve.line([(0.2, 1.16), (2.0, 1.20), (3.6, 1.24), (5.2, 1.32), (7.8, 1.42)])
LOW = Curve.line([(0.2, 0.96), (1.4, 0.98), (2.8, 1.05), (4.2, 1.17), (5.4, 1.33), (6.3, 1.62), (7.0, 2.10), (7.6, 2.75)])
HIGH = Curve.line([(0.2, 0.99), (1.4, 1.04), (2.8, 1.14), (4.2, 1.30), (5.4, 1.52), (6.3, 1.90), (7.0, 2.42), (7.6, 3.05)])
FIN = Curve.line([(6.2, 2.22), (8.0, 2.34)], smooth=False)

LAYOUTS = {
    "waterline": Layout(side=Zone([WATER, FIN], [Layer("ribbon", 0, lo=0.0, hi=0.055), Layer("pin", 0, lo=0.078, hi=0.088), Layer("tip", 1, lo=0.0)]), plan=TIPS,
                        note="thin double line under the windows, coloured fin top"),
    "crest": Layout(side=Zone([LOW, HIGH], [Layer("ribbon", 1, hi=0.0), Layer("lower", 0, hi=0.0), Layer("pin", 1, lo=0.022, hi=0.032)]), plan=TIPS,
                    note="low at the nose, rising into the fin; the ribbon widens aft"),
    "arc": Layout(side=Zone([Curve.line([(5.7, 3.0), (5.15, 1.9), (5.0, 1.3), (5.2, 0.6)]), Curve.area([(0.0, 0.5), (1.02, 0.5), (0.86, 1.7), (0.0, 1.7)])],
                            [Layer("ribbon", 0, lo=-0.12), Layer("lower", 0, lo=0.0), Layer("accent", 1, hi=0.0)]), plan=TIPS,
                  note="light cabin, coloured tail cone and fin, nose cap"),
}
