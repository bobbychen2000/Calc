#!/usr/bin/env python3
"""Livery painter: paints a brand livery into a model's livery atlas (tools/liveries/atlas.py) as it is rendered for
one aircraft type (the type's fuselage plugs, wing-span and fin-height fit, js/aircraft/fit.js, are applied first, so
titles and cheatlines land where they belong on the stretched airframe and are not smeared by a plug).

Every atlas texel knows its point on the aircraft (model frame: x forward, nose tip 0; y up; z starboard; metres of the
source model), its part (fuselage, fin, tailplane, engine nacelle, pylon, wing tip, gear door) and the surface detail of
the neutral skin. Cabin windows: exactly one row per deck, the manufacturer's row of the rendered type
(tools/liveries/windows.py; none on freighters, Canvas.cargo). A livery is a Python function (tools/liveries/liveries.py) that paints with the primitives of
`Canvas` in side-view terms: regions below / between curves along the body, bands, titles and symbols (re-drawn vector
art, tools/liveries/art.py) placed on the fuselage or the fin, part colours. The result is multiplied by the skin
detail (panel lines, door outlines), dark areas of the source skin are kept, and cabin windows stay windows (alpha 0 =
window glass, used for the cabin glow at night).

Colours are sRGB hex; compositing is done in linear light.
"""
import io, math, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common, sfom
from raster import raster, dilate_fill, sample_bilinear
from common import srgb_to_lin, lin_to_srgb, hex_rgb


WING_SKIN_LIN = 0.9      # linear albedo of an untextured whiteish wing panel in js/shaders/aircraft_real.js (no brand livery)
# cowl-top / pylon junction (Canvas._junction, close-out round 7): range of the fitted boundary angle (deg from the top of
# the nacelle; fitted values A350 15, MD-11 11.5-12.5, 767 22.5-24) and the height (units of the nacelle radius) above the
# local cowl surface beyond which a pylon texel is the pylon proper
JCT_ANG = (6.0, 30.0)
JCT_DR = 0.05
# models whose atlas carries the pylon's base strip on the cowl (tools/liveries/atlas.py, close-out round 5: the FAM A350 and
# 767 engine nodes and the MD-11 seed nacelle), where the alternating labels were reported. The same window exists on other
# models' pylons (a319 / a320 / a321, a333, a388, b738, b752, b788, e170, e190: scratch c7/aircraft/cowl/junction_all.json;
# on b738 / b788 the fitted angle sits at the 6 deg limit, i.e. a narrower pylon foot than this rule assumes); they keep
# the atlas labels until reviewed (docs/requests/aircraft_closeout.md, round 7)
JCT_MODELS = ('a359', 'b763', 'md11')
# the engine behind the fan nozzle (core cowl, nozzle): station aft of the inlet's front and radius below it (model units, read off the profiles of the engine's texels);
# third number: how far inside another surface a texel must lie to count as inside, where the cowl's own pieces overlap (else 3.5 cm).
# Bare metal at every airline: seen with a blue fan cowl on United's 737-800 N37293 and 777-200 N776UA and on United's own drawing of 24 Apr 2019 (docs/research/liveries.md
# 3.1). Not listed, painted as before: engines whose cowl covers the core (a333, crj2, b788), hides it in its own parts (b77w) or is not told apart by its profile (a388, b748, bcs1, bcs3, md11)
CORE = {'b738': (3.70, 0.82), 'b772': (5.30, 1.20), 'b752': (3.82, 0.99), 'b763': (4.20, 9.0, 0.12), 'a319': (3.20, 0.76), 'a320': (3.20, 0.76), 'a321': (3.20, 0.76),
        'e170': (2.28, 0.60), 'e75l': (2.15, 0.60), 'e190': (2.36, 0.60), 'crj7': (2.13, 0.60), 'crj9': (2.13, 0.60), 'b744': (3.85, 1.00), 'a359': (5.80, 1.20)}
CORE_METAL, DUCT_GREY = '#96989B', '#6A6C70'      # [inf]: shades by eye beside the lip's #B9BDC2


def lin(c):
    if isinstance(c, str): c = hex_rgb(c)
    return srgb_to_lin(np.asarray(c, float))


def smooth(x):
    x = np.clip(x, 0, 1); return x * x * (3 - 2 * x)


class Canvas:
    # three functions of Hongqiao's painter (sha3d@2eb9e15d tools/liveries/paint.py), taken over 23 Dec 2026; all three False = the painter before, pixel for pixel
    plain_wing = True       # no body stripe or belly colour on the inner wing, which the atlas counts as fuselage
    area_decals = True      # titles and symbols are averaged over the texel
    nose_first = True       # texels shared by nose and tail take the nose's colour (set before a Canvas is made)

    def __init__(self, model_path, type_key=None, S=2048):
        m = sfom.load(model_path); h = m['head']; A = h['atlas']
        self.m, self.h, self.A, self.S = m, h, A, S
        self.key = h['key']; self.type = type_key
        app = common.app()
        f = app['types'][type_key]['fit'] if type_key else None
        self.fit = f
        # plain wing tip (js/aircraft/fit.js TIP_FOLD, 737-600 on the FG 737-800): the model's winglet is folded onto the
        # tip, so the 'tip' part is plain wing skin and takes no brand winglet paint (finish())
        self.plain_tip = bool(f and (f.get('stretch') or {}).get('tipFold'))
        T = app['types'][type_key] if type_key else app['types'][app['base'][h['key']]]
        sc = f['s'] if f else 1.0
        self.doors = [d / sc for d in T['doors']]
        self.T = T
        P = common.apply_stretch(m['pos'], m['zone'], f['stretch'] if f and f['stretch'] else None)
        self.P = P
        mats = h['mats']
        atl = np.array([mats[i].get('atlas', False) for i in m['tri_mat']])
        self._all = np.flatnonzero(atl); T = m['idx'][atl]
        tid, bary = raster(m['uv'][T] * S, S, S)
        if self.nose_first:                                # a few triangles of the nose (window posts of the A320) share texels with bits of the tail: they keep their own colour
            k = np.flatnonzero((m['zone'][T] == 0).all(1) & (P[T][:, :, 0].min(1) > 0.08 * P[:, 0].min())); t2, b2 = raster(m['uv'][T[k]] * S, S, S); q = (t2 >= 0) & (tid >= 0)
            q[q] = P[T[tid[q]]][:, :, 0].mean(1) < 0.5 * P[:, 0].min(); tid[q] = k[t2[q]]; bary[q] = b2[q]
        ok = tid >= 0
        self.ok = ok; self.flat = np.flatnonzero(ok.reshape(-1))
        V = T[tid[ok]]; b = bary[ok]
        self._tri = np.flatnonzero(atl)[tid[ok]]; self._bary = b.astype(np.float32)
        self.pos = (P[V] * b[..., None]).sum(1)
        n = (m['nrm'][V] * b[..., None]).sum(1); self.nrm = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-6)
        # chart per texel -> part, texel size
        cm = np.full((S, S), -1, np.int32); f_ = S / A['size']
        for ci, c in enumerate(A['charts']):
            cm[int(c['y'] * f_):int((c['y'] + c['h']) * f_), int(c['x'] * f_):int((c['x'] + c['w']) * f_)] = ci
        ci = cm[ok]
        self.chart = ci
        parts = np.array([c['p'] for c in A['charts']] + ['keep'])
        self.part = parts[ci]
        self.sub = np.array([c['s'] for c in A['charts']] + [0])[ci]
        self.tex = 1.0 / (np.array([c['k'] for c in A['charts']] + [A['kpm']])[ci] * f_)   # texel size (m)
        # neutral skin: detail (linear ratio to the white level), keep-original areas, painted windows
        neu = m['textures'][0].resize((S, S), Image.BILINEAR)
        na = np.asarray(neu).astype(np.float32).reshape(-1, 4)[self.flat] / 255
        self.neutral = na[:, :3]; alpha = na[:, 3]
        wl = srgb_to_lin(A['white'])
        lum = self.neutral @ np.array([0.299, 0.587, 0.114])
        self.detail0 = np.clip(srgb_to_lin(lum) / wl, 0, 1.25)
        self.keep = np.clip(1 - np.abs(alpha - 0.75) / 0.12, 0, 1) * (alpha > 0.55)
        # the neutral atlas' windows are those of the model's own type: not skin detail (no ghost row on a stretched
        # type); this type's windows are painted from its own row below (tools/liveries/windows.py plan)
        self.detail0[alpha < 0.5] = 1.0
        self.cargo = False
        # geometry frames
        self.env = common.Envelope(P, m['idx'], m['zone'], float(-P[m['zone'] != 3][:, 0].min()))
        self.L = self.env.L
        self.s = -self.pos[:, 0]; self.y = self.pos[:, 1]; self.z = self.pos[:, 2]
        top, bot, hw = self.env.at(self.s)
        self.top, self.bot, self.hw = top, bot, hw
        self.yc = (top + bot) / 2; self.hh = np.maximum((top - bot) / 2, 0.05)
        self.eta = (self.y - self.yc) / self.hh
        self.H = self.env.mainTop - self.env.mainBot
        self.ycM = (self.env.mainTop + self.env.mainBot) / 2; self.hhM = self.H / 2
        # side of the aircraft (+1 starboard, -1 port) by position: the source normals are not reliable (inverted
        # triangles on the 767 would read their titles mirrored); on the thin fin, by the normal's sign
        nz = self.nrm[:, 2]
        self.side = np.where(np.abs(self.z) > 0.08, np.sign(self.z), np.where(np.abs(nz) > 0.2, np.sign(nz), 1.0))
        self._windows()
        self._base_window_rims(alpha)
        self._one_overwing_exit()
        self._fin()
        self.eng = A['eng']
        self._junction((m['pos'][V] * b[..., None]).sum(1))      # (texel points of the unstretched model: the engine records' frame)
        self.reset()

    def _junction(self, pos0):
        """Close-out round 7 (aircraft verifier c5-1 finding 3 / c6-1 finding 4): the cowl-top / pylon junction is painted by
        angle around the nacelle axis, not by triangle label. Where the pylon sits on the aft cowl (the pylon's base strip,
        relabelled from 'eng' in close-out round 5, tools/liveries/atlas.py), the source mesh's tessellation alternates
        'pylon' and 'eng' triangles along the top of the cowl (scratch c5 verifier teeth.py, A350 0-10 deg from the top:
        pylon 58 % / eng 31 %; MD-11 44 / 35 %), so a cowl painted darker than its pylon (DLH, ITY, SJX, VIR A350, DAL / UAL
        767) showed light and dark teeth along the junction. Per engine, over the stations where >= 20 pylon texels lie on
        the cowl (cowl x0..x1, < 1.3 r from the axis, < 45 deg from the top): texels of this engine or the pylon within
        `ang` of the top paint as pylon, the others as engine - a straight boundary (models JCT_MODELS). `ang` is fitted per engine to the atlas
        labels (the angle that relabels the fewest texels, within JCT_ANG), so the strip keeps the source model's own width
        (no assumed pylon width) and only its edge is straightened. A pylon texel more than JCT_DR above the local cowl
        surface (the median radius of this engine's texels 20-45 deg from the top, per 0.25 m) is the pylon proper and
        stays pylon. engines() and pylons() paint by these labels (part_paint / sub_paint); decals, the inlet lip station
        and eng_angle() keep the atlas labels. The window, angle and radius are taken on the unstretched model (pos0), whose
        frame the engine records are in (a fuselage plug or wing-span fit moves the engines of a stretched type, e.g. the
        A350-1000 bake 4.4 m aft). self.junction records each window (build.py prints it)."""
        self.part_paint = self.part.copy(); self.sub_paint = self.sub.copy(); self.junction = []
        if self.key not in JCT_MODELS: return
        x, y, z = pos0[:, 0], pos0[:, 1], pos0[:, 2]
        for j, E in enumerate(self.eng):
            dz = z - E['zc']; dy = y - E['yc']; out = np.sign(E['zc']) if abs(E['zc']) > 0.5 else 1.0
            a = np.abs(np.degrees(np.arctan2(dz * out, dy))); rr = np.hypot(dz, dy) / E['r']
            cw = (x >= E['x0']) & (x <= E['x1']) & (rr < 1.3) & (a < 45)
            py = cw & (self.part == 'pylon'); en = cw & (self.part == 'eng') & (self.sub == j)
            if py.sum() < 20 or en.sum() < 20: continue
            xa, xb = np.percentile(x[py], [0.5, 99.5]); w = cw & (x >= xa) & (x <= xb)
            P, Q = a[py & w], a[en & w]
            th = np.arange(JCT_ANG[0], JCT_ANG[1] + 0.01, 0.5)
            mis = np.array([(Q < t).sum() + (P > t).sum() for t in th]); t = float(th[mis.argmin()])
            cs, cr = [], []                                     # local cowl surface radius (units of r) per 0.25 m
            for s0 in np.arange(xa, xb, 0.25):
                qb = w & en & (a > 20) & (x >= s0) & (x < s0 + 0.25)
                if qb.sum() >= 3: cs.append(s0 + 0.125); cr.append(float(np.median(rr[qb])))
            rl = np.interp(x, cs, cr) if cs else np.full(len(x), -np.inf)
            e2p = en & w & (a <= t); p2e = py & w & (a > t) & (rr <= rl + JCT_DR)
            self.part_paint[e2p] = 'pylon'; self.part_paint[p2e] = 'eng'; self.sub_paint[p2e] = j
            self.junction.append(dict(eng=j, x=[round(float(xa), 2), round(float(xb), 2)], ang=t, eng_to_pylon=int(e2p.sum()),
                                      pylon_to_eng=int(p2e.sum()), texels=int(len(P) + len(Q))))

    def reset(self):
        """start a new livery on the same airframe: bare white"""
        self.col = np.tile(lin('#FFFFFF') * 0.93, (len(self.flat), 1))
        self.detail = self.detail0.copy()
        self.notes = []

    # ------------------------------------------------------------------ frames
    def _windows(self):
        """cabin windows of this type (tools/liveries/windows.py): mask `win` (1 = glass) on the fuselage side charts, and
        the main row's centre height / window height (winY / winH: the 'win' design frame of the liveries)"""
        import windows
        app = common.app()
        t = self.type or app['base'][self.key]
        self.plan = windows.plan(self.key, t, self.env, app)
        dirs = np.array([c['d'] for c in self.A['charts']] + [-1])[self.chart]
        side = (self.part == 'fus') & np.isin(dirs, (4, 5))
        self.win = np.zeros(len(self.flat))
        if self.plan['win']:
            q = np.flatnonzero(side)
            self.win[q] = windows.window_mask(self.s[q], self.y[q], self.plan['win'], self.tex[q])
        main = [w for w in self.plan['win'] if w['deck'] == 0]
        if self.plan['mode'] == 'paint' and main:
            self.winY = float(np.median([w['y'] for w in main])); self.winH = float(np.median([w['h'] for w in main])); return
        # kept artist glass: its row
        m = self.m; P = self.P; Z = m['zone']; idx = m['idx']
        C = P[idx].mean(1); s = -C[:, 0]; g = (Z[idx[:, 0]] == 5) & (s > 0.18 * self.L) & (s < 0.85 * self.L) & (np.abs(C[:, 2]) > 0.5)
        if g.sum() < 20:
            self.winY = self.env.mainBot + 0.6 * self.H; self.winH = 0.33; return
        vy = P[idx[g]].reshape(-1, 3)[:, 1]
        self.winY = float(np.median(vy)); self.winH = float(np.percentile(vy, 95) - np.percentile(vy, 5))
        self.winH = min(max(self.winH, 0.25), 0.5)

    def _base_window_rims(self, alpha):
        """the neutral atlas carries the painted windows of the model's own type (alpha 0.1 inside, anti-aliased rims up to
        1). Inside, the detail is reset above (alpha < 0.5); the rims (alpha 0.5-0.99) would stay as faint window outlines
        or, near alpha 0.75, be taken for kept dark skin: a ghost second row on every type whose row differs (737-700 on
        the 737-800 model, owner feedback Sep 2026). In the base row's band on the fuselage sides they are plain skin."""
        import windows
        app = common.app(); bt = app['base'][self.key]
        if bt == self.type or self.type is None: pl = self.plan
        else: pl = windows.plan(self.key, bt, self.env, app)
        if not pl['win']: return
        dirs = np.array([c['d'] for c in self.A['charts']] + [-1])[self.chart]
        side = (self.part == 'fus') & np.isin(dirs, (4, 5))
        rim = np.zeros(len(self.flat), bool)
        for y, h in {(round(w['y'], 3), round(w['h'], 3)) for w in pl['win']}:
            rim |= side & (np.abs(self.y - y) < h / 2 + 0.12) & (alpha < 0.995)
        self.detail0[rim] = 1.0; self.keep[rim] = 0.0

    def _one_overwing_exit(self):
        """737-600 / -700 on the 737-800 model: one overwing exit per side (D6-58325-7 Rev C §2.4.1-2.4.2, interior
        arrangements p.2-21 / 2-22: one exit break per side; the -800, §2.4.4, two). The 737-800 skin detail keeps both
        hatch outlines next to each other in the window-row gap left by the fuselage plugs (review round 1): the aft
        outline is removed (skin detail reset in the aft half of the widest window gap over the wing)"""
        if self.type not in ('b736', 'b737') or not self.plan['win']: return
        ss = np.sort([w['s'] for w in self.plan['win'] if w['deck'] == 0]); L = self.L
        if len(ss) < 5: return
        gaps = np.diff(ss); mid = (ss[:-1] + ss[1:]) / 2
        cand = (mid > 0.3 * L) & (mid < 0.55 * L)
        if not cand.any(): return
        i = np.flatnonzero(cand)[np.argmax(gaps[cand])]
        a, b = mid[i], ss[i + 1] + 0.3
        q = (self.part == 'fus') & (self.s > a) & (self.s < b) & (np.abs(self.y - self.winY) < 0.55 * self.H)
        self.detail0[q] = np.maximum(self.detail0[q], 1.0); self.keep[q] = 0.0

    def _fin(self):
        f = self.part == 'fin'
        if f.sum() < 50:
            self.fin = None; return
        y = self.y[f]; s = self.s[f]
        yR = float(self.env.mainTop); yT = float(np.percentile(y, 99.7))
        bands = np.linspace(yR + 0.12 * (yT - yR), yT - 0.06 * (yT - yR), 10)
        le, te, yy = [], [], []
        for a, b in zip(bands[:-1], bands[1:]):
            q = (y >= a) & (y < b)
            if q.sum() < 10: continue
            le.append(np.percentile(s[q], 0.5)); te.append(np.percentile(s[q], 99.5)); yy.append((a + b) / 2)
        pl = np.polyfit(yy, le, 1); pt = np.polyfit(yy, te, 1)
        self.fin = dict(yR=yR, yT=yT, le=pl, te=pt)
        sl = np.polyval(pl, self.y); stt = np.polyval(pt, self.y)
        self.fu = (self.s - sl) / np.maximum(stt - sl, 0.3)
        self.fv = (self.y - yR) / (yT - yR)
        # pieces of the fin that the atlas counts as fuselage, in the body's colour at every airline: 777-200 the port leading edge (a strip behind the painted edge), E175 three
        # triangles at the foot
        low = {'b772': yR + 0.5, 'e75l': self.top + 0.12}.get(self.key)
        if low is not None: self.part[(self.part == 'fus') & (self.y > low) & (np.abs(self.z) < 0.6) & (self.fu > -0.06) & (self.fu < 1.06)] = 'fin'
        if self.key in ('crj2', 'crj7', 'crj9'):           # T-tail: parts of the stabiliser (and of the tail cone) counted as fin came out in the fin's colour, as streaks
            q = (self.part == 'fin') & (np.abs(self.z) > 0.3); self.part[q & (self.y > (yR + yT) / 2)] = 'hstab'; self.part[q & (self.y <= (yR + yT) / 2)] = 'fus'

    def finzone(self):
        """fin + rudder + the dorsal fillet on the tail cone"""
        if self.fin is None: return self.part == 'fin'
        sle0 = np.polyval(self.fin['le'], self.fin['yR'])
        dors = (self.part == 'fus') & (self.y > self.top + 0.03) & (self.s > sle0 - 0.25 * self.H * 3) & (np.abs(self.z) < 0.25 + 0.06 * self.hw)
        return (self.part == 'fin') | dors

    def fin_proper(self, margin=0.0):
        """the fin itself (behind the leading-edge line: not the dorsal fillet)"""
        if self.fin is None: return self.part == 'fin'
        return (self.part == 'fin') & (self.fu >= -0.02 - margin)

    def fuselage(self):
        return self.part == 'fus'

    def wing_root(self):
        """the inner wing: the atlas counts it as fuselage, so body stripes and belly colours ran onto it (sha3d, review R1). It is what lies outside the body's
        width and faces up, down or forward; the upright sides of the belly fairing stay body. The width is taken ahead of the wing: at the wing the envelope
        includes the root. Some leading-edge triangles share their texels with the body skin that is hidden inside the wing: those texels count as wing too."""
        hw0 = float(np.median(self.env.at(np.linspace(0.14, 0.18, 9) * self.L)[2]))
        def wing(p, n):
            sn = -p[:, 0] / self.L; out = np.abs(p[:, 2]) - hw0
            return (sn > 0.20) & (sn < 0.64) & (((out > 0.10) & ((n[:, 1] > 0.45) | (n[:, 1] < -0.80) | (np.abs(n[:, 2]) < 0.7))) | (out > 0.35))
        q = (self.part == 'fus') & wing(self.pos, self.nrm)
        T = self.m['idx'][self._all]; n = self.m['nrm'][T].mean(1); lead = n[:, 0] > 0.25
        T = T[lead & (self.m['zone'][T] == 0).all(1) & (np.abs(self.P[T][:, :, 2]).min(1) > hw0 + 0.10) & wing(self.P[T].mean(1), n)]
        if len(T):
            from scipy.ndimage import binary_dilation
            q |= (self.part == 'fus') & binary_dilation(raster(self.m['uv'][T] * self.S, self.S, self.S)[0] >= 0, iterations=2).reshape(-1)[self.flat]
        return q

    # ------------------------------------------------------------------ helpers
    def aa(self, d, q=None):
        """coverage from a signed distance d (m, negative inside) at the texel size (q: texel subset of d)"""
        return np.clip(0.5 - d / (self.tex if q is None else self.tex[q]), 0, 1)

    def curve(self, pts, key='sn'):
        """y(s) of a smooth curve through control points [(sn, eta_or_y), ...]; key 'sn' = eta relative to the local
        section (eta -1 keel, 0 mid, +1 crown), 'abs' = absolute y (m), 'win' = offset from the window centre line in
        multiples of the cabin height"""
        P = np.array(pts, float)
        sn = self.s / self.L
        v = np.interp(sn, P[:, 0], P[:, 1])
        # smooth with a monotone cubic through the points
        try:
            from scipy.interpolate import PchipInterpolator
            v = PchipInterpolator(P[:, 0], P[:, 1], extrapolate=True)(np.clip(sn, P[0, 0], P[-1, 0]))
        except Exception: pass
        if key == 'sn': return self.yc + v * self.hh
        if key == 'cabin': return self.ycM + v * self.hhM
        if key == 'win': return self.winY + v * self.H
        return v

    def line(self, f):
        """a line given as a function y(s) at the texels (the close-up 787's canvas also keeps its slope: tools/models/hero_787.py)"""
        return f(self.s)

    def along_skin(self, ycurve):
        """distance (m, < 0 below) of the body's texels from a line y(s), measured along the skin: near the nose and under the belly the skin runs nearly level, where a height
        of 5 cm is half a metre of skin (black blotch on the nose of United's 777-200). Behind the nose one slope per station: the belly fairing and the fuselage inside it
        share texels, and their own slopes made a line step"""
        from scipy.ndimage import gaussian_filter1d
        fus = self.part == 'fus'; g = np.arange(0, self.L + 0.1, 0.05); b = np.clip(np.round(self.s / 0.05).astype(int), 0, len(g) - 1); yv = np.broadcast_to(np.asarray(ycurve, float), self.s.shape)
        ct = np.bincount(b[fus], minlength=len(g)); v = np.bincount(b[fus], yv[fus], len(g)) / np.maximum(ct, 1); v = gaussian_filter1d(np.interp(g, g[ct > 0], v[ct > 0]), 3, mode='nearest'); gx = np.interp(self.s, g, np.gradient(v, g))
        f = self.y - yv; gn = gx * self.nrm[:, 0] + self.nrm[:, 1]; gt = np.sqrt(np.maximum(gx ** 2 + 1 - gn ** 2, 0.02))
        q = fus & (np.abs(f) < .12); n = np.bincount(b[q], minlength=len(g)); mean = np.bincount(b[q], gt[q], len(g)) / np.maximum(n, 1)
        if not (n > 0).any(): return f / gt
        gs = gaussian_filter1d(np.interp(g, g[n > 0], mean[n > 0]), 24, mode='nearest'); w = np.clip((self.s / self.L - 0.134) / 0.04, 0, 1)
        return f / (gt * (1 - w) + np.interp(self.s, g, gs) * w)

    def paint(self, alpha, color, where=None):
        a = np.clip(np.asarray(alpha, float), 0, 1)
        if where is not None: a = a * where
        if np.ndim(a) == 0: a = np.full(len(self.col), float(a))
        c = lin(color) if not (isinstance(color, np.ndarray) and color.ndim == 2) else color
        self.col = self.col * (1 - a[:, None]) + c * a[:, None]

    def paint_rgba(self, rgba_lin, where=None):
        a = rgba_lin[:, 3] if where is None else rgba_lin[:, 3] * where
        self.col = self.col * (1 - a[:, None]) + rgba_lin[:, :3] * a[:, None]

    def below(self, ycurve, color, where=None, soft=0.0):
        d = self.y - ycurve                     # < 0 below
        a = self.aa(d) if soft <= 0 else smooth(0.5 - d / soft)
        self.paint(a, color, where)

    def above(self, ycurve, color, where=None):
        self.paint(self.aa(ycurve - self.y), color, where)

    def band(self, ycurve, width, color, where=None):
        d = np.abs(self.y - ycurve) - width / 2
        self.paint(self.aa(d), color, where)

    def gradient(self, stops, t, where=None):
        """per-texel colour from a gradient: stops [(t, hex), ...], t array"""
        T = np.array([q[0] for q in stops]); C = np.array([lin(q[1]) for q in stops])
        t = np.clip(t, T[0], T[-1])
        col = np.stack([np.interp(t, T, C[:, k]) for k in range(3)], -1)
        a = np.ones(len(t)) if where is None else where.astype(float)
        self.col = self.col * (1 - a[:, None]) + col * a[:, None]

    # ------------------------------------------------------------------ polygons in design coordinates
    def coords(self, space):
        """per-texel design coordinates and their metric scales (m per unit) for antialiasing:
        'side' (sn = s/L, eta), 'fin' (fu, fv), 'abs' (s, y) metres, 'win' (sn, (y - winY) / H)"""
        if space == 'side': return self.s / self.L, self.eta, self.L, self.hh
        if space == 'cabin': return self.s / self.L, (self.y - self.ycM) / self.hhM, self.L, self.hhM
        if space == 'win': return self.s / self.L, (self.y - self.winY) / self.H, self.L, self.H
        if space == 'abs': return self.s, self.y, 1.0, 1.0
        if space == 'fin':
            F = self.fin; ch = np.maximum(np.polyval(F['te'], self.y) - np.polyval(F['le'], self.y), 0.3)
            return self.fu, self.fv, ch, F['yT'] - F['yR']
        raise ValueError(space)

    def poly_alpha(self, pts, space='side', sel=None):
        """antialiased coverage of a polygon [(a, b), ...] in design coordinates"""
        a, b, sa, sb = self.coords(space)
        if sel is None: sel = np.ones(len(a), bool)
        idx = np.flatnonzero(sel)
        out = np.zeros(len(a))
        if not len(idx): return out
        A = a[idx]; Bv = b[idx]
        SA = sa[idx] if np.ndim(sa) else np.full(len(idx), sa); SB = sb[idx] if np.ndim(sb) else np.full(len(idx), sb)
        P = np.asarray(pts, float)
        # bbox cull
        lo = P.min(0); hi = P.max(0); m = (A >= lo[0] - 0.05) & (A <= hi[0] + 0.05) & (Bv >= lo[1] - 0.05) & (Bv <= hi[1] + 0.05)
        if not m.any(): return out
        idx = idx[m]; A = A[m]; Bv = Bv[m]; SA = SA[m]; SB = SB[m]
        inside = np.zeros(len(A), bool); d2 = np.full(len(A), np.inf)
        n = len(P)
        for i in range(n):
            x0, y0 = P[i]; x1, y1 = P[(i + 1) % n]
            if True:
                cond = ((y0 > Bv) != (y1 > Bv)) & (A < (x1 - x0) * (Bv - y0) / ((y1 - y0) if y1 != y0 else 1e-12) + x0)
                inside ^= cond
            # distance to the segment in metres
            ex, ey = (x1 - x0) * SA, (y1 - y0) * SB; px, py = (A - x0) * SA, (Bv - y0) * SB
            L2 = ex * ex + ey * ey
            t = np.clip((px * ex + py * ey) / np.maximum(L2, 1e-12), 0, 1)
            d2 = np.minimum(d2, (px - t * ex) ** 2 + (py - t * ey) ** 2)
        sd = np.sqrt(d2) * np.where(inside, -1, 1)
        out[idx] = np.clip(0.5 - sd / self.tex[idx], 0, 1)
        return out

    def poly(self, pts, color, space='side', where=None):
        sel = where if where is not None else (self.finzone() if space == 'fin' else None)
        self.paint(self.poly_alpha(pts, space, sel), color)


    # ------------------------------------------------------------------ parts
    def engines(self, color, lip='#B9BDC2', lip_len=0.07, where=None, core=CORE_METAL):
        """fan cowls in the airline's colour. Its lip is bare metal, and so is what the paint shop masks: the inlet behind the lip's edge, the core cowl and the
        nozzle; the fan duct is grey (engine_metal). core=None: everything in the airline's colour"""
        e = self.part_paint == 'eng'                       # (cowl-top junction by angle: _junction)
        if where is not None: e = e & where
        self.paint(e.astype(float), color)
        if core and self.key in CORE:
            q, front, duct = self.engine_metal(); self.paint((e & q).astype(float), core); self.paint((e & duct).astype(float), DUCT_GREY)
            if lip: self.paint((e & front).astype(float), lip)
        if lip and len(self.eng):
            for j, E in enumerate(self.eng):
                q = e & (self.sub_paint == j)
                x1 = self.pos[q, 0].max() if q.any() else 0
                L = max(E['x1'] - E['x0'], 1.0)
                a = np.zeros(len(self.col)); a[q] = self.aa(-(self.pos[q, 0] - (x1 - lip_len * L)), q)
                self.paint(a, lip)

    def engine_metal(self):
        """texels of the engines that are not fan cowl -> (core cowl and nozzle, inside of the inlet, inside of the fan duct). The normals of the
        source models do not tell inside from outside (half of an A320's cowl is inverted), so a texel is inside when another surface of
        the engine lies further out by 3.5 cm at the same station and angle; what is so for most of a connected patch goes for all of it"""
        if getattr(self, '_metal', None) is not None: return self._metal
        s0, r0, gap = (*CORE[self.key], 0.035)[:3]; core = np.zeros(len(self.col), bool); front = core.copy(); duct = core.copy()
        # points of the engines' surfaces from the triangles (texels are shared by mirrored halves)
        T = self.m['idx'][self._all]; uv = self.m['uv'][T].mean(1) * self.A['size']; T = T[np.any([(c['p'] == 'eng') & (uv[:, 0] >= c['x']) & (uv[:, 0] < c['x'] + c['w']) & (uv[:, 1] >= c['y']) & (uv[:, 1] < c['y'] + c['h']) for c in self.A['charts']], 0)]
        V = self.P[T]; n = np.clip(np.ceil(np.linalg.norm(V - np.roll(V, 1, 1), axis=2).max(1) / 0.04), 1, 60).astype(int); X = []
        for k in np.unique(n): i, l = np.indices((k + 1, k + 1)).reshape(2, -1); w = np.stack([i, l, k - i - l], 1)[i + l <= k] / k; X.append(np.einsum('kj,tjc->tkc', w, V[n == k]).reshape(-1, 3))
        X = np.concatenate(X)
        for j in range(len(self.eng)):
            q = np.flatnonzero((self.part_paint == 'eng') & (self.sub_paint == j))
            if len(q) < 50: continue
            P = self.pos[q]; s = P[:, 0].max() - P[:, 0]; m = P[(s > 0.3) & (s < 1.8)]; yc, zc = (m[:, 1].min() + m[:, 1].max()) / 2, (m[:, 2].min() + m[:, 2].max()) / 2      # (the axis: middle of the cowl, the records of the atlas are off by up to 0.6 m)
            r = np.hypot(P[:, 1] - yc, P[:, 2] - zc); c = (s > s0) & (r < r0)
            Y = X[np.hypot(X[:, 1] - yc, X[:, 2] - zc) < 1.6 * self.eng[j]['r']]; sy = P[:, 0].max() - Y[:, 0]; Y = Y[(sy > -0.2) & (sy < s.max() + 0.5)]; sy = P[:, 0].max() - Y[:, 0]; ry = np.hypot(Y[:, 1] - yc, Y[:, 2] - zc); Y = Y[~((sy > s0) & (ry < r0))]
            cell = lambda s, y, z: np.floor((s + 0.25) / 0.05).astype(int) * 64 + np.floor((np.degrees(np.arctan2(z - zc, y - yc)) + 180) / 6).astype(int)
            k = cell(s, P[:, 1], P[:, 2]); ky = cell(P[:, 0].max() - Y[:, 0], Y[:, 1], Y[:, 2]); far = np.zeros(max(k.max(), ky.max()) + 1); np.maximum.at(far, ky, np.hypot(Y[:, 1] - yc, Y[:, 2] - zc)); inner = ~c & (r < far[k] - gap)
            ch = self.chart[q]; share = np.bincount(ch[~c], inner[~c], ch.max() + 1) / np.maximum(np.bincount(ch[~c], minlength=ch.max() + 1), 1); inner = ~c & (inner | (share[ch] > 0.6)) & (share[ch] > 0.1)
            core[q[c]] = True; front[q[inner & (s < 0.45 * s0)]] = True; duct[q[inner & (s >= 0.45 * s0)]] = True
        self._metal = (core, front, duct); return self._metal

    def eng_angle(self):
        """per engine texel: angle around the nacelle axis, 0 = top, +90 = outboard (away from the fuselage)"""
        ang = np.full(len(self.col), np.nan)
        for j, E in enumerate(self.eng):
            q = (self.part == 'eng') & (self.sub == j)
            dz = self.z[q] - E['zc']; dy = self.y[q] - E['yc']
            out = np.sign(E['zc']) if abs(E['zc']) > 0.5 else 1
            ang[q] = np.degrees(np.arctan2(dz * out, dy))
        return ang

    def tips(self, color):
        self.paint((self.part == 'tip').astype(float), color)

    def bare_tips(self):
        """unpainted wing tips: the colour of the untextured wing skin next to them (no edge where the tip part begins)"""
        q = self.part == 'tip'; self.col[q] = WING_SKIN_LIN

    def hstab(self, color):
        self.paint((self.part == 'hstab').astype(float), color)

    def pylons(self, color):
        self.paint((self.part_paint == 'pylon').astype(float), color)     # (cowl-top junction by angle: _junction)

    def gear_doors(self, color):
        self.paint((self.part == 'gdoor').astype(float), color)

    # ------------------------------------------------------------------ decals
    def _sample(self, prem, u, v, w, h, q):
        """the image (premultiplied, w x h metres) at (u, v) of the texels q. An image finer than two pixels per texel is averaged over the texel's area (sha3d):
        reading single points of it dropped or doubled thin strokes, so small letters came out ragged and their openings closed."""
        t = float(np.median(self.tex[q])); H, W = prem.shape[:2]; kx, ky = W * t / w, H * t / h                    # pixels per texel
        if not self.area_decals or max(kx, ky) <= 2: return sample_bilinear(prem, np.clip(u, 0, 1), np.clip(v, 0, 1), wrap=False)
        n = np.maximum(np.round([H / max(ky / 2, 1), W / max(kx / 2, 1)]).astype(int), 1)                              # first down to two pixels per texel ...
        P = np.stack([np.asarray(Image.fromarray(prem[..., k], 'F').resize((int(n[1]), int(n[0])), Image.BOX)) for k in range(4)], -1)
        du, dv = 0.25 * t / w, 0.25 * t / h                                                                            # ... then the mean of four points in the texel
        return sum(sample_bilinear(P, np.clip(u + a * du, 0, 1), np.clip(v + b * dv, 0, 1), wrap=False) for a in (-1, 1) for b in (-1, 1)) / 4

    def decal(self, img, s0, yc, height, mode='text', where=None, width=None, s_anchor='start', block=None):
        """place an RGBA image (PIL, sRGB) on the side of the body, `height` metres tall, centred at y = yc (array or
        scalar), starting at station s0 (mode 'text': reads left-to-right on both sides; 'mirror': same station mapping on
        both sides, so a symbol faces forward on both sides). s_anchor 'center' centres the image on s0.
        block = (b0, b1): the image is one element of a title lock-up spanning stations [b0, b1] on the port side; on the
        starboard side the lock-up keeps its reading order (the element's stations are mirrored within the block, and
        the element reads left to right), as airlines paint e.g. the Delta widget + DELTA + CONNECTION."""
        im = np.asarray(img.convert('RGBA')).astype(np.float32) / 255
        hpx, wpx = im.shape[:2]
        w = width if width is not None else height * wpx / hpx
        if s_anchor == 'center': s0 = s0 - w / 2
        stb = self.side > 0
        if block is not None:
            s_eff = np.where(stb, block[0] + block[1] - self.s, self.s)
            u = (s_eff - s0) / w
        else:
            u = (self.s - s0) / w
            if mode == 'text': u = np.where(stb, 1 - u, u)
        v = (np.asarray(yc) + height / 2 - self.y) / height
        inb = (u > -0.01) & (u < 1.01) & (v > -0.01) & (v < 1.01)
        if where is not None: inb &= where
        if not inb.any(): return
        prem = im.copy(); prem[..., :3] = srgb_to_lin(prem[..., :3]) * prem[..., 3:4]
        smp = self._sample(prem, u[inb], v[inb], w, height, inb)
        a = smp[:, 3]
        col = smp[:, :3] / np.maximum(a[:, None], 1e-6)
        self.col[inb] = self.col[inb] * (1 - a[:, None]) + col * a[:, None]

    def fin_decal(self, img, fu, fv, height, mode='mirror', shear=False, where=None, rotate=0.0):
        """place an image on the fin: centre at fin coordinates (fu along the chord 0 = LE .. 1 = TE, fv 0 = root ..
        1 = tip), `height` as a fraction of the fin height. Upright (not sheared) unless shear=True (follows the
        leading-edge sweep). mode 'mirror' faces forward on both sides."""
        if self.fin is None: return
        F = self.fin; H = F['yT'] - F['yR']
        yc = F['yR'] + fv * H
        sl = np.polyval(F['le'], yc); st = np.polyval(F['te'], yc)
        sc = sl + fu * (st - sl)
        im = np.asarray(img.convert('RGBA')).astype(np.float32) / 255
        hpx, wpx = im.shape[:2]; hm = height * H; wm = hm * wpx / hpx
        ds = self.s - sc
        if shear:
            ds = ds - (np.polyval(F['le'], self.y) - np.polyval(F['le'], yc))
        dy = self.y - yc
        if rotate:
            r = math.radians(rotate); ds, dy = ds * math.cos(r) + dy * math.sin(r), -ds * math.sin(r) + dy * math.cos(r)
        u = ds / wm + 0.5
        if mode == 'text': u = np.where(self.side > 0, 1 - u, u)
        v = 0.5 - dy / hm
        zone = self.finzone() if where is None else where
        inb = zone & (u > -0.01) & (u < 1.01) & (v > -0.01) & (v < 1.01)
        if not inb.any(): return
        prem = im.copy(); prem[..., :3] = srgb_to_lin(prem[..., :3]) * prem[..., 3:4]
        smp = self._sample(prem, u[inb], v[inb], wm, hm, inb)
        a = smp[:, 3]; col = smp[:, :3] / np.maximum(a[:, None], 1e-6)
        self.col[inb] = self.col[inb] * (1 - a[:, None]) + col * a[:, None]

    def nacelle_decal(self, img, fx=0.5, fy=0.5, height=0.45, sides='out', mode='mirror'):
        """place an image on the side of each engine nacelle: centre fx nacelle diameters aft of the inlet lip (the
        engine part can include the core cowl and exhaust, so the station is taken from the front) and fy of its height (0 = top), `height` as a fraction of the nacelle diameter; sides 'out'
        (outboard face), 'in' or 'both'. mode 'mirror': the symbol faces forward on both faces."""
        im = np.asarray(img.convert('RGBA')).astype(np.float32) / 255
        hpx, wpx = im.shape[:2]
        prem = im.copy(); prem[..., :3] = srgb_to_lin(prem[..., :3]) * prem[..., 3:4]
        for j, E in enumerate(self.eng):
            q = (self.part == 'eng') & (self.sub == j)
            if q.sum() < 20: continue
            s0, s1 = np.percentile(self.s[q], 1), np.percentile(self.s[q], 99)
            y0, y1 = np.percentile(self.y[q], 1), np.percentile(self.y[q], 99)
            hm = height * (y1 - y0); wm = hm * wpx / hpx
            sc = s0 + fx * 2 * E['r']; yc = y1 - fy * (y1 - y0)
            out = np.sign(E['zc']) if abs(E['zc']) > 0.5 else 1.0
            face = np.sign(self.z - E['zc']) * out            # +1 outboard face, -1 inboard face
            if sides == 'out': q &= face > 0
            elif sides == 'in': q &= face < 0
            u = (self.s - sc) / wm + 0.5
            if mode == 'text': u = np.where(self.side > 0, 1 - u, u)
            v = 0.5 - (self.y - yc) / hm
            inb = q & (u > -0.01) & (u < 1.01) & (v > -0.01) & (v < 1.01)
            if not inb.any(): continue
            smp = self._sample(prem, u[inb], v[inb], wm, hm, inb)
            a = smp[:, 3]; col = smp[:, :3] / np.maximum(a[:, None], 1e-6)
            self.col[inb] = self.col[inb] * (1 - a[:, None]) + col * a[:, None]

    def per_side(self, fn_port, fn_stbd):
        """paint differently on the two sides (e.g. a CJK title whose character order runs from the nose on both sides):
        fn(where) gets the side mask"""
        fn_port(self.side <= 0); fn_stbd(self.side > 0)

    # ------------------------------------------------------------------ GPL source liveries
    def source_uv(self):
        """per texel: the UV of the same surface point in the ORIGINAL (pre-atlas) model, i.e. in the UV layout of the
        FlightGear / FlightAirMap source textures (triangles matched by their quantised vertex positions)"""
        if getattr(self, '_suv', None) is not None: return self._suv
        orig = sfom.load(os.path.join(common.ORIG, self.key + '.sfom'), textures=False)
        raw = self.m['raw']; h = self.h
        def qpos(mm, hh):
            q = hh['quant']; return np.round((mm['pos'] - np.array(q['pmin'])) / np.maximum(np.array(q['pscale']), 1e-12)).astype(np.int64)
        qa = qpos(self.m, h); qo = qpos(orig, orig['head'])
        key = lambda Q, I: [tuple(Q[I[t]].reshape(-1)) for t in range(len(I))]
        omap = {}
        for t, k in enumerate(key(qo, orig['idx'])): omap.setdefault(k, t)
        tris = np.unique(self._tri)
        amap = {}
        for t in tris:
            k = tuple(qa[self.m['idx'][t]].reshape(-1)); amap[t] = omap.get(k, -1)
        ot = np.array([amap[t] for t in self._tri]); okm = ot >= 0
        uv = np.zeros((len(self._tri), 2)); OU = orig['uv']; OI = orig['idx']
        uv[okm] = (OU[OI[ot[okm]]] * self._bary[okm][..., None]).sum(1)
        self._suv = (uv, okm)
        return self._suv

    def from_texture(self, img, where=None, keep_detail=False):
        """paint texels from a livery texture made for the source model's UV layout (e.g. a GPL FlightGear livery)"""
        uv, okm = self.source_uv()
        sel = okm if where is None else (okm & where)
        arr = np.asarray(img.convert('RGBA')).astype(np.float32) / 255
        smp = sample_bilinear(arr, uv[sel, 0] % 1.0, uv[sel, 1] % 1.0)
        a = smp[:, 3:4]
        self.col[sel] = self.col[sel] * (1 - a) + srgb_to_lin(smp[:, :3]) * a
        if not keep_detail: self.detail[sel] = np.where(a[:, 0] > 0.5, 1.0, self.detail[sel])
        return sel

    # ------------------------------------------------------------------ output
    def finish(self, white_detail=True):
        """apply skin detail, kept dark areas and windows; returns RGBA uint8 image (S x S)"""
        if self.plain_wing: self.col[self.wing_root()] = WING_SKIN_LIN   # plain wing skin over any stripe or belly colour
        col = self.col * self.detail[:, None]
        if self.plain_tip:
            # close-out round 4, fix round 2 (verifier finding 4): the brand's tips() colour (winglet art) on the outer wing of
            # a plain-tip type drew a dark-blue band and hook on the WJA 737-600; the wing next to it is the FG model's untextured
            # skin, which js/shaders/aircraft_real.js renders at linear 0.9 (whiteish zone-0 skin outside the fuselage)
            q = self.part == 'tip'; col[q] = WING_SKIN_LIN * self.detail[q, None]
        orig = srgb_to_lin(self.neutral)
        col = col * (1 - self.keep[:, None]) + orig * self.keep[:, None]
        glass = lin('#14181D')
        win = np.zeros_like(self.win) if self.cargo else self.win        # freighters: no cabin windows
        col = col * (1 - win[:, None]) + glass * win[:, None]
        S = self.S
        img = np.zeros((S * S, 4), np.float32)
        img[self.flat, :3] = lin_to_srgb(col); img[self.flat, 3] = 1 - 0.9 * win
        img = img.reshape(S, S, 4)
        img, _ = dilate_fill(img, self.ok, radius=max(8, S // 128))
        return Image.fromarray((np.clip(img, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA')


# ---------------------------------------------------------------------- text
def text_image(text, font_path, px=400, color='#000000', spacing=0.0, stretch=1.0, italic_shear=0.0, stroke=0, stroke_color=None, pad=0.06):
    """render a title as an RGBA image: `px` = cap height region, spacing = extra letter spacing (fraction of px),
    stretch = horizontal scale, italic_shear = slant (dx/dy)"""
    f = ImageFont.truetype(font_path, px)
    widths = [f.getlength(ch) for ch in text]
    total = sum(widths) + spacing * px * (len(text) - 1)
    asc, desc = f.getmetrics()
    W = int(total + 2 * pad * px + abs(italic_shear) * (asc + desc)) + 4; Hh = asc + desc + int(2 * pad * px)
    im = Image.new('L', (W, Hh), 0); d = ImageDraw.Draw(im)
    x = pad * px + (abs(italic_shear) * (asc + desc) if italic_shear < 0 else 0)
    for ch, w in zip(text, widths):
        d.text((x, pad * px), ch, font=f, fill=255, stroke_width=stroke, stroke_fill=255)
        x += w + spacing * px
    if italic_shear:
        im = im.transform(im.size, Image.AFFINE, (1, italic_shear, -italic_shear * Hh * 0.5, 0, 1, 0), Image.BICUBIC)
    bb = im.getbbox()
    if bb: im = im.crop((max(bb[0] - 4, 0), max(bb[1] - 4, 0), min(bb[2] + 4, im.size[0]), min(bb[3] + 4, im.size[1])))
    if stretch != 1.0: im = im.resize((max(1, int(im.size[0] * stretch)), im.size[1]), Image.LANCZOS)
    rgb = Image.new('RGBA', im.size, tuple(int(c * 255) for c in hex_rgb(color)) + (0,))
    rgb.putalpha(im)
    return rgb


def text_shaped(text, font_path, px=400, color='#000000', direction=None, pad=0.06, stretch=1.0, features=None):
    """render a title as one shaped run (libraqm: Arabic joining and right-to-left order, CJK) as an RGBA image cropped to
    the ink; direction 'rtl' for Arabic, None = automatic"""
    f = ImageFont.truetype(font_path, px, layout_engine=ImageFont.Layout.RAQM)
    bb = f.getbbox(text, direction=direction, features=features)
    W = int(bb[2] - bb[0] + 2 * pad * px) + 8; Hh = int(bb[3] - bb[1] + 2 * pad * px) + 8
    im = Image.new('L', (W, Hh), 0); d = ImageDraw.Draw(im)
    d.text((pad * px - bb[0] + 4, pad * px - bb[1] + 4), text, font=f, fill=255, direction=direction, features=features)
    b2 = im.getbbox()
    if b2: im = im.crop((max(b2[0] - 4, 0), max(b2[1] - 4, 0), min(b2[2] + 4, im.size[0]), min(b2[3] + 4, im.size[1])))
    if stretch != 1.0: im = im.resize((max(1, int(im.size[0] * stretch)), im.size[1]), Image.LANCZOS)
    rgb = Image.new('RGBA', im.size, tuple(int(c * 255) for c in hex_rgb(color)) + (0,))
    rgb.putalpha(im)
    return rgb


def svg_image(svg, height_px=1024):
    import cairosvg
    png = cairosvg.svg2png(bytestring=svg.encode(), output_height=height_px)
    return Image.open(io.BytesIO(png)).convert('RGBA')


def bake(code, model_path, type_key, S=2048):
    import liveries
    L = liveries.LIVERIES[code]
    c = Canvas(model_path, type_key, S)
    L['paint'](c)
    return c.finish(), c


if __name__ == '__main__':
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument('brand'); ap.add_argument('model'); ap.add_argument('--type'); ap.add_argument('--size', type=int, default=2048)
    ap.add_argument('--out', default='livery.webp'); ap.add_argument('--preview')
    a = ap.parse_args()
    img, c = bake(a.brand, a.model, a.type, a.size)
    img.save(a.out, 'WEBP', quality=90, method=6)
    print(a.out, os.path.getsize(a.out))
    if a.preview:
        import preview
        m, P = preview.load_for(a.model, a.type)
        preview.sheet(m, P, ['side', '34', 'stbd34', 'rear34'], img, 1000, 470, title=f'{a.brand} {a.type or ""}').save(a.preview)


def spline(ctrl, n=16, closed=False):
    """Catmull-Rom points through control points (for smooth outlines in design coordinates)"""
    P = np.asarray(ctrl, float)
    if closed: P = np.vstack([P[-1:], P, P[:2]])
    else: P = np.vstack([P[:1], P, P[-1:]])
    out = []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        for t in np.linspace(0, 1, n, endpoint=False):
            t2, t3 = t * t, t * t * t
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
    if not closed: out.append(P[-2])
    return [tuple(q) for q in out]
