"""Manifest entry "landside" of data/buildings3d/manifest.json, written by tools/blender/build_landside.py (merged under a
file lock; the other asset groups own their keys). Per the owner's rules: the source tag of every dimension (per building
node, landside_geom Bldg.dims), polygon counts per LOD and building, texture sizes, what is inferred / unknown, the open
conflicts and the deliberate deviations from the sheet placeholders, the verification summary (verify_landside.py) and the
renders (render_landside.py).
"""
import landside_airtrain as AT
import landside_geom as G

GLOBAL_INFERRED = [
    'parking structures: open levels as a 3-m dark recess behind the facade plane, spandrels %.2f / %.2f m about each level line, '
    'facade piers %.1f m wide (spacing per building, landside_geom.PIER_DX), 42-in (1.07 m) deck guard' % (G.SPANDREL_DN, G.SPANDREL_UP, G.PIER_W),
    'parking modules: 2.6 x 5.5 m stalls, 7.6 m aisles (18.6-m module); RCC lanes 3.0 m with cars every 5.6 m',
    'parked cars: counts / densities and car axes from NAIP 2024 (landside_naip_measurements roof_cars; central garage: the visual '
    'estimate 300); which stalls are taken is random (seeded); fleet colours / shapes inf (landside_cars)',
    'stair / elevator towers at DOF roof points: 7 x 7 m boxes to the DOF top (LTP 1 x2, RCC 59-ft point), moved inside the outline '
    'within the 1A horizontal accuracy',
    'materials / colours: our reading of the reference photos (no imagery as texture); deck and roof colours sampled from NAIP 2024',
]
GLOBAL_UNKNOWN = [
    'Garage A / G roof decks (drawn at the drum ring), the central garage / RCC "81 ft" / "66 ft" definitions, the Hyatt height, '
    'hangar door head heights and leaf division (no elevation photo with a scale; the openings follow the roof edges and NAIP 2024)',
    'the United base and north-field elevations: window bands, dock doors and wall tones are schematic; plans, roof sections and heights are measured',
    'the inside of the LTP garages below the roof deck (level count from the measured deck height / 3.2 m)',
    'facade modules of every building (schematic)',
]


REVIEW_R1 = [
    dict(n=1, item='Garage A station block', disposition='fixed (block); garage-deck conflict raised in the first pass, withdrawn (camera-matched l1)',
         change='separate low block over the tracks: top 12.0 m above the guideway deck (l1: 11.1 m above the walkway), two long slots at +7.4 m '
                '(none over the central pier), open hall under its soffit over both tracks and to the south on round columns; >= 27 m deep '
                '(l1 sightline; 30 m drawn), its east face one precast wall from grade to the top with the two track portals; the walkway deck '
                'between the tracks east of the block (SFO Museum Garage A outline tail between the track polygons [obs], photo l1: the '
                'camera stands on it); the curved NE garage end next to it stays at the drum ring [unk, BL-03]',
         open='the first pass read the curved NE garage parapet ~12.9 m above the deck (~32.7 m) off photo l1 and raised a conflict with '
              'the 39.6-m ring; withdrawn after the camera-matched comparison (render_landside view_l1: camera 28 m east of the face, the block width matched to 0.2 %): the 12.0-m reading took the receding left edge of the curved wall for its top; with the ring at 39.6 the rendered curved end reaches the frame top as in the photo - no conflict, the ring stays [unk, BL-03]'),
    dict(n=2, item='Garages A / G drums, screens, towers', disposition='fixed',
         change='drums in smooth light metal panels with five long horizontal slots and an open top band, recessed 0.8 m (i2 heights); '
                'screens as full-bay perforated panels between thin mullions covering the lower 62 % of each level (l1); white precast '
                'stair / elevator towers with small square windows at both ends of each drum (NAIP boxes at the outline notches, top '
                'ring + 3.0 m [obs i2, low]); screen panels also on edges <= 4 m (curved ends); i2 comparison with a solved camera (four '
                'bearings, on the guideway east edge, residuals <= 1.3 deg)'),
    dict(n=3, item='SFO BART station / Garage G station roof', disposition='fixed (station); approach not modelled (reason given)',
         change='new node bart_station: plan = OSM way 221663595 (ODbL) checked against the NAIP 2024 north wall line; open ground '
                'storey (OSM min_height 4) on columns, white panels, green glazed band 3.9 m tall 1.6 m below the top, following the level '
                'field (a2 proportions), top carrying the AirTrain deck; the '
                'Garage G AirTrain station roof is now a white barrel vault over platform and tracks (NAIP white roof, a2)',
         open='the three-track approach shares the corridor the SFO Museum AirTrain polygon covers (x -1920..-1592) and continues 2+ km '
              'west to the wye: not separated / not modelled; the spec / sheet item is requested from the drawings group'),
    dict(n=4, item='Central garage roof', disposition='fixed',
         change='NAIP-traced beige rims (0.15 m, nature unk) and stall-free lobes (own material), 11 rooftop stair / elevator / plant '
                'boxes (NAIP plan and roof colour, heights inf), the stall-free helix ring road round the void (r 43.5 m [obs NAIP]), the void '
                'wall as a helix (level lines rising one pitch per turn), the void floor at grade with stall marks [obs NAIP], 216 cars at '
                'their NAIP 2024 positions (blob colours un-mixed against the deck, blue sky cast removed) + 127 white / silver ones next to '
                'them by fleet share'),
    dict(n=5, item='l5 comparison', disposition='fixed (camera solved, comparison redone)',
         change='camera solved from the tower width, the guideway vanishing point and the horizon: with the BL-02 tower D 6.5 the camera '
                'falls inside the RCC; the SFO Museum station polygon has the tower as a 4.7-m lobe 1.8 m west of the DOF point -> camera '
                'on the east walkway 19.4 m from the tower; platform 8.0 m (DOF top 8.6 m above the eye); louvres every 0.2 m; raked '
                'perforated hood (2.5 m rake, open top); twin tracks with running pads, guide rail and the walkway; the RCC canopy starts '
                'behind the tower and ends at its centre line on the west (l5: open sky and the exit cabin beside the tower; 5.5 m wide, '
                'was the 10.9-m polygon rectangle)'),
    dict(n=6, item='AirTrain guideway section', disposition='fixed',
         change='trough walls 0.9 m (was 1.1), low guide rail 0.3 m (was a 0.8-m beam), concrete running pads, the twin-section walkway '
                '+0.9 m with galvanised handrails (LOD0), weathered darker concrete (streak texture)'),
    dict(n=7, item='Grand Hyatt face / glass', disposition='fixed',
         change='slab face behind the podium continues the outline east face along the relief-corrected NAIP roof edge (no re-entrant '
                'notch); glass retinted to saturated blue (texture glass (30, 92, 140))'),
    dict(n=8, item='Superbay roof / doors', disposition='partly rejected (with evidence); doors re-tagged inf',
         change='l3 identified: the Superbay from the NW (NNE end face 165 m on the left with the darker spine end under the hipped spine '
                'roof; the WNW door face 138 m on the right with the sawtooth fold eave and door leaves over its whole length) - the '
                'model already has plain end walls and doors on the door faces only; the two-tone roof is lighting: NAIP 2024 medians '
                '(238, 238, 229) / (242, 242, 234) on the two cantilevers at noon'),
    dict(n=9, item='other hangars / cargo buildings', disposition='listed as not modelled (scene_not_modelled, OSM ODbL)'),
    dict(n=10, item='Superbay red light', disposition='fixed', change="own material 'red_light' with extras.obstruction_light (glowKind -> beacon), in LOD0 / 1 / 2"),
    dict(n=11, item='LOD2', disposition='fixed',
         change='garage LOD2: parapet recess (deck at parapet - 1.07), core, rooftop box, towers, drum slot bands, station block, guideway '
                'portals with dark tunnel backs; Hyatt penthouse; MOC barrels to the crown; AirTrain LOD2 trough walls; 9 LOD2 checks '
                'in verify_landside.py. LOD2 keeps no parked cars by design (>= 1500 m: sub-pixel; deck_far carries the NAIP deck+car mean)'),
]


REVIEW_R2 = [
    dict(n=1, item='inter-track deck east of the Garage A station (r1 addition, 656 m2)', disposition='fixed',
         change='deck removed; a 1.6-m emergency walkway cantilevered from each single-track trough at the walkway level (0.25-m slab) '
                'with a galvanised cable rail on its open edge (posts 1.5 m, top rail + 4 cables) [obs l1 for the camera\'s track, the other by '
                'symmetry inf]; the 5.9-m strip between them open to grade (the SFO Museum tail polygon is a footprint at grade: structure '
                '[unk]). The blotchy streaks were the AO bake of the 9.1-m deck (gone with it)'),
    dict(n=2, item='Garage A / G parapets 39.6 / 37.6 m', disposition='fixed (re-measured on a2 with the solved camera)',
         change='near parapet edge found column by column on a2 and solved for the height of the body outline: Garage A 29.1 m '
                '(9 columns 28.85-29.5), Garage G 27.5 m (4 columns); the a2 level rows (25.3 / 22.0 / 18.6 / 15.3 m, same at every '
                'column over 270 px) give a 3.34-m pitch -> roof deck = Level 9 = 26.7 m (the penthouse base and the roof cars sit on '
                'that line), Level 7 = 20.0 m (network level 19.75). Camera sensitivity: the a2 camera rests on the Hyatt top 44 m '
                '[inf]; 40 / 48 m move the garages -2.4 / +2.4 m. The reviewer estimated ~33 / 30-31: his render-vs-photo offsets were '
                'read on other columns (the far parapet / rotunda); at x 415 the photo edge is at y 398 vs the 39.6-m render at 338 '
                '(-10.5 m). i2 agrees once its scale comes from the level pitch (32 px per level for both the tower windows and the drum '
                'slots; tower 85 px = 8.9 m) instead of the drum width (5.7 px/m made the levels 5.6 m and the towers 15 m). The NAIP '
                'drum band (13.25 m east lean, BL-03 39.6 with the ITB pole k 0.334) then implies k 0.43 here: listed as a conflict, '
                'raised with the drawings group. The Garage A station block top = the parapet (a2 shows nothing above the roof at the SE '
                'corner; NAIP: stalls over it) - l1\'s door-cabin scale (31.75 m) conflicts, listed. landside_cmp_a2 now uses the solved camera'),
    dict(n=3, item='Garage A roof massing', disposition='fixed, with one correction',
         change='rotunda D 16.5 m, top 36.5 m (a2: 94 px at 5.8 px/m, top rim vs 32 / 34 / 36-m overlays; NAIP 2024 disc lean-corrected) - '
                'on the curved NE (EAST) end: a2 looks SSW, so the left end of Garage A in the photo is its east end; the west end is the '
                'helix drum, whose ring rises ~1.9 m over the parapet (31.0 m) with nothing above it (the r1 4-m core cylinder over the '
                'ring removed: the NAIP dark disc is the helix eye -> guard ring round a dark opening). Penthouse: base on the deck, open '
                'braced storey to 29.6, solid to 36.0 m (a2), plan = the NAIP box lean-corrected with the measured lean (18 x 12 m; r1 '
                'shifted the whole imaged box: 24.6 m long)'),
    dict(n=4, item='central-garage roof cars / bands / station roofs', disposition='fixed',
         change='every observed car snapped to the nearest free stall of the 117.8-deg layout within 3 m (position and orientation of '
                'the stall, ~15 % backed in [inf]); the rest keep their NAIP position with the yaw snapped to the stall axis; NAIP colour '
                'kept. Rims / lobes re-contoured from the same NAIP masks blurred 1.2 / 3 px on a 4x grid (smooth curved edges), rim colour '
                '= median of the beige pixels; the T1 / T2 / T3 AirTrain stations get white barrel roofs (NAIP) like the Garage G vault'),
    dict(n=5, item='RCC station tower rake / skin', disposition='fixed',
         change='cut plane fitted to the l5 top silhouette (sky boundary per column, r1 l5 camera): rake 2.55 m, highest toward bearing '
                '353 (toward the camera), rms 2.3 px (r1 2.5 m toward 236: 74 px; flat: 89 px); the high point at the DOF top puts the '
                'platform 0.84 m higher (8.84 m, the RCC_PLATFORM anchor). Skin alpha-blended (texture alpha 0.72, frame opaque, '
                'doubleSided, metallic 0.25 / roughness 0.80, expanded-metal diamonds 0.19 x 0.09 m [inf] in the texture, strands opaque / openings alpha 0.5, so it reads as mesh, not glass) with a dark core, switch-back flights and landings inside, posts every 1/8 turn'),
    dict(n=6, item='BART glazed band', disposition='fixed (a2 solved camera)',
         change='band 9.2-13.5 m, white spandrel 5.9-9.2, colonnade top 5.9 m, body top 17.6 m at four columns (x 1100-1700) -> band '
                '4.1 m below the top, 4.3 m tall; colonnade 5.9 (OSM min_height 4 listed)'),
    dict(n=7, item='Grand Hyatt glass', disposition='fixed',
         change='4-pane x 3-floor tile with per-pane brightness / hue and a reflection gradient, deep cyan-blue (28, ~104, ~150) and '
                'IOR 1.5 (the 1.9 coat reflected the grey sky: red channel 3x the photo)'),
    dict(n=8, item='Garage A curved NE end faceted', disposition='fixed',
         change='landside_geom.smooth_arcs: outline vertex runs that follow a circle (< 0.6 m) replaced by the fitted arc at 1.2-m chords '
                '(Garage A: drum + NE end; Garage G: 3 arcs); walls and screens on the arcs share vertices with smooth normals, the '
                'screen panels run on across the vertices (no inset, no end faces) with mullions every 4.05 m of arc length'),
    dict(n='r2-self', item='Garage A station block plan (found in the r2 a2 render)', disposition='fixed',
         change='r1 had united the track strips with the body up to the NE end (u = Lb 150.8), which put a 16-m block over open track: '
                'in the solved-camera a2 render it stood east of the curved NE end where the photo shows the apron. The SFO Museum '
                'outline ends the body south of the NE end at u 134.8 (south track) / 139.8 (north track face): the strips now stop '
                'there, the block east faces are those two outline faces, the tracks run in the open east of them beside the NE end '
                '(as l1 shows: the curved NE wall stands EAST of the block face, nearer the camera); the l1 render camera moved with the face'),
    dict(n=9, item='LOD2', disposition='fixed',
         change='central garage LOD2 keeps the void floor, the Level-5 garage edges beside the guideway (to the trough-wall top) and the '
                'two DOF roof poles, and the NAIP roof lobes / beige rims (cut out of the LOD2 deck, no coplanar overlap); every deck carries a LOD2 car impostor (one roof quad per car in its paint colour, COLOR_0) so the '
                'cars do not pop at the switch; LTP 1 / 2, RCC, Hyatt, CAC and MOC LOD2 roofs at the LOD0 roof level inside a coping ring'),
]


# close-out round 3 (2026-11-06; docs/requests/closeout3_findings.json groups.buildings)
# close-out round 3, fix round 2 (verifier round 1 findings v2-v5 for the landside group, 7 Nov 2026)
CLOSEOUT_R3_FIX2 = [
    dict(id='v2', evidence="bf_rays (the verifier's method) on LOD2 with itb_lod2 / domestic_lod2 / roadways_lod2, 7 Nov 13:15Z rebuild vs the 11:14Z file: L2_superbay 15,084 -> 2, L2_garage_a 433 -> 14, L2_garage_g 82 -> 3, LOD2 total 15,718 -> 138 (61 with the front-face tie-break); LOD0 with itb / domestic / roadways / tower: sb_roof 878 -> 0, cg_plinth 830 -> 62 (sliver linings), total 2,582 -> 837 (tie-break 2,532 -> 787); LOD1 2,460 -> 663. verify_landside 198 / 3 -> 198 / 0; LOD2 tris 22,060 -> 22,284", item='Superbay LOD2 an open shell (walls to 25.8 m under a 27.0-39.6 m roof, spine roof floating at 41.1 m; 15,084 '
         'back-face hits since round 1)', disposition='fixed',
         change='landside_geom.superbay LOD2 is a closed coarse solid: plane cantilever roofs with a 1.2-m fascia and soffit, the flat '
                'spine roof with its side walls (root -> spine top) and end walls, outline walls up to the soffit (top sampled along every '
                'edge, split at the spine lines). LOD0 / LOD1 (pre-existing 878 hits): the spine stretch of the roof sandwich got its soffit '
                'and two end fascias, the spine walls their triangular ends under the hips. verify_landside gained a LOD2 see-through gate '
                '(tools/blender/bf_rays.py = the verifier\'s numeric back-face rays, LOD2 context itb / domestic / roadways); garage LOD2 '
                'portal recesses got jambs / head / sill'),
    dict(id='v3', evidence='verify_landside on the oriented plan hulls of every LOD0 instance: 16 overlapping pairs -> 0 (1,729 -> 1,716 LOD0 instances; manifest cars 1,737 -> 1,724); LOD1 body bottom 0.30 -> 0.00 m above the deck; NAIP-detected central-garage cars reproduced 0.858 -> 0.839', item='parked cars overlapping (16 pairs, worst 2.44 m2) / LOD1 cars 0.3 m above the deck', disposition='fixed',
         change='landside_cars.resolve_overlaps: every car\'s oriented footprint (its shape\'s length x width, + 0.025 m) against the cars '
                'placed before it on the deck and on the building\'s other decks (+-1.5 m): a car that overlaps takes the next shorter shape '
                '(pickup -> SUV -> sedan), else it is dropped [inf: which car gives way]; LOD1 car bodies start at the deck (no skirt there). '
                'verify_landside tests the oriented plan hulls of every LOD0 instance (pairs) and the LOD1 body bottom'),
    dict(id='v4', evidence='bf_rays LOD0 with itb / domestic / roadways / tower: garage_a_station_block 81 -> 12 = the 9 cells of the round-2 file (unchanged) + 3 rays at az 315 deg through the 0.05-m joint where the lining ends at the wall vertex (-1392.21, 537.34), 21.5-24.5 m (hairline, recorded)', item='Garage A station block: open south side shows the back of the single-sided east wall (+72 back-face hits)',
         disposition='fixed', change='an inner lining of the east (portal) face over the hall / track band, 0.05 m inside, with the same '
                                     'track openings, facing into the hall (dark interior)'),
    dict(id='v5', item='landside drawing requests not on BL-01..03 and the AirTrain wye', disposition='partly (recorded as deviations, not drawn)',
         change='each request is recorded below with the sheet state, the 3-D value and its tag; BL-03 (close-out r3 fix 2) states '
                'each not-drawn item as a NOT DRAWN note with its 3-D source and tag (draw_landside.fix2_notes, 9 notes) and labels '
                'the old drum-ring line SUPERSEDED; the items themselves are not drawn', sheet_requests=[
             dict(request='Garage A / G heights (a2): parapet 29.10 / 27.52, deck 26.7 / 25.3, drum ring 31.0 (A)', sheets='BL-03: a2 overlay '
                  'drawn (draw_landside.garage_r3, close-out r3); the body label still says dotted at the drum ring 39.6 m', model='a2 values '
                  '[obs low]', status='drawn (label residual)'),
             dict(request='Garage A station block (top, slots, depth)', sheets='not drawn', model='manifest landside.buildings.garage_a.anchors.'
                  'station_block: top = the parapet (r2), slots, depth 27 m [obs l1 low / depth inf]', status='deviation_from_sheets'),
             dict(request='SFO BART station (plan, levels) as a spec item + sheet', sheets='not drawn (no spec item)', model='buildings.'
                  'bart_station.dims: plan OSM 221663595 [obs], top / colonnade / glazed band [obs a2 low]', status='deviation_from_sheets'),
             dict(request='RCC station tower D 4.7 and platform 8.0 -> rake (l5 fit) and platform 8.84 m', sheets='BL-02 E draws D 6.5 [inf]',
                  model='airtrain.rcc_tower / stations RCC [obs l5 low]', status='deviation_from_sheets'),
             dict(request='drum stair / elevator towers (positions / heights)', sheets='not drawn', model='buildings.garage_a/garage_g.'
                  'anchors.towers / tower_top [obs a2 / i2 low]', status='deviation_from_sheets'),
             dict(request='central-garage roof rims / lobes / boxes', sheets='not drawn', model='buildings.central_garage (r1 / r2 lobes, '
                  'level5, poles) [obs NAIP]', status='deviation_from_sheets'),
             dict(request='Garage A NE rotunda and penthouse (a2)', sheets='not drawn', model='buildings.garage_a.anchors.rotunda / penthouse '
                  '[obs a2 low]', status='deviation_from_sheets'),
             dict(request='walkways east of the Garage A station (l1) and the open gap', sheets='not drawn', model='airtrain decks: narrow '
                  'walkways (review r2) [obs l1 low]', status='deviation_from_sheets'),
             dict(request='BART band / colonnade (a2)', sheets='not drawn', model='buildings.bart_station.dims.colonnade / glazed_band [obs a2 '
                  'low]', status='deviation_from_sheets'),
             dict(request='three-track AirTrain approach / wye west of x -1592 (review r1 finding 2)', sheets='not drawn or separated',
                  model='airtrain tiles from data/sfo_landside.json guideway centrelines [obs OSM]', status='deviation_from_sheets'),
         ]),
]

CLOSEOUT_R3 = [
    dict(id='buildings-3', item='AirTrain piers in road decks / caps 3.25 m over interchange_2_2', disposition='fixed',
         change='pier sites are tested against data/sfo_landside.json carriageways (OSM centrelines buffered by their widths, at grade and '
                'elevated) and the roadways.glb LOD0 deck tops: a column (+0.5 m) on a road or a cap < 4.6 m over a deck rejects the site; a '
                'rejected site no longer reserves its 30-m slot; where no single column fits, a straddle bent (two columns off the road '
                'within 18 m of the centre line, cap beam >= 4.6 m over any deck) [inf]. Max distance from a guideway point (outside the '
                'buildings that carry it) to the nearest pier stays 46.7 m (before 46.7; a road-only test without bents left 120 m)'),
    dict(id='buildings-8', item='BART station 36.7 m from taxilane 302 (ADG 5 OFA 42.1 m [inf])', disposition='rejected with evidence (no geometry change)',
         change='the modelled north face is the OSM way 221663595 edge (36.75 m from lane 302); the observed NAIP 2024 north wall line '
                '(landside_r1_measure.BART_NORTH, +-2 m) is 35.8 m from it: the building itself stands inside the inferred OFA (existing '
                'condition). The SFO Museum geometry has no BART outline; its 37.3 m is the nearest other structure. verify_landside now '
                'checks the body against the NAIP line; the lane ADG (5, from the largest stand served) is the integration inference'),
    dict(id='buildings-9', item='parked cars: boxes without wheels, two shapes', disposition='fixed',
         change='LOD0: two 6-sided axle prisms per car (tyres show outside the 3-%-inset skirt and below the body); a third shape, the '
                'pickup (5.50 x 1.95 x 1.85 m, open bed with a dark liner 0.45 m below the rails), shares 45 / 40 / 15 % [inf]; LOD1 / '
                'LOD2 unchanged (no wheels)'),
    dict(id='buildings-1', item='landside back-face QA not re-run after round 2 (+ the round-2 fixes never independently checked)',
         disposition='done; three back-face sources fixed',
         change='render_landside --backface (8 views) on the 6 Nov file, red pixels cast back into the glb: (1) the Garage A body ring had one '
                '131.7-m south outline edge running past the station block, so style() drew the screened bands over the block stretch and the '
                'hall showed their backs (l1 56 -> 1,076 px) -> ring split at the block corners (landside_geom._split_ring_at); (2) the NE rotunda '
                'band (+0.12 m proud) had an open underside -> annulus; (3) single-sided perforated screens showed their inner faces through the '
                'open strips of the curved ends -> screen doubleSided. After (7 Nov 02:11Z): gar_a 0, hyatt 162, l1 26, l5 2,213, bart 7, cg_top 0, '
                'a2 1,621 (the BART east end against the ITB outline: internal by design, every ray ends on the ITB core with itb.glb loaded), '
                'overview 3; hyatt / l5 are the r1 residuals (colonnade recess; trough-wall-top slivers), left open. LOD2 void floor (r2 doubt): '
                'Cycles cg_top LOD0 vs LOD2 +1 grey level, no change'),
    dict(id='buildings-11', item='Grand Hyatt 44 m [inf] (40-48); the a2-scaled garage heights hang on it', disposition='deferred: needs the owner',
         change='default kept [inf]; searched 2026-11-07: no published height, no FAA DOF entry (DOF.CSV 2026-09-18), contractor / SFO pages give '
                '12 storeys only; the FAA OE/AAA determination is the likely primary source (owner question)'),
    dict(id='buildings-12', item='landside single-photo / placeholder values', disposition='partly: no new primary source',
         change='AirTrain levels (d1 camera implies a lower T1 station deck - information only), l1 block top 31.75 vs a2 29.1 (a2 adopted, '
                'conflict listed), Garage G from 4 columns, rotunda centre ~2 m residual, far-track walkway by symmetry: unchanged, tagged'),
]


V6 = dict(
    what=['AirTrain west of the terminals rebuilt on the OSM tracks with lidar levels: Long-Term Parking terminus (station, platforms, pads, columns, closed '
          'track ends), yard spur to every OSM track end, maintenance facility with its track portals, West Field stations',
          'Superbay, MOC and the two vault hangars from lidar roof surfaces, multi-leaf doors under a track beam on the apron faces, in every LOD',
          'United buildings 84, 15, 68, technical operations, test cells, shops, two cargo buildings and the Coast Guard hangar as measured roof sections',
          'long-term parking garages with measured decks, helices, light well, PV canopy rows and the connecting bridge; Rental Car Center and CAC on lidar heights'],
    sources=dict(heights='USGS 3DEP lidar CA_CaliforniaGaps_3_B23 (public domain)', plans='OpenStreetMap (ODbL 1.0), SFO Museum outlines (CDLA-Permissive-1.0) '
                 'moved by the measured offset (1.25, 0.5) m', tones='NAIP 2024 (public domain) x 0.57'),
    checks='tools/blender/landside_checks.py: lidar roof grid (4 m), OSM / SFO Museum outlines, nothing floats, closed and carried track ends, doors per face and LOD, albedo',
    tags=dict(obs='plan, roof heights, track levels, PV rows, roof tones', inf='door heads and leaves, wall details, column spacing, deck structure, roof plant shapes'),
    known=['the domestic garage is 23.6 m high here (81 ft published) but its roof deck is 9.5 m above grade in the lidar: not changed in this round (the guideway, the '
           'roadways and the terminal bridges are fitted to it)', 'Garages A / G: roof decks 1.8 / 3.7 m below the lidar'])


def not_modelled():
    import json
    import os
    done = {int(p['way']) for v in json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'landside_sections.json')))['buildings'].values() for p in v['parts']}
    return [b for b in G.R1.get('osm', {}).get('not_modelled', []) if b['osm_way'] not in done]


def entry(build, ver, bldgs, tiles, mats):
    st = build['glb']
    comps = {}
    for B in bldgs:
        comps[B.key] = dict(name=B.name, node=B.key, origin_world_xz=[B.F.ox, B.F.oz], src=B.src, spec=B.spec, dims=B.dims,
                            inferred=B.inferred, unknown=B.unknown, conflicts=B.conflicts, not_modelled=B.not_modelled,
                            deviations_from_sheets=B.deviations, anchors=B.anchors,
                            parts=[dict(node='L0_' + p.name, feature=p.feature, src=p.src, spec=p.spec, kind=p.kind, dims=p.dims)
                                   for p in B.shells + B.details[0]],
                            tris=st['per_building'].get(B.key), cars=build['cars'].get(B.key))
    at = build['airtrain']
    tiles_tris = {t.key: st['per_building'].get(t.key) for t in tiles}
    lods = {}
    for lod in (0, 1, 2):
        L = st['lods'].get(str(lod)) or st['lods'].get(lod) or {}
        lods[str(lod)] = dict(switch_m=G.SWITCH_M[lod], tris=L.get('tris'), instanced_car_tris=L.get('instanced_tris'), verts=L.get('verts'),
                              draw_calls=L.get('draws'))
    tex = []
    for im in st['images']:
        n = im['name'] or ''
        if n.startswith('landside_ao'):
            kind = 'AO (occlusionTexture, TEXCOORD_1)'; px = {'landside_ao_A': 2048, 'landside_ao_B': 2048, 'landside_ao_C': 1024}.get(n)
        elif n.startswith('ls_n_'):
            kind, px = 'normal map, tiling, TEXCOORD_0', None
        else:
            kind, px = 'base colour, tiling, TEXCOORD_0', None
        tex.append(dict(name=n, px=px, mime=im['mime'], bytes=im['bytes'], kind=kind))
    mat = {k: dict(rgb_srgb=list(v['rgb']), metallic=v['m'], roughness=v['r'], ior=v.get('ior', 1.5), src=v['src'],
                   normal_tile=(v.get('nrm') or [None])[0], base_tile=v.get('tex'), naip=v.get('naip')) for k, v in mats.items()}
    vv = None
    if ver:
        vv = dict(tool='tools/blender/verify_landside.py', report='out/buildings3d/landside_verify.json (local)', n_checks=ver['n_checks'],
                  n_fail=ver['n_fail'], failed=[r['check'] for r in ver['checks'] if not r['ok']], tolerance='0.5 m or 2 % unless stated',
                  checks=ver['checks'], plans=ver.get('plans'), plausibility=ver.get('plausibility'))
    return dict(
        asset='data/buildings3d/landside.glb', bytes=st['bytes'], built=build['built'], git=build['git'],
        generator='tools/blender/build_landside.py (bpy %s, Cycles CPU AO bake); geometry landside_geom.py / landside_airtrain.py / '
                  'landside_cars.py; textures landside_tex.py' % build['bpy'],
        reference='2-D sheets BL-01..03 (docs/drawings/buildings/README.md), drawn by tools/buildings/draw_landside.py, imported by landside_geom.py',
        spec='tools/buildings/spec_landside.json (+ landside_naip_measurements.json)',
        frame=dict(id='ltp-nad83-2011', axes='x east, y up, z south, metres from the ARP (js/geo.js)', root_node='landside',
                   root_translation=[0.0, 3.0, 0.0], ground_y=3.0,
                   building_nodes='one child per building / AirTrain tile, translated to its origin (origin_world_xz); heights above local grade'),
        lod_rule='per building node: LOD0 / LOD1 / LOD2 children; show exactly one: camera distance to the building node >= switch_m of '
                 'that LOD and < switch_m of the next. LOD0 / LOD1 share the shell meshes and their AO atlas (A: parking structures, '
                 'B: the other buildings + AirTrain); LOD2 is one joined node per building with atlas C. Parked cars '
                 '(EXT_mesh_gpu_instancing, one node per deck x shape x colour) under LOD0 and LOD1. Phone / far tier: '
                 'data/buildings3d/landside_lod2.glb = every LOD2 subtree with the same node transforms.',
        lods=lods, files=['data/buildings3d/landside.glb', 'data/buildings3d/landside_lod2.glb'], lod2_glb=build.get('lod2_glb'),
        textures=tex, materials=mat,
        material_note='glass coated (IOR 1.9 -> F0 0.096: KHR_materials_ior + _specular; Hyatt 1.5 since r2), opaque; the RCC tower skin '
                      'alpha-blended (perf_tower, r2); deck / roof colours are NAIP 2024 '
                      'medians at the imaged (relief-shifted) roof positions (naip_colours); single-sided (faces wound outwards); cars: '
                      'one material, paint / glass / skirt in COLOR_0 (LOD2 impostor: one quad per car). No TANGENT attribute (tiling normal maps).',
        ao=build.get('ao'), naip_colours=build.get('naip_colours'),
        buildings=comps,
        airtrain=dict(tiles=tiles_tris, levels=at.get('anchors'), max_grade=at.get('max_grade'), piers=at.get('piers'), stations=at.get('stations'),
                      clipped_m2=at.get('clip_area_m2'), rcc_tower=at.get('rcc_tower'),
                      building_keepout=at.get('keepout'),   # close-out r5: building faces cut by landside_geom.airtrain_keepout, per part@lod
                      level_method='west of the terminals: running surface measured every 5 m along the OSM tracks in USGS 3DEP lidar (obs); between '
                                   'the terminal stations: harmonic interpolation between the station platforms (inf)',
                      clip='not built inside the ITB outline (itb.glb core block holds it, ITB L4 placeholder 16.5 m keeps it inside) and '
                           'inside the Garage A body (portals at both faces)',
                      deviations=['Garage A / G stations at the network level %.2f m, not the BL-03 Level-7 placeholders 29.7 / 28.2 m (grade to '
                                  'the Grand Hyatt station 40 m away)' % AT.NET_LEVEL,
                                  'RCC platform %.1f m from photo l5, not the BL-03 placeholder 12.35 m [unk]' % AT.RCC_PLATFORM]),
        cars=dict(total=build.get('cars_total'), per_deck=build.get('cars')),
        inferred=GLOBAL_INFERRED, unknown=GLOBAL_UNKNOWN,
        integration=dict(
            replaces='js/live/airport.js STRUCT_H_BY_NAME boxes for these buildings and its AirTrain guideway slab / columns',
            overlaps_with_other_assets=['AirTrain guideway crosses the SFO Museum terminal outlines of T1 / T2 / T3 (skybridge parts, '
                                        '~300-640 m2 each, at Level 3 below the guideway): check against the domestic asset',
                                        'ITB core block (itb.glb) holds the guideway / ITB stations inside the ITB outline'],
            note='the guideway is part of this asset; the app\'s guideway (G + 9.0..10.6 slab) must be removed with it'),
        verification=vv,
        review_r1=dict(findings=REVIEW_R1, observations='tools/blender/landside_r1_obs.json (tools/blender/landside_r1_measure.py): NAIP 2024 '
                       'plan positions / colours, OSM (ODbL) BART station way, numbers read off photos l1 / i2 / l5 / a2 (tags per item)',
                       requests_to_drawings=['Garage A / G roof deck (still [unk]; the l1 conflict of the first pass is withdrawn)', 'Garage A station block '
                                             '(top, slots, depth) on BL-03', 'SFO BART station (plan, levels) as a spec item + sheet',
                                             'RCC station tower D 4.7 at the polygon lobe and the RCC platform 8.0 m (l5 camera solve)',
                                             'drum stair / elevator towers (positions / heights)', 'central-garage roof rims / lobes / boxes']),
        review_r2=dict(findings=REVIEW_R2, observations='tools/blender/landside_r2_obs.json (tools/blender/landside_r2_measure.py): photo a2 with '
                       'the solved camera (out/buildings3d/itb_a2_camera.json), i2 in level pitches, l5 top-silhouette fit, NAIP 2024 rims / lobes',
                       requests_to_drawings=['Garage A / G heights: BL-03 draws the NAIP drum ring 39.6 / 37.6; photo a2 (solved camera) gives parapet '
                                             '29.1 / 27.5, deck 26.7 / 25.3, 9 levels at 3.34 m, drum ring 31.0 (A) - conflict with the NAIP lean '
                                             'model to resolve on the sheet', 'Garage A NE rotunda and penthouse (a2)', 'the walkways east of the '
                                             'Garage A station (l1) and the open gap; the tail polygon\'s structure [unk]', 'RCC tower rake (l5 fit) '
                                             'and platform 8.84 m', 'BART band / colonnade (a2)']),
        closeout_r3=CLOSEOUT_R3,
        closeout_r3_fix2=CLOSEOUT_R3_FIX2,
        v6=V6,
        scene_not_modelled=dict(note='large airport buildings outside every asset (OpenStreetMap, ODbL 1.0, (c) OpenStreetMap contributors; '
                                     'refs/cache/osm): no spec / sheet yet - for a later spec round', buildings=not_modelled()),
    )


def keep_renders(old, new):
    for k in ('renders', 'render_check', 'renders_updated', 'qa', 'closeout_r3_fix2', 'closeout_r4', 'closeout_r5'):   # (fix 2 / r4 / r5 records survive a rebuild)
        if old and old.get(k):
            new[k] = old[k]
    return new


def add_renders(render_json_path, verify_json_path=None):
    """merge the render list (out/buildings3d/landside_render.json, written by render_landside.py) into
    manifest.json#landside.renders under the manifest lock (no bpy)."""
    import fcntl
    import json
    import os
    root = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
    path = os.path.join(root, 'data', 'buildings3d', 'manifest.json')
    R = json.load(open(render_json_path))
    rel = lambda p: os.path.relpath(p, root) if isinstance(p, str) and p.startswith('/') else p
    out = {}
    for v, d in R.items():
        if not isinstance(d, dict): continue
        e = {k: rel(x) for k, x in d.items() if k in ('render', 'compare')}
        if d.get('silhouette_vs_sheet'):
            e['silhouette_vs_sheet'] = {k: d['silhouette_vs_sheet'][k] for k in ('n', 'px_m', 'max_abs_dev_m', 'p95_abs_dev_m', 'mean_dev_m')}
        if d.get('red_px') is not None:
            e['backface_red_px'] = d['red_px']
        out[v] = e
    lock = path + '.lock'
    with open(lock, 'a') as lf:
        fcntl.flock(lf, fcntl.LOCK_EX)
        cur = json.load(open(path))
        cur.setdefault('landside', {})['renders'] = dict(
            tool='tools/blender/render_landside.py (Cycles CPU, <= 960 px, 32-48 spp + OIDN, AgX; back-face QA 8 spp)',
            note='out/buildings3d/landside_*.png (local); landside_cmp_*.png overlay the BL-03 lines (orthographic) or sit beside '
                 'the reference photo (perspective; photo pixels, local only)', views=out)
        tmp = path + '.landside.tmp'
        json.dump(cur, open(tmp, 'w'), indent=1)
        os.replace(tmp, path)
        fcntl.flock(lf, fcntl.LOCK_UN)
    # (the lock file is never deleted: a process waiting on the old inode would otherwise run beside one that created a new one)
    return path


if __name__ == '__main__':
    import sys
    print(add_renders(sys.argv[1] if len(sys.argv) > 1 else 'out/buildings3d/landside_render.json'))
