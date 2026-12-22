"""The colours of the simple airframe (js/shaders/aircraft.js) that is drawn far away and until the detailed model is there, read from a baked livery.

far_of(record) -> [fin, aft]
  fin  '#RRGGBB': mean colour of the painted fin (every triangle of the fin zone, weighted with its area, averaged in linear light). The simple fin wears this one colour,
       so nothing changes its shape or tone when the detailed model comes
  aft  0 .. 0.49: how far the body ahead of and below the fin wears that colour too (0: white tail cone, China Eastern; full: Shanghai, Hainan), fitted between the paint of the
       upper body and the fin colour. The shader takes it as uTailStyle: from 0.5 on it would draw the fin in two bands, so the tint stops there
Used by merge.py. Python with numpy and Pillow; about 0.1 s per livery.
"""
import os
import numpy as np
from PIL import Image
import common, sfom

NB = 6                      # samples per triangle side: 21 points
_B = np.array([((i + 1 / 3) / NB, (j + 1 / 3) / NB) for i in range(NB) for j in range(NB - i)]); BARY = np.column_stack([_B, 1 - _B.sum(1)])
_models, heads = {}, {}      # heads: model -> name, source and licence as the model file says


def _zones(model, rep):
    """{'fin' | 'aft' | 'top': (texture coordinates (n, 21, 2), area (n))} of the triangles of the atlas"""
    k = (model, rep)
    if k in _models: return _models[k]
    m = sfom.load(os.path.join(common.MD, model + '.sfom'), textures=False); heads[model] = {q: m['head'][q] for q in ('name', 'source', 'license')}; A = common.app(); f = A['types'][rep]['fit']; P = m['pos']
    if f and f['stretch']: P = common.apply_stretch(P, m['zone'], f['stretch'])
    tex0 = np.array([q['tex'] == 0 for q in m['head']['mats']])[m['tri_mat']]; z = m['zone'][m['idx']]; T = P[m['idx']]; c = T.mean(1); n = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]); area = np.linalg.norm(n, axis=1) / 2
    d = m['head']['dims']; R, L, s = d['R'], -P[:, 0].min(), -c[:, 0]; body = tex0 & (z == 0).all(1) & (np.abs(c[:, 2]) < 1.05 * R) & (np.abs(n[:, 2]) > 0.5 * np.linalg.norm(n, axis=1))      # the sides of the body
    # the same stretch as in the shader: aft of a line that leans forward with the height, above the middle; not the tail cone's end
    aft = body & (s + 1.4 * c[:, 1] > L - 4.6 * R) & (c[:, 1] > 0.05 * R) & (s < L - 1.2 * R); top = body & (s > 0.35 * L) & (s < 0.6 * L) & (c[:, 1] > 0.5 * R)
    out = {k2: (np.einsum('pb,nbc->npc', BARY, m['uv'][m['idx'][q]]), area[q]) for k2, q in dict(fin=tex0 & (z == 1).all(1), aft=aft, top=top).items()}
    _models[k] = out; return out


def _mean(img, uv, area):
    h, w = img.shape[:2]; x = np.clip((uv[..., 0] * w).astype(int), 0, w - 1); y = np.clip((uv[..., 1] * h).astype(int), 0, h - 1)
    return (img[y, x].mean(1) * area[:, None]).sum(0) / area.sum()


def far_of(rec):
    img = common.srgb_to_lin(np.asarray(Image.open(os.path.join(common.LIV, rec['files']['mid'])).convert('RGB'), float) / 255); Z = _zones(rec['model'], rec['painted_as'])
    if not all(len(a) for _, a in Z.values()): raise SystemExit(f"{rec['model']}: no fin or no body side found")
    fin, aft, top = (_mean(img, *Z[k]) for k in ('fin', 'aft', 'top')); d = fin - top; k = float(np.clip((aft - top) @ d / max(d @ d, 1e-6), 0, 1)) if d @ d > 0.1 else 0.0          # (a fin almost as white as the body: nothing to fit)
    return ['#%02X%02X%02X' % tuple(int(round(float(v) * 255)) for v in np.clip(common.lin_to_srgb(fin), 0, 1)), round(0.49 * k if k > 0.25 else 0.0, 2)]
