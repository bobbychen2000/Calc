# Phase 4: the measured airport

What stands at Hayward in the app since 2026-12-25, where it comes from, how it was checked and what is open. The plan it was built from is
`docs/phase4_design.md`. obs = read or measured in a source, inf = worked out, with the reason in the data.

## 1. What was built

| Part | What stands there | Files |
|---|---|---|
| Ground | heights of the field every 4 m from the laser survey, runways smooth; hills to 40 km with the curve of the Earth; the Bay, 79 ponds and creeks, two lakes | `data/ground/`, `js/world/{field_ground,terrain,water}.js` |
| Pavement | one measured surface for the picture, the site model and the wheels; ground photographs of 0.6 m a pixel round the field and 1.2 m to 1.9 km; the town (NAIP flown 2024-05-20, 13.8 x 8.1 km along the runways) at 2.2 m a pixel under the final of 28L and 28R, up to 8 m at its border; 8 m to 12 km; cracks and patches of the asphalt at 0.26 m | `data/ground/pavement.js`, `js/world/tex/` |
| Buildings | 70 buildings with 378 doors and 153 windows: 17 T-hangar rows (192 doors), box and private hangars, the terminals of the two companies on the ramps, the airport's terminal, Fire Station 6 with its training ground, the former Air National Guard hangar; fuel tanks, two bridges, wall lamps | `data/buildings/buildings.js`, `js/live/buildings.js`, `js/world/building_kit.js` |
| Tower | shaft, walkway, cab with glass that leans outward, railings, beacon drum, 16 antennas, ladder, dish, the blocks at its foot. The Tower view stands in the cab, 18.5 m above the ground | `js/world/tower.js` |
| Town | in the data 21,663 houses and halls to 4 km and 20,000 trees; about four fifths of the houses are drawn (17,395) and 19,977 trees, because over the last 900 m before the edge of the source they thin out into the photograph; 6,448 street lamps to 3 km | `data/buildings/town.js`, `js/world/town.js` |
| Signs | 110 on legs, 4 red fields with words and one without, 7 black and yellow fields on the ground | `data/signs/signs.js`, `js/world/signs.js` |
| Paint | 36.7 km of lines in 46 kinds, 23 hold bars, 182 tie-down tees, 61 road words, the marks of both runways | `data/signs/marks.js`, `js/live/markings.js` |
| Lights | 130 runway lights, 157 taxiway lamps and reflectors, VASI, PAPI, end lights, beacon; switched as the FAA tells its towers | `data/signs/lights.js`, `js/live/lights.js`, `js/env/lighting/controller.js` |
| Field gear | 6 wind cones that follow the reported wind, segmented circle, weather station, localiser, 18 poles | `js/world/field_gear.js` |
| Ramp life | 286 parking places (174 painted tees), ropes, chocks, cones, 9 fuel trucks, fences and gates | `data/ramp/`, `js/world/{ramp_life,ramp_models,fences}.js` |
| Airport data | taxi lines on their paint (124 of 143), measured widths, places with stand point and direction, taxi graph | `data/hwd_airport.*`, `data/hwd_taxigraph.*`, `tools/airport/merge_phase4.py` |

The switch between the old and the measured model is `js/world/site_model.js` (`?site=old` in the address, `HWD_SITE=old` in Node).

## 2. Sources and licences

The full table with terms and notices is in `docs/ATTRIBUTION.md`; every data folder has a `SOURCES.json`.

| Source | Date | Licence | What it gave |
|---|---|---|---|
| USGS 3DEP laser survey CA_AlamedaCo_2_2021 | flown 14 and 15 August 2019 | public domain | ground, roofs, tower, signs, lamps, all paint (brightness picture of 0.2 m), trees |
| USGS 1/3 arc-second heights | versions of 2025 and 2026 | public domain | hills |
| USDA NAIP, 0.6 m | 2016, 2018, 2020, 2022, 2024 | public domain, credit asked for | photographs, colours, pavement, what changed since the survey |
| NOAA station 9414688; U.S. Census TIGER 2025 | read 2026-12-25 | public domain | level and outline of the Bay |
| OpenStreetMap | 2026-11-12, town 2026-12-25 | ODbL 1.0 | houses of the town, streets, ids and names, some lines and outlines, fences |
| FAA: NASR, Chart Supplement, diagram AL-5015, advisory circulars, orders | 24 December 2026 | U.S. Government works | runways, words and sizes of signs, light rules, letters |
| Copernicus Sentinel-2 | 2024 to 2026 | free, notice needed | dates of the two newest hangars |
| Public papers and pages of the City of Hayward, trade press | below | copyright; printed figures only | number, size and kind of doors, years |

**Papers behind `data/buildings/facts_doors.json`**, all read on 2026-12-25. Figures only: no plan, map or drawing was measured or kept.
City of Hayward (hayward-ca.gov): hangar waiting list application with sizes (August 2023), rates and charges (July 2025), pages on hangars, transient parking and the business directory, waiting list policy
(August 2026), airport map (June 2026), layout map (February 2021), master plan (April 2002), Fire Station 6 page. Council files (hayward.legistar.com): RPT 19-331, RPT 20-208, RPT 21-460, CONS 21-461, RPT 22-337, RPT 23-451,
CONS 24-605, RPT 26-052, CONS 26-289, and matters 8790 and 8968. Others: haywardhangars.com, ainonline.com, businessairportinternational.com, aviationpros.com, localnewsmatters.org, thepioneeronline.com.

**Photographs, looked at only.** None is in the repository, nothing was measured on one.

| No | Author, year | Licence | What it showed |
|---|---|---|---|
| P1, P7 | Bill Larkins, 2007 | CC BY-SA 2.0 | tower and hangars from the field; the hangar with the stepped front |
| P2 | Chris Hunkeler, 2020 | CC BY-SA 2.0 | sliding leaves on the Green Ramp |
| P3, P4, P5 | Johnson Earls, 2008 | CC BY-NC-ND 2.0 | T-hangar door, lane and end wall, inside |
| P6 | "Images by John 'K'", 2009 | CC BY-NC-ND 2.0 | four leaves, red band, lamp |
| P8 | aaron_anderer, 2012 | CC BY-ND 2.0 | tower from the field |
| P9 | localwiki.org contributors, no date | CC BY 4.0 | tower from below |
| P10 | soullovesound, 2011 | CC BY-NC 2.0 | roofs on the east ramp |
| P11 | michaelestigoy, 2020 | CC BY-NC 2.0 | the building that made room for the new hangar |

The addresses are in `docs/ATTRIBUTION.md`.

## 3. Numbers

| What | Value |
|---|---|
| Heights against the FAA's six surveyed runway points | worst 2.5 cm; highest points of the four touchdown zones 5.5 cm |
| Heights against raw laser points, 23,460 cells of 1 m at 33 places (review) | 3.6 cm RMS, on pavement 2.3 cm |
| Roofs against raw laser points, 30 buildings (review) | within 3 to 8 cm |
| Signs against raw laser points, all 110 (review) | median 4 cm in place, 2 cm in length |
| Runway lights | 56 of 130 seen by the laser, the others by equal steps [inf] |
| Brightness of pavement and ground against the photograph | 0.98 to 1.05 by area, measured again on 2026-12-26 after the repair of the ground pictures |
| Colours and share of trees of the far hills | set on the photograph between 4 and 12 km: slopes to the north 65 % trees, to the south 31 % [inf beyond 12 km] |
| Triangles | field 350,000, hills 275,000, airport buildings 95,000, town 718,000 drawn (833,000 in the data) |
| Size | new data 1.7 MB, ground pictures 6.07 MB, of them 1.65 MB for the town (the old ones 6.0 MB) |
| Traffic engine, failed gates over seven recorded windows | 85 on the old airport, 75 on the new one (`docs/phase2_run.md` 21.3), 76 on the final airport (21.7); no wheel moves off the pavement any more |

## 4. Tests

| Command | What it holds |
|---|---|
| `node tools/world/test_ground.mjs` | heights, seams, water, one pavement for picture, site and engine; no edge line of a taxiway over grass |
| `node tools/buildings/test_buildings.mjs` | closed bodies; the foot of every wall, door and frame lies in the ground (19,000 places); roofs against the survey; doors on their walls; no building on a taxi line or a place; obs / inf honest; tower; nothing before the glass of the cab; the free camera stays out of every building and does not hop at a wall; town, and no row of trees where a power line hangs |
| `node tools/signs/test_signs.mjs` | places, words, colours, switching; paint 1 to 4 cm above the ground; no yellow line over a white runway mark or a red field; lead lines straight beside the centre line; eleven signs without words |
| `node tools/ramp/test_ramp.mjs`, `replay_life.mjs` | ropes, chocks, tugs, trucks, fences |
| `node tools/ramp/test_parked.mjs`, `jobs/parked.mjs` | parked aircraft from the photograph (section 7) |
| `python3 -I -B tools/check_airport.py` | the airport data, section 10 for this phase; sources; privacy |
| `node tools/page/build_page.mjs` | every ground picture named in `js/world/tex/pictures.json` is in the page |

Pictures: `jobs/airport.mjs` (the same cameras for everybody).

## 5. Reviews and repairs (2026-12-25 and 26)

Two independent reviews: one read the data against the original sources again, one looked with the eye of somebody who flies there. Both found the airport right in its large lines and named single faults. Repaired since, for buildings, signs and paint:

- The dish on the tower's walkway no longer stands in the Tower view.
- Walls, door leaves, frames and glass start under the lowest ground of their own length. Before, about 80 places of half a metre at four buildings were open at the foot.
- The free camera stays 1 m above a roof instead of going into a hangar. It goes up before it reaches a wall, comes down when no building is within 2.5 m, and takes about 0.3 s for it, so that it does not hop beside a wall.
- Yellow lines stop at the white runway marks and at red fields, as the laser picture of 2019 shows them and AC 150/5340-1M 4.2.3 asks. Three lead lines (LL14, LL15, LL27) that wandered beside the centre line are straight.
- The flag pole beside the tower is marked inf: a photograph shows it, the laser survey does not. The doors of the fire station and some sizes and places are marked inf.

For the ground:

- The yellow edge lines of the taxiways lie on asphalt over their whole length (114 lines, 13.2 km). The drawn asphalt was up to half a metre too small in bends, and 180 m of line ran over grass.
- Two pieces of old asphalt that were drawn as grass are asphalt: a stub south of taxiway Z and a pad at the south-east end of the field. So are the whole pad of the compass rose, half of which was blurred photograph, and a strip at the wall of the
  jet centre's new hangar.
- The old shadows at the foot of the halls are painted out of the ground picture. They looked like a gap under the wall, most of all at the white hall beside the terminal.
- The town has a picture of its own, and the houses thin out toward the edge of their source. Before, the ground under the finals was a smear of 8 m a pixel, and the houses ended at a line.

An independent check of these repairs found the camera hopping beside walls (repaired, above) and a straight row of about 130 trees, 30 to 38 m high, across the final of 28L and 28R. They were laser points on the wires of a power line.
`tools/buildings/make_town.py` now takes the points on wires out before it looks for trees, here and on the second line along the shore; what grows under them is drawn, at most 11 m high.

## 6. Open

- **Eleven signs stand blank**, because nobody knows their words: five direction signs (sg058 to sg062) and six information boards (sg104 to sg109). One photograph of each would do.
- **Parked aircraft** (section 7): 21 of the 128 aircraft on the photograph are not drawn (section 7 names them); in recorded hours up to 30 more give way to real aircraft, because these taxi through the rows as the engine draws them. Not tested: live mode with a full day of traffic.
- **Blocks without houses** north and north-west of the airport, where OpenStreetMap has no outlines.
- Door sides of three hangars are the likelier of two (204801537, 204797805, 204798813). Wall colours of rows A to E and of most small buildings were not seen on any picture. Heights of the fire station and its training ground come from shadows, about 1 m.
- Not drawn because no source shows them well enough: the outer fence, two rows of small words at the boundary line, rings on the north-east tees.
- Not drawn either: the pylons and wires of the two power lines, one across the final of 28L and 28R, one along the shore. The laser survey shows both.
- Not tested here: a graphics chip (frame time), a real phone with the new ground pictures.
- Everything else that the reviews and the builders left for later: section D of `docs/KNOWN_FLAWS.md`.

## 7. Parked aircraft from the photograph (OD20)

An aircraft that is switched off sends nothing, so it is in no recording and in no live feed, and the ramps looked empty. The owner's decision (`docs/PLAN.md` OD20): aircraft stand where the aerial photograph shows them, clearly marked as
inferred.

| What | Source | Mark |
|---|---|---|
| that one stood on the place, and its direction | USDA NAIP 2024, read by hand twice, the second time without the first list (`tools/ramp/parked_seen.json`: 121 of the 128 aircraft on the photograph, with position, direction, span, length, kind and errors) | obs |
| that one stands there now | - | inf |
| type | chosen by a fixed seed among the types common at Hayward (`data/ga_types.json`) that fit the span and the length read | inf |
| paint | a generic scheme of the library, the same in every session and in every part of a film | inf |

**The photograph shows 128 aircraft on the airfield, 121 of them are in the table, 107 are drawn.** Not in the table are seven, all in the north-east: five that stood where the jet centre's hangar of 2026 stands now, one along a painted taxi
lane, one in the middle of a lane before a hangar. Of the table 14 are left out: seven where the reading leaves a doubt or that stand on no place (one whose nose cannot be told from its tail, one with its wing at the back, one that is a
light twin or a small jet, three that touch each other in plan, one beside its place), six that stand on or beside a taxi line, one with a wheel off the drawn pavement.

The middle of the wing stands on the stand point of the place, 0.5 m from where it was read in the middle and 1.8 m at most; between two wing tips is 1 m or, on 12 closer pairs, at least 0.6 m. 94 wear a model of the library (C172 38, P28A 24,
C152 19, SR22 9, C182 3, Phenom 300 1). 13 are plain stand-ins: twins, small and large jets, turboprops and sizes that the library lacks. A P28A read with a span of 9.1 m is the version of before 1974; as in the whole app one model stands for
every version of a type.

**Files.** `tools/ramp/measure_plan.mjs` measures the outlines of the drawn aircraft (`tools/ramp/plans.json`; again after a new model or a changed stand-in), `tools/ramp/build_parked.py` makes `data/ramp/parked.js` (4.6 kB) from the table,
`js/live/parked.js` draws them, `js/world/ramp_life.js` ties them down (ropes where the place has rings, chocks for all, cones at jets).

**Real aircraft go first.** The traffic engine does not know the parked planes and is unchanged. In a recording the whole hour is known: `tools/ramp/clear_parked.mjs` runs the engine over it and writes into the pack (`pack.parked.out`) every place
that an aircraft of the hour uses or that the outline of a drawn one comes nearer to than 1.5 m (plus 5 cm), so nothing appears or vanishes in view. `tools/live/build_replay.py` does it for every pack it makes (10 to 90 s an hour). **Run it again
after a change of the engine, of the airport data or of the planes**; `--check` says whether a pack is up to date, and the page is not built with an old list. Live, and in the relay's own replay, a plane goes as soon as the reports that are not
shown yet lead an aircraft to its place or within 1.5 m of it, and it does not come back in that session.

| Recorded hour | left out | nearest a real aircraft comes to one that stands |
|---|---|---|
| weekend | 19 | 1.52 m |
| weekday | 8 | 1.89 m |
| heli | 30 | 1.53 m |
| pat | 18 | 1.61 m |
| night | 3 | 2.47 m |
| od3s (film) | 2 | 2.83 m |
| od3p (film) | 18 | 2.32 m |

**In the app.** A click or a tap opens a card that says in plain words that this is a parked aircraft placed where the photograph of 2024 shows one, that it sends no signal and is not live, and that type and paint are assumed; no identity, speed or
height. They are in no list, count, label, statistic, runway movement or the ATC sheet. One line above the rows of the tabs All, on which the app opens, and Ground says how many there are (on a phone once the sheet is pulled up); the About
sheet and the end cards of the films say it too.

**Drawing.** Far away (more than 1.2 m a pixel) the planes of a type are one plain shape of 130 triangles in the main colour of their paint; nearer, they are one batch of the library with its four levels, or one stand-in. The file of a type is asked
for when one of its planes is near enough to need it, or is there anyway for the aircraft of the feed. 1600 x 900, one frozen instant of the weekend hour (88 planes), all passes counted, in software (no graphics chip here):

| View | draws, without -> with | triangles | time of a frame |
|---|---|---|---|
| Overview | 803 -> 848 | 1.88 -> 2.21 million | + 1 % |
| Tower | 477 -> 544 | 1.56 -> 2.61 million | + 22 % |
| Green Ramp from 40 m | 430 -> 558 | 1.64 -> 3.29 million | + 43 % |

Download: 4.6 kB for the list. In the Overview no file of a type is fetched for them; close to a ramp the C182 and the SR22 (3.2 MB) come if no aircraft of the feed has brought them, about 25 MB of graphics memory (783 -> 807 MB in all).

**Tests.** `node tools/ramp/test_parked.mjs` (a place each, pavement, walls, taxi lines, neighbours, wheels on the ground, the same in two sessions, live), with `--models` the measured outlines as well, with `--hours <packs>` against recorded
hours; `RELAY=none node livetest.mjs jobs/parked.mjs`, again with `MOBILE=1` (a real click, the card, lists and counts).
