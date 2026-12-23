# Light, sky, sun and air

What the light in the app and in the films is made of, where the numbers come from, and what is assumed. Code: `js/atmosphere.js` (the model, no graphics, can be run in
node), `js/renderer.js` (`setupSky`, `followSky`, `discOf`, `occlude`), `js/shaders/common.js` (sky picture, haze over distance, light of the sky by direction, shadows),
`js/shaders/env.js` (sky, sun's disc, high cloud), `js/shaders/occlusion.js` (occlusion), `js/gl.js` (`ShadowMaps`), `js/shaders/post.js` (the app's tone curve), `js/live/app.js` (`applyEnv`, `expose`), `js/film/post.js` and
`js/film/film.js` (film stage), `js/live/airfield_lights.js` (lamps). All rendering values are inferred **[inf]** unless a source is named.

## 1. What was wrong

Compared with photographs of airliners (section 9): shadows navy blue and too dark, the evening sky one flat saturated orange, white aircraft salmon pink, taxiway lamps
like confetti with the sun still up, everything equally clear up to the horizon. One cause for most of it: the air was almost free of haze (optical depth 0.028), scattering was
counted once, red, green and blue were three single wavelengths, and haze over distance had nothing to do with the sky.

## 2. The air

One model gives everything: the colour of the sun and of its disc, the sky, the light of the sky on every surface, the haze over distance.

| Part | Value | Source |
|---|---|---|
| Molecules | optical depth 0.00864 L^-(3.916 + 0.074 L + 0.050 / L), L in um; scale height 8 km | Rayleigh formula in common use |
| Ozone | 290 DU round 25 km, Chappuis band | cross-section table of Bruneton 2017 (after Bogumil et al. 2003); amount inf |
| Haze on a clear dry day | optical depth 0.07 at 550 nm, wavelength exponent 1.2, scale height 1.2 km, 93 % scattered, 7 % absorbed | **inf**, reasons below |
| Haze by humidity | x ((1 - RH) / (1 - 0.45))^-0.55 above 45 %: 0.10 at 70 %, 0.14 at 85 %, 0.26 at 95 % | Kasten's law; exponent inf |
| Haze by visibility | reports below 10 km: extinction near the ground 3 / visibility, in a layer 500 m deep; optical depth at most 1.2 | Koschmieder; depth inf |
| Light scattered more than once | one table per state of the air | Hillaire 2020 |
| Ground | gives back 0.20 / 0.185 / 0.155 (red, green, blue) | inf |

**Why 0.07.** The reports say `CAVOK`, that is 10 km or more, and nothing beyond. Average haze over Shanghai is much thicker: sun photometers gave a mean optical depth of 0.64 in
2004-05 (Chinese Sun Hazemeter Network, wavelength exponent 1.08) and 0.32 on the clean days of 2013; fine dust in the city has fallen by roughly half since then, and 0.3 to 0.6 is
still an ordinary autumn value. 10 November 2026 was not an ordinary day but one behind a cold front: north-west to north wind of 4-6 m/s for more than 20 hours, 1030-1034 hPa, 16 deg C with
a dew point of 3 deg C (relative humidity 42 %). With 12-15 ug/m3 of fine dust and 4-5 m2/g of extinction the haze near the ground is about 0.06 per km; times 1.2 km that is 0.07, a visual
range of about 40 km. This is the clean end of what is possible, and it was also chosen for what it does: from 0.15 on, a sun 1 deg up would hardly light the aircraft any more. Damp days get
more haze from the humidity rule, days with a reported visibility more still. Nobody measured the haze of the day itself.

**Colours.** The model runs on four wavelengths (450, 530, 590, 650 nm) and a matrix to linear sRGB, both fitted to the same model with 41 wavelengths over suns from 70 to -4
deg and four hazes (`node tools/light/fit_sky.mjs`): r.m.s. error 1 % of the luminance, largest 3 %. White = sunlight above the air.

What comes out (clear dry day; light on a level surface, sun = 1 above the air):

| Sun, deg (apparent) | Sunlight r / g / b | Share of the sky | White wall in the sun : on the other side |
|---|---|---|---|
| 38 | 0.79 / 0.73 / 0.60 | 0.17 | 8 : 1 |
| 27.7 | 0.74 / 0.66 / 0.50 | 0.20 | 9 : 1 |
| 8 | 0.38 / 0.26 / 0.11 | 0.51 | 11 : 1 |
| 2.7 | 0.100 / 0.039 / 0.002 | 0.89 | 5.5 : 1 |
| 1.4 | 0.031 / 0.007 / 0 | 0.98 | 3 : 1 |

Before, the sky gave 16 % at 27.7 deg (red 10 %, blue 31 %: hence the navy shadows).

## 3. Sky and sun

- **Where the sun and the moon stand** (`js/env/ephemeris.js`) was compared with a second source on 2026-12-23: JPL Horizons (DE441) for the origin of the scene, 17 instants of the film's afternoon and 18 over a day of November and of
  June each: the sun is off by at most 0.0032 deg, over the film by 0.0003 deg; the moon by 0.0011 deg and its lit part by 0.01 %. The disc is 0.53 deg wide. `node tools/film/test_sun.mjs` (the values are stored, no network).
- The sky is drawn into a small picture (160 x 192, azimuth from the sun x elevation, both on a square root, so it is finest at the sun and the horizon) whenever the sun has moved by
  `SKY_STEP`; before, a 1024 x 512 picture with eight times the work per point. Its light on surfaces is summed in JavaScript, nothing is read back from the graphics chip any more.
- The disc is 0.53 deg wide, flattened by refraction (Bennett: 0.88 at 1 deg), darker towards its edge (more so in blue), its foot redder than its top (the sunlight is worked out
  for both edges), its edge a little wavy near the horizon [inf]. With clean air and the sun at 1 deg it is still over 1,000 times brighter than the sky beside it, so any exposure that shows
  the sky shows a white disc, as in photographs; what makes it look real is the falling glow around it.
- Thin haze layers low in the sky (up to 13 % brighter or darker) and high ice cloud, lit by the sun as it is at 9 km [inf].
- `R.light.sh`: light of sky and ground by the direction a surface faces (second-order harmonics), so the side towards the sunset is warm and the side away from it blue-grey, and
  bellies get the light the ground sends up.

## 4. Haze over distance

`applyFog`: what haze and molecules take away on the way (by colour, thinning with height) and the glow of the haze in the same direction instead. The glow is worked out from the same
air (light of one metre over loss of one metre) and lies in the last row of the reflection picture, because the ground program has no free texture unit. The far ground therefore ends in the
colour of the sky at the horizon, and the last degree of the sky goes over into it. The far haze of `js/live/terminals.js` is off: `expose()`
sets its strength to 0. By night the haze is lit by the city instead (`uCityAir`, `HAZE.city`); two far hazes at once left a black line at the night horizon.

## 5. Shadows and occlusion (high and ultra tiers)

**Shadows** (`softShadow` in `js/shaders/common.js`). The sun is half a degree wide: the edge of a shadow is 0.0093 x the distance of what throws it.
- The three maps are the layers of one texture that two units see (`ShadowMaps`): one asks "nearer than z?", the other reads the depth itself. That takes one texture unit less than before.
- First question: is anything between this place and the sun, near enough to the line to matter at its distance (three times the width of the sun there), and how far away? Things in the same map: five samples on rings from 1 cm to
  half a metre (eight when fewer than four sub-frames add up, as in the app). Buildings: six more samples further out, as far as the edge of a 12 m building's shadow is wide at this height of the sun. None found: lit, nothing more to do.
- Else samples over the disc of the sun: 6, or 12 when the edge is wider than ten texels, 24 for the wide edge of a building in a film, 12 with two or three sub-frames, 16 in the app. Each sample is one point of the sun. It is asked once for near things, once for
  things more than 40 m away (`SH_FAR`) and once for buildings, each time at the width that belongs to their distance, and counts if none of them hides it. All samples are always asked: giving up after a few dark ones turned the edge of a building into speckles.
- Near and far overlap by a quarter (near up to 50 m, far from 32 m). Without that, a wing that crosses the border lets a little light through: each group takes the place for the other's. More borders (12 and 32 m) came nearer to the truth on the pylon in d02_gear but
  drew threads of light into full shadow (b03_bridge, b04_hours).
- **Two maps in a film.** A map knows only the thing nearest to the sun. With the sun 2 deg up that is the roof of the terminal, and engine, ladder and mirror behind it are not in the map: along the edge of the terminal's shadow every pixel guessed. So
  map 0, round the subject, ends towards the sun at a plane 40 m away (the higher sun of the day) to 100 m (sun below 2 deg), and at least 10 m beyond its own radius; what lies beyond is asked in map 1 (`uShadowCut`; `computeCascades` and `farThings` in `js/renderer.js`).
  Where map 1 is too coarse or does not cover map 0, and in the app, one map holds everything and buildings belong to the far things.
- The further a sample is from the middle of the sun, the further away a far thing must be to count. Else the ground below the line to a low sun would hide part of the disc.
- In a film the samples of all sub-frames of a frame make one spiral (golden angle; `R.film.frame` {i, n}), turned from pixel to pixel with a little chance in it. Each sub-frame alone is coarse, the sum has 24 to 96 samples.
- Near samples are compared with the plane of the surface, not with one depth. So the constant distance that keeps a surface from shading itself is 3 cm + one texel (before: 0.6 to 1.35 m) and shadows hold on
  to wheels, doors and tailplane; light no longer comes through a gear door. Only where a round body turns away from the sun it is still 0.6 m, because bodies are made of flat pieces.
- Turned away from the sun: dark, without asking a map.
- Low and medium: five samples, hard edges, the same picture as before to the last bit. The soft shadows are not even compiled there (`SOFT_SUN`, set by `R.addProgram`).

**Occlusion** (`R.occlude`, `js/shaders/occlusion.js`): less light from sky and ground (never from the sun) in folds and corners (0.3 m and 1.2 m, half size), and under fuselage, wings and engines of the four
nearest aircraft, worked out exactly from their measures. The share of the light that comes from the sky is written by every surface into the fourth value of the second target (`gAmb`; the first `getShadow` of a
surface sets it, a later one for what the surface mirrors does not).
- The angles and distances of the samples come from a square of 4 x 4 pixels, and a filter takes the mean of 4 x 4 at the same distance: nothing of the pattern is left.
- What stands more than 1 to 2.5 times the size in front of a surface (an engine before the wing, the wing before the fuselage) fades out; it is no fold.

**The ripples of December 2026.** Four teams saw diagonal ripples on the fuselage above the wing and on the wing beside the engine (c03_fan), dots on the rear fuselage (b08_fin), hatching on gear doors and in the wheel wells
(d02_gear) and noise in soft shadow edges (b05_push). Switching one part off after the other (shadow, softness, occlusion, coat, waviness, shade under aircraft) showed two causes:
1. Ripples, dots and hatching: the occlusion. Its noise has diagonal lines and went through a filter of 2 x 2 only; it asked 3 m in front of the surface and stopped there at a sharp line; and on the lower half of a fuselage it counted
   in full even in the sun, because the question about the mirrored ground had overwritten `gAmb`. With the sun shadow switched off the ripples stayed, without the occlusion they were gone.
2. Noise and hard inner edges of soft shadows: the distance was guessed in four steps from four yes / no answers, different in every pixel; it came out too small on the lit side, so half of every edge was missing.
The waviness of the coat and the shadow mirrored in it had no part in it. The large constant distance was a fault of its own: light through doors, shadows loose from the things that throw them.

What the first repair left: coarse speckles on the tow tractor and a dotted smudge on the nose in b05_push, both at the edge of the terminal's shadow. Two reasons, found by leaving out one part after the other: the loops gave up after four dark samples, and the terminal
hid the near things from the only map. Without the first the dots were fewer, with the second repaired as well they are gone, and the tractor shows the shadows of its own ladder and mirror, which nobody had seen before.
Checked against a reference: a copy of the shader that follows 64 rays per pixel to points of the sun's disc through both maps, a hundred steps each. Mean distance (r.m.s., grey levels of the finished picture, before -> after):
tractor 9.0 -> 1.6, nose 4.6 -> 2.8, wing root in b06_engine 3.2 -> 1.5, fuselage in b05_push 1.6 -> 1.8, apron in b04_hours 1.0 -> 1.0, pylon in d02_gear 0.8 -> 1.2 (a faint strip of light there is weaker than it should be).

## 6. Exposure

**App.** `EXPO` (by the sun's true elevation): 0.40 at 60 deg, 0.51 at 38, 0.61 at 27, 0.78 at 20, 1.02 at 15, 1.4 at 11.3, 2.0 at 7.9, 4.0 at 3.8, 7.3 at 1.2, 7.0 at -0.6, 5.4 at -1.8, 3.5 at -3.8, 2.82 at -5.8,
2.6 from -12 down. Bright parts of the picture get down to 1 / 2.5 of it with the sun near the horizon (`js/shaders/post.js`: the change is where the ground's exposure gives 0.35). City light, floodlights and lit windows now come up between 1.5
and -5.5 deg (before: 6 to -4), because with the sun up they are nothing against the sky. The night of the app is drawn in much brighter units than its day; `TWILIGHT` (`js/renderer.js`) takes the light of the
sky into them step by step below -1 deg, so that dusk is blue and not black. This replaces the numbers of `docs/phase2/core.md` section 10; the rule stays: the T2 apron gets steadily darker from noon to night. Mean grey of the same patch
(T2 view of 20 Nov, 1280 x 720, x 300-500, y 520-600; after 12:15 the weather is the forecast's 8 km of visibility, before it the reports):

| Local time | 12:15 | 14:15 | 15:30 | 16:30 | 16:45 | 16:55 | 17:05 | 17:15 | 17:30 | 02:00 | 06:15 | 06:35 | 07:30 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Sun, deg | 38.4 | 27.0 | 15.0 | 3.9 | 1.0 | -1 | -3 | -5 | -8 | -56.5 | -3 | 1 | 11.4 |
| Grey | 156.9 | 155.7 | 150.5 | 104.8 | 82.0 | 74.7 | 73.5 | 72.0 | 61.1 | 63.0 | 75.7 | 82.6 | 114.5 |

**Film.** `METER` in `js/film/film.js`: a light meter for the falling light, followed with 0.68 stops per stop; `against()` closes the lens by up to 0.8 stop when the camera looks towards a low sun and by up to
1.5 more the larger the sun's disc is in the picture. Both are smooth, so nothing jumps inside a shot.

## 7. Film stage (`js/film/post.js`)

Glare 1 / angle^2 around the sun by how much of its disc is seen; heat shimmer (`HEAT_FS`: a few seconds of arc over warm ground, more behind running engines, never on what stands
in front of the jet); then exposure, white balance, a tone curve per layer of the film with a little of each layer's neighbours mixed in, so very bright parts go to white by way of paler
tints, light split toning, a gentle limit for colours purer than a screen can show (cut off at zero, the red sky had a hard edge where its blue began), fine grain, dither. `GRADES`: `day`, `sunset`, `dusk`. `--post '{"raw":1}'` gives the light before the film stage as 2^(20 v - 12), to try grades with outside the browser.
A single bright sample is limited to 3 times its neighbours and the rest spread over 3 pixels (`GLINT_FS`), so that glints do not break into white dots.
**Glare with a knee** (`KNEE_FS`, option `knee`, 2). Every pixel used to give 1.4 % of its light to each step of the glare pyramid, so a sunlit fuselage or apron lay as milk over the panes, tyres and shadows beside it. Now it gives
v^2 / (v^2 + 2^2) of that, v = its light x exposure (white paint in the sun 1): paint a fifth, the sky beside a low sun and lamps nearly all. What an even surface loses it gets back as its own light, so no picture becomes darker or
brighter as a whole (87 stills of the film measured: mean within 0.05 stop); only the darks do: at the end of a07 the share of the picture below 0.4 % of white went from 0.2 to 2.9 %. `knee: 0` = as before. The app keeps its plain glare (`js/renderer.js`).
**Blue stays blue** (`HUE`, 0.6). A curve for every layer presses the strongest one most: a sky of 4 times white drifted 19 degrees towards cyan (OKLab), 25 at sunset. For colours with blue over green over red the green goes 60 % of the
way back to its place between the other two (idea and form: San Francisco's display curve, which takes 40 %). Left: 5 degrees. The blue of the tail in the sun had drifted by less than 5 degrees in the first place. Greys, reds and golds
are not touched. The whole colour part in numbers, for trying values: `tools/film/grade.mjs`.
Motion blur (`MB_FS`): every sub-frame is smeared over its own share of the way and, from 2 pixels of the whole way on (fully from 4), over one pixel more (`VEL_FS`): the offset of the sub-frame is taken back along the motion, and with it the width of the
pixel was lost. Cars and roof edges in a02 that move about 4 pixels had teeth, with 8 sub-frames nearly as with 4. Against the exact picture of moving bars and boxes the error falls by 7 % with 4 sub-frames and by 19 % with 8; a02 now has 8 (38 s a frame instead of 24). In the still the saw
from pixel to pixel, as a share of all gradients, went from 0.45 (4) over 0.43 (8) to 0.40 (8 and this). Smaller, not gone: a car there is 12 pixels long, and its dark panes between white bonnet and roof are 1-2 pixels wide.

## 8. Lamps (`js/live/airfield_lights.js`)

Until the sun is at 0.5 deg a lamp is as bright as a camera sees it: its intensity in this direction over the area it is drawn on, times the exposure. Approach, threshold and runway lamps stand out along their
beams, taxiway lamps are next to nothing. From there to -5.5 deg the old night law (Stevens, exponent 0.4) takes over; nights look as before.
Aircraft lamps (`js/env/lighting/lamp_glare.js`, drawn by `js/shaders/sprites.js`): core = illuminance over the lens or at least about one pixel radius, times the exposure; round it a glare K E / angle^2 (K 1.5e-3 by day, 6e-4 at night,
in a film times 0.6 + 1.6 x `lens.flare`). At night the law of the airfield lamps. The glare is there as long as the lamp itself is seen, looked up in the distances of the last picture. `js/scene.js` `put()` hands over `s.dir` and a negative
`s.k`: that is how the shader tells aircraft lamps from mast and bridge lamps. All [inf].

## 9. Photographs used for comparison

For looking and measuring only; none of them, nor any part, is in the repository or in a texture. Wikimedia Commons (`https://commons.wikimedia.org/?curid=<page id>`):

| Page id | Author, licence, date | Shows |
|---|---|---|
| 187955552 | Glenn Beltz, CC BY 4.0, 2025-09-12 | an airliner in front of the sun 2 deg up, 500 mm: white disc, yellow glow, brown below |
| 47182474 | Jordi Cucurull, CC BY-SA 2.0, 2015-01-25 | a 747 landing towards a sun half a degree up; runway lamps as small points |
| 80062281, 80063383, 80058401 | N509FZ, CC BY-SA 4.0, 2019-06-30 | 747s at Beijing, white fuselages in the light of a sun 3 deg up |
| 80062622 | N509FZ, CC BY-SA 4.0, 2019-06-30 | a 777-300ER of the film's airline in evening light: cream, not salmon; near-black wing undersides |
| 83957658 | N509FZ, CC BY-SA 4.0, 2019-11-14 | the same type at Hongqiao on a November morning: paint, concrete, grass, shadow |
| 193049365, 193049366 | 4300streetcar, CC BY 4.0, 2026-05-04 | the same type at Hongqiao, sky of an ordinary hazy day |
| 202413784 | LN9267, CC BY-SA 4.0, 2026-10-29 | late October afternoon at Hongqiao |
| 192756857 | 4300streetcar, CC BY 4.0, 2026-05-06 | colour of a shadow on concrete: nearly grey |
| 28494282 | Bill Abbott, CC BY-SA 2.0, 2013-02-20 | a shaded 777 against a bright evening sky |

Two of them carry their exposure data and so can be used to check the model in absolute units (sun = 133,000 lx above the air, middle grey at 12.5 N^2 / (t S)). LAX, 18:51:38, sun 2.0 deg up
(1/800 s, f/8, ISO 90: middle grey 7,100 cd/m2): the sky beside the disc is about 3.5 x middle grey, 25,000 cd/m2; the model gives 48,000 for the haze of our day, 33,000 for 0.10 and
15,600 for 0.15. Beijing, 19:23:20, sun 3.3 deg up (1/800 s, f/5, ISO 250: 1,000 cd/m2): the white fuselage in the sun is about 3.5 x middle grey, 3,500 cd/m2; the model gives
3,000 for our haze, 2,000 for 0.10. The haze of those evenings is not known; within what is likely the brightness of low sun and sky is right to better than one stop.

Typical values read off the photographs (sRGB) that the grades were set against: white paint in day light 239 239 237, in the last light 245 213 188; concrete 108 101 87; shadow on concrete 50 51 57;
underside of a wing 18 17 13; hazy sky 142 153 175.

## 10. Cost

**Film**, 1920 x 1080, 4 sub-frames, processor time per frame, measured on 2026-12-22 (Mesa in software, the machine busy with other jobs), before and after this package with everything else equal:

| Shot | Before | After |
|---|---|---|
| a05_flare | 11.2 s | 12.0 s (+7 %) |
| b05_push | 12.4 s | 14.4 s (+16 %) |
| c12_rotate | 11.0 s | 12.0 s (+9 %) |

Occlusion and soft shadows cost most; the sky itself got cheaper (the mip levels of the high cloud are worked out in the shader).

The repair of the ripples (section 5), the same way, two to five pieces of six frames each (they differ by up to 6 % from the mean): c03_fan 19.2 -> 19.3 s (+1 %), b05_push 18.2 -> 19.4 s (+7 %; much of the picture lies at the edge of a
terminal's shadow). Surfaces turned away from the sun ask no map any more, which pays for most of it. Occlusion with its larger filter takes 3 % of the time. In the app (1280 x 720, a stand with parked aircraft, processor time per frame):
low 0.71 -> 0.66 s, medium 1.22 -> 1.34 s, high 2.23 -> 2.41 s (three runs before, one after; one tier differs by up to 20 % from run to run, so only the high tier says something: about +8 %).

The second map and the third group of samples on top of that, two pieces of six frames each, in turn: b05_push 15.5 -> 16.1 s (+4 %), c03_fan 15.3 -> 15.6 s (+2 %). App, high tier, the same view: 1.83 -> 1.83 s.

**App.** Least time per frame at 1280 x 720 in the same software driver, other jobs running, so differences under about 30 % mean little (before -> after): low tier 0.84 -> 0.56 s (tower), 0.92 -> 0.84 s (T2),
1.14 -> 1.33 s (overview); high tier 1.86 -> 1.76 s (tower), 2.26 -> 3.07 s (T2: soft shadows and occlusion). Drawing the sky anew, which happens each time the sun has moved by `SKY_STEP`: 1.0-1.6 s -> 0.005-0.035 s.
Download: `js/atmosphere.js`, 16 kB (6 kB packed); no picture, no request.

## 11. Limits

- The haze of a given day is an estimate from humidity, wind and "10 km or more". Haze layers, high cloud and shimmer are made up.
- Every surface sees the whole sky, except for the occlusion of section 5 and (2026-12-23, high and ultra) the ground beside terminals, piers and hangars: a net of 5.5 m squares carries the share of the sky
  they hide (`skyLoss()` in `js/world/buildings3d.js`, program `skyloss` in `js/live/terminals.js`; the horizon in 18 directions, 14,000 points, 0.2 s at the start; beside a long wall equal to 0.5 (1 - d / sqrt(d² + h²))).
  It takes sky light only, 30 % of it comes back from the walls (`inf`). Vehicles and aircraft that stand there, and the walls themselves, still see the whole sky.
- The occlusion under aircraft takes the wing as flat and level.
- A shadow map only knows the thing nearest to the sun; what hides behind it in this view has no edge of its own. Films keep near things and buildings in two maps (section 5), the app does not, so there a thing
  that hides behind a terminal in the sun's view is still missing. Near things that shade the same place share one mean width.
- A thing thinner than a texel (5 mm to 3 cm round the hero of a film, 6 cm or more in the app) throws a broken shadow or none.
- Heat shimmer is in films only.
- `js/env/atmo/sky_model.js` still holds the old sky as a copy; only its slab functions are used.
