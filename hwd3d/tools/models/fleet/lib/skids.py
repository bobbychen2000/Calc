"""
Skid landing gear (package A2).  PARKED axes: the shoes lie on z = 0; body points come in through Attitude.point().  Both sides in one part 'skids'.
"""
from __future__ import annotations
import numpy as np

from .kernel import Bag, fast
from .assemble import new_part
from .details import A, arm, hex_nut, plate, rbox, rev, rod, tube, u1
from .gear import _cuff

SHOE = 0.006             # thickness of a wear shoe (m) [inf]


def skid_set(track, length, cross_x, tube_r, x0, shoe=0.6, dampers=False, body=None, z_attach=None, cross_r=None, bow=0.0, toe=(0.35, 0.20), heel=(0.0, 0.0), struts="arch", fairing=None,
             steps=(), material="skid_black", y_attach=None, cross_material=None, fairing_material="slot_upper", lugs=()):
    """Two skid tubes, two cross tubes, fittings.
      track     distance between the tube centres (m);  length = straight part on the ground from x0 aft (m)
      cross_x   (front, rear) stations of the cross tubes, or ((bottom, top), (bottom, top)) when the struts are raked;  tube_r, cross_r = radii (m)
      z_attach  heights (front, rear) where the cross tubes enter the body (None: from body, a parked-axes field: its lowest point there);  y_attach = half breadth there (m)
      struts    'arch' (one bent cross tube, spring type) | 'leg' (straight streamlined legs in fairings, fairing = (chord, t)) ;  bow = belly of an arch tube: its legs stand this far off the
                straight line toward outboard (m)
      toe       (length, height) of the upturned front end;  heel = the same at the back
      shoe      share of the straight part with a wear shoe under it (it touches the ground);  dampers = hydraulic dampers at the rear fittings
      steps     [dict(x=, z=, side=, size=)] cabin steps: a plank at height z beside the skid tube's plane, on two arms;  lugs = [x] ground-handling lugs on both tubes
      material  of the tubes ('skid_black' | 'slot_upper' ...), cross_material = of the cross tubes (None: the same)
    -> Part skids"""
    out = new_part("skids")
    zt = tube_r + SHOE
    cr = cross_r or 0.85 * tube_r
    cm = cross_material or material
    yt = 0.5 * track
    ya = 0.45 * yt if y_attach is None else float(y_attach)
    x1 = x0 + length
    if z_attach is None:
        if body is None:
            raise ValueError("skid_set: give z_attach or body")
        f = body.implicit if hasattr(body, "implicit") else body
        z_attach = []
        for q in cross_x:
            z = np.linspace(0.05, 2.0, 400)
            P = np.stack([np.full(400, np.max(q)), np.full(400, ya), z], 1)
            z_attach.append(float(z[np.argmax(f(P) < 0)]) + 0.02)
    tl, th = toe
    leg = None
    # tube axis: straight on the ground, the toe a smooth rising curve that ends about 40 degrees steep
    s = np.linspace(0, 1, 5 if fast() else 9)
    nose = np.stack([x0 - tl * s, 0 * s, zt + th * (0.35 * s ** 2 + 0.65 * s ** 3)], 1)[::-1]
    hl, hh = heel
    tail = np.stack([x1 + hl * s, 0 * s, zt + hh * s ** 2], 1) if hl else np.array([[x1, 0, zt], [x1 + 0.02, 0, zt]])
    mid = np.linspace(x0, x1, 4)[1:-1]
    path = np.vstack([nose, np.stack([mid, 0 * mid, np.full(2, zt)], 1), tail])
    for sg in (-1, 1):
        P = path + [0, sg * yt, 0]
        out.add(tube(P, np.r_[0.80 * tube_r, np.full(len(P) - 1, tube_r)], None, "round"), material)
        L = shoe * length                                                                # wear shoes: two or three plates under the straight part
        n = 3 if L > 1.2 else 2
        for i in range(n):
            c = x0 + length * (i + 0.5) / n
            l_ = L / n + 0.004                                                          # (its rounded ends stand clear of the ground)
            out.add(rbox([c, sg * yt, 0.5 * SHOE + 0.0015], (l_, 1.15 * tube_r, SHOE + 0.003), 0.0015, None, 1), "steel_dark")
            for q in (-0.42, 0.42):                                                      # the clamps that hold them
                out.add(rev([(-0.012, tube_r - 0.001), (-0.012, tube_r + 0.0022), (0.012, tube_r + 0.0022), (0.012, tube_r - 0.001)], [c + q * l_, sg * yt, zt], (1, 0, 0)), "metal_dark")
        for x in lugs:
            for dy in (-0.012, 0.012):
                out.add(plate([(-0.03, 0), (0.03, 0), (0.02, 0.05), (-0.02, 0.05)], [x, sg * yt + dy, zt + tube_r - 0.004], (1, 0, 0), (0, 0, 1), 0.005), "metal_dark")
    for j, (q, za) in enumerate(zip(cross_x, z_attach)):
        xb, xt = q if np.ndim(q) else (q, q)
        foot = A(xb, yt, zt + 0.75 * tube_r)
        top = A(xt, ya, za)
        if struts == "arch":
            d = top - foot
            D = float(np.linalg.norm(d))
            o = u1([0, d[2], -d[1]])                                                     # outboard and up
            c1, c2 = foot + 0.42 * D * u1(d + 5.0 * bow * o), top + [0, 0.30 * D + 1.2 * bow, 0]              # it leaves the belly level
            t = np.linspace(0, 1, 9 if fast() else 15)[:, None]
            leg = (1 - t) ** 3 * foot + 3 * (1 - t) ** 2 * t * c1 + 3 * (1 - t) * t ** 2 * c2 + t ** 3 * top
            whole = np.vstack([leg * [1, -1, 1], leg[::-1]])
            out.add(tube(whole, cr, None, None), cm)
        else:
            c, tk = fairing or (0.14, 0.05)
            for sg in (-1, 1):
                m = [1, sg, 1]
                P = np.linspace(foot * m, (top + 0.10 * (top - foot) / np.linalg.norm(top - foot)) * m, 5)
                out.take(_cuff(P[::-1], 0.0, float(np.linalg.norm(P[0] - P[-1])) - 0.045, c, tk, 0.12, fairing_material, 0.42, 6))
                out.add(tube(P[:2], min(cr, 0.42 * tk), None, None), cm)
        for sg in (-1, 1):                                                               # saddle on the skid tube
            c = A(xb, sg * yt, zt)
            w = 1.6 * tube_r
            out.add(rev([(-w, tube_r - 0.001), (-w, tube_r + 0.005), (w, tube_r + 0.005), (w, tube_r - 0.001)], c, (1, 0, 0)), "metal_dark" if cm != material else material)
            u = u1((top - foot) * [1, sg, 1])
            out.add(rev([(0, 1.45 * cr), (0.055, 1.30 * cr), (0.075, 1.02 * cr)], foot * [1, sg, 1] - 0.03 * u, u), "metal_dark" if cm != material else material)
            for dx in (-0.7, 0.7):
                out.add(hex_nut(c + [dx * w, 0, tube_r + 0.005], (0, 0, 1), 0.008, 0.006), "steel_dark")
        if dampers and j == 1 and struts == "arch":
            for sg in (-1, 1):
                a, b = A(xt, sg * ya * 0.55, za + 0.02), leg[len(leg) // 3] * [1, sg, 1]
                d = b - a
                out.add(rod(a, a + 0.58 * d, 0.024), "metal_dark").add(rod(a + 0.55 * d, b, 0.012), "chrome").add(rod(b - [0.03, 0, 0], b + [0.03, 0, 0], 0.020), "metal_dark")
    for q in steps:
        sg = q.get("side", 1)
        l_, w = q.get("size", (0.60, 0.10))
        y = sg * (yt - 0.02)
        z = q["z"]
        out.add(rbox([q["x"], y, z], (l_, w, 0.022), 0.008, None, 1), material).add(plate([(-0.47 * l_, -0.42 * w), (0.47 * l_, -0.42 * w), (0.47 * l_, 0.42 * w), (-0.47 * l_, 0.42 * w)], [q["x"], y, z + 0.0115], (1, 0, 0), (0, 1, 0), 0.0016), "tire_groove")
        for dx in (-0.38, 0.38):
            out.add(rod([q["x"] + dx * l_, sg * yt, zt], [q["x"] + dx * l_, y, z], 0.0105), material)
    return out


def ground_wheels(track, x, r=0.09, width=0.055, tube_r=0.035):
    """The small wheels for moving a parked helicopter, one pair at station x (only if the type's owner wants them), standing on the ground outboard of the tubes.  -> Bag"""
    b = Bag()
    for sg in (-1, 1):
        c = A(x, sg * (0.5 * track + tube_r + 0.5 * width + 0.02), r)
        h = 0.5 * width
        b.add(rev([(-0.7 * h, 0.55 * r), (-h, 0.70 * r), (-h, 0.90 * r), (-0.7 * h, r), (0.7 * h, r), (h, 0.90 * r), (h, 0.70 * r), (0.7 * h, 0.55 * r)], c, (0, 1, 0), crease=60), "tire")
        b.add(rev([(-0.72 * h, 0), (-0.72 * h, 0.56 * r), (0.72 * h, 0.56 * r), (0.72 * h, 0)], c, (0, 1, 0)), "wheel_main")
        b.add(rod(c - [0, sg * (h + 0.045), 0], c + [0, sg * (0.8 * h), 0], 0.012), "steel").add(arm([c - [0, sg * (h + 0.03), 0], [x - 0.10, sg * (0.5 * track + tube_r), tube_r + 0.03]], [[0.018, 0.008]] * 2, fore=(1, 0, 0), n=12), "metal_dark")
    return b
