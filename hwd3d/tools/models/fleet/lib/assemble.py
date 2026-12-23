"""
Parts, pivots, the parked attitude and the files (package A1): from [Part] to <type>.glb (plain glTF) + <type>_meta.json.

  new_part(id, pivot, ...)     a Part with name, step, group and parent from RULES (docs/phase3_fleet_design.md 2.2)
  pivot(kind, origin, axis, ...)  a checked pivot record (PIVOTS); the sign rules are in its table
  mirrored(part) / both(parts)    port copies of starboard parts (kits build the RIGHT side)
  posed(parts, angles)         movers turned, for pictures and checks
  Attitude                     level axes -> parked axes (nose-up angle, sink); poses parts with their pivots and lamps
  Build                        what build.py hands a type beside its numbers: .fast, .att, .out, .use(...)
  check_parts(parts, P)        faults of the part tree: ids, parents, pivots and their SENSE measured on the geometry, materials, budgets
  measure_frame(parts, P)      the registry frame (L, span, H, xMain, xNose, track, wheelbase, originGl), measured
  write_glb / write_meta       the two files; the same sources give the same bytes

FILE (contract with pack/, js/aircraft/glb.js and the dev viewer): glTF axes X = y (starboard), Y = z (up), Z = x (aft); root node '<ICAO>' with extras {fleet: 1,
icao, name, cls}; one node per part (name = id, translation = pivot origin) with extras {part, name, step, group, qty, note, tris, info, pivot?, detail?,
lod?, show?}; its meshes as children '<id>#<k>', one per material; lamps as children 'light:<kind>' with extras {light, colour, src, basis}.
Parts with extras.lod = 'L3' are the far shape: the packer uses them for level 3 only and never as a source of the others.
"""
from __future__ import annotations
import hashlib
import json
import re
import sys
from pathlib import Path

import numpy as np

from .kernel import (Bag, GLBBuilder, GLASS_MATERIALS, KERNEL, LAMP_KINDS, LIVERY_MATERIALS, MATERIALS, Mesh, Part, fast,
                     rotation_about, to_gl)
from . import flap_path
from .params import FLEET, HWD, TYPES, TypeParams, V

# ------------------------------------------------------------------------------------------------ part table (design 2.2)
STEPS = ("fuselage", "glazing", "wing", "controls", "empennage", "powerplant", "rotor", "gear", "interior", "details", "far")
# id pattern -> (name, step, group, default parent, allowed pivot kinds; '' = may be static)
RULES = [
    (r"fuselage",                "Fuselage",                "fuselage",   "Fuselage",        None,           ("",)),
    (r"windshield",              "Windshield",              "glazing",    "Glazing",         None,           ("",)),
    (r"cabin_windows",           "Cabin windows",           "glazing",    "Glazing",         None,           ("",)),
    (r"cabin_lining",            "Cabin lining",            "interior",   "Interior",        None,           ("",)),
    (r"cabin_seats",             "Seats",                   "interior",   "Interior",        None,           ("",)),
    (r"cockpit_interior",        "Panel and controls",      "interior",   "Interior",        None,           ("",)),
    (r"cowling",                 "Engine cowling",          "powerplant", "Powerplant",      None,           ("",)),
    (r"exhaust",                 "Exhaust",                 "powerplant", "Powerplant",      None,           ("",)),
    (r"wing_[LRC]",              "{side}wing",              "wing",       "Wing",            None,           ("",)),
    (r"winglet_[LR]",            "{side}winglet",           "wing",       "Wing",            None,           ("",)),
    (r"strut_[LR]",              "{side}wing strut",        "wing",       "Wing",            None,           ("",)),
    (r"flap_[LR](_in|_out)?",    "{side}flap",              "controls",   "Flight controls", None,           ("flap",)),
    (r"fairing_[LR](_\d)?",      "{side}flap-track fairing", "controls", "Wing",            None,           ("flap",)),            # the tail that droops with the flap (pivot field `lever`)
    (r"aileron_[LR]",            "{side}aileron",           "controls",   "Flight controls", None,           ("aileron",)),
    (r"aileron_tab_[LR]",        "{side}aileron tab",       "controls",   "Flight controls", "aileron_{s}",  ("tab",)),
    (r"spoiler_[LR](_\d)?",      "{side}spoiler",           "controls",   "Flight controls", None,           ("spoiler",)),
    (r"fin",                     "Fin",                     "empennage",  "Empennage",       None,           ("",)),
    (r"dorsal",                  "Dorsal fin",              "empennage",  "Empennage",       None,           ("",)),
    (r"ventral_fin(_[LR])?",     "{side}ventral fin",       "empennage",  "Empennage",       None,           ("",)),
    (r"bullet",                  "Tail bullet",             "empennage",  "Empennage",       None,           ("",)),
    (r"stabilizer",              "Stabiliser",              "empennage",  "Empennage",       None,           ("", "trim")),
    (r"elevator_[LR]",           "{side}elevator",          "empennage",  "Flight controls", None,           ("elevator",)),
    (r"elevator_tab_[LR]",       "{side}elevator tab",      "empennage",  "Flight controls", "elevator_{s}", ("tab",)),
    (r"stabilator",              "Stabilator",              "empennage",  "Flight controls", None,           ("elevator",)),
    (r"stabilator_tab",          "Stabilator tab",          "empennage",  "Flight controls", "stabilator",   ("tab",)),
    (r"rudder",                  "Rudder",                  "empennage",  "Flight controls", None,           ("rudder",)),
    (r"rudder_tab",              "Rudder tab",              "empennage",  "Flight controls", "rudder",       ("tab",)),
    (r"rudder_ventral",          "Ventral rudder",          "empennage",  "Empennage",       None,           ("",)),
    (r"propeller",               "Propeller hub and spinner", "powerplant", "Propeller",     None,           ("spin",)),
    (r"blade_\d",                "Propeller blade",         "powerplant", "Propeller",       "propeller",    ("pitch",)),
    (r"nacelle_[LR]",            "{side}engine nacelle",    "powerplant", "Powerplant",      None,           ("",)),
    (r"pylon_[LR]",              "{side}engine pylon",      "powerplant", "Powerplant",      None,           ("",)),
    (r"fan_[LR]",                "{side}engine fan",        "powerplant", "Powerplant",      None,           ("spin",)),
    (r"rotor_main",              "Main rotor head",         "rotor",      "Rotor",           None,           ("rotor",)),
    (r"rblade_\d",               "Main rotor blade",        "rotor",      "Rotor",           "rotor_main",   ("blade_flap",)),
    (r"rotor_tail",              "Tail rotor",              "rotor",      "Rotor",           None,           ("rotor",)),
    (r"mast(_fairing)?",         "Mast and pylon",          "fuselage",   "Fuselage",        None,           ("",)),
    (r"boom",                    "Tail boom",               "fuselage",   "Fuselage",        None,           ("",)),
    (r"skids",                   "Skid landing gear",       "gear",       "Landing gear",    None,           ("",)),
    (r"gear_main_[LR]",          "{side}main gear",         "gear",       "Landing gear",    None,           ("", "gear")),       # static = fixed gear
    (r"gear_nose",               "Nose gear",               "gear",       "Landing gear",    None,           ("", "gear")),
    (r"nose_steer",              "Nose wheel and fork",     "gear",       "Landing gear",    "gear_nose",    ("steer",)),
    (r"wheel_main_[LR]",         "{side}wheel",             "gear",       "Landing gear",    "gear_main_{s}", ("wheel",)),
    (r"wheel_nose",              "Nose wheel",              "gear",       "Landing gear",    "nose_steer",   ("wheel",)),
    (r"pant_main_[LR]",          "{side}wheel fairing",     "gear",       "Landing gear",    None,           ("",)),
    (r"pant_nose",               "Nose-wheel fairing",      "gear",       "Landing gear",    "nose_steer",   ("",)),
    (r"gear_door_\w+",           "Gear door",               "gear",       "Landing gear",    None,           ("gear_door",)),
    (r"brace_\w+_up",            "Gear brace, upper link",  "gear",       "Landing gear",    None,           ("brace",)),
    (r"brace_\w+_lo",            "Gear brace, lower link",  "gear",       "Landing gear",    "{up}",         ("brace",)),
    (r"details(_\w+)?",          "Fittings",                "details",    "Systems",         None,           ("",)),
    (r"l3_\w+",                  "Far shape",               "far",        "Far",             None,           ("",)),              # parent = the mover it rides on
]

# ------------------------------------------------------------------------------------------------ pivots
# kind -> (required fields, optional fields).  + turns right-handed about `axis` (js/aircraft/kinematics.js).  THE SENSE:
#   flap aileron elevator tab trim   + = trailing edge DOWN           axis ~ +y (starboard) for both sides
#   rudder (and its tab)             + = trailing edge to STARBOARD   axis ~ +z (up)
#   spoiler                          + = trailing edge UP             axis ~ -y
#   spin                             + = clockwise seen from BEHIND   axis = thrust, forward (-x); a fan that turns the other way: axis aft
#   rotor                            main: axis up = counter-clockwise from above; tail: axis along +y or -y (design 2.3)
#   blade_flap                       + = blade tip DOWN               axis = z x r (r = outward along the blade)
#   steer                            + = nose wheel to the RIGHT      axis = strut axis pointing DOWN
#   wheel                            + = rolls FORWARD                axis to port (0, -1, 0)
#   gear gear_door                   `retract` / `open` carry the sign
PIVOTS = {
    "spin": ((), ("rpm", "blades")),
    "pitch": (("feather", "reverse"), ()),                       # deg; both 0 = fixed-pitch blade
    "flap": (("max", "settings"), ("travel", "path", "lever")),  # deg, [deg], [dx, dy, dz] m at max (Fowler); path [[deg, dx, dy, dz], ...] in its place (lib/flap_path.py); lever = the
                                                                 # flap lever's angle at which this part reaches its own `max` (a track fairing's tail)
    "aileron": (("range", "sign"), ()),                          # [-up, +down] deg; sign +1 starboard, -1 port
    "elevator": (("range",), ()),                                # [-up, +down]
    "tab": (("gearing",), ("range",)),                           # gearing x the parent's deflection: < 0 servo / balance, > 0 anti-servo
    "rudder": (("range",), ("role",)),                           # [-port, +starboard]
    "trim": (("range",), ()),
    "steer": (("pedal_deg",), ("max_deg", "note")),
    "wheel": (("r",), ("strobe",)),                              # rolling radius (m); number of equal openings of the rim (what the eye sees stand still)
    "gear": (("retract",), ()),                                  # deg, signed
    "gear_door": (("open",), ("seq", "rest")),                   # deg, signed; seq 'transit' | 'down'; rest 0..1 = share of the opening it is built at
    "brace": (("role", "gear"), ("A", "B0", "K0", "L1", "L2", "bend")),   # upper link: all; lower link: role, gear
    "rotor": (("role", "ratio", "rpm", "blades"), ()),           # role 'main' | 'tail'; ratio = this rotor's speed / main rotor's; rpm at 100 %
    "blade_flap": (("droop", "cone"), ()),                       # deg at rest (tip down), deg at running speed (tip up)
    "spoiler": (("open",), ()),                                  # deg
}
_POINTS, _DIRS = ("origin", "A", "B0", "K0"), ("travel", "bend")


def _path(pv, fn):
    """A pivot's `path` with its shifts turned by fn (3 numbers -> 3 numbers); nothing happens without one."""
    if pv.get("path") is not None:
        pv["path"] = [[float(r[0]), *(float(v) for v in fn(np.asarray(r[1:4], float)))] for r in pv["path"]]


def pivot(kind, origin, axis, **fields) -> dict:
    """Pivot record: kind of PIVOTS, origin (m) on the hinge line, axis (any length), the kind's fields.  Raises on a missing or unknown field."""
    if kind not in PIVOTS:
        raise ValueError(f"pivot kind {kind!r}: one of {sorted(PIVOTS)}")
    need, may = PIVOTS[kind]
    miss, extra = [k for k in need if k not in fields], [k for k in fields if k not in need + may]
    if kind == "brace" and fields.get("role") == "upper":
        miss += [k for k in may if k not in fields]
    if miss or extra:
        raise ValueError(f"pivot {kind}: missing {miss}, unknown {extra}")
    a = np.asarray(axis, float)
    return dict(origin=_plain(origin), axis=(a / np.linalg.norm(a)).tolist(), kind=kind, **{k: _plain(v) for k, v in fields.items()})


def rule_of(pid):
    """The RULES row of a part id, or None."""
    return next((r for r in RULES if re.fullmatch(r[0], pid)), None)


def new_part(pid, pivot=None, parent="", name=None, note="", info=None, detail=False, show=None, qty=1) -> Part:
    """A Part with name, step, group and parent from RULES.  pid must match a row; parent: '' = the table's default, None = the airframe, or an id."""
    r = rule_of(pid)
    if r is None:
        raise ValueError(f"part id {pid!r} is not in assemble.RULES (design 2.2)")
    s = _side(pid)
    if parent == "":
        parent = r[4] and r[4].format(s=s, up=re.sub(r"_lo$", "_up", pid))
    if (pivot["kind"] if pivot else "") not in r[5]:
        raise ValueError(f"part {pid}: pivot {pivot and pivot['kind']!r}, allowed {r[5]}")
    label = name or r[1].format(side={"L": "Left ", "R": "Right "}.get(s, "")).strip()
    return Part(pid, label[0].upper() + label[1:], r[2], parent=parent, pivot=pivot, group=r[3], qty=qty, material_note=note, info=dict(info or {}),
                detail=detail, show=show, lod="L3" if r[2] == "far" else None)


def _side(pid):
    m = re.search(r"_([LR])(?=_|$)", pid)
    return m.group(1) if m else ""


# ------------------------------------------------------------------------------------------------ mirror
def _swap_id(pid):
    return None if pid is None else re.sub(r"_([LR])(?=_|$)", lambda m: "_L" if m.group(1) == "R" else "_R", pid)


def mirrored(p: Part) -> Part:
    """The port twin of a starboard part: geometry and lamps mirrored, ids _R -> _L (also parent and brace.gear), the axis turned so that + keeps its
    meaning (trailing edge down stays down), aileron sign reversed.  Not for `spin` and `rotor`: engines and rotors of both sides turn the same way."""
    if _swap_id(p.id) == p.id:
        raise ValueError(f"{p.id} has no side")
    b = Bag(p.meshes)
    b.anchors = dict(p.info.get("light_anchors", {}))
    b = b.mirrored()
    q = Part(_swap_id(p.id), p.name.replace("Right", "Left"), p.step, parent=_swap_id(p.parent), group=p.group, qty=p.qty, material_note=p.material_note,
             info={k: _swap_id(v) if k == "carries" else v for k, v in p.info.items() if k != "light_anchors"}, detail=p.detail, lod=p.lod, show=p.show)
    if p.pivot:
        pv = dict(p.pivot)
        if pv["kind"] in ("spin", "rotor"):
            raise ValueError(f"{p.id}: a {pv['kind']} part is not mirrored (both sides turn the same way)")
        for k in _POINTS + _DIRS:
            if pv.get(k) is not None:
                pv[k] = (np.asarray(pv[k], float) * [1, -1, 1]).tolist()
        _path(pv, lambda v: v * [1, -1, 1])
        pv["axis"] = (np.asarray(pv["axis"], float) * [-1, 1, -1]).tolist()          # a rotation axis is a pseudo-vector
        if "sign" in pv:
            pv["sign"] = -pv["sign"]
        if "gear" in pv:
            pv["gear"] = _swap_id(pv["gear"])
        q.pivot = pv
    return q.take(b)


def both(parts) -> list:
    """Starboard parts -> starboard and port parts (parts without a side are passed on once)."""
    out = list(parts)
    return out + [mirrored(p) for p in parts if _side(p.id) == "R"]


# ------------------------------------------------------------------------------------------------ attitude
class Attitude:
    """Level axes -> parked axes: turned nose-up by `pitch` degrees about (x0, z0) of the level axes, then moved so that this point lies `sink` metres below
    where it was above the ground line z0: parked z = level height above z0 (after the turn) - sink.  (x0, z0) is the main-gear ground contact of the
    drawing, gear unloaded; x stays the station at the main contact."""

    def __init__(self, pitch=0.0, x0=0.0, z0=0.0, sink=0.0):
        self.pitch, self.x0, self.z0, self.sink = float(pitch), float(x0), float(z0), float(sink)
        M = rotation_about((0, 1, 0), np.radians(self.pitch), (self.x0, 0.0, self.z0))
        M[2, 3] -= self.z0 + self.sink
        self.M, self.Mi = M, np.linalg.inv(M)

    @classmethod
    def of(cls, P: TypeParams):
        """From P.attitude (keys pitch, x0, z0, sink; empty = identity)."""
        return cls(**{k: P.attitude[k] for k in ("pitch", "x0", "z0", "sink") if k in P.attitude})

    @classmethod
    def from_ground_line(cls, x0, z0, slope, sink=0.0):
        """From a sloping ground line z = z0 + slope (x - x0) in level axes, x0 at the main contact.  slope < 0 = the ground falls away aft = nose-down."""
        return cls(np.degrees(np.arctan(slope)), x0, z0, sink)

    def point(self, p):
        """Level point(s) (..., 3) -> parked."""
        return np.asarray(p, float) @ self.M[:3, :3].T + self.M[:3, 3]

    def dir(self, d):
        """Level direction(s) -> parked."""
        return np.asarray(d, float) @ self.M[:3, :3].T

    def level(self, p):
        """Parked point(s) -> level (to ask a Body or a Wing about a parked point)."""
        return np.asarray(p, float) @ self.Mi[:3, :3].T + self.Mi[:3, 3]

    def pose(self, parts) -> list:
        """The same parts in parked axes: geometry, pivots, lamp anchors.  Use it once, on everything lofted level; build tyres, legs and skids directly in
        parked axes (attach points through .point), because they are flattened on z = 0."""
        out = []
        for p in ([parts] if isinstance(parts, Part) else parts):
            b = Bag(p.meshes)
            b.anchors = dict(p.info.get("light_anchors", {}))
            b = b.moved(self.M)
            q = Part(**{**{k: getattr(p, k) for k in ("id", "name", "step", "parent", "explode", "group", "qty", "material_note", "detail", "lod", "show")},
                        "info": {k: v for k, v in p.info.items() if k != "light_anchors"}})
            if p.pivot:
                pv = dict(p.pivot)
                for k in _POINTS:
                    if pv.get(k) is not None:
                        pv[k] = self.point(pv[k]).tolist()
                for k in _DIRS + ("axis",):
                    if pv.get(k) is not None:
                        pv[k] = self.dir(pv[k]).tolist()
                _path(pv, self.dir)
                q.pivot = pv
            out.append(q.take(b))
        return out


def levered(parts, angles) -> dict:
    """angles + the parts whose pivot has a `lever` (tails of track fairings), carried along by the flap of their side."""
    out = dict(angles)
    for p in parts:
        if p.pivot and p.pivot.get("lever") and p.id not in out:
            a = max((float(v) for k, v in angles.items() if re.match(rf"flap_{_side(p.id)}(_|$)", k)), default=0.0)
            if a:
                out[p.id] = min(a / float(p.pivot["lever"]), 1.0) * float(p.pivot["max"])
    return out


def posed(parts, angles) -> list:
    """The parts with movers turned, for pictures and checks: angles = {part id: degrees} about each pivot in its positive sense ('gear_nose': its `retract`; a flap takes its share of `travel`
    along, or its place on the `path`); children follow their parents, the tails of track fairings (`lever`) the flap of their side.  Meshes only: pivots and lamps stay where they were."""
    by = {p.id: p for p in parts}
    unknown = [k for k in angles if k not in by or not by[k].pivot]
    if unknown:
        raise ValueError(f"posed: {unknown} have no pivot; movers: {[p.id for p in parts if p.pivot and p.lod != 'L3']}")
    angles = levered(parts, angles)

    def matrix(p):
        M = matrix(by[p.parent]) if p.parent in by else np.eye(4)
        if angles.get(p.id):
            pv, a = p.pivot, float(angles[p.id])
            R = rotation_about(pv["axis"], np.radians(a), pv["origin"])
            if pv["kind"] == "flap" and pv.get("path") is not None:
                R[:3, 3] += flap_path.at(pv["path"], a)
            elif pv["kind"] == "flap" and pv.get("travel") is not None:
                R[:3, 3] += np.asarray(pv["travel"], float) * a / float(pv["max"])
            M = M @ R
        return M
    out = []
    for p in parts:
        q = Part(**{k: getattr(p, k) for k in ("id", "name", "step", "parent", "pivot", "explode", "group", "qty", "material_note", "info", "detail", "lod", "show")})
        M = matrix(p)
        q.meshes = list(p.meshes) if np.allclose(M, np.eye(4)) else Bag(p.meshes).moved(M).meshes
        out.append(q)
    return out


# ------------------------------------------------------------------------------------------------ build context
class Build:
    """What a type's build(P, ctx) gets beside its numbers.
      .fast   True in a --fast build           .att   Attitude.of(P)           .out    output directory (scratch files, pictures)
      .use(call, stand_in)   call(), or stand_in() while the library function is still a stub (NotImplementedError); .pending lists what was missing
      .checks a list for rows of lib/verify.py that need the type's Body and Wing (surface_travel, gear_sweep, interior_inside, planform_area): printed and kept in the meta file
      .body   set it to the fuselage's Body and .root to points [(x, z)] on the edge of the wing-root fairing: the layouts are then checked against them (livery.check_layouts)"""

    def __init__(self, P: TypeParams, out, options=()):
        self.P, self.out, self.options = P, Path(out), tuple(options)
        self.fast, self.att, self.pending, self.checks = fast(), Attitude.of(P), [], []
        self.body, self.root = None, None

    def use(self, call, stand_in):
        """call(), or stand_in() if it meets a stub; see above."""
        try:
            return call()
        except NotImplementedError as e:
            self.pending.append(str(e))
            return stand_in()


# ------------------------------------------------------------------------------------------------ checks of the part tree
def _turned(V_, pv, deg):
    M = rotation_about(pv["axis"], np.radians(deg), pv["origin"])
    return V_ @ M[:3, :3].T + M[:3, 3]


def _sense(p, parts):
    """Fault of a pivot's sense, measured on the part's own geometry, or None."""
    pv, k = p.pivot, p.pivot["kind"]
    if k == "rotor":
        a = np.asarray(pv["axis"])
        return ("main rotor axis must point up" if pv["role"] == "main" and a[2] < 0.7 else
                "tail rotor axis must lie across the aircraft" if pv["role"] == "tail" and abs(a[1]) < 0.7 else None)
    if k == "steer":
        return None if pv["axis"][2] < -0.7 else "steer axis must point down the strut (+ = nose wheel right)"
    if k == "wheel":
        return None if pv["axis"][1] < -0.7 else "wheel axis must point to port (+ = rolls forward)"
    if k == "spin":
        ax = pv["axis"][0]
        return (None if ax < -0.7 or (p.id != "propeller" and ax > 0.7) else "spin axis must lie along the thrust line, a propeller's forward (+ = clockwise from behind)")
    if not p.meshes or k not in ("flap", "aileron", "elevator", "tab", "trim", "rudder", "spoiler", "blade_flap", "gear"):
        return None
    P_ = np.vstack([m.V for m, _ in p.meshes])
    if k == "gear":
        up = _turned(P_, pv, pv["retract"])
        return None if up[:, 2].min() > P_[:, 2].min() + 0.05 else "`retract` does not lift the wheel"
    o = np.asarray(pv["origin"], float)
    far = np.linalg.norm(P_ - o, axis=1) if k == "blade_flap" else P_[:, 0]
    sel = P_[far >= np.quantile(far, 0.9)]
    d = (_turned(sel, pv, 5.0) - sel).mean(0)
    sideways = k == "rudder" or (k == "tab" and p.parent in parts and parts[p.parent].pivot and parts[p.parent].pivot["kind"] == "rudder")
    if sideways:
        return None if d[1] > 0 else "+ must move the trailing edge to starboard"
    if k == "spoiler":
        return None if d[2] * np.sign(pv["open"]) > 0 else "`open` must lift the trailing edge"
    return None if d[2] < 0 else ("+ must lower the blade tip" if k == "blade_flap" else "+ must move the trailing edge down")


def check_parts(parts, P: TypeParams) -> list:
    """Faults of the part tree, one sentence each ([] = clean).  parts: what build() returned (list of Part)."""
    out, by = [], {}
    mats = dict(MATERIALS, **P.materials)
    for p in parts:
        if p.id in by:
            out.append(f"{p.id}: built twice")
        by[p.id] = p
    lim = P.limits()
    for p in parts:
        r = rule_of(p.id)
        if r is None:
            out.append(f"{p.id}: id not in assemble.RULES")
            continue
        if (p.pivot["kind"] if p.pivot else "") not in r[5]:
            out.append(f"{p.id}: pivot {p.pivot and p.pivot['kind']}, allowed {r[5]}")
        if p.parent is not None and p.parent not in by:
            out.append(f"{p.id}: parent {p.parent} does not exist")
        if (p.lod == "L3") != p.id.startswith("l3_"):
            out.append(f"{p.id}: far shapes are named l3_* and carry lod 'L3'")
        q, n = p, 0
        while q is not None and q.parent in by and n < 10:
            q, n = by[q.parent], n + 1
        if n >= 10:
            out.append(f"{p.id}: parents form a circle")
        for m, mat in p.meshes:
            if mat not in mats:
                out.append(f"{p.id}: unknown material {mat}")
            if not np.isfinite(m.V).all():
                out.append(f"{p.id} / {mat}: non-finite vertices")
            if p.group == "Interior" and mat in LIVERY_MATERIALS:
                out.append(f"{p.id}: livery paint ({mat}) on an interior part")
            if mat in GLASS_MATERIALS[:2] and p.id not in ("windshield", "cabin_windows"):
                out.append(f"{p.id}: {mat} belongs on windshield or cabin_windows (the app's glass rules go by part id)")
        if p.lod != "L3" and p.pivot and p.pivot["kind"] in PIVOTS:
            f = _sense(p, by)
            if f:
                out.append(f"{p.id}: {f}")
        for k in p.info.get("light_anchors", {}):
            if k not in LAMP_KINDS:
                out.append(f"{p.id}: lamp kind {k} is kept but never drawn (known: {', '.join(LAMP_KINDS)})")
    for far, lim_ in ((False, -0.001), (True, -0.040)):                    # the far shape: within its error (design 4.1)
        low = min((float(m.V[:, 2].min()) for p in parts if (p.lod == "L3") == far for m, _ in p.meshes), default=0.0)
        if low < lim_:
            out.append(f"{'far shape' if far else 'geometry'} {-1000 * low:.1f} mm below the ground")
    tris = count_tris(parts)
    movers = sum(1 for p in parts if p.pivot and p.lod != "L3")
    for k, got, most in (("L0", tris["L0"], 2), ("interior", tris["interior"], 2), ("L3", tris["L3"], 1), ("movers", movers, 1)):         # the packer halves L0 within its tolerance; its own check holds the limit
        if got > most * lim[k]:
            out.append(f"{k}: {got:,} as built, above {'twice ' if most > 1 else ''}the limit {lim[k]:,} (design 4.3)")
    return out


def count_tris(parts) -> dict:
    """Triangles as built: {L0 (everything but the far shape), interior (of it), L3 (the far shape)}."""
    return {"L0": sum(p.tri_count() for p in parts if p.lod != "L3"), "interior": sum(p.tri_count() for p in parts if p.lod != "L3" and p.group == "Interior"),
            "L3": sum(p.tri_count() for p in parts if p.lod == "L3" and not p.id.startswith("l3_mid_"))}


# ------------------------------------------------------------------------------------------------ frame
def _contact(V_):
    """Middle of the lowest 4 mm of a point cloud, on its lowest height."""
    z = V_[:, 2].min()
    q = V_[V_[:, 2] < z + 0.004]
    return np.array([q[:, 0].mean(), 0.5 * (q[:, 1].min() + q[:, 1].max()), z])


def measure_frame(parts, P: TypeParams) -> dict:
    """The registry frame in metres, measured on the detailed geometry (parts tagged `detail` and the interior left out):
    L, span over everything but rotors; H = the highest point, main rotor head included, blades and tail rotor not (a helicopter's printed height is its hub); contacts {main_R, main_L, nose} (parked model axes); xMain, xNose (nose tip -> contact), track, wheelbase; originGl = the app's origin (middle of
    the main contacts on the ground, glTF axes).  Skids: main contacts = middle of each shoe, no nose."""
    ext = [p for p in parts if p.lod != "L3" and p.step != "interior" and not p.detail and p.meshes]
    A = np.vstack([m.V for p in ext if p.step != "rotor" for m, _ in p.meshes])
    lo, hi = A.min(0), A.max(0)
    hi[2] = max([hi[2]] + [float(m.V[:, 2].max()) for p in ext if p.id == "rotor_main" for m, _ in p.meshes])
    out = {"L": hi[0] - lo[0], "span": hi[1] - lo[1], "H": hi[2], "nose_x": lo[0], "contacts": {}}
    T = [m.V for p in parts if p.lod != "L3" and p.show != "air" for m, mat in p.meshes if mat.startswith("tire")]
    tyres = bool(T)
    if not T:
        T = [m.V for p in parts if p.id == "skids" for m, _ in p.meshes]
    if T:
        T = np.vstack(T)
        mid = np.abs(T[:, 1]) < 0.3
        for k, s in (("main_R", ~mid & (T[:, 1] > 0)), ("main_L", ~mid & (T[:, 1] < 0)), ("nose", mid & tyres)):        # (the middle of a cross tube is no nose wheel)
            if s.any():
                out["contacts"][k] = _contact(T[s])
        c = out["contacts"]
        if "main_R" in c and "main_L" in c:
            x = 0.5 * (c["main_R"][0] + c["main_L"][0])
            out.update(xMain=x - lo[0], track=c["main_R"][1] - c["main_L"][1], originGl=to_gl(np.array([x, 0.0, 0.0])))
            if "nose" in c:
                out.update(xNose=c["nose"][0] - lo[0], wheelbase=x - c["nose"][0])
    return _round(out, 4)


# ------------------------------------------------------------------------------------------------ files
def _plain(o):
    """JSON-ready: V and numpy numbers to float / int, arrays and tuples to lists."""
    if isinstance(o, dict):
        return {k: _plain(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)):
        return [_plain(v) for v in o]
    if isinstance(o, np.ndarray):
        return o.tolist()
    if isinstance(o, (bool, np.bool_)):
        return bool(o)
    if isinstance(o, (float, np.floating)):
        return float(o)
    if isinstance(o, np.integer):
        return int(o)
    return o


def _round(o, n):
    o = _plain(o)
    if isinstance(o, dict):
        return {k: _round(v, n) for k, v in o.items()}
    if isinstance(o, list):
        return [_round(v, n) for v in o]
    return round(o, n) if isinstance(o, float) else o


def sound_normals(m: Mesh):
    """Unit normals; a vertex whose own normal degenerated (a pole of a builder grid) takes the mean of its faces."""
    N = np.nan_to_num(np.asarray(m.N, float))
    L = np.linalg.norm(N, axis=1)
    bad = L < 0.5
    if bad.any():
        fn = np.cross(m.V[m.F[:, 1]] - m.V[m.F[:, 0]], m.V[m.F[:, 2]] - m.V[m.F[:, 0]])
        A = np.zeros_like(N)
        for k in range(3):
            np.add.at(A, m.F[:, k], fn)
        LA = np.linalg.norm(A, axis=1)
        ok = LA > 1e-14
        A[ok] /= LA[ok, None]
        A[~ok] = [0.0, 0.0, 1.0]
        N[bad] = A[bad]
        L = np.linalg.norm(N, axis=1)
    return N / np.maximum(L, 1e-12)[:, None]


def merged(meshes):
    """One mesh per material (the draw order and the shared vertices of each stay as built; .AO, details.rivets, is carried along)."""
    by = {}
    for m, mat in meshes:
        if m is not None and m.nf:
            by.setdefault(mat, []).append(m)
    out = []
    for mat, ms in by.items():
        q = Mesh.merge([Mesh(m.V, m.F, sound_normals(m)) for m in ms])
        if any(getattr(m, "AO", None) is not None for m in ms):
            q.AO = np.vstack([np.asarray(m.AO, float) if getattr(m, "AO", None) is not None else np.ones((m.nv, 2)) for m in ms])
        out.append((q, mat))
    return out


def lamp_src(a):
    """(src, basis): src holds only 'obs' | 'inf'; an anchor is a model position, so it is 'inf' unless its text says '[obs' and nothing inferred."""
    text = a.get("src") or ""
    if text in ("obs", "inf"):
        return text, None
    return ("obs" if "[obs" in text and "inf" not in text else "inf"), text or None


def ordered(parts) -> list:
    """Parts in file order: by step, then as built."""
    return sorted(parts, key=lambda p: STEPS.index(p.step) if p.step in STEPS else 99)


def write_glb(parts, path, P: TypeParams):
    """Write the plain .glb (header: FILE) -> (bytes, {triangles, vertices}, lamp anchors)."""
    parts = {p.id: p for p in ordered(parts)}
    mats = dict(MATERIALS, **P.materials)
    gb = GLBBuilder(quantize=False, normal_bits=16)                          # floats: the packer reads them; shared borders stay shared over every length of part
    for name in sorted({mat for p in parts.values() for _, mat in p.meshes}):
        rgba, met, rough, *ext = mats[name]
        gb.material(name, rgba, met, rough, double_sided=True, ext=dict(ext[0]) if ext else None)
    origin = {k: (np.asarray(p.pivot["origin"], float) if p.pivot else np.zeros(3)) for k, p in parts.items()}
    anchors = {}

    def make(pid):
        p, o, kids = parts[pid], origin[pid], []
        ms = merged(p.meshes)
        grid = gb.grid([m for m, _ in ms], origin=o) if ms else None
        for k, (m, mat) in enumerate(ms):
            kids.append(gb.mesh_node(f"{pid}#{k}", m, gb.mat_index[mat], origin=o, grid=grid))
        kids += [make(c) for c in parts if parts[c].parent == pid]
        info = dict(p.info)
        for kind, a in (info.pop("light_anchors", None) or {}).items():
            pt = np.asarray(a["p"], float)
            src, basis = lamp_src(a)
            kids.append(gb.node(f"light:{kind}", translation=to_gl(pt - o), extras={"light": kind, "colour": a.get("colour"), "src": src, "basis": basis}))
            anchors[kind] = {"p": _round(pt, 5), "p_gl": _round(to_gl(pt), 5), "part": pid, "colour": a.get("colour"), "src": src, "basis": basis}
        extras = dict(part=pid, name=p.name, step=p.step, group=p.group, qty=p.qty, note=p.material_note, tris=int(p.tri_count()), info=_plain(info))
        if p.pivot:
            extras["pivot"] = _plain(dict(p.pivot, origin=to_gl(o), axis=to_gl(np.asarray(p.pivot["axis"], float))))
        for k in ("detail", "lod", "show"):
            if getattr(p, k):
                extras[k] = getattr(p, k)
        up = origin[p.parent] if p.parent else np.zeros(3)
        return gb.node(pid, translation=to_gl(o - up), children=kids, extras=extras)

    kids = [make(k) for k, p in parts.items() if p.parent is None]
    root = gb.node(P.icao, children=kids, extras={"fleet": 1, "icao": P.icao, "name": P.name, "cls": P.cls})
    size = gb.write(path, [root], asset_extras={"generator_note": "hwd3d fleet library (tools/models/fleet, vendored loftkit kernel)"})
    return size, dict(gb.stats), anchors


def source_state(P: TypeParams) -> dict:
    """SHA-256 of everything the build read: build.py, lib/, the kernel, the type's directory and any other type module that was imported."""
    files = {FLEET / "build.py", *(FLEET / "lib").glob("*.py"), *KERNEL.glob("*/*.py")}
    if P.dir:
        files |= {f for f in P.dir.iterdir() if f.suffix in (".py", ".json", ".md")}
    for k, m in list(sys.modules.items()):
        if k.startswith(("fleet_types.", "parts.")) and getattr(m, "__file__", None):
            files.add(Path(m.__file__))
    out, tree = {}, hashlib.sha256()
    for f in sorted(files, key=lambda f: str(f.relative_to(HWD))):
        rel, h = str(f.relative_to(HWD)), hashlib.sha256(f.read_bytes()).hexdigest()
        out[rel] = h
        tree.update(f"{rel} {h}\n".encode())
    return {"sources_sha256": out, "sources_tree_sha256": tree.hexdigest()}


def write_meta(parts, path, P: TypeParams, glb, anchors, stats, layouts=None, checks=None, problems=(), pending=()) -> dict:
    """<type>_meta.json, the input of pack/registry.mjs and test_fleet.mjs.  Keys: _provenance, icao, name, cls, livery_class, aliases, frame (measure_frame),
    attitude, power, rotor, look, deck, rivets {pitch, head} | null, layouts (livery.export_layouts), livery {exclude}, limits, tris, parts, pivots, light_anchors, params (TypeParams.dump),
    checks (lib/verify.py), problems, stubs.  No clock time and no git state: the same sources give the same bytes."""
    parts = ordered(parts)
    rel = P.dir.relative_to(HWD) if P.dir else None
    num = lambda g: {k: (float(v) if isinstance(v, V) else _plain(v)) for k, v in g.items()}
    meta = {
        "_provenance": {"made_by": "tools/models/fleet/build.py", "rebuild": f"python3 -B tools/models/fleet/build.py {P.dir.name if P.dir else P.icao}",
                        **source_state(P), "glb_sha256": hashlib.sha256(Path(glb).read_bytes()).hexdigest(), "facts": f"{rel}/FACTS.md",
                        "licence": "own work (this repository); no third-party geometry, drawing, logo or paint scheme"},
        "icao": P.icao, "name": P.name, "cls": P.cls, "livery_class": P.livery_class, "aliases": list(P.aliases),
        "quality": "fast" if fast() else "full",
        "frame": measure_frame(parts, P), "attitude": num(P.attitude), "power": num(P.power), "rotor": num(P.rotor), "look": _plain(P.look), "deck": _plain(P.deck),
        "rivets": {k: float(P.details[f"rivet_{k}"]) for k in ("pitch", "head") if f"rivet_{k}" in P.details} or None,
        "layouts": layouts, "livery": _plain(P.livery), "limits": P.limits(), "tris": count_tris(parts),
        "parts": [{"id": p.id, "name": p.name, "step": p.step, "group": p.group, "parent": p.parent, "tris": p.tri_count(),
                   "materials": sorted({m for _, m in p.meshes}), "note": p.material_note, "info": _plain({k: v for k, v in p.info.items() if k != "light_anchors"}),
                   **{k: getattr(p, k) for k in ("detail", "lod", "show") if getattr(p, k)}} for p in parts],
        "pivots": [{"part": p.id, "parent": p.parent, **_round(p.pivot, 6)} for p in parts if p.pivot],
        "light_anchors": anchors, "params": P.dump(), "checks": checks, "problems": list(problems), "stubs": sorted(set(pending)), "stats": _plain(stats)}
    Path(path).write_text(json.dumps(meta, indent=1) + "\n", encoding="utf8")
    return meta


def type_dirs() -> list:
    """Names of the type directories (types/*/params.py); those starting with '_' never ship."""
    return sorted(p.parent.name for p in TYPES.glob("*/params.py"))
