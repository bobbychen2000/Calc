"""Numbers of the Gulfstream G-IV-SP (designator GLF4).  Metres, degrees; LEVEL axes: x = 0 at the nose tip, + aft, y + starboard, z = height above the keel of the cylindrical cabin (its crown is at
2.388); parked, the main tyres stand at z = -1.575 and the aircraft is 0.9 deg nose-down.  Evidence: facts.json / FACTS.md.

How the tables tagged inf came about (facts.json `lines`, `drawn`, `wing_plan`, `place`, `nacelle`):
  lines   crown, keel and breadth of the body are drafted: a conic at each end, cubics between a few nodes (station, height, slope): conic() of types/e55p/params.py, fair() of lib/params.py
  drawn   outlines are constructions: straight sides (x, z, slope in half degrees), corner radii, ellipses, printed door and window sizes
  place   fittings: placed on public-domain photographs of the type, rounded to 10 mm
Their few numbers were chosen so that the finished shape lies on two public-domain photographs of a G-IV in flight (cameras solved from printed sizes, FACTS.md section 3)."""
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
KEEL = line(((0.0, TIP), 1.0), ((0.50, 0.360, -19.0), (1.20, 0.158, -13.5), (2.10, 0.011, -6.0), (3.40, 0.0, 0.0), (16.40, 0.0, 0.0), (18.40, 0.095, 5.5), (20.00, 0.372, 12.0), (21.60, 0.735, 13.5), (23.80, 1.280, 14.5)), ((END, LENS), 1.6), step=0.2)
BREADTH = line(((0.0, 0.0), 0.95), ((0.60, 0.372, 24.5), (1.40, 0.740, 24.0), (2.40, 1.014, 9.0), (3.40, 1.180, 2.5), (4.80, R, 0.0), (17.20, R, 0.0), (19.20, 1.040, -7.0), (21.20, 0.745, -10.0), (22.70, 0.425, -13.5), (23.80, 0.150, -14.5)), ((END, 0.0), 1.5), step=0.2)

# ---- wing: both edges straight; with them mean chord and area come out at the printed 4.22 m and 88.3 m2
Y_TIP, LE0, SWEEP, TE0, TE_SWEEP = 11.250, 8.740, 30.30, 14.545, 13.90
x_le = lambda y: LE0 + y * math.tan(math.radians(SWEEP))
x_te = lambda y: TE0 + y * math.tan(math.radians(TE_SWEEP))
rise = lambda y: -0.105 + y * math.tan(math.radians(2.4))
station = lambda y: (y, x_le(y), x_te(y) - x_le(y), rise(y), 2.0 - 3.5 * y / Y_TIP)
CENTRE = (0.0, 9.10, x_te(0.0) - 9.10, rise(0.0) + 0.30, 2.0)          # inboard of the body's side the wing climbs into the fairing: straight on, its nose would stand out under the belly

# ---- tail: fin leading edge, trailing edge straight (x, z, deg)
FIN_LE, FIN_TE = (21.36, 4.100, 48.5), (24.53, 3.290, 67.0)
on = lambda l_, z: l_[0] + (z - l_[1]) / math.tan(math.radians(l_[2]))
fin_row = lambda z: (z, on(FIN_LE, z), on(FIN_TE, z) - on(FIN_LE, z), 0.0, 0.0)
S_LE, S_TE, S_Z = (22.690, 32.5), (25.370, 18.1), 5.280                                        # tailplane: edges at the centre line (x, sweep), height
stab_row = lambda y: (y, S_LE[0] + y * math.tan(math.radians(S_LE[1])), S_TE[0] - S_LE[0] + y * (math.tan(math.radians(S_TE[1])) - math.tan(math.radians(S_LE[1]))), S_Z + 0.005 * y, -2.0)

# ---- printed: door 36 x 62 in, twelve oval windows 19 x 26 in
DOOR, WIN = Tab((36.0 * IN, 62.0 * IN), "obs", "door_size"), Tab((26.0 * IN, 19.0 * IN), "obs", "window_size")
DOOR_X, DOOR_Z = 3.570, 0.400

P = TypeParams(
    icao="GLF4", cls="jet", facts="facts.json", name="Gulfstream G-IV-SP",
    dims=dict(length=V(88 * FT + 4 * IN, "obs", "length"), span=V(77 * FT + 10 * IN, "obs", "span"), height=V(24 * FT + 5.125 * IN, "obs", "height"), track=V(13 * FT + 8 * IN, "obs", "track"), wheelbase=V(38 * FT + 1.25 * IN, "obs", "wheelbase"), tail_span=V(32 * FT, "obs", "tail_span")),
    attitude=dict(pitch=V(-0.9, "inf", "pitch"), x0=P_(13.970, "gear_place"), z0=P_(-1.575, "pitch"), sink=V(0.0, "inf", "pitch")),
    body=dict(crown=L(CROWN), keel=L(KEEL), half=L(BREADTH), zmw=L(((0.0, TIP), (0.25, 0.655), (0.50, 0.670), (1.0, 0.760), (1.80, 0.900), (2.60, 1.060), (3.40, R), (16.4, R), (18.6, 1.200), (20.2, 1.240), (21.6, 1.330), (23.0, 1.440), (END, LENS))),
              n_top=V(2.0, "inf", "section"), n_bot=V(2.0, "inf", "section"), ends=("tip", "tip")),
    nacelle=dict(
        lip_p=Q((14.434, 2.214, 1.848), "nacelle"), exit_p=Q((19.332, 2.030, 1.715), "nacelle"), stations=L([(0.170, 0.722), (0.55, 0.812), (1.12, 0.850), (1.83, 0.840), (2.65, 0.795), (3.46, 0.718), (3.86, 0.665), (4.40, 0.585), (4.90, 0.530)], "nacelle"),
        lip=Q((0.630, 0.548, 0.170, 0.130), "nacelle"), fan_x=P_(0.80, "nacelle"), fan_dia=V(44.0 * IN, "obs", "fan_dia"), blades=V(22, "inf", "fan_blades"), hub=P_(0.300, "nacelle"), spinner=P_(0.46, "nacelle"),
        joints=Q((0.62, 3.15), "nacelle"), bare=P_(3.860, "nacelle"), notch=Q((4.900, 0.300, 0.018), "nacelle"), mixer=Q((3.350, 0.400, 0.170, 0.55), "nacelle"), step=P_(0.100, "nacelle"), around=P_(72, "nacelle"),
        beam=Q((3.050, 4.960, 0.160, 0.085), "nacelle"), shield=Q((4.250, 5.320, 0.640, 34.0), "nacelle"), scoop=Q((3.60, 200.0, 0.22, 0.14, 0.050)), drain=Q((2.10, 180.0, 0.09, 0.016, 0.110)),
        pylon=Q((15.050, 5.450, 3.750, 0.330, 1.560, 1.690, -5.0, 0.070))),
    glazing=dict(
        # two windshield panes in a riveted metal frame and one side window on each side; level top lines, base lines that fall 1.5 to 4.5 deg aft, the posts between them lean 43 deg
        shield=D(sides((2.16, 1.585, -4.5), (2.560, 1.785, 43.0), (2.50, 2.005, 0.0), (1.30, 1.80, 90.0))), shield_r=D((0.045, 0.060, 0.0, 0.0)), post=P_(0.080), post_r=P_(0.035), frame=P_(0.050),
        crew=D(sides((2.90, 1.570, -1.5), (3.262, 1.80, 90.0), (3.10, 1.985, -1.0), (2.775, 1.785, 43.0))), crew_r=D((0.045, 0.055, 0.080, 0.045)), seal=P_(0.018),
        cabin_x=Q((6.180, 7.435, 8.690, 9.945, 11.200, 12.460)), cabin_z=P_(1.325), window=WIN, ring=P_(0.022)),
    doors=dict(size=DOOR, outline=D(((DOOR_X, DOOR_Z), (DOOR_X + DOOR[0], DOOR_Z), (DOOR_X + DOOR[0], DOOR_Z + DOOR[1]), (DOOR_X, DOOR_Z + DOOR[1]))), r=D((0.12, 0.12, 0.15, 0.15)), band=V(2.0 * IN, "obs", "exit_band"), handle=Q([(4.02, 0.700, 0.20)]),
               baggage=D(sides((15.70, 0.600, 0.0), (16.05, 1.00, 90.0), (15.70, 1.420, 0.0), (15.33, 1.00, 90.0))), baggage_r=P_(0.14), exits=Q((9.945, 11.200)), exit_size=Q((0.42, 0.35, 0.16)), radome=Q((0.780, 6.0))),
    wing=dict(
        stations=Tab([CENTRE, *(station(y) for y in (1.15, 3.0, 6.0, 9.0, Y_TIP))], "inf", "wing_plan"), sections=L([(0.0, 0.012, 0.118), (4.0, 0.016, 0.105), (Y_TIP, 0.018, 0.095)], "section"),
        fairing_keel=L(fair((8.20, 0.420, -42.0), (8.90, -0.010, -31.0), (9.55, -0.310, -17.0), (10.30, -0.450, -5.5), (11.10, -0.487, 0.0), (12.90, -0.478, 0.6), (14.90, -0.365, 5.6), (17.20, -0.110, 6.5), (19.00, 0.230, 13.0), (20.40, 0.620, 17.0), step=0.15)),
        fairing_half=L(fair((8.20, 0.100, 50.0), (8.95, 0.720, 30.0), (9.80, 1.120, 18.0), (11.00, 1.350, 4.0), (12.50, 1.430, 3.0), (14.00, 1.490, 0.0), (15.50, 1.260, -14.0), (17.00, 0.900, -13.0), (19.00, 0.450, -12.0), (20.40, 0.150, -12.0), step=0.15)), fairing_mid=L(((8.20, 0.640), (8.95, 0.340), (9.80, 0.120), (11.2, 0.050), (14.4, 0.080), (16.4, 0.300), (19.0, 0.800), (20.4, 1.150))), fairing_top=P_(0.570, "lines"), fairing_belly=P_(2.80, "lines"), fairing_blend=P_(0.200, "lines"), fairing_clean=P_(1.0, "lines"),
        flap=Q((2.300, 7.900)), flap_lo=Q((0.765, 0.765)), flap_lip=Q((0.885, 0.885)), flap_nose=P_(0.016), travel=P_(0.330), flap_max=V(39.0, "obs", "flap_range"), flap_set=Tab((0, 10, 20, 39), "obs", "flap_stops"), tracks=Q((2.95, 4.35, 5.75, 7.15)),
        gap=P_(0.012), y_aileron=Q((7.900, 10.330)), xh_aileron=P_(0.780), aileron_range=Tab((-10.0, 10.0), "obs", "aileron_range"), aileron_tab=Q((7.980, 8.980, 0.930)), aileron_tab_range=Tab((-15.0, 15.0), "obs", "aileron_tab"),
        spoiler=Q((2.60, 7.60, 0.776, 0.870)), spoiler_open=V(55.0, "obs", "spoiler"), edge=Q((1.95, 10.850, 0.115, 0.095)), light=Q((1.500, 1.830, 0.150, 0.130)), light_r=Q((1.665, 0.085)), lens=Q((10.900, 11.210, 0.100, 0.080)), lamps=Q((10.985, 11.090, 11.160)),
        # winglet: [length along the tip, its leading edge aft of the wing tip's, chord], length of the flat part, bend radius, lean outward, height of the plate's end above the wing tip
        winglet=Q((0.170, 0.080, 13.0, 1.630), "winglet"), winglet_rows=D(((0.0, 0.0, 2.014), (0.10, 0.110, 1.925), (0.17, 0.290, 1.762), (0.225, 0.560, 1.500), (0.275, 0.800, 1.265), (0.35, 0.985, 1.095), (1.00, 1.570, 0.808), (1.92, 2.400, 0.400)), "winglet"), winglet_edge=P_(0.075),
        root=Q([(0.0, 0.080, 0.080), (0.10, 0.120, 0.100), (0.45, 0.120, 0.060), (0.80, 0.110, 0.050), (1.0, 0.090, 0.040)]), root_height=Q([(0.0, 0.080, 0.080), (0.10, 0.100, 0.070), (0.45, 0.100, 0.050), (0.80, 0.090, 0.045), (1.0, 0.080, 0.040)]), root_tail=P_(0.60),
        ribs=Q((3.2, 5.4, 7.90, 10.33)), spars=Q((0.14, 0.655)), generators=Q((7.95, 11.05, 0.415, 27.0)), panels=Q((2.05, 10.95, 16.0, 0.408, 0.446, 0.200, 0.125)), vent=Q((15.27, 9.58)), vortilons=Q((4.83, 5.87, 7.00, 7.87))),
    tail=dict(
        fin=D([fin_row(1.60), fin_row(2.90), fin_row(5.250)]), t_fin=Q(((1.60, 0.105), (5.25, 0.095)), "section"), gap=P_(0.014), rudder_gap=P_(0.030), z_rudder=Q((1.960, 5.025)), rudder_foot=D(((22.740, 2.010), (22.800, 1.960), (23.880, 1.752), (23.970, 1.980))), xh_rudder=Q((0.738, 0.722)), rudder_range=Tab((-22.0, 22.0), "obs", "rudder_range"), root=Q((0.090, 0.100)),
        fin_edge=Q((3.560, 5.020, 0.030)), dorsal=D(fair((9.15, 2.396, 1.0), (10.40, 2.436, 0.5), (14.20, 2.440, 1.0), (16.60, 2.565, 3.5), (19.40, 2.765, 5.5), (20.10, 2.862, 16.0), (20.62, 3.264, 48.5), step=0.25)), dorsal_half=Q([(9.15, 0.012), (14.20, 0.022), (18.00, 0.050), (20.62, 0.150)]), intakes=Q((18.470, 20.350, 2.420, 0.085, 0.110)),
        stab=D([stab_row(0.0), stab_row(4.450)]), t_stab=Q((0.100, 0.090), "section"), stab_tip=Q((0.427, 0.80, 0.0)), y_elevator=Q((0.192, 4.450)), xh_elevator=Q((0.735, 0.690)), horn=Q((4.130, 0.575)),
        elevator_range=Tab((-24.0, 13.0), "obs", "elevator_range"), elevator_tab=Q((0.950, 3.100, 0.900)), elevator_tab_range=Tab((-8.0, 22.0), "obs", "elevator_tab"), edge=Q((0.250, 4.350, 0.095, 0.080)),
        bullet_crown=D(((22.180, 5.020),) + fair((22.200, 5.050, 50.0), (22.55, 5.480, 48.0), (22.95, 5.700, 13.0), (23.50, 5.750, 0.0), (24.30, 5.690, -8.5), (25.00, 5.510, -16.0), (25.60, 5.350, -12.0), step=0.10)[1:] + tuple(reversed(conic((26.000, 5.235), (25.60, 5.350, -12.0), 1.0, 8)))[1:]),
        bullet_keel=D(conic((22.180, 5.020), (22.45, 4.970, 0.0), 1.0, 8)[:-1] + fair((22.45, 4.970, 0.0), (22.95, 5.030, 6.0), (23.60, 5.070, 0.5), (25.20, 5.080, 0.5), (25.70, 5.120, 7.0), step=0.15) + tuple(reversed(conic((26.000, 5.235), (25.70, 5.120, 7.0), 1.6, 8)))[1:]),
        bullet_half=D(conic((22.180, 0.0), (22.42, 0.095, 12.0), 1.0, 8)[:-1] + fair((22.42, 0.095, 12.0), (23.10, 0.158, 1.5), (23.60, 0.160, -0.5), (24.60, 0.135, -3.0), (25.60, 0.062, -5.0), step=0.15) + tuple(reversed(conic((26.000, 0.0), (25.60, 0.062, -5.0), 1.6, 8)))[1:]), bullet_gap=Q((22.900, 0.014)), bullet_collar=P_(0.004)),
    gear=dict(
        main=Q((13.970, 2.083), "gear_place"), twin=P_(0.500, "twin"), tyre_main=P_(33.5 * IN, "tyre_main"), width_main=P_(9.0 * IN, "tyre_main"), axle_main=V(0.397, "inf", "axles"), rim_main=V(18 * IN, "obs", "rim_main"), wheel_holes=V(12, "inf", "place"), trunnion=Q((13.970, 2.050, -0.045)), leg_r=P_(0.066), main_axis=Q((-1.0, 0.225, 0.0), "gear_angle"), main_angle=P_(97.0, "gear_angle"),
        # doors (x, |y|): the one of the leg hangs on its outer edge, the inner one on the centre line
        trough=D(((13.260, 1.215), (14.260, 1.215), (14.260, 2.120), (13.640, 2.120))), trough_r=D((0.03, 0.03, 0.05, 0.05)), leg_door_open=P_(62.0), bay=D(sides((13.90, 0.050, 0.0), (14.330, 0.60, 90.0), (13.90, 1.195, 0.0), (13.200, 0.60, 90.0))), bay_r=P_(0.08), bay_deep=Q((0.47, 0.14)), door_open=P_(80.0), brace=Q((0.380, -0.240, 0.470, 0.240, 0.220)),
        nose=P_(2.356, "gear_place"), nose_twin=P_(0.340, "twin"), tyre_nose=P_(20.7 * IN, "tyre_nose"), width_nose=P_(7.05 * IN, "tyre_nose"), axle_nose=V(0.250, "inf", "axles"), rim_nose=V(10 * IN, "obs", "rim_nose"), nose_top=Q((2.420, 0.0, 0.340)), nose_angle=P_(101.0, "gear_angle"), pedal=P_(7.0, "steer"),
        nose_bay=Q((0.780, 3.100, 0.260, 0.060)), nose_split=P_(2.200), nose_deep=P_(0.42), nose_door_open=P_(86.0)),
    power=dict(kind="jet"), materials=dict(frame_metal=((0.50, 0.51, 0.53), 0.75, 0.36), bucket_metal=((0.46, 0.44, 0.42), 1.0, 0.20)),
    interior=dict(floor=P_(0.470), nose_floor=P_(0.985), step=P_(2.820), crew=Q((2.780, 0.440)), seats=Q([(6.25, 0.60, 1.0), (7.45, 0.60, -1.0), (10.05, 0.60, -1.0)]), panel=Q((2.360, 0.980, 1.480)), shield=Q((1.980, 2.390, 1.500)), rear=P_(13.10), pedestal=Q((2.800, 0.860, 0.440, 0.560)), strip=Q((2.370, 0.380, 1.545)), overhead=Q((3.050, 0.480, 0.520)), overhead_drop=P_(0.125), divider=P_(3.45)),
    lamps=dict(beacon=Q((8.780,)), belly=Q((13.700, 0.0)), taxi=Q((0.085, 0.060, 0.62)), inspection=Q((8.900, 0.720)), tail_lens=P_(23.930)),
    details=dict(vhf=Q([(6.420, 0.420, 0.300)]), blades=Q([(7.120, 0.200, 0.100), (5.550, 0.080, 0.080)]), pucks=Q([(4.30, 0.20, 0.13, 0.030), (7.800, 0.55, 0.26, 0.045)]), side_blade=Q([(16.40, 0.180, 0.220)]), belly_blade=Q([(8.120, 0.400, 0.230), (21.180, 0.380, 0.260)]), belly_small=Q([(4.60, 0.09, 0.08), (5.80, 0.09, 0.08)]),
                 pitots=Q((1.250, 0.330)), standby=Q((1.780, 0.980)), vane=Q((1.780, 1.200)), statics=Q((1.780, 0.720)), ice=Q((1.600, 0.300)), outflow=Q((2.420, 0.560, 0.26, 0.24)), grille=Q((2.840, 0.560, 0.115)), exchanger=Q((18.70, 0.820, 0.140, 0.140)), apu=Q((21.35, 1.180, 0.125)), louvre=Q((17.80, 0.640)),
                 wipers=Q((0.130, 0.420, 0.300)), wicks=Q([(8.90, 9.60, 10.25), (3.35, 3.75, 4.10)]), joints=Q((0.780, 4.900, 13.10, 16.90, 19.90))),
    livery=dict(exclude=[]), budget=dict(bytes=3_500_000),
)
