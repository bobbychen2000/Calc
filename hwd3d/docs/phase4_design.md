# Phase 4: the airport itself. Contract for four builders

Written 2026-12-25. This page binds the four builders of phase 4 (F items of `docs/OPEN_ITEMS.md`). It rests on four fact reports of the same day:
heights (**A**), buildings (**B**), signs and lights (**C**), paint and parking (**D**). They lie in `out/phase4/facts_*.md` with their data beside them (local, not committed).

**[obs]** = read in a source or measured. **[inf]** = worked out, the method is named. **[decided]** = a choice of this page. The main session and the owner may overrule it.

The builders: **W1 ground**, **W2 buildings**, **W3 signs, lights, paint**, **W4 airport data and ramp life**.

---

## 1. The decisions that matter most

1. **The real ground replaces the straight runway lines. [decided, against the brief]** The brief asked that the runway profile stays within 2 cm. That cannot hold.
   Between the FAA points the app draws straight lines [inf]. The laser survey shows that 10R/28L sags: it lies 1.5 m lower at 770 m from the 10R end. 10L/28R lies 0.65 m lower at 250 m.
   A runway kept as it is would stand like a dam 1.5 m above its own grass. The FAA points themselves fit the laser to 2 to 7 cm and stay the reference.
   It was tried on a copy of the app before this page was written: section 4.3. The traffic engine hardly notices; one label needs a repair there.
   **The 2 cm now mean something else: the ground that is drawn and the ground the engine asks for are the same to 2 mm.**
2. **One ground, one pavement, one set of solid bodies.** All three come from `js/world/site.js`. Nobody else decides what is ground, pavement or wall.
3. **The two frames are brought together.** The places of reports A and C are in the frame of the laser survey. Report D is on the FAA survey. Every place of A and C that comes from the laser gets **+0.205 m in x and -0.055 m in z**.
   Proof: the runway edge lights of report C stand 2.00 m left and 2.27 m right of 10R/28L. After the shift they stand at 2.15 and 2.12 m. On 10L/28R 2.85 and 3.30 m become 3.00 and 3.15 m. Places read on NAIP or on Sentinel-2 pictures are not shifted.
4. **The ground photograph gets its full 0.6 m around the field, and the page still gets smaller.** Measured: section 9.
5. **Paint is geometry, never picture.** The laser picture only gives cracks, patches and joints of the asphalt as a grey layer.
6. **No name, logo or lettering of a company on a building. [decided]** The city's row letters and bay numbers may stand there. Names of buildings stay in the data.
7. **Nothing is drawn as fact that nobody saw.** Signs whose words are a guess (sg058 to sg062) and the six information boards get a panel without words.
8. **Nothing changes for the running app until the switch** (section 3.2). Other people work with the same tree.

## 2. Who owns what

Only the owner writes a file. Everybody may read everything. New modules are named in **bold**.

| Builder | Files |
|---|---|
| **W1 ground** | `js/world/site.js`, **`js/world/site_model.js`**, **`js/world/terrain.js`**, **`js/world/grid_codec.js`**, **`js/world/water.js`**, **`js/world/about_airport.js`**, `js/world/textures.js`, `js/world/tex/*`, `js/live/world.js`, `js/live/airport.js`, `js/live/ground.js`, `js/live/paving.js`, `js/live/about.js`, `js/shaders/ground.js`, `js/shaders/env.js`; one line each in `js/live/app.js` and `js/live/controls.js`; **`data/ground/*`**, `tools/world/**` (its own new files; `tools/world/heights/` stays as it is), `dev/world.*`, `dev/shoot.mjs`, **`jobs/airport.mjs`** |
| **W2 buildings** | `js/live/buildings.js`, **`js/world/building_kit.js`**, **`js/world/tower.js`**, **`js/world/town.js`**, `js/shaders/objects.js`, **`js/shaders/town.js`**, **`data/buildings/*`**, **`tools/buildings/*`** |
| **W3 signs, lights, paint** | `js/live/markings.js`, `js/live/lights.js`, **`js/world/signs.js`**, **`js/world/glyphs.js`**, **`js/world/field_gear.js`**, **`js/env/lighting/controller.js`**, `js/env/lighting/photometry.js`, `js/env/aircraft_lights.js`, `js/env/state.js`, `js/shaders/sprites.js`, **`js/shaders/signs.js`**, `js/scene.js`, `js/world/fixtures_naip.*` (no longer read), **`data/signs/*`**, **`tools/signs/*`** |
| **W4 airport data, ramp life** | `data/hwd_airport.json`, `data/hwd_airport.js`, `data/hwd_taxigraph.*`, `data/SOURCES.json`, `js/live/parking.js`, **`js/world/ramp_life.js`**, **`js/world/fences.js`**, **`data/ramp/*`**, **`tools/airport/merge_phase4.py`**, `tools/check_airport.py`, `tools/live/build_taxigraph.py`, **`refs/cache/airport/*`**, **`tools/ramp/*`** |

**Nobody touches** (other people work there): `js/live/{traffic,motion,aircraft,classifier,feed,ui,entry}.js`, `js/aircraft/**`, `js/geo.js`, `js/renderer.js`, `js/shaders/{common,post}.js`, `js/env/render_env.js`, `js/video/**`, `tools/traffic/**`, `tools/models/**`, `tools/page/**`, `docs/OPEN_ITEMS.md`, `CLAUDE.md`.
Need something there? Write it into your report, section "Requests". The known ones are in section 12.

Every builder writes `out/phase4/build_<ground|buildings|signs|ramp>.md`, his texts for the About sheet into his own module (section 10) and his credit lines into `out/phase4/notices_<part>.md`. The fixer writes `docs/phase4_airport.md` and `docs/ATTRIBUTION.md` from them.

## 3. How four people build in one tree

### 3.1 Skeleton first

W1 begins with the skeleton and with nothing else. The others read facts and write their data scripts meanwhile. The skeleton is:

- empty modules for every bold file of section 2 that `js/live/world.js` imports, each with the form of section 3.3, so that a missing file can never stop the app;
- `js/live/world.js` calls all of them in one loop; one line in `js/live/app.js` calls `world.frame()` in every frame, before `scene.frame`;
- `js/world/site_model.js` with the switch; `jobs/airport.mjs` with the cameras of section 11;
- the pictures "before" from exactly those cameras, into `out/phase4/pictures/before/`.

Then W1 writes the empty file `out/phase4/ready/skeleton`. Nobody writes program code before it is there.

### 3.2 The switch

`js/world/site_model.js` holds `SITE = { ground, pavement, buildings }`, each `'old'` or `'new'`. The default is `'old'` until the switch. `?site=new` in the address and `HWD_SITE=new` in Node choose the new one, for tests and pictures.
What only adds to the picture (signs, lamps, hills, water, houses, ramp life) needs no switch, but it must look right with both grounds: it takes its height from `site.groundY`.

- W4 prepares the new airport data and taxi graph as `out/phase4/next/hwd_airport.{json,js}` and `hwd_taxigraph.{json,js}` and tests them in a copy of the tree.
- **The switch** is one step, made by W4 when the files `ready/ground`, `ready/pavement`, `ready/buildings` and `ready/airport_data` are there and all gates of section 4.4 hold in one common copy: the three words in `site_model.js` become `'new'`, the four data files are put in place. W4 tells the main session in his report.
- A builder who still works afterwards works with the new state.
- The fixer takes the old branches out at the very end. No dead code stays.

Copies for harness runs: `out/phase4/work_<name>/tree/{old,new}` with links for `js/aircraft/models`, `out/replay` and `refs`. Both copies have the same `traffic.js`, or the comparison says nothing.

### 3.3 The form of a module

```js
export function build(ctx) { return { items, frame, sprites, inventory, stats, solids }; }   // all but items optional
export const ABOUT = [ { what, src: 'obs' | 'inf' | 'mixed', text } ];
```

- `ctx = { R, site, airport, data, ground, log }`. `ground.drape(points, tol = 0.004)` cuts a line where the drawn ground bends, `ground.normal(x, z)` gives the slope.
- `items`: render items as today (`mesh, prog, bbox, castShadow, groundRef, uniforms, polyOffset, bothPasses, nearOnly, farOnly, shadowMaxCascade`). A module that changes with distance returns a drawable `items(camPos)`.
- `frame(t, { traffic, parking, cam, light })`: called once a frame. It reads the traffic and never writes into it.
- `sprites(t, light)`: lamps whose look depends on the direction. Lamps that look the same from all sides go into one static buffer.
- `inventory`: one record for every kind of thing: `{ element, count, obs, inf, src, note }`. The tests and the reviewers read it.
- Every object is placed with `site.groundY(x, z)`, never with a height of its own. Heights in the data are heights above the ground at the place.

### 3.4 Data files

- New data are ES modules: a head comment (what, sources, licence, made by which script, "generated by"), then `export const NAME = {...}` as strict JSON. One file, no twin. They load in Node, in the app and in the page without a change to the page builder.
- Each new folder has its own `SOURCES.json` (`made_by`, `licence`, `url`, `note`), so that nobody edits a file of somebody else. A file that holds OpenStreetMap or adsb.lol data names the ODbL with its address in its head.
- Every element has `src: 'obs' | 'inf'`, and `inf` has a `why`. Where only a part is inferred (the words on a sign, the use of a mast) there is a second field, such as `text_src`.
- The scripts read the fact files from a committed copy, not from `out/`: each builder puts the part he uses, trimmed, into his `data/` folder or, for W4, into `refs/cache/airport/`. A clean clone must be able to build again. No aircraft type, date, time or identity goes into any of them. After every text, comment or data file: `check_airport.py --d1-windows`.

## 4. Ground (W1)

### 4.1 What `site` answers

| Function | Now | New |
|---|---|---|
| `groundY(x, z)` | straight lines and a blend | **height of the drawn triangle** of the 4 m mesh inside the field window; see below for the rest |
| `terrainY(x, z)` | - | the field, and outside it the hills and the town once they are loaded. For cameras and scenery only |
| `tilt(x, z, hdg, dims)` | - | `{ pitch, roll, dy }`: how a body stands when all its wheels touch. For the request to `js/live/aircraft.js` |
| `paved(x, z)`, `surface(x, z)` | map ribbons and aprons | the measured polygons (4.2). New class `'closed'`: asphalt to look at, `paved()` is false |
| `building(x, z)`, `buildingAt(x, z)` | footprints | footprints of `data/buildings/` and all `solids` (section 8) |
| `buildings[]`, `hangars[]` | map outlines, heights by rule | one entry for each part of a building, fields as today: `id, kind, name, ring, height_m, height_src`; `height_m` = highest point of the part, for the camera |
| `anchors.tower` | eye 13.5 m | eye 18.5 m above the ground in the middle of the cab [inf: sill 17.79 m [obs], eye 0.7 m above it] |

- **Window**: 456 x 386 nodes, 4 m apart, x from -899.795, z from -840.055 (shifted, decision 3), from `out/phase4/heights/field_ground.bin`. The diagonal runs from node (i, j) to (i+1, j+1). Engine, mesh and paint use this one triangle rule.
- **On the runways** the nodes take the smooth profile of `field_ground.json` (five points across, every 10 m) as floating numbers, not in whole centimetres. Otherwise a rolling body would tremble. It blends into the grid over 8 m beside the runway.
- **On other pavement** the grid is smoothed lightly [inf]: no step of the slope of more than 1.5 % between two cells. Ditches, the bank round the 28L end and the creek are not smoothed.
- **Outside the window** `groundY` goes over into the old blend within 200 m. Hills never enter `groundY`: the engine decides with it which aircraft fly "below 3,000 ft" and are drawn. **[decided]**
- `js/geo.js rwySurfaceY` stays as it is. The classifier measures heights against it with an offset found on a week of data; both belong together. The drawn heights do not depend on it: a height in the air is absolute.
- The hills were compared with the recordings: in five hours no aircraft inside 5 NM flew lower than 185 m above them, so nothing will fly through a hill. [obs: 952 reports over ground above 60 m]

### 4.2 One pavement

`data/ground/pavement.js` holds `{ airside, closed, concrete, landside, built_since }`, polygons `[outer ring, holes ...]`.

- `airside` = the measured surface of report D (7 polygons, 6,506 points, 611,344 m2 with the ground under hangars), and the plot of Building A filled in [inf].
- `closed` = the closed taxiways south of Z and the old Guard ramp. Drawn as old asphalt, not for wheels. In five recorded hours no report on the ground lies on a closed way (8,079 m2 on the map) [obs: 6,690 reports].
- `concrete` = helicopter pads, fuel pads, the aprons of concrete in front of doors, the pad of the weather station. Only for the look.
- `site.paved` = inside `airside`, or inside a runway rectangle, and not `closed`. `js/live/ground.js pavedWith` becomes `site.paved`. `js/live/paving.js` stays with an empty list, because the harness imports it. `js/live/pave_gaps.js` and `js/aircraft/pave_naip.js` are no longer read.
- The ground picture is painted from the same polygons. **Test: 200,000 random points; picture, `site` and engine agree on every one that is more than 0.5 m from an edge.**

### 4.3 What was tried before this page was written

A copy of the app, today's `traffic.js`, 120 s of lookahead, 119 gates. "Ground" = the measured surface in `site.groundY`. "Ground and pavement" = the measured polygons as well, for engine and judge.

| Window | Today: failed gates | Ground | Ground and pavement | What changed |
|---|---|---|---|---|
| heli | 15 | 15 | 14 | wheels beside the pavement 85 to 0 frames, 16 to 0 while moving; hand-over frames 9 to 4; one surge and one runway stop more; every event the same |
| weekday | 19 | 19 | 17 | the 2 frames beside the pavement gone; `air_substall_samples` 4 to 5, `label_flicker` 5 to 7, wag 7 to 6, turns in the roll 2 to 1 |
| weekend | 23 | 21 | 21 | beside the pavement 15 to 7; low flight beside a runway 1 to 0; `forced_low_bank_frames` 27 to 32; **`label_takeoff_slow` 1 to 23, see below** |

In all three windows every event stayed the same: landings, take-offs, touch-and-goes, parking.

- The ground hardly moves the bodies: in the weekend window 85 of 57,656 samples (once a second) lie more than 1 m from their old place.
- **One fault comes with the ground.** A landing reads "Take-off roll" for some seconds. The body does the same as before. Its roll-out dips by 1.1 instead of 0.4 m/s before it gets faster again, and `js/live/traffic.js` calls a roll-out that gains more than 1.0 m/s a take-off.
  The rule stands on a knife's edge, not the ground. It has to be cured there before the switch (section 12).
- The pavement mostly corrects the judge. Today's paths, judged with the measured surface, give the same 0 and 7 frames beside it (weekday, weekend): the wheels already stood on asphalt that the map does not know.
- Not tried yet: the windows pat, night, od3s and od3p, new outlines, new places, moved taxi lines.

### 4.4 What the strict harness must show

W1 runs ground and pavement, W4 airport data and all together, W2 the buildings. Seven windows (heli, pat, night, weekday, weekend, od3s, od3p). Baseline: a copy of the tree with the same `traffic.js`, run on the same day. The last figures of round 9 are 15 / 16 / 10 / 19 / 23 / 5 / 9 failed gates.

1. The number of failed gates in no window is higher than the baseline. A gate that was 0 stays 0.
2. A gate that rises is explained with its case and its cause. A rise of more than 20 % that is also more than five counts is a fault, not noise.
3. The events are the same: landings, take-offs, touch-and-goes, lift-offs, park and hangar events. A park event may move to another place id; the report lists the old and new number of matched events.
4. `in_building_frames`, `teleports` and helicopters inside a building: 0 where the baseline has 0, else not higher.
5. After the pavement step: `off_pavement_moving` not higher in any window. A new cell beside the pavement is looked at on NAIP: is the polygon wrong or the aircraft?

### 4.5 The picture of the ground

- **Mesh**: the 4 m field in tiles of 24 x 24 cells, 350,000 triangles. Beyond it the 25 m grid to 12.8 km and the 200 m grid to 40 km, as an adaptive mesh with an allowed error of 0.5 m plus 0.4 mrad of the distance (tried: 279,000 triangles; limit 300,000). The far plane stays 40 km.
  The 40 m next to the field blend the two grids. Points far away sink with the curve of the Earth: d^2 / 14.68e6 m [inf, standard refraction]. No crack, no step at a seam: test and picture.
- **Photograph**: 0.6 m around the field (3,420 x 2,934 pixels, under the 4,096 limit), 1.2 m to 3.8 x 3.2 km with the middle left empty, 8 m to 24 km. All three as WebP. The places with aircraft are painted over as today, with the new list of places. **The white cross at (53, 9) stays: it is the weather station, not an aircraft.**
- **Asphalt**: tone and detail come from the laser picture as one grey picture, 0.4 m a pixel. The paint is taken out with the lines of report D, holes under aircraft are filled from the border. Below half a metre the shader adds grain. Runways, taxiways, old asphalt and concrete keep a tone each [inf, set against NAIP].
- **Hills**: colour from the photograph to 12 km, beyond it dry grass and trees by slope and height [inf].
- **Water**: the Bay at y 1.01 m, mean sea level [obs, NOAA]; the tide is not followed [inf]. Ponds and lakes at their own level. The water shader that is there: ripples from the wind of the weather report, sky, sun glint, darker near the shore. The ground under the water is lowered by 5 m [inf], so that nothing flickers. The made-up square of the old backdrop vanishes under it.
- Brightness against NAIP is measured again with today's renderer: ground and pavement between 0.9 and 1.1 at the sun of the flight. If the two smeared places of F-030 are still soft, say so with a picture.

## 5. Buildings and the town (W2)

### 5.1 `data/buildings/buildings.js`

`{ frame, sources, buildings: [...], things: [...], lamps: [...] }`. A building: `id, name, kind, use, src, exists_since, parts, doors, windows, canopies, on_roof`.

- **part**: `ring` (world x, z), `roof { kind, centre, axis, profile [[d, h]], slope }`, `rim_h`, `rim_edges`, `mat { wall, roof, trim }` with linear colours, each with `src`.
- **door**: `id, kind (t_sliding | sliding | bifold | one_piece | overhead | man | glass), side_hdg, c [x, z], w, h, leaves, open (0 to 1), src, conf`.
- **things**: tanks, bridges, the training ground, the water station: solid bodies that are no house. **lamps**: points for W3, `[x, y above ground, z, kind, src]`.

### 5.2 Which source wins

| Question | Rule |
|---|---|
| Outline, eaves, ridge, rim | report A (laser), shifted. Not the map outlines, not the roof widths on NAIP |
| Door sides, bays, kinds, colours, use | report B |
| 204801541 (six doors) | the bays of A (from 20.5 to 29.0 m wide), 10.0 m high: twice the fold height [inf]. The widths and the 8.5 m of B go |
| Buildings since the laser flight | Building A and the new hangar at (307.9, -270.9) from B, place +-2 m. Fire station and training ground: heights of A from shadows (+-1 m), use from B |
| Gone | OSM ways 204798809, 204798812, 204803615. The last one stood in 2019 and is in the laser data: do not build it |
| Two candidates for a door side (204801537, 204797805, 204798813) | the likelier one, `inf` with its `conf`. The other wall stays plain |
| Tower | report A, everything. 15.85 m is the deck of the walkway, not the top. Roof 20.4 m |
| Beacon | the drum of A: lamp 22.0 m above the ground (y 32.0) [inf identity]. The 33.6 of report C counted the rod above it |

### 5.3 What is built

- **Rows A to Q**: 17 rows, 192 doors at their measured bays, four sliding leaves in an opening, posts between, end rooms with a man door, the red band above the doors and round the gable where B has seen it (F to P), grey without red on A to E [inf], the rim that hides the low roof, sky lights one a bay on N to Q, a black row letter on the end walls, small floodlights on the band.
- **Row or box**: 971132675 is no T-hangar row but 18 box units with bi-fold doors. EX1 and EX2 are box hangars with doors on both long sides.
- **Private hangars** after B 2 and 2.2, FBO buildings with their terminal parts, windows, canopies; the terminal with its curved roof and its bridge; Fire Station 6 with the two saw-tooth roofs and red doors; the training ground.
- **The tower**: shaft, walkway with railing, cab with glass that leans outward, mullions, roof with railing, drum, 16 antennas, ladder, dish, both blocks at its foot. The camera of the tower view stands in the cab: the glass and the roof must not hide the view.
- **Fuel**: the self-serve station at (-67, -544) with its two tanks, fence and marked field, the south tank farm, the east pad with posts and drain. Trucks belong to W4.
- **Open doors**: one door in fifteen stands open, chosen by a fixed seed [inf], never one with a parking place in front of it. Behind it a plain light liner, a floor and the dark; no interior, no invented aircraft.
- Everything has thickness where one sees it: leaves, posts, canopies, railings. No face lies in another one.

### 5.4 Materials

All patterns are computed in `js/shaders/objects.js` from the texture coordinates in metres (attribute 2, now unused by buildings). **No new picture.** New kinds, numbers 21 to 29 are yours:
21 ribbed wall (pitch and depth), 22 sliding leaf, 23 bi-fold leaf with its fold, 24 plaster and concrete, 25 window ribbon with frames, 26 seamed roof with sky lights, 27 cab glass, 28 fascia, 29 chain link.

- Every pattern fades into its mean before it gets smaller than a pixel (`fwidth`). A row of ribs must not crawl (R-059).
- Glass mirrors the sky; some windows are lit at night by the existing rule. The old kind 12 works out its bars from world coordinates and is wrong here: replace it.
- Dirt at the foot, streaks below the eaves, a little difference from leaf to leaf, from the noise picture that is there.

### 5.5 The town (F-088)

`js/world/town.js`, `data/buildings/town.js`: houses, halls and trees outside the fence, out to about 4 km.

- **Source, in this order.** (1) The 1,196 houses of report A with measured heights [obs]. (2) OpenStreetMap building outlines of a box of 8 x 7 km through an Overpass server; both servers were busy (504) today, so ask at another hour, once, with pauses, never in parallel. (3) If that fails: Microsoft US Building Footprints, California (ODbL; read the licence at the source first), 466 MB, read as a stream and filtered, not stored.
- Heights from the public laser points at a coarse level where they reach, as median above the ground [obs]; else by size of the outline [inf]. **No house without an outline from a source.**
- The roof takes its colour from the ground photograph at its place, so that every roof has its real colour. Walls [inf] from a small palette.
- Trees: only where laser height above 3 m meets green on NAIP [obs place, inf shape]. Two levels: a crown of a few hundred triangles near, a simple one far.
- Streets stay photograph. Cars are not added.
- One packed file: at most 0.6 MB as text. If the page needs room, trees go first.

## 6. Signs, lights and paint (W3)

### 6.1 Data

`data/signs/signs.js`: the 110 signs, 4 painted hold signs, wind cones, both segmented circles, slope-light boxes, end lights (REIL), weather station, localiser, poles. `data/signs/lights.js`: 94 edge, 36 threshold and end, 157 taxiway lights, schedule and steps. `data/signs/marks.js`: every painted line of report D. Shifted (decision 3) and trimmed: no `s, t`, no evidence texts longer than a line.

### 6.2 Signs

- Letters are geometry from the letter table of AC 150/5345-44L (`glyphs.js`: strokes, borders, arrows). No font of the computer, no picture. The same letters serve the ground signs, the painted signs and W2's row letters (`glyphs.js` exports `text(str, height) -> triangles`).
- Panels: size 1, top 0.65 to 0.75 m; distance signs size 4 with black field and white figure, lit; legs, a thin box, a concrete pad. Both faces where the data have both. Reflective at night only in a landing light: a small rise of brightness for a camera near the light [inf], nothing more.
- Words: rule [inf], place [obs]. sg058 to sg062 and the six information boards: panel in its colour, no words.
- The red field of 2.2 x 2.2 m before the A1 bar was seen by report D [obs]; report C counted four painted hold signs. Both are right: four signs with words, one red field whose words nobody can read. Draw the field without words.
- Black and yellow signs painted on the ground (5 location, 2 direction): from D; the one that could not be read stays without a letter.

### 6.3 Lights

- **Who switches**: `js/env/lighting/controller.js`, a port of `sfo3d/js/env/lighting/controller.js` with the table of report C section 10: tower open or closed, sun, visibility, ceiling, three steps (100 / 30 / 10 %). `world.lightEnv` gives it sun, night share, tower hours and extinction, `R.envState` the weather. A light goes on with a short ramp, never the whole field in one frame.
- **Edge lights** at the places of the data, colour by direction: white, yellow, green, red as in C section 6. 125 cd in mean at 100 %.
- **Slope lights**: the two bars of the VASI are aimed at the glide angle (far bar) and half a degree lower (near bar): 10R 3.0 and 2.5, 28L 4.0 and 3.5 (F-091). PAPI as in `photometry.js`, day and night by photocell. The day gain follows the sky, not the clock, so the lamps never grow at dusk (R-096).
- **End lights** (REIL): 120 flashes a minute, both together, turned out by 15 and up by 10 degrees [inf].
- **Taxiway**: blue lamps where the data say light, blue reflectors along Z east.
- **Beacon**: 24 flashes a minute, white and green, at y 32.0.
- **Lamps on poles** and on buildings: only poles of the data and W2's `lamps`. Street lamps of the town along OpenStreetMap streets, every 45 m [inf], out to 3 km. No pool of light on the ground here: that is the picture round (R-015, R-120). Give it the list `world.lamps`.
- **Seen from far**: lamps are drawn in both depth ranges, so that the field does not go dark beyond 4 km (R-016).
- **Lights of aircraft** (F-096, R-010): `js/env/aircraft_lights.js` after AIM 4-3-24: on or across a runway strobes, landing and taxi light on; an aircraft whose only anti-collision light is white keeps it on while the engine runs. `aircraftLightStates()` gets a new input `onRunway`, tested in Node. Today `js/live/aircraft.js` tells it only "taxi" for a body on a runway, so one word there has to change: request in section 12.

### 6.4 Paint

- One ribbon program with **profiles**: single line, double line, solid with dashes beside, zipper edge, enhanced centre line, each computed across the ribbon. 9.6 km of double lines cost as much as single ones.
- **The least width is a width on the screen**, taken across the projected line, as in the SFO project (commit 0f41439b). Without it all thin lines vanish from a low camera (R-005).
- Lines follow the drawn ground: `ground.drape()`. Height above it 1 to 4 cm everywhere: test.
- New: 32 lead-on and lead-off lines, edge lines, the boundary of the movement area, vehicle roads, helicopter marks, apron lines, the enhanced line on A1 only, compass rose, check point circle, closed marks, run-up bars, yellow disc, the name of the field, 174 tees with their own sizes by ramp. Runway figures 2, 8 and R by the measured points.
- White is worn on the old aprons and fresh on the roads; the tone of each group is set against NAIP 2024 [inf].
- Paint on the ground under the two new hangars is left out (`state_2026`).

### 6.5 Things on the field

Lighted wind cone (top 5.98 m) and four cones of 3 m, the 10.3 m mast in the south with its arms [obs] and a cone after the chart symbol [inf], the segmented circle as flat paint (centre (-26.12, -58.27), radius 15.87 m, 16 blocks, four L marks), the second old circle (reports C and D differ by 2.6 m: measure it again on the laser picture), the weather station on its white cross, the localiser row with its hut, boxes and cabinets of the slope lights, 18 poles.
Low things (signs, lamps, boxes) are frangible and are no solids. Test: none of them stands on pavement that aircraft use, none within 1.5 m of a taxi line's wheel track.

## 7. Airport data (W4)

- **The first-phase data stay as they are**, byte for byte, as `refs/cache/airport/hwd_airport_base.json`. `tools/build_airport.py` still makes them, sections 1 to 8 of `tools/check_airport.py` still check them (the option `--data` exists).
- **`tools/airport/merge_phase4.py`** makes the new `data/hwd_airport.{json,js}` from the base and the measured data: taxi lines (124 on their paint), widths, hold on taxiway F to 10L/28R (F-090), helipads, apron rings cut back to the airside, hangar outlines and kinds from `data/buildings/`, the tower's heights, parking places, hangar doors, hot spots. No clock, no chance: two runs give the same bytes.
- **`check_airport.py`** gets a section 10 for the merged file: every old way and place is accounted for (kept, moved, replaced, gone with its reason); ends of touching lines still meet; no two bodies at capacity touch; no place in a building or solid; every place on pavement; counts 273 aeroplane and 16 helicopter places; no aircraft type, date or identity in a new field.
- **Fields**: a place gets `stand_x, stand_z` (the wing line of the aircraft seen there), `heading`, `heading_src`, `src`, `size`, `replaces`, `anchors`. `parking.js` puts the aircraft on the stand point, not with its wheels on the bar (F-093), and matches against it.
- **Hangar doors** as `hangar_doors[]` (place, side, width, height, hangar id, `src`, `conf`), with a function `ParkingModel.doorNear(x, z)`. They are **not** parking places: an aircraft in front of a door blocks its lane. The engine uses them when it learns to enter hangars (T-041). **[decided]**
- **The taxi graph** is built again from the merged lines with `tools/live/build_taxigraph.py`; `tools/live/test_taxigraph.py` passes.
- Types seen at a place stay in the fields that the page builder cuts out today (`types`, `observed_*`). New fields hold none.

## 8. Ramp life and solid bodies (W4)

**Solids.** `solids: [{ id, kind, ring, h, src }]` come from W2 (tanks, pads with rims, bridges), W3 (poles, masts, huts) and W4 (trucks, fences, stored carts). `site.building(x, z)` is true inside any of them, so the engine keeps clear without knowing them. A solid stands at least 1.5 m outside every open taxi lane's object width, every place at its capacity and every door's opening.

- **Ropes and rings** (F-020): rings at the measured anchors [obs place, inf use]. Ropes only at an aircraft that has stood on a tie-down for a minute: two wings and tail, slack, from the ring to the body, by its dimensions [inf]. They go before it moves. Chocks at the nose or main wheels. No rope on helicopters.
- **Fuel trucks** (F-021): standing on the three fuel places where NAIP shows them in both years [obs place, inf look]. They do not drive **[decided]**: no source records their movements, and an invented one could meet a recorded aircraft.
- **Tug and tow bar** (F-022): when the label says "Being repositioned", a small tug with its bar stands at the nose wheel and moves with the aircraft [inf]. It fades in and out, and stays away where it would touch another body or leave the pavement.
- **Small things**: golf carts, cones, fire extinguishers, ground power units, bins, at hangar doors and ramp edges, few, by a fixed seed [inf], never in a lane or place.
- **Fences and gates**: the five mapped lines with their measured heights [obs], gates where a road crosses. Chain link with the material of W2; it must not shimmer.
- Own shapes only, with the scale checked against an aircraft: a truck 2.5 m wide, a tug 1.2 m, a cart 1.2 m [inf, usual sizes].

## 9. Budgets

**Page.** The whole phase may add 4 MB. Measured or counted for this design:

| What | Now MB | New MB | Basis |
|---|---|---|---|
| Ground photographs | 6.04 | 3.86 | made as a test: 1.13 (0.6 m, q 70) + 1.31 (1.2 m, empty middle, q 75) + 1.42 (8 m, q 75) |
| Detail of the asphalt | 0 | 0.21 | test at 0.4 m, q 50 |
| Heights: field, hills, far hills | 0 | 0.66 | counted for the code of `grid_codec.js`: 0.13 + 0.43 (25 m grid in steps of 0.5 m) + 0.10 (200 m grid in steps of 2 m) |
| Water, pavement | 0.11 | 0.23 | text; the two old asphalt maps go |
| Buildings / town | 0 | 0.15 / 0.60 | limit |
| Signs, lights, marks | 0 | 0.40 | limit |
| Airport data, loaded and offered; graph | 2.4 | 2.9 | limit |
| Ramp data, program text | - | +0.40 | limit |
| **Sum of the change** | | **about +0.9** | **hard limit +4** |

- Against the 0.6 m original the sharper picture reaches about 35 dB at this quality; today's picture, brought up to the same size, 31.6 dB.
- The heights are stored as text: difference to the plane through three neighbours, then a Rice code with a step chosen from three earlier differences, base64. No browser function for unpacking and nothing that looks like an archive.
- **Graphics memory** grows by about 75 MB for pictures and 25 MB for geometry. On a phone the page's cap (Q-013) then takes pixels away sooner. The page test measures it; nobody tunes for it (OD1).

**Triangles and draws**, loaded / in a usual view. Today: 166,000 for the ground, 9,000 for paint and buildings.

| Part | Triangles | Draws in a view |
|---|---|---|
| Field, hills, water | 660,000 / 350,000 | 90 |
| Town with trees | 700,000 / 300,000 | 30 |
| Buildings with tower | 150,000 | 45, and a simple shadow body each |
| Paint | 90,000 | 6 |
| Signs, lamps, field things | 50,000 | 8 |
| Ramp life | 40,000 | 10 |

- Small things cast shadows in the first two shadow maps only (`shadowMaxCascade: 2`), the town none; its shade is in the photograph.
- **Frame time**, on this machine without a graphics chip only a comparison: 20 frames of `dev/world.html`, old and new in turn, three times. Tower, ramps, chase at most 1.35 times the old time, overview and final at most 1.6 times. The laptop test is the owner's.
- **Start**: at most 1.2 s more until the first picture. Hills (about 1.5 s of work here), town and trees are made after it in slices of 8 ms.
- **A frame's program work**: all modules together under 1 ms with 60 aircraft.

## 10. What the About sheet says

`js/world/about_airport.js` collects the `ABOUT` lists; `js/live/about.js` shows them as one section "The airport", each line with its `inf` mark. The old sentences on building heights, edge lights and missing signs go. The text, in short lines:

| Measured or read | Worked out or assumed (inf) |
|---|---|
| Ground heights, roofs, tower, signs' places, slope lights, half of the runway lights: public laser survey of the USGS, flown in August 2019 | What was built later: two hangars from satellite pictures, the fire station from shadows |
| Lines and marks on the ground: laser survey and NAIP photographs of 2016 to 2024 | Words on the signs follow the FAA's rules; signs whose words are not known are blank |
| Door sides of most hangars: roof marks, tracks, photographs, the city's own papers | Door sides of three hangars, which doors stand open, wall colours of rows A to E |
| Hills and Bay: USGS and NOAA | Height of the tide, colour of the far hills, walls of the houses in town |
| Tie-downs and places: painted marks and six pictures | Ropes, chocks, tugs, trucks, carts, cones; which lamps are lit how bright |

New credits: USGS 3DEP, NOAA, U.S. Census, "Contains modified Copernicus Sentinel data 2024 to 2026", USDA NAIP 2016 to 2024, and the source of the town (ODbL). FAA documents with their numbers.

## 11. Tests and pictures

**Tests**, each without a browser, exit code 1 on a fault, under a minute:

| File | Checks |
|---|---|
| `tools/world/test_ground.mjs` (W1) | codec both ways; ten FAA points within 0.08 m; ground asked = ground drawn within 2 mm at 100,000 points; no step at the edges of the window; runway slope change under 0.4 % in 20 m; pavement as in 4.2; hills: three known heights within 5 m of the USGS grid; water lies above the ground under it and below the shore |
| `tools/buildings/test_buildings.mjs` (W2) | closed bodies; every height within 0.1 m of the data; every door on a wall of its building, inside its width and below its eaves; no two buildings and no door leaf inside another one; no building on pavement in use; every town house from a source; sizes |
| `tools/signs/test_signs.mjs` (W3) | counts as in the data; each sign faces its reader; words fit the panel; no sign or lamp on used pavement; colours of the edge lights from both ends; VASI and PAPI seen from below, on and above the path; switching for eight cases (day, dusk, night, fog, tower closed ...); paint 1 to 4 cm above the ground; every aircraft light rule |
| `tools/ramp/test_ramp.mjs` (W4) | solids clear of lanes, places and doors; ropes end on ring and body for every type of the library and for stand-ins; the tug stays on pavement; nothing invented without `inf` |

Then for everybody: `python3 -I -B tools/check_airport.py`, `node tools/models/test_models.mjs` (W2, W3: shaders), `jobs/tap.mjs` on both devices (W1, for `app.js` and `controls.js`), the harness windows of 4.4, and `glslangValidator` on every changed shader where it is installed.

**Pictures**: `jobs/airport.mjs` (from the real app with recorded traffic) shoots the same cameras for everybody, 1600 x 900 while working, 2560 x 1440 at the end, without the clock and the panels:

overview; tower; Green Ramp; West Hangars; 28L final from 2 km; chase of a landing; north-east ramp; south ramp; eye height (1.7 m) between two hangar rows; eye height at the hold line of A and E with its signs; low over the 28L end (the bank, the lead-on lines); hills from the overview turned east; Bay from 300 m; fuel station. Light: noon, sun 6 degrees high, dusk, night with the tower open, night with the tower closed, a grey day with wind.

- "Before" once (W1), "after" by every builder: his own places in all lights, the others in noon and night. **Look at every one at full size.** Next to it NAIP or the photographs of report B.
- 60 frames of a slow camera at three places of your part: nothing flickers, crawls, pops or switches all at once.
- Pictures stay in `out/`. A picture for `docs/` is chosen by the fixer and follows the clock rule of `CLAUDE.md`.

## 12. Order, and requests to others

1. W1: skeleton, "before" pictures. W2, W3, W4: data scripts from the facts.
2. W1: `site` with ground and pavement behind the switch, harness; then `ready/ground`, `ready/pavement`. W2: outlines and heights first, `ready/buildings` (W4 needs them). W4: merge, graph, check, `ready/airport_data`.
3. All: their modules. W1 hills, photograph, asphalt, water. W2 rows, tower, FBO buildings, then the others, the town last. W3 paint, signs, lights, then the things on the field. W4 stand points, solids, ropes, tug, trucks, fences.
4. W4: the switch. Harness on the common state.
5. All: look, repair, tests, report. Then the two reviews and the fixer, as planned.

**Requests that the main session makes or passes on:**

| To | What |
|---|---|
| `js/live/aircraft.js` | (1) `aircraftLightStates({ ..., onRunway: !!site.runwayAt(D.x, D.z) })`: without it F-096 stays open. (2) Bodies on the ground take `pitch`, `roll`, `dy` from `site.tilt`. The aprons slope by 1.2 % in the middle and 3.1 % at the steepest twentieth; a body that stays level then has a wheel 1 to 5 cm in the air or in the ground. Needed before the picture round |
| `tools/page/build_page.mjs` | pack every picture named in `js/world/tex/pictures.json` (W1 writes it) instead of the two it finds by name today; without this change the page has no ground photograph; offer `data/buildings/town.js` and the merged data under the ODbL; drop the two old asphalt maps |
| traffic engine | (1) before the switch: a landing roll that dips and gains a little speed must stay "Landing roll" (`_ldV + 1.0`, and the rule "accelerating with the nose up"; 4.3). (2) Later: hangar entry through `ParkingModel.doorNear` (T-041); the workaround for narrow hangar lanes can go (F-049); after the switch the figures of round 9 are measured again |
| `CLAUDE.md`, `docs/phase2_world.md` | ground, tower eye, 17 rows, edge lines, data folders: after the switch |

**Only the owner can decide or bring:**

- Photographs from the ground: words of the signs, the six information boards, walls of rows A to E, doors of EX1 and EX2.
- A call to the airport office: tie-down numbers, which pads the remark on transient helicopters means, the yellow disc on Z, whether taxiways A1 and Z were rebuilt.
- Whether company names may stand on buildings. Working default: no.
- The test on his laptop after this phase.

## 13. Every F item

"Done" always means: confirmed by a review, not by the builder. Items that were done or left out before keep their state unless the table says otherwise.

| Item | Builder | How it closes |
|---|---|---|
| F-001 hills | W1 | terrain to 40 km |
| F-002 Bay | W1 | water surface |
| F-003 phase 4 | main session | when all rows of this table are closed |
| F-004, F-059 hangar doors and their sides | W2 | doors on both sides of 17 rows; private hangars after report B; three sides `inf` |
| F-005 taxiway signs | W3 | 94 guidance and exit signs at measured places, words by rule |
| F-006 painted hold signs | W3 | four with words, one red field |
| F-007, F-030 soft ground | W1 | 0.6 m picture, laser detail |
| F-008, F-024, F-060 to F-063 places | W4 | 289 places, 44 of the 48 aircraft with a place, 87 of 99 with a direction; ten stay small, with reasons |
| F-009 company names | W4 | checked in the city's directory; data only |
| F-010 fuel island | W2 (trucks W4) | found at (-67, -544) |
| F-011, F-012, F-039, F-051 heights, outlines, kinds, roofs | W2 | laser |
| F-013 distance signs | W3 | ten, places measured, figures by rule |
| F-014 REIL | W3 | four units |
| F-015 taxiway lights | W3 | 157, of them 104 seen |
| F-016, F-017 threshold, end, edge lights | W3 | 130 lights, colours by direction |
| F-018, F-031, F-091 slope lights | W3 | rule of FAA Order 6850.2C |
| F-019 lead lines | W3 | 32 |
| F-020 ropes and rings | W4 | section 8 |
| F-021 fuel trucks | W4 | standing; driving ones left out with the reason in section 8 |
| F-022 tugs, carts | W4 | section 8 |
| F-023, F-072 ground heights, datum | W1 | laser, checked at ten FAA points |
| F-025, F-037, F-038, F-047, F-094 pavement | W1 | one measured surface; the nine bad gap polygons go with it |
| F-026 number of tie-downs and hangars | W4 | 116 and 206 read at the city; 174 painted tees in all ramps |
| F-027, F-052 tower | W2 | laser |
| F-028 FBO buildings | W2 | |
| F-029 photographs | W2 | eleven listed with author and licence; the ones not seen stay named |
| F-032, F-064, F-065 places at hangars | W4 | 232 doors as data; wrong rule places go; nose out |
| F-033, F-034, F-067, F-068 taxi lines, widths | W4 | 124 of 143 on their paint |
| F-035 layout plan | W4 | read: no newer plan than 2015; the two new hangars are built |
| F-036 brightness | W1 | measured again |
| F-040 fire station | W2 | |
| F-041 beacon | W3 (drum W2) | place and rate |
| F-042, F-056 wind cones | W3 | sizes of AC 150/5345-27F, measured heights |
| F-043, F-053 segmented circle | W3 | flat paint, four L marks, second circle |
| F-044 boundary lines | W3 | twelve |
| F-045 helicopter circle and arcs | W3 | |
| F-046 apron lines | W3 | |
| F-048 object on the grass | W1, W3 | it is the weather station: built, not painted out |
| F-049 lanes | W4 | lanes are wide enough, lines moved; request to the engine |
| F-050 terminal | W2 | |
| F-054 runway figures | W3 | measured points |
| F-055 enhanced centre line | W3 | on A1 only |
| F-057 light switching | W3 | controller |
| F-058 approaches | W3 | read: two, both to 28L; the note in `state.js` is corrected |
| F-066 apron with car lots | W4 (surface W1) | cut back |
| F-069 Green Ramp | W4 | it is the transient ramp |
| F-070 hot spots, names, terminal | W4 | set on measured marks; stay `inf` where the chart is the only source |
| F-071 helicopter pads | W4 | pads measured; what the remark means stays `inf`: airport office |
| F-073 edge lines | W3 | they exist; the wrong sentence goes |
| F-074 old Guard ramp | W1 | drawn as closed, not for wheels |
| F-075 to F-077, F-081 | - | stay left out, same reasons. W1 confirms F-075 on the measured surface |
| F-078 width of centre lines | W3 | the laser shows lines of about 0.15 m: can become done |
| F-079 14 tie-downs without a mark | W3, W4 | the laser shows all 14 marks: painted, becomes done |
| F-080 made-up water | W1 | lies under the new water surface, becomes done |
| F-082 to F-087 | - | done before. F-082 and F-085 are replaced by the measured surface |
| F-088 town | W2 (street lamps W3) | section 5.5 |
| F-089 new and gone hangars | W2 (places W4) | |
| F-090 hold on F | W4 | |
| F-092 row of box units | W2, W4 | 17 rows |
| F-093 stand point behind the tee | W4 | |
| F-095 vehicle roads and other marks | W3 | |
| F-096 lights on and across a runway | W3 | with R-010 |

R items that close on the way: R-005, R-010, R-016, R-096 (W3), R-007 (W1), R-059 for our buildings (W2), R-097 without pools of light (W3). All other R items wait for the picture round (R-098).
