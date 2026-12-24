"""Numbers of the Bell 206B-3 JetRanger III (the drawn model of the designator B06).  Metres, degrees; PARKED axes, the helicopter stands on its low skids on level ground: x = 0 at the nose tip (the pitot tube
stands 0.25 m ahead of it), + aft, y + starboard, z = height above the ground.  Evidence: facts.json / FACTS.md.

How the tables tagged inf came about (facts.json): as on the R44 (types/r44/params.py), the control lines are power laws and straight slopes with parabolic blends (profile()), the outlines straight sides with
corner radii (lib/params.py: sides).  Printed dimensions come first: door height and width, sizes of the baggage compartment (for its door), fin tip, both fins together, tail skid.  Between them doors, windows and fins follow a few design rules (one head line,
one sill, one belt line, one lean of the posts, one margin between door and window, one chord law for both fins: DOORS and FINS below).  Fittings hang on the printed stations and on these lines by simple rules
(FITTINGS below); where there is no rule they are chosen by eye on photographs and on the views, round values."""
import math

from lib.params import Tab, TypeParams, V, bends, meet, sides, type_module

IN, FT = 0.0254, 0.3048
profile = type_module("r44", "params").profile
L = lambda rows, fact="lines": Tab(rows, "inf", fact)                  # drawn control line
D = lambda rows, fact="drawn": Tab(rows, "inf", fact)                  # constructed outline
P_ = lambda v, fact="place": V(v, "inf", fact)                         # place or size of a fitting
Q = lambda rows, fact="place": Tab(rows, "inf", fact)


def runs(x0, v0, lines, end, step=0.45):
    """Straight runs from (x0, v0), level at first: profile() without a nose."""
    return profile((x0 - 1.0, v0, x0, v0, 2.0, 2.0), lines, end, 3)[3:]


def power(x0, v0, x1, v1, p, q, n):
    """v0 + (v1 - v0) (1 - (1 - u)^p)^(1 / q) at n stations, close together at x0."""
    return tuple((x0 + (x1 - x0) * u, v0 + (v1 - v0) * (1 - (1 - u) ** p) ** (1 / q)) for u in ((i / (n - 1)) ** 1.6 for i in range(n)))


line = lambda l_, x: l_[1] + (x - l_[0]) * math.tan(math.radians(l_[2]))
on = lambda l_, z: l_[0] + (z - l_[1]) / math.tan(math.radians(l_[2]))   # x of a line at height z
# ---- BODY: the nose tip lies at two fifths of the printed cabin height (4.3 ft) above the printed belly clearance (1.0 ft); above it the nose rises with the square root of x, until it meets the windshield, a line of 45 deg
NOSE = (1.0 + 0.40 * 4.3) * FT                                         # height of the nose tip
RISE = 0.375                                                           # of the nose: height above the tip = RISE sqrt(x)
SCREEN = (1.000, 1.590, 45.0)                                          # the windshield on the centre line
_c = SCREEN[1] - SCREEN[0] - NOSE
WS = (0.5 * RISE + math.sqrt(0.25 * RISE ** 2 - _c)) ** 2              # foot of the windshield: where RISE sqrt(x) and the line of 45 deg cross; the crown bends there
FOOT = NOSE + RISE * math.sqrt(WS)
MAST = 2.870                                                           # x of the mast (FACTS.md section 6: the printed 8.8 ft is measured in the airframe's own level frame)
# ---- BOOM: straight lines through the printed station of the stabiliser's leading edge, slopes in half degrees; the cover of the shaft runs parallel to the tube, 0.11 m above it
STAB = 21.4 * FT
BOOM_LOW, BOOM_DECK, BOOM_TOP = (STAB, 1.250, 3.5), (STAB, 1.530, -0.5), (STAB, 1.640, -0.5)
BOOM_HALF, BOOM_ROOT = (STAB, 0.145, -1.5), 5.600                      # half-breadth; ahead of BOOM_ROOT it widens with 3.5 deg
deck = lambda x: line(BOOM_DECK, x)                                    # top of the boom's tube, cover above it
half = lambda x: line(BOOM_HALF, x) if x > BOOM_ROOT else line((BOOM_ROOT, line(BOOM_HALF, BOOM_ROOT), -3.5), x)
BELLY_UP = (5.000, 0.895, 49.0)                                        # the belly where it rises to the boom
JOINT = meet(BOOM_LOW, BELLY_UP)[0]                                    # cabin pod to tail boom: the boom's lower line meets the rising belly
# ---- COWL: one line over the mast, a second one that leaves it at a round station
COWL_1, COWL_BEND = (MAST, 2.155, -5.0), 4.400
COWL_2 = (COWL_BEND, line(COWL_1, COWL_BEND), -23.5)


# ---- DOORS: a side is (x, z, deg); all outlines are listed clockwise as seen from port, so that shift() with d > 0 moves a side into its opening
def shift(l_, d):
    """The line moved d metres to the right of its direction."""
    x, z, a = l_
    return (x + d * math.sin(math.radians(a)), z - d * math.cos(math.radians(a)), a)


back = lambda l_: (l_[0], l_[1], l_[2] + 180.0)                        # the same line, listed the other way
OPEN_H, OPEN_W, BAG_H, BAG_W = 3.4 * FT, 3.0 * FT, 1.8 * FT, 3.1 * FT  # printed: door openings; height and length of the baggage compartment, used for its door [inf]
LEAN = 76.0                                                            # of the two posts behind the front door
HEAD = (2.460, 1.540, -3.5)                                            # one line over both doors; the sill lies the printed opening height below it
BELT = (2.000, 0.915, -5.5)                                            # one line under the windows of both doors
SHIELD = (1.200, line(BELT, 1.200), 62.0)                              # rear edge of the windshield: crosses the belt line 0.80 m ahead of the post between the doors; the front door begins parallel to it
POST = (2.000, HEAD[1] - 0.5 * OPEN_H, LEAN)                            # middle of the post between the doors, at half the height of the openings
FRONT, SHOULDER = shift(SHIELD, 0.025), (1.570, 1.520, 32.0)
POST_F, POST_R, REAR = shift(POST, -0.015), shift(POST, 0.015), None
REAR = (POST_R[0] + OPEN_W, POST_R[1], LEAN)                           # the printed width aft of it
SILL_F, SILL_R = (2.000, HEAD[1] - OPEN_H, -4.5), (HEAD[0], HEAD[1] - OPEN_H, 4.0)       # forward and aft of the lowest point, along the keel
M = 0.080                                                              # margin between a door's edge and its window
FRONT_DOOR = sides(FRONT, SHOULDER, HEAD, back(POST_F), back(SILL_F))
FRONT_PANE = sides(shift(FRONT, M), shift(SHOULDER, M), shift(HEAD, M), shift(back(POST_F), M), back(BELT))
REAR_DOOR = sides(POST_R, HEAD, back(REAR), back(SILL_R), back(SILL_F))
REAR_PANE = sides(shift(POST_R, M), shift(HEAD, M), shift(back(REAR), M), back(BELT))
BAG = (3.765, 0.830)                                                   # middle of the baggage door
BAGGAGE = sides((BAG[0] - 0.5 * BAG_W, BAG[1], 85.0), (BAG[0], BAG[1] + 0.5 * BAG_H, 3.5), (BAG[0] + 0.5 * BAG_W, BAG[1], 265.0), (BAG[0], BAG[1] - 0.5 * BAG_H, 183.5))

# ---- FINS: tip 8.3 ft above the ground, 6.5 ft from tip to tip, the skid 1.6 ft above the ground, all printed.  Chord 0.53 m at the joint, falling evenly to 0.34 m at both tips; two sweeps
FIN_TOP, FIN_FOOT = 8.3 * FT, 8.3 * FT - 6.5 * FT
FIN_JOINT, C_JOINT, C_TIP, SWEEP_UP, SWEEP_LOW = (8.420, 1.500), 0.530, 0.340, 60.0, 62.0


def fin(z1, deg):
    """Half a fin from the joint to its tip at height z1, leading edge `deg` from the horizontal -> front of the tip, rear of the tip, rear and front at the joint"""
    x0, z0 = FIN_JOINT
    x = x0 + abs(z1 - z0) / math.tan(math.radians(deg))
    return ((x, z1), (x + C_TIP, z1), (x0 + C_JOINT, z0), (x0, z0))


CONE = (8.340, 8.640, 8.800, FIN_JOINT[0] + 0.840)                     # fairing round the gearbox: leaves the boom, level with the shaft cover, begins to close, its point
CONE_TOP, CONE_HALF, CONE_END = 1.630, 0.102, FIN_JOINT[1]


def swell(x, a, b):
    """0 .. 1 between the first two stations of CONE, level at both ends."""
    f = min(1.0, max(0.0, (x - CONE[0]) / (CONE[1] - CONE[0])))
    return a + (b - a) * f * f * (3 - 2 * f)


def cone(lead, v1, p, q):
    """lead(x) up to CONE[2], then a power law into the point at height v1."""
    a, c, d = CONE[0], CONE[2], CONE[3]
    return (*((a + (c - 0.06 - a) * i / 10, lead(a + (c - 0.06 - a) * i / 10)) for i in range(11)), *power(d, v1, c, lead(c), p, q, 9)[::-1])


# ---- FITTINGS, simple rules of our own [inf]
GRIP = (BELT[0], BELT[1] - 0.130, BELT[2])                             # the door handles lie on one line 0.13 m under the belt line, 0.15 m ahead of the rear edge of their door
handle = lambda edge: meet((edge[0] - 0.150, edge[1], edge[2]), GRIP)
hinge = lambda edge, z: (on(edge, z) + 0.023, z)                       # the hinges sit 23 mm behind the front edge of their door
SCREEN_TOP = 1.450                                                     # rear end of the windshield in plan; the whip antenna stands 45 mm behind it, its foot clear of the frame
SKID, CROSS, TUBE = 3.7 * FT, (6.0 * FT, 10.5 * FT), 0.035             # printed: tip of the skids behind the nose, cross tubes; radius of the skid tube
SKID_FLAT = (SKID + 0.200, CROSS[1] + 0.300)                           # flat from 0.20 m behind the tip (its round end, four fifths of the tube's radius, counted in) to 0.30 m behind the rear cross tube

P = TypeParams(
    icao="B06", cls="heli", facts="facts.json", name="Bell 206B-3 JetRanger III",
    dims=dict(length=V(31.2 * FT, "obs", "length"), height=V(9.5 * FT, "obs", "height"), rotor=V(10.16, "obs", "rotor_dia"), track=V(1.880, "inf", "skid_track"), rotor_boom_clearance=P_(0.30, "rotor_rest")),
    body=dict(
        crown=L((*((x, NOSE + RISE * math.sqrt(x)) for x in (0.0, 0.004, 0.015, 0.035, 0.07, 0.12, 0.19, 0.28, 0.39)), *power(WS, FOOT, 1.500, 1.695, (1.500 - WS) / (1.695 - FOOT), 1.0, 9), *runs(1.500, 1.695, [(2.500, 1.640, -3.9, 0.60), (*BOOM_DECK, 0.10)], JOINT))),
        keel=L(profile((0.0, NOSE, 0.975, 0.455, 1.87, 1.60), [(2.000, 0.3750, -4.4, 1.60), (4.000, 0.4400, 13.5, 1.70), (*BELLY_UP, 0.16)], JOINT)),
        half=L(profile((0.0, 0.0, 1.430, 0.660, 2.60, 1.95), [(3.900, 0.5300, -17.7, 1.05), (5.000, 0.2250, -5.0, 0.30)], JOINT)),
        zmw=L([(0.0, NOSE), (0.30, 0.800), (0.70, 0.850), (1.20, 0.960), (2.00, 1.000), (3.20, 1.000), (4.00, 1.040), (4.60, 1.130), (JOINT, 1.350)], "section"),
        n_top=L([(0.0, 2.0), (0.30, 2.10), (0.70, 2.30), (1.20, 2.80), (1.60, 3.40), (3.00, 3.50), (4.00, 3.10), (JOINT, 2.60)], "section"),
        n_bot=L([(0.0, 2.0), (0.30, 2.30), (0.70, 3.00), (1.20, 3.90), (3.30, 4.20), (4.20, 3.40), (JOINT, 2.50)], "section"),
        creases={"crown": L((WS,))}, ends=("tip", "open")),
    glazing=dict(
        sill=D(bends((WS, FOOT, -17.5), start=0.2, end=1.4)), post=D(bends(SHIELD, start=("z", 0.7), end=("z", 1.9))), top=P_(SCREEN_TOP), mid_post=P_(0.018), corner=D((0.030, 0.060, 0.050)), frame=P_(0.010), strip=P_(0.018),
        chin_top=D(bends((0.0, NOSE, -6.0), start=-0.2, end=1.2)), chin_rear=D(bends((0.800, 0.600, 180.0 - SHIELD[2]), start=("z", 0.3), end=("z", 0.9))), chin_mid=P_(0.140), chin_r=D((0.050, 0.035)),
        roof=D(sides((1.820, 0.320, 10.0), (2.090, 0.420, 80.0), (1.840, 0.455, 1.0), (1.565, 0.350, 75.0))), roof_r=P_(0.050),
        front=D(FRONT_PANE), front_r=D((0.050, 0.100, 0.060, 0.060, 0.060)), front_bar=P_(1.245), rear=D(REAR_PANE), rear_r=P_(0.060), rear_bar=P_(1.195), bar=P_(0.012)),
    doors=dict(
        open_h=V(OPEN_H, "obs", "door_height"), open_w=V(OPEN_W, "obs", "door_width"), baggage_print=Tab((BAG_H, BAG_W), "obs", "baggage"),
        front=D(FRONT_DOOR), front_r=D((0.080, 0.080, 0.050, 0.060, 0.035)),
        rear=D(REAR_DOOR), rear_r=D((0.080, 0.170, 0.300, 0.060, 0.050)),
        hinges=Q([hinge(FRONT, 0.900), hinge(FRONT, 1.300), hinge(POST_R, 0.800), hinge(POST_R, 1.350)]), handles=Q([handle(POST_F), handle(REAR)]), gutter=Q((1.660, 3.030)),
        baggage=D(BAGGAGE), baggage_r=P_(0.035), fuel=Q((3.200, 1.115, 0.050)), vent=Q((3.170, 1.130, 0.075, 0.085))),
    nacelle=dict(                                                      # on the roof: the forward fairing with its shelf, the transmission pylon standing on the shelf, the engine cowl behind it
        shelf_crown=L(profile((1.530, 1.630, 2.200, 1.955, 2.00, 1.12), [(2.560, 1.945, -5.4, 0.24)], 3.350, 11)), shelf_half=L(profile((1.530, 0.0, 2.550, 0.375, 3.00, 2.10), [(3.000, 0.365, -3.0, 0.40)], 3.350, 11)), shelf_keel=P_(1.420), shelf_zmw=L([(1.530, 1.600), (2.0, 1.625), (3.350, 1.580)]),
        shelf_n=L([(1.530, 2.2), (1.8, 3.0), (2.2, 4.8), (2.6, 7.0), (3.350, 7.0)], "section"),
        cowl_crown=L((*((x, line(COWL_1, x)) for x in (2.700, 3.000, 3.250, 3.500, 3.800, 4.100, 4.260)), *((x, line(COWL_2, x)) for x in (4.600, 4.850, 5.050)), (5.150, 1.705), (5.240, 1.675), (5.330, 1.660), (5.420, 1.660))),
        cowl_half=L(profile((1.7, 0.380, 2.700, 0.380, 2.0, 2.0), [(3.800, 0.300, -7.6, 0.70), (4.750, 0.215, -14.0, 0.50), (5.330, 0.070, -1.0, 0.20)], 5.420, 3)[2:]), cowl_zmw=L([(2.700, 1.600), (4.0, 1.550), (5.100, 1.510), (5.420, 1.540)]), cowl_n=L([(2.700, 7.0), (3.000, 6.0), (3.500, 4.2), (4.2, 3.4), (5.200, 2.6), (5.420, 3.0)], "section"), cowl_front=D((2.800, 2.120, 111.0)), lap=P_(2.775), ledge=P_(1.850),
        island=Q((2.440, 2.780, 2.820, 3.120, 0.300, 0.215)), rim=Q([(0.034, 1.780), (0.034, 1.860), (0.027, 1.905), (0.012, 1.955), (0.003, 2.005), (0.0, 2.050), (0.008, 2.085), (0.030, 2.113), (0.056, 2.130), (0.066, 2.143), (0.062, 2.155), (0.044, 2.162), (0.0, 2.165)]), rake=P_(0.42),
        windows=Q([(3.270, 3.505), (3.560, 3.680), (3.725, 3.845), (3.890, 4.020), (4.075, 4.195)]), window_z=Q((1.680, 1.920)), slot=D(sides((2.935, 2.000, 114.0), (3.000, 1.890, -5.0), (3.000, 2.000, 105.0), (2.950, 2.080, -5.0))), slot_r=P_(0.010), port=Q((3.160, 1.990, 0.015, 0.040)), louvre=Q((4.480, 1.705)), stack=Q([(3.530, 0.190, 1.925), (3.605, 0.225, 2.045), (3.755, 0.310, 2.095)]), stack_r=Q((0.075, 0.085))),
    power=dict(kind="rotor"),
    rotor=dict(
        blades=V(2, "obs", "blades"), dia=V(10.16, "obs", "rotor_dia"), chord=V(1.1 * FT, "obs", "chord"), chord_built=V(0.330, "obs", "chord_206a"), twist=V(-10.0, "obs", "twist"), section=V(0.113, "obs", "section_main"), rpm=V(394.0, "obs", "rotor_rpm"), rpm_idle=P_(240.0, "rotor_idle"),
        droop=P_(0.9, "rotor_rest"), cone=P_(2.5, "cone"), ratio=V(6.47, "inf", "tail_ratio"), hub=Q((MAST, 0.0, 2.832)), hub_top=P_(0.064), grip=Q((0.105, 0.300, 0.535, 0.460)), root=P_(0.375), taper=Q((0.420, 0.50, 0.046)), link=P_(0.170), mast_r=P_(0.044),
        tail_dia=V(1.65, "obs", "tail_dia"), tail_chord=V(0.4 * FT, "obs", "tail_chord"), tail_hub=Q((FIN_JOINT[0] + 0.320, -0.300, FIN_JOINT[1] + 0.050)), tail_azimuth=P_(-56.0, "tail_rest"), tail_root=P_(0.145), tail_bands=Q((0.600, 0.670, 0.740, 0.810, 0.880, 0.950), "tail_paint")),
    skids=dict(
        track=V(1.880, "inf", "skid_track"), outside=V(6.4 * FT, "obs", "skid_width"), length_print=V(8.3 * FT, "obs", "skid_length"), start_print=V(SKID, "obs", "skid_start"), cross=Tab(CROSS, "obs", "cross_tubes"), tube=P_(TUBE), cross_r=P_(0.033), flat=Q(SKID_FLAT), toe=Q((0.200 - 0.8 * TUBE, 0.100)),
        y_body=P_(0.440), steep=P_(72.0)),
    tail=dict(
        crown=L(tuple((x, deck(x)) for x in (5.150, 5.6, 6.1, 6.6, 7.1, 7.6, 8.1, 8.470))), keel=L(tuple((x, line(BOOM_LOW, x)) for x in (5.150, 5.6, 6.1, 6.6, 7.1, 7.6, 8.1, 8.470))),
        half=L(tuple((x, half(x)) for x in (5.150, 5.6, 6.1, 6.6, 7.1, 7.6, 8.1, 8.470))),
        cover=Q((5.020, 8.440, 0.066, 0.052)), cover_top=L(BOOM_TOP),
        cone_crown=L(cone(lambda x: swell(x, deck(x) - 0.005, CONE_TOP), CONE_END, 1.9, 1.7)), cone_low=L(cone(lambda x: line(BOOM_LOW, x) + swell(x, 0.005, -0.004), CONE_END, 1.8, 1.8)),
        cone_half=L(cone(lambda x: swell(x, 0.0955, CONE_HALF), 0.0, 1.6, 1.7)),
        frames=Q((5.500, 6.300, 7.100, 7.900)),
        fin_top=V(FIN_TOP, "obs", "fin_height"), fin_both=V(6.5 * FT, "obs", "fin_total"), clearance=V(1.6 * FT, "obs", "fin_clearance"),
        upper=D(fin(FIN_TOP, SWEEP_UP)), upper_r=D((0.110, 0.030, 0.0, 0.0)), lower=D(fin(FIN_FOOT, SWEEP_LOW)), lower_r=D((0.060, 0.030, 0.0, 0.0)), y_fin=P_(0.105), t_fin=P_(0.060), fin_tip=P_(0.022), fin_cant=V(4.0, "obs", "fin_offset"),
        stab=Tab((STAB, 3.2 * FT, 1.5 * FT), "obs", "stabiliser"), stab_z=P_(0.5 * (BOOM_LOW[1] + BOOM_DECK[1])), stab_t=P_(0.11), end_plate=Q((0.490, 0.105)),
        stinger=D(bends((9.100, 0.545, -12.0), (9.360, 1.6 * FT + 0.012, 0.0), (9.420, 1.6 * FT + 0.012, 25.0), start=9.000, end=9.500)), stinger_r=P_(0.0110)),
    lamps=dict(landing=Q((0.0, 0.660, 0.075, 0.050)), beacon=Q((9.215, FIN_TOP + 0.010)), tail=Q((CONE[3], CONE_END))),
    interior=dict(floor=P_(0.545), front=Q((1.090, 0.320)), bench=Q((2.080, 0.640, 1.180)), seat=Q((0.480, 0.520, 0.290)), panel=Q((0.960, 1.175, 0.560, 0.400)), pedestal=Q((0.620, 0.940, 0.130)), column=Q((1.830, 0.115, 0.130)), wall=P_(2.960), roof=P_(0.021)),
    details=dict(rivet_pitch=P_(0.0254, "rivets"), rivet_head=P_(0.0028, "rivets"), rows=Q((3.065, 4.300)), pitot=Q((0.250, NOSE - 0.040)), whip=Q((SCREEN_TOP + 0.045, 0.300)), belly=Q((5.700, 0.300)), strut_fairing=P_(0.030)),
    livery=dict(exclude=["split:Poppy", "wave:Poppy"]),
    materials=dict(glass_far=((0.046, 0.050, 0.060), 0.0, 0.08), leather=((0.80, 0.77, 0.71), 0.0, 0.60, dict(specular=0.8)), leather_dark=((0.20, 0.193, 0.185), 0.0, 0.60, dict(specular=0.8)), harness=((0.40, 0.385, 0.345), 0.0, 0.80, dict(specular=0.5)), lining=((0.80, 0.785, 0.75), 0.0, 0.75),
        composite=((0.080, 0.077, 0.072), 0.0, 0.80, dict(specular=0.4)), exhaust=((0.055, 0.046, 0.040), 0.50, 0.70), carpet=((0.050, 0.052, 0.058), 0.0, 0.95), glass_windshield=((0.018, 0.020, 0.022, 0.30), 0.0, 0.02), glass_cabin=((0.016, 0.026, 0.040, 0.46), 0.0, 0.02)),
)
