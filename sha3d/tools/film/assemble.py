#!/usr/bin/env python3
"""SHA Live 3D film: shot list + rendered pieces + cards + music + aircraft sounds -> the finished film, a small version for a phone, and a check of both.

    assemble.py shots.json PIECES out.mp4 [--cards DIR] [--cues cues.json | --music music.wav [--sfx sfx.wav]] [--no-sfx] [--sfx-db 0] [--work DIR]
                [--size 1920x1080] [--crf 16] [--preset slow] [--draft] [--phone phone.mp4] [--phone-mb 28] [--phone-size 1280x720] [--from s] [--to s] [--report r.json]
    assemble.py --check film.mp4        (with the plan from film.json beside it, when that is there)

PIECES holds, for a shot s07, any of: s07.mp4, s07.0000-0071.mp4 + s07.0072-0149.mp4 (tools/film/record.mjs, frame numbers in the shot), s07/*.mp4. A frame that no
piece covers becomes a dark slate with the name of the shot, so a rough cut works at any time. A piece with another picture rate (the recorder's --draft: 8) or another
size is adapted. --cues makes the two sound files with music.py (again only when the cue file, the edit or music.py changed).
Order and lengths come from the shot list: hard cuts, one after the other. shot.dip = {"in": 3, "out": 3, "color": "black"|"white"} is a short dip in frames.
The end card (cards.mjs) follows the last shot on a blurred, dark copy of its last picture; texts.end.over = true lays it over the end of the last shot instead.
Pictures are composed as they are stored (YUV 4:2:0, BT.709, limited range): nothing outside a label is converted or changed.
"""
import argparse, hashlib, json, os, re, subprocess, sys, time
import numpy as np
from scipy import ndimage
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); sys.dont_write_bytecode = True
import music as M
FF = ['ffmpeg', '-hide_banner', '-loglevel', 'error', '-nostdin', '-y']; TAGS = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv']; f32 = np.float32
say = lambda *a: print('[cut]', *a, flush=True)


def probe(f, count=False):
    j = json.loads(subprocess.check_output(['ffprobe', '-v', 'error', *(['-count_frames'] if count else []), '-show_streams', '-show_format', '-of', 'json', f])); v = next((s for s in j['streams'] if s['codec_type'] == 'video'), {}); a = next((s for s in j['streams'] if s['codec_type'] == 'audio'), {})
    r = v.get('r_frame_rate', '24/1').split('/'); return dict(v=v, a=a, fps=float(r[0]) / float(r[1] or 1), n=int(v.get('nb_read_frames') or v.get('nb_frames') or 0), w=v.get('width'), h=v.get('height'), dur=float(j['format'].get('duration', 0)), size=int(j['format'].get('size', 0)))


# ---------------------------------------------------------------- pieces
def find(d, sid, frames, fps):
    """film frame of the shot -> (file, frame in it) for all frames; the newest piece wins"""
    c = []
    for base in (d, os.path.join(d, sid)):
        if not os.path.isdir(base): continue
        for f in sorted(os.listdir(base)):
            m = re.match(rf'^{re.escape(sid)}(?:\.(\d+)-(\d+))?\.mp4$', f)
            if m: c.append((os.path.join(base, f), int(m[1]) if m[1] else 0))
    if not c and os.path.isdir(os.path.join(d, sid)):                                    # pieces with other names: one after the other
        a = 0
        for f in sorted(x for x in os.listdir(os.path.join(d, sid)) if x.endswith('.mp4')): p = os.path.join(d, sid, f); c.append((p, a)); a += probe(p)['n']
    at = [None] * frames; info = {}
    for p, a in sorted(c, key=lambda x: os.path.getmtime(x[0])):
        q = info[p] = probe(p); r = q['fps'] / fps
        for k in range(frames):
            i = int(k * r + 1e-6) - a
            if 0 <= i < q['n']: at[k] = (p, i)
    return at, info


class Reader:
    """frames of one file, forwards"""
    def __init__(s, f, q, W, H):
        m = q['v'].get('color_space', 'unknown'); m = 'bt709' if m in ('unknown', 'bt709', None) else m; vf = [] if (q['w'], q['h']) == (W, H) else [f'scale={W}:{H}:flags=lanczos+accurate_rnd:in_color_matrix=bt709:out_color_matrix=bt709']
        if q['v'].get('color_range') == 'pc' or m != 'bt709': vf = [f"scale={W}:{H}:flags=lanczos+accurate_rnd:in_color_matrix={m if m != 'gbr' else 'auto'}:out_color_matrix=bt709:out_range=tv"]
        s.p = subprocess.Popen([*FF[:-1], '-i', f, *(['-vf', ','.join(vf)] if vf else []), '-f', 'rawvideo', '-pix_fmt', 'yuv420p', '-fps_mode', 'passthrough', '-'], stdout=subprocess.PIPE, bufsize=W * H * 3); s.i = -1; s.b = None; s.W, s.H = W, H
    def get(s, i):
        n = s.W * s.H * 3 // 2
        while s.i < i:
            b = s.p.stdout.read(n)
            if len(b) < n: raise RuntimeError('a piece ends early')
            s.b = b; s.i += 1
        return split(np.frombuffer(s.b, np.uint8), s.W, s.H)
    def close(s): s.p.stdout.close(); s.p.kill(); s.p.wait()


def split(a, W, H): n = W * H; q = n // 4; return [a[:n].reshape(H, W).copy(), a[n:n + q].reshape(H // 2, W // 2).copy(), a[n + q:n + 2 * q].reshape(H // 2, W // 2).copy()]


def slate(shot, t0, W, H, text='not drawn yet'):
    from PIL import Image, ImageDraw, ImageFont
    k = H / 1080; f = lambda s, w='SemiBold': ImageFont.truetype(f'/usr/share/fonts/opentype/inter/Inter-{w}.otf', int(s * k)); im = Image.new('RGB', (W, H), (18, 24, 34)); d = ImageDraw.Draw(im); d.text((110 * k, 380 * k), shot['id'], fill=(235, 240, 248), font=f(110)); d.text((112 * k, 520 * k), f"{t0:.2f} s, {shot['dur']} s long, {text}", fill=(150, 162, 180), font=f(38, 'Medium')); w = str(shot.get('what', '')); y = 590
    for i in range(0, min(len(w), 270), 90): d.text((112 * k, y * k), w[i:i + 90], fill=(120, 132, 150), font=f(30, 'Regular')); y += 42
    return planes(np.asarray(im, f32))


def planes(rgb):
    r, g, b = (rgb[..., i] / 255 for i in range(3)); y = .2126 * r + .7152 * g + .0722 * b; half = lambda c: c[:c.shape[0] // 2 * 2, :c.shape[1] // 2 * 2].reshape(c.shape[0] // 2, 2, c.shape[1] // 2, 2).mean((1, 3)); return [16 + 219 * y, 128 + 224 * half((b - y) / 1.8556), 128 + 224 * half((r - y) / 1.5748)]


# ---------------------------------------------------------------- the words, drawn (cards.mjs decides them: words.json)
RED, BLUE = (242, 41, 63), (90, 155, 255)      # the two colours of the airline's paint, lightened for dark pictures; nothing of its sign
INTER = '/usr/share/fonts/opentype/inter/%s.otf'; CJK = os.path.join(HERE, '../../refs/cache/fonts/NotoSansSC-500.ttf')      # both SIL Open Font License
SHADES = dict(bl=(0, 1080, 1420, 520, .84), br=(1920, 1080, 1420, 520, .84), tl=(0, 0, 1420, 480, .84), tr=(1920, 0, 1420, 480, .84), title=(0, 1080, 2300, 1000, .80))      # centre, radii, darkness
is_cjk = lambda c: 0x3000 <= ord(c) <= 0x9fff or 0xff00 <= ord(c) <= 0xffef


class Card:
    """a transparent picture made for 1920x1080 and drawn at any 16:9 size, four times finer than the pixels; sizes and places below are 1080-lines pixels"""
    Q = 4; fonts = {}
    def __init__(s, W, H): s.W, s.H, s.k = W, H, W / 1920; s.q = s.k * s.Q; s.ops = []; s.box = [1e9, 1e9, -1e9, -1e9]
    def font(s, w, size):
        from PIL import ImageFont, features
        f = CJK if w == 'cjk' else INTER % w; key = (f, size, s.k)
        if key not in s.fonts: s.fonts[key] = ImageFont.truetype(f, size * s.q, layout_engine=ImageFont.Layout.RAQM if features.check('raqm') else ImageFont.Layout.BASIC)
        return s.fonts[key]
    def grow(s, x0, y0, x1, y1): b = s.box; s.box = [min(b[0], x0), min(b[1], y0), max(b[2], x1), max(b[3], y1)]
    def text(s, x, base, txt, size, w='InterDisplay-SemiBold', track=0.0, color=(255, 255, 255), tab=False, draw=True):
        """one line, glyph by glyph (letter spacing, kerning, Chinese in its own face); returns its width"""
        pen = x * s.q; ff = ['tnum'] if tab else None; G = []
        for i, c in enumerate(txt):
            cj = is_cjk(c); f = s.font('cjk' if cj else w, size * (.94 if cj else 1)); nx = txt[i + 1] if i + 1 < len(txt) else ''; same = nx and is_cjk(nx) == cj; adv = f.getlength(c + nx, features=ff) - f.getlength(nx, features=ff) if same else f.getlength(c, features=ff)
            G.append((pen, c, f)); pen += adv + (size * .22 if cj else track) * s.q
        wd = pen / s.q - x
        if draw: s.grow(x - 4, base - size * 1.05, x + wd + 4, base + size * .32); s.ops.append((color, lambda d, ox, oy: [d.text((a - ox, base * s.q - oy), c, font=f, fill=255, anchor='ls', features=ff) for a, c, f in G if c != ' ']))
        return wd
    def bar(s, x, y, w, h):
        """the two-coloured bar: 62 % red, a gap, blue; along its longer side"""
        up = h > w; L = h if up else w; s.grow(x, y, x + w, y + h)
        for a, b, c in ((0, .62, RED), (.66, 1, BLUE)): r = [v * s.q for v in ((x, y + a * L, x + w, y + b * L) if up else (x + a * L, y, x + b * L, y + h))]; s.ops.append((c, lambda d, ox, oy, r=r: d.rounded_rectangle((r[0] - ox, r[1] - oy, r[2] - ox, r[3] - oy), min(w, h) / 2 * s.q, fill=255)))
    def save(s, f, shadow=(20, .42), tight=(2.2, .5), clip=None):
        """colour over a soft and a tight shadow, straight alpha; only the part with something in it is worked on"""
        from PIL import Image, ImageDraw
        g = 3.2 * shadow[0] if shadow else 2; b = clip or [max(0, int((s.box[0] - g) * s.k)), max(0, int((s.box[1] - g) * s.k)), min(s.W, int((s.box[2] + g) * s.k) + 1), min(s.H, int((s.box[3] + g) * s.k) + 1)]; w, h = b[2] - b[0], b[3] - b[1]; a = np.zeros((h, w), f32); rgb = np.zeros((h, w, 3), f32); n = s.Q
        for c in dict.fromkeys(o[0] for o in s.ops):
            m = Image.new('L', (w * n, h * n), 0); d = ImageDraw.Draw(m); [o[1](d, b[0] * n, b[1] * n) for o in s.ops if o[0] == c]; t = np.asarray(m.reduce(n), f32) / 255; rgb = rgb * (1 - t[..., None]) + np.array(c, f32) * t[..., None]; a = a * (1 - t) + t
        sh = 1 - (1 - np.clip(ndimage.gaussian_filter(a, shadow[0] * s.k) * shadow[1] * 1.5, 0, .6)) * (1 - np.clip(ndimage.gaussian_filter(np.roll(a, max(1, round(s.k)), 0), tight[0] * s.k) * tight[1], 0, 1)) if shadow else a * 0; al = a + sh * (1 - a)
        im = Image.fromarray(np.clip(np.round(np.dstack([rgb / np.maximum(al, 1e-4)[..., None], al * 255])), 0, 255).astype(np.uint8), 'RGBA')
        if not clip: full = Image.new('RGBA', (s.W, s.H), (0, 0, 0, 0)); full.paste(im, (b[0], b[1])); im = full
        im.save(f)


def shade(f, W, H, name):
    from PIL import Image
    k = W / 1920; cx, cy, rx, ry, d = SHADES[name]; y, x = np.mgrid[0:H, 0:W]; u = np.clip(np.hypot((x + .5 - cx * k) / (rx * k), (y + .5 - cy * k) / (ry * k)), 0, 1); im = np.zeros((H, W, 4), np.uint8); im[..., :3] = (4, 8, 16); im[..., 3] = np.round(d * (1 - u * u * (3 - 2 * u)) * 255); Image.fromarray(im, 'RGBA').save(f)


def draw_cards(out):
    P = json.load(open(f'{out}/words.json')); W, H = P['size']; assert abs(W / H - 16 / 9) < .002, '16:9 only'; warn = P['warn']; t0 = time.time(); SB, MD = 'InterDisplay-SemiBold', 'InterDisplay-Medium'
    for n in {l['pos'] for l in P['labels']} | ({'title'} if P['title'] else set()): shade(f'{out}/shade_{n}.png', W, H, n)
    for l in P['labels']:
        solo = not l['text']; c = Card(W, H); ts = 54 if solo else 49; tw = c.text(0, 0, '00:00', ts, SB, tab=True, draw=False); gap = 18; size = 66; ind = 66 if solo else 33
        while l['text'] and c.text(0, 0, l['text'], size, SB, -.8, draw=False) > 1560 and size > 54: size -= 1
        w = ind + max(c.text(0, 0, l['text'], size, SB, -.8, draw=False), (tw if l['time'] else 0) + (gap + c.text(0, 0, l['sub'], ts, MD, .1, draw=False) if l['sub'] else 0)); hgt = 54 if solo else 128 if l['time'] or l['sub'] else 78
        if w > 1700: warn.append(f"{l['shot']}: the label is {w:.0f} px wide")
        x = 112 if l['pos'][1] == 'l' else 1920 - 112 - w; y = 1080 - 92 - hgt if l['pos'][0] == 'b' else 88; c.bar(x, y + 24, 46, 7) if solo else c.bar(x, y + 9, 7, hgt - 17); tx = x + ind; base = y + (43 if solo else 117); l['file'], l['shade'] = f"label_{l['shot']}.png", f"shade_{l['pos']}.png"
        if not solo: c.text(tx, y + 57, l['text'], size, SB, -.8)
        if l['sub']: c.text(tx + (tw + gap if l['time'] else 0), base, l['sub'], ts, MD, .1, (236, 241, 250))
        if l['time'] and not l.get('running'): c.text(tx, base, l['time'], ts, SB, tab=True)
        c.save(f"{out}/{l['file']}")
        if l.get('running'):                                                           # a clock that runs: one small picture a minute, cut from the same place
            a = [int((tx - 26) * c.k) & ~1, int((base - ts - 14) * c.k) & ~1]; clip = (*a, a[0] + (int((tw + 44) * c.k) & ~1), a[1] + (int((ts + 48) * c.k) & ~1)); l['clip'] = a; l['files'] = [f"time_{l['shot']}_{t.replace(':', '')}.png" for t in l['running']]
            for t, f in dict(zip(l['running'], l['files'])).items(): q = Card(W, H); q.text(tx, base, t, ts, SB, tab=True); q.save(f'{out}/{f}', clip=clip)
        l.pop('running', None)
    if P['title']:
        t = P['title']; c = Card(W, H); y = 992
        if t.get('small'): c.bar(112, y - 27, 74, 7); c.text(210, y - 10, t['small'], 52, MD, -.2); y -= 92
        c.text(101, y - 26, t['big'], 196, SB, -7); y -= 200
        if t.get('over'): zh = any(map(is_cjk, t['over'])); zh and not os.path.exists(CJK) or c.text(112, y - 8, t['over'], 54, MD, .5)
        c.save(f'{out}/title.png', (30, .42), (3, .45)); P['title'] = dict(file='title.png', shade='shade_title.png', at=t['at'], **{'for': t['for']})
    if P['end']:
        e = P['end']; c = Card(W, H); rows, cr = e.get('rows', []), e.get('credit', []); hgt = 136 + 70 + 92 + 70 * len(rows) + (30 + 50 * len(cr) if cr else 0); y = (1080 - hgt) / 2 + 4; X = 150; c.text(X - 6, y + 112, e['big'], 128, SB, -4); y += 136; c.text(X, y + 48, e['small'], 48, MD, -.3); y += 70; c.bar(X, y + 42, 120, 7); y += 92
        col = max([c.text(0, 0, a, 46, SB, -.2, draw=False) for a, _ in rows] or [0]) + 46; wide = [c.text(0, 0, e['small'], 48, MD, -.3, draw=False)]
        for a, b in rows: c.text(X, y + 48, a, 46, SB, -.2, (255, 217, 176)); wide.append(col + c.text(X + col, y + 48, b, 46, MD, -.2)); y += 70
        y += 30
        for a in cr: wide.append(c.text(X, y + 36, a, 38, MD, .1, (213, 220, 232))); y += 50
        if max(wide) > 1920 - 2 * X or hgt > 960: warn.append(f'the end card is too full: {max(wide):.0f} x {hgt} px')
        c.save(f'{out}/end.png', None); P['end'] = dict(file='end.png', over=e.get('over'), **{'for': e['for']}); P['end_words'] = len(' '.join([e['big'], e['small'], *[f'{a} {b}' for a, b in rows], *cr]).split())
    json.dump(P, open(f'{out}/cards.json', 'w'), indent=1); print(f"[cards] {len(P['labels'])} labels, {W}x{H}, {time.time() - t0:.0f} s: {out}")
    for w in warn: print('[cards] WARNING', w)


# ---------------------------------------------------------------- what lies over the picture
class Layer:
    """a transparent picture, cut to its content: premultiplied Y, U, V and coverage"""
    def __init__(s, f, W, H, at=(0, 0)):
        from PIL import Image
        im = np.asarray(Image.open(f).convert('RGBA'), f32); al = im[..., 3] / 255; ys, xs = np.where(al > 0); s.ok = len(ys) > 0
        if not s.ok: return
        pad = 32; x0, x1, y0, y1 = max(0, xs.min() - pad) & ~1, min(im.shape[1], (xs.max() + pad + 2) & ~1), max(0, ys.min()) & ~1, min(im.shape[0], (ys.max() + 2) & ~1); c = im[y0:y1, x0:x1]; a = al[y0:y1, x0:x1]; hs, ws = a.shape; q = lambda v: v.reshape(hs // 2, 2, ws // 2, 2).mean((1, 3)); y, r, b = .2126 * c[..., 0] + .7152 * c[..., 1] + .0722 * c[..., 2], c[..., 0], c[..., 2]
        s.x, s.y = x0 + int(round(at[0])) & ~1, y0 + int(round(at[1])) & ~1; ah = q(a); s.a = [a, ah, ah]; s.p = [(16 + 219 * y / 255) * a, 128 * ah + 224 * q((b - y) / 255 / 1.8556 * a), 128 * ah + 224 * q((r - y) / 255 / 1.5748 * a)]
    def tint(s, c):
        """the same shape in another colour (Y, U, V)"""
        if s.ok: s.p = [a * v for a, v in zip(s.a, c)]
        return s
    def over(s, pic, o, dx=0.0, dith=None):
        if not s.ok or o <= .002: return
        for i in range(3):
            k = 1 if i == 0 else 2; a, p = s.a[i], s.p[i]
            if dx: d = dx / k; n = int(np.floor(d)); fr = d - n; mv = lambda m: (1 - fr) * np.roll(m, n, 1) + fr * np.roll(m, n + 1, 1); a, p = mv(a), mv(p)
            y, x = s.y // k, s.x // k; h, w = a.shape; T = pic[i][y:y + h, x:x + w]; h, w = T.shape; pic[i][y:y + h, x:x + w] = T * (1 - a[:h, :w] * o) + p[:h, :w] * o


def ease(k, n): u = min(1, max(0, (k + 1) / (n + 1))); return u * u * (3 - 2 * u)


class Overlays:
    def __init__(s, cards, W, H, fps, starts, total_shots, use_end=True):
        s.fps, s.W, s.H = fps, W, H; s.it = []; s.end = None; s.cache = {}; s.dir = cards; s.noise = np.random.default_rng(1).random((H + 64, W + 64)).astype(f32); s.contrast = []
        if not cards or not os.path.exists(f'{cards}/cards.json'): return
        c = json.load(open(f'{cards}/cards.json')); s.k = W / c['size'][0]
        if c['size'] != [W, H]: say(f"the cards are made for {c['size']}: run cards.mjs --size {W}x{H}; scaled for now")
        for l in c['labels']:
            if l['shot'] in starts: f0, n = starts[l['shot']]; a = f0 + round(l['at'] * fps); s.it.append(dict(kind='label', id=l['shot'], a=a, b=min(f0 + n, a + round(l['for'] * fps)), f0=f0, file=l['file'], shade=l['shade'], clip=l.get('clip'), files=l.get('files'), cut=a + round(l['for'] * fps) >= f0 + n))
        if c.get('title'): t = c['title']; s.it.append(dict(kind='title', id='title', a=round(t['at'] * fps), b=round((t['at'] + t['for']) * fps), f0=0, file=t['file'], shade=t['shade'], cut=False))
        if c.get('end') and use_end: s.end = dict(file=c['end']['file'], n=round(c['end']['for'] * fps), over=c['end'].get('over'))
        s.total = total_shots
    def layer(s, f, at=(0, 0)):
        if (f, at) not in s.cache:
            p = f'{s.dir}/{f}'
            if s.k != 1: from PIL import Image; im = Image.open(p).convert('RGBA'); q = f'{s.dir}/.x{s.W}_{f}'; im.resize((round(im.width * s.k), round(im.height * s.k)), Image.LANCZOS).save(q); p = q
            s.cache[(f, at)] = Layer(p, s.W, s.H, tuple(v * s.k for v in at))
        return s.cache[(f, at)]
    def draw(s, pic, k):
        """pic: three planes of frame k of the film; returns them, composed and rounded with a little noise (no steps in the soft shades)"""
        on = [i for i in s.it if i['a'] <= k < i['b']]
        if not on: return pic
        pic = [p.astype(f32) for p in pic]; box = [s.H, 0, s.W, 0]
        for i in on:
            T, Sd = s.layer(i['file']), s.layer(i['shade']); big = i['kind'] == 'title'; nin, nout = (16, 12) if big else (9, 7); o = ease(k - i['a'], nin) * (1 if i['cut'] else ease(i['b'] - 1 - k, nout)); u = min(1, (k - i['a'] + 1) / (nin + 5)); dx = -(1 - (1 - (1 - u) ** 3)) * (34 if big else 22) * s.W / 1920
            r = pic[0][T.y:T.y + T.a[0].shape[0], T.x:T.x + T.a[0].shape[1]]; want = float(np.clip((np.percentile(r[::3, ::3], 92) - 40) / 130, .40, 1.12)); i['dark'] = i['dark'] + float(np.clip(want - i['dark'], 0, .05)) if 'dark' in i else want     # a dark picture needs less shade under the words; when it gets brighter the shade follows
            if big and 'sky' not in i: q = lambda v, k: float(np.median(v[int(.05 * s.H) // k:int(.45 * s.H) // k, :int(.45 * s.W) // k])); i['sky'] = [16 + .24 * (q(pic[0], 1) - 16), 128 + .62 * (q(pic[1], 2) - 128), 128 + .62 * (q(pic[2], 2) - 128)]; Sd.tint(i['sky'])     # the title stands in a deeper piece of the same sky, not in a grey cloud
            Sd.over(pic, o * i['dark'])
            if o > .99: w = T.a[0] > .5; r = pic[0][T.y:T.y + w.shape[0], T.x:T.x + w.shape[1]]; w = ndimage.binary_dilation(w[:r.shape[0], :r.shape[1]], iterations=6); lin = lambda y: ((np.clip(y, 16, 235) - 16) / 219) ** 2.4; s.contrast.append((i['id'], k, 1.05 / (float(lin(np.percentile(r[w], 90))) + .05)))
            T.over(pic, o, dx)
            if i.get('files') and k - i['a'] < len(i['files']): s.layer(i['files'][k - i['a']], tuple(i['clip'])).over(pic, o, dx)
            for L in (T, Sd): box = [min(box[0], L.y), max(box[1], L.y + L.a[0].shape[0]), min(box[2], L.x), max(box[3], L.x + L.a[0].shape[1])]
        return s.round(pic, k)
    def round(s, pic, k):
        r = np.random.default_rng(k).integers(0, 64, 2); out = []
        for p in pic: h, w = p.shape; out.append(np.clip(np.floor(p + s.noise[r[0]:r[0] + h, r[1]:r[1] + w]), 0, 255).astype(np.uint8) if p.dtype != np.uint8 else p)
        return out


def defocus(pic, H):
    """the last picture, blurred and dark: the ground of the end card"""
    out = []
    for i, p in enumerate(pic): k = 8 if i == 0 else 4; s = p[:p.shape[0] // k * k, :p.shape[1] // k * k].reshape(p.shape[0] // k, k, p.shape[1] // k, k).mean((1, 3)).astype(f32); s = ndimage.gaussian_filter(s, H / 1080 * 9, mode='nearest'); s = ndimage.zoom(s, (p.shape[0] / s.shape[0], p.shape[1] / s.shape[1]), order=1, mode='nearest', grid_mode=True); out.append(23 + (np.minimum(s, 170) - 16) * .26 if i == 0 else 128 + (s - 128) * .46)
    return out


# ---------------------------------------------------------------- the film
def sound(o, L, work, seconds):
    """one stereo track as long as the film: music and, under it, the aircraft"""
    mus, sfx = o.music, o.sfx
    if o.cues:
        h = hashlib.sha1((open(o.cues).read() + json.dumps([(s['id'], s['dur'], s.get('clock')) for s in L['shots']]) + json.dumps(L.get('texts') or {}) + open(f'{HERE}/music.py').read()).encode()).hexdigest()[:12]; mus, sfx = f'{work}/music_{h}.wav', f'{work}/sfx_{h}.wav'
        if not os.path.exists(mus) or not os.path.exists(sfx): say('playing the music'); subprocess.check_call([sys.executable, f'{HERE}/music.py', o.cues, mus, '--shots', o.shots, '--sfx', sfx, '--report', f'{work}/music_{h}.json', '--plot', f'{work}/music_{h}.png'])
    n = round(seconds * M.SR); x = np.zeros((2, n), f32); out = dict(music=mus, sfx=None)
    if mus:
        m = M.read(mus); out['music_s'] = m.shape[1] / M.SR
        if abs(m.shape[1] - n) > 48: say(f'WARNING: the music lasts {m.shape[1] / M.SR:.3f} s, the film {seconds:.3f} s')
        k = min(n, m.shape[1]); x[:, :k] += m[:, :k]
        if sfx and not o.no_sfx and os.path.exists(sfx): s = M.read(sfx)[:, :n]; x[:, :s.shape[1]] += s * f32(M.db(o.sfx_db)); out.update(sfx=sfx, sfx_under_db=round(M.loudness(m)[0] - M.loudness(s * f32(M.db(o.sfx_db)))[0], 1))
        x, i = M.master(x, glue=False); f = int(.02 * M.SR); x[:, -f:] *= np.linspace(1, 0, f, dtype=f32)
    w = f'{work}/mix.wav'; M.write(w, x); return w, out


def build(o):
    L = json.load(open(o.shots)); fl = L.get('film', {}); fps = fl.get('fps', 24); W, H = map(int, (o.size or 'x'.join(map(str, fl.get('size', [1920, 1080])))).split('x')); work = o.work or os.path.splitext(o.out)[0] + '_work'; os.makedirs(work, exist_ok=True); t0 = time.time()
    starts, f = {}, 0
    for s in L['shots']: n = round(s['dur'] * fps); starts[s['id']] = (f, n); f += n
    shots_n = f; ov = Overlays(o.cards, W, H, fps, starts, shots_n); end_n = 0 if not ov.end or ov.end['over'] else ov.end['n']; total = shots_n + end_n; A, B = round((o.from_ or 0) * fps), min(total, round(o.to * fps)) if o.to else total
    if not ov.dir or not os.path.exists(f'{o.cards}/cards.json'): say('no cards: a cut without words'); need = M.end_seconds(L); end_n = round(need * fps); total = shots_n + end_n; B = total if not o.to else B
    beat = fps * 60 / fl.get('bpm', 96); off = [k for k, (a, n) in starts.items() if abs(a / beat * 2 - round(a / beat * 2)) > 1e-6]
    if off: say('cuts off the half beat:', ', '.join(off))
    wav, snd = sound(o, L, work, total / fps); part = o.out + '.part.mp4'
    a_in = ['-ss', f'{A / fps}', '-t', f'{(B - A) / fps}', '-i', wav] if A or B < total else ['-i', wav]
    enc = subprocess.Popen([*FF[:-2], '-y', '-f', 'rawvideo', '-pix_fmt', 'yuv420p', '-s', f'{W}x{H}', '-r', str(fps), *TAGS, '-i', '-', *a_in, '-map', '0:v', '-map', '1:a', '-c:v', 'libx264', '-profile:v', 'high', '-preset', 'veryfast' if o.draft else o.preset, '-crf', str(22 if o.draft else o.crf), '-g', str(fps * 2), '-x264-params', 'aq-mode=3:aq-strength=0.9:deblock=-1,-1', '-pix_fmt', 'yuv420p', *TAGS,
                            '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', part], stdin=subprocess.PIPE)
    rep = dict(film=o.out, size=[W, H], fps=fps, whole=B - A == total, frames=B - A, seconds=(B - A) / fps, shots=len(L['shots']), missing={}, sound=snd, cuts=[]); state = []; put = lambda pic: enc.stdin.write(b''.join(np.ascontiguousarray(p).tobytes() for p in pic)); last = L['shots'][-1]['id']; ground = None; pic = None; drafts = set()
    for s in L['shots']:
        sid = s['id']; f0, n = starts[sid]
        if f0 + n <= A or f0 >= B: continue
        at, info = find(o.pieces, sid, n, fps); miss = [k for k in range(n) if at[k] is None]; sl = slate(s, f0 / fps, W, H, 'not drawn yet' if len(miss) == n else f'frames {miss[0]}-{miss[-1]} not drawn yet') if miss else None
        if miss: rep['missing'][sid] = len(miss)
        if any(q['fps'] != fps for q in info.values()): drafts.add(sid)
        rep['cuts'].append(dict(id=sid, frame=f0 - A, frames=n, src='slate' if len(miss) == n else 'draft' if sid in drafts else 'drawn')); rd, cur = None, None; dip = s.get('dip') or {}; col = 235.0 if dip.get('color') == 'white' else 16.0
        if sid == last and end_n: q = [a for a in at if a]; r = Reader(q[-1][0], info[q[-1][0]], W, H) if q and at[-1] else None; lp = r.get(at[-1][1]) if r else sl; ground = [np.full(p.shape, v, f32) for p, v in zip(lp, (16., 128., 128.))] if lp[0].mean() < 24 else defocus(lp, H); r and r.close()   # (a film that has faded out stays black: the last glow, blurred over the whole picture, made the black grey)
        for k in range(n):
            g = f0 + k
            if at[k]:
                if at[k][0] != cur: rd and rd.close(); cur = at[k][0]; rd = Reader(cur, info[cur], W, H)
                pic = [p.copy() for p in rd.get(at[k][1])] if at[k][1] == rd.i else rd.get(at[k][1])
            else: pic = [p.copy() for p in sl]; b = int(W * (k + 1) / n) & ~1; pic[0][-8:, :b] = 170; pic = ov.round(pic, g)
            if not A <= g < B: continue
            fade = 1.0
            if k < dip.get('in', 0): fade = (k + 1) / (dip['in'] + 1)
            if n - k <= dip.get('out', 0): fade = min(fade, (n - k) / (dip['out'] + 1))
            if fade < 1: pic = ov.round([(p.astype(f32) - c) * fade + c for p, c in zip(pic, (col, 128., 128.))], g)
            left = shots_n - 1 - g
            if end_n and left < 15 and ground: u = ease(15 - left - 1, 15); pic = ov.round([p.astype(f32) * (1 - u) + q * u for p, q in zip(pic, ground)], g)
            pic = ov.draw(pic, g)
            if ov.end and ov.end['over'] and g >= shots_n - ov.end['n']: j = g - (shots_n - ov.end['n']); u = ease(j, 18); pic = [p.astype(f32) for p in pic]; pic = [(p - c) * (1 - .66 * u) + c for p, c in zip(pic, (16., 128., 128.))]; ov.layer(ov.end['file']).over(pic, ease(j - 8, 14), 0); pic = ov.round(pic, g)
            put(pic)
        rd and rd.close(); say(f"{f0 / fps:7.2f} s  {sid:<18} {n:4d} frames  {rep['cuts'][-1]['src']}{'' if not miss or len(miss) == n else f', {len(miss)} missing'}   {time.time() - t0:.0f} s")
    if end_n and B > shots_n:
        T = ov.layer(ov.end['file']) if ov.end and ov.dir else None; ground = ground or defocus(slate(L['shots'][-1], 0, W, H), H)
        for j in range(end_n):
            if not A <= shots_n + j < B: continue
            g0 = 1 - ease(j, 18); pic = [(p.astype(f32) - c) * g0 + c for p, c in zip(ground, (16., 128., 128.))]; T and T.over(pic, ease(j, 12), -(1 - min(1, (j + 1) / 18)) ** 3 * 22 * W / 1920); fd = ease(end_n - 1 - j, 12); put(ov.round([(p - c) * fd + c for p, c in zip(pic, (16., 128., 128.))], shots_n + j))
    enc.stdin.close()
    if enc.wait(): raise SystemExit('ffmpeg failed')
    os.replace(part, o.out); rep['drafts'] = sorted(drafts); rep['end_frames'] = end_n if B == total else 0; C = {}
    for i, k, c in ov.contrast: C[i] = min(C.get(i, 99), c)
    rep['label_contrast'] = {k: round(v, 1) for k, v in C.items()}; rep['built_s'] = round(time.time() - t0); say(f'{o.out}  {os.path.getsize(o.out) / 1e6:.1f} MB, {total / fps:.3f} s'); return rep


def phone(src, dst, mb, size, seconds):
    """two passes to a size that a messenger takes"""
    a = 160; v = min(6000, int(mb * 8e3 / seconds - a - 8)); w, h = size.split('x'); log = dst + '.pass'; cm = ['-r', f"{probe(src)['fps']:g}", '-fps_mode', 'cfr', '-vf', f'scale={w}:{h}:flags=lanczos+accurate_rnd', '-c:v', 'libx264', '-profile:v', 'high', '-preset', 'medium', '-b:v', f'{v}k', '-maxrate', f'{int(v * 2.2)}k', '-bufsize', f'{v * 4}k', '-g', '48', '-x264-params', 'aq-mode=3', '-pix_fmt', 'yuv420p', *TAGS, '-passlogfile', log]
    subprocess.check_call([*FF, '-i', src, *cm, '-pass', '1', '-an', '-f', 'null', '-']); subprocess.check_call([*FF, '-i', src, *cm, '-pass', '2', '-c:a', 'aac', '-b:a', f'{a}k', '-movflags', '+faststart', dst])
    for f in (log + '-0.log', log + '-0.log.mbtree'): os.path.exists(f) and os.remove(f)
    say(f'{dst}  {os.path.getsize(dst) / 1e6:.1f} MB, video {v} kbit/s')


# ---------------------------------------------------------------- the check
def atoms(f):
    out = []
    with open(f, 'rb') as h:
        while (b := h.read(8)) and len(b) == 8: n = int.from_bytes(b[:4], 'big'); out.append(b[4:].decode('latin1')); n = int.from_bytes(h.read(8), 'big') - 8 if n == 1 else n; h.seek(n - 8, 1)
    return out


def check(f, rep=None):
    """measures the finished file, not the plan"""
    q = probe(f, True); v, a = q['v'], q['a']; bad = []; R = dict(file=f, mb=round(q['size'] / 1e6, 2), video=f"{v.get('codec_name')} {v.get('profile')} {v.get('width')}x{v.get('height')} {v.get('pix_fmt')} {q['fps']:g} fps", colour='/'.join(str(v.get(k)) for k in ('color_space', 'color_primaries', 'color_transfer', 'color_range')), audio=f"{a.get('codec_name')} {a.get('sample_rate')} Hz {a.get('channels')} ch {int(a.get('bit_rate', 0)) // 1000} kbit/s", frames=q['n'], seconds=round(q['n'] / q['fps'], 3), audio_seconds=round(float(a.get('duration', 0)), 3), faststart=(lambda s: 'moov' in s and s.index('moov') < s.index('mdat'))(atoms(f)))
    if R['colour'] != 'bt709/bt709/bt709/tv': bad.append('colour tags ' + R['colour'])
    if not R['faststart']: bad.append('not faststart')
    if abs(R['seconds'] - R['audio_seconds']) > .06: bad.append(f"picture {R['seconds']} s, sound {R['audio_seconds']} s")
    if rep and q['n'] != rep['frames']: bad.append(f"{q['n']} frames, planned {rep['frames']}")
    e = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', f, '-vn', '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True).stderr; g = lambda p: (lambda m: float(m[-1]) if m else None)(re.findall(p, e.split('Summary:')[-1])); R['lufs'], R['range_lu'], R['true_peak'] = g(r'I:\s+(-?[\d.]+) LUFS'), g(r'LRA:\s+(-?[\d.]+) LU'), g(r'Peak:\s+(-?[\d.]+|-inf) dBFS')
    if R['lufs'] is not None and R['lufs'] > -60 and (not rep or rep['whole']) and (abs(R['lufs'] + 16) > .5 or R['true_peak'] > -1.2): bad.append(f"loudness {R['lufs']} LUFS, true peak {R['true_peak']} dBTP")
    w, h = 320, 180; raw = subprocess.check_output([*FF[:-1], '-i', f, '-vf', f'scale={w}:{h}:flags=area', '-f', 'rawvideo', '-pix_fmt', 'gray', '-']); P = np.frombuffer(raw, np.uint8).reshape(-1, h, w).astype(f32); m = P.mean((1, 2)); d = np.concatenate([[99], np.abs(np.diff(P, axis=0)).mean((1, 2))]); N = len(P); end = N - (rep['end_frames'] if rep else 0); cuts = [c for c in rep['cuts']] if rep else []; dark = [int(k) for k in np.where((m < 19) & (P.std((1, 2)) < 3))[0] if k < N - 14]; R['black_frames'] = dark
    real = np.zeros(N, bool)
    for c in cuts: real[max(0, c['frame']):c['frame'] + c['frames']] = c['src'] == 'drawn'
    if not cuts: real[:] = True
    same = [int(k) for k in np.where(d < .02)[0] if k < end and real[k]]; R['repeated_frames'] = same[:40]
    if dark: bad.append(f'{len(dark)} black frames, first at {dark[0] / q["fps"]:.2f} s')
    if same: bad.append(f'{len(same)} repeated frames, first at {same[0] / q["fps"]:.2f} s')
    late, jumps = [], []; lin = lambda y: float(np.mean((np.clip(y - 16, 0, 219) / 219) ** 2.2)) + 1e-4
    for c in cuts[1:]:
        k = c['frame']; r = d[max(1, k - 3):k + 4]; j = int(np.argmax(r)) + max(1, k - 3)
        if j != k and d[k] < 1.5: late.append((c['id'], j - k))
        jumps.append((round(float(np.log2(lin(P[min(k + 1, N - 1)]) / lin(P[k - 1]))), 1), c['id']))
    R['cuts_not_seen'] = late; R['brightness_steps_stops'] = sorted(jumps, key=lambda x: -abs(x[0]))[:6]
    if late: bad.append(f'cuts not where planned: {late}')
    if rep:
        low = {k: c for k, c in rep.get('label_contrast', {}).items() if c < 4.5}; R['label_contrast'] = rep.get('label_contrast', {})
        if low: bad.append(f'weak contrast behind {low}')
        if rep['missing']: bad.append('missing: ' + ', '.join(f'{k} ({n})' for k, n in rep['missing'].items()))
    R['problems'] = bad; return R


def events(o, rep):
    """where the drawn clock passes an event, against the hits of the music: reads the recorder's .jsonl files"""
    L = json.load(open(o.shots)); cues = M.resolve(json.load(open(o.cues)), L); E, _ = M.edit(L); out = []
    try: ev = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', f"import {{loadFacts,SHA3D}} from '{HERE}/hero.mjs'; const F=await loadFacts(SHA3D, JSON.parse(process.argv[1])); console.log(JSON.stringify(F.events));", json.dumps(L.get('film', {}))], stderr=subprocess.DEVNULL))
    except Exception: return out
    for s in L['shots']:
        rows = {}
        for base in (o.pieces, os.path.join(o.pieces, s['id'])):
            for f in (os.listdir(base) if os.path.isdir(base) else []):
                if f.startswith(s['id'] + '.') and f.endswith('.jsonl'): rows.update({r['t']: r['sim'] for r in map(json.loads, filter(str.strip, open(os.path.join(base, f))))})
        k = sorted(rows)
        for a, b in zip(k, k[1:]):
            for n, t in ev.items():
                if rows[a] < t <= rows[b]: at = E[s['id']][0] + a + (t - rows[a]) / (rows[b] - rows[a]) * (b - a); h = min(cues['hits'], key=lambda h: abs(h['at'] - at), default=None); out.append(dict(event=n, shot=s['id'], film=round(at, 3), nearest_hit=h and h['kind'], ms=h and round((h['at'] - at) * 1000)))
    return out


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); q = p.add_argument; q('shots', nargs='?'); q('pieces', nargs='?'); q('out', nargs='?'); q('--cards'); q('--cues'); q('--music'); q('--sfx'); q('--no-sfx', action='store_true'); q('--sfx-db', type=float, default=0.0, help='louder or softer than the 12 dB below the music'); q('--work'); q('--size'); q('--crf', type=float, default=16); q('--preset', default='slow')
    q('--draft', action='store_true'); q('--phone'); q('--phone-mb', type=float, default=28); q('--phone-size', default='1280x720'); q('--from', dest='from_', type=float); q('--to', type=float); q('--report'); q('--check'); q('--draw-cards'); o = p.parse_args()
    if o.draw_cards: return draw_cards(o.draw_cards)
    if o.check: j = os.path.splitext(o.check)[0] + '.json'; print(json.dumps(check(o.check, json.load(open(j))['build'] if os.path.exists(j) else None), indent=1)); return
    if not o.out: p.error('shots.json PIECES out.mp4')
    os.makedirs(os.path.dirname(os.path.abspath(o.out)), exist_ok=True); rep = build(o); R = dict(build=rep, film=check(o.out, rep))
    if o.cues: R['events'] = events(o, rep)
    if o.phone: phone(o.out, o.phone, o.phone_mb, o.phone_size, rep['seconds']); c = R['phone'] = check(o.phone, {**rep, 'label_contrast': {}, 'missing': {}}); c['mb'] >= 30 and c['problems'].append('30 MB or more')
    f = o.report or os.path.splitext(o.out)[0] + '.json'; json.dump(R, open(f, 'w'), indent=1)
    for k in ('film', 'phone'):
        if k in R: say(k); [print(f'   {a:<24} {b}') for a, b in R[k].items()]
    for e in R.get('events', []): print('   event', e)


if __name__ == '__main__': main()
