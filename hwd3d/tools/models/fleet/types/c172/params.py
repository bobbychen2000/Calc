"""Numbers of the Cessna 172S (1998 on; the drawn model of the designator C172).  Metres, degrees; LEVEL axes: x = 0 at the spinner tip, + aft (fuselage station 0, the lower front face of the
firewall, lies at x = 1.313), y + starboard, z = height above the main-tyre contact with the airframe level.  Evidence: facts.json / FACTS.md.

How the tables tagged inf came about (facts.json `lines`, `drawn`, `wing_plan`, `place`):
  lines   the body's control lines are drawn from a few design nodes with slopes (lib/params.py: fair), chosen so that the body looks like the three-view; ends and creases are meeting points of lines of our own; no table of readings
  drawn   every outline is a construction: straight sides (x, z, slope in half degrees), corner radii, an arc, a power law, cubics between a few nodes, printed door sizes on printed frame stations.  Its few numbers were chosen so
          that it lies on the side view (lib/params.py: sides, bends, ramp, fair); no corner is a point read from the picture
  place   fittings: printed equipment arms where there are any, otherwise estimated from the views and rounded to 5 mm
The aircraft stands 5.5 deg nose-up (attitude), the gear is built where it stands: gear.* points marked 'parked' are in parked axes, all others level."""
from lib.params import Tab, TypeParams, V, bends, fair, meet, ramp, sides, wing_from_print

IN = 0.0254
FIREWALL = 1.313                                                       # x of fuselage station 0
fs = lambda inches: round(FIREWALL + inches * IN, 4)                   # x of a fuselage station printed in inches
L = lambda rows, fact="lines": Tab(rows, "inf", fact)                  # fitted line
D = lambda rows, fact="drawn": Tab(rows, "inf", fact)                  # constructed outline
P_ = lambda v, fact="place": V(v, "inf", fact)                         # place or size of a fitting
Q = lambda rows, fact="place": Tab(rows, "inf", fact)

# ---- doors: the printed openings, hung on the printed frames behind them (rear door post, frame ahead of the baggage door), the panels lapping over the openings
DOOR, BAG = Tab([v * IN for v in (32.5, 37.0, 40.5, 39.0)], "obs", "door_opening"), Tab([v * IN for v in (15.25, 15.25, 22.0, 21.0)], "obs", "baggage_opening")      # width at the top, at the bottom; height in front, behind
POST, BAG_FRAME, LINTEL, BAG_TOP = fs(65.33), fs(90.0), 1.665, 1.295


def door(size, lap, top, rear=None, front=None):
    """Corners of a door panel from the four sizes of its opening: lower front, upper front, upper rear, lower rear."""
    w1, w2, h1, h2 = size
    a = rear if rear is not None else front + w1 + 2 * lap
    k = 1 if rear is not None else 2                                   # a panel whose rear edge is the frame itself laps on three sides only
    return ((a - w2 - k * lap, top - h1 - 2 * lap), (a - w1 - k * lap, top), (a, top), (a, top - h2 - 2 * lap))


# ---- wing: root chord from the printed mean aerodynamic chord and taper, its place from the printed leading edge of that chord; the quarter-chord line is straight
Y_ROOT, Y_BREAK, Y_RIB, TIP = 23.62 * IN, 100.5 * IN, 208.0 * IN, 0.167
MAC, MAC_LE, TAPER, DIHEDRAL = V(58.8 * IN, "obs", "mac"), V(25.9 * IN, "obs", "mac_le"), V(6.85 / 9.85, "obs", "taper"), V(1.7, "obs", "dihedral")
C_ROOT, C_TIP, _ = wing_from_print(MAC, TAPER, Y_BREAK, Y_RIB, 0.95 * TIP)
X_QUARTER = FIREWALL + MAC_LE + 0.25 * MAC
UPPER = 0.0788                                                         # height of the upper side of a NACA 2412 over its chord line at a quarter of the chord, in chords
rise = lambda y, c=C_ROOT: 1.771 + (y - Y_ROOT) * 0.02968 + UPPER * (C_ROOT - c)      # the UPPER side rises 1.7 deg (printed "along top surface"), the chord line more where the chord shrinks; 1.771 m at the root rib: chosen between two views (FACTS.md section 7)
station = lambda y, c, z, twist: (y, X_QUARTER - 0.25 * c, c, z, twist)

# ---- body: the ends and the two corners of the crown, each the meeting point of two lines of our own (x, z, slope in half degrees)
FRONT = 0.380                                                          # the open front end of the hull: 5 mm behind the spinner's back plate
DECK, SHIELD = (1.300, 1.390, 3.0), (1.500, 1.445, 50.0)               # deck of the cowl, windshield
WINDOW, CONE = (3.900, 1.615, -23.5), (4.500, 1.510, 0.0)              # rear window, level top of the tail cone
BASE, STEP = meet(DECK, SHIELD), meet(WINDOW, CONE)                    # foot of the windshield, foot of the rear window
BELLY, END = (5.200, 0.860, 9.0), fs(205.81) + 0.540                   # straight belly of the tail cone; the skin runs on 0.54 m behind the last printed frame
on = lambda line, x: meet(line, (x, 0.0, 90.0))[1]
CROWN = (*fair((FRONT, on((0.500, 1.235, 17.5), FRONT), 17.5), (0.700, 1.287, 13.5), (1.100, 1.363, 8.0), (*BASE, 3.0))[:-1],
         *fair((*BASE, 50.0), (1.700, 1.639, 39.5), (2.000, 1.821, 21.5), (2.300, 1.892, 5.5), (2.600, 1.894, -3.5), (3.100, 1.834, -9.5), (3.600, 1.717, -17.5), (*STEP, -23.5))[:-1],
         *fair((*STEP, 0.0), (5.800, 1.510, -1.0), (END, 1.475, -2.0)))
SIDE_WINDOW = sides((3.020, 1.450, 90.0), (3.200, 1.610, 0.0), (3.670, 1.500, 130.5), (3.720, 1.385, 64.0), (3.550, 1.330, 10.0), (3.200, 1.290, 2.0))      # rear side window
GLASS_BACK = SIDE_WINDOW[1][0] + 0.055                                 # where the front edge of the rear window crosses the crown: 55 mm behind the upper rear corner of the rear side window
crown_at = lambda x: next(a + (b - a) * (x - x0) / (x1 - x0) for (x0, a), (x1, b) in zip(CROWN[:-1], CROWN[1:]) if x0 <= x <= x1)
COWL_SPLIT = 1.030                                                     # height of the joint between upper and lower cowl

# ---- tail: straight edges of the fin, one straight hinge line of the tailplane
FIN_LE, FIN_TE = (6.790, 2.200, 49.5), (7.795, 2.100, 74.0)
STAB_TIP = 0.112                                                       # moulded tip; the last rib follows from the printed tail span
STAB_RIB = round(0.5 * 3.454 - STAB_TIP, 3)
STAB_LE, STAB_TE = (0.800, 6.455, 10.5), (0.800, 7.480, -8.0)           # edges of the tailplane: (y, x, sweep in half degrees)
HINGE = STAB_LE[1] + 0.57 * (STAB_TE[1] - STAB_LE[1])                  # one straight hinge line, at 57 % of the chord 0.8 m off the centre
stab_x = lambda y: (on(STAB_LE, y), on(STAB_TE, y))                    # leading and trailing edge at the butt line y
stab_row = lambda y: (y, stab_x(y)[0], stab_x(y)[1] - stab_x(y)[0], 1.345, -3.5)
stab_share = lambda y: (HINGE - stab_x(y)[0]) / (stab_x(y)[1] - stab_x(y)[0])
fin_row = lambda z: (z, meet(FIN_LE, (0, z, 0))[0], meet(FIN_TE, (0, z, 0))[0] - meet(FIN_LE, (0, z, 0))[0], 0.0, 0.0)

P = TypeParams(
    icao="C172", cls="single_hw", facts="facts.json", name="Cessna 172S",
    dims=dict(length=V(8.19, "inf", "len_static"), span=V(11.00, "obs", "span"), height=V(2.357, "inf", "height_parked"), track=V(2.553, "obs", "track"), wheelbase=V(1.651, "obs", "wheelbase"),
              wing_area=V(16.165, "obs", "wing_area"), prop_clearance=V(0.286, "obs", "prop_clearance"), tail_span=V(3.454, "obs", "tail_span")),
    attitude=dict(pitch=V(5.5, "inf", "pitch"), x0=P_(2.791, "main_x"), z0=P_(0.0, "axes"), sink=V(0.050, "inf", "sink")),
    body=dict(
        # a few design nodes (x, value, slope in half degrees) a line, cubics between them; the crown has its two creases at the windshield's base and behind the rear window
        crown=L(CROWN),
        keel=L(fair((FRONT, 0.915, -53.0), (0.550, 0.687, -52.5), (0.700, 0.537, -31.5), (1.000, 0.444, -6.0), (1.600, 0.425, -1.0), (2.000, 0.427, 1.5), (2.500, 0.472, 6.0), (3.100, 0.537, 8.0),
                    (3.800, on(BELLY, 3.800), 9.0), (END, on(BELLY, END), 9.0))),
        half=L(fair((FRONT, 0.398, 10.0), (0.700, 0.449, 8.5), (1.200, 0.509, 5.5), (2.000, 0.557, 1.5), (2.500, 0.558, -1.0), (3.100, 0.535, -3.5), (3.800, 0.479, -5.5), (4.500, 0.403, -7.0),
                    (6.000, 0.215, -7.5), (END, 0.074, -7.5))),
        zmw=L(fair((FRONT, 1.050, -8.5), (0.900, 0.985, -2.0), (1.350, 1.003, 6.5), (1.800, 1.151, 25.5), (2.100, 1.258, 6.5), (2.800, 1.269, 1.0), (3.400, 1.250, -5.0), (3.900, 1.212, -1.5),
                   (4.900, 1.194, 0.0), (5.900, 1.233, 3.0), (END, 1.308, 4.5))),
        box=L([(FRONT, 1.0, 0.175, 0.300, 1.0), (0.70, 1.0, 0.180, 0.290, 1.0), (1.00, 1.0, 0.185, 0.280, 1.0), (1.160, 1.0, 0.190, 0.265, 1.0), (1.350, 0.0, 0.195, 0.260, 1.0), (1.515, 0.0, 0.195, 0.250, 1.0), (1.695, 0.165, 0.175, 0.250, 1.0),
               (1.795, 0.45, 0.280, 0.250, 1.0), (1.885, 0.675, 0.235, 0.250, 1.0), (1.975, 0.815, 0.225, 0.250, 1.0), (2.100, 1.0, 0.130, 0.250, 1.0), (2.250, 1.0, 0.085, 0.250, 1.0), (2.455, 1.0, 0.050, 0.240, 1.0), (3.220, 1.0, 0.060, 0.215, 1.0), (3.540, 1.0, 0.110, 0.190, 1.0),
               (3.725, 1.0, 0.260, 0.170, 1.0), (3.980, 1.0, 0.300, 0.140, 1.0), (STEP[0], 1.0, 0.290, 0.120, 1.0), (4.920, 1.0, 0.250, 0.080, 1.0), (5.885, 1.0, 0.190, 0.055, 1.0), (END, 1.0, 0.070, 0.030, 1.0)], "section"),
        # two exponents beside the windshield: the shoulder of the hull falls away under the glass, and every water line of the pane still bulges (FACTS.md section 7)
        n_top=L([(FRONT, 5.9), (1.365, 5.9), (BASE[0], 4.8), (1.515, 3.40), (1.565, 2.85), (1.620, 2.65), (1.670, 2.75), (1.720, 2.90), (1.770, 2.95), (1.820, 3.10), (1.870, 3.45), (1.950, 3.90), (END, 3.90)], "section"),
        p_top=L([(FRONT, 5.9), (1.365, 5.9), (BASE[0], 4.7), (1.515, 2.80), (1.565, 2.65), (1.620, 2.65), (1.670, 2.80), (1.720, 2.85), (1.770, 2.90), (1.820, 3.10), (1.870, 3.45), (1.950, 3.90), (END, 3.90)], "section"), n_bot=V(4.6, "inf", "section"),
        creases={"n_top": L((BASE[0], 1.950)), "p_top": L((BASE[0], 1.950)), "crown": L((BASE[0], STEP[0]))}, ends=("open", "open")),
    glazing=dict(
        # lower edge of the windshield: on the deck in plan (y, x) = a level line with a fifth-power turn at the sides (the edge falls from the middle outward), then a straight run; from there down to the door post in side view (x, z)
        ws_front=D([*((y, 1.476 + 3.0 * y ** 5) for y in (0.0, 0.07, 0.14, 0.21, 0.27, 0.32, 0.36)), *((0.36 + d, 1.494 + 0.5 * d) for d in (0.05, 0.12, 0.25))]),
        ws_sill=D(fair((1.450, 1.375, 40.0), (1.505, 1.398, 0.0), (1.600, 1.353, -28.0), (1.700, 1.319, -14.0), (1.950, 1.287, -2.0), step=0.025)),
        ws_post=D(bends((2.045, 1.500, 80.0), start=("z", 1.27), end=("z", 1.725))), ws_top=P_(2.090), ws_corner=D((1.910, 0.470, 1.665)), ws_r=D((0.004, 0.07, 0.03)),
        door=D(sides((2.150, 1.450, 78.0), (2.500, 1.630, 0.0), (2.935, 1.450, 90.0), (2.500, 1.265, 0.0))), door_r=D((0.050, 0.060, 0.050, 0.040)),
        rear=D(SIDE_WINDOW), rear_r=D((0.055, 0.290, 0.045, 0.050, 0.300, 0.055)),
        back_front=D(bends((GLASS_BACK, crown_at(GLASS_BACK), 130.0), start=("z", 1.70), end=("z", 1.41))), back_sill=D(bends((3.900, 1.425, 14.5), start=3.80, end=4.12)), back_aft=D([(y, 4.105 - 1.4 * y ** 3) for y in (0.0, 0.10, 0.18, 0.25, 0.31, 0.37, 0.43)]), back_r=D((0.05, 0.05)), back_post=P_(0.032),
        frame=P_(0.011)),
    doors=dict(opening=DOOR, baggage_opening=BAG, outline=D(door(DOOR, 0.006, LINTEL, rear=POST)), r=D((0.05, 0.08, 0.075, 0.115)), handle=Q((2.760, 1.195)), hinges=Q([(2.085, 1.185, 0.26), (2.040, 0.850, 0.24)]), hinge_size=Q((0.044, 0.014)),
               baggage=D(door(BAG, 0.013, BAG_TOP, front=BAG_FRAME)), baggage_r=P_(0.045), baggage_latch=Q((3.920, 0.945)), static=Q((1.550, 0.965)), # the oil door on the starboard shoulder at the rear of the cowl (side view, round on top), a small hatch on the port side (plan view)
               oil=D(((1.260, 1.235), (1.260, 1.345), (1.350, 1.345), (1.350, 1.235))), oil_r=D((0.010, 0.040, 0.040, 0.010)), hatch=D(((1.120, -0.335), (1.190, -0.335), (1.190, -0.450), (1.120, -0.440)))),
    wing=dict(
        mac=MAC, mac_le=MAC_LE, taper=TAPER, dihedral=DIHEDRAL,
        # inboard of the root rib the planform dives into the cabin, whose roof is the wing's own upper side
        stations=Tab([station(0.0, C_ROOT, 1.665, 1.5), station(0.495, C_ROOT, 1.665, 1.5), station(0.545, C_ROOT, 1.770, 1.5), station(Y_ROOT, C_ROOT, rise(Y_ROOT), 1.5),
                      station(Y_BREAK, C_ROOT, rise(Y_BREAK), 1.5), station(Y_RIB, C_TIP, rise(Y_RIB, C_TIP), -1.5)], "inf", "wing_plan"), smooth=P_(0.03),
        section=V(2412, "obs", "airfoil"),
        y_flap=Q((0.595, 2.545)), flap_lo=P_(0.715), flap_lip=P_(0.790), flap_hinge=Q((0.770, -0.075)), flap_tracks=Q((0.950, 2.150)), travel=Q((0.045, -0.012)), flap_max=V(30.0, "obs", "flap_range"), flap_settings=Tab((0, 10, 20, 30), "obs", "flap_stops"),
        gap=Q((0.0005, 0.0030, 0.0035)), y_aileron=Q((2.545, 5.272)), xh_aileron=Q((0.835, 0.760)), aileron_range=Tab((-20.0, 15.0), "obs", "aileron_range"), bead_flap=Q((0.0747, 0.0048, 0.026)), bead_aileron=Q((0.0770, 0.0045, 0.024)),
        tip=Q((TIP, 0.012, 0.25)), tip_lens=Q((0.0, 0.17, 0.12, 0.05)), root=Q([(0.0, 0.012, 0.040), (0.25, 0.012, 0.045), (0.7, 0.012, 0.040), (1.0, 0.012, 0.014)]), root_height=Q([(0.0, 0.010, 0.022), (0.25, 0.010, 0.026), (0.7, 0.010, 0.026), (1.0, 0.012, 0.014)]), root_tail=P_(0.03),
        lamp_bay=Q((2.615, 2.960, 0.085, 0.045)), lamps=Q((2.710, 2.855, 0.030)), strut=Q([(1.965, 0.530, 0.585), (2.150, 2.465, 1.755)]), strut_chord=Q((0.125, 0.120)), strut_t=P_(0.44),
        cuff_body=Q((0.036, 0.040)), cuff_wing=Q((0.045, 0.028)), ribs=Tab((0.9906, 1.4508, 1.8128, 2.1811, 2.5527, 2.9972, 3.4544, 3.9116, 4.3688, 4.8260), "obs", "ribs"), spars=Q((0.14, 0.635))),
    tail=dict(
        stab=D([stab_row(y) for y in (0.0, STAB_RIB)], "stab_plan"), t_stab=Tab((0.09, 0.06), "obs", "tail_section"), stab_tip=P_(STAB_TIP), y_elevator=Q((0.085, STAB_RIB)), elevator_inner=Q((0.230, 0.095)), xh_elevator=Q(tuple(stab_share(y) for y in (0.0, STAB_RIB)), "stab_plan"),
        horn_elevator=Q((1.520, 0.33)), elevator_range=Tab((-28.0, 23.0), "obs", "elevator_range"), elevator_tab=Q((0.355, 1.320, 0.870, 0.885)), tab_range=Tab((-22.0, 19.0), "obs", "tab_range"), bead=Q((0.0770, 0.0040, 0.022)), root=Q((0.022, 0.020)),
        fin=D([fin_row(1.445), fin_row(2.740)]), fin_tip=Q((0.112, 0.10)), z_rudder=Q((1.475, 2.740)), xh_rudder=Q((0.645, 0.655)), horn_rudder=Q((2.680, 0.42)), rudder_range=Tab((-17.733, 17.733), "obs", "rudder_range"),
        # the foot below the cone: front edge behind the last frame, lower edge rising aft, rear edge that starts on the trailing edge of the rudder; the dorsal fin: a 9 deg ramp and an arc of 0.6 m into the fin
        foot=D(sides((7.095, 1.300, 90.0), (7.350, 1.240, 17.0), (7.665, 1.450, 98.0), (7.350, 1.600, 0.0))), foot_r=D((0.020, 0.020, 0.0, 0.0)), dorsal=D(ramp((5.000, 1.610, 9.0), FIN_LE, 0.60, start=4.36)), dorsal_half=P_(0.022)),
    gear=dict(
        main=Q((2.813, 1.2765), "gear_place"), main_root=Q((2.855, 0.370, 0.610)), leg=Q([(0.0, 0.036, 0.022, 2.2), (1.0, 0.027, 0.020, 2.1)]), leg_chord=Q((0.140, 0.110)), leg_t=P_(0.46), leg_cuff=Q((0.045, 0.030, 0.10)), tyre_main=P_(0.436, "tyre_main"), width_main=V(0.160, "obs", "tyre_main_w"), axle_main=V(0.206, "inf", "axle_main"), rim_main=V(0.1524, "obs", "rim_main"),
        nose=P_(1.162, "gear_place"), nose_top=Q((1.255, 0.0, 0.570)), tyre_nose=P_(0.354, "tyre_nose"), width_nose=V(0.126, "obs", "tyre_nose_w"), axle_nose=V(0.166, "inf", "axle_nose"), rim_nose=V(0.127, "obs", "rim_nose"), pedal=P_(10.0, "steer"),
        # wheel fairings, side view in metres from the axle, parked axes: front, top, two chamfers behind, lower edge rising aft, level lower edge, ramp in front; half width over the share of the length
        main_side=D(sides((-0.280, 0.135, 40.0), (0.200, 0.215, -4.5), (0.520, 0.130, -64.0), (0.530, 0.020, 72.0), (0.350, -0.070, 9.5), (0.0, -0.090, 0.0), (-0.290, -0.035, -40.0))), main_r=D((0.350, 0.012, 0.0, 0.012, 0.200, 0.012, 0.050)),
        main_half=Q([(0.0, 0.0), (0.017, 0.045), (0.039, 0.070), (0.10, 0.102), (0.20, 0.124), (0.345, 0.132), (0.51, 0.130), (0.68, 0.118), (0.845, 0.098), (1.0, 0.075)]), main_cut=P_(0.116),
        nose_side=D(sides((-0.220, 0.100, 42.5), (0.150, 0.180, -3.0), (0.505, 0.090, -61.5), (0.515, 0.000, 72.0), (0.360, -0.080, 8.0), (0.0, -0.100, 0.0), (-0.220, -0.060, -40.0))), nose_r=D((0.355, 0.012, 0.0, 0.012, 0.200, 0.012, 0.050)),
        nose_half=Q([(0.0, 0.0), (0.019, 0.040), (0.043, 0.060), (0.10, 0.084), (0.20, 0.103), (0.36, 0.113), (0.51, 0.110), (0.67, 0.098), (0.85, 0.080), (1.0, 0.060)]), nose_cut=P_(0.066), tail_r=P_(0.013)),
    power=dict(kind="prop", blades=V(2, "obs", "prop_blades"), dia=V(1.930, "obs", "prop_dia"), pitch="fixed", rpm_run=P_(2400.0, "rpm_run"), rpm_idle=P_(800.0, "rpm_idle"),
               hub=Q((0.320, 0.0, 1.065)), spinner=Q((0.142, 0.375, 0.055)), chord=Q([(0.18, 0.092), (0.35, 0.122), (0.55, 0.138), (0.75, 0.136), (0.92, 0.112), (1.0, 0.098)]),
               twist=Q([(0.18, 52.0), (0.30, 39.6), (0.50, 26.4), (0.75, 18.4), (1.0, 13.9)], "prop_pitch"),
               inlet=D(sides((0.150, 1.060, 90.0), (0.260, 1.150, -4.0), (0.365, 1.070, 90.0), (0.330, 0.990, 30.0), (0.220, 0.965, 2.0))), inlet_r=D((0.020, 0.055, 0.060, 0.070, 0.020)), bowl=P_(0.235), bowl_edge=D(bends((0.525, 1.000, 99.0), start=("z", 1.525), end=("z", 0.255))), split_z=P_(COWL_SPLIT), cowl_end=P_(1.380),
               cowl_edge=D(bends((1.380, 1.200, 90.0), (1.380, COWL_SPLIT, 62.0), (1.295, 0.600, 90.0), start=("z", 1.525), end=("z", 0.255))), chin=Q((0.0, 0.695, 0.100, 0.055, 0.008)),
               cowl_exit=Q((1.095, 1.285, 0.050, 0.215, 7.0)), exhaust=Q((0.765, 0.245, 0.520, 0.030, 0.08))),
    interior=dict(floor=P_(0.545), shelf=Q((2.990, 0.750)), front=Q((2.395, 0.240)), rear=Q((3.080, 0.640, 0.90)), panel=Q((1.735, 0.990, 1.380)), shield=Q((1.490, 1.810)), roof=P_(0.02)),
    lamps=dict(beacon=Q((7.425, 2.830)), tail=Q((8.020, 2.820)), strobe=P_(0.31), courtesy=Q((2.865, 0.785))),
    details=dict(rivet_pitch=P_(0.0254, "rivets"), rivet_head=P_(0.0032, "rivets"), frames=Tab((2.431, 2.753, 2.973, 3.345, 3.599, 4.056, 4.463, 4.920, 5.834, 6.541), "inf", "frames"),
                 com=Q((2.870, 0.500, 0.38, 38.0)), elt=Q((4.350, 0.140, 0.255, 30.0)), vee=Q((7.445, 2.765, 0.53, 45.0)), transponder=P_(3.505), marker=P_(4.590), pitot=Q((2.090, 1.665)),
                 cap=Q((2.310, 0.875)), covers=Q([(2.635, 0.890), (2.635, 1.175), (2.430, 1.460)]), cover_size=Q((0.100, 0.085, 0.035)), air_inlet=Q((0.670, 0.725, 0.016, 0.018)), stall=Q((2.320, 2.350, 0.010, 0.014)),
                 tie=Q((2.225, 2.300)), tail_ring=P_(7.055), vent=Q((2.240, 2.260)), foot_step=Q((1.760, 0.685)), grab=Q((1.475, 1.290)), wicks=Q((3.810, 4.980, 0.965, 1.475))),
    livery=dict(exclude=["cheatline:Skyway"]),
    materials=dict(glass_far=((0.088, 0.089, 0.090), 0.0, 0.08)),       # opaque panes of L2 and L3: as light as L1's clear ones at the switch (FACTS.md section 9)
)
