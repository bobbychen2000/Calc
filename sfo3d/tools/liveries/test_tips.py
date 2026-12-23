#!/usr/bin/env python3
"""United's wing tips in the baked textures: blue where the aircraft has a winglet, the wing's own colour where it has none.

United's release of 24 Apr 2019 says "engines and wingtips" in United Blue; those are the winglets. Plain tips seen on photographs of
787-9s (N29978, N22995), a 777-300ER (N2749U) and a 777-200 (N778UA), inferred for the 767-400ER (no winglet, no photograph found).
Also the size of the files: the 777-300ER and the 787s are painted at 4096 px.
Run after every bake of UAL or UAL-G:  python3 tools/liveries/test_tips.py"""
import os, sys
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common
from paint import Canvas

#        brand    model   type    texture       blue tips
CASES = [('UAL', 'b77w', 'b77w', 'b77w', False), ('UAL-G', 'b77w', 'b77w', 'b77w', False), ('UAL', 'b772', 'b772', 'b772', False),
         ('UAL', 'b763', 'b764', 'b763@b764', False), ('UAL', 'b788', 'b788', 'b788', False), ('UAL', 'b788', 'b789', 'b788@b789', False),
         ('UAL', 'b788', 'b78x', 'b788@b78x', False), ('UAL', 'b763', 'b763', 'b763', True), ('UAL', 'b738', 'b738', 'b738', True)]
bad = 0
for brand, model, typ, name, want in CASES:
    f = os.path.join(common.LIV, brand, name + '-hi.webp')
    if not os.path.exists(f): print('FAIL no texture', brand, name); bad += 1; continue
    c = Canvas(os.path.join(common.MD, model + '.sfom'), typ, 2048); c.reset(); c.tips('#FF00FF')
    on = np.asarray(c.finish().convert('RGB')).astype(int); im = Image.open(f).convert('RGB')
    k = np.asarray(Image.fromarray((on[..., 0] > 200) & (on[..., 1] < 60) & (on[..., 2] > 200)).resize(im.size, 0))
    a = np.asarray(im).astype(int)[k]; blue = float((a[:, 2] > a[:, 0] + 60).mean()) if len(a) else -1
    size = im.width >= (4096 if model in ('b77w', 'b788') else 2048)   # the aircraft of the films (BUILD.md, Liveries): build.py alone leaves them at 2048 px
    ok = size and len(a) > 100 and (blue > 0.97 if want else blue < 0.03); bad += not ok
    print('ok  ' if ok else 'FAIL', f'{brand:6s}{name:11s} tips {"blue" if want else "plain"} wanted, {100 * blue:.1f} % blue, median {np.median(a, 0).astype(int).tolist() if len(a) else None}, {im.width} px')
print('all right' if not bad else f'{bad} wrong'); sys.exit(bool(bad))
