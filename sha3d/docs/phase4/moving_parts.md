# Moving parts of the aircraft (Phase 4, package RIG)

Fans and wheels turn, flaps, spoilers, ailerons, elevators and rudder move, the main-gear trucks hang and settle, tyres smoke at touchdown. Everything is a
pure function of the simulated time and of the simulator's own record of the movement: the same instant always gives the same picture, in any order of
instants (film, replay, two separate runs). Everything here is **inferred** (`inf`) unless a source is named.

![Fans, wheels, flaps, touchdown, retraction, as the app draws them](moving_parts.jpg)

| File | What |
|---|---|
| `js/aircraft/rig.js` | the parts of each model, how far they have moved, fan speed, wheel angle (no WebGL; runs in node) |
| `js/aircraft/ride.js` | what the drawing does with the body the simulator gives it: rotation, push-back ("The body on its legs") |
| `js/aircraft/gear_dirt.js` | grease, dust, wear and labels of the 777's gear, two GLSL chunks ("Dirt on the gear") |
| `js/shaders/aircraft_real.js` | `ACR_VS` moves the parts of the airframe |
| `js/live/models.js`, `aircraft.js`, `traffic.js` | find the parts when a model is loaded; state for every frame; the record of the movement handed over (`ac.motion`) |
| `js/aircraft/detail_rotor.js` | the program `rotor` as it is used now (taken over from `aircraft_real.js`, with tyres that flatten, the hub of the 777's main wheels, worn tread) |
| `js/aircraft/detail_reverser.js` | the open thrust reverser of the 777: sleeve edge, vanes, actuators, doors |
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

Near the camera the 777-300ER also moves its slats, flap support fairings, folding braces, nose-gear doors ("Detail" below) and the sleeves of its thrust reversers ("Thrust reversers" below). Spoiler panels
of the 777 models used to float 0.18 m above the wing, because the fit lifts everything in the undercarriage zone; they lie on it now.

Parts move only while 1.5 m are at least 1.5 pixels long on the screen (`RIG.partPx`), wheels and fans are drawn anew only while a main wheel is larger than 7 pixels
(`RIG.rotorPx`): one more draw call per near aircraft, none for the others. Below that the aircraft is drawn as before.

## How turning things are drawn

A camera with the shutter open for a while sees a wheel averaged over the angle it turns meanwhile. So the round surfaces stand still, and their pattern is averaged:

- **exposure** = `RIG.shutter` (1/48 s of film) x simulated seconds per film second (`RIG.rate`; `null`: the speed of the simulation clock). In slow motion at a quarter
  of the speed, `rate = 0.25`, the wheels blur a quarter as much.
- **Wheels and spinner:** bolts, vent holes, slip mark, lettering and the white spiral are marks with known edges, so their average over the angle has a closed form
  (`marks()` in the shader): from a sharp mark at rest to a ring at speed, exactly.
- **Number of blades and direction:** by the engine of the aircraft, type and airline (`engineOf`, `docs/phase4/neighbours.md`); Rolls-Royce fans and the GEnx turn the other way and are mirrored.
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
| Fairings | three per side, a pointed front under the wing and a longer tail that goes down with the flap, joints | "Wing, belly and tail pieces" below |
| Spoilers | seven panels per side with hinge fittings and jack; under each a bay cut 0.17 m into the wing (inboard 0.08 m) with web, ribs, jack, pipes and wires, no two alike | panels of the model; the inboard one is two; what is in the bays inf |
| Main gear | stepped cylinder, chromed piston, truck beam, axles, brakes with pistons and rods, torque links, truck actuator, two folding braces, hoses in bows, pipes, door with ribs; bay with frames and pipes; belly doors with a plain inner sheet, primer along the ends and two stays | joints, axles and pivots of the model; shapes from photographs, inf; the inner side of the belly doors after a photograph of a 777-200 on jacks |
| Nose gear | leg with steering cylinders, valve box, torque links, fork with four lamps, tow fitting; bay; four doors, cut out of the skin: the front pair opens only while the gear moves | as above; the size of the opening inf |
| Small things | aerials and drain masts, red beacons, landing lamps in the wing root, lenses at the wing tips, static dischargers 0.2 m long, outlet of the auxiliary power unit; a round leading edge of the fin with the small fillet at its foot, 1 m long and 0.4 m high (`finNose`; "The tail of the 777" below) | places read off a photograph from the side, to about 0.3 m; sizes inf |
| Belly fairing | its front as a smooth surface that runs out on the body, two air inlets below the wing root | "Wing, belly and tail pieces" below |
| Round outlines | the body in four times as many triangles that follow the normals (Phong tessellation) | |

The glass of the lamps glows by lamp: the wing's and the two large ones on the nose leg with the landing lights, the two small ones on the nose leg also while taxiing (`uLights` in `aircraft_real.js`).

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
  The gaps between the blades had 3 to 5 % of the light of the strips in the finished film picture; five photographs measured the same way (darkest third against lightest tenth of a ring at 0.45 to 0.85 of the radius) show 15 to 31 %, 9 to 60 %,
  3 to 20 %, two of them (strong contrast, black and white) below 2 %. So the light that wanders between the faces was made four and a half times as strong, most of it near the mouth of the gap: now 7 to 9 % at 0.45 to 0.75 of the radius and 12 % at 0.85 (`b06_engine`, picture 7).
- **The lip** belongs to the same program (`fgLip`), laid 2 mm over the one of `detail_engine.js`: its inner side mirrors the sky as far as the gloss still leaves the inlet, else the opposite wall. The metal is satin
  (roughness 0.34), so the change is no line: `fgTurn` gives the share of the gloss that goes forward, `0.5 - 0.5 x / sqrt(x^2 + w^2)` with `x` the aft part of the mirrored ray and `w = 1.73 roughness^2`. Compared with 40,000 rays
  at each of 18 places round the lip, for the cameras of `b06_engine` and `c03_fan`, it is right to within 0.07 of the sky's light. A low sun behind the aircraft lights the front edge and the outside, not the inside.
  Against the sun (`b07_sunwheels`) the last pixel of the lip was a row of yellow blocks: the sun's gloss now goes out where a pixel reaches round the edge, and a place from which the sun is hidden does not mirror the glare round it either. The same
  rule for nozzle, pylon and belly is `acRim()` in `js/shaders/aircraft_real.js` (high and ultra tiers).
  On either side a seam with two rows of rivets along each edge runs across it, 12 and 2 deg above the axis (`fgSeams`, places from Commons 57762173, rivets from 57760521).
- **The wall**: the ring with the screws has a quarter of the matt colour of the lining, the strip beside the tips a half (photographs of airliners: ring to lining 0.24 to 0.5 in light, strip to ring 0.8 to 1.3 and more on a clean
  engine). The bottom of the wall is lit by the sky, its top by the ground, and spinner and blades mirror that. Rivets and seams fade with the size of a pixel along the wall, which is seen at a flat angle.
- **The spinner** has three bolts between every two blades, 4.2 deg apart, the middle one a longer stud, and a white comma that was unrolled from four photographs (one of them a 777-300ER): its middle line stays at 0.41 to 0.35 of the
  radius from 60 to 170 deg behind its outer end and then curls in; its round inner end holds the tip. `commaTable()` turns it into two angles for each radius, two rows of the shader's table, so its smear is exact as well.
  Its black is satin and has a broad soft sheen: on three photographs it is 1.6 to 2 times as light at 0.6 of its radius as at 0.9, and lighter on the side of the sky. The grey ring behind it no longer has a bright front edge (none of the photographs shows one).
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
therefore lets the smear grow from what the open shutter gives to one whole spacing while that step goes from 0.16 to 0.62 of a spacing: the blades melt into the disc before their pattern can turn back (contrast 0.29 at a
step of 0.45, 0.14 at 0.50, none at 0.60). It reads `window.SHA_FILM`, so the app itself is not changed.
Seen on pictures 24 to 42 of `b06_engine`, one after the other: the pattern of the blades moves forwards up to picture 32, a trace of it is left in 33, none from 34 on; the comma goes on turning, a little farther and more smeared in every picture.
The shot itself starts its clock 1.3 s earlier and slowly: the blade tips are smeared by less than 10 mm (6 pixels of 1920) for 0.3 s of film and by less than 20 mm for 0.7 s (the metal strip is 110 mm wide there), and blades are
seen for 1.4 s. From 1.25 s on it runs faster: the blades melt from picture 26 (smeared over 0.16 of a spacing) over 28 (0.27), 30 (0.50) and 31 (0.72) to 33 (1.0), 0.3 s (0.17 s until 23 December, which looked like a switch), and the comma turns 13 deg from picture to picture at 1.45 s and 34 at 1.7 s, so it smears soon after them.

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
| Truck in the air | 13 deg, rear wheels low; flat 0.55 s after the touchdown | UAE final report AIFN/0008/2016 (a 777-300), p. 20, read by San Francisco: "tilts the truck up 13 degrees in preparation for landing"; on a photograph of a 777-300ER with its last wheels just off the runway the truck stands 20 deg to the horizon and the body 7.2 (Commons 187535327): 13; the 0.55 s inf |
| Truck when it folds | 5 deg, front wheels low, reached before the leg moves | the same page, "down 5 degrees for gear retraction"; that the 777-300ER is the same: inf |
| Slats, inboard | 20 / 35 deg nose down at take-off / landing, 0.18 / 0.26 m forward, 0.31 / 0.50 m down | 35: NASA CR-4746 p. 59; 20: San Francisco's table, inf; travel so that the upper edge lies on the wing at take-off (0.02 to 0.04 m above it; the report: sealed) and leaves a slot of 0.09 to 0.2 m for the landing, inf |
| Slats, outboard | 20 / 31.6 deg, 0.18 / 0.26 m forward, 0.27 / 0.38 m down | 31.6: the same page; the rest as above, slot 0.05 to 0.14 m |
| Fairings behind the flaps | inner 10 / 26 deg, outer two 15.5 / 35 deg | the tail lies 3 to 4 deg flatter than the flap over it; on a photograph of the approach the tips hang 0.3 - 0.6 m behind and 0.7 - 1.0 m below the edge of the flap, here 0.26 - 0.46 and 0.78 - 0.89 |
| Oleos in the air | 0.42 m (nose 0.28 m) longer; the body sinks at 1 m/s from the touchdown and is slowed down evenly | inf |
| Rotation | 2.4 deg/s, eased over 1.4 s; 7.4 deg at the lift-off, 12.3 deg after 2.5 s | rate: 2.5 deg/s is what the maker recommends (test flight, FlightGlobal 2003), 2 to 2.5 in several quotations of the training manual; tail strike at 10 deg with long legs (ANSV final report on a 777-300ER, quoting the same manual); lift-off attitude 7.2 deg on the photograph above |
| Rise on the legs | over 3.0 s before the lift-off | inf |
| Spin-up at the touchdown | 0.22 s | inf |
| After lift-off | the wheels run down with a time constant of 28 s and are braked in 0.8 s when the gear starts to move | inf |
| Gear cycle, 7 s | the doors open in the first fifth, the legs travel from 12 to 88 %, the doors close in the last fifth (`gearCycle` in `rig.js`) | order: photographs and the source of the model, below; the shares and the 7 s inf |
| Belly doors of the 777 | hinged beside the keel (0.30 m from the centreline), open 70 deg | the source of the model; 65 deg +- 5 measured on a photograph of a 777-300ER by laying the model over it |
| Direction of the fan | clockwise seen from behind | photographs of the GE90 (the data sheet does not say); other engines inf |

Wheel angle = distance rolled / radius, with the distance from the simulator's trajectory (`rolled()`), 0 at the stand. The rear wheels touch first: the pose's height is the height of
the lowest main wheel, so the body stands up to 1 m higher in the air than on compressed legs (`rigState.lift`, added in `matrix()`). At the rotation the trucks tilt about their rear axle; how the body rises meanwhile: "The body on its legs". It keeps that height while the gear goes up, so no camera that follows the track sees it sink.

## The body on its legs

The simulator's track is the key of the stored days, so the drawing alone makes a heavy aircraft of it: `ride()` in `js/aircraft/ride.js` changes each state on its way to the picture (page: `sync` in `js/live/traffic.js`; film: `hero.mjs`, `film.js`), `riseOf()`
and `standOn()` in `rig.js` work out the legs. All pure functions of the committed movement and the time.

![Height of the body, its vertical speed and its attitude round the lift-off, before and now](liftoff.png)

- **Lift-off.** The simulator's wheels leave the runway from rest, with 0.24 g at once. Until 23 December 2026 the drawn body first jumped up on its stretching legs (1.1 m/s, half a second before the lift-off), stopped (0.17 m/s) and rose again; the attitude ran at
  3 deg/s, stood still for 0.3 s where the tail would touch, then caught up at 6.5 deg/s. Now the body rises as `x^2.5` over the last 3 s on the runway, on struts that get longer first and a truck that then tips on to its rear wheels, so that the lowest
  wheel stands on the runway within 2 mm all the time. At the lift-off it climbs at 0.67 m/s and goes on with the speed and acceleration it has; the acceleration grows evenly to that of the track within 0.7 s. The 0.1 m won are given back over 5 s.
  The speed of the body never falls and changes by 0.24 m/s in 0.1 s at most, which is the track itself; the last wheels leave 0.04 s from the simulator's lift-off (tested, all departures of the type on the recorded day).
- **Rotation.** One smooth curve for every type: `rotation(p0, pe, s)`, a straight rise averaged over 1.4 s. `p0`, the attitude at the lift-off, is 8 deg or what the rear body allows (A330-300 5.9); the drawn attitude no longer stands still at the tail's limit.
- **Push-back.** The simulator lays the main gear on its track in the last 2.5 wheelbases before the stand and turns the body meanwhile, so the wheels slid sideways: 5.8 m in all at stand 267 (up to 7.2 deg off the way they point), 10.8 m at 313, 20 deg for an
  A321 at 235. Drawn, the main gear stays on that track and the body points along it. What is left: 0.45 m and 1.5 deg at 267, 1.4 m at most in the 401 pushes of the day. The nose, and the tractor with it, swings out by up to 6.4 m beside the
  simulator's (3.7 m at 267), nothing at either end; no push comes nearer to a parked neighbour by more than 0.1 m. The main wheels turn by the metres the main gear goes (14 m less than the nose gear at 267).
- **Climb and approach angles** (`js/sim/perf.js`, from memory) against a source: EUROCONTROL's performance database gives the 777-300ER 3,000 ft/min to 5,000 ft at 200 kt. The film's aircraft climbs at 7.25 deg: 2,350 ft/min just after the lift-off, 3,200 at 250 kt.
  Its 2.5 deg nose up on the glide path: 2.9 deg on a photograph of the airline's own aircraft on final approach here (Commons 193049365, window line against the edge of the picture, so +-1). Other types are not checked.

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

## Thrust reversers

![Sleeves of the thrust reversers, shut and open, and in the film](reverser.jpg)

After the touchdown of a 777-300ER (or whoever is drawn with its close-up detail) the rear part of each fan cowl slides aft, as on the real aircraft also at idle reverse: two sleeves per engine, port and starboard half, with the nozzle and
the outer wall of the fan duct. In the gap: a ring in green primer that leads the air outward, twelve rings of cast vanes between ribs, three bright actuators on each half, the beams at the pylon (light primer) and at six o'clock, and doors
that close the duct behind. `js/aircraft/detail_reverser.js` makes it, `detail_engine.js` gives lip, wall and skin of the sleeve the part number `sleeve`; what is only there while the sleeve is open has the number `cascade`.

| | Value | Basis |
|---|---|---|
| Travel | 0.78 m | five photographs of 777s rolling with open sleeves: 0.74, 0.75, 0.80, 0.80, 0.81 m, scaled by the length of the sleeve (1.92 m) and the height of the cowl (3.96 m) |
| Green ring | 0.19 m along the engine, leads 0.2 m inward | 0.11 m wide from 3 deg ahead, 0.20 m from 4 deg behind, 0.33 m from 23 deg behind |
| Actuators | 39, 91.5 and 145 deg from the top, each side | three of the photographs, +- 3 deg |
| Vanes | nearly black: 0.04 of the light of the paint in the same shade; their number and shape inf | Commons 187463572 |
| Green primer | linear 0.16, 0.21, 0.10 | the same photograph and one of a freighter, against the paint (0.58) in the same shade: 0.05 - 0.20, 0.11 - 0.23, 0.02 - 0.14 |
| Opens | from 1.0 to 2.8 s after the touchdown | inf; on all photographs the nose wheel is down and the sleeves are fully open (here it comes down 2.9 s after the main wheels) |
| Shuts | while the aircraft slows down from 31 to 27.5 m/s (60 to 53 kt), before it turns off | inf; the usual way (idle at 60 kt, shut before taxi speed) is common knowledge, not read in a manual |

- `REV` and `reverse()` in `js/aircraft/rig.js`; state `rev` 0 .. 1 of `rigState`, so `SHA.moving.override = { rev: 1 }` opens them on every near 777. No smoke, spray or dust: idle reverse.
- The sleeve keeps its paint and joints (the skin is laid on the place where a point is made, not where it has moved to). Shut, nothing changes: the vanes are folded into a point.
- The wall of the fan duct lies at 1.61 m now (1.70 before, a guess): only so there is room for vanes between it and the outside of the cowl, as far in as the photographs show them.
- Seen in `a07_spoilers` (the green ring grows on both engines) and `a08_brakes`. In `a09_tower` the aircraft leaves the runway at 48 kt with the sleeves shut. Beyond the range of the detail (5.5 pixels per metre), on phones and on other types the sleeves stay shut.
- Photographs (looked at and measured, never copied): Commons page ids 187463572, 187375613, 194018250, 6728045; FlightAware 1376456-50f73182.., 223323-dbedb24d.., 5500384-d3d92e83...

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
- **No door opens before the lever is moved.** A forum post says the main-gear doors of this type open by themselves one second after lift-off. That is the 787-9 and -10 (The Points Guy, a 787 captain; a forum answer that names the
  777 among the types that do not have it). A photograph settles it: a 777-300ER about 13 m above the runway, some three seconds after lift-off, legs down, trucks hanging, belly closed (Commons 45075270). Ours open when the legs are called up, 4 s after lift-off.
- **The truck turns first**, from 13 deg rear wheels low to 5 deg front wheels low, while the belly doors open (0.8 s); then the leg moves. In the bay it lies 5 deg askew, which the well takes: no triangle crosses a door.
- **The leg stops at 80 deg**, not at 88: with 88 the lower side of the tyres would lie at y -1.9, above the ceiling of the model's bay (-2.02), and the wheels would vanish into it. At 80 deg the wheels slope with the belly below them.
- **Nothing stays open when the gear is up.** The door on the leg has the outline of the real one now (its lower edge reaches 1.1 m aft of the leg and 0.4 m ahead, photographs from the side: Commons 193049365, 187535327, 2551157), which closes
  the slot aft. Ahead of it, over the opening of the drag brace, hangs a small door from the side of the body, as on the last of these photographs (`braceDoor` in `detail_gear.js`, parts `braceDoorL/R`; it moves with the aft doors of the nose gear). Before, two dark triangles were left, the larger 1 x 0.4 m.
- **Corners of their own** (`ownCorners` in `js/live/models.js`): 63 to 100 triangles per model joined two parts of the gear that move differently, and grew into spikes of up to 37 m on the distant 777s and up to 21 m on the 737s.
- **737 family:** the type has no doors over its main wheels. With the gear up the wheels stay in sight in their wells and the door on the strut lies flat in the wing (`wells`, `legDoor` in `SPECS`); the nose leg vanishes behind its closed skin.

## Wing, belly and tail pieces of the 777 (23 December 2026)

`js/aircraft/detail_wing.js`, `detail_belly.js`, `detail_small.js`, `detail_engine.js` (pylon); `node tools/aircraft/test_body.mjs`. Metres of the real aircraft; model units = metres x 1.00689.

- **Flap support fairings** (`FAIR`): 36.30 - 40.75, 37.30 - 42.00 and 39.90 - 43.80 m behind the nose at 8.32, 13.73 and 19.14 m from the middle, 0.66 / 0.62 / 0.55 m deep: San Francisco's table (`wf/engines` 533a782a, Boeing's plan
  view and one photograph with a fitted camera, +- 0.3 m). On a photograph of the airline's own aircraft on approach (Commons 193049365) they are 4.5, 4.7 and 3.8 m long, which agrees; the joint between front and tail was
  read there too, at a third of the length. The tail turns about a point near the lower corner of that joint, so a wedge opens at the top, as on the photograph; its top stays under the flap in every setting. The model's own fairings,
  which are seen from afar and on phones, ended 1.8 to 2.8 m ahead of the trailing edge: `CANOES` in `rig.js` draws the same triangles out to the same places and lets their rear corners go down with the flap (no more triangles).
- **Joints** (`seam` in `detail_kit.js`: a dark ribbon 7 to 16 mm wide, 2.5 mm above the surface): on the fairings and on the pylon. Rings, the row of screws under the wing, the door with four latches and two small covers of the
  pylon after a photograph of a 777-300ER's engine from the side (flickr photo 6824513377); two rings of the pylon and the lines on the outer fairings inf.
- **Air inlets below the wing root** (`ramInlet`): flush recesses 2.05 m long and 0.4 m wide whose floor sinks 0.25 m; the wall beside the keel looks up and is bright, only the last 0.4 m are dark, with a rounded metal lip. Form from San Francisco
  (9097c670, photographs of NASA's 777); it begins 25.8 m behind the nose, between San Francisco's place (26.4) and the one measured on the airline's aircraft for the skin (25.7), which had a dark patch painted there (taken out). The model's black
  wedges are gone.
- **Front of the belly fairing** (`bow`): the model's meets the body in a chain of corners up to 1 m apart. Its height over the body is read off the triangles, smoothed over 0.26 m and 4 deg, led into the body and drawn in rows that follow the edge;
  at most 4 cm from the model's, back to 27.3 m, where the model's own triangles go on.
- **Outlet of the auxiliary power unit** (`apu`): was a round hole. On photographs of the port side (Commons 80062622, 79581020) the port half of the tail's last 1.2 m is cut away behind the pipe: a scoop with a round front, 0.65 m high there
  and open over nearly the whole height at the end, dark at the pipe, its floor (the starboard half) lit and sooty. The end of the tail is made anew with it.
- **Light fans.** The 777 files carry a rosette of eight triangles, 1.1 to 1.4 m wide, before each tip light: white discs from afar and on phones. `dropLightFans` in `js/live/models.js` shrinks them to a point when a file is read (b77w, b772; none in the other 21).
- **Logo lights** (`LOGO` in `js/env/aircraft_lights.js`, `logoLamps` in `js/live/models.js`, `logoLight` in `js/shaders/aircraft_real.js`): on the 777 they sit in the tailplane
  (https://50skyshades.com/news/maintenance-trainings/smart-damage-prevention-lufthansa-technik-develops-logo-light-protector); the place on it is inf: upper side, two fifths of the half span. On with the engines from 3.2 to 2.4 deg of sun, about a quarter of an
  hour before sunset, for every type with a low tailplane; 85 to 480 lx on the fin of a 777 (30,000 cd a lamp), by day nothing. In `c04_chase`, with the sun at 0.7 deg and behind the fin, the mark is about half as bright again, warmer towards the foot. While the sky is lit their light is set against a table of real skylight (lx by elevation of the sun), so that it is as strong beside the
  app's sky as beside the real one; at night two fifths of it, in the units of the app's bright night, where an eye would have got used to it [inf]. High and ultra tiers only: the shader of the others is the one from before.

## Dirt on the gear

From close by the 777's legs carry what real ones do. Looked at and measured only: Commons 2551157 (a 777-200ER from below), 193049365 (the airline's own aircraft), 45075270, 187535327.

- **Grease** round the joints, under the gland of the leg and on the axles, black and wet with a ragged edge; streaks running down from the collars; a brown film that gets thicker towards the wheels; the chromed piston stays bright (`gearDirt` in `gear_dirt.js`,
  joints in `JOINTS`). It is a function of the place on the part, so it moves with it.
- **Wheels:** the hub of a main wheel is dark with brake dust, but for the scuffed pale ring at the rim and the cap of the axle; grease thrown out round the axle nut; the plain dish of the nose wheel has streaks from the middle outwards; dust on the tyre beside the rim.
  A turning wheel smears it into rings like everything else on it.
- **More lines:** loops of hose behind the hinge of the torque links, cables along the piston, brake pipes with clips and blocks on the truck beam, junction boxes with plugs, jacking cones, bands round the bundles; at the nose loops from the valve box to the steering
  cylinders, cables to the lamps, a harness to the axle. Labels on collars, beam and valve box: small plates whose print the shader draws as rows of dashes (nothing legible, and nothing meant to be).
- On the legs it is only in the shader with the close-range skin and only at the places of the 777's gear, on the wheels only those of the close-up detail are touched: nothing is worked out on phones and low tiers. 9,000 triangles more on the near mesh.

## Smoke

`js/live/touchdown_fx.js` `puffs()`: 12 to 34 puffs per leg by tier, left behind during the first 0.32 s, dragged along a little, rolled outward, drifting with the reported wind, gone after 3 to 5 s. For the three
nearest landings within 2.2 km of the camera. Lit by the scene's sun and sky, and it thins out towards the ground instead of being cut off by it. All inferred.

## Also changed on the aircraft

- The normals of the airframe are taken inside each triangle (`centroid`), and what is seen at a grazing angle mirrors the ground, not the sky, just below the horizon. The row of bright
  dots along the lower edge of the fuselage in the evening is weaker since; the thin line of glints that was left came from the clear coat and the rough lobe of the paint (`docs/phase4/skin.md` "The last sliver") and is a faint trace now on the high and ultra tiers; a phone keeps it.
- The undersides of the 777's inboard spoiler panels have wing paint; they were black in the model.

## Use

`window.SHA.moving` (= `RIG` in `js/aircraft/rig.js`): `on`, `shutter`, `rate`, `override`, `partPx`, `rotorPx`, `exposure()`.
`override` is an object or a function `(state, aircraft) => object | null` whose values replace those of the state, for tests:
`SHA.moving.override = { n1: [22, 22], flaps: 1 }`.

Every aircraft object has `rigState` (what is drawn now): `n1` [% per engine, port first], `fanA` [rad], `wheelW` [rad/s, negative = forward], `wheelA` [rad], `noseW`, `noseA`, `flaps`,
`spoilers`, `gear`, `rev` (thrust reversers) 0 .. 1, `load`, `noseLoad` 0 .. 1 (weight on the tyres), `tilt` [rad], `oleo`, `noseOleo`, `lift` [m], `steer`, `elev`, `rud`, `ail` [rad]. An aircraft without traffic takes `ac.rigIn` (part of such a state).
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
- The gear in node, for 777-300ER, -200LR, -200 and 737-600 to MAX 9: no triangle of a leg crosses a belly door at 19 positions (the nearest tyre stays 0.59 m away), no edge grows while the gear folds, the wheels of the 737 lie 0.04 to 0.09 m above the belly beside them.
- Wing, belly and tail pieces in node (`test_body.mjs`): fairings at their places near and far, never through the flap; the front of the belly fairing within 6 cm of the model's; no hole in belly and tail end; nothing of the bays above shut spoilers; light fans; logo lights by sun, phase and height on the fin.
- The tail in node, far away and close by, for all five types: outline within 0.1 m, painted seam and hinge within 3 cm, a second pass changes nothing (`test_rig.mjs`).
- Not checked: the detail on a real graphics chip, frame time on a real phone, and the flap travel at take-off and the engine settings against a manual.
- Not smoothed: the attitude after the touchdown falls at 1.5 deg/s from the first instant (the simulator's rule), and in a taxi turn the main wheels turn as fast as the nose wheels.

## A model with other parts

1. `node tools/aircraft/test_rig.mjs` shows how the 777 is done; `sfom.mjs` `pieces()` lists the connected pieces of a model.
2. Add an entry to `SPECS`: wheels are found by their shape (round, as big as a tyre, on the ground), fans too (one round piece, a flat picture, or a ring of equal blades with a spinner); give a box round the fan only where its
   blades are loose triangles, and the surfaces with two points on their hinge.
3. Look at it with `pose.mjs` and `raster.mjs`, then in the app.
