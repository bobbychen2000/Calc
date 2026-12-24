"""Numbers of the Robinson R44 II (Raven II, the drawn model of the designator R44).  Metres, degrees; PARKED axes, the helicopter stands on its skids on level ground: x = 0 at the nose tip, + aft
(main rotor centre line, station 100, at x = 2.337), y + starboard, z = height above the ground.  Evidence: facts.json / FACTS.md.

How the tables tagged inf came about (facts.json):
  lines    the control lines of cabin, engine cowl and tail cone are drawn: a nose arc (a power law with two exponents) that runs level into straight slopes with parabolic blends (profile()).  Four to
           nine numbers a line, fitted to the side and plan view of the maintenance manual; every straight run then has its place at a round station of our own
  section  exponents of the super-ellipse sections, chosen for the front view and the photographs
  drawn    outlines are constructions: straight sides (x, z, slope) with corner radii (lib/params.py: sides, bends).  Doors, windows, windshield, raked rear end, mast fairing, fins and stabiliser follow
           from a few rules of our own and printed lengths (below); louvres, cowl door, small doors, roof panel, guard and skid are single sides set by eye on the views
  place    fittings: from printed arms, frames and lengths by simple rules of our own (FITTINGS below); where there is no rule, chosen by eye on photographs and on the views, round values"""
import math

from lib.params import Tab, TypeParams, V, bends, sides

IN = 0.0254
L = lambda rows, fact="lines": Tab(rows, "inf", fact)                  # drawn control line
D = lambda rows, fact="drawn": Tab(rows, "inf", fact)                  # constructed outline
P_ = lambda v, fact="place": V(v, "inf", fact)                         # place or size of a fitting
Q = lambda rows, fact="place": Tab(rows, "inf", fact)


def profile(nose, runs, end, n=13):
    """A control line drawn from a few numbers -> ((x, v), ...).
      nose   (x0, v0, x1, v1, p, q): v = v0 + (v1 - v0) (1 - (1 - u)^p)^(1 / q), u = (x - x0) / (x1 - x0): round at x0, level at x1
      runs   [(x, v, deg, blend)]: straight lines through (x, v) with this slope; the line before it (the first one is level at v1) runs into it on a parabola `blend` metres long
      end    last x"""
    x0, v0, x1, v1, p, q = (float(a) for a in nose)
    out = [(x0 + (x1 - x0) * u, v0 + (v1 - v0) * (1 - (1 - u) ** p) ** (1 / q)) for u in ((i / (n - 1)) ** 2 for i in range(n))]
    lines = [(x1, v1, 0.0, 0.0)] + [tuple(float(a) for a in r) for r in runs]
    s = [math.tan(math.radians(r[2])) for r in lines]
    cross = [(b[1] - a[1] + sa * a[0] - sb * b[0]) / (sa - sb) for a, b, sa, sb in zip(lines[:-1], lines[1:], s[:-1], s[1:])]

    def at(x):
        k = sum(x >= c for c in cross)
        for i, c in enumerate(cross):
            B = lines[i + 1][3]
            if abs(x - c) < 0.5 * B:
                return lines[i][1] + s[i] * (x - lines[i][0]) + (s[i + 1] - s[i]) * (x - c + 0.5 * B) ** 2 / (2 * B)
        return lines[k][1] + s[k] * (x - lines[k][0])
    marks = sorted({float(end), *(c + t * lines[i + 1][3] for i, c in enumerate(cross) for t in (-0.5, -0.25, 0.0, 0.25, 0.5))})
    last = x1
    for x in (m for m in marks if x1 + 0.03 < m <= end):
        k = math.ceil((x - last) / 0.45)
        out += [(last + (x - last) * j / k, at(last + (x - last) * j / k)) for j in range(1, k + 1)]
        last = x
    return tuple((round(a, 4), round(b, 4)) for a, b in out)


def spindle(x0, nose, foot, p, q, line, end, bump=(1.0, 1.0, 0.0)):
    """A line of the tail cone from a few numbers -> ((x, v), ...): straight along `line` (x, v, deg), closed in front by a nose that starts at (x0, foot) and joins the line `nose` metres on
    (foot + (line - foot) (1 - (1 - u)^p)^(1 / q)), with one bump on it: (x of its middle, half length, height), height (1 - w^2)^2."""
    at = lambda x: line[1] + (x - line[0]) * math.tan(math.radians(line[2]))
    xb, half, high = bump

    def v(x):
        u, w = min((x - x0) / nose, 1.0), min(abs(x - xb) / half, 1.0)
        return foot + (at(x) - foot) * (1 - (1 - u) ** p) ** (1 / q) + high * (1 - w * w) ** 2
    marks = [x0 + nose * (i / 8) ** 2 for i in range(9)]
    marks += [x for x in (x0 + nose + 0.1 * i for i in range(1, 100)) if x < 4.0] + [4.0, 5.0, 6.0, 7.0, end]
    return tuple((round(x, 4), round(v(x), 4)) for x in marks)


def sweep(front, rear, y0, y1):
    """A plan form between two straight edges (x, y, deg), + = running aft with y, from y0 to y1.  -> ((y, x of the leading edge, chord), ...)"""
    at = lambda e, y: e[0] + (y - e[1]) * math.tan(math.radians(e[2]))
    return tuple((y, round(at(front, y), 4), round(at(rear, y) - at(front, y), 4)) for y in (y0, y1))


def mirrored(half):
    """A closed outline that is the same on both sides, from its half (y, z) listed from the middle line back to the middle line.  -> ((y, z), ...)"""
    inner = [q for q in half if abs(q[0]) > 1e-9]
    return (*inner, *((-y, z) for y, z in reversed(inner)))


# ---- cabin and engine cowl, tail cone
END = 4.24                                                             # the lines run a little past the raked rear end, which is cut out of them
HALF = 0.5 * 50.5 * IN                                                 # half the printed width
HUB_X = round((0.5 * 33 * 12 - (459 - 353)) * IN, 3)                   # both printed lengths end at the tail-rotor guard, so the rotor disc reaches 459 - 353 = 106 in ahead of the nose: its centre is 92 in behind it
CONE_TOP = (6.000, 1.930, 3.5)                                         # straight upper and lower side of the tail cone in side view (x, z, deg), its side in plan view (x, y, deg)
CONE_LOW = (6.000, 1.640, 7.0)
CONE_SIDE = (6.000, 0.145, -1.85)
LENGTH, TAIL_DIA, HUB_TOP, ROOF = 353 * IN, 58 * IN, 129 * IN, 72 * IN    # printed: nose to the end of the guard, tail rotor, top of the hub, roof
TAIL_X = round(LENGTH - 0.5 * TAIL_DIA - 0.020, 3)                     # the tail rotor's disc ends 20 mm ahead of the end of the guard
CONE_NOSE, CONE_END = 2.600, TAIL_X - 0.060                            # the tail cone ends 60 mm ahead of the tail rotor's axis


def moved(line, dx=0.0, inward=0.0):
    """The straight line (x, z, deg) moved dx aft, or square to itself by `inward` (+ = to the left of its direction).  -> (x, z, deg)"""
    x, z, deg = line
    a = math.radians(deg)
    return x + dx - inward * math.sin(a), z + inward * math.cos(a), deg


# ---- glazing and doors, a few rules of our own [inf]: ONE lean of 63 deg for the windshield's rear edge, the front door, the cut of the rear door's lower corner and the raked rear end; 70 deg between the doors;
#      one head line, set off from the printed roof, level over the front door and falling 3 deg behind the post; the lower edges of both doors parallel, one pitch apart; the windows are their door moved in by
#      one margin above, in front and at the post, on one common sill; the windshield's lower edge runs parallel to that sill
LEAN, MID = 63.0, 70.0
POST = (0.850, 1.300, LEAN)                                            # rear edge of the windshield, at half its height
SPLIT = (1.470, 1.100, MID)                                            # the gap between the doors, 15 mm wide along x
HEAD = ROOF - 0.140
HEAD_X = SPLIT[0] + (HEAD - SPLIT[1]) / math.tan(math.radians(MID))    # where the gap meets the head line: there the line begins to fall
MARGIN, SILL = 0.040, (1.500, 1.120, 6.0)
DOOR_FOOT, PITCH = (0.750, 0.650, 17.0), 0.740
HEAD_F, HEAD_R = (HEAD_X, HEAD, 0.0), (HEAD_X, HEAD, -3.0)
FRONT_F, FRONT_R, REAR_F = moved(POST, 0.030), moved(SPLIT, -0.0075), moved(SPLIT, 0.0075)

# ---- mast fairing: symmetrical about an upright axis 60 mm behind the printed rotor centre, both edges lean 10 deg, level top 0.38 m under the printed top of the hub, 0.38 m long there; its foot is inside the roof
FAIR_X, FAIR_TOP, FAIR_HALF = HUB_X + 0.060, HUB_TOP - 0.380, 0.190
FAIRING = sides((FAIR_X - FAIR_HALF, FAIR_TOP, 80.0), (FAIR_X, FAIR_TOP, 0.0), (FAIR_X + FAIR_HALF, FAIR_TOP, 100.0), (2.200, 1.800, -6.0))

# ---- fins and stabiliser: all three have their root at one joint; both fins are 0.50 m deep there
JOINT_X, JOINT_Z, ROOT = 8.250, 1.940, 0.500
TIP_Z = JOINT_Z + 1.080                                                # level tip
FIN_Y = 0.190                                                          # both fins and the root of the stabiliser, from the middle
STAB_ROOT = 0.22 * 90 * IN                                             # a share of the printed 90 in

# ---- FITTINGS, simple rules of our own [inf]: the struts stand 0.70 m ahead of and behind the printed rotor centre at the hull, their feet 15 mm further forward; the skids lie flat from 0.60 m ahead of the front foot
#      to 0.05 m behind the rear one; beacon, fuel caps and tail rotor hang on the rotor axes and the joint of the fins, the position lamps on the keel line; the landing lamps lie midway between the slanting sides of their nose plate (at its mid-height
#      their rims would run into its upper edge)
NOSE_Z = round(0.48 * ROOF, 3)                                         # height of the nose tip: a share of the printed roof height
KEEL = profile((0.0, NOSE_Z, 1.000, 0.414, 3.15, 2.0), [(1.800, 0.455, 3.0, 0.80), (3.500, 0.630, 14.5, 0.22)], END)
STRUT_F, STRUT_R = HUB_X - 0.700, HUB_X + 0.700                        # x of the struts at the hull
FOOT_F, FOOT_R = STRUT_F - 0.015, STRUT_R - 0.015                      # and on the skids
PLATE_A, PLATE_B, LAMP_Y = (0.090, 0.870, -50.5), (0.110, 0.765, 65.0), 0.060      # nose plate: its slanting sides (y, z, deg); the lamps stand 60 mm from the middle
NAV_X, WHIP_X = 1.185, 3.660                                           # position lamps, front whip


def height(line, x):
    """v of a control line ((x, v), ...) at x, straight between two of its points."""
    a, b = next(q for q in zip(line[:-1], line[1:]) if q[0][0] <= x <= q[1][0])
    return round(a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]), 4)


def midway(a, b, y):
    """Height at which a point at y is as far from the straight line a below as from the line b above; lines (y, z, deg) seen from between them."""
    (ya, za, da), (yb, zb, db) = a, b
    ca, sa, cb, sb = (f(math.radians(d)) for d in (da, db) for f in (math.cos, math.sin))
    return round((ca * za + sa * (y - ya) + cb * zb + sb * (y - yb)) / (ca + cb), 3)


P = TypeParams(
    icao="R44", cls="heli", facts="facts.json", name="Robinson R44 II",
    dims=dict(length=V(8.97, "obs", "length"), height=V(HUB_TOP, "obs", "height"), rotor=V(10.0584, "obs", "rotor_dia"), track=V(2.114, "inf", "skid_track"), rotor_boom_clearance=P_(0.30, "rotor_rest")),
    body=dict(
        crown=L(profile((0.0, NOSE_Z, 1.445, 1.830, 1.65, 2.15), [(3.200, 1.590, -11.5, 0.38)], END)),
        keel=L(KEEL),
        half=L(profile((0.0, 0.0, 1.400, HALF - 0.004, 3.15, 2.0), [(2.500, 0.550, -6.0, 0.90), (3.900, 0.360, -9.5, 0.60)], END)),
        zmw=L([(0.0, NOSE_Z), (0.40, 0.895), (0.90, 0.945), (1.40, 0.975), (2.30, 0.990), (3.10, 1.020), (3.60, 1.075), (END, 1.180)], "section"),
        n_top=L([(0.0, 2.05), (0.30, 2.35), (0.70, 3.00), (1.10, 3.80), (1.50, 4.40), (2.30, 4.30), (3.00, 3.50), (3.60, 2.90), (END, 2.60)], "section"),
        n_bot=L([(0.0, 2.05), (0.30, 2.40), (0.70, 3.10), (1.10, 4.00), (1.50, 4.60), (2.50, 4.60), (3.20, 3.80), (3.70, 3.10), (END, 2.70)], "section"),
        ends=("tip", "open")),
    glazing=dict(
        sill=D(bends((SILL[0], SILL[1] - 0.130, SILL[2]), start=-0.2, end=1.2)), post=D(bends(POST, start=("z", 0.7), end=("z", 1.9))), top=P_(1.085), foot=Q((0.020, 0.985, 0.835, 0.160)),
        corner=D((0.030, 0.050, 0.110, 0.030)), frame=P_(0.009), strip=P_(0.026),
        front=D(sides(moved(HEAD_F, inward=-MARGIN), moved(FRONT_R, inward=MARGIN), SILL, moved(FRONT_F, inward=-MARGIN))), front_r=D((0.050, 0.045, 0.060, 0.040)),
        rear=D(sides(moved(HEAD_R, inward=-MARGIN), (2.090, 1.250, 80.0), SILL, moved(REAR_F, inward=-MARGIN))), rear_r=D((0.045, 0.060, 0.060, 0.040)), panel=D(sides((1.350, -0.200, 4.0), (1.520, -0.300, 102.0), (1.330, -0.395, -3.5), (1.165, -0.300, 93.0)))),
    doors=dict(
        front=D(sides(HEAD_F, FRONT_R, DOOR_FOOT, FRONT_F)), front_r=D((0.050, 0.110, 0.110, 0.040)),
        rear=D(sides(HEAD_R, (2.170, 1.500, 87.0), (2.070, 0.850, LEAN), moved(DOOR_FOOT, PITCH), REAR_F)), rear_r=D((0.050, 0.020, 0.030, 0.115, 0.040)),
        vent_front=D(sides((0.850, 1.040, 6.0), (0.950, 0.960, 74.0), (0.850, 0.830, 14.0), (0.760, 0.940, LEAN))), vent_rear=D(sides((1.560, 1.080, 6.0), (1.650, 1.000, 78.0), (1.560, 0.860, 14.0), (1.480, 0.970, MID))), vent_r=P_(0.022),
        hinges=Q([(0.930, 1.390), (0.720, 0.960), (1.605, 1.390), (1.440, 0.960)]), locks=Q([(1.325, 1.055), (2.045, 1.145)]),
        cowl=D(sides((2.600, 1.290, 11.0), (3.250, 1.200, 90.0), (2.700, 1.000, 7.0), (2.520, 1.100, 66.0))), cowl_r=P_(0.02)),
    power=dict(
        kind="rotor", rake=D((3.960, 1.100, LEAN)), rake_round=Q((0.200, 4.0)), rake_bulge=P_(0.050),
        louvre=D(sides((3.850, 1.520, -9.0), (3.655, 1.350, 91.0), (3.800, 1.243, -10.5), (3.975, 1.345, LEAN))), louvre_r=P_(0.015), slats=V(5, "inf", "louvres"), tailpipe=Q((3.790, -0.130, 0.815, 0.032, 0.150)),
        intake=Q((2.715, 0.935, 0.065)), scoop=Q((3.250, 3.530, 1.660, 0.055))),
    rotor=dict(
        blades=V(2, "obs", "blades"), dia=V(10.0584, "obs", "rotor_dia"), chord=Tab([(0.0, 10.0 * IN), (0.5735, 10.0 * IN), (0.5785, 10.6 * IN), (1.0, 10.6 * IN)], "inf", "chord_step"), chord_print=Tab((10.0 * IN, 10.6 * IN), "obs", "chord"),
        twist=V(-6.0, "obs", "twist"), section=V(0.15, "obs", "section_main"), rpm=V(408.0, "obs", "rotor_rpm"), rpm_idle=P_(240.0, "rotor_idle"), droop=P_(2.5, "rotor_rest"), cone=P_(3.0, "cone"), ratio=V(5.95, "inf", "tail_ratio"),
        hub=Q((HUB_X, 0.0, 3.155)), teeter=P_(0.054), hub_top=P_(0.1166), bands=Tab((36.0 * IN, 36.0 * IN, 36.0 * IN, 12.0 * IN), "obs", "blade_paint"),
        root=P_(0.205), taper=Q((0.375, 0.40, 0.085)), tab=Q((0.905, 0.42, 0.024)),
        tail_dia=V(TAIL_DIA, "obs", "tail_dia"), tail_chord=V(5.1 * IN, "obs", "tail_chord"), tail_hub=Q((TAIL_X, -0.265, JOINT_Z + 0.090)), tail_azimuth=P_(-52.0, "tail_rest"), tail_band=V(3.8 * IN, "obs", "tail_paint"), tail_root=P_(0.140)),
    gear=dict(
        track=V(2.114, "inf", "skid_track"), outside=V(86 * IN, "obs", "skid_width"), tube=P_(0.035), flat=Q((FOOT_F - 0.600, FOOT_R + 0.050)), toe=Q((0.350, 0.130)), heel=Q((0.280, 0.015)), front=Q((FOOT_F, STRUT_F)), rear=Q((FOOT_R, STRUT_R)), y_body=P_(0.500), z_body=Q((0.500, 0.565)),
        chord=Q((0.170, 0.145)), t=P_(0.35), cuff=Q((0.050, 0.110, 0.050)), lug=P_(2.880),
        # one long low ridge on the lower corner of the belly, from ahead of the front strut to behind the rear one: x of its level part, run-out ahead, behind, place round the section, width up, height, level length, width toward the keel
        blisters=Q([(1.600, 0.850, 0.500, 0.368, 0.058, 0.036, 1.450, 0.058)])),
    tail=dict(
        crown=L(spindle(CONE_NOSE, 0.25, 1.655, 1.9, 1.7, CONE_TOP, CONE_END)),
        keel=L(spindle(CONE_NOSE, 0.40, 1.655, 1.35, 1.35, CONE_LOW, CONE_END)),
        half=L(spindle(CONE_NOSE, 0.50, 0.000, 1.0, 2.05, CONE_SIDE, CONE_END, bump=(3.350, 0.350, 0.022))),
        frames=Q((3.600, 4.200, 4.900, 5.600, 6.250, 6.800, 7.400)), y_fin=P_(FIN_Y), t_fin=P_(0.055),
        upper=D(sides((JOINT_X - 0.5 * ROOT, JOINT_Z, 70.0), (JOINT_X, TIP_Z, 0.0), (JOINT_X + 0.5 * ROOT, JOINT_Z, 83.0), (JOINT_X, JOINT_Z, 0.0))), lower=D(sides((JOINT_X - 0.5 * ROOT, JOINT_Z, -63.0), (JOINT_X, JOINT_Z, 0.0), (JOINT_X + 0.5 * ROOT, JOINT_Z, -81.0), (8.400, 1.320, -9.0))), fin_tip=P_(0.020),
        # stabiliser on the starboard side of the fin joint: (y, x_le, chord); its tip follows from the printed 90 in between it and the outside of the port skid
        # (leading and trailing edge are straight: (x, y, degrees behind the span line), root in the fins, its middle at their joint)
        stab=D(sweep((JOINT_X - 0.5 * STAB_ROOT, FIN_Y, 5.0), (JOINT_X + 0.5 * STAB_ROOT, FIN_Y, -9.5), FIN_Y, 45 * IN)), stab_print=V(90 * IN, "obs", "tail_width"), stab_z=P_(JOINT_Z), stab_t=P_(0.09),
        guard=D(bends((6.930, 1.735, -52.0), (7.250, 1.390, -30.0), (7.700, 1.290, 1.2), (8.500, 1.315, 8.0), start=6.930, end=8.955)), guard_r=P_(0.0152), guard_bend=P_(0.45), guard_y=Q((0.0, 0.020, 0.045, 0.140, 0.0)), guard_band=P_(0.135), skid=D(bends((8.500, 1.250, -45.0), (8.630, 1.155, -25.0), (8.750, 1.125, 0.0), start=8.455, end=8.775))),
    lamps=dict(landing=Q((LAMP_Y, midway(PLATE_B, PLATE_A, LAMP_Y), 0.052)), plate=D(mirrored(bends((0.0, 0.925, 0.0), PLATE_A, PLATE_B, (0.0, 0.715, 0.0), start=0.0, end=0.0))),
        notch=D(mirrored(bends((0.0, 0.950, 0.0), (0.060, 0.920, -52.5), (0.0, 0.895, 0.0), (0.045, 0.905, -45.0), (0.0, 0.910, 0.0), start=0.0, end=0.0))), nav=Q((NAV_X, height(KEEL, NAV_X) + 0.250)), tail=Q((8.500, 1.920)), beacon=P_(TAIL_X - 1.400)),
    interior=dict(
        floor=P_(0.560), front=Q((0.735, 0.300)), rear=Q((1.560, 0.285)), seat=Q((0.490, 0.520, 0.250)), console=Q((0.330, 0.740, 0.150)), pod=Q((0.565, -0.030, 1.150, 0.440, 0.260)), pedestal=Q((0.250, 0.160)), cyclic=Q((0.700, 0.520)), belts=Q(((1.598, 1.480), (2.165, 1.500))), wall=P_(2.200), roof=P_(0.022)),
    details=dict(
        rivet_pitch=P_(0.0254, "rivets"), rivet_head=P_(0.0030, "rivets"), rows=Q((2.225, 3.300)),
        # straight rivet rows on both sides, (x, z) to (x, z): from where the cabin's lining begins (ahead of it their backs would show) to the frame under the front door, that frame in a double row, along the lower edges of the doors, sill, roof edge, lower cowl
        side_rows=Q(((0.260, 0.720, 0.625, 0.660), (0.640, 0.650, 0.655, 0.510), (0.695, 0.640, 0.710, 0.505), (0.835, 0.650, 1.420, 0.825), (1.600, 0.655, 2.020, 0.785), (1.880, 0.690, 2.205, 0.690), (1.080, 1.722, 2.190, 1.708), (3.320, 0.960, 3.650, 0.925))),
        whips=Q((WHIP_X, WHIP_X + 1.300)), whip=Q((0.560, 0.062, 0.28, 36.0)), pitot=Q((2.030, 1.895, 0.085)), caps=Q((HUB_X + 0.200, 0.240, 0.040)), belly=Q((1.420, 2.300)), nav_loop=Q((6.500, 6.900)),
        fairing_foot=D(FAIRING[:1:-1]), fairing_top=D(FAIRING[:2]), fairing_t=Q((0.275, 0.375)), slots=Q((5, 0.022, 0.055)), mast=Q((0.036, 0.050))),
    livery=dict(exclude=["split:Skyway", "split:Foothill", "split:Goldfield", "split:Linen", "split:Dusk", "split:Nightfall"]),
    # exit_band: here the dark joint round the rear panel; the packer lets this material go into the paint at the far level
    materials=dict(exit_band=((0.014, 0.014, 0.016), 0.0, 0.50), exhaust=((0.50, 0.42, 0.35), 0.7, 0.42), glass_far=((0.065, 0.062, 0.062), 0.0, 0.08), 
        lining=((0.42, 0.37, 0.31), 0.0, 0.75), leather=((0.30, 0.185, 0.105), 0.0, 0.55, dict(specular=0.8)), carpet=((0.055, 0.050, 0.046), 0.0, 0.95),
        glass_windshield=((0.025, 0.024, 0.022, 0.34), 0.0, 0.02), glass_cabin=((0.030, 0.029, 0.027, 0.42), 0.0, 0.02)),
)
