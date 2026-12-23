# The ground at close range

What the ground does when the camera stands a metre or two above it: turf, asphalt, concrete, tyre rubber, worn paint and
low sun. Files: `js/shaders/ground_close.js` (GLSL chunk `sha_ground_close`, grass blade program), `js/world/ground_close.js`
(textures, blades, uniforms), hooks in `js/shaders/ground.js` (`#ifdef SHA_GD`) and `js/world/ground.js`.

## How it is switched

| Tier | Ground tiles of the aerodrome | Grass blades |
|---|---|---|
| ultra, high | program `groundD` (the ground shader compiled with `SHA_GD`) | yes, when the camera is at most 11 m above the ground |
| medium | `groundD` | no |
| low, version for Claude | program `ground`, as before | no |

Tiles outside the aerodrome keep the program `ground` on every tier. `?close=0` switches everything off (comparisons).
In the page: `SHA.world.ground.close` = `{items, inAero, mesh, textures, finish()}` or `null`; `SHA.world.groundU.uGdK` = `[detail, rubber,
grazing light, pavement sheen]`, all 1 once the textures are there; `SHA.world.ground.close.mesh.on = false` hides the blades; `.mesh.stats` = cells and
blades of the last frame.

The textures are baked in slices of about 5 ms per frame (a tenth of a slow frame) after the start, a few of them longer (20-80 ms in node) (about 1.5-2 s of work in total on one core of the test
machine); until then the ground has no grain, seams keep their place and the rubber is missing. `finish()` does the rest at once;
with `window.SHA_FILM.on` the first frame does that by itself, so a film never shows a half-made ground.

The ground program uses 15 of the 16 texture units that iPhones allow and `js/gl.js` enforces: keep the last one free; a new picture goes into a layer of
`uGdTex` or replaces another. The painted lines (`caacDecal`) include the same chunk since 2026-12-23 and use 9.

## Needed in js/live/markings.js

The paint hook draws its own rubber (`rub`), which was made for distance and is coarse close up. When the ground is compiled with `SHA_GD`
the rubber of this package takes its place, so the hook's must be off there. After the line `rub = clamp(rub * 0.85, 0.0, 0.7) * paved;`:

```glsl
#ifdef SHA_GD
    rub = 0.0;   // js/shaders/ground_close.js gdRubber
#endif
```

Without it both are drawn (too dark and blotchy on the concrete runway); nothing breaks.

## What is measured and what is assumed

Measured, from the Sentinel-2 hint in the repository (`data/sha_ground_s2.js`, scene 2026-10-14, 10 m, surface reflectance;
contains modified Copernicus Sentinel data 2026):

| Surface | Reflectance (R, G, B or mean) | Used for |
|---|---|---|
| turf near the runways, median (5,654 pixels) | 0.108, 0.092, 0.065 (p10 0.083, 0.078, 0.052) | hue of the straw end of the turf; the brightness is the hint's own, place by place |
| 18L/36R, asphalt, 15 m beside the centre line | 0.06-0.09 | asphalt 0.079, 0.078, 0.077 |
| 18L/36R, on the centre line | 0.044-0.062 over almost the whole length | a dark band of 17 % along the middle |
| 18L/36R, darkest | 350-850 m past the 18L threshold (0.052-0.058), 650-950 m past the 36R one (0.044-0.048) | where the rubber lies |
| 18R/36L, concrete | 0.17-0.19, no dark zone at either end | few tyre marks there |
| aprons, median (14,342 pixels) | 0.204, 0.183, 0.146 | the used concrete as a whole. The clean slab (`CONC` 0.238, 0.217, 0.181) is lighter; with joints, dirt and patches on it the mean is 0.220, 0.200, 0.166, 1.09 x the satellite picture, before the tyre tracks and stains of the stands (`jobs/ground_used.mjs` runs the shader's own `gdPave` over 18 stands and averages) |

The dark middle of 18L/36R runs along its whole length, so the asphalt has no lighter wheel tracks: the picture from space says the
opposite.

Everything else is assumed (`inf`): stone sizes, 3.75 m paving lanes and their tar joints, cross seams about every 60 m, 5 m slabs
(as before), cracks, oil, the 5.6 m mown lanes, blade sizes, the soil line along the pavement, the number of landings that left
marks, their spread, and the wear of the paint. Gear tracks and tyre sizes of the rubber are rounded values of the makers'
airport-planning manuals, from memory and not checked against the documents.

## Parts

- **Textures.** One array of four 1,024 x 1,024 layers with mip levels, 22 MB of graphics memory, made by
  `CloseTexture`: asphalt and concrete (slope, tone, height), turf (green, clumps, tone, height), rubber (one runway end per
  colour channel, 2 m along and 3 cm across per texel).
- **Rubber.** `bakeRubber` lays down 1,500 landings on 18L and on 36R and 60 on 18R and 36L, each with the track and tyres of an aircraft
  type, a first contact spread by 165 m along and 1.15 m across, a short dark streak and for 60 % a long thin one.
- **Turf.** The hint's brightness; hue between straw and olive by patches; lanes mown to and fro (light and dark change places when you look
  back); blades and tufts from the texture to 230 m; a ragged edge (0.25 m) and half a metre of bare soil at the pavement.
- **Blades.** Real triangles in three rings (0-8 m, 6.5-21 m, 17-72 m), fewer and wider with distance, never narrower than 0.9 pixels,
  coloured like the turf at their foot, so that no edge of the ring shows. They sway a little with the wind of the report.
- **Pavement.** Stones or broomed concrete to 160 m, lanes, tar seams, slabs with joints, cracks in one slab of ten, oil on the aprons; see "Used pavement".
- **Light.** `gdLight` replaces the plain light on the aerodrome's tiles: a Lommel-Seeliger share for turf (0.20) and pavement (0.03-0.055),
  so that low sun behind the camera lights standing grass and stones; relief that acts linearly on the light (its average is the light of
  the flat surface, so nothing changes with distance); the sun's reflection with GGX, and the sky's, both strong only at grazing angles.

## Used pavement (2026-12-23)

Looked at: photographs 09, 14, 16, 17, 22 and 24 of `docs/phase1/photos_credits.md` (aprons of Terminal 2 in 2013, 2018 and 2023; the airport from the air in 2012 and 2026). None is in the repository beyond the
contact sheet, none is a texture. What they show that the ground did not have, in the order in which it was noticed: no two slabs have the same tone; dark streaks a hand to a metre wide along the traffic;
smears and spots of oil; bitumen in some joints; dirty, chipped lines; long light lines and roads in the lawns.

- **Slabs** (`gdPave`): tone of the slab +-8.5 %, of a strip of slabs poured together +-5 %, a little warmer or cooler; one in forty replaced (darker), one in fifty new (lighter).
- **Joints:** every length has its own width (10 to 26 mm) and shade; one in seven is a smear of bitumen 5 to 7 cm wide; a few hold sand. Broken edges are filled in with mortar in 7 % of the slabs.
- **Dirt:** streaks drawn out along the runways (all stands of Terminal 2 lie within 1 deg of that or are crossed by it), clouds of old oil, spots of 1 to 12 cm in clusters. Asphalt: 6 % of the 17 m
  lengths of a lane have been dug up and filled in again.
- **Where aircraft stand** (`js/live/caac_apron.js apronWear`, in the mesh of the painted lines): tyre tracks of nose and main wheels along every lead-in and centreline, rubber where they stop, fluid beside the gear,
  oil under the engines of the stand's type, scuffs of tugs. A stand has always the same stains (seeded by its name).
- **Paint** lies in the pavement: `gdWear` takes it off the tops of the grain, in flakes and over the joints, and the grain's relief goes through it.
- **Roads and drains of the airfield** (`data/sha_airfield_roads.js`, `tools/airport/build_airfield_roads.py`): 71 ways of OpenStreetMap inside the aerodrome, light old concrete, in channel A of the airfield map (channel B
  set and R not tells the shader so); the map's ditches are concrete channels (`caac_apron.js`). They give the lawns of a02_airport and d03_airport their real lines: photograph 22 shows the same ones.

All sizes and shares are assumed (`inf`).

## Turf under a low sun (2026-12-23)

Two causes made the lawns nearly black at dusk. (1) The line of the blade program that hands on which way a blade faces stood behind a `//` in the same line: every blade counted as edge-on to the sun, 44 % too dark, and
the light on its tip was missing. (2) The colour comes from a satellite that looked straight down at noon; its darkness is largely the shade between the blades, and there is none without a high sun.
`TURF_EVE` gives the sward 60 % more light when the sun is under 2 deg (nothing above 13 deg) and lets it see more of the bright horizon. In the test view 1.8 m above the turf the level at dusk went from
34-40 to 48-55 of 255.

## Water (2026-12-23, `js/shaders/ground.js`)

Seen from above canals looked like asphalt. Now the body is greener and lighter (0.060, 0.080, 0.058), wind draws patches (5 to 40 m) that mirror the sky higher up and break the picture, and along the banks
water mirrors the bank instead of the sky (a coarse level of the context map tells how near it is). One lookup more, in water pixels only.

## The strip at the horizon (2026-12-23, `js/live/terminals.js` shaGroundFar)

From 200 m up a dark blue strip stood between the last houses and the sky, like a sea: the plain beyond the generic city (10 to 80 km) had the dark mean colour of streets and fields. Seen at a slant one meets walls and
roofs. From 6.5 km on, and the flatter the view the more, that ground now has the tone of a town (0.185, 0.172, 0.158, with large patches; inf). In the opening shot the strip was 25 levels of 255
darker than the sky above it, now it is 11, which is the haze itself. Medium, high and ultra tiers.

## Why it does not shimmer

Texture lookups use the pixel's own footprint across and along (`textureGrad`, up to 4 samples of anisotropy, 8 on ultra). Lines (joints, seams)
are drawn as the share of the pixel they cover, for each axis separately. Slopes and tones have zero mean and act linearly. The contrast
between blades goes down from 9 to 36 m.

Measured: two frames 1.8 m above the turf, the camera 4 cm further on in the second (mean change per pixel in levels of 255; the frame
moves by less than a pixel in the upper bands). Two frames of the same moment are identical.

| Band of the picture | Plain ground | Textures only | With blades |
|---|---|---|---|
| about 60 m away | 0.08 | 0.09 | 0.15 |
| about 30 m | 0.11 | 0.32 | 2.03 (4.9 before the contrast was taken back) |
| 10-20 m | 0.27 | 2.4 | 4.3 |

Since 2026-12-23 a blade that is thinner than a pixel is not only drawn a pixel wide but also as much nearer to the turf's own colour (contrast x (true width / drawn width)^1.5), whatever the lens: the way a thin line
is drawn fainter. Measured again, better: two frames 1/24 s apart, camera 1.8 m up, 4 cm on; the first frame is moved by the known motion of the ground plane before the two are compared, so only what does not move with
the ground counts (1280 x 720, one sub-frame, 4 samples per pixel; the film's grain alone gives 1.7).

| Distance | Before | Now |
|---|---|---|
| 3-10 m | 5.5 | 4.3 |
| 10-20 m | 7.4 | 4.5 |
| 20-35 m | 4.7 | 3.8 |
| 35-60 m | 5.1 | 3.8 |
| 60-120 m | 2.2 | 2.0 |

In the film nothing of it can be seen: in a05_flare, b07_sunwheels and c06_edge the camera stands still (a05 pans, and the turf is a streak; in the other two it is out of focus), and the shots that move low over the
ground are over pavement or move at 60 to 80 m/s.

The noise of the ground is read with one lookup per octave (`gdN`) instead of an anisotropic one, which pays for part of the new detail.

## Cost

Software rendering on the test machine (no graphics chip, other jobs running), 1280 x 720, high tier, ms per frame:

| View | Last commit | Plain program now | Close range |
|---|---|---|---|
| stand 267, the app's stand camera (90 m, 24 degrees down) | 1,025 | 1,021 | 1,569 |
| tower view | 1,048 | 1,122 | 1,443 |
| turf, 1.8 m high, 391,000 blades (one frame each) | - | 909 | 2,558 |

(medians of 7 frames in turns on one page.) A graphics chip skips the branches that a pixel does not need; software does not, so these ratios are an upper bound. Low tier: the program is
the same text for the compiler as before; measured against the last commit in turns on one page (1024 x 576): stand 435 ms against 441,
tower 397 against 382 at best, 439 against 572 in the middle (noise of the machine).

Used pavement, worn lines and dirt (2026-12-23), film recorder at 960 x 540, two sub-frames, processor time of a frame, old and new in turns: b04_hours (almost all apron) 7.7 and 8.2 s before, 9.2 and 9.3 s
now; c04_chase 7.2 and 7.5 s before, 8.0 and 8.3 s now: 11 to 16 % more, the changes that others made that day included. The mesh of the lines grows from 3.4 to 13 MB (medium, high, ultra). Low tier: the same mesh
(53,424 corners, 372 fewer), the lines cost some more arithmetic in each corner, the ground one more lookup in water pixels only.

## Shadows: how dark, how blue (measured 2026-12-22)

In the app at 14:22 (sun 27.7 degrees high) the aircraft's shadow on asphalt was about (6, 10, 25) beside (58, 54, 52) in the sun.
The numbers of the app's own light (`js/renderer.js setupSky`, `mie` 21e-6, `sunI` 20), worked out in node with a copy of its sky:

| On a level surface | red | green | blue | luminance |
|---|---|---|---|---|
| sun (irradiance, scene units) | 7.80 | 6.59 | 4.98 | |
| sky | 0.92 | 1.36 | 2.20 | |
| share of the sky | 0.105 | 0.171 | 0.307 | **0.164** |

A clear sky gives about 0.20-0.25 at this height of the sun. Two causes, one on top of the other:

1. **The sky is too clean.** `mie` 21e-6 is an aerosol optical depth of 0.028, mountain air. The haze that scatters sunlight forward into the
   shadows is missing, and with it most of the red: hence blue.
2. **The tone curve presses the dark end.** At exposure 0.45 the ACES fit turns a light ratio of 1 : 6 into 1 : 13. Without it the same
   shadow would be (33, 40, 51) beside (92, 89, 87).

Proposed, outside this package (not done here; `js/renderer.js`, `js/live/app.js`):

- `setupSky`: add the missing haze light, a tenth of what the sun gives a level surface, to the sky's light. In the last commit's text, before
  `this.light = {`: `const veil = direct.map(s => 0.10 * s * Math.max(sunDir[1], 0) / Math.PI);`, then `skyUp: up.map((v, k) => v * (1 + 0.3 * cloudCover) + veil[k])` and
  `skyHorizon: hz.map((v, k) => v * 0.6 + ground[k] * 0.4 + veil[k])`. In the version with `sunLight()` the same with `S.sunColor` for `direct`, beside `+ back`.
  The share of the sky becomes 0.23 (0.18, 0.23, 0.35), the shadow (10, 13, 18) at the same exposure. Sky, sun and sunset stay as they are
  (at 1.1 degrees the term is 1 % of the ambient light). Raising `mie` instead would also put out the sun of 16:52.
- exposure of the ground at this sun: 0.45-0.48 -> 0.62-0.68. Asphalt in the sun goes to about (84, 78, 71), its shadow to (17, 21, 28).

## Pictures

`ground_close_day.jpg` (14:22) and `ground_close_sunset.jpg` (16:52): left the plain ground, right this package, the same cameras: turf 60 m
beside 18L/36R; behind the main gear on the touchdown zone of 36R; 0.6 m above the asphalt and above the concrete towards the sun; stand 267;
tower view. Weather of the day's reports (CAVOK). The sunset pictures are exposed five times longer than the app did at the last commit, or
nothing could be judged. The aircraft is placed for the picture and is not a real flight.

`ground_used.jpg` (2026-12-23): left before, right with used pavement, worn lines, lesser markings, roads and drains: frames of b01_turns, b03_bridge, b04_hours, a02_airport and c04_chase (the app's own
renders, two sub-frames).

## Not done

- Runway shoulders end in bare soil; no gutters are drawn, because no source shows them.
- The streaks on the concrete follow the runways everywhere, also at the few stands of Terminal 1 that face east or west.
- Not tried on a graphics chip or on a phone; all measurements are from software rendering.
