"""Numbers of the Embraer Phenom 300 (EMB-505, designator E55P).  Metres, degrees; LEVEL axes: x = 0 at the nose tip, + aft, y + starboard, z = height with the cabin's lowest line at 0.83 and
its highest at 2.567 (cabin 1.74 m deep); parked, the main tyres stand at z = -0.34 and the aircraft is 2 deg nose-down.  Evidence: facts.json / FACTS.md.

How the tables tagged inf came about (facts.json `lines`, `drawn`, `wing_plan`, `place`):
  lines   crown, keel and breadth of the body are drafted: a conic at each end, cubics between a few nodes (station, height, slope): conic() below, fair() of lib/params.py
  drawn   outlines are constructions: straight sides (x, z, slope in half degrees), corner radii, ellipses
  place   fittings: estimated from the published views and photographs of the type, rounded to 10 mm
Their few numbers were chosen so that the finished shape lies on the published views (FACTS.md section 7 says how far it stays off); no table holds points read from a picture.
gear.* points marked 'parked' are in parked axes, all others level."""
import math

from lib.params import Tab, TypeParams, V, bends, fair, sides

IN = 0.0254
L = lambda rows, fact="lines": Tab(rows, "inf", fact)                  # drafted line
D = lambda rows, fact="drawn": Tab(rows, "inf", fact)                  # constructed outline
P_ = lambda v, fact="place": V(v, "inf", fact)                         # place or size of a fitting
Q = lambda rows, fact="place": Tab(rows, "inf", fact)


def conic(tip, end, w=1.0, n=14):
    """A conic from a body's tip, which it leaves square to the axis, to the node end = (x, value, slope in degrees); w = shape factor (under 1 flat, over 1 full).  -> ((x, value), ...) from tip to end"""
    (x0, a), (x1, b, s) = tip, end
    c = b + (x0 - x1) * math.tan(math.radians(s))                      # where the end's tangent meets the tip's
    out = []
    for i in range(n + 1):
        t = (i / n) ** 1.3
        d = (1 - t) ** 2 + 2 * w * t * (1 - t) + t * t
        out.append((((1 - t) ** 2 * x0 + 2 * w * t * (1 - t) * x0 + t * t * x1) / d, ((1 - t) ** 2 * a + 2 * w * t * (1 - t) * c + t * t * b) / d))
    return tuple(out)


def line(nose, nodes, tail=None, step=0.12):
    """Control line of a body: conic at the nose (tip, shape factor), fair() through the nodes, conic at the tail."""
    a, f = conic(nose[0], nodes[0], nose[1]), fair(*nodes, step=step)
    b = tuple(reversed(conic(tail[0], nodes[-1], tail[1]))) if tail else ()
    return a[:-1] + f + b[1:]


def corner(front, rear, step=0.12):
    """Two fair pieces that meet at a corner."""
    return fair(*front, step=step)[:-1] + fair(*rear, step=step)


# ---- body: tip and end of the tail cone, the cabin's constant part, the windshield's base
TIP, END, CREST, FLOOR, HALF, MID, WS = 1.080, 14.270, 2.567, 0.830, 0.846, 1.560, 1.905
CROWN = conic((0.0, TIP), (0.55, 1.478, 21.0), 1.55)[:-1] + corner(((0.55, 1.478, 21.0), (1.20, 1.716, 19.0), (WS, 1.938, 16.5)),
        ((WS, 1.938, 36.0), (2.45, 2.302, 29.5), (2.95, 2.500, 14.0), (3.50, CREST, 0.0), (9.00, CREST, 0.0), (11.0, 2.500, -3.5), (13.0, 2.370, -5.0), (13.95, 2.245, -11.5))) \
        + tuple(reversed(conic((END, 2.030), (13.95, 2.245, -11.5), 2.2)))[1:]
KEEL = line(((0.0, TIP), 1.25), ((0.55, 0.884, -2.0), (2.20, 0.850, -1.0), (3.40, FLOOR, 0.0), (9.40, FLOOR, 0.0), (11.2, 1.010, 9.0), (12.6, 1.266, 10.5), (13.5, 1.488, 17.0), (13.95, 1.668, 29.0)), ((END, 2.030), 0.90))
BREADTH = line(((0.0, 0.0), 1.0), ((1.0, 0.569, 14.5), (2.0, 0.755, 7.5), (3.35, HALF, 0.0), (8.10, HALF, 0.0), (9.30, 0.815, -3.5), (10.3, 0.725, -6.5), (11.6, 0.565, -9.0), (13.0, 0.310, -11.5), (13.95, 0.115, -11.5)), ((END, 0.0), 1.0))

# ---- wing: straight leading edge at the printed sweep, trailing edge unswept inboard of the break; dihedral growing outboard in even steps
LE0, SWEEP, TE_IN, Y_BREAK, TE_SWEEP, Y_TIP = 5.350, V(27.3, "obs", "sweep"), 8.850, 2.800, 16.0, 7.690
x_le = lambda y: LE0 + y * math.tan(math.radians(SWEEP))
x_te = lambda y: TE_IN + max(y - Y_BREAK, 0.0) * math.tan(math.radians(TE_SWEEP))
rise = lambda y: 0.776 + 0.0665 * y + 0.0033 * y * y                   # 3.8 deg at the centre, 6.6 deg at the tip
twist = lambda y: 1.5 - 3.0 * y / Y_TIP
station = lambda y: (y, x_le(y), x_te(y) - x_le(y), rise(y), twist(y))

# ---- tail: fin leading edge, rudder hinge and trailing edge are straight lines (x, z, deg)
FIN_LE, FIN_TE = (12.54, 3.320, 49.0), (14.56, 3.000, 67.5)
on = lambda l_, z: l_[0] + (z - l_[1]) / math.tan(math.radians(l_[2]))
fin_row = lambda z: (z, on(FIN_LE, z), on(FIN_TE, z) - on(FIN_LE, z), 0.0, 0.0)
CAP = 3.940                                                            # above it the fixed cap over the rudder, below the bullet

WINDOW = lambda x: (x, 2.010, 0.180, 0.195, 0.130)                      # middle, half width, half height, corner radius

P = TypeParams(
    icao="E55P", cls="jet", facts="facts.json", name="Embraer Phenom 300",
    dims=dict(length=V(15.64, "obs", "length"), span=V(15.91, "obs", "span"), height=V(5.10, "obs", "height"), track=V(2.85, "inf", "track"), wheelbase=V(20.5 * 0.3048, "obs", "wheelbase"), tail_span=V(5.97, "obs", "tail_span")),
    attitude=dict(pitch=V(-2.0, "inf", "pitch"), x0=P_(8.06, "gear_place"), z0=P_(-0.34, "pitch"), sink=V(0.0, "inf", "pitch")),
    body=dict(crown=L(CROWN), keel=L(KEEL), half=L(BREADTH), zmw=L(((0.0, TIP), (0.25, 1.110), (0.55, 1.160), (1.2, 1.290), (2.0, 1.450), (2.8, 1.545), (3.4, MID), (9.4, MID), (11.2, 1.700), (12.6, 1.780), (13.9, 1.930), (END, 2.030))),
              n_top=V(2.0, "inf", "section"), n_bot=V(2.05, "inf", "section"), ends=("tip", "tip")),
    # wing-to-body fairing: its own keel, half breadth and the heights of its section ellipse (middle, reach upward); blend = radius with which it runs into the hull
    nacelle=dict(  # of the right engine: lip and nozzle centre, outer radius and shares of width, upper, lower height, exponent
        lip_p=Q((9.030, 1.500, 2.235)), exit_p=Q((11.750, 1.455, 2.060)), stations=L([(0.165, 0.388), (0.45, 0.432), (0.80, 0.445), (1.20, 0.432), (1.60, 0.392), (2.00, 0.326), (2.40, 0.258), (2.72, 0.212)], "nacelle"),
        squash=L([(0.165, 1.0, 1.05, 1.06, 2.05), (0.45, 1.0, 1.04, 1.12, 2.10), (0.80, 1.0, 1.04, 1.14, 2.12), (1.20, 1.0, 1.07, 1.10, 2.10), (1.60, 1.0, 1.10, 1.06, 2.05), (2.00, 1.0, 1.07, 1.02, 2.0), (2.72, 1.0, 1.0, 1.0, 2.0)], "nacelle"),
        lip=Q((0.332, 0.290, 0.165, 0.110), "nacelle"), fan_x=P_(0.46, "nacelle"), fan_dia=P_(0.612, "nacelle"), blades=V(24, "inf", "fan_blades"), hub=P_(0.335, "nacelle"), spinner=P_(0.42, "nacelle"),
        fan_kw=dict(blade="fan_blade", metal="titanium", edge=P_(0.007, "nacelle")),
        nozzle=Q((2.56, 2.72, 0.135, 0.196, 0.075, 0.26), "nacelle"), joints=Q((0.62, 1.98), "nacelle"),
        mixer=Q((2.500, 2.615, 0.150, 0.186, 0.112, 12), "nacelle"),              # start, end behind the lip, radii: tube, crest, valley; lobes
        cowl_dots=Q([(0.195, 0.195, 0.0, 360.0, 0.055), (0.590, 0.590, 0.0, 360.0, 0.055), (0.650, 0.650, 0.0, 360.0, 0.055), (1.950, 1.950, 0.0, 360.0, 0.055), (2.010, 2.010, 0.0, 360.0, 0.055)]), scoop=Q((0.40, 180.0, 0.20, 0.15, 0.045)), drain=Q((0.62, 180.0, 0.05, 0.010, 0.060)),
        pylon=Q((9.36, 2.34, 2.24, 0.235, 2.170, 2.165, -6.0, 0.045))),
    glazing=dict(
        # flight deck, side view: riveted frame round four panes; level base and top lines, the posts between windshield and side windows lean 50 deg
        frame=D(sides((2.40, 1.950, 0.0), (3.250, 2.100, 90.0), (3.00, 2.330, -11.0), (2.40, 2.350, 0.0), (1.70, 2.100, 90.0))), frame_r=D((0.140, 0.170, 0.30, 0.0, 0.0)),
        joint=Q((2.632, 2.140, 49.0)), joint_z=Q((1.952, 2.344)),
        shield=D(sides((2.20, 1.990, 0.0), (2.535, 2.150, 50.0), (2.30, 2.312, 0.0), (1.70, 2.100, 90.0))), shield_r=D((0.018, 0.018, 0.0, 0.0)), post=P_(0.072), post_r=P_(0.050),
        crew=D(sides((2.80, 1.990, 0.0), (3.200, 2.100, 90.0), (2.95, 2.290, -10.0), (2.720, 2.130, 48.0))), crew_r=D((0.105, 0.130, 0.040, 0.045)), seal=P_(0.012),
        cabin=D([WINDOW(x) for x in (5.17, 5.83, 6.49, 7.21, 8.28)]), galley=D(WINDOW(4.45)), ring=P_(0.014)),
    doors=dict(outline=D(sides((4.45, 1.010, 0.0), (4.825, 1.60, 90.0), (4.45, 2.465, 0.0), (4.085, 1.60, 90.0))), r=D((0.100, 0.060, 0.060, 0.100)), handle=Q([(4.50, 1.700, 0.20), (4.60, 1.290, 0.26)]),
               exit=D(sides((7.21, 1.640, 0.0), (7.475, 1.90, 90.0), (7.21, 2.300, 0.0), (6.945, 1.90, 90.0))), exit_r=P_(0.11), baggage=D(sides((1.20, 1.160, 0.0), (1.520, 1.30, 90.0), (1.20, 1.668, 18.0), (0.880, 1.30, 90.0))), baggage_r=P_(0.060), latch=Q([(1.05, 1.245, 0.060), (1.36, 1.245, 0.060)]),
               radome=Q((0.500, 4.0)), aft=D(sides((10.6, 1.080, 0.0), (10.95, 1.30, 90.0), (10.6, 1.560, 0.0), (10.20, 1.30, 90.0))), aft_r=P_(0.06)),
    wing=dict(
        sweep=SWEEP, stations=Tab([station(y) for y in (0.0, 1.2, 2.0, Y_BREAK, 3.6, 4.4, 5.2, 6.0, 6.8, Y_TIP)], "inf", "wing_plan"), sections=L([(0.0, 0.016, 0.135), (2.8, 0.018, 0.118), (Y_TIP, 0.018, 0.100)], "section"),
        fairing_keel=L(fair((3.30, 1.000, -9.5), (4.10, 0.856, -10.5), (5.40, 0.612, -10.0), (6.60, 0.420, -7.0), (7.45, 0.352, 0.0), (8.25, 0.352, 0.5), (9.00, 0.432, 12.0), (10.0, 0.685, 17.0), (11.0, 1.000, 18.0), (12.0, 1.330, 18.5), step=0.12)),
        fairing_half=L(fair((3.30, 0.120, 25.0), (4.40, 0.560, 18.0), (5.60, 0.880, 10.0), (6.70, 0.985, 0.0), (8.40, 0.985, 0.0), (9.40, 0.880, -11.0), (10.5, 0.620, -14.5), (12.0, 0.220, -15.0), step=0.12)), fairing_mid=L(((3.30, 1.330), (4.40, 1.130), (5.60, 0.930), (6.60, 0.810), (8.40, 0.800), (9.60, 0.930), (10.6, 1.180), (12.0, 1.560))), fairing_top=P_(0.580, "lines"), fairing_blend=P_(0.240, "lines"), fairing_clean=P_(1, "lines"),
        flap_in=Q((1.260, 2.740)), flap_out=Q((2.900, 5.255)), lo_in=P_(0.770), lip_in=Q((0.903, 0.868)), lo_out=P_(0.700), lip_out=P_(0.845), vane=P_(0.055), travel_in=P_(0.200), travel_out=P_(0.190),
        flap_max_in=V(25.0, "obs", "flap_in"), flap_set_in=Tab((0, 7.8, 25.0), "obs", "flap_in_set"), flap_max=V(26.0, "obs", "flap_out"), flap_set=Tab((0, 8, 26), "obs", "flap_out_set"), tracks=Q([(1.95, 0.66, 0.985, 0.090, 0.042), (3.45, 0.58, 0.985, 0.085, 0.040), (4.75, 0.58, 0.985, 0.078, 0.038)]),
        gap=P_(0.010), y_aileron=Q((5.255, 7.440)), xh_aileron=P_(0.770), aileron_range=Tab((-25.0, 15.0), "obs", "aileron_range"), aileron_tab=Q((5.40, 6.20, 0.905)), aileron_tab_range=Tab((-18.0, 18.0), "obs", "aileron_tab"),
        spoiler=Q((3.05, 5.10, 0.655, 0.790)), spoiler_open=P_(45.0, "spoiler"), edge=Q((1.330, 7.440, 0.075, 0.060)), lens=Q((7.480, 7.675, 0.095, 0.070)), lamps=Q((7.525, 7.620)),
        winglet=Q((0.865, 9.0, 0.170)),
        # along the winglet's own length from the wing tip: how far the leading edge lies aft of the wing tip's, and the chord
        winglet_rows=D(((0.0, 0.0, 0.933), (0.06, 0.055, 0.885), (0.14, 0.160, 0.745), (0.22, 0.300, 0.630), (0.35, 0.560, 0.450), (0.48, 0.780, 0.340), (0.70, 1.000, 0.262), (0.95, 1.195, 0.205))), root=Q([(0.0, 0.200, 0.200), (0.10, 0.210, 0.160), (0.45, 0.210, 0.080), (0.80, 0.170, 0.060), (1.0, 0.130, 0.050)]), root_height=Q([(0.0, 0.330, 0.090), (0.10, 0.330, 0.070), (0.45, 0.300, 0.050), (0.80, 0.240, 0.045), (1.0, 0.170, 0.040)]), root_tail=P_(0.45),
        ribs=Q((2.820, 5.255)), spars=Q((0.16, 0.62)), cap=Q((7.900, 4.420)), seal=Q((1.311, 0.038))),
    tail=dict(
        fin=D([fin_row(2.10), fin_row(3.10), fin_row(3.55), (3.72, on(FIN_LE, 3.72) + 0.006, on(FIN_TE, 3.72) - on(FIN_LE, 3.72) - 0.006, 0.0, 0.0), (3.85, 13.040, on(FIN_TE, 3.85) - 13.040, 0.0, 0.0), (CAP - 0.004, 13.076, on(FIN_TE, CAP) - 13.076, 0.0, 0.0),
               (CAP, 13.076, 2.108, 0.0, 0.0), (4.200, 13.112, 2.092, 0.0, 0.0)]), t_fin=Q(((2.10, 0.105), (3.90, 0.115), (CAP, 0.118), (4.20, 0.125)), "section"), gap=P_(0.014), rudder_gap=P_(0.045), z_rudder=Q((2.372, 3.893)), rudder_foot=D(((13.400, 2.420), (13.425, 2.355), (14.222, 2.200), (14.340, 2.470))), xh_rudder=Q((0.634, 0.632)), rudder_slot=P_(0.040), rudder_range=Tab((-34.0, 34.0), "obs", "rudder_range"),
        rudder_tab=Q((2.400, 3.500, 0.934)), rudder_tab_range=Tab((-17.0, 17.0), "obs", "rudder_tab"), root=Q((0.035, 0.030)),
        dorsal=D(fair((10.00, 2.535, 9.5), (11.88, 2.857, 10.0), (12.12, 2.925, 24.0), (12.315, 3.060, 49.0), step=0.06)), dorsal_half=Q([(10.00, 0.010), (11.30, 0.030), (12.315, 0.062)]),
        stab=D([(0.0, 13.250, 1.640, 4.370, -1.0), (2.600, 14.708, 0.940, 4.395, -1.0)]), t_stab=Q((0.110, 0.095), "section"), stab_tip=Q((0.385, 0.55, 0.0)), y_elevator=Q((0.190, 2.600)), xh_elevator=Q((0.655, 0.640)), horn=Q((2.430, 0.470)),
        elevator_range=Tab((-25.0, 15.0), "obs", "elevator_range"), elevator_tab=Q((0.230, 1.220, 0.880)), elevator_tab_range=Tab((-2.7, 9.3), "obs", "elevator_tab"), edge=Q((0.330, 2.420, 0.060, 0.050)),
        # bullet: nose and tail conics, straight runs; it is cut at the gap in front of the moving tailplane
        bullet_crown=D(conic((13.120, 4.290), (13.390, 4.550, 4.0), 1.6, 8)[:-1] + fair((13.390, 4.550, 4.0), (14.10, 4.552, -0.8), (15.46, 4.480, -5.0), step=0.12) + tuple(reversed(conic((15.745, 4.340), (15.46, 4.480, -5.0), 1.9, 8)))[1:]),
        bullet_keel=D(conic((13.120, 4.290), (13.340, 4.148, -2.0), 1.3, 8)[:-1] + fair((13.340, 4.148, -2.0), (14.60, 4.142, 1.0), (15.46, 4.190, 5.0), step=0.12) + tuple(reversed(conic((15.745, 4.340), (15.46, 4.190, 5.0), 1.7, 8)))[1:]),
        bullet_half=D(conic((13.120, 0.0), (13.40, 0.135, 7.0), 1.3, 8)[:-1] + fair((13.40, 0.135, 7.0), (13.90, 0.160, 0.0), (14.60, 0.155, -2.5), (15.46, 0.082, -7.0), step=0.12) + tuple(reversed(conic((15.745, 0.0), (15.46, 0.082, -7.0), 1.2, 8)))[1:]), bullet_gap=Q((13.405, 0.010)), bullet_collar=P_(0.004),
        ventral=D(bends((12.50, 1.262, 0.0), start=12.45, end=13.740) + ((13.685, 1.640), (12.45, 1.420))), ventral_rudder=D(sides((13.85, 1.262, 0.0), (14.060, 1.300, 40.0), (14.150, 1.450, 70.0), (13.95, 1.598, 15.0), (13.725, 1.420, 101.0))), ventral_t=P_(0.060)),
    gear=dict(
        main=Q((8.060, 1.425), "gear_place"), tyre_main=P_(24.7 * IN, "tyre_main"), width_main=P_(7.78 * IN, "tyre_main"), axle_main=V(0.291, "inf", "axles"), rim_main=V(12 * IN, "obs", "rim_main"), trunnion=Q((7.740, 1.530, 0.915)), knee=Q((7.740, 0.420)), leg_r=P_(0.046), main_angle=P_(-77.0, "gear_angle"),
        # leg door: front, rear, inboard and outboard edge, radii inboard and outboard; its rear inboard corner follows the wheel's oval opening (middle x, y, half axes) at the gap
        leg_door=D((7.500, 8.140, 0.850, 1.730)), leg_door_r=D((0.040, 0.050)), leg_door_gap=P_(0.010), leg_door_open=P_(104.0), wheel_bay=Q((8.055, 0.640, 0.405, 0.385)), bay_mid=Q((7.900, 0.950)), bay_deep=P_(0.070), brace=Q((7.740, 0.985, 0.700, 0.330, 0.300, 0.290)),
        nose=P_(1.810, "gear_place"), tyre_nose=P_(14.95 * IN, "tyre_nose"), width_nose=P_(6.15 * IN, "tyre_nose"), axle_nose=V(0.181, "inf", "axles"), rim_nose=V(6 * IN, "obs", "rim_nose"), nose_top=Q((1.905, 0.0, 1.040)), nose_angle=P_(100.0, "gear_angle"), pedal=P_(20.0, "steer"),
        nose_bay=Q((0.750, 2.230, 0.190, 0.045)), nose_deep=P_(0.52), nose_door_open=P_(88.0)),
    power=dict(kind="jet"), materials=dict(frame_metal=((0.74, 0.75, 0.76), 0.55, 0.42), fan_blade=((0.200, 0.205, 0.215), 0.80, 0.42)),
    interior=dict(floor=P_(1.020), nose_floor=P_(1.425), step=P_(2.250), crew=Q((2.950, 0.370)), seats=Q([(5.00, 0.37, 1.0), (5.95, 0.37, -1.0), (6.95, 0.37, -1.0)]), panel=Q((2.500, 1.420, 1.865)), shield=Q((2.080, 2.520, 1.895)), rear=P_(8.72), pedestal=Q((2.830, 0.620, 0.280, 0.500)), strip=Q((2.500, 0.260, 1.945)), overhead=Q((2.980, 0.340, 0.400)), overhead_drop=P_(0.080), visor=Q((2.715, 0.290, 0.290, 0.110, 0.095)), compass=Q((2.545, 0.095)), headset=Q((3.130, 0.560, 2.200))),
    lamps=dict(root=D(((0.640, 0.560), (0.900, 0.640), (0.790, 0.700))), root_r=P_(0.030), beacon=Q((13.95,)), belly=Q((6.45, 0.0)), tail=Q((14.262, 2.030)), tip=Q((7.650,)), inspection=Q((5.520, 1.375))),
    details=dict(vhf=Q([(4.37, 0.245, 0.140, 0.17), (8.19, 0.245, 0.120, 0.0)]), blades=Q([(4.70, 0.045, 0.060), (5.28, 0.045, 0.060), (8.45, 0.045, 0.060)]), pucks=Q([(3.72, 0.190, 0.130, 0.026), (5.62, 0.300, 0.160, 0.034), (6.32, 0.300, 0.160, 0.034), (6.95, 0.140, 0.100, 0.022)]), belly_blade=Q([(3.56, 0.205, 0.130, 0.16), (11.75, 0.105, 0.110, 0.0)]),
                 belly_small=Q([(2.56, 0.05, 0.05), (2.82, 0.07, 0.05), (4.03, 0.06, 0.05)]), probes=Q([(2.055, 1.425), (2.125, 1.050)]), statics=Q((1.10, 1.375)), strips=Q((0.115, 0.500, 0.120, 0.225)), louvre=Q((12.01, 1.612)), fin_probe=Q((13.24, 3.535)), rudder_hinges=Q((2.84, 3.54, 3.80)),
                 wicks=Q([(5.90, 6.70, 7.30), (1.70, 2.15, 2.52)]), wicks_tip=Q((0.42, 0.62)), joints=Q((0.500, 3.420, 9.180, 12.05))),
    livery=dict(exclude=["*:Harbor"]),
)
