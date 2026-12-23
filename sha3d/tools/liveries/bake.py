#!/usr/bin/env python3
# forked from sfo3d@e3218d6 tools/liveries/build.py (sha3d: one brand per run, its artwork and facts in brands/<CODE>.py, its output in a part of its own)
"""Bake the livery of one airline: tools/liveries/brands/<CODE>.py -> data/liveries/<CODE>/<model>[@<type>]-{hi,mid,lo}.webp and data/liveries/<CODE>/part.json.
merge.py then puts the parts together for the page. Nothing outside data/liveries/<CODE>/ is written, so several airlines can be painted at the same time.

Usage: python3 tools/liveries/bake.py CODE [--types A321,B738]           every wanted pair of pairs.json (or only these types; the other bakes stay)
       python3 tools/liveries/bake.py CODE --types A321 --draft          nothing goes to data/: a picture of eight views in out/phase4/LIV/<CODE>/draft_<bake>.png
       ... [--views side,stbd,nose,nose_s,fin,fin_s,34,rear34,stbd34,top]  which views the picture has (fewer = faster; about 3 s each)
Types are ICAO designators; C919 stands for the A320 it is drawn as. At most three bakes run at once in a checkout; a fourth waits.
"""
import argparse, contextlib, hashlib, importlib.util, json, os, sys, time

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common, fonts, pairs, sfom
from PIL import Image

SIZES = dict(hi=2048, mid=1024, lo=512)
SECOND = {'b788': 'b788-r2'}      # models whose newer file (js/live/models.js NEWER) has another layout: every bake is made for both, b788@b789 and b788-r2@b789
QUALITY = dict(hi=88, mid=84, lo=80)
BRANDS = os.path.join(common.HERE, 'brands')
SHARED = ('paint.py', 'kit.py', 'art.py', 'windows.py', 'common.py', 'raster.py')      # what every bake depends on besides the brand file


def sha(*files):
    h = hashlib.sha256()
    for f in files: h.update(open(f, 'rb').read())
    return h.hexdigest()[:16]


def brand_file(code): return os.path.join(BRANDS, code + '.py')
def art_sha(B): return sha(brand_file(B['code']), *[brand_file(k) for k in B.get('uses', [])])      # the drawing, with the other airlines' files it paints with (BRAND uses=['CES'])
def shared_sha(): return sha(*[os.path.join(common.HERE, f) for f in SHARED])


def load_brand(code):
    f = brand_file(code)
    if not os.path.exists(f): raise SystemExit(f'no such brand file: {f}')
    sp = importlib.util.spec_from_file_location('brand_' + code, f); m = importlib.util.module_from_spec(sp); sp.loader.exec_module(m)
    B = dict(m.BRAND); B['paint'] = m.paint
    if B.get('code') != code: raise SystemExit(f'{f}: BRAND code is {B.get("code")!r}, the file name says {code}')
    B.setdefault('airlines', [code]); return B


def wanted_types(B):
    """ICAO types to bake: the brand's own list, else every pair of its airlines with at least `min` movements (counted per bake)"""
    if B.get('types'): return list(B['types'])
    d = pairs.load(); by = {}
    for p in d['pairs']:
        if p['airline'] in B['airlines']: by.setdefault(p['bake'], []).append(p)
    return [p['icao'] for q in by.values() if sum(p['n'] for p in q) >= d['min'] for p in q]


def type_of(A, icao):
    t = A['icao'].get(icao) or next((p['type'] for p in pairs.load()['pairs'] if p['icao'] == icao), None)
    if not t or not A['typeModel'].get(t): raise SystemExit(f'{icao}: no aircraft model')
    return t


def jobs(B, types=None):
    """-> {bake name: dict(model, rep, types (type keys), icao)}"""
    A = common.app(); out = {}
    for icao in types or wanted_types(B):
        t = type_of(A, icao); name = pairs.bake_name(A, t); m = A['typeModel'][t]
        for k in [m, *([SECOND[m]] if m in SECOND else [])]:
            j = out.setdefault(name.replace(m, k), dict(model=k, rep=t, types=[], icao=[]))
            if t not in j['types']: j['types'].append(t)
            if icao not in j['icao']: j['icao'].append(icao)
    for j in out.values():                      # painted as the type the model was built as when that is among them
        b = A['base'][j['model'].removesuffix('-r2')]; j['rep'] = b if b in j['types'] else sorted(j['types'])[0]; j['types'].sort(); j['icao'].sort()
    return out


@contextlib.contextmanager
def slot(n=3):
    """one of n places for heavy work in this checkout (file locks: a killed run frees its place)"""
    import fcntl
    d = os.path.join(common.WORK, 'slots'); os.makedirs(d, exist_ok=True); fs = [open(os.path.join(d, f'bake{i}'), 'w') for i in range(n)]; told = False
    try:
        while True:
            for f in fs:
                try: fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
                except OSError: continue
                yield; return
            if not told: print('waiting for one of the', n, 'bake places', flush=True); told = True
            time.sleep(1)
    finally:
        for f in fs: f.close()


def save_all(img, base):
    os.makedirs(os.path.dirname(base), exist_ok=True); files = {}
    for res, n in SIZES.items():
        im = img if img.size[0] == n else img.resize((n, n), Image.BOX); fn = f'{base}-{res}.webp'; tmp = f'{base}-{res}.{os.getpid()}.tmp'
        im.save(tmp, 'WEBP', quality=QUALITY[res], method=6, alpha_quality=80); os.replace(tmp, fn)
        files[res] = os.path.relpath(fn, common.LIV).replace(os.sep, '/')
    return files


def paint_one(B, model, rep):
    """-> (image 2048 x 2048, canvas)"""
    from paint import Canvas
    c = Canvas(sfom.path(model), rep, SIZES['hi']); c.cargo = bool(B.get('cargo')); B['paint'](c); own_windows(c, B['code'], model, rep); return c.finish(), c


def own_windows(c, code, model, rep):
    """an aircraft with a close-range skin (tools/liveries/skins/<CODE>_<model>.py) has the windows of the airline's own cabin: the same groups here, so that nothing changes when the skin gives way to this picture far away"""
    if c.cargo or not os.path.exists(os.path.join(common.HERE, 'skins', f'{code}_{model}.py')): return
    import numpy as np, skin, windows; L = __import__(f'{code}_{model}')
    if L.TYPE != rep: return
    k = 1 / common.app()['types'][rep]['fit']['s']; row = lambda s, w, h: dict(s=s * k, y=L.WIN_Y * k, w=w * k, h=h * k, deck=0); W = [row(L.WIN_S0 + L.WIN_P * n, L.WIN[0], L.WIN[1]) for a, b in L.ROWS for n in range(a, b + 1)] + [row(s + 0.30, 0.17, 0.34) for s in L.DOORS]
    q = np.flatnonzero((c.part == 'fus') & np.isin(np.array([x['d'] for x in c.A['charts']] + [-1])[c.chart], (4, 5))); c.win[:] = 0; c.win[q] = windows.window_mask(c.s[q], c.y[q], W, c.tex[q] if np.ndim(c.tex) else c.tex)


def frame_of(c): return {k: round(float(v), 3) for k, v in dict(L=c.L, H=c.H, winY=c.winY, winH=c.winH, ycM=c.ycM).items()}


def pxm(model):
    """texel density of the model's atlas: px per metre at 2048"""
    a = sfom.load(sfom.path(model), textures=False)['head']['atlas']; return round(a['kpm'] * SIZES['hi'] / a['size'], 1)


VIEWS = ['side', 'stbd', 'nose', 'nose_s', 'fin', 'fin_s', '34', 'rear34']
def draft_sheet(img, c, model, rep, title, views=VIEWS, W=1500):
    """software views of a painted model: whole sides, both sides of the forward fuselage and of the fin, two three-quarter views"""
    import preview
    from PIL import ImageDraw
    m, P = preview.load_for(sfom.path(model), rep); half = W // 2; rows = []; pair = []
    F = c.fin; fx = -(sum(float(__import__('numpy').polyval(F[k], (F['yR'] + F['yT']) / 2)) for k in ('le', 'te')) / 2) if F else -0.9 * c.L; fy = (c.ycM + (F['yT'] if F else c.ycM + 2 * c.H)) / 2
    zoom = dict(nose=((90, 3), ((-0.24 * c.L, c.ycM, 0), 0.5 * c.L / half)), nose_s=((-90, 3), ((-0.24 * c.L, c.ycM, 0), 0.5 * c.L / half)),
                fin=((90, 3), ((fx, fy, 0), 0.34 * c.L / half)), fin_s=((-90, 3), ((fx, fy, 0), 0.34 * c.L / half)))
    for v in views:
        sun = (0.4, 0.8, 0.45 if v in ('stbd', 'nose_s', 'fin_s', 'stbd34') else -0.45)         # the light comes from the side that is looked at
        if v in ('side', 'stbd'): im = preview.render(m, P, m['textures'], v, W, int(W * 0.3), img, sun=sun)
        elif v in zoom: im = preview.render(m, P, m['textures'], zoom[v][0], half, int(half * (0.62 if v.startswith('fin') else 0.36)), img, zoom=zoom[v][1], sun=sun)
        else: im = preview.render(m, P, m['textures'], v, half, int(half * 0.5), img, sun=sun)
        ImageDraw.Draw(im).text((8, 6), v, fill=(120, 0, 0))
        if im.size[0] == W: rows.append([im])
        else:
            pair.append(im)
            if len(pair) == 2: rows.append(pair); pair = []
    if pair: rows.append(pair)
    H = 24 + sum(max(i.size[1] for i in r) for r in rows); S = Image.new('RGB', (W, H), 'white'); y = 24
    ImageDraw.Draw(S).text((8, 6), title, fill=(0, 0, 0))
    for r in rows:
        x = 0
        for i in r: S.paste(i, (x, y)); x += i.size[0]
        y += max(i.size[1] for i in r)
    return S


def facts(B):
    keys = ('name', 'livery', 'since', 'airlines', 'colors', 'runtime', 'wears', 'card', 'transferred', 'refs', 'evidence', 'lettering', 'unknown', 'note')
    return {k: B[k] for k in keys if B.get(k) not in (None, [], {})} | dict(cargo=bool(B.get('cargo')))


def seen(B, icao):
    """per type of a bake: was the scheme seen on this type, or is it taken from another one? (BRAND transferred=dict(A332='A330-300'))"""
    T = B.get('transferred', {}); return {k: f'transferred from the {T[k]}' if k in T else 'seen on this type' for k in icao}


def write_json(fn, o):
    os.makedirs(os.path.dirname(fn), exist_ok=True); tmp = f'{fn}.{os.getpid()}.tmp'
    with open(tmp, 'w', encoding='utf8') as f: json.dump(o, f, ensure_ascii=False, indent=1); f.write('\n')
    os.replace(tmp, fn)


def bake(code, types=None):
    import check
    B = load_brand(code); bad = check.facts_errors(B)
    if bad: raise SystemExit(f'{code}: ' + '; '.join(bad))
    J = jobs(B, types); d = os.path.join(common.LIV, code); pf = os.path.join(d, 'part.json')
    want = jobs(B); [J[k].update(icao=want[k]['icao']) for k in J if k in want]
    recs = {}; art = dict(brand=art_sha(B), shared=shared_sha())
    for name, j in J.items():
        with slot():
            t0 = time.time(); fonts.USED.clear(); img, c = paint_one(B, j['model'], j['rep']); used = [f + f' {w}' + (' italic' if i else '') for f, w, i in sorted(fonts.USED)]; files = save_all(img, os.path.join(d, name))
        by = {r: os.path.getsize(os.path.join(common.LIV, f)) for r, f in files.items()}
        recs[name] = dict(bake=name, model=j['model'], painted_as=j['rep'], types=j['types'], icao=j['icao'], seen=seen(B, j['icao']), fonts=used, pxm=pxm(j['model']), files=files, bytes=by, frame=frame_of(c), art=art)
        print(f"{code} {name:12s} ({', '.join(j['icao'])})  hi {by['hi'] // 1024} kB, mid {by['mid'] // 1024} kB, lo {by['lo'] // 1024} kB, {time.time() - t0:.0f} s", flush=True)
    import fcntl
    with open(os.path.join(common.WORK, 'slots', 'part-' + code), 'w') as lk:          # (two runs for one airline, e.g. with different --types: neither loses the other's)
        fcntl.flock(lk, fcntl.LOCK_EX); old = json.load(open(pf, encoding='utf8')) if types and os.path.exists(pf) else {}
        recs = {r['bake']: r for r in old.get('bakes', []) if r['bake'] in want and r['bake'] not in recs} | recs
        write_json(pf, dict(brand=code, generator='tools/liveries/bake.py', facts=facts(B), bakes=[recs[k] for k in sorted(recs)]))
        have = {os.path.basename(f) for r in recs.values() for f in r['files'].values()}
        for f in os.listdir(d):                 # a bake that is no longer wanted
            if f.endswith('.webp') and f not in have and not types: os.remove(os.path.join(d, f)); print('removed', os.path.join(code, f))
    tot = sum(sum(r['bytes'].values()) for r in recs.values()); print(f'{code}: {len(recs)} bakes, {tot / 1e6:.2f} MB. Next: python3 tools/liveries/merge.py')


def draft(code, types, views):
    B = load_brand(code)
    for name, j in jobs(B, types).items():
        with slot():
            img, c = paint_one(B, j['model'], j['rep']); S = draft_sheet(img, c, j['model'], j['rep'], f'{code} {name} ({", ".join(j["icao"])}) draft', views)
        d = os.path.join(common.WORK, code); os.makedirs(d, exist_ok=True); fn = os.path.join(d, f'draft_{name}.png'); S.save(fn); print(fn, flush=True)


if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('code'); ap.add_argument('--types'); ap.add_argument('--draft', action='store_true'); ap.add_argument('--views', default=','.join(VIEWS))
    a = ap.parse_args(); ty = a.types.split(',') if a.types else None
    if a.draft: draft(a.code, ty, a.views.split(','))
    else: bake(a.code, ty)
