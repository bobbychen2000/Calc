# Airfield lights (Phase 5)

Runway, approach and taxiway lights of Hongqiao, for the app and for the film. New files: `js/live/airfield_lights.js` (extension `lights`),
`tools/airport/build_lights.py`, `data/sha_airfield_lights.{js,json}`, `data/SOURCES_lights.json`. Lines in others' files: the import in
`js/live/entry.js`, the script tag in `live.html`, the lighting texts of `js/live/shell.js` (legend) and `js/live/about.js`.

## 1. What is known, what is assumed

| Item | Basis |
|---|---|
| Which systems exist: PALS CAT I with sequenced flashers at all four ends (900 m; 18R 840 m), green threshold lights with wing bars, PAPI 3 deg (side and distance per end), centreline lamps at 30 m, edge lamps at 60 m, red end lamps, 150 m red stopway lamps on 18R/36L, stop bars on the rapid exits, type A guard lights, runway status lights (take-off hold lights at all four ends; entrance lights at the named crossings) | AIP (mirror), as noted in `docs/phase0/aip.md` rows 24 and 26 and in `aip_facts` |
| Spacing, colour coding, counts: barrettes every 30 m with a 30 m crossbar at 300 m, flashers two a second from the outer end; edge lamps yellow over the last 600 m and red before a displaced threshold as seen on approach; centreline red / white 900-300 m before the end, red over the last 300 m; green and yellow in turn on the taxiway centreline near a runway; blue edge lamps at most 60 m apart; red stop bar lamps at most 3 m apart; the centreline lamps of the next 90 m switch with the bar | CAAC MH 5001-2021 ch. 7, clause numbers in the data file (`rules`), read from `docs/phase1/standards_refs.md` s.1.6. The standard itself was not opened again |
| **Every position**, height, offset, intensity, beam width, on / off state; the barrette pattern; that taxiway centreline and edge lamps exist at all; stop bars at positions other than the rapid exits; the 6 deg and 5 km rule | inferred (`inf`). No lamp has been surveyed |

No FAA value is used. Intensities and beams have the order of ICAO Annex 14 Vol I appendix 2, written from memory and not checked: `inf`.
The boundary of the green / yellow coding is the runway-holding position (the ILS area at Hongqiao is not known).

## 2. The data

`python3 -I tools/airport/build_lights.py` (2 s; `--check` compares with the stored files). Inputs: `data/sha_airport.json`, `data/sha_taxigraph.json`.
One row per lamp: x, z, height, beam heading, colour of the front beam, colour of the back beam, extra (place of a flasher in the sequence, side of a
guard light, setting angle of a PAPI unit). 6,620 lamps (approach 630 + 82 flashers, runway edge 230, centreline 208, threshold and
wing bars 110, end and stopway 52, PAPI 16, taxiway centreline 3,080, taxiway edge 1,436, stop bars 342, guard lights 152, runway status lights 282), 111 groups, 214 KB as a script.

* The approach rows follow the runway axis outwards from the displaced threshold. Inside the pavement (runway, blast pad, taxiway) a lamp is inset; outside it
  stands on a breakable mast, 0.6 m high near the pad and up to 4.6 m at 900 m (36R, 36L and 18R: 9.7 m, s.8). The row of 18R ends at the aerodrome boundary, which fits the 840 m of the AIP.
* The rows inside a displaced portion are their own group (`alsin:<end>`): they also guide a take-off that starts there (36L: nine rows ahead of the aircraft).
* A runway edge or centreline lamp has two beams with their own colours, so both directions are right at the same time.
* 38 runway-holding positions, the same rule as the paint (within 120 m of a centreline): 16 of them are on arrival-only links.

## 3. How it is drawn

One static instance buffer, one draw call per depth range, additive, in `aflight`. JavaScript writes one level per group and one stage per lamp kind each frame; the
vertex shader does the rest per lamp:

* **Beam.** Azimuth and elevation of the camera against the beam (half widths per kind), a soft skirt outside it, and the light a lamp shows all round.
* **PAPI.** The camera's elevation angle against the unit's setting (3.50, 3.17, 2.83, 2.50 deg from the runway outwards): white above, red below, pink over 3 minutes of arc.
* **Brightness.** The illuminance I T / d² (T: the scene's fog) spread over the drawn spot. A spot is never smaller than 2.2 px (half width, up to 860 lines; above that it grows with the
  picture so a larger picture shows the same lights); an enlarged spot keeps its energy. The result goes through the eye's response to point lights (power law, exponent 0.4) and
  a soft ceiling per colour, so red stays red and near lamps do not become discs (at most 2.3 times larger).
* **Depth.** Seen from a low camera the lower half of a spot lies under the ground plane. Each corner takes the depth of the ground it covers, so spots are never cut in half,
  and aircraft and buildings still hide them.
* **Flashers** run on the scene time (`uTime`): the film's clock drives them, and the same frame gives the same picture. A flash is held for 45 ms, a little more than a film frame, so
  none falls between two frames; two to four boxes are lit at a time and the group runs to the crossbar twice a second. **Guard lights** alternate 48 times a minute.
* **Pavement.** `aflpool`: a faint coloured pool at each lamp within 160-420 m of the camera at dusk and night (not on the low tier).
* **Bodies** (near the camera only): lamps 0.36 m high, inset rings, guard light boards, PAPI boxes, approach rows on masts with their flasher boxes. The lamps near the
  camera are chosen again when it has moved 15 m; the choice depends on its place alone.

## 4. When

* Runway, taxiway and guard lights: sun below 6 deg (fade 6.5-5.5) or visibility under 5 km. Approach lights, flashers and PAPI of the landing runway: always.
* Ends: `app.traffic.runway()` (or `app.runwayMode()` without traffic): threshold, wing bar and end lamps of the ends in use; approach lights of the landing end. A closed runway is dark.
* Stop bars: lit; open while an aircraft moves towards the bar within 45 m or is over the next 90 m. The bars of the rapid exits stay lit.
* Entrance lights: red while a landing aircraft is below 95 m or a fast aircraft has still to pass the crossing, until 3 s before it does. Take-off hold lights: red while an aircraft is
  in position and another is on the runway ahead of it. These two rules are simplified (`inf`).

## 5. In the page

`SHA.lights`: `info()`, `levels()` (level per group), `force('auto' | 'on' | 'off')`, `gain` (display factor, 1), `landing` (null, or a list of ends to show as landing ends). `?lights=0` leaves
the package out. The extension adds the legend line only when it runs.

## 6. Checks

* `build_lights.py --check`: the stored files are what the inputs give.
* PAPI from 2, 3 and 4 deg at 2.2 km: four red; two red (nearest the runway) and two white; four white. The simulated 14:22 landing stays at 2.94-2.99 deg at the cockpit from 7 km to
  700 m, so its pilots would see two and two.
* Rules against the simulated traffic (node, two movements of 2026-11-10): the bar of H7 opens 32 s before the take-off roll of the 777, while it moves onto the runway, and closes behind
  it; the entrance lights ahead of the rolling aircraft go out one after the other, 3 s before it reaches them.
* Cost (software renderer, tower view at night, 960 x 540, median of 15 frames, lights on against `force('off')`): high tier 928 / 899 ms, low tier (768 x 432) 458 / 444 ms: 3 % each.
  JavaScript 0.02 ms per frame without traffic, below 1 ms with it. Not measured on a graphics chip or a phone.
* With the traffic, the film's day and the other packages of the same checkout: no console warning or error in the line-up, taxi and approach views; `SHA_MASTS` stays valid (no pavement and no placement input is touched); `tools/live/build_artifact.mjs` builds with the new data script (tried before the last small edits).

## 7. Limits

* Nothing here is surveyed: see s.1. The real approach light pattern may be single lamps with several crossbars instead of barrettes.
* The two approach rows of 36R that fall on Huqingping Highway (780 and 810 m) are carried by a steel frame across it (s.8). How the real ones stand there is not known.
* Not drawn, because the notes do not say whether they exist: rapid exit indicator lights, intermediate holding position lights, stand lead-in lights, turn pad lights.
* Obstruction lights are a package of their own since 2026-12-23: `js/live/obstruction_lights.js`, `docs/phase5/surroundings.md` ("Red lamps").
* No light falls from the lamps on aircraft or objects, only the pools on the ground. Worked out, that is almost nothing: a nose wheel 12 m in front of a runway centreline lamp gets 33 lx, a belly
  4 m up 15 m before the lamp 0.07 lx, an engine 21 m beside an edge lamp 0.5 lx (the beams are 3.5 deg high and point along the runway). The sky alone gives 1,440 lx with the sun at 1 deg and
  1,660 at 1.4 deg (the film's take-off), so the best case is 2 %. Only on a dark night away from the apron would a nose wheel show it.
* The lamps do not take part in the shadows or reflections of the renderer; on a wet runway there is no mirror image.

## 8. Rows across a road, and the visual screens (2026-12-23)

* **Frame across the highway.** `build_lights.py` cuts every row against the streets of the map as wide as the ground draws them. Two rows of 36R fall on Huqingping Highway. From 300 m outwards the rows of
  that end now climb 1 in 66 (`over_road`, inf), and a lattice frame of 50 m with its feet 2.5 m beside the road carries the two, underside 6.0 m above it (`masts['36R'].frame`, `frameBody` in `airfield_lights.js`).
* **Visual screens.** The AIP (mirror) names screens 388 m beyond both ends of 18R/36L. Photograph 22 of `docs/phase1/photos_credits.md` (2026-05) shows both: slanting red and white stripes towards the runway, a
  grey back. Laid over the map through 14 points (ditches and roads of OpenStreetMap, residuals 0.3-7 pixels = 2-25 m) they stand 362 m and 376-404 m beyond the ends and are 213 and 247 m long: 388 m and
  220 m are drawn. The height, 6 m, is an estimate from the same picture (4 to 8 m). `SHA.lights.screens = false` hides them. **In the film they fill the background of c02_brakes** (head on, looking south), as they do at the airport. The approach rows of 36L and 18R climb 1 in 66 as well, so that the lamps look over their screen. Not on the low tier.
* **Faint lamps by day.** `RESP.day` is [1.6, 0.8] instead of [1.0, 0.95]: a lamp that adds a tenth of the picture's white shows about twice as strong, a near one hardly changes. In the opening shot the rows
  before 36R were nearly invisible although the camera is in their beam.
* `node tools/airport/test_ground.mjs` checks the frame's feet, that no other row stands on a street, and that the rows look over the screens.
