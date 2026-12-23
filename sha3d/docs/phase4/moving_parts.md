# Moving parts of the aircraft (Phase 4, package RIG)

Fans and wheels turn, flaps, spoilers, ailerons, elevators and rudder move, the main-gear trucks hang and settle, tyres smoke at touchdown. Everything is a
pure function of the simulated time and of the simulator's own record of the movement: the same instant always gives the same picture, in any order of
instants (film, replay, two separate runs). Everything here is **inferred** (`inf`) unless a source is named.

![Fans, wheels, flaps, touchdown, retraction, as the app draws them](moving_parts.jpg)

| File | What |
|---|---|
| `js/aircraft/rig.js` | the parts of each model, how far they have moved, fan speed, wheel angle (no WebGL; runs in node) |
| `js/shaders/aircraft_real.js` | `ACR_VS` moves the parts of the airframe |
| `js/live/models.js`, `aircraft.js`, `traffic.js` | find the parts when a model is loaded; state for every frame; the record of the movement handed over (`ac.motion`) |
| `js/aircraft/detail_rotor.js` | the program `rotor` as it is used now (taken over from `aircraft_real.js`, with tyres that flatten, the hub of the 777's main wheels, worn tread) |
| `js/aircraft/fan_ge90.js` | the fan of the GE90-115B: table of blade sections, meshes, shell, table for the shader. Pure, metres of the real engine, made to be shared (its header says how) |
| `js/aircraft/fan_ge90_glsl.js` | how it looks: one GLSL chunk with named inputs |
| `js/aircraft/detail_fan.js` | the two of them in this app: program `fan`, the place in the model, the lip that fits |
| `js/aircraft/detail_77w.js` | **close-up detail of the 777-300ER**, joined to the model when it is loaded; its parts in `detail_{engine,wing,gear,small,mats,kit}.js` |
| `js/live/touchdown_fx.js`, `js/shaders/sprites.js` | registers `rotor`; tyre smoke |
| `tools/aircraft/test_rig.mjs` | tests in node (parts, tears, wheels on the ground, smoothness over a recorded day) |
| `tools/aircraft/check_glsl.mjs` | compiles the shaders without a browser (needs `glslangValidator`) |
| `tools/aircraft/{sfom,pose,raster}.mjs` | read a model, put it into a state, draw it, all in node |

## What moves on which model

| Model | Fans | Wheels, legs | Flaps, spoilers, rudders |
|---|---|---|---|
| `b77w` (777-300ER) | yes | 14 wheels, trucks, oleos, nose-wheel steering | inboard flap in two segments, flaperon, outboard flap, aileron, 2 + 5 spoiler panels per side, elevators, rudder |
| `b772` | yes | as above | no: its flaps are welded to the wing piece |
| `b738` | yes (the model has a flat picture of a fan) | 6 wheels, oleos | flaps, slats, spoilers, fairings: `wings.md` |
| `a319`, `a320`, `a321`, `a333`, `a359` | yes | no (their gear is ours, drawn with the wheels in one piece) | flaps, slats, spoilers, fairings: `wings.md` |
| `b788` | no | no | flaps, flaperon, slats, spoilers, fairings: `wings.md` |
| others | no | no | no |

Near the camera the 777-300ER also moves its slats, flap support fairings, folding braces and nose-gear doors ("Detail" below). Not done: thrust reversers (idle reverse assumed). Spoiler panels
of the 777 models used to float 0.18 m above the wing, because the fit lifts everything in the undercarriage zone; they lie on it now.

Parts move only while 1.5 m are at least 1.5 pixels long on the screen (`RIG.partPx`), wheels and fans are drawn anew only while a main wheel is larger than 7 pixels
(`RIG.rotorPx`): one more draw call per near aircraft, none for the others. Below that the aircraft is drawn as before.

## How turning things are drawn

A camera with the shutter open for a while sees a wheel averaged over the angle it turns meanwhile. So the round surfaces stand still, and their pattern is averaged:

- **exposure** = `RIG.shutter` (1/48 s of film) x simulated seconds per film second (`RIG.rate`; `null`: the speed of the simulation clock). In slow motion at a quarter
  of the speed, `rate = 0.25`, the wheels blur a quarter as much.
- **Wheels and spinner:** bolts, vent holes, slip mark, lettering and the white spiral are marks with known edges, so their average over the angle has a closed form
  (`marks()` in the shader): from a sharp mark at rest to a ring at speed, exactly.
- **Fan blades:** single blades while they turn less than a tenth of their spacing during the exposure. Faster, the shell their leading edges describe is drawn instead, with a
  small picture of one blade spacing seen from the front (`fanMap`: direction of the surface, depth, bare metal). Whole spacings give the mean of that picture, the rest 14 samples.
- Motion vectors (`uPrevModel`) know only the motion of the aircraft, so the film's motion blur does not smear a turning wheel a second time.

## Detail

The imported 777-300ER is made for a view from 100 m. Closer (from 5.5 pixels per metre on, `DETAIL.px`) it shows a second set of triangles: `buildDetail` replaces the parts below by small
meshes made in code when the model is loaded, `join` puts them into the same mesh, with the same materials and the same number of draws. Every draw has two ranges, far and near, that
share what has not changed: 24,000 triangles far away, 165,000 near. Only on the high and ultra tiers (`DETAIL.minBudget`); on other tiers its code is not even loaded. Building takes 0.4 to 1 s once.

| Part | What is made | Basis |
|---|---|---|
| Engine | the fan ("The fan" below), both cowls and the lip of satin metal with 96 sides, fan duct with depth and guide vanes, core cowl with hatches, titanium nozzle, plug with its vent, pylon with heat shield, strake | size and place: "The engine of the 777" below; the back measured on photographs from the side and from behind, inf |
| Flaps | double-slotted inboard flap (main and aft element, brackets across the slot), flaperon, single-slotted outboard flap, aileron: rounded noses, thickness, hollow behind the main element | layout and landing angles NASA CR-4746 s.2.1.7; edges from the model; sections inf |
| Slats, wing root | one inboard, six outboard per side: shell with a hollow back, ribs, tracks; the leading edge from the body to the first slat; all with a round nose drawn through the corners of the model's outline (`edgeOf`) | number: actuator counts in the maker's data sheet (Moog, 777: 4 inboard and 24 outboard per aircraft, two per slat); angles and travel inf |
| Fairings | three per side, a fixed front and a tail that goes down with the flap | places from photographs, inf |
| Spoilers | seven panels per side with stiffeners and jack, a dark bay under them | panels of the model; the inboard one is two |
| Main gear | stepped cylinder, chromed piston, truck beam, axles, brakes with pistons and rods, torque links, truck actuator, two folding braces, hoses in bows, pipes, door with ribs; bay with frames and pipes; belly doors with a plain inner sheet, primer along the ends and two stays | joints, axles and pivots of the model; shapes from photographs, inf; the inner side of the belly doors after a photograph of a 777-200 on jacks |
| Nose gear | leg with steering cylinders, valve box, torque links, fork with four lamps, tow fitting; bay; four doors, cut out of the skin: the front pair opens only while the gear moves | as above; the size of the opening inf |
| Small things | aerials and drain masts, red beacons, landing lamps in the wing root, lenses at the wing tips, static dischargers 0.2 m long, outlet of the auxiliary power unit; a round leading edge of the fin with the small fillet at its foot, 1 m long and 0.4 m high (`finNose`; "The tail of the 777" below) | places read off a photograph from the side, to about 0.3 m; sizes inf |
| Round outlines | the body in four times as many triangles that follow the normals (Phong tessellation) | |

Taken away near the camera: the little fences on the wing tips of the model (the type has none), half-metre dischargers, a ladder on the main leg.

- **Tyres** are pressed flat by up to 42 mm (`GEAR.flat`, inf) where they stand on the ground, and bulge beside it: `load`, `noseLoad` of the state (0 in the air, grows after the touchdown, goes
  in the take-off roll). The axle sinks by the same amount.
- **Gear up** nothing disappears any more near the camera: legs and wheels lie in their bays, doors and the panel on the leg close them.
- The hub of a main wheel has 20 long slots, that of a nose wheel is a plain dish, the spinner has a short thick comma: after photographs.
- References: 15 photographs, page addresses in `refs/cache/film_refs/parts/index.json` (not in the repository); two of them show the airline's own aircraft on final approach to Hongqiao
  (Wikimedia Commons, page ids 193049365 and 193049366, CC BY 4.0). Only looked at and measured.

Cost: the touchdown close-up at 1920 x 1080 with 4 sub-frames took 18.0 s of processor time per frame with the detail and 16.8 s without (software driver, 2026-12-22). In the app on the high
tier the difference was smaller than the scatter of the measurement. 143,000 triangles and 244,000 vertices more, 17 MB of graphics memory for the one model; 36 KB of code (compressed),
loaded only where it is used.

Look at it without a browser: `detailed()` in `tools/aircraft/pose.mjs` gives the joined mesh in any state, `shot()` in `raster.mjs` draws it with smooth normals and simple light.

## The fan

Close to the 777-300ER (same condition as the detail above; high and ultra tiers, film) the fan is drawn by a program of its own, `fan`. Its blades are not triangles: the shell their leading edges describe is drawn, and the
shader follows each line of sight through the turning blades with a small table of their form (`fanForm()`). Along the ray it keeps the angle `a(t)` = (ray - blade) / spacing. A fan at rest shows the point where `a` passes a
whole number; a fan that turns while the shutter is open shows every point for the share of the time in which that happens, which is the difference of two values of one function (`fgSeen`). So the sharp blade, the smeared one
and the disc at take-off thrust are one formula, exact for any speed, with edges as wide as a pixel. There is no moment at which one picture is exchanged for another.
Checked with the shader compiled for the processor: a fan smeared over 0.3, 1 and 2.4 spacings against the average of 32 sharp ones differs by 0.0011 of a mean of 0.0127, and from standstill to
3 spacings it gets 8 % darker (a ninth of a stop), evenly.

- **Light** comes in through the inlet only: five looks forward (sky and ground as the renderer has them) past throat and lip, less what the neighbours and the hub hide (rays from 576 points of a blade, traced once when the model
  is loaded: `occlusion()`). The sun reaches a point if its ray passes lip, spinner and the next blade. The gloss of blade, strip, spinner and lining looks along the mirrored ray: sky, lining, casing or the neighbour.
- **The metal strip** is measured against three photographs of engines on aircraft (light round the ring at 0.45 to 0.95 of the radius, 0.65 = 1): there it stays level or gets lighter towards the tip (1.17 to 1.40 at 0.85), here it
  goes from 0.9 at 0.55 over 1.0 to 1.1. Its gloss is wide, so it sees the dark ring of the casing only as a pale band. It is lightest on its nose, which dust keeps polished, and a third darker at its rear edge; stains on every blade, a scratch on every third.
  The gaps between the blades have 3 to 5 % of the light of the strips in the finished film picture (photographs: 9 to 40 %, one in black and white below 1 %).
- **The lip** belongs to the same program (`fgLip`), laid 2 mm over the one of `detail_engine.js`: its inner side mirrors the sky as far as the gloss still leaves the inlet, else the opposite wall. The metal is satin
  (roughness 0.34), so the change is no line: `fgTurn` gives the share of the gloss that goes forward, `0.5 - 0.5 x / sqrt(x^2 + w^2)` with `x` the aft part of the mirrored ray and `w = 1.73 roughness^2`. Compared with 40,000 rays
  at each of 18 places round the lip, for the cameras of `b06_engine` and `c03_fan`, it is right to within 0.07 of the sky's light. A low sun behind the aircraft lights the front edge and the outside, not the inside.
  On either side a seam with two rows of rivets along each edge runs across it, 12 and 2 deg above the axis (`fgSeams`, places from Commons 57762173, rivets from 57760521).
- **The wall**: the ring with the screws has a quarter of the matt colour of the lining, the strip beside the tips a half (photographs of airliners: ring to lining 0.24 to 0.5 in light, strip to ring 0.8 to 1.3 and more on a clean
  engine). The bottom of the wall is lit by the sky, its top by the ground, and spinner and blades mirror that. Rivets and seams fade with the size of a pixel along the wall, which is seen at a flat angle.
- **The spinner** has three bolts between every two blades, 4.2 deg apart, the middle one a longer stud, and a white comma that was unrolled from four photographs (one of them a 777-300ER): its middle line stays at 0.41 to 0.35 of the
  radius from 60 to 170 deg behind its outer end and then curls in; its round inner end holds the tip. `commaTable()` turns it into two angles for each radius, two rows of the shader's table, so its smear is exact as well.
- **Behind the blades** the same ray goes on: platforms, the inlet of the core with its vanes, the guide vanes in the bypass duct, and now and then the light at its end, as on photographs.
- Two photographs with known circles (spinner's edge, tips, roots) gave their cameras; the leading edges of 18 and 12 blades, picked by eye, then fit one blade with a middle error of 1.4 pixels of 1280, about 4 mm.

| | Value | Basis |
|---|---|---|
| Blades, diameter | 22; 128 in | the maker; counted on five photographs |
| Hub to tip at the leading edge | 0.31; edge of the spinner 0.29 | photographs, inf |
| Leading edge from the front | leads by 4.8 deg at 0.57 of the radius, falls back to 2.2 deg at 0.86, runs forward to 3.6 deg at the tip | photographs, inf |
| Leading edge from the side | 0.16 m farther forward at the root than at the tip | photographs, inf |
| Stagger, camber (hub, middle, tip) | 8, 38, 61.5 deg; 56, 23, 5 deg | first the sister project's; changed to what can be seen between the blades, inf |
| Chord | 0.41 m at the hub, 0.545 m, 0.53 m at the tip | sister project, tip and middle 5 to 10 % less, inf |
| Metal strip | 36 mm wide at the hub, 110 mm at the tip | photographs, inf |
| Tip gap | 6 mm | inf |
| Direction | the bright edges lead: counter-clockwise from the front, clockwise from behind | photographs |
| Behind | 94 vanes in the core's inlet, 58 guide vanes | counted roughly on one photograph each, inf |

The fan has its true size (3.25 m; it used to be 2.82 m), because the nacelle has ("The engine of the 777"). Far away and on the other models `rig.js` draws the same blade with few triangles.
Photographs (looked at and measured, never copied): Wikimedia Commons page ids 192342, 228608, 936292, 3263172 (the engine on show), 44652869, 56824931, 57760521, 57760683, 57761702, 57762173, 57762195, 57762225 (airliners); two pictures on the maker's news pages; two of airliners on Flickr.

**In the film** the clock runs up to ten times as fast as life, and at 24 pictures a second a fan whose blades move on by more than half a spacing from picture to picture seems to turn backwards. `fanShutter()` in `rig.js`
therefore lets the smear grow from what the open shutter gives to one whole spacing while that step goes from 0.30 to 0.62 of a spacing: the blades melt into the disc before their pattern can turn back (contrast 0.54 at a
step of 0.45, 0.28 at 0.50, 0.01 at 0.60). It reads `window.SHA_FILM`, so the app itself is not changed.
Seen on pictures 24 to 42 of `b06_engine`, one after the other: the pattern of the blades moves forwards up to picture 32, a trace of it is left in 33, none from 34 on; the comma goes on turning, a little farther and more smeared in every picture.
The shot itself starts its clock 1.3 s earlier and slowly: the blade tips are smeared by less than 10 mm (6 pixels of 1920) for 0.3 s of film and by less than 20 mm for 0.7 s (the metal strip is 110 mm wide there), and blades are
seen for 1.4 s. From 1.25 s on it runs faster: the blades melt within 0.18 s, and the comma turns 13 deg from picture to picture at 1.45 s and 34 at 1.7 s, so it smears soon after them.

Cost: 50,688 triangles for both engines, 1 draw call more per pass. In the film (1920x1080, 4 pictures per frame, processor only) a frame of `c03_fan` takes 28 s of
processor time instead of 17, one of `b06_engine` 32 instead of 20 to 24; the shot list asks for 8 pictures per frame in these two (fewer stairs on the bright edges), about twice that. `b06_engine` also has its own options for the last stage, 19 samples of motion and less
sharpening (`"render": {"n": 8, "post": {"taps": 19, "sharp": 0.2}}`, read by `enter()` in `js/film/film.js`): with 9 the blurred rivets of the inlet were a comb. On the low tier the program, its shader and its meshes are not loaded: the same 138 draw calls and 890,382 triangles with the aircraft at stand 233 in view, before and after.

Look at it without a browser: the chunk is plain enough to be compiled as C++ with a page of vector types, which is how it was worked out.

## Numbers

| | Value | Basis |
|---|---|---|
| 100 % N1, GE90-115B | 2355.0 rpm (limit 2602 rpm = 110.5 %) | EASA type-certificate data sheet IM.E.002, issue 5, March 2023 |
| 100 % N1, GEnx-1B | 2560 rpm | EASA IM.E.102 |
| 100 % N1, other engines | 400 m/s at the blade tips | inf (the GE90's is 401 m/s) |
| N1: ground idle, approach, flare, take-off, climb | 22.5, 52, 30, 100, 92 % | inf |
| Engine start | starboard first; the starters engage 25 s and 52 s after the push begins; each fan creeps after 8 s, is a blur after 25 s and idles after 63 s | inf |
| Shut-down | 5 and 9 s after on-block, the fan stands after 105 s | inf |
| Landing flaps, 777 | inboard main 43 deg, aft 67 deg, outboard 38 deg; flaperon drooped | NASA CR-4746 (Rudolph 1996) s.2.1.7; flaperon 28 deg inf |
| Take-off flaps | main 15 deg, aft 21.5, outboard 15, flaperon 11; 0.3 of the way aft (aft flap 0.7) | little travel at 5 to 15 deg: NASA CR-4746 p. 59 ("very little Fowler motion at typical takeoff flap angles"; "some" of the aft flap); the shares, 21.5 and 11 deg inf |
| Spoilers on the ground | 58 deg | inf |
| Truck in the air | 13 deg, rear wheels low; flat 0.55 s after the touchdown | a forum post quoting the manual, not verified; inf |
| Slats at take-off / landing | 17 / 31.6 deg nose down, inboard 35 for landing, 0.27 / 0.40 m forward, 0.10 / 0.19 m down | landing angles NASA CR-4746 p. 59; the rest inf (the report: sealed at take-off, slotted for landing) |
| Fairings behind the flaps | 9 - 10 / 21 - 25 deg | inf, after photographs |
| Oleos in the air | 0.42 m (nose 0.28 m) longer; the body sinks at 1 m/s from the touchdown and is slowed down evenly | inf |
| Spin-up at the touchdown | 0.22 s | inf |
| After lift-off | the wheels run down with a time constant of 28 s and are braked in 0.8 s when the gear starts to move | inf |
| Gear cycle, 7 s | the doors open in the first fifth, the legs travel from 12 to 88 %, the doors close in the last fifth (`gearCycle` in `rig.js`) | order: photographs and the source of the model, below; the shares and the 7 s inf |
| Belly doors of the 777 | hinged beside the keel (0.30 m from the centreline), open 70 deg | the source of the model; 65 deg +- 5 measured on a photograph of a 777-300ER by laying the model over it |
| Direction of the fan | clockwise seen from behind | photographs of the GE90 (the data sheet does not say); other engines inf |

Wheel angle = distance rolled / radius, with the distance from the simulator's trajectory (`rolled()`), 0 at the stand. The rear wheels touch first: the pose's height is the height of
the lowest main wheel, so the body stands up to 1 m higher in the air than on compressed legs (`rigState.lift`, added in `matrix()`).
It keeps that height while the gear goes up (0.96 m on the hero's take-off, constant to the millimetre from 1.5 s after lift-off on; San Francisco's sank by 0.62 m there), so no camera that follows the track sees it sink. At the rotation the trucks tilt about their rear axle.

## The engine of the 777

The nacelle of the imported model is 7 % too thin, 10 % too long and sits 0.6 m too far aft. `nacelle77w` in `js/aircraft/stretch.js` moves its vertices to the true outline when the model is loaded, at every distance and on
every tier (777-300ER, -200LR and F; the 777-9 uses the same model and gets the same engine). The file of the model, its textures and the liveries stay as they are. All numbers are in one place, `ENG_77W`, `cowlR`, `leanAt` and
`PYLON`, in metres of the real engine: s aft of the inlet plane, r from the axis; model units = metres x 1.00689.

| | Value | Basis |
|---|---|---|
| Inlet plane on the axis | 25.76 m behind the nose, axis 9.61 m from the centre line and 2.79 m below the middle of the body | San Francisco's `hero_777.py`: the maker's airport-planning drawing |
| Cowl | 5.15 m from the inlet to the nozzle, 3.96 m thick at 1.9 m, 3.28 m at the nozzle, inlet 3.47 m at its foremost ring | the same; length to height 1.30, on two photographs square from the side 1.29 and 1.34 |
| Inlet | throat 3.10 m wide at 0.42 m, fan case 3.263 m wide, blade tips 3.251 m, 1.24 m behind the inlet plane | the same; the fan: 128 in, the maker |
| Lean of the inlet | its top is 0.21 m ahead of its bottom | two photographs, 0.17 to 0.25 m, inf |
| Lip, joints | lip ends at 0.40 m, joints at 1.30 and 3.23 m | the same two photographs, within 0.07 m, inf |
| Back | core cowl to 6.21 m, nozzle to 6.56 m, plug to 7.81 m | the same, inf |
| Pylon | 0.77 m wide, from 2.2 to 11.3 m; its lower edge 0.4 m above the axis behind the nozzle | width from a photograph from above, inf |
| Where the pylon meets the wing | a smooth line, `UNDER` in `detail_engine.js`: a strip 10 cm high on each side of the pylon, painted and lit like the lower side of the wing | the wing of the model, its bends of 2 to 4 cm taken out: from ahead they made that line look torn |

**The inboard slat.** The files of the 777-300ER and the 777-200 count it as gear, so `gearUp` had lifted it with the oleos: a ledge 0.18 m high on the wing between body and engine, at every distance, and the close-up
slat was drawn after that shape. `onWing777` in `js/aircraft/stretch.js` leaves it where it belongs, and the spoiler panels of the 777-200 with it.

The two cowls meet without a gap and share the points of the joint; the dark line there comes from the close-range skin, so a 777 without such a skin has none. (A gap of 12 mm was less than a pixel wide in most shots and broke up into dots.)

The close-range skin was drawn for the longer nacelle; `skCowl` in `js/shaders/aircraft_real.js` maps its lip, joints and nozzle on those of the cowl. Whoever puts another fan into the intake: origin (x, y, z) =
(-25.9375, -2.8092, +-9.6762) in model units, scale 1.00689, lean 0.06 x `1 - smoothstep(0.10, 0.88, s)`, and `inlet(K, { wall: false })` leaves out our own wall behind the throat.

## The tail of the 777

Fin, rudder and tailplane of the imported model stand 0.4 to 1.1 m too far forward. `tail77w` in `js/aircraft/stretch.js` moves their corners to the true outline when the model is loaded, at every distance and on every tier, as
`nacelle77w` does for the engine; for both files (`b77w`: 777-300ER, -200LR, F, -9; `b772`: 777-200, -300), whose tails are the same mesh. Texture coordinates stay with the corners, so every livery goes along. All numbers are in
`TAIL_77W`, in metres of the 777-300ER: s aft of the nose, Y above the middle of the body, Z from the plane of symmetry.

| | Before (4 / 8 / 12 m up) | True, and now | Basis |
|---|---|---|---|
| Fin, leading edge | 61.71 / 65.33 / 68.96 | 62.30 + 0.975 (Y - 4): 62.30 / 66.20 / 70.10 | San Francisco's `hero_777.py`: Boeing D6-58329-2 Rev G section 2.2.2 (read again here: 62.13 / 66.06 / 69.99) and fitted photographs. Three photographs of the airline's own aircraft, camera fitted to doors, wheels, nose and tail end: 62.07 / 66.08 / 70.07 |
| Fin, trailing edge | 69.28 / 70.75 / 72.22 | 69.70 + 0.394 (Y - 4): 69.70 / 71.28 / 72.85 | the same; here 69.77 / 71.32 / 72.86 and 69.80 / 71.36 / 72.92 |
| Top of the fin | 12.80 | 12.80 | the same; `js/aircraft/fit.js` still asks for a stretch by 1.057, which is left out (`taller`) |
| Hinge of the rudder | 66.88 / 68.99 / 71.10 | 67.426 + 0.5711 (Y - 4.032): 67.41 / 69.69 / 71.98 | the same; Boeing's drawing 67.36 / 69.67 / 71.97, the photographs 0.1 to 0.2 m farther ahead |
| Fillet | a ramp 2.8 m long, 0.24 m high | 1.0 m long, 0.4 m high (`fillet`) | mean of five photographs, San Francisco |
| Rudder's tab | three bulbs at 3.6 to 5.1 m | up to 5.67 m, hinge at 0.843 of the chord, fairings at 4.25, 4.83, 5.43 m | measured on Commons 83957670 and 193608724 |
| Tailplane, leading edge (4 / 8 / 10 m out) | 65.45 / 68.53 / 70.06 | 62.74 + 0.81 Z: 65.98 / 69.22 / 70.84 | plan view of section 2.2.2, whose tips give the length of the aircraft, 73.86 m; on the three photographs they lie 0, 0.2 and 0.2 m ahead of that, and the old model's another 0.3 to 0.6 m |
| Tailplane, trailing edge | 70.88 / 72.40 / 73.17 | 69.863 + 0.3717 Z: 71.35 / 72.84 / 73.58 | the same |
| Tailplane, half span, height of the tip | 10.63, 2.58 | 10.77, 2.35 | 70 ft 7.5 in; 2.38 by the clearances of section 2.3.2, about 2.2 on the photographs, inf |

- The hinges of rudder and elevators (`HINGES_77W`) come from the same lines, and so do the seams of the close-range skin: axis, edge of the triangles and painted seam lie within a centimetre of each other.
- **Nothing is moved twice.** A corner is moved only from the place it has in the old file, and a fin that is 12.89 units high already is not stretched again. San Francisco's newer file (its own fin) goes through the same code unharmed:
  its fin stays, its tailplane is moved.
- The airline's mark goes along with the corners. Laid over the three photographs it is 0.1 m off (before: 0.6 m) and hardly sheared; the close-range skin draws it at its measured place.
- **The tail cone** stays: its crown lies within 0.05 m of the drawing, its keel is 0.09 to 0.26 m too high, its end 0.26 m too far forward (72.82 instead of 73.08 m).
- The flaps, elevators and rudder of the 777-200LR, F and -9 turned about hinges that had stayed where the 777-300ER has them, and swung up to 3.5 m too far; `plugged77w` moves them with the fuselage plugs.
- `tools/liveries/common.py apply_stretch`, used for painting and previews, knows neither this nor the engine: it works in the frame of the old file, whose texture coordinates are the same.

## The order of the gear

`gearCycle(gear)` in `js/aircraft/rig.js` is the one place that says how far legs and doors are at a position 0 .. 1 of the simulator: the page (`uGearT`, `uGearDoor`), the shadow, the film and the node tools ask it.

- **The belly doors of the 777 hang from the keel.** Until 22 December 2026 ours were hinged at their outboard edge, and the legs passed through them (up to 1,112 triangles). Three photographs, looked at and measured only:
  a 777-200 from behind with both doors open and the legs still down (FlightAware photo 223323-4bf9030b): the doors go first, and their free edge is the outboard one; a 777-300ER with the legs half way and both doors hanging
  between them (1005405-a0065357); a 777-300ER with the legs in and the doors still open (3463183-e69b6c96): the doors go last. The still of a gear swing on jacks (YouTube w4bTPq6qNTs) shows the inner side of a door.
- A forum post quoting the flight crew manual says that the main-gear doors of this type open by themselves one second after lift-off, before the lever is moved. Not read in the manual and not built.
- **Corners of their own** (`ownCorners` in `js/live/models.js`): 63 to 100 triangles per model joined two parts of the gear that move differently, and grew into spikes of up to 37 m on the distant 777s and up to 21 m on the 737s.
- **737 family:** the type has no doors over its main wheels. With the gear up the wheels stay in sight in their wells and the door on the strut lies flat in the wing (`wells`, `legDoor` in `SPECS`); the nose leg vanishes behind its closed skin.

## Smoke

`js/live/touchdown_fx.js` `puffs()`: 12 to 34 puffs per leg by tier, left behind during the first 0.32 s, dragged along a little, rolled outward, drifting with the reported wind, gone after 3 to 5 s. For the three
nearest landings within 2.2 km of the camera. Lit by the scene's sun and sky, and it thins out towards the ground instead of being cut off by it. All inferred.

## Also changed on the aircraft

- The normals of the airframe are taken inside each triangle (`centroid`), and what is seen at a grazing angle mirrors the ground, not the sky, just below the horizon. The row of bright
  dots along the lower edge of the fuselage in the evening is weaker since; a thin line of glints is left at small picture sizes.
- The undersides of the 777's inboard spoiler panels have wing paint; they were black in the model.

## Use

`window.SHA.moving` (= `RIG` in `js/aircraft/rig.js`): `on`, `shutter`, `rate`, `override`, `partPx`, `rotorPx`, `exposure()`.
`override` is an object or a function `(state, aircraft) => object | null` whose values replace those of the state, for tests:
`SHA.moving.override = { n1: [22, 22], flaps: 1 }`.

Every aircraft object has `rigState` (what is drawn now): `n1` [% per engine, port first], `fanA` [rad], `wheelW` [rad/s, negative = forward], `wheelA` [rad], `noseW`, `noseA`, `flaps`,
`spoilers`, `gear` 0 .. 1, `load`, `noseLoad` 0 .. 1 (weight on the tyres), `tilt` [rad], `oleo`, `noseOleo`, `lift` [m], `steer`, `elev`, `rud`, `ail` [rad]. An aircraft without traffic takes `ac.rigIn` (part of such a state).
`engineStart(record, k, n)` gives the instant the starter of engine k engages.

`SHA.moving.detail` (`DETAIL` in `js/aircraft/rig.js`): `on` (before the model is loaded: nothing is built; later: the far version is shown), `px`, `minBudget`. `ac.detailOn` tells whether an aircraft shows it.

`window.SHA.smoke` (`SMOKE`): `on`, `near` 2200 m, `cap` 3 landings, `density`, `lifeS`. `SHA.smokes.push({ L, dt, seed })` places a touchdown by hand.

## Checked, and not checked

- In node: parts found, no vertex in two parts, no part torn, the wing closed behind the lowered flaps, wheels on the ground within 5 mm through eight movements of a recorded day, wheel angle
  and fan speed smooth.
- In the app, by eye: the pictures above, at 1280 x 720.
- The same instant twice in one session gave the same wheels, flaps and smoke; pixels differed only along edges of shadows, whose sun is recomputed every 10 s of simulated time.
- One picture close to the main gear took 3.2 s instead of 2.8 s in software (the turning parts and their shadows).
- The detail in node: every number finite, all moving parts there, braces closed through the whole retraction, legs above the belly when up, flap noses under the edge of the wing.
- The gear in node, for 777-300ER, -200LR, -200 and 737-600 to MAX 9: no triangle of a leg crosses a belly door at 19 positions (the nearest tyre stays 0.47 m away), no edge grows while the gear folds, the wheels of the 737 lie 0.04 to 0.09 m above the belly beside them.
- The tail in node, far away and close by, for all five types: outline within 0.1 m, painted seam and hinge within 3 cm, a second pass changes nothing (`test_rig.mjs`).
- Not checked: the detail on a real graphics chip, frame time on a real phone, and the shares of the flap travel at take-off, the truck angle and the engine settings against a manual.

## A model with other parts

1. `node tools/aircraft/test_rig.mjs` shows how the 777 is done; `sfom.mjs` `pieces()` lists the connected pieces of a model.
2. Add an entry to `SPECS`: wheels are found by their shape (round, as big as a tyre, on the ground), fans too (one round piece, a flat picture, or a ring of equal blades with a spinner); give a box round the fan only where its
   blades are loose triangles, and the surfaces with two points on their hinge.
3. Look at it with `pose.mjs` and `raster.mjs`, then in the app.
