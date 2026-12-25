"""Numbers of the Embraer Phenom 300 (EMB-505, designator E55P).  Metres, degrees; LEVEL axes: x = 0 at the nose tip, + aft, y + starboard, z = height with the cabin's lowest line at 0.83 (a free
choice); parked, the main tyres stand at z = -0.34 and the aircraft is 2 deg nose-down.  Evidence: facts.json / FACTS.md.

How the tables tagged inf came about (facts.json `lines`, `drawn`, `wing_plan`, `place`):
  lines   crown, keel and breadth of the body: a conic at each end, cubics between a few nodes (station, height, slope): conic() below, fair() of lib/params.py
  drawn   outlines: straight sides (x, z, slope), corner radii, conics, parallels
  place   place or size of a fitting
All are fitted to the maker's three published views, so that the finished shape lies on them; FACTS.md section 7 says what is left.  The views and the raw records of measuring them are not in this repository.
gear.* points marked 'parked' are in parked axes, all others level."""
import math

from lib.params import Tab, TypeParams, V, fair, meet, sides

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


def bent(x, a, b, c, h):
    """Two straight lines of slopes a and b that meet at c = (x, value), joined by a parabola h to both sides of the corner.  -> value at x"""
    d = x - c[0]
    return c[1] + a * d + (b - a) * (max(d, 0.0) if abs(d) >= h else (d + h) ** 2 / (4 * h))


tan = lambda deg: math.tan(math.radians(deg))
at = lambda table, x: next(a + (b - a) * (x - x0) / (x1 - x0) for (x0, a), (x1, b) in zip(table[:-1], table[1:]) if x <= x1)      # a control line at a station

# ---- printed sizes used below (facts.json: length, cabin_width, cabin_height, tail_span, wheelbase, track)
LENGTH, CABIN_W, CABIN_H, TAIL, BASE, TRACK = 15.64, 1.55, 1.50, 5.97, 20.5 * 0.3048, 2.85

# ---- body: the cabin's outside is the printed cabin with 70 mm of wall a side and 240 mm of floor and roof; the deck line of the nose and the windshield meet at the foot of the windshield
FLOOR = 0.830
CREST, MID, TIP, HALF, END = FLOOR + CABIN_H + 0.240, FLOOR + 0.720, FLOOR + 0.250, 0.5 * CABIN_W + 0.070, 14.302
DECK, SHIELD, TAIL_Z = (1.600, 1.852, 18.5), (1.966, 2.023, 42.0), 2.065
WS = meet(DECK, SHIELD)
CROWN = conic((0.0, TIP), (0.55, 1.480, 21.0), 1.55)[:-1] + corner(((0.55, 1.480, 21.0), (1.20, 1.721, 19.0), (*WS, DECK[2])),
        ((*WS, SHIELD[2]), (2.10, 2.126, 34.0), (2.40, 2.306, 28.0), (2.90, 2.507, 15.5), (3.45, CREST, 0.0), (9.10, CREST, 0.0), (10.7, 2.520, -3.0), (12.7, 2.400, -4.5), (13.60, 2.300, -10.0), (14.00, 2.225, -11.0))) \
        + tuple(reversed(conic((END, TAIL_Z), (14.00, 2.225, -11.0), 6.0, 24)))[1:]
KEEL = line(((0.0, TIP), 1.25), ((0.55, 0.900, -2.5), (2.10, 0.855, -1.0), (3.40, FLOOR, 0.0), (9.40, FLOOR, 0.0), (11.2, 1.010, 9.0), (12.6, 1.268, 11.5), (13.4, 1.476, 14.0), (13.90, 1.596, 13.0)), ((END, TAIL_Z), 0.85))
BREADTH = line(((0.0, 0.0), 1.0), ((0.85, 0.530, 15.5), (1.65, 0.705, 9.0), (2.60, 0.815, 4.5), (3.40, HALF, 0.0), (8.20, HALF, 0.0), (9.15, 0.825, -3.0), (10.65, 0.685, -6.5), (11.85, 0.525, -9.5), (12.90, 0.330, -11.5), (13.80, 0.150, -11.5)), ((END, 0.0), 1.3))

# ---- wing: straight leading edge at the printed sweep, trailing edge unswept inboard of the break, bent once more where the flap meets the aileron; dihedral growing outboard in even steps
LE0, SWEEP, TE_IN, Y_BREAK, TE_SWEEP, Y_TIP = 5.365, V(27.3, "obs", "sweep"), 8.845, 2.800, (15.4, 16.5), 7.700
Y_JOINT = 5.255
x_te = lambda y: TE_IN + max(min(y, Y_JOINT) - Y_BREAK, 0.0) * tan(TE_SWEEP[0]) + max(y - Y_JOINT, 0.0) * tan(TE_SWEEP[1])
rise = lambda y: 0.776 + 0.0665 * y + 0.0036 * y * y                   # 3.8 deg at the centre, 7.0 deg at the tip
twist = lambda y: 1.5 - 3.0 * y / Y_TIP
station = lambda y: (y, x_le(y), x_te(y) - x_le(y), rise(y), twist(y))
# Wing tip and winglet are one surface.  s = length along it from y = 7.500, flat to y = 7.733, round a bend of 80 mm radius, then straight, leaning outward by 11 deg, to the tip at s = LW.  The leading edge
# leaves the straight one while the tip is still flat (y about 7.62), runs aft at 74 deg through the bend and then up the plate at 40.5 deg; the trailing edge carries the wing's on and bends once, to 26.5 deg
S_TIP, LW, Y_BEND = 0.200 / math.cos(math.radians(6.9)), 1.158, 7.733
LE_A, LE_B, LE_C = (0.0, LE0 + 7.500 * tan(SWEEP), float(SWEEP)), (0.285, 9.650, 74.0), (0.600, 10.070, 40.5)
TE_A, TE_C = (0.0, x_te(7.500), TE_SWEEP[1]), (0.600, 10.413, 26.5)
E1, E2, E3 = meet(LE_A, LE_B), meet(LE_B, LE_C), meet(TE_A, TE_C)
edge_le = lambda s: bent(s, tan(LE_A[2]), tan(LE_B[2]), E1, 0.075) if s < 0.27 else bent(s, tan(LE_B[2]), tan(LE_C[2]), E2, 0.070)
edge_te = lambda s: bent(s, tan(TE_A[2]), tan(TE_C[2]), E3, 0.060)
x_le = lambda y: LE0 + y * tan(SWEEP) if y < 7.55 else edge_le((y - 7.500) * S_TIP / 0.200)

# ---- tail: fin leading edge, rudder hinge and trailing edge are straight lines (x, z, deg); the fixed cap over the rudder has two straight edges of its own; its front edge bends into the fin's
FIN_LE, FIN_TE, CAP_LE, CAP_TE = (12.336, 3.100, 49.0), (14.56, 3.000, 67.5), (13.090, 4.050, 82.0), (15.200, 4.100, 85.5)
CAP = 3.960                                                            # lower edge of the cap
on = lambda l_, z: l_[0] + (z - l_[1]) / tan(l_[2])
KNEE = meet(FIN_LE, CAP_LE)
fin_le = lambda z: bent(z, 1 / tan(FIN_LE[2]), 1 / tan(CAP_LE[2]), KNEE[::-1], 0.080)
fin_row = lambda z, te=None: (z, fin_le(z), on(te or FIN_TE, z) - fin_le(z), 0.0, 0.0)
HINGE = 0.634                                                          # rudder hinge: share of the chord
hinge = lambda z: fin_le(z) + HINGE * (on(FIN_TE, z) - fin_le(z))
# foot of the rudder: parallel to the crown of the tail cone 12 mm above it, from the front of the rudder's nose (95 mm ahead of the hinge line) to the trailing edge
GAP, NOSE = 0.012, 0.095
low = lambda x: at(CROWN, x) + GAP
X0 = next(x / 1000 for x in range(13000, 14000) if x / 1000 >= hinge(low(x / 1000)) - NOSE)
X1 = next(x / 1000 for x in range(14000, 14600) if x / 1000 >= on(FIN_TE, low(x / 1000)))
Z_RUDDER = (low(X0) + 0.020, CAP - 0.004)                               # (its cut-out ends where the cap begins)
XA = X1 - 0.030                                                         # the last 30 mm run level: tail._foot() widens an outline that ends in a point, and a spur stood out behind the trailing edge
FOOT = ((hinge(low(X0) + 0.070) - NOSE, low(X0) + 0.070), *((x, low(x)) for x in (X0 + (XA - X0) * k / 6 for k in range(7))), (on(FIN_TE, low(XA)), low(XA)), (on(FIN_TE, 2.500), 2.500))
# ventral fin: its lower edge is level; joint ahead of its rudder
VEN, V_JOINT = 1.243, (13.746, 1.385, 102.5)
# tailplane: front and rear edge as one place at 1.5 m from the middle and a sweep, (y, x, deg); the outer rib at 2.60 m, the round tip reaches the printed span
STAB_LE, STAB_TE, Y_RIB = (1.500, 14.188, 28.5), (1.500, 15.380, 15.0), 2.600
out = lambda l_, y: l_[1] + (y - l_[0]) * tan(l_[2])

# ---- gear: main axle at 71 % of the wing's chord over the wheel, nose wheel the printed wheelbase ahead of it, trailing link 0.25 m long: as short as this the knee passes the wheel's own opening
Y_MAIN = 0.5 * TRACK
MAIN = x_le(Y_MAIN) + 0.71 * (x_te(Y_MAIN) - x_le(Y_MAIN))
KNEE_X, NOSE_X = MAIN - 0.250, MAIN - BASE

# ---- openings of the cabin: middle, half width, half height, corner radius of a window; the row on the port side, the fourth one in the emergency exit
DOOR_REAR, EXIT_X, CABIN_FLOOR = 4.785, 7.205, 1.020
WINDOW = lambda x: (x, 2.028, 0.181, 0.194, 0.127)
ROW = (5.160, 5.820, 6.480, EXIT_X, 8.280)

# ---- strip at the wing root: middle line as (metres behind the leading edge at that y, y)
SEAL_TOP = fair((0.000, 1.158, -14.0), (0.325, 1.085, -10.5), (0.860, 1.022, -3.5), (1.200, 1.016, 0.0), (1.900, 1.036, 3.2), (2.500, 1.070, 2.0), (2.730, 1.068, -6.0), (2.950, 1.025, -17.0), step=0.05)
SEAL_LOW = fair((0.000, 1.158, -14.0), (0.110, 1.120, -28.0), (0.340, 0.960, -38.0), step=0.04)

# ---- the pane over the lamps in the wing's root is a triangle seen from ahead: inner corner (y, z), a lower side 0.270 m long that rises outward by 17 deg, 95 mm high over 0.6 of it
LENS = (lambda y, z, c, n: ((y, z), (y + 0.270 * c, z + 0.270 * n), (y + 0.162 * c - 0.095 * n, z + 0.162 * n + 0.095 * c)))(0.640, 0.560, math.cos(math.radians(17.0)), math.sin(math.radians(17.0)))

P = TypeParams(
    icao="E55P", cls="jet", facts="facts.json", name="Embraer Phenom 300",
    dims=dict(length=V(LENGTH, "obs", "length"), span=V(15.91, "obs", "span"), height=V(5.10, "obs", "height"), track=V(TRACK, "inf", "track"), wheelbase=V(BASE, "obs", "wheelbase"), tail_span=V(TAIL, "obs", "tail_span")),
    attitude=dict(pitch=V(-2.0, "inf", "pitch"), x0=P_(MAIN, "gear_place"), z0=P_(-0.34, "pitch"), sink=V(0.0, "inf", "pitch")),
    body=dict(crown=L(CROWN), keel=L(KEEL), half=L(BREADTH), zmw=L(((0.0, TIP), (0.25, 1.110), (0.55, 1.160), (1.2, 1.290), (2.0, 1.450), (2.8, 1.540), (3.4, MID), (9.4, MID), (11.2, 1.700), (12.6, 1.780), (13.8, 1.930), (END, TAIL_Z))),
              n_top=V(2.0, "inf", "section"), n_bot=V(2.05, "inf", "section"), ends=("tip", "tip")),
    # wing-to-body fairing: its own keel, half breadth and the heights of its section ellipse (middle, reach upward); blend = radius with which it runs into the hull
    nacelle=dict(  # of the right engine: lip and nozzle centre, outer radius and shares of width, upper, lower height, exponent
        lip_p=Q((9.062, 1.480, 2.235)), exit_p=Q((11.780, 1.435, 2.060)), lean=Q((5.5, 0.440), "nacelle"), stations=L([(0.165, 0.388), (0.45, 0.432), (0.80, 0.445), (1.20, 0.432), (1.60, 0.392), (2.00, 0.326), (2.40, 0.258), (2.72, 0.212)], "nacelle"),
        squash=L([(0.165, 0.98, 1.05, 1.06, 2.05), (0.45, 0.965, 1.04, 1.12, 2.10), (0.80, 0.960, 1.04, 1.14, 2.12), (1.20, 0.960, 1.07, 1.10, 2.10), (1.60, 0.965, 1.10, 1.06, 2.05), (2.00, 0.98, 1.07, 1.02, 2.0), (2.72, 1.0, 1.0, 1.0, 2.0)], "nacelle"),      # lean (above): the inlet's face leans back at its lower edge by these degrees against the engine's axis, ending at this length
        lip=Q((0.332, 0.290, 0.165, 0.110), "nacelle"), fan_x=P_(0.46, "nacelle"), fan_dia=P_(0.612, "nacelle"), blades=V(24, "inf", "fan_blades"), hub=P_(0.335, "nacelle"), spinner=P_(0.42, "nacelle"),
        fan_kw=dict(blade="fan_blade", metal="titanium", edge=P_(0.007, "nacelle")),
        nozzle=Q((2.56, 2.72, 0.135, 0.196, 0.075, 0.26), "nacelle"), joints=Q((0.45, 1.93), "nacelle"),
        liner="inlet_wall", spinner_material="spinner_light",
        mixer=Q((2.500, 2.615, 0.150, 0.186, 0.112, 12), "nacelle"),              # start, end behind the lip, radii: tube, crest, valley; lobes
        cowl_dots=Q([(0.195, 0.195, 0.0, 360.0, 0.055), (0.420, 0.420, 0.0, 360.0, 0.055), (0.480, 0.480, 0.0, 360.0, 0.055), (1.900, 1.900, 0.0, 360.0, 0.055), (1.960, 1.960, 0.0, 360.0, 0.055)]), scoop=Q((0.25, 180.0, 0.20, 0.15, 0.045)), drain=Q((0.62, 180.0, 0.05, 0.010, 0.060)),
        pylon=Q((9.36, 2.34, 2.24, 0.280, 2.111, 2.240, -6.0, 0.060))      # nose station, chords at hull and engine, thickness, height on the hull and on the engine's axis (it falls toward the hull), sweep, fillet
                   ),
    glazing=dict(
        # flight deck, side view: riveted frame round four panes; level base and top lines, the posts between windshield and side windows lean 50 deg
        frame=D(sides((2.30, 1.937, 0.0), (2.80, 1.953, 2.2), (3.250, 2.100, 90.0), (3.00, 2.330, -11.0), (2.40, 2.350, 0.0), (1.70, 2.100, 90.0))), frame_r=D((0.400, 0.140, 0.170, 0.30, 0.0, 0.0)),
        joint=Q((2.600, 2.140, 48.0)), joint_z=Q((1.940, 2.344)),
        shield=D(sides((2.20, 1.990, 0.0), (2.535, 2.150, 50.0), (2.30, 2.312, 0.0), (1.70, 2.100, 90.0))), shield_r=D((0.018, 0.018, 0.0, 0.0)), post=P_(0.072), post_r=P_(0.050),
        crew=D(sides((2.80, 1.991, 1.5), (3.190, 2.100, 90.0), (2.95, 2.290, -10.0), (2.655, 2.130, 46.0))), crew_r=D((0.105, 0.130, 0.045, 0.055)), seal=P_(0.012),
        cabin=D([WINDOW(x) for x in ROW]), galley=D(WINDOW(4.455)), ring=P_(0.014)),
    doors=dict(outline=D(sides((4.45, 1.035, 0.0), (DOOR_REAR, 1.60, 90.0), (4.45, 2.470, 0.0), (4.083, 1.60, 90.0))), r=D((0.100, 0.060, 0.060, 0.100)), handle=Q([(4.450, 1.800, 0.20), (4.550, 1.343, 0.24)]),
               exit=D(sides((7.20, 1.640, 0.0), (EXIT_X + 0.265, 1.90, 90.0), (7.20, 2.300, 0.0), (EXIT_X - 0.265, 1.90, 90.0))), exit_r=P_(0.11), baggage=Q((0.890, 1.560, 0.200, 1.204, 0.075)),
               # dark marks on the hatch: middle, length, degrees nose-down to nose-up of its long side; a dot (middle, diameter)
               latch=Q([(1.051, 1.397, 0.084, 17.5), (1.364, 1.344, 0.088, 0.0), (1.160, 1.166, 0.078, -79.5)]), dot=Q((1.193, 1.268, 0.018)),
               radome=Q((0.610, 4.0)), aft=D(sides((10.6, 1.080, 0.0), (10.95, 1.30, 90.0), (10.6, 1.560, 0.0), (10.20, 1.30, 90.0))), aft_r=P_(0.06)),
    wing=dict(
        sweep=SWEEP, stations=Tab([station(y) for y in (0.0, 1.2, 2.0, Y_BREAK, 3.6, 4.4, Y_JOINT, 6.0, 6.8, *(7.540 + 0.010 * k for k in range(16)), Y_TIP)], "inf", "wing_plan"), sections=L([(0.0, 0.016, 0.135), (2.8, 0.018, 0.118), (Y_TIP, 0.018, 0.092)], "section"),
        fairing_keel=L(fair((3.30, 1.000, -9.5), (4.10, 0.855, -10.5), (5.40, 0.610, -10.0), (6.60, 0.420, -7.0), (7.45, 0.350, 0.0), (8.35, 0.355, 2.0), (9.15, 0.465, 12.5), (10.0, 0.685, 17.0), (11.0, 1.000, 18.0), (12.0, 1.330, 18.5), step=0.12)),
        fairing_half=L(fair((3.30, 0.120, 25.0), (4.40, 0.560, 18.0), (5.60, 0.880, 10.0), (6.70, 0.985, 0.0), (8.40, 0.985, 0.0), (9.40, 0.880, -11.0), (10.5, 0.620, -14.5), (12.0, 0.220, -15.0), step=0.12)), fairing_mid=L(((3.30, 1.330), (4.40, 1.130), (5.60, 0.930), (6.60, 0.810), (8.40, 0.800), (9.60, 0.930), (10.6, 1.180), (12.0, 1.560))), fairing_top=P_(0.580, "lines"), fairing_blend=P_(0.240, "lines"), fairing_clean=P_(1, "lines"),
        flap_in=Q((1.150, 2.740)), flap_out=Q((2.900, 5.255)), lo_in=P_(0.770), lip_in=Q((0.905, 0.867)), lo_out=P_(0.700), lip_out=P_(0.845), vane=P_(0.055), travel_in=P_(0.200), travel_out=P_(0.190),
        flap_max_in=V(25.0, "obs", "flap_in"), flap_set_in=Tab((0, 7.8, 25.0), "obs", "flap_in_set"), flap_max=V(26.0, "obs", "flap_out"), flap_set=Tab((0, 8, 26), "obs", "flap_out_set"), tracks=Q([(1.95, 0.66, 0.985, 0.090, 0.042), (3.45, 0.58, 0.985, 0.085, 0.040), (4.75, 0.58, 0.985, 0.078, 0.038)]),
        gap=P_(0.010), y_aileron=Q((5.255, 7.480)), xh_aileron=P_(0.770), aileron_range=Tab((-25.0, 15.0), "obs", "aileron_range"), aileron_tab=Q((5.40, 6.20, 0.905)), aileron_tab_range=Tab((-18.0, 18.0), "obs", "aileron_tab"),
        spoiler=Q((3.05, 5.10, 0.655, 0.790)), spoiler_open=P_(45.0, "spoiler"), edge=Q((1.000, 7.501, 0.200, 0.145, 0.100)),      # bare metal: from, to (6 mm past the border of the wing tip's colour: ending on it, a light line of the wing's paint stayed between them), chordwise width above at the root and at the tip, below
        lens=Q((7.565, 7.695, 0.055, 0.045, 0.020)), lamps=Q((7.608, 7.658)),      # clear cover over the lamps: from, to on the leading edge, how far it reaches back from the straight line between the two above and below, corner radius
        winglet=Q((Y_BEND, LW - S_TIP, 11.0, 0.080)),
        # along the winglet's own length from the wing's last station: how far the leading edge lies aft of that station's, and the chord
        winglet_rows=D([(l, edge_le(S_TIP + l) - edge_le(S_TIP), edge_te(S_TIP + l) - edge_le(S_TIP + l)) for l in (0.0, 0.01, 0.02, 0.03, 0.04, 0.05, 0.06, 0.075, 0.09, 0.105, 0.12, 0.15, 0.19, 0.24, 0.32, 0.45, 0.70, LW - S_TIP)]), root=Q([(0.0, 0.235, 0.235), (0.05, 0.200, 0.195), (0.10, 0.178, 0.165), (0.20, 0.150, 0.138), (0.30, 0.133, 0.115), (0.45, 0.125, 0.080), (0.60, 0.118, 0.072), (0.80, 0.114, 0.060), (1.0, 0.090, 0.050)]),      # (on the upper side its edge runs under the dark strip)
        root_height=Q([(0.0, 0.200, 0.090), (0.06, 0.160, 0.080), (0.10, 0.140, 0.070), (0.20, 0.120, 0.065), (0.30, 0.110, 0.060), (0.45, 0.110, 0.050), (0.80, 0.105, 0.045), (0.90, 0.090, 0.043), (1.0, 0.080, 0.040)]), root_tail=P_(0.45),      # (higher up the side of the hull is hollow itself, and the fairing ran up to 60 mm under it)
        ribs=Q((2.820, 5.255)), spars=Q((0.20, 0.62)), seams_to=P_(7.495), cap=Q((7.930, 4.430)),
        # dark strip where the wing meets its fairing, plan view: its middle on the upper skin as (metres behind the leading edge, y), on the lower one from the leading edge inboard to the belly fairing; half its width
        seal_top=D(SEAL_TOP), seal_low=D(SEAL_LOW), seal_half=P_(0.036),
        # from there it turns into a strip straight across the belly at the first station; a second one, (station, half width), crosses the belly behind the wheels up to the end of the fairing
        seal_belly=P_(6.405), seal_rear=Q((8.935, 0.021))),
    tail=dict(
        fin=D([*(fin_row(z) for z in (2.10, 3.85, KNEE[1], CAP - 0.004)), *(fin_row(z, CAP_TE) for z in (CAP, 4.20))]), t_fin=Q(((2.10, 0.105), (3.90, 0.115), (4.20, 0.125)), "section"), gap=P_(0.010), rudder_gap=Q((0.045, 0.015)), rudder_notch=Q((0.030, 0.050, 0.230)), z_rudder=Q(Z_RUDDER), rudder_foot=D(FOOT), xh_rudder=Q((HINGE, HINGE)), rudder_slot=P_(0.040), rudder_range=Tab((-34.0, 34.0), "obs", "rudder_range"),
        rudder_tab=Q((2.440, 3.500, 0.934)), rudder_tab_range=Tab((-17.0, 17.0), "obs", "rudder_tab"), root=Q((0.035, 0.030)),
        dorsal=D(fair((10.00, 2.535, 9.5), (11.88, 2.855, 10.0), (12.12, 2.925, 24.0), (on(FIN_LE, 3.060), 3.060, FIN_LE[2]), step=0.06)), dorsal_half=Q([(10.00, 0.010), (11.30, 0.030), (on(FIN_LE, 3.060), 0.062)]),
        stab=D([(y, out(STAB_LE, y), out(STAB_TE, y) - out(STAB_LE, y), 4.370 + 0.010 * y, -1.0) for y in (0.0, Y_RIB)]), t_stab=Q((0.110, 0.095), "section"), stab_tip=Q((0.5 * TAIL - Y_RIB, 0.55, 0.0, 0.026)), y_elevator=Q((0.190, Y_RIB)), xh_elevator=Q((0.641, 0.664)), horn=Q((2.440, 0.590, 0.036)),      # slit ahead of the elevator's horn: y of its inner corner on the elevator's front edge, metres forward per metre outboard, width
        elevator_range=Tab((-25.0, 15.0), "obs", "elevator_range"), elevator_tab=Q((0.230, 1.220, 0.880)), elevator_tab_range=Tab((-2.7, 9.3), "obs", "elevator_tab"), edge=Q((0.330, 2.505, 0.180, 0.050)),
        # bullet: nose and tail conics, straight runs; it is cut at the gap in front of the moving tailplane
        bullet_crown=D(conic((13.120, 4.290), (13.450, 4.556, 4.5), 1.2, 8)[:-1] + fair((13.450, 4.556, 4.5), (14.10, 4.550, -1.5), (15.46, 4.480, -5.0), step=0.12) + tuple(reversed(conic((15.765, 4.340), (15.46, 4.480, -5.0), 1.9, 8)))[1:]),
        bullet_keel=D(conic((13.120, 4.290), (13.340, 4.150, -2.0), 1.3, 8)[:-1] + fair((13.340, 4.150, -2.0), (14.60, 4.140, 1.0), (15.46, 4.190, 5.0), step=0.12) + tuple(reversed(conic((15.765, 4.340), (15.46, 4.190, 5.0), 1.7, 8)))[1:]),
        bullet_half=D(conic((13.120, 0.0), (13.40, 0.135, 7.0), 1.3, 8)[:-1] + fair((13.40, 0.135, 7.0), (13.90, 0.160, 0.0), (14.60, 0.155, -2.5), (15.46, 0.080, -7.0), step=0.12) + tuple(reversed(conic((15.765, 0.0), (15.46, 0.080, -7.0), 1.2, 8)))[1:]), bullet_gap=Q((13.405, 0.010)), bullet_collar=P_(0.004),
        ventral=D(sides((13.00, VEN, 0.0), (V_JOINT[0] - 0.020, *V_JOINT[1:]), (12.60, VEN + 0.180, 10.5), (12.45, 1.300, 90.0))), ventral_rudder=D(sides((13.85, VEN, 0.0), (14.025, 1.283, 14.5), (14.179, 1.490, 69.5), (13.981, 1.602, 15.3), V_JOINT)), ventral_t=P_(0.060)),
    gear=dict(
        main=Q((MAIN, Y_MAIN), "gear_place"), tyre_main=P_(24.7 * IN, "tyre_main"), width_main=P_(7.78 * IN, "tyre_main"), axle_main=V(0.291, "inf", "axles"), rim_main=V(12 * IN, "obs", "rim_main"), trunnion=Q((KNEE_X, 1.500, 0.917)), knee=Q((KNEE_X, 0.420)), leg_r=P_(0.046), main_angle=P_(-67.0, "gear_angle"),      # the folded wheel lies parallel to the belly beside it, its side wall 2 to 7 cm inside the skin
        # leg door: front, rear, inboard and outboard edge, radii inboard and outboard; its rear inboard corner follows the wheel's oval opening (middle x, y, half axes) at the gap
        # (the opening is the outline of the folded tyre and 4 cm of air all round)
        leg_door=D((MAIN - 0.600, MAIN + 0.095, 0.775, 1.730)), leg_door_r=D((0.040, 0.050)), leg_door_gap=P_(0.010), leg_door_open=P_(104.0), wheel_bay=Q((MAIN + 0.033, 0.605, 0.355, 0.342)), bay_mid=Q((MAIN - 0.100, 0.870)), bay_deep=P_(0.085),
        # folding brace beside the leg: how far ahead of the leg it swings; its fixed end (y, level z); how far below the trunnion it holds the leg; share of the upper link in the length of both, which stand
        # straight, 14 mm over the dead centre, while the leg is down.  Folded it lies over the closed door, under the roof of the bay
        brace=Q((0.100, 0.880, 0.662, 0.400, 0.400)),
        nose=P_(NOSE_X, "gear_place"), tyre_nose=P_(14.95 * IN, "tyre_nose"), width_nose=P_(6.15 * IN, "tyre_nose"), axle_nose=V(0.181, "inf", "axles"), rim_nose=V(6 * IN, "obs", "rim_nose"), nose_top=Q((NOSE_X + 0.095, 0.0, 1.040)), nose_angle=P_(100.0, "gear_angle"), pedal=P_(20.0, "steer"),
        nose_bay=Q((NOSE_X - 1.060, NOSE_X + 0.420, 0.190, 0.045)), nose_deep=P_(0.50), nose_door_open=P_(88.0)),
    power=dict(kind="jet"), materials=dict(frame_metal=((0.74, 0.75, 0.76), 0.55, 0.42), fan_blade=((0.40, 0.39, 0.37), 0.55, 0.42), inlet_wall=((0.74, 0.73, 0.70), 0.0, 0.45), spinner_light=((0.80, 0.80, 0.78), 0.0, 0.40),
                                              door_inside=((0.66, 0.67, 0.68), 0.0, 0.45)),
    interior=dict(floor=P_(CABIN_FLOOR), nose_floor=P_(1.425), step=P_(2.250), crew=Q((2.950, 0.370)), seats=Q([(5.00, 0.37, 1.0), (5.95, 0.37, -1.0), (6.95, 0.37, -1.0)]), panel=Q((2.500, 1.420, 1.865)), shield=Q((2.080, 2.520, 1.895)), rear=P_(8.72), pedestal=Q((2.830, 0.620, 0.280, 0.500)), strip=Q((2.480, 0.300, 1.940)), strip_soft=P_(1), overhead=Q((2.980, 0.340, 0.400)), overhead_drop=P_(0.080), visor=Q((2.715, 0.290, 0.290, 0.110, 0.095)), compass=Q((2.545, 0.095)), headset=Q((3.130, 0.560, 2.200))),
    lamps=dict(root=D(LENS), root_r=P_(0.030), heads=Q([(5.932, 0.758), (6.030, 0.763)]), head_r=P_(0.030), beacon=Q((13.95,)), belly=Q((6.64, 0.0)), tip=Q((7.650,)), inspection=Q((5.530, 1.383))),
    details=dict(vhf=Q([(4.38, 0.250, 0.140, 0.17), (8.22, 0.250, 0.120, 0.0)]), blades=Q([(4.70, 0.045, 0.060), (5.30, 0.045, 0.060), (8.52, 0.045, 0.060)]), pucks=Q([(3.72, 0.190, 0.130, 0.026), (5.57, 0.300, 0.160, 0.034), (6.32, 0.300, 0.160, 0.034), (6.90, 0.140, 0.100, 0.022)]), belly_blade=Q([(3.55, 0.205, 0.130, 0.16), (11.82, 0.100, 0.110, 0.0)]),
                 belly_small=Q([(2.45, 0.05, 0.05), (2.69, 0.07, 0.05), (3.47, 0.06, 0.05)]), probes=Q([(2.055, 1.425), (2.125, 1.050)]), strips=Q((0.255, 0.550, 0.145, 0.210)), louvre=Q([(12.02, 1.614), (12.74, 1.600)]), slots=Q((8, 0.135, 0.013, 0.025)), fin_probe=Q((13.24, 3.535)), rudder_hinges=Q((2.835, 3.545, 3.800)),
                 wicks=Q([(5.90, 6.70, 7.30), (1.70, 2.15, 2.52)]), wicks_tip=Q((0.42, 0.62)), joints=Q((0.610, 3.420, 9.180, 12.05))),
    livery=dict(exclude=["*:Harbor", "crest:Granite"]),
)
