#!/usr/bin/env python3
# forked from sfo3d@e3218d6 tools/liveries/compare.py (sha3d: photos by page id, pictures of the real renderer)
"""An airline's reference photographs above our pictures of the same type, for comparing by eye. LOCAL ONLY: it contains the photographs, so it is written
under out/phase4/LIV/<CODE>/ and nowhere else.

Usage: python3 tools/liveries/sheet.py CES A321 [--photos 123,456]       -> out/phase4/LIV/CES/compare_A321.jpg
Photos: refs/cache/livref/<CODE>/ (tools/liveries/refs.py get). Ours: the pictures of jobs/liveries.mjs in out/phase4/LIV/<CODE>/ when they are there
(<CODE>_<type>_<view>.png), else four views of the software renderer from the baked texture.
"""
import argparse, glob, json, os, sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common
from PIL import Image, ImageDraw


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('code'); ap.add_argument('type'); ap.add_argument('--photos'); ap.add_argument('--w', type=int, default=1000); a = ap.parse_args()
    d = os.path.join(common.WORK, a.code); W = a.w; cells = []
    ids = a.photos.split(',') if a.photos else sorted(os.path.basename(f)[:-4] for f in glob.glob(os.path.join(common.REFS, a.code, '*.jpg')) if os.path.basename(f)[:-4].isdigit())
    I = json.load(open(os.path.join(common.REFS, 'index.json'), encoding='utf8')) if os.path.exists(os.path.join(common.REFS, 'index.json')) else {}
    for i in ids:
        f = os.path.join(common.REFS, a.code, i + '.jpg')
        if os.path.exists(f): cells.append((f'photo {i} ({I.get(i, {}).get("year", "?")})', Image.open(f).convert('RGB')))
    n = len(cells); ours = sorted(glob.glob(os.path.join(d, f'{a.code}_{a.type}_*.png')))
    if ours: cells += [('ours: ' + os.path.basename(f)[:-4], Image.open(f).convert('RGB')) for f in ours]
    else:
        import bake, preview
        B = bake.load_brand(a.code); (name, j), = bake.jobs(B, [a.type]).items(); t = Image.open(os.path.join(common.LIV, a.code, name + '-hi.webp')); m, P = preview.load_for(os.path.join(common.MD, j['model'] + '.sfom'), j['rep'])
        for v in ('side', 'stbd', '34', 'rear34'): cells.append((f'ours: {name} {v}', preview.render(m, P, m['textures'], v, W, int(W * (0.3 if v in ('side', 'stbd') else 0.5)), t, sun=(0.4, 0.8, 0.45 if v == 'stbd' else -0.45))))
    if not n: print('no photos fetched for', a.code)
    rows = []; y = 0; S = Image.new('RGB', (2 * W, 20000), 'white'); D = ImageDraw.Draw(S)
    for part in (cells[:n], cells[n:]):
        for k in range(0, len(part), 2):
            h = 0
            for x, (lab, im) in enumerate(part[k:k + 2]):
                im = im.resize((W, int(im.size[1] * W / im.size[0]))); S.paste(im, (x * W, y + 16)); D.text((x * W + 6, y + 2), lab, fill=(160, 0, 0)); h = max(h, im.size[1])
            y += h + 18
    os.makedirs(d, exist_ok=True); fn = os.path.join(d, f'compare_{a.type}.jpg'); S.crop((0, 0, 2 * W, max(y, 1))).save(fn, quality=88); print(fn, '(local only: holds photographs)')


if __name__ == '__main__':
    main()
