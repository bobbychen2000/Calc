"""Numbers of the Gulfstream G-IV-SP (designator GLF4).  Metres, degrees; LEVEL axes: x = 0 at the nose tip, + aft, y + starboard, z = height above the keel of the cylindrical cabin (its crown is at
2.388); parked, the main tyres stand at z = -1.689 and the aircraft is 1.56 deg nose-down.  Evidence: facts.json / FACTS.md.

How the tables tagged inf came about (facts.json `lines`, `drawn`, `wing_plan`, `place`):
  lines   crown, keel and breadth of the body are drafted: a conic at each end, cubics between a few nodes (station, height, slope): conic() of types/e55p/params.py, fair() of lib/params.py
  drawn   outlines are constructions: straight sides (x, z, slope in half degrees), corner radii, ellipses, printed door and window sizes
  place   fittings: estimated from NASA's drawings of the G-III and photographs of the type, rounded to 10 mm
Their few numbers were chosen so that the finished shape lies on NASA's published three-views of the G-III, lengthened by the printed fuselage plugs (FACTS.md section 7)."""
import math

from lib.params import Tab, TypeParams, V, fair, sides, type_module

IN, FT = 0.0254, 0.3048
_J = type_module("e55p", "params")
conic, line, corner = _J.conic, _J.line, _J.corner
L = lambda rows, fact="lines": Tab(rows, "inf", fact)                  # drafted line
D = lambda rows, fact="drawn": Tab(rows, "inf", fact)                  # constructed outline
P_ = lambda v, fact="place": V(v, "inf", fact)                         # place or size of a fitting
Q = lambda rows, fact="place": Tab(rows, "inf", fact)

# ---- body: a cylinder of 2.388 m with a drooped nose, the windshield's base at WS, a rising tail cone
TIP, END, CREST, R, WS = 0.800, 24.330, 2.388, 1.194, 1.820
CROWN = conic((0.0, TIP), (0.50, 1.214, 23.0), 1.1)[:-1] + corner(((0.50, 1.214, 23.0), (1.10, 1.452, 19.0), (WS, 1.685, 16.5)),
        ((WS, 1.685, 35.0), (2.46, 2.128, 32.0), (3.00, 2.322, 11.5), (3.90, CREST, 0.0), (14.60, CREST, 0.0), (16.60, 2.320, -3.0), (19.40, 2.150, -5.0), (22.40, 1.842, -6.4), (23.98, 1.650, -7.5)), step=0.2) \
        + tuple(reversed(conic((END, 1.490), (23.98, 1.650, -7.5), 1.8)))[1:]
KEEL = line(((0.0, TIP), 1.0), ((0.50, 0.426, -18.0), (1.00, 0.288, -13.0), (2.00, 0.134, -6.0), (3.20, 0.040, -3.0), (4.90, 0.0, 0.0), (16.40, 0.0, 0.0), (18.60, 0.050, 4.0), (20.20, 0.262, 12.5), (21.60, 0.625, 14.6), (23.90, 1.232, 15.0)), ((END, 1.490), 0.9), step=0.2)
BREADTH = line(((0.0, 0.0), 0.9), ((0.60, 0.336, 23.5), (1.50, 0.682, 18.0), (2.60, 0.968, 11.0), (3.80, 1.146, 5.5), (5.00, R, 0.0), (17.40, R, 0.0), (19.40, 1.132, -3.8), (21.40, 0.960, -7.0), (22.90, 0.680, -14.0), (23.98, 0.330, -20.0)), ((END, 0.0), 0.9), step=0.2)

# ---- wing: both edges straight; the leading edge from the printed quarter-chord sweep of the family, place from the printed mean-chord station
Y_TIP, LE0, SWEEP, TE0, TE_SWEEP = 11.280, 8.700, 30.30, 14.520, 13.05
x_le = lambda y: LE0 + y * math.tan(math.radians(SWEEP))
x_te = lambda y: TE0 + y * math.tan(math.radians(TE_SWEEP))
rise = lambda y: -0.105 + y * math.tan(math.radians(2.4))
station = lambda y: (y, x_le(y), x_te(y) - x_le(y), rise(y), 2.0 - 3.5 * y / Y_TIP)
CENTRE = (0.0, 9.10, x_te(0.0) - 9.10, rise(0.0) + 0.30, 2.0)          # inboard of the body's side the wing climbs into the fairing: straight on, its nose would stand out under the belly

# ---- tail: fin leading edge, trailing edge straight (x, z, deg)
FIN_LE, FIN_TE = (21.50, 4.100, 48.5), (24.80, 3.290, 66.5)
on = lambda l_, z: l_[0] + (z - l_[1]) / math.tan(math.radians(l_[2]))
fin_row = lambda z: (z, on(FIN_LE, z), on(FIN_TE, z) - on(FIN_LE, z), 0.0, 0.0)

# ---- printed: door 36 x 62 in, twelve oval windows 19 x 26 in
DOOR, WIN = Tab((36.0 * IN, 62.0 * IN), "obs", "door_size"), Tab((26.0 * IN, 19.0 * IN), "obs", "window_size")
DOOR_X, DOOR_Z = 3.590, 0.550

P = TypeParams(
    icao="GLF4", cls="jet", facts="facts.json", name="Gulfstream G-IV-SP",
    dims=dict(length=V(88 * FT + 4 * IN, "obs", "length"), span=V(77 * FT + 10 * IN, "obs", "span"), height=V(24 * FT + 5.125 * IN, "obs", "height"), track=V(13 * FT + 8 * IN, "obs", "track"), wheelbase=V(38 * FT + 1.25 * IN, "obs", "wheelbase"), tail_span=V(32 * FT, "obs", "tail_span")),
    attitude=dict(pitch=V(-1.56, "inf", "pitch"), x0=P_(13.970, "gear_place"), z0=P_(-1.689, "pitch"), sink=V(0.0, "inf", "pitch")),
    body=dict(crown=L(CROWN), keel=L(KEEL), half=L(BREADTH), zmw=L(((0.0, TIP), (0.25, 0.800), (0.50, 0.815), (1.0, 0.850), (1.82, 0.925), (2.60, 1.120), (3.40, R), (16.4, R), (18.6, 1.200), (20.2, 1.240), (21.6, 1.330), (23.0, 1.440), (END, 1.490))),
              n_top=V(2.0, "inf", "section"), n_bot=V(2.0, "inf", "section"), ends=("tip", "tip")),
    nacelle=dict(
        lip_p=Q((14.300, 2.200, 1.735)), exit_p=Q((19.900, 2.160, 1.690)), stations=L([(0.170, 0.665), (0.55, 0.740), (1.15, 0.788), (1.90, 0.798), (2.80, 0.768), (3.70, 0.700), (4.60, 0.612), (5.20, 0.555), (5.60, 0.530)], "nacelle"),
        squash=L([(0.170, 1.0, 1.0, 1.0, 2.0), (1.15, 1.0, 1.0, 1.05, 2.05), (2.80, 1.0, 1.0, 1.05, 2.05), (4.60, 1.0, 1.0, 1.0, 2.0), (5.60, 1.0, 1.0, 1.0, 2.0)], "nacelle"),
        lip=Q((0.606, 0.545, 0.170, 0.130), "nacelle"), fan_x=P_(0.82, "nacelle"), fan_dia=V(44.0 * IN, "obs", "fan_dia"), blades=V(22, "inf", "fan_blades"), hub=P_(0.300, "nacelle"), spinner=P_(0.50, "nacelle"),
        nozzle=Q((5.38, 5.60, 0.36, 0.505, 0.20, 0.55), "nacelle"), joints=Q((0.70, 3.55, 4.75), "nacelle"), step=P_(0.100, "nacelle"), around=P_(72, "nacelle"), scoop=Q((3.30, 200.0, 0.30, 0.16, 0.055)), drain=Q((2.10, 180.0, 0.09, 0.016, 0.110)),
        pylon=Q((15.050, 5.450, 4.700, 0.330, 1.560, 1.640, -5.0, 0.070))),
    glazing=dict(
        # two windshield panes and one side window on each side; level top lines, base lines that fall 1.5 to 2.5 deg aft, the posts between them lean 41 deg
        frame=D(sides((2.60, 1.618, -1.5), (3.330, 1.90, 83.0), (2.90, 2.190, -2.0), (2.40, 2.205, 0.0), (1.50, 1.90, 90.0))), frame_r=D((0.050, 0.060, 0.40, 0.0, 0.0)), frame_front=P_(1.772, "drawn"),
        shield=D(sides((2.30, 1.680, -2.5), (2.655, 1.900, 41.0), (2.50, 2.150, 0.0), (1.50, 1.90, 90.0))), shield_r=D((0.050, 0.060, 0.0, 0.0)), post=P_(0.055), post_r=P_(0.045),
        crew=D(sides((2.90, 1.665, 0.0), (3.262, 1.90, 83.0), (3.10, 2.145, -2.0), (2.785, 1.900, 41.0))), crew_r=D((0.050, 0.060, 0.090, 0.050)), seal=P_(0.024),
        cabin_x=Q((6.180, 7.435, 8.690, 9.945, 11.200, 12.460)), cabin_z=P_(1.325), window=WIN, ring=P_(0.022)),
    doors=dict(size=DOOR, outline=D(((DOOR_X, DOOR_Z), (DOOR_X + DOOR[0], DOOR_Z), (DOOR_X + DOOR[0], DOOR_Z + DOOR[1]), (DOOR_X, DOOR_Z + DOOR[1]))), r=D((0.09, 0.09, 0.09, 0.09)), handle=Q([(4.05, 1.300, 0.24)]),
               baggage=D(sides((15.70, 0.600, 0.0), (16.05, 1.00, 90.0), (15.70, 1.420, 0.0), (15.33, 1.00, 90.0))), baggage_r=P_(0.08), exits=Q((9.945, 11.200)), exit_size=Q((0.44, 0.36, 0.20)), radome=Q((0.620, 6.0))),
    wing=dict(
        stations=Tab([CENTRE, *(station(y) for y in (1.15, 3.0, 6.0, 9.0, Y_TIP))], "inf", "wing_plan"), sections=L([(0.0, 0.012, 0.118), (4.0, 0.016, 0.105), (Y_TIP, 0.018, 0.095)], "section"),
        fairing_keel=L(fair((8.20, 0.420, -42.0), (8.90, -0.010, -31.0), (9.55, -0.310, -17.0), (10.30, -0.450, -5.5), (11.10, -0.487, 0.0), (12.90, -0.478, 0.6), (14.90, -0.372, 5.6), (17.40, -0.120, 6.0), (19.40, 0.170, 11.0), (21.40, 0.700, 16.0), step=0.15)),
        fairing_half=L(fair((8.20, 0.100, 50.0), (8.95, 0.720, 30.0), (9.80, 1.120, 18.0), (11.00, 1.350, 4.0), (12.50, 1.430, 3.0), (14.00, 1.490, 0.0), (15.50, 1.260, -14.0), (17.00, 0.920, -12.0), (19.00, 0.520, -10.0), (21.40, 0.120, -9.0), step=0.15)), fairing_mid=L(((8.20, 0.640), (8.95, 0.340), (9.80, 0.120), (11.2, 0.050), (14.4, 0.080), (16.4, 0.300), (19.0, 0.760), (21.4, 1.340))), fairing_top=P_(0.570, "lines"), fairing_belly=P_(2.80, "lines"), fairing_blend=P_(0.200, "lines"),
        flap=Q((1.640, 7.935)), flap_lo=Q((0.850, 0.775)), flap_lip=Q((0.890, 0.868)), travel=P_(0.240), flap_max=V(39.0, "obs", "flap_range"), flap_set=Tab((0, 10, 20, 39), "obs", "flap_stops"), tracks=Q([(3.05, 0.64, 0.985, 0.120, 0.060), (5.20, 0.62, 0.985, 0.110, 0.056), (7.35, 0.60, 0.985, 0.100, 0.052)]),
        gap=P_(0.014), y_aileron=Q((7.935, 10.420)), xh_aileron=P_(0.780), aileron_range=Tab((-10.0, 10.0), "obs", "aileron_range"), aileron_tab=Q((8.05, 9.05, 0.930)), aileron_tab_range=Tab((-15.0, 15.0), "obs", "aileron_tab"),
        spoiler=Q((2.65, 7.45, 0.690, 0.812)), spoiler_open=V(55.0, "obs", "spoiler"), edge=Q((1.95, 10.880, 0.150, 0.120)), light=Q((1.500, 1.830, 0.150, 0.130)), light_r=Q((1.665, 0.085)), lens=Q((10.930, 11.260, 0.110, 0.085)), lamps=Q((11.000, 11.130, 11.205)),
        winglet=Q((1.530, 16.0, 0.210)),
        winglet_rows=D(((0.0, 0.0, 1.846), (0.10, 0.160, 1.700), (0.20, 0.470, 1.405), (0.30, 0.740, 1.150), (0.45, 0.970, 0.930), (0.80, 1.250, 0.740), (1.25, 1.550, 0.615), (1.70, 1.860, 0.500))),
        root=Q([(0.0, 0.080, 0.080), (0.10, 0.120, 0.100), (0.45, 0.120, 0.060), (0.80, 0.110, 0.050), (1.0, 0.090, 0.040)]), root_height=Q([(0.0, 0.080, 0.080), (0.10, 0.100, 0.070), (0.45, 0.100, 0.050), (0.80, 0.090, 0.045), (1.0, 0.080, 0.040)]), root_tail=P_(0.60),
        ribs=Q((3.2, 5.4, 7.93, 10.45)), spars=Q((0.14, 0.655)), generators=Q((5.2, 11.0, 0.270, 26.0)), vent=Q((14.75, 10.35))),
    tail=dict(
        fin=D([fin_row(1.60), fin_row(2.90), fin_row(5.060)]), t_fin=Q(((1.60, 0.110), (5.06, 0.100)), "section"), gap=P_(0.016), rudder_gap=P_(0.034), z_rudder=Q((1.820, 4.836)), rudder_foot=D(((22.980, 1.870), (23.020, 1.820), (24.093, 1.665), (24.200, 1.910))), xh_rudder=Q((0.755, 0.722)), rudder_range=Tab((-22.0, 22.0), "obs", "rudder_range"), root=Q((0.090, 0.100)),
        dorsal=D(fair((15.30, 2.360, 3.0), (17.00, 2.520, 5.0), (19.40, 2.735, 5.5), (20.20, 2.870, 17.0), (20.62, 3.107, 48.5), step=0.25)), dorsal_half=Q([(15.30, 0.012), (18.00, 0.050), (20.62, 0.150)]),
        stab=D([(0.0, 22.750, 2.720, 5.190, -2.0), (4.450, 25.776, 1.100, 5.190, -2.0)]), t_stab=Q((0.100, 0.090), "section"), stab_tip=Q((0.427, 0.55, 0.0)), y_elevator=Q((0.192, 4.450)), xh_elevator=Q((0.690, 0.700)), horn=Q((4.200, 0.500)),
        elevator_range=Tab((-24.0, 13.0), "obs", "elevator_range"), elevator_tab=Q((1.050, 3.900, 0.930)), elevator_tab_range=Tab((-8.0, 22.0), "obs", "elevator_tab"), edge=Q((0.250, 4.300, 0.110, 0.090)),
        bullet_crown=D(conic((22.300, 5.020), (22.85, 5.390, 12.0), 1.6, 8)[:-1] + fair((22.85, 5.390, 12.0), (23.70, 5.462, 0.0), (24.60, 5.430, -4.0), (25.60, 5.310, -8.5), step=0.15) + tuple(reversed(conic((26.050, 5.190), (25.60, 5.310, -8.5), 1.0, 8)))[1:]),
        bullet_keel=D(conic((22.300, 5.020), (22.75, 4.930, -5.0), 1.0, 8)[:-1] + fair((22.75, 4.930, -5.0), (23.60, 4.900, 0.0), (24.90, 4.920, 1.5), (25.60, 5.010, 13.0), step=0.15) + tuple(reversed(conic((26.050, 5.190), (25.60, 5.010, 13.0), 1.0, 8)))[1:]),
        bullet_half=D(conic((22.300, 0.0), (22.80, 0.138, 5.0), 1.0, 8)[:-1] + fair((22.80, 0.138, 5.0), (23.60, 0.176, 0.0), (24.70, 0.156, -2.5), (25.60, 0.080, -7.0), step=0.15) + tuple(reversed(conic((26.050, 0.0), (25.60, 0.080, -7.0), 1.0, 8)))[1:]), bullet_gap=Q((22.980, 0.014))),
    gear=dict(
        main=Q((13.970, 2.083), "gear_place"), twin=P_(0.500, "twin"), tyre_main=P_(33.5 * IN, "tyre_main"), width_main=P_(9.0 * IN, "tyre_main"), axle_main=V(0.397, "inf", "axles"), rim_main=V(18 * IN, "obs", "rim_main"), trunnion=Q((13.930, 1.900, -0.045)), leg_r=P_(0.066), main_angle=P_(-104.0, "gear_angle"),
        trough=D(sides((13.90, 1.235, 0.0), (14.045, 1.80, 90.0), (13.90, 2.010, 0.0), (13.600, 1.80, 90.0))), leg_door=D(sides((13.90, 1.240, 0.0), (14.040, 1.80, 90.0), (13.90, 1.905, 0.0), (13.605, 1.80, 90.0))), leg_door_r=D((0.03, 0.05, 0.05, 0.03)), bay=D(sides((13.90, 0.050, 0.0), (14.440, 0.60, 90.0), (13.90, 1.215, 0.0), (13.480, 0.60, 90.0))), bay_r=P_(0.10), bay_deep=Q((0.47, 0.16)), door_open=P_(80.0), brace=Q((13.930, 0.980, -0.060, 0.560, 0.690, 0.620)),
        nose=P_(2.356, "gear_place"), nose_twin=P_(0.340, "twin"), tyre_nose=P_(20.7 * IN, "tyre_nose"), width_nose=P_(7.05 * IN, "tyre_nose"), axle_nose=V(0.250, "inf", "axles"), rim_nose=V(10 * IN, "obs", "rim_nose"), nose_top=Q((2.420, 0.0, 0.340)), nose_angle=P_(101.0, "gear_angle"), pedal=P_(7.0, "steer"),
        nose_bay=Q((0.700, 2.760, 0.300, 0.060)), nose_split=P_(1.640), nose_deep=P_(0.42), nose_door_open=P_(86.0)),
    power=dict(kind="jet"),
    interior=dict(floor=P_(0.470), nose_floor=P_(0.985), step=P_(2.820), crew=Q((2.720, 0.440)), seats=Q([(6.25, 0.60, 1.0), (7.45, 0.60, -1.0), (10.05, 0.60, -1.0)]), panel=Q((2.300, 0.980, 1.560)), shield=Q((1.900, 2.330, 1.590)), rear=P_(13.10), pedestal=Q((2.750, 0.860, 0.440, 0.600)), strip=Q((2.310, 0.380, 1.640)), overhead=Q((3.000, 0.480, 0.520)), overhead_drop=P_(0.125), divider=P_(3.45)),
    lamps=dict(beacon=Q((24.35,)), belly=Q((13.10, 0.0)), tail=Q((24.322, 1.490)), taxi=Q((0.085, 0.052, 0.62)), inspection=Q((8.900, 0.720))),
    details=dict(vhf=Q([(7.10, 0.420, 0.260)]), blades=Q([(5.10, 0.060, 0.09)]), pucks=Q([(4.75, 0.34, 0.20, 0.040), (5.75, 0.34, 0.20, 0.040), (9.60, 0.52, 0.30, 0.070)]), belly_blade=Q([(8.30, 0.400, 0.230), (15.45, 0.400, 0.230)]), belly_small=Q([(4.60, 0.09, 0.08), (5.80, 0.09, 0.08)]),
                 pitots=Q((1.250, 0.330)), standby=Q((1.780, 1.080)), vane=Q((1.780, 1.330)), statics=Q((1.780, 0.820)), ice=Q((1.480, 0.500)), outflow=Q((2.420, 0.560, 0.26, 0.24)), grille=Q((2.840, 0.560, 0.115)), exchanger=Q((18.10, 0.930, 0.230, 0.125)), apu=Q((21.35, 1.180, 0.125)), louvre=Q((17.30, 0.900)),
                 stinger=Q((24.300, 1.500, 0.42, 0.030)), wicks=Q([(8.70, 9.60, 10.30), (2.2, 3.2, 4.1)]), joints=Q((0.620, 4.900, 13.10, 16.90, 19.90))),
    livery=dict(exclude=[]), budget=dict(bytes=3_000_000),
)
