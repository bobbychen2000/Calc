"""Livery layouts of the B06 (package T4), pure data in the form of lib/livery.py.  Own designs of this project [inf: design values]; no factory scheme, operator livery, lettering or number.
Points in metres, parked axes of params.py: x aft of the nose, z above the ground.  Pod, cowl, boom, fins and skids are livery_side; the stabiliser is livery_plan."""
from lib.livery import Curve, Layer, Layout, Zone

side = lambda *p, smooth=True: Curve.line(p, smooth)                     # nose to tail: d > 0 is above

# Where two colours meet, the upper layer lies over the lower one: two bands that only touch let the base colour through as a pale hairline.
LAYOUTS = {
    "wave": Layout(
        note="a level belt under the windows that swings up behind the cabin and runs out along the boom, the belly below it in the second colour",
        side=Zone([side((-0.6, 0.745), (0.0, 0.75), (1.0, 0.755), (2.0, 0.76), (2.9, 0.79), (3.6, 0.92), (4.3, 1.16), (5.1, 1.345), (6.2, 1.42), (7.6, 1.47), (8.6, 1.50), (9.8, 1.52)),
                   side((-0.6, 0.815), (0.0, 0.82), (1.0, 0.845), (2.0, 0.865), (2.9, 0.905), (3.6, 1.045), (4.3, 1.285), (5.1, 1.445), (6.2, 1.49), (7.6, 1.515), (8.6, 1.53), (9.8, 1.54))],
                  [Layer("ribbon", 1, hi=0), Layer("lower", 0, hi=0), Layer("pin", 0, lo=-0.050, hi=-0.030)]),
        plan=Zone([Curve.line([(6.0, 0.70), (9.5, 0.70)], False)], [Layer("tip", 0, lo=0)])),
    "split": Layout(
        note="cowl, boom and fins in the second colour from the roof edge up, cabin and belly light, one ribbon on the line",
        side=Zone([side((-0.6, 1.86), (0.6, 1.81), (1.5, 1.75), (2.3, 1.69), (3.2, 1.625), (3.9, 1.565), (4.3, 1.49), (4.7, 1.36), (5.4, 1.20), (6.4, 1.08), (7.6, 1.00), (9.8, 0.92))],
                  [Layer("ribbon", 0, lo=-0.040), Layer("lower", 0, lo=0), Layer("pin", 0, lo=-0.080, hi=-0.065)]),
        plan=Zone([Curve.line([(6.0, -1.0), (9.5, -1.0)], False)], [Layer("lower", 0, lo=0)])),
    "band": Layout(
        note="light cabin; behind the rear door a slanting band leaning with the door posts, then one solid colour to the tail",
        side=Zone([side((4.60, 0.0), (3.70, 0.33), (4.22, 2.5), smooth=False)],
                  [Layer("tip", 0, hi=0), Layer("ribbon", 0, lo=0.08, hi=0.34), Layer("pin", 0, lo=0.40, hi=0.44)]),
        plan=Zone([Curve.line([(6.0, -1.0), (9.5, -1.0)], False)], [Layer("tip", 0, lo=0)])),
}
