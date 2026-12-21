# terrain: review:terrain:look:r2  (journal wf_5145499a-908)

- **checked**: Branch wf/terrain-r2b @ 9267b04, checked out detached in my worktree (no files changed there). Base dir P = /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/terrain/rev2_look/r2b_27nov. App renders are in P/app, references and crops in P/ref, one sheet per view in P/ref/sheet_<view>.jpg, and a contact sheet of the main findings in P/findings_sheet.jpg.

How I rendered:
- live3.html (Full app, three.js, high tier, 1280x720, Mesa llvmpipe) through livetest.mjs.
- Every render ran under flock -o on the render lock.
- Lighting: film time t=2026-11-08T23:57:20Z with the film's CLR METAR, 14 views. The same app at noon (20:00Z), 4 views.
- Views:
  - d_climb chase cameras u0, u0.5 and u1, reproduced from run_prev6.log and the d_climb cam spec.
  - Climb forward, toward Sweeney Ridge, and a San Bruno/Skyline oblique.
  - Arrival: the film a_bay camera, an ILS view toward the airport, and a view toward the East Bay.
  - Two high overviews.
  - Ground level at the 10L end looking west and at the 1L/1R end looking south-west.
  - A pop test: a 1.5 s shot right after a 1.5 km camera jump, compared with the settled shot.
- Each view's exact camera (SFO.rig.camera) is in P/app/*_cams.json.

References, all independent of the implementer's tools (scripts in P/tools):
- ref_grids.py: world grids built straight from the raw USGS 3DEP 1/3" and 1" tiles and NLCD 2021 in refs/cache.
- ref_render.py: ray-marches the same camera and writes a 3DEP hillshade with the NOAA sun position for the film time and cast shadows, an NLCD class view, a Landsat 9 surface-reflectance view of 3 Nov 2025 (November colours, reference only) and a NAIP 2024 view (reference only). It also draws the DEM's ridge and skyline lines over each app frame.
- class_stats.py: app colour per NLCD class and distance band.
- app_heights.mjs / probe_h.mjs: the app's Terrain.height and meshY run in Node.
- albedo_vs_landsat.py: the shipped albedo compared with Landsat.

What is right:
- Elevations and skylines. The DEM ridge lines coincide with the app silhouette in all 18 frames, including San Bruno Mountain, Sweeney Ridge, the East Bay ridge and Mt Diablo.
- Drawn mesh against raw 3DEP: RMS 2.9 m within ±8 km (this includes the airport flat zone) and 7.1 m within ±30 km (180 m cells smooth the crests).
- No seams are visible along the mesh rings (overlays P/ref/rings_*.png) or along the city-bake rectangles (P/ref/cityrects_*.png).
- No LOD pop. The mesh is static; the t0 and settled climb_u1 frames differ by 1.3/255 on average.
- Shorelines match NLCD. The reservoirs are present.
- The shipped natural albedo matches Landsat November reflectance. Sweeney: 0.032/0.035/0.021 against 0.031/0.033/0.021.
- At noon the peninsula reads correctly: olive ridges and a grey city.

Sources I used or tried:
- Golden Gate National Cemetery extent from OSM Nominatim, way 24472679, looked up 27 Nov 2026. Nothing was saved.
- OSM licence verified at openstreetmap.org/copyright (ODbL). The San Bruno street-network fetch failed (overpass-api.de reset the connection, overpass.kumi.systems timed out); I removed the empty cache directory. This is an open question.
- No new NAIP was fetched: the USDA licence pages (fsa.usda.gov, fpacbc.usda.gov) returned 503, so I could not verify the licence.

Process notes:
- I formed my verdict before reading anything else. Afterwards I read only the round-1 review titles and evidence (r1_findings_args.json), to mark which findings persist. I did not read implementer reports.
- My first render job was stopped by its 66-minute background limit after 13 of its 14 views (ground_w and ground_sw were done; the extra ground_nw view was not rendered).
- The film-time colour findings are measured. Their root cause (atmosphere and ambient at 11° sun) is shown by the noon A/B, the film-sun hillshade and the albedo check. The atmosphere belongs to the environment track; the effect is on the terrain in the films.
- **findings**: 
  - [1]
    - **id**: look-r2-1
    - **severity**: major
    - **title**: In the film's 11° sun the Peninsula reads as a beige desert. The dark scrub ridges come out as the brightest ground in frame, and the developed hillsides of San Bruno and Daly City dissolve into the same 'dunes' beyond about 2.5 km. Persists from look-r1-look-4.
    - **evidence**: P = /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/terrain/rev2_look/r2b_27nov.

Where it shows:
- P/app/app_climb_u1.png (0,140)-(700,300); crop vs NLCD in P/ref/crop_climb_u1_ul.png.
- P/app/app_climb_fwd.png (0,240)-(1280,330), and San Bruno Mountain at (1100,240)-(1280,330).
- P/app/app_climb_u0.png, San Bruno Mountain at (750,140)-(1280,220); vs Landsat and NAIP in P/ref/crop_u0_sbm.png.
- P/app/app_sb_skyline.png (0,270)-(1280,420).
- P/app/app_overview_pen.png, left half.
- P/app/app_ground_w.png and P/app/app_ground_sw.png, hill band (0,140)-(1280,200).

Measured with class_stats.py on the reference ray hits, climb_u1 camera at 3-5 km:
- Film time: NLCD 41-43 (Sweeney Ridge) renders (213,192,161); developed land renders (171,159,138).
- Same camera at noon (P/app/noon_climb_u1.png): (102,104,96) against (159,156,142).
- So the contrast is right at noon and inverted at film time.

Other checks:
- The 3DEP hillshade for the film sun (P/ref/app_climb_u1_shade.png) puts those east-facing slopes in self-shadow: mean grey 51, against 65 for the city.
- The shipped albedo is correct (P/ref/albedo_vs_landsat.png).
- So the low-sun in-scatter or ambient lifts dark backlit slopes to near-sky luminance. The far city also loses all structure and takes the same beige.

What the references show instead:
- Landsat 9, 3 Nov 2025 (P/ref/landsat_crops.png): dark olive coastal scrub with tan grass patches.
- NLCD (P/ref/nlcd_top_climb.png): dense development right up to the Skyline Blvd edge.
- At 4 pm looking WSW, the real ridges are dark silhouettes against bright haze, above a grey, tree-dotted city.
- The noon render in the app itself shows exactly this.
    - **suggested_fix**: Fix this together with the environment track (aerial perspective and ambient at low sun elevation):
- Make the in-scatter at 2-8 km and the sky ambient on self-shadowed slopes physically bounded, so backlit low-albedo ground stays darker than the city.
- Test A/B at the film time against the film-sun hillshade.
- Acceptance: in climb_u1, climb_fwd and sb_skyline, NLCD 41-43 and 52 pixels at 3-8 km are darker than 22-24 pixels at the same distance, and the hillside neighbourhoods stay visibly urban.
- Do not render the d_climb or arrival shots at 1080p in this light until fixed. This is not a reason to hold the terrain data merge.
  - [2]
    - **id**: look-r2-2
    - **severity**: major
    - **title**: The natural hills have no surface detail at climb-out range: a smooth grey-olive 'felt' with soft, cloud-like land-cover edges. No fire roads, no scrub/grass mosaic, no wooded ravines.
    - **evidence**: Where it shows:
- P/app/noon_sweeney_ne.png, whole frame (Sweeney Ridge at 1-3 km). The city edge is a soft cloud at (540,600)-(1280,720).
- P/app/app_overview_top.png (0,250)-(700,720); crop in P/ref/crop_ovtop_sw.png.
- P/app/app_climb_u0.png (750,140)-(1280,220).

What the references show instead:
- NAIP 2024 6 m crop P/ref/naip_sweeney_6m_view.png (reference only): Sweeney Ridge Trail, Sneath Lane and Baquiano fire roads as tan lines, a coyote-brush/grass mosaic, dark wooded ravines and eucalyptus groves.
- Landsat Nov 2025 crops (P/ref/landsat_crops.png): strong gully contrast.

Cause in the renders:
- Land cover is sampled on 58.6 m texels (REGION 120 km / 2048).
- The only variation is noise at 2300 m and 170 m.
- Ring 1 uses 45 m mesh normals.
    - **suggested_fix**: Add sub-texel natural detail driven by the measured class weights, e.g. per-class micro-variation and slope/aspect or curvature darkening in gullies (inferred). Draw OSM highway=track/path lines (ODbL) on the ridges, at least inside CITYFINE_RECT. Never use imagery as a texture.
  - [3]
    - **id**: look-r2-3
    - **severity**: major
    - **title**: Golden Gate National Cemetery is drawn as a dark olive smear with 60-120 m blurred edges and no structure, in the centre of the d_climb end frames. Persists from look-r1-look-7; raised to major because it is the largest object in the u=0.5-1 frames.
    - **evidence**: Where it shows:
- P/app/app_climb_u1.png (190,280)-(720,440).
- P/app/app_climb_fwd.png (220,390)-(840,500).
- P/app/app_climb_sweeney.png (1040,360)-(1280,600).
- P/app/noon_climb_u1.png (180,250)-(720,440).
- P/app/noon_sb_top.png (450,150)-(790,310).
- Other NLCD-21 parks render as the same dark blobs: P/app/noon_sb_top.png (0,300)-(430,720).

Identification:
- The picked pixels resolve to 37.635-37.639 N, 122.424-122.429 W, NLCD class 21.
- They fall inside the cemetery's OSM extent: way 24472679 via Nominatim (27 Nov 2026), bbox 37.6309-37.6404 N, 122.4396-122.4217 W.

What the references show instead:
- An irrigated lawn with dense rows of white headstones and tree-lined drives, with crisp straight boundaries.
- NLCD in P/ref/app_climb_u1_nlcd.png shows the parcel with sharp edges.
    - **suggested_fix**: Split NLCD 21 by OSM landuse=cemetery, park and golf polygons (ODbL) with crisp edges. Use an irrigated-lawn palette and an inferred headstone/drive pattern for the cemetery, tagged as inferred.
  - [4]
    - **id**: look-r2-4
    - **severity**: major
    - **title**: The San Mateo-Hayward Bridge is missing from the arrival shots. The 28L/R final crosses it, and the frames show open water where it should be.
    - **evidence**: Where it should be:
- P/app/app_arr_bay.png (the film's a_bay camera): the projected deck line runs from about (0,460) at the left edge to (333,380).
- P/app/app_arr_eastbay.png: (684,364)-(1280,470).
- Both frames show only water there. See the NLCD panels P/ref/app_arr_bay_nlcd.png and P/ref/app_arr_eastbay_nlcd.png, and the F4 rows of P/findings_sheet.jpg.

NLCD 2021 shows a 10.5 km developed deck over water, from 37.5744 N, -122.2616 to 37.6170 N, -122.1556.

Cause: the terrain build closes NLCD bridge decks to keep the Bay connected (docs/research/terrain.md, '60 m closing (bridge decks)'), and nothing replaces them.
    - **suggested_fix**: Add the bridge as an object built from verified geometry: OSM way alignment plus deck heights and the high-rise span from an official source such as Caltrans. If those cannot be verified, record it as an open question rather than shipping a look-alike.
  - [5]
    - **id**: look-r2-5
    - **severity**: major
    - **title**: Bare-earth 3DEP pits under the I-380/US-101 interchange flyovers: the mesh and the baked motorway ribbons drop 8-10 m into steep-walled holes, which render as a dark, stretched smear directly under the d_climb track.
    - **evidence**: Where it shows:
- P/app/app_climb_u05.png (650,610)-(800,710); zoomed in P/ref/crop_u05_blob.png and the F5 row of P/findings_sheet.jpg.
- World position about (-2700,-1720), i.e. 37.6342 N, 122.4062 W.

Measured:
- Raw 3DEP 1/3": embankments of 8-12 m next to 0-1 m cells, within 10-20 m.
- App height() (P/tools/probe_h.mjs): 11.05 m at (-2760,-1700) against 0.55 m at (-2660,-1700).
- Motorway share there is 79-145/255, so the ribbons follow the pit.

The camera passes over it at d_climb u=0.25-0.5. Related to look-r1-look-3 and look-r1-look-12.

What the reference shows instead: the flyover decks span these gaps at ramp level. 3DEP is bare-earth, with the bridges removed.
    - **suggested_fix**: Inside motorway footprints, bridge the bare-earth gaps using OSM bridge=yes and layer: interpolate the deck level between abutments, or draw deck geometry. As a minimum, raise the terrain under the motorway ribbons to the abutment level.
  - [6]
    - **id**: look-r2-6
    - **severity**: minor
    - **title**: The procedural city ignores the real street pattern: a straight lattice over the curvilinear hillside neighbourhoods. Commercial land is drawn as rows of identical white slabs.
    - **evidence**: Where it shows:
- P/app/noon_sb_top.png: straight grid over the west San Bruno hills, (0,0)-(450,720).
- White slabs in rows: P/app/app_climb_u05.png (520,330)-(1280,560) and P/app/app_climb_u1.png (200,340)-(1280,720).

Land use under the slabs is right: NLCD 24 with imperviousness 84-96 % and OSM commercial share 198-255, around Tanforan (37.634-37.641 N, 122.415-122.424 W). The form is wrong: Tanforan is one large irregular mall with surface parking.

What the references show instead: P/ref/naip_sweeney_6m_view.png shows curvilinear contour streets, top-right (San Bruno near I-280) and bottom-left (Pacifica).

Open question: the OSM street fetch for a full San Bruno comparison failed (overpass-api.de connection reset, overpass.kumi.systems timeout).
    - **suggested_fix**: Drive the city bake's streets from OSM highway ways (ODbL) inside CITYFINE_RECT, and take commercial footprints from OSM building and landuse polygons.
  - [7]
    - **id**: look-r2-7
    - **severity**: minor
    - **title**: The Caltrain grade-separation berm through San Bruno is drawn with house rows draped over it: stretched texels and a soft shadow streak across the city.
    - **evidence**: Where it shows:
- P/app/app_sb_skyline.png (250,600)-(800,640); crop in P/ref/crop_sbsky_bottom.png.
- World (-3026..-3186, -885..-1288), i.e. 37.627-37.630 N, 122.410-122.4115 W.

Measured: 3DEP shows a berm +4 to +6 m high and about 20 m wide (P/ref/app_sb_skyline_shade.png).

What the reference shows instead: the raised rail alignment past San Bruno station, with tracks on retained fill and no houses.
    - **suggested_fix**: Mask OSM railway=rail out of the city blocks and draw ballast and track on the berm.
  - [8]
    - **id**: look-r2-8
    - **severity**: minor
    - **title**: On the approach the East Bay hills and Mt Diablo are almost invisible: correct geometry at near-zero contrast. Persists from look-r1-look-10 (environment track).
    - **evidence**: Where it shows:
- P/app/app_arr_bay.png (0,130)-(1280,180).
- P/app/app_arr_eastbay.png (0,155)-(1280,185).

A contrast-stretched crop (P/ref/crop_arrbay_skyline.png) shows the DEM ridge and the Mt Diablo peak coinciding with the app's silhouette.

What the reference shows instead: under CLR 10SM on a November afternoon, the front-lit East Bay hills are clearly visible with relief.
    - **suggested_fix**: Fix in the same atmosphere pass as look-r2-1.
  - [9]
    - **id**: look-r2-9
    - **severity**: minor
    - **title**: Out of terrain scope: the airport's west landside (rental cars, long-term parking and industrial land between the airfield and US-101) is drawn as bare beige sand.
    - **evidence**: Where it shows: P/app/app_climb_u0.png (800,330)-(1280,620).

What the reference shows instead: P/ref/app_climb_u0_naip.png (NAIP 2024, reference only) shows buildings, parking lots and roads.

This is not new: it is identical in /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/track/prev/prev_d_climb_0.png, so it comes from the airport bake.
    - **suggested_fix**: Pass to the static/landside track.
  - [10]
    - **id**: look-r2-10
    - **severity**: minor
    - **title**: Possible pop-in during film shots, outside the terrain scope: the 3-D buildings appear only 7-14 minutes after the page reports ready on llvmpipe.
    - **evidence**: P/app/run_a.log:
- tower: load+prepare 411 s, compile 208 s.
- ITB: 121 s + 297 s.
- domestic: 122 s + 503 s.
- The landside AirTrain units appear later still.

P/app/app_climb_u0.png was captured before the ITB and the domestic terminals were shown.

record3.mjs warms up for only about 200 s of replay before a shot, so buildings could appear mid-shot. I have not verified this in the film recorder.
    - **suggested_fix**: Gate film shots on all b3d units being shown, or check in a preview.
  - [11]
    - **id**: look-r2-11
    - **severity**: nit
    - **title**: Outside the terrain scope (environment): the moon, near new moon and next to the sun, is drawn as a dark hollow ring. Persists from look-r1-look-11.
    - **evidence**: Where it shows:
- P/app/app_climb_sweeney.png, about (690,120).
- P/app/app_sb_skyline.png, about (480,134).
- P/app/app_ground_w.png, about (30,122).
- P/app/app_ground_sw.png, about (878,150).
- Zoomed in P/ref/crop_sun.png.
    - **suggested_fix**: Environment track.
  - [12]
    - **id**: look-r2-12
    - **severity**: nit
    - **title**: NLCD 2021 classes Sweeney Ridge 77-80 % and Montara 74 % as class 43 mixed forest, although the ground is coastal scrub. This is harmless today; a future canopy treatment keyed on 'tree' would plant a forest there.
    - **evidence**: Class counts on the raw NLCD grids (P/ref/grids.npz):
- Sweeney upper box: 43 = 80.1 %, 52 = 4.4 %.
- Montara box: 43 = 74.2 %.

The colour is correct today because the palette was measured on the same pixels and matches Landsat (P/ref/albedo_vs_landsat.png).
    - **suggested_fix**: Record it as an NLCD limitation (inferred), and do not key 3-D trees or canopy on class 43 here without another source.
