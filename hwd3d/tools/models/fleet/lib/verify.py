"""
Checks of a built type (package A1; design 5.1, 5.2).  Each returns rows {check, want, got, delta, limit, unit, source, ok}; build.py prints them and writes them into the meta file,
test_fleet.mjs repeats the ones that matter on the packed file.  parts are in PARKED axes.  Allowed exceptions: types/<type>/checks.json {"<check>": "reason"}.

A type calls the ones that need its Body and Wing at the end of its build() and hands the rows to ctx.checks (build.py runs dimensions, ground_contact and clearances by itself):

    ctx.checks += verify.surface_travel(parts, P, body=B, att=ctx.att) + verify.gear_sweep(parts, P, B, wing=W, att=ctx.att) + verify.interior_inside(parts, B, ctx.att) + verify.planform_area(W, P)
"""
from __future__ import annotations

import numpy as np

from .assemble import _turned, measure_frame
from .params import V

GROUND_TOL, SIDE_TOL, SHOE_SHARE, ROTOR_CLEAR = 0.001, 0.010, 0.60, 0.15        # design 5.2; the last one [inf]
RIM = 0.012                                    # a surface moves inside its own cove: this much (m) next to its hinge line is not looked at


def row(check, want, got, limit, unit="m", source=""):
    """One result row; want None = reported only."""
    ok = None if want is None else bool(abs(float(got) - float(want)) <= float(limit))
    return {"check": check, "want": None if want is None else round(float(want), 4), "got": round(float(got), 4),
            "delta": None if want is None else round(float(got) - float(want), 4), "limit": None if want is None else round(float(limit), 4), "unit": unit, "source": source, "ok": ok}


def least(check, want, got, unit="m", source=""):
    """Row that holds when got >= want."""
    r = row(check, want, got, 0.0, unit, source)
    r["ok"] = bool(float(got) >= float(want) - 1e-9)
    r["rule"] = ">="
    return r


def dimensions(parts, P) -> list:
    """Measured frame against P.dims: length, span, height (parked), track, wheelbase, rotor, propeller diameter; limit = P.tolerance(v)."""
    f = measure_frame(parts, P)
    got = {"length": f.get("L"), "span": f.get("span"), "height": f.get("H"), "track": f.get("track"), "wheelbase": f.get("wheelbase")}
    want = {k: P.dims.get(k) for k in got}
    d = disc(parts, "propeller", "blade_")
    if d is not None and "dia" in P.power:
        got["propeller"], want["propeller"] = 2 * d[1], P.power["dia"]
    d = disc(parts, "rotor_main", "rblade_")
    if d is not None and "rotor" in P.dims:
        got["rotor"], want["rotor"] = 2 * d[1], P.dims["rotor"]
    for k, v in P.checks.items():                                         # extra ones: a key of the frame, or measured by the type and put into ctx.checks
        if isinstance(v, V) and k in f:
            got[k], want[k] = f[k], v
    out = []
    for key, g in got.items():
        v = want[key]
        if v is not None and g is not None:
            out.append(row(key, v, g, P.tolerance(v) if isinstance(v, V) else 0.01, source=P.facts.get(getattr(v, "fact", ""), {}).get("source") or "[inf]"))
    return out


# ------------------------------------------------------------------------------------------------ geometry of the part tree
def _verts(p):
    return np.vstack([m.V for m, _ in p.meshes]) if p.meshes else np.zeros((0, 3))


def disc(parts, hub, blades):
    """(hub centre, radius of the outermost blade point square to the axis, axis) of a propeller or rotor, or None."""
    by = {p.id: p for p in parts if p.lod != "L3"}
    h = by.get(hub)
    if h is None or not h.pivot:
        return None
    o, a = np.asarray(h.pivot["origin"], float), np.asarray(h.pivot["axis"], float)
    Vs = [_verts(p) for k, p in by.items() if (blades and k.startswith(blades)) or (not blades and k == hub)]
    Vs = [v for v in Vs if len(v)]
    if not Vs:
        return None
    q = np.vstack(Vs) - o
    if hub == "rotor_main":                                                 # the radius along a drooping blade
        return o, float(np.linalg.norm(q, axis=1).max()), a
    return o, float(np.linalg.norm(q - (q @ a)[:, None] * a, axis=1).max()), a


def _family(parts, pid):
    """Ids of a part and everything that hangs below it."""
    out, grown = {pid}, True
    while grown:
        more = {p.id for p in parts if p.parent in out and p.id not in out}
        out |= more
        grown = bool(more)
    return out


def ground_contact(parts) -> list:
    """All tyres on z = 0 within 1 mm, nothing else below it, left and right contacts symmetric within 10 mm; skids: shoes touch along at least 60 % of their length."""
    out, det = [], [p for p in parts if p.lod != "L3" and p.show != "air"]
    low_other = 9.0
    tyres = []
    for p in det:
        for m, mat in p.meshes:
            if mat.startswith("tire"):
                tyres.append(m.V)
            elif p.id != "skids" and m.nv:
                low_other = min(low_other, float(m.V[:, 2].min()))
    out.append(least("nothing below the ground", -GROUND_TOL, low_other))
    if tyres:
        V_ = np.vstack(tyres)
        mid = np.abs(V_[:, 1]) < 0.3
        ends = {}
        for k, s in (("main right", ~mid & (V_[:, 1] > 0)), ("main left", ~mid & (V_[:, 1] < 0)), ("nose", mid)):
            if s.any():
                q = V_[s]
                ends[k] = q[q[:, 2] < q[:, 2].min() + 0.004]
                out.append(row(f"tyre on the ground, {k}", 0.0, q[:, 2].min(), GROUND_TOL))
        if "main right" in ends and "main left" in ends:
            a, b = (0.5 * (ends[k].min(0) + ends[k].max(0)) for k in ("main right", "main left"))
            out.append(row("main contacts symmetric", 0.0, max(abs(a[0] - b[0]), abs(a[1] + b[1])), SIDE_TOL))
    sk = next((p for p in det if p.id == "skids"), None)
    if sk is not None:
        V_ = _verts(sk)
        out.append(row("skids on the ground", 0.0, V_[:, 2].min(), GROUND_TOL))
        for k, s in (("right", V_[:, 1] > 0), ("left", V_[:, 1] < 0)):
            q = V_[s]
            t = q[q[:, 2] < 0.12]
            on = q[q[:, 2] < 0.004]
            out.append(least(f"shoe contact share, {k}", SHOE_SHARE, np.ptp(on[:, 0]) / max(np.ptp(t[:, 0]), 1e-6) if len(on) else 0.0, "1"))
    return out


def clearances(parts, P) -> list:
    """Propeller and tail-rotor ground clearance, main-rotor tip height, tail height; main rotor at full droop above the boom (0.15 m [inf] unless a fact says more)."""
    out = []

    def want(key):
        v = P.dims.get(key)
        return (v, P.tolerance(v)) if v is not None else (None, 0)
    d = disc(parts, "propeller", "blade_")
    if d is not None:
        o, r, a = d
        low = float(o[2] - r * np.sqrt(max(1 - a[2] ** 2, 0.0)))
        v, t = want("prop_clearance")
        out.append(row("propeller ground clearance", v, low, t) if v is not None else least("propeller ground clearance", 0.05, low, source="[inf] must be clear of the ground"))
    d = disc(parts, "rotor_tail", "")
    if d is not None:
        o, r, a = d
        low = float(o[2] - r * np.sqrt(max(1 - a[2] ** 2, 0.0)))
        v, t = want("tail_rotor_clearance")
        out.append(row("tail rotor ground clearance", v, low, t) if v is not None else least("tail rotor ground clearance", 0.20, low, source="[inf] must be clear of the ground"))
    bl = [p for p in parts if p.lod != "L3" and p.id.startswith("rblade_")]
    if bl:
        B = np.vstack([_verts(p) for p in bl])
        hub = np.asarray(next(p for p in parts if p.id == "rotor_main").pivot["origin"], float)
        rad = np.hypot(B[:, 0] - hub[0], B[:, 1] - hub[1])
        tip = B[rad > 0.97 * rad.max()]
        out.append(row("main rotor tip height, stopped", *(lambda v: (v[0], tip[:, 2].min(), v[1]))(want("rotor_tip_height"))))
        # the blade's lower side at every radius against the highest point of the airframe under it
        q = np.linspace(0, rad.max() + 1e-6, 60)
        k = np.digitize(rad, q)
        low = np.full(61, np.inf)
        np.minimum.at(low, k, B[:, 2])
        low = np.where(np.isinf(low), np.interp(np.arange(61), np.nonzero(np.isfinite(low))[0], low[np.isfinite(low)]), low)
        A = [_verts(p) for p in parts if p.lod != "L3" and p.step not in ("rotor", "interior") and p.id not in ("mast", "mast_fairing") and p.meshes]
        A = np.vstack(A)
        ra = np.hypot(A[:, 0] - hub[0], A[:, 1] - hub[1])
        s = (ra > 0.4) & (ra < rad.max())
        out.append(least("main rotor above the airframe, at droop", float(P.dims.get("rotor_boom_clearance", ROTOR_CLEAR)), float((low[np.clip(np.digitize(ra[s], q), 0, 60)] - A[s, 2]).min())))
    tail = [p for p in parts if p.lod != "L3" and p.id in ("fuselage", "boom", "fin", "ventral_fin", "ventral_fin_R", "rudder")]
    if tail:
        A = np.vstack([_verts(p) for p in tail if p.meshes])
        aft = A[A[:, 0] > A[:, 0].max() - 0.12 * np.ptp(A[:, 0])]
        v, t = want("tail_clearance")
        out.append(row("tail height above the ground", v, aft[:, 2].min(), t))
    return out


# ------------------------------------------------------------------------------------------------ moving parts
def _field(solid, att):
    """implicit() of a Body or Wing for parked points (a Wing: both sides)."""
    lev = (lambda Q: att.level(Q)) if att is not None else (lambda Q: Q)
    if hasattr(solid, "pf"):
        return lambda Q: solid.implicit(np.abs(lev(Q) * [0, 1, 0]) + lev(Q) * [1, 0, 1])
    return lambda Q: solid.implicit(lev(Q))


def surface_travel(parts, P, body=None, att=None, depth=0.002) -> list:
    """Flaps at every setting and all surfaces at both limits: no vertex that was outside the body goes more than `depth` (m) into it, none into another part's moving surface next to it;
    + the travels as built, one row each (compared with the facts by P.check(), because pivots take the V)."""
    out = []
    by = {p.id: p for p in parts if p.lod != "L3"}
    f = _field(body, att) if body is not None else None
    for p in by.values():
        pv = p.pivot
        if not pv or pv["kind"] not in ("flap", "aileron", "elevator", "rudder") or not p.meshes:
            continue
        A = np.vstack([_verts(by[k]) for k in _family(parts, p.id) if k in by])
        angles = [(s, s / max(pv["max"], 1e-9)) for s in pv["settings"] if s] if pv["kind"] == "flap" else [(pv["range"][0], 0), (pv["range"][1], 0)]
        rest = f(A) if f else None
        worst, at = 0.0, 0.0
        o, a = np.asarray(pv["origin"]), np.asarray(pv["axis"])
        far = np.linalg.norm(np.cross(A - o, a), axis=1) > RIM + 0.03
        for deg, share in angles:
            Q = _turned(A, pv, deg)
            if pv.get("travel") is not None and pv["kind"] == "flap":
                Q = Q + share * np.asarray(pv["travel"], float)
            if f is not None:
                d = f(Q)
                s = far & (rest > 0) & (d < -depth)
                if s.any() and -d[s].min() > worst:
                    worst, at = float(-d[s].min()), deg
            low = float(Q[:, 2].min())
            if low < 0:
                out.append(least(f"{p.id} at {deg:g} deg above the ground", 0.0, low))
        if f is not None:
            out.append(row(f"{p.id} clears the body" + (f" (at {at:g} deg)" if worst else ""), 0.0, worst, depth))
    # flap against aileron: they share the trailing edge, so their gap at rest is what the ends have to keep
    for s in ("R", "L"):
        a, b = by.get(f"flap_{s}"), by.get(f"aileron_{s}")
        if a is not None and b is not None and a.meshes and b.meshes:
            ya, yb = np.abs(_verts(a)[:, 1]), np.abs(_verts(b)[:, 1])
            out.append(least(f"gap flap / aileron {s}", 0.002, float(yb.min() - ya.max())))
    return out


def gear_sweep(parts, P, body, wing=None, att=None, steps=24, wells=(), slack=0.004) -> list:
    """Gear from down to up: no vertex through a skin except the listed wells; stowed wheels under the upper skin.
      wells   [(solid, Outline in plan view (x, |y|) level axes)]: openings a leg may pass, solid = the Body or Wing they are cut in; the legs' own doors and braces are left out
    One row per leg and solid: the deepest vertex (m) that passes a skin outside its wells."""
    out = []
    by = {p.id: p for p in parts if p.lod != "L3"}
    lev = att.level if att is not None else (lambda Q: Q)
    solids = [("body", body)] + ([("wing", wing)] if wing is not None else [])
    for p in by.values():
        if not p.pivot or p.pivot["kind"] != "gear":
            continue
        A = np.vstack([_verts(by[k]) for k in _family(parts, p.id) if k in by and by[k].pivot and by[k].pivot["kind"] in ("gear", "steer")])
        for name, solid in solids:
            mine = [o for s, o in wells if s is solid]
            f = _field(solid, None)
            before = f(lev(A))
            worst, at, inside0 = 0.0, 0.0, before < slack                         # what stands inside at the start (the trunnion) is not looked at
            for i in range(1, steps + 1):
                Q = lev(_turned(A, p.pivot, p.pivot["retract"] * i / steps))
                d = f(Q)
                cross = (d < -slack) & (before > 0) & ~inside0                      # a vertex that goes from outside to inside in this step: where does it pass?
                if cross.any():
                    q = Q[cross]
                    ok = np.zeros(len(q), bool)
                    for o in mine:
                        ok |= o.sdf(q[:, 0], np.abs(q[:, 1])) < 0.03
                    if (~ok).any() and -d[cross][~ok].min() > worst:
                        worst, at = float(-d[cross][~ok].min()), i / steps
                before = d
            out.append(row(f"{p.id} sweep through the {name}" + (f" (at {at:.2f} of its travel)" if worst else ""), 0.0, worst, slack))
            if name == "body" and mine:
                up = lev(_turned(A, p.pivot, p.pivot["retract"]))
                inb = up[(up[:, 0] > solid.x0) & (up[:, 0] < solid.x1)]
                top = inb[:, 2] - solid.z_top(inb[:, 0])
                out.append(least(f"{p.id} stowed under the upper skin", 0.01, float(-top.max()) if len(top) else 0.0))
    return out


def interior_inside(parts, body, att, margin=0.0) -> list:
    """Every interior vertex inside the body."""
    out = []
    for p in parts:
        if p.group != "Interior" or p.lod == "L3" or not p.meshes:
            continue
        d = float(_field(body, att)(_verts(p)).max())
        r = row(f"{p.id} inside the skin", 0.0, d + margin, 0.0)
        r["ok"], r["rule"] = bool(d <= -margin + 1e-4), "<="
        out.append(r)
    return out


def planform_area(wing, P) -> list:
    """Reference area of the planform against P.dims.wing_area (1 % where the type certificate prints it)."""
    v = P.dims.get("wing_area")
    a = wing.pf.area()
    if v is None:
        return [row("wing area", None, a, 0, "m2")]
    f = P.facts.get(getattr(v, "fact", ""), {})
    lim = P.tolerance(v) if f.get("tol") is not None else (0.01 if getattr(v, "tag", "inf") == "obs" else 0.02) * float(v)
    return [row("wing area", v, a, lim, "m2", f.get("source") or "[inf]")]


def report(rows) -> str:
    """Text table of result rows."""
    out = []
    for r in rows:
        mark = "    " if r["ok"] is None else "ok  " if r["ok"] else "FAIL"
        if r["want"] is None:
            want = ""
        elif r.get("rule"):
            want = f"{r['rule']} {r['want']:9.3f}"
        else:
            want = f"want {r['want']:9.3f}  limit {r['limit']:7.3f}  delta {1000 * r['delta']:+8.1f} mm" if r["unit"] == "m" else f"want {r['want']}  delta {r['delta']}"
        out.append(f"  {mark} {r['check']:52s} got {r['got']:9.3f} {r['unit']:3s} {want}")
    return "\n".join(out)


def failed(rows, allowed=None) -> list:
    """Names of the failed checks that types/<type>/checks.json does not excuse (a name there may be the beginning of a check's)."""
    return [r["check"] for r in rows if r["ok"] is False and not any(r["check"].startswith(k) for k in (allowed or {}))]
