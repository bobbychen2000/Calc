"""Numbers of the Cirrus SR22 (G5 on; the drawn model of the designators SR22 and S22T).  Metres, degrees; LEVEL axes as the maker counts them: x = fuselage station (FS 0 lies 100 in ahead of the
firewall), y + starboard, z = water line (WL 100 = propeller axis).  Evidence: facts.json / FACTS.md.

How the tables tagged inf came about (facts.json `lines`, `drawn`, `wing_plan`, `place`):
  lines   the body's control lines are cubics through a few design nodes (station, height on a 5 mm lattice, slope in half degrees; lib/params.py fair()), chosen so that the curve lies on the maker's
          side and plan view; no point of them is a reading
  drawn   straight sides (x on a 50 mm step, z on a 5 mm step, slope in half degrees), corner radii, quarter ellipses, one arc (lib/params.py sides, ramp).  A first version was fitted to the side and plan view,
          then every side was set on these steps; exceptions and distances: FACTS.md section 8
  wing    the leading edge runs through the printed leading edge of the mean chord; the printed area over the printed span is the chord half way out; sweeps in half degrees, a step of 30 mm at the cuff
  place   fittings and control surfaces: estimated from the views and pictures, on round values
The aircraft stands 1.3 deg nose-up (attitude) and 9 cm lower than the level drawing with unloaded gear; the gear is built where it stands: gear.* sizes count in parked axes, attach points in level ones."""
import math

from lib.params import Tab, TypeParams, V, fair, meet, ramp, sides

IN = 0.0254
fs = lambda inches: round(inches * IN, 4)                               # a station, water line or butt line given in inches
D = lambda rows, fact="drawn": Tab(rows, "inf", fact)                  # constructed outline
P_ = lambda v, fact="place": V(v, "inf", fact)                         # place or size of a fitting
Q = lambda rows, fact="place": Tab(rows, "inf", fact)


def line(*nodes, step=0.08):
    """Nodes (station in inches, value in metres, slope in degrees) -> table of a fair line."""
    return fair(*((fs(a), b, c) for a, b, c in nodes), step=step)


box = lambda a, b, w, h: ((a - w / 2, b - h / 2), (a + w / 2, b - h / 2), (a + w / 2, b + h / 2), (a - w / 2, b + h / 2))        # a hatch from its middle and its two sizes
on = lambda q, z: q[0] + (z - q[1]) / math.tan(math.radians(q[2]))        # x of a slanted line (x, z, slope) at height z
FIREWALL, X_MAIN, X_NOSE, GROUND = fs(100.0), fs(157.5), fs(75.0), fs(49.9)      # GROUND: the level ground line of the drawing, gear unloaded

# ---- wing: straight edges in plan (x, y, sweep aft in degrees).  Printed: leading edge of the mean chord (station 133.1 at butt line 87.7), area, span.  A tapered wing has its mean width, area over
# span, half way out: that sets the trailing edge.  The outer panel's leading edge stands 30 mm further forward and droops (the cuff)
SPAN, AREA = 11.67, 13.46
Y_CUFF, Y_JOINT, Y_END, DIHEDRAL = 3.30, 5.00, 5.825, V(5.5, "inf", "dihedral")
edge = lambda q, y: q[0] + (y - q[1]) * math.tan(math.radians(q[2]))
LE_IN = (fs(133.1), fs(87.7), 2.0)
LE_OUT = (edge(LE_IN, Y_CUFF) - 0.030, Y_CUFF, 2.5)
TE = (edge(LE_IN, SPAN / 4) + AREA / SPAN, SPAN / 4, -6.0)
rise = lambda y: 2.103 + (y - 0.762) * math.tan(math.radians(DIHEDRAL))


def station(y, twist, le, up=0.0):
    a = edge(le, y)
    return (y, a, edge(TE, y) - a, rise(y) + up, twist)


# ---- tail: straight edges of the fin, the slanted hinge line of the rudder on which the tail cone ends, the straight hinge line of the elevators
FIN_LE, FIN_TE, HINGE, STAB_HINGE = (7.95, 3.575, 59.0), (8.75, 3.45, 79.0), (8.15, 2.61, 72.0), 7.95
fin_row = lambda z: (z, on(FIN_LE, z), on(FIN_TE, z) - on(FIN_LE, z), 0.0, 0.0)
share = lambda z: (on(HINGE, z) + 0.020 - on(FIN_LE, z)) / (on(FIN_TE, z) - on(FIN_LE, z))
Z_FIN, Z_RUDDER, Z_TIP = 2.560, 2.735, 4.045
STAB_LE, STAB_TE, STAB_TIP, Y_RIB = (7.40, 0.10, 6.5), (8.20, 0.70, -3.0), 0.108, fs(77.3) - 0.108      # edges (x, y, sweep); the printed half span less the rounded tip
stab_row = lambda y: (y, edge(STAB_LE, y), edge(STAB_TE, y) - edge(STAB_LE, y), 2.685, 0.0)
stab_share = lambda y: (STAB_HINGE - edge(STAB_LE, y)) / (edge(STAB_TE, y) - edge(STAB_LE, y))
# ---- the door leaf in side view: level sill, front edge in two straight pieces, rear edge; it is as high as the printed opening (33.3 in) and reaches over the roof
SILL, DOOR_LOW, DOOR_UP, DOOR_REAR = (3.70, 2.445, 0.0), (3.20, 2.70, 82.5), (3.30, 2.95, 68.0), (4.25, 2.87, 73.5)
DOOR_TOP = (3.90, 2.445 + fs(33.3), 0.0)


def onion(nose, top, low, zn, aft_top, aft_low, n=9):
    """Side view of a wheel fairing -> crown and keel [(dx, z)]: two quarter ellipses round the nose (at dx = nose, height zn), then fair curves aft; top, low = (dx, z) of the highest and the lowest
    point; aft_* = further nodes (dx, z, slope).  dx in metres from the axle, z above the ground."""
    q = [math.pi / 2 * i / n for i in range(n + 1)]
    arc = lambda p: [(p[0] - (p[0] - nose) * math.cos(a), zn + (p[1] - zn) * math.sin(a)) for a in q]
    return tuple(arc(top) + list(fair((*top, 0.0), *aft_top, step=0.04))[1:]), tuple(arc(low) + list(fair((*low, 0.0), *aft_low, step=0.04))[1:])


MAIN_SIDE = onion(-0.335, (0.0, 0.415), (-0.030, 0.080), 0.245, ((0.200, 0.388, -13.5), (0.440, 0.335, -14.0), (0.585, 0.300, -10.5)), ((0.180, 0.102, 11.0), (0.390, 0.162, 18.0), (0.565, 0.203, 6.0)))
NOSE_SIDE = onion(-0.290, (-0.020, 0.372), (0.000, 0.078), 0.235, ((0.195, 0.352, -13.0), (0.460, 0.283, -15.0), (0.635, 0.238, -13.0)), ((0.170, 0.092, 9.0), (0.400, 0.133, 10.0), (0.620, 0.165, 8.0)))
WS_X, WS_A, WS_B = 3.200, 0.620, 0.610                                  # lower edge of the windshield in plan: an ellipse, its centre, half length and half width; in front it begins in the valley between deck and dome

P = TypeParams(
    icao="SR22", cls="single_lw", facts="facts.json", name="Cirrus SR22", aliases=("S22T",),
    dims=dict(length=V(7.96, "inf", "len_static"), span=V(11.67, "obs", "span"), height=V(2.71, "obs", "height"), track=V(2.774, "obs", "track"), wheelbase=V(2.10, "inf", "wheelbase"),
              wing_area=V(13.46, "obs", "wing_area"), tail_span=V(3.927, "obs", "tail_span")),
    attitude=dict(pitch=V(1.3, "inf", "pitch"), x0=V(X_MAIN, "obs", "main_axle"), z0=P_(GROUND, "axes"), sink=V(0.091, "inf", "sink")),
    body=dict(
        crown=D(line((56, 2.725, 10.5), (70, 2.795, 8.5), (101.5, 2.900, 5.0)) + line((101.5, 2.900, 46.5), (120, 3.235, 24.5), (157.5, 3.395, -0.5), (200, 3.285, -10.0), (250, 3.025, -11.5), (322.5, 2.710, -7.5))[1:], "lines"),
        keel=D(line((56, 2.360, -30.0), (62, 2.260, -35.5), (80, 2.065, -8.5), (104, 1.970, 0.5), (150, 1.960, 0.5), (200, 2.035, 7.0), (260, 2.255, 8.0), (322.5, 2.390, 0.0)), "lines"),
        half=D(line((56, 0.445, 25.0), (62, 0.505, 18.0), (75, 0.560, 9.5), (100, 0.610, 4.5), (150, 0.635, 0.5), (185, 0.600, -6.5), (230, 0.370, -15.0), (270, 0.150, -8.0), (322.5, 0.070, -0.5)), "lines"),
        zmw=D(((fs(56), 2.540), (fs(75), 2.530), (fs(100), 2.515), (fs(150), 2.500), (fs(200), 2.500), (fs(250), 2.525), (fs(322.5), 2.555)), "section"),
        n_top=D(((fs(56), 3.4), (fs(75), 3.6), (fs(95), 4.3), (fs(101.5), 4.4), (fs(125), 4.2), (fs(150), 3.4), (fs(175), 3.5), (fs(190), 3.2), (fs(203), 2.7), (fs(230), 2.2), (fs(260), 2.0), (fs(322.5), 2.0)), "section"),
        n_bot=D(((fs(56), 2.6), (fs(75), 3.0), (fs(100), 4.0), (fs(150), 4.2), (fs(190), 3.6), (fs(230), 2.8), (fs(260), 2.4), (fs(322.5), 2.2)), "section"),
        box=D(((fs(56), 0.0, 0.1, 0.1), (fs(322.5), 0.0, 0.1, 0.1)), "section"),
        creases={"crown": D((fs(101.5),), "lines")}, ends=("open", "open")),
    glazing=dict(
        ws_front=D([(WS_B * math.sin(a), WS_X - WS_A * math.cos(a)) for a in (math.radians(8.0 * i) for i in range(11))]), ws_post=D(((3.30, 2.985), (on((3.30, 2.985, 67.5), 3.325), 3.325))), ws_sill=P_(2.790, "drawn"), ws_top=D([(y, 3.277 + 0.72 * y * y) for y in (0.0, 0.1, 0.2, 0.3, 0.4, 0.5)]),
        ws_r=D((0.150, 0.080, 0.060)), ws_frame=P_(0.036),
        door=D(sides((3.45, 2.99, 69.0), (3.80, 3.285, 0.0), (4.15, 3.04, 72.5), (3.80, 2.795, 0.0))), door_r=D((0.075, 0.070, 0.070, 0.070)),
        rear=D(sides((4.30, 2.945, 74.0), (4.70, 3.21, -11.0), (5.10, 2.945, 83.0), (4.70, 2.82, 5.5))), rear_r=D((0.060, 0.135, 0.190, 0.060)), frame=P_(0.014)),
    # the doors reach far over the roof: corners in side view (x, z) below, in plan (x, |y|) on the roof, listed round the outline; radii in the skin
    doors=dict(side_front=D((meet(SILL, DOOR_LOW), meet(DOOR_LOW, DOOR_UP), meet(DOOR_UP, DOOR_TOP))), top=D(((3.45, 0.075), (4.40, 0.150))), side_rear=D((meet(DOOR_TOP, DOOR_REAR), meet(DOOR_REAR, SILL))), r=D((0.130, 0.300, 0.400, 0.170, 0.190, 0.400, 0.130)),
               handle=Q((3.865, 2.590)), hinges=Q(((3.170, 2.725), (3.150, 2.545))), baggage=D(sides((4.985, 2.500, 90.0), (5.110, 2.725, 31.0), (5.450, 2.820, 0.0), (5.605, 2.500, 90.0), (5.300, 2.195, 0.0))), baggage_r=D((0.160, 0.140, 0.110, 0.120, 0.130)),
               baggage_latch=Q((5.555, 2.560)), power=D(box(2.485, 2.390, 0.090, 0.155)), oil=D(box(2.00, 0.25, 0.240, 0.215)), oil_r=D((0.020, 0.020, 0.100, 0.100)),
               chute=D(sides((5.30, 0.0, 90.0), (5.55, 0.235, -6.0), (5.80, 0.0, 90.0), (5.55, -0.235, 6.0))), chute_r=P_(0.130)),
    wing=dict(
        dihedral=DIHEDRAL,
        stations=Tab((station(0.250, 1.0, LE_IN, 0.040), station(0.540, 1.0, LE_IN), station(Y_CUFF - 0.002, 0.0, LE_IN), station(Y_CUFF + 0.002, 0.0, LE_OUT), station(Y_JOINT, -0.8, LE_OUT), station(Y_END, -1.0, LE_OUT)), "inf", "wing_plan"),
        section=Q((0.020, 0.40, 0.172, 0.150, 0.146, 0.122), "wing_section"), droop=Q((0.012, 0.22), "wing_section"),        # camber, its place, thickness at the root, inboard and outboard of the cuff's step, at the rib; droop of the cuffed nose, over this share
        y_flap=Q((0.925, 3.625)), flap_lo=P_(0.700), flap_lip=P_(0.832), flap_hinge=Q((0.810, -0.130)), flap_tracks=Q((0.975, 2.275, 3.575)), flap_max=V(35.5, "obs", "flap_range"), flap_settings=Tab((0, 16, 35.5), "obs", "flap_stops"),
        gap=Q((0.004, 0.004)), y_aileron=Q((3.625, 4.995)), xh_aileron=Q((0.735, 0.735)), aileron_range=Tab((-12.5, 12.5), "obs", "aileron_range"),
        
        # moulded tip: the leading edge curves aft by 0.82 m between the two spans, 1 - (1 - q^3)^0.8 of it at the share q; the trailing edge runs aft by 0.07 m; the whole turns up by 0.075 m
        tip=Q((5.420, 0.800, 3.0, 0.80, 5.435, 0.068, 1.5, 5.200, 0.075, 2.0)), tip_t=Q(((5.74, 0.130), (Y_END, 0.130)), "wing_section"),
        tip_lens=Q((5.110, 5.745, 0.050, 0.055, 0.026, 0.028)), tip_lamps=Q((5.185, 5.225, 5.265, 5.305, 5.345, 5.385, 5.425, 5.465, 5.565, 5.650)), tip_wall=P_(5.515), tip_r=Q((0.0110, 0.0125, 0.0095)), far_split=P_(0.5), root=Q(((0.0, 0.080, 0.080), (0.20, 0.090, 0.060), (0.70, 0.090, 0.050), (1.0, 0.110, 0.110))), root_height=Q(((0.0, 0.130, 0.120), (0.20, 0.120, 0.060), (0.70, 0.110, 0.050), (1.0, 0.055, 0.050))),
        root_tail=P_(0.300), ice_in=Q((0.840, Y_CUFF - 0.010, 0.030, 0.070)), ice_out=Q((Y_CUFF + 0.012, Y_JOINT - 0.040, 0.030, 0.070)), stall=Q((1.780, 0.090)), joint=P_(Y_JOINT)),
    tail=dict(
        stab=D((stab_row(0.0), stab_row(Y_RIB))), t_stab=P_(0.120), stab_tip=Q((STAB_TIP, 0.42)), y_elevator=Q((0.112, Y_RIB)), elevator_inner=Q((0.150, 0.060)), xh_elevator=Q((stab_share(0.112), stab_share(Y_RIB))),
        horn_elevator=Q((1.755, 0.40)), elevator_range=Tab((-25.0, 15.0), "obs", "elevator_range"), root=Q((0.030, 0.030)), ice_stab=Q((0.230, 1.830, 0.026, 0.026)),
        fin=D((fin_row(Z_FIN), fin_row(Z_TIP))), t_fin=Q((0.170, 0.150)), fin_tip=Q((0.137, 0.46, 0.020)), z_rudder=Q((Z_RUDDER, Z_TIP)), xh_rudder=Q((share(Z_RUDDER), share(Z_TIP))), horn_rudder=Q((3.975, 0.30)),
        rudder_range=Tab((-20.0, 20.0), "obs", "rudder_range"), foot=D(sides((HINGE[0] - 0.050, HINGE[1], 72.0), (8.20, 2.405, 3.5), (8.40, 2.43, 24.0), FIN_TE, (8.30, 2.80, 0.0))), lip=P_(-0.010), foot_r=D((0.020, 0.250, 0.110, 0.0, 0.0)),
        hinge=Q(HINGE, "drawn"), dorsal=D(fair((fs(250), 3.025, -11.5), (7.10, 3.00, 0.0)) + ramp((7.00, 3.00, 0.0), FIN_LE, 0.850, start=7.10)[2:]), dorsal_half=P_(0.016), dorsal_foot=Q((0.120, 0.060)), dorsal_into=P_(0.22), ice_fin=Q((3.440, 4.020, 0.026, 0.026)), tab_rudder=Q((2.920, 3.150, 0.028)), tab_elevator=Q((0.200, 0.320, 0.028))),
    gear=dict(
        main=Q((X_MAIN, 1.387), "gear_place"), tyre_main=P_(0.378, "tyre_main"), width_main=V(0.1524, "obs", "tyre_main_w"), axle_main=P_(0.179, "axle_main"), rim_main=V(0.1524, "obs", "rim_main"),
        main_root=Q((3.980, 0.900, 2.075)), main_foot=Q((3.985, 1.330, 0.285)), main_bend=P_(0.030), leg_chord=Q((0.245, 0.205)), leg_t=Q((0.20, 0.19)), leg_wing=Q(((0.0, 0.120, 0.120), (1.0, 0.120, 0.120))), leg_pad=Q(((0.0, 0.115, 0.115), (0.3, 0.090, 0.090), (0.7, 0.090, 0.090), (1.0, 0.115, 0.115))), leg_pant=Q((0.070, 0.075)),
        nose=P_(X_NOSE, "gear_place"), tyre_nose=P_(0.354, "tyre_nose"), width_nose=V(0.1257, "obs", "tyre_nose_w"), axle_nose=P_(0.165, "axle_nose"), rim_nose=V(0.127, "obs", "rim_nose"), trail=P_(12.0, "steer"), pant_door=Q((0.055, 0.235, 0.036, 0.050)), pant_joint=P_(-0.150),
        nose_root=Q((2.110, 0.0, 2.160)), nose_foot=Q((-0.212, 0.250)), nose_chord=Q((0.110, 0.118)), nose_t=Q((0.52, 0.50)), nose_gap=P_(0.009),
        main_crown=D(MAIN_SIDE[0]), main_keel=D(MAIN_SIDE[1]), main_half=Q(((0.0, 0.0), (0.012, 0.042), (0.04, 0.074), (0.10, 0.104), (0.20, 0.124), (0.32, 0.130), (0.44, 0.128), (0.60, 0.108), (0.80, 0.070), (1.0, 0.040))), pant_n=Q((3.4, 3.0)),
        nose_crown=D(NOSE_SIDE[0]), nose_keel=D(NOSE_SIDE[1]), nose_half=Q(((0.0, 0.0), (0.012, 0.034), (0.04, 0.060), (0.10, 0.086), (0.20, 0.104), (0.31, 0.110), (0.42, 0.108), (0.60, 0.090), (0.80, 0.058), (1.0, 0.032)))),
    power=dict(kind="prop", blades=V(3, "obs", "prop_blades"), dia=V(1.981, "obs", "prop_dia"), pitch="constant", rpm_run=P_(2500.0, "rpm_run"), rpm_idle=P_(900.0, "rpm_idle"),
               hub=Q((fs(51.0), 0.0, 2.540)), spinner=Q((0.180, 0.423, 0.098)), chord=Q(((0.19, 0.105), (0.32, 0.148), (0.48, 0.176), (0.64, 0.178), (0.80, 0.158), (0.92, 0.126), (1.0, 0.085))), sweep=Q(((0.19, 0.0), (0.45, -0.012), (0.70, -0.006), (0.88, 0.022), (1.0, 0.060))),
               twist=Q(((0.19, 46.0), (0.30, 38.0), (0.50, 27.0), (0.75, 18.5), (1.0, 13.5)), "prop_pitch"),
               cowl_end=P_(2.562), cowl_back=D(((2.540, 2.095), (2.800, 1.975))), bowl=P_(0.165), split_z=P_(2.540), inlet=Q((0.340, 2.540, 0.118, 0.086)), lens=D(box(0.0, 2.155, 0.225, 0.110)), lens_r=D((0.032, 0.032, 0.074, 0.074)), leds=Q((0.021, 0.0150, 0.0070, 0.030)),
               # behind the windshield's base the upper section is the outer hull of the deck (the cowl's shape running on: height of its crown, exponent, stations between which it sinks away) and of the bubble (exponent)
               deck=Q((2.918, 4.4, fs(126), fs(150), 0.045)), bubble=Q(((fs(101.5), 1.70), (fs(106), 1.72), (fs(111), 1.85), (fs(118), 2.10), (fs(124), 2.40), (fs(132), 2.80), (fs(141), 3.35), (fs(150), 3.70), (fs(175), 3.70), (fs(190), 3.20), (fs(203), 2.70), (fs(230), 2.20), (fs(260), 2.00), (fs(322.5), 2.00)), "section"),
               cheek=Q((0.095, 40.0, 24.0, 0.040, 15.0, 15.0, fs(60), fs(94))),                       # height (share of the radius), direction and width (deg) of the cheeks; the same of the hollow beside the spinner; stations between which both fade out
               blister=Q((2.020, 2.677, 2.626, 0.328, 0.125, 0.092)), exhaust=Q((2.560, 0.328, 1.985, 0.027, 0.150))),
    interior=dict(floor=P_(2.075), front=Q((3.330, 0.275)), rear=Q((4.215, 1.00)), panel=Q((3.040, 2.420, 2.830)), shield=Q((2.655, 3.085)), roof=P_(0.022), back=P_(5.290)),
    lamps=dict(),
    details=dict(com=Q((4.215, 0.0, 0.52, 45.0)), pucks=Q(((3.480, 0.115, 0.080, 0.018), (4.700, 0.095, 0.075, 0.014))), fins=Q((3.700, 0.045, 0.070, 0.062)), grab=Q((4.610, 0.330, 0.055)), belly=Q(((3.150, 0.080, 0.085), (3.900, 0.110, 0.095), (5.050, 0.085, 0.085))), vee=Q((8.300, 3.900, 0.50, 40.0)), pitot=Q((3.900, 4.830)), tie=Q((3.800, 2.740)), tail_ring=P_(7.760),
                 cap=Q((3.912, 2.692)), strake=Q((2.925, 3.178, 2.090, 0.085)), length_level=V(7.92, "obs", "length"), nozzles=Q((2.560, 0.034)), step=Q(((4.880, 0.400, 2.060), (4.980, 0.560, 1.875), (4.985, 0.700, 1.870))), ice_lamp=Q((2.625, 2.290)), wicks=Q((3.900, 4.850, 1.250, 1.780)), wick_tip=P_(5.560), aft_lens=P_(5.770), vent=Q((3.900, 5.150)), static=Q((5.750, 2.520))),
    livery=dict(exclude=["*:Poppy", "*:Dusk"]),
    materials=dict(glass_far=((0.060, 0.061, 0.063), 0.0, 0.08)),
)
