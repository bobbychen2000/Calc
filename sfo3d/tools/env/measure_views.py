#!/usr/bin/env python3
"""Measures the frames saved by tools/env/env_views.mjs (display values: HSV of the sRGB pixels).

  fin views   the airliner's fin (triangles projected by env_views.mjs): median hue / saturation / value, share of the
              pixels with hue 205-230 deg and saturation > 0.3
  sky views   pixels above --elmin deg and more than 40 deg from the Sun: hue percentiles by elevation band, share inside
              190-230 deg; pixels nearer than 40 deg to the Sun listed apart
  others      mean colour of the lower third (glare), of the full frame

usage: python3 tools/env/measure_views.py <dir> [<dir2> ...] [--json out.json]
"""
import json, sys, math, pathlib
import numpy as np, cv2

SUN = {'film': (11.0, 238.0)}          # elevation, azimuth (deg); replaced by views.json env.sun when present


def hsv(img):
    a = cv2.cvtColor(img.astype(np.float32) / 255, cv2.COLOR_BGR2HSV)
    return a[..., 0], a[..., 1], a[..., 2]


def rays(v, w, h):
    p = np.array(v['cam']['pos']); t = np.array(v['look'][0]) if 'look' in v else None
    f = t - p; f /= np.linalg.norm(f)
    r = np.array([-f[2], 0, f[0]]); r /= np.linalg.norm(r); u = np.cross(r, f)
    k = math.tan(math.radians(v['cam']['fov']) / 2)
    x = ((np.arange(w) + .5) / w * 2 - 1) * k * w / h; y = (1 - (np.arange(h) + .5) / h * 2) * k
    d = f[None, None] + x[None, :, None] * r + y[:, None, None] * u
    return d / np.linalg.norm(d, axis=2, keepdims=True)


def pct(a, q=(5, 50, 95)): return [round(float(x), 1) for x in np.percentile(a, q)] if a.size else None


def fin(v, img):
    h, w = img.shape[:2]; m = np.zeros((h, w), np.uint8)
    for t in v['fin']['tri']: cv2.fillConvexPoly(m, np.round(np.array(t[:3], float) * 16).astype(np.int32), 255, shift=4)
    m = cv2.erode(m, np.ones((3, 3), np.uint8)) if m.sum() > 255 * 400 else m
    H, S, V = hsv(img); k = m > 0
    if not k.any(): return None
    ok = (H >= 205) & (H <= 230) & (S > .3)
    mean = img[k].mean(0)[::-1]
    # the fin seen from behind has two faces: left and right of its centre line
    xs = np.nonzero(k)[1]; cx = (xs.min() + xs.max()) / 2; X = np.arange(w)[None].repeat(h, 0)
    side = {n: dict(hue=round(float(np.median(H[q])), 0), sat=round(float(np.median(S[q])), 2), val=round(float(np.median(V[q])), 2)) for n, q in (('left', k & (X < cx)), ('right', k & (X >= cx))) if q.any()}
    return dict(px=int(k.sum()), hue=pct(H[k]), sat=round(float(np.median(S[k])), 3), val=round(float(np.median(V[k])), 3), meanRGB=[round(float(c)) for c in mean], in_gate=round(float(ok[k].mean()), 3), **side)


def sky(v, img, elmin):
    h, w = img.shape[:2]; d = rays(v, w, h); el = np.degrees(np.arcsin(d[..., 1])); H, S, V = hsv(img)
    s = v.get('env', {}).get('sunElAz') or SUN.get(v['envName'], SUN['film']); e, a = map(math.radians, s)
    sd = np.array([math.cos(e) * math.sin(a), math.sin(e), -math.cos(e) * math.cos(a)]); ang = np.degrees(np.arccos(np.clip(d @ sd, -1, 1)))
    out = {}
    far = (el > elmin) & (ang > 40)
    if far.any(): out['far'] = dict(px=int(far.sum()), in_190_230=round(float(((H >= 190) & (H <= 230))[far].mean()), 4), hue=pct(H[far], (1, 50, 99)), sat=pct(S[far] * 100))
    for b0, b1 in ((2, 5), (5, 10), (10, 20), (20, 40)):
        k = (el > b0) & (el <= b1) & (ang > 40)
        if k.sum() > 50: out[f'el{b0}-{b1}'] = dict(hue=pct(H[k]), sat=round(float(np.median(S[k])), 2), val=round(float(np.median(V[k])), 2))
    for a0, a1 in ((3, 10), (10, 20), (20, 30), (30, 40)):
        k = (el > elmin) & (ang > a0) & (ang <= a1)
        if k.sum() > 50: out[f'sun{a0}-{a1}'] = dict(hue=pct(H[k]), sat=round(float(np.median(S[k])), 2), val=round(float(np.median(V[k])), 2))
    return out


def main():
    a = sys.argv[1:]; js = None; elmin = 5.0
    if '--json' in a: i = a.index('--json'); js = a[i + 1]; del a[i:i + 2]
    if '--elmin' in a: i = a.index('--elmin'); elmin = float(a[i + 1]); del a[i:i + 2]
    res = {}
    for dn in a:
        D = pathlib.Path(dn); M = json.loads((D / 'views.json').read_text()); r = res[D.name] = {}
        for n, v in M.items():
            f = D / f'{n}.png'
            if not f.exists(): continue
            img = cv2.imread(str(f)); q = dict(ev=v['env'].get('evUsed'))
            if v.get('fin') and v['fin']['tri']: q['fin'] = fin(v, img)
            if n.startswith('sky') or n.startswith('tower') or n.startswith('p_'): q['sky'] = sky(v, img, elmin)
            h = img.shape[0]; q['frame'] = [round(float(c)) for c in img.reshape(-1, 3).mean(0)[::-1]]; q['low'] = [round(float(c)) for c in img[h * 2 // 3:].reshape(-1, 3).mean(0)[::-1]]
            r[n] = q
    names = list(dict.fromkeys(n for r in res.values() for n in r))
    for n in names:
        for d, r in res.items():
            if n in r: print(f'{n:16s} {d:8s}', json.dumps(r[n]))
    if js: pathlib.Path(js).write_text(json.dumps(res, indent=1))


if __name__ == '__main__': main()
