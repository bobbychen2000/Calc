"""China Eastern 777-300ER: what is where on the skin (tools/liveries/skin.py; docs/phase4/skin.md says what was measured and what is inferred).

Places are in metres of the real aircraft: station s from the nose, height y above the middle of the cabin; `k` turns them into units of the model. Measured on photographs of
the airline's aircraft (page ids in REFS): doors, windows, titles, cargo doors, probes and vents of the nose, joints of the cowl. inf = placed where such an aircraft has them, not measured.
"""
import math, random
import numpy as np
from skin import smooth, noise, DECK, SIGN, ENG, FIN, STAB, W, S_M, D_GW, Z0, Z1

TYPE = 'b77w'; R = 3.10; ENG_R = 1.87
WHITE, RED, BLUE, GREY = '#F6F7F8', '#CC1C29', '#1B2C7B', '#7F8790'                         # (as in brands/CES.py)
REFS = [193608724, 80062622, 79581020, 83957658, 83957660, 83957670, 83940975, 193049365, 193049366, 141438618, 16550638, 41141816]                                                                 # Commons page ids
DOORS = (6.74, 17.07, 32.92, 46.46, 59.67); WIN_Y = 0.431; WIN_S0, WIN_P = 8.26, 0.5334      # windows stand between the frames, 21 inches apart
ROWS = ((0, 2), (4, 6), (9, 11), (21, 32), (34, 37), (39, 41), (50, 67), (77, 93))            # the places of that row that have a window (both sides), counted on the photograph
PLUGS = (3, 7, 8, 12, 13, 33, 38)                                                             # places closed with a plug, faint rings [inf: one was seen]
WIN = (0.275, 0.385, 0.12)                                                                    # width, height, corner


# ---- shape of the model (model units, x aft as a positive station)
def le(z): z = np.asarray(z); return np.where(z < 8.2, 24.437 + 0.7233 * z, np.where(z < 30.4, 24.82 + 0.6767 * z, 45.39 + (z - 30.4) * (0.30 + 0.58 * (z - 30.4))))
def te(z): z = np.asarray(z); return np.where(z < 11.0, 40.43, np.where(z < 30.4, 40.43 + 0.363 * (z - 11.0), 47.47 + 0.74 * (z - 30.4)))
KM = 1.00689                                                                                  # units per metre. Fin and tailplane: js/aircraft/stretch.js TAIL_77W, the same lines
FIN_Y = (2.5, 12.95); STAB_Z = (0.8, 10.9); RUD_TOP = 12.41; TAB = (5.67, 0.843)              # (m: upper end of the rudder; of its tab, and where the tab turns, as a share of the chord)
def fin_le(y): return 61.727 + 0.975 * (y - 3.0)
def fin_te(y): return 69.775 + 0.394 * (y - 3.0)
def fin_hinge(y): return 65.572 + 0.5711 * y
def stab_le(z): return 63.172 + 0.81 * z
def stab_te(z): return 70.344 + 0.3717 * z
def stab_hinge(z): return 68.173 + 0.5133 * z
def surface(name, u, v):
    if name == 'fin': y = FIN_Y[0] + v * (FIN_Y[1] - FIN_Y[0]); return fin_le(y) + u * (fin_te(y) - fin_le(y)), y
    z = STAB_Z[0] + v * (STAB_Z[1] - STAB_Z[0]); return stab_le(z) + u * (stab_te(z) - stab_le(z)), z


def axis_y(s): return -0.64 * (1 - s / 10) ** 2 if s < 10 else 0.085 * (s - 55.5) if s > 55.5 else 0.0      # the middle of the body (js/shaders/aircraft_real.js skBody, js/live/skin.js axisY have the same)
def th_of(s, y, env):
    """angle from the crown of the point of the body at station s that is seen at height y from the side"""
    t, b, w = (float(v) for v in env.at(min(max(s, 0.05), env.L - 0.3))); q = max(-1.0, min(1.0, (2 * y - t - b) / (t - b))); return math.atan2(w * math.sqrt(1 - q * q), y - axis_y(s))


def draw(C, G):
    k = G['k']; fuselage(C, k, G['env']); wing(C, k); cowl(C['eng'], k); tail(C, k)


def fuselage(C, k, env):
    A = lambda y, s=20.0: th_of(s * k, y * k, env) * R                                         # height (and station) -> way round the body
    low = lambda z: (math.pi - math.asin(max(-1, min(1, z / R)))) * R                          # distance from the keel line -> the same, underside
    for side in (0, 1):
        c = C['fus', side]; rnd = random.Random(7 + side); S = lambda s: s * k; L = lambda *p: [(S(s), a) for s, a in p]; full = math.pi * R
        # --- joints round the body: the ends of the barrels [inf: from the section joints of the type], and the plates between them
        barrels = [14.35, 20.15, 25.45, 31.3, 38.3, 42.6, 47.85, 53.6, 58.0, 63.3, 67.6]
        # (the joint of the radome runs slightly across the texels: js/shaders/aircraft_real.js skBody draws it from its equation)
        for s in (3.70,) + tuple(barrels): c.line(L((s, 0.0), (s, full)))                      # (3.70 behind the cockpit: measured)
        c.line(L((0.86, 1.89 * R), (3.70, 1.89 * R))); c.line(L((0.80, 2.02 * R), (1.5, 2.10 * R), (2.25, 2.24 * R), (3.70, 2.36 * R)))                       # [measured]
        c.line(L((71.6, 0.0), (71.6, full)), gap=True)                                         # the tail cone with the APU
        # --- laps along the body: crown, above the windows, below the windows, two on the lower half [two of them seen on the photograph, the rest inf]
        ends = [3.70] + barrels + [71.6]
        for i, (a, b) in enumerate(zip(ends[:-1], ends[1:])):
            j = 0.07 * (i % 2)
            for y in (0.30 + j, 0.905, 1.571 + 0.02 * (i % 3), 2.18 + j, 2.66 - j): c.line(L((a, y * R), (b, y * R)))
        for s in (10.0, 12.2, 22.7, 28.4, 35.0, 45.2, 50.8, 55.8): c.line(L((s, 2.18 * R), (s, full)))                                                        # [inf]
        # --- doors
        for i, s in enumerate(DOORS):
            B = lambda q, s=s: A(q, s); y0, y1 = B(WIN_Y + 1.00), B(WIN_Y - 1.03); m, h = (y0 + y1) / 2, y1 - y0; aft = S(s) + 0.30 * k
            c.mark(S(s), m, 1.26 * k, h, 0.20, frame=0.074 * k); c.ring(S(s), m, 1.105 * k, h - 0.155 * k, 0.15); c.window(aft, B(WIN_Y), 0.17 * k, 0.34 * k, 0.07)
            c.mark(S(s), y1 + 0.045, 1.24 * k, 0.05, 0.01)                                      # the sill
            hx, hy = S(s) - 0.06 * k, B(WIN_Y - 0.14); c.ring(hx, hy, 0.34 * k, 0.15 * k, 0.03); c.mark(hx - 0.02, hy + 0.02, 0.25 * k, 0.05, 0.02)
            c.letters(rnd, hx, B(WIN_Y + 0.42), 0.40, 0.17, 3); c.letters(rnd, hx, B(WIN_Y + 0.13), 0.30, 0.10, 2); c.letters(rnd, hx, B(WIN_Y - 0.36), 0.20, 0.16, 2)
            q = S(s) + (1.05 if i != 4 else -1.05) * k; c.letters(rnd, q, B(WIN_Y - 0.05), 0.24, 0.10, 2); c.letters(rnd, q, B(WIN_Y - 0.28), 0.30, 0.20, 3); c.mark(q, B(WIN_Y + 0.05), 0.05, 0.05, 0.02)
        # --- windows
        for a, b in ROWS:
            for n in range(a, b + 1): c.window(S(WIN_S0 + WIN_P * n), A(WIN_Y, WIN_S0 + WIN_P * n), WIN[0] * k, WIN[1] * k, WIN[2] * k)
        for n in PLUGS: c.ring(S(WIN_S0 + WIN_P * n), A(WIN_Y), 0.31, 0.42, 0.14, gap=False)
        # --- cargo doors, starboard [measured], and the hatches
        if side == 1:
            for s0, s1, y0, y1, fr in ((10.41, 13.17, -0.73, -2.42, 1), (50.45, 53.25, -0.72, -2.42, 1), (55.35, 56.35, -1.15, -2.30, 0)):
                m, h = (A(y0) + A(y1)) / 2, A(y1) - A(y0); c.ring(S((s0 + s1) / 2), m, (s1 - s0) * k, h, 0.10)
                if fr: c.mark(S((s0 + s1) / 2), A(y0) + 0.05, (s1 - s0 - 0.12) * k, 0.03); c.letters(rnd, S(s0 + 0.35), A(y0 - 0.38), 0.42, 0.13, 1); c.letters(rnd, S((s0 + s1) / 2 + 0.1), A(y1 + 0.42), 0.5, 0.2, 2)
                c.letters(rnd, S(s0 - 0.55), A(y1 + 0.33), 0.16, 0.16, 2)
        # --- probes, ports and vents of the nose [measured on both photographs; small hatches inf]
        c.ring(S(3.10), A(-0.53, 3.1), 0.34, 0.34, 0.17, gap=False); c.mark(S(3.10), A(-0.53, 3.1), 0.06, 0.05, 0.025)                                                # static port and the corners of its field
        for a in (2.13, 3.50):
            for b in (0.04, -1.31):
                u = 0.055 if a < 3 else -0.055; w = 0.055 if b > -1 else -0.055; c.stroke([(S(a), A(b, a)), (S(a) + u, A(b, a))], 0.014); c.stroke([(S(a), A(b, a)), (S(a), A(b, a) + w)], 0.014)
        for a, b, r in ((3.06, -1.35, 0.045), (2.87, -1.54, 0.05), (2.60, -1.74, 0.04)): c.mark(S(a), A(b, a), 2 * r, r, r / 2)
        V = ((15.10, -1.62, 0.17), (16.52, -2.06, 0.16), (17.00, -2.06, 0.16), (19.3, -2.10, 0.09), (21.1, -2.12, 0.07)) + (((12.80, -1.05, 0.17), (12.86, -1.42, 0.16), (14.15, -1.68, 0.15)) if side == 0 else ((13.85, -1.98, 0.07), (9.86, -1.42, 0.06)))
        for a, b, r in V: c.mark(S(a), A(b, a), r, r * 0.95, r / 2)
        c.stroke([(S(4.5), A(-0.60, 4.5)), (S(5.9), A(-0.60, 5.9))], 0.006); c.letters(rnd, S(5.2), A(-0.56, 5.2), 1.3, 0.05, 1)
        for a, b, w, h in ((14.0, -1.85, 0.55, 0.42), (18.6, -1.45, 0.42, 0.42), (22.0, -1.95, 0.5, 0.36), (46.0, -1.9, 0.45, 0.45), (48.7, -1.2, 0.36, 0.30), (57.9, -1.5, 0.5, 0.4), (61.0, -0.75, 0.42, 0.42), (65.4, 0.35, 0.8, 0.55), (69.2, 0.75, 1.1, 0.75)):
            c.ring(S(a), A(b, a), w, h, 0.05, gap=False)
        if side == 0:                                                                          # the outflow valve behind door 5 [seen]
            c.ring(S(61.35), A(-1.35, 61.3), 0.42, 0.40, 0.03); [c.mark(S(61.22 + 0.13 * i), A(-1.35, 61.3), 0.055, 0.30, 0.01, rot=-0.12) for i in range(3)]
        for a, b in ((58.8, -1.55), (59.35, -1.52), (24.2, -1.6), (44.9, -1.1)): c.mark(S(a), A(b, a), 0.05, 0.05, 0.02)
        # --- underside [inf]: nose gear doors, wing-body fairing with its plates, inlets and grilles of the air conditioning, main gear doors, drains
        c.line(L((4.7, low(0.0)), (9.6, low(0.0))), gap=True); c.line(L((4.7, low(0.52)), (9.6, low(0.52))), gap=True); [c.line(L((s, low(0.0)), (s, low(0.52))), gap=True) for s in (4.7, 7.6, 9.6)]
        for s in (26.4, 28.3, 30.2, 32.3, 34.4, 39.6, 41.4, 43.2): c.line(L((s, low(2.75)), (s, full)))
        c.line(L((26.0, low(0.02)), (34.4, low(0.02)))); c.line(L((39.6, low(0.02)), (44.6, low(0.02))))
        c.line(L((34.45, low(2.9)), (34.45, full)), gap=True); c.line(L((39.3, low(2.9)), (39.3, full)), gap=True); c.line(L((34.45, low(0.05)), (39.3, low(0.05))), gap=True); c.line(L((36.9, low(0.05)), (36.9, low(2.9))))
        # (the inlet below the wing root, which was a dark patch and a ring here, is a recess in the mesh: js/aircraft/detail_belly.js)
        for q in range(7): c.line(L((30.35 + 0.075 * q, low(1.20)), (30.35 + 0.075 * q, low(1.90))), gap=True, w=0.006)
        c.ring(S(30.6), low(1.55), 0.70, 0.86, 0.05); c.ring(S(32.9), low(0.62), 0.9, 0.75, 0.05, gap=False); c.ring(S(41.0), low(1.25), 0.8, 0.8, 0.05, gap=False)
        for a, z in ((19.0, 0.6), (23.4, 0.9), (48.6, 0.6), (52.0, 1.1), (56.0, 0.4)): c.ring(S(a), low(z), 0.55, 0.40, 0.06, gap=False)
        for a, z in ((11.6, 0.25), (16.3, 0.2), (24.6, 0.35), (45.6, 0.15), (49.9, 0.45)): c.mark(S(a), low(z), 0.09, 0.07, 0.03)
        # --- plates of the underside, each a little brighter or darker than the next, some of them doors with an open joint [inf: sizes, joints, grilles and the way the dirt runs after four photographs of 777s taken from below]
        trails = belly(c, random.Random(31 + side), S, low)
        # --- stains
        s, th = c.s / k, c.th; w = th / math.pi; lat = np.sin(th) * R; under = smooth(1.9, 2.75, th); H_, W_ = s.shape
        fine = noise(W_, H_, 60, 6, 11 + side); long_ = 0.45 * noise(W_, H_, 620, 7, 21 + side) + 0.55 * noise(W_, H_, 420, 26, 24 + side); blot = noise(W_, H_, 230, 60, 31 + side)
        c.add(0.05 + 0.07 * (blot - 0.5) + 0.10 * np.clip(fine - 0.52, 0, 1))
        c.add(under * (0.11 + 0.55 * np.clip(long_ - 0.44, 0, 1) * (0.4 + 1.2 * blot)))
        c.add(under * smooth(36.5, 39.5, s) * (1 - smooth(46, 62, s)) * np.clip(1.25 - lat / 2.6, 0, 1) * (0.08 + 0.62 * long_ * (0.5 + blot)))                    # what the wheels throw back
        c.add(smooth(9.0, 10.2, s) * (1 - smooth(14, 24, s)) * under * np.clip(1 - lat / 1.1, 0, 1) * (0.05 + 0.40 * long_))
        c.add(smooth(25, 27.5, s) * (1 - smooth(43, 47, s)) * smooth(1.75, 2.0, th) * (0.04 + 0.18 * long_))
        def streak(s0, y_, w_, l_, f, soft=0.05): c.add(f * np.exp(-((c.B - y_ - 0.03 * (s - s0)) / (w_ * (1 + 0.5 * np.clip(s - s0, 0, 2)))) ** 2) * np.where(s < s0, 0, np.exp(-np.clip(s - s0, 0, 99) / l_)) * smooth(0, soft, s - s0) * (0.55 + 0.9 * long_))      # (soft: how gently it begins)
        for i in range(60): a = rnd.uniform(4, 68); q = rnd.uniform(1.65, 2.95) * R; streak(a, q, rnd.uniform(0.015, 0.06), rnd.uniform(0.6, 3.5), rnd.uniform(0.05, 0.22), 0.45)
        for a, z, f in ((11.6, 0.25, 0.4), (16.3, 0.2, 0.35), (24.6, 0.35, 0.35), (45.6, 0.15, 0.4), (49.9, 0.45, 0.45), (27.0, 2.1, 0.3), (30.9, 1.4, 0.35), (30.9, 1.75, 0.3)): streak(a, low(z), 0.05, 4.0, f)
        for a, b, r in V: streak(a, A(b, a), 0.05, 1.6, 0.22)
        for a, z, w_, l_, f in trails: streak(a, low(z), w_, l_, f)                                # dirt that leaves a joint and is drawn out by the air
        for b in DOORS: c.add(0.16 * np.exp(-(((s - b) / 0.62) ** 8)) * np.exp(-np.clip(c.B - A(WIN_Y - 1.03), 0, 9) / 0.30) * (c.B > A(WIN_Y - 1.03)) * (0.3 + 1.2 * fine))       # below the sills
        for i in range(46): a = rnd.uniform(3, 68); b0 = rnd.choice((0.905, 1.571)) * R; ln = rnd.uniform(0.15, 0.9); c.add(rnd.uniform(0.03, 0.10) * np.exp(-((s - a - 0.10 * (c.B - b0)) / 0.018) ** 2) * (c.B > b0) * np.exp(-np.clip(c.B - b0, 0, 9) / ln))  # rain marks


def belly(c, rnd, S, low):
    """plates, small doors, grilles and print of the underside; -> where dirt leaves a joint: (station, distance from the keel, half width, length, strength)"""
    runs = []; tone = lambda s0, s1, z0, z1, f: c.add(f * ((c.A > S(s0)) & (c.A < S(s1)) & (c.B > low(z1)) & (c.B < low(z0))))
    def split(s0, s1, z0, z1, n):
        a, b = s1 - s0, z1 - z0
        if n == 0 or (a < 0.9 and b < 0.7) or (n < 2 and rnd.random() < 0.18): return [(s0, s1, z0, z1)]
        if a > 1.25 * b: m = s0 + a * rnd.uniform(0.34, 0.66); return split(s0, m, z0, z1, n - 1) + split(m, s1, z0, z1, n - 1)
        m = z0 + b * rnd.uniform(0.36, 0.64); return split(s0, s1, z0, m, n - 1) + split(s0, s1, m, z1, n - 1)
    # (bays between the joints that are drawn above, so that no two joints lie closer than the picture can show; the outlet of the air conditioning keeps its place)
    bays = [(a, b, 0.16, 2.72, 2) for a, b in ((26.4, 28.3), (28.3, 30.2), (32.3, 34.4), (39.6, 41.4), (41.4, 43.2), (43.2, 44.4))] + [(30.2, 32.3, 0.16, 1.02, 1), (30.2, 32.3, 2.12, 2.72, 1)] + [(a, b, 0.14, 1.30, 2) for a, b in ((48.1, 50.6), (51.0, 53.4), (53.9, 55.6), (56.0, 57.8))] + [(a, b, 0.32, 1.30, 1) for a, b in ((18.2, 19.9), (20.4, 22.5), (22.9, 25.2))]
    for s0, s1, z0, z1, n in bays:
        for a, b, u, v in split(s0, s1, z0, z1, n):
            door = rnd.random() < 0.40; tone(a, b, u, v, rnd.choice((-0.05, -0.03, 0.0, 0.03, 0.06, 0.12)) + 0.03); q = 0.03
            for L in ([(a, u), (b, u)], [(a, u), (a, v)], [(b, u), (b, v)], [(a, v), (b, v)]): c.line([(S(x), low(z)) for x, z in L])
            if door and b - a > 0.5 and v - u > 0.3:                                             # (a door in the plate, with its own print)
                w, h = rnd.uniform(0.35, 0.62) * (b - a), rnd.uniform(0.4, 0.7) * (v - u); x, z = (a + b) / 2 + rnd.uniform(-0.1, 0.1) * (b - a), (u + v) / 2; c.ring(S(x), low(z), w, h, 0.05, gap=rnd.random() < 0.35); runs.append((x + w / 2, z + rnd.uniform(-0.4, 0.4) * h, rnd.uniform(0.02, 0.06), rnd.uniform(0.3, 1.3), rnd.uniform(0.35, 0.8)))
            for i in range(rnd.randint(1, 4)): runs.append((b, rnd.uniform(u + q, v - q), rnd.uniform(0.012, 0.055), rnd.uniform(0.15, 1.2), rnd.uniform(0.3, 0.95)))   # behind the rear joint
            if rnd.random() < 0.6: runs.append((a + 0.05, u + 0.01, 0.022, b - a, rnd.uniform(0.2, 0.5)))                                                                  # along the lower joint
    for a, z in ((30.6, 1.55),): tone(a - 0.26, a + 0.26, z - 0.36, z + 0.36, 0.85); runs += [(a + 0.3, z - 0.10, 0.13, 1.3, 0.62), (a + 0.3, z + 0.16, 0.09, 0.9, 0.45), (a + 0.3, z - 0.3, 0.03, 0.8, 0.5)]   # the outlet of the air conditioning and its brown trail [seen]
    for a, z, m, n in ((28.7, 1.95, 4, 3), (33.3, 1.35, 3, 4), (41.7, 0.75, 4, 3), (43.3, 1.9, 2, 4)):
        for i in range(m): [c.mark(S(a + 0.075 * i), low(z + 0.075 * j), 0.034, 0.034, 0.017) for j in range(n)]                                                         # groups of small holes [seen]
    for i in range(14): a = rnd.choice((rnd.uniform(18.5, 34.0), rnd.uniform(46.5, 57.0))); c.letters(rnd, S(a), low(rnd.uniform(0.3, 1.6)), rnd.uniform(0.10, 0.22), rnd.uniform(0.04, 0.08), rnd.randint(1, 2))
    return runs


def wing(C, k):
    """upper face: grey protective coat between the spars, slats, spoilers, flaps; lower face: the row of tank hatches [all inf: placed as on the type, from photographs taken out of cabin windows and from below]"""
    slat = lambda z: le(z) + np.where(z < 9.4, 1.02 - 0.02 * z, 0.86 - 0.016 * (z - 9.4)); front = lambda z: le(z) + 0.150 * (te(z) - le(z)) + 0.20; rear = lambda z: np.where(z < 11.0, le(z) + (0.735 - 0.0095 * (z - 3)) * (te(z) - le(z)), le(z) + 0.655 * (te(z) - le(z)))
    for face in (0, 1):
        c = C['wing', face]; rnd = random.Random(77 + face); P = lambda f, a, b, n=24: [(z, float(f(z))) for z in np.linspace(a, b, n)]; z, x = c.A, c.B; H_, W_ = z.shape
        n1 = noise(W_, H_, 26, 170, 41 + face); n2 = noise(W_, H_, 90, 60, 51 + face); chord = lambda q, a, b: [(q, float(a(q))), (q, float(b(q)))]
        # slats: their aft edge and the cuts between them
        for a, b in ((4.3, 8.9), (11.4, 30.3)): c.line(P(slat, a, b, 40), gap=True)
        for q in (4.3, 8.9, 11.4, 14.1, 16.8, 19.5, 22.2, 24.9, 27.6, 30.3): c.line(chord(q, le, slat), gap=True)
        c.line(P(front, 3.0, 30.4)); c.line(P(rear, 3.0, 30.4)); c.line([(30.45, float(le(30.45))), (30.45, float(te(30.45)))], gap=True)
        # flaps, flaperon, aileron: the cuts across; the line where the spoilers and the flaps begin
        hinge = lambda q: np.where(q < 11.0, 37.95, te(q) - 0.245 * (te(q) - le(q)))
        c.line(P(hinge, 3.2, 8.7), gap=True, w=0.010); c.line(P(hinge, 11.0, 23.2), gap=True, w=0.010); c.line(P(lambda q: te(q) - 0.21 * (te(q) - le(q)), 23.4, 29.8), gap=True)
        for q in (8.75, 11.05, 23.3): c.line(chord(q, hinge, te), gap=True)
        c.line([(29.8, float(te(29.8) - 0.21 * (te(29.8) - le(29.8)))), (29.8, float(te(29.8)))], gap=True)
        for q in np.arange(5.2, 29.5, 2.35): c.line(chord(q, front, rear))
        if face == 0:
            c.field(np.maximum(np.maximum(front(z) + 0.05 - x, x - rear(z) + 0.05), np.maximum(3.0 - z, z - 30.3)))                                        # the coat
            for f in (0.33, 0.66): c.line(P(lambda q: front(q) + f * (rear(q) - front(q)), 3.0, 29.0))
            for a, b, m in ((3.6, 8.5, 2), (12.2, 22.9, 5)):                                                                                              # spoilers
                for i in range(m + 1): q = a + (b - a) * i / m; c.line(chord(q, lambda v: rear(v) + 0.10, hinge), gap=True)
                c.line(P(lambda v: rear(v) + 0.10, a, b), gap=True)
            for a, b in ((3.5, 8.9), (11.2, 29.6)):                                                                                                       # lines and words that keep feet off
                c.stroke(P(lambda v: front(v) + 0.26, a, b, 40), 0.022); c.stroke(P(lambda v: rear(v) - 0.24, a, b, 40), 0.022)
                q = a + 0.8
                while q < b - 0.5: c.letters(rnd, q, float(front(q)) + 0.36 + 0.02, 0.42, 0.055, 1, 1.0); c.letters(rnd, q + 0.5, float(rear(q + 0.5)) - 0.36, 0.42, 0.055, 1, 1.0); q += 2.2
            c.stroke([(3.45, 31.2), (4.6, 32.4), (4.6, 35.6)], 0.05)                                                                                      # way to the overwing slide
            c.add(0.06 + 0.10 * np.clip(n1 - 0.45, 0, 1) + 0.12 * (n2 - 0.4)); c.add(0.20 * np.clip(n1 - 0.5, 0, 1) * smooth(0, 1.2, x - hinge(z)))
            for q0, w_ in ((9.95, 0.75),): c.add(0.10 * np.exp(-((z - q0) / w_) ** 2) * smooth(1.5, 6, x - le(z)) * n1)
        else:
            c.field(np.maximum(np.maximum(front(z) - x, x - rear(z)), np.maximum(3.0 - z, z - 30.3)))
            mid = lambda q: front(q) + 0.46 * (rear(q) - front(q))
            hr = random.Random(11); smudge = np.zeros_like(c.dirt); q = 4.4                                                                               # tank hatches between the ribs: flush ovals that one sees by the dirt round them more than by their joint, no two alike [seen on photographs from below]
            while q < 29.6:
                for d in ((0.0,) if q > 12 else (0.0, -1.55, 1.35)):
                    if hr.random() < 0.10 and d == 0.0 or hr.random() < 0.35 and d: continue
                    a, b = q + hr.uniform(-0.05, 0.05), float(mid(q)) + d + hr.choice((-0.14, 0.0, 0.14)) * (d == 0.0) + hr.uniform(-0.05, 0.05); c.ring(a, b, 0.27, 0.43, 0.135, gap=False)
                    r = np.hypot((z - a) / 0.17, (x - b) / 0.255); f = hr.uniform(0.05, 0.30); smudge = np.maximum(smudge, f * np.exp(-((r - 1.0) / 0.20) ** 2) * (0.35 + 1.1 * n2) + hr.uniform(0.0, 0.10) * (r < 1.0))
                    if hr.random() < 0.4: smudge = np.maximum(smudge, hr.uniform(0.08, 0.28) * np.exp(-((z - a) / 0.06) ** 2) * np.where(x < b + 0.2, 0, np.exp(-(x - b - 0.2) / hr.uniform(0.3, 0.9))))
                q += hr.uniform(0.72, 0.98)
            c.add(smudge)
            for f in (0.22, 0.72): c.line(P(lambda q: front(q) + f * (rear(q) - front(q)), 3.0, 29.0))
            for i in range(30): q = rnd.uniform(4, 29); c.mark(q, float(rear(q)) - rnd.uniform(0.2, 2.0) * 0.4, 0.05, 0.05, 0.02)
            c.ring(20.5, float(front(20.5)) + 0.25, 0.5, 0.32, 0.05); c.letters(rnd, 20.5, float(front(20.5)) + 0.55, 0.3, 0.08, 1); c.ring(6.6, float(front(6.6)) + 0.6, 0.9, 0.5, 0.05, gap=False)
            c.add(0.10 + 0.22 * np.clip(n1 - 0.46, 0, 1) * 1.6 + 0.10 * (n2 - 0.4)); c.add(0.30 * np.clip(n1 - 0.44, 0, 1) * smooth(0.45, 0.95, c.u))
            for i in range(70): q = rnd.uniform(3.6, 29.5); x0 = float(mid(q)) + rnd.uniform(-0.3, 2.2) * (1 - q / 40); c.add(rnd.uniform(0.05, 0.26) * np.exp(-((z - q) / rnd.uniform(0.015, 0.05)) ** 2) * np.where(x < x0, 0, np.exp(-(x - x0) / rnd.uniform(0.5, 2.5))))
            c.add(0.30 * np.exp(-((z - 9.9) / 0.85) ** 2) * smooth(3.0, 7.5, x - le(z)) * (0.35 + n1))                                                       # behind the engine


def cowl(c, k):
    """station from the lip in metres, way round from the top. Joints measured on the photograph (0.57, 1.66, 3.60 m behind the lip); hatches, latches and small print inf"""
    full = math.pi * ENG_R; s = c.s; q = c.B
    c.g = np.minimum(c.g, np.clip(0.5 + (s - 0.55) / (2 * D_GW), 0, 1)).astype(np.float32)
    c.line([(0.55, 0), (0.55, full)]); c.line([(1.66, 0), (1.66, full)], gap=True); c.line([(3.60, 0), (3.60, full)], gap=True, w=0.004)
    c.line([(1.66, full - 0.02), (5.8, full - 0.02)], gap=True); c.line([(1.66, 0.42), (5.8, 0.42)], gap=True)
    rnd = random.Random(5)
    for a in np.arange(1.95, 3.5, 0.42): c.ring(a, full - 0.10, 0.20, 0.09, 0.02)                                                                         # latches
    for a in np.arange(3.9, 5.5, 0.50): c.ring(a, full - 0.10, 0.22, 0.09, 0.02)
    c.ring(2.35, 0.62 * full, 0.62, 0.50, 0.06); c.ring(2.95, 0.80 * full, 0.40, 0.32, 0.05); c.ring(4.55, 0.70 * full, 0.34, 0.34, 0.17, gap=False)
    c.stroke([(1.92, 0.66 * full), (1.86, 0.93 * full)], 0.02); c.letters(rnd, 2.18, 0.70 * full, 0.24, 0.14, 2); c.letters(rnd, 2.15, 0.52 * full, 0.34, 0.09, 1); c.letters(rnd, 2.9, 0.87 * full, 0.4, 0.1, 2); c.mark(4.75, 0.55 * full, 0.10, 0.12, 0.05)
    c.letters(rnd, 4.6, 0.40 * full, 0.4, 0.08, 1)
    n = noise(c.w if hasattr(c, 'w') else ENG['w'], ENG['h'], 210, 5, 61); m = noise(ENG['w'], ENG['h'], 90, 40, 62); low = smooth(0.62, 1.0, c.th / math.pi)
    c.add(0.05 + 0.09 * (m - 0.4)); c.add(low * (0.08 + 0.55 * np.clip(n - 0.45, 0, 1)) * smooth(1.4, 3.0, s)); c.add(0.25 * np.clip(n - 0.5, 0, 1) * smooth(4.6, 5.7, s))
    c.add(0.35 * np.exp(-((q - full) / 0.16) ** 2) * smooth(2.4, 3.6, s) * (0.4 + n))


def tail(C, k):
    c = C['fin']; Y = lambda u, y: (float(fin_le(y) + u * (fin_te(y) - fin_le(y))), y)
    top, tab = RUD_TOP * KM, TAB[0] * KM; R = lambda y: (float(fin_hinge(y)), y)               # the seam of the rudder lies where the rudder of the model turns; a seam, not a gap: it is hardly seen on 80062622
    c.field(np.maximum(c.A - fin_le(c.B) - 0.15, 3.5 - c.B)); c.line([(float(fin_le(y)) + 0.15, y) for y in (3.5, 12.6)]); c.line([Y(0.165, 3.3), Y(0.165, 12.6)]); c.line([R(2.55), R(top)])
    c.line([Y(TAB[1], 2.4), Y(TAB[1], tab)]); c.line([Y(TAB[1], tab), Y(1.0, tab)], gap=True)                                                                  # the tab with the slit at its upper end [measured on 83957670 and 193608724]
    j = 71.75 * KM; c.line([(j, top), (j, 12.88)], gap=True); c.line([(j, top), (j + 0.45, top)], gap=True); c.line([(j + 0.45, top), Y(1.0, top)])            # the joints over the rudder [the same]
    for y in (4.9, 6.7, 8.6, 10.4): c.line([Y(0.165, y), R(y)])
    for y in (7.80 * KM, 9.57 * KM): c.line([R(y), Y(1.0, y)])                                 # [the same]
    c.ring(*Y(0.40, 3.9), 0.8, 0.5, 0.05, gap=False)
    n = noise(FIN['w'], FIN['h'], 90, 7, 71); c.add(0.04 + 0.12 * np.clip(n - 0.48, 0, 1) + 0.08 * smooth(0.65, 1, c.u) * n)
    c = C['stab']; X = lambda u, z: (float(stab_le(z) + u * (stab_te(z) - stab_le(z))), z)
    c.field(np.maximum(c.u - 0.075, 1.6 - c.B)); c.line([X(0.075, 1.6), X(0.075, 10.7)], gap=True); c.line([(stab_hinge(0.85), 0.85), (stab_hinge(10.08), 10.08)], gap=True, w=0.004); c.line([X(0.24, 1.6), X(0.24, 10.7)]); c.line([X(0.0, 10.55), X(1.0, 10.55)])
    for z in (3.4, 5.2, 7.0, 8.8): c.line([X(0.24, z), (stab_hinge(z), z)])
    n = noise(STAB['w'], STAB['h'], 90, 6, 72); c.add(0.06 + 0.20 * np.clip(n - 0.46, 0, 1) + 0.10 * smooth(0.6, 1, c.u) * n)


# ---- lettering: the drawings are those of the livery (brands/CES.py)
TITLES = ((7.78, 16.12, 0.50, 0.97), (18.43, 29.20, 0.68, 0.76)); Y0 = 0.30
def deck(d, side, G):
    import CES
    k = G['k']; K = DECK['k']; wy = WIN_Y * k; top = Y0 + DECK['h'] / K                         # (model units: lowest edge Y0, highest edge top)
    X = lambda s: (s - DECK['s0']) * K; V = lambda y: (top - y) * K; flip = side == 1
    def put(img, s0, s1, y, h, ch, col):                                                        # (brands/CES.py gives places in model units already)
        im = img if not flip else img.transpose(0); d.put(im, X(s0), V(wy + y + h), (s1 - s0) * K, h * K, {ch: col})    # starboard: mirrored here, because the shader runs along the station on both sides
    from PIL import Image
    zh = CES.zh(-1 if flip else 1); (a, b, y, h), e = TITLES
    put(crop(zh), a, b, y, h, 0, RED); put(crop(CES.en()), *e, 1, BLUE)
    al = alliance(900); H_ = 6.417; w = 0.15 * H_; s = DOORS[0] * k - 0.29 * H_; put(al, s - w / 2, s + w / 2, 0.06 * H_ - w / 2, w, 2, GREY)


def crop(im): return im


def alliance(px):
    """the grey mark of the alliance behind the cockpit, in the lines a close look shows: ring, three waves, lettering round the upper left (our own drawing, simplified)"""
    from paint import svg_image
    a = [math.radians(v) for v in (190, 168, 146, 124, 102, 80, 57)]; let = ''.join(f'<text x="0" y="0" font-family="DejaVu Sans" font-weight="bold" font-size="13.5" text-anchor="middle" transform="translate({50 + 40 * math.cos(t):.1f} {50 - 40 * math.sin(t):.1f}) rotate({90 - math.degrees(t):.0f})">{ch}</text>' for t, ch in zip(a, 'SKYTEAM'))
    wave = ''.join(f'<path d="M{27 + i * 2.5} {52 + i * 9.5} C{36 + i * 2.5} {42 + i * 9.5} {44 + i * 2} {42 + i * 9.5} {52 + i * 1.5} {49 + i * 9} S{66 + i} {55 + i * 8.5} {76 - i * 1.5} {44 + i * 9}" fill="none" stroke-width="4.2" stroke-linecap="round" stroke="{GREY}"/>' for i in range(3))
    return svg_image(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><g fill="{GREY}">{let}</g>{wave}<path d="M80 36 A32 32 0 0 1 24 72" fill="none" stroke-width="3.6" stroke-linecap="round" stroke="{GREY}"/></svg>', px)


def sign(d, G):
    import CES
    im = CES.swallow(1200); w, h = SIGN['w'], SIGN['h']; sw, sh = SW['w'] * SIGN['k'], SW['h'] * SIGN['k']; d.put(im, (w - sw) / 2, (h - sh) / 2, sw, sh, {0: RED, 1: BLUE})


# the swallow: its beak on the leading edge, the blue tip on the trailing edge, 4.73 m high. Laid over three photographs square from the side (83957670, 83940975, 193608724), each brought on the outline of the fin: they
# agree within 0.1 m, and our drawing covers the mark they show to 94 % (red) and 86 % (blue, whose wings are thin). The picture of the livery, which goes along with the fin of the model, has it within 0.15 m of that
SW = dict(h=4.76, w=5.69, s=68.52, y=6.62)


def data(G):
    k = G['k']
    return dict(v=1, model='b77w', types=['b77w'], sm=S_M, z=[Z0, Z1], r=R, paints=[WHITE, RED, BLUE, GREY], deck=[DECK['s0'], Y0, DECK['k']], fin_y=list(FIN_Y), stab_z=list(STAB_Z), win=[WIN_S0 * k, WIN_P * k, WIN_Y * k], sign_k=SIGN['k'],
                sign=[SW['s'], SW['y']], refs=REFS)
