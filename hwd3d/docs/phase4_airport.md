# Phase 4: the measured airport

What stands at Hayward in the app since 2026-12-25, where it comes from, how it was checked and what is open. The plan it was built from is
`docs/phase4_design.md`. obs = read or measured in a source, inf = worked out, with the reason in the data.

## 1. What was built

| Part | What stands there | Files |
|---|---|---|
| Ground | heights of the field every 4 m from the laser survey, runways smooth; hills to 40 km with the curve of the Earth; the Bay, 79 ponds and creeks, two lakes | `data/ground/`, `js/world/{field_ground,terrain,water}.js` |
| Pavement | one measured surface for the picture, the site model and the wheels; ground photographs of 0.6 m a pixel round the field, 1.2 m to 1.9 km, 8 m to 12 km; cracks and patches of the asphalt at 0.26 m | `data/ground/pavement.js`, `js/world/tex/` |
| Buildings | 70 buildings with 378 doors and 153 windows: 17 T-hangar rows (192 doors), box and private hangars, three jet centre terminals, the airport's terminal, Fire Station 6 with its training ground, the former Air National Guard hangar; fuel tanks, two bridges, wall lamps | `data/buildings/buildings.js`, `js/live/buildings.js`, `js/world/building_kit.js` |
| Tower | shaft, walkway, cab with glass that leans outward, railings, beacon drum, 16 antennas, ladder, dish, the blocks at its foot. The Tower view stands in the cab, 18.5 m above the ground | `js/world/tower.js` |
| Town | 21,663 houses and halls to 4 km, 20,000 trees, 6,448 street lamps to 3 km | `data/buildings/town.js`, `js/world/town.js` |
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
| Brightness of pavement and ground against the photograph | 0.97 to 1.04 by area, before the last change of the pavement colour |
| Colours and share of trees of the far hills | set on the photograph between 4 and 12 km: slopes to the north 65 % trees, to the south 31 % [inf beyond 12 km] |
| Triangles | field 350,000, hills 275,000, airport buildings 95,000, town 833,000 |
| Size | new data 1.7 MB, ground pictures 4.4 MB (the old ones 6.0 MB) |
| Traffic engine, failed gates over seven recorded windows | 87 on the old airport, 77 on the new one (`docs/phase2_run.md` 21.3); no wheel moves off the pavement any more |

## 4. Tests

| Command | What it holds |
|---|---|
| `node tools/world/test_ground.mjs` | heights, seams, water, one pavement for picture, site and engine |
| `node tools/buildings/test_buildings.mjs` | closed bodies; the foot of every wall, door and frame lies in the ground (19,000 places); roofs against the survey; doors on their walls; no building on a taxi line or a place; obs / inf honest; tower; nothing before the glass of the cab; the free camera stays out of every building; town |
| `node tools/signs/test_signs.mjs` | places, words, colours, switching; paint 1 to 4 cm above the ground; no yellow line over a white runway mark or a red field; lead lines straight beside the centre line; eleven signs without words |
| `node tools/ramp/test_ramp.mjs`, `replay_life.mjs` | ropes, chocks, tugs, trucks, fences |
| `python3 -I -B tools/check_airport.py` | the airport data, section 10 for this phase; sources; privacy |
| `node tools/page/build_page.mjs` | every ground picture named in `js/world/tex/pictures.json` is in the page |

Pictures: `jobs/airport.mjs` (the same cameras for everybody).

## 5. Reviews and repairs (2026-12-25)

Two independent reviews: one read the data against the original sources again, one looked with the eye of somebody who flies there. Both found the airport right in its large lines and named single faults. Repaired since, for buildings, signs and paint:

- The dish on the tower's walkway no longer stands in the Tower view.
- Walls, door leaves, frames and glass start under the lowest ground of their own length. Before, about 80 places of half a metre at four buildings were open at the foot.
- The free camera stays 1 m above a roof instead of going into a hangar.
- Yellow lines stop at the white runway marks and at red fields, as the laser picture of 2019 shows them and AC 150/5340-1M 4.2.3 asks. Three lead lines (LL14, LL15, LL27) that wandered beside the centre line are straight.
- The flag pole beside the tower is marked inf: a photograph shows it, the laser survey does not. The doors of the fire station and some sizes and places are marked inf.

## 6. Open

- **Eleven signs stand blank**, because nobody knows their words: five direction signs (sg058 to sg062) and six information boards (sg104 to sg109). One photograph of each would do.
- **Parked aircraft.** Only aircraft that sent a signal are drawn; on the photograph of 2024 an aircraft stands on 107 of the 286 places.
- **Blocks without houses** north and north-west of the airport, where OpenStreetMap has no outlines.
- Door sides of three hangars are the likelier of two (204801537, 204797805, 204798813). Wall colours of rows A to E and of most small buildings were not seen on any picture. Heights of the fire station and its training ground come from shadows, about 1 m.
- Not drawn because no source shows them well enough: the outer fence, two rows of small words at the boundary line, rings on the north-east tees.
- Not tested here: a graphics chip (frame time), a real phone with the new ground pictures.
- Everything else that the reviews and the builders left for later: section D of `docs/KNOWN_FLAWS.md`.
