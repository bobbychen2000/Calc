#!/usr/bin/env python3
"""Exchange the caption layer of rendered film frames and put a film together from several renders (hwd3d Phase 3, docs/phase3_video.md sections 25.3 and 26).

  python3 -I -B tools/video/relayer.py --plan=<parts.json> [--new=<layers>] --out=<dir>                 one PNG per frame
  python3 -I -B tools/video/relayer.py --plan=<parts.json> [--new=<layers>] --mp4=<file> [--fps=30]     straight into ffmpeg (the settings of tools/video/render.mjs encode)

parts.json: [{ "frames": <dir of PNGs> or "video": <master of exactly this range, tools/video/render.mjs parts>, "old": <layers of that render's overlay, or null: take the frames as they are>, "range": [a, b] }, ..],
in the order of the film, no gap. The layers come from tools/video/layers.mjs; without an "old" --new is not needed. A browser blends a layer as frame = picture x (1 - a) + colour x a, so the picture under a
translucent band is (frame - colour x a) / (1 - a); under the opaque strokes of a letter it is taken from its surroundings, and the new letter covers it there. Pixels at which both layers are the same are not touched.
The film is ONE encode over all parts, so a joint has no key frame or jump in quality of its own; at each joint the change from one picture to the next is printed beside that of its neighbours. Works in out/ only."""
import json, os, subprocess, sys
import numpy as np
from PIL import Image

A = dict(a[2:].split('=', 1) for a in sys.argv[1:]); PLAN = json.load(open(A['plan'])); FPS = A.get('fps', '30')
assert all(PLAN[i]['range'][0] == PLAN[i - 1]['range'][1] + 1 for i in range(1, len(PLAN))), 'the parts leave a gap'
def size_of(part):
    if 'video' not in part: return Image.open(os.path.join(part['frames'], f"{part['range'][0]:05d}.png")).size
    return tuple(int(v) for v in subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0:s=x', part['video']], capture_output=True, text=True, check=True).stdout.strip().split('x'))
W, H = size_of(PLAN[0]); assert all(size_of(p) == (W, H) for p in PLAN), 'the parts differ in size'
R = round(6 * H / 1080)   # px: half the width of the surroundings of a letter's stroke, 6 in a picture of 1080 lines
PIPE = None
if 'mp4' in A: PIPE = subprocess.Popen(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-framerate', FPS, '-i', '-', '-vf', 'scale=out_color_matrix=bt709:out_range=tv',
                                        '-c:v', 'libx264', '-crf', '16', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
                                        '-r', FPS, '-movflags', '+faststart', A['mp4']], stdin=subprocess.PIPE)
else: os.makedirs(A['out'], exist_ok=True)
IN = json.load(open(os.path.join(A['new'], 'index.json')))['frames'] if 'new' in A else None
assert IN is not None or not any(p['old'] for p in PLAN), 'a part has old captions: give --new'
def pictures(part):
    a, b = part['range']
    if 'video' not in part:
        for f in range(a, b + 1): yield f, np.asarray(Image.open(os.path.join(part['frames'], f'{f:05d}.png')).convert('RGB')).copy()
        return
    P = subprocess.Popen(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-nostdin', '-i', part['video'], '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], stdout=subprocess.PIPE)
    for f in range(a, b + 1):
        q = P.stdout.read(W * H * 3); assert len(q) == W * H * 3, f"{part['video']} ends before frame {f}"
        yield f, np.frombuffer(q, np.uint8).reshape(H, W, 3).copy()
    assert not P.stdout.read(1) and P.wait() == 0, f"{part['video']} holds more than frames {a}-{b}, or is damaged"
def layer(d, k):
    q = np.asarray(Image.open(os.path.join(d, f'{k}.png')).convert('RGBA'), np.float32); a = q[..., 3:] / 255.0
    return q[..., :3] * a, a
def box(x, r):
    c = np.cumsum(np.pad(x, ((r + 1, r), (r + 1, r)) + ((0, 0),) * (x.ndim - 2), mode='edge'), axis=0, dtype=np.float64); c = np.cumsum(c, axis=1)
    n = 2 * r + 1; return c[n:, n:] - c[:-n, n:] - c[n:, :-n] + c[:-n, :-n]
def put(f, im):
    if PIPE: PIPE.stdin.write(im.tobytes())
    else: Image.fromarray(im).save(os.path.join(A['out'], f'{f:05d}.png'), compress_level=1)
n = 0; steps = []; before = None   # steps: mean change (of 255) from the picture before, on every 8th pixel
for part in PLAN:
    IO = json.load(open(os.path.join(part['old'], 'index.json')))['frames'] if part['old'] else None; last = None
    for f, im in pictures(part):
        n += 1; now = im[::8, ::8].astype(np.int16); steps.append(float(np.abs(now - before).mean()) if before is not None else 0.0); before = now
        if IO is None: put(f, im); continue
        key = (IO[f], IN[f])
        if key != last:
            (Co, ao), (Cn, an) = layer(part['old'], key[0]), layer(A['new'], key[1]); D = (np.abs(Co - Cn).max(2) > 0) | (np.abs(ao - an)[..., 0] > 0); last = key
            ys, xs = np.nonzero(D); y0, y1, x0, x1 = (ys.min(), ys.max() + 1, xs.min(), xs.max() + 1) if len(ys) else (0, 1, 0, 1)
            S = np.s_[y0:y1, x0:x1]; co, a, cn, b, d = Co[S], ao[S], Cn[S], an[S], D[S]; solid = a[..., 0] > 0.8; w = (~solid).astype(np.float32); bw = np.maximum(box(w, R), 1e-3)[..., None] if solid.any() else None
        q = im[S].astype(np.float32); u = np.clip((q - co) / np.maximum(1 - a, 0.05), 0, 255)
        if bw is not None: u = np.where(solid[..., None], box(u * w[..., None], R) / bw, u)
        im[S] = np.where(d[..., None], np.clip(np.rint(u * (1 - b) + cn), 0, 255).astype(np.uint8), im[S]); put(f, im)
if PIPE: PIPE.stdin.close(); assert PIPE.wait() == 0, 'ffmpeg failed'
for part in PLAN[1:]:
    k = part['range'][0] - PLAN[0]['range'][0]; print(f"joint before frame {part['range'][0]}: the picture changes by {steps[k]:.2f}, its neighbours by {' '.join(f'{v:.2f}' for v in steps[max(1, k - 3):k])} | {' '.join(f'{v:.2f}' for v in steps[k + 1:k + 4])}")
print(f'relayer: {n} frames, {len(PLAN)} parts -> {A.get("mp4") or A["out"]}')
