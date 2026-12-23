"""
Jet nacelle on a pylon (package A2; seed: sf50_nacelle.py:108-141, :228-252).  LEVEL axes, right engine.  The left one is built by build('L'), not mirrored: both fans turn the
same way (design 2.2: fan_L, fan_R, kind 'spin').

    n = Nacelle(axis_p, axis_d, stations=[(s, r)], lip=dict(...), duct=dict(...), fan=dict(...), nozzle=dict(...))
    parts += n.build('R') + n.build('L') + [pylon(n, body, ..., side='R'), pylon(n, body, ..., side='L')]

Cowl parameters: s = metres behind the inlet highlight along the engine axis; angle = 0 on top, 90 outboard, 180 below (the cowl Surf takes it as a share of a turn, like t of a Body).
"""
from __future__ import annotations
import numpy as np
from scipy.interpolate import PchipInterpolator

from .kernel import Mesh, fast, grid_count, grid_step
from .assemble import new_part, pivot
from .body import SmoothLine
from .surf import Surf, cut, refine, unit
from .details import A, _grid, aero_loop, axes_of, fan, fin_plate, rev, strip_on, surface, u1


class Nacelle:
    """Nacelle(axis_p, axis_d, stations, lip, duct, fan, nozzle, squash=None, scoop=None)
      axis_p     a point on the engine axis of the RIGHT engine: the centre of the inlet highlight      axis_d  direction of thrust (forward, about -x)
      stations   [(s, r)] outer cowl radius at s metres behind the highlight, from the lip's outer end to the nozzle exit
      squash     [(s, share of width, share of upper height, share of lower height, exponent)] where the cowl is not round, or None
      lip        dict(r=highlight radius, throat=radius, x=(outer end, inner end) metres behind the highlight, material='inlet_lip')
      duct       dict(x=fan face behind the highlight, r=radius there[, material='inlet_dark'])
      fan        dict(n=blades, r=tip radius, hub=radius, spiral=True, turn='cw' | 'ccw' seen from behind)
      nozzle     dict(x=(core exit, bypass exit), r=(core, bypass), plug=(radius, length), kind='separate' | 'mixed', material='exhaust'[, lobes=12])
                 'separate': core nozzle and plug inside the annular bypass nozzle; 'mixed': one nozzle (r bypass) with a lobed mixer (r core) and the plug inside
      scoop      [dict(at=(s, angle deg from the top), size=(L, W, H))] cooling scoops; W under a third of H = a drain mast
    .surf = Surf of the outer cowl over (s, share of a turn), .on_skin(s, angle deg from the top, outboard +) -> (P, N)"""

    def __init__(self, axis_p, axis_d, stations, lip, duct, fan, nozzle, squash=None, scoop=()):
        self.p, self.d = A(axis_p), u1(axis_d)
        t = self.stations = A(stations)
        self.s0, self.s1 = float(t[0, 0]), float(t[-1, 0])
        self.radius = SmoothLine(t, self.s0, self.s1, ("open", "open"))
        self.lip, self.duct, self.fan, self.nozzle, self.scoop = dict(lip), dict(duct), dict(fan), dict(nozzle), tuple(scoop or ())
        if squash is None:
            squash = [(self.s0, 1.0, 1.0, 1.0, 2.0), (self.s1, 1.0, 1.0, 1.0, 2.0)]
        q = A(squash)
        self._sq = [PchipInterpolator(q[:, 0], q[:, k]) for k in range(1, 5)]
        self._qlim = (q[0, 0], q[-1, 0])
        if self.s0 - self.lip["x"][0] > 1e-6 or self.lip["x"][0] - self.s0 > 1e-6:
            raise ValueError(f"Nacelle: the cowl starts at s = {self.s0}, the lip's outer end is at {self.lip['x'][0]}")
        self.surf = self._cowl("R")

    # ---------------------------------------------------------------- frame and shape
    def _axes(self, side):
        m = A(1.0, 1.0 if side == "R" else -1.0, 1.0)
        f = self.d * m
        u = u1(A(0, 0, 1.0) - f[2] * f)
        o = np.cross(f, u)
        return self.p * m, -f, u, o if o[1] * m[1] > 0 else -o

    def _put(self, s, t, r, share, side):
        """Points at (s, share of a turn t, radius r); share = how much of the cowl's squash applies there."""
        p, e, u, o = self._axes(side)
        s, t, r, share = np.broadcast_arrays(np.asarray(s, float), np.asarray(t, float), np.asarray(r, float), np.asarray(share, float))
        a = 2 * np.pi * t
        sn, cs = np.sin(a), np.cos(a)
        w, hu, hl, n = (f(np.clip(s, *self._qlim)) for f in self._sq)
        w, h, n = 1 + (w - 1) * share, 1 + (np.where(cs >= 0, hu, hl) - 1) * share, 2 + (n - 2) * share
        rho = (np.abs(sn) ** n + np.abs(cs) ** n) ** (-1 / n)
        return p + s[..., None] * e + (r * w * sn * rho)[..., None] * o + (r * h * cs * rho)[..., None] * u

    def _surface(self, fn, side, sign_at, outward):
        """Surf over (q, t) from fn(q) -> (s, r, squash share)."""
        S = Surf(lambda uv: self._put((q := fn(uv[:, 0]))[0], uv[:, 1], q[1], q[2], side), ulim=sign_at[1], du=2e-4, dv=1e-4)
        c = self._axes(side)
        P = A([[sign_at[0], 0.0]])
        if np.dot(S.N(P)[0], outward[0] * c[1] + outward[1] * c[2]) < 0:
            S.sign = -1.0
        return S

    def _cowl(self, side):
        return self._surface(lambda s: (s, self.radius(s), 1.0 + 0 * s), side, (0.5 * (self.s0 + self.s1), (self.s0, self.s1)), (0.0, 1.0))

    def _side_surf(self, side):
        return self.surf if side == "R" else self._cowl("L")

    def on_skin(self, s, angle, side="R"):
        """(P, N) on the outer cowl."""
        s, a = np.broadcast_arrays(np.asarray(s, float), np.asarray(angle, float) / 360.0)
        uv = np.stack([s.ravel(), a.ravel()], 1)
        S = self._side_surf(side)
        return S.P(uv).reshape(s.shape + (3,)), S.N(uv).reshape(s.shape + (3,))

    def implicit(self, P, side="R"):
        """< 0 inside the cowl (to trim the pylon), about metres near the skin."""
        p, e, u, o = self._axes(side)
        q = np.asarray(P, float) - p
        s, y, z = q @ e, q @ o, q @ u
        c = np.clip(s, self.s0, self.s1)
        R = self.radius(c)
        w, hu, hl, n = (f(np.clip(c, *self._qlim)) for f in self._sq)
        a, b = np.abs(y) / (R * w), np.abs(z) / (R * np.where(z >= 0, hu, hl))
        g = ((a ** n + b ** n) ** (1 / n) - 1) * R
        return np.maximum(g, np.maximum(self.s0 - s, s - self.s1))

    # ---------------------------------------------------------------- parts
    def build(self, side="R", openings=(), seams=(), step=0.035, around=96):
        """openings = [Opening] cut into the cowl (its field in the Surf's parameters); seams = [s] ring stations of panel lines, or (s0, s1, angle deg) lines along the cowl.
        -> [Part nacelle_<side> (livery_side cowl, lip, duct, nozzle), Part fan_<side> (kind 'spin')]"""
        out = new_part(f"nacelle_{side}")
        S = self._side_surf(side)
        pl = lambda m: None if m is None else Mesh(m.V, m.F, m.N)
        ts = np.linspace(0, 1, grid_count(around, 24) + 1)
        k = max(8, int(np.ceil((self.s1 - self.s0) / grid_step(step))))
        m = S.grid(np.linspace(self.s0, self.s1, k + 1), ts)
        if openings:
            m = refine(S, m, [(o.g, o.h) for o in openings], levels=5)
            for o in openings:
                h, m = cut(S, m, o.g)
                if h is not None:
                    from .surf import rim
                    out.add(rim(h, o.info.get("depth", 0.03)).flipped(), "inlet_dark")
        out.add(pl(m), "livery_side")
        # ---- lip: a curve from the cowl's front edge over the highlight into the throat
        L, D = self.lip, self.duct
        (xo, xi), rh, rt = L["x"], L["r"], L["throat"]
        Ro, dR = float(self.radius(xo)), float(self.radius(xo + 1e-3) - self.radius(xo)) / 1e-3
        dT = (D["r"] - rt) / max(D["x"] - xi, 1e-3) * 0.15

        def lip(q):
            bez = lambda P, v: (1 - v)[:, None] ** 3 * P[0] + 3 * ((1 - v) ** 2 * v)[:, None] * P[1] + 3 * ((1 - v) * v ** 2)[:, None] * P[2] + v[:, None] ** 3 * P[3]
            ou = bez(A([[0, rh], [0, rh + 0.62 * (Ro - rh)], [xo * 0.45, Ro - dR * xo * 0.55], [xo, Ro]]), np.clip(q, 0, 1))
            inn = bez(A([[0, rh], [0, rh - 0.62 * (rh - rt)], [xi * 0.45, rt - dT * xi * 0.55], [xi, rt]]), np.clip(-q, 0, 1))
            c = np.where((q >= 0)[:, None], ou, inn)
            return c[:, 0], c[:, 1], 1.0 + 0 * q
        H = self._surface(lip, side, (0.6, (-1.0, 1.0)), (-0.2, 1.0))
        out.add(pl(H.grid(np.linspace(-1, 1, grid_count(23, 11)), ts)), L.get("material", "inlet_lip"))
        fd = PchipInterpolator([xi, xi + 0.35 * (D["x"] - xi), D["x"]], [rt, rt + 0.45 * (D["r"] - rt), D["r"]])
        ds = np.linspace(xi, D["x"] + 0.06, grid_count(11, 6))
        duct = self._surface(lambda s: (s, fd(np.minimum(s, D["x"])), np.clip(1 - (s - xi) / (0.9 * (D["x"] - xi)), 0, 1)), side, (0.5 * (xi + D["x"]), (xi, D["x"] + 0.06)), (0.0, -1.0))
        out.add(pl(duct.grid(ds, ts[::2] if len(ts) % 2 else ts)), D.get("material", "inlet_dark"))
        p, e, _, _ = self._axes(side)
        c = p + (D["x"] + 0.055) * e
        out.add(rev([(0, 0), (0, D["r"])], c, e, 48), "inlet_dark")                         # dark behind the blades
        # ---- nozzle
        self._nozzle(out, side, ts)
        # ---- scoops, drain masts, panel lines
        for q in self.scoop:
            (s, ang), (l_, w, h) = q["at"], q["size"]
            P, N = self.on_skin(s, ang, side)
            a, l, n = axes_of(N, e)
            if w < h / 3:
                out.add(fin_plate(P - 0.004 * n - 0.4 * l_ * a, n, a, h, l_, 0.8, 25, max(w / l_, 0.08), 14, 0.0), "livery_side")
                continue
            x = np.linspace(0, 1, 9)
            th = np.linspace(0, np.pi, 11)
            r = (np.abs(np.cos(th)) ** 2.6 + np.abs(np.sin(th)) ** 2.6) ** (-1 / 2.6)
            sh = 1 - x ** 1.8
            X = P + ((x - 0.5) * l_)[:, None, None] * a + (0.5 * w * (1 - 0.35 * x)[:, None] * np.cos(th) * r)[..., None] * l + ((h * sh)[:, None] * np.sin(th) * r - 0.003)[..., None] * n
            out.add(surface(X, False, n), "livery_side")
            In = X[0] + (X[0].mean(0) - X[0]) * 0.12 + 0.0 * a
            out.add(_grid(A([X[0], In]), np.broadcast_to(-a, (2, 11, 3)), False), "livery_side").add(fan(In + 0.012 * a, -a), "inlet_dark")
            out.add(_grid(A([In, In + 0.012 * a]), np.broadcast_to(unit(In.mean(0) - In), (2, 11, 3)), False), "inlet_dark")               # the walls between its mouth and the dark end (one saw the back of the cover there)
        for q in seams:
            uv = np.stack([np.full(len(ts), float(q)), ts], 1) if np.ndim(q) == 0 else np.stack([np.linspace(q[0], q[1], 40), np.full(40, q[2] / 360.0)], 1)
            out.add(strip_on(S, uv, 0.0034, 0.0006), "seam")
        return [out, self._fan(side)]

    def _nozzle(self, out, side, ts):
        Z = self.nozzle
        p, e, u, o = self._axes(side)
        xc, xb = Z["x"]
        rc, rb = Z["r"]
        mt = Z.get("material", "exhaust")
        s1, Re = self.s1, float(self.radius(self.s1))
        grid = lambda fn, q, sgn, at: self._surface(fn, side, (at, (q[0], q[-1])), (0.0, sgn)).grid(q, ts)
        pl = lambda m: Mesh(m.V, m.F, m.N)
        # trailing edge of the cowl (or the metal nozzle ring that goes on behind it) and the wall inside
        end = max(xb, s1)
        if xb > s1 + 1e-3:
            f = lambda s: (s, Re + (rb + 0.004 - Re) * ((s - s1) / (xb - s1)), np.clip(1 - (s - s1) / (xb - s1), 0, 1))
            out.add(pl(grid(f, np.linspace(s1, xb, 5), 1.0, 0.5 * (s1 + xb))), mt)
        ro, sq = (rb + 0.004, 0.0) if xb > s1 + 1e-3 else (Re, 1.0)
        edge = lambda q: (np.full_like(q, end), ro + (rb - ro) * q, sq * (1 - q))
        E = self._surface(edge, side, (0.5, (0.0, 1.0)), (1.0, 0.0))
        out.add(pl(E.grid([0.0, 1.0], ts)), mt)
        dp = min(0.55 * (s1 - self.duct["x"]), 1.1 * rb)
        n = 48 if not fast() else 28
        ax = lambda pr, mat: out.add(rev(pr, p, e, n), mat)
        ax([(end, rb), (end - 0.05, rb + 0.004)], mt)
        ax([(end - 0.05, rb + 0.004), (end - 0.5 * dp, rb * 1.06), (end - dp, rb * 1.08)], "exhaust_soot")
        rp, lp = Z["plug"]
        if Z.get("kind", "separate") == "separate":
            x0 = end - 0.9 * dp
            rr = min(rb * 0.86, rc * 1.42)
            t = np.linspace(0, 1, 7)
            ax([(x0 + (xc - x0) * v, rr + (rc + 0.003 - rr) * v ** 1.4) for v in t], mt)           # core cowl
            ax([(xc, rc + 0.003), (xc, rc)], mt)
            ax([(xc, rc), (xc - 0.6 * rc, 1.03 * rc), (xc - 1.0 * rc, 1.03 * rc)], "exhaust_soot")
            ax([(x0, 0), (x0, rb * 1.08)][::-1], "inlet_dark")
            xp = xc - 0.45 * lp
            ax([(xc - 1.0 * rc, 1.03 * rc), (xc - 1.0 * rc, 0)], "exhaust_soot")
        else:
            xp = max(xc, end - 0.75 * dp)
            k = int(Z.get("lobes", 12))
            th = np.linspace(0, 2 * np.pi, (6 if fast() else 12) * k, endpoint=False)
            er = np.cos(th)[:, None] * u + np.sin(th)[:, None] * o
            x = np.linspace(0, 1, 5)
            q = np.clip(0.5 + 0.62 * np.cos(k * th), 0, 1)
            r = rc * (1.02 + (x[:, None] ** 1.5) * (0.62 * (min(0.92 * rb / rc, 1.6) - 1) * q * 1.6 - 0.30 * (1 - q)))
            P = p + (xp - 0.30 * dp + 0.35 * dp * x)[:, None, None] * e + r[..., None] * er
            out.add(surface(P, True, u), mt)
            ax([(end - dp, rb * 1.08), (end - dp, 0)], "exhaust_soot")
            xp -= 0.1 * lp
        v = np.linspace(0, 1, 8)
        ax([(xp - 0.5 * rp, 0.92 * rp)] + [(xp + lp * q, rp * (1 - q ** 1.7) if q < 1 else 0.0) for q in v[1:]], mt)      # plug

    def _fan(self, side):
        F, D = self.fan, self.duct
        p, e, u, _ = self._axes(side)
        c = p + D["x"] * e
        cw = F.get("turn", "cw") == "cw"
        axis = -e if cw else e                                                             # right-handed about this = the turning sense
        g = new_part(f"fan_{side}", pivot("spin", c, axis, blades=int(F["n"])))
        rt, rh, n = F["r"], F["hub"], int(F["n"])
        ch = np.clip(1.12 * 2 * np.pi * rt / n, 0.05, 0.48 * rt)                            # tip chord
        m, k = (5, 6) if fast() else (8, 8)
        rr = np.linspace(rh * 0.96, rt - 0.004, k)
        f = (rr - rr[0]) / (rr[-1] - rr[0])
        t = np.linspace(-0.5, 0.5, m)
        fr, bk = [], []
        for i in range(n):
            a0 = 2 * np.pi * i / n
            A_, B_, NA = [], [], []
            for r, q in zip(rr, f):
                st = np.radians(28 + 33 * q)                                               # stagger from the axis
                cc = ch * (0.72 + 0.28 * np.sin(np.pi * min(0.5 + 0.25 * q, 1)))
                cam = 0.10 * (1 - 0.75 * q) * cc * (1 - 4 * t ** 2)
                along = -t * cc                                                            # + = toward the leading edge
                fwd = along * np.cos(st) + cam * np.sin(st) - 0.02 * rt * np.sin(np.pi * q)
                tan = along * np.sin(st) - cam * np.cos(st)
                ang = a0 + tan / r
                er = np.cos(ang)[:, None] * u + np.sin(ang)[:, None] * np.cross(axis, u)
                th = 0.5 * cc * (0.075 - 0.045 * q) * np.sqrt(np.maximum(1 - 4 * t ** 2, 0)) + 0.0003
                s = np.cross(axis, er)                                                     # direction of motion
                nn = np.sin(st) * -e - np.cos(st) * s
                P = c - fwd[:, None] * e + r * er
                A_.append(P + th[:, None] * nn)
                B_.append(P - th[:, None] * nn)
                NA.append(nn)
            fr.append(surface(A(A_), False, NA[k // 2][m // 2]))
            bk.append(surface(A(B_), False, -NA[k // 2][m // 2]))
        g.add(Mesh.merge(fr + bk), "fan")
        L = 1.55 * rh                                                                      # spinner: a soft cone ahead of the blades
        v = np.linspace(0, 1, 10)
        prof = [(-L + L * q ** 1.45, rh * (1 - (1 - q ** 1.45) ** 1.55) ** (1 / 1.30)) for q in v] + [(0.03, rh)]
        g.add(rev(prof, c, e, 40 if not fast() else 24, crease=80), "metal_dark")
        if F.get("spiral", True):
            rf = PchipInterpolator(*A(prof[:-1]).T)
            q = np.linspace(0.16, 0.80, 28)
            s = -L + L * q ** 1.45
            a = 2 * np.pi * 1.15 * (q - 0.16) / 0.64 * (1 if cw else -1)
            er = np.cos(a)[:, None] * u + np.sin(a)[:, None] * np.cross(-e, u)
            r = rf(s)
            dr = (rf(np.minimum(s + 1e-3, 0)) - rf(s - 1e-3)) / (np.minimum(s + 1e-3, 0) - s + 1e-3)
            nn = unit(er - dr[:, None] * e)
            mer = unit(e + dr[:, None] * er)
            w = 0.045 * rh * (0.6 + 0.7 * np.sin(np.pi * np.linspace(0.05, 0.95, 28)))
            C = c + s[:, None] * e + r[:, None] * er + 0.0012 * nn
            g.add(_grid(A([C - w[:, None] * mer, C + w[:, None] * mer]), A([nn, nn]), False), "blade_white")
        return g


def engine(axis_p, axis_d, stations, lip, duct, fan, nozzle, squash=None, scoop=(), **kw):
    """Nacelle() with the lofted wide-chord fan of parts/fan.py in place of the flat paddles: blades from flow angles with a metal leading edge, a spinner whose platform hides the roots, an inlet barrel that is a
    cylinder over the depth of the blades and a dark end behind them.  Arguments as Nacelle, but
      fan    dict(dia=diameter inside the casing (m), n=blades, hub=hub / tip radius[, turn='cw' | 'ccw', solidity=1.22, stagger=61, camber=44, sweep=0.20, belly=0.08, lean=4, edge=0.030,
             nose='cone' | 'coniptical' | 'ellipse', nose_len=0.62, spiral=True, shroud=0, detail=2 (435 triangles a blade; 1: 141), blade='fan_dark' | 'fan', metal='titanium']): rotor(), blades() there
      duct   dict(x=fan face (middle of the blades) behind the highlight, r=0.5 dia): leave 0.12 to 0.2 fan diameters of duct on both sides for the depth of the blades
    -> parts.fan.Engine (a Nacelle: .build, .on_skin, .implicit, pylon() work as before)"""
    from parts.fan import Engine
    return Engine(axis_p, axis_d, stations, lip, duct, dict(fan), nozzle, squash, scoop, **kw)


def pylon(nacelle, body, chord, t, x0, z=None, sweep=0.0, side="R", fairing=0.04, z_nacelle=None, n=52, material="livery_side"):
    """Pylon between body and nacelle, ending on both skins: chord (m) or (at body, at nacelle), thickness t (m), leading edge at station x0 on the body, centre height z on the body (None = the
    nacelle axis), sweep (deg), fairing = fillet radius at both ends (m); z_nacelle = its height at the nacelle (None: the axis there).  -> Part pylon_<side> (livery_side)"""
    p, e, _, _ = nacelle._axes(side)
    sg = 1.0 if side == "R" else -1.0
    c0, c1 = chord if np.ndim(chord) else (chord, chord)
    ya = lambda x: float(p[1] + (x - p[0]) / e[0] * e[1])                                   # the engine axis at station x
    za = lambda x: float(p[2] + (x - p[0]) / e[0] * e[2])
    xm = x0 + 0.5 * c0
    zb = za(xm) if z is None else float(z)
    zn = za(xm) if z_nacelle is None else float(z_nacelle)
    yb = float(body.side_y(np.clip(xm, body.x0, body.x1), zb)) if zb < float(body.z_top(xm)) else 0.0
    y1 = abs(ya(xm))
    n = grid_count(n, 24)
    lp = aero_loop(4 * n, 1.0, 0.05)[::4]
    lp[:, 1] *= 0.5 / lp[:, 1].max()                                                       # thickness 1
    d = np.roll(lp, -1, 0) - np.roll(lp, 1, 0)
    w1 = np.maximum(y1 - yb, 0.05)

    def base(y, off):
        """Points of the unflared pylon at butt line y (n,), moved `off` metres outward in the plane of the section."""
        v = np.clip((y - yb) / w1, -0.5, 1.0)
        c = c0 + (c1 - c0) * v
        nn = unit(np.stack([-d[:, 1] * t, 0 * c, d[:, 0] * c], 1))                          # the loop runs over +z from the nose: its left side is outside
        P = np.stack([x0 + np.tan(np.radians(sweep)) * (y - yb) + lp[:, 0] * c, sg * y, zb + (zn - zb) * v + lp[:, 1] * t], 1)
        return P + np.asarray(off)[..., None] * nn

    def wall(field, a, b, off):
        """Butt line where the pylon's lines (outside at a) meet field = 0 toward b."""
        ys = np.linspace(a, b, 40)
        F = np.array([field(base(np.full(n, q), off)) for q in ys])
        ins = F < 0
        if not ins.any(0).all():
            raise ValueError("pylon: a part of the section passes over or under the body or the nacelle: move z, or make it thinner")
        k = np.maximum(np.argmax(ins, 0), 1)
        lo, hi = ys[k - 1], ys[k]
        for _ in range(30):
            m = 0.5 * (lo + hi)
            i = field(base(m, off)) < 0
            lo, hi = np.where(i, lo, m), np.where(i, m, hi)
        return 0.5 * (lo + hi)
    B, C = body.implicit, lambda q: nacelle.implicit(q, side)
    gap = np.linspace(0, y1 + 0.5, 200)
    mid = np.array([[xm, sg * q, zb + (zn - zb) * np.clip((q - yb) / w1, 0, 1)] for q in gap])
    free = gap[(B(mid) > 0) & (C(mid) > 0)]
    free = free[free < y1]
    if len(free) < 2:
        raise ValueError("pylon: body and nacelle leave no pylon between them")
    ym = 0.5 * (free[0] + free[-1])
    z0_, f = np.zeros(n), np.full(n, float(fairing))
    a0, a1, b0, b1 = wall(B, ym, 0.0, z0_), wall(B, ym, 0.0, f), wall(C, ym, y1, z0_), wall(C, ym, y1, f)
    th = np.radians(np.linspace(90, 0, 4 if fast() else 8))                                 # quarter circle from the wall (90) to the pylon (0)
    o, s_ = fairing * (1 - np.cos(th)), fairing * (1 - np.sin(th))
    rows, bury = [], 0.002
    room = np.maximum(b0 - a0, 1e-3)
    k = np.minimum(1.0, 0.48 * room / fairing)                                             # a pylon shorter than two fillets
    for q, h in zip(o, s_):
        rows.append(base(a0 + (a1 - a0) * q / fairing + h * k - (bury if h < 1e-6 else 0), np.full(n, q)))
    for v in ((0.5,) if fast() else (0.33, 0.67)):
        rows.append(base((a0 + fairing * k) * (1 - v) + (b0 - fairing * k) * v, z0_))
    for q, h in zip(o[::-1], s_[::-1]):
        rows.append(base(b0 + (b1 - b0) * q / fairing - h * k + (bury if h < 1e-6 else 0), np.full(n, q)))
    m = surface(A(rows), True, ("from", A(rows).reshape(-1, 3).mean(0)))
    return new_part(f"pylon_{side}").add(m, material)
