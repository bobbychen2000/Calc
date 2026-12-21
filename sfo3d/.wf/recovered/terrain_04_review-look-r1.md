# terrain: review:terrain:look:r1  (journal wf_02c4cfdc-9eb)

- **findings**: 
  - [1]
    - **id**: look-1
    - **severity**: major
    - **title**: NLCD class 24 is drawn as blank commercial slabs, which turns row-house and single-family neighbourhoods into a warehouse checkerboard
    - **evidence**: P = /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/terrain/rev1_look. Render P/r/v2_climb_sweeney.png, region (0,550)-(700,900), camera at the d_climb u=.75 position. Every slab I picked (P/mine/scripts/pick.py ray-marches the app's own Terrain.height dump) is NLCD 24, dev=255, south of I-380 between El Camino Real and US-101 (Belle Air / San Bruno Ave): px (60,690) at x-3167 z-912, (300,860) at x-2991 z-1341, (620,690) at x-3300 z-1421, (640,840) at x-3068 z-1545. Also P/r/v1_climb_fwd.png (380,440)-(1600,900), P/r/v3_climb_filmend.png (380,330)-(1600,900) and P/crops/v6_dalycity.png (whole crop: Daly City covered in evenly spaced white blocks). In those blocks about 3 to 4 in 10 are flat light slabs at a regular spacing. References: NLCD 2021 (refs/cache/landcover) gives class 24 as 43% of developed texels in Belle Air (x-3450..-2750, z-1600..-1150), 44% in Daly City Westlake/Serramonte and 29% across San Bruno between US-101 and I-280. The MRLC legend says class 24 includes 'apartment complexes, row houses'. P/refs/cmp_t2_naip_millbrae.png: in NAIP (reference only, right half) Millbrae is small detached houses under tree canopy, with commercial only on the El Camino/Broadway strip. The render's left half has slabs scattered across residential blocks (540,200)-(800,450). Cause: js/shaders/ground.js urbanSample 'commercial = dens > 0.95' (same rule in js/three/ground.js). Caveat: the slabs north of I-380 near El Camino (v3 foreground, x about -3700..-3900) may be the real Tanforan/BART commercial area. I could not confirm this because the Overpass land-use fetch failed (connection reset).
    - **suggested_fix**: Do not map NLCD 24 to the commercial archetype on its own. Choose commercial only where an observed source says so (OSM landuse=retail/commercial/industrial polygons, ODbL, or large building footprints), tag it src obs. Draw class 24 without such evidence as dense residential (row houses, small yards) tagged src inf.
  - [2]
    - **id**: look-2
    - **severity**: major
    - **title**: The procedural street grid restarts every 1.1 km on straight N-S/E-W lines, cutting blocks into triangles in the final climb-out frame
    - **evidence**: P/r/v3_climb_filmend.png uses the same framing as d_climb u=1 (yaw 105, pitch 15, dist 270, fov 42, target = run_prev6.log d_climb final position -3233,368,-1918). Wedge-shaped slabs at (380,615)-(505,705) [x-3923 z-1794, 23 m from zone line z=-1771], (915,715)-(985,775) [x-3699 z-2153, 8 m from zone line x=-3707] and (1155,690)-(1215,760) [x-3683 z-2341, 24 m from x=-3707]. More in P/r/v1_climb_fwd.png (470,700)-(560,760) and (690,650)-(800,700). The zone lines are x=(k-0.37)*1100 and z=(k-0.61)*1100: urbanSample's zc = floor(xz/1100+(0.37,0.61)), and each zone has its own random rotation (0.46+-0.35 rad) and block size, so streets end abruptly along those lines. The r1b one-reading-per-block change does not cover this because the blocks themselves are cut at the zone line. The grid also ignores the real street network: no El Camino Real diagonal, and no curvilinear hillside streets in Crestmoor/Rollingwood. NAIP at the same camera (P/refs/cmp_t2_naip_millbrae.png, right half) shows the irregular real street pattern.
    - **suggested_fix**: Use one continuous orientation field (or OSM road centrelines) and clip blocks at real roads, never at zone lines. At minimum, drop blocks that straddle a zone boundary instead of drawing partial slabs.
  - [3]
    - **id**: look-3
    - **severity**: major
    - **title**: Freeways render as 100-170 m wide blurry grey 'worms' on raised fills with blue-black shadow blots, directly under the d_climb path
    - **evidence**: Freeway share is stored in uRegion.a on 58.6 m land-cover texels. Bilinear profiles across I-380 at x=-3600/-3000/-2900 give FWHM 115/95/110 m and a band 160-175 m wide where share >0.1. Peak share is only 0.57-0.62, so the road is never solid pavement. The build's own OSM-lane width (lanes x 3.66 m plus FHWA shoulders) is roughly 35-45 m for I-380. The bare-earth fills are drawn as humps: at x-3463 z-1734 the app height goes 21-22 m to 9 m within 40 m. With the 11 deg sun these cast dark lens-shaped shadows. Renders: P/r/v2_climb_sweeney.png (0,690)-(460,770); (780,520)-(1030,680), where the blob at px (880,540) is x-3890 z-1560, fwy 202; and (780,780)-(1000,900). P/crops/t3_mid.png (90,55)-(330,95) shows a continuous raised ridge with a dark crest line. P/r/w3_sanbruno_skyline.png (850,600)-(1100,640), plus a dark lens at (1450,560)-(1590,590). P/crops/v7_skyline.png, I-280/SR-1 at (200,0)-(500,700), shows dark embossed streaks in the high overview. References: the raw-3DEP hillshade at the same camera (P/refs/cmp_v2_climb_sweeney.png, bottom panel) shows the interchange as thin crisp ribbons, and NAIP shows ~40-50 m roads with lane lines. I-380 (z about -1600) lies under the whole d_climb track (z -1170..-1918).
    - **suggested_fix**: Draw motorways as vector ribbons (OSM centreline x lanes width) in the city bake or a decal pass, with lane and edge lines, instead of a 58.6 m coverage share. Treat fills as road prisms (paved crown, landscaped side slopes) so their shaded faces do not read as holes.
  - [4]
    - **id**: look-4
    - **severity**: major
    - **title**: Backlit ridges (Sweeney Ridge, the d_climb destination, and the Skyline backdrop seen from SFO) read as near-white sand dunes
    - **evidence**: In P/r/v2_climb_sweeney.png (150,300)-(450,340) the ridge is NLCD 43 mixed forest (picks x-6483 z2397, x-6932 z1567, x-7111 z495; shipped tree albedo 0.029/0.033/0.019). It renders at mean RGB (237,219,191), with the sky just above at (250,244,231). P/r/v9_ground_sw.png (1200,370)-(1600,410) is NLCD 42/43 (x about -6700..-7070) and renders (222,202,171) against sky (251,247,239). So a dark forest reaches 90-95% of sky luminance at 5-7 km. The contrast-stretched P/mine/v9_hills_contrast.png shows bare dune relief with no tree or scrub pattern. The same look appears in P/r/v1_climb_fwd.png (0,330)-(700,470), P/r/w5_sweeney_close.png upper half and P/r/w1_sanandreas.png upper half. Reference: P/refs/cmp_v2_climb_sweeney.png middle panel shows NLCD forest/shrub/grass on the ridge; the raw-3DEP hillshade lit by the app's sun is in the bottom panel. A real backlit November ridge at 5 km in clear air (METAR 10SM CLR) is a darker blue-grey silhouette, with eucalyptus and coyote brush darker than the grass. Side-lit views look right: in P/r/w4_sbm_south.png San Bruno Mountain is olive-brown, so the Landsat 2025-11-03 palette itself is plausible. Likely cause: aerial-perspective in-scatter (js/shaders/common.js applyFog: skyEnv term plus HG g=0.75 sun term) swamps the very dark albedos when looking toward the low sun. That is an env-owner issue, but it erases the terrain work in every west-facing film frame.
    - **suggested_fix**: With the env owner, check applyFog's in-scatter and HG strength against a clear-air reference (for example the ratio of backlit ridge to sky luminance in real late-afternoon SFO photos), then re-render v2/v9. Until then, do not judge the land-cover palette from west-facing frames.
  - [5]
    - **id**: look-5
    - **severity**: major
    - **title**: The shore band paints NLCD 95 marsh and bayfront development as bright sand, so marsh reads lighter than the water instead of darker
    - **evidence**: Shader: shore = (1-smoothstep(0.4,2.2,h))*smoothstep(0.05,0.3,uRegion.r at mip 2), which applies albedo (0.19,0.17,0.13) and multiplies the urban mask by (1-shore). Measured on the app height dump (P/mine/dump_east, node dump_terrain.mjs): the East Bay band is 31.6 km2, of which 63% is NLCD 95 (emergent herbaceous wetland) and 20% developed. On the peninsula outside the airport box it is 2.85 km2, 71% developed (22/23/24). Renders: P/r/v5_arr_eastbay.png (300,470)-(1500,560), beige islands with dark rims at the Hayward/Eden Landing shore. The same shapes appear in the a_bay film frame P/r/prev_a_bay_0.png (0,235)-(960,300). In P/r/v4_arr_airport.png (0,470)-(520,560) the Burlingame/San Mateo bayfront is sand with no city. Reference: P/refs/cmp_v5_arr_eastbay.png middle panel shows NLCD wetland classes (light/dark blue) and developed land (red) at the shoreline. Real pickleweed marsh in November is dark red-brown/olive and the salt-pond levees are brown, both darker than the sky-lit water. The render inverts that contrast. Heights there are fine: app minus 3DEP is -0.02 m mean for 1-4 m ground.
    - **suggested_fix**: Limit the bare band to NLCD 31 and actual beaches. Give class 95 its own Landsat-measured marsh palette and keep the urban texture on developed shore texels.
  - [6]
    - **id**: look-6
    - **severity**: major
    - **title**: The reservoir bank rule invents rims, black shore walls and a 50 m fake mound (San Andreas Lake, Lake Merced)
    - **evidence**: App height dump (P/dump/height.f32) against raw 3DEP (refs/cache/dem). San Andreas Lake: land raised >5 m over 0.59 km2 and >15 m over 0.17 km2. The largest raise is +49.6 m at x-3110 z4490 (app 158.8 m vs 3DEP 109.2 m): the valley below the dam is filled higher than the lake level. The NE shore is +14 m at x-4400 z1800 (160 vs 146). See P/mine/sanandreas_triplet.png (panels app | raw | app-raw, red = app higher, saturating at +20 m), box (700,270)-(780,330), and P/dump/sanandreas_pair.png, where the app hillshade shows saw-tooth wall lines along the shore. Lake Merced box: 1.29 km2 raised >5 m (max +26 m). Shore cells 10 m apart drop p50 2.9 m, p90 22.6 m, max 28.2 m. The render P/crops/w2_lake_contrast.png (from P/r/w2_merced.png) shows black vertical walls at (260,180)-(350,240) and (20,240)-(280,290), with the water sitting in a crater. Reference: raw 3DEP 1/3 and 1 arc-second tiles show gentle natural banks and the downstream valley at 109-121 m. Cause: js/world/terrain.js lakeShape raises the bank to at least level+0.5+0.12*d over LAKE_BANK_M=400 m.
    - **suggested_fix**: Raise ground only where the 3DEP bank is actually below the water level at the OSM ring, cap the raise at a few metres, and never raise outside a narrow band (or downstream of the dam). Report the raised area and maximum in check_terrain.mjs.
  - [7]
    - **id**: look-7
    - **severity**: minor
    - **title**: NLCD 21 open space (cemetery, parks, golf, verges) is drawn as flat untextured khaki blobs with soft 60-120 m edges
    - **evidence**: Golden Gate National Cemetery area (picks x-4419 z-2038, x-4261 z-2194: NLCD 21, green plane 255): P/r/v3_climb_filmend.png (430,360)-(900,560) and P/r/v1_climb_fwd.png (330,470)-(730,580). It is a large featureless olive smear in the d_climb end frame that reads as a mud flat. Also P/r/t2_naip_millbrae.png (0,50)-(170,230) and (520,40)-(700,190), and P/r/w1_sanandreas.png lower half. Reference: NAIP (P/refs/cmp_t2_naip_millbrae.png, right half) shows sharp-edged lawns and fields with trees. Real cemetery: irrigated green turf with rows of white headstones and tree-lined drives. The shipped 'green' albedo (0.051,0.064,0.036) is a Landsat mean over dry hill-box verges, too brown for irrigated turf.
  - [8]
    - **id**: look-8
    - **severity**: minor
    - **title**: Near-field city detail is halved (3.9 m per texel), so houses smear at climb-out altitude
    - **evidence**: CITY_RECT went from 8.4 km to 16 km at cityRes 4096 on high (js/world/world.js), so 3.9 m per texel instead of 2.05 m. The old rect already covered the d_climb track. A 13 m house is about 3 texels. At the film's chase distances (175-270 m, 42 deg fov at 1080p, about 0.15-0.25 m per pixel) one texel spans 15-25 px. Evidence: P/crops/t3_mid.png (0,150)-(800,240) shows smeared, stretched houses; also P/r/v3_climb_filmend.png (0,750)-(1600,900) and P/r/v1_climb_fwd.png (0,780)-(1600,900). Slab and street edges are visibly jagged at v3 (640,620)-(760,660) and are likely to crawl in motion. I did not test this temporally (see the checked notes).
    - **suggested_fix**: Add a second fine bake along the 28L/R departure and arrival corridors, or synthesize close-range detail in the ground shader, so the corridor keeps 2 m or finer.
  - [9]
    - **id**: look-9
    - **severity**: minor
    - **title**: Shoreline step where the NAIP coverage box ends (z=-2353, Colma Creek / San Bruno channel)
    - **evidence**: Across the 20 m strip at the NAIP box north edge, between x-1720 and -900, 33 cells flip land/water. The largest height step is 6.3 m at x-1530 (water -3.27 m inside, land 3.0 m outside). P/mine/naip_north_edge_pair.png, left panel (app hillshade, water blue, red line = box edge): the inlet narrows abruptly at the line, box (80,110)-(220,160). Right panel: NAIP, reference only. Raw 3DEP and NAIP show a continuous channel. This is about 1.2 km north of the d_climb start and is visible from the arrival and overview cameras.
  - [10]
    - **id**: look-10
    - **severity**: minor
    - **title**: Arrival: the front-lit East Bay hills are a pale, flat, low-contrast band
    - **evidence**: P/r/v5_arr_eastbay.png (300,380)-(1500,470) and the a_bay film frame P/r/prev_a_bay_0.png (0,180)-(960,215). The sun is behind the camera (sun azimuth 238, view toward 62), so the Hayward hills should read warm golden-brown with dark canyon woodland. Instead they are a faint beige band with almost no relief. Reference: P/refs/cmp_v5_arr_eastbay.png middle panel (grass/shrub/forest on the hills, urban at their foot) and bottom panel (raw-3DEP relief). Contributing causes: the 180 m mesh step beyond 12 km (MESH_HALF) and haze.
  - [11]
    - **id**: look-11
    - **severity**: nit
    - **title**: The moon is drawn as a dark ring outline in the daylight sky (env, not terrain)
    - **evidence**: P/r/v2_climb_sweeney.png (495,99)-(511,115) and P/r/v9_ground_sw.png (1090,181)-(1106,197). A small dark circle at the moon position. A daytime moon is a faint pale disc, never a dark outline. It will show in the climb and ground film frames.
  - [12]
    - **id**: look-12
    - **severity**: nit
    - **title**: Unexplained dark smudge on the city in the climb-out view
    - **evidence**: P/r/v1_climb_fwd.png (1050,520)-(1110,580), at x-3979 z-2867 (NLCD 24, no freeway). The local relief is only a 4 m step, which is too small for the smudge's ~70 m size. It may be a hard cast shadow of an overflying aircraft (no penumbra); I did not verify this. Check it in motion before the 1080p render.
- **checked**: Branch wf/terrain-r1b, checked out detached at 27abb33 in worktree /home/user/Calc/.claude/worktrees/wf_02c4cfdc-9eb-7. I made no file changes there.

Renders. All judged images are under /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/terrain/rev1_look/r/. They were rendered under the render lock by the first, usage-limited attempt of this same review, at 1600x900, Mesa llvmpipe, from the Full phone build in rev1_look/build/pub. Its COMMIT file says 27abb33, and the shipped terrain data sha256 matches the branch's data/terrain/*.bin. Settings: METAR 082056Z 10SM CLR, t=2026-11-08T23:57:20Z (sun elevation 11.1 deg, azimuth 238.6 deg).
- Climb-out: v1/v2/v3 target the run_prev6.log d_climb positions (u=1 at -3233,368,-1918; u=.75 at -2846,306,-1716). v3 reproduces the film's chase framing at u=1. Plus t3, w3, w5.
- Arrival over the Bay: v4 (toward SFO), v5 and w6 (East Bay hills), prev_a_bay_0/100 (a_bay shot on the branch).
- High overview: v6, v7.
- Ground level from SFO: v8 (west), v9 (south-west).
- Extra: w1 San Andreas, w2 Lake Merced, w4 San Bruno Mountain, t2 Millbrae top-down.

My own new batch did not run. It was a d_climb preview on the branch, 8-frame sequences at u=.5 and u=1 for sparkle and popping, and 3 static views (scripts in rev1_look/mine/scripts: record3r.mjs, xviews.json, run_mine.sh). The render lock was held by the take-off film chain (animatic passes, then 1440p measure sessions) from 21:51Z onward, with the issues reviewer also queued. I cancelled my queued job at 22:08Z; it never started a browser. So sparkle, aliasing and LOD popping were not measured on consecutive frames. The terrain mesh (15/45/180/720 m rings centred on the ARP) and the city bakes are static, so distance-LOD popping is not expected from the terrain. Sparkle risk is noted in look-8.

References, all built from raw sources:
- refs/cmp_*.png: per camera, the render next to NLCD 2021 x hillshade and a raw-3DEP hillshade ray-marched in the app frame with the app's sun (scripts/refs.py, 1/3 and 1 arc-second tiles from refs/cache/dem). NAIP 2024 was used for measurement only, where it covers.
- Plan-view comparisons of the app's own Terrain.height dump (dump/, plus mine/dump_east for the East Bay) against raw 3DEP and NLCD.
- mine/scripts/pick.py: picks pixels to world coordinates on the app heights. I used it to put every finding at a world position and land-cover class.
- Annotated overview: rev1_look/mine/findings_sheet.jpg.

Verified fine:
- Elevations along the climb path and the San Bruno flats: app = 3DEP within 0.3 m at every picked point.
- Inside the 10 m ring outside the airport flat box, large differences occur only at the reservoirs (look-6).
- East Bay shore heights: app minus 3DEP is -0.02 m mean for ground at 1-4 m.
- Bay, peninsula and San Bruno Mountain shapes match the raw hillshade in v6/v7.
- No floating or buried terrain objects, no holes in the mesh and no ring cracks were seen.
- The Landsat November palette reads plausibly under side light (w4).
- Against the v5 film previews, where the same frames were procedural desert dunes, the heights are a large improvement.

No single finding blocks merging this over the v5 baseline. look-1 to look-4 all sit in the d_climb frames and should be fixed before the 1080p render; look-5 affects the arrival film.

After forming this verdict I checked the implementer's open questions in docs/research/terrain.md: the class-24 / Daly City problem (look-1) is already listed there. The other findings are not.

Overpass (overpass-api.de) reset the connection, so I could not fetch OSM land use to classify individual slabs. I removed the empty cache directory I had created. Nothing was saved to refs/cache.
