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

The ground program uses 16 texture units with this package (15 before), which is the limit on iPhones and the limit
`js/gl.js` enforces: **no further sampler can be added to the ground program**; a new picture has to go into a layer of
`uGdTex` or replace another.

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
| aprons, median (14,342 pixels) | 0.204, 0.183, 0.146 | the concrete drawn here (0.258, 0.246, 0.222) is lighter than this and darker than the old one (0.30, 0.295, 0.275) |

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
- **Pavement.** Stones or broomed concrete to 160 m, lanes, tar seams, slabs with joints, cracks in one slab of ten, faint oil on the aprons.
- **Light.** `gdLight` replaces the plain light on the aerodrome's tiles: a Lommel-Seeliger share for turf (0.20) and pavement (0.03-0.055),
  so that low sun behind the camera lights standing grass and stones; relief that acts linearly on the light (its average is the light of
  the flat surface, so nothing changes with distance); the sun's reflection with GGX, and the sky's, both strong only at grazing angles.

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

## Not done

- The painted lines that are separate geometry (`js/live/caac_decals.js`: taxiway and stand lines) have no grain or wear of their own.
- Runway shoulders end in bare soil; no drain covers or gutters are drawn, because no source shows them.
- Not tried on a graphics chip or on a phone; all measurements are from software rendering.
