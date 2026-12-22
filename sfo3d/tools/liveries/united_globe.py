"""United's tail: the globe of the 2010 "Globe" and of the 2019 livery, and the halftone of the 2019 fin, as geometry.

Both liveries show the same drawing: a globe seen from outside (orthographic), its pole near the leading edge, wide arcs
(parallels) round the pole and a few long tiles between meridians that fan out down and aft, cut off by the fuselage, the
leading edge and the rim of the globe. Measured in metres on the fin plane of two photographs (Wikimedia Commons, reference
only, nothing traced or used as a picture), after a camera fit on the doors of the aircraft:
  globe  N2639U 777-300ER, 24 May 2026 (File:N2639U NRT 2026-05-24.jpg): 1.1 px camera error, 1 px = 3.4 cm; 236 points on five
         parallels and 58 on the rim fit with 3.3 cm rms (11 cm at most); the parallels are equally spaced (16.0 deg);
  blue   N22995 787-9, 24 Oct 2026 (File:N22995 @ KSFO, 2026-10-24.jpg): 1 px = 4.1 cm; 80 points on four parallels and 17 on the
         rim fit with 3.2 cm rms (12 cm at most, at the thin upper ends of the arcs). The arcs of this drawing map onto the other one's by a
         scale, a turn of 5.5 deg and 4 % of stretch with 3.7 cm rms: one construction, two sizes.
The edges of the tiles keep their longitude from band to band within about 1 deg on both, so a tile is an interval of longitude.

A model's fin differs from the real one (its leading edge is up to 0.9 m off), so the picture is placed by fin coordinates: the
same fraction of the chord at the same fraction of the height as on the photograph.
"""
import numpy as np

# s aft of the nose, y above the fuselage centre line (m); sphere: centre s0, y0, radius R, direction of the pole (az in the
# picture, counted from the nose upwards; el towards the viewer), aspect and shear of the picture; lat = the parallels, bars =
# the tiles (longitude intervals, degrees); le / te / hinge = (s at y = 0, ds/dy) of the edges of the REAL fin; y = root and tip
GLOBE = dict(s0=64.22, y0=4.289, R=4.324, az=1.4969, el=0.7142, asp=1.0, shear=0.0,
             lat=(62.9, 46.9, 30.9, 14.9, -1.1, -17.1),
             bars=((-133., -119.), (-115.5, -103.5), (-100.7, -88.0), (-83.9, -73.5), (-69.0, -60.8), (-56.6, -45.0), (-38.2, -29.0), (-19.9, -12.6), (-1.5, 4.5), (18.0, 24.5), (37.4, 90.0)),
             ring=0.105, rim=(-0.05, 0.05), le=(58.29, 0.961), te=(67.54, 0.412), hinge=(64.69, 0.579), y=(3.09, 12.72), front=60.9)
BLUE = dict(s0=52.989, y0=1.922, R=7.088, az=1.7142, el=0.6546, asp=0.9519, shear=-0.0657,
            lat=(71.2, 57.3, 44.7, 31.9, 19.1),
            bars=((-134., -127.6), (-122.4, -115.6), (-110.8, -99.8), (-94.9, -84.9), (-79.3, -69.2), (-63.2, -53.4), (-43.9, -35.7), (-23.8, -16.4), (-2.7, 3.0)),
            dark=1.25, light=1.6, rim=(0.13, 0.25), le=(48.2, 1.014), te=(57.71, 0.415), hinge=None, y=(2.89, 11.65), front=51.0)
# coverage of the light blue in the halftone over the height (m, as above) at 0.6 of the chord; + SLOPE m per chord further aft
HALFTONE = ((8.1, 0.0), (8.7, 0.035), (9.2, 0.10), (9.6, 0.19), (10.0, 0.27), (10.5, 0.39), (11.0, 0.53), (11.5, 0.66), (12.0, 0.80), (12.6, 0.92))
SLOPE = 2.2
# share of Rhapsody Blue over the distance outside the rim (m, on the 787): the fin is darkest just above the globe, also in dots. Between what the blue channel
# gives at 0.6-1.0 m on N22995 (at least 0.5), N37440 (at least 0.3) and United's drawing (0.35, 0.15); no dark left at 1.5-1.8 m on all three; +-0.2
DARK = ((0.2, 0.58), (0.6, 0.50), (0.8, 0.43), (1.0, 0.34), (1.2, 0.23), (1.4, 0.13), (1.6, 0.05), (1.8, 0.0))
PITCH = 0.078        # m between the rows of dots, which run at 45 deg up and down (Fourier peaks of the photograph: 0.082 and 0.075 m, +-45 deg); it grows with the fin: 0.049-0.059 m on N37440's


def fields(g, S, Y):
    """latitude, longitude (deg), their gradients in the picture (deg per m) and the distance from the rim (m, < 0 inside)"""
    v = (Y - g['y0']) / g['R']; u = -(S - g['s0']) / (g['R'] * g['asp']) - g['shear'] * v
    r = np.hypot(u, v); k = np.minimum(1.0, 0.9995 / np.maximum(r, 1e-9)); u1, v1 = u * k, v * k; w = np.sqrt(np.maximum(1 - u1 * u1 - v1 * v1, 1e-3))
    az, el = g['az'], g['el']; p = np.array([np.cos(el) * np.cos(az), np.cos(el) * np.sin(az), np.sin(el)])
    e1 = np.array([np.sin(az), -np.cos(az), 0.0]); e2 = np.cross(p, e1)
    dot = lambda q: u1 * q[0] + v1 * q[1] + w * q[2]
    grad = lambda q: (q[0] - u1 / w * q[2], q[1] - v1 / w * q[2])
    A, B, C = dot(e1), -dot(e2), dot(p); (Au, Av), (Bu, Bv), (Cu, Cv) = grad(e1), grad(-e2), grad(p); q2 = np.maximum(A * A + B * B, 1e-6)
    lat = np.degrees(np.arcsin(np.clip(C, -1, 1))); lon = np.degrees(np.arctan2(A, B))
    glat = np.degrees(np.hypot(Cu, Cv) / np.sqrt(q2)) / g['R']; glon = np.degrees(np.hypot(Au * B - A * Bu, Av * B - A * Bv) / q2) / g['R']
    return lat, lon, np.maximum(glat, 1e-3), np.maximum(glon, 1e-3), (r - 1) * g['R']


def edge(c):
    """the leading edge of the model's fin as a curve (it may bend, and runs into the dorsal fillet), from the mesh, as the front facets
    of some fins are not in the livery atlas: heights, foremost stations; the same with the straight edge continued below the knee,
    from which the chord counts; trailing edge"""
    if getattr(c, '_fin_edge', None): return c._fin_edge
    F = c.fin; m, H = c.m, F['yT'] - F['yR']; I = m['idx']; T = c.P[I[(m['zone'][I] == 1).any(1)]]; T = T[T[..., 1].max(1) > F['yR'] - .3 * H]; Y = []; A = []
    for y in np.linspace(T[..., 1].min(), F['yT'], 160):
        x = [];
        for k in range(3):
            a, b = T[:, k], T[:, (k + 1) % 3]; q = (a[:, 1] - y) * (b[:, 1] - y) < 0; a, b = a[q], b[q]; x.append(-(a + (b - a) * ((y - a[:, 1]) / (b[:, 1] - a[:, 1]))[:, None])[:, 0])
        x = np.concatenate(x)
        if len(x): Y.append(y); A.append(x.min())
    Y, A = np.array(Y), np.array(A); j = A.argmin(); Y, A = Y[j:], A[j:]; f = (Y - F['yR']) / H
    u = (f > .4) & (f < .85); far = np.flatnonzero((A < np.polyval(np.polyfit(Y[u], A[u], 1), Y) - .15) & (f > .12) & (f < .4)); knee = f[far[-1] + 1] if len(far) else .12      # (a long dorsal fin: 737, regional jets)
    q = (f > knee) & (f < .94); l = np.polyfit(Y[q], A[q], 1); i = np.flatnonzero(q)[0]; c.long_dorsal = knee > .15; chord = np.where(np.arange(len(Y)) >= i, A, A[i] + l[0] * (Y - Y[i]))
    c._fin_edge = (Y, A, chord); return c._fin_edge


def fin_u(c):
    """share of the chord, 0 = leading edge, 1 = trailing edge"""
    m, _, q = edge(c); k = (q[1] - q[0]) / (m[1] - m[0]); a = np.where(c.y < m[0], q[0] + k * (c.y - m[0]), np.interp(c.y, m, q)); return (c.s - a) / np.maximum(np.polyval(c.fin['te'], c.y) - a, 0.3), a


def area(c, g):
    """fin, rudder and the part of the dorsal fillet the picture reaches (g['front']: its foremost station on the photograph). A long
    dorsal fin stays white ahead of the leading edge carried on straight down to the fuselage (737-9 MAX N37440, File:Boeing 737
    MAX 9 - United Airlines - N37440.jpg [obs]; other types with one [inf])"""
    return (c.part == 'fin') & (on_photo(c, g)[0] > g['front']) & ((fin_u(c)[0] > 0) | (not c.long_dorsal))


def on_photo(c, g, hinge=None):
    """station and height of every fin texel on the photographed fin, and the texel size there; hinge = (s at y = 0, ds/dy) of the
    model's rudder hinge in model units, when it is known: then the chord is mapped in two pieces"""
    F = c.fin; line = lambda q, y: q[0] + q[1] * y
    Y = g['y'][0] + c.fv * (g['y'][1] - g['y'][0]); a, b = line(g['le'], Y), line(g['te'], Y); (fu, ml) = fin_u(c); m = np.maximum(np.polyval(F['te'], c.y) - ml, 0.3)
    if hinge and g['hinge']:
        h = line(g['hinge'], Y); fh = (line(hinge, c.y) - ml) / m
        S = np.where(fu < fh, a + fu / np.maximum(fh, .1) * (h - a), h + (fu - fh) / np.maximum(1 - fh, .05) * (b - h))
    else: S = a + fu * (b - a)
    k = np.sqrt(np.abs(b - a) / m * (g['y'][1] - g['y'][0]) / (F['yT'] - F['yR']))
    return S, Y, c.tex * k


def tiles(g, lon, glon):
    """distance (m, < 0 inside) from the nearest tile"""
    return np.min([np.maximum(a - lon, lon - b) for a, b in g['bars']], 0) / glon


def gold_tail(c, col, hinge=None, le=0.11):
    """2010 Globe livery: blue fin and rudder, gold tiles, white rings of constant width; le = width of the white
    leading edge (m of the photographed fin). The pale lines beside the tiles on small copies of the photograph are its sharpening
    (one pixel at 1920 and at 3840 px, with a dark twin on the blue side): not painted"""
    g = GLOBE; where = area(c, g); S, Y, t = on_photo(c, g, hinge); lat, lon, ga, go, d = fields(g, S, Y); aa = lambda x: np.clip(0.5 - x / t, 0, 1); inside = aa(d)
    c.paint(1.0, col['blue'], where=where); c.paint(aa(tiles(g, lon, go)) * inside, col['gold'], where=where)
    ring = np.min([np.abs(lat - k) + (99 if k < 20 else 0) * (lon > 33) for k in g['lat']], 0) / ga - g['ring'] / 2      # (none on the fillet)
    c.paint(aa(ring) * inside, col['white'], where=where)
    c.paint(aa(np.maximum(g['rim'][0] - d, d - g['rim'][1])), col['white'], where=where)
    leading_edge(c, where, col['white'], le)


def blue_tail(c, col, le=0.33):
    """2019 livery: blue fin, dark next to the globe, that turns light towards tip and trailing edge in halftones, sky-blue tiles; every parallel is a dark
    arc with a light one below it, from which the next tiles hang; white rim, bare leading edge"""
    g = BLUE; where = area(c, g); S, Y, t = on_photo(c, g); lat, lon, ga, go, d = fields(g, S, Y); aa = lambda x: np.clip(0.5 - x / t, 0, 1); inside = aa(d - g['rim'][0])
    c.paint(1.0, col['united'], where=where)
    q = np.array(DARK); c.paint(halftone(S, Y, np.interp(d, q[:, 0], q[:, 1]), t), col['rhapsody'], where=where & (d > 0) & (d < 1.8))
    q = np.array(HALFTONE); cov = np.interp(Y + SLOPE * (fin_u(c)[0] - 0.6), q[:, 0], q[:, 1]); c.paint(halftone(S, Y, cov, t), col['sky'], where=where & (d > -1))
    dark = np.min([np.maximum(k - lat, lat - k - g['dark']) for k in g['lat']], 0) / ga; light = np.min([np.maximum(k - g['light'] - lat, lat - k) for k in g['lat']], 0) / ga
    # beyond the sphere (r > 1) up to the rim line the picture is light, as between the last arc and the rim on the photograph
    a = np.maximum(aa(np.minimum(tiles(g, lon, go), light)) * (1 - aa(dark)), aa(-d))
    c.paint(inside, col['united'], where=where); c.paint(a * inside, col['sky'], where=where)
    c.paint(aa(np.maximum(g['rim'][0] - d, d - g['rim'][1])), col['white'], where=where)
    leading_edge(c, where, col['white'], le)


def halftone(S, Y, cov, t):
    """dots on a square grid turned by 45 deg that cover the share `cov` of the surface: light dots up to a half, dark holes beyond.
    Where a dot is not at least three texels wide the plain share is painted: the smaller sizes of a texture read as a smooth
    gradient of the same mean, without shimmer"""
    a = (S + Y) / np.sqrt(2) / PITCH; b = (S - Y) / np.sqrt(2) / PITCH; f = lambda x, o: np.abs((x + o) % 1.0 - 0.5)
    def dots(o, share): return np.hypot(f(a, o), f(b, o)) - np.sqrt(np.clip(share, 0, 0.7854) / np.pi)      # (< 0 inside; pitch units)
    e = np.maximum(t / PITCH, 1e-6); v = np.where(cov <= 0.5, np.clip(0.5 - dots(0, cov) / e, 0, 1), 1 - np.clip(0.5 - dots(0.5, 1 - cov) / e, 0, 1))
    w = np.clip((PITCH / t - 2.6) / 1.4, 0, 1) * np.clip(cov / 0.02, 0, 1)
    return v * w + cov * (1 - w)


def leading_edge(c, where, color, width):
    """bare / white strip along the leading edge and the top of the dorsal fillet; width in m, square to the edge"""
    m, e, _ = edge(c); H = c.fin['yT'] - c.fin['yR']; q = m < c.fin['yT'] - .06 * H; m, e = m[q], e[q]; i = np.searchsorted(m, m[-1] - .1 * H); m, e = np.append(m, m[-1] + .1 * H), np.append(e, 2 * e[-1] - e[i])      # (straight past the round tip)
    w = width * (c.fin['yT'] - c.fin['yR']) / 9.2; P = np.stack([e, m], -1); q = np.flatnonzero(where & (c.s < np.interp(c.y, m, e) + 6 * w)); d = np.full(len(q), 9.0)
    for a, b in zip(P[:-1], P[1:]):
        v = b - a; t = np.clip(((c.s[q] - a[0]) * v[0] + (c.y[q] - a[1]) * v[1]) / (v @ v), 0, 1); d = np.minimum(d, np.hypot(c.s[q] - a[0] - t * v[0], c.y[q] - a[1] - t * v[1]))
    al = np.zeros(len(c.s)); al[q] = np.clip(0.5 - (d - w) / c.tex[q], 0, 1); c.paint(al, color, where=where)
