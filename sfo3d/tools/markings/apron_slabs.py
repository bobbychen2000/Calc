#!/usr/bin/env python3
"""Where the aprons are laid of concrete slabs -> tools/markings/apron_slabs.json (read by tools/markings/build_surface.py, which draws concrete
with slab joints there and aged asphalt without joints on the rest of the aprons).

Read on USDA NAIP 2024 (public domain, 20 May 2024, 0.6 m) laid on the runway grid, with the colour differences raised five times: concrete is
beige (red over blue by 7 levels and more) or, where it is new, near white; the asphalt around it is neutral grey with long lane seams. The slab
areas have straight outlines along the grid with bevelled corners. Corners below are read by eye to about 1 m [obs]; every side longer than 9 m is then
moved to the strongest step in colour within 2.5 m of it (median along the side), where there is one: sides under roofs, aircraft or carts stay as read.
Looked at and found to be asphalt (paving lanes 4 m wide, no panels, the grey of the other asphalt): the stands east of the north field (s -312 to -248).

  python3 tools/markings/apron_slabs.py [--overlay DIR]
  python3 tools/markings/apron_slabs.py --joints       how dark a joint between two slabs can be at most, on a clean field (nothing is written)

Needs refs/cache/naip/naip_2024_sfo_utm10n.tif (tools/imagery/naip_fetch.py)."""
import json, os, subprocess, sys
import cv2, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from hold_signs import ROOT, patch

# s, t in metres (runway grid of js/geo.js); parts under buildings are only closed roughly
SLABS = {
    'Boarding Area G': [(-1300, -301.5), (-1078, -301.5), (-1078, -289), (-1049, -289), (-1049, -403), (-1031, -403), (-1031, -467), (-1300, -467), (-1346, -426), (-1346, -346), (-1319, -319.5)],
    'Boarding Area G, east side': [(-981, -234), (-930, -234), (-930, -371), (-970, -371), (-1000, -340), (-1000, -262), (-981, -262)],
    'north bay of the international terminal': [(-924, -490), (-937, -486), (-952, -497), (-961, -505), (-968, -518), (-969, -543), (-985, -571), (-994, -596), (-999, -620), (-1008, -643), (-1012, -655), (-995, -672), (-920, -662), (-920, -610), (-905, -560), (-885, -525), (-905, -505)],
    'Boarding Area F': [(-740, -230), (-676, -230), (-634, -271), (-634, -425), (-655, -440), (-690, -450), (-750, -450), (-800, -455), (-850, -470), (-861, -455), (-880, -446), (-879, -432), (-870, -423), (-858, -419), (-840, -410), (-823, -401), (-800, -398), (-786, -391), (-786, -271)],
    'Boarding Area F, new slabs on the west side': [(-803, -272), (-785, -272), (-785, -350), (-803, -338)],
    'Boarding Area E': [(-522.5, -275), (-509, -260), (-518, -252), (-502, -239), (-488, -241), (-471, -229.5), (-409.5, -229.5), (-378, -251.5), (-359, -278), (-336, -271), (-318.5, -292), (-303, -302), (-315, -321), (-303, -335), (-285, -337), (-272, -350), (-272, -480), (-300, -494), (-425, -494), (-425, -533), (-460, -533), (-460, -482), (-480, -440), (-500, -424), (-546, -421), (-546, -393), (-527, -391), (-522.5, -384)],
    'Boarding Area A': [(-1435, -651), (-1457, -682), (-1466, -690), (-1466, -700), (-1479, -700), (-1479, -822), (-1457, -844), (-1441, -853), (-1097, -853), (-1092, -830), (-1100, -795), (-1060, -780), (-1060, -740), (-1005, -728), (-1009, -700), (-1015, -680), (-1047, -651)],
    'Boarding Area D': [(-466, -593), (-288, -593), (-266, -615), (-265, -745), (-272, -762), (-286, -768.5), (-409, -768.5), (-425, -757), (-450, -750), (-452, -700), (-472, -690), (-472, -640)],
    'Boarding Areas B and C': [(-460, -772), (-414, -772), (-414, -842), (-316, -842), (-316, -1245), (-322, -1270), (-331, -1298), (-340, -1322), (-352, -1338), (-529, -1338), (-529, -1003), (-554, -1003), (-554, -983.5), (-629, -983.5), (-654, -1003), (-674.5, -1003), (-674.5, -1362), (-705, -1396), (-858, -1396), (-883, -1366), (-883, -1054), (-871, -1049), (-808, -1036), (-735, -990), (-735, -905), (-500, -905), (-460, -850)],
    'pad between G and A': [(-1333.7, -542.2), (-1140, -542.2), (-1140, -572.8), (-1184.6, -572.8), (-1184.6, -557.5), (-1200, -557.5), (-1200, -565), (-1192, -565), (-1192, -572.8), (-1333.7, -572.8)],
    'pale pad between G and A': [(-1311.5, -594.7), (-1261, -594.7), (-1261, -618), (-1311.5, -618)],
    'stands south of A': [(-1448.7, -938.5), (-1210.7, -938.5), (-1210.7, -956), (-1232, -975), (-1247.8, -975), (-1247.8, -999.5), (-1409.5, -999.5), (-1409.5, -975), (-1448.7, -975)],
    'remote stands south-west': [(-1002, -1174), (-966.5, -1174), (-966.5, -1314.7), (-990, -1314.7), (-990, -1334), (-1006, -1349), (-980, -1383), (-955.5, -1418), (-969, -1435), (-1012, -1420), (-1060, -1388), (-1049, -1366), (-1074, -1342), (-1060, -1310), (-1042, -1280), (-1040, -1218), (-1022, -1188)],
    'pale pad south-west': [(-950, -1260.5), (-914, -1260.5), (-914, -1310.5), (-950, -1310.5)],
    'cargo stands north-west': [(-2180, -228), (-2083, -228), (-2072, -258), (-2059, -258), (-2054, -278), (-2072, -298), (-2090, -320), (-2117, -343), (-2128, -355), (-2150, -390), (-2170, -395), (-2230, -330), (-2246, -313), (-2290, -275), (-2300, -255), (-2263, -213), (-2236, -232)],
    'cargo pad west of A': [(-1663, -600), (-1645, -591), (-1598, -643), (-1620, -666), (-1679, -618)],
    'north field, general aviation': [(-1491.5, 467.8), (-1380.4, 467.8), (-1380.4, 471.6), (-1364.4, 471.6), (-1364.4, 463.3), (-1257, 463.3), (-1257, 474), (-1234.8, 474.8), (-1220.4, 495.6), (-1209, 510), (-1190, 529), (-1194.8, 559.6), (-1172.4, 577), (-1146.8, 578.8), (-1137, 596), (-1110, 634), (-1092, 635), (-1092, 460.4), (-1095.6, 448.8), (-1491.5, 448.8)],
    'north field, west stands': [(-1078, 497), (-1017.4, 497), (-1017.4, 779), (-1060, 779), (-1068, 770), (-1068, 697), (-1078, 694)],
    'north field, middle stands': [(-961, 497.3), (-833.3, 497.3), (-833.3, 947.7), (-893.8, 947.7), (-893.8, 776.7), (-961, 776.7)],
    'north field, east stands': [(-779.3, 494.7), (-737.2, 494.7), (-737.2, 930), (-768, 930), (-768, 944), (-779.3, 944)],
    'north field, pad by the tanks': [(-725.8, 575.5), (-653, 575.5), (-653, 531.6), (-725.8, 531.6)],
    'coast guard, north pad': [(-1838.8, 862.8), (-1820, 870.8), (-1810, 852.8), (-1828.8, 842.8)],
    'coast guard, south pad': [(-1816.8, 818), (-1798, 828), (-1788, 810.8), (-1806.8, 800)],
    'coast guard, apron': [(-1842, 670), (-1786, 697), (-1774, 670), (-1812, 647)],
}
HOLES = {'service yard of Boarding Area B': [(-490, -914), (-465, -914), (-439, -963), (-437, -1001), (-481, -1001), (-485, -970), (-500, -935)]}          # asphalt inside
# ground inside the ring of terminals (car park, roads; the outline runs under the roofs): not looked at here, build_surface.py leaves it as it is
# asphalt covered by parked baggage carts on the picture, read by eye: drawn as asphalt, not as the picture of the carts
ASPHALT = {'between the stands south of A and the road along the fence': [(-1440, -985), (-1258, -985), (-1258, -1018), (-1411, -1018), (-1417, -1014.5)],
    'west of the remote stands': [(-1690, -836), (-1668, -836), (-1641, -872), (-1641, -905), (-1632, -915), (-1650, -938), (-1662, -952), (-1688, -930), (-1688, -905), (-1665, -885), (-1678, -850)]}
LANDSIDE = [(-908, -650), (-902, -590), (-880, -540), (-845, -505), (-800, -482), (-740, -470), (-660, -472), (-600, -482), (-560, -512), (-535, -560), (-522, -650), (-512, -720), (-530, -790), (-580, -850), (-640, -882), (-720, -895), (-790, -908), (-850, -880), (-900, -830), (-945, -775), (-950, -700), (-925, -665)]


def grid():
    r = subprocess.run(['node', '--no-warnings', '--input-type=module', '-e', 'const G = await import(%s); console.log(JSON.stringify([G.V, G.U]))' % json.dumps('file://%s/js/geo.js' % ROOT)], capture_output=True, text=True, check=True); return [np.array(v) for v in json.loads(r.stdout)]


def fit(ring, V, U):
    """every long side to the strongest step in colour; the corners are cut anew"""
    P = np.array(ring, float); n = len(P); a = sum(P[i][0] * P[(i + 1) % n][1] - P[(i + 1) % n][0] * P[i][1] for i in range(n)); L = []; moved = []
    for i in range(n):
        p, q = P[i], P[(i + 1) % n]; l = np.hypot(*(q - p)); t = (q - p) / l; m = np.array([t[1], -t[0]]) * np.sign(a); best = 0.0          # m: outwards
        if l > 9:
            c = (p + q) / 2; w = lambda v: np.array([v[0] * V[0] + v[1] * U[0], -(v[0] * V[1] + v[1] * U[1])]); C, u = w(c), w(m); px = 0.15; im = cv2.GaussianBlur(patch(C, u, max(4, l / 2 - 1.5), 6, 6, px).astype(np.float32), (0, 0), 1.5); r = np.median(im, 1)[::-1]          # profile from the inside to the outside, -6 .. 6 m
            f = (r[:, 2] - r[:, 0]) + 0.5 * r.mean(1); o = -6 + (np.arange(len(f)) + 0.5) * px; k = [(f[(o > x - 2.6) & (o < x - 0.4)].mean() - f[(o > x + 0.4) & (o < x + 2.6)].mean(), x) for x in np.arange(-2.5, 2.51, 0.1)]; v, x = max(k)
            if v > 5 and abs(x) < 2.25: best = x; moved.append(x)
        L.append((p + m * best, t, m))
    out = []
    for i in range(n):
        (p, t, _), (q, u, _) = L[i - 1], L[i]; d = t[0] * u[1] - t[1] * u[0]
        out.append(p + t * (((q - p)[0] * u[1] - (q - p)[1] * u[0]) / d) if abs(d) > 0.2 else (q + p + t * ((P[i] - p) @ t) + u * ((P[i] - q) @ u)) / 2)
    return [[round(float(v), 1) for v in p] for p in out], moved


def main():
    V, U = grid(); out = dict(note='corners in s, t (runway grid, js/geo.js), metres; read and fitted on USDA NAIP 2024 (public domain) by tools/markings/apron_slabs.py', src='obs', slabs={}, holes={}, asphalt=ASPHALT, landside=LANDSIDE); mv = []
    for k, T in (('slabs', SLABS), ('holes', HOLES)):
        for name, r in T.items():
            q, m = (fit(r, V, U) if k == 'slabs' else ([list(p) for p in r], [])); far = max(np.hypot(*(np.array(a) - b)) for a, b in zip(q, r)); mv += m; out[k][name] = q; print('%-42s %2d of %2d sides fitted, moved %s; corners at most %.1f m' % (name, len(m), len(r), ' '.join('%.1f' % v for v in m), far))
    print('median move %.2f m, 90 %% under %.1f m' % (np.median(np.abs(mv)), np.percentile(np.abs(mv), 90))); s = json.dumps(out, indent=1); s = __import__('re').sub(r'\[\s+(-?[\d.]+),\s+(-?[\d.]+)\s+\]', r'[\1, \2]', s); open(os.path.join(ROOT, 'tools', 'markings', 'apron_slabs.json'), 'w').write(s + '\n')
    if '--overlay' in sys.argv:
        d = sys.argv[sys.argv.index('--overlay') + 1]; w = lambda s, t: np.array([s * V[0] + t * U[0], -(s * V[1] + t * U[1])])
        for k, (name, r) in enumerate(out['slabs'].items()):
            R = np.array(r); lo, hi = R.min(0) - 25, R.max(0) + 25; c = (lo + hi) / 2; h = (hi - lo) / 2; px = max(0.3, 2 * h.max() / 1500); im = patch(w(*c), w(0, 1), h[0], h[1], h[1], px).astype(np.float32); g = im.mean(2, keepdims=True); im = np.clip((g - 198) * 2 + 150 + 5 * cv2.GaussianBlur(im - g, (0, 0), 1), 0, 255).astype(np.uint8)
            for x in list(out['slabs'].values()) + list(out['holes'].values()): cv2.polylines(im, [np.round(np.stack([(np.array(x)[:, 0] - lo[0]) / px, (hi[1] - np.array(x)[:, 1]) / px], -1) * 8).astype(np.int32)], True, (255, 0, 255), 1, cv2.LINE_AA, 3)
            cv2.imwrite(os.path.join(d, 'slabs_%02d.png' % k), im)



def joints():
    """the picture folded on every slab length from 3.5 to 8.5 m: the darkest line that repeats, as millimetres of black (js/three/ground.js draws 25 mm, 30 % darker: 7.5)"""
    from scipy.ndimage import gaussian_filter1d as smooth
    V, U = grid(); px = .15
    for name, s0, t0, a, b in (('slabs south of A', -1408, -996, 146, 54), ('asphalt beside them', -1420, -930, 200, 30)):
        c = (s0 + a / 2, t0 + b / 2); im = patch(np.array([c[0] * V[0] + c[1] * U[0], -(c[0] * V[1] + c[1] * U[1])]), np.array([U[0], -U[1]]), a / 2, b / 2, b / 2, px).astype(float).mean(2); im = np.clip(im / np.median(im), .8, 1.2)
        for ax, k in ((0, 'across s'), (1, 'across t')):
            p = np.median(im - smooth(im, 3 / px, axis=1 - ax), axis=ax); x = (np.arange(len(p)) + .5) * px; best = (0, 0)
            for P in np.arange(3.5, 8.51, .02):
                f = (x[:, None] - np.arange(0, P, .15)[None]) / P; m = abs(f - np.round(f)) * P < .6; best = min(best, (((p[:, None] * m).sum(0) / m.sum(0) - (p[:, None] * ~m).sum(0) / (~m).sum(0)).min(), P))
            print('%-20s %s: at most %.1f mm of black, every %.2f m' % (name, k, -1200 * best[0], best[1]))


if __name__ == '__main__': joints() if '--joints' in sys.argv else main()
