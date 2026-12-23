# The land round the airport

City, trees, streets with cars, canals, fields and the ground's colour, seen from the air and as the skyline of every low view. Until now this was a
blurred 10 m colour picture, 401 plain blocks and nothing else.

**Everything here is generic (`inf`) unless the map outlines it.** The sentence in the About panel (`surroundingsNote()` in `js/live/surroundings.js`): "Houses, trees, streets
and cars beyond the airport are generic. Inside the detailed area (23.5 km²) the streets, railways, water and 401 building outlines are those of OpenStreetMap; everything else there is
placed by rule and chance where the 10 m colours of Sentinel-2 show roofs, rows of houses or green. Outside it nothing is mapped: blocks, streets, canals, fields and towers are made up,
steered only by the share of trees, open land, buildings and water in each cell of ESA WorldCover. No building, street or tree out there stands for a real one, and an area without mapped
buildings is filled like any other." The legend has a line of the same meaning.

## Files

| File | What |
|---|---|
| `js/live/surroundings.js` | the extension: which tiers, loading, the work in slices, texts, `SHA.surroundings` |
| `js/world/surroundings_build.js` | loading and building, a generator that yields every few milliseconds; imported only on the tiers that show the surroundings |
| `js/world/surroundings_plan.js` | what stands where: reads the stored objects, makes the far city (no WebGL, runs in node) |
| `js/world/surroundings_poly.js` | the 401 outlines of the map: near-rectangles become kits, the others are raised as they are |
| `js/world/surroundings_map.js` | the ground's colour, painted on two canvases |
| `js/world/surroundings_tree.js` | the pictures of the trees, computed |
| `js/world/surroundings.js` | kits, cells, levels of detail, streets with viaducts, fence, cars, renderer items |
| `js/shaders/surroundings.js` | programs `city`, `cityP`, `citySh`, `cityPSh`, `tree`, `treeSh`, `road`, `roadSh`, `car`, `carL` |
| `data/sha_surroundings.json` | 4,000 generic buildings, 108,000 trees, the service road, the shares of the far cells (0.6 MB); sources in `data/SOURCES_surroundings.json` |
| `tools/terrain/build_surroundings.py` | makes it (3 minutes); `--check`, `--picture out/...png` |
| `tools/terrain/test_surroundings.mjs` | 20 checks without a browser |

Small changes elsewhere: `js/live/terminals.js` leaves out its plain context blocks, the bank kerbs and the small airport buildings without a form of their own when the surroundings are on, and its
far ground reads the painted map (`uFarHi`); `js/shaders/ground.js` narrow canals mirror less sky, the landside is darker at night when houses stand on it (`uCityOn`); `js/shaders/ground_close.js` mowing and turf colour; one import in `js/live/entry.js`.

## Switches

| | |
|---|---|
| tiers | medium, high, ultra. **Low (phones) and the lite version of the page load nothing and draw what they drew before** |
| `?sur=0` | off, for comparisons |
| `SHA.surroundings` | `on` (get / set), `info` (state, times, counts), `stats` (what the last picture drew), `tier` (the row of `SUR_TIER`), `done` |
| `SUR_TIER` (`js/world/surroundings.js`) | distances in metres and amounts, below |

| Tier | buildings with detail | plain ones to | single trees to | groups to | laid shadows to | cars to | ground near / far |
|---|---|---|---|---|---|---|---|
| medium | 500 | 6,000 | 900 | 2,200 | 1,800 | 1,200 | 4 / 12.5 m a pixel |
| high | 700 | 9,000 | 1,600 | 3,600 | 3,200 | 1,900 | 2.5 / 8 |
| ultra | 850 | 10,000 | 2,300 | 4,800 | 4,500 | 2,600 | 2.5 / 5 |

The distances of a long lens grow with the square root of its zoom, at most three times; the plain houses reach further by 0.8 of the camera's height.

## What is drawn, and from what

**Inside the extent.** The 10 m picture of the repository shows more than one would think: rows of housing as red or grey stripes with their shadow on the north side, halls as white and blue
patches. `build_surroundings.py` finds the direction of the stripes (structure tensor over 45 m), lays slabs of 28, 44 and 62 m on the bright lines, best fit first, then halls on bright
or blue roofs, then small buildings along the nearest street; trees come from the green, from the verges of streets and banks and along the fence. Every object keeps clear of streets (5 m),
rail, water, mapped buildings, pavement and the aerodrome, and **below the obstacle limitation surfaces of both runways** (approach 2 % from 60 m before the threshold, transitional 1:7, 45 m to
4 km, then 5 %); that is also why the city near the field is low, as it is in reality. The test checks all of it.

**Beyond it**, to 10 km: a turned street grid of about 350 x 320 m, bent over kilometres and shaken at the corners, thinning out over the last 1.7 km; every third line is a main road, every twelfth an expressway, every eighth has a canal. A block gets one use, drawn by
lot with the shares of its cells as weights: rows of 5-6 storeys, towers, halls, offices, villages, schools with a running track, parks, building sites, woods, fields. An estate has one colour, one height and one
roof, as real ones have. Towers get more and taller to the east (to 120 m) where the obstacle surfaces allow it; they make the skyline in the haze. The same seed always gives the same city.

**One line to the sun is kept free.** In shot b07 of the film the sun, 1.5 degrees up, hangs in the gap under the belly. `SUN_LINES` in `js/world/surroundings_plan.js` keeps the generic houses on that line below 0.8 degrees as seen
from the camera; it lowers six of them. Buildings that the map outlines are never changed.

**Streets.** Those of the map inside the extent, joined end to end, with lanes, dashes, medians and pavements, in meshes of 2 km that are culled one by one; viaducts stand on piers with parapets and, on the wide ones, green sound barriers. The map knows only the
order of the decks: 6.5, 11, 17 and 23 m for layers 1 to 4 are assumed, never steeper than 5.5 %, never into the obstacle surfaces. Cars follow from the time alone (no state): 9 to 26 a lane and km, 8 to 22 m/s; lamps from dusk. At night the streets are the light in the picture (lamps every 34 m) and the ground between the houses is dark (`uCityOn` in `js/shaders/ground.js`, the painted branch of the far ground in `js/live/terminals.js`).

**Buildings.** Five kits (slab with balconies, tower, hall, office, house) made of boxes in "lengths of the building + metres", so that one mesh fits any size and a balcony stays a balcony. The facade is computed: storeys of 2.9 m with balconies and rooms
in turn on the sunny side, small windows and glazed stairs on the other, panes that hang a little differently and mirror sky, sun or the house opposite, lit rooms by chance after dusk. Every pattern
goes over into its mean when it gets smaller than a pixel, so facades do not glitter.

**Shadows.** No shadow map reaches a city. Each building, viaduct and tree is laid flat on the ground along the sun once more and darkens it (blend `light`; the first shadow leaves its depth, so no point is darkened twice). Between
buildings the sun is taken away from the lower storeys by a rule (mean height 15 m, distance 62 m against the sun's height): at sunset only the upper floors glow.

**Ground.** Two canvases take the places of two pictures that the ground program has anyway (no new sampler; 16 of 16 are taken): `uS2` (the hint, 10 m) becomes a map of 2.5 m with the hint as its basis - roofs and shadows taken
back to the ground between the houses, lawns, yards, banks, ballast, streets, and on the aerodrome the colour of pure grass pixels carried on under the edges of the pavement, where the old picture had smears; `uFarCol` becomes the map of the far blocks, alpha = 1 - water. Under the far trees lies a pattern of dark crowns with the same share, so that a district does not turn pale where its trees are too far away to be drawn.

**The airfield's grass.** Lanes of about 5 m that wander, fresh in some patches and gone in most, instead of the same stripes everywhere; 16 % brighter than the satellite's straight look down, and up to 40 % more from the side (`gdLight`): a meadow seen at a slant shows lit blades, not the ground between them. A service road runs inside the fence (the bright line of the picture where there is one, else 15 m in), the fence
follows the mapped boundary (2.7 m, `inf`); its mesh covers a share of each pixel's samples, so it veils what stands behind it without a pattern.

## Photographs looked at

For proportions, colours and density only. None is in the repository, none is a texture or a model. Wikimedia Commons, by page id (`https://commons.wikimedia.org/?curid=<id>`):

| Page id | Title | Author, licence | Date | For |
|---|---|---|---|---|
| 53041611 | 201611 Aerial photo of SHA and SHQ.jpg | MNXANL, CC BY-SA 4.0 | 2016-11-04 | the airport itself from the air, density of the city round it |
| 137637966 | 202309 101 Line and G50 near SHA.jpg | MNXANL, CC BY-SA 4.0 | 2023-09-08 | viaduct with barriers and cars, red-roofed slabs |
| 137638771 | 202309 Qibao Vanke Plaza and surrounding.jpg | MNXANL, CC BY-SA 4.0 | 2023-09-08 | rows of 6 storeys, trees between them, haze |
| 156658599 | Chunshen Lake, Minhang (20191111161524).jpg | N509FZ, CC BY-SA 4.0 | 2019-11-11 | the film's own day of the year and hour: colours of walls, grass and trees |
| 137638770 | 202309 Dianpu River and Northern Xinzhuang, Shanghai.jpg | MNXANL, CC BY-SA 4.0 | 2023-09-08 | canal with banks, halls, towers in the haze |
| 137637965 | 202309 Huqingping Highway near Hangxin Road Station.jpg | MNXANL, CC BY-SA 4.0 | 2023-09-08 | the fence, the service road and the street along it at the airport |
| 137639234 | 202309 Xinmin Hi-tech Park.jpg | MNXANL, CC BY-SA 4.0 | 2023-09-08 | fields, halls and streets beyond the ring road |
| 114900074 | China Eastern Airlines fly above National Exhibition and Convention Centre.jpg | Simon Wade, CC BY-SA 4.0 | 2020-08-23 | a window seat of the same airline over this district |
| 137638769 | 202309 S228-G60 JCT in Xinzhuang, Shanghai.jpg | MNXANL, CC BY-SA 4.0 | 2023-09-08 | an interchange, decks and trees |
| 169536430 | Aerial photograph of Beidi Road railway yard.jpg | Benlisquare, CC BY-SA 4.0 | 2025-05-18 | railway land, sheds, small buildings |

What differed most, in the order in which it was put right: no city at all from the air; no trees; flat, blurred ground; printed windows on blocks of one kind; no shadows; no cars; stripes on the grass; an outline round the water; every wall lit at sunset.

## Cost

Measured on the machine that makes the film (4 processors, no graphics chip, software Vulkan, other jobs beside it), so only the comparison of on and off on the same frames counts.

| | off | on |
|---|---|---|
| film, 1920x1080, 4 sub-frames, frames 100-103 (from the air, noon) | 15.0 s of processor time a frame | 16.0 s (+7 %) |
| film, frames 1986-1989 (behind the wheels, dusk) | 14.5 s | 15.3 s (+6 %) |
| app, high, 960x540: overview / tower / over the south end | 1.4 / 1.5 / 2.8 s a frame | 3.2 / 3.8 / 4.1 s |
| app, low: the same views | 1.6 / 1.0 / 1.2 s | nothing is loaded or drawn, the same pictures |

The app draws the city with a few instanced calls (up to 10,000 plain houses of 14 triangles, 1,500 with detail of 54-186, 16,000 trees and 15,000 groups of 2); measured on a processor that is a doubling, on a graphics chip it has not been measured.
Building it takes 4 to 13 s of processor time after the start, in slices, longest 0.7 s on the loaded machine; the houses appear after about a third of it. Download: 0.62 MB of data and 0.13 MB of code on medium and above, 5 kB of code on low. Memory: two canvases that become textures of about 48 and 85 MB (ultra), 48 and 33 MB (high), 19 and 14 MB (medium).

## Known weak points

- Trees are pictures (one from the side, one from above) on a sheet that turns to the camera: right from about 60 m on, flat when the camera stands under one.
- Houses do not darken each other exactly, only by the rule above; the shadows of the terminals (shadow map) do not climb the walls of the houses behind them.
- Cars pass through each other at crossings, do not stop at lights and disappear where a mapped street ends. No lamp posts, only their light.
- Beyond 10 km the ground is plain; from more than about 3 km up one sees where the city ends.
- The heights of the decks, of the fence and of most outlines without a storey count are assumed.
- The land-cover data is from 2021 and the 10 m picture is one day of the year: new sites and the state of the fields are not.
