"""The hangars and the United maintenance base of the 3-D landside asset (tools/blender/build_landside.py): Superbay, United MOC
with its two barrel-vault hangars, the AirTrain maintenance facility, and the shop / cargo buildings of the North Field.

Sources (every dimension carries its tag in the node extras):
  obs   roof shapes, heights and extents: USGS 3DEP lidar CA_CaliforniaGaps_3_B23 (2023, public domain), read in each building's own
        axis frame by landside_lidar_measure.py / landside_sections.py; footprints of the shops: OpenStreetMap (ODbL)
  obs   roof tones, door positions (lead-in lines, leaves, tail slots, header beams): NAIP 2024 (public domain), measured, not used as
        texture; tones are the image medians x NAIP_K, the NAIP-to-albedo factor of docs/research/buildings3d.md
  inf   door leaf widths and head heights, wall cladding and window strips (no public-domain elevation photographs)

Frames: every building is written in its axis frame (a along `u`, b along `v` = u turned from +x east towards +z south) about an origin
in the app world; heights above the local grade.
"""
import json
import math
import os

import numpy as np
from shapely import STRtree, affinity
from shapely.geometry import Point, Polygon, box
from shapely.ops import unary_union

from landside_mesh import MB, boxm, cap, orient_all, parapet, polys, rings_of, walls

HERE = os.path.dirname(os.path.abspath(__file__))
SECFILE = os.path.join(HERE, 'landside_sections.json')
SEC = json.load(open(SECFILE)) if os.path.exists(SECFILE) else dict(buildings={})
UP, DN = (0, 0, 1), (0, 0, -1)


class Ax:
    """axis frame (a, b) of a building -> its Blender-local XY."""

    def __init__(self, F, o, u):
        self.F, self.o = F, np.asarray(o, float)
        self.u = np.asarray(u, float) / np.linalg.norm(u); self.v = np.array([-self.u[1], self.u[0]])
        self.O = np.array(F.L(*self.o)); self.U = np.array([self.u[0], -self.u[1]]); self.V = np.array([self.v[0], -self.v[1]])

    def __call__(self, a, b): return tuple(self.O + self.U * a + self.V * b)

    def p(self, a, b, z): return (*(self.O + self.U * a + self.V * b), z)

    def rect(self, a0, a1, b0, b1): return orient_all(Polygon([self(a0, b0), self(a1, b0), self(a1, b1), self(a0, b1)]))

    def ab(self, X, Y):
        d = np.array([X, Y]) - self.O; return float(d @ self.U), float(d @ self.V)

    def world(self, a, b): return tuple(self.o + self.u * a + self.v * b)


def tri2(mb, pts, mat, want, uv):
    """a (possibly twisted) quad as two triangles facing `want`."""
    for t in ((0, 1, 2), (0, 2, 3)):
        mb.face_dir([pts[i] for i in t], mat, [uv[i] for i in t], want)


def slab(mb, A, a0, a1, b0, b1, z0, z1, mat, top=None, bottom=False, tile=(2.0, 2.0)):
    """box in the axis frame."""
    a0, a1 = min(a0, a1), max(a0, a1); b0, b1 = min(b0, b1), max(b0, b1)
    boxm(mb, A((a0 + a1) / 2, (b0 + b1) / 2), A.U, a1 - a0, b1 - b0, (z0, z1), mat, tile, True, bottom, top)


def vwall(mb, p, q, z0p, z1p, z0q, z1q, mat, want, tile=(2.0, 2.0), s0=0.0):
    """vertical quad from plan point p to q with its own z range at each end, facing `want` (plan vector)."""
    L = math.hypot(q[0] - p[0], q[1] - p[1])
    if L < 1e-3 or (z1p - z0p < 1e-3 and z1q - z0q < 1e-3): return
    mb.face_dir([(*p, z0p), (*q, z0q), (*q, z1q), (*p, z1p)], mat,
                [(s0 / tile[0], z0p / tile[1]), ((s0 + L) / tile[0], z0q / tile[1]), ((s0 + L) / tile[0], z1q / tile[1]), (s0 / tile[0], z1p / tile[1])],
                (want[0], want[1], 0.0))


def door_row(mb, p0, p1, n, head, leaf_w, tracks, mat='hangar_door', recessed=True, back=0.0, flat=False, z0=0.0):
    """a closed multi-leaf sliding door between the plan points p0 and p1 on a face with outward unit normal n: leaves of ~leaf_w on
    alternating tracks (`tracks` = offsets along n), the steps between them closed. recessed: jambs and lintel soffit run back from the
    face plane; else the ends close to the wall plane `back` (leaves standing in front of the wall). flat: one quad (LOD2), one texture
    repeat per leaf. -> number of leaves."""
    p0, p1, n = np.asarray(p0, float), np.asarray(p1, float), np.asarray(n, float)
    L = float(np.linalg.norm(p1 - p0)); d = (p1 - p0) / L; m = max(2, int(round(L / leaf_w)))
    if flat:
        o = n * (0.0 if recessed else max(tracks))                      # recessed: in the wall plane, so no open jambs
        mb.face_dir([(*(p0 + o), z0), (*(p1 + o), z0), (*(p1 + o), head), (*(p0 + o), head)], mat, [(0, 0), (m, 0), (m, 1), (0, 1)], (*n, 0))
        return m
    off = [tracks[i % len(tracks)] for i in range(m)]
    for i in range(m):
        A, B = p0 + d * (L * i / m) + n * off[i], p0 + d * (L * (i + 1) / m) + n * off[i]
        mb.face_dir([(*A, z0), (*B, z0), (*B, head), (*A, head)], mat, [(0, 0), (1, 0), (1, 1), (0, 1)], (*n, 0))
        if i + 1 < m and abs(off[i] - off[i + 1]) > 1e-3:
            A2 = p0 + d * (L * (i + 1) / m) + n * off[i + 1]; s = 1.0 if off[i] > off[i + 1] else -1.0
            mb.face_dir([(*B, z0), (*A2, z0), (*A2, head), (*B, head)], mat, [(0, 0), (.02, 0), (.02, 1), (0, 1)], (*(d * s), 0))
    for P, o, s in ((p0, off[0], 1.0), (p1, off[-1], -1.0)):
        base = 0.0 if recessed else back; s = s if recessed else -s
        q0, q1 = P + n * base, P + n * o
        mb.face_dir([(*q0, z0), (*q1, z0), (*q1, head), (*q0, head)], 'hangar_wall' if recessed else mat, [(0, 0), (.02, 0), (.02, 1), (0, 1)], (*(d * s), 0))
    lo = min(off)
    if recessed: mb.face_dir([(*p0, head), (*p1, head), (*(p1 + n * lo), head), (*(p0 + n * lo), head)], 'soffit', [(0, 0), (1, 0), (1, 1), (0, 1)], DN)
    return m


def band(mb, p0, p1, n, z0, z1, out, mat, tile=(3.0, 3.0), back=0.0):
    """a header / track beam: box standing `out` in front of the face, from the plane `back`."""
    p0, p1, n = np.asarray(p0, float), np.asarray(p1, float), np.asarray(n, float)
    L = float(np.linalg.norm(p1 - p0)); d = (p1 - p0) / L
    q = [p0 + n * back, p1 + n * back, p1 + n * out, p0 + n * out]
    for i, w in ((2, n), (1, d), (3, -d)):
        a, b = q[i], q[(i + 1) % 4]; vwall(mb, tuple(a), tuple(b), z0, z1, z0, z1, mat, w, tile)
    uv = [(0, 0), (L / tile[0], 0), (L / tile[0], 1), (0, 1)]
    mb.face_dir([(*x, z1) for x in q], mat, uv, UP); mb.face_dir([(*x, z0) for x in q], mat, uv, DN)


# ================================================================================================ Superbay
# roof in its axis frame (a = ESE along 117.7 deg, b = SSW), lidar, median |residual| 0.1 m on the ridge / valley lines
SB = dict(o=(-91.84, -862.40), u=(0.88523, 0.46515), a=(-85.3, 87.0), b=(-66.2, 71.9), spine=(-15.5, 16.4), floor=(-4.0, 5.5), z_spine=38.1, z_floor=34.2,
          ridge0=-57.1, period=17.13, n=8, hip=(-57.1, 62.8), tip_flat=(-83.0, 84.5), ridge=(28.15, 0.1385), valley=(27.05, -0.0135), z_end=26.15,
          panels=(-68.5, 70.5), soffit=25.6, door_head=24.0, door_w=66.0,
          pits=[(-3, 4, -55.5, -51.5), (-3, 4, -22, -15), (-3, 4, 20.5, 28), (-3, 4, 55, 61.5)], pit_floor=31.2, box=(0, 4.5, -10.5, -7, 36.5))


def sb_roof(a, b):
    """roof height of the folded cantilever plates at (a, b)."""
    D = max(0.0, a - SB['tip_flat'][0]) if a < 0 else max(0.0, SB['tip_flat'][1] - a)
    zr, zv = SB['ridge'][0] + SB['ridge'][1] * D, SB['valley'][0] + SB['valley'][1] * D
    k = min(SB['n'] - 1, max(0, round((b - SB['ridge0']) / SB['period'])))
    f = min(1.0, abs(b - (SB['ridge0'] + SB['period'] * k)) / (SB['period'] / 2))
    return zr + (zv - zr) * f


def _superbay_mesh(A, sh, lod):
    a0, a1 = SB['a']; b0, b1 = SB['b']; s0, s1 = SB['spine']; f0, f1 = SB['floor']; h0, h1 = SB['hip']; ZS, ZF, ZE, SO = SB['z_spine'], SB['z_floor'], SB['z_end'], SB['soffit']
    half = SB['period'] / 2
    bs = [b0] + [SB['ridge0'] + half * (i - 1) for i in range(2 * SB['n'] + 1)] + [b1]
    # the plates are twisted (the ridge rises 14 %, the valley is level): the same strips in every LOD, one strip in LOD2 was up to 2 m off
    sides = ((-1, [a0, SB['tip_flat'][0], SB['panels'][0], -51.0, -33.0, s0]), (1, [s1, 34.0, 52.0, SB['panels'][1], SB['tip_flat'][1], a1]))
    for sd, aa in sides:
        for i in range(len(aa) - 1):
            for j in range(len(bs) - 1):
                am = 0.5 * (aa[i] + aa[i + 1]); q = [(aa[i], bs[j]), (aa[i + 1], bs[j]), (aa[i + 1], bs[j + 1]), (aa[i], bs[j + 1])]
                mat = 'sb_panel' if am < SB['panels'][0] or am > SB['panels'][1] else 'hangar_roof'
                tri2(sh, [A.p(x, y, sb_roof(x, y)) for x, y in q], mat, UP, [(x / 6.0, y / 6.0) for x, y in q])
        e = aa[0] if sd < 0 else aa[-1]                                                      # tip eave: the fold's sawtooth on top, straight below
        for j in range(len(bs) - 1):
            vwall(sh, A(e, bs[j]), A(e, bs[j + 1]), SO, sb_roof(e, bs[j]), SO, sb_roof(e, bs[j + 1]), 'fascia', A.U * sd, (3.0, 3.0), bs[j])
        for be, w in ((b0, -1), (b1, 1)):
            for i in range(len(aa) - 1): vwall(sh, A(aa[i], be), A(aa[i + 1], be), SO, sb_roof(aa[i], be), SO, sb_roof(aa[i + 1], be), 'fascia', A.V * w, (3.0, 3.0), aa[i])
        # spine side wall above the plates
        es = s0 if sd < 0 else s1; zs = lambda b: ZS if h0 <= b <= h1 else ZE + (ZS - ZE) * ((b - b0) / (h0 - b0) if b < h0 else (b1 - b) / (b1 - h1))
        cuts = sorted(set(bs + [h0, h1]))
        for j in range(len(cuts) - 1):
            c, d = cuts[j], cuts[j + 1]; zc, zd = min(sb_roof(es, c) - 0.3, zs(c)), min(sb_roof(es, d) - 0.3, zs(d))
            vwall(sh, A(es, c), A(es, d), zc, zs(c), zd, zs(d), 'fascia', A.U * sd, (3.0, 3.0), c)
    # spine: a trough between two raised edges, its floor with the plant pits, hipped down to the plate level at both ends
    pr = [(s0, ZS), (f0, ZF), (f1, ZF), (s1, ZS)]
    for k in (0, 2):
        q = [(pr[k], h0), (pr[k + 1], h0), (pr[k + 1], h1), (pr[k], h1)]
        sh.face_dir([A.p(x[0], y, x[1]) for x, y in q], 'spine_roof', [(x[0] / 6, y / 6) for x, y in q], UP)
    fl = A.rect(f0, f1, h0, h1)
    if lod < 2:
        for a_, b_, c_, d_ in SB['pits']:
            R = A.rect(a_, b_, c_, d_); fl = fl.difference(R)
            r = rings_of(R)[0]
            for i in range(4): sh.quad_wall(r[(i + 1) % 4], r[i], SB['pit_floor'], ZF, SB['pit_floor'], ZF, 'fascia', 0, (3, 3))
            cap(sh, R, SB['pit_floor'], 'metal_dark', 6.0); slab(sh, A, a_ + 1.2, b_ - 1.2, c_ + .9, d_ - .9, SB['pit_floor'], 33.9, 'plant')
        x = SB['box']; slab(sh, A, x[0], x[1], x[2], x[3], ZF, x[4], 'plant')
    cap(sh, orient_all(fl), ZF, 'spine_roof', 6.0)
    for he, be in ((h0, b0), (h1, b1)):
        for k in range(3):
            q = [A.p(pr[k][0], he, pr[k][1]), A.p(pr[k + 1][0], he, pr[k + 1][1]), A.p(pr[k + 1][0], be, ZE), A.p(pr[k][0], be, ZE)]
            tri2(sh, q, 'spine_roof', UP, [(pr[k][0] / 6, 0), (pr[k + 1][0] / 6, 0), (pr[k + 1][0] / 6, 1.5), (pr[k][0] / 6, 1.5)])
        vwall(sh, A(s0, be), A(s1, be), SO, ZE, SO, ZE, 'fascia', A.V * (-1 if be < 0 else 1), (3.0, 3.0))
    cap(sh, A.rect(a0, a1, b0, b1), SO, 'soffit', 6.0, down=True)
    # walls under the roof: plain NNE / SSW ends with the office floors of the spine, the two door faces
    w0, w1, v0, v1 = a0 + 0.6, a1 - 0.6, b0 + 0.6, b1 - 0.6
    for be, w in ((v0, -1), (v1, 1)):
        for x0, x1, m, t in ((w0, s0, 'hangar_wall', (2.0, 2.0)), (s0, s1, 'spine_wall', (3.0, 3.6)), (s1, w1, 'hangar_wall', (2.0, 2.0))):
            vwall(sh, A(x0, be), A(x1, be), 0, SO, 0, SO, m, A.V * w, t)
    H, W, tm = SB['door_head'], SB['door_w'], 0.5 * (v0 + v1); leaves = []
    for ae, sd in ((w0, -1), (w1, 1)):
        n = A.U * sd; bays = [(tm - 1.0 - W, tm - 1.0), (tm + 1.0, tm + 1.0 + W)]
        for x0, x1 in ((v0, bays[0][0]), (bays[0][1], bays[1][0]), (bays[1][1], v1)): vwall(sh, A(ae, x0), A(ae, x1), 0, H, 0, H, 'hangar_wall', n)
        vwall(sh, A(ae, v0), A(ae, v1), H, SO, H, SO, 'hangar_wall', n)
        for x0, x1 in bays: leaves.append(door_row(sh, A(ae, x0), A(ae, x1), n, H, 8.25, (-0.35, -0.85), flat=lod == 2))
        if lod < 2: band(sh, A(ae, v0 + .2), A(ae, v1 - .2), n, H, SO - 0.25, 0.4, 'door_track')
        else: band(sh, A(ae, v0 + .2), A(ae, v1 - .2), n, H, SO - 0.25, 0.4, 'door_track')
    return leaves


def superbay():
    import landside_geom as LG
    dim, k = LG.dim, 'superbay'
    B = LG.Bldg(k, 'Superbay hangar (Bldg 1060)', *SB['o'], 'obs', ['sb_identity', 'sb_height_dof', 'sb_height_pub', 'sb_interior_h', 'sb_cantilever', 'sb_layout', 'sb_roof_bays_obs', 'sb_footprint', 'sb_bays'],
                dict(plan=dim([round(SB['a'][1] - SB['a'][0], 1), round(SB['b'][1] - SB['b'][0], 1)], 'obs', '3DEP lidar roof edges, m along / across the plates'),
                     spine_top=dim(SB['z_spine'], 'obs', '3DEP lidar; DOF 06-001451 135 ft is the red light on its mast'), spine_floor=dim(SB['z_floor'], 'obs', '3DEP lidar (trough between two raised edges)'),
                     ridges=dim([28.15, 37.5], 'obs', '3DEP lidar: plate ridges, tip and root'), valleys=dim([27.05, 26.15], 'obs', '3DEP lidar: plate valleys, tip and root (almost level)'),
                     bays=dim('8 x 17.13 m', 'obs', '3DEP lidar ridge spacing'), panels=dim('outer 16.5 m of both plates', 'obs', 'NAIP 2024: grey-blue roof panels at the tips'),
                     soffit=dim(SB['soffit'], 'inf', 'roof edge - 1.45 m'), door_head=dim(SB['door_head'], 'inf', 'soffit - 1.6 m header'), door_bays=dim(SB['door_w'], 'inf', 'two per face (four 747 bays [pub])')),
                inferred=['door faces WNW and ESE (the open sides of the cantilevers, 747 bays [pub])', '8 leaves of 8.25 m per bay on two tracks', 'flat soffit', 'office floors in the spine end faces'],
                unknown=['door head height', 'leaf division'], conflicts=['"140-ft roof" [pub] and DOF 135 ft against 38.1 m = 125 ft of roof in the lidar (the light stands on a mast)'],
                not_modelled=['roof ribs', 'the low annex on the SSW side (OSM way 586738087: drawn with the airport buildings)'])
    A = Ax(B.F, SB['o'], SB['u'])
    sh, cm, d0 = MB('sb_shell'), MB('sb_L2'), MB('sb_caps')
    leaves = _superbay_mesh(A, sh, 0); _superbay_mesh(A, cm, 2)
    half = SB['period'] / 2
    for i in range(2 * SB['n'] + 1):                                  # ridge and gutter flashings [obs NAIP: light lines]
        b = SB['ridge0'] + half * (i - 1)
        for x0, x1 in ((SB['a'][0], SB['spine'][0]), (SB['spine'][1], SB['a'][1])):
            if i % 2 == 0 and not SB['b'][0] + 1 < b < SB['b'][1] - 1: continue
            q = [(x0, b - .3), (x1, b - .3), (x1, b + .3), (x0, b + .3)]; dz = 0.05 if i % 2 else 0.12
            tri2(d0, [A.p(x, y, sb_roof(x, b) + dz) for x, y in q], 'coping', UP, [(x / 3, y / 3) for x, y in q])
    a_, b_ = A.ab(*B.F.L(*LG.LB[k]['dof'][0]['world'])); a_ = min(max(a_, SB['spine'][0] + 0.5), SB['spine'][1] - 0.5); b_ = min(max(b_, SB['hip'][0]), SB['hip'][1])
    zt = 135 * 0.3048
    zb = max(SB['z_floor'], SB['z_floor'] + (SB['z_spine'] - SB['z_floor']) * max((SB['floor'][0] - a_) / 11.5, (a_ - SB['floor'][1]) / 10.9))
    for mb in (sh, cm):
        boxm(mb, A(a_, b_), A.U, 0.25, 0.25, (zb - .2, zt - .4), 'steel', (1, 1)); boxm(mb, A(a_, b_), A.U, 0.5, 0.5, (zt - .4, zt), 'red_light', (1, 1), bottom=True)
    B.shells.append(LG.Part('sb_shell', sh, 'shell', 'obs', 'folded cantilever roofs, spine trough with plant pits, door faces with multi-leaf doors and track beam, end walls', ['sb_layout', 'sb_footprint', 'sb_bays'], B.dims))
    B.details[0].append(LG.Part('sb_caps', d0, 'detail', 'obs', 'ridge and gutter flashings (NAIP)', ['sb_roof_bays_obs'])); B.details[1].append(LG.Part('sb_caps', d0, 'detail', 'obs', 'ridge and gutter flashings (NAIP)', ['sb_roof_bays_obs']))
    B.coarse.append(LG.Part('sb_L2', cm, 'coarse', 'obs', 'Superbay (coarse)', ['sb_layout']))
    B.footprint_w = Polygon([A.world(x, y) for x, y in ((SB['a'][0], SB['b'][0]), (SB['a'][1], SB['b'][0]), (SB['a'][1], SB['b'][1]), (SB['a'][0], SB['b'][1]))]).buffer(0); B.top = zt
    fc = [[list(map(lambda q: round(q, 2), A.world(ae, y))) for y in (SB['b'][0] + .6, SB['b'][1] - .6)] for ae in (SB['a'][0] + .6, SB['a'][1] - .6)]
    B.anchors = dict(axis=dict(o=SB['o'], u=SB['u']), spine_top=SB['z_spine'], tip=28.15, soffit=SB['soffit'], door_head=SB['door_head'], door_faces_world=fc, leaves=leaves, red_light=[round(float(q), 2) for q in A.world(a_, b_)])
    return B


# ================================================================================================ United MOC + barrel vaults
MOC = dict(o=(-1611.80, -1925.60), u=(0.39359, 0.91929), a=(-114.3, 114.4), b=(-51.2, 46.6),
           roof=[(-114.3, 33.9), (-60.0, 36.0), (-16.0, 33.85), (-14.0, 33.1), (24.0, 33.05), (70.0, 35.05), (114.4, 33.0)],
           beam=dict(a=(-126.1, 123.7), b=(46.6, 50.8), z0=29.0, top=[(-126.1, 33.1), (-114.3, 33.1), (-60.0, 35.15), (-16.0, 33.2), (24.0, 33.0), (70.0, 35.0), (114.4, 33.0), (123.7, 33.6)]),
           boxes=[(-2.0, 18.3, -51.2, 34.0, 38.8), (-14.0, -2.0, -43.0, -38.0, 38.7), (4.5, 17.0, 42.0, 46.5, 37.3), (26.5, 34.0, 40.0, 46.4, 37.1), (-8.5, -3.0, 42.0, 46.4, 36.5), (-8.0, -5.0, 22.0, 31.0, 36.3)],
           bays=[(-113.6, -15.0), (20.0, 113.8)], leaf=11.5, vents=[(-70.2, -23.8, 1.4), (-35.5, -19.2, 1.1), (25.8, -11.8, 1.2), (45.7, 1.2, 1.2), (48.7, 33.5, 1.2)])
VLT = dict(o=(-1590.1, -1703.0), u=(0.39496, 0.91870), c=(-39.6, 39.3), half=29.7, b=(-30.8, 31.3), crown=15.45, R=42.0, header=(7.2, 8.3), slot_w=9.6, slot_top=14.6)


def vault_z(d):
    return VLT['crown'] - (VLT['R'] - math.sqrt(max(VLT['R'] ** 2 - d * d, 0.0)))


def _moc_mesh(A, sh, lod):
    a0, a1 = MOC['a']; b0, b1 = MOC['b']; R = MOC['roof']; zr = lambda a: float(np.interp(a, [p[0] for p in R], [p[1] for p in R]))
    for (x0, z0), (x1, z1) in zip(R[:-1], R[1:]):
        q = [(x0, b0), (x1, b0), (x1, b1), (x0, b1)]
        sh.face_dir([A.p(x, y, zr(x)) for x, y in q], 'moc_roof', [(x / 8, y / 8) for x, y in q], UP)
        for be, w in ((b0, -1), (b1, 1)): vwall(sh, A(x0, be), A(x1, be), 0, z0, 0, z1, 'moc_wall', A.V * w, s0=x0)
    for ae, w in ((a0, -1), (a1, 1)): vwall(sh, A(ae, b0), A(ae, b1), 0, zr(ae), 0, zr(ae), 'moc_wall', A.U * w)
    for x0, x1, y0, y1, z in MOC['boxes'][:1 if lod == 2 else None]:
        slab(sh, A, x0, x1, y0, y1, zr(0.5 * (x0 + x1)) - 1.0, z, 'moc_wall', 'moc_roof')
    # door track beam over the whole WSW face, 12 m past both corners, and the leaves on three tracks under it
    bm = MOC['beam']; T = bm['top']; Z0 = bm['z0']; y0, y1 = bm['b']
    for (x0, z0), (x1, z1) in zip(T[:-1], T[1:]):
        q = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]; zt = lambda x: z0 + (z1 - z0) * (x - x0) / (x1 - x0)
        sh.face_dir([A.p(x, y, zt(x)) for x, y in q], 'moc_roof', [(x / 8, y / 8) for x, y in q], UP)
        vwall(sh, A(x0, y1), A(x1, y1), Z0, z0, Z0, z1, 'moc_beam', A.V, (3, 3), x0)
        if x1 <= a0 + .1 or x0 >= a1 - .1: vwall(sh, A(x0, y0), A(x1, y0), Z0, z0, Z0, z1, 'moc_beam', -A.V, (3, 3), x0)
    for x, w, z in ((bm['a'][0], -1, T[0][1]), (bm['a'][1], 1, T[-1][1])): vwall(sh, A(x, y0), A(x, y1), Z0, z, Z0, z, 'moc_beam', A.U * w, (3, 3))
    cap(sh, A.rect(bm['a'][0], bm['a'][1], y0, y1), Z0, 'soffit', 6.0, down=True)
    for x in (bm['a'][0] + 0.9, bm['a'][1] - 0.9): slab(sh, A, x - .7, x + .7, y0 + .6, y0 + 2.0, 0, Z0, 'moc_beam')
    n = A.V; leaves = []
    for x0, x1 in MOC['bays']:
        leaves.append(door_row(sh, A(x0, y0), A(x1, y0), n, Z0, MOC['leaf'], (2.9, 1.9, 0.9), recessed=False, flat=False))
    # the office core between the two bays: window floors behind the beam
    vwall(sh, A(MOC['bays'][0][1], y0 + .04), A(MOC['bays'][1][0], y0 + .04), 0, Z0, 0, Z0, 'spine_wall', n, (3.0, 3.6))
    # clerestory openings under the NNW eave
    for i in range(20 if lod < 2 else 0):
        c = -45.0 + 4.55 * i; z = zr(a0) - 2.6
        vwall(sh, A(a0 - .03, c - 1.6), A(a0 - .03, c + 1.6), z, z + 1.3, z, z + 1.3, 'slot', -A.U, (3.0, 1.2))
    return leaves


def _vault_mesh(A, sh, lod):
    nseg = 14 if lod < 2 else 8; b0, b1 = VLT['b']; H = VLT['half']; z0h, z1h = VLT['header']; sw = VLT['slot_w'] / 2; leaves = []
    ds = np.linspace(-H, H, nseg + 1)
    for iv, c in enumerate(VLT['c']):
        mat = 'barrel_roof' if iv == 0 else 'barrel_roof_b'
        for d0, d1 in zip(ds[:-1], ds[1:]):
            q = [(c + d0, b0, vault_z(d0)), (c + d0, b1, vault_z(d0)), (c + d1, b1, vault_z(d1)), (c + d1, b0, vault_z(d1))]
            sh.face_dir([A.p(*p) for p in q], mat, [(p[1] / 4, p[0] / 4) for p in q], UP, True, 'vault%d' % iv)
            for be, w in ((b0, -1), (b1, 1)):                          # gable walls as vertical strips (no fan)
                vwall(sh, A(c + d0, be), A(c + d1, be), 0, vault_z(d0), 0, vault_z(d1), 'moc_wall', A.V * w, s0=d0 + H)
        for s in (-1, 1): vwall(sh, A(c + s * H, b0), A(c + s * H, b1), 0, vault_z(H), 0, vault_z(H), 'moc_wall', A.U * s)
        for be, w in ((b0, -1), (b1, 1)):
            n = A.V * w; X = c - H + 1.4, c + H - 1.4
            for x0, x1 in ((X[0], c - sw), (c + sw, X[1])):          # low doors either side of the tail slot, header / track beam on top
                leaves.append(door_row(sh, A(x0, be), A(x1, be), n, z0h, 6.1, (0.95, 0.5), recessed=False, flat=False))
                band(sh, A(x0, be), A(x1, be), n, z0h, z1h, 1.4, 'moc_beam')
            leaves.append(door_row(sh, A(c - sw, be), A(c + sw, be), n, VLT['slot_top'] - .5, 4.8, (0.6, 0.6), recessed=False, flat=False))    # tail doors
            band(sh, A(c - sw - .35, be), A(c + sw + .35, be), n, VLT['slot_top'] - .5, VLT['slot_top'], 1.1, 'moc_beam')
            for x in (c - sw - .35, c + sw): band(sh, A(x, be), A(x + .35, be), n, z1h, VLT['slot_top'] - .5, 1.1, 'moc_beam')
            for s in (-1, 1): slab(sh, A, c + s * (H - 1.4), c + s * (H + 1.0), be - w * 2.4, be + w * 1.5, 0, z1h + .1, 'moc_wall', 'moc_roof')   # end frames
    # the connector block between the vaults: low flat strips and a shallow gable
    a0, a1 = VLT['c'][0] + H, VLT['c'][1] - H; prof = [(a0, 3.9), (-5.6, 3.9), (-5.4, 6.5), (0.7, 8.4), (6.6, 6.5), (6.8, 3.9), (a1, 3.9)]
    for (x0, z0), (x1, z1) in zip(prof[:-1], prof[1:]):
        q = [(x0, b0), (x1, b0), (x1, b1 - .4), (x0, b1 - .4)]
        sh.face_dir([A.p(x, y, z0 if x == x0 else z1) for x, y in q], 'moc_roof', [(x / 8, y / 8) for x, y in q], (0, 0, 1) if x1 - x0 > .5 else (*(A.U * (1 if z0 > z1 else -1)), .01))
        for be, w in ((b0, -1), (b1 - .4, 1)): vwall(sh, A(x0, be), A(x1, be), 0, z0, 0, z1, 'moc_wall', A.V * w, s0=x0)
    return leaves


def moc():
    import landside_geom as LG
    dim, k = LG.dim, 'united_moc'
    B = LG.Bldg(k, 'United Airlines MOC: large hangar block + barrel-vault hangars', *MOC['o'], 'obs', ['moc_identity', 'moc_large_hangar', 'moc_large_hangar_h', 'moc_barrel_hangars', 'moc_other_dof'],
                dict(plan=dim('228.7 x 97.8 m; door beam 249.8 x 4.2 m on the WSW face', 'obs', 'OSM ways 23718611 on the 3DEP lidar'), roof=dim('two bays ridged at 36.0 / 35.05 m, eaves 33-34 m, core 38.8 m', 'obs', '3DEP lidar (DOF 117 / 132 / 116 ft within 1.6 m)'),
                     beam_soffit=dim(MOC['beam']['z0'], 'inf', 'leaf height seen obliquely in NAIP 2024, +-3 m'), leaves=dim('11.5 m', 'obs', 'NAIP 2024, leaf joints on the WSW face'),
                     vaults=dim(dict(crown=VLT['crown'], radius=VLT['R'], span=2 * VLT['half'], length=round(VLT['b'][1] - VLT['b'][0], 1)), 'obs', '3DEP lidar, OSM way 155793241; median residual 0.2 m'),
                     vault_doors=dim(dict(header=VLT['header'], tail_slot=[VLT['slot_w'], VLT['slot_top']]), 'obs', '3DEP lidar: track beam 8.3 m, raised tail doors 14.6 m; lead-in lines to both ends in NAIP 2024')),
                inferred=['corrugated metal walls', 'office floors in the core between the bays', 'doors shown closed (some stand open in NAIP 2024)', 'leaf width 6.1 m at the vaults'], unknown=['door head heights'],
                not_modelled=['ground tracks', 'small vents of the roof'])
    A, V = Ax(B.F, MOC['o'], MOC['u']), Ax(B.F, VLT['o'], VLT['u'])
    s1, s2, cm, det = MB('moc_large'), MB('moc_vaults'), MB('moc_L2'), MB('moc_ribs')
    l1 = _moc_mesh(A, s1, 0); l2 = _vault_mesh(V, s2, 0); _moc_mesh(A, cm, 2); _vault_mesh(V, cm, 2)
    for x, y, h in MOC['vents']: slab(det, A, x - 1.2, x + 1.2, y - 1.2, y + 1.2, 32.5, float(np.interp(x, [p[0] for p in MOC['roof']], [p[1] for p in MOC['roof']])) + h, 'coping')
    for c in VLT['c']:                                                # transverse ribs of the vault roofs [obs NAIP: light lines, ~6.6 m apart]
        ds = np.linspace(-VLT['half'] + .3, VLT['half'] - .3, 13)
        for i in range(9):
            y = -27.0 + 6.75 * i
            for d0, d1 in zip(ds[:-1], ds[1:]):
                q = [(d0, y - .18), (d0, y + .18), (d1, y + .18), (d1, y - .18)]
                det.face_dir([V.p(c + d, w, vault_z(d) + 0.10) for d, w in q], 'coping', [(0, 0), (.2, 0), (.2, 1), (0, 1)], UP)
    B.shells += [LG.Part('moc_large', s1, 'shell', 'obs', 'large hangar block with the WSW door front', ['moc_large_hangar', 'moc_large_hangar_h'], B.dims), LG.Part('moc_vaults', s2, 'shell', 'obs', 'two barrel-vault hangars with doors in both ends, connector block', ['moc_barrel_hangars'])]
    B.details[0].append(LG.Part('moc_ribs', det, 'detail', 'obs', 'vault ribs and roof vents (NAIP / lidar)', ['moc_barrel_hangars'])); B.details[1].append(LG.Part('moc_ribs', det, 'detail', 'obs', 'vault ribs and roof vents', ['moc_barrel_hangars']))
    B.coarse.append(LG.Part('moc_L2', cm, 'coarse', 'obs', 'MOC and vault hangars (coarse)', ['moc_large_hangar']))
    Q = lambda X, a, b: Polygon([X.world(a[0], b[0]), X.world(a[1], b[0]), X.world(a[1], b[1]), X.world(a[0], b[1])])
    H = VLT['half'] + 1.0
    B.footprint_w = unary_union([Q(A, MOC['a'], MOC['b']), Q(A, MOC['beam']['a'], MOC['beam']['b']), Q(V, (VLT['c'][0] - H, VLT['c'][1] + H), (VLT['b'][0] - 1.5, VLT['b'][1] + 1.5))]).buffer(0.01).buffer(-0.01); B.top = 38.8
    B.anchors = dict(axis=dict(o=MOC['o'], u=MOC['u']), door_face_world=[[round(q, 2) for q in A.world(x, MOC['b'][1])] for x in MOC['a']], leaves=l1, vault_axis=dict(o=VLT['o'], u=VLT['u']), vault_leaves=l2, top=38.8, crown=VLT['crown'])
    return B


# ================================================================================================ buildings from measured roof sections
SAW = dict(way='43677953', a=(-111.3, -4.0), b=(-8.0, 63.0), period=12.25, peak0=-111.2, rise=2.9, lo=11.7, hi=15.4)   # Building 15: nine north-light rows [obs lidar]
UNITS = {
    # key: (name, wall material, office rule (h above which a section wears window floors), doors in the building's axis frame)
    'at_facility': dict(name='AirTrain maintenance facility', wall='shop_wall', portals=True),
    'ual_b84': dict(name='United maintenance base, Building 84 (shops)', wall='shop_wall'),
    'ual_b15': dict(name='United maintenance base, Building 15 (hangars and shops)', wall='shop_wall', office=lambda a, b, h: b > 55 and h > 15, saw=SAW,
                    # b of the ENE face, a range, head, leaf width: hangar sections that face the apron (aircraft parked nose-in, NAIP 2024)
                    doors=[(-60.0, -177.5, -128.5, 13.5, 8.2), (-62.9, -125.0, -81.0, 13.5, 8.8), (-55.8, -76.0, -1.0, 9.6, 8.3), (-86.0, 4.0, 61.5, 16.5, 9.6)]),
    'ual_b68': dict(name='United maintenance base, Building 68', wall='shop_wall'),
    'ual_techops': dict(name='United Technical Operations offices', wall='office_wall'),
    'ual_test_cells': dict(name='United engine test cells', wall='concrete'),
    'ual_shops_n': dict(name='United maintenance base, north shops', wall='shop_wall'),
    'ual_shops_w': dict(name='United maintenance base, west shops', wall='shop_wall'),
    'nf_cargo': dict(name='North Field cargo building', wall='shop_wall', docks=True),
    'nf_cargo_e': dict(name='North Field cargo building (east)', wall='shop_wall', docks=True, fill=True),
    'uscg': dict(name='Coast Guard Air Station hangar', wall='shop_wall'),
}
WTILE = {'shop_wall': (12.0, 6.0), 'office_wall': (3.0, 3.6), 'spine_wall': (3.0, 3.6), 'concrete': (4.0, 4.0)}


def _absorb(S, full):
    """strips narrower than 1.6 m (the offset between the OSM outline and the lidar edge) and parts of the outline without a section go to the
    neighbour with the longest shared border. S: [polygon], full: the outline -> [polygon or None]"""
    width = lambda g: 2.0 * g.area / max(g.length, 1e-6); keep = [g if width(g) >= 1.6 else None for g in S]
    rest = [g for g in S if width(g) < 1.6]; have = unary_union([g for g in S if g is not None]).buffer(0.02, join_style=2)
    rest += [g for g in polys(full.difference(have)) if g.area > 0.5]
    for g in sorted(rest, key=lambda q: -q.area):
        z = g.buffer(0.12, join_style=2); i = max((i for i, k in enumerate(keep) if k is not None), key=lambda i: keep[i].intersection(z).area)
        keep[i] = unary_union([keep[i].buffer(0.03, join_style=2), g.buffer(0.03, join_style=2)]).buffer(-0.03, join_style=2)
    for i, k in enumerate(keep):      # no overlaps, nothing outside the outline
        if k is not None: keep[i] = _largest(k.intersection(full).difference(unary_union([q for q in keep[:i] if q is not None])))
    return [None if k is None else orient_all(k) for k in keep]


def _largest(g):
    return max(polys(g), key=lambda p: p.area) if polys(g) else None


def _pieces(part, F, spec):
    """-> [(polygon local, height function, flat height or None, parapet, tone, office)] tiling the footprint."""
    o = np.array(part['origin']); u = np.array(part['axis']); v = np.array([-u[1], u[0]]); A = Ax(F, o, u); out = []
    saw = spec.get('saw') if spec.get('saw') and spec['saw']['way'] == part['way'] else None
    cut = A.rect(saw['a'][0], saw['a'][1], saw['b'][0], saw['b'][1]) if saw else None
    whole = [F.poly(Polygon(s['poly'], s.get('holes') or []).buffer(0)) for s in part['sections']]
    if spec.get('fill'):
        import landside_geom as LG
        whole = _absorb(whole, F.poly(Polygon(LG.AT.OSM[part['way']]['pts']).buffer(0)))
    for s, P in zip(part['sections'], whole):
        if P is None: continue
        if cut is not None: P = orient_all(P.difference(cut).buffer(-0.05, join_style=2).buffer(0.05, join_style=2))
        h = s['h']; sl = s['slope']; m = math.hypot(*sl); tone = 'roof_t%d' % s.get('tone', 0)
        tilted = m > 0.012 and m < 0.35 and s['area'] > 250 and s['rms'] < 0.9
        for p in polys(P):
            if p.area < 10: continue
            ca, cb = A.ab(*p.centroid.coords[0]); wa, wb = A.ab(*p.representative_point().coords[0])
            zf = (lambda X, Y, h=h, ca=ca, cb=cb, sl=sl: h + float(np.clip((A.ab(X, Y)[0] - ca) * sl[0] + (A.ab(X, Y)[1] - cb) * sl[1], -4.0, 4.0))) if tilted else (lambda X, Y, h=h: h)
            out.append(dict(P=p, zf=zf, h=h, flat=not tilted, par=s['parapet'], tone=tone, office=bool(spec.get('office') and spec['office'](wa, wb, h))))
    if saw is not None:
        def zs(X, Y):
            t = (A.ab(X, Y)[0] - saw['peak0']) % saw['period']; r = saw['period'] - saw['rise']
            return saw['hi'] - (saw['hi'] - saw['lo']) * t / r if t <= r else saw['lo'] + (saw['hi'] - saw['lo']) * (t - r) / saw['rise']
        k = 0; a = saw['a'][0]
        cuts = [saw['a'][0]]
        while True:
            pk = saw['peak0'] + saw['period'] * k; vl = pk + saw['period'] - saw['rise']
            for c in (pk, vl):
                if saw['a'][0] + .2 < c < saw['a'][1] - .2: cuts.append(c)
            k += 1
            if pk > saw['a'][1]: break
        cuts.append(saw['a'][1])
        for c0, c1 in zip(cuts[:-1], cuts[1:]):
            north = zs(*A(c0 + .01, 0)) < zs(*A(c1 - .01, 0))
            z0, z1 = zs(*A(c0 + .01, 0)), zs(*A(c1 - .01, 0))
            out.append(dict(P=A.rect(c0, c1, saw['b'][0], saw['b'][1]), zf=(lambda X, Y, c0=c0, c1=c1, z0=z0, z1=z1: z0 + (z1 - z0) * min(1, max(0, (A.ab(X, Y)[0] - c0) / (c1 - c0)))), h=0.5 * (z0 + z1), flat=False,
                            par=0.0, tone='glass_north' if north else 'roof_t2', office=False, saw=True))
    return A, out


def _piece_walls(mb, PC, wall, lod, tile=2.0):
    """outer walls of every section, only where it stands above its neighbour (0.3 m overlap), down to the ground at the outline."""
    tree = STRtree([p['P'] for p in PC])
    for ip, p in enumerate(PC):
        top = lambda X, Y, p=p: p['zf'](X, Y) + (p['lip'] if p.get('lip') else 0.0)
        mat = 'spine_wall' if p['office'] else wall; tl = WTILE.get(mat, (2.0, 2.0))
        for ring in rings_of(p['P']):
            s = 0.0
            for i in range(len(ring)):
                a, b = np.array(ring[i]), np.array(ring[(i + 1) % len(ring)]); L = float(np.hypot(*(b - a)))
                if L < 0.05: continue
                d = (b - a) / L; n = np.array([d[1], -d[0]]); m = max(1, int(math.ceil(L / (2.5 if lod < 2 else 5.0)))); runs = []
                for j in range(m):
                    q = a + d * (L * (j + .5) / m) + n * 0.45; hit = [t for t in tree.query(Point(*q), predicate='within') if t != ip]
                    z = max((PC[t]['zf'](*q) for t in hit), default=0.0); z = 0.0 if not hit else max(0.0, z - 0.3); key = hit[0] if hit else -1
                    if runs and runs[-1][2] == key: runs[-1][1] = j + 1
                    else: runs.append([j, j + 1, key])
                for j0, j1, key in runs:
                    A_, B_ = a + d * (L * j0 / m), a + d * (L * j1 / m); f = (lambda q: max(0.0, PC[key]['zf'](*q) - 0.3)) if key >= 0 else (lambda q: 0.0)
                    zA, zB, tA, tB = f(A_ + n * .02), f(B_ + n * .02), top(*A_), top(*B_)
                    if tA - zA < 0.02 and tB - zB < 0.02: continue
                    zA, zB = min(zA, tA), min(zB, tB)
                    vwall(mb, tuple(A_), tuple(B_), zA, tA, zB, tB, mat, n, tl, s + L * j0 / m)
                s += L


def section_unit(key):
    import landside_geom as LG
    dim = LG.dim; U = SEC['buildings'][key]; spec = UNITS[key]; o = U['parts'][0]['origin']
    fit = max(p['fit']['median_abs_m'] for p in U['parts'])
    B = LG.Bldg(key, spec['name'], o[0], o[1], 'obs', ['osm_%s' % p['way'] for p in U['parts']],
                dict(footprint=dim('OSM way ' + ' / '.join(p['way'] for p in U['parts']), 'obs', 'OpenStreetMap, ODbL'),
                     roof=dim('%d roof sections, %.1f-%.1f m above grade' % (sum(len(p['sections']) for p in U['parts']), min(s['h'] for p in U['parts'] for s in p['sections']), max(s['h'] for p in U['parts'] for s in p['sections'])), 'obs',
                              '3DEP lidar, median |residual| %.2f m' % fit), tones=dim('roof tones per section', 'obs', 'NAIP 2024 medians')),
                inferred=['wall cladding and window strips'] + (['door leaves and head heights (openings face parked aircraft in NAIP 2024)'] if spec.get('doors') else []) + (['dock doors'] if spec.get('docks') else []),
                not_modelled=['pipes, ducts and small vents below 3 m2'])
    F = B.F; sh, cm, d0, d1 = MB(key + '_shell'), MB(key + '_L2'), MB(key + '_plant'), MB(key + '_plant1'); anchors = dict(parts=[], doors=[], portals=[])
    for part in U['parts']:
        A, PC = _pieces(part, F, spec)
        for p in PC: p['lip'] = float(np.clip(p['par'], 0.3, 1.2)) if p['flat'] and p['par'] >= 0.25 and p['P'].area > 200 and not p.get('saw') else 0.0
        _piece_walls(sh, PC, spec['wall'], 0)
        for p in PC:
            if p['lip']: parapet(sh, p['P'], p['h'], p['h'] + p['lip'], 'coping', 0.35, p['tone'], deck_tile=8.0)
            else: cap(sh, p['P'], p['h'], p['tone'], 8.0 if not p.get('saw') else (6.0, 3.0), zf=None if p['flat'] else p['zf'])
        # LOD2: the same sections without parapet lips (outlines simplified one by one, or small sections left out, open slots between neighbours)
        C2 = [dict(p, lip=0.0) for p in PC]
        _piece_walls(cm, C2, spec['wall'], 2)
        for p in C2: cap(cm, p['P'], p['h'], p['tone'], 8.0, zf=None if p['flat'] else p['zf'])
        full = F.poly(Polygon(LG.AT.OSM[part['way']]['pts']).buffer(0)) if part['way'] in LG.AT.OSM else unary_union([p['P'] for p in PC])
        for x in part['plant']:
            if x['h'] != x['h'] or x['h'] - x['base'] < 0.8: continue
            ar = x['size'][0] * x['size'][1]; c = F.L(*x['c']); z0 = x['base'] - 0.4
            if spec.get('saw') and part['way'] == SAW['way'] and SAW['a'][0] < A.ab(*c)[0] < SAW['a'][1] and SAW['b'][0] < A.ab(*c)[1] < SAW['b'][1]:
                if x['h'] < SAW['hi'] + 0.7: continue            # (a sawtooth crest, not plant)
                z0 = SAW['lo']
            for mb, lim in ((d0, 0), (d1, 25), (cm, 90)):
                if ar >= lim: boxm(mb, c, A.U, x['size'][0], x['size'][1], (z0, x['h']), 'plant', (3, 3))
        for db, x0, x1, head, lw in (spec.get('doors') or []) if part is U['parts'][0] else []:
            for mb, lod in ((sh, 0), (cm, 2)):
                n = A.V * -1.0; m = door_row(mb, A(x0, db), A(x1, db), n, head, lw, (0.9, 0.45), recessed=False, flat=False); band(mb, A(x0 - .5, db), A(x1 + .5, db), n, head, head + 1.3, 1.25, 'door_track')
            anchors['doors'].append(dict(face=[[round(q, 2) for q in A.world(x, db)] for x in (x0, x1)], head=head, leaves=m))
        if spec.get('portals'):      # parts of their own, named _portal: the keep-out clip of the guideway leaves them (it cuts the wall behind them open)
            p0, p2 = MB(key + '_portal'), MB(key + '_portal_L2'); anchors['portals'] = facility_portals(F, p0, p2); note = 'track portals: dark panels in frames [inf]'
            B.shells.append(LG.Part(key + '_portal', p0, 'shell', 'obs', note, B.spec)); B.coarse.append(LG.Part(key + '_portal_L2', p2, 'coarse', 'obs', note, B.spec))
        if spec.get('docks'): anchors['docks'] = anchors.get('docks', 0) + dock_doors(F, PC, full, sh)
        anchors['parts'].append(dict(way=part['way'], area=part['area'], h=max(s['h'] for s in part['sections'])))
        B.footprint_w = Polygon(LG.AT.OSM[part['way']]['pts']).buffer(0) if B.footprint_w is None else unary_union([B.footprint_w, Polygon(LG.AT.OSM[part['way']]['pts']).buffer(0)])
    B.shells.append(LG.Part(key + '_shell', sh, 'shell', 'obs', 'roof sections and walls' + (', hangar doors' if spec.get('doors') else ''), B.spec, B.dims))
    if not d0.empty(): B.details[0].append(LG.Part(key + '_plant', d0, 'detail', 'obs', 'roof plant (lidar boxes)', B.spec))
    if not d1.empty(): B.details[1].append(LG.Part(key + '_plant', d1, 'detail', 'obs', 'roof plant (boxes of 25 m2 and more)', B.spec))
    B.coarse.append(LG.Part(key + '_L2', cm, 'coarse', 'obs', spec['name'] + ' (coarse)', B.spec))
    B.top = max([s['h'] for p in U['parts'] for s in p['sections']] + [x['h'] for p in U['parts'] for x in p['plant'] if x['h'] == x['h']])
    B.anchors = anchors
    return B


# the yard tracks run into the maintenance facility through its north wall (OSM building passages); deck level there from the lidar
PORTAL_WAYS = ('823277497', '823277496', '823277495', '411477430', '823277494')
PORTAL_W, PORTAL_CLEAR_H = 3.4, 4.9        # train 2.8 m wide, 3.8 m above the deck [pub Innovia 100]; opening inf


def facility_portals(F, sh, cm):
    import landside_geom as LG
    AT = LG.AT; out = []; lev = AT.OBS['guideway']['tracks']
    for w in PORTAL_WAYS:
        p, q = np.array(AT.OSM[w]['pts'][0], float), np.array(AT.OSM[w]['pts'][1], float); d = (q - p) / np.linalg.norm(q - p)
        near = sorted((math.hypot(r[0] - p[0], r[1] - p[1]), r[2]) for t in lev.values() for r in (t if isinstance(t, list) else t['pts']) if math.hypot(r[0] - p[0], r[1] - p[1]) < 14 and r[2] > 5)
        z = float(np.median([r[1] for r in near[:2]])) if near else 8.5
        P = np.array(F.L(*p)); n = -np.array([d[0], -d[1]]); t = np.array([n[1], -n[0]]); hw = PORTAL_W / 2; z0, z1 = z - 0.9, z + PORTAL_CLEAR_H
        for mb in (sh, cm):
            a, b = P - t * hw, P + t * hw
            mb.face_dir([(*(a - n * .25), z0), (*(b - n * .25), z0), (*(b - n * .25), z1), (*(a - n * .25), z1)], 'interior', [(0, 0), (1, 0), (1, 1), (0, 1)], (*n, 0))
            band(mb, a - t * .25, b + t * .25, n, z1, z1 + .5, 0.4, 'door_track', back=-.25); band(mb, a - t * .25, a, n, z + .08, z1, 0.4, 'concrete', back=-.25); band(mb, b, b + t * .25, n, z + .08, z1, 0.4, 'concrete', back=-.25)
        out.append(dict(way=w, at=[round(float(p[0]), 2), round(float(p[1]), 2)], deck=round(z, 2)))
    return out


def dock_doors(F, PC, full, sh):
    """truck dock doors 3.0 x 3.4 m every 6 m along the long outer faces of a cargo building [inf]."""
    n_ = 0
    for ring in [rings_of(g)[0] for g in polys(orient_all(full.simplify(0.3)))]:
        for i in range(len(ring)):
            a, b = np.array(ring[i]), np.array(ring[(i + 1) % len(ring)]); L = float(np.hypot(*(b - a)))
            if L < 45: continue
            d = (b - a) / L; n = np.array([d[1], -d[0]]); m = int((L - 8) // 6)
            for j in range(m):
                c = a + d * (4 + (L - 8) * (j + .5) / m) + n * 0.06; p, q = c - d * 1.5, c + d * 1.5
                sh.face_dir([(*p, 1.1), (*q, 1.1), (*q, 4.5), (*p, 4.5)], 'dock_door', [(0, 0), (1, 0), (1, 1), (0, 1)], (*n, 0)); n_ += 1
    return n_


def builders():
    return [('superbay', superbay), ('united_moc', moc)] + [(k, (lambda k=k: section_unit(k))) for k in UNITS if k in SEC['buildings']]


def facility_clip():
    """the guideway ends 0.4 m inside the facility's wall."""
    import landside_geom as LG
    return Polygon(LG.AT.OSM['155878480']['pts']).buffer(-0.4, join_style=2)
