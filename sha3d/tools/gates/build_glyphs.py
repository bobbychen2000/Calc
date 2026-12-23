#!/usr/bin/env python3
# Glyph outlines for the labels on ground equipment and the boards of the jet bridges -> js/world/gse_glyphs.js (flat polygons, no font file and no texture in the page).
#   python3 -I tools/gates/build_glyphs.py <NotoSansSC-700.ttf>     Noto Sans SC Bold, SIL Open Font License 1.1 (google/fonts): outlines may be embedded.
# One glyph: [advance, [x0, y0, x1, y1, ...], [corners of the triangles, three each, counter-clockwise]] in 1/100 of the cap height; curves are cut into short straight pieces, strokes that
# overlap are joined, holes cut out (shapely 2.1 or later).
import sys, json, os
import shapely
from shapely.geometry import Polygon
from fontTools.ttLib import TTFont
from fontTools.pens.recordingPen import DecomposingRecordingPen
LATIN = "ABCDEFGHIKLMNOPRSTUVWXYZ0123456789-./"; HAN = "上海欢迎您设备区"
f = TTFont(sys.argv[1]); cm = f.getBestCmap(); gs = f.getGlyphSet(); cap = f['OS/2'].sCapHeight or 733; out = {}
def simple(P, eps):   # Ramer-Douglas-Peucker on a closed ring
    def rdp(Q):
        if len(Q) < 3: return Q
        (x0, y0), (x1, y1) = Q[0], Q[-1]; L = ((x1 - x0) ** 2 + (y1 - y0) ** 2) ** 0.5 or 1; m, k = 0, 0
        for i in range(1, len(Q) - 1):
            d = abs((x1 - x0) * (y0 - Q[i][1]) - (x0 - Q[i][0]) * (y1 - y0)) / L if L > 1e-6 else ((Q[i][0] - x0) ** 2 + (Q[i][1] - y0) ** 2) ** 0.5
            if d > m: m, k = d, i
        return Q if False else (rdp(Q[:k + 1])[:-1] + rdp(Q[k:]) if m > eps else [Q[0], Q[-1]])
    far = max(range(len(P)), key=lambda i: (P[i][0] - P[0][0]) ** 2 + (P[i][1] - P[0][1]) ** 2); return rdp(P[:far + 1])[:-1] + rdp(P[far:] + [P[0]])[:-1]
for ch in LATIN + HAN:
    g = gs[cm[ord(ch)]]; pen = DecomposingRecordingPen(gs); g.draw(pen); rings, cur = [], []
    for op, a in pen.value:
        if op == 'moveTo': cur = [a[0]]
        elif op == 'lineTo': cur.append(a[0])
        elif op == 'qCurveTo':
            pts = list(a); p0 = cur[-1]
            for i in range(len(pts) - 1):
                c = pts[i]; e = pts[i + 1] if i == len(pts) - 2 else ((pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2)
                for t in (.25, .5, .75, 1): cur.append(((1 - t) ** 2 * p0[0] + 2 * t * (1 - t) * c[0] + t * t * e[0], (1 - t) ** 2 * p0[1] + 2 * t * (1 - t) * c[1] + t * t * e[1]))
                p0 = e
        elif op in ('closePath', 'endPath'):
            if cur and cur[0] == cur[-1]: cur = cur[:-1]
            if len(cur) > 2: rings.append(simple(cur, 7 if ch in LATIN else 5))
    k = 100 / cap; S = [([(x * k, y * k) for x, y in r], sum(r[i][0] * r[(i + 1) % len(r)][1] - r[(i + 1) % len(r)][0] * r[i][1] for i in range(len(r)))) for r in rings if len(r) > 2]
    turn = max(S, key=lambda q: abs(q[1]))[1]; solid = shapely.unary_union([Polygon(r).buffer(0) for r, q in S if q * turn > 0]); holes = [Polygon(r).buffer(0) for r, q in S if q * turn < 0]; G = shapely.set_precision(solid.difference(shapely.unary_union(holes)) if holes else solid, 1)
    V, I, area = {}, [], 0
    for t in shapely.constrained_delaunay_triangles(G).geoms:
        c = list(t.exterior.coords)[:3]; q = (c[1][0] - c[0][0]) * (c[2][1] - c[0][1]) - (c[1][1] - c[0][1]) * (c[2][0] - c[0][0]); c = c if q > 0 else c[::-1]; area += abs(q) / 2; I += [V.setdefault((round(x), round(y)), len(V)) for x, y in c]
    assert abs(area - G.area) < 0.01 * G.area, ch
    out[ch] = [round(g.width / cap * 100), [v for p in V for v in p], I]
p = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../js/world/gse_glyphs.js')
open(p, 'w').write("// Written by tools/gates/build_glyphs.py, not by hand. Outlines from Noto Sans SC Bold (Copyright Adobe, SIL Open Font License 1.1): {character: [advance, points, triangles]}, 1/100 of the cap height.\nexport const GLYPHS = " + json.dumps(out, ensure_ascii=False, separators=(',', ':')) + ";\n"); print(len(out), 'glyphs', os.path.getsize(p), 'bytes')
