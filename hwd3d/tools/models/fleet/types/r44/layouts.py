"""Livery layouts of the R44 (package T4), pure data in the form of lib/livery.py.  Own designs of this project [inf: design values]; no factory scheme, operator livery, lettering or number.
Points in metres, parked axes of params.py: x aft of the nose, z above the ground.  Cabin, cowl, mast fairing, tail cone, fins and strut fairings are livery_side; the stabiliser is livery_plan."""
from lib.livery import Curve, Layer, Layout, Zone

side = lambda *p, smooth=True: Curve.line(p, smooth)                     # nose to tail: d > 0 is above

# Where two colours meet, the upper layer lies over the lower one: two bands that only touch let the base colour through as a pale hairline.
LAYOUTS = {
    "wave": Layout(
        note="light nose and doors; the second colour rises out of the belly in an S behind the cabin and runs out along the tail cone, a ribbon on its edge",
        side=Zone([side((0.72, 0.05), (1.02, 0.32), (1.45, 0.52), (2.05, 0.67), (2.60, 0.90), (3.05, 1.22), (3.55, 1.55), (4.30, 1.755), (5.40, 1.865), (6.80, 1.930), (8.00, 1.965), (9.20, 1.985)),
                   side((0.62, 0.10), (0.94, 0.385), (1.40, 0.595), (2.02, 0.765), (2.56, 1.02), (3.00, 1.36), (3.50, 1.665), (4.30, 1.815), (5.40, 1.895), (6.80, 1.945), (8.00, 1.975), (9.20, 1.995))],
                  [Layer("ribbon", 1, hi=0), Layer("lower", 0, hi=0), Layer("pin", 0, lo=-0.050, hi=-0.030)]),
        plan=Zone([Curve.line([(6.0, 0.86), (9.5, 0.86)], False)], [Layer("tip", 0, lo=0)])),
    "split": Layout(
        note="dark above a line at the foot of the windshield and under the door windows, light below, no ribbon and no thin line (where both colours look alike they would be left alone, near the maker's stripe); behind the cabin it climbs over the louvres",
        side=Zone([side((-0.6, 0.60), (0.0, 0.72), (0.65, 0.84), (1.4, 0.965), (2.1, 1.06), (2.75, 1.19), (3.30, 1.43), (3.85, 1.60), (4.6, 1.705), (5.6, 1.785), (7.0, 1.885), (8.2, 1.965), (9.2, 2.05))],
                  [Layer("lower", 0, lo=0)]),
        plan=Zone([Curve.line([(6.0, 0.95), (9.5, 0.95)], False)], [Layer("tip", 0, lo=0)])),
    "band": Layout(
        note="light cabin; behind a rake that leans forward everything is one colour, with two bands of the same rake ahead of it",
        side=Zone([side((3.77, 0.0), (2.38, 2.2), (1.75, 3.2), smooth=False)],
                  [Layer("tip", 0, hi=0), Layer("ribbon", 0, lo=0.10, hi=0.24), Layer("pin", 0, lo=0.30, hi=0.345)]),
        plan=Zone([Curve.line([(6.0, -1.0), (9.5, -1.0)], False)], [Layer("tip", 0, lo=0)])),
}
