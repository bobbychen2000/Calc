#!/usr/bin/env python3
"""Is the forked painter (paint, kit, windows, common ... of this directory) still sfo3d's? Bakes one existing sfo3d livery again with the fork, using sfo3d's
own artwork file read-only, and compares decoded pixels with the texture sfo3d committed; then the same bake with sfo3d's own painter, so that a difference
of libraries (numpy, Pillow, a newer font file) can be told from one of the fork. Writes only out/phase4/LIV/fork/.
The fork's own additions, the plain inner wing (Canvas.plain_wing), the averaged titles (Canvas.area_decals) and the nose's right to shared texels (Canvas.nose_first), are switched off for the comparison.

Usage: python3 tools/liveries/check_fork.py [BRAND type]      default: FFT a20n     (exit 1 when the fork and sfo3d's painter differ)
"""
import json, os, subprocess, sys

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__)); SFO = os.path.normpath(os.path.join(HERE, '..', '..', '..', 'sfo3d'))
CODE = r"""
import os, sys
sys.dont_write_bytecode = True
which, brand, typ, out = sys.argv[1:5]; here, sfo = sys.argv[5:7]
sys.path[:0] = [here, os.path.join(sfo, 'tools', 'liveries')] if which == 'fork' else [os.path.join(sfo, 'tools', 'liveries')]
import fonts; fonts.DIR = os.path.join(here, '..', '..', 'refs', 'cache', 'fonts')        # (never a download into sfo3d/)
if which == 'fork':
    import kit; L = kit.sfo_livery(brand); need = 'sha3d'
else:
    import liveries; L = liveries.LIVERIES[brand]; need = 'sfo3d'
import common, paint, windows, raster
for m in (common, paint, windows, raster, fonts): assert (os.sep + need + os.sep) in os.path.abspath(m.__file__), m.__file__
paint.Canvas.nose_first = False; c = paint.Canvas(os.path.join(common.MD, common.app()['typeModel'][typ] + '.sfom'), typ, 2048); c.cargo = bool(L.get('cargo')); c.plain_wing = c.area_decals = False; L['paint'](c); c.finish().save(out + '.png')
c.finish().save(out + '.webp', 'WEBP', quality=88, method=6, alpha_quality=80)
"""


def main():
    import numpy as np
    from PIL import Image
    brand, typ = (sys.argv[1:3] + ['FFT', 'a20n'])[:2] if len(sys.argv) >= 3 else ('FFT', 'a20n')
    out = os.path.join(HERE, '..', '..', 'out', 'phase4', 'LIV', 'fork'); os.makedirs(out, exist_ok=True)
    man = json.load(open(os.path.join(SFO, 'data', 'liveries', 'manifest.json'), encoding='utf8')); f = None
    for e in man['entries']:
        for v in [e] + e['variants']:
            if e['brand'] == brand and v['painted_as'] == typ: f = os.path.join(SFO, 'data', 'liveries', v['files']['hi'])
    if not f: raise SystemExit(f'sfo3d has no {brand} painted as {typ}')
    for w in ('fork', 'orig'): subprocess.run([sys.executable, '-c', CODE, w, brand, typ, os.path.join(out, f'{brand}_{typ}_{w}'), HERE, SFO], check=True)
    px = lambda p: np.asarray(Image.open(p).convert('RGBA')).astype(int)
    def cmp(name, a, b):
        d = np.abs(px(a) - px(b)); print(f'{name}: identical {bool((d == 0).all())}, largest difference {d.max()} of 255, mean {d.mean():.4f}, pixels off by more than 8: {100 * (d.max(-1) > 8).mean():.3f} %'); return d.max()
    p = lambda w, x: os.path.join(out, f'{brand}_{typ}_{w}.{x}')
    print('committed:', os.path.relpath(f, os.path.join(SFO, '..')), os.path.getsize(f), 'bytes; fork:', os.path.getsize(p('fork', 'webp')), 'bytes; same file:', open(f, 'rb').read() == open(p('fork', 'webp'), 'rb').read())
    cmp('fork, webp, against the committed webp', p('fork', 'webp'), f); worst = cmp('fork against sfo3d\'s own painter, before webp', p('fork', 'png'), p('orig', 'png')); sys.exit(1 if worst else 0)


if __name__ == '__main__':
    main()
