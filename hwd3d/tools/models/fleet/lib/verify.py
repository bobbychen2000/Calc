"""
Checks of a built type (package A1; design 5.1, 5.2).  Each returns rows {check, want, got, delta, limit, unit, source, ok}; build.py prints them and writes them into the meta file,
test_fleet.mjs repeats the ones that matter on the packed file.  parts are in PARKED axes.  Allowed exceptions: types/<type>/checks.json {"<check>": "reason"}.

A type calls the ones that need its Body and Wing at the end of its build() and hands the rows to ctx.checks (build.py runs dimensions, ground_contact and clearances by itself):

    ctx.checks += verify.movers_clear(parts, P) + verify.surface_travel(parts, P, body=B, att=ctx.att) + verify.gear_sweep(parts, P, B, wing=W, att=ctx.att) + verify.interior_inside(parts, B, ctx.att) + verify.planform_area(W, P)
                  + verify.lining_closed(parts, ctx.att)
                  + verify.pane_bulges(B, windshield)                                    (the Opening of a windshield that lies in the body's skin)
"""
from __future__ import annotations

import numpy as np

from .assemble import _side, _turned, levered, measure_frame, posed
from .params import V

GROUND_TOL, SIDE_TOL, SHOE_SHARE, ROTOR_CLEAR = 0.001, 0.010, 0.60, 0.15        # design 5.2; the last one [inf]
DROOP = 0.54                                   # share of its down travel at which a parked elevator hangs (js/aircraft/models.js elevatorDroop)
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
        head = _family(parts, "rotor_main")                                                    # fittings that turn with it are no airframe
        A = [_verts(p) for p in parts if p.lod != "L3" and p.step not in ("rotor", "interior") and p.id not in ("mast", "mast_fairing") and p.id not in head and p.meshes]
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


def soup(p) -> np.ndarray:
    """Triangles (n, 3, 3) of a part without its ribbons (seams and rivet strips float over a skin)."""
    T = [m.V[m.F] for m, mat in p.meshes if m.nf and not mat.startswith(("seam", "rivet_row"))]
    return np.concatenate(T) if T else np.zeros((0, 3, 3))


def crossings(X, Y, cell=0.06):
    """Where the edges of the triangles X (n, 3, 3) go through the triangles Y and the other way round -> (points (k, 3), depths (k,)): depth = how far the nearer end of the edge lies beyond the
    plane it went through (m), so two skins that merely touch give next to nothing."""
    pts, dep = [np.zeros((0, 3))], [np.zeros(0)]
    lo, hi = np.maximum(X.min((0, 1)), Y.min((0, 1))) - 1e-3, np.minimum(X.max((0, 1)), Y.max((0, 1))) + 1e-3
    near = lambda T: T[((T.max(1) >= lo) & (T.min(1) <= hi)).all(1)]
    X, Y = near(X), near(Y)
    if not len(X) or not len(Y):
        return pts[0], dep[0]
    for U, T in ((X, Y), (Y, X)):
        E = np.concatenate([U[:, [0, 1]], U[:, [1, 2]], U[:, [2, 0]]])
        E = E[((E.max(1) >= lo) & (E.min(1) <= hi)).all(1)]
        if not len(E):
            continue
        swap = (E[:, 0] * [1.0, 1.7, 2.9]).sum(1) > (E[:, 1] * [1.0, 1.7, 2.9]).sum(1)       # every edge once
        E[swap] = E[swap][:, ::-1]
        E = E[np.unique(np.round(E.reshape(-1, 6) * 2e4).astype(np.int64), axis=0, return_index=True)[1]]
        tl, th = T.min(1), T.max(1)
        key = np.floor(E.mean(1) / cell).astype(int)
        order = np.lexsort(key.T)
        for g in np.split(order, np.nonzero((np.diff(key[order], axis=0) != 0).any(1))[0] + 1):
            a, b = E[g, 0], E[g, 1]
            q = np.nonzero(((th >= np.minimum(a, b).min(0)) & (tl <= np.maximum(a, b).max(0))).all(1))[0]
            if not len(q):
                continue
            v0, e1, e2 = T[q, 0], T[q, 1] - T[q, 0], T[q, 2] - T[q, 0]
            d = (b - a)[:, None]
            h = np.cross(d, e2[None])
            det = np.sum(e1[None] * h, -1)
            ok = np.abs(det) > 1e-14
            inv = np.where(ok, 1.0 / np.where(ok, det, 1.0), 0.0)
            s_ = a[:, None] - v0[None]
            u = np.sum(s_ * h, -1) * inv
            c = np.cross(s_, e1[None])
            v, t = np.sum(d * c, -1) * inv, np.sum(e2[None] * c, -1) * inv
            i, j = np.nonzero(ok & (u >= 0) & (v >= 0) & (u + v <= 1) & (t >= 0) & (t <= 1))
            if len(i):
                n = np.cross(e1[j], e2[j])
                rise = np.abs(np.sum(n * (b - a)[i], 1)) / np.maximum(np.linalg.norm(n, axis=1), 1e-15)
                pts.append(a[i] + t[i, j][:, None] * (b - a)[i])
                dep.append(np.minimum(t[i, j], 1 - t[i, j]) * rise)
    return np.concatenate(pts), np.concatenate(dep)


def movers_clear(parts, P, depth=0.001) -> list:
    """Every moving surface, the steered nose wheel and the propeller against EVERY other part, triangle against triangle: at rest, at both limits (a flap at every setting), an elevator also as it
    hangs when parked, and the pairs that meet with both of them deflected (elevators and rudder, flap and aileron).  One row per mover: the deepest crossing (m); a skin may touch another by `depth`.
      A fitting that the mover runs over or in (a flap's track plate, the tail of a track fairing) names it in its info: {"carries": "flap_R"}; that pair is left out.  The front edge of such a tail turns into the
    fixed half of its fairing on the wing, by design.  Gear that folds: gear_sweep().
    A row that fails says which part, in which pose and where (parked axes)."""
    det = [p for p in parts if p.lod != "L3" and p.show != "air" and p.meshes]
    by = {p.id: p for p in det}
    out = []
    solid = {k: soup(p) for k, p in by.items()}

    def turned(angles):
        full = dict(angles)
        for p in det:                                                                  # geared tabs follow their surface
            if p.pivot and p.pivot["kind"] == "tab" and p.parent in angles and p.pivot["gearing"]:
                full[p.id] = float(p.pivot["gearing"]) * angles[p.parent]
        return {p.id: p for p in posed(det, full)}
    limits = lambda p: [float(v) for v in p.pivot["range"]]
    movers = [p for p in det if p.pivot and p.pivot["kind"] in ("flap", "aileron", "elevator", "rudder", "spoiler", "steer", "spin")]
    for p in movers:
        pv, k = p.pivot, p.pivot["kind"]
        fam = _family(det, p.id)
        lead = next((q.id for q in det if pv.get("lever") and q.id != p.id and q.pivot and q.pivot["kind"] == "flap" and not q.pivot.get("lever") and _side(q.id) == _side(p.id)), None)          # the tail of a track fairing goes with its flap
        poses = {"flap": lambda: [float(v) for v in (by[lead].pivot if lead else pv)["settings"] if v], "spoiler": lambda: [float(pv["open"])], "steer": lambda: [-float(pv["pedal_deg"]), float(pv["pedal_deg"])],
                 "spin": lambda: [30.0, 60.0, 90.0, 120.0, 150.0], "elevator": lambda: limits(p) + [DROOP * limits(p)[1]]}.get(k, lambda: limits(p))()
        worst = (0.0, "")

        def look(ids, angles):
            nonlocal worst
            q = turned(angles) if angles else by
            full = levered(det, angles)
            A = np.concatenate([soup(q[i]) for i in fam if i in q])
            for i in ids:
                if by[i].info.get("carries") == p.id or p.info.get("carries") == i or (lead and not by[i].pivot and by[i].step == "wing") or (k == "steer" and i == p.parent) or not len(solid[i]):         # (a strut turns in its own cylinder)
                    continue
                pt, d = crossings(A, soup(q[i]) if i in full or by[i].parent in full else solid[i])
                if len(d) and d.max() > worst[0]:
                    x = pt[int(np.argmax(d))]
                    worst = (float(d.max()), f"{i}, " + (" ".join(f"{a} {v:+.4g}" for a, v in angles.items()) or "at rest") + f", at ({x[0]:.3f}, {x[1]:.3f}, {x[2]:.3f})")
        others = [i for i in by if i not in fam]
        for v in [0.0, *poses]:
            look(others, {lead or p.id: v} if v else {})
        partner = {"rudder": ["elevator_R", "elevator_L", "stabilator"], "aileron": [f"flap_{p.id[-1]}"]}.get(k, [])
        for i in (i for i in partner if i in by):
            for v in limits(p):
                for w in ([float(by[i].pivot["max"])] if by[i].pivot["kind"] == "flap" else limits(by[i])):
                    look([i], {p.id: v, i: w})
        out.append(row(f"{p.id} clears every other part" + (f" ({worst[1]})" if worst[0] > depth else ""), 0.0, worst[0], depth))
    return out


def gear_sweep(parts, P, body, wing=None, att=None, steps=24, wells=(), slack=0.004) -> list:
    """Gear from down to up: no vertex through a skin except the listed wells; stowed wheels under the upper skin.
      wells   [(solid, Outline in plan view (x, |y|) level axes)]: openings a leg may pass, solid = the Body or Wing they are cut in; the legs' own doors and braces are left out
    One row per leg and solid: the deepest vertex (m) that passes a skin outside its wells.  And the distance between the folded main legs of both sides (5 cm at least)."""
    out = []
    by = {p.id: p for p in parts if p.lod != "L3"}
    lev = att.level if att is not None else (lambda Q: Q)
    solids = [("body", body)] + ([("wing", wing)] if wing is not None else [])
    for p in by.values():
        if not p.pivot or p.pivot["kind"] != "gear":
            continue
        A = np.vstack([_verts(by[k]) for k in _family(parts, p.id) if k in by and by[k].pivot and by[k].pivot["kind"] in ("gear", "steer", "wheel")])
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
        if p.id == "gear_main_R":                                                       # its twin is its mirror image: the two come nearest where one of them comes nearest to the middle
            out.append(least("folded main legs stay apart", 0.05, 2 * float(_turned(A, p.pivot, p.pivot["retract"])[:, 1].min()), source="[inf] own limit"))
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


def _beside(Q, T, reach=0.1):
    """Distance (m) of points (n, 3) to the nearest of the triangles T (m, 3, 3); farther than `reach`: reach."""
    out, lo, hi = np.full(len(Q), float(reach)), T.min(1), T.max(1)
    if not len(Q):
        return out
    key = np.floor(Q / reach).astype(int)
    order = np.lexsort(key.T)
    for g in np.split(order, np.nonzero((np.diff(key[order], axis=0) != 0).any(1))[0] + 1):
        q = Q[g]
        t = T[((hi > q.min(0) - reach) & (lo < q.max(0) + reach)).all(1)]
        if not len(t):
            continue
        a, u, v = t[:, 0], t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]
        uu, uv, vv = np.sum(u * u, 1), np.sum(u * v, 1), np.sum(v * v, 1)
        det = np.maximum(uu * vv - uv * uv, 1e-18)
        w = q[:, None] - a[None]
        wu, wv = np.sum(w * u, -1), np.sum(w * v, -1)
        s, r = (wu * vv - wv * uv) / det, (wv * uu - wu * uv) / det
        d = np.where((s >= 0) & (r >= 0) & (s + r <= 1), np.linalg.norm(w - s[..., None] * u - r[..., None] * v, axis=-1), np.inf)
        for p, e in ((a, u), (a, v), (a + u, v - u)):                                       # the three edges
            c = q[:, None] - p[None]
            k = np.clip(np.sum(c * e, -1) / np.maximum(np.sum(e * e, 1), 1e-18), 0, 1)
            d = np.minimum(d, np.linalg.norm(c - k[..., None] * e, axis=-1))
        out[g] = np.minimum(d.min(1), reach)
    return out


def open_edges(m, tol=2e-5):
    """Edges (n, 2, 3) of a mesh that only one triangle has, points nearer than tol taken as one."""
    _, first, inv = np.unique(np.round(m.V / tol).astype(np.int64), axis=0, return_index=True, return_inverse=True)
    F = inv.ravel()[m.F]
    F = F[(F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 2] != F[:, 0])]
    e, n = np.unique(np.sort(np.vstack([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), 1), axis=0, return_counts=True)
    return m.V[first][e[n == 1]]


def lining_closed(parts, att=None, limit=0.012, window=0.024, ends=0.03, step=0.006) -> list:
    """The cabin's lining has no hole: every point (steps of `step`) of an open edge of `cabin_lining` meets something else of the cabin within `limit` (m), a bulkhead or the next piece of lining, or a
    window (its reveal, its post: the lining hangs some 20 mm inside the skin) within `window`.  Not looked at: what lies at the foot of the walls (within 40 mm of the floor or below it) and the edge
    across the foremost and the last station (`ends`, m along x: give `att` when the parts are parked already, these edges stand upright in level axes).  Got = the widest gap."""
    from .kernel import Mesh
    lev = (lambda V: att.level(V)) if att is not None else (lambda V: V)
    by = {p.id: p for p in parts if p.lod != "L3"}
    if "cabin_lining" not in by:
        return []
    own = [(Mesh(lev(m.V), m.F, m.N), mat) for m, mat in by["cabin_lining"].meshes if m.nf]
    walls = [m for m, mat in own if mat != "carpet"]
    floor = [m.V[m.F] for m, mat in own if mat == "carpet"]
    soups = lambda ids: [lev(m.V)[m.F] for k in ids if k in by for m, _ in by[k].meshes if m.nf]
    glass, rest = soups(("windshield", "cabin_windows")), soups(("cockpit_interior", "cabin_seats"))
    x = np.concatenate([m.V[:, 0] for m in walls])
    worst, at = 0.0, None
    for i, m in enumerate(walls):
        E = open_edges(m)
        if not len(E):
            continue
        n = np.maximum(1, np.ceil(np.linalg.norm(E[:, 1] - E[:, 0], axis=1) / step)).astype(int)
        Q = np.concatenate([e[0] + (np.arange(k) + 0.5)[:, None] / k * (e[1] - e[0]) for e, k in zip(E, n)])
        Q = Q[(Q[:, 0] > x.min() + ends) & (Q[:, 0] < x.max() - ends)]
        if len(Q) and floor:
            f = np.concatenate(floor)
            up = f.reshape(-1, 3)[np.argsort(np.abs(Q[:, None, 0] - f.reshape(-1, 3)[None, :, 0]), 1)[:, :6], 2].max(1)
            Q = Q[(Q[:, 2] > up + 0.005)]
            Q = Q[_beside(Q, f) > 0.04]
        d = np.full(len(Q), np.inf)
        for S, free in (([o.V[o.F] for j, o in enumerate(walls) if j != i] + rest, 0.0), (glass, window - limit)):
            if S and len(Q):
                d = np.minimum(d, np.maximum(_beside(Q, np.concatenate(S)) - free, 0.0))
        if len(Q) and np.isfinite(d).all() and d.max() > worst:
            worst, at = float(d.max()), Q[d.argmax()]
    return [row("the cabin's lining has no hole" + (f" (widest gap at x {at[0]:.3f}, y {at[1]:.3f}, z {at[2]:.3f})" if worst > limit else ""), 0.0, worst, limit)]


def pane_bulges(body, opening, limit=0.0005, step=0.025, n=1400) -> list:
    """A windshield is blown or bent outward everywhere: at every height (steps of `step`) the water-line section of the body is laid against its convex hull over the pane; its largest hollow must stay
    under `limit` (m).  A hollow of a few millimetres breaks the sun's highlight in two."""
    x = np.linspace(body.x0, body.x1, n)
    t = np.linspace(0.0, 0.25, 160)
    X, T = np.meshgrid(x, t, indexing="ij")
    uv = np.stack([X.ravel(), T.ravel()], 1)
    P = body.surf.P(uv)
    on = opening.g(P, uv) < 0
    if not on.any():
        raise ValueError(f"pane_bulges: {opening.name} has no glass")
    lo, hi, x0, x1 = P[on, 2].min(), P[on, 2].max(), P[on, 0].min(), P[on, 0].max()
    x = np.linspace(x0, x1, n // 2)
    worst, at = 0.0, (x0, 0.0, lo)
    for z in np.arange(lo + 0.5 * step, hi, step):
        y = np.asarray(body.side_y(x, np.full(len(x), z)), float)
        k = body.z_top(x) > z + 1e-5
        q = np.stack([x[k], y[k], np.full(int(k.sum()), z)], 1)
        if len(q) < 8:
            continue
        g = opening.g(q, np.stack([q[:, 0], body.t_of(q[:, 0], q[:, 2])], 1)) < 0             # the glass of this height, and only the hull over the glass
        q = q[g]
        if len(q) < 8:
            continue
        h = []
        for a, b in q[:, :2]:
            while len(h) > 1 and (h[-1][0] - h[-2][0]) * (b - h[-2][1]) - (h[-1][1] - h[-2][1]) * (a - h[-2][0]) >= 0:
                h.pop()
            h.append((a, b))
        h = np.array(h)
        i = np.clip(np.searchsorted(h[:, 0], q[:, 0], side="right") - 1, 0, len(h) - 2)
        sl = (h[i + 1, 1] - h[i, 1]) / np.maximum(h[i + 1, 0] - h[i, 0], 1e-12)
        d = (h[i, 1] + sl * (q[:, 0] - h[i, 0]) - q[:, 1]) / np.sqrt(1 + sl * sl)
        if d.max() > worst:
            worst, at = float(d.max()), tuple(q[int(d.argmax())])
    r = row(f"{opening.name} bulges outward everywhere (deepest hollow)", 0.0, worst, limit, source="" if worst <= limit else f"at x {at[0]:.3f}, y {at[1]:.3f}, z {at[2]:.3f}")
    return [r]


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
