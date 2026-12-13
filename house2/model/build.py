"""Build the house model:  python3 -I model/build.py [--zones a,b] [--out NAME]
-> out/NAME.glb (default house.glb) + out/NAME_meta.json (cameras of the reference images in world metres,
named views, sun, per-part triangle counts).  Each zone module model/zones/<zone>.py has build() -> [Part]."""
import importlib
import json
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
from model import frame  # noqa: E402
from model import swatch  # noqa: E402
from model.glb import GLB  # noqa: E402
from model import materials as _materials  # noqa: E402

MATERIALS = _materials.MATERIALS

ZONES = ['ground', 'pool', 'yard', 'planting', 'backdrop', 'house', 'roof_details']
# fit: how a view keeps its width on a narrow (portrait) screen - 'dolly' steps back, 'fov' widens (web/viewer/stage.js)
# sun: the view's own time of day {az, el} (degrees, az from +Y toward +X).  The photographs were taken at different
# times (two spring shoots and the winter aerial), so one sun cannot match them all: each view takes the sun of the
# images that show ITS side sunlit, as a photographer picks the hour per elevation.  The viewer applies it when the view
# is chosen and keeps it while the user orbits.  Measured (shadow fits, three independent sets): the front photos p01 /
# hero 328 / 44 (the west faces lit; the entry and the south walls in open shade; the south porch eave's shadow 3.25 m
# out on the walk); the rear video session (frames 130-138.5 s, 153.5-156.5 s) 48 / 61 (the +X and +Y faces lit, a
# 1.7 m eave band under the two-storey gutter); the rear photos p19-p26 ~321 / 40 (the pool-side walls in open shade).
VIEWS = {
    # positions ray-checked against the built model (out/tmp/viewcheck.py): clear of trees / structures, line of sight
    # the street front faces true N-NNE (world +Y points true S-SSW, from the measured suns, +-8 deg): no sun of the year
    # lights it high; the photographs (p01 / hero, 328 / 44) leave it in open shade with the west faces lit.  The named
    # views are showcase light, not a photo's: each takes the sun that lights its facade with real modelling (2026-12:
    # the share of the visible walls in direct sun and their mean cos, out/tmp/light_r2/litfrac.py).  front / entry /
    # aerial 255 / 34-38: the west faces, the diagonal entry porch and the north front in raking sun (front 48 %, entry
    # 35 %; 290 / 32 had lit 27 / 17 %) -- an early-summer-morning direction ~25 deg north of what the sun reaches at
    # that height, chosen for the picture.  2026-12-12 (round 6): 262 / 30 instead -- the video's same-day suns put world
    # +Y at true ~180 (their declinations agree within 0.5 deg there, 2.7 deg at 130 / 230), and at latitude ~37.4 a sun
    # at world 255 / 34-38 stands 4-8 deg north of the solstice path (unreachable); 262 / 30 lies on it (a June morning,
    # dec 23.5), lights the same faces (front 46 % at cos 0.60, entry 31 %, aerial 53 %: out/tmp/r6/light/litfrac.py)
    # and casts the shadows in the photographs' sense.
    # portrait: the composition for a screen taller than wide (stage.js setOrbit / frameDesign).  The 16:9 'dolly'
    # stepped x2.37 back on a 390 x 844 phone, 61 m out into the context crowns (front: leaves only) and to 184 m over the
    # backdrop forest (aerial: the house a fifth of the width, rows 0.45-0.54).  Ray-checked class maps
    # (out/tmp/r6/light/frame.py, fr_cmp2.png / fr_cmp3.png): front -- the house across the full width, foliage 19 %,
    # sky 28 %, lawn 39 %, a house wall on the axis at 27 m; aerial -- steeper (45 deg) and nearer, house + pool + yard
    # across 0.81 of the width, no sky
    # targets (round 6): OrbitControls' maxPolarAngle 0.497 pi (89.46 deg) clamps a view that looks UP at its target on
    # the first update (front was composed at 91.8, entry 93.0, rear 90.8: the eye jumped 1.0 / 0.65 / 0.34 m up the
    # moment the user touched it) -- the targets lowered so every named view starts inside the clamp (89.3-89.4 deg;
    # nav r2).  Front portrait (judge r2: house small, left wing cut): 2 m -X, 0.9 m lower, 3 m closer, fov 66 (house
    # 0.13 -> 0.17 of a 390 x 844 frame, out/tmp/r6/light/p2/fr_sheet.png); rear portrait: half the phone frame was sky
    # (0.33) -- target lowered to 2.2, fov 66 (sky 0.26, house 0.16 -> 0.19)
    'front': dict(label='Front', pos=(-38.0, -31.0, 2.2), target=(-16.8, -16.5, 1.95), fov=48, fit='dolly',
                  portrait=dict(pos=(-40.6, -31.4, 3.6), target=(-21.0, -16.5, 2.9), fov=66),
                  sun=dict(az=262.0, el=30.0)),
    'aerial': dict(label='Aerial', pos=(-58.0, -62.0, 38.0), target=(-12.0, -8.0, 2.0), fov=42, fit='dolly',
                   portrait=dict(pos=(-55.6, -59.1, 69.2), target=(-12.0, -8.0, 2.0), fov=60),
                   sun=dict(az=262.0, el=30.0)),
    # rear / pool 72 / 48: the pool-side (+Y) and +X walls lit at 39 % (cos 0.60 / 0.47); the video session's 48 / 61
    # lit them at grazing (cos 0.35-0.38), the rear photos' ~321 / 40 left them in open shade (2 %).  2026-12-12: 40 / 48
    # -- 72 stood 18 deg off the rear camera's back (a front-lit, flat facade: the columns' and bump-outs' shadows hidden
    # behind them); 40 is 50 deg off it, the facade still sunlit (rear 29 % of the walls, cos 0.45; pool 35 %, cos
    # 0.48), shadow edges 11.7 -> 12.2 / 6.9 -> 8.4 per 100 wall px; on the sun's path (a March / September afternoon,
    # dec ~2.5); 105 / 45, the other side, lies 12 deg north of the solstice path
    'rear': dict(label='Rear', pos=(11.9, -3.3, 3.6), target=(-3.1, -3.4, 3.43), fov=72,          # p21's vantage
                 portrait=dict(pos=(11.9, -3.3, 3.6), target=(-3.1, -3.4, 2.2), fov=66),
                 sun=dict(az=40.0, el=48.0)),
    'pool': dict(label='Pool', pos=(-4.2, 11.2, 1.6), target=(-1.75, -3.6, 1.2), fov=70,          # video frame 133.4 s
                 sun=dict(az=40.0, el=48.0)),
    'entry': dict(label='Entry', pos=(-26.3, -26.0, 1.65), target=(-18.8, -18.5, 1.52), fov=52,
                  sun=dict(az=262.0, el=30.0)),
    # play: p19's vantage over the chips (the old camera at (10, 10, 6) stood inside the plant belt's crowns), the sun
    # 36 deg off the camera's back so the frames and the swing set throw their shadows across the chips (47 % lit;
    # p19's own 324 / 41 stands right behind this camera: flat)
    'play': dict(label='Play area', pos=(12.8, 6.1, 4.1), target=(17.5, -3.5, 2.4), fov=62,
                 sun=dict(az=10.0, el=50.0)),
}
# The sun measured for each reference image, keyed like the meta's cameras: a photo-matched view shows the light it was
# taken in (shadow fits on eaves, columns, the umbrella, the swing set and tree trunks, +-3..8 deg).  overcast: no cast
# shadows in the image (the winter porch shots): the viewer lights it with the overcast sky instead of a sun (stage.js
# setOvercast, sky.js SKIES.overcast) and the next view's sun takes that away; az / el there: where the sun stands
# behind the clouds (the dome's faint brightening, looks/cover.js's form term) -- fixed, so the look does not depend on
# the view chosen before (the same shoot's 320 / 40).  ev: the image's own exposure factor (p23 is exposed 2.1 x
# brighter than p24: its open lawn 0.254 against the photo's 0.248, p24's paving 0.156 against 0.147, linear light).
_V = 'frames_all/frames/frame_%06dms.jpg'
SUNS = {
    # the front shoot, re-measured 2026-12-12 (round 6, out/tmp/r6/light/sundisp.py + pairtest.py): the light pattern
    # on the samples whose lit / shaded state the candidate suns predict differently (lit under >= 90 % of a grid,
    # shaded under <= 10 %), scored per material x facing class against the photo's own lit / shade midpoint, the
    # ground classes (flagstone, mulch, lawn, pavers) left out -- the planting casts no shadow in the model, so the
    # oaks' shade on the walk sides with any sun that shades it.  hero, az 325-340 x el 36-48: the azimuth peaks at 335
    # at every elevation (0.81; 329 / 44 0.54; the judge's 345 / 46 0.77 on a coarse grid against 330 / 42's 0.89);
    # the elevation is softer (39: 0.81, 41: 0.80, 42: 0.77, 45: 0.71; the coarse grid's best 42).  41: the rear shoot
    # (p19-p26) lies on declination -3 .. -5 at the measured orientation, 335 / 39 on -10, 335 / 41 on -8 (the front
    # is in shade in every listing photo: no edge pins its own day).  p01 does not discriminate (0.45-0.60 over the
    # whole grid): the same shoot's sun.  The roof shingle and the cream trim (A-only samples of 329 against 345: 82 /
    # 88 % read lit) side with the eastern sun.  The per-class consistency count (meas.py: predicted-lit samples that
    # read above the class's lit / shade midpoint) is split by class: hero's roof 80 % -> 82 % (345 / 46: 69 %), the
    # front walk 86 -> 83 % in hero, 63 -> 67 % in p01 (345 / 46: 82 / 80 %) -- the walk lies under the birches, whose
    # shade the ray-cast leaves out (crowns are no casters there), so the roof decides
    'photos/p01_768294.jpg': dict(az=335.0, el=41.0),
    'photos/hero_721b4a.jpg': dict(az=335.0, el=41.0),
    'photos/p18_150f57.jpg': dict(az=330.0, el=31.0),     # trunk shadows on the mound (~1 h after p19-p26)
    'photos/p19_1e145e.jpg': dict(az=324.0, el=41.0),     # swing-set apex / beam / tyre swing on the chips
    'photos/p20_f249da.jpg': dict(az=322.0, el=35.0),
    'photos/p21_160d78.jpg': dict(az=320.0, el=40.0),     # the rear facade in open shade
    # p22: umbrella shadow on the deck (321 / 40); re-measured 2026-12-12 by the disputed-sample test (sundisp.py,
    # az 305-337.5 x el 32-48): all classes 325 / 40 0.937 (320 0.874), without the ground classes 322.5-325 / 42-46
    # 0.854 -> 325 / 42 (0.912 / 0.853): the pool fixer saw the NE wall's shadow band on the deep floor too narrow
    'photos/p22_50e8b3.jpg': dict(az=325.0, el=42.0),
    # p26: re-measured 2026-12-12 (round 6, pool fixer's ledge shadow: 27 px photo vs 7 px render) by the disputed-sample
    # test (az 295-345 x el 30-50, ground / plants out, 31,845 disputed samples): 325-330 / 37.5-40 0.678-0.679 against
    # 317 / 40 ~0.61 and 320 / 40 0.633 -> 327 / 39 (p22, the same afternoon, 325 / 42)
    'photos/p26_cacb52.jpg': dict(az=327.0, el=39.0),
    'photos/p27_8c90d5.jpg': dict(az=320.0, el=40.0),     # the same shoot as p19-p26 (not fitted: no shadow edge)
    # leafless: the winter images (p23 / p24 overcast porch shots, the p28 / p29 aerials: the oaks and the orchard bare)
    # -- the crowns keep stage.js CAN.leafless 0.6 of their shade; sky 'haze': the aerials' milky sky as seen
    'photos/p23_e4717a.jpg': dict(overcast=True, ev=2.1, az=320.0, el=40.0, leafless=True),
    'photos/p24_5e2477.jpg': dict(overcast=True, az=320.0, el=40.0, leafless=True),
    # the winter aerials (re-measured 2026-12-05, out/tmp/light_r5/sun: the light pattern, AUC per material / facing
    # class, p29 7.5-10 / 35-40 (0.873; 345 / 37 0.80), p28 10-12.5 at 37.5-40 (0.74; 345 / 37 0.60); the cast shadow
    # of the two-storey hip on the lower roof east of it in p29 lies on the 10 / 37 edge, 345 / 37 puts it ~0.6 m east,
    # on lit shingle -- the old azimuth had p28's roofs shadowed where the photo shows them lit)
    'photos/p28_7ae0dd.jpg': dict(az=10.0, el=38.0, leafless=True, sky='haze'),
    'photos/p29_ddf5dc.jpg': dict(az=10.0, el=38.0, leafless=True, sky='haze'),
}
# the video frames by their time in the video (ms), over the frames that exist (`frames_all/frames`): a shot's sun
# covers every frame of its time window, whatever the step the registration used
# (re-measured 2026-12-05, out/tmp/light_r5/sun: the closed umbrella's shadow tip and its canopy's long axis ray-cast
# onto the deck through the registered frames, sd 0.1-0.5 deg over 3-5 frames a move; for the rear ground moves the
# light pattern itself -- per material and facing class, predicted-lit samples brighter than predicted-shaded ones (AUC)
# over the hard casters -- on 3-4 frames a move, independent of the umbrella)
# front moves (round 6 light): measured on the disputed samples (out/tmp/r6/light/sundisp.py, ground / plants
# excluded): v25000 30 / 60 (0.911; 40 / 60-65 0.874, 20 / 60 0.797), v15000 20-30 / 60 (0.814 / 0.811) -- was 33 / 59
# by analogy with the pool moves, never measured
_SESSIONS = [((14000, 16000), dict(az=30.0, el=60.0)), ((24000, 28300), dict(az=30.0, el=60.0)),   # front: in shade
             # pool top-down: tip 29.5 / 65.2 (5 frames), AUC 30 / 65; the pool's underwater shadow bands read shorter
             # than the render's because the water refracts them (x ~0.72 at el 65), not a different azimuth
             ((21500, 22800), dict(az=29.5, el=65.0)),
             ((123500, 126500), dict(az=26.5, el=66.0)),         # tip 26.0-26.6 / 65.7 (3 frames)
             ((139000, 141500), dict(az=27.0, el=67.0)),         # tip 27.2 / 66.5 (5 frames)
             # lawn: no tip in view; AUC 10-20 / 67.5-72.5 (0.815) with 28 / 66 on its plateau (0.80) -- the AUC's azimuth
             # sat within 6 deg and its elevation 8-14 deg high on the tip-measured moves; high orbit: not measured
             ((142000, 146000), dict(az=28.0, el=66.0)), ((157500, 160500), dict(az=28.0, el=66.0)),
             # rear ground moves: AUC peaks 50 / 60 (153.5-156.2 s: 0.909 over 45-55 / 57.5-60; 130-131.8 s: 60 / 62.5, a
             # flat ridge 50-80; 136-137.8 s: 40-50 / 55-60) with 48 / 61 inside every plateau, and the samples whose
             # light the two suns predict differently side with neither (v153500 / 154400-156200 / 136000 split): kept.
             # A sun behind the camera (300-330 / 40-50, "backlit") scores 0.29-0.77 and leaves every +X face in shade
             # where the frames show +X trim at 0.60 and +X shingle 0.23 (linear, predicted-lit) against 0.08 / 0.02 in
             # the predicted eave band under the two-storey gutter
             ((130000, 138500), dict(az=48.0, el=61.0)), ((153500, 156500), dict(az=48.0, el=61.0))]  # rear ground
# sky 'deep': the drone camera's sky as seen (sky.js SKIES.day.deep, fitted on v25000 / v153500 / v133400: a deeper
# blue, almost no brightening on the sun's side; v25000's sky read 1.42 x the frame's Y at B/R 2.7 against 4.7)
for (_t0, _t1), _s in _SESSIONS:
    for _ms in range(_t0, _t1 + 1, 100):
        SUNS[_V % _ms] = dict(_s, sky='deep')
# the default sun = the front view's (until 2026-12 one sun for every view, az 345 / el 50: the winter aerial's
# azimuth, which left the street front AND the pool-side walls in open shade)
SUN = dict(VIEWS['front']['sun'])
# photographs cast onto the model in the viewer (web/viewer/photo.js): registered camera, output file, the parts of
# the image never used (0..1 from the top-left: burnt-in titles and watermarks) and a weight
# `cut`: polygons (original pixels) painted in the key colour, which the viewer never uses: things that stand in front
# of the model's surfaces in the photograph (the oak's trunks before the rear walls).  `walls`: cast onto upright
# surfaces only (ground and roofs take the aerial alone: an eye-level camera is fitted on the walls, not the lawn).
KEY = (255, 0, 255)
OAK_P26 = [(1700, 613), (1740, 673), (1787, 733), (1827, 800), (1867, 867), (1920, 933), (1923, 1000), (1895, 1215), (2045, 1215), (2033, 1000), (2053, 913), (2083, 867), (2080, 820), (2100, 767), (2137, 720), (2127, 700), (2107, 660), (2123, 600), (2047, 600), (2013, 660), (2000, 720), (1993, 787), (1993, 867), (1987, 907), (1960, 867), (1920, 827), (1880, 773), (1843, 720), (1810, 660), (1787, 600), (1700, 600)]
PROJECTORS = [] and [
    dict(name='aerial', cam='photos/p30_b7b282.jpg', image='proj_aerial.jpg', masks=[], gain=1.0, clean_lawns=True),
    dict(name='front', cam='frames/seg002_053.jpg', image='proj_front.jpg', masks=[[0.0, 0.66, 1.0, 1.0]], gain=1.0, walls=True),
    dict(name='rear', cam='photos/p26_08c1ce.jpg', image='proj_rear.jpg', masks=[[0.0, 0.0, 0.24, 1.0]], gain=1.0, walls=True,
         cut=[OAK_P26]),
]


def clean_lawns(im, cam):
    """The aerial photograph shows the oak's bare branches over the lawns; cast onto the ground they would lie on the
    grass.  Inside the lawn outlines every pixel that is not grass-green is replaced by grass from nearby."""
    from PIL import Image, ImageDraw
    from scipy import ndimage
    from model.zones import site
    sys.path.insert(0, os.path.join(HERE, 'tools'))
    import cams as CAMS
    mask = Image.new('L', im.size, 0)
    d = ImageDraw.Draw(mask)
    for ring, holes in site.LAWNS:
        d.polygon([tuple(q) for q in CAMS.project(cam, np.array(ring, float))], fill=255)
    for ring, holes in site.LAWNS:
        for h in holes:
            d.polygon([tuple(q) for q in CAMS.project(cam, np.array(h, float))], fill=0)
    lawn = np.array(mask) > 0
    a = np.asarray(im, float)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    grass = (g > r * 1.10) & (g > b * 0.70) & (r + g + b < 520) & ~((b > 0.85 * g) & (g > 70))      # not the pool's water
    grass = ndimage.binary_erosion(grass, iterations=1)
    bad = lawn & ~grass
    bad = ndimage.binary_dilation(bad, iterations=2) & lawn
    good = lawn & ~bad
    if good.sum() < 1000:
        return im
    idx = ndimage.distance_transform_edt(~good, return_distances=False, return_indices=True)
    rng = np.random.default_rng(5)
    yy, xx = np.nonzero(bad)
    out = a.copy()
    for _ in range(3):                                  # nearest grass, jittered so that the fill keeps a grain
        jy = np.clip(idx[0][yy, xx] + rng.integers(-7, 8, len(yy)), 0, a.shape[0] - 1)
        jx = np.clip(idx[1][yy, xx] + rng.integers(-7, 8, len(yy)), 0, a.shape[1] - 1)
        ok = good[jy, jx]
        out[yy[ok], xx[ok]] = a[jy[ok], jx[ok]]
        yy, xx = yy[~ok], xx[~ok]
    out[yy, xx] = a[idx[0][yy, xx], idx[1][yy, xx]]
    soft = ndimage.gaussian_filter(out, sigma=(1.2, 1.2, 0))
    w = ndimage.gaussian_filter(bad.astype(float), 1.5)[..., None]
    out = out * (1 - w) + soft * w
    print('aerial: %.0f %% of the lawn pixels refilled' % (100.0 * bad.sum() / max(1, lawn.sum())))
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))


def projectors(cams):
    """Copy the projector photographs (masked parts blacked out) next to the model; returns the meta entries."""
    from PIL import Image, ImageDraw
    out = []
    for p in PROJECTORS:
        c = cams.get(p['cam'])
        src = os.path.join(HERE, 'refs', 'cache', p['cam'])
        if c is None or not os.path.exists(src):
            continue
        im = Image.open(src).convert('RGB')
        if False and p.get('clean_lawns'):
            im = clean_lawns(im, c)
        d = ImageDraw.Draw(im)
        for m in p['masks']:
            d.rectangle([m[0] * im.width, m[1] * im.height, m[2] * im.width, m[3] * im.height], fill=KEY)
        for poly in p.get('cut', []):
            d.polygon([tuple(q) for q in poly], fill=KEY, outline=KEY, width=9)
        im.save(os.path.join(HERE, 'out', p['image']), quality=90, subsampling=0)
        out.append(dict(name=p['name'], image=p['image'], masks=p['masks'], gain=p['gain'], walls=bool(p.get('walls')),
                        cam=dict(w=c['w'], h=c['h'], f=float(c['f']), cx=float(c.get('cx', c['w'] / 2)),
                                 cy=float(c.get('cy', c['h'] / 2)), k1=float(c.get('k1', 0.0) or 0.0),
                                 R=np.round(c['R'], 8).tolist(), C=np.round(c['C'], 4).tolist())))
    return out


def build(zones=None, out='house'):
    parts = []
    views = dict(VIEWS)
    for z in zones or ZONES:
        mod = importlib.import_module('model.zones.' + z)
        ps = mod.build()
        MATERIALS.update(getattr(mod, 'MATERIALS', {}))     # a zone's own materials (model/materials.py holds the shared ones)
        if zones:                                   # a test build: the zone's own views replace the house's
            views = dict(getattr(mod, 'VIEWS', views))
        parts += ps
        print('%-14s %3d parts %8d triangles' % (z, len(ps), sum(p.ntri for p in ps)))
    g = GLB()
    used = set()
    for p in parts:
        g.part(p, MATERIALS)
        used |= {m.mat for m in p.geo.meshes()}
    missing = sorted(used - set(MATERIALS))
    if missing:
        print('materials not in model/materials.py:', missing)
    os.makedirs(os.path.join(HERE, 'out'), exist_ok=True)
    n = g.write(os.path.join(HERE, 'out', out + '.glb'))
    vs = [m.V for p in parts for m in p.geo.meshes() if p.group == 'house'] or [m.V for p in parts for m in p.geo.meshes()]
    V = np.vstack(vs) if vs else np.zeros((1, 3))
    cams = {}
    wc = frame.world_cams()
    for k, c in wc.items():
        cams[k] = dict(w=c['w'], h=c['h'], f=c['f'], R=np.round(c['R'], 8).tolist(), C=np.round(c['C'], 4).tolist())
        if abs(c.get('cx', c['w'] / 2) - c['w'] / 2) > 0.5 or abs(c.get('cy', c['h'] / 2) - c['h'] / 2) > 0.5:
            cams[k].update(cx=float(c['cx']), cy=float(c['cy']))        # off-centre principal point (level-fitted photos)
    meta = dict(glb=out + '.glb', centre=[float(v) for v in (V.min(0) + V.max(0)) / 2], sun=SUN, views=views,
                suns={k: v for k, v in SUNS.items() if k in wc},
                start=next(iter(views)), cameras=cams, projectors=projectors(wc) if zones is None else [],
                swatches=swatch.make(wc, parts) if zones is None else {},     # patches cut from the photographs
                stats=dict(triangles=int(sum(p.ntri for p in parts)), bytes=n,
                           parts={p.name: p.ntri for p in parts}))
    meta['nav'] = importlib.import_module('model.nav').meta(parts, cams, views)     # the camera's free space: web/viewer/nav.js
    json.dump(meta, open(os.path.join(HERE, 'out', out + '_meta.json'), 'w'))
    print('wrote out/%s.glb  %d parts  %d triangles  %.2f MB' % (out, len(parts), meta['stats']['triangles'], n / 1e6))
    return parts


if __name__ == '__main__':
    a = sys.argv[1:]
    zones = a[a.index('--zones') + 1].split(',') if '--zones' in a else None
    build(zones, a[a.index('--out') + 1] if '--out' in a else 'house')
