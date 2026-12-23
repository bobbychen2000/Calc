"""
The parts that export.py offers.  One function per part; its keywords are the parameters of the command line, their defaults a generic part.

EVERY NUMBER HERE IS INVENTED [inf]: round design values of no aeroplane in particular.  Whoever builds a real type gives his own numbers and their source.
Model axes: x aft, y starboard, z up, metres, degrees; each function returns the parts of the RIGHT side and says where its origin lies (`where`).
"""
from __future__ import annotations

import inspect

import numpy as np

from lib import gear as G, glazing, interior, prop, rotor, wing
from lib.assemble import new_part, pivot
from lib.body import Body
from lib.kernel import Bag, Outline, Part, naca4c, naca230xx, planar_cap
from . import fan as F
from . import flap_path, gear_fit, gltf

A = np.array
PARTS, NOTES = {}, {}


def part(where, shape):
    """Registers a builder: `where` = its origin and rest pose, `shape` = how the shape was made (for the note)."""
    def deco(fn):
        name = fn.__name__.rstrip("_")
        PARTS[name] = fn
        NOTES[name] = dict(where=where, shape=shape)
        return fn
    return deco


def own(pid, name, pv=None, parent=None, **info):
    """A Part with an id of this package (assemble.RULES knows only the parts of a whole aircraft)."""
    return Part(pid, name, "details", parent=parent, pivot=pv, group="Part", info=info)


def record(kind, origin, axis, **kw):
    """A pivot record of a kind that lib.assemble.PIVOTS does not have yet ('wheel')."""
    a = np.asarray(axis, float)
    return dict(origin=np.asarray(origin, float).tolist(), axis=(a / np.linalg.norm(a)).tolist(), kind=kind, **kw)


def renamed(parts, old, new):
    """Parts with an id changed, also where it is a parent or a brace's leg."""
    for p in parts:
        p.id = new if p.id == old else p.id
        p.parent = new if p.parent == old else p.parent
        if p.pivot and p.pivot.get("gear") == old:
            p.pivot = dict(p.pivot, gear=new)
    return parts


# ------------------------------------------------------------------------------------------------ engine
FAN = "own section laws (fan.py: flow angles, solidity, thickness), method after sfo3d's hero_777 / hero_787 fans"


@part("centre of the blade row on the engine axis; the engine looks forward", FAN)
def fan(dia=1.80, blades=20, hub=0.30, turn="cw", solidity=1.22, stagger=61.0, camber=44.0, belly=0.08, sweep=0.20, lean=4.0, t_hub=0.095, t_tip=0.020, edge=0.030, blade="composite", nose="coniptical",
        nose_len=0.62, spiral=True, spinner=True, shroud=0.0, detail=2, only=0, laws=None):
    """Fan with spinner.
      dia        diameter inside the casing (m);  blades = number;  hub = hub / tip radius;  turn cw | ccw seen from behind
      solidity   tip chord / blade spacing: 1.1-1.4 wide chord, 0.9-1.0 old narrow blades (30-44 of them)
      stagger    blade angle at the tip from the engine axis (deg); inboard it follows atan(r / R tan stagger)
      camber     turning of the section at the hub (deg);  t_hub, t_tip = thickness (share of the chord)
      belly      how far the middle of the blade leans forward (share of the tip chord);  sweep = how far the tip runs back (0.05 straight .. 0.35 strongly swept);  lean = bow round the axis (deg)
      edge       width of the metal leading edge (m), 0 = none;  blade composite | metal
      nose       cone | coniptical | ellipse;  nose_len = spinner length in fan radii;  spiral 0 | 1;  spinner 0 = the blades alone;  shroud = part-span ring at this share of the blade (0 = none)
      detail     1 | 2 | 3 (141, 435, 1,207 triangles a blade);  only = blades really built (0 = all; `only=1 spinner=0` for an instanced renderer)
      laws       own tables: chord=0:0.42,0.5:0.55,1:0.56;stagger=... over 0 hub .. 1 tip (chord, sweep in m; stagger, camber, lean in deg; thick = share)"""
    b, axis, rt, reach = F.rotor(dia=dia, n=blades, hub=hub, turn=turn, solidity=solidity, stagger=stagger, camber=camber, belly=belly, sweep=sweep, lean=lean, t_hub=t_hub, t_tip=t_tip, edge=edge, nose=nose,
                                 nose_len=nose_len, spiral=spiral, shroud=shroud, detail=detail, only=only or None, with_spinner=spinner, laws=laws, **BLADE[blade])
    p = own("fan", "Fan", record("spin", (0, 0, 0), axis, blades=int(blades)), tris_blade=b.tris_blade)
    return [p.take(b)]


BLADE = {"composite": dict(blade="fan_dark", metal="titanium"), "metal": dict(blade="fan_metal", metal="titanium")}


@part("centre of the inlet highlight on the engine axis; the engine looks forward", "own ratios to the fan diameter on lib/nacelle.py; fan: " + FAN)
def nacelle(dia=1.80, blades=20, hub=0.30, nozzle="separate", length=0.0, flat=0.0, turn="cw", solidity=1.22, stagger=61.0, sweep=0.20, belly=0.08, edge=0.030, blade="composite", nose="coniptical", spiral=True,
            shroud=0.0, detail=2, seams=True):
    """Turbofan nacelle with its fan: lip, cowl, inlet barrel, nozzle, core cowl, plug.
      dia      fan diameter (m); everything else follows from it;  nozzle separate | mixed;  length of the cowl in fan diameters (0 = 1.45 separate, 2.05 mixed)
      flat     flattened underside, 0 .. 0.12;  seams = panel lines;  blades, hub, turn, solidity, stagger, sweep, belly, edge, blade, nose, spiral, shroud, detail as `fan` (export.py fan --help)"""
    E = F.engine(dia=dia, blades=blades, hub=hub, nozzle=nozzle, length=length, flat=flat, turn=turn, solidity=solidity, stagger=stagger, sweep=sweep, belly=belly, edge=edge, nose=nose, spiral=spiral, shroud=shroud,
                 detail=detail, **BLADE[blade])
    n, f = E.build("R", seams=((0.62 * dia, E.s1 * 0.80, (0.62 * dia, E.s1 * 0.80, 178.0)) if seams else ()))
    out = renamed([n, f], "nacelle_R", "nacelle")
    out[1].parent = "nacelle"
    return renamed(out, "fan_R", "fan")


# ------------------------------------------------------------------------------------------------ propeller, rotors
@part("hub centre; blade 1 straight up, thrust forward", "own chord and twist laws on lib/prop.py")
def propeller(dia=2.60, blades=5, chord=0.105, twist=34.0, tip_angle=17.0, section="naca16", tip="swept", spinner=0.21, spinner_len=0.62, pitch="constant", feather=62.0, reverse=-15.0, rpm=1700.0, bands=True):
    """Propeller with spinner; the blades are parts of their own.
      dia, blades;  chord = largest chord as a share of the diameter;  twist = blade angle at the root less that at the tip (deg);  tip_angle = blade angle at the tip (deg)
      section    naca16 | clark (flat face, metal);  tip round | square | swept | q;  spinner = back-plate radius (m), spinner_len (m)
      pitch      constant | fixed;  feather, reverse = limits from the drawn angle (deg);  rpm at full speed;  bands 0 | 1 = painted tip bands"""
    R = 0.5 * dia
    c = 2.0 * chord * R
    r0 = 0.62 * spinner / R
    law = [(r0, 0.42 * c, 1.0), (r0 + 0.08, 0.62 * c, 0.50), (0.34, 0.90 * c, 0.20), (0.55, c, 0.115), (0.80, 0.86 * c, 0.080), (1.0, 0.56 * c, 0.055)]
    x = np.linspace(r0, 1.0, 9)
    ang = [(float(q), float(tip_angle + twist * (np.arctan(0.30 / q) - np.arctan(0.30)) / (np.arctan(0.30 / r0) - np.arctan(0.30)))) for q in x]
    s = prop.spinner(spinner, spinner_len, n=int(blades), blade_r=0.30 * c + 0.012, back=0.30 * spinner, nose=0.35, material="slot_upper")
    b = prop.blade(R, law, ang, section=section, tip=tip, r0=r0 * R, bands=[(0.955, 0.985, "blade_white"), (0.915, 0.945, "blade_red")] if bands else ())
    return prop.propeller(int(blades), (0, 0, 0), spinner=s, blade=b, pitch=pitch, feather=feather, reverse=reverse, rpm=rpm)


@part("hub centre; blade 1 forward, blades hanging at rest", "own numbers on lib/rotor.py")
def rotor_(dia=10.6, blades=3, chord=0.30, twist=-9.0, kind="articulated", tip="square", root=0.45, droop=3.0, cone=3.0, rpm=390.0, mast=0.75, bands=False):
    """Main rotor with hub, pitch links and mast.
      dia, blades, chord (m), twist (deg, root to tip);  kind teeter (2 blades) | articulated | bearingless;  tip square | swept | round;  root = radius where the aerofoil starts (m)
      droop, cone  deg below the disc at rest, above it at speed;  rpm at 100 %;  mast = its length (m), 0 = none;  bands 0 | 1"""
    kw = dict(hub_kw=dict(material="metal", link=0.35, cap=(0.16, 0.07))) if kind == "bearingless" else {}
    out = rotor.main_rotor(kind, int(blades), 0.5 * dia, chord, twist, tip=tip, droop=droop, cone=cone, hub=(0, 0, 0), rpm=rpm, root=root, hinge=0.16 if kind == "articulated" else None,
                           bands=[(0.90, 0.95, "blade_yellow")] if bands else (), **kw)
    return out + ([new_part("mast").take(rotor.mast((0, 0, -mast), (0, 0, 0), 0.036, links=int(blades), swashplate=0.30))] if mast else [])


@part("hub centre, axis to starboard", "own numbers on lib/rotor.py")
def tail_rotor(dia=1.60, blades=2, chord=0.13, twist=0.0, ratio=6.0, shroud=0.0):
    """Tail rotor: dia, blades, chord (m), twist (deg), ratio = its speed / main rotor speed, shroud = width of a duct round it (m), 0 = open."""
    return [rotor.tail_rotor(int(blades), 0.5 * dia, chord, (0, 0, 0), ratio=ratio, twist=twist, root=0.20 * dia / 2, shroud=dict(r=0.52 * dia, width=shroud) if shroud else None)]


# ------------------------------------------------------------------------------------------------ wheels
def wheel_nodes(c, d, w, rim, squat=0.012, twin=0.0, brake=True, style="slotted", holes=9, bolts=8, ground=None, n=72, axle_r=None, parent=None, tag="", side=1, rolling=False):
    """Wheel(s) on one axle as two nodes, so that they can turn: `wheel<tag>` (stands still: the tyre, which is flat where it touches the ground, brake housing, axle) and `wheel<tag>_turn` (rim, hub, bolts, brake discs;
    kind 'wheel').  rolling = round tyres that turn too (in the air, or for a renderer that does not care about 1 cm).  c = middle of the axle, `twin` = distance of two tyres."""
    c, rr, a = A(c, float), 0.5 * rim, A([0, 1.0, 0])
    sq = 0.0 if rolling else squat
    R = 0.5 * d - sq
    ground = c[2] - R if ground is None else ground
    still, turn = Bag(), Bag()
    hub_r = 0.30 * rr if rr > 0.1 else 0.03
    for off in (-0.5 * twin, 0.5 * twin) if twin else (0.0,):
        q, sg = c + off * a, 1 if off >= 0 else -1
        (turn if rolling else still).take(G.tyre(q, R, w, rr, a, squat=sq, ground=ground, n=n))
        turn.take(G.wheel(q, rr, w, a, (sg if twin else side) if brake else 0 if not twin else sg, style, holes=holes, bolts=bolts, hub_r=hub_r))
        if brake:
            b = G.brake(q, 0.80 * rr if style != "split" else rr + 1.45 * G.flange_h(rr), -(sg if twin else side), 60.0, a, "pack" if style != "split" else "single",
                        offset=0.36 * w if style != "split" else 0.425 * w + 0.010)
            for m, mat in b.meshes:
                (turn if mat == "brake_disc" else still).add(m, mat)
    reach = 0.5 * twin if twin else 0.5 * w + 0.02
    still.add(G.rod(c - reach * a, c + reach * a, axle_r or 0.13 * rr + 0.006), "steel")
    base = own(f"wheel{tag}", "Tyre, brake housing, axle", None, parent).take(still)
    pv = record("wheel", c, (0, -1.0, 0), r=float(0.5 * d - sq / 3), strobe=int(holes))      # rolling forward turns the top forward: right-handed about port.  Rolling radius of a loaded tyre: a third of the squat less
    return [base, own(f"wheel{tag}_turn", "Rim, hub, brake discs", pv, base.id).take(turn)]


@part("middle of the axle; the tyre stands on the ground d / 2 - squat below", "own sizes on lib/gear.py (tyre, wheel, brake)")
def wheel(d=1.10, w=0.40, rim=0.51, twin=0.0, squat=0.030, style="slotted", holes=9, bolts=10, brake=True, rolling=False, n=88):
    """Main wheel: tyre, rim, brake.
      d, w, rim   tyre diameter, width, rim diameter (m);  twin = distance of two tyres (0 = one wheel);  squat = how flat the parked tyre is (m)
      style       slotted (jets) | split (light aircraft) | spoked | disc;  holes, bolts = numbers;  brake 0 | 1
      rolling     1 = a round tyre that turns with the rim (in flight);  n = segments"""
    return wheel_nodes((0, 0, 0), d, w, rim, squat, twin, brake, style, holes, bolts, n=n, rolling=rolling)


@part("middle of the axle; the tyre stands on the ground d / 2 - squat below", "own sizes on lib/gear.py (tyre, wheel)")
def nose_wheel(d=0.70, w=0.22, rim=0.33, twin=0.42, squat=0.015, style="slotted", holes=8, bolts=8, rolling=False, n=72):
    """Nose wheel(s), no brake: d, w, rim, twin, squat, style, holes, bolts, rolling as `wheel`."""
    return wheel_nodes((0, 0, 0), d, w, rim, squat, twin, False, style, holes, bolts, n=n, rolling=rolling)


# ------------------------------------------------------------------------------------------------ retracting legs
def _bare(bag, k):
    """A leg without the k meshes of its wheels, which the library adds last."""
    b = Bag(bag.meshes[:-k])
    if any(mat.startswith("tire") for _, mat in b.meshes) or not any(mat.startswith("tire") for _, mat in bag.meshes[-k:]):
        raise RuntimeError("lib/gear.py no longer adds the wheels last: builders._bare must be changed")
    b.anchors = dict(bag.anchors)
    return b


def truck(c, gap, axles, twin, r, material="gear_leg"):
    """Bogie beam with its axles: c = the pivot at the foot of the leg, at axle height; gap = distance of two axles.  -> Bag"""
    L = 0.5 * gap * (axles - 1)
    x = np.linspace(-1, 1, 9)
    path = A(c) + np.stack([x * (L + 0.9 * r), 0 * x, -0.10 * r * np.abs(x)], 1)
    fat = 1.25 - 0.40 * np.abs(x) ** 1.5
    b = Bag([(G.arm(path, np.stack([1.25 * r * fat, 0.95 * r * fat], 1), fore=(0, 0, 1.0), e=3.0), material)])
    b.add(G.rod(A(c) - [0, 1.35 * r, 0], A(c) + [0, 1.35 * r, 0], 0.62 * r), "steel")
    for i in range(axles):
        q = A(c) + [(-L + i * gap), 0, 0]
        b.add(G.rod(q - [0, 1.15 * r, 0], q + [0, 1.15 * r, 0], 0.80 * r), material)
        if abs(-L + i * gap) > 0.1:                                                                            # brake torque rod from each end axle to the foot
            s = np.sign(-L + i * gap)
            b.add(G.rod(q + [0, 0, -0.95 * r], A(c) + [0.25 * s * gap * 0.5, 0, -1.55 * r], 0.17 * r), "steel_dark")
    return b


def _brace_parts(name, gear_id, q, axis, r):
    """The two links of gear_fit.folding_brace()."""
    return G.brace(name, gear_id, q["P0"], q["P1"], q["L1"], q["L2"], axis, q["bend"], r=r)


def _lug(at, q, r):
    """What holds the lower end of a brace: an arm from the leg's line (point `at`) to the pin."""
    return Bag([(G.arm([at, q["P1"]], [[1.5 * r, 1.0 * r], [1.15 * r, 0.9 * r]], n=16), "gear_leg")])


def _side_lug(at, q, r, a):
    """The same for a brace beside the leg: an arm along the retraction axis that ends in a boss, `a` = unit vector from the brace to the leg."""
    e = q["P1"] + 0.95 * r * a
    return Bag([(G.arm([at, e], [[1.6 * r, 1.2 * r], [1.2 * r, 1.0 * r]], fore=(0, 0, 1.0), n=16), "gear_leg"), (G.rod(e - 0.25 * r * a, e + 0.55 * r * a, 1.45 * r), "gear_leg")])


def _links_to_door(S, at, ys, xs, T, axis, back, r, t=0.012):
    """Rods with pads from the leg to its door.  `at` = points on the leg's line (gear down), ys = where each rod's pad lies on the folded door (m to port of the bearing), xs = its places fore and aft; the pads
    stand square on the inner face of the door, t = its thickness."""
    M, b = G.rotation_about(axis, np.radians(back), T), Bag()
    for p, y in zip(at, ys):
        for x in xs:
            n = -S.N([[x, y]])[0]                                                                              # out of the door, toward the leg
            q, m = (M @ [x, y, float(S.z(x, y)), 1.0])[:3], M[:3, :3] @ n
            b.add(G.rod(p, q + (t + 0.010) * m, r), "steel").add(G.rod(q + (t - 0.002) * m, q + (t + 0.018) * m, 2.6 * r, n=20), "gear_leg")
    return b


def _hangers(T, axis, span, walls, q, r_t, r_b, pins=None):
    """Fixed bearings in the well: stubs from the walls (`walls` = where they stand along the axis) to the ends of the leg's trunnion, and from the walls `pins` (None: the same) to those of the brace's upper pin."""
    b, a = Bag(), A(axis, float)
    e = 1.05 * 1.7 * r_b + 0.002
    for w in walls:
        b.add(G.rod(T + np.sign(w) * (span + 0.002) * a, T + w * a, 1.0 * r_t), "gear_bay")
    for w in (walls if pins is None else pins) if q else ():
        b.add(G.rod(q["P0"] + np.sign(w) * e * a, q["P0"] + (w - (q["P0"] - T) @ a) * a, 1.0 * r_b), "gear_bay")
    return b


@part("on the ground under the retraction bearing; the gear is down, the belly door shut, starboard leg", "own sizes on lib/gear.py; skin, opening, doors, brace and well placed by the rules of parts/gear_fit.py")
def gear_main(kind="oleo", height=2.30, d=1.10, w=0.40, rim=0.51, twin=0.72, axles=1, gap=1.45, squat=0.030, r=0.105, trail=0.0, retract=90.0, brace=True, brace_at=0.0, doors=True, well=True, skin=False, wing_gap=0.0,
              belly_gap=0.0, wing_top=(0.0, 0.0), dihedral=0.0, ramp=(0.0, 0.0), skin_file="", style="slotted", holes=9, stroke=0.28, n=72):
    """Main leg that folds inboard, with wheels, a folding side brace beside it, three doors and the well.
      kind      oleo (straight strut, torque links) | trailing (trailing arm);  height = of the retraction bearing over the ground (m);  r = radius of the leg (m)
      d, w, rim, twin, squat, style, holes   as `wheel`;  axles 1 | 2 | 3 with `gap` between them (a bogie)
      trail     axle behind the bearing (m): an oleo leg then leans and its axis is square to it, so that it folds straight inboard and needs a narrow slot
      retract   degrees; in a wing with dihedral 90 less the dihedral, so that the leg lies along the wing;  stroke = visible chrome of the strut (m)
      brace, doors, well 0 | 1;  brace_at = how far below the bearing the brace holds the leg (m; 0 = well below the skin)
      wing_gap, belly_gap   your lower skin: how far below the bearing at the leg and under the folded wheels (m; 0 = as near as the leg and the wheels allow);  skin 1 = also that piece of skin
      wing_top  your upper skin: how far above the bearing at the leg; a second value: over the wheels (m; 0 = not known: nothing is checked against it, `fit` says what is needed)
      dihedral  both skins of the wing rise outboard (deg);  ramp = where the lower skin leaves the wing and where it has reached belly_gap, two distances inboard of the leg (m; 0 = by itself)
      skin_file instead of these five: JSON {"axes": "xfwd", "triangles": [x, y, z, ...]} of your own aeroplane round the leg (starboard, origin as this part's); opening and doors then lie on your skin exactly
      doors     one on the leg, held by four rods; one hinged at the outer edge of the opening, open while the gear is down; one under the wheels that opens only while the gear moves"""
    T, deg, slope = A([0.0, 0.0, height]), float(retract), np.tan(np.radians(dihedral))
    X = A([trail, 0.0, 0.5 * d - squat])
    L = height - X[2]
    lean = np.arctan2(trail, L) if kind == "oleo" else 0.0
    ax, L = A([np.cos(lean), 0.0, np.sin(lean)]), L / np.cos(lean)                                             # the retraction axis, square to the leg
    t0 = L - 0.5 * d                                                                                           # the tread nearest to the bearing
    axle_x = [trail + (i - 0.5 * (axles - 1)) * gap for i in range(int(axles))]
    turned = lambda V, k=25, full=True: gear_fit.swing(V, T, ax, -deg, k if full else 2)                        # points in k positions from down to up

    # ---- the leg without its wheels
    kw = dict(axle_r=0.5 * r, brake_side=0, holes=0, bolts=0)
    k_wheels = lambda ins: len(G.wheel_set(X, d, w, rim, twin=twin, style="disc", n=16, axle_r=0.5 * r, brake_side=0, holes=0, bolts=0, axle_in=ins + 0.3 * r).meshes)
    inset, span = 0.0 if twin else 0.5 * w + 0.6 * r + 0.012, 1.7 * r
    knee = (trail - 0.52 * d, 0.0, X[2] + 0.36 * d) if kind == "trailing" else None
    leg = _bare(G.main_leg(kind, T, X if knee else T - [0, 0, L], d, w, rim, twin=twin, knee=knee, r=r, stroke_shown=stroke, style="disc", n=16, span=span, **kw), k_wheels(inset))
    leg = leg.moved(G.rotation_about((0, 1.0, 0), -lean, T)) if lean else leg
    if axles > 1:
        leg.take(truck(X, gap, int(axles), twin, 0.80 * r))
    foot = A([knee[0], -inset, knee[2]]) if knee else X - [0, inset, 0]
    down = np.linalg.norm(foot - T) if not knee else T[2] - foot[2]
    firm = 0.86 * down if knee else L - stroke - 1.2 * r - 0.06                                                # things may be fastened to the leg down to here
    line = lambda s: T + (foot - T) * s / down                                                                 # the leg's line, s metres from the bearing

    # ---- the skin: as low as the wheels need it inboard, as near to the bearing as the leg allows outboard of them
    wheels = turned(np.vstack([_tyre_rings((x, y, X[2]), d, w, rim) for x in axle_x for y in ((-0.5 * twin, 0.5 * twin) if twin else (0.0,))]), 181)
    D = float(belly_gap) or 0.075 + height - float(wheels[-1, :, 2].min())
    xlim, ylim = (min(axle_x[0], 0.0) - 1.2 * d, max(axle_x[-1], 0.0) + 1.2 * d), (float(wheels[..., 1].min()) - 0.6, 3.0)
    inside = lambda S: -float(wheels[wheels[..., 2] > S.z(wheels[..., 0], wheels[..., 1]), 1].max()) - 0.045       # the wheels stay inboard of this line while they are in the wing
    y_b, upper = inside(gear_fit.under(height - D, height - D, 0.1, 0.2, xlim, ylim)), None
    y1, y2 = (tuple(ramp) + (0.0, 0.0))[:2]
    level = lambda q: gear_fit.under(height - q, height - D, y1 or min(1.35 * q + 0.02, 0.6 * y_b), y2 or max(y_b, y1 + 0.1), xlim, ylim, slope)
    up = turned(gear_fit.points(leg), full=False)[1]
    if skin_file:
        S, upper = gear_fit.own_skin(skin_file, xlim, ylim)
        y_b = inside(S)
    else:
        gap_, near = float(wing_gap) or 1.4 * r + 0.055, up[up[:, 1] > -y_b]
        while not wing_gap and gap_ < D and (near[:, 2] - level(gap_).z(near[:, 0], near[:, 1])).min() < 0.045:
            gap_ += 0.01
        S = level(gap_)
        y_b = inside(S) if y1 else y_b
    i_ = np.arange(0.3 * y_b, y_b, 0.01)
    y_w = y_b                                                                                                  # where the first wheel comes in
    steep = i_[1:][(np.diff(S.z(*np.meshgrid(np.linspace(-3 * r, 3 * r, 13), -i_)), axis=0) < (-0.006 if skin_file else -0.012)).any(1)]      # where the side of the belly fairing begins: that belongs to the wide opening, the slot ends before it
    y_b = min(y_b, float(steep[0]) - 0.08) if len(steep) else y_b
    near = up[up[:, 1] > -y_b]
    low = float((near[:, 2] - S.z(near[:, 0], near[:, 1])).min())                                              # room between the folded leg and its door
    gap_ = height - float(S.z(np.linspace(-1.5 * r, 1.5 * r, 7), 0.0).min())
    tops = (tuple(wing_top) + (0.0, 0.0))[:2]
    if any(tops):
        z_ = [height + t if t else 99.0 for t in tops]
        plane = lambda x, y, y_u=y1 or y_b: np.where(np.asarray(y) > -y_u, z_[0] + slope * np.asarray(y), z_[1])
        mesh = upper
        upper = plane if mesh is None else lambda x, y: np.minimum(plane(x, y), mesh(x, y))

    # ---- the brace, beside the leg on its forward side
    r_b, q = 0.30 * r, None
    if brace:
        hold = float(brace_at) or min(max(0.42 * L, gap_ + 0.18 * L), firm)
        at, n_up = line(hold), A([-ax[2], 0.0, ax[0]])
        side = (at - T) @ ax - (1.28 * r + 1.8 * r_b + 0.016)
        place = lambda p: T + side * ax - [0, p[0], 0] + p[1] * n_up
        flat = lambda f, dz: lambda i: (f(np.full(np.shape(i), side * ax[0]), -np.asarray(i, float)) + dz - height - side * ax[2]) / ax[0]      # a height of the wing in the plane of the brace
        fits = lambda top: gear_fit.side_brace((T - at) @ n_up, -at[1], deg, r, r_b, y_b - 0.02, -side * ax[2] / ax[0], top, flat(S.z, 0.030))
        q = fits(None) or fits(flat(upper, -0.012) if upper else lambda i: 9.0 + 0 * i)
    if q:
        q = dict(q, P0=place(q["P0"]), P1=place(q["P1"]), bend=(A([0, -q["bend"][0], 0]) + q["bend"][1] * n_up).tolist(), knee=A([place(k) for k in q["knee"]]))
        leg.take(_side_lug(at, q, r_b, ax))

    # ---- the opening
    P = turned(gear_fit.points(leg), 91).reshape(-1, 3)
    P = P[P[:, 2] > S.z(P[:, 0], P[:, 1]) - 0.02]                                                              # what of the leg is ever inside the wing: the opening must be that wide
    in_leg, in_bay = P[P[:, 1] > -y_b - 0.004, 0], P[P[:, 1] <= -y_b, 0]
    B = A([q["P0"], *q["knee"]]) if q else np.zeros((0, 3))
    xs = [v for x in B[B[:, 2] > S.z(B[:, 0], B[:, 1]) - 2 * r_b, 0] for v in (x - 1.8 * r_b - 0.006, x + 1.8 * r_b + 0.006)]
    x0, x1 = min([in_leg.min(), *xs]) - 0.022, max([in_leg.max(), *xs]) + 0.022
    in_wing = wheels[wheels[..., 2] > S.z(wheels[..., 0], wheels[..., 1]) - 0.02]
    y_f = y_a = y_b
    if y_w > y_b + 0.02:                                                                                       # the slot ends before the first wheel: beside it the opening goes only as far outboard as the wheels need there
        y_f, y_a = (-float(in_wing[k, 1].max(initial=-y_w - 0.3)) - 0.028 for k in (in_wing[:, 0] < x0, in_wing[:, 0] > x1))
        y_f, y_a = (max(y_b, min(y, -float(P[k, 1].max(initial=-9.0)) - 0.004)) for y, k in ((y_f, P[:, 0] < x0 + 0.002), (y_a, P[:, 0] > x1 - 0.002)))      # and a leaning leg passes there: the slot widens by 2 cm at most
        x0, x1 = min(x0, P[P[:, 1] > -y_f - 0.004, 0].min() - 0.022), max(x1, P[P[:, 1] > -y_a - 0.004, 0].max() + 0.022)
    b0, b1 = min(in_wing[:, 0].min() - 0.06, in_bay.min() - 0.03, x0 - 0.05), max(in_wing[:, 0].max() + 0.06, in_bay.max() + 0.03, x1 + 0.05)
    y_in = float(wheels[..., 1].min()) - 0.05
    r_o, y_t = 0.030, -0.02 * d
    m, (l0, l1) = 0.005 if skin_file else 0.003, (x0, x1)                                                     # gap round the doors: 3 mm, 5 on a skin of flat triangles
    edge = np.zeros((0, 3))
    if doors:                                                                                                  # the door on the leg on its way back down: outboard of the bearing it passes above the skin
        u, v = np.meshgrid([x0 + m, x1 - m], np.linspace(max(-y_b, -3 * gap_), y_t - m, 40))
        edge = np.vstack([[*q, float(S.z(*q)) + t] for q in zip(u.ravel(), v.ravel()) for t in (0.0, 0.022)])
        edge = gear_fit.swing(edge, T, ax, deg, 91).reshape(-1, 3)
        edge = edge[(edge[:, 1] > y_t - 0.5 * m) & (edge[:, 2] > S.z(edge[:, 0], edge[:, 1]) - 0.01)]
        l0, l1 = min(x0, edge[:, 0].min() - 2 * m), max(x1, edge[:, 0].max() + 2 * m)                         # a leaning leg takes its door forward there: the hinged door is wider than the slot
        l0, l1 = (min(l0, x0 - 0.015) if l0 < x0 - 0.004 else x0), (max(l1, x1 + 0.015) if l1 > x1 + 0.004 else x1)
    y_o = max(gap_, gap_ * np.tan(np.radians(0.5 * deg)), edge[:, 1].max(initial=0.0)) + 0.012 + r_o           # outside the corner of the door on the leg at every angle
    r_c = float(np.clip(0.9 * min(x0 - b0, b1 - x1), 0.02, 0.14 * d))
    way = np.vstack([in_wing[:, :2], P[P[:, 1] <= -y_b, :2]])                                                  # where wheels and foot of the leg come through the skin
    r_f, r_a = (_corner(way, x, -y, s, r_c, room - 0.02) for x, y, s, room in ((b0, y_f, -1, x0 - b0), (b1, y_a, 1, b1 - x1)))
    P = [(b0, y_in, r_c), (b1, y_in, r_c), (b1, -y_a, r_a), *([(x1, -y_a, 0.03)] if y_a > y_b else []), (x1, -y_b, 0.0), *([(x1, y_t, 0.0), (l1, y_t, 0.0)] if l1 > x1 else []), (l1, y_o, r_o), (l0, y_o, r_o),
         *([(l0, y_t, 0.0), (x0, y_t, 0.0)] if l0 < x0 else []), (x0, -y_b, 0.0), *([(x0, -y_f, 0.03)] if y_f > y_b else []), (b0, -y_f, r_f)]
    opening = Outline.poly([p[:2] for p in P], [p[2] for p in P])
    if skin_file:                                                                                              # a cove or the end of the wing inside the slot
        u, v = np.meshgrid(np.arange(l0, l1 + 0.02, 0.02), np.linspace(-y_b, y_o, 40))
        dz = np.abs(np.diff(S.z(u, v), axis=1))
        j, i = np.unravel_index(dz.argmax(), dz.shape)
        if dz[j, i] > 0.05:
            x, y = u[j, i], v[j, i]
            raise ValueError(f"your lower skin has a step {abs(x):.2f} m {'behind' if x > 0 else 'ahead of'} the bearing and {abs(y):.2f} m {'outboard' if y > 0 else 'inboard'} of it; the leg needs an even skin from {-l0:.2f} m ahead "
                             f"to {l1:.2f} m behind: move the bearing (with trail= the axle may stay where it is) or take a thinner leg")

    # ---- doors, smaller than the opening by the gap m all round
    dl, on = [], lambda x, y: (x, y, float(S.z(x, y)))
    if doors:
        x_ = x1 - m - 0.018 * ax[2]                                                                            # a leaning leg moves its door aft while the thickness of the door leaves the opening
        rib = Outline.poly([(x0 + m, -y_b + m), (x_, -y_b + m), (x_, y_t - m), (x0 + m, y_t - m)], (0.004, 0.004, 0.012, 0.012))
        leg.take(G.leg_door(S, rib, T, ax, -deg))
        zs = [min(max(f * y_b, gap_ + 0.10 * f * L), firm) for f in (0.42, 0.80)]
        pads = [turned(line(z_)[None], full=False)[1, 0] for z_ in zs]                                         # where these points of the leg lie when it is up
        leg.take(_links_to_door(S, [line(z_) for z_ in zs], [max(p[1], -y_b + 0.05) for p in pads], (pads[0][0] - 0.8 * r, pads[0][0] + 0.8 * r), T, ax, deg, max(0.14 * r, 0.006)))
        tongue = [(x1 - m, -y_a - m), (x1 - m, -y_b - m)][y_a <= y_b:] + [(x0 + m, -y_b - m), (x0 + m, -y_f - m)][:2 - (y_f <= y_b)] if y_a > y_b or y_f > y_b else []
        belly = [(b0 + m, y_in + m), (b1 - m, y_in + m), (b1 - m, -y_a - m), *tongue, (b0 + m, -y_f - m)]
        belly = Outline.poly(belly, (r_c, r_c, r_a, *[0.0] * len(tongue), r_f))
        dl = [G.gear_door("main_R", S, belly, (on(b0 + 0.1, y_in), on(b1 - 0.1, y_in)), open=-86.0, seq="transit")]
        k = m if (l0, l1) == (x0, x1) else 2 * m                                                               # where it is wider than the slot it has a piece of skin beside it there
        lid, reach = Outline.poly([(l0 + m, y_t + k), (l1 - m, y_t + k), (l1 - m, y_o - m), (l0 + m, y_o - m)], (0.0, 0.0, r_o, r_o)), y_o - y_t
        way = turned(gear_fit.verts(leg), 13).reshape(-1, 3)
        past = gear_fit.lean(way, (y_o, on(0.5 * (l0 + l1), y_o)[2]), reach)
        dl.append(G.gear_door("trunnion_R", S, lid, (on(l0 + 0.04, y_o), on(l1 - 0.04, y_o)), open=90.0 + past, seq="down", rest=1.0))
    out = G.retract_leg("gear_main_R", T, ax, -deg, leg, doors=dl, braces=[_brace_parts("main_R", "gear_main_R", q, ax, r_b)] if q else [])
    for i, x in enumerate(axle_x):
        out += wheel_nodes((x, 0, X[2]), d, w, rim, squat, twin, True, style, holes, 10, ground=0.0, n=n, axle_r=0.5 * r, parent="gear_main_R", tag=f"_{i + 1}" if axles > 1 else "")
    out[0].info.update(leg_room=low, no_brace=bool(brace and not q), upper=upper)
    way_up = turned(foot[None], full=False)[1, 0] - T                                                          # along the folded leg
    hangers = _hangers(T, ax, max(span, 0.86 * span + 0.014), ((l0 + 0.001) / ax[0], (l1 - 0.001) / ax[0]), q, 0.55 * r, r_b, pins=((x0 + 0.001) / ax[0],))
    return out + _housing(out, S, opening, well, skin, "Wheel well", hangers, lug=1.6 * r, slot=(x0, x1, y_b, float(way_up[2] / way_up[1])))


def _corner(way, x, y, s, least, most, clear=0.028):
    """Largest radius for the outboard corner (x, y) of an opening, s = 1 aft, -1 forward, that leaves the points `way` (n, 2) `clear` metres: a round tyre does not need the corner, and there the wing may end already."""
    for q in np.arange(most, least, -0.01):
        d = way - [x - s * q, y - q]
        if (np.linalg.norm(d[(s * d[:, 0] > 0) & (d[:, 1] > 0)], axis=1) <= q - clear).all():
            return float(q)
    return least


def _tyre_rings(c, d, w, rim, n=72):
    """Points of a tyre's outside about the axle c (the crown of lib.gear.tyre): what must fit into a well."""
    s = A([-1.0, -0.93, -0.8, -0.5, 0.0, 0.5, 0.8, 0.93, 1.0])
    rm = 0.5 * rim + 0.46 * 0.5 * (d - rim)
    R, t = rm + (0.5 * d - rm) * (1 - np.abs(s) ** 2.9) ** (1 / 2.35), np.linspace(0, 2 * np.pi, n, endpoint=False)
    return A(c) + np.stack([np.outer(np.cos(t), R), np.tile(0.5 * w * s, (n, 1)), np.outer(np.sin(t), R)], -1).reshape(-1, 3)


def _housing(out, S, opening, well, skin, name, hangers, lug, slot=None):
    """The well and the skin of a folding leg whose parts are `out`.  Its roof lies 35 mm (and a 30 mm frame) over the highest point of the travel.  slot = (x0, x1, y_b, rise): a leg that folds across a wing: a low roof,
    18 mm over what lies between x0 and x1 and rising outboard with the folded leg (`rise` metres a metre), a high one over the wheels; both stay 6 mm under the caller's upper skin if the pieces do.  Leaves with the
    leg: the skins for gear_fit.faults(), the outline of the opening and the heights for the note.  -> [Part] or []"""
    base = {p.id: (gear_fit.points if p.id == out[0].id else gear_fit.verts)(p) for p in out if p.meshes and not p.id.startswith("gear_door")}
    P = np.vstack([base[i] @ M[:3, :3].T + M[:3, 3] for g in np.linspace(1.0, 0.0, 61 if slot else 17) for i, M in gltf.pose(out, {"gear": g}).items() if i in base])
    H, upper, frame = out[0].pivot["origin"][2], out[0].info.get("upper"), 0.030
    ring = gear_fit._ring(opening.pts)
    if slot:
        x0, x1, y_b, rise = slot
        h, i = P[:, 2] - rise * P[:, 1], -P[:, 1]
        need = float(h[i <= y_b].max())                                                                        # height of the low roof over the bearing's line
        far = i[(h > need + 0.006) & (i > y_b)]
        y_r = max(y_b, float(far.min()) - 0.030) if len(far) else y_b
        y_r = y_b if y_r < y_b + 0.03 else y_r
        bay, z0, z1 = float(P[i >= y_r, 2].max()), need + 0.018, 0.0
        z1 = bay + 0.035 + frame
        if upper is not None:                                                                                  # as high as the skin lets it, but over the pieces in any case
            u = ring[ring[:, 1] > -y_b + 1e-3, 0]
            u, v = np.meshgrid(np.linspace(u.min(), u.max(), 9), np.linspace(-y_r, opening.hi[1], 40))
            top, q = upper(u, v), P[i <= y_r]
            line = lambda k: float((q[:, 2] - k * q[:, 1]).max())                                              # height at y = 0 of the lowest roof of slope k over the pieces
            rise = min((rise + e for e in np.linspace(0.0, 0.08, 17)), key=lambda k: round(max(float((line(k) + k * v - top).max()), -0.024), 4))      # steeper than the leg where the wing is thin inboard
            need = line(rise)
            z0 = max(min(need + 0.018, float((top - rise * v).min()) - 0.006), need + 0.004)
            u, v = np.meshgrid(np.linspace(opening.lo[0], opening.hi[0], 25), np.linspace(opening.lo[1], -y_r - 1e-6, 40))
            z1 = max(min(z1, float(upper(u, v).min()) - 0.006), bay + 0.004)
            frame = min(frame, z1 - bay - 0.010)
        roof = gear_fit.Roof(S, ring, x0, x1, y_b, y_r, (z0, rise), max(z1, z0 - rise * y_r))
        roof = roof.over(P, upper) if y_r > y_b else roof
        fit = dict(slot_needs=need + 0.018 - H, bay_needs=bay + 0.035 - H, bay_from=y_r, slot_roof_up=[roof.slot(opening.hi[1]), roof.slot(-y_r)], well_top_up=roof.high,
                   upper_skin="warnings hold everything against it" if upper is not None else "not given, not checked: give wing_top or skin_file")
    else:
        roof = float(P[:, 2].max()) + 0.035 + frame
        fit = dict(well_top_up=roof)
    m = gear_fit.sheet(S, opening)
    Q = gear_fit.along(ring, S)
    out[0].info.update(skin=m.V[m.F], lug=lug, plan=(S, ring, roof), opening=Q, fit=dict(bearing_up=H, wing_gap=H - float(S.z(0.0, 0.0)), belly_gap=H - float(Q[:, 2].min()), **fit))
    if not (well or skin):
        return []
    b = own("well", name)
    if well:
        b.take(gear_fit.well(S, opening, roof, frame=frame), hangers)
    if skin:
        b.add(m, "livery_side")
    return [b]


@part("on the ground under the retraction bearing; the gear is down, the nose doors are open", "own sizes on lib/gear.py; brace, doors and well placed by the rules of parts/gear_fit.py")
def gear_nose(height=1.75, d=0.70, w=0.22, rim=0.33, twin=0.42, squat=0.015, r=0.070, rake=6.0, retract=86.0, max_deg=65.0, brace=True, brace_at=0.0, doors=True, well=True, skin=False, lamps=2, holes=8, stroke=0.18, n=64):
    """Steered nose leg that folds forward, with two clamshell doors, folding drag brace, taxi lamps and the well.
      height, r       bearing over the ground, radius of the cylinder (m);  rake = the strut leans forward (deg);  d, w, rim, twin, squat, holes as `nose_wheel`
      retract, max_deg   folding and steering angle (deg);  brace, doors, well, skin 0 | 1;  brace_at = how far down the strut the brace holds it (m; 0 = 36 %);  lamps 0 .. 3;  stroke = visible chrome (m)"""
    T = A([0.0, 0.0, height])
    zc = 0.5 * d - squat
    X = A([-np.tan(np.radians(rake)) * (height - zc), 0.0, zc])
    la = [dict(p=(-np.tan(np.radians(rake)) * 0.36 * height - 1.86 * r, y, 0.64 * height), r=0.78 * r) for y in (np.linspace(-1.57 * r, 1.57 * r, int(lamps)) if lamps > 1 else np.zeros(int(lamps)))]
    legs = G.oleo_nose(T, X, "twin" if twin else "two", r_cyl=r, r_piston=0.72 * r, stroke_shown=stroke, tyre_d=d, tyre_w=w, rim_d=rim, twin=twin, max_deg=max_deg, lamp=la, style="disc", n=16, holes=0, bolts=0)
    k = sum(len(b.meshes) for sg in ((-1, 1) if twin else (0,)) for b in (G.tyre((0, 0, 1), 0.3, w, 0.5 * rim, squat=0.01, n=16), G.wheel((0, 0, 0), 0.5 * rim, w, side=sg, style="disc", holes=0, bolts=0))) + (1 if twin else 0)
    steer = legs[1]
    b = _bare(Bag(steer.meshes), k)
    steer.meshes = b.meshes
    span = 1.7 * r
    legs[0].take(Bag([(G.rod(T - [0, span, 0], T + [0, span, 0], 0.80 * r), "gear_leg")]))                     # the retraction bearing
    r_b, q, L = 0.32 * r, None, float(np.linalg.norm(X - T))
    if brace:
        hold = float(brace_at) or 0.36 * L
        q = gear_fit.folding_brace(T, X, (-1.0, 0, 0), (0, 1.0, 0), retract, hold, r + 1.3 * r_b + 0.008, 1.16 * r + 1.4 * r_b + 0.02)
        legs[0].take(_lug(T + hold * (X - T) / L, q, r_b))

    # ---- the skin just under the folded wheel and strut, an opening as long as the travel needs
    ring = X + 0.5 * d * np.stack([np.cos(np.linspace(0, 2 * np.pi, 72)), np.zeros(72), np.sin(np.linspace(0, 2 * np.pi, 72))], 1)
    way = gear_fit.swing(ring, T, (0, 1.0, 0), retract, 49)
    rest = gear_fit.swing(np.vstack([gear_fit.verts(p) for p in legs]), T, (0, 1.0, 0), retract)
    z_s = min(float(way[-1, :, 2].min()) - 0.06, float(rest[-1, :, 2].min()) - 0.045)
    P = np.vstack([way.reshape(-1, 3), rest.reshape(-1, 3)])
    P = P[P[:, 2] > z_s - 0.02]                                                                                # what is ever inside the nose
    half = max(0.5 * twin + 0.5 * w + 0.05, float(np.abs(P[:, 1]).max()) + 0.03)
    x0, x1 = float(P[:, 0].min()) - 0.045, float(P[:, 0].max()) + 0.035
    S = gear_fit.under(z_s, z_s, 0.1, 0.2, (x0 - 0.8, x1 + 0.8), (-half - 0.9, half + 1.6))
    dl, m = [], 0.003
    if doors:
        for s, t in ((1, "R"), (-1, "L")):
            o = Outline.poly([(x0 + m, m * s), (x1 - m, m * s), (x1 - m, (half - m) * s), (x0 + m, (half - m) * s)], (0.0, 0.0, 0.05, 0.05))
            dl.append(G.gear_door(f"nose_{t}", S, o, ((x0 + 0.05, s * half, z_s), (x1 - 0.05, s * half, z_s)), open=88.0 * s, seq="down", rest=1.0))
    out = G.retract_leg("gear_nose", T, (0, 1.0, 0), retract, legs, doors=dl, braces=[_brace_parts("nose", "gear_nose", q, (0, 1.0, 0), r_b)] if q else [])
    out += wheel_nodes(X, d, w, rim, squat, twin, False, "slotted", holes, 8, ground=0.0, n=n, axle_r=0.5 * r, parent="nose_steer")
    opening = Outline.poly([(x0, -half), (x1, -half), (x1, half), (x0, half)], 0.05)
    return out + _housing(out, S, opening, well, skin, "Nose wheel well", _hangers(T, (0, 1.0, 0), span, (-half + 0.001, half - 0.001), q, 0.80 * r, r_b), lug=1.6 * r)


# ------------------------------------------------------------------------------------------------ wing pieces
def _ends(W, caps, mat="livery_plan"):
    """Flat faces over the cut ends of a wing piece."""
    b = Bag()
    for s, sg in caps:
        x = 0.5 * (1 - np.cos(np.linspace(0, np.pi, 40)))
        sec = W.pf.section(s)
        P = np.vstack([sec.point(x[::-1], sec.airfoil.upper(x[::-1])), sec.point(x[1:], sec.airfoil.lower(x[1:]))])
        b.add(planar_cap(P, sg * W.e_span), mat)
    return b


def track_fairing(W, y, x_lo, chord, pivot_deg, lever, tag):
    """Flap-track fairing under the wing at span y: its front half stays, its tail droops with the flap about the upper edge of the cut, `pivot_deg` at the lever angle `lever`.  Turning about the upper edge pushes the
    lower edge of the tail forward into the front half, so no gap opens (sfo3d closes it with a sleeve: js/aircraft/highlift.js).  -> (fixed Bag, moving Part)"""
    split = x_lo + 0.02
    fixed, moving = wing.canoe(W, float(y), x_lo - 0.30, 1.10, 0.075 * chord, 0.036 * chord, split=split)
    ring = moving.meshes[-1][0].V                                                                              # its flat front end
    c, top = ring.mean(0), ring[:, 2].max()
    M = np.diag([1.0, 0.96, 0.96, 1.0])
    M[1, 3], M[2, 3] = c[1] * 0.04, top * 0.04 - 0.002                                                         # a little slimmer than the front half, flush on top
    pv = record("flap", (c[0], c[1], top - 0.25 * (top - ring[:, 2].min())), W.e_span, max=float(pivot_deg), settings=[0.0, float(pivot_deg)], lever=float(lever))
    return fixed, own(f"fairing_R{tag}", "Tail of a flap-track fairing", pv).take(moving.moved(M))


@part("leading edge of the inner end; flap and spoilers in", "own sizes on lib/wing.py; path of the flap: flap_path.py, idea after sfo3d wf/flaps")
def flap(kind="fowler", chord=2.60, span=2.60, taper=0.88, sweep=6.0, thick=0.13, x_lo=0.0, x_lip=0.0, max=35.0, settings=(), travel=0.42, aft_first=2.0, slot=0.030, fairings=2, fairing_droop=0.65, spoilers=2, spoiler_open=50.0):
    """Piece of wing with a flap in its cove, track fairings and spoilers.
      kind       fowler (runs aft on tracks) | slotted (drop hinge) | double (fowler with a fixed fore vane);  chord, span (m), taper, sweep (deg, leading edge), thick (share)
      x_lo, x_lip   chord shares where the lower skin ends and where the upper skin ends (the lip); 0 = 0.68 and 0.82, slotted 0.72 and 0.80;  max, settings (deg; none = 0, 30, 60, 100 % of max)
      travel     whole aft travel in flap chords;  aft_first = how much the travel leads the angle (1 = in proportion, 2 = default);  slot = open slot in flap chords
      fairings   number of track fairings, their tails droop by fairing_droop x the flap angle;  spoilers = number of panels, spoiler_open (deg)"""
    x_lo, x_lip = x_lo or (0.72 if kind == "slotted" else 0.68), x_lip or (0.80 if kind == "slotted" else 0.82)
    settings = settings or tuple(round(q * max, 1) for q in (0.0, 0.3, 0.6, 1.0))
    dx = float(np.tan(np.radians(sweep)) * span)
    pf = wing.Planform([(0.0, 0.0, chord, 0.0, 0.0), (span, dx, chord * taper, 0.0, 0.0)], [(0, naca230xx(thick))])
    W = wing.Wing(pf)
    y0, y1 = 0.10, span - 0.10
    cf = (1 - x_lo) * chord * 0.5 * (1 + taper)
    aft = travel * cf
    if kind == "slotted":
        fl = W.slotted_flap(y0, y1, x_lo, x_lip, max, settings, (x_lip - 0.03, -0.035 * chord), gap=0.006)
    else:
        fl = W.fowler_flap(y0, y1, x_lo, x_lip, max, settings, (aft, 0.0), vane=(x_lo, x_lo + 0.045) if kind == "double" else None)
    if spoilers:                                                                                               # nearer than 60 mm to the lip its recess stands in the stowed flap
        W.spoiler(y0 + 0.15, y1 - 0.15, x_lip - 0.155, x_lip - 0.060 / chord, spoiler_open, n=int(spoilers))
    parts = W.build()
    w = parts[0].take(_ends(W, [(0.0, -1.0), (span, 1.0)]))
    if kind != "slotted":
        lips = []
        for s in np.linspace(y0 + 0.08, y1 - 0.08, 4):
            sec = pf.section(s)
            lips.append(sec.point(A(x_lip), A(float(sec.airfoil.upper(x_lip)) - 0.004 / sec.chord)))
        row = flap_path.solve(fl, lips, aft, slot * cf, aft_first)
        fl.pivot = dict(fl.pivot, travel=row[-1][1:], path=row)
    for i, y in enumerate(np.linspace(y0, y1, int(fairings) + 2)[1:-1]):
        fixed, tail = track_fairing(W, y, x_lo, float(pf.chord(y)), fairing_droop * max, max, f"_{i + 1}")
        w.take(fixed)
        parts.append(tail)
    return parts


@part("leading edge of the cut end of the wing piece", "own sizes on lib/wing.py winglet()")
def winglet(chord=1.60, wing=1.80, taper=0.75, wing_sweep=26.0, dihedral=5.0, thick=0.11, height=1.50, cant=15.0, sweep=38.0, blend=0.70, tip_chord=0.45, toe=1.0):
    """Blended winglet on a piece of wing (one tapered panel).
      chord, wing   chord at the cut end, length of the piece (m), taper = chord at the tip / chord, wing_sweep (deg, leading edge), dihedral (deg), thick (share)
      height, cant  height above the tip (m), angle outward from upright (deg; 80 and more = a raked tip);  sweep (deg, leading edge);  blend = radius of the bend (m)
      tip_chord (m), toe (deg, + = leading edge outward)"""
    from lib import wing as WG
    x1, z1 = np.tan(np.radians(wing_sweep)) * wing, np.tan(np.radians(dihedral)) * wing
    pf = WG.Planform([(0.0, 0.0, chord, 0.0, 0.0), (wing, x1, chord * taper, z1, -1.0)], [(0, naca4c(0.018, 0.4, thick))])
    W = WG.Wing(pf)
    b = WG.winglet(pf, height, cant, sweep, blend, tip_chord=tip_chord, toe=toe, airfoil=naca4c(0, 0, 0.09))
    out = W.build()
    out[0].take(_ends(W, [(0.0, -1.0)]))
    return out + [new_part("winglet_R", parent="wing_R").take(b)]


# ------------------------------------------------------------------------------------------------ flight deck
@part("floor line: x = 0 at the tip of the nose, z = 0 at the cabin floor", "own control lines on lib/body.py, glazing.py, interior.py")
def windshield(width=1.62, crown=1.42, nose=1.55, rake=38.0, post=0.022, frame=0.040, seats=2, rows=1, window=True):
    """Nose section with a wrap-round windshield, its frame, crew side windows and the flight deck behind.
      width, crown   of the cabin (m; crown = its height over the floor);  nose = length ahead of the windshield (m);  rake = the glass leans this far from level (deg)
      post           half width of the centre post (m), 0 = one pane;  frame = width of the frame (m);  seats 1 | 2, rows 1 | 2;  window = crew side windows 0 | 1"""
    W, k = 0.5 * width, crown
    xb = nose                                                                                                  # foot of the glass
    zb = 0.56 * k
    xt = xb + (0.985 * k - zb) / np.tan(np.radians(rake))
    x1 = xt + 1.75
    b = Body(crown=[(0.0, 0.08), (0.04, 0.20), (0.16, 0.30), (0.45 * xb, 0.40 * k), (0.8 * xb, 0.505 * k), (xb, zb), (0.5 * (xb + xt), 0.795 * k), (xt, 0.965 * k), (xt + 0.45, k), (x1, k)],
             keel=[(0.0, 0.08), (0.04, -0.03), (0.16, -0.11), (0.5 * xb, -0.21), (xb, -0.27), (xt, -0.30), (x1, -0.30)],
             half=[(0.0, 0.0), (0.04, 0.13), (0.16, 0.25), (0.5 * xb, 0.62 * W), (xb, 0.86 * W), (xt, 0.985 * W), (xt + 0.5, W), (x1, W)],
             zmw=[(0.0, 0.08), (0.5 * xb, 0.16), (xb, 0.34), (xt, 0.44), (x1, 0.46)], n_top=[(0.0, 2.0), (xb, 2.25), (xt, 2.2), (x1, 2.05)], n_bot=[(0.0, 2.0), (x1, 2.2)],
             creases={"crown": (xb,)}, ends=("tip", "open"))
    side_z = 0.60 * k
    ws = glazing.windshield(b, [glazing.limit_plan([(0.0, xb + 0.03), (0.5 * W, xb + 0.075), (0.9 * W, xb + 0.33)], "aft"), glazing.limit_side([(xb, side_z - 0.03), (xt + 0.3, side_z + 0.02)], "above"),
                                glazing.limit_lean((xt + 0.02, side_z), (xt + 0.20, 0.95 * k), "fwd"), glazing.limit_plan([(0.0, xt - 0.03), (0.5 * W, xt + 0.015), (0.8 * W, xt + 0.1)], "fwd")], radii=(0.07, 0.05, 0.10),
                            post=post or None, frame=frame)
    holes = [ws]
    if window:
        p = [(xt + 0.09, side_z), (xt + 0.235, 0.875 * k), (xt + 0.62, 0.875 * k), (xt + 0.64, side_z)]
        holes += glazing.side_window(b, "crew", p, 0, r=(0.05, 0.05, 0.10, 0.10), frame=0.026)
    cutout = b.skin(holes)
    fus, shield = own("nose", "Nose section").add(cutout["skin"], "livery_side"), new_part("windshield")
    for o in holes:
        shield.take(glazing.glaze(b, o, cutout[o.name], bulge=0.012))
    lin, deck = new_part("cabin_lining"), new_part("cockpit_interior")
    z = 0.0
    lin.take(interior.cabin_lining(b, xb + 0.10, x1 - 0.02, z, openings=holes))
    lin.take(interior.bulkhead(b, x1 - 0.06, z0=z))
    xp = xb + 0.34
    zp = 0.60 * k
    deck.take(interior.panel(b, xp, 0.27 * k, zp, displays=[(y * W, 0.49 * k, 0.36 * W, 0.15 * k) for y in (-0.52, 0.0, 0.52)]), interior.glareshield(b, xb + 0.12, xp + 0.03, zp))
    ys = (-0.52 * W, 0.52 * W) if seats > 1 else (0.0,)
    for y in ys:
        deck.take(interior.yoke((xp + 0.20, y, 0.385 * k)))
    st = new_part("cabin_seats", qty=int(seats * rows))
    for i in range(int(rows)):
        for y in ys:
            st.take(interior.seat((xp + 0.40 + 0.95 * i, y, z), w=min(0.50, 0.62 * W), back_h=0.44 * k))
    return [fus, shield, lin, deck, st]


# ------------------------------------------------------------------------------------------------ what can go wrong with a caller's own numbers
def warnings(name, parts, steps=9):
    """Faults of a part built with other numbers than the defaults: a flap that touches the wing; a leg, a wheel, a brace or a door that goes through the skin, the well or each other in one of `steps`
    positions (0 = do not look).  -> [text] for the note"""
    from lib import verify
    out = []
    if name == "flap":
        fl = next(p for p in parts if p.id.startswith("flap"))
        side = [p.pivot["origin"][1] for p in parts if p.id.startswith("fairing")]
        for d in np.linspace(0.0, fl.pivot["max"], 8):
            q = {p.id: p for p in gltf.posed(parts, {"flap": float(d)})}
            P, dep = verify.crossings(verify.soup(q[fl.id]), verify.soup(next(v for k, v in q.items() if k.startswith("wing"))))
            P, dep = P[dep > 0.001], dep[dep > 0.001]
            free = np.array([all(abs(p[1] - y) > 0.15 for y in side) for p in P], bool)                         # the fixed half of a track fairing reaches into the cove
            if free.any():
                out.append(f"flap at {d:.0f} deg goes up to {1000 * dep[free].max():.0f} mm through the wing: move x_lo, x_lip (slotted: x_lip about x_lo + 0.08) or the spoilers")
                break
    if name in ("gear_main", "gear_nose"):
        out += [text for text, _ in gear_fit.faults(parts, steps)] if steps else []
        leg = next(p for p in parts if "skin" in p.info).info
        if leg.get("no_brace"):
            out.append("no folding brace was found that stays clear of the leg, its door and your upper skin: it is left out (brace_at = another place on the leg, r = a thinner leg, wing_top)")
        if leg.get("leg_room", 1.0) < 0.024:
            out.append(f"the folded leg has {1000 * leg['leg_room']:.0f} mm over your lower skin, its door needs 24: a larger wing_gap, a thinner leg or another folding angle")
        q = gltf.posed(parts, {"gear": 0.0})
        z = min(float(m.V[:, 2].min()) for p in q if p.id.startswith("wheel") for m, _ in p.meshes)
        skin = float(next(p for p in parts if "skin" in p.info).info["skin"][..., 2].min())
        if z < skin:
            out.append(f"the folded wheels hang {1000 * (skin - z):.0f} mm out of the skin: a larger belly_gap, or another folding angle")
        low = min((float(m.V[:, 2].min()) for g in (0.8, 0.6, 0.4) for p in gltf.posed(parts, {"gear": g}) if p.id.startswith("gear_door") for m, _ in p.meshes), default=1.0)
        if low < 0.05:
            out.append(f"an open door would reach {1000 * -low:.0f} mm into the ground if it were opened with the gear down" if low < 0 else f"an open door comes down to {1000 * low:.0f} mm over the ground")
    return out


WORDS = {"turn": "cw ccw", "blade": "composite metal", "nose": "cone coniptical ellipse", "nozzle": "separate mixed", "section": "naca16 clark", "pitch": "constant fixed", "style": "slotted split spoked disc",
         "propeller.tip": "round square swept q", "rotor.tip": "round square swept", "rotor.kind": "teeter articulated bearingless", "gear_main.kind": "oleo trailing", "flap.kind": "fowler slotted double"}


def words(name, key):
    """The values a word parameter may have, or None."""
    w = WORDS.get(f"{name}.{key}") or WORDS.get(key)
    return w.split() if w else None


def signature(name):
    """[(keyword, default)] of a part."""
    return [(k, p.default) for k, p in inspect.signature(PARTS[name]).parameters.items()]
