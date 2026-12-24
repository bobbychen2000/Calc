"""Numbers of the Piper PA-28-181 Archer III (1995 on; the drawn model of the designator P28A).  Metres, degrees; LEVEL axes: x = fuselage station as the maker counts them (0 = 78.4 in ahead of the leading
edge of the straight wing), y + starboard, z = height above the main-tyre contact with the window sills level.  Evidence: facts.json / FACTS.md.

How the tables tagged inf came about (facts.json `lines`, `drawn`, `wing_plan`, `place`):
  lines   the body's control lines are cubics through a few design nodes (station, height on a 5 mm lattice, slope in half degrees; lib/params.py fair()), chosen so that the curve lies on the maker's
          views; no point of them is a reading
  drawn   every outline is a construction: straight sides (x, z, slope in half degrees), corner radii, one ellipse, one arc, one parabola (lib/params.py sides, ramp).  Fin, rudder, dorsal fin and hatches were laid on the
          maker's side view afterwards; windows, cabin door, windshield, spinner and wheel fairings follow photographs instead (FACTS.md section 8)
  place   control surfaces, tank panel, fuel cap: from printed chords and spans by rules of our own; fittings: printed stations where there are any, otherwise estimated from pictures, rounded
The wing's stations, chords, incidence, dihedral and section ordinates are printed figures of a NASA report on a research aeroplane; that the Archer has the same wing is inferred (FACTS.md section 1).
The aircraft stands 4.5 deg nose-up (attitude) on its loaded struts; the gear is built where it stands: gear.* sizes count in parked axes, attach points in level ones."""
import math

from lib.params import Tab, TypeParams, V, bends, fair, ramp, sides

IN = 0.0254
fs = lambda inches: round(inches * IN, 4)                               # a station, height or butt line given in inches
D = lambda rows, fact="drawn": Tab(rows, "inf", fact)                  # constructed outline
P_ = lambda v, fact="place": V(v, "inf", fact)                         # place or size of a fitting
Q = lambda rows, fact="place": Tab(rows, "inf", fact)


def line(*nodes, step=0.08):
    """Nodes (station in inches, value in metres, slope in degrees) -> table of a fair line."""
    return fair(*((fs(a), b, c) for a, b, c in nodes), step=step)


on = lambda q, z: q[0] + (z - q[1]) / math.tan(math.radians(q[2]))        # x of a slanted line (x, z, slope) at height z
COWL, X_MAIN, X_BASE = 1.225, fs(109.7), fs(49.5)                        # rear joint of the cowl all round (our own station), main axle (printed), base of the windshield

# ---- wing: printed stations and chords; the trailing edge is one straight line out to the taper break, so all of the extra root chord lies ahead (the glove)
WS, CHORD, TE_X = Tab([v * IN for v in (22.78, 49.25, 106.19, 211.575)], "obs", "wing_stations"), Tab([v * IN for v in (73.96, 63.0, 63.0, 42.2)], "obs", "wing_chords"), fs(78.4 + 63.0)
LE_TIP = round(fs(78.4) + (WS[3] - WS[2]) * math.tan(math.radians(5.5)), 4)          # leading edge of the tip station: swept 5.5 deg from the start of the taper (ours)
DIHEDRAL, INCIDENCE = V(7.0, "obs", "dihedral"), Tab((2.0, -1.0), "obs", "incidence")
Y_JOINT, Y_END = fs(203.0), 5.398
rise = lambda y: 0.700 + (y - WS[0]) * math.tan(math.radians(DIHEDRAL))


def station(y):
    """(y, leading edge, chord, height, twist) of the wing at a span."""
    k = min(max((y - WS[2]) / (WS[3] - WS[2]), 0.0), 9.0)
    c = CHORD[0] + (CHORD[1] - CHORD[0]) * (y - WS[0]) / (WS[1] - WS[0]) if y < WS[1] else CHORD[2] + (CHORD[3] - CHORD[2]) * k
    a = TE_X - c if y < WS[2] else fs(78.4) + (LE_TIP - fs(78.4)) * k
    return (y, a, c, rise(y), INCIDENCE[0] + (INCIDENCE[1] - INCIDENCE[0]) * k)


# flap and aileron from the printed figures: flap chord 12.26 in with its hinge at 20 percent, flap span 85.5 in, mean aileron chord 10.01 in.  Ours: the lip covers the first quarter of the flap, the aileron's
# nose is one share of the wing's chord at both ends, so that the mean is the printed one; the panel of the tank and the fuel cap by rule from the glove's end and the chord
FLAP_C, Y_FLAP, Y_AILERON = 12.26 * IN, round(float(WS[0]) + 85.5 * IN, 4), fs(202.5)
_a, _b = station(Y_FLAP), station(Y_AILERON)
AILERON = 2 * 10.01 * IN / (_a[2] + _b[2])
X_AILERON = tuple(round(v[1] + (1 - AILERON) * v[2], 4) for v in (_a, _b))
Y_TANK = (round(float(WS[1]), 3) + 0.150, round(float(WS[1]), 3) + 0.950)
X_TANK, CAP = round(fs(78.4) + 0.45 * float(CHORD[1]), 4), (round(fs(78.4) + float(CHORD[1]) / 3, 4), Y_TANK[1] - 0.100)

# ordinates in percent chord at the four stations 22.78, 106.19, 157.00, 211.575 (NASA TP-2691, Table 3, baseline wing)
UPPER = ((0, 0, 0, -0.585, -0.813), (0.313, 0.922, 1.208, 0.481, 0.334), (0.542, 1.164, 1.48, 0.868, 0.664), (1.016, 1.481, 1.9, 1.469, 1.261), (2.231, 2.097, 2.68, 2.426, 2.329), (4.697, 2.995, 3.863, 3.804, 3.791),
         (7.184, 3.725, 4.794, 4.767, 4.829), (9.682, 4.327, 5.578, 5.546, 5.616), (14.697, 5.334, 6.842, 6.834, 6.872), (19.726, 6.138, 7.809, 7.809, 7.809), (24.764, 6.785, 8.55, 8.55, 8.55),
         (29.807, 7.294, 9.093, 9.093, 9.093), (34.854, 7.693, 9.455, 9.455, 9.455), (39.903, 7.984, 9.639, 9.639, 9.639), (44.953, 8.168, 9.617, 9.617, 9.617), (50.0, 8.246, 9.374, 9.374, 9.374),
         (55.043, 8.126, 8.91, 8.91, 8.91), (60.079, 7.758, 8.26, 8.26, 8.26), (65.106, 7.157, 7.462, 7.462, 7.462), (70.124, 6.408, 6.542, 6.542, 6.542), (75.131, 5.476, 5.532, 5.532, 5.532),
         (80.126, 4.448, 4.447, 4.476, 4.476), (85.109, 3.327, 3.32, 3.403, 3.403), (90.08, 2.231, 2.175, 2.33, 2.33), (95.04, 1.134, 1.058, 1.257, 1.257), (100.0, 0.027, 0.317, 0.176, 0.176))
LOWER = ((0, 0, 0, -0.585, -0.813), (0.687, -0.811, -1.008, -1.992, -2.405), (0.958, -0.946, -1.2, -2.171, -2.63), (1.484, -1.163, -1.472, -2.429, -2.891), (2.769, -1.528, -1.936, -2.832, -3.223),
         (5.303, -2.052, -2.599, -3.228, -3.412), (7.816, -2.42, -3.098, -3.398, -3.472), (10.318, -2.745, -3.51, -3.625, -3.649), (15.303, -3.279, -4.15, -4.15, -4.15), (20.274, -3.678, -4.625, -4.625, -4.625),
         (25.236, -3.989, -4.97, -4.97, -4.97), (30.193, -4.232, -5.205, -5.205, -5.205), (35.146, -4.408, -5.335, -5.335, -5.335), (40.097, -4.529, -5.355, -5.355, -5.355), (45.047, -4.597, -5.237, -5.237, -5.237),
         (50.0, -4.549, -4.962, -4.962, -4.962), (54.957, -4.394, -4.53, -4.53, -4.53), (59.921, -4.027, -3.976, -3.976, -3.976), (64.894, -3.489, -3.342, -3.342, -3.342), (69.876, -2.866, -2.69, -2.654, -2.654),
         (74.869, -2.231, -2.048, -2.028, -2.028), (79.874, -1.595, -1.397, -1.366, -1.366), (84.891, -1.082, -1.103, -1.073, -1.073), (89.92, -0.759, -0.786, -0.771, -0.771), (94.96, -0.449, -0.468, -0.469, -0.469),
         (100.0, -0.135, -0.159, -0.176, -0.176))

# ---- tail: straight edges of the fin, the slanted hinge line of the rudder
FIN_LE, FIN_TE, HINGE = (6.165, 2.235, 50.5), (6.960, 2.235, 76.0), (6.610, 2.060, 76.5)
fin_row = lambda z: (z, on(FIN_LE, z), on(FIN_TE, z) - on(FIN_LE, z), 0.0, 0.0)
share = lambda z: (on(HINGE, z) - on(FIN_LE, z)) / (on(FIN_TE, z) - on(FIN_LE, z))
# stabilator: placed by its hinge line (our own station and height); the leading edge follows from the printed chord, 30.0 in, and the printed place of the hinge, 26.97 percent
STAB_X, STAB_Z, STAB_C = 6.450, 1.250, 0.762
STAB_LE = round(STAB_X - 0.2697 * STAB_C, 4)
Z_FIN, Z_RUDDER, Z_TIP = 1.310, 1.320, 2.555                             # the lower ends of fin and rudder lie inside the tail cone; the rudder is cut off along `foot`


def oval(nose, top, low, zn, aft_top, aft_low, n=9):
    """Side view of a wheel fairing -> crown and keel [(dx, z)]: two quarter ellipses round the nose (at dx = nose, height zn), then fair curves aft; dx in metres from the axle, z above the ground."""
    q = [math.pi / 2 * i / n for i in range(n + 1)]
    arc = lambda p: [(p[0] - (p[0] - nose) * math.cos(a), zn + (p[1] - zn) * math.sin(a)) for a in q]
    return tuple(arc(top) + list(fair((*top, 0.0), *aft_top, step=0.04))[1:]), tuple(arc(low) + list(fair((*low, 0.0), *aft_low, step=0.04))[1:])


MAIN_SIDE = oval(-0.390, (-0.060, 0.450), (-0.090, 0.100), 0.260, ((0.250, 0.440, -4.0), (0.640, 0.400, -8.0)), ((0.160, 0.106, 4.0), (0.430, 0.160, 18.0), (0.620, 0.235, 24.0)))
NOSE_SIDE = oval(-0.335, (-0.040, 0.440), (-0.060, 0.104), 0.260, ((0.230, 0.430, -4.0), (0.670, 0.390, -8.0)), ((0.150, 0.111, 4.0), (0.430, 0.165, 18.0), (0.650, 0.245, 22.0)))
WS_X, WS_A, WS_B = 1.715, 0.450, 0.560                                  # lower edge of the windshield in plan: an ellipse, its centre, half length and half width

P = TypeParams(
    icao="P28A", cls="single_lw", facts="facts.json", name="Piper PA-28-181 Archer III",
    dims=dict(length=V(7.42, "inf", "len_static"), span=V(10.82, "obs", "span"), height=V(2.225, "obs", "height"), track=V(3.048, "obs", "track"), wheelbase=V(2.004, "obs", "wheelbase"),
              wing_area=V(15.79, "obs", "wing_area"), tail_span=V(3.924, "obs", "tail_span")),
    attitude=dict(pitch=V(4.5, "inf", "pitch"), x0=V(X_MAIN, "obs", "main_axle"), z0=P_(0.0, "axes"), sink=V(0.130, "inf", "sink")),
    body=dict(
        crown=D(line((6.5, 1.215, 18.0), (20, 1.270, 12.0), (49.5, 1.380, 7.0)) + line((49.5, 1.380, 34.0), (64, 1.600, 28.5), (78, 1.775, 16.5), (92, 1.830, 1.0), (140, 1.715, -6.5), (255, 1.395, -6.0), (262, 1.375, -7.0))[1:] + ((fs(266), 1.360), (fs(268.6), 1.205)), "lines"),
        keel=D(line((6.5, 0.855, -52.0), (16.5, 0.665, -29.0), (25, 0.580, -18.0), (33, 0.545, -9.0), (42, 0.525, -1.5), (109.7, 0.530, 2.5), (150, 0.600, 7.0), (262, 0.990, 6.5)) + ((fs(266), 1.020), (fs(268.6), 1.205)), "lines"),
        half=D(line((6.5, 0.420, 16.0), (12, 0.450, 7.0), (50, 0.535, 6.0), (92, 0.580, -0.5), (145, 0.520, -4.5), (4.950 / IN, 0.365, -8.0), (262, 0.135, -7.0)) + ((fs(266), 0.115), (fs(268.6), 0.0)), "lines"),
        zmw=D(((fs(6.5), 1.045), (fs(20), 1.020), (fs(47), 0.990), (fs(80), 1.000), (fs(140), 1.030), (fs(200), 1.110), (fs(268.6), 1.205)), "section"),
        n_top=D(((fs(6.5), 2.9), (fs(20), 3.2), (fs(40), 3.9), (X_BASE, 4.4), (fs(90), 4.0), (fs(268.6), 3.0)), "section"),
        n_bot=D(((fs(6.5), 2.2), (fs(20), 2.5), (fs(40), 3.8), (fs(60), 5.0), (fs(268.6), 5.0)), "section"),
        box=D(((fs(6.5), 0.0, 0.15, 0.15, 0.0), (fs(28), 0.0, 0.15, 0.15, 0.25), (fs(47), 0.0, 0.15, 0.13, 1.0), (fs(150), 0.0, 0.15, 0.115, 1.0), (fs(220), 0.0, 0.10, 0.085, 1.0), (fs(268.6), 0.0, 0.05, 0.05, 1.0)), "section"),
        creases={"crown": D((X_BASE,), "lines")}, ends=("open", "tip")),
    glazing=dict(
        ws_front=D([(WS_B * math.sin(a), WS_X - WS_A * math.cos(a)) for a in (math.radians(8.0 * i) for i in range(11))]), ws_sill=P_(1.325, "drawn"), ws_post=D(bends((1.815, 1.350, 62.0), start=("z", 1.325), end=("z", 1.664))), ws_top=D([(0.0625 * i, 1.885 + 0.48 * (0.0625 * i) ** 2) for i in range(10)]),
        ws_r=D((0.080, 0.035, 0.022)), ws_frame=P_(0.016), ws_center=P_(0.026),
        w1=D(sides((1.995, 1.400, 70.0), (2.350, 1.655, -2.5), (2.735, 1.480, 90.0), (2.350, 1.325, 0.0))), w1_r=D((0.055, 0.075, 0.060, 0.060)),
        w2=D(sides((2.875, 1.480, 92.0), (3.140, 1.615, -5.0), (3.410, 1.480, 90.0), (3.140, 1.340, 0.0))), w2_r=D((0.055, 0.055, 0.060, 0.060)),
        w3=D(sides((3.580, 1.450, 92.0), (3.780, 1.530, -8.0), (3.975, 1.430, 90.0), (3.780, 1.345, 0.0))), w3_r=D((0.050, 0.050, 0.050, 0.050)), frame=P_(0.011), storm=D(sides((2.060, 1.430, 70.0), (2.200, 1.505, 0.0), (2.340, 1.430, 90.0), (2.200, 1.352, 0.0))), storm_r=P_(0.030)),
    # the one cabin door, starboard: its upper edge lies on the roof; corners in side view (x, z) below, in plan (x, |y|) on the roof
    doors=dict(side_front=D(bends((1.800, 0.860, 90.0), (1.800, 1.135, 66.0), start=("z", 0.860), end=("z", 1.660))), top=D(((2.085, 0.250), (2.805, 0.250))), side_rear=D(((2.805, 0.860),)), r=D((0.080, 0.120, 0.120, 0.080, 0.110, 0.080)),
               handle=Q((2.560, 1.155)), hinges=Q(((1.812, 1.110), (1.812, 0.930))), latch=Q((2.500, 0.290)), baggage=D(sides((3.410, 0.900, 90.0), (3.650, 1.180, 0.0), (3.925, 0.900, 90.0), (3.650, 0.720, 0.0))), baggage_r=P_(0.050), baggage_latch=Q((3.870, 0.960)),
               oil=D(sides((0.660, 0.270, 90.0), (0.770, 0.370, 0.0), (0.880, 0.270, 90.0), (0.770, 0.170, 0.0))), oil_r=D((0.020, 0.090, 0.090, 0.020)), louvre=D(sides((0.350, 0.800, 14.0), (0.750, 0.800, 90.0), (0.350, 0.800, -11.0))), louvre_r=D((0.012, 0.012, 0.020))),
    wing=dict(
        ws=WS, chord=CHORD, dihedral=DIHEDRAL, incidence=INCIDENCE,
        stations=Tab((station(0.420), station(WS[0]), station(WS[1]), station(WS[2]), station(Y_JOINT), station(Y_END)), "inf", "wing_plan"),
        upper=Tab(UPPER, "inf", "section_upper"), lower=Tab(LOWER, "inf", "section_lower"), section_at=Tab([v * IN for v in (22.78, 106.19, 157.0, 211.575)], "obs", "section_at"),
        y_flap=Q((0.592, Y_FLAP)), x_lo=P_(round(TE_X - FLAP_C, 4)), x_lip=P_(round(TE_X - 0.75 * FLAP_C, 4)), flap_hinge=Q((round(TE_X - 0.80 * FLAP_C, 4), -0.052)), flap_tracks=Q((0.830, 1.700, 2.640)), flap_max=V(40.0, "obs", "flap_range"), flap_settings=Tab((0, 10, 25, 40), "obs", "flap_stops"), gap=Q((0.004, 0.008, 0.004)),
        y_aileron=Q((Y_FLAP, Y_AILERON)), x_aileron=Q(X_AILERON), aileron_range=Tab((-25.0, 12.5), "obs", "aileron_range"), bead_flap=Q((0.0762, 0.0036, 0.020)), bead_aileron=Q((0.0762, 0.0036, 0.020)),
        # moulded tip: the leading edge curves aft over the last 0.24 m, the rear corner is the outermost point and turns up a little (words of the tuple: types/sr22/params.py)
        tip=Q((5.150, 0.920, 1.55, 1.0, 5.170, 0.020, 2.0, 5.156, 0.040, 1.5)), tip_lens=Q((4.985, 5.235, 0.062, 0.052, 0.062, 0.045)), tip_lamps=Q((5.050, 5.125, 0.024)),
        nav=Q((5.330, 0.62)), root=Q(((0.0, 0.055, 0.045), (0.25, 0.055, 0.035), (0.75, 0.050, 0.030), (1.0, 0.040, 0.030))), root_height=Q(((0.0, 0.055, 0.045), (0.25, 0.050, 0.035), (0.75, 0.045, 0.030), (1.0, 0.040, 0.030))), root_tail=P_(0.180),
        ribs=Q((1.251, 1.720, 2.190, 2.697, 3.140, 3.580, 4.030, 4.480, 4.900)), spars=Q((0.155, 0.420, 0.640)), laps=Q(Y_TANK), tank=P_(X_TANK), walk=Q((0.066, 1.020, 0.120)), fences=Q((1.300, 4.880)), fence=Q((0.075, 0.034))),
    tail=dict(
        stab=D(((0.0, STAB_LE, STAB_C, STAB_Z, 0.0), (1.800, STAB_LE, STAB_C, STAB_Z, 0.0))), stab_t=P_(0.105), stab_tip=Q((0.162, 0.16, -0.030)), stab_hinge=Q((STAB_X, STAB_Z)), stab_range=Tab((-14.0, 2.0), "obs", "stab_range"), stab_gap=P_(0.014),
        tab_y=Q((0.006, 1.345)), tab_x=P_(0.800), tab_range=Tab((-3.0, 12.0), "obs", "tab_range"), tab_gearing=P_(0.5), stab_beads=Q((0.140, 1.300, 0.0762, 0.40, 0.76)),
        fin=D((fin_row(Z_FIN), fin_row(Z_TIP))), t_fin=Q((0.090, 0.080)), fin_top=D(((6.700, 2.655, 4.5),)), fin_front=P_(0.150), foot=D(((6.600, 1.397, -6.5),)), cap_room=P_(0.006), cap_lift=P_(0.0055), z_rudder=Q((Z_RUDDER, Z_TIP)), xh_rudder=Q((share(Z_RUDDER), share(Z_TIP))), rudder_range=Tab((-28.0, 28.0), "obs", "rudder_range"),
        bead=Q((0.1016, 0.0032, 0.020)), fin_beads=Q((1.640, 2.460, 0.1016, 0.26, 0.055)), dorsal=D(ramp((5.500, 1.655, 6.0), FIN_LE, 0.660, start=4.45)), dorsal_half=P_(0.020), dorsal_foot=P_(0.045)),
    gear=dict(
        main=Q((X_MAIN, 1.524), "gear_place"), tyre_main=P_(0.436, "tyre_main"), width_main=V(0.160, "obs", "tyre_main_w"), axle_main=P_(0.203, "axle_main"), rim_main=V(0.1524, "obs", "rim_main"),
        strut_inset=P_(0.118), strut_top=P_(0.770), neck=Q((0.400, 0.290, 0.082)), neck_lean=P_(0.062), neck_fillet=Q((0.050, 0.060)),
        nose=P_(0.782, "gear_place"), tyre_nose=P_(0.436, "tyre_main"), width_nose=V(0.160, "obs", "tyre_main_w"), axle_nose=P_(0.205, "axle_nose"), rim_nose=V(0.1524, "obs", "rim_main"), steer=V(20.0, "obs", "steer"),
        nose_top=Q((0.800, 0.0, 0.800)), nose_strut=Q((0.030, 0.0235)), nose_shown=V(0.0826, "obs", "strut_nose"),
        main_crown=D(MAIN_SIDE[0]), main_keel=D(MAIN_SIDE[1]), main_half=Q(((0.0, 0.0), (0.012, 0.036), (0.04, 0.066), (0.10, 0.098), (0.20, 0.124), (0.33, 0.136), (0.50, 0.136), (0.68, 0.122), (0.85, 0.094), (1.0, 0.060))),
        nose_crown=D(NOSE_SIDE[0]), nose_keel=D(NOSE_SIDE[1]), nose_half=Q(((0.0, 0.0), (0.012, 0.034), (0.04, 0.062), (0.10, 0.092), (0.20, 0.112), (0.33, 0.120), (0.50, 0.119), (0.68, 0.106), (0.85, 0.080), (1.0, 0.050))), nose_hole=Q((0.046, 0.040, 0.030, 0.0))),
    power=dict(kind="prop", blades=V(2, "obs", "prop_blades"), dia=V(1.930, "obs", "prop_dia"), pitch="fixed", rpm_run=P_(2400.0, "rpm_run"), rpm_idle=P_(800.0, "rpm_idle"),
               hub=Q((0.085, 0.0, 1.035)), spinner=Q((0.175, 0.3825, 0.078)), chord=Q(((0.18, 0.100), (0.35, 0.135), (0.55, 0.152), (0.75, 0.148), (0.92, 0.122), (1.0, 0.100))), twist=Q(((0.18, 54.0), (0.30, 41.0), (0.50, 27.5), (0.75, 19.2), (1.0, 14.6)), "prop_pitch"),
               cowl_end=P_(COWL), cowl_back=D(((COWL, 0.565), (COWL, 0.531))), bowl=P_(0.150), split_z=P_(1.020), inlet=Q((1.75 * 0.175, 1.045, 0.42 * 0.175)),   # the two round inlets: centre at 1.75, radius at 0.42 of the spinner's radius (ours)
               cheek=Q((0.115, 47.0, 22.0, 0.090, 19.0, 11.0, fs(8), fs(40))), deck=Q((1.392, 4.4, fs(76), fs(92), 0.035)), bubble=Q(((X_BASE, 1.90), (fs(54), 2.00), (fs(58), 2.10), (fs(65), 2.45), (fs(72), 3.00), (fs(80), 3.50), (fs(100), 3.80), (fs(268.6), 3.00)), "section"),
               # the cabin roof and the turtledeck: a flat arch (half axis in half breadths) over slab sides, joined with this sharpness; taking over between two stations
               arch=Q(((fs(72), 1.64, 11.0), (fs(130), 1.60, 10.0), (fs(170), 1.45, 7.0), (fs(210), 1.25, 5.0), (fs(268.6), 1.10, 4.0)), "section"), arch_from=Q((fs(70), fs(90)), "section"), dome=Q((1.28, 9.0, fs(22), fs(46)), "section"),
               outlet=Q((0.985, 1.170, 0.190, 12.0)), exhaust=Q((0.930, 0.205, 0.560, 0.030, 0.100))),
    interior=dict(floor=P_(0.650), front=Q((2.090, 0.265)), rear=Q((2.830, 0.98)), panel=Q((1.735, 0.900, 1.330)), shield=Q((1.330, 1.790)), roof=P_(0.020), back=P_(3.980)),
    lamps=dict(tail=Q((7.050, 2.520)), strobe=Q((6.560,))),
    details=dict(rivet_pitch=P_(0.0254, "rivets"), rivet_head=P_(0.0031, "rivets"), frames=Q((1.300, 2.805, 4.040, 4.560, 5.100, 5.640, 6.160)), stringers=Q((0.105, 0.190, 0.300, 0.385)),
                 com=Q((4.020, 0.0, 0.50, 48.0)), pucks=Q(((2.480, -0.170), (2.680, 0.170))), puck_size=Q((0.115, 0.085, 0.020)), belly=Q(((3.300, 0.090, 0.090), (4.300, 0.085, 0.085))), vee=Q((6.560, 2.520, 0.52, 42.0)), pitot=Q((2.560, 3.050)), tie=Q((2.430, 2.400)), tail_ring=P_(6.350),
                 cap=Q(CAP), vane=Q((3.600,)), step=Q(((3.980, 0.400, 0.640), (3.900, 0.535, 0.450), (3.900, 0.645, 0.445))), grab=Q((3.450, 1.625)), slots=Q((4.350, 1.415, 7, 0.036, 0.110, 0.008)), wicks=Q((2.980, 4.900, 1.480, 1.880)), air=Q((0.760, 0.840, 0.020, 0.024)), length_level=V(7.32, "obs", "length")),
    livery=dict(exclude=["sweep:Harbor", "sweep:Copperline", "sweep:Sandbar", "sweep:Poppy"]),
    materials=dict(glass_far=((0.063, 0.067, 0.074), 0.0, 0.08)),
)
