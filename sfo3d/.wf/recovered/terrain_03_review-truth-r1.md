# terrain: review:terrain:truth:r1  (journal wf_02c4cfdc-9eb)

- **findings**: 
  - [1]
    - **id**: T1
    - **severity**: blocker
    - **title**: The lake bank rule lifts the real 3DEP ground by up to 59 m around every lake. It gives the new Lake Merced a 26 m crater rim and fills the valley below Crystal Springs Dam
    - **evidence**: js/world/terrain.js:80: inside LAKE_BANK_M = 400 m of each OSM ring, height() is forced up to at least level + 0.5 + 0.12*d. The weight is 1 out to 200 m and fades out at 400 m. The result is a synthetic cone with a 12 % slope that overrides real ground wherever that ground rises more slowly than 12 %, including ground already above the lake level.
My own scan (10 m grid, height() vs demY() outside the rings; script /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/rev_terrain/lakes.mjs):
- San Andreas: 1.60 km2 raised more than 0.5 m, max +49.5 m at (-3110, 4487); DEM y 109.4 drawn at 158.9.
- Lower Crystal Springs: 0.75 km2, max +59.3 m at (1348, 9864). This is the San Mateo Creek valley just below Crystal Springs Dam (37.5301, -122.3602): DEM 51.2 drawn at 109.0, which is 24 m above the reservoir.
- Upper Crystal Springs: 2.06 km2, max +25.5 m.
- Lake Merced (new item on this branch): 1.54 / 1.37 / 0.76 km2 per ring, max +26.3 m.
Transect at z -10644 across Lake Merced: water at y 4.57. At x -9750, 50 m outside the east shore, the DEM is 5.28 but height() is 30.75: a 26 m wall at the water's edge.
Freeway and housing texels are lifted too (lakes_fwy.mjs): I-280 texels near San Andreas up to +35 m at (-4640, 1437), plus 0.53 km2 of developed land. Around Lake Merced, 0.70 to 0.78 km2 of developed land per ring is lifted by more than 2 m.
The gates cannot see this:
- check_terrain.mjs:47 skips nearLake points in the height-vs-3DEP check.
- test_c3.mjs:102 only tests that ground 100 m outside is above the water.
The comment at terrain.js:25-28 ('the bank rule only acts where the OSM ring and the 3DEP shoreline disagree') and terrain.md §4.3 and §7 ('Ring heights outside F, lakes, water: M') do not hold. The same wrong assumption is in plan.md §4.5.
    - **suggested_fix**: Limit the bank to the immediate shore, at most about one mesh cell (30 to 60 m). Lift only where the DEM is below level + 0.5, and never apply the 12 % cone. Leave real ground (dam faces, valleys, freeways) untouched beyond that. Add a gate comparing height() with demY() outside the rings, for example |diff| ≤ 0.5 m beyond 60 m from the shore.
  - [2]
    - **id**: T2
    - **severity**: major
    - **title**: Aircraft at other airfields float above or sink below the drawn terrain, by up to 15.7 m on the phone tier
    - **evidence**: traffic.js:2778 floorY puts ground traffic away from SFO at the exact Terrain.height(). The mesh around those fields is much coarser:
- high tier: 180 m cells to ±30 km, 720 m beyond;
- low/phone tier: 360 m and 1440 m.
I built the actual buildMeshes([0,0]) chunks, interpolated over the triangles, and sampled the NASR runway centrelines (rwy_mesh2.mjs).
- High tier: Oakland (OAK) wheels up to 2.03 m above the drawn ground; Concord (CCR) buried 2.45 m; Gnoss Field, Novato (DVO) buried 1.15 m; Livermore (LVK) buried 0.84 m.
- Low/phone tier: DVO buried 15.68 m, CCR buried 8.72 m, LVK floating 5.18 m, OAK floating 3.00 m, Half Moon Bay (HAF) floating 1.05 m.
The new invariants check (vert.ground / vert.below in tools/live/invariants.mjs) compares against height(), not against the mesh, so it passes. The owner mainly uses a phone, which runs the low tier.
    - **suggested_fix**: Compute the floor away from SFO with the same lattice and triangle interpolation the mesh uses for that tier (this needs the tier step). Or add finer mesh patches around the fields that have traffic. Then gate against the built mesh.
  - [3]
    - **id**: T3
    - **severity**: minor
    - **title**: Beyond the ±62 km rings, height() returns the edge value, and aircraft within the 40 NM relay radius use it as their ground
    - **evidence**: terrain.js:192 and :203 return ringY of the last ring, which clamps to the edge of r2. The relay polls 40 NM (sfo_live_server.py --radius 40, about 74 km). height() at the FAA airport reference points vs FAA field elevation (airports.mjs):
- Byron (C83), 38 NM: field y 22.9, height() 58.5, +35.6 m.
- Petaluma (O69), 40 NM: +14.7 m.
- Tracy (TCY), 45 NM: +227.7 m.
These fields lie outside the box, so ground aircraft there are drawn tens of metres in the air. Before this branch they sat at GROUND_Y, close to their real elevation.
    - **suggested_fix**: Outside the rings, return null or GROUND_Y from demY / floorY (or extend r2). Do not clamp to the edge.
  - [4]
    - **id**: T4
    - **severity**: minor
    - **title**: Far summits are cut well beyond what the doc states: r2 named peaks lose 17 to 33 m, and Mt Diablo is drawn 150 m low on the 720 m mesh
    - **evidence**: Raw 1-arc-second maximum vs height() at the same pixel (gen_pts.py + sample.mjs):
- Grizzly Peak 531.2 m NAVD88: -33.0 m.
- A local summit of 776.3 m about 1.8 km ESE of the Mt Tamalpais East Peak (x -17779, z -34482): -32.1 m.
- Mission Peak area 765.0 m: -28.3 m.
- Round Top: -24.2 m. Garin ridge (Hayward): -23.0 m.
- Mt Diablo: -19.6 m. Vollmer Peak: -17.2 m.
The plan's r2 summit tolerance was 25 m. check_terrain.mjs only tests three r2 summits (Mt Tamalpais East Peak -9.9 m, Mt Diablo -19.3 m, Kings Mtn -6.4 m), and terrain.md:247 cites only Mt Diablo.
On the drawn high-tier lattice (vertices on multiples of 720 m), the Mt Diablo summit is 1006.0 m against height() 1156.1 m and 3DEP 1168: -150 m. Mission Peak is -38 m, Grizzly Peak -12 m on the 180 m lattice. terrain.md:245 says 'r2 ... aliasing is never on screen', which hides this loss.
On my 120 random r2 land points the rms vs raw 1-arc-second is 6.23 m (p99 19.0 m, max 23.1 m). That is above the gate of rms ≤ 6. The implementer's own 1,610 points give 5.55.
    - **suggested_fix**: Gate the named East Bay and Marin peaks. Report the error of the drawn mesh, not only of height(). Consider a finer s3 step or summit-preserving vertices for prominent peaks.
  - [5]
    - **id**: T5
    - **severity**: minor
    - **title**: Within the inAirport box the ground is fixed at GROUND_Y, but the box includes 1.14 km2 of hillside up to 40 m
    - **evidence**: traffic.js:276 defines inAirport as x -2700..1950, z -2350..1800; floorY at :2778 returns GROUND_Y there. On a 10 m grid inside the box, 11,417 cells (1.14 km2) have terrain more than 0.5 m above GROUND_Y, max 40.3 m at (-2700, 1540) on the Millbrae hillside (box.mjs). Any ground-flagged target or low airborne track there is clamped to 3 m, which puts it under the drawn terrain.
    - **suggested_fix**: Use GROUND_Y only where flatW == 1 (the shipped flat zone) and Terrain.height elsewhere.
  - [6]
    - **id**: T6
    - **severity**: minor
    - **title**: The new CITY_RECT halves the resolution of the near-city bake on every tier
    - **evidence**: world.js:73 changed CITY_RECT from [-8400,-4300,8400,8400] to [-10500,-10500,16000,16000] with cityRes unchanged.
- high / medium tiers (4096): 2.05 m per texel becomes 3.91 m.
- low / phone tier (2048): 4.10 m becomes 7.81 m.
Only the high-tier figure is mentioned in the comment. I did not measure the visual effect.
    - **suggested_fix**: Raise cityRes on the tiers that can afford it, or keep a finer inner rectangle around San Bruno and Millbrae. State the phone texel size in the comment.
  - [7]
    - **id**: T7
    - **severity**: minor
    - **title**: The barren albedo comes only from the Redwood City salt works, but a third of the NLCD barren class is on hills and quarries
    - **evidence**: I recomputed the class means from the cached Landsat windows with SR = DN*2.75e-5 - 0.2 (offset and scale confirmed in the STAC asset) on pure 3x3 NLCD neighbourhoods (landsat.py). All-illumination means match palette.json exactly; for example grass n 929 gives 0.0933 / 0.0755 / 0.0558.
All 817 barren pixels come from the barren_saltworks box (2,611 NLCD-31 pixels lie under it; at most 2 under any other box). Across the region, NLCD 31 covers 28.4 km2, of which 32.1 % lies at DEM ≥ 20 m (quarries, rock) and only 37.2 % below 3 m (barren.py). All of it is drawn with the salt-pan reflectance of 0.352 / 0.318 / 0.270. terrain.md §5 does not discuss how representative the sample is.
    - **suggested_fix**: Sample barren pixels in inland boxes as well, or split class 31 by elevation (salt pans and beaches vs rock and quarry). Record the choice as I.
  - [8]
    - **id**: T8
    - **severity**: minor
    - **title**: The doc's '≈ 1 m higher' figure for aircraft altitudes does not hold; I compute about 0.14 m
    - **evidence**: terrain.md:87 says airborne aircraft are drawn about 1 m higher above the terrain than they are.
The NGS geoid API (geodesy.noaa.gov/api/geoid/ght, model GEOID18) gives N = -32.638 m (±0.035) at the ARP. So H_NAVD88 = h_NAD83 + 32.638, and with geo_frame's h_WGS84 - h_NAD83 = -0.506 m, the terrain frame gives y = h_WGS84 + 32.151.
traffic.js:31 draws y = h_WGS84 + 32.29 (EGM96, taken as given). The difference is +0.14 m, or +0.65 m if the realisation shift is ignored. Both are harmless, but the documented figure is wrong and is not marked as unverified.
    - **suggested_fix**: Correct §3 to about 0.1 to 0.6 m and cite GEOID18. Or mark the EGM96 / NAVD88 relation as an open question.
  - [9]
    - **id**: T9
    - **severity**: nit
    - **title**: The motorway SOURCES.json does not record the Overpass mirror's usage policy
    - **evidence**: refs/cache/osm_motorways/SOURCES.json gives the licence page (ODbL) but not the endpoint's terms. I checked the OSM wiki 'Public Overpass API instances' list: it names the maps.mail.ru endpoint with 'Feel free to use our services in any project' and no request limits. Use is fine; only the record is missing.
    - **suggested_fix**: Add api_terms_page https://wiki.openstreetmap.org/wiki/Overpass_API#Public_Overpass_API_instances with the quote.
  - [10]
    - **id**: T10
    - **severity**: nit
    - **title**: The Hayward burial figure in the traffic.js comment uses the field elevation, not the ground
    - **evidence**: traffic.js:495 says that at GROUND_Y a body at Hayward was buried 12 m (field 52 ft, y about 14.9). The raw 3DEP at the Hayward airport reference point is 9.48 m NAVD88 (y 8.5), and height() there is 8.7. The FAA field elevation is the highest runway point. The burial at that point would be about 5.5 m.
    - **suggested_fix**: Quote the 3DEP ground value instead.
- **checked**: Worktree on wf/terrain-r1b, detached at 27abb33. The scripts named below are in /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/rev_terrain/; I wrote each one myself and none reuses the implementer's code. The implementer left no REPORT.md files; I read named.md and the logs in the r1b folder, plan.md and terrain.md.

SOURCES
- The sha256 of every cached file matches its SOURCES.json: dem, dem/vertical, landcover, roads, osm_motorways.
- USGS copyright page (fetched): "USGS-authored or produced data and information are considered to be in the U.S. Public Domain." Confirmed.
- NLCD 2021 data release page (fetched): ver. 2.0, doi 10.5066/P9JZ7AO3, "This work is marked with CC0 1.0 Universal". Confirmed.
- FAA AC 150/5300-18C §2.2.2 NAVD 88 sentence: confirmed in the cached PDF.
- FAA NASR APT_BASE for SFO: ELEV 13.1, method S, 3RD PARTY SURVEY 2014/10/22. Confirmed.
- NOAA MSL minus NAVD88, recomputed from the cached JSON: 9414290 0.969, 9414317 0.989, 9414523 0.982, 9414750 0.981, 9414746 0.984, 9414764 0.976, 9414688 1.007, 9414131 0.924. All match.
- FHWA lane and shoulder quotes: present in the cached HTML.
- OSM wiki: lists the maps.mail.ru Overpass mirror (finding T9 covers only the missing record).
- Landsat STAC: scale 2.75e-5, offset -0.2, sun elevation 34.998, scene 2025-11-03.

NUMBERS
- Rebuild: build_terrain.py in my worktree reproduces sfo_dem.bin (5ee599af…), sfo_landcover.bin (20829682…) and sfo_terrain.json byte for byte.
- Ring nodes vs the raw GeoTIFFs (3,000 random nodes per ring, sampled with my own bilinear reader): r0 and r1 within 0.025 m (the quantisation), so the vertical rule and the frame are right. My world frame used PROJ's topocentric conversion; it agrees with js/geo.js to 1.6e-9 m.
- 360 random land points (120 per ring) through height():
  - r0: rms 0.63 m outside the flat zone and the NAIP area. The two worst points (+5.2 and +3.9 m) are the San Andreas bank (T1).
  - r1: rms 0.38 m, max 1.21 m.
  - r2: rms 6.23 m.
  - Summits in r1: San Bruno Mtn -4.98 m, Mt Davidson -4.26 m, Montara -4.38 m, Sweeney Ridge -0.77 m.
- Land cover: for all 360 texels my recomputed shares of developed, tree, shrub, grass, green and barren match the decoded bytes exactly, from raw NLCD and impervious via 9 sub-samples. The water share is never below the NLCD water share.
- Lake levels re-read from raw 3DEP: San Andreas 134.35, Lower / Upper Crystal Springs 84.88 / 84.86, Lake Merced 5.56 / 5.55 / 5.55 m. All match the shipped values.
- Vertical datum: 3DEP 3x3 median minus NASR at the 8 runway ends is -0.20 to -0.06 m, mean -0.132 m. Confirmed.
- Shoreline: 11,923 probes at 6 and 15 m either side of the NAIP rings, using my own even-odd test; 99.8 % agree. The 28 misses are thin features.
- Flat zone: 1.31 km2 lies outside AIRPORT_LAND_ST. The largest cut is 6.05 m at the US-101 / I-380 interchange; 965 cells change by more than 5 m in the 300 m blend (documented deviation).

TESTS
- check_terrain.mjs --bench: 40/40.
- test_c3.mjs: 40/40.
- test_sky: 178/178. test_review2: 23/23. test_lights: 74/74. test_env_state: 43/43.
- check_als_placement: PASS.

CODE
- Both renderers' shader diffs read: the vec3[5] uniform goes up correctly through uniform3fv; GROUND_FS uses fewer than 16 samplers; the LOD 2 lookups have mipmaps.
- No remaining callers of the removed terrain APIs (hills, sampleMask, sampleSDF, mask constants).
- Phone path: .bin files are renamed to .wasm with SFO_TERRAIN_EXT, and the loader gunzips by the magic bytes. The implementer's probe reached 'ready', but its screenshot timed out.

NOT DONE
- My own Chromium renders of the lake banks (Lake Merced, Crystal Springs Dam) were queued behind other agents' render lock and never started, so they are not part of the evidence. The numbers come from height() itself, which is what the mesh samples.
- I did not rebuild the phone artifact.
