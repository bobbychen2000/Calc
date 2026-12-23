#!/usr/bin/env python3
"""Red runway-number boxes (and the black taxiway boxes on their outer side) painted before the runway hold lines
-> data/sfo_holdsigns.json / .js (drawn by js/live/signs.js).

Where they are is measured on USDA NAIP 2024 (public domain, 20 May 2024, 0.6 m): the photograph is cut out square to every hold line and a box
model, blurred like the photograph (sigma 0.42 m), is fitted to it: inner edge, width of the red and of the black part, near edge, depth
(least squares over the colours, Nelder-Mead over the five sizes). What the picture cannot tell comes from FAA AC 150/5340-1M, 4.5 and 4.7: white
letters on red, yellow letters and a 6 in yellow border on black, letters end 15 in inside the box. Read by eye on the same cut-outs, all of them
looked at as overlays: which holds have no box, or only the left one, and which have one runway number instead of two.

  python3 tools/markings/hold_signs.py            fit all (about 3 min with 3 processes)
  python3 tools/markings/hold_signs.py --overlay DIR   the result over the photograph, 40 holds a sheet

Needs refs/cache/naip/naip_2024_sfo_utm10n.tif (tools/imagery/naip_fetch.py). A box laid by the rule and not seen has src 'inf'."""
import argparse, json, math, os, sys, time
from multiprocessing import Pool
for k in ('OMP_NUM_THREADS', 'OPENBLAS_NUM_THREADS'): os.environ.setdefault(k, '1')          # small systems of equations: more threads only wait for each other
import numpy as np, cv2
cv2.setNumThreads(1)
from scipy.ndimage import gaussian_filter
from scipy.optimize import minimize
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))); sys.path[:0] = [os.path.join(ROOT, 'tools', 'imagery'), os.path.join(ROOT, 'tools')]
from common import world_to_utm
DATA = os.path.join(ROOT, 'data'); load = lambda n: json.load(open(os.path.join(DATA, n)))
D = load('sfo_details.json')['holds']; MK = load('sfo_markings.json')['holds']; HOLDS = {**dict(enumerate(D)), **{100 + i: h for i, h in enumerate(MK)}}

# --- read on the photograph (index in sfo_details.holds; 100 + index in sfo_markings.holds)
NONE = {0, 1, 12, 50, 71, 101}                    # hold line painted, no box before it (12: second line of a hold, 101: the other half of line 32)
LEFT = {14, 33, 35, 39, 40, 41, 42, 43, 44, 45, 76, 77, 79, 83, 85, 87}          # only the box left of the centre line
ONE = {26: '10R', 48: '28L', 49: '28L', 89: '19L'}                              # one runway number (hold line at the runway's end)
EXTRA = {100: ('10R-28L', 'T')}                   # hold line known from the photograph only; taxiway T crosses it at an angle
NEW = {59, 61, 78, 81}                            # taxiway W, built after the photograph: boxes by the rule
# start values where the general ones ran into a neighbour (centre line that is not painted, wider box, vehicle, wing)
SEED = {(30, -1): (2.4, 7.2, 1.8, -1.35, 3.9), (34, 1): (.15, 6.0, 2.0, -1.5, 4.0), (66, -1): (1.0, 6.7, 2.1, -2.0, 4.3), (66, 1): (2.05, 6.6, 1.9, -2.0, 4.3), (87, -1): (1.8, 5.9, 1.8, -1.75, 3.9),
        (100, -1): (11.8, 5.9, 1.75, -2.2, 4.0), (100, 1): (4.4, 5.9, 1.75, -2.2, 4.0)}
# read with a scale on the cut-out: a wing hides the inner parts (49), a vehicle stands on the box (84), the box is worn to the colour of the concrete (88)
HAND = {(49, -1): (2.90, 2.70, 2.00, -1.64, 3.85), (49, 1): (3.20, 2.80, 1.70, -1.64, 3.85), (84, 1): (.60, 5.50, 1.75, -1.70, 3.90), (88, 1): (1.25, 4.70, 1.50, -1.60, 3.55)}
RED = {3: 2.52, 6: 4.75, 7: 5.90}; BLACK = {1: 1.76, 2: 2.49}; INNER, TOP, DEPTH = 1.43, -1.40, 3.93         # medians of the 144 boxes fitted
PX, HALF, FWD, BACK, BLUR, MARGIN = 0.15, 36, 2, 11, 0.42, 0.38

_im = None
def patch(p, u, half, back, fwd, px):
    """cut-out of the photograph square to a hold line: up = towards the runway, right = right of travel"""
    global _im
    if _im is None:
        import rasterio
        with rasterio.open(os.path.join(ROOT, 'refs', 'cache', 'naip', 'naip_2024_sfo_utm10n.tif')) as ds: _im = (np.transpose(ds.read([1, 2, 3]), (1, 2, 0))[:, :, ::-1].copy(), ~ds.transform)
    I, T = _im; A, B = np.meshgrid(np.arange(-half, half, px) + px / 2, np.arange(fwd, -back, -px) - px / 2)
    e, n = world_to_utm(p[0] - u[1] * A + u[0] * B, p[1] + u[0] * A + u[1] * B); c = T.a * e + T.b * n + T.c - .5; r = T.d * e + T.e * n + T.f - .5
    return cv2.remap(I, c.astype(np.float32), r.astype(np.float32), cv2.INTER_CUBIC)

def fit(im, x, y, g, side):
    span = lambda c, lo, hi: np.clip((c - lo) / PX + .5, 0, 1) * np.clip((hi - c) / PX + .5, 0, 1)
    o = side * x
    def cost(q):
        inn, wr, wb, top, d = q
        if wr < 1.5 or wb < .3 or d < 2: return 1e9
        X = (o > inn - .9) & (o < inn + wr + wb + 1.3); Y = (y < min(-1.6, top + .5)) & (y > top - d - 1.3); xx, yy = o[X], y[Y]; one = np.ones
        rows, legend = span(yy, top - d, top), span(yy, top - d + MARGIN, top - MARGIN); e = np.linspace(inn + MARGIN, inn + wr - MARGIN, 7)
        B = [one((len(yy), len(xx))), np.outer(one(len(yy)), xx - xx.mean()), np.outer(yy - yy.mean(), one(len(xx))), np.outer(rows, span(xx, inn, inn + wr))]
        B += [np.outer(legend, span(xx, e[k], e[k + 1])) for k in range(6)] + [np.outer(rows, span(xx, inn + wr, inn + wr + wb))]
        B += [np.outer(span(yy, a, b), span(xx, inn + wr + .3, inn + wr + wb - .3)) for a, b in ((top - d + MARGIN, top - d / 2), (top - d / 2, top - MARGIN))]
        A = np.stack([gaussian_filter(b, BLUR / PX, mode='nearest').ravel() for b in B], 1); T = im[np.ix_(Y, X)].reshape(-1, 3).astype(float)
        c, *_ = np.linalg.lstsq(A, T, rcond=None); return np.sqrt(((T - A @ c) ** 2).mean())
    g = np.array(g, float); r = minimize(cost, g, method='Nelder-Mead', options=dict(xatol=.02, fatol=.01, maxiter=260, initial_simplex=np.vstack([g, g + np.diag((.4, .5, .4, .3, .4))])))
    return r.x, float(r.fun)

def names(i):
    h = HOLDS[i]
    if i in EXTRA: return EXTRA[i]
    return ONE.get(i) or h['text'], h['twy'].split('/')[0]

def measure(i):
    h = HOLDS[i]; im = patch(h['p'], h['dir'], HALF, BACK, FWD, PX).astype(np.float32); x = -HALF + (np.arange(im.shape[1]) + .5) * PX; y = FWD - (np.arange(im.shape[0]) + .5) * PX; out = []
    text, twy = names(i); W, K = RED[len(text)], BLACK[len(twy)]
    for side in (-1, 1):
        if side > 0 and i in LEFT: continue
        if (i, side) in HAND: out.append((i, side, *HAND[i, side], None)); continue
        if (i, side) in SEED: q, s = fit(im, x, y, SEED[i, side], side)
        else: q, s, _ = min((f + (f[1] * (1 + .08 * ((f[0][1] - W) / .5) ** 2 + .08 * ((f[0][2] - K) / .4) ** 2 + .08 * ((f[0][4] - 4) / .3) ** 2),) for f in (fit(im, x, y, (a, W, K, b, 4.0), side) for a in (1.0, 1.7, 2.4) for b in (-1.4, -1.9))), key=lambda f: f[2])
        out.append((i, side, *(float(v) for v in q), s))
    return out

def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--overlay'); a = ap.parse_args()
    if a.overlay: return overlay(a.overlay)
    t = time.time(); ids = [i for i, h in HOLDS.items() if i not in NONE and i not in NEW and (i >= 100 or h['kind'] == 'runway')]
    with Pool(3) as P: Q = [q for l in P.imap(measure, ids, chunksize=2) for q in l]
    for i in sorted(NEW): Q += [(i, s, INNER, RED[len(names(i)[0])], BLACK[len(names(i)[1])], TOP, DEPTH, 'rule') for s in (-1, 1)]
    boxes = []
    for i, side, inn, wr, wb, top, d, s in sorted(Q, key=lambda q: (q[0], q[1])):
        h = HOLDS[i]; u = h['dir']; text, twy = names(i); W, K = RED[len(text)], BLACK[len(twy)]; src = 'inf' if s == 'rule' else 'obs'
        # sizes come from one template per text: a difference below the scatter of the fit is not taken for a real one; the place always is
        if abs(wr - W) < .5: wr = W
        if abs(wb - K) < .5: wb = K
        if abs(d - DEPTH) < .4: top -= (d - DEPTH) / 2; d = DEPTH
        for kind, tx, o, w in (('rwy', text, inn + wr / 2, wr), ('twy', twy, inn + wr + wb / 2, wb)):
            b = top - d / 2; boxes.append(dict(hold=i, kind=kind, text=tx, c=[round(h['p'][0] - u[1] * side * o + u[0] * b, 2), round(h['p'][1] + u[0] * side * o + u[1] * b, 2)], u=u, w=round(w, 2), d=round(d, 2), src=src))
    ok = [q for q in Q if q[7] not in (None, 'rule')]; med = lambda k: np.median([q[k] for q in ok])
    print('%d boxes fitted, %d read by hand, %d by rule; inner edge %.2f, near edge %.2f, depth %.2f, rms %.1f of 255; %.0f s' % (len(ok), sum(q[7] is None for q in Q), sum(q[7] == 'rule' for q in Q), med(2), med(5), med(6), med(7), time.time() - t))
    J = dict(frame='world x east, z south, metres (js/geo.js)', built_by='tools/markings/hold_signs.py',
             note="signs painted on the pavement before the runway hold lines: kind 'rwy' white on red, 'twy' yellow on black; c centre, u direction of travel (text upright towards it), w across, d along u; "
                  "hold = index in sfo_details.holds, 100 + index in sfo_markings.holds; src obs = seen on NAIP 2024, inf = by the rule (taxiway W, built later)",
             sources='USDA NAIP 2024 (public domain); hold lines: data/sfo_details.json, data/sfo_markings.json (OpenStreetMap contributors, ODbL); sizes of letters and border: FAA AC 150/5340-1M', boxes=boxes)
    t = json.dumps(J, separators=(',', ':')); open(os.path.join(DATA, 'sfo_holdsigns.json'), 'w').write(t)
    open(os.path.join(DATA, 'sfo_holdsigns.js'), 'w').write('// generated by tools/markings/hold_signs.py - ODbL 1.0: hold lines contain information from OpenStreetMap (c) OpenStreetMap contributors; boxes measured on USDA NAIP 2024 (public domain); see docs/ATTRIBUTION.md\nexport const SFO_HOLDSIGNS = ' + t + ';\n')
    print('data/sfo_holdsigns: %d boxes, %d kB' % (len(boxes), len(t) // 1024))

def overlay(out):
    B = load('sfo_holdsigns.json')['boxes']; px = .07; tiles = []
    for i in sorted({b['hold'] for b in B}):
        h = HOLDS[i]; u = h['dir']; half = 13 if i < 100 else 20; im = patch(h['p'], u, half, 8, 2, px)
        for b in B:
            if b['hold'] != i: continue
            dx, dz = b['c'][0] - h['p'][0], b['c'][1] - h['p'][1]; q = -u[1] * dx + u[0] * dz; v = u[0] * dx + u[1] * dz; at = lambda s, t: (int(round((q + s * b['w'] / 2 + half) / px)), int(round((2 - v - t * b['d'] / 2) / px)))
            cv2.rectangle(im, at(-1, -1), at(1, 1), (255, 0, 0) if b['kind'] == 'rwy' else (0, 0, 0), 1)
        cv2.putText(im, '%d %s %s' % (i, *names(i)[::-1]), (3, 12), 0, .42, (255, 255, 255), 1, cv2.LINE_AA); tiles.append(cv2.resize(im, (371, 142)) if i >= 100 else im)
    while len(tiles) % 4: tiles.append(np.zeros_like(tiles[0]))
    w = min(t.shape[1] for t in tiles); tiles = [t[:142, :w] for t in tiles]; os.makedirs(out, exist_ok=True)
    for k in range(0, len(tiles), 40): cv2.imwrite(os.path.join(out, 'hold_signs_%d.png' % (k // 40)), np.vstack([np.hstack(tiles[j:j + 4]) for j in range(k, min(k + 40, len(tiles)), 4)]))

if __name__ == '__main__': main()
