"""Numbers of the Cessna 182T (2001 on; the drawn model of the designator C182).  Metres, degrees; LEVEL axes: x = 0 at the spinner tip, + aft (fuselage station 0, the lower front face of the firewall,
lies at x = 1.684), y + starboard, z = height above the main-tyre contact with the airframe level and the gear unloaded.  Evidence: facts.json / FACTS.md.

How the tables tagged inf came about (facts.json `lines`, `drawn`, `wing_plan`, `place`):
  lines   the body's control lines are fair curves through a few design nodes (station on a 5 mm step but for the front end at 0.487, height or half breadth on a 5 mm step, slope in half degrees; lib/params.py: fair); the nodes
          were chosen so that the curves lie on the views of the type
  drawn   every outline is a construction: straight sides (x, z, slope), corner radii, arcs, fair curves, printed door sizes on the printed door post
  place   fittings: from printed arms, frames, ribs and lengths by simple rules of our own, written out here; where there is no rule, chosen by eye on photographs and on the views, round values
The wing is the 172's wing (same printed area, mean chord and section); only its place and height are the 182's own.
The aircraft stands 5.7 deg nose-up (attitude), the gear is built where it stands: gear.* points marked 'parked' are in parked axes, all others level."""
from lib.params import Tab, TypeParams, V, bends, fair, meet, ramp, sides, type_module, wing_from_print

IN = 0.0254
FIREWALL = 1.684                                                       # x of fuselage station 0
fs = lambda inches: round(FIREWALL + inches * IN, 4)                   # x of a fuselage station printed in inches
L = lambda rows, fact="lines": Tab(rows, "inf", fact)                  # fitted line
D = lambda rows, fact="drawn": Tab(rows, "inf", fact)                  # constructed outline
P_ = lambda v, fact="place": V(v, "inf", fact)                         # place or size of a fitting
Q = lambda rows, fact="place": Tab(rows, "inf", fact)
door, hub_height = (getattr(type_module("c172", "params"), k) for k in ("door", "hub_height"))      # corners of a door panel from the four sizes of its opening; height of the propeller's axis from the printed ground clearance
share = lambda a, b, k: a + k * (b - a)                                # the place at the share k of the way from a to b

# ---- doors: the printed openings; the cabin door hangs on the printed station of the door post behind it, the panels lap over the openings
DOOR, BAG = Tab([v * IN for v in (32.0, 36.5, 41.0, 38.5)], "obs", "door_opening"), Tab([v * IN for v in (15.75, 15.75, 22.0, 20.5)], "obs", "baggage_opening")
POST, LINTEL, SILL = fs(65.30), 1.700, 1.340                           # SILL: upper edge of the baggage door, our own height
BAGGAGE = door(BAG, 0.020, SILL, front=POST + 0.680)                   # its front edge 0.68 m behind the printed door post
PANE = (1.655, 1.655 - 0.320)                                          # upper and lower side of the door's window, our own: 0.32 m high
REAR = POST + 0.050                                                    # front edge of the rear side window: 50 mm behind the printed door post; the pane is 0.80 m long

# ---- wing: the 172's, chords from the printed mean aerodynamic chord and the family's taper, place from the printed leading edge of that chord
Y_ROOT, Y_BREAK, Y_RIB, TIP = 23.62 * IN, 100.5 * IN, 208.0 * IN, 0.156
MAC, MAC_LE, TAPER, DIHEDRAL = V(58.8 * IN, "obs", "mac"), V(25.98 * IN, "obs", "mac_le"), V(6.85 / 9.85, "obs", "taper"), V(1.7, "obs", "dihedral")
C_ROOT, C_TIP, _ = wing_from_print(MAC, TAPER, Y_BREAK, Y_RIB, 0.95 * TIP)
X_QUARTER = FIREWALL + MAC_LE + 0.25 * MAC
Z_ROOT = 1.781                                                         # quarter-chord height at the root rib: the wing's upper side is then 1.91 m high there
chord = lambda y: C_ROOT + (C_TIP - C_ROOT) * max(0.0, (y - Y_BREAK) / (Y_RIB - Y_BREAK))
# the printed dihedral runs along the wing's upper side: the quarter-chord line lies under a straight line that rises 1.7 deg by the section's own height there, 7.66 % of the chord (NACA 2412 at 0.25)
rise = lambda y: Z_ROOT + (y - Y_ROOT) * 0.02968 + 0.0766 * (C_ROOT - chord(y))
station = lambda y, c, z, twist: (y, X_QUARTER - 0.25 * c, c, z, twist)

# ---- tail: straight edges of fin and rudder, one straight hinge line of the tailplane
FIN_LE, FIN_TE, FIN_HINGE, HINGE = (7.415, 2.300, 51.0), (8.420, 2.270, 68.5), (8.000, 2.250, 60.0), 7.565
at_z = lambda line, z: meet(line, (0, z, 0))[0]
fin_row = lambda z: (z, at_z(FIN_LE, z), at_z(FIN_TE, z) - at_z(FIN_LE, z), 0.0, 0.0)
fin_share = lambda line_x, z: (line_x - at_z(FIN_LE, z)) / (at_z(FIN_TE, z) - at_z(FIN_LE, z))
Z_RUD, Z_FIN = 1.588, 2.950
Z_BLADE = share(Z_RUD, Z_FIN, 0.72)                                    # the navigation antenna on the fin: height, and 0.40 of the fin's chord there for its middle
X_BLADE = share(at_z(FIN_LE, Z_BLADE), at_z(FIN_TE, Z_BLADE), 0.40)
STAB = ((0.0, 6.800, 1.335), (1.655, 7.015, 0.820))                    # (y, leading edge, chord), the second at the last rib
ELEVATOR = (0.150, STAB[1][0])                                         # inner and outer end
stab_row = lambda y: tuple(a + (b - a) * y / STAB[1][0] for a, b in zip(*STAB))              # (y, leading edge, chord) anywhere between the two
stab_share = lambda x, y: (x - stab_row(y)[1]) / stab_row(y)[2]

# ---- nose
FRONT, RS = 0.487, 0.180                                               # the open front end of the hull, radius of the spinner
JOINT, JOINT_BOWL = FIREWALL - 0.050, FRONT + 0.250                    # rear edge of the cowl: 50 mm ahead of the firewall; joint of the nose bowl: 0.25 m behind the front end
MAIN_X, PITCH, SINK, DIA, CLEAR, HUB_X = 3.180, 5.7, 0.080, 2.0066, 0.276, 0.430
HUB_Z = round(hub_height(DIA, CLEAR, PITCH, SINK, MAIN_X - HUB_X), 2)  # to 10 mm


def teardrop(x0, z0, top, low, tail_x, tail, n=9):
    """Side view of a wheel fairing in metres from the axle: a front that is two elliptical quarters from (x0, z0) up to top = (x, z) and down to low = (x, z), and two fair curves from there to the
    square-cut tail at tail_x, tail = ((z, slope), (z, slope)) above and below.  -> (crown, keel)"""
    from math import cos, pi, sin
    q = lambda p: [(x0 + (p[0] - x0) * (1 - cos(0.5 * pi * i / n)), z0 + (p[1] - z0) * sin(0.5 * pi * i / n)) for i in range(n)]
    return tuple((*q(p), *fair((*p, 0.0), (tail_x, *t), step=0.06)) for p, t in zip((top, low), tail))


MAIN_CROWN, MAIN_KEEL = teardrop(-0.360, 0.050, (-0.050, 0.227), (0.130, -0.126), 0.568, ((0.032, -24.0), (-0.038, 17.0)))
NOSE_CROWN, NOSE_KEEL = teardrop(-0.365, 0.055, (-0.085, 0.214), (0.060, -0.092), 0.464, ((0.022, -26.0), (-0.044, 12.0)))
HALF = ((0.0, 0.0), (0.02, 0.30), (0.05, 0.50), (0.11, 0.74), (0.20, 0.92), (0.33, 1.0), (0.46, 0.965), (0.60, 0.83), (0.75, 0.62), (0.90, 0.40), (1.0, 0.27))      # half width over the share of the length, share of the largest

P = TypeParams(
    icao="C182", cls="single_hw", facts="facts.json", name="Cessna 182T",
    dims=dict(length=V(8.98, "inf", "len_static"), span=V(10.973, "obs", "span"), height=V(2.544, "inf", "height_parked"), track=V(2.642, "inf", "track"), wheelbase=V(1.689, "obs", "wheelbase"),
              wing_area=V(16.165, "obs", "wing_area"), prop_clearance=V(CLEAR, "obs", "prop_clearance"), tail_span=V(3.556, "obs", "tail_span")),
    attitude=dict(pitch=V(PITCH, "inf", "pitch"), x0=P_(MAIN_X, "main_x"), z0=P_(0.0, "axes"), sink=V(SINK, "inf", "sink")),
    body=dict(
        crown=L([*fair((FRONT, 1.260, 13.0), (0.90, 1.350, 11.0), (1.705, 1.495, 8.5))[:-1], *fair((1.705, 1.495, 40.0), (1.95, 1.690, 34.5), (2.25, 1.850, 18.0), (2.55, 1.900, 4.5), (2.80, 1.910, 0.0), (3.20, 1.885, -6.5),
                 (3.60, 1.825, -10.0), (3.93, 1.770, -12.0), (4.10, 1.735, -15.5), (4.625, 1.590, -15.5))[:-1], *fair((4.625, 1.590, -1.0), (5.20, 1.580, 0.0), (7.50, 1.575, 0.0), (7.95, 1.565, -2.5), (8.085, 1.555, -11.0)), (8.125, 1.545)]),
        keel=L([*fair((FRONT, 0.955, -57.0), (0.60, 0.810, -46.0), (0.80, 0.640, -33.0), (1.10, 0.510, -16.0), (1.50, 0.445, -4.0), (2.00, 0.440, 1.0), (2.50, 0.455, 4.0), (2.95, 0.495, 6.0), (3.50, 0.555, 7.5),
                      (4.50, 0.715, 9.5), (7.50, 1.200, 9.5), (7.75, 1.255, 14.0), (7.90, 1.300, 23.0), (8.02, 1.380, 45.0), (8.09, 1.470, 57.0)), (8.125, 1.520)]),
        half=L([*fair((FRONT, 0.390, 15.0), (0.70, 0.440, 12.0), (1.00, 0.495, 7.0), (1.65, 0.555, 5.0), (2.20, 0.590, 1.5), (2.60, 0.595, 0.0), (3.40, 0.595, -1.5), (3.80, 0.575, -4.5), (4.30, 0.520, -7.0),
                      (7.45, 0.130, -7.0), (7.95, 0.070, -6.5), (8.085, 0.050, -11.0)), (8.125, 0.015)]),
        zmw=L([(FRONT, 1.085), (0.75, 1.050), (1.20, 1.020), (1.65, 1.030), (1.80, 1.070), (2.13, 1.180), (2.50, 1.285), (2.90, 1.300), (3.50, 1.290), (4.00, 1.250), (4.60, 1.220), (5.50, 1.260), (6.50, 1.340),
               (7.50, 1.430), (7.95, 1.475), (8.125, 1.532)], "section"),
        box=L([(FRONT, 1.00, 0.210, 0.320, 1.0), (0.800, 1.00, 0.250, 0.330, 1.0), (1.150, 1.00, 0.310, 0.340, 1.0), (1.360, 1.00, 0.350, 0.345, 1.0), (1.560, 0.00, 0.370, 0.350, 1.0),
               (1.735, 0.00, 0.363, 0.342, 1.0), (1.824, 0.00, 0.418, 0.342, 1.0), (1.921, 0.01, 0.387, 0.342, 1.0), (2.018, 0.02, 0.372, 0.342, 1.0), (2.107, 0.08, 0.311, 0.342, 1.0),
               (2.189, 0.28, 0.305, 0.342, 1.0), (2.271, 0.59, 0.238, 0.342, 1.0), (2.353, 0.81, 0.170, 0.342, 1.0), (2.450, 1.00, 0.193, 0.342, 1.0), (2.620, 1.00, 0.085, 0.335, 1.0),
               (2.825, 1.00, 0.050, 0.325, 1.0), (3.590, 1.00, 0.060, 0.280, 1.0), (3.850, 1.00, 0.110, 0.260, 1.0), (4.050, 1.00, 0.220, 0.240, 1.0), (4.350, 1.00, 0.300, 0.210, 1.0),
               (4.625, 1.00, 0.300, 0.190, 1.0), (5.400, 1.00, 0.260, 0.130, 1.0), (6.400, 1.00, 0.190, 0.090, 1.0), (7.500, 1.00, 0.085, 0.050, 1.0), (8.125, 1.00, 0.006, 0.006, 1.0)], "section"),
        n_top=L([(FRONT, 3.10), (1.605, 3.10), (1.705, 2.98), (1.739, 2.65), (1.780, 2.24), (1.832, 2.12), (1.891, 2.00), (1.958, 1.99), (2.033, 2.01), (2.115, 2.16), (2.197, 2.39), (2.279, 2.85), (2.361, 4.00), (2.450, 5.24), (8.125, 5.24)], "section"),
        n_bot=V(4.2, "inf", "section"), creases={"n_top": L((1.705, 2.450)), "crown": L((1.705, 4.625))}, ends=("open", "open")),
    glazing=dict(
        ridge=Q((0.026, 0.105, 0.500, 1.640)),                          # the low rib along the middle of the cowl's top: height, half width in front, where it starts and runs out
# the glass's lower edge is one plane cut through the hull, tilted 18 deg: a plane curve that turns one way only, so it does so from wherever it is seen
        ws_sill=D(bends((1.700, 1.510, -18.0), start=1.60, end=2.45)), ws_base=P_(1.714), ws_post=D(bends((2.300, 1.500, 73.0), start=("z", 1.27), end=("z", 1.80))), ws_top=P_(2.430), ws_corner=D((2.280, 0.500, 1.690)), ws_r=D((0.055, 0.03, 0.03)),
        door=D(sides((2.516, 1.500, 81.5), (2.900, PANE[0], 0.0), (3.287, 1.500, 90.0), (2.900, PANE[1], 0.0))), door_r=D((0.055, 0.045, 0.045, 0.050)),
        rear=D((*fair((REAR, 1.665, 1.0), (3.800, 1.645, -9.0), (REAR + 0.80, 1.510, -26.0), step=0.08), *reversed(fair((REAR, 1.330, 3.0), (3.740, 1.355, 5.5), (REAR + 0.735, 1.435, 16.0), step=0.08)))), rear_front_r=D((0.050, 0.045)), rear_tip_r=D((0.012, 0.030)),
        # the rear window lies in the deck: front edge, side edges and rear edge in plan
        back_front=D([(y, 3.965 + 0.15 * y ** 2) for y in (0.0, 0.15, 0.30, 0.45, 0.60)]), back_aft=D([(y, 4.607 - 0.25 * y ** 2) for y in (0.0, 0.15, 0.30, 0.45, 0.60)]), back_side=D(((3.90, 0.462), (4.65, 0.388))), back_r=D((0.060, 0.070)),
        frame=P_(0.011)),
    doors=dict(opening=DOOR, baggage_opening=BAG, outline=D(door(DOOR, 0.025, LINTEL, rear=POST)), r=D((0.05, 0.08, 0.075, 0.115)), handle=Q((3.105, 1.258)), hinges=Q([(2.452, 1.215, 0.26), (2.407, 0.815, 0.24)]), hinge_size=Q((0.044, 0.014)),
               baggage=D(BAGGAGE), baggage_r=P_(0.050), baggage_latch=Q((BAGGAGE[2][0] - 0.105, SILL - 0.295)), static=Q((1.850, 0.980)),
               oil=D(((1.495, 0.915), (1.495, 1.070), (1.605, 1.070), (1.605, 0.915))), oil_r=D((0.050, 0.010, 0.010, 0.050))),
    wing=dict(
        mac=MAC, mac_le=MAC_LE, taper=TAPER, dihedral=DIHEDRAL,
        # inboard of the root rib the planform dives into the cabin, whose roof is the wing's own upper side
        stations=Tab([station(0.0, C_ROOT, Z_ROOT - 0.106, 1.5), station(0.530, C_ROOT, Z_ROOT - 0.106, 1.5), station(0.580, C_ROOT, Z_ROOT - 0.001, 1.5), station(Y_ROOT, C_ROOT, rise(Y_ROOT), 1.5),
                      station(Y_BREAK, C_ROOT, rise(Y_BREAK), 1.5), station(Y_RIB, C_TIP, rise(Y_RIB), -1.5)], "inf", "wing_plan"), smooth=P_(0.03),
        section=V(2412, "obs", "airfoil"),
        y_flap=Q((0.635, 2.545)), flap_lo=P_(0.715), flap_lip=P_(0.790), flap_hinge=Q((0.770, -0.075)), flap_tracks=Q((0.950, 2.150)), travel=Q((0.055, -0.012)), flap_max=V(38.0, "obs", "flap_range"), flap_settings=Tab((0, 10, 20, 38), "obs", "flap_stops"),
        gap=Q((0.0005, 0.0030, 0.0035)), y_aileron=Q((2.545, 5.272)), xh_aileron=Q((0.835, 0.760)), aileron_range=Tab((-20.0, 15.0), "obs", "aileron_range"), bead_flap=Q((0.0880, 0.0048, 0.026)), bead_aileron=Q((0.0880, 0.0045, 0.024)),
        tip=Q((TIP, 0.012, 0.25)), tip_lens=Q((0.0, 0.17, 0.12, 0.05)), root=Q([(0.0, 0.012, 0.040), (0.25, 0.012, 0.045), (0.7, 0.012, 0.040), (1.0, 0.012, 0.014)]), root_height=Q([(0.0, 0.010, 0.022), (0.25, 0.010, 0.026), (0.7, 0.010, 0.026), (1.0, 0.012, 0.014)]), root_tail=P_(0.03),
        lamp_bay=Q((3.350, 3.600, 0.085, 0.045)), lamps=Q((3.442, 3.508, 0.024)), strut=Q([(2.336, 0.555, 0.605), (2.521, 2.440, 1.765)]), strut_chord=Q((0.130, 0.122)), strut_t=P_(0.44),
        cuff_body=Q((0.085, 0.060)), cuff_wing=Q((0.050, 0.030)), ribs=Tab((0.9906, 1.4508, 1.8128, 2.1811, 2.5527, 2.9972, 3.4544, 3.9116, 4.3688, 4.8260), "inf", "ribs"), spars=Q((0.14, 0.635))),
    tail=dict(
        stab=D([(*stab_row(y), 1.445, -3.0) for y in (0.0, 0.150, 1.655)]), t_stab=Tab((0.09, 0.06), "inf", "tail_section"), stab_tip=P_(0.123), y_elevator=Q(ELEVATOR), elevator_inner=Q((0.225, 0.360)),
        xh_elevator=D(tuple(stab_share(HINGE, y) for y in ELEVATOR)), horn_elevator=Q((ELEVATOR[1] - 0.100, 0.26)), elevator_range=Tab((-28.0, 21.0), "obs", "elevator_range"), elevator_tab=Q((share(*ELEVATOR, 0.21), share(*ELEVATOR, 0.87), 0.830, 0.859)), tab_range=Tab((-24.0, 15.0), "obs", "tab_range"),
        bead=Q((0.0830, 0.0040, 0.024)), root=Q((0.022, 0.020)),
        fin=D([fin_row(1.550), fin_row(Z_FIN)]), fin_tip=Q((0.155, 0.10, 0.107, 0.42)), z_rudder=Q((Z_RUD, Z_FIN)), xh_rudder=D((fin_share(at_z(FIN_HINGE, Z_RUD), Z_RUD), fin_share(at_z(FIN_HINGE, Z_FIN), Z_FIN))), horn_rudder=Q((2.900, 0.385)),
        rudder_range=Tab((-27.217, 27.217), "obs", "rudder_range"), dorsal=D(ramp((5.220, 1.580, 11.5), FIN_LE, 0.95, start=5.05)), dorsal_half=Q(((5.20, 0.012), (6.00, 0.020), (6.90, 0.028))), dorsal_foot=P_(0.036)),
    gear=dict(
        main=Q((3.202, 1.321), "gear_place"), main_root=Q((3.280, 0.400, 0.672)), leg_end=Q((0.055, -0.105, 0.018)), leg_chord=Q((0.200, 0.135)), leg_t=P_(0.30), leg_cuff=Q((0.055, 0.040, 0.050)), leg_step=P_(0.62), tyre_main=P_(0.436, "tyre_main"), width_main=V(0.160, "obs", "tyre_main_w"),
        axle_main=V(0.206, "inf", "axle_main"), rim_main=V(0.1524, "obs", "rim_main"),
        nose=P_(1.513, "gear_place"), nose_top=Q((1.602, 0.0, 0.727)), nose_trail=P_(-0.034), strut_shown=V(0.050, "obs", "strut_shown"), tyre_nose=P_(0.354, "tyre_nose"), width_nose=V(0.126, "obs", "tyre_nose_w"), axle_nose=V(0.166, "inf", "axle_nose"), rim_nose=V(0.127, "obs", "rim_nose"),
        pedal=P_(11.0, "steer"), max_steer=V(29.0, "obs", "steer_max"),
        # wheel fairings, side view in metres from the axle, parked axes, front to rear; half width over the share of the length
        main_crown=D(MAIN_CROWN), main_keel=D(MAIN_KEEL), main_half=Q([(a, 0.165 * b) for a, b in HALF]), main_cut=P_(0.088),
        nose_crown=D(NOSE_CROWN), nose_keel=D(NOSE_KEEL), nose_half=Q([(a, 0.106 * b) for a, b in HALF]), nose_cut=P_(0.074),
        blister=Q((1.600, 2.060, 0.115, 0.048)), hatch=Q((-0.080, -0.060, 0.095, 0.105, 0.012))),
    power=dict(kind="prop", blades=V(3, "obs", "prop_blades"), dia=V(DIA, "obs", "prop_dia"), pitch="constant", feather=P_(16.8, "prop_pitch"), rpm_run=P_(2300.0, "rpm_run"), rpm_idle=P_(800.0, "rpm_idle"),
               hub=Q((HUB_X, 0.0, HUB_Z)), spinner=Q((RS, HUB_X + 0.045, 0.045)), chord=Q([(0.17, 0.100), (0.27, 0.135), (0.42, 0.163), (0.58, 0.168), (0.72, 0.156), (0.87, 0.128), (1.0, 0.098)]),
               twist=Q([(0.17, 50.0), (0.25, 39.0), (0.35, 30.1), (0.50, 22.1), (0.76, 14.9), (1.0, 11.4)], "prop_pitch"),
               inlet=D(sides((0.180, 1.060, 90.0), (0.280, 1.166, -5.0), (0.362, 1.060, 90.0), (0.280, 0.974, 2.0))), inlet_r=D((0.020, 0.055, 0.055, 0.030)), bowl=P_(0.300), bowl_edge=D(bends((JOINT_BOWL, 1.100, 90.0), (0.690, 0.840, 52.0), start=("z", 1.45), end=("z", 0.60))), split_z=D(((0.730, 0.930), (1.650, 0.870))), cowl_end=P_(JOINT),
               screen=Q((0.0, 0.712, 0.132, 0.040, 0.014)), cowl_exit=Q((1.310, 1.480, 0.190, 0.390, 19.0)), exhaust=Q((1.535, 0.340, 0.560, 0.032, 0.13))),
    interior=dict(floor=P_(0.570), shelf=Q((3.420, 0.760)), front=Q((2.780, 0.265)), rear=Q((3.540, 0.700, 0.98)), panel=Q((2.110, 1.040, 1.450)), shield=Q((1.780, 2.190)), roof=P_(0.02), end=P_(4.62)),
    lamps=dict(beacon=Q((8.140, 3.098)), tail=Q((8.124, 1.532)), strobe=P_(0.29), courtesy=Q((3.245, 0.800))),
    details=dict(rivet_pitch=P_(0.0254, "rivets"), rivet_head=P_(0.0032, "rivets"), frames=Q((3.360, 3.960, 4.380, 4.760, 5.170, 5.570, 5.970, 6.320, 6.900, 7.500)),
                 com=Q((3.185, 0.480, 0.55, 46.0)), elt=Q((5.545, -0.110, 0.36, 39.0)), pucks=Q([(2.740, 0.190), (2.990, -0.190)]), nav_blade=Q((X_BLADE, Z_BLADE, 0.165, 0.270)), transponder=P_(3.881), marker=P_(5.024), pitot=Q((2.460, 1.600)),
                 cap=Q((2.700, 1.180)), air_inlet=Q((0.685, 0.740, 0.016, 0.018)), stall=Q((2.320, 2.350, 0.010, 0.014)),
                 tie=Q((2.590, 2.300)), tail_ring=P_(7.480), vent=Q((2.610, 2.260)), foot_step=Q((2.050, 0.625)), grab=Q((1.700, 1.405)), wicks=Q((3.810, 4.980, 1.000, 1.520)), wick_length=P_(0.28)),
    livery=dict(exclude=["sweep:Copperline", "split:Copperline"]),
    materials=dict(glass_far=((0.088, 0.089, 0.090), 0.0, 0.08)),       # opaque panes of L2 and L3: as light as L1's clear ones at the switch (FACTS.md section 10)
)
