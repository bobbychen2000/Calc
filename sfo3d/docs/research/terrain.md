# Terrain around SFO (terrain lane, December 2026)

Code: `tools/terrain/` (offline, Python) -> `data/terrain/*.bin` -> `js/world/terrain_data.js` (loader), `js/world/terrain.js` (heights, mesh, lakes, land
cover, floors), `js/world/terrain_roads.js` (roads and bridges), `js/three/city.js` (buildings, trees), `js/three/ground.js` + `js/three/roads.js` (materials). Check: `python3 tools/terrain/verify_terrain.py`.

## Pipeline (in this order; every step can be repeated)
| Step | Script | Output |
|---|---|---|
| downloads (resumable, hashes in `refs/cache/*/SOURCES.json`) | `fetch_sources.py`, `fetch_lidar.py` | `refs/cache/{dem,landcover,osm_terrain,lidar}` |
| DEM tiles -> world grids 2.5 / 10 / 30 m | `build_grids.py` | `refs/cache/terrain_work/{near,mid,far}.npy` |
| height field: airfield plane, shores, lakes, seats under the roads; calls `build_roads.py` | `build_height.py` | `height.npz`, `roads.bin` |
| the freeways behind both landings of the San Mateo-Hayward Bridge, the bridge itself (replaces and appends strips; heights in NEAR stay as they are), and the ground under and beside them | `fetch_sources.py motorways approach_bridges dem1m_approaches`, `build_approaches.py --lidar`, `build_approaches.py` (`--seat`: only the ground) | `roads.bin`, `approaches_ground.npz` |
| vehicles on the freeways, the bridge and the airport roads (after every change of `roads.bin`) | `python3 tools/terrain/build_traffic.py` (about 35 s, files of the repository only), then `node --no-warnings tools/terrain/test_traffic.mjs` | `data/terrain/traffic.bin` |
| shipped height files, mesh quadtrees per tier | `build_lod.py [tier]` | `height_*.bin`, `lod.bin` |
| land-cover classes | `build_cover.py` | `cover_*.bin` |
| NAIP 2024 tiles (1.2 m, 0.6 m near San Bruno), lidar returns above ground | `fetch_naip.py`, `fetch_lidar_dsm.py` | `refs/cache/{naip12,naip06}`, `refs/cache/terrain_work/hag` |
| ground albedo images | `build_land.py [preview dir]` | `land_0..5.webp`, `land.json` |
| buildings and trees | `build_city.py [preview.png]` | `city.bin` |
`pack.py` holds the container format, `field.py` the numpy twin of `Terrain.height()`, `geodata.py` OSM -> shapely, `render_views.mjs` the named views.

## Frames and datums
World y = H(NAVD 88) - 0.99288 m: the FAA field elevation (13.1 ft) is `GROUND_Y` = 3; y = 0 is local mean sea level within 0.03 m. World x, z are NAD83(2011).
OSM and ADS-B are WGS 84 and get the shift of `js/geo.js` DATUM (`geodata.ll2w`). The lidar EPT is EPSG:3857 with a null datum shift: its longitudes and latitudes
are NAD83 and are NOT shifted (the first build shifted them by 1.6 m).

## Rules
- Airfield: the plane y = 3 inside `AIRPORT_LAND_ST` where 3DEP is at most 2.6 m above it, plus every airport building footprint + 18 m; blended to 3DEP over 160 m. Inside the
  plane 3DEP has y 0.29 to 2.57 (p05 to p95, median 1.60), so the plane stands a median 1.4 m, p95 2.7 m above the measured ground.
- Water: OSM coastline (NAIP 2024 seawall in its coverage), bed below 0. Lakes: level = mode of the hydro-flattened 3DEP surface, ring traced on that surface, so it
  closes against the dams. San Andreas 134.35 m, Lower / Upper Crystal Springs 84.88 / 84.86 m, Lake Merced 5.56 m, Pilarcitos 211.20 m NAVD 88 (2023 survey: the level varies).
- Roads: stations every <= 8 m; one sparse least-squares height profile for the whole network (ground at grade, lidar class 17 on bridges, small vertical
  curvature, surfaces that overlap at one level tied together). The ground is seated 0.24 m under the pavement. A bridge without deck returns is `inf`.
- The page lifts a cross section that lies below the drawn triangles: the middle half always, an edge touching a slope by at most 0.3 m. The mesh is split
  wherever it would cover a road (`road_poke` in `build_lod.py`), so this stays small: 3 of 47,579 stations by more than 1 m on the high tier. Behind the San Mateo-Hayward Bridge
  the limit is 0.75 m (`FAR_LIM`; high and ultra tier), because of the triangles.
- Overlaps: an edge inside another carriageway of the same level has no barrier, no edge line. Carriageways less than 9 m apart share a paved median and one barrier.
- `data/buildings3d/roadways.glb` (the SFO interchange and terminal viaducts) is not built twice: its OSM ways are cut out and the ribbons meet its deck height.
- San Mateo-Hayward Bridge: 41.1 m vertical clearance above MHW at the charted racon (NOAA ENC); span lengths from the MTC
  fact page and Wikipedia (secondary sources: 750 / 375 / 292 / 208 ft, 871 trestle spans). Measured (lidar): the first 200 m of its deck at both landings: west y 5.70 at the abutment, rising 3.13 %
  (CA_CaliforniaGaps_3_B23, 2023); east y 4.2 and level (ARRA-CA_SanFranCoast_2010; pavement behind the abutment the same in CA_AlamedaCo_2_2021). Inferred: the
  profile between (the measured western grade ends in a parabola of about 1 km that meets the published clearance; the trestle keeps the level of its eastern end), girder depth.
- Behind the landings the roads go on (`build_approaches.py`): CA-92 through Foster City, US-101 to z = 11.5 km, the 92 / 101 interchange and the street bridges
  over them; in the east CA-92 past the toll plaza to x = 22.0 km (the toll plaza's canopy and booths are not built).
  The ground beside them (x 5.6 to 11.4 km, z 4.7 to 11.6 km) is a 5 m field of its own, section `a0` of `height_hi.bin`, looked up between the 5 m ring of NEAR and the 30 m ring: the 3DEP
  1 m DEM seated under the pavements as in NEAR within 60 m of an axis, going over into the 30 m ring at 200 m. Its land keeps the measured height down to 0.3 m above the water plane
  (the rings: 0.6 m at the shore, 1.2 m from 40 m inland), as US-101 lies lower than that here.
  The streets of these bridges are only painted: each open end of a street bridge gets a 10 m slope into the ground [inferred]. Its stations carry flag 128 of `sb`; the page never lifts
  them and keeps them 0.1 m under the drawn ground, so only the end of the deck is seen, on its embankment.
  Medians, tapers and barriers at the edge of NEAR are worked out from the strips on both sides of it (`close_seam`): 14 stations of NEAR strips at x > 5556 got the wider half width or a cover flag.

## Look of the land (from 2026-12-21; three.js renderer only, the WebGL2 page keeps its painted city)
- Ground albedo: USDA NAIP 2024 (public domain, flown 2024-05-20) in six nested 4096 x 4096 windows, 0.8 m per texel at San Bruno, 1.2 m at the airport, 1.6 m
  under the climb, 3 m and 6.7 m around it (27 x 27 km). Streets, car parks, roofs, crowns, cemeteries, golf courses, infields and West Field are therefore observed.
- Digital number to albedo: 0.52 ((DN - d) / (255 - d))^2.45 with d = 8 / 15.5 / 25 for R / G / B (haze: makes the asphalt of US-101 and I-380, median DN 127 / 131 / 136,
  grey). Inferred: scale and exponent fitted to typical albedos (asphalt 0.09, airport PCC 0.28, freeway PCC decks 0.40, clipped white roofs 0.52),
  no field measurement. The page adds 22 % chroma (haze again, inferred; brightness unchanged). The shading of the slopes is divided out with the sun of the flight (azimuth 127, elevation 63 deg, fitted on 4.3 M slope pixels).
- Season: the flight is from May, the film from November. Herbaceous ground that is not watered (golf, cemeteries and pitches in OSM) is moved to the tone of dry
  grass, keeping its measured light and dark pattern. Inferred. Class means in the climb corridor: grass 0.15, scrub 0.12, trees 0.09.
- Cars and long shadows in the images are those of the flight: parked and moving cars are part of the ground picture and do not move.
- Buildings: 107,492 OSM footprints; height and roof (flat, gable, hip) fitted to the lidar survey of 2023 for 104,737 (`obs`), tagged or typical height for the rest (`inf`).
  765 footprints without a return on surveyed ground are not drawn. Outside the near window only footprints >= 500 m2. Inside the airport 764 buildings that have no model
  of their own; the page leaves out any that gets one in `data/buildings3d/integration.js`.
  Roofs take their colour from the images; walls, windows and doors are inferred.
- Trees: 197,116 crowns (local maxima of the lidar surface, green in NAIP) in the climb corridor; elsewhere the images show them flat.
- Motorways: surface tone from the images averaged over 5 m (which stretch is concrete, which asphalt). An edge line stops where it runs inside the lanes of another way at
  its level; between two edge lines that part lies a gore of at most 160 m. Its position follows the OSM topology, chevrons (only at carriageways with 3 lanes or more) are inferred.

## Runtime
- `Terrain.height` measured field; `meshY` the drawn triangle; `floorAt` the drawn ground, water or road surface (aircraft, vehicles and the camera stay above it:
  `Traffic` option `floorAt`); `coverArray()` class weights + relief normals (layer layout in the comment there); `lakes`, `decks.at`.
  Triangles over (x, z) must face up: the water material culls back faces.
- Mesh: 16 x 16-cell tiles of a 2:1 quadtree, cells 3.75 m (level 11) to 480 m; tolerance grows with the distance from the 28R climb corridor (`TIERS` in `build_lod.py`).

## Cost (high tier, 1920 x 1080, Mesa llvmpipe on 4 shared cores; one run each, old terrain -> this one)
| View | Triangles drawn | Seconds per frame |
|---|---|---|
| climb-out 500 ft | 0.87 M -> 4.14 M | 2.16 -> 3.84 |
| climb-out 1,500 ft | 0.61 M -> 3.04 M | 1.73 -> 3.30 |
| Bay aerial | 3.69 M -> 8.63 M | 4.07 -> 5.57 |

The first frames after a camera jump are included and other jobs ran at the same time, so read these as a ratio, not as a frame rate. Cheapest ways down:
the `road_poke` slope and `tol_per_m` of `TIERS` in `build_lod.py`.

With the look of the land (seconds per frame, median, one browser session per row, parts switched off in turn: `COST=1` in `tools/terrain/render_views.mjs`):
| View, size | All | No buildings | No trees | No shadows cast by the city | No buildings and trees |
|---|---|---|---|---|---|
| climb-out 500 ft, 960 x 540 (before the shadow ranges were shortened) | 2.70 | 2.18 | 2.05 | 2.06 | 1.28 |
| I-380 interchange, 960 x 540 (the same) | 2.71 - 2.87 | 2.18 | 2.38 | 2.30 | 1.66 |
| climb-out 500 ft, 2560 x 1440 (2 frames each) | 11.46, repeated 10.36 | 10.54 | 10.37 | 9.64 | 7.28 |

At 2560 x 1440 the browser holds 7.6 GB (largest process 5.6 GB, 1.84 GB of textures); at 960 x 540 it reached 8.6 GB (6.6 GB). The first frame of a session takes 40 - 97 s (29 s before),
the second about 10 s; the cause was not profiled.

## Road traffic (22 Dec 2026)
- `build_traffic.py` makes lanes from the road strips, routes over the ramps and a timetable of slots 2 s apart that repeats after 1,024 s; `js/anim/roadtraffic.js` turns a time into
  the vehicles in view (no state: any moment can be asked for, in any order), `js/three/roadtraffic.js` draws them from one instance buffer. `?roadtraffic=0` switches it off. High tiers only.
- 20,900 vehicles in the timetable, about 7,000 on the road at once. The header of `traffic.bin` carries check values of `roads.bin`: if they do not match, the app draws no vehicles and says so.
- Flows: Caltrans AADT 2023 x 6 % for one Sunday early-afternoon hour, both ways [inferred share]; the through lanes of the model carry 12 % less than that on average. Per vehicle type, speed, colour, exit: inferred.
- On the airport's modelled decks the lanes move inwards where a car would stand in a parapet: free pavement measured in `roadways.glb` at and between the nodes (`inside` in `build_traffic.py`; at most 4.3 m).
- Shadow of a vehicle: a flat quad on the road. It ends at the barrier or edge of a deck (widths and barrier flags of `roads.bin`; arrays `dl`, `dr` of `traffic.bin` on the airport's decks). Depth: on the ribbons of `js/three/roads.js`, which have a polygon offset of factor 1, the quad moves 1.3 pixels' worth of depth along the line of sight; on the airport's decks it does not, otherwise it shows through the parapets from far away.
- Limits: no lane changes; streets carry no vehicles; airport roads carry none below the International Terminal (the passages are closed in the model) and none where the modelled deck stops for
  some metres; where the two carriageways of US-101 overlap in the road strips the vehicles of the inner lanes keep up to 1.8 m away from the drawn lane.

## Known limits
- `roadways.glb` has inferred deck levels. Highest model surface against the nearest lidar deck cluster at 1,071 stations: median -0.7 m, p05 -4.5, p95 +4.9 m
  (lidar minus model); example: OSM way 186398850 at (-1959, 524), lidar 18.05 m, model 13.46 m. The extremes (-8.3 / +11.5 m) are not checked one by one and may pair
  different structures of the interchange.
- The 120 m ring rounds far summits: Mount Tamalpais is 18 m low at its summit coordinate, 2 m low for the highest point within 150 m.
- The low and lite tiers (`height_lo.bin`) have no 5 m field behind the San Mateo-Hayward Bridge and the medium tier no finer mesh there: the page lifts the roads over the coarse ground.
- Roads outside the near window (17.6 x 21.1 km) and the approaches of the San Mateo-Hayward Bridge are only painted (class `paved`); no rail bridges; columns are
  inferred (spans 26 m under low decks, up to 75 m under high ones: the I-280 bridge over San Mateo Creek is not to its plans).
- Outside the images (27 x 27 km) the ground keeps the painted land-cover classes.
