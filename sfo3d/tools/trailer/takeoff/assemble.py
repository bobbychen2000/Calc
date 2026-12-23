#!/usr/bin/env python3
"""Puts the film together: rendered chunks (film.mjs run / farm.mjs) + titles, labels, data strip and closing notes + score -> MP4 and chapters.
  assemble.py --shots S.json --out PROBE_DIR --audio music.wav --mp4 film.mp4 [--size 2560x1440] [--fps 24] [--chunks DIR] [--mbps 24]
              [--chapters DIR [--chapter-mb 29] [--chapter-size 1920x1080]] [--from s --to s] [--allow-missing] [--sheet sheet.jpg [--every 1.0]] [--no-text]
Reads decoded frames shot by shot in the order of the list, overlapping chunks once. A frame that is not there stops it (exit 3) unless
--allow-missing: then the last picture is held under a red "MISSING" mark. H.264 High, yuv420p, BT.709, +faststart; AAC 256 kbit/s.
Everything written on the picture comes from the shot list ("labels", seconds of the film; sizes below are for 1080 lines, scaled):
  {kind: "title", at, to, text, lines: []}      {kind: "caption", at, to, text, sub}   lower left     {kind: "badge", at, to, text}   upper left
  (behind title, captions and data the lower third of the picture darkens softly over its whole width: no boxes, and nothing dark on a white fuselage)
  {kind: "data", at, to, show: ["kt", "ft"]}    lower right: drawn ground speed / height, always with "~"      {kind: "note", at, to, head, body: []}   after the last shot
"finish" in the list: {notes: s, chapters: [[name, from], ...]}. Between touching items of a kind only what changes fades."""
import argparse, glob, json, os, re, subprocess, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
HERE = os.path.dirname(os.path.abspath(__file__)); A = argparse.ArgumentParser(); [A.add_argument(q, **k) for q, k in (('--shots', {}), ('--out', {}), ('--audio', {}), ('--mp4', {}), ('--size', dict(default='2560x1440')), ('--fps', dict(type=int, default=24)), ('--chunks', {}), ('--mbps', dict(type=float, default=24)), ('--chapters', {}), ('--chapter-mb', dict(type=float, default=29)), ('--chapter-size', dict(default='1920x1080')), ('--from', dict(type=float, default=0, dest='a')), ('--to', dict(type=float, default=1e9, dest='b')), ('--allow-missing', dict(action='store_true')), ('--sheet', {}), ('--every', dict(type=float, default=1.0)), ('--sheet-w', dict(type=int, default=480)), ('--cols', dict(type=int, default=6)), ('--no-text', dict(action='store_true')))]; a = A.parse_args()
if a.chapters and not a.mp4: sys.exit('--chapters are cut from the film of the same call: give --mp4 too')
W, H = map(int, a.size.split('x')); K = H / 1080; FPS = a.fps; L = json.load(open(a.shots)); D = a.chunks or f'{a.out}/chunks/{a.size}_{FPS}'
P = subprocess.run(['node', '--no-warnings', f'{HERE}/strip.mjs', '--shots', a.shots, '--out', a.out, '--fps', str(FPS)], capture_output=True, text=True, check=True).stdout.splitlines(); META = json.loads(P[0])['meta']; ROW = [json.loads(q) for q in P[1:]]; NF = len(ROW); FIN = L.get('finish', {}); NOTES = int(round(FIN.get('notes', 0) * FPS)); TOTAL = NF + NOTES
# ---------------------------------------------------------------- text
FD = os.environ.get('INTER_DIR', '/usr/share/fonts/opentype/inter'); font = lambda n, s: ImageFont.truetype(f'{FD}/{n}.otf', max(6, int(round(s * K))))
F = dict(title=('InterDisplay-Bold', 124), line=('Inter-Medium', 47), cap=('InterDisplay-SemiBold', 58), sub=('Inter-Medium', 42), badge=('Inter-SemiBold', 42), num=('InterDisplay-SemiBold', 72), unit=('Inter-Medium', 38), head=('InterDisplay-Bold', 66), body=('Inter-Regular', 48)); C_ = {}   # sizes for 1080 lines; read on a phone held upright they are a fifth of that in points
def fnt(k): C_[k] = C_.get(k) or font(*F[k]); return C_[k]
def plate(draw_fn, box, pad=120, dark=0.0):                                                           # text, soft shadow, if asked for on a feathered dark ground: premultiplied RGBA float32 of the box
    x0, y0, x1, y1 = [int(round(v)) for v in box]; p = int(pad * K); w, h = x1 - x0 + 2 * p, y1 - y0 + 2 * p; t = Image.new('L', (w, h), 0); draw_fn(ImageDraw.Draw(t), p, p); ink = np.asarray(t, np.float32) / 255
    g = Image.new('L', (w, h), 0); ImageDraw.Draw(g).rounded_rectangle([p * .80, p * .80, w - p * .80, h - p * .80], int(30 * K), 255); bg = np.asarray(g.filter(ImageFilter.GaussianBlur(p * .33)), np.float32) / 255 * dark; sh = np.asarray(t.filter(ImageFilter.GaussianBlur(max(1, 6 * K))), np.float32) / 255 * 0.6
    al = 1 - (1 - bg) * (1 - np.clip(sh, 0, 1)); out = np.empty((h, w, 4), np.float32); out[..., 3] = al + ink * (1 - al); out[..., :3] = ink[..., None] * 0.97 * 255; return x0 - p, y0 - p, out
def size(k, s): b = fnt(k).getbbox(s); asc, desc = fnt(k).getmetrics(); return b[2], asc + desc
def block(items, x, y, right=False, bottom=True, dark=0.0):                                             # lines of (font key, text, space after) as one plate; (x, y) = the outer corner
    q = [(k, s, *size(k, s), int(sp * K)) for k, s, sp in items]; w = max(v[2] for v in q); h = sum(v[3] + v[4] for v in q) - q[-1][4]; X = x - w if right else x; Y = y - h if bottom else y
    def d(dr, ox, oy):
        yy = oy
        for k, s, tw, th, sp in q: dr.text((ox + (w - tw if right else 0), yy), s, font=fnt(k), fill=255); yy += th + sp
    return plate(d, (X, Y, X + w, Y + h), dark=dark)
def over(im, pl, al):
    if al <= 0.003: return
    x, y, p = pl; h, w = p.shape[:2]; X0, Y0 = max(0, x), max(0, y); X1, Y1 = min(W, x + w), min(H, y + h)
    if X1 <= X0 or Y1 <= Y0: return
    q = p[Y0 - y:Y1 - y, X0 - x:X1 - x]; s = im[Y0:Y1, X0:X1]; s *= 1 - q[..., 3:] * al; s += q[..., :3] * al
M_ = int(64 * K); SCR = None; LAB = [dict(q, i=i) for i, q in enumerate(L.get('labels', [])) if q.get('kind')]; CACHE = {}
def ease(t, q, fin=0.35, fout=0.3): u = min(1, max(0, (t - q['at']) / fin)) if q.get('fade_in', 1) else 1; v = min(1, max(0, (q['to'] - t) / fout)) if q.get('fade_out', 1) else 1; e = min(u, v); return e * e * (3 - 2 * e)
for i, q in enumerate(LAB):                                                                              # touching items of a kind: no dip in between
    for r in LAB:
        if r is not q and r['kind'] == q['kind'] and abs(r['at'] - q['to']) < 1e-6 and r.get('text') == q.get('text'): q['fade_out'] = 0; r['fade_in'] = 0
BAND = np.zeros(TOTAL + 1, np.float32)                                                                    # how dark the lower third is, frame by frame: joined over gaps below a second
for q in LAB:
    if q['kind'] in ('title', 'caption', 'data'): i0, i1 = int(q['at'] * FPS), min(TOTAL, int(np.ceil(q['to'] * FPS))); BAND[i0:i1] = np.maximum(BAND[i0:i1], 1.35 if q['kind'] == 'title' else 1)
_n = max(1, int(0.5 * FPS)); _w = lambda v, fn: np.array([fn(v[max(0, i - _n):i + _n + 1]) for i in range(len(v))], np.float32); BAND = _w(_w(BAND, np.max), np.min); BAND = np.convolve(np.pad(BAND, _n // 2 + 1, 'edge'), np.ones(_n) / _n, 'same')[_n // 2 + 1:][:TOTAL + 1]
_y = np.clip((np.arange(H) / H - 0.60) / 0.40, 0, 1); RAMP = (0.52 * _y * _y * (3 - 2 * _y)).astype(np.float32)[:, None, None]
def plates(q, t, row):
    k = q['kind']; key = q['i']
    if k == 'data':
        v = []; upd = int(t * 4); st = CACHE.setdefault(('st', key), [None, None])                                     # (figures change four times a second)
        if st[0] != upd: st[0] = upd; st[1] = [(f"~{row['kt']:.0f}" if s == 'kt' else f"~{round(row['ft'] / (10 if row['ft'] < 1000 else 50)) * (10 if row['ft'] < 1000 else 50):,.0f}", 'kt' if s == 'kt' else 'ft') for s in q['show']]
        ks = ('data', key, tuple(st[1]))
        if ks not in CACHE:
            nw, nh = size('num', '~888' if q['show'] == ['kt'] else '~8,888'); uw = max(size('unit', u)[0] for u in ('kt', 'ft')); hh = int(nh * 0.94); n = len(st[1]); hd = q.get('text', 'Ground speed'); tw, th = size('unit', hd); w = max(nw + int(12 * K) + uw, tw); h = th + int(4 * K) + hh * n
            def d(dr, ox, oy):
                dr.text((ox + w - tw, oy), hd, font=fnt('unit'), fill=225)
                for j, (s, u) in enumerate(st[1]): y = oy + th + int(4 * K) + j * hh; dr.text((ox + w - uw - int(12 * K) - size('num', s)[0], y), s, font=fnt('num'), fill=255); dr.text((ox + w - uw, y + fnt('num').getmetrics()[0] - fnt('unit').getmetrics()[0]), u, font=fnt('unit'), fill=255)
            for z in [z for z in CACHE if isinstance(z, tuple) and z[:2] == ('data', key)]: del CACHE[z]
            CACHE[ks] = plate(d, (W - M_ - w, H - M_ - h, W - M_, H - M_))
        return CACHE[ks]
    if key not in CACHE:
        if k == 'caption': CACHE[key] = block([('cap', q['text'], 2)] + ([('sub', q['sub'], 0)] if q.get('sub') else []), M_, H - M_)
        elif k == 'badge': CACHE[key] = block([('badge', q['text'], 0)], M_, M_, bottom=False, dark=0.4)
        elif k == 'title': CACHE[key] = block([('title', q['text'], 6)] + [('line', s, 4) for s in q.get('lines', [])], M_, H - M_)
        elif k == 'note':
            f = fnt('body'); ww = min(W - 2 * int(150 * K), int(1620 * K)); it = [('head', q['head'], 26)]
            for s in q['body']:
                cur = ''
                for w in s.split(' '):
                    if f.getbbox(cur + ' ' + w)[2] > ww and cur: it.append(('body', cur, 0)); cur = w
                    else: cur = (cur + ' ' + w).strip()
                it.append(('body', cur, 18))
            hh = sum(size(k2, s)[1] + int(sp * K) for k2, s, sp in it); CACHE[key] = block(it, int(150 * K), (H - hh) // 2, bottom=False, dark=0.0)
    return CACHE[key]
# ---------------------------------------------------------------- pictures
by = {}; key = {}
for f in sorted(glob.glob(f'{D}/*.mp4')):
    m = re.match(r'(.+)_(\d{4,})_(\d{4,})\.mp4$', os.path.basename(f))
    if m: by.setdefault(m[1], []).append((int(m[2]), int(m[3]), f))
def frames(s):                                                                                          # every frame of a shot in order; None where nothing was rendered
    n, i = s['frames'], 0; Q = sorted(by.get(s['id'], []))
    while i < n:
        c = max((q for q in Q if q[0] <= i <= q[1]), key=lambda q: q[1], default=None)
        if not c: yield None; i += 1; continue
        p = subprocess.Popen(['ffmpeg', '-loglevel', 'error', '-i', c[2], '-vf', f'select=gte(n\\,{i - c[0]}),scale={W}:{H}:flags=lanczos:in_color_matrix=auto:out_color_matrix=bt709', '-vsync', '0', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], stdout=subprocess.PIPE)
        while i <= min(c[1], n - 1):
            b = p.stdout.read(W * H * 3)
            if len(b) < W * H * 3: sys.exit(f'{c[2]}: ends at frame {i}')
            yield np.frombuffer(b, np.uint8).reshape(H, W, 3).astype(np.float32); i += 1
        p.stdout.close(); p.kill(); p.wait()
miss = 0; last = np.zeros((H, W, 3), np.float32); enc = None; SHEET = []; fr0, fr1 = int(round(a.a * FPS)), min(TOTAL, int(round(a.b * FPS)))
def out(i, im):
    global enc
    if a.sheet and abs((i / FPS) / a.every - round((i / FPS) / a.every)) < 0.5 / FPS / a.every: v = Image.fromarray(np.clip(im, 0, 255).astype(np.uint8)).resize((a.sheet_w, a.sheet_w * H // W), Image.LANCZOS); ImageDraw.Draw(v).text((5, 3), f'{i / FPS:.1f}', fill=(255, 230, 0), font=ImageFont.truetype(f'{FD}/Inter-Bold.otf', 15)); SHEET.append(v)
    if not a.mp4: return
    if enc is None: enc = subprocess.Popen(['ffmpeg', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-', *(['-ss', str(fr0 / FPS), '-i', a.audio, '-c:a', 'aac', '-b:a', '256k', '-shortest'] if a.audio else []), '-vf', 'scale=in_range=pc:out_range=tv:out_color_matrix=bt709:sws_flags=accurate_rnd,format=yuv420p', '-c:v', 'libx264', '-preset', 'slow' if W > 1000 else 'medium', '-profile:v', 'high', '-crf', '15', '-maxrate', f'{a.mbps * 1.6:g}M', '-bufsize', f'{a.mbps * 3:g}M', '-g', str(FPS * 2), '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-movflags', '+faststart', a.mp4], stdin=subprocess.PIPE)
    enc.stdin.write(np.clip(im + 0.5, 0, 255).astype(np.uint8).tobytes())
def dress(im, i, row):
    if a.no_text: return im
    t = (i + 0.5) / FPS; b = float(BAND[i])
    if b > 0.003: y0 = int(H * 0.60); im[y0:] *= 1 - RAMP[y0:] * b
    for q in LAB:
        if q['at'] <= t < q['to']: over(im, plates(q, t, row), ease(t, q))
    return im
i = 0
for s in META['shots']:
    if i + s['frames'] <= fr0 or i >= fr1: i += s['frames']; continue
    for im in frames(s):
        if im is None:
            miss += 1; im = last.copy()
            if not a.allow_missing: sys.exit(f"{s['id']} frame {i - s['f0']}: not rendered in {D}") if fr0 <= i < fr1 else None
            im[:int(6 * K) + 2, :] = (200, 30, 30)
        else: last = im.copy()
        if fr0 <= i < fr1: out(i, dress(im, i, ROW[i]))
        i += 1
if fr1 > NF:                                                                                           # closing notes over the last picture: out of focus, darker, drifting slowly
    pil = Image.fromarray(np.clip(last, 0, 255).astype(np.uint8)); soft = np.asarray(pil.filter(ImageFilter.GaussianBlur(14 * K)), np.float32); end = TOTAL / FPS
    for i in range(NF, fr1):
        t = (i - NF) / FPS; u = min(1, t / 1.2); u = u * u * (3 - 2 * u); im = last * (1 - u) + soft * u; im = im * (1 - 0.68 * u) * min(1, max(0, (end - i / FPS) / 1.5)); out(i, dress(im.astype(np.float32), i, ROW[-1]))
if enc: enc.stdin.close(); enc.wait() and sys.exit('encoder failed')
if SHEET: w, h = SHEET[0].size; R = -(-len(SHEET) // a.cols); S = Image.new('RGB', (w * a.cols, h * R)); [S.paste(v, (w * (j % a.cols), h * (j // a.cols))) for j, v in enumerate(SHEET)]; S.save(a.sheet, quality=88)
if a.mp4: print(f'{a.mp4}: {(fr1 - fr0) / FPS:.2f} s, {os.path.getsize(a.mp4) / 1e6:.1f} MB, {miss} frames missing')
if a.chapters:                                                                                          # parts small enough for a phone and for mail: two passes to a size
    os.makedirs(a.chapters, exist_ok=True); CH = [(n, f) for n, f in FIN.get('chapters', [['film', 0]])] + [('', TOTAL / FPS)]; cw, ch = a.chapter_size.split('x')
    for j in range(len(CH) - 1):
        n, f0 = CH[j]; d = CH[j + 1][1] - f0; o = f'{a.chapters}/{j + 1:02d}_{re.sub(r"[^a-z0-9]+", "_", n.lower())}.mp4'; kb = min(18000, int(a.chapter_mb * 8000 / d * 0.965) - 192); log = f'{a.chapters}/pass{j}'
        for ps in (1, 2): subprocess.check_call(['ffmpeg', '-loglevel', 'error', '-y', '-ss', f'{f0}', '-t', f'{d}', '-i', a.mp4, '-vf', f'scale={cw}:{ch}:flags=lanczos,format=yuv420p', '-c:v', 'libx264', '-preset', 'slow', '-profile:v', 'high', '-b:v', f'{kb}k', '-maxrate', f'{int(kb * 1.8)}k', '-bufsize', f'{kb * 3}k', '-pass', str(ps), '-passlogfile', log, *(['-an', '-f', 'null', '/dev/null'] if ps == 1 else ['-af', f'afade=t=in:d=0.04,afade=t=out:st={d - 0.25}:d=0.25', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', o])])
        [os.remove(x) for x in glob.glob(log + '*')]; mb = os.path.getsize(o) / 1e6; print(f'{o}: {d:.1f} s, {mb:.1f} MB'); mb > a.chapter_mb * 1.03 and sys.exit(o + ' is too large')
sys.exit(3 if miss and not a.allow_missing else 0)
