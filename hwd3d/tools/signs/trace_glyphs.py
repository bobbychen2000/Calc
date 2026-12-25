#!/usr/bin/env python3
"""Letters of signs and of pavement marks as polygons -> data/signs/glyphs.js.

    python3 -I -B tools/signs/trace_glyphs.py <AC-150-5345-44L.pdf> <AC-150-5340-1M-Chg-1.pdf>

Both circulars are works of the U.S. Government (public domain); they are not in the repository, their addresses and check
sums are in data/signs/SOURCES.json and are checked here. The FAA prints the alphabets as filled drawings on a grid:
  set D  AC 150/5345-44L Figures A-1 to A-4 (letters and numerals of the signs of size 1 to 3) and A-5 (arrow, dash)
  set C  AC 150/5345-44L Figure A-6 (numerals of the runway distance remaining signs)
  set P  AC 150/5340-1M Figures B-1 to B-5 (characters painted on the pavement)
Method: each page is drawn at 900 dots an inch with pdftoppm, every black body is cut out, its outline is followed at half
the brightness (marching squares, sub-pixel) and thinned (Douglas-Peucker, 0.0015 of the letter height). One unit = the height of
a flat letter (the E of the same figure row); y up from the base line, x from the left edge of the letter. The widths found are compared with Tables
A-7 and A-8 of AC 150/5345-44L (the check of the scale, printed at the end: all within 3 %, the thin 1 within 4 %) and then set to them.
"""
import hashlib, io, json, os, subprocess, sys, tempfile
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
from shapely.geometry import Polygon

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE))
SHA = {'44L': 'cb9b337f18fe6ac9', '1M': 'c404f3f363a21d4b'}
DPI = 900
# page of the file -> rows of characters as they stand on it, top to bottom, left to right
PAGES = [('D', '44L', 42, ['ABC', 'DEF', 'GHI']), ('D', '44L', 43, ['JKL', 'MNO', 'PQR']), ('D', '44L', 44, ['STU', 'VWX', 'YZ1']), ('D', '44L', 45, ['234', '567', '890']),
         ('D', '44L', 46, ['.^-']), ('C', '44L', 56, ['1234', '567', '890']),
         ('P', '1M', 147, ['ABCD', 'EFGH']), ('P', '1M', 148, ['IJKL', 'MNOP']), ('P', '1M', 149, ['QRST', 'UVWX']), ('P', '1M', 150, ['YZ12', '3456']), ('P', '1M', 151, ['7,8', '^9-0'])]
TABLE_12IN = dict(A=10.03, B=8.06, C=8.06, D=8.06, E=7.31, F=7.31, K=8.25, L=7.31, M=9.28, N=8.06, O=8.44, P=8.06, Q=8.44, R=8.06, S=8.06, T=7.31, U=8.06, V=9.0, W=10.5, X=8.06, Y=10.12, Z=8.06,
                  **{'1': 2.91, '2': 8.06, '3': 8.06, '4': 8.81, '5': 8.06, '6': 8.06, '7': 8.06, '8': 8.06, '9': 8.06, '0': 8.44})
TABLE_40IN = {'1': 8.12, '2': 21.88, '3': 21.88, '4': 24.36, '5': 21.88, '6': 21.88, '7': 21.88, '8': 21.88, '9': 21.88, '0': 23.12}


def page(pdf, n):
    with tempfile.TemporaryDirectory() as t:
        subprocess.run(['pdftoppm', '-r', str(DPI), '-gray', '-f', str(n), '-l', str(n), '-png', pdf, t + '/p'], check=True, stderr=subprocess.DEVNULL)
        Image.MAX_IMAGE_PIXELS = None
        return np.asarray(Image.open(os.path.join(t, os.listdir(t)[0])).convert('L')).astype(np.float32)


def loops(a, lev):
    """closed contours of field a at level lev (a > lev inside); marching squares on the pixel grid -> lists of (x, y)"""
    H, W = a.shape; ins = a > lev; seg = {}
    c = ins[:-1, :-1] * 1 + ins[:-1, 1:] * 2 + ins[1:, 1:] * 4 + ins[1:, :-1] * 8
    E = {1: [(3, 0)], 2: [(0, 1)], 3: [(3, 1)], 4: [(1, 2)], 5: [(3, 2), (1, 0)], 6: [(0, 2)], 7: [(3, 2)], 8: [(2, 3)], 9: [(2, 0)], 10: [(0, 3), (2, 1)], 11: [(2, 1)], 12: [(1, 3)], 13: [(1, 0)], 14: [(0, 3)]}
    ys, xs = np.nonzero((c > 0) & (c < 15))
    def key(y, x, e): return ('h', y, x) if e == 0 else ('v', y, x + 1) if e == 1 else ('h', y + 1, x) if e == 2 else ('v', y, x)
    for y, x in zip(ys, xs):
        for p, q in E[c[y, x]]: seg[key(y, x, p)] = key(y, x, q)
    def pt(k):
        t, y, x = k; f0 = a[y, x]; f1 = a[y, x + 1] if t == 'h' else a[y + 1, x]; s = (lev - f0) / (f1 - f0)
        return (x + s, y) if t == 'h' else (x, y + s)
    out = []
    while seg:
        k0, k = next(iter(seg.items())); L = [k0]
        while k != k0: L.append(k); k = seg.pop(k)
        seg.pop(k0, None); out.append([pt(q) for q in L])
    return out


def bodies(g, rows):
    black = g < 128; lab, n = ndi.label(ndi.binary_opening(black, iterations=6)); found = []
    for i, sl in enumerate(ndi.find_objects(lab), 1):
        h, w = sl[0].stop - sl[0].start, sl[1].stop - sl[1].start; area = int((lab[sl] == i).sum())
        if area < 3000 or h > 0.45 * g.shape[0] or w > 0.45 * g.shape[1] or h < 30 or w < 30 or area < 0.12 * h * w: continue
        found.append((sl, i))
    big = 0.1 * max((s[0].stop - s[0].start for s, _ in found), default=0)      # captions and page numbers are text of a tenth of the height
    return lab, [f for f in found if max(f[0][0].stop - f[0][0].start, f[0][1].stop - f[0][1].start) > big]


def outline(g, lab, sl, i):
    p = 24; y0, x0 = max(0, sl[0].start - p), max(0, sl[1].start - p); s = (slice(y0, sl[0].stop + p), slice(x0, sl[1].stop + p))
    keep = ndi.binary_dilation(lab[s] == i, iterations=8); f = 255 - g[s]
    # small light slits inside a body are seams between the pieces the FAA's drawing is made of: closed
    solid = ndi.grey_closing(np.where(keep, f, 0), size=(9, 9))
    # the grid lines of the figure run into the body as thin grey hairs: opened away
    solid = ndi.grey_opening(solid, size=(11, 11)); solid[0, :] = solid[-1, :] = 0; solid[:, 0] = solid[:, -1] = 0
    P = [q for q in loops(solid, 127.5) if len(q) > 60]
    return [[(x + x0, y + y0) for x, y in q] for q in P]


def main():
    pdf = dict(zip(('44L', '1M'), sys.argv[1:3])); sets = {'D': {}, 'C': {}, 'P': {}}; report = []
    for k, f in pdf.items():
        s = hashlib.sha256(open(f, 'rb').read()).hexdigest()
        if s[:16] != SHA[k]: sys.exit(f'{f}: another file than the one read for this project ({s[:16]})')
    for st, src, n, rows in PAGES:
        g = page(pdf[src], n); lab, found = bodies(g, rows); want = sum(map(len, rows))
        if len(found) != want: sys.exit(f'page {n}: {len(found)} bodies, {want} expected: ' + str([(f[0][0].start, f[0][1].start, f[0][0].stop - f[0][0].start, f[0][1].stop - f[0][1].start) for f in found]))
        found.sort(key=lambda f: (f[0][0].start + f[0][0].stop) / 2)
        for r in rows:
            row, found = found[:len(r)], found[len(r):]; row.sort(key=lambda f: f[0][1].start)
            box = {}
            for ch, (sl, i) in zip(r, row): box[ch] = outline(g, lab, sl, i)
            yy = lambda q: [p[1] for L in q for p in L]
            # base and height of the row from its flat letters (round ones stand a little over both lines)
            flat = [c for c in r if c in 'ABDEFHIKLMNPRTXYZV1475W'] or (['0'] if '0' in r else list(r))
            base = float(np.median([max(yy(box[c])) for c in flat])); top = float(np.median([min(yy(box[c])) for c in flat])); H = base - top
            if flat == ['0'] and st == 'P': m = (base + top) / 2; H = sets[st]['7']['H']; base = m + H / 2      # no flat character in this row: the height of the row above, about the middle of the 0
            for ch in r: sets[st][ch] = dict(pts=box[ch], base=base, H=H, src=n)
    out = {}
    for st, G in sets.items():
        Hs = [v['H'] for c, v in G.items() if c not in '.^-,']; Href = float(np.median(Hs)); out[st] = {}
        for ch, v in G.items():
            H, base = v['H'], v['base']
            if ch in '.^-,': H = Href
            if ch == '^' and st == 'P': base = max(p[1] for L in v['pts'] for p in L)
            P = [[(x / H, (base - y) / H) for x, y in L] for L in v['pts']]; x0 = min(p[0] for L in P for p in L)
            P = [[(x - x0, y) for x, y in L] for L in P]
            if ch in '.^-' and st == 'D':   # these stand on a row of their own: centre them on the middle of a letter
                ym = (min(p[1] for L in P for p in L) + max(p[1] for L in P for p in L)) / 2; P = [[(x, y - ym + 0.5) for x, y in L] for L in P]
            t = (TABLE_12IN.get(ch, 0) / 12 if st == 'D' else TABLE_40IN.get(ch, 0) / 40 if st == 'C' else 0)
            if t:                                                          # the width is the one of the FAA's table
                w = max(p[0] for L in P for p in L); report.append((st, ch, w, t)); P = [[(x * t / w, y) for x, y in L] for L in P]
            pol = [Polygon(L).simplify(0.0015) for L in P]; pol.sort(key=lambda p: -p.area); w = max(p[0] for L in P for p in L)
            rings = []
            for k, p in enumerate(pol):
                q = np.array(p.exterior.coords[:-1]); cc = p.exterior.is_ccw
                if cc != (k == 0): q = q[::-1]                          # the outer ring runs counter-clockwise, holes clockwise
                rings.append([int(round(t * 1000)) for xy in q for t in xy])
            out[st][ch] = [int(round(w * 1000))] + rings
    print('width as drawn / width in the table of the FAA, in letter heights:'); bad = 0
    for st, ch, w, t in report:
        e = w / t - 1; bad += abs(e) > 0.03; print(f'  {st} {ch} {w:6.3f} {t:6.3f} {e * 100:+5.1f} %')
    print('characters:', {k: len(v) for k, v in out.items()}, 'points:', sum(len(r) // 2 for s in out.values() for g in s.values() for r in g[1:]), 'widths off by more than 3 %:', bad)
    head = '''// Letters of the airport signs and of the characters painted on the pavement, as polygons. Generated by tools/signs/trace_glyphs.py; do not edit.
// Source: FAA AC 150/5345-44L Figures A-1 to A-6 and AC 150/5340-1M Change 1 Figures B-1 to B-5 (U.S. Government works, public domain); addresses and check sums in data/signs/SOURCES.json.
// [obs]: traced from the drawings of the circulars. D = letters of the small signs, C = numerals of the distance signs, P = characters on the pavement.
// One character = [width, outer ring, holes ...] in thousandths of the letter height; ring = x, y, x, y ...; y up from the base line. '^' = arrow (points up), '-' dash, '.' dot.
'''
    os.makedirs(os.path.join(ROOT, 'data/signs'), exist_ok=True)
    with open(os.path.join(ROOT, 'data/signs/glyphs.js'), 'w') as f: f.write(head + 'export const GLYPH_TABLE = ' + json.dumps(out, separators=(',', ':')) + ';\n')


if __name__ == '__main__': main()
