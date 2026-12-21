# terrain: review:terrain:truth:r2  (journal wf_5145499a-908)

- **findings**: 
  - [1]
    - **id**: TR2-1
    - **severity**: major
    - **title**: The lake bank rule builds a 45 m wide platform at lake level on the downstream side of Crystal Springs Dam. It sits up to 37 m above the 3DEP 1 m ground, and the real crest is drawn 5 to 10 m too low
    - **evidence**: js/world/terrain.js:89 lifts any ground below level + 0.5 m within 45 m of the ring, fading out by 60 m. My lake probe (10 m grid, own point-in-polygon; scratchpad rev3_truth/lakes_probe.mjs) finds the largest lift at Lower Crystal Springs: (1197.8, 9964.1), 46 m from the ring, demY 55.34 lifted to 83.95. That is 94 cells (0.0094 km2), matching the doc.

I took a profile along the ring normal from (1153.7, 9977.4), direction (0.958, -0.288), and queried USGS EPQS at each point (best-available 3DEP at 1 m resolution, acquired 10/2023; rev3_truth/epqs.py). Values are y = NAVD88 - 0.993:
- s = 0: truth 88.73, height() 83.39
- s = 10: truth 93.86 (the crest), height() 84.39
- s = 20: truth 67.91, height() 84.39
- s = 30: truth 54.40, height() 84.39
- s = 40: truth 47.04, height() 84.39 (+37.4 m)
- s = 50: truth 47.04, height() 76.35
- s = 60: truth 47.00, height() 51.32

The drawn mesh is also wrong:
- high (45 m patch): s = 40 is 69.06 (+22.0 m), s = 60 is 63.43 (+16.4 m)
- low: s = 40 is 79.67 (+32.6 m), s = 50 is 77.08 (+30.0 m)

EPQS at 30 of the lifted cells (epqs_lift.py): max +37.1 m, median +12.5 m, 77 % more than 5 m above the 1 m ground. San Andreas Lake (70 cells) is lifted up to +7.4 m (median +3.8 m) above the 1 m ground on the dam's downstream face. The reservoir levels themselves are right: EPQS gives 84.88 and 134.35, the same as the shipped values.

terrain.md §11 and terrain.js:30-34 justify the lift by the 30 m lattice smearing the crest, and say the 1/3" crop was not fetched that far. The source is obtainable: EPQS answered every one of the 53 queries today, and 3DEP tile n38w123 covers the dam. The rule therefore replaces observed terrain with a synthetic plateau where the original data is available.
    - **suggested_fix**: Fetch the 1/3" (or 1 m) DEM around both dams. Draw the real crest (about 89.7 to 94.9 m NAVD88 at Crystal Springs) and the downstream face from it, for example as a dam-local fine patch or ring. Restrict the lift to the measured crest footprint instead of a 45 m band. Add a gate comparing height() across both dams with the 1 m values.
  - [2]
    - **id**: TR2-2
    - **severity**: minor
    - **title**: Over the Bay the traffic floor is the synthetic water bed (-2.6 to -11.6 m), so bodies can be drawn under the water plane and AGL is measured from the bed
    - **evidence**: Terrain.floorAt over Bay water returns meshY, which is the baked bed. With the high and low meshes built at [0, 0] (rev3_truth/floor_water.mjs):
- (2500, 800): -5.68
- (4000, 1500): -8.65
- (6000, 2400): -6.25
- (3000, -2000): -11.60
- On a 50 m grid within 8 km of the ARP, floorAt < 0 at 37.5 % of 103,041 points (min -11.60).

In traffic.js this floor is used everywhere:
- :741/:748 (airborne y = max(y, yF))
- :3094 (ctlAir clamp)
- :2610 (ground y = floorY)

An aircraft whose reported altitude is low or negative over the Bay, or a ground-flagged target there, is therefore drawn up to 11.6 m below the water surface y = 0. Before this branch it was clamped at GROUND_Y 3. AGL for gear and flaps (traffic.js:3162) and for landing lights (app.js:396 altAgl) over water now reads 8.7 to 14.6 m higher than with GROUND_Y. The invariants cannot see this, because vert.below compares with the same floor.
    - **suggested_fix**: Where the ground is water (height() < 0 / Bay mask), make the floor max(meshY, 0), the water plane. Add an invariant for y < 0.
  - [3]
    - **id**: TR2-3
    - **severity**: minor
    - **title**: Inside the flat zone, 0.058 km2 is NAIP Bay water. height() is the bed there but floorAt returns GROUND_Y, and the doc says height() equals GROUND_Y everywhere in F
    - **evidence**: On a 5 m grid over the NAIP coverage (rev3_truth/probe_wet.mjs), 2,324 cells have flatW = 1 and height() < 0. Of these, 1,833 lie inside AIRPORT_LAND_ST and none on pavement. Examples: the bins around (-1720, -2330), (-400, 1810) and (490, -1000).

height() returns the NAIP seawall bed before applying the flat zone (terrain.js height()). floorAt (terrain.js:296) returns GROUND_Y wherever flatW >= 1, so a body there would hover 3 m above water drawn at y < 0.

terrain.md:166 says "k = 1 on F (so height() === GROUND_Y everywhere in F ...)". The gate (check_terrain.mjs, flat_F_20m) only tests F ∩ land.
    - **suggested_fix**: Either exclude NAIP water from F's k = 1, or make floorAt check height() < 0 first. Correct the doc wording.
  - [4]
    - **id**: TR2-4
    - **severity**: minor
    - **title**: terrain.md §6, the modification notice the 3DEP licence (useconst) requires, is out of date, and other doc numbers are stale
    - **evidence**: Stale statements:
- terrain.md:283 (§6 item 1): "the 120 m ring after a Gaussian prefilter of σ 30 m". The shipped value is 15 m: header rings[2].src says "Gaussian prefilter sigma 15 m", rules.r2_prefilter_sigma_m is 15.0, and build_terrain.py:96 sets R2_SIGMA_M = 15.0.
- §6 item 5: "Reservoir and lake beds carved ... banks mirrored". It does not mention the bank lift that raises real ground by up to +28.6 m over the 3DEP ring (Crystal Springs Dam) and +8.3 m (San Andreas). §6 is the only modification notice the tile useconst asks for.
- terrain.md:319 (§8 item 5): "the ≈ 1 m offset documented". This contradicts §3, now 0.14 m.
- terrain.md:340 (§9): low tier 250k. The measured value is 266,287.
- terrain.md:350: sfo_dem.bin 2.42 MB, sfo_landcover.bin 3.17 MB. The rebuild gives 2.46 MB and 3.53 MB.
- terrain.md:364: 742k / 250k vertices and height() 0.17 µs. Measured: 840,230 / 266,287 vertices and 0.236 µs.
- terrain.md:370: phone 250,151 vertices. Measured: 266,287.
    - **suggested_fix**: Update §6 (σ 15 m; describe the bank lift and its extent) and refresh §8, §9 and §10 from the r2b build report.
  - [5]
    - **id**: TR2-5
    - **severity**: minor
    - **title**: There is no disposition report for round 1. T9 and T10 are still unfixed with no recorded rejection
    - **evidence**: No REPORT.md exists under scratchpad wf/terrain/r1b, r2 or r2b (find over wf/terrain; only r1b/named.md and r2/inv_compare.md are there). terrain.md §12 says "the dispositions and renders are in the workflow report". The round-1 truth findings T9 and T10 are unchanged in the code and data (see TR2-7 and TR2-8), so it cannot be checked whether they were rejected or overlooked.
    - **suggested_fix**: Write the per-finding disposition file the task asked for (fixed, or rejected with evidence).
  - [6]
    - **id**: TR2-6
    - **severity**: nit
    - **title**: Two quantitative explanations in the doc do not match the raw data: the cause of the motorway shading and the palette's unfiltered-mean claim
    - **evidence**: (a) Motorway shading. terrain.md:231 says "the 10-30 m DEM lattice and the mesh smear a fill's crown into its side slopes". Measured under the OSM carriageway centrelines in r0 (layer 0, non-link, every 10 m, cross slope over ±5 m; rev3_truth/mw_check.py, mw_mesh.mjs):

| Surface | p50 | > 10 % | > 25 % |
|---|---|---|---|
| raw 3DEP 1/3" | 1.7 % | 0.7 % | 0 % |
| height() | 1.7 % | 1.4 % | — |
| mesh, step 15 | — | 3.8 % | — |
| mesh, step 30 | — | 9.2 % | — |
| vertex-normal estimate (±30 m) | — | 13.7 % | — |

The raw p90 is 3.5 %. So the DEM is level under the carriageways; the steep normals come from the mesh step and the cell-wide normals. The vertical-normal override (ground.js GROUND_FS, three/ground.js:699) also removes longitudinal grades under every ribbon.

(b) Palette. terrain.md:246 says "the unfiltered means differ by ≤ 0.004". My own Landsat SR means (QA bits 1-5 clear, NLCD 3x3 pure, no illumination filter; rev3_truth/palette_check.py) agree within about 0.004 for grass, shrub, tree, marsh and barren lowland. Barren upland does not: 0.1225/0.1074/0.0737 over 1,394 pure pixels, against the shipped 0.1298/0.1124/0.0766 over 479 lit pixels. The quarry box alone reads 0.112 unfiltered against 0.094 lit (1,048 vs 200 px).
    - **suggested_fix**: Correct both statements. Optionally compute the ribbon-area normals from height() over a short baseline instead of forcing them vertical.
  - [7]
    - **id**: TR2-7
    - **severity**: nit
    - **title**: Round-1 T9 is still open: no SOURCES.json records the Overpass endpoints' usage policy or the Planetary Computer terms
    - **evidence**: osm_motorways/SOURCES.json (maps.mail.ru) and osm_landuse/SOURCES.json (ovp.dresel.systems) have no terms entry. The policy is only in a fetch_sources.py comment (lines 96-101).

I fetched the OSM wiki 'Public Overpass API instances' list today:
- dresel: "Free to use, no API key. Limit of 4 parallel queries per IP address ... Please send a User-Agent". It is also listed with "Attic data: no", built from Geofabrik daily extracts.
- maps.mail.ru: "Feel free to use our services in any project ... no requests limitations".

The tool sends User-Agent 'sfo3d-terrain-tool' and issues queries one at a time, which complies. For the landuse, terrain.md §9/§11's "an attic query at that time reproduces it on any Overpass instance" holds only for attic-capable instances, not for the one used.

The Landsat crops came via Microsoft Planetary Computer with SAS tokens (landsat/SOURCES.json 'via'), and the PC terms page is not recorded. Its terms page renders only with JavaScript, so I could not read it. The USGS public-domain FAQ quote itself checks out.
    - **suggested_fix**: Add api_terms (page, quote, date) to both OSM SOURCES.json entries and to the Landsat entry.
  - [8]
    - **id**: TR2-8
    - **severity**: nit
    - **title**: Round-1 T10 is still open: traffic.js says a body at GROUND_Y at Hayward was buried 12 m
    - **evidence**: traffic.js:495: "Hayward's field, 52 ft, is y ~14.9 - a body at GROUND_Y was buried 12 m". My bilinear read of the 3DEP 1" at the NASR HWD ARP (37.65893, -122.12174) is 9.62 m NAVD88 (y 8.63). The burial at the ARP is therefore about 5.6 m. The NASR field elevation of 52.1 ft is the highest runway point.
    - **suggested_fix**: Quote the 3DEP ground value instead.
  - [9]
    - **id**: TR2-9
    - **severity**: nit
    - **title**: The build_terrain.py header still describes the r1 plane layout
    - **evidence**: tools/terrain/build_terrain.py:27 lists the outputs as "... + JSON header + regionA + regionB", with no regionC or mw_* sections. Line 58 says "regionB R shrub (52 + 0.5 x 95) ... B green (21, 81, 82 + 0.5 x 95)". The code now puts marsh in regionC.R, and my plane recomputation matches shrub = class 52 only and green = 21/81/82 only, to within 0.002.
    - **suggested_fix**: Update the docstring (regionC, motorway sections, no half-marsh split).
- **checked**: Worktree at wf/terrain-r2b (9267b04); all scripts are my own and live in scratchpad/rev3_truth/.

Sources
- Hashes: re-hashed every file named in the SOURCES.json of dem, dem/vertical, landcover, landcover_palette(+landsat), osm_motorways, osm_landuse, geoid, mutcd, roads, env_src/osm and xcheck/faa. All match.
- 3DEP: HEAD of the S3 tiles gives the same ETag, Last-Modified and length as recorded. Pixel values read remotely through /vsicurl equal the cached crops exactly (1" and 1/3").
- NLCD: a 10x10 MRLC WCS GetCoverage request today equals the cache exactly.
- Licence pages re-read today: USGS copyright policy, the NLCD release (CC0), the Landsat public-domain FAQ, the OSM wiki Overpass instance list.
- Other remote checks today:
  - GEOID18 re-queried: -32.638 ±0.035 m.
  - NOAA MSL - NAVD88 recomputed from the cached datums: 0.969, 0.989, 0.981, 0.984 / 0.976, 1.007, 0.982 and 0.924 m.
  - NAD83(2011) to ITRF2020 at 2026.73 with pyproj: dE -1.566, dN +0.159, dh -0.506 m.
  - Lake Merced OSM relation 16308125: still v6 (2024-07-17), 3 outer ways.
- MUTCD 3A.05/3A.06 and FHWA lane/shoulder quotes found in the cached pages.
- NASR: SFO runway ends 3DEP - NASR from -0.20 to -0.06 m (mean -0.132); the 10 beyond-ring airfield floor values match.

Numbers (own pyproj ENU frame, which agrees with geo_frame to under 1 mm)
- Heights: height() minus raw 3DEP on land at 3,300 random points (1,545 on land): r0 rms 0.10 m (max 1.09), r1 0.57 m (p99 2.09), r2 5.51 m (p99 17.0).
- Drawn mesh rms in the r2 zone: high 17.4 m, low 37.1 m.
- Water: all 1,322 sea points are drawn wet; no land above 3 m is drawn wet.
- Land cover: all 9 plane channels equal my own 3x3 NLCD/impervious/DEM recomputation to within 0.002, except one bridge texel. The OSM commercial share matches my own even-odd-per-element rasterisation on 600/600 texels (2,713 elements, 59 relations with members, 26.2 %).
- Motorways: shipped vertices lie within 6 mm of the raw OSM nodes through my own WGS 84 to NAD83 transform.
- Shoreline: height() land/water agrees with my own point-in-polygon of sfo_shore on 99.964 % of 453k points.
- Lakes: levels match 3DEP and EPQS; bed below level inside every ring; 97-99.6 % visible on both meshes; lifted areas 0.007 / 0.009 km2.
- Flat zone: blend cuts more than 3 m over 0.32 km2 (max 7.7 m, Millbrae).
- Summits: 17 named peaks checked with EPQS (1" within 1-3 m of the 1 m data). All true local maxima are in the 2,742-entry header list. The drawn peak is within 0.2 m on both tiers; height() is down to -32.6 m (Grizzly Peak).
- Palette and barren patches: patch ranks 3/5/12 and the 32.7 % share confirmed.

Code, tests and reproducibility
- Read: terrain.js, terrain_data.js, motorways.js, the traffic.js/app.js/world.js diffs, and GLSL and TSL parity for the shaders.
- Rebuild: build_terrain.py reproduces both .bin sha256 byte for byte.
- check_terrain --bench: 65/65. test_c3: 40/40.
- invariants.mjs replay at TERRAIN_STEP 30 on 2026-11-07 18:00-18:40Z: all 33 classes identical to the implementer's run; no vert.ground or vert.below.
- Phone artifact: built into wf/terrain/rev_build. Its .wasm terrain files equal the shipped .bin, and fetching them over HTTP through loadTerrainData decodes them and builds the 266,287-vertex low mesh.

Not done
- Headless browser load of the phone page: not run. The shared render lock was held by other workflows for the whole hour I waited, so I stopped my queued attempt.
- No renders made.
