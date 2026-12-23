"""Numbers of the Robinson R44 II (Raven II, the drawn model of the designator R44).  Metres, degrees; PARKED axes, the helicopter stands on its skids on level ground: x = 0 at the nose tip, + aft
(main rotor centre line, station 100, at x = 2.327), y + starboard, z = height above the ground.  Evidence: facts.json / FACTS.md.

How the tables tagged inf came about (facts.json):
  lines    the control lines of cabin, engine cowl and tail cone are drawn: a nose arc (a power law with two exponents) that runs level into straight slopes with parabolic blends (profile()).  Four to
           nine numbers a line, chosen so that it lies on the side and plan view of the maintenance manual within 1.3 cm; no station is a point read from the picture
  section  exponents of the super-ellipse sections, chosen for the front view and the photographs
  drawn    every outline is a construction: straight sides (x, z, slope in half degrees), corner radii (lib/params.py: sides, bends)
  place    fittings: printed places where there are any, otherwise estimated from the views and photographs and rounded to 5 mm"""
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


# ---- cabin and engine cowl, tail cone
END = 4.24                                                             # the lines run a little past the raked rear end, which is cut out of them
HALF = 0.5 * 50.5 * IN                                                 # half the printed width
HUB_X = 2.327                                                          # station 100; the nose tip is station 8.4
CONE_TOP = (4.000, 1.808, 3.55)                                        # straight upper and lower side of the tail cone in side view (x, z, deg)
CONE_LOW = (4.000, 1.389, 7.20)
CONE_END = 8.143
cone = lambda line, x: line[1] + (x - line[0]) * math.tan(math.radians(line[2]))

# ---- glazing and doors: the windshield ends on a line of 63.5 deg, the front doors begin on one of 62 deg; 70 deg between the doors
WS, FRONT, MID = 63.5, 62.0, 70.0

# ---- mast fairing: front and rear edge lean 9.5 deg each toward the mast; corners: top front, top rear, foot rear, foot front
FAIRING = sides((2.115, 2.355, 80.5), (2.400, 2.900, 2.0), (2.690, 2.320, 99.5), (2.400, 1.775, -6.0))

P = TypeParams(
    icao="R44", cls="heli", facts="facts.json", name="Robinson R44 II",
    dims=dict(length=V(8.97, "obs", "length"), height=V(129 * IN, "obs", "height"), rotor=V(10.0584, "obs", "rotor_dia"), track=V(2.114, "inf", "skid_track"), rotor_boom_clearance=P_(0.30, "rotor_rest")),
    body=dict(
        crown=L(profile((0.0, 0.870, 1.445, 1.830, 1.65, 2.15), [(2.330, 1.769, -11.3, 0.38)], END)),
        keel=L(profile((0.0, 0.870, 1.000, 0.414, 3.15, 2.0), [(1.800, 0.4535, 3.0, 0.80), (3.340, 0.588, 14.3, 0.22)], END)),
        half=L(profile((0.0, 0.0, 1.400, HALF - 0.004, 3.15, 2.0), [(2.330, 0.569, -6.2, 0.90), (3.600, 0.4115, -9.3, 0.60)], END)),
        zmw=L([(0.0, 0.870), (0.40, 0.895), (0.90, 0.945), (1.40, 0.975), (2.30, 0.990), (3.10, 1.020), (3.60, 1.075), (END, 1.180)], "section"),
        n_top=L([(0.0, 2.05), (0.30, 2.35), (0.70, 3.00), (1.10, 3.80), (1.50, 4.40), (2.30, 4.30), (3.00, 3.50), (3.60, 2.90), (END, 2.60)], "section"),
        n_bot=L([(0.0, 2.05), (0.30, 2.40), (0.70, 3.10), (1.10, 4.00), (1.50, 4.60), (2.50, 4.60), (3.20, 3.80), (3.70, 3.10), (END, 2.70)], "section"),
        ends=("tip", "open")),
    glazing=dict(
        sill=D(bends((0.340, 0.860, 6.0), start=-0.2, end=1.2)), post=D(bends((0.645, 0.894, WS), start=("z", 0.7), end=("z", 1.9))), top=P_(1.085), foot=Q((0.020, 0.985, 0.835, 0.160)),
        corner=D((0.030, 0.050, 0.110, 0.030)), frame=P_(0.009), strip=P_(0.026),
        front=D(sides((1.350, 1.652, 1.5), (1.500, 1.358, MID), (1.100, 1.074, 6.0), (0.945, 1.342, FRONT))), front_r=D((0.050, 0.045, 0.060, 0.040)),
        rear=D(sides((1.900, 1.649, -3.5), (2.120, 1.440, 80.5), (1.800, 1.153, 6.0), (1.620, 1.392, MID))), rear_r=D((0.045, 0.060, 0.060, 0.040)), panel=D(sides((1.350, -0.200, 4.0), (1.520, -0.300, 78.0), (1.330, -0.395, -3.5), (1.165, -0.300, 93.0)))),
    doors=dict(
        front=D(sides((1.350, 1.688, 1.5), (1.520, 1.262, MID), (1.100, 0.757, 17.0), (0.810, 1.160, FRONT))), front_r=D((0.050, 0.110, 0.110, 0.040)),
        rear=D(sides((1.900, 1.684, -3.5), (2.165, 1.350, 86.5), (2.100, 0.915, 62.5), (1.700, 0.713, 17.0), (1.520, 1.220, MID))), rear_r=D((0.050, 0.020, 0.030, 0.115, 0.040)),
        vent_front=D(sides((0.850, 1.040, 6.0), (0.950, 0.960, 74.0), (0.850, 0.830, 14.0), (0.760, 0.940, FRONT))), vent_rear=D(sides((1.560, 1.080, 6.0), (1.650, 1.000, 78.0), (1.560, 0.860, 14.0), (1.480, 0.970, MID))), vent_r=P_(0.022),
        hinges=Q([(0.935, 1.390), (0.720, 0.960), (1.605, 1.390), (1.440, 0.960)]), locks=Q([(1.325, 1.055), (2.045, 1.145)]),
        cowl=D(sides((2.600, 1.290, 11.0), (3.250, 1.200, 90.0), (2.700, 1.000, 7.0), (2.520, 1.100, 66.0))), cowl_r=P_(0.02)),
    power=dict(
        kind="rotor", rake=D((3.765, 0.700, 63.5)), rake_round=Q((0.200, 4.0)), rake_bulge=P_(0.050),
        louvre=D(sides((3.850, 1.520, -9.0), (3.655, 1.350, 91.0), (3.800, 1.243, -10.5), (3.975, 1.345, 63.5))), louvre_r=P_(0.015), slats=V(5, "inf", "louvres"), tailpipe=Q((3.735, -0.130, 0.705, 0.032, 0.150)),
        intake=Q((2.760, 0.940, 0.075)), scoop=Q((3.250, 3.530, 1.660, 0.055))),
    rotor=dict(
        blades=V(2, "obs", "blades"), dia=V(10.0584, "obs", "rotor_dia"), chord=Tab([(0.0, 10.0 * IN), (0.5735, 10.0 * IN), (0.5785, 10.6 * IN), (1.0, 10.6 * IN)], "inf", "chord_step"), chord_print=Tab((10.0 * IN, 10.6 * IN), "obs", "chord"),
        twist=V(-6.0, "obs", "twist"), section=V(0.15, "obs", "section_main"), rpm=V(408.0, "obs", "rotor_rpm"), rpm_idle=P_(240.0, "rotor_idle"), droop=P_(2.5, "rotor_rest"), cone=P_(3.0, "cone"), ratio=V(5.95, "inf", "tail_ratio"),
        hub=Q((HUB_X, 0.0, 3.155)), teeter=P_(0.054), hub_top=P_(0.1166), bands=Tab((36.0 * IN, 36.0 * IN, 36.0 * IN, 12.0 * IN), "obs", "blade_paint"),
        root=P_(0.205), taper=Q((0.375, 0.40, 0.085)), tab=Q((0.905, 0.42, 0.024)),
        tail_dia=V(58 * IN, "obs", "tail_dia"), tail_chord=V(5.1 * IN, "obs", "tail_chord"), tail_hub=Q((8.204, -0.265, 2.010)), tail_azimuth=P_(-52.0, "tail_rest"), tail_band=V(3.8 * IN, "obs", "tail_paint"), tail_root=P_(0.140)),
    gear=dict(
        track=V(2.114, "inf", "skid_track"), outside=V(86 * IN, "obs", "skid_width"), tube=P_(0.035), flat=Q((1.025, 3.065)), toe=Q((0.355, 0.130)), heel=Q((0.295, 0.015)), front=Q((1.650, 1.640)), rear=Q((3.045, 3.030)), y_body=P_(0.500), z_body=Q((0.500, 0.565)),
        chord=Q((0.165, 0.140)), t=P_(0.35), cuff=Q((0.050, 0.110, 0.050)), lug=P_(2.880),
        blisters=Q([(1.640, 0.80, 0.42, 0.395, 0.085, 0.060), (3.030, 0.90, 0.38, 0.395, 0.090, 0.060)])),
    tail=dict(
        crown=L(((2.600, 1.655), (2.640, 1.688), (2.720, 1.716), *((x, cone(CONE_TOP, x)) for x in (2.85, 3.3, 4.0, 5.0, 6.0, 7.0, CONE_END)))),
        keel=L(((2.600, 1.655), (2.640, 1.560), (2.720, 1.450), *((x, cone(CONE_LOW, x)) for x in (3.0, 3.5, 4.0, 5.0, 6.0, 7.0, CONE_END)))),
        half=L([(2.600, 0.0), (2.640, 0.075), (2.720, 0.125), (2.900, 0.190), (3.100, 0.240), (3.320, 0.254), (3.520, 0.236), (3.700, 0.222), (4.0, 0.2095), (5.0, 0.1770), (6.0, 0.1445), (7.0, 0.1120), (CONE_END, 0.0755)]),
        frames=Q((3.600, 4.200, 4.900, 5.600, 6.250, 6.800, 7.400)), y_fin=P_(0.180), t_fin=P_(0.055),
        upper=D(sides((8.240, 2.583, 70.0), (8.500, 3.016, 0.0), (8.570, 2.495, 83.0), (8.300, 1.936, 0.0))), lower=D(sides((8.176, 1.609, -62.5), (8.300, 1.934, 0.0), (8.572, 1.515, -81.0), (8.460, 1.307, -8.5))), fin_tip=P_(0.020),
        # stabiliser on the starboard side of the fin joint: (y, x_le, chord); its tip follows from the printed 90 in between it and the outside of the port skid
        stab=Q([(0.180, 7.985, 0.515), (45 * IN, 8.070, 0.270)]), stab_print=V(90 * IN, "obs", "tail_width"), stab_z=P_(1.935), stab_t=P_(0.09), stab_new=Q((7.000, 0.315, 0.838, 1.750)), stab_new_print=V(66 * IN, "obs", "stab_span"),
        guard=D(bends((6.930, 1.735, -52.0), (7.250, 1.390, -30.0), (7.700, 1.290, 1.2), (8.500, 1.315, 8.0), start=6.930, end=8.955)), guard_r=P_(0.0152), guard_bend=P_(0.45), guard_y=Q((0.0, 0.020, 0.045, 0.140, 0.0)), guard_band=P_(0.135), skid=D(bends((8.500, 1.250, -45.0), (8.630, 1.155, -25.0), (8.750, 1.125, 0.0), start=8.455, end=8.775))),
    lamps=dict(landing=Q((0.060, 0.800, 0.052)), nav=Q((1.185, 0.660)), tail=Q((8.500, 1.915)), beacon=P_(6.755)),
    interior=dict(
        floor=P_(0.560), front=Q((0.735, 0.300)), rear=Q((1.560, 0.285)), seat=Q((0.490, 0.520, 0.250)), console=Q((0.330, 0.740, 0.150)), pod=Q((0.545, -0.030, 1.165, 0.400, 0.330)), cyclic=Q((0.700, 0.520)), wall=P_(2.200), roof=P_(0.022)),
    details=dict(
        rivet_pitch=P_(0.0254, "rivets"), rivet_head=P_(0.0030, "rivets"), rows=Q((2.225, 3.300)),
        # straight rivet rows on both sides, (x, z) to (x, z): from the lamp plate back to the frame under the front door, that frame in a double row, along the lower edges of the doors, sill, roof edge, lower cowl
        side_rows=Q(((0.120, 0.745, 0.625, 0.660), (0.640, 0.650, 0.655, 0.510), (0.695, 0.640, 0.710, 0.505), (0.835, 0.650, 1.420, 0.825), (1.600, 0.655, 2.020, 0.785), (1.880, 0.690, 2.205, 0.690), (1.080, 1.722, 2.190, 1.708), (3.320, 0.960, 3.650, 0.925))),
        whips=Q((3.660, 5.000)), whip=Q((0.560, 0.062, 0.28, 36.0)), pitot=Q((2.030, 1.895, 0.085)), caps=Q((2.555, 0.230, 0.040)), belly=Q((1.420, 2.300)), nav_loop=Q((6.500, 6.900)),
        fairing_foot=D(FAIRING[:1:-1]), fairing_top=D(FAIRING[:2]), fairing_t=Q((0.275, 0.375)), slots=Q((5, 0.022, 0.055)), mast=Q((0.036, 0.050))),
    livery=dict(exclude=[]),
    materials=dict(glass_far=((0.065, 0.062, 0.062), 0.0, 0.08), 
        lining=((0.42, 0.37, 0.31), 0.0, 0.75), leather=((0.30, 0.185, 0.105), 0.0, 0.55, dict(specular=0.8)), carpet=((0.055, 0.050, 0.046), 0.0, 0.95),
        glass_windshield=((0.025, 0.024, 0.022, 0.34), 0.0, 0.02), glass_cabin=((0.030, 0.029, 0.027, 0.42), 0.0, 0.02)),
)
