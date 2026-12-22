# Moving parts of the aircraft (Phase 4, package RIG)

Fans and wheels turn, flaps, spoilers, ailerons, elevators and rudder move, the main-gear trucks hang and settle, tyres smoke at touchdown. Everything is a
pure function of the simulated time and of the simulator's own record of the movement: the same instant always gives the same picture, in any order of
instants (film, replay, two separate runs). Everything here is **inferred** (`inf`) unless a source is named.

![Fans, wheels, flaps, touchdown, retraction, as the app draws them](moving_parts.jpg)

| File | What |
|---|---|
| `js/aircraft/rig.js` | the parts of each model, how far they have moved, fan speed, wheel angle (no WebGL; runs in node) |
| `js/shaders/aircraft_real.js` | `ACR_VS` moves the parts of the airframe; `ROTOR_VS` / `ROTOR_FS` draw wheels and fans anew (program `rotor`) |
| `js/live/models.js`, `aircraft.js`, `traffic.js` | find the parts when a model is loaded; state for every frame; the record of the movement handed over (`ac.motion`) |
| `js/live/touchdown_fx.js`, `js/shaders/sprites.js` | registers `rotor`; tyre smoke |
| `tools/aircraft/test_rig.mjs` | tests in node (parts, tears, wheels on the ground, smoothness over a recorded day) |
| `tools/aircraft/check_glsl.mjs` | compiles the shaders without a browser (needs `glslangValidator`) |
| `tools/aircraft/{sfom,pose,raster}.mjs` | read a model, put it into a state, draw it, all in node |

## What moves on which model

| Model | Fans | Wheels, legs | Flaps, spoilers, rudders |
|---|---|---|---|
| `b77w` (777-300ER) | yes | 14 wheels, trucks, oleos, nose-wheel steering | inboard flap in two segments, flaperon, outboard flap, aileron, 2 + 5 spoiler panels per side, elevators, rudder |
| `b772` | yes | as above | no: its flaps are welded to the wing piece |
| `b738` | yes (the model has a flat picture of a fan) | 6 wheels, oleos | no |
| `a319`, `a320`, `a321`, `a333`, `a359` | yes | no (their gear is ours, drawn with the wheels in one piece) | no |
| others | no | no | no |

Not done on the 777: slats (they are part of the wing piece), thrust reversers (idle reverse assumed), the flap-track fairings stay in place. Spoiler panels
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
| Take-off flaps | 17 / 25 / 16 / 11 deg, little travel aft (the report: the four-bar linkage "develops very little Fowler motion" there) | inf |
| Spoilers on the ground | 58 deg | inf |
| Truck in the air | 13 deg, rear wheels low; flat 0.55 s after the touchdown | a forum post quoting the manual, not verified; inf |
| Oleos in the air | 0.42 m (nose 0.28 m) longer; the body sinks at 1 m/s from the touchdown and is slowed down evenly | inf |
| Spin-up at the touchdown | 0.22 s | inf |
| After lift-off | the wheels run down with a time constant of 28 s and are braked in 0.8 s when the gear starts to move | inf |
| Direction of the fan | clockwise seen from behind | inf (the data sheet does not say) |

Wheel angle = distance rolled / radius, with the distance from the simulator's trajectory (`rolled()`), 0 at the stand. The rear wheels touch first: the pose's height is the height of
the lowest main wheel, so the body stands up to 1 m higher in the air than on compressed legs (`rigState.lift`, added in `matrix()`). At the rotation the trucks tilt about their rear axle.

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
`spoilers`, `gear` 0 .. 1, `tilt` [rad], `oleo`, `noseOleo`, `lift` [m], `steer`, `elev`, `rud`, `ail` [rad]. An aircraft without traffic takes `ac.rigIn` (part of such a state).
`engineStart(record, k, n)` gives the instant the starter of engine k engages.

`window.SHA.smoke` (`SMOKE`): `on`, `near` 2200 m, `cap` 3 landings, `density`, `lifeS`. `SHA.smokes.push({ L, dt, seed })` places a touchdown by hand.

## Checked, and not checked

- In node: parts found, no vertex in two parts, no part torn, the wing closed behind the lowered flaps, wheels on the ground within 5 mm through eight movements of a recorded day, wheel angle
  and fan speed smooth.
- In the app, by eye: the pictures above, at 1280 x 720.
- The same instant twice in one session gave the same wheels, flaps and smoke; pixels differed only along edges of shadows, whose sun is recomputed every 10 s of simulated time.
- One picture close to the main gear took 3.2 s instead of 2.8 s in software (the turning parts and their shadows).
- Not checked: frame time on a real phone, and the flap travel at take-off, the truck angle and the engine settings against a manual.

## A model with other parts

1. `node tools/aircraft/test_rig.mjs` shows how the 777 is done; `sfom.mjs` `pieces()` lists the connected pieces of a model.
2. Add an entry to `SPECS`: the triangle counts of its wheel pieces, the box round its fan, the surfaces with two points on their hinge.
3. Look at it with `pose.mjs` and `raster.mjs`, then in the app.
