# terrain: review:terrain:look:r3  (journal wf_5145499a-908)

- **findings**: 
  - [1]
    - **id**: look-r3-1
    - **severity**: major
    - **title**: Forest, parks, golf courses and cemeteries render as flat khaki or olive sheets with no texture and the wrong hue
    - **evidence**: All paths are under /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/terrain/rev3_look/.
(a) E_dam_sanandreas.png, regions x0-560 y280-720 and x600-1280 y420-720. This is the Crystal Springs watershed forest: NLCD 42/43, app tree plane = 255. It renders as uniform khaki: (108-156, 103-144, 87-121) sRGB, per-patch std 1-3, i.e. no texture. It is lighter than the developed city at the same range. Reference refimg/dam_sanandreas_nlcd.png shows solid dark-green forest blocks over exactly this area. The app's own shipped palette gives tree albedo [0.030, 0.034, 0.020] (G>R). Landsat 9 L2 SR from 3 Nov 2025 (naipref/landsat_20251103_*.png) shows the watershed forest as the darkest, greenest class.
(b) C_sb_sunbehind.png, x150-940 y440-720 and x0-360 y350-500. These are Crestmoor Canyon and Junipero Serra eucalyptus (NLCD 42) plus park turf. They render as smooth brown-olive smears (87-105, 80-97, 60-75) with std about 2.5. Their edges are soft and bleed over the house texture, so they read like stains or cloud shadows.
(c) D_climb_u1.png x150-740 y270-450, which is the largest object in the last d_climb frame. It is Golden Gate National Cemetery (cemetery field 255, NLCD 21) and renders as a uniform khaki slab (149, 136, 113) that reads as a pond or mudflat. It looks the same from above in C_sb_top.png x750-1080 y500-720. The real cemetery is irrigated green lawn with dense rows of white headstones and tree-lined roads.
(d) Golf and cemetery blobs: D_climb_u1.png x600-900 y180-260 (California Golf Club) and D_overview_top.png x920-1050 y130-220 (Colma cemeteries) render as dark featureless polygons. NLCD 21 there means managed green turf.
    - **suggested_fix**: 1. Give tree, green and cemetery cells a canopy/turf micro-texture and real colour: dark G>R canopy clumps with shadowed gaps for 41-43; brighter green lawn with rows and tree lines for cemetery and golf turf.
2. Do not let the tree weight darken by blending alone; distinguish lawn (light) from forest (dark).
3. Re-check why the measured palette colour (G>R) comes out R>G khaki in the render. See look-r3-2 on ambient/haze.
  - [2]
    - **id**: look-r3-2
    - **severity**: major
    - **title**: The Peninsula ridges read as smooth beige sand dunes: gully relief is lost, the tone is too warm and bright, and the land-cover mosaic does not show
    - **evidence**: (a) E_sweeney_sidelit.png, hill area x0-1280 y260-720, against refimg/sweeney_sidelit_shade.png (my hillshade of the raw USGS 3DEP 1/3" DEM, same camera). On the foreground ridge (x0-600 y400-720) the reference shows 6-8 sharply incised gullies; the app shows 2-3 broad rounded undulations. Sweeney lies outside the 15 m mesh ring, on 45 m cells over 30 m (1") data, with normals taken at the mesh step. diff_g0.png shows ±10 m valley fills and ridge cuts everywhere outside |x|,|z| = 4230.
(b) A_g_sw_hills.png x0-1280 y310-380 (30° telephoto from the airport toward the SW, crop in crops/g_sw_hills_band.png): forest (NLCD 43), housing (NLCD 23, developed 199) and shrub all render as one beige dune field with white crest highlights. refimg/g_sw_hills_nlcd.png shows housing on the lower slopes and forest/shrub on the ridge.
(c) The d_climb frames show the same: D_climb_u1.png x0-650 y140-300 (dunes measured at (189, 172, 145), brighter than the city at (143, 133, 114)), D_climb_wide.png x0-600 y295-420, D_climb_sweeney.png y205-380, and D_sanbruno_low.png x0-650 y275-480. The same holds from the ground: C_g_west.png x0-1280 y325-375 and C_g_eastend_w.png x0-700 y330-375.
(d) Shadow sides are too bright. In E_dam_sanandreas.png x0-500 y280-720 the slope lies in deep shadow in refimg/dam_sanandreas_shade.png, yet the app renders it (108, 103, 88) against (155, 144, 121) on the sunlit side. The shadow fill is warm; my run log shows 'IBL ground albedo 0.303,0.277,0.216'.
(e) References: Landsat 9 SR from 3 Nov 2025 gives San Bruno Mountain a median of [0.054, 0.054, 0.037] and Sweeney [0.033, 0.036, 0.021], i.e. dark olive-grey, darker than the city. With the sun at 11° the east-facing slopes should be dark silhouettes with scrub/forest mottling, not bright beige.
(f) Housing up to Skyline is present: C_sb_sunbehind.png and C_sb_top.png show houses on the San Bruno hills. It disappears into the beige in every into-the-sun view, which is the direction the films look.
    - **suggested_fix**: 1. Add a normal or detail map from the 1/3" (and 1") DEM to the 45 m and coarser rings, or extend the 15 m ring along the d_climb corridor to Sweeney and San Bruno Mountain.
2. Review the ambient/IBL ground albedo (a warm 0.30 is far above the real regional albedo of about 0.1) and any grazing specular on natural ground.
3. Validate class colours under the film lighting against the Landsat November SR values the build already uses.
  - [3]
    - **id**: look-r3-3
    - **severity**: major
    - **title**: The San Mateo-Hayward Bridge (CA-92, about 11 km) is missing from the arrival views over the Bay
    - **evidence**: (a) A_a_bay05.png x0-360 y350-431 (the a_bay film camera at u=0.5). sheets/bridge_a_bay05.png draws in magenta where NLCD 2021 developed pixels cross the Bay (from refimg/a_bay05_nlcd.png): a continuous line from (0,431) to (360,350). The app shows open water there.
(b) A_arr_to_apt.png x480-1280 y437-515 (sheets/bridge_arr_to_apt.png): the line passes about 4-5 km from the camera, and every app pixel column there is a smooth water gradient.
(c) A_arr_eastbay_wide.png, left half, about y380-390.
(d) Back-projection to world (11030, 3791) and (12456, 2793): the shipped land cover has freeway coverage 77-132 and water 255 there, so the data knows the road, but no deck is drawn. The r3 decks cover only the lidar box around I-380/US-101.
(e) In reality the bridge, a long low trestle plus the high-rise span at the Foster City end, is a signature feature of SFO arrivals from the SE. It lies just north of the 28R final track, in frame for a_bay and a_side.
    - **suggested_fix**: Build the CA-92 bridge (and the Dumbarton Bridge if it is ever in frame) as deck geometry from OSM bridge=yes ways. Take deck heights from Caltrans / 3DEP lidar class-17 points if the lidar can be fetched with a recorded licence; otherwise list it under open_questions. Record src obs/inf for span heights.
  - [4]
    - **id**: look-r3-4
    - **severity**: major
    - **title**: The north-field landside area (long-term parking, rental cars, cargo) is drawn as bare tan soil with only parking-aisle outlines
    - **evidence**: (a) D_climb_u0.png x650-1280 y330-650 (crop: crops/u0_tanfield.png), about 30% of the first d_climb frame. It shows a large sand-coloured field (187, 166, 139) with grey aisle lines and no asphalt, cars or buildings. Reference refimg/climb_u0_naip.png (NAIP 2024, reference only) shows the same pixels as asphalt lots packed with cars plus large white-roof buildings; see also naipref/naip_north_field_4m.png around world x -2200..-1700, z -2000..-1300.
(b) Back-projected points (-1867,-1507), (-1819,-1685) and (-1827,-1968) are NLCD 24 with app developed weight 255, so the airport bake overrides the land cover with tan.
(c) D_overview_top.png x590-770 y365-440 (crop: crops/top_airport.png): a tan trapezoid with hard straight edges against the city texture.
    - **suggested_fix**: Inside the airport land/bake polygon, fall back to developed or landside pavement (asphalt plus the procedural car lots) wherever NLCD is 23/24 and the static pavement layer has no coverage, instead of the tan 'airport soil'. Coordinate with the static/landside owner, since this sits inside AIRPORT_LAND_ST.
  - [5]
    - **id**: look-r3-5
    - **severity**: major
    - **title**: The procedural city reads as a tiled lattice: identical grey commercial squares and one straight street-grid orientation over the hills
    - **evidence**: (a) D_climb_u05.png x530-1280 y330-570 and D_climb_u1.png x450-1280 y340-700, both d_climb film frames: 20+ identical flat grey squares on a perfect grid. Back-projected (-3906,-2009), (-3806,-2157), (-3546,-2445): this is the Shops at Tanforan / El Camino / Bayhill area, NLCD 24, commercial share 255. The real site is one large irregular mall roof, parking garages, surface lots and the San Bruno BART station. Also visible in D_climb_sweeney.png x400-1050 y400-560.
(b) C_sb_top.png (whole frame) and C_sb_sunbehind.png: residential rows run in one straight orientation up and over the San Bruno hills. The real hill neighbourhoods (Crestmoor, Rollingwood, Portola Highlands, Mills Park) have curvilinear streets that follow the contours.
(c) E_seawall_south.png x0-1280 y380-720 (Millbrae bayfront by US-101): small houses and a car park. refimg/seawall_south_naip.png and naipref/naip_millbrae_2m.png (NAIP, reference only) show US-101 running diagonally through the foreground and large flat-roof commercial and hotel blocks; the freeway is not legible in the app.
    - **suggested_fix**: 1. Vary commercial lot footprint, size, rotation and roof tone; merge adjacent commercial blocks into larger roofs with parking aprons.
2. Orient residential blocks to the local OSM street direction (or the contour direction on slopes > ~8%), not one zone-wide angle.
3. Make sure motorway ribbons draw over commercial and residential bakes near the airport bake rectangle.
  - [6]
    - **id**: look-r3-6
    - **severity**: major
    - **title**: Aerial perspective is far too strong for the films' 'CLR 10SM' METAR: the airport, the peninsula and the East Bay hills wash out to beige at 5-15 km and Mt Tamalpais never appears (environment-owned, but it decides how the terrain reads)
    - **evidence**: (a) A_arr_to_apt.png x0-460 y310-515: the Foster City / San Mateo shoreline and hills at 5-15 km are nearly sky-coloured, and the airport is invisible. Compare refimg/arr_to_apt_shade.png and refimg/arr_to_apt_nlcd.png.
(b) A_a_bay05.png y260-340 and A_a_side05.png y300-345: the East Bay hills are faint ghosts.
(c) D_climb_u05.png x1100-1280 y125-145: the raw-3DEP skyline there is at 36-37 km (Mt Tamalpais / Marin, cyan line in sheets/cmp_climb_u05_ov.png); the app shows sky.
(d) The METAR group '10SM' is the US upper reporting value ('10 SM or more'), so rendering it as 16 km visibility is an assumption, and a hazy one for a CLR November afternoon. At that density a 0.03-albedo forest at 0.5-1 km is already dominated by in-scatter, which feeds look-r3-1 and look-r3-2.
    - **suggested_fix**: Treat 10SM as a lower bound in env/METAR handling (e.g., a documented clear-day meteorological range ≥ 30-50 km when CLR, marked as inferred). Re-render the d_climb and a_bay previews to check that ridges and the East Bay keep contrast.
  - [7]
    - **id**: look-r3-7
    - **severity**: major
    - **title**: A bright sun-glare plume or light pillar is painted over terrain in downward views, far from the sun direction
    - **evidence**: (a) D_overview_top.png x380-650 y0-330 (crop: crops/top_airport.png context): a glowing white-yellow plume over Sweeney Ridge and the north end of San Andreas Lake that hides the lake. The view axis is pitch 85° toward 270°; the sun is at azimuth 238.6°, elevation 11°, i.e. 70-80° away from the plume pixels.
(b) C_sb_top.png x450-760 y0-520: a vertical smoke-like glow over San Bruno with the camera looking 75° down.
(c) D_overview_high.png x380-560 y0-210 and x350-700 y450-720: vertical light pillars spanning the full frame height, although the sun is above the frame top (frame top is at -7.5°, sun at +11°).
(d) Reference: with the sun 64-80° off-axis, neither Mie forward scatter nor water glint can produce a localized glow of this strength over land. My raw-3DEP renders of the same cameras (refimg/overview_top_*.png, sb_top) are uniform there.
    - **suggested_fix**: Check the sun-glare, god-ray or bloom post pass for an off-screen or behind-plane sun projection and clamp it. Check the haze in-scatter phase function for viewing angles toward the ground. Out of terrain scope but visible in every overview.
  - [8]
    - **id**: look-r3-8
    - **severity**: minor
    - **title**: Salt ponds and the Hayward shoreline marsh show as uniform flat olive-khaki islands
    - **evidence**: A_arr_eastbay_wide.png x300-1280 y385-445 and A_a_bay05.png x0-1280 y340-410. These are flat, untextured grey-olive shapes with soft edges. refimg/a_bay05_nlcd.png shows a mosaic of NLCD 95/90 wetland and 31 barren (Eden Landing ponds). In reality the ponds are a grid of straight-levee basins whose colour ranges from green to rust or red with the salinity stage.
    - **suggested_fix**: Give barren lowland and marsh cells levee lines from OSM (water=salt_pond / man_made=dyke, if licence-clean) and per-pond tint variation; at least add a marsh-vegetation texture.
  - [9]
    - **id**: look-r3-9
    - **severity**: minor
    - **title**: The high overview shows the world's edge: past about 60-75 km the frame top is a bright fog wall, not ocean
    - **evidence**: D_overview_high.png x0-1280 y0-230 (camera at 11 km altitude, pitch -30°, vfov 45°, so the frame top is 7.5° below the horizon). The rays there meet the sea about 80 km out, beyond the 61 km rings and water plane; the app paints a uniform haze wall. refimg/overview_high_nlcd.png shows ocean or land to the frame top.
    - **suggested_fix**: Extend the water plane and a low-detail ring (or a sea-level skirt) to at least the overview camera's horizon distance, or cap overview altitude or pitch.
  - [10]
    - **id**: look-r3-10
    - **severity**: nit
    - **title**: QA/spot cameras placed low with a long target distance clip the airfield at the near plane, showing the Bay water plane (with glitter) through the ground
    - **evidence**: C_g_west.png, C_g_sw.png, C_g_eastend_w.png and A_g_sw_hills.png, all y525-670: a camera-centred speckled band. The camera sits 3 m above GROUND_Y with dist 2000, so js/live/controls.js camera() sets near = clamp(0.008*dist) = 16 m. The ground is clipped 8-16 m in front, and the y=0 water plane 3 m below shows through. The in-app UI cannot reach this (pitch ≥ 2°), and the films' telephoto spot cameras do not frame that far below the horizon, but QA or spot cameras can.
    - **suggested_fix**: Bound the near plane by the camera height above ground (e.g., near ≤ 0.5·(camY - groundY)), or let QA look() pass an explicit near plane.
- **checked**: I reviewed branch wf/terrain-r3 by its renders only, with the worktree detached at ca0d961. I did not read the implementer's reports (docs/research/terrain.md, REPORT.md) or the earlier reviewers' findings.

How I rendered:
- Renderer: Full app (live3.html, three.js r186, WebGL2, high tier, 1280x720) via sfo3d/livetest.mjs with SOFTGL=1, a random port, and every session under `flock -o …/render.lock`.
- Clock and weather: `?t=` at the films' times (d_climb 23:57:20Z; arrival 23:45:20Z) and the films' METAR `CLR 10SM`.
- Render tooling: /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/terrain/rev3_look/tools/ (job_views.mjs and run_session_{a,c,e}.sh).
- Session D hit its 40-minute timeout after 8 views; the views it missed were re-rendered in session C.

Views (all under that rev3_look folder):
- Departure (D_*):
  - d_climb film cameras at u = 0, 0.5 and 1, using the run_prev6.log positions.
  - Wide climb view.
  - Climb view looking toward Sweeney Ridge.
  - Low oblique over San Bruno toward Skyline.
  - High overview of the peninsula.
  - Near-vertical overview.
- Ground (C_*, plus A_g_sw_hills):
  - From the airport looking W and SW.
  - From the 28R end looking W.
  - SW telephoto.
- Diagnostics (C_*): San Bruno with the sun behind the camera, top-down San Bruno, and a 4-frame climb sequence.
- Arrival (A_*): a_bay and a_side film cameras, final toward the airport, wide East Bay view.
- Close-ups (E_*): San Andreas dam and lake, Millbrae bayfront, US-101/I-380 flyovers, Sweeney Ridge side-lit.

References, all built myself and independent of the app's build:
- Ray-marched hillshade of the raw USGS 3DEP mosaics in /home/user/Calc/sfo3d/refs/cache/dem/ for the identical camera (refray.mjs). It was checked against the app's camera math; the camera positions logged by the app matched to 0.1 m.
- NLCD 2021 class render from /home/user/Calc/sfo3d/refs/cache/landcover/.
- NAIP 2024 render (reference only) where it has coverage.
- Landsat 9 SR from 3 Nov 2025 and NAIP 6 m crops in /home/user/Calc/sfo3d/refs/cache/landcover_palette/ for November colours.
- An app-vs-3DEP height difference map from the shipped Terrain.meshY (diff_g0.png, diff_g1c.png).
- Back-projection of review pixels to world coordinates and land-cover values (pix2world.py).
- Comparison sheets with the raw-3DEP silhouette drawn on the app render: sheets/cmp_*.png and *_ov.png.
- Ring-boundary overlays: sheets/rings_*.png.

What holds up (no finding):
- Skylines and ridge lines match raw 3DEP to about 1-2 px in every view.
- No cracks, steps or shading seams at the 15/45 m mesh-ring boundary.
- No LOD popping across the 4-frame climb sequence; the mesh rings are static and centred on the airport reference point.
- Flyover decks have piers and touch down cleanly, with nothing floating or ending in mid-air.
- Reservoir water, shorelines and the San Andreas dam patch are clean.
- Bay shorelines match NLCD in the overviews.
- Houses do exist on the San Bruno hills up to Skyline (top-down and sun-behind views); in the into-the-sun film direction they are lost to look-r3-2.

Not assessed:
- Temporal shimmer: needs a video clip.
- 1080p sparkle.

Housekeeping: big intermediates are deleted (128 MB left); the node_modules symlink is removed; the worktree is clean.
