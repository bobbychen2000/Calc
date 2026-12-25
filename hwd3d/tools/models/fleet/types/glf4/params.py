"""Numbers of the Gulfstream G-IV-SP (designator GLF4).  Metres, degrees; LEVEL axes: x = 0 at the nose tip, + aft, y + starboard, z = height above the keel of the cylindrical cabin (its crown is at
2.388); parked, the main tyres stand at z = -1.575 and the aircraft is 0.9 deg nose-down.  Evidence: facts.json / FACTS.md.

How the tables tagged inf came about (facts.json `lines`, `drawn`, `wing_plan`, `place`, `nacelle`):
  lines   crown, keel and breadth of the body: a conic at each end, cubics between a few nodes (station, height, slope): conic() of types/e55p/params.py, fair() of lib/params.py; the stations are our own
  drawn   outlines are constructions: straight sides (x, z, slope in half degrees), corner radii, ellipses, printed door and window sizes; two corner tables are estimates: the main leg's trough and the rudder's foot
  place   fittings: placed on public-domain photographs of the type, mostly rounded to 10 mm
Their few values were found by a search so that the finished shape lies on two public-domain photographs of a G-IV in flight (cameras solved from printed sizes, FACTS.md section 3)."""
import math

from lib.params import Tab, TypeParams, V, fair, sides, type_module

IN, FT = 0.0254, 0.3048
_J = type_module("e55p", "params")
conic, line, corner = _J.conic, _J.line, _J.corner
L = lambda rows, fact="lines": Tab(rows, "inf", fact)                  # drafted line
D = lambda rows, fact="drawn": Tab(rows, "inf", fact)                  # constructed outline
P_ = lambda v, fact="place": V(v, "inf", fact)                         # place or size of a fitting
Q = lambda rows, fact="place": Tab(rows, "inf", fact)

# ---- body: a cylinder of 2.388 m with a pointed, drooped nose, the windshield's base at WS, a rising tail cone that ends in a lens
TIP, END, LENS, CREST, R, WS = 0.640, 24.050, 1.500, 2.388, 1.194, 1.760
CROWN = conic((0.0, TIP), (0.50, 0.998, 27.0), 1.05)[:-1] + corner(((0.50, 0.998, 27.0), (1.10, 1.272, 21.0), (WS, 1.605, 24.5)),
        ((WS, 1.605, 36.5), (2.40, 1.992, 34.0), (3.00, 2.296, 22.5), (3.90, CREST, 0.0), (14.60, CREST, 0.0), (16.60, 2.320, -3.0), (19.40, 2.150, -5.0), (22.40, 1.880, -5.5), (23.80, 1.722, -8.0)), step=0.2) \
        + tuple(reversed(conic((END, LENS), (23.80, 1.722, -8.0), 1.9)))[1:]
KEEL = line(((0.0, TIP), 1.0), ((0.50, 0.360, -19.0), (1.20, 0.158, -13.5), (2.10, 0.011, -6.0), (3.40, 0.0, 0.0), (12.40, 0.0, 0.0), (14.00, -0.120, -7.0), (15.30, -0.220, -0.5), (16.46, -0.165, 6.0), (17.66, -0.008, 8.5), (18.40, 0.106, 9.0), (20.00, 0.378, 12.0), (21.60, 0.735, 13.5), (23.80, 1.280, 14.5)), ((END, LENS), 1.6), step=0.2)
BREADTH = line(((0.0, 0.0), 0.95), ((0.60, 0.372, 24.5), (1.40, 0.740, 24.0), (2.40, 1.014, 9.0), (3.40, 1.180, 2.5), (4.80, R, 0.0), (17.20, R, 0.0), (19.20, 1.040, -7.0), (21.20, 0.745, -10.0), (22.70, 0.425, -13.5), (23.80, 0.150, -14.5)), ((END, 0.0), 1.5), step=0.2)

# ---- wing: both edges straight; with them mean chord and area come out at the printed 4.22 m and 88.3 m2; more incidence toward the root, straight from the end of the flap to the body
Y_TIP, LE0, SWEEP, TE0, TE_SWEEP = 11.250, 8.740, 30.30, 14.545, 13.90
x_le = lambda y: LE0 + y * math.tan(math.radians(SWEEP))
x_te = lambda y: TE0 + y * math.tan(math.radians(TE_SWEEP))
rise = lambda y: -0.095 + y * math.tan(math.radians(2.4)) + 0.028 * max(2.10 - y, 0.0)          # inboard of the flap it climbs less
twist = lambda y: 2.0 - 3.5 * y / Y_TIP + 1.1 * max(1.0 - (y - 1.15) / (7.90 - 1.15), 0.0)
Y_ROOT = (0.93, 1.08, 1.18, 1.30, 1.43, 1.58, 1.78, 2.10)
aft = lambda y: 0.700 * max((2.10 - y) / 1.30, 0.0) ** 2.6                              # beside the body the trailing edge turns aft in a hollow curve: metres behind the straight line
station = lambda y: (y, x_le(y), x_te(y) + aft(y) - x_le(y), rise(y), twist(y))
CENTRE = (0.0, 9.10, x_te(0.80) + aft(0.80) - 9.10, rise(0.0) + 0.30, twist(0.93))          # inboard of the body's side the wing climbs into the fairing: straight on, its nose would stand out under the belly

# ---- tail: fin leading edge, trailing edge straight (x, z, deg)
FIN_LE, FIN_TE = (21.36, 4.100, 48.5), (24.53, 3.290, 67.0)
on = lambda l_, z: l_[0] + (z - l_[1]) / math.tan(math.radians(l_[2]))
fin_row = lambda z: (z, on(FIN_LE, z), on(FIN_TE, z) - on(FIN_LE, z), 0.0, 0.0)
S_LE, S_TE, S_Z = (22.690, 32.5), (25.370, 18.1), 5.280                                        # tailplane: edges at the centre line (x, sweep), height
stab_row = lambda y: (y, S_LE[0] + y * math.tan(math.radians(S_LE[1])), S_TE[0] - S_LE[0] + y * (math.tan(math.radians(S_TE[1])) - math.tan(math.radians(S_LE[1]))), S_Z + 0.005 * y, -2.0)

# ---- printed: door 36 x 62 in, twelve oval windows 19 x 26 in
DOOR, WIN = Tab((36.0 * IN, 62.0 * IN), "obs", "door_size"), Tab((26.0 * IN, 19.0 * IN), "obs", "window_size")
BAND = 2.0 * IN                                                                       # the coloured band lies inside the outline of the door's frame, which stands that much above and below the opening
DOOR_X, DOOR_Z, DOOR_H = 3.555, 0.350, DOOR[1] + 2 * BAND
WIN_X = tuple(6.130 + 1.253 * k for k in range(6))                                      # middles of the windows of a side

# ---- nose wheel doors, half outline (x, y): 75 mm wider than the folded wheels, their front end 50 mm ahead of the tyres; behind the split 100 mm wider than the struts, tapering by 8.5 deg to an end 0.37 m
# behind the leg's bearing
NOSE_W, NOSE_S, NOSE_E = 0.335, 0.235, 2.760 + 0.370
NOSE_DOORS = ((1.060, 0.0), (1.060, NOSE_W), (2.200, NOSE_W), (2.210, NOSE_S), (NOSE_E, NOSE_S - (NOSE_E - 2.210) * math.tan(math.radians(8.5))), (NOSE_E, 0.0))

P = TypeParams(
    icao="GLF4", cls="jet", facts="facts.json", name="Gulfstream G-IV-SP",
    dims=dict(length=V(88 * FT + 4 * IN, "obs", "length"), span=V(77 * FT + 10 * IN, "obs", "span"), height=V(24 * FT + 5.125 * IN, "obs", "height"), track=V(13 * FT + 8 * IN, "obs", "track"), wheelbase=V(38 * FT + 1.25 * IN, "obs", "wheelbase"), tail_span=V(32 * FT, "obs", "tail_span")),
    attitude=dict(pitch=V(-0.9, "inf", "pitch"), x0=P_(13.970, "gear_place"), z0=P_(-1.575, "pitch"), sink=V(0.0, "inf", "pitch")),
    body=dict(crown=L(CROWN), keel=L(KEEL), half=L(BREADTH), zmw=L(((0.0, TIP), (0.25, 0.655), (0.50, 0.670), (1.0, 0.760), (1.80, 0.900), (2.60, 1.060), (3.40, R), (16.4, R), (18.6, 1.200), (20.2, 1.240), (21.6, 1.330), (23.0, 1.440), (END, LENS))),
              n_top=V(2.0, "inf", "section"), n_bot=L(((0.0, 2.0), (15.8, 2.0), (16.8, 1.90), (17.6, 1.84), (18.4, 1.83), (19.6, 1.87), (20.8, 1.95), (END, 2.0)), "section"), ends=("tip", "tip")),
    nacelle=dict(
        lip_p=Q((14.314, 2.162, 1.896), "nacelle"), exit_p=Q((19.332, 2.030, 1.715), "nacelle"), stations=L([(0.170, 0.705), (0.670, 0.812), (1.24, 0.850), (1.95, 0.840), (2.77, 0.795), (3.58, 0.718), (3.98, 0.665), (4.52, 0.585), (5.02, 0.530)], "nacelle"),
        lip=Q((0.600, 0.538, 0.170, 0.130), "nacelle"), fan_x=P_(0.90, "nacelle"), fan_kw=dict(blade="fan_blade", metal="titanium", edge=P_(0.008, "nacelle")), fan_dia=V(44.0 * IN, "obs", "fan_dia"), blades=V(22, "inf", "fan_blades"), hub=P_(0.300, "nacelle"), spinner=P_(0.46, "nacelle"),
        joints=Q((0.38, 3.27), "nacelle"), bare=P_(3.980, "nacelle"), notch=Q((5.020, 0.300, 0.018), "nacelle"), mixer=Q((3.470, 0.400, 0.170, 0.55), "nacelle"), step=P_(0.100, "nacelle"), around=P_(72, "nacelle"),
        beam=Q((2.870, 5.080, 0.160, 0.085), "nacelle"), shield=Q((4.370, 5.440, 0.640, 34.0), "nacelle"), scoop=Q((3.72, 200.0, 0.22, 0.14, 0.050)), drain=Q((2.22, 180.0, 0.09, 0.016, 0.110)),
        pylon=Q((15.050, 4.520, 2.800, 0.330, 1.560, 1.690, -5.0, 0.070))),
    glazing=dict(
        # two windshield panes in a riveted metal frame and one side window on each side; level lines above and below, the posts between them lean 38 and 42 deg
        shield=D(sides((2.16, 1.590, 0.0), (2.527, 1.775, 38.5), (2.50, 1.967, 0.0), (1.30, 1.80, 90.0))), shield_r=D((0.030, 0.035, 0.0, 0.0)), post=P_(0.087), post_r=P_(0.020), frame=P_(0.052),
        crew=D(sides((2.90, 1.565, 0.0), (3.250, 1.80, 90.0), (3.10, 1.994, -0.5), (2.746, 1.804, 42.5))), crew_r=D((0.035, 0.045, 0.060, 0.030)), seal=P_(0.018),
        cabin_x=Q(WIN_X), cabin_z=P_(1.322), window=WIN, ring=P_(0.022)),
    doors=dict(size=DOOR, outline=D(((DOOR_X, DOOR_Z), (DOOR_X + DOOR[0], DOOR_Z), (DOOR_X + DOOR[0], DOOR_Z + DOOR_H), (DOOR_X, DOOR_Z + DOOR_H))), r=D((0.14, 0.14, 0.16, 0.16)), band=V(BAND, "obs", "exit_band"), handle=Q([(4.02, 0.700, 0.20)]),
               baggage=D(sides((16.35, 0.410, 0.0), (16.71, 0.85, 90.0), (16.35, 1.320, 0.0), (15.99, 0.85, 90.0))), baggage_r=P_(0.14), exits=Q(WIN_X[4:6]), exit_size=Q((0.42, 0.35, 0.16)), radome=Q((1.150, 14.0))),
    wing=dict(
        stations=Tab([CENTRE, *(station(y) for y in (*Y_ROOT, 6.0, 7.90, Y_TIP))], "inf", "wing_plan"),
        # span, camber, thickness, how much fuller the lower side is behind the middle; beside the body, where the chord grows, the wing keeps its thickness in metres
        sections=L([(0.93, 0.0113, 0.102, 0.0050), (1.20, 0.0120, 0.107, 0.0080), (1.60, 0.0135, 0.1115, 0.0130), (2.10, 0.0141, 0.1112, 0.0140), (4.0, 0.016, 0.105, 0.014), (Y_TIP, 0.018, 0.095, 0.014)], "section"),
        # the fairing under the body: its floor (at the middle line, and how much it rises per metre to the side), its upright side, the height from which that side runs up into the hull, how square its lower edge is
        fairing_keel=L(fair((8.20, 0.420, -42.0), (8.90, -0.010, -29.0), (9.50, -0.205, -14.0), (10.20, -0.320, -7.5), (11.20, -0.415, -2.5), (12.20, -0.432, 0.5), (13.20, -0.402, 2.6), (14.30, -0.330, 4.2), (15.30, -0.250, 4.5), (16.30, -0.130, 9.0), (17.20, 0.040, 12.0), step=0.15)),
        fairing_half=L(fair((8.20, 0.100, 50.0), (8.95, 0.710, 27.0), (9.70, 0.990, 11.0), (10.40, 1.070, 3.0), (11.60, 1.095, 0.0), (12.90, 1.095, -1.0), (14.10, 1.057, -3.5), (15.10, 0.985, -5.0), (16.20, 0.840, -11.0), (17.20, 0.600, -14.0), step=0.15)),
        fairing_mid=L(((8.20, 0.640), (8.95, 0.340), (9.80, 0.120), (11.2, 0.050), (13.4, 0.060), (13.7, 0.030), (14.0, -0.040), (14.45, -0.100), (14.9, -0.020), (15.25, 0.120), (15.65, 0.420), (16.3, 0.680), (17.2, 0.950))), 
        fairing_spread=L(((8.2, 0.0), (9.9, 0.0), (10.8, 0.20), (12.0, 0.26), (13.4, 0.26), (14.3, 0.22), (14.6, 0.0), (17.2, 0.0))),          # inside the wing the side leans outward by so much, to a lower edge that lies in the wing's lower skin
        fairing_vee=L(((8.2, 0.0), (9.3, 0.05), (10.0, 0.07), (11.5, 0.075), (13.3, 0.070), (14.3, 0.010), (15.2, 0.0), (17.2, 0.0))),
        fairing_corner=L(((8.2, 2.6), (8.9, 4.2), (9.6, 6.0), (10.8, 8.5), (14.3, 9.0), (15.25, 8.5), (15.50, 4.8), (15.85, 3.2), (16.3, 2.3), (17.2, 2.0))), fairing_top=P_(0.600, "lines"), fairing_blend=P_(0.200, "lines"),
        flap=Q((2.300, 7.900)), flap_lo=Q((0.748, 0.750)), flap_lip=Q((0.885, 0.885)), flap_nose=P_(0.016), travel=P_(0.330), flap_ends=Q((0.0245, 0.0135, 0.008)), flap_slide=P_(-0.0165, "flap_slide"), flap_max=V(39.0, "obs", "flap_range"), flap_set=Tab((0, 10, 20, 39), "obs", "flap_stops"), tracks=Q((2.95, 4.35, 5.75, 7.15)),
        gap=P_(0.012), y_aileron=Q((7.900, 10.330)), xh_aileron=P_(0.780), aileron_range=Tab((-10.0, 10.0), "obs", "aileron_range"), aileron_tab=Q((7.980, 8.980, 0.930)), aileron_tab_range=Tab((-15.0, 15.0), "obs", "aileron_tab"),
        spoiler=Q((2.60, 7.60, 0.776, 0.870)), spoiler_open=V(55.0, "obs", "spoiler"), edge=Q([(0.85, 0.280, 0.270), (10.90, 0.280, 0.270), (11.25, 0.222, 0.222)]), light=Q((1.080, 1.400, 0.150, 0.130)), light_r=Q((1.230, 0.085)), lens=Q((10.915, 11.225, 0.130, 0.100)), lamps=Q((11.000, 11.105, 11.175)),
        # winglet: [length along the tip, its leading edge aft of the wing tip's, chord], length of the flat part, bend radius, lean outward, height of the plate's end above the wing tip
        winglet=Q((0.170, 0.070, 13.0, 1.630), "winglet"), winglet_rows=D(((0.0, 0.0, 2.014), (0.10, 0.110, 1.925), (0.17, 0.290, 1.762), (0.225, 0.560, 1.500), (0.275, 0.800, 1.265), (0.35, 0.985, 1.095), (0.42, 1.048, 1.064), (1.00, 1.570, 0.808), (1.92, 2.400, 0.400)), "winglet"), winglet_edge=P_(0.110),
        root=Q([(0.0, 0.100, 0.100), (0.10, 0.140, 0.120), (0.45, 0.150, 0.110), (0.70, 0.150, 0.100), (0.85, 0.120, 0.080), (1.0, 0.070, 0.060)]), root_height=Q([(0.0, 0.080, 0.080), (0.10, 0.120, 0.070), (0.45, 0.130, 0.050), (0.70, 0.130, 0.045), (0.85, 0.105, 0.040), (0.90, 0.080, 0.035), (1.0, 0.050, 0.035)]), root_tail=Q((0.45, 0.12)),
        ribs=Q((3.2, 5.4, 7.90, 10.33)), spars=Q((0.14, 0.655)), generators=Q((7.10, 11.05, 0.412, 31.0)), panels=Q((1.98, 10.98, 16.0, 0.400, 0.425, 0.200, 0.125)), vent=Q((15.36, 9.62)), vortilons=Q((4.83, 5.87, 7.00, 7.87))),
    tail=dict(
        fin=D([fin_row(1.60), fin_row(2.90), fin_row(5.250)]), t_fin=Q(((1.60, 0.105), (5.25, 0.095)), "section"), gap=P_(0.014), rudder_gap=P_(0.030), z_rudder=Q((2.010, 5.025)), rudder_foot=D(((22.737, 1.992), (22.862, 1.924), (23.869, 1.732))), xh_rudder=Q((0.728, 0.722)), rudder_range=Tab((-22.0, 22.0), "obs", "rudder_range"), root=Q((0.090, 0.100)),
        fin_edge=Q((2.940, 5.020, 0.030)), dorsal_edge=Q((19.70, 0.064)), dorsal=D(fair((9.15, 2.396, 1.0), (10.40, 2.436, 0.5), (14.20, 2.440, 1.0), (16.60, 2.565, 3.5), (19.40, 2.765, 5.5), (20.10, 2.862, 16.0), (20.62, 3.264, 48.5), step=0.25)), dorsal_half=Q([(9.15, 0.012), (14.20, 0.022), (18.00, 0.050), (20.62, 0.150)]), intakes=Q((18.470, 20.350, 2.710, 0.260, 0.060, 0.200)),
        stab=D([stab_row(0.0), stab_row(4.450)]), t_stab=Q((0.100, 0.090), "section"), stab_tip=Q((0.427, 0.80, 0.0)), y_elevator=Q((0.192, 4.150)), xh_elevator=Q((0.735, 0.693)),
        elevator_range=Tab((-24.0, 13.0), "obs", "elevator_range"), elevator_tab=Q((1.170, 3.260, 0.900)), elevator_tab_range=Tab((-8.0, 22.0), "obs", "elevator_tab"), edge=Q((0.250, 4.350, 0.095, 0.080)),
        bullet_crown=D(((22.180, 5.020),) + fair((22.200, 5.050, 50.0), (22.55, 5.480, 48.0), (22.95, 5.700, 13.0), (23.50, 5.750, 0.0), (24.30, 5.690, -8.5), (25.00, 5.510, -16.0), (25.60, 5.350, -12.0), step=0.10)[1:] + tuple(reversed(conic((26.000, 5.235), (25.60, 5.350, -12.0), 1.0, 8)))[1:]),
        bullet_keel=D(conic((22.180, 5.020), (22.45, 4.970, 0.0), 1.0, 8)[:-1] + fair((22.45, 4.970, 0.0), (22.95, 5.030, 6.0), (23.60, 5.070, 0.5), (25.20, 5.080, 0.5), (25.70, 5.120, 7.0), step=0.15) + tuple(reversed(conic((26.000, 5.235), (25.70, 5.120, 7.0), 1.6, 8)))[1:]),
        bullet_half=D(conic((22.180, 0.0), (22.42, 0.095, 12.0), 1.0, 8)[:-1] + fair((22.42, 0.095, 12.0), (23.10, 0.158, 1.5), (23.60, 0.160, -0.5), (24.60, 0.135, -3.0), (25.60, 0.062, -5.0), step=0.15) + tuple(reversed(conic((26.000, 0.0), (25.60, 0.062, -5.0), 1.6, 8)))[1:]), bullet_gap=Q((22.900, 0.014)), bullet_collar=P_(0.004)),
    gear=dict(
        main=Q((13.970, 2.083), "gear_place"), twin=P_(0.500, "twin"), tyre_main=P_(33.5 * IN, "tyre_main"), width_main=P_(9.0 * IN, "tyre_main"), axle_main=V(0.397, "inf", "axles"), rim_main=V(18 * IN, "obs", "rim_main"), wheel_holes=V(12, "inf", "place"), trunnion=Q((13.970, 2.040, -0.040)), leg_r=P_(0.052), main_turn=Q((13.976, 1.793, 0.062), "gear_angle"), main_axis=Q((-1.0, 0.134, -0.102), "gear_angle"), main_angle=P_(106.9, "gear_angle"),
        # doors (x, |y|): the one of the leg hangs on its outer edge, the inner one on the centre line
        trough=D(((13.380, 1.100), (14.225, 1.100), (14.265, 2.150), (13.745, 2.150))), trough_r=D((0.003, 0.003, 0.05, 0.05)), leg_door_open=P_(121.0), bay=D(sides((13.90, 0.140, 0.0), (14.300, 0.60, 90.0), (13.90, 1.102, 0.0), (13.235, 0.60, 84.5))), bay_r=P_(0.08), bay_deep=Q((0.47, 0.10)), door_open=P_(80.0), brace=Q((0.550, 0.080, 0.440, 0.272, 0.484, 0.210)),
        nose=P_(2.356, "gear_place"), nose_twin=P_(0.340, "twin"), tyre_nose=P_(20.7 * IN, "tyre_nose"), width_nose=P_(7.05 * IN, "tyre_nose"), axle_nose=V(0.250, "inf", "axles"), rim_nose=V(10 * IN, "obs", "rim_nose"), nose_top=Q((2.760, 0.0, 0.200)), nose_angle=P_(83.0, "gear_angle"), pedal=P_(7.0, "steer"),
        nose_bay=D(NOSE_DOORS), nose_split=P_(2.200), nose_deep=Q((0.46, 0.36)), nose_panel=Q((0.585, 0.135, -0.160, 0.085, 0.095)), nose_door_open=P_(86.0)),
    power=dict(kind="jet"), materials=dict(frame_metal=((0.50, 0.51, 0.53), 0.75, 0.36), bucket_metal=((0.46, 0.44, 0.42), 1.0, 0.20), fan_blade=((0.200, 0.205, 0.215), 0.80, 0.42), nozzle_wall=((0.420, 0.400, 0.380), 0.30, 0.50), mixer_metal=((0.750, 0.700, 0.650), 0.80, 0.55),        # light on purpose: 2 to 5 % of the sky reaches the mixer; darker ones came out as a black disc
                                                  exit_band=((0.55, 0.55, 0.54), 0.0, 0.45), window_ring=((0.62, 0.64, 0.66), 0.85, 0.35), seam_tire=((0.010, 0.010, 0.011), 0.0, 0.85, dict(specular=0.8))),
    interior=dict(floor=P_(0.470), nose_floor=P_(0.985), step=P_(2.820), crew=Q((2.780, 0.440)), seats=Q([(6.25, 0.60, 1.0), (7.45, 0.60, -1.0), (10.05, 0.60, -1.0)]), panel=Q((2.360, 0.980, 1.480)), shield=Q((1.980, 2.390, 1.500)), rear=P_(13.10), pedestal=Q((2.800, 0.860, 0.440, 0.560)), strip=Q((2.370, 0.380, 1.545)), overhead=Q((3.050, 0.480, 0.520)), overhead_drop=P_(0.125), divider=P_(3.45)),
    lamps=dict(beacon=Q((8.780,)), belly=Q((13.900, 0.0)), taxi=Q((0.056, 0.050, 0.50)), inspection=Q((8.090, 0.540)), tail_lens=P_(23.930)),
    details=dict(vhf=Q([(6.420, 0.420, 0.290)]), blades=Q([(7.120, 0.200, 0.100), (5.876, 0.080, 0.070)]), pucks=Q([(4.04, 0.10, 0.07, 0.020), (4.62, 0.10, 0.07, 0.020), (4.92, 0.21, 0.12, 0.030), (7.810, 0.55, 0.26, 0.045)]), side_blade=Q([(16.55, 0.180, 0.220)]),
                 belly_blade=Q([(8.090, 0.400, 0.230), (21.180, 0.380, 0.260)]), belly_discs=Q((5.200, 5.820, 6.490, 7.070)), pitots=Q((1.640, 0.165)), vane=Q((3.380, 1.120)), statics=Q((3.350, 0.800)), outflow=Q((2.420, 0.560, 0.26, 0.24)), grille=Q((2.840, 0.560, 0.115)),
                 exchanger=Q((19.74, 0.915, 0.140, 0.140)), apu=Q((21.35, 1.180, 0.125)), louvre=Q([(18.900, 0.585, 9.0), (18.280, 1.360, 6.0)]), wing_louvre=Q([(14.510, 2.110, 7.0), (14.490, 1.690, 5.0)]), wipers=Q((0.290, 0.680, 0.120)), wicks=Q([(10.45, 10.80, 11.15), (4.21, 4.33, 4.44)]),
                 joints=Q((4.900, 13.10, 16.90, 19.90))),
    livery=dict(exclude=[]), budget=dict(bytes=3_500_000),
)
