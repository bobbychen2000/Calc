#!/usr/bin/env python3
"""Package the viewer as a self-contained static bundle (also the claude.ai Artifact layout).

    python3 web/package.py [--out DIR] [--white] [--model-dir DIR]   # default house2/dist/ (git-ignored)

--white: a white-model-only bundle (opens in the white mode, no look toggle).  --model-dir: take house.glb +
house_meta.json from DIR instead of out/ (e.g. a clean checkout's out/ while builders edit the working tree).

DIR/index.html        the page WITHOUT doctype / html / head / body tags (an Artifact host wraps it in its own
                      skeleton); DIR/_local.html wraps it the same way for local tests.
DIR/viewer/           the viewer's modules and stylesheet (copied)
DIR/three/            the three.js r160 modules the viewer imports (from web/three_local), found by following imports
DIR/data/             house_meta.json (reference-photo cameras removed) and the model as base64 text parts
                      house.glb.b64.N.txt (the Artifact host serves no binary type but images, media and fonts)
DIR/ARTIFACT.json     publish manifest: page, files {published path: {from, contentType}}, sizes
The model's own textures are procedural.  The photo layer (meta 'projectors': the reference photographs the viewer
casts onto the model) is copied into data/ for PRIVATE bundles; --no-photos leaves it out.
"""
from __future__ import annotations

import base64
import json
import re
import shutil
import sys
from pathlib import Path

WEB = Path(__file__).resolve().parent
HOUSE = WEB.parent
TITLE = 'Craftsman House Model'
DESCRIPTION = 'A navigable 3-D reconstruction of a Craftsman house and its grounds, rebuilt from listing photos and video.'
TITLE_WHITE = 'Craftsman White Model'
DESCRIPTION_WHITE = ('The Craftsman house and its grounds as a plain white model: roofs, porches, pool, yard and trees '
                     'rebuilt from the listing photos and video, before materials.')
B64_PART = 9_000_000          # characters per base64 text part (text files are limited to 16 MB)
TYPES = {'.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.txt': 'text/plain', '.html': 'text/html',
         '.jpg': 'image/jpeg'}


def follow_imports(entry: Path, three_src: Path, seen: dict):
    """Copy list of three.js modules reachable from the viewer: {relative path under three/: source path}."""
    def visit(src: Path, rel: str):
        if rel in seen:
            return
        seen[rel] = src
        for m in re.finditer(r'''(?:from|import)\s*['"](\.{1,2}/[^'"]+)['"]''', src.read_text()):
            dep = (src.parent / m.group(1)).resolve()
            visit(dep, str(dep.relative_to(three_src.resolve())))
    for js in list((WEB / 'viewer').rglob('*.js')):
        for m in re.finditer(r'''from\s*['"]three/addons/([^'"]+)['"]''', js.read_text()):
            visit(three_src / 'examples' / 'jsm' / m.group(1), 'examples/jsm/' + m.group(1))
    return seen


def main():
    a = sys.argv[1:]
    out = Path(a[a.index('--out') + 1]) if '--out' in a else HOUSE / 'dist'
    white = '--white' in a
    src_out = Path(a[a.index('--model-dir') + 1]) if '--model-dir' in a else HOUSE / 'out'
    title, desc = (TITLE_WHITE, DESCRIPTION_WHITE) if white else (TITLE, DESCRIPTION)
    if out.exists():
        shutil.rmtree(out)
    (out / 'data').mkdir(parents=True)
    shutil.copytree(WEB / 'viewer', out / 'viewer')
    three_src = WEB / 'three_local'
    mods = follow_imports(WEB / 'viewer' / 'main.js', three_src, {})
    (out / 'three' / 'build').mkdir(parents=True)
    shutil.copy(three_src / 'build' / 'three.module.min.js', out / 'three' / 'build' / 'three.module.min.js')
    for rel, src in mods.items():
        if rel.startswith('build/'):
            continue                                   # addons import 'three' through the import map
        dst = out / 'three' / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(src, dst)
    # data: meta without the reference-photo cameras, model as base64 text parts
    meta = json.load(open(src_out / 'house_meta.json'))
    meta.pop('cameras', None)
    # the reference images' measured suns are only read for their (stripped) cameras: keep the named views' fallbacks
    meta['suns'] = {k: v for k, v in meta.get('suns', {}).items() if k in meta.get('views', {})}
    if '--no-photos' in a:
        meta['projectors'] = []
    if '--photo-layer' not in a:                      # whole photographs cast onto the model: a test layer, left out
        meta['projectors'] = []
    for sw in meta.get('swatches', {}).values():      # material patches cut from the photographs
        shutil.copy(src_out / sw['image'], out / 'data' / sw['image'])
    for p in meta.get('projectors', []):          # the photographs the viewer casts onto the model (private bundles only)
        shutil.copy(src_out / p['image'], out / 'data' / p['image'])
    json.dump(meta, open(out / 'data' / 'house_meta.json', 'w'), separators=(',', ':'))
    raw = (src_out / meta.get('glb', 'house.glb')).read_bytes()
    text = base64.b64encode(raw).decode()
    step = B64_PART - B64_PART % 4
    parts = [text[i:i + step] for i in range(0, len(text), step)] or ['']
    assert base64.b64decode(''.join(parts)) == raw
    for i, p in enumerate(parts):
        (out / 'data' / f'house.glb.b64.{i}.txt').write_text(p)
    # the page
    src = (WEB / 'index.html').read_text()
    body = src[src.index('<body>') + 6:src.index('</body>')]
    body = re.sub(r'<script>window\.HOUSE_CONFIG = .*?</script>',
                  '<script>window.HOUSE_CONFIG = ' + json.dumps(dict({'data': './data/', 'three': './three/', 'b64': {'house.glb': len(parts)},
                                                                  'threeBuild': 'build/three.module.min.js'},
                                                                 **({'mode': 'white', 'whiteOnly': True} if white else {}))) + ';</script>', body, flags=re.S)
    page = ('<title>%s</title>\n<meta name="claude:viewport-fit-sides" content="cover">\n'
            '<link rel="stylesheet" href="viewer/viewer.css">\n' % title) + body.strip() + '\n'
    (out / 'index.html').write_text(page)
    (out / '_local.html').write_text('<!doctype html><html lang="en"><head><meta charset="utf-8">'
                                     '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">'
                                     '</head><body>' + page + '</body></html>')
    files, total = {}, 0
    for f in sorted(out.rglob('*')):
        if f.is_file() and f.name not in ('index.html', '_local.html', 'ARTIFACT.json'):
            rel = str(f.relative_to(out))
            files[rel] = {'from': rel, 'contentType': TYPES.get(f.suffix, 'application/octet-stream'), 'bytes': f.stat().st_size}
            total += f.stat().st_size
    man = {'title': title, 'description': desc, 'icon': 'house', 'page': 'index.html',
           'page_bytes': (out / 'index.html').stat().st_size, 'files': files, 'total_bytes': total}
    json.dump(man, open(out / 'ARTIFACT.json', 'w'), indent=1)
    print('bundle', out, '-', len(files), 'files, %.2f MB; model %.2f MB in %d base64 part(s)' % (total / 1e6, len(raw) / 1e6, len(parts)))
    big = [k for k, v in files.items() if v['bytes'] > 15_000_000]
    if big:
        print('TOO LARGE for one published file:', big)


if __name__ == '__main__':
    main()
