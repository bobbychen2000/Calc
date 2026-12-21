# terrain: scout:terrain  (journal wf_02c4cfdc-9eb)

- **plan_path**: /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/terrain/plan.md
- **summary**: I wrote the terrain plan; nothing in the repo changed (git status clean at e3218d6). The only writes outside the scratchpad are the downloads, which are now in /home/user/Calc/sfo3d/refs/cache/dem/ and refs/cache/landcover/, each with a SOURCES.json. No renders were done: the film batch held Chromium, so the view strings are computed from the logged aircraft positions, not tested.

Why the climb-out shot is wrong: today's procedural terrain is off by up to about 200 m. The ground under the aircraft at d_climb 100 % is 209 m instead of 6 m (3DEP), San Bruno (El Camino) is 77 m instead of 2 m, Mt Tamalpais is 31 m instead of 784 m. The urban mask turns houses off above 110-180 m of that fake height, so San Bruno draws as beige dunes.

1. **Consumers (§1).** Every user of Terrain is listed with line numbers. Outside terrain.js only these are used: `new Terrain()`, `buildMeshes`, `height()` (camera clamp and test_c3), `regionRGBA` → `uRegion`, `REGION` and `polySDF`. Both renderers use the region masks the same way: G is urban and is also passed to `urbanSample` as density, B is forest noise, A is freeway, and the shore and urban weights are gated by height. The plan also lists everything that assumes the ground is at GROUND_Y: 3-D units at y 3.0 (four partly outside the airport polygon), aircraft on the ground at other airfields (Hayward would be buried 12 m), invariants AGL, phone artifact, build and tests.

2. **Vertical frame (§2), now verified.**
   - Scene y = NAVD88 height − 0.99288 m (FAA 13.1 ft field elevation = GROUND_Y 3).
   - 3DEP is NAVD88 (tile metadata). FAA airport surveys use NAVD88 (AC 150/5300-18C §2.2.2); NASR itself states no vertical datum. At the 8 runway ends, 3DEP 1/3″ is 0.06-0.20 m below the NASR elevations, so the datums agree.
   - Seven NOAA stations give mean sea level 0.97-1.01 m above NAVD88, so the Bay plane at y = 0 sits at local mean sea level within ±0.03 m. "9414749" does not exist (404); none of the four stations within 11 km publishes NAVD88.
   - 3DEP fills the Bay and ocean with exactly 0 m.
   - The real airfield is 0.9-7.6 m NAVD88 (median 2.58), so the flat airport at GROUND_Y is up to about 3 m higher than reality; kept by the owner's rule.
   - Upper Crystal Springs is shipped at OSM 87 m but 3DEP says 84.86, so its water item would sit 2.1 m above the real lake surface.

3. **Data access (§3), all tested from this machine.**
   - Elevation: S3 "current" tiles n38w123, n38w122, n39w123, n39w122, n38w124, n39w124 (sizes 0.3-60 MB each), read as Cloud-Optimized GeoTIFF windows over HTTP with rasterio (installed). Cached: a 1″ crop of the whole region (43.7 MB, too big for sync.py to commit) and a 1/3″ crop of ±8 km (7.2 MB).
   - The 1/3″ data is worth it near the airport: it differs from 1″ by 1.87 m RMS, 8.2 m p99, up to 17 m.
   - Land cover: NLCD 2021 land cover, impervious % and impervious descriptor, via the MRLC WCS 2.0.1 (EPSG:5070; a 3 km test box returned in 0.9 s). Licence CC0, quoted. NLCD water matches the NAIP shoreline with IoU 0.969, much better than the DEM's zero fill (0.787).

4. **Implementation (§4).**
   - New tools: `tools/terrain/fetch_sources.py`, `build_terrain.py`, `check_terrain.mjs`.
   - Heights ship as `data/terrain/sfo_dem.bin`, about 2.4 MB gzipped: three uint16 rings (10 m to ±5 km, 30 m to ±20 km, 120 m to ±62 km). The water bed, minimum land height and a flat-zone weight are baked in; the flat zone leaves out the Millbrae slope, where the airport polygon runs up to 16 m above field level.
   - Land cover ships as `sfo_landcover.bin`, about 2.6-3.0 MB: `uRegion` keeps its channels with observed data, plus a new `uRegion2` (shrub, grass, irrigated green, barren).
   - The loader handles the phone artifact's `.wasm` renaming and fails clearly instead of falling back to procedural terrain.
   - `height()` rules: DEM rings blended at their edges, lakes, flat zone over 300 m, NAIP shoreline.
   - Shader changes in both renderers: no height gate on urban or forest, shore band only next to water, commercial blocks for dense areas instead of sparse ones, inland lake look, `CITY_RECT` moved to [-10500,-10500,16000,16000].
   - Mesh: nested rings, 691k vertices on high (699k today) and 176k on low (276k today), with 45 m cells 8 km out instead of 213 m.
   - Measured today in Node: each `height()` call costs 5.5-6 µs and the high-tier mesh takes 4.0 s; expected afterwards about 0.3-0.5 s.
   - Also: Crystal Springs levels from 3DEP, a terrain hook for aircraft at other airfields, a delete/keep list, docs and attribution.

5. **Verification (§5).** Eleven numeric gates with thresholds, plus exact job_views command lines with flock: d_climb at 0, 50 and 100 % (`look:-1747,144,-1170,136.5,11,175,42`, `look:-2496,252,-1539,120.5,13,222.5,42`, `look:-3233,368,-1918,104.5,15,270,42`), two Bay approach views plus one looking west at the Peninsula, overview, blend zones, lakes, airport views, and a low-tier pass.
- **blockers**: 
  - No renders made: Chromium was held by run_track.sh (until about 04:00Z). The view strings in plan §5.2 are computed from the logged aircraft positions, not rendered.
  - Freeway source needs the owner's decision: the NLCD 2021 impervious descriptor's road classes were derived by USGS from 2018 HERE NavStreets (the product is released CC0). The alternative is OSM motorways (ODbL). Plan §6 question 1.
  - The 1″ region crop has a 1-pixel nodata line along the tile seams (bounds not snapped). fetch_sources.py must regenerate it with snapped bounds; until then the analysis fills it.
  - MSL at SFO is interpolated as NAVD88 + 0.98 ± 0.03 m: no NOAA station within 11 km publishes NAVD88, and the task's '9414749' does not exist (404).
  - The land-cover albedo palette is inferred until per-class colours are measured on NAIP (owner approval for the NAIP overview reads).
- **sources**: 
  - [1]
    - **name**: USGS 3DEP 1 arc-second DEM tiles n38w123, n38w122, n39w123, n39w122, n38w124, n39w124 (current)
    - **url**: https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/1/TIFF/current/
    - **licence**: US public domain (USGS); https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits
  - [2]
    - **name**: USGS 3DEP 1/3 arc-second DEM tile n38w123 (current), cropped to world +-8 km
    - **url**: https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/13/TIFF/current/n38w123/USGS_13_n38w123.tif
    - **licence**: US public domain (USGS)
  - [3]
    - **name**: 3DEP tile metadata USGS_1_n38w123.xml (NAVD88 altdatum)
    - **url**: https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/1/TIFF/current/n38w123/USGS_1_n38w123.xml
    - **licence**: US public domain (USGS)
  - [4]
    - **name**: TNM Access API products query (1 arc-second listing)
    - **url**: https://tnmaccess.nationalmap.gov/api/v1/products
    - **licence**: US public domain (USGS)
  - [5]
    - **name**: NLCD 2021 Land Cover / Impervious / Impervious descriptor via MRLC WCS 2.0.1
    - **url**: https://www.mrlc.gov/geoserver/mrlc_download/wcs
    - **licence**: CC0 1.0 / US public domain (USGS data release doi:10.5066/P9JZ7AO3)
  - [6]
    - **name**: NLCD 2021 Products data release page (rights statement)
    - **url**: https://www.usgs.gov/data/national-land-cover-database-nlcd-2021-products-ver-20-june-2026
    - **licence**: CC0 1.0
  - [7]
    - **name**: MRLC NLCD class legend
    - **url**: https://www.mrlc.gov/data/legends/national-land-cover-database-class-legend-and-description
    - **licence**: US Government web page, public domain
  - [8]
    - **name**: Impervious descriptor class table (Earth Engine catalog of the USGS NLCD release, secondary)
    - **url**: https://developers.google.com/earth-engine/datasets/catalog/USGS_NLCD_RELEASES_2019_REL_NLCD
    - **licence**: describes USGS public-domain data
  - [9]
    - **name**: USGS copyrights and credits policy
    - **url**: https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits
    - **licence**: US Government web page, public domain
  - [10]
    - **name**: NOAA CO-OPS datums 9414290, 9414317, 9414750, 9414746, 9414764, 9414688, 9414523, 9414131, 9414458, 9414392
    - **url**: https://api.tidesandcurrents.noaa.gov/mdapi/prod/webapi/stations/9414290/datums.json?units=metric
    - **licence**: US Government work (NOAA), public domain
  - [11]
    - **name**: FAA AC 150/5300-18C (vertical control NAVD 88, s.2.2.2)
    - **url**: https://www.faa.gov/documentLibrary/media/Advisory_Circular/150-5300-18C.pdf
    - **licence**: US Government work (FAA), public domain
  - [12]
    - **name**: FAA NASR APT_BASE / APT_RWY_END (cycle 2026-09-03, already cached)
    - **url**: refs/cache/xcheck/faa/03_Sep_2026_APT_CSV.zip
    - **licence**: US Government work (FAA), public domain
