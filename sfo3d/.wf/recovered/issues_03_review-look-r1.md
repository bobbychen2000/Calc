# issues: review:issues:look:r1  (journal wf_02c4cfdc-9eb)

- **findings**: 
  - [1]
    - **id**: look-1
    - **severity**: major
    - **title**: Flaw 3 is not fixed in the shot it was reported for: on the d_roll chase the 777 fin seen from behind is a white/cream blade with no blue
    - **evidence**: R=/tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/issues/rev1_look/
- R/d_roll_50.jpg, fin x 950-975, y 390-560: mean (180,175,165), hue 40, sat 0.08. No blue anywhere on the fin.
- The same in d_roll_0/25/75/100 (R/fin_droll_crops.png).
- Chase geometry from R/log_dep.json: camera yaw 112.4-120.7 against aircraft heading -62.2 to -57.3, i.e. 0-5.4 deg off the tail axis, camera 8-12 m above the fin root.
- Yaw sweep R/fin_sweep_sheet.jpg (fin_y155..y200):
  - 2-6 deg off axis with the camera above: both fin faces mirror the sand and runway.
  - 12 deg, shadow side: grey-mauve, sat <=0.10.
  - Only R/fin_gu_y180_15.jpg (airborne, camera below) and side views read blue, e.g. R/d_gearup_100.jpg x 1690-1920, y 200-390.
- Compared with v5 (R/cmp_d_roll.jpg), the fin reads the same.
- Reference: in the United 2019 livery the fin and rudder are Rhapsody Blue (dark navy) on both faces, with the lighter-blue globe. From behind on the runway the fin reads as a dark-blue blade, as it does in this build's own side views.
    - **suggested_fix**: At grazing incidence the environment reflection is overriding the albedo of the tail paint. Do either of these:
- Raise the roughness of the livery/tail material to about 0.45-0.55.
- Clamp the Fresnel term or envMapIntensity for aircraft paint, so that below about 10 deg incidence the base colour dominates.

Gate the fix on the d_roll chase vectors: fin pixels in d_roll_0..100 should have hue 205-230 and sat >0.3.
  - [2]
    - **id**: look-2
    - **severity**: major
    - **title**: Flaw 4 is not fixed: d_rotate still has an olive/khaki sky, and the arrival aerials have a khaki horizon band
    - **evidence**: R=/tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/issues/rev1_look/
- R/d_rotate_100.jpg:
  - Upper sky y 100-150: (196,206,204), sat 0.05, practically grey.
  - y 300-350: (203,205,193), hue 70 (olive).
  - y 440-480: (200,196,176), hue 50, sat 0.12 (khaki).
- R/a_bay_50.jpg: the band at y 330-380 is (211,209,193), hue 53, while the top y 100-150 is a correct blue (186,204,215), hue 203.
- Comparison sheets against v5: R/cmp_d_rotate.jpg and R/cmp_a_bay.jpg show no visible change.
- R/at_overview.jpg: heavy sepia haze; runway asphalt reads (154,141,126).
- The d_roll and d_gearup skies are fine; e.g. the d_gearup_100 top is a proper blue.
- Reference: CLR METAR; sun az ~238 deg, elevation ~11.5 deg (23:56Z, 8 Nov 2026). A clear late-afternoon sky is blue aloft and pales to whitish blue-grey at the horizon. A warm cast belongs only near the sun's azimuth; there is no olive/yellow-green hue anywhere and no khaki band in the anti-solar sky.
    - **suggested_fix**: The haze/inscatter colour is pulled toward a warm, ground-albedo-like or sun-tinted constant regardless of azimuth. Take the haze colour from the sky model in the view direction instead:
- Rayleigh blue-grey away from the sun.
- Warm Mie only within about 30-40 deg of the sun.

Also reduce the haze density over land in the aerial frames. Gate: sky pixels above the horizon keep hue 190-230 outside 40 deg of the sun, in d_rotate_0..100 and a_bay_0..100.
  - [3]
    - **id**: look-3
    - **severity**: major
    - **title**: Distant hills render as snow-white or bleached sand-dune ridges
    - **evidence**: R=/tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/issues/rev1_look/
- R/d_rotate_100.jpg x 0-900, y 498-540: white snow-capped-looking peaks above the haze line (crop: R/drot100_hills.png).
- R/a_bay_50.jpg x 1350-1920, y 400-460: bleached ridge, (214,205,186).
- R/d_gearup_100.jpg x 300-1250, y 705-800: cream ridges (San Bruno Mountain).
- R/d_roll_50.jpg x 1410-1920, y 365-405.
- R/hg_moc_apron.jpg and R/at_east_gnd.jpg: the background ridges are smooth tan dunes. In at_east_gnd x 520-760, y 270-330 there are dark smoke-like smudges, and x 860-960 / 1150-1290, y 335-420 are flat-white land-cover patches.
- Reference: in early November, the East Bay hills, San Bruno Mountain and the Peninsula ridges are golden-brown grassland with dark oak, chaparral and eucalyptus patches. There is no snow: snow on Mt Diablo is rare and comes only in winter cold storms, and 8 Nov is clear and mild. The hills should read as mid-tone tan/olive, darker than the haze.
    - **suggested_fix**: - Lower the grassland/shrub/barren albedo to about 0.15-0.20.
- Add a dark tree/scrub class.
- Make sure the aerial-perspective blend is not adding a white floor to distant terrain.

This overlaps the terrain-r2 'hills/barren' items; check it in d_rotate_100 and a_bay_50.
  - [4]
    - **id**: look-4
    - **severity**: major
    - **title**: Flaw 2 is not fixed visually: at film distances the hangars still read as primer-white placeholder boxes
    - **evidence**: R=/tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/issues/rev1_look/
- R/d_gearup_100.jpg x 1210-1610, y 905-1080: the MOC and hangars are flat cream boxes, (209,202,189), with no doors and no roof detail (R/moc_gearup_crops.png).
- R/d_roll_50.jpg x 1222-1336, y 408-435: the Superbay is a flat white box (R/superbay_droll_crops.jpg).
- R/hg_superbay_apron.jpg x 600-1285, y 455-630: flat walls, (251,242,227), with only a grey louvre strip at x 860-995. No door leaves, no header or track band.
- R/hg_moc_apron.jpg x 770-1530, y 465-615: the MOC is a featureless grey box.
- The two barrel-vault hangars (hg_moc_apron x 110-750, y 515-630) have blank gable ends with no doors. They also show a triangle-fan shading artifact: radial streaks converging at about (277,628) and (600,618) (zoom: R/moc_vault_zoom.jpg).
- R/hg_moc_air.jpg x 655-1350, y 505-755: smooth untextured roofs.
- Reference:
  - R/naip_moc.jpg and R/naip_superbay.jpg (measurement only) show grey roofs with ribs and skylight bands, plus roof plant.
  - The real hangars have full-width multi-leaf door sets with a dark header/track band on the apron faces.
    - **suggested_fix**: - Give the hangars a facade treatment at LOD0, LOD1 and LOD2: a door-leaf grid and header band on the apron faces.
- Add roof colour and rib/skylight bands from NAIP measurements (not as a texture), plus baked AO.
- Lower the wall albedo to about 0.6-0.7.
- Triangulate the vault gables as strips (not fans), or flat-shade them with the face normal.

Check the result in d_gearup_50/100 and d_roll.
  - [5]
    - **id**: look-5
    - **severity**: major
    - **title**: AirTrain LTP terminus: the new station stands in front of a housing hillside, and both LTP garages are buried under terrain (pre-existing, but it frames the fixed guideway end)
    - **evidence**: R=/tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/issues/rev1_look/
- R/d_gearup_100.jpg x 200-420, y 925-980:
  - The guideway now ends at a station canopy (x 210-290, y 955-975), which replaces v5's mid-air stub.
  - The only trace of the garages is a white cube (x 400-412, y 925-935) poking out of housing-textured ground.
- R/ltp_gearup100_v5_vs_r1b.jpg: v5 on top (stub, no garages), r1b below (station, still no garages).
- R/ltp_top.jpg and R/at_ltp_gnd.jpg, with ray-pick ident in R/log_east2.json: the garage meshes lie about 30 m below the terrain surface, which is textured as residential.
- R/ltp_buried_sheet.jpg: renders on the left, NAIP on the right.
- R/hg_moc_air.jpg x 780-965, y 265-300: station and white cube at the edge of the housing hillside.
- Reference: R/naip_ltp.jpg plus OSM. The Blue Line ends at the Long-Term Parking station between the multi-storey Long-Term Parking Garage (PV roof) and the surface lots, on flat bay fill a few metres above sea level. Residential San Bruno lies west of US-101.
    - **suggested_fix**: - Clamp the terrain to airport grade inside the airport property or OSM parking/aeroway polygons, or fix the DEM registration near US-101, so the garages emerge.
- Reclassify that land cover from residential to parking.
- Re-check d_gearup_100 so the station reads against its garage.
  - [6]
    - **id**: look-6
    - **severity**: major
    - **title**: United maintenance base buildings are missing: the hangars stand alone in an empty sand-and-concrete field
    - **evidence**: R=/tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/issues/rev1_look/
- R/hg_moc_air.jpg x 0-1920, y 380-1080: apart from the two vaults and the MOC box, the area is empty sand and pale pavement.
- R/naip_moc.jpg shows it densely built:
  - the large maintenance blocks top-left and left (United Buildings 15 and 84);
  - many support buildings, GSE and parked aircraft.
- R/d_gearup_100.jpg x 1200-1920, y 900-1080: the same emptiness around the hangar boxes in the film frame.
    - **suggested_fix**: Add LOD1/LOD2 massing, extruded from OSM building footprints with a measured roof tone, for the rest of the United maintenance base. Cover at least the buildings inside the d_gearup and d_roll frustums.
  - [7]
    - **id**: look-7
    - **severity**: minor
    - **title**: The yard spur deck ends on an end bent about 60 m short of the OSM tracks; the maintenance facility is not modelled
    - **evidence**: R=/tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/issues/rev1_look/
- R/at_spur_air_osm.jpg: the spur slab (x 885-1240, y 495-600) stops on an end bent at x ~885.
- The OSM railway=monorail ways (magenta, x 710-890, y 520-565) continue west into the AirTrain maintenance/storage facility, which has no geometry.
- The deck therefore reads as a stub over sand (R/spur_yard_zoom.png).
- R/naip_spur.jpg shows the tracks entering the facility building.
- This is not in a film frame.
    - **suggested_fix**: Extend the spur deck to the OSM track ends and add simple massing for the maintenance building, or end the deck at that building's face.
  - [8]
    - **id**: look-8
    - **severity**: minor
    - **title**: Land use: the West Field / AirTrain corridor is bare sand with road markings painted on it
    - **evidence**: R=/tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/issues/rev1_look/
- R/at_spur_air_osm.jpg:
  - x 0-1000, y 0-200: lane lines on sand, with no pavement under them.
  - x 500-1300, y 700-1080: a parking-lot outline on sand.
- R/at_east_gnd.jpg x 0-450, y 650-780: a sand blob inside a paved area.
- Airfield infields are a uniform dune-coloured sand (R/d_roll_50.jpg x 0-900, y 450-800).
- Reference: R/naip_spur.jpg and R/naip_rcc.jpg show paved roads, lots and buildings there. Infields are grass and soil with texture variation.
    - **suggested_fix**: - Put OSM highway/parking pavement polygons under the markings.
- Add a separate infield grass/soil class with texture variation.

This belongs to the terrain branch's land-cover work.
  - [9]
    - **id**: look-9
    - **severity**: minor
    - **title**: The moon shows in daylight as a white disc with a dark ring, though it is less than a day before new moon
    - **evidence**: R=/tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/issues/rev1_look/
- R/moonring_zoom.png.
- R/hg_moc_apron.jpg x 700-714, y 117-130.
- Reference: new moon is 9 Nov 2026. At 23:56Z on 8 Nov the moon is a ~1% sliver about 10 deg from the sun, invisible in a clear afternoon sky. It should never appear as a full disc, and never with a dark ring.
    - **suggested_fix**: - Scale disc luminance by the illuminated fraction and draw the phase shape.
- Fade the disc out when sky luminance near it far exceeds the moon's.
- Remove the dark ring, which is likely a halo or alpha-edge term.
  - [10]
    - **id**: look-10
    - **severity**: minor
    - **title**: Cirrus renders as grainy, speckled wisps (likely to sparkle in motion)
    - **evidence**: R=/tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/issues/rev1_look/
- R/cloud_speckle_zoom.jpg.
- R/d_gearup_100.jpg x 740-1340, y 40-200.
- R/hg_superbay_apron.jpg x 200-470, y 0-140.
- R/a_bay_50.jpg x 1250-1450, y 20-80.
- Reference: real cirrus is smooth fibrous streaks. The METAR is CLR (ASOS reports nothing below 12,000 ft), so faint cirrus is allowed, but per-pixel speckle is a rendering artifact.
    - **suggested_fix**: - Low-pass or mip-filter the cirrus noise and widen its streak scale.
- Or drop cirrus entirely for CLR film presets.
  - [11]
    - **id**: look-11
    - **severity**: nit
    - **title**: Replay progress differs between sessions at the same simT, so review and preview frames do not match the film
    - **evidence**: R=/tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/issues/rev1_look/
The same departure, as logged in two of my sessions:
- Around simT 1804-1806:
  - R/log_dep.json, d_roll_0 at simT 1804.07: 'lineup 1517,535'.
  - R/log_fin.json, fin_y200 at simT 1806.57: still 'taxi 1577,559'.
- Around simT 1808.5-1809:
  - log_dep d_roll_25 at simT 1809.11: 'takeoff 1514,531'.
  - log_fin fin_y190 at simT 1808.51: 'takeoff 1568,561'.

That is roughly 4-5 s of progress offset (about 55 m). The chase framing is relative, but the background and aircraft state shift between runs.
    - **suggested_fix**: Make the replay advance deterministically from the shot start (fixed step, seeded). Or log the aircraft pose per frame and assert it in the film recorder.
- **checked**: Reviewed the Full app only (sfo_phone_test.html). Build: a hardlinked copy of wf/issues/rev_build/pub, verified byte-identical to branch head 559d657 (inlined bundle, buildings3d and model files).

Setup:
- My own server on port 8805, now stopped.
- Every Chromium render wrapped in flock on render.lock.
- Images: JPEG 1920x1080 in /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/issues/rev1_look/.
- Worktree left clean.
- Implementer reports not read.

Rendered:
1. Departure film shots at the film's own chase distances:
   - d_roll at 0/25/50/75/100 %.
   - d_rotate and d_gearup at 0/50/100 %.
2. 777 fin yaw sweep: 155-200 deg on the ground roll, plus gear-up at 180 and 200 deg.
3. Arrival aerials: a_bay 0/50/100, a_side 50/100, a_lights 0/60.
4. The AirTrain along its whole modelled length, with OSM railway=monorail centrelines projected into the views:
   - the LTP terminus from the air, from the ground and top-down, with ray-pick ident;
   - the yard spur;
   - West Field Road;
   - the RCC;
   - the curve;
   - the east segment at Garage G / Grand Hyatt (air and ground);
   - the central-garage loop;
   - an overview.
5. Hangars: MOC and Superbay, each from the air and from the apron.

Compared against:
- NAIP crops (measurement only): ltp, spur, east, rcc, moc, superbay, loop.
- The v5 film frames, side by side: cmp_d_roll, cmp_d_rotate, cmp_d_gearup, cmp_a_bay.
- Real-world references: the United 2019 fin livery, a clear November late-afternoon sky, Bay Area hill colour, the 2026 moon phase.

Results by flaw:
- AirTrain guideway end: fixed at deck level.
  - The old LTP mid-air stub is now a station.
  - The deck is continuous on piers at WFR, the RCC, the curve, Garage G / Hyatt and the central loop. No hanging deck ends or floating/buried guideway were seen there.
  - Remaining problems: the LTP garages are buried under the terrain (look-5) and the yard spur stops short of the OSM tracks (look-7).
- Hangars: still read as placeholders at film distance (look-4, look-6).
- 777 fin from behind: correct only when airborne with the camera below; still white on the d_roll chase (look-1).
- Sky tint: d_roll and d_gearup skies are fine; d_rotate and the arrival aerials are unchanged from v5 (look-2, look-3).

Also checked and found fine:
- Red boxes on the ramps match the NAIP-measured equipment-staging boxes.
- Long shadows are consistent with the ~11.5 deg sun.

Not assessed:
- LOD popping and sparkle in continuous motion (only 5 frames sampled per shot).
- Night frames.
- The Lite artifact (frozen).
