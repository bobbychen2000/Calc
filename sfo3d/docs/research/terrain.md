# Terrain around SFO (terrain lane, December 2026)

Code: `tools/terrain/` (offline, Python) -> `data/terrain/*.bin` -> `js/world/terrain_data.js` (loader), `js/world/terrain.js` (heights, mesh, lakes, land
cover, floors), `js/world/terrain_roads.js` (roads and bridges), `js/three/ground.js` + `js/three/roads.js` (materials). Check: `python3 tools/terrain/verify_terrain.py`.

## Pipeline (in this order; every step can be repeated)
| Step | Script | Output |
|---|---|---|
| downloads (resumable, hashes in `refs/cache/*/SOURCES.json`) | `fetch_sources.py`, `fetch_lidar.py` | `refs/cache/{dem,landcover,osm_terrain,lidar}` |
| DEM tiles -> world grids 2.5 / 10 / 30 m | `build_grids.py` | `refs/cache/terrain_work/{near,mid,far}.npy` |
| height field: airfield plane, shores, lakes, seats under the roads; calls `build_roads.py` | `build_height.py` | `height.npz`, `roads.bin` |
| shipped height files, mesh quadtrees per tier | `build_lod.py [tier]` | `height_*.bin`, `lod.bin` |
| land-cover classes | `build_cover.py` | `cover_*.bin` |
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
  wherever it would cover a road (`road_poke` in `build_lod.py`), so this stays small.
- Overlaps: an edge inside another carriageway of the same level has no barrier, no edge line. Carriageways less than 9 m apart share a paved median and one barrier.
- `data/buildings3d/roadways.glb` (the SFO interchange and terminal viaducts) is not built twice: its OSM ways are cut out and the ribbons meet its deck height.
- San Mateo-Hayward Bridge: 41.1 m vertical clearance above MHW at the charted racon (NOAA ENC); span lengths from the MTC
  fact page and Wikipedia (secondary sources: 750 / 375 / 292 / 208 ft, 871 trestle spans); girder depth, grades and the trestle height are inferred.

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

## Known limits
- `roadways.glb` has inferred deck levels. Highest model surface against the nearest lidar deck cluster at 1,071 stations: median -0.7 m, p05 -4.5, p95 +4.9 m
  (lidar minus model); example: OSM way 186398850 at (-1959, 524), lidar 18.05 m, model 13.46 m. The extremes (-8.3 / +11.5 m) are not checked one by one and may pair
  different structures of the interchange.
- The 120 m ring rounds far summits: Mount Tamalpais is 18 m low at its summit coordinate, 2 m low for the highest point within 150 m.
- Roads outside the near window (17.6 x 21.1 km) are only painted (class `paved`); no rail bridges; columns are
  inferred (spans 26 m under low decks, up to 75 m under high ones: the I-280 bridge over San Mateo Creek is not to its plans).
- The painted city blocks break along straight lines in the industrial area east of US-101 (seen from (-1500, 420, -2500) towards 330 deg).
