"""
Propeller and piston cowl (package A2; types/_demo/kits_prop.py shows each call).  Built where the caller's points are (level axes for an airframe that is posed later).

    parts += propeller(n=2, hub=(x, 0, z), axis=(-1, 0, 0), spinner=spinner(...), blade=blade(...))      # propeller > blade_1..n
    parts += cowling(cowl_body, inlets=[...], exhaust=[...])

PROPELLER AXES (spinner, blade): hub centre at the origin, x forward, z up, y to port.  Looking forward from the cockpit the propeller turns clockwise: the blade that stands up moves to starboard.
"""
from __future__ import annotations
import numpy as np
from scipy.interpolate import PchipInterpolator

from .kernel import Bag, Mesh, Opening, Outline, box, fast, grid_count, rotation_about
from .assemble import new_part, pivot
from .body import refine
from .surf import Surf, cut, rim, rounded_and, unit
from .details import A, drop, fan, landing_lamp, louvre, nseg, rbox, rev, rod, screws, seam, seam_across, u1, _grid


def spinner(R, L, n=2, blade_r=0.045, back=0.0, nose=0.35, material="slot_accent", hub_r=None):
    """Spinner in propeller axes: back-plate radius R, length L from the back plate to the tip, back = back plate behind the blade axis (m), nose = bluntness 0 (cone) .. 1 (hemisphere);
    n round cut-outs of radius blade_r for the blades with dark collars (0 = none).  material 'slot_accent' (painted) | 'chrome' (polished).  hub_r = radius of the hub barrel seen
    through the cut-outs (None: 0.45 R).  -> Bag"""
    a, b = 1.0 + max(nose, 0.02) ** 0.6, 1.0 + max(nose, 0.02) ** 0.75
    xt = L - back

    def fn(uv):
        t = np.clip(uv[:, 0], 0, 1) ** b
        r = R * (1 - (1 - t) ** a) ** (1 / b)
        return np.stack([xt - L * t, -r * np.sin(uv[:, 1]), r * np.cos(uv[:, 1])], 1)
    s = Surf(fn, ulim=(0.0, 1.0), du=1e-4, dv=1e-4, pole_normal=(1.0, 0, 0))
    if s.N(A([[0.7, 0.0]]))[0, 2] < 0:
        s.sign = -1.0
    na = nseg(R, hi=64)
    m = s.grid(np.r_[0, np.linspace(0.06, 1, 9 if fast() else 15)], np.linspace(0, 2 * np.pi, na + 1))
    b_ = Bag()
    if n and blade_r:
        d = [A(0.0, -np.sin(q), np.cos(q)) for q in 2 * np.pi * np.arange(n) / n]

        def f(P):
            v = [np.where(P @ k > 0, np.linalg.norm(P - (P @ k)[:, None] * k, axis=1) - blade_r, 1.0) for k in d]
            return np.min(v, axis=0)
        g = s.metric(f)
        hole, m = cut(s, refine(s, m, [(g, 0.012)], levels=3), g)
        if hole is not None:
            b_.add(rim(hole, 0.014).flipped(), "black")
        hr = hub_r or 0.45 * R
        b_.add(rev([(-back, hr), (min(0.055, 0.5 * xt), hr), (min(0.065, 0.55 * xt), 0.7 * hr), (min(0.065, 0.55 * xt), 0)], (0, 0, 0), (1, 0, 0)), "steel_dark")
        q = s.grid(np.linspace(0, 1, 7), np.linspace(0, 2 * np.pi, 25))                 # a dark core: nothing of the far wall's back shows through the cut-outs
        b_.add(Mesh((q.V + [back, 0, 0]) * [0.92, 0.86, 0.86] - [back - 0.001, 0, 0], q.F, q.N), "black")
    b_.add(Mesh(m.V, m.F, m.N), material)
    x0 = -back
    b_.add(rev([(x0 - 0.006, 0), (x0 - 0.006, R - 0.002), (x0 - 0.004, 1.012 * R), (x0 - 0.0005, 1.012 * R), (x0 + 0.0006, 0.998 * R), (x0 + 0.0006, 0)], (0, 0, 0), (1, 0, 0), na), "metal")
    return b_


def _clark(u, t):
    """(upper, lower) of a flat-faced blade section of thickness t at chord shares u: NACA thickness form pushed up onto its flat face."""
    y = 5 * t * (0.2969 * np.sqrt(u) - 0.126 * u - 0.3516 * u ** 2 + 0.2843 * u ** 3 - 0.1036 * u ** 4)
    return 1.72 * y, -0.28 * y


def _naca16(u, t):
    y = np.where(u < 0.5, 0.989665 * np.sqrt(u) - 0.23925 * u - 0.041 * u ** 2 - 0.5594 * u ** 3, 0.01 + 2.325 * (1 - u) - 3.42 * (1 - u) ** 2 + 1.46 * (1 - u) ** 3) * t
    v = np.clip(u, 1e-6, 1 - 1e-6)
    c = -0.035 * ((1 - v) * np.log(1 - v) + v * np.log(v))                                 # a = 1 mean line, design lift 0.44
    return c + y, c - y


THICK = [(0.05, 0.95), (0.12, 0.72), (0.20, 0.40), (0.30, 0.215), (0.45, 0.125), (0.60, 0.095), (0.75, 0.078), (0.90, 0.064), (1.0, 0.055)]      # t / c over r / R [inf: usual metal blades]
_TIPS = {"round": (0.55, 2.0, 0.04, 0.50), "square": (0.12, 3.0, 0.80, 0.50), "swept": (1.15, 2.1, 0.22, 0.93), "q": (0.30, 2.6, 0.45, 0.50)}      # length / chord, exponent, least chord share, share cut off the nose


def blade(R, chord_law, twist_law, section="clark", tip="round", r0=0.10, sweep=None, bands=(), material="prop_blade", back_material=None, axis_at=0.42, n=26, rows=26):
    """One blade in propeller axes, standing up along +z, turning clockwise seen from behind (leading edge toward starboard).
      R          tip radius (m); r0 = where the shank leaves the spinner (m)
      chord_law  [(r / R, chord m)]        twist_law  [(r / R, blade angle deg)] at the drawn pitch (fixed-pitch blades and constant-speed blades at fine pitch)
      section    'clark' (flat-faced metal blade) | 'naca16' | kernel.Airfoil        thickness follows the law THICK unless chord_law rows carry a third value t / c; from t / c 0.35 up the
                 section turns into the ellipse of the shank
      tip        'round' | 'square' | 'swept' (leading edge curving back) | 'q' (rounded square)                  sweep = [(r / R, m aft)] or None
      bands      [(r0 / R, r1 / R, material)] painted bands on both faces: ('prop_tip', 'blade_red', 'blade_white' ...)
      back_material   of the rear face (matt black on many metal blades), default = material
      axis_at    chord share that lies on the pitch axis;  n, rows = points round the section, sections
    -> Bag"""
    cl, tw = A([q[:2] for q in chord_law]), A(twist_law)
    ch, be = PchipInterpolator(cl[:, 0], cl[:, 1]), PchipInterpolator(tw[:, 0], tw[:, 1])
    lim = lambda f, T: (lambda x: f(np.clip(x, T[0, 0], T[-1, 0])))
    ch, be = lim(ch, cl), lim(be, tw)
    th = A([(q[0], q[2]) for q in chord_law]) if len(chord_law[0]) > 2 else A(THICK)
    tc = lim(PchipInterpolator(th[:, 0], th[:, 1]), th)
    sw = lim(PchipInterpolator(*A(sweep).T), A(sweep)) if sweep else (lambda x: 0.0 * x)
    la, pw, kmin, lam = _TIPS[tip]
    a = la * float(ch(1.0)) / R                                                          # length of the tip, share of R
    k = grid_count(rows, 14)
    x0 = r0 / R
    q = np.sin(np.linspace(0, 1, max(6, k // 3)) * np.pi / 2)
    x = np.unique(np.round(np.r_[np.linspace(x0, x0 + 0.35 * (1 - x0), k // 3), np.linspace(x0 + 0.35 * (1 - x0), 1 - a, k // 2), 1 - a + a * q, [v for b in bands for v in b[:2] if x0 < v < 1]], 5))
    f = np.maximum(np.clip(1 - np.clip((x - 1 + a) / a, 0, 1) ** pw, 0, 1) ** (1 / pw), kmin)
    m = grid_count(n, 14) // 2
    u = 0.5 * (1 - np.cos(np.linspace(0, np.pi, m + 1)))
    c0, t0, b0 = ch(x), tc(x), np.radians(be(x))
    P = []
    for i in range(len(x)):
        t = t0[i]
        if section == "clark":
            up, lo = _clark(u, t)
        elif section == "naca16":
            up, lo = _naca16(u, t)
        else:
            up, lo = section.upper(u), section.lower(u)
            g = t / max(float(np.max(up - lo)), 1e-6)
            up, lo = up * g, lo * g
        w = np.clip((t - 0.22) / 0.35, 0, 1)                                              # toward the round shank
        w = w * w * (3 - 2 * w)
        el = 0.5 * t * np.sqrt(np.maximum(1 - (2 * u - 1) ** 2, 0))
        te = 0.0010 / c0[i]                                                              # the trailing edge is 2 mm thick
        up, lo = (1 - w) * (up + te * u) + w * el, (1 - w) * (lo - te * u) - w * el
        ax = axis_at * (1 - w) + 0.5 * w
        cut_ = (1 - f[i]) * c0[i]
        nose, c = ax * c0[i] - lam * cut_, f[i] * c0[i]
        kt = max(f[i], 0.30) if tip != "round" else max(f[i], 0.10)
        s = np.r_[nose - u[::-1] * c, nose - u[1:] * c] - float(sw(x[i]))
        h = np.r_[lo[::-1], up[1:]] * c0[i] * kt
        cb, sb = np.cos(b0[i]), np.sin(b0[i])
        P.append(np.stack([s * sb + h * cb, -s * cb + h * sb, np.full(2 * m + 1, x[i] * R)], 1))
    P = A(P)
    from .kernel import grid_normals
    N = grid_normals(P)
    j = (len(x) // 2, m + m // 2)
    if N[j] @ A(np.cos(b0[j[0]]), np.sin(b0[j[0]]), 0) < 0:
        N = -N
    b = Bag()
    e = np.unique(np.r_[x0, [v for q_ in bands for v in np.clip(q_[:2], x0, 1)], 1.0].round(5))
    for lo_, hi_ in zip(e[:-1], e[1:]):
        i = np.nonzero((x >= lo_ - 1e-9) & (x <= hi_ + 1e-9))[0]
        if len(i) < 2:
            continue
        mid = 0.5 * (lo_ + hi_)
        mt = next((q_[2] for q_ in bands if min(q_[:2]) < mid < max(q_[:2])), None)
        fr, bk = mt or material, mt or back_material or material
        b.add(_grid(P[i][:, :m + 1], N[i][:, :m + 1], False), bk).add(_grid(P[i][:, m:], N[i][:, m:], False), fr)
        E = P[i][:, [-1, 0]]                                                             # trailing edge
        nt = unit(P[i][:, -2] + P[i][:, 1] - P[i][:, -1] - P[i][:, 0])
        b.add(_grid(E, np.repeat(-nt[:, None], 2, 1), False), fr)
    last = next((q_[2] for q_ in bands if max(q_[:2]) >= 0.999), material)
    end = lambda Q, z: _grid(A([Q[m::-1], Q[m:]]), np.broadcast_to(A(0, 0, z), (2, m + 1, 3)), False)      # lower against upper side
    return b.add(end(P[-1], 1.0), last).add(end(P[0], -1.0), material)


def propeller(n, hub, axis=(-1.0, 0.0, 0.0), spinner=None, blade=None, pitch="fixed", feather=0.0, reverse=0.0, rpm=None, azimuth=0.0):
    """Assemble a propeller: hub = centre (x, y, z), axis = thrust direction (forward), spinner and blade = Bags of the two functions above; blade k stands at
    azimuth + 360 (k - 1) / n degrees clockwise from straight up.  The spinner's cut-outs count from straight up: it is turned by the azimuth too.
      pitch 'fixed'     the blades get kind 'pitch' with feather = reverse = 0: still, but known as blades (blurred disc; design 2.2)
      pitch 'constant'  feather, reverse = limits in degrees from the drawn blade angle, + = coarser: feather > 0, reverse <= 0
    -> [Part propeller (kind 'spin', axis), Part blade_1 .. blade_n (children, kind 'pitch', axis = outward along the blade)]"""
    if pitch not in ("fixed", "constant"):
        raise ValueError(f"propeller: pitch {pitch!r}")
    H, f = A(hub), u1(axis)
    up = u1(A(0, 0, 1.0) - f[2] * f)
    M = np.eye(4)
    M[:3, 0], M[:3, 1], M[:3, 2], M[:3, 3] = f, np.cross(up, f), up, H
    turn = lambda q: rotation_about(f, np.radians(q), H) @ M
    fe, rv = (0.0, 0.0) if pitch == "fixed" else (float(feather), float(reverse))
    out = [new_part("propeller", pivot("spin", H, f, blades=int(n), **({} if rpm is None else {"rpm": float(rpm)})))]
    if spinner is not None:
        out[0].take(spinner.moved(turn(azimuth)))
    if blade is not None:
        for k in range(int(n)):
            T = turn(azimuth + 360.0 * k / n)
            out.append(new_part(f"blade_{k + 1}", pivot("pitch", H, T[:3, 2], feather=fe, reverse=rv)).take(blade.moved(T)))
    return out


# ------------------------------------------------------------------------------------------------ cowl
def _hole_lip(hole, r, d, depth, flare=0.0, k=4, h=0.009):
    """Rounded lip and duct of an opening: from the rim of the cut-out piece `hole`, a roll of radius r into it, then `depth` metres along d, `flare` wider at the end.  The first row laps
    10 mm under the skin (with 4 mm the simplifier opened slits there in L1), so the lip can have its own, even points (h apart).  -> (lip, duct, last ring)"""
    from .kernel import boundary_loops
    lp = max(boundary_loops(hole), key=len)
    V, N = hole.V[lp], unit(hole.N[lp])
    q = np.r_[0, np.cumsum(np.linalg.norm(np.roll(V, -1, 0) - V, axis=1))]
    n = max(16, int(q[-1] / (h * (2 if fast() else 1))))
    t = np.linspace(0, q[-1], n, endpoint=False)
    V, N = (np.stack([np.interp(t, q, np.r_[M[:, i], M[0, i]]) for i in range(3)], 1) for M in (V, N))
    N = unit(N)
    tg = np.roll(V, -1, 0) - np.roll(V, 1, 0)
    s = unit(np.cross(N, tg))
    if np.sum(s * (V.mean(0) - V)) < 0:
        s = -s
    a = np.linspace(0, np.pi / 2, k + 1)
    L = V[None] + r * np.sin(a)[:, None, None] * s - r * (1 - np.cos(a))[:, None, None] * N
    nl = np.cos(a)[:, None, None] * N + np.sin(a)[:, None, None] * s
    L, nl = np.concatenate([(V - 0.0100 * s - 0.0025 * N)[None], L]), np.concatenate([nl[:1], nl])
    e = L[-1]
    d = u1(d)
    ce = e.mean(0)
    D = A([ce + (e - ce) * (1 + flare * w) + w * depth * d for w in (0.0, 0.3, 1.0)])
    return _grid(L, nl), _grid(D, np.broadcast_to(s, D.shape)), D[-1]


def _bowl(body, bowl, spinner_r, spinner_x, zh, front_line=None):
    """Nose bowl as a Surf over (q, t): q = 0 on the body's section `bowl` behind its front end, 1 on the round gap at the spinner.  front_line = [(x, z)] a joint that runs on the bowl: from 15 mm
    ahead of it back the bowl IS the body's section; what makes the round-over to inlets and spinner fades in over the 50 mm before that, so the joint does not wave across the nose."""
    xj = body.x0 + bowl
    xf = spinner_x if spinner_x is not None else body.x0
    line = None if front_line is None else A(sorted((float(z), float(x)) for x, z in front_line))

    def fn(uv):
        q, t = np.clip(uv[:, 0], 0, 1)[:, None], uv[:, 1]
        P0 = body.section(np.full(len(t), xj), t)
        P1 = body.section(np.full(len(t), xj + 0.004), t)
        T = unit(P0 - P1)
        r = np.stack([0 * t, P0[:, 1], P0[:, 2] - zh], 1)
        rn = np.linalg.norm(r, axis=1, keepdims=True)
        o = r / rn
        P3 = np.stack([np.full(len(t), xf), 0 * t, np.full(len(t), zh)], 1) + spinner_r * o
        # the skin's own line carried on to the front face hits it at the corner C: straight ahead for a full-bodied cowl, close to the gap where the cowl already runs down to the spinner (a raked chin);
        # there the round-over turns into a shallow S that leaves the gap almost level
        tan = np.clip(np.sum(-T * o, 1, keepdims=True) / np.maximum(-T[:, :1], 0.05), 0.0, 4.0)
        rc = np.maximum(rn - (xj - xf) * tan, np.minimum(spinner_r + 0.10 * (rn - spinner_r), rn))
        C = np.stack([np.full(len(t), xf), 0 * t, np.full(len(t), zh)], 1) + rc * o
        k = np.clip((tan - 0.7) / 0.6, 0, 1)
        k = k * k * (3 - 2 * k)
        B1, B2 = P0 + 0.72 * (C - P0), P3 + 0.66 * (C - P3) + k * A(0.42 * (xj - xf), 0, 0)
        v = 1 - q
        P = v ** 3 * P0 + 3 * v * v * q * B1 + 3 * v * q * q * B2 + q ** 3 * P3
        if line is not None:
            k = np.clip((P[:, 0] - np.interp(P[:, 2], line[:, 0], line[:, 1]) + 0.065) / 0.050, 0, 1)
            k = (k * k * (3 - 2 * k))[:, None]
            on = k[:, 0] > 0
            P[on] += k[on] * (body.section(np.clip(P[on, 0], body.x0, body.x1), t[on]) - P[on])
        return P
    s = Surf(fn, ulim=(0.0, 1.0), du=1e-4, dv=1e-4)
    if s.N(A([[0.8, 0.25]]))[0, 0] > 0:
        s.sign = -1.0
    return s, xj, xf


def cowling(body, inlets=(), chin=None, exhaust=(), louvres=(), bowl=0.10, spinner_r=0.0, spinner_x=None, split_z=None, x_back=None, flaps=(), fasteners=True, spinner_z=None, lamps=(),
            lip=0.014, step=0.035, around=152, fastener_pitch=0.11, material="livery_side", engine=True, back_line=None, front_line=None, screens=()):
    """Cowl of a piston single: `body` is a Body with an 'open' front end (the front face of the cowl); this function makes the skin of its first part, from the front to x_back (None = the whole body).
    Give the caller's fuselage skin the rest: body.skin(x0=x_back, around=the same).  The front is closed by a lofted nose bowl: the first `bowl` metres of the body are replaced by a round-over
    onto the front face, with a round gap of spinner_r at the spinner back plate spinner_x (None: the body's front end), centred at height spinner_z (None: the widest line there).
      inlets    [Outline in front view (y, z)] cooling inlets cut through the bowl, lips rounded by `lip` (m), dark ducts with a cylinder hint behind them (engine); a wall of 7 mm stays
                to the gap round the spinner
      engine    True: a flat engine, the barrels lie across and their fins stand upright; 'inline': upright barrels with level fins; False: empty ducts
      chin      dict(outline=Outline (y, z), x=(x0, x1), screen=True) induction scoop below, its mouth at x0, running out into the keel at x1; without x: a screened opening flush in the bowl; or None
      exhaust   [dict(p=(x, y, z), d=(dx, dy, dz), r=, L=[, cut=])] stubs, through an oval cut-out
      louvres   [dict(x=, z=, side=, n=, size=(L, H), pitch=)] stamped louvres; flaps = [(x0, x1, y0, y1[, deg])] cooling exits at the belly: the panel stands open by deg (12), hinged in front
      lamps     [dict(y=, z=, r=[, kind=, src=])] landing or taxi lamps behind round windows in the bowl
      split_z   height of the upper / lower cowl joint (seam and fastener row), a number or [(x, z), ...] where it slopes; x_back = station of the rear edge (seam)
      back_line [(x, z)] the rear edge of the cowl in side view where it is not a straight cut at x_back (a stepped firewall joint), z rising or falling all the way: the seam and its fasteners follow it
      front_line   the same for the joint of the nose bowl, every point of it ahead of the end of the bowl (body.x0 + bowl): the seam then runs on the bowl, a smooth shape with no edge at its end
      screens      [Outline in front view (y, z)] screened air openings in the skin behind the bowl, on the part of it that looks forward (an induction inlet low in a raked chin): recess, dark floor, bars
    -> [Part cowling (livery_side), Part exhaust] (the second only with exhaust stubs)"""
    x1 = body.x1 if x_back is None else float(x_back)
    zh = float(body.z_mw(body.x0 + bowl)) if spinner_z is None else float(spinner_z)
    S, xj, xf = _bowl(body, bowl, max(spinner_r, 0.02), spinner_x, zh, front_line)
    out, ex = new_part("cowling"), Bag()
    # ---- skin behind the bowl
    ops = []
    for i, e in enumerate(exhaust):
        p, d, r = A(e["p"]), u1(e["d"]), e["r"] + 0.012

        def f(P, p=p, d=d, r=r, L=e["L"]):
            v = P - p
            a = v @ d
            return np.where((a > -0.05) & (a < L + 0.1), np.linalg.norm(v - a[:, None] * d, axis=1) - r, 1.0)
        ops.append(Opening(f"exhaust{i}", body.metric(f), 0.010))
    for i, q in enumerate(flaps):
        o = Outline.rrect(0.5 * (q[0] + q[1]), 0.5 * (q[2] + q[3]), 0.5 * (q[1] - q[0]), 0.5 * (q[3] - q[2]), 0.012)
        zm = float(body.z_mw(q[0]))
        ops.append(Opening(f"flap{i}", body.metric(lambda P, o=o, zm=zm: np.where(P[:, 2] < zm, o.sdf(P[:, 0], P[:, 1]), 1.0)), 0.015))
    for i, o in enumerate(screens):
        ops.append(Opening(f"screen{i}", body.metric(lambda P, o=o: np.where((P[:, 0] < xj + 0.45 * (x1 - xj)) & (P[:, 2] < zh), o.sdf(P[:, 1], P[:, 2]), 1.0)), 0.010))
    pcs = body.skin(ops, step=step, around=around, x0=xj, x1=x1)
    out.add(Mesh(pcs["skin"].V, pcs["skin"].F, pcs["skin"].N), material)
    for i, _ in enumerate(exhaust):
        if pcs.get(f"exhaust{i}") is not None:
            out.add(rim(pcs[f"exhaust{i}"], 0.020).flipped(), "black")
            q = pcs[f"exhaust{i}"]
            q = body.finish(Mesh(q.V, q.F, q.N, q.UV), -0.020)
            out.add(Mesh(q.V, q.F, q.N), "black")                                       # dark behind the pipe
    for i, q in enumerate(flaps):
        h = pcs.get(f"flap{i}")
        if h is None:
            continue
        out.add(rim(h, 0.060).flipped(), "inlet_dark")
        zt = float(h.V[:, 2].max()) + 0.030
        out.add(rbox([0.5 * (q[0] + q[1]), 0.5 * (q[2] + q[3]), zt], (1.05 * (q[1] - q[0]), 1.05 * (q[3] - q[2]), 0.01), 0.002, None, 1), "inlet_dark")
        j = int(np.argmin(h.V[:, 0]))
        M = rotation_about((0, 1, 0), np.radians(q[4] if len(q) > 4 else 12.0), h.V[j])
        for g, mt in ((Mesh(h.V, h.F, h.N), material), (rim(h, 0.004), material), (body.finish(Mesh(h.V, h.F, h.N, h.UV), -0.004).flipped(), "gear_bay")):
            out.add(Mesh(g.V, g.F, g.N).transformed(M), mt)
    def screen(h, o, r):
        """Lip, recess and bars of a screened opening whose cut-out piece is h."""
        l_, du, ring = _hole_lip(h, r, (1.0, 0, 0), 0.020)
        out.add(l_, material).add(du, "black").add(fan(ring, (-1, 0, 0)), "black")
        fit = np.linalg.lstsq(np.c_[np.ones(len(ring)), ring[:, 1:]], ring[:, 0], rcond=None)[0]             # the bars lie in the plane of the recess
        at = lambda y, z: A(fit @ [1.0, y, z] - 0.0035, y, z)
        (y0, z0), (y1, z1) = o.lo, o.hi
        ny, nz = max(4, int(round((y1 - y0) / 0.014))), max(3, int(round((z1 - z0) / 0.014)))
        for k in range(1, ny):
            y = y0 + (y1 - y0) * k / ny
            out.add(rod(at(y, z0 + 0.003), at(y, z1 - 0.003), 0.0010, edge=0, n=6), "steel_dark")
        for k in range(1, nz):
            z = z0 + (z1 - z0) * k / nz
            out.add(rod(at(y0 + 0.003, z) - [0.002, 0, 0], at(y1 - 0.003, z) - [0.002, 0, 0], 0.0010, edge=0, n=6), "steel_dark")
    for i, o in enumerate(screens):
        if pcs.get(f"screen{i}") is None:
            raise ValueError(f"cowling: the screen round y {o.mid[0]:.3f}, z {o.mid[1]:.3f} lies off the skin behind the nose bowl")
        screen(pcs[f"screen{i}"], o, 0.004)
    # ---- bowl with its inlets and lamps
    holes = [("inlet", o, lip, o.sdf) for o in inlets]
    if chin and not chin.get("x"):
        holes.append(("screen", chin["outline"], 0.004, chin["outline"].sdf))
    pts = []
    for la in lamps:
        uv = drop(S, [(la["y"], la["z"])], "front", -1)
        P, N = S.P(uv)[0], S.N(uv)[0]
        pts.append((la, P, N))
    ts = np.linspace(0, 1, grid_count(around) + 1)
    m = S.grid(np.linspace(0, 1, grid_count(15)), ts)
    metr = []
    for kind, o, r, sdf in holes:
        # an inlet beside the spinner keeps a 7 mm wall to the gap: its side there follows the circle
        metr.append(S.metric(lambda P, sdf=sdf, r=r: rounded_and(sdf(P[:, 1], P[:, 2]) - r, max(spinner_r, 0.02) + 0.007 - np.hypot(P[:, 1], P[:, 2] - zh), 0.010)))
    for la, P0, N0 in pts:
        metr.append(lambda P, uv, P0=P0, r=la["r"]: np.linalg.norm(P - P0, axis=1) - 1.03 * r)
    m = refine(S, m, [(g, 0.015 * (1.6 if fast() else 1)) for g in metr], levels=5, sag=0.0004 * (2.5 if fast() else 1), sag_levels=2)
    pieces = []
    for g in metr:
        h, m = cut(S, m, g)
        pieces.append(h)
    out.add(Mesh(m.V, m.F, m.N), material)
    for (kind, o, r, _), h in zip(holes, pieces):
        if h is None or h.UV[:, 0].min() < 0.005:
            raise ValueError(f"cowling: the {kind} round y {o.mid[0]:.3f}, z {o.mid[1]:.3f} " + ("lies off the nose bowl" if h is None else "reaches the rear edge of the nose bowl: make `bowl` deeper"))
        if kind == "screen":
            screen(h, o, r)
            continue
        l_, du, ring = _hole_lip(h, r, (1.0, 0, 0), 0.13, 0.04)
        out.add(l_, material).add(du, "inlet_dark").add(fan(ring, (-1, 0, 0)), "inlet_dark")
        if engine:                                                                       # a finned cylinder head across the duct
            k = 0 if engine == "inline" else 1                                           # the barrel's axis: 0 upright, 1 across (its fins are plates square to it)
            x0, w, lo, hi, c = float(ring[:, 0].mean()) - 0.075, o.pts[:, ::-1] if k else o.pts, *((o.lo[::-1], o.hi[::-1]) if k else (o.lo, o.hi)), 0.5 * (o.lo + o.hi)
            at = lambda v, u: A(x0 + 0.045, *((u, v) if k else (v, u)))                   # u along the barrel, v across it
            for u in np.arange(lo[1] + 0.010, hi[1] - 0.004, 0.016 * (2 if fast() else 1)):
                on = [w[i, 0] + (w[i - 1, 0] - w[i, 0]) * (u - w[i, 1]) / (w[i - 1, 1] - w[i, 1]) for i in range(len(w)) if (w[i, 1] - u) * (w[i - 1, 1] - u) < 0]
                if len(on) > 1:
                    s = max(on) - min(on) - 0.004
                    out.add(box(at(0.5 * (min(on) + max(on)), u), (0.055, 0.0035, s) if k else (0.055, s, 0.0035)), "vent_dark")
            m_ = float(c[1] if k else c[0])
            out.add(rod(at(m_, lo[1] + 0.004), at(m_, hi[1] - 0.004), min(0.045, 0.30 * (hi - lo)[0]), cap=False, n=20), "steel_dark")
    for (la, P0, N0), h in zip(pts, pieces[len(holes):]):
        g = landing_lamp(P0 - 0.002 * N0, N0, la.get("kind", "landR"), la["r"], "flush", src=la.get("src", "[inf] behind the cowl"))
        out.take(g)
    # ---- the gap round the spinner
    gap = S.P(np.stack([np.ones(len(ts) - 1), ts[:-1]], 1))
    c0 = A(xf, 0, zh)
    o = unit(gap - c0)
    out.add(_grid(A([gap, gap + [0.025, 0, 0]]), A([-o, -o])), "black").add(fan(gap + [0.025, 0, 0], (-1, 0, 0)), "black")
    # ---- induction scoop
    if chin and chin.get("x"):
        ol = chin["outline"]
        xa, xb = chin["x"]
        q = ol.pts
        s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(np.vstack([q, q[:1]]), axis=0), axis=1))]
        t = np.linspace(0, s[-1], (28 if fast() else 48) + 1)[:-1]
        q = np.stack([np.interp(t, s, np.r_[q[:, i], q[0, i]]) for i in (0, 1)], 1)
        ztop, zlow = ol.hi[1], ol.lo[1]
        keel = lambda x: np.where(x < xj, float(body.z_bot(xj)), body.z_bot(np.maximum(x, body.x0)))
        base = float(keel(np.array(xb))) + 0.012

        def scoop(uv):
            f, k = np.clip(uv[:, 0], 0, 1), np.mod(uv[:, 1], 1.0) * len(q)
            i = np.floor(k).astype(int) % len(q)
            w = (k - np.floor(k))[:, None]
            p = q[i] * (1 - w) + q[(i + 1) % len(q)] * w
            e = 0.5 - 0.5 * np.cos(np.pi * f)
            h = (p[:, 1] - ztop) / (ztop - zlow)                                         # 0 at the top edge, -1 at the lower
            zb = zlow + (base - zlow) * e
            zt = ztop + (base + 0.04 - ztop) * e
            return np.stack([xa + (xb - xa) * f, p[:, 0] * (1 - 0.25 * e), zt + h * (zt - zb)], 1)
        C = Surf(scoop, ulim=(0.0, 1.0), du=1e-3, dv=1e-3)
        if C.N(A([[0.2, np.argmin(q[:, 1]) / len(q)]]))[0, 2] > 0:
            C.sign = -1.0
        g = C.grid(np.linspace(0, 1, grid_count(18)), np.linspace(0, 1, len(q) + 1))

        def outside(P, uv):
            f = -body.implicit(P)
            fr = P[:, 0] < xj                                                            # ahead of the joint the bowl is the skin
            if fr.any():
                r, th, a = np.hypot(P[fr, 1], P[fr, 2] - zh), drop_t(P[fr]), np.linspace(0, 1, 33)
                Q = np.stack([S.P(np.stack([np.full(len(th), v), th], 1)) for v in a])     # the bowl's profile through the point: radius over station
                X, R, i = Q[..., 0], np.hypot(Q[..., 1], Q[..., 2] - zh), np.arange(len(th))
                x = np.clip(P[fr, 0], X[-1] + 1e-6, X[0] - 1e-6)
                j = np.clip(np.argmax(X < x, 0), 1, len(a) - 1)
                w = (X[j - 1, i] - x) / np.maximum(X[j - 1, i] - X[j, i], 1e-9)
                f[fr] = np.where(P[fr, 0] < X[-1], -0.02, R[j - 1, i] + w * (R[j, i] - R[j - 1, i]) - r)
            return f

        def drop_t(P):
            tt = np.linspace(0, 1, 721)
            B = body.section(np.full(721, xj), tt)
            an = np.unwrap(np.arctan2(B[:, 1], B[:, 2] - zh))
            v = np.arctan2(P[:, 1], P[:, 2] - zh)
            v = np.where(v < an[0], v + 2 * np.pi, v)
            return np.interp(v, an, tt)
        keep = cut(C, refine(C, g, [(outside, 0.015)], levels=3), outside)[0]           # `outside` < 0 where the scoop stands clear of the skin
        if keep is not None:
            out.add(Mesh(keep.V, keep.F, keep.N), material)
        mo = np.stack([np.full(len(q), xa), q[:, 0], q[:, 1]], 1)
        cm = mo.mean(0)
        sh = lambda w, x: cm + (mo - cm) * [1, w, w] + [x, 0, 0]
        no = unit((mo - cm) * [0, 1, 1])
        rl = 0.006
        ww = 1 - rl / (0.5 * float(min(ol.hi - ol.lo)))
        out.add(_grid(A([mo, sh(0.5 + 0.5 * ww, -0.0045), sh(ww, -0.001), sh(ww, 0.018)]), A([no, unit(no - [1.0, 0, 0]), unit(-no - [0.6, 0, 0]), -no])), material)
        out.add(fan(sh(ww, 0.018), (-1, 0, 0)), "black")
        if chin.get("screen", True):
            w, h = 0.5 * (ol.hi - ol.lo) * ww
            for k in range(1, 8):
                out.add(rbox([xa + 0.016, cm[1] - w + 2 * w * k / 8, cm[2]], (0.003, 0.003, 1.9 * h), 0.001, None, 1), "metal_dark")
            for k in range(1, 4):
                out.add(rbox([xa + 0.0155, cm[1], cm[2] - h + 2 * h * k / 4], (0.003, 1.9 * w, 0.003), 0.001, None, 1), "metal_dark")
    # ---- joints, fasteners, louvres
    ring = lambda x: np.stack([np.full(len(ts), x), ts], 1)

    def rear(ahead):
        """The rear edge as (x, t), `ahead` metres in front of it."""
        if back_line is None:
            return ring(x1 - ahead)
        q = A(sorted(((z, x) for x, z in back_line)))
        tt = np.linspace(0, 1, 721)
        x = np.full(721, x1)
        for _ in range(3):
            x = np.minimum(np.interp(body.section(x, tt)[:, 2], q[:, 0], q[:, 1]), x1)
        return np.stack([x - ahead, tt], 1)

    def front(aft):
        """The joint of the nose bowl as (q, t) on the bowl, `aft` metres behind it."""
        q = A(sorted(((z, x) for x, z in front_line)))
        tt, Q = np.linspace(0, 1, 721), np.linspace(0, 1, 60)
        G = np.stack([S.P(np.stack([np.full(721, v), tt], 1)) for v in Q])                         # x falls from the skin to the gap
        f = G[..., 0] - np.interp(G[..., 2], q[:, 0], q[:, 1]) - aft
        k = np.clip(np.argmax(f < 0, 0), 1, 59)
        i = np.arange(721)
        w = f[k - 1, i] / np.maximum(f[k - 1, i] - f[k, i], 1e-9)
        return np.stack([np.clip(Q[k - 1] + w * (Q[k] - Q[k - 1]), 0.0, 1.0), tt], 1)
    out.take(seam(body, ring(xj + 0.002)) if front_line is None else seam(S, front(0.0)), seam(body, rear(0.002)) if x1 < body.x1 - 1e-6 else None)
    fp, fn = [], []
    level = split_z is None or np.ndim(split_z) == 0
    zs = (lambda x: np.full(np.shape(x), split_z)) if level else (lambda x: np.interp(x, *A(split_z).T))
    if split_z is not None:
        xs = np.linspace(xj + (0.004 if front_line is None else -0.0005), x1 - 0.002, 60)               # (a stepped joint: the line on the bowl ends exactly here)
        ahead = {}
        if front_line is not None:                                                                  # ahead of the end of the bowl the joint runs on the bowl
            for sg in (-1, 1):
                fr = front(0.0)
                q0, tt = np.linspace(0, 1, 40), np.linspace(0.02, 0.48, 200)
                tt = tt if sg > 0 else 1 - tt
                Q = np.stack([S.P(np.stack([np.full(200, v), tt], 1)) for v in q0])
                Z = Q[..., 2] if level else Q[..., 2] - zs(Q[..., 0])
                t_ = np.array([np.interp(split_z if level else 0.0, *(lambda o: (Z[i][o], tt[o]))(np.argsort(Z[i]))) for i in range(40)])
                k = q0 <= np.interp(t_, fr[:, 1], fr[:, 0])
                if k.sum() > 2:
                    q, t_ = q0[k], t_[k]
                    e = float(np.interp(t_[-1], fr[:, 1], fr[:, 0]))                                         # and to the bowl's joint itself (it stopped up to a row of points short of it)
                    ahead[sg] = np.stack([q, t_], 1) if e < q[-1] + 1e-4 else np.vstack([np.stack([q, t_], 1), [e, t_[-1]]])
        for sg in (-1, 1):
            uv = np.stack([xs, body.t_of(xs, zs(xs), sg)], 1)
            out.take(seam_across((S, ahead[sg]), (body, uv)) if sg in ahead else seam(body, uv))
            k = max(2, int((x1 - xj) / fastener_pitch))
            xf_ = xj + (np.arange(k) + 0.5) * (x1 - xj) / k
            P, N = body.on_side(xf_, zs(xf_) + 0.016, sg)
            fp.append(P)
            fn.append(N)
    if fasteners:
        if x1 < body.x1 - 1e-6:
            tt = np.linspace(0, 1, max(8, int(2 * np.pi * float(body.half_w(x1)) / (1.4 * fastener_pitch))) + 1)[:-1]
            uv = np.stack([np.full(len(tt), x1 - 0.018), tt], 1) if back_line is None else rear(0.018)[np.round(tt * 720).astype(int)]
            P, N = body.surf.P(uv), body.surf.N(uv)
            up = np.ones(len(P), bool) if back_line is None or split_z is None else P[:, 2] > zs(P[:, 0]) + 0.03          # a stepped joint: the fasteners hold the upper half only
            fp.append(P[up])
            fn.append(N[up])
        if front_line is None:
            uv, F_ = np.stack([np.full(12, xj + 0.018), (np.arange(12) + 0.5) / 12], 1), body.surf
        else:
            uv, F_ = front(0.018)[np.round((np.arange(12) + 0.5) / 12 * 720).astype(int)], S
            uv = uv[S.P(uv)[:, 2] > zs(S.P(uv)[:, 0]) + 0.03] if split_z is not None else uv
        fp.append(F_.P(uv))
        fn.append(F_.N(uv))
    if fp and fasteners:
        out.take(screws(np.vstack(fp), np.vstack(fn), 0.0052))
    for q in louvres:
        P, N = body.on_side(q["x"], q["z"], q.get("side", 1))
        out.take(louvre(P, N, (1.0, 0, 0), q.get("n", 6), q.get("size", (0.05, 0.006)), q.get("pitch", 0.018), hood=material))
    for e in exhaust:
        ex.take(exhaust_stub(e["p"], e["d"], e["r"], e["L"], cut=e.get("cut", 0.0)))
    return [out] + ([new_part("exhaust").take(ex)] if exhaust else [])


def exhaust_stub(p, d, r, L, t=0.0035, cut=0.0, material="exhaust"):
    """Open pipe from p along d: radius r, length L, wall t (m), end cut slanted by `cut` degrees (the longer side on top); sooty inside.  -> Bag"""
    from .details import ring_axes
    p, a = A(p), u1(d)
    e1, e2 = ring_axes(a)
    n = nseg(r)
    th = np.linspace(0, 2 * np.pi, n, endpoint=False)
    er = np.cos(th)[:, None] * e1 + np.sin(th)[:, None] * e2
    end = L + np.tan(np.radians(cut)) * r * np.cos(th)
    row = lambda s, q: p + np.asarray(s)[..., None] * a + q * er
    b = Bag([(_grid(A([row(np.zeros(n), r), row(end - 0.012, r), row(end - 0.001, r + 0.0008), row(end, r)]), np.broadcast_to(er, (4, n, 3))), material)])
    b.add(_grid(A([row(end, r), row(end, r - t)]), np.broadcast_to(a, (2, n, 3))), material)
    b.add(_grid(A([row(end, r - t), row(end - 0.25 * L, r - t), row(np.zeros(n), r - t)]), np.broadcast_to(-er, (3, n, 3))), "exhaust_soot")
    return b.add(fan(row(np.full(n, 0.002), r - t), a), "exhaust_soot")
