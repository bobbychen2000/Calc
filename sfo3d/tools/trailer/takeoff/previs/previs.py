#!/usr/bin/env python3
"""Fast preview of a shot list (seconds, no browser): the film's own cameras and drawn aircraft poses on a rough scene: aircraft meshes with their
liveries, tops of buildings (probe), jet bridges, service vehicles, hills (data/terrain) and, where it is on disk, the NAIP picture as ground.
For framing, blocking and cutting only: light, materials, motion blur, small objects (signs, lights) are not in it.
  previs.py --shots S.json --out PROBE_DIR --sheet sheet.jpg [--n 4] [--only id,id] [--w 480]        contact sheet, n frames per shot
  previs.py --shots S.json --out PROBE_DIR --mp4 previs.mp4 [--fps 12] [--audio music.wav] [--w 640]   the whole film with burnt-in time
  previs.py --shots S.json --out PROBE_DIR --chunks DIR [--fps 8] [--w 640]            one clean file per shot, named like the renderer's chunks (to try assemble.py --chunks DIR)"""
import argparse, ctypes, gzip, json, os, struct, subprocess, sys, tempfile
import numpy as np, cv2
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, '../../../..')); sys.path.insert(0, os.path.join(ROOT, 'tools/terrain')); import pack
A = argparse.ArgumentParser(); [A.add_argument(a, **k) for a, k in (('--shots', {}), ('--out', {}), ('--sheet', {}), ('--mp4', {}), ('--chunks', {}), ('--audio', {}), ('--n', dict(type=int, default=4)), ('--only', {}), ('--w', dict(type=int, default=480)), ('--fps', dict(type=int, default=12)), ('--naip', dict(default=os.environ.get('NAIP_NPY', os.path.join(ROOT, 'refs/cache/naip/naip_2024_world_0.5m_bgr.npy')))), ('--cols', dict(type=int, default=0)))]; a = A.parse_args()
so = os.path.join(tempfile.gettempdir(), f'sfo_previs_{os.getuid()}.so'); src = os.path.join(HERE, 'raster.c')
if not os.path.exists(so) or os.path.getmtime(so) < os.path.getmtime(src): subprocess.check_call(['gcc', '-O3', '-march=native', '-fopenmp', '-shared', '-fPIC', src, '-o', so, '-lm'])
LIB = ctypes.CDLL(so); F = ctypes.c_float
class Cam(ctypes.Structure): _fields_ = [('p', F * 3), ('d', F * 3), ('r', F * 3), ('u', F * 3), ('k', F), ('W', ctypes.c_int), ('H', ctypes.c_int), ('sun', F * 3)]
ptr = lambda x, t: x.ctypes.data_as(ctypes.POINTER(t)); W = a.w; H = W * 9 // 16
az, el = np.radians(200), np.radians(32); SUN = (np.sin(az) * np.cos(el), np.sin(el), -np.cos(az) * np.cos(el))
MAP = np.load(a.naip, mmap_mode='r') if os.path.exists(a.naip) else np.full((8, 8, 3), 150, np.uint8); MAP = np.ascontiguousarray(MAP); MW = (-2613.0, -2353.0, 0.5) if MAP.shape[0] > 8 else (-1e4, -1e4, 2500.)
MOD = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', f"import {{TYPE_MODEL, MODEL_BASE}} from '{ROOT}/js/aircraft/fit.js'; import {{TYPES}} from '{ROOT}/js/aircraft/types.js'; console.log(JSON.stringify({{TYPE_MODEL, MODEL_BASE, L: Object.fromEntries(Object.entries(TYPES).filter(q => q[1]).map(([k, v]) => [k, v.L]))}}))"], stderr=subprocess.DEVNULL))

def sfom(key):
    b = open(f'{ROOT}/data/models/{key}.sfom', 'rb').read(); b = gzip.decompress(b) if b[0] == 0x1f else b; n = struct.unpack('<I', b[8:12])[0]; h = json.loads(b[12:12 + n]); B = 12 + n; o = h['offsets']; nv = h['nv']; q = h['quant']
    p = np.frombuffer(b, np.uint16, nv * 3, B + o['pos']).reshape(-1, 3) * q['pscale'] + q['pmin']; uv = np.frombuffer(b, np.uint16, nv * 2, B + o['uv']).reshape(-1, 2) * q['uscale'] + q['umin']; z = np.frombuffer(b, np.uint8, nv, B + o['zone']); ix = np.frombuffer(b, np.uint16 if h['idxType'] == 'u16' else np.uint32, h['ni'], B + o['idx']).reshape(-1, 3)
    part = np.zeros(len(ix), int); col = np.zeros((len(ix), 3), np.uint8)
    for d in h['draws']: m = h['mats'][d['mat']]; s = slice(d['first'] // 3, (d['first'] + d['count']) // 3); part[s] = m.get('tex', -1) if m['kind'] == 'paint' else -1; col[s] = (np.clip(np.array(m.get('color', [.5, .5, .5]))[::-1], .05, 1) * 255) if m['kind'] != 'dark' else 40
    return dict(h=h, p=p, uv=uv, z=z[ix[:, 0]], ix=ix, part=part, col=col)
MODELS, TEX = {}, {}
def model(typ, C):
    key = MOD['TYPE_MODEL'].get(typ)
    if (typ,) not in MODELS:
        if not key: L, R, Hc, sp = C['L'], C.get('R', 1.5), C.get('Hc', 3), C.get('span', 20); q = [[0, Hc, 0], [-L, Hc + R, 0], [-L * .5, Hc - R, 0], [-L * .5, Hc + R, 0], [-L * .45, Hc, sp / 2], [-L * .45, Hc, -sp / 2], [-L * .3, Hc, 0], [-L * .6, Hc, 0], [-L, Hc + 4 * R, 0], [-L * .85, Hc, 0]]; T = np.array([[q[i] for i in t] for t in ((0, 1, 2), (0, 1, 3), (4, 6, 7), (5, 6, 7), (8, 9, 1))], float); MODELS[(typ,)] = (T, None, np.zeros(5, int), np.full((5, 3), 225, np.uint8), None)
        else:
            M = sfom(key); d = M['h']['dims']; s = C['L'] / d['L']; sy = MOD['L'].get(MOD['MODEL_BASE'][key], C['L']) / d['L']; low = d['low'] if d.get('hasGear') else -C.get('Hc', 4) / sy; P = np.stack([M['p'][:, 0] * s, (M['p'][:, 1] - low) * sy, M['p'][:, 2] * sy], 1); MODELS[(typ,)] = (P[M['ix']], M['uv'][M['ix']], M['z'], M['col'], M['part'])
    return MODELS[(typ,)]
def livery(typ, fl):
    key, al = MOD['TYPE_MODEL'].get(typ), (fl or '')[:3]; k = (key, typ, al)
    if k not in TEX:
        TEX[k] = None
        for al2 in (al, {'SKW': 'UAL', 'ASH': 'UAL'}.get(al, al)):
            for n in (f'{key}@{typ}', key):
                f = f'{ROOT}/data/liveries/{al2}/{n}-{"mid" if W > 700 else "lo"}.webp'
                if TEX[k] is None and os.path.exists(f): TEX[k] = np.ascontiguousarray(cv2.imread(f, cv2.IMREAD_COLOR))
    return TEX[k]
def box(cx, cz, ux, uz, hl, hw, lo, hi):
    c = [(cx + ux * hl * i - uz * hw * j, cz + uz * hl * i + ux * hw * j) for i, j in ((1, 1), (-1, 1), (-1, -1), (1, -1))]; T = []
    for i in range(4): p, q = c[i], c[(i + 1) % 4]; T += [[p[0], lo, p[1], q[0], lo, q[1], q[0], hi, q[1]], [p[0], lo, p[1], q[0], hi, q[1], p[0], hi, p[1]]]
    return T + [[c[0][0], hi, c[0][1], c[1][0], hi, c[1][1], c[2][0], hi, c[2][1]], [c[0][0], hi, c[0][1], c[2][0], hi, c[2][1], c[3][0], hi, c[3][1]]]
def scene(out):
    S = json.load(open(f'{out}/site.json')); K = S['top']; top = np.fromfile(f'{out}/site_top.bin', np.uint8).reshape(K['nz'], K['nx']); R = S['terrain']; T = []; C = []; hh = np.array(R['h']).reshape(R['n'], R['n']); q = top[::2, ::2]; st = K['st'] * 2; ys, xs = np.nonzero(q)     # (4 m cells, runs of equal height along x)
    for j in np.unique(ys):
        r = q[j]; i = 0
        while i < len(r):
            if not r[i]: i += 1; continue
            e = i
            while e + 1 < len(r) and r[e + 1] and abs(int(r[e + 1]) - int(r[i])) <= 2: e += 1
            x0, x1, z = K['x0'] + i * st, K['x0'] + (e + 1) * st, K['z0'] + (j + .5) * st; y = r[i] * K['scale'] + K['base']; ti = np.clip(int((x0 - R['x0']) / R['st']), 0, R['n'] - 1), np.clip(int((z - R['z0']) / R['st']), 0, R['n'] - 1); g = hh[ti[1], ti[0]]
            if y > g + 2.5: b = box((x0 + x1) / 2, z, 1, 0, (x1 - x0) / 2, st / 2, g, y); T += b; C += [(188, 190, 196)] * len(b)
            i = e + 1
    _H, Z = pack.read(f'{ROOT}/data/terrain/height_lo.bin'); out_ = [(np.array(T, np.float32), np.array(C, np.uint8))]; sec = {s['name']: s for s in _H['sections']}; tex = cv2.imread(f'{ROOT}/data/terrain/land_5.webp'); lw = (-13580.0, -11780.0, 27361.28)
    for n, k in (('l1', 1), ('l2', 1)):
        s = sec[n]; h = Z[n]; h = pack.dequant(h) if h.dtype == np.uint16 else h; h = h[::k, ::k]; g = s['s'] * k; x = s['x0'] + np.arange(h.shape[1]) * g; z = s['z0'] + np.arange(h.shape[0]) * g; X, Y = np.meshgrid(x, z); P = np.stack([X, h, Y], -1); a_, b_, c_, d_ = P[:-1, :-1], P[:-1, 1:], P[1:, :-1], P[1:, 1:]; t = np.concatenate([np.stack([a_, b_, c_], 2).reshape(-1, 9), np.stack([b_, d_, c_], 2).reshape(-1, 9)]); m = (t[:, [1, 4, 7]].max(1) > 5) & ~((abs(t[:, 0]) < 2200) & (abs(t[:, 2]) < 2300))
        if n == 'l2': L = sec['l1']; m &= ~((t[:, 0] > L['x0']) & (t[:, 0] < L['x0'] + 60 * (L['shape'][1] - 1)) & (t[:, 2] > L['z0']) & (t[:, 2] < L['z0'] + 60 * (L['shape'][0] - 1)))
        t = t[m]; u = np.clip(((t[:, 0] - lw[0]) / lw[2] * 4096).astype(int), 0, 4095); v = np.clip(((t[:, 2] - lw[1]) / lw[2] * 4096).astype(int), 0, 4095); out_.append((t.astype(np.float32), np.clip(tex[v, u] * 1.0, 60, 235).astype(np.uint8)))
    return out_
HULL = {'tug': (1.4, .92, 2.1), 'cart': (1.5, .85, 1.6), 'fuel': (4.2, 1.3, 3.2), 'gpu': (1.2, .7, 1.5), 'cone': (.2, .2, .75), 'cate': (4.4, 1.25, 6.5), 'belt': (2.5, 1.05, 2.4)}
def draw(c, meta, SC, HEX):
    d = np.array(c['dir']); r = np.array([-d[2], 0, d[0]]); r /= np.linalg.norm(r); u = np.cross(r, d); cam = Cam((F * 3)(*c['pos']), (F * 3)(*d), (F * 3)(*r), (F * 3)(*u), H / 2 / np.tan(np.radians(c['fov']) / 2), W, H, (F * 3)(*SUN)); im = np.zeros((H, W, 3), np.uint8); z = np.zeros((H, W), np.float32)
    LIB.clear(ctypes.byref(cam), ptr(im, ctypes.c_uint8), ptr(z, F), ptr(MAP, ctypes.c_uint8), MAP.shape[1], MAP.shape[0], F(MW[0]), F(MW[1]), F(MW[2]), F(3.0))
    def T(t, col=None, uv=None, tex=None): t = np.ascontiguousarray(t, np.float32); LIB.tris(ctypes.byref(cam), ptr(im, ctypes.c_uint8), ptr(z, F), ptr(t, F), len(t), ptr(np.ascontiguousarray(col, np.uint8), ctypes.c_uint8) if col is not None else None, ptr(np.ascontiguousarray(uv, np.float32), F) if uv is not None else None, ptr(tex, ctypes.c_uint8) if tex is not None else None, tex.shape[1] if tex is not None else 0, tex.shape[0] if tex is not None else 0)
    for t, col in SC:
        if c['pos'][1] > 50 and t is SC[0][0]: k = np.hypot(t[:, 0] - c['pos'][0], t[:, 2] - c['pos'][2]) > 40; t, col = t[k], col[k]                    # (the building the camera stands on: the tower)
        T(t, col)
    b = [q for v in c['br'] for q in box(*v)]
    if b: T(np.array(b), np.full((len(b), 3), 205, np.uint8))
    for v in (q for q in c['veh'] if len(q) > 5):
        h = HULL.get(v[0][:4], HULL.get(v[0], (1.5, 1, 2))); s = np.hypot(v[4], v[5]) or 1; b = box(v[1], v[3], v[4] / s, v[5] / s, h[0], h[1], 3, 3 + h[2]); T(np.array(b), np.full((len(b), 3), (60, 170, 230) if v[0] != 'cone' else (40, 90, 240), np.uint8))
    for hx, ty, pos, f, uu, rr, gear, gs, gnd, pit, fl in c['ac']:
        C = {**meta['types'].get(ty, {}), **meta['craft'].get(hx, {})}; dist = np.linalg.norm(np.array(pos) - c['pos'])
        if dist > 9000: continue
        t, uv, zn, col, part = model(ty, C); fr = [q[1] for q in meta['craft'].get(hx, {}).get('flights', [])]; fl = fl or (fr[-1] if fr else None); w = np.array(pos) + (t[..., 0:1] + C['xMain']) * np.array(f) + t[..., 1:2] * np.array(uu) + t[..., 2:3] * np.array(rr); w = w.reshape(-1, 9); tex = livery(ty, fl) if uv is not None else None; keep = np.ones(len(w), bool) if gear > .02 else ~np.isin(zn, (3, 4)); pm = keep & (part >= 0 if part is not None else False) & (tex is not None)
        if pm.any(): T(w[pm], None, uv[pm].reshape(-1, 6), tex)
        o = keep & ~pm; T(w[o], np.where((part[o] >= 0)[:, None], 225, col[o]) if part is not None else col[o])
    if a.chunks: return im
    im2 = im.copy(); f0 = meta['s'][c['shot']]; t = f0['f0'] / meta['fps'] + c['i'] / meta['fps']; hero = next((q for q in c['ac'] if q[0] == HEX), None); s = f"{c['shot']} {c['i']}/{c['n']}  film {t:5.1f}  T {c['T']:.1f} x{c['rate']:g}  fov {c['fov']:.1f} d {c['dist']:.0f}" + (f"  {hero[7]:.0f}kt" if hero else ''); cv2.putText(im2, s, (6, H - 7), 0, W / 1500 + .08, (0, 0, 0), 3, cv2.LINE_AA); cv2.putText(im2, s, (6, H - 7), 0, W / 1500 + .08, (255, 255, 255), 1, cv2.LINE_AA)
    cv2.line(im2, (0, H * 2 // 3), (6, H * 2 // 3), (0, 0, 255), 1); return im2
cmd = ['node', os.path.join(HERE, 'cams.mjs'), '--shots', a.shots, '--out', a.out] + (['--only', a.only] if a.only else []) + (['--n', str(a.n)] if a.sheet else ['--fps', str(a.fps)]); P = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True); meta = None; SC = None; R = []; enc = None; n = 0; cur = None
for l in P.stdout:
    j = json.loads(l)
    if 'meta' in j: meta = j['meta']; meta['s'] = {s['id']: s for s in meta['shots']}; SC = scene(a.out); continue
    if 'error' in j: print(j); continue
    im = draw(j, meta, SC, meta['hex']); n += 1
    if a.sheet: R.append(im)
    else:
        if a.chunks and j['shot'] != cur:
            if enc: enc.stdin.close(); enc.wait(); enc = None
            cur = j['shot']; os.makedirs(a.chunks, exist_ok=True); a.mp4 = f"{a.chunks}/{cur}_0000_{j['n'] - 1:04d}.mp4"
        if enc is None: enc = subprocess.Popen(['ffmpeg', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{W}x{H}', '-r', str(a.fps), '-i', '-', *(['-i', a.audio, '-c:a', 'aac', '-shortest'] if a.audio else []), '-c:v', 'libx264', '-crf', '20', '-pix_fmt', 'yuv420p', a.mp4], stdin=subprocess.PIPE)
        enc.stdin.write(im.tobytes())
if P.wait(): print(P.stderr.read()[-3000:])
if enc: enc.stdin.close(); enc.wait()
if a.sheet and R: c = a.cols or a.n; R += [np.zeros_like(R[0])] * (-len(R) % c); cv2.imwrite(a.sheet, np.vstack([np.hstack(R[i:i + c]) for i in range(0, len(R), c)]), [cv2.IMWRITE_JPEG_QUALITY, 88])
print(n, 'frames')
