"""Numbers of the Cessna 152 (1978-85; the drawn model of the designators C152 and C150).  Metres, degrees; LEVEL axes: x = 0 at the spinner tip, + aft (fuselage station 0, the front face of the
firewall, lies at x = 1.209), y + starboard, z = height above the main-tyre contact with the airframe level and the gear unloaded.  Evidence: facts.json / FACTS.md.

How the tables tagged inf came about (facts.json `lines`, `drawn`, `wing_plan`, `place`):
  lines   the body's control lines are fair curves through a few design nodes (station, height or half breadth, slope in half degrees; lib/params.py: fair), chosen so that they lie on the views of the
          type; those views are small scans, the 150M's side view is moreover squeezed by 6 % in height, which the printed propeller, door and height bring to light (FACTS.md section 8)
  drawn   every outline is a construction: straight sides (x, z, slope), corner radii, arcs, the printed door opening on the printed door post
  place   fittings: printed equipment arms where there are any, otherwise estimated from the views and rounded to 5 mm
The aircraft stands 3.75 deg nose-up (attitude), the gear is built where it stands: gear.* points marked 'parked' are in parked axes, all others level."""
import math

from lib.params import Tab, TypeParams, V, bends, fair, meet, ramp, sides, type_module

IN = 0.0254
FIREWALL = 1.209                                                       # x of fuselage station 0
fs = lambda inches: round(FIREWALL + inches * IN, 4)                   # x of a fuselage station printed in inches
L = lambda rows, fact="lines": Tab(rows, "inf", fact)                  # fitted line
D = lambda rows, fact="drawn": Tab(rows, "inf", fact)                  # constructed outline
P_ = lambda v, fact="place": V(v, "inf", fact)                         # place or size of a fitting
Q = lambda rows, fact="place": Tab(rows, "inf", fact)
door = type_module("c172", "params").door                              # corners of a door panel from the four sizes of its opening

DOOR = Tab([v * IN for v in (31.0, 33.25, 31.5, 31.0)], "obs", "door_opening")                      # width at the top, at the bottom; height in front, behind
POST, LINTEL = fs(56.0), 1.612

# ---- wing: constant chord out to the strut, then a straight taper; its root chord follows from the printed area, the quarter-chord line is straight
# breaks of our own: the strut at 2.15 m, the tip rib 0.15 m inside half the printed span with standard tips (32 ft 8 1/2 in); the moulded tip and the strobe on it (47.5 mm) fill the rest of the printed 33 ft 4 in
SPAN, Y_ROOT, Y_BREAK, TAPER = 10.160, 0.480, 2.150, 0.70
Y_RIB = 0.5 * (32 * 12 + 8.5) * IN - 0.150
TIP = 0.5 * SPAN - 0.0475 - Y_RIB
AREA = V(14.818, "obs", "wing_area")
C_ROOT = float(AREA) / (2 * (Y_BREAK + 0.5 * (1 + TAPER) * (Y_RIB - Y_BREAK) + 0.95 * TIP * TAPER))
C_TIP = TAPER * C_ROOT
Z_ROOT = 1.678                                                         # quarter-chord height at the root: our own figure [inf]
X_QUARTER = POST - 0.570                                               # on a 10 mm lattice ahead of the printed door post: there the nose of the root section just touches our own windshield line (about 3 mm over it; one step further aft it stays about 2 mm under) [inf]
X_ROOT = X_QUARTER - 0.25 * C_ROOT
rise = lambda y: Z_ROOT + (y - Y_ROOT) * 0.01746                       # 1 deg
station = lambda y, c, z, twist: (y, X_QUARTER - 0.25 * c, c, z, twist)

# ---- tail: straight edges, each a place and a slope or sweep in half degrees.  The tailplane's two edges are given at 0.70 m span, its hinge line lies square to the centre line at 61 % of the chord there
FIN_LE, FIN_TE, FIN_HINGE = (6.240, 2.150, 51.0), (6.885, 1.800, 68.5), (6.540, 1.800, 62.5)
STAB_LE, STAB_TE = (0.700, 5.720, 9.0), (0.700, 6.620, -8.0)           # (y, x, sweep)
HINGE = STAB_LE[1] + 0.61 * (STAB_TE[1] - STAB_LE[1])
at_z = lambda line, z: meet(line, (0, z, 0))[0]
fin_row = lambda z: (z, at_z(FIN_LE, z), at_z(FIN_TE, z) - at_z(FIN_LE, z), 0.0, 0.0)
fin_share = lambda z: (at_z(FIN_HINGE, z) - at_z(FIN_LE, z)) / (at_z(FIN_TE, z) - at_z(FIN_LE, z))
Z_RUD, Z_FIN = 1.350, 2.590
DIA, PITCH = 69 * IN, 58 * IN                                                      # geometric pitch of the propeller: the last two digits of its designation
stab_row = lambda y: (y, meet(STAB_LE, (y, 0, 90))[1], meet(STAB_TE, (y, 0, 90))[1] - meet(STAB_LE, (y, 0, 90))[1])
STAB = (stab_row(0.0), stab_row(1.400))                                # (y, leading edge, chord)
stab_share = lambda x, y: (x - (STAB[0][1] + (STAB[1][1] - STAB[0][1]) * y / STAB[1][0])) / (STAB[0][2] + (STAB[1][2] - STAB[0][2]) * y / STAB[1][0])

# ---- crown: the rear window's slope and the top of the tail cone are two straight lines of our own, each a place and a slope; the crease is where they meet
WINDOW_TOP, CONE_TOP = (3.350, 1.530, -29.0), (4.500, 1.385, -0.5)
CREASE = tuple(round(v, 4) for v in meet(WINDOW_TOP, CONE_TOP))        # (3.597, 1.393)

P = TypeParams(
    icao="C152", cls="single_hw", facts="facts.json", name="Cessna 152", aliases=("C150",),
    dims=dict(length=V(7.341, "obs", "length"), span=V(SPAN, "obs", "span"), height=V(2.400, "inf", "height_parked"), track=V(2.318, "obs", "track"), wheelbase=V(1.473, "obs", "wheelbase"),
              wing_area=AREA, prop_clearance=V(0.305, "obs", "prop_clearance"), tail_span=V(3.048, "obs", "tail_span")),
    attitude=dict(pitch=V(3.75, "inf", "pitch"), x0=P_(2.405, "main_x"), z0=P_(0.0, "axes"), sink=V(0.035, "inf", "sink")),
    body=dict(
        crown=L([*fair((0.345, 1.237, 12.0), (0.60, 1.277, 8.5), (1.285, 1.376, 8.0))[:-1], *fair((1.285, 1.376, 45.0), (1.50, 1.583, 41.0), (1.70, 1.734, 28.0), (1.85, 1.782, 11.0), (2.10, 1.805, 2.0), (2.25, 1.806, 0.0),
                 (2.65, 1.775, -8.5), (2.90, 1.712, -18.0), (3.19, 1.606, -22.0), WINDOW_TOP, (*CREASE, WINDOW_TOP[2]))[:-1], *fair((*CREASE, CONE_TOP[2]), CONE_TOP, (5.750, 1.376, -1.5), (6.285, 1.290, -14.0))]),
        keel=L(fair((0.345, 0.920, -64.0), (0.46, 0.752, -44.0), (0.60, 0.662, -21.0), (0.85, 0.595, -9.0), (1.20, 0.555, -2.5), (1.70, 0.548, 1.0), (2.20, 0.566, 4.0), (2.90, 0.637, 6.5), (5.94, 0.993, 6.5), (6.285, 1.033, 7.0))),
        half=L(fair((0.345, 0.310, 28.0), (0.45, 0.352, 18.0), (0.60, 0.389, 10.0), (1.20, 0.453, 4.5), (1.70, 0.510, 5.0), (2.20, 0.530, 0.0), (2.55, 0.515, -4.5), (3.20, 0.415, -9.0), (3.70, 0.355, -6.5), (6.285, 0.066, -6.0))),
        zmw=L([(0.345, 1.060), (0.60, 1.020), (1.20, 1.000), (1.45, 1.055), (1.70, 1.170), (2.00, 1.240), (2.65, 1.240), (3.10, 1.180), (CREASE[0], 1.110), (4.50, 1.110), (5.45, 1.140), (6.285, 1.165)]),
        box=L([(0.345, 1.00, 0.200, 0.200, 1.0), (0.600, 1.00, 0.230, 0.220, 1.0), (0.850, 1.00, 0.270, 0.230, 1.0), (1.000, 1.00, 0.290, 0.235, 1.0), (1.170, 0.00, 0.310, 0.240, 1.0),
               (1.308, 0.01, 0.323, 0.232, 1.0), (1.377, 0.00, 0.374, 0.232, 1.0), (1.452, 0.01, 0.380, 0.232, 1.0), (1.526, 0.14, 0.307, 0.232, 1.0), (1.595, 0.39, 0.222, 0.232, 1.0),
               (1.659, 0.62, 0.182, 0.232, 1.0), (1.722, 0.84, 0.222, 0.232, 1.0), (1.785, 0.95, 0.217, 0.232, 1.0), (1.860, 0.86, 0.183, 0.232, 1.0), (2.000, 1.00, 0.085, 0.230, 1.0),
               (2.200, 1.00, 0.050, 0.220, 1.0), (2.650, 1.00, 0.070, 0.200, 1.0), (2.880, 1.00, 0.130, 0.190, 1.0), (3.080, 1.00, 0.220, 0.180, 1.0), (3.350, 1.00, 0.260, 0.160, 1.0),
               (CREASE[0], 1.00, 0.240, 0.150, 1.0), (4.300, 1.00, 0.210, 0.110, 1.0), (5.300, 1.00, 0.150, 0.070, 1.0), (6.285, 1.00, 0.060, 0.030, 1.0)], "section"),
        n_top=L([(0.345, 3.00), (1.185, 3.00), (1.285, 2.76), (1.311, 2.34), (1.343, 2.11), (1.383, 1.97), (1.429, 1.96), (1.480, 2.02), (1.538, 2.10), (1.601, 2.42), (1.665, 3.86), (1.728, 4.62), (1.791, 4.72), (1.860, 4.75), (6.285, 4.75)], "section"),
        n_bot=V(4.0, "inf", "section"), creases={"n_top": L((1.285, 1.860)), "crown": L((1.285, CREASE[0]))}, ends=("open", "open")),
    glazing=dict(
        # the lower edge of the windshield is one line in side view: level where it crosses the deck, falling steadily to the rear corner
        ws_sill=D(((1.000, 1.3965), *fair((1.300, 1.3965, -3.0), (1.400, 1.3625, -24.5), (1.590, 1.279, -20.0), (1.950, 1.148, -20.0), step=0.02))), ws_post=D(bends((1.710, 1.420, 65.0), start=("z", 1.15), end=("z", 1.70))), ws_top=P_(1.790), ws_corner=D((1.620, 0.400, 1.578)), ws_r=D((0.040, 0.030, 0.030)),
        door=D(sides((1.945, 1.400, 80.0), (2.300, 1.570, 0.0), (2.592, 1.400, 90.0), (2.300, 1.222, 0.0))), door_r=D((0.040, 0.035, 0.035, 0.040)),
        # the rear window wraps round the cabin: its front edge leans down and aft, the lower edge rises aft, the rear edge is an arc in plan; at the sides it stops short of the wing root
        back_front=D(bends((2.910, 1.440, 125.0), start=("z", 1.80), end=("z", 1.18))), back_sill=D(bends((3.210, 1.318, 7.0), start=2.95, end=3.75)), back_aft=D([(y, 3.585 - 0.8 * y ** 2) for y in (0.0, 0.10, 0.18, 0.25, 0.31, 0.37, 0.43)]),
        back_corner=D((0.330, 1.574)), back_r=D((0.030, 0.060, 0.040)), back_post=P_(0.026),
        roof=D((2.240, 0.255, 0.280, 0.100, 0.085)), frame=P_(0.011)),
    doors=dict(opening=DOOR, outline=D(door(DOOR, 0.012, LINTEL, rear=POST)), r=D((0.05, 0.06, 0.060, 0.120)), handle=Q((2.500, 1.160)), hinges=Q([(1.812, 1.130, 0.20), (1.790, 0.900, 0.20)]), hinge_size=Q((0.040, 0.013)),
               static=Q((1.420, 0.800)), oil=D(((0.980, 1.235), (0.980, 1.300), (1.110, 1.312), (1.110, 1.235))), oil_r=D((0.012, 0.012, 0.012, 0.012))),
    wing=dict(
        area=AREA,
        # inboard of the root the planform dives into the cabin, whose roof is the wing's own upper side; it is shorter there, so that nothing of it comes out over the rear window
        stations=Tab([(0.0, X_ROOT + 0.10, 1.14, Z_ROOT - 0.045, 1.0), (0.385, X_ROOT + 0.10, 1.14, Z_ROOT - 0.045, 1.0), (0.440, X_ROOT, 1.42, Z_ROOT - 0.001, 1.0), station(Y_ROOT, C_ROOT, rise(Y_ROOT), 1.0),
                      station(Y_BREAK, C_ROOT, rise(Y_BREAK), 1.0), station(Y_RIB, C_TIP, rise(Y_RIB), 0.0)], "inf", "wing_plan"), smooth=P_(0.02),
        section=V(2412, "obs", "airfoil"), section_tip=V(12, "obs", "airfoil_tip"),
        y_flap=Q((0.495, Y_BREAK)), flap_lo=P_(0.715), flap_lip=P_(0.790), flap_hinge=Q((0.770, -0.075)), flap_tracks=Q((0.800, 1.800)), travel=Q((0.045, -0.012)), flap_max=V(30.0, "obs", "flap_range"), flap_settings=Tab((0, 10, 20, 30), "obs", "flap_stops"),
        gap=Q((0.0005, 0.0030, 0.0035)), y_aileron=Q((Y_BREAK, Y_RIB - 0.016)), xh_aileron=Q((0.835, 0.770)), aileron_range=Tab((-20.0, 15.0), "obs", "aileron_range"), bead_flap=Q((0.0747, 0.0048, 0.026)), bead_aileron=Q((0.0770, 0.0045, 0.024)),
        tip=Q((TIP, 0.030, 0.30)), tip_fair=P_(0.45), root=Q([(0.0, 0.012, 0.036), (0.25, 0.012, 0.040), (0.6, 0.012, 0.024), (0.71, 0.008, 0.009), (0.9, 0.006, 0.007), (1.0, 0.004, 0.004)]), root_height=Q([(0.0, 0.010, 0.020), (0.25, 0.010, 0.024), (0.6, 0.010, 0.014), (0.71, 0.008, 0.009), (0.9, 0.006, 0.007), (1.0, 0.004, 0.004)]), root_tail=P_(0.0),
        strut=Q([(1.790, 0.470, 0.720), (1.965, 2.050, 1.625)]), strut_chord=Q((0.120, 0.112)), strut_t=P_(0.44), cuff_body=Q((0.055, 0.045)), cuff_wing=Q((0.045, 0.028)),
        ribs=Q((0.900, 1.310, 1.720, Y_BREAK + 0.010, 2.580, 3.030, 3.480, 3.930, 4.380)), spars=Q((0.14, 0.635))),
    tail=dict(
        stab=D([(y, x, c, 1.283, -3.0) for y, x, c in STAB]), t_stab=Tab((0.09, 0.06), "inf", "tail_section"), stab_tip=P_(0.124), stab_ribs=Q((0.40, 0.70, 1.00, 1.30)), y_elevator=Q((0.090, 1.400)), elevator_inner=Q((0.250, 0.095)),
        xh_elevator=D((stab_share(HINGE, 0.090), stab_share(HINGE, 1.400))), horn_elevator=Q((1.310, 0.40)), elevator_range=Tab((-25.0, 18.0), "obs", "elevator_range"), elevator_tab=Q((0.330, 1.220, 0.880, 0.845)), tab_range=Tab((-10.0, 20.0), "obs", "tab_range"),
        elevator_ribs=Q((0.40, 0.70, 1.00, 1.27)), root=Q((0.020, 0.018)),
        fin=D([fin_row(1.300), fin_row(Z_FIN)]), fin_ribs=Q((1.62, 1.94, 2.26)), fin_tip=Q((0.090, 0.10, 0.012, 0.30)), z_rudder=Q((Z_RUD, Z_FIN)), xh_rudder=D((fin_share(Z_RUD), fin_share(Z_FIN))), horn_rudder=Q((2.390, 0.27, 0.06)), rudder_range=Tab((-23.0, 23.0), "obs", "rudder_range"),
        # the foot below the cone: front edge behind the last frame, lower edge rising aft, rear edge that starts on the trailing edge of the rudder; the dorsal strip: a straight ramp that meets the fin at a kink
        foot=D(sides((6.292, 1.200, 90.0), (6.540, 1.085, 12.5), (6.770, 1.300, 92.0), (6.540, 1.520, 0.0))), foot_r=D((0.020, 0.060, 0.0, 0.0)), foot_lap=P_(0.0025), dorsal=D(ramp((4.500, 1.442, 5.5), FIN_LE, 0.06, start=3.70)), dorsal_half=P_(0.016), dorsal_foot=P_(0.030)),
    gear=dict(
        main=Q((2.418, 1.159), "gear_place"), main_root=Q((2.545, 0.300, 0.648)), leg=Q([(0.0, 0.031, 0.031, 2.0), (0.35, 0.029, 0.029, 2.0), (1.0, 0.0205, 0.0205, 2.0)]), leg_bow=P_(0.020), leg_cuff=Q([(0.0, 0.115, 0.040), (0.14, 0.115, 0.042), (0.23, 0.092, 0.050), (0.31, 0.062, 0.046), (0.38, 0.042, 0.038), (0.44, 0.033, 0.0325), (0.475, 0.0265, 0.0265)]), leg_cuff_top=Q((0.160, 0.668)), flange=Q((0.020, 0.014)), leg_step=Q((0.62, 0.095, 0.060)),
        tyre_main=P_(0.436, "tyre_main"), width_main=V(0.160, "obs", "tyre_main_w"), axle_main=V(0.206, "inf", "axle_main"), rim_main=V(0.1524, "obs", "rim_main"),
        nose=P_(0.945, "gear_place"), nose_top=Q((1.105, 0.0, 0.830)), nose_trail=P_(-0.012), strut_shown=P_(0.065), tyre_nose=P_(0.354, "tyre_nose"), width_nose=V(0.126, "obs", "tyre_nose_w"), axle_nose=V(0.166, "inf", "axle_nose"), rim_nose=V(0.127, "obs", "rim_nose"),
        pedal=P_(8.5, "steer"), max_steer=V(30.0, "obs", "steer_max")),
    power=dict(kind="prop", blades=V(2, "obs", "prop_blades"), dia=V(DIA, "obs", "prop_dia"), pitch="fixed", rpm_run=P_(2350.0, "rpm_run"), rpm_idle=P_(800.0, "rpm_idle"),
               hub=Q((0.282, 0.0, 1.080)), spinner=Q((0.148, 0.342, 0.060)), chord=Q([(0.19, 0.086), (0.35, 0.114), (0.55, 0.128), (0.75, 0.124), (0.92, 0.102), (1.0, 0.090)]),
               twist=Q([(s, math.degrees(math.atan(PITCH / (2 * math.pi * s * 0.5 * DIA)))) for s in (0.19, 0.30, 0.50, 0.75, 1.0)], "prop_pitch"),
               inlet=D(sides((0.152, 1.080, 90.0), (0.240, 1.155, -3.0), (0.306, 1.080, 97.0), (0.240, 1.008, 3.0))), inlet_r=D((0.015, 0.045, 0.045, 0.020)), bowl=P_(0.320), bowl_edge=D(bends((0.588, 1.000, 96.0), start=("z", 1.34), end=("z", 0.50))), split_z=D(((0.600, 0.915), (1.205, 0.805))), cowl_end=P_(1.205),
               screen=Q((0.0, 0.752, 0.080, 0.036, 0.012)), nose_lamps=Q((0.078, 0.862, 0.050)), cowl_exit=Q((0.815, 0.985, -0.165, 0.165, 13.0)), exhaust=Q((0.722, 0.110, 0.660, 0.025, 0.13))),
    interior=dict(floor=P_(0.665), shelf=Q((2.720, 0.850)), front=Q((2.290, 0.225)), panel=Q((1.640, 0.960, 1.310)), shield=Q((1.405, 1.700)), roof=P_(0.02), end=P_(CREASE[0])),
    lamps=dict(beacon=Q((6.700, 2.668)), tail=Q((7.205, 2.600)), nav=P_(0.24), strobe=P_(0.35)),
    details=dict(rivet_pitch=P_(0.0254, "rivets"), rivet_head=P_(0.0032, "rivets"), stringers=Q((0.13, 0.215, 0.29, 0.37, 0.44)), stringers_from=P_(3.660), belly_row=P_(0.200),
                 frames=Tab((2.650, 3.150, 3.613, 4.100, 4.586, 5.060, 5.530, 5.930), "inf", "frames"),
                 com=Q((2.629, 0.400, 0.42, 45.0)), vee=Q((6.675, 2.595, 0.50, 45.0)), transponder=P_(2.920), elt=Q((3.782, -0.060, 0.34, 22.0)), pitot=Q((1.830, 1.500)), cap=Q((2.050, 0.860)), air_inlet=Q((0.585, 0.640, 0.016, 0.018)), stall=Q((1.950, 1.980, 0.010, 0.014)),
                 tie=Q((2.080, 1.960)), tail_ring=P_(6.240), vent=Q((2.100, 1.900)), foot_step=Q((1.420, 0.640)), grab=Q((1.460, 1.200)), wicks=Q((3.500, 4.550, 0.800, 1.260)), wick_length=P_(0.17)),
    livery=dict(exclude=[]),
    materials=dict(glass_far=((0.110, 0.110, 0.110), 0.0, 0.08)),       # opaque panes of L2 and L3: as light as L1's clear ones at the switch (FACTS.md section 10)
)
