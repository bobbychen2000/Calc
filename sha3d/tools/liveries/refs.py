#!/usr/bin/env python3
# forked from sfo3d@e3218d6 tools/liveries/ref_photos.py (sha3d: search, page ids instead of file names, one request at a time for the whole checkout)
"""Reference photographs from Wikimedia Commons, FOR LOOKING AND MEASURING ONLY: they stay in refs/cache/livref/ (gitignored); nothing of them goes into a
texture or a committed file. Committed files name a photo by its page id, photographer and licence only.

Usage: python3 tools/liveries/refs.py search CES "China Eastern Airlines A321" [--n 12] [--since 2022]
                                      small pictures of the hits, newest first, numbered with their page ids -> refs/cache/livref/CES/search_<words>.jpg
       python3 tools/liveries/refs.py get CES 12345 23456 [--width 1280|1920]      -> refs/cache/livref/CES/<page id>.jpg
       python3 tools/liveries/refs.py cite 12345 "A321, port side"                 the photo(...) line for the brand file
       python3 tools/liveries/refs.py list [CES]
       python3 tools/liveries/refs.py crop CES 12345 x0,y0,x1,y1 [--scale 3]       a part of the photo, larger, to look at (stays in refs/cache/livref/)
       python3 tools/liveries/refs.py pick CES 12345 x,y [x,y ...] [--white x,y]   colour at a point (median of 9 x 9 pixels); with --white also what it would be
                                      if that point (a white part in the same light) were #F6F7F7: shade and haze taken out
One request at a time with a pause of 3 s, over all processes of this checkout; when Commons says "too many requests" it waits (up to 10 min) and goes on.
"""
import argparse, fcntl, html, io, json, os, re, sys, time, urllib.error, urllib.parse, urllib.request

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common

UA = 'livery-reference-check/0.1 (non-commercial; python-urllib)'
OUT = common.REFS; INDEX = os.path.join(OUT, 'index.json'); PAUSE = 3.0


def get(url):
    os.makedirs(OUT, exist_ok=True)
    with open(os.path.join(OUT, 'request.lock'), 'a+') as lk:
        try: fcntl.flock(lk, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError: print('  (waiting: another request of this checkout is under way)', flush=True); fcntl.flock(lk, fcntl.LOCK_EX)
        waited = 0; k = 0
        while True:
            lk.seek(0); last = float(lk.read() or 0); d = last + PAUSE - time.time()
            if d > 0: time.sleep(min(d, 700))
            err = None
            try:
                r = urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA}), timeout=60); return r.read()
            except urllib.error.HTTPError as e:
                if e.code not in (429, 500, 502, 503, 504): raise
                err = e; ra = e.headers.get('Retry-After'); w = int(ra) if ra and ra.isdigit() else 20 * 2 ** k
            except (urllib.error.URLError, TimeoutError, ConnectionError) as e: err = e; w = 20 * 2 ** k
            finally:
                lk.seek(0); lk.truncate(); lk.write(str(time.time())); lk.flush()
            w = min(max(w, 30), 240); k += 1; waited += w
            if waited > 600: raise SystemExit(f'Commons does not answer: {err}')
            print(f'  {err}: waiting {w} s', flush=True); time.sleep(w)


def api(**q):
    for k in range(12):
        d = json.loads(get('https://commons.wikimedia.org/w/api.php?' + urllib.parse.urlencode(dict(q, format='json', formatversion=2))))
        if 'error' not in d: return d
        code = str(d['error'].get('code'))          # (a busy search answers with an ordinary reply, status 200: not the same as "nothing found")
        if not re.search('busy|ratelimited|maxlag', code): break
        print('  Commons:', code, '- again in 25 s', flush=True); time.sleep(25)
    raise SystemExit(f"Commons: {code}: {d['error'].get('info')}")


def index(): return json.load(open(INDEX, encoding='utf8')) if os.path.exists(INDEX) else {}


def remember(recs):
    with open(os.path.join(OUT, 'index.lock'), 'w') as lk:
        fcntl.flock(lk, fcntl.LOCK_EX); I = index(); [I.setdefault(k, {}).update(v) for k, v in recs.items()]
        tmp = f'{INDEX}.{os.getpid()}'; json.dump(I, open(tmp, 'w', encoding='utf8'), indent=1, ensure_ascii=False); os.replace(tmp, INDEX)


def facts_of(pg):
    ii = pg['imageinfo'][0]; md = ii.get('extmetadata', {}); g = lambda k: html.unescape(re.sub(r'<[^>]+>', '', str((md.get(k) or {}).get('value', '')))).strip()
    y = re.search(r'\b(19|20)\d\d\b', g('DateTimeOriginal')) or re.search(r'\b(19|20)\d\d\b', ii.get('timestamp', ''))
    return dict(title=pg['title'], by=' '.join(g('Artist').split()), licence=g('LicenseShortName'), year=int(y.group()) if y else None, date=g('DateTimeOriginal')[:10],
                width=ii.get('width'), height=ii.get('height'), thumb=ii.get('thumburl'))


def search(code, words, n, since):
    from PIL import Image, ImageDraw
    d = api(action='query', generator='search', gsrsearch=words + ' filetype:bitmap', gsrnamespace=6, gsrlimit=50, prop='imageinfo', iiprop='url|extmetadata|size|timestamp', iiurlwidth=330)
    P = [(str(p['pageid']), facts_of(p)) for p in d.get('query', {}).get('pages', []) if p.get('imageinfo')]
    hits = len(P); P = sorted([p for p in P if (p[1]['year'] or 0) >= since], key=lambda p: p[1]['date'], reverse=True)[:n]
    if not hits: print('nothing found: Commons wants every word, so take fewer ("Spring Airlines A321")'); return
    if not P: print(f'{hits} hits, none from {since} or later: add a year to the words ("... 2025"), or --since'); return
    remember(dict(P)); os.makedirs(os.path.join(OUT, code), exist_ok=True); tiles = []
    for k, f in P:
        print(f"{k:>10s}  {f['year']}  {f['width']}x{f['height']}  {f['licence']:14s} {f['title'][5:]}", flush=True)
        try: im = Image.open(io.BytesIO(get(f['thumb']))).convert('RGB')
        except Exception as e: print('    no small picture:', e); continue
        t = Image.new('RGB', (340, 262), 'white'); im.thumbnail((330, 240)); t.paste(im, (5, 20)); ImageDraw.Draw(t).text((6, 4), f'{k}  {f["year"]}', fill=(0, 0, 0)); tiles.append(t)
    if not tiles: return
    S = Image.new('RGB', (4 * 340, (len(tiles) + 3) // 4 * 262), 'white')
    for i, t in enumerate(tiles): S.paste(t, (i % 4 * 340, i // 4 * 262))
    fn = os.path.join(OUT, code, 'search_' + re.sub(r'\W+', '_', words)[:60] + '.jpg'); S.save(fn, quality=88); print(fn)


def fetch(code, ids, width):
    todo = [i for i in ids if not os.path.exists(os.path.join(OUT, code, i + '.jpg'))]
    if not todo: print('all there'); return
    d = api(action='query', pageids='|'.join(todo), prop='imageinfo', iiprop='url|extmetadata|size|timestamp', iiurlwidth=width); os.makedirs(os.path.join(OUT, code), exist_ok=True)
    for p in d['query']['pages']:
        if not p.get('imageinfo'): print(p.get('pageid'), 'is not a picture'); continue
        k, f = str(p['pageid']), facts_of(p); fn = os.path.join(OUT, code, k + '.jpg'); b = get(f['thumb'] or p['imageinfo'][0]['url'])
        from PIL import Image
        im = Image.open(io.BytesIO(b)); im.convert('RGB').save(fn, quality=95); remember({k: dict(f, code=code, file=os.path.relpath(fn, common.ROOT))}); print(fn, im.size, flush=True); cite(k, '...')


def crop(code, k, box, scale):
    from PIL import Image
    im = Image.open(os.path.join(OUT, code, k + '.jpg')).crop(tuple(int(v) for v in box.split(','))); fn = os.path.join(OUT, code, f'crop_{k}_{box.replace(",", "_")}.jpg')
    im.resize((int(im.size[0] * scale), int(im.size[1] * scale)), Image.LANCZOS).save(fn, quality=92); print(fn)


def pick(code, k, points, white):
    import numpy as np
    from PIL import Image
    a = np.asarray(Image.open(os.path.join(OUT, code, k + '.jpg')).convert('RGB')).astype(float) / 255; lin, back = common.srgb_to_lin, common.lin_to_srgb
    def at(p): x, y = (int(v) for v in p.split(',')); return np.median(a[max(0, y - 4):y + 5, max(0, x - 4):x + 5].reshape(-1, 3), 0)
    hx = lambda c: '#%02X%02X%02X' % tuple(int(round(v * 255)) for v in np.clip(c, 0, 1)); w = lin(at(white)) if white else None
    for p in points: c = at(p); print(p, hx(c), 'against white ' + hx(back(lin(c) / w * lin(common.hex_rgb('#F6F7F7')))) if white else '')


def cite(k, shows):
    f = index().get(k)
    if not f: raise SystemExit(f'{k}: search or get it first')
    print(f"    photo({k}, {f['by']!r}, {f['licence']!r}, {f['year']}, {shows!r}),")


if __name__ == '__main__':
    ap = argparse.ArgumentParser(); s = ap.add_subparsers(dest='do', required=True)
    q = s.add_parser('search'); q.add_argument('code'); q.add_argument('words'); q.add_argument('--n', type=int, default=12); q.add_argument('--since', type=int, default=2021)
    q = s.add_parser('get'); q.add_argument('code'); q.add_argument('ids', nargs='+'); q.add_argument('--width', type=int, default=1280, choices=(1280, 1920))
    q = s.add_parser('cite'); q.add_argument('id'); q.add_argument('shows', nargs='?', default='...')
    q = s.add_parser('crop'); q.add_argument('code'); q.add_argument('id'); q.add_argument('box'); q.add_argument('--scale', type=float, default=3)
    q = s.add_parser('pick'); q.add_argument('code'); q.add_argument('id'); q.add_argument('points', nargs='+'); q.add_argument('--white')
    q = s.add_parser('list'); q.add_argument('code', nargs='?')
    a = ap.parse_args()
    if a.do == 'search': search(a.code, a.words, a.n, a.since)
    elif a.do == 'get': fetch(a.code, a.ids, a.width)
    elif a.do == 'crop': crop(a.code, a.id, a.box, a.scale)
    elif a.do == 'pick': pick(a.code, a.id, a.points, a.white)
    elif a.do == 'cite': cite(a.id, a.shows)
    else:
        for k, f in index().items():
            if f.get('file') and (not a.code or f.get('code') == a.code): print(k, f.get('code'), f['year'], f['licence'], '|', f['by'], '|', f['title'][5:])
