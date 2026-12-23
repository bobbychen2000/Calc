# Flight decks seen from outside: 777-300ER, 777-200ER, 787-8/-9/-10

obs = measured or read in a source, inf = our own estimate. Lengths in metres from the nose tip unless said otherwise.

## What was built
| module | what it does |
|---|---|
| `js/aircraft/flightdeck.js` | takes the skin round the windows out of the loaded model and puts a smooth one in, with real openings: panes, seals, frames, reveals, wipers, probes, screw heads, radome joint, inner lining |
| `js/aircraft/flightdeck_inside.js` | what stands behind the glass: glareshield, panels, displays, wheels, seats, visors, side ledges, rear wall, a crew of two plain figures; 29 materials with their light by day and night |
| `js/aircraft/flightdeck_table.js` | every number, one entry per nose |
| `js/aircraft/flightdeck_nose.js` | the smooth nose surface from the table |
| `js/aircraft/flightdeck_shape.js` | 777 only: makes the skin of the lower nose finer and moves it onto Boeing's outline before the windows are cut |
| `js/aircraft/flightdeck_close.js` | 737-800: dark panes in the bare holes of that model; no crew, no frames |
| `js/three/deck.js` | draws clear glass and inside near the camera (110 to 150 m with a 50 degree lens on 1080 lines); further away, in the low tier and in the old renderer the same panes are ordinary dark glass |

The first six are arithmetic only (no WebGL, no page). The `.sfom` model files are not changed. Old corners keep their numbers, so gear and flap tables stay valid.

## Sources
| what | source | kind |
|---|---|---|
| panes, crown, keel, half breadth | Boeing three-view CAD, boeing.com/commercial/airports/3-view: `777-300ER.dwg` (2009), `7879.dwg` (2017, "preliminary"); dimensions only | obs |
| pane outlines checked, frames, seals, screws of the 777 | Commons "Cockpit windows of an AA B773" (11 Nov 2013), American 777-300ER, camera solved: 1 to 3 mm | obs |
| chin, radome joint of the 777 | flickr 2719420855 (23 Feb 2008), American 777-200ER N792AN, 13 m, camera solved | obs |
| the same joint on United's aircraft | flickr 52284827666 (13 Aug 2022), N2639U, 2 cm to a pixel: agrees at the side within 3 cm | obs |
| seals, fasteners, rose film of the 787 | Commons "Cockpit windows of a Boeing 787 (1)" (20 Jun 2013), Qatar 787-8, grey sky; flickr 26099607786 (21 Sep 2014), LOT 787-8, grey sky | obs |
| the 787 in the sun: clear side glass, crew, displays, dark roof | Commons "N22995 @ KSFO, 2026-10-24", United 787-9 at SFO | obs |
| pilot's eye | Boeing D6-58329-2 and D6-58333, section 4.4 | obs |

Photographs were looked at and measured. None is in the repository, none was traced or used as a texture.

## How well it fits
| | 777-300ER | 777-200ER | 787-9 |
|---|---|---|---|
| panes against the drawing, rms / worst | 0.13 to 0.44 cm / 1.2 cm | same table | same |
| crown line, 0.2 to 3 m | 0.6 cm | 0.6 cm | 1.0 cm |
| crown line, 3 to 7.5 m | 0.3 cm (was 6.0) | 0.7 cm (was 2.4) | - |
| keel line, 0.1 to 4 m | 0.1 cm (was 14.0) | 1.0 cm (was 9.6) | 5.7 cm too deep (the model file, not corrected) |
| half breadth, 0.1 to 3 m | 2.4 cm (was 8.8) | 2.4 cm (was 8.7) | 3.9 cm at the tip, 2.7 cm from 0.2 m on (the model file, not corrected) |
| sharpest turn of the keel line in 10 cm | 1.5 degrees (was 6.0) | 2.6 degrees (was 7.8) | - |
| chin at 45 degrees against the photograph, as far as 4 m | 1.2 cm (was too thin by 6 to 17) | 1.8 cm | - |

"Was" is the model file for keel and breadth, and plain elliptical sections for the chin. The figures hold for these lines only, not for the whole nose.

## Known to be off
- 777 body from 3 m aft on is still wider than the drawing: 4 cm a side at 3.5 m, 13 cm at 5 m. Left on purpose: door 1 and the jet bridges are fitted to that width (`js/aircraft/fit.js`).
- The chin photograph shows a 777-200ER of another airline. Further aft than 4.5 m its camera is not sure to better than 5 cm.
- The window frames of United's 777s (bare metal or paint) are inf: no photograph is near enough.
- Not modelled: the 787's window-panel joint (a hairline 7.5 to 9.5 cm outside the gasket), RVSM corner marks, small antennas and drains of the nose.
- 787: how rose the side panes look under cloud depends on the clouds mirrored; the photographs under grey skies are stronger in colour than our glass. In the sun they are nearly neutral (N22995). The windshield's film is neutral for the same reason: from ahead under a grey sky it is faintly mauve (LOT), in the sun plain blue (N22995).
- Dark, even windshields: how much a pane shows of the cockpit hangs on what it mirrors. Judge it under the film's own sky before changing `film` in the table.

## inf: numbers that are our choice
Share of light the glass keeps (0.60), strength of the films, sunlight thrown about in the cockpit (`BOUNCE`), light from the shirts on the faces (17 times the share of the view they fill, `shirtLight` in `flightdeck.js`),
light at night (`DOME`, displays, keys), switching distance, exact places of displays and controls, faces and hair of the two figures. Reasons stand beside the constants.

## Taking the two modules over in another project
1. **Copy** `flightdeck.js`, `flightdeck_inside.js`, `flightdeck_table.js`, `flightdeck_nose.js` and `flightdeck_shape.js` into one folder. They import nothing else.
2. **Cut when the model is loaded**, before any stretching: `import { cutFlightdeck } from './flightdeck.js'; import * as room from './flightdeck_inside.js'; const f = cutFlightdeck('b77w', { pos, nrm, uv, zone, idx, nv, draws, mats }, room);`
   Use `f.pos, f.nrm, f.uv, f.zone, f.idx, f.nv, f.draws, f.mats` in place of the old arrays. Axes: x forward from the nose, y up, z starboard; the table's `scale` is metres per model unit. For another model file of the same type give `scale` and `cut` (where the old skin ends) new values; for another type add an entry to the table.
3. **Draw** `f.deck.glass` (transparent) and `f.deck.inside` (materials by number: `DECK_MATS`; `amb` = open sky, `lit` = share of the thrown light) near the camera instead of the draw whose material has `tex` -2, and that draw further away. `js/three/deck.js` does this for three.js. Then run `node tools/models/test_flightdeck.mjs` and `test_flightdeck_inside.mjs`.

## Pictures and checks
`js/three/dev/decktest.html` shows one aircraft, `tools/models/shot_flaps.mjs` takes pictures of it (`PAGE=decktest.html`), `tools/models/pane_light.py` measures the panes in a picture.
The page's sky is made up: pane brightness must be judged again in the full airport scene.
