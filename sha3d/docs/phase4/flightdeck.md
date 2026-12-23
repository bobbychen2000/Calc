# The cockpit of the 777 seen from outside (Phase 4, package COCKPIT)

The imported 777-300ER had flat black cut-outs for windows, splinters of its old lining under the windscreens, and nothing behind the glass. Near the camera it now has a new nose: a smooth skin
with real openings, frames, seals, wipers and probes, clear glass that mirrors its own piece of sky in every pane, and behind it a flight deck with a crew of two. What no photograph or drawing gives
is **inferred** (`inf`); the photographs were only looked at and measured, none is in the repository or in a texture.

Wish of the owner: the example is the PC-12 of the Hayward project, before and after.

## Files

| File | What | From |
|---|---|---|
| `js/aircraft/flightdeck.js` | cuts the nose out of the model along three planes and puts one smooth surface in its place, with openings, frames, seals, reveals, panes, lining; pure | sfo3d@096a917a, changed (below) |
| `js/aircraft/flightdeck_table.js` | the numbers, one entry per nose: outlines, seals, frame, wipers, probes, nose surface | sfo3d@096a917a; of the 777 a few numbers and the nose surface changed |
| `js/aircraft/flightdeck_nose.js` | the nose surface as a function; pure | sfo3d@096a917a, unchanged |
| `js/aircraft/flightdeck_inside.js` | glare shield, panel with displays, pedestal, overhead panel, columns, seats, visors, rear wall, crew; pure | sfo3d@096a917a; eyes, poses and hair of the crew, lighter lining, things under the side windows; the crew is a range of its own |
| `js/aircraft/flightdeck_join.js` | puts the new nose into the close-up mesh of `detail_77w.js`, rounds the radome; pure | new |
| `js/aircraft/flightdeck_tidy.js` | 777-300ER, every tier: the old lining (213 triangles) shrinks to nothing, the radome is lifted to its measured place; pure | new |
| `js/shaders/flightdeck.js` | glass (after hwd3d `js/aircraft/detailed.js` GLASS_FS), the inside, the dark pane for far away (chunk `deck_glass`); joint and lightning strips of the radome, shadow of the wipers (chunk `deck_nose`) | new |
| `js/live/flightdeck.js` | the two extra meshes, when they are drawn, the crew aboard or not; extension `flightdeck` | new |
| `tools/aircraft/test_flightdeck.mjs`, `test_flightdeck_inside.mjs` | tests in node, no browser | sfo3d, with a section for the joined mesh |
| `jobs/flightdeck.mjs` | pictures, the change with distance, cost, the low tier and light through the skin in the running app | new |

Units and axes: metres of the real aircraft, x forward from the nose tip, y up from the body's centre line, z starboard (form (a) of the list of parts the three projects share); model units = metres / `scale`.

```bash
node tools/aircraft/test_flightdeck.mjs [b77w,b788,b772]     # 30 checks for the 777-300ER, 25 s
node tools/aircraft/test_flightdeck_inside.mjs
node tools/aircraft/check_glsl.mjs                           # compiles the shaders without a browser
SOFTGL=1 W=960 H=540 OUT=out/deck [T=<ISO>] [SCENES=close,jump,panes,cost,tiers,leak] [PLACE=stand] [HDG=235] node livetest.mjs jobs/flightdeck.mjs
```

## What is drawn when

| Size on the screen | High, ultra, film | Low, medium |
|---|---|---|
| nose larger than 15 pixels per metre (a pane is 0.6 m high) | clear glass, flight deck, crew | the model's own flat panes, without the splinters |
| 9 to 15 | the clear glass turns step by step into the dark pane | same |
| 5.5 to 9 | the new nose with the same outlines and dark panes (part of the aircraft's mesh) | same |
| less | the model as it came: its outlines are up to 8 cm off, less than half a pixel here | same |

At 1080 lines and the app's usual lens 15 pixels per metre are 85 m, with the film's 26 degree lens 155 m. The size is measured to the nose, not to the aircraft's origin 35 m behind it. Other types keep the panes they had.

## Outlines

They were measured twice: by SFO from the maker's CAD three-view (`777-300ER.dwg`), and by us on five photographs whose cameras were solved together (`out/film/cockpit/panes_77w.json`, not in the repository).

| | No. 1 | No. 2 | No. 3 |
|---|---|---|---|
| distance between the two outlines, rms (largest) | 5.1 cm (6.7) | 5.8 cm (8.2) | 7.6 cm (12.1) |

Nearly all of it is size: ours are 4 to 5 % larger. With the outlines fixed and every camera free (`freecam.py`), so that only the shape counts:

| Photograph | SFO's outlines, rms | ours, rms |
|---|---|---|
| head on, 174 m | **0.45 cm** | 0.49 |
| port side | **0.30** | 0.59 |
| starboard quarter, from below | **0.75** | 0.91 |
| close, from the jet bridge | 0.32 | **0.08** |
| from above, from the jet bridge | 0.26 | **0.12** |

The last two are the pictures ours were traced on. A picture alone does not tell a size; ours hung on the nose of this model, which is some centimetres too broad there, SFO's on the drawing. The stations in the maker's
planning document are nearer to SFO's too (rms 5.8 cm against 8.5). **So SFO's outlines stay**, and the table remains the shared one.

Changed for the 777: the mirror of the glass (`film`) 20 % stronger; the black joint round the windscreen frames 5 mm instead of 4 (thinner ones break into dashes on the screen); `cut.blend` 34 cm, because our
`.sfom` is up to 2.4 cm off the drawing where the new skin begins.

## Skin

**Measured again on photographs.** The first new nose ran the planes of the two windscreens on to a ridge down to the radome, and dipped where it met the old crown. Cameras of four photographs were already solved from the
window outlines, so the shape between could be found by crossing lines of sight: 24 places on the joint of the radome (head on and from the side), ends of the lightning strips (three photographs), the outline from the side (45 places) and from above (20).

| Our nose against 81 lines of sight | file `b77w.sfom`, rms | near mesh now, rms |
|---|---|---|
| joint of the radome (22) | 6.2 cm | 1.8 cm |
| outline from the side, below (16, to 1.8 m behind the tip) | 9.8 cm (up to 15) | 2.4 cm (up to 4.4: behind 1 m the bay of the nose gear follows the file's keel, so it is lifted less there) |
| outline from above, both sides (20) | 9.0 cm | 3.4 cm |
| all | 7.3 cm | 2.8 cm |

- `liftNose` (`flightdeck_tidy.js`) moves the corners of the file ahead of 2.65 m with three smooth curves (lift above, lift below, width); near and far mesh and every tier get it, so nothing jumps with distance.
- `skin` in the table is a least-squares surface through the lifted file, the measured places, the frames and the pane planes. Ahead of the windscreens it may only bend outwards (along the body and across it), behind them the crown
  may only get flatter going aft: no ridge, no hollow, no dent. It now reaches to 5 cm behind the tip.
- The skin leaves the plane of a windscreen within 6 cm below its frame (`metal.foot`) and follows the table; `Q` meets a pane along the ray from the axis, so a point keeps its station and angle.
- `flightdeck_join.js` divides the radome twice more and lays it on the table: the outline turns by at most 3 degrees at a corner (26 in the file).
- The joint of the radome is drawn where it is: a plane 1.01 m behind the tip up to a corner 53 degrees from the crown, from there forward to 0.85 m over the top; with six lightning strips.
- The height of the joint cannot be read off as a section at one station, as the joint sweeps 16 cm forward towards the crown.

Tests hold all of that: nine places of the joint within 2.5 cm, fall of the skin at 0.92 and 1.12 m, slope of the crown, corners of the outline.

## Skin and frames

- The new skin shares every corner with the old one. In our app the skin round it is divided once more to make it round (`rounder` in `detail_77w.js`), so `cutFlightdeck(..., half)` also gives the kept rests of the cut
  triangles the middles of their edges, and neighbours that are not cut get the corners the planes leave on the common edge. Without it single points of light ran along the border. **The second half of this is a fault of the
  original too**; SFO should take it over.
- Paint and texture coordinates come from the old skin at the same station and angle, so every livery and the close-range skin (`docs/phase4/skin.md`) stay where they are.
- Frame: half grey paint, half bare metal (colour 0.40, metal 0.55, matt). In the picture it is 0.46 to 0.62 as bright as the paint beside it on three photographs, 0.26 on one under a grey sky. A plain grey could not do it: with 0.43 it
  was 0.84 to 0.90 in the sun, with 0.30 still 0.72 and only 0.31 in the shade. Now 0.55 to 0.66 in the sun, up to 0.75 where the sun glints on it, 0.35 to 0.45 in the shade.
- Bolts: dark heads of 11 mm every 4 cm, a full row round panes 1 and 3, none round pane 2 (three photographs).
- Probes matt, a polished one flashed like a lamp in the evening. The 5 mm joints of the frames take the colour of the frame where a pixel is wider than they are, instead of breaking into dashes.
- The reveals mirror next to nothing (`deckFrame`): seen edge-on their gloss drew a dotted line of light along the seal.
- The parked wipers throw a shadow on skin and frame, worked out in the shader from four rods (`getShadow()` skips the last 60 cm before the surface, see "False sunlight"): `deckRod`, `deckWiper`. The numbers there must be those of the table; a test compares them.

## Glass

Two draws, the far side's panes first. A pane mirrors the picture of the sky at its own angle, the sun as a small sharp disc, and lets through 76 % of what is behind it; the share is counted once, on the way to the eye.

| Quantity | Value | Basis |
|---|---|---|
| mirrored straight on, windscreens / side panes | 0.17 0.19 0.18 / 0.135 0.15 0.155 (red, green, blue) | colour after photographs, strength `inf`: panes are 0.08 to 0.62 as bright as the paint |
| at a grazing angle | everything | Fresnel (Schlick) |
| waves of the glass | 0.0035 windscreens, 0.010 rad side panes | `inf` |
| coloured bands in two corners of the windscreens | 30 % | seen on two photographs, only against bright sky; strength `inf` |
| veil of the pane itself | 1.1 % of the light on it | `inf` |

Lessons of the Hayward project that were used: two passes; count the pane once; shadow maps with real holes (the dark panes are left out of the shadow draw as soon as the deck is there, so the sun falls on the crew);
the inside has its own share of light; the inside of the skin is a lining;
a wall seen edge-on must not be trusted near the skin. Not touched: the bloom.

**Dark lines on the closed skin.** Walls, floor, panel and ledges of the inside end 5 cm under the skin. With the software renderer of this machine a sample of a pixel can carry the depth of a place up to
3/4 pixel away. Seen at 6 degrees from 12 m the depth of the front wall changes by 9 cm a pixel, and its edge came through the closed skin as a dark tick; three degrees further on as a line of 130 pixels; from
40 to 110 m in several places. Moving the walls back in depth made new lines. What works: every corner of the inside knows its distance to the skin (`deck.inside.deep`), and the shader leaves out the strip that is
nearer to the skin than the error, always less than about a pixel wide. Measured with the inside painted bright red: `SCENES=leak`, nine directions and distances from 12 to 110 m,
9 pixels left (7 of them from the side at 12 m) of 497 (`RULE=0`: without it).

**False sunlight.** `getShadow()` of the app asks its shadow maps 60 cm nearer to the sun than the point is (`js/shaders/common.js`: 8e-5 of a depth of 7.5 km). In a room whose walls stand 5 to 60 cm behind the skin the sun fell through
the skin on everything on the sunny side: a bright beige patch on the rear wall, and the case in pane 3 that shone like a lamp. `deckShadow()` in the shader of the inside asks the same maps with 4 cm and one texel. The rest of the app keeps its
60 cm; it is also why parts nearer than that to a surface (wipers, probes, wheels in their bays) throw no shadow on it.

## The inside

- **Light.** Every corner carries the direction and the share of the sky it sees through the six panes (worked out once, 0.2 s); the shader looks the sky's light up in that direction, so a deck turned to the sunset is
  lit from there. Sun through the shadow maps. What the walls throw about: 12 % of the sky's light, and the sunlight on the panes. Drawn 1.5 times as bright as this sum says, as a photographer lifts the shadows [`inf`, by eye].
- **Lamps of the apron.** At night the flood of the apron (`sha_obj_flood`, the same that lights the paint) comes in through the panes from the direction and with the share stored in every corner; the panes mirror the lit concrete below the
  horizon. On the stand a white shirt has 11 to 22 % of the paint's brightness, the rear wall 1 % (photograph of an aircraft in floodlight: 47 and 1 %).
- **Dusk and night.** Displays glow, two soft greenish lamps stand for their light on the crew, a dimmed lamp overhead. On the one photograph of a lit gate at night no glow can be seen at all; here the crew is just visible [`inf`].
- **Side windows.** On a photograph from ahead they are lighter than the windscreens and show pale things: the lining is 0.47 grey, and under the side windows stand a clip with papers and a pale rail, beside the captain a dark case with round edges, a little askew [places `inf`].
- **Crew.** Two plain figures in white shirts with headsets, nobody's likeness: one in dark glasses, turned to the side and leaning forward a little, the other with only the shadow under the brow. They are there while the beacon is on, the aircraft moves or a fan still turns; a cold aircraft is empty. `SHA.moving.deckOpt.crew = true / false` overrides it.

## The dark panes far away

`deckFar()` stands for the whole room: the mirror as near by, the mean of the walls, what the apron lamps give at night, the light shirts of the crew when the sun reaches them, the sunlit patch of a low sun on the rear wall, and what one sees through the
windows of the other side. For the last three it knows the windows as a band in two leaning planes, a rear wall and two side walls (`deckBand`, `deckTo`, `deckPatch`); a test compares these numbers with the table.

Brightness of the port windscreen (linear, white = 1) in the film while the camera moves away, 40 degrees to port, 26 degree lens, sun from ahead on the starboard side:

| Distance, m | 125 | 140 | 155 | 170 | 185 | 205 | 230 | 260 |
|---|---|---|---|---|---|---|---|---|
| before (with the false sunlight) | 0.220 | 0.212 | 0.205 | 0.188 | 0.155 | 0.109 | 0.071 | 0.060 |
| now | 0.061 | 0.066 | 0.057 | 0.056 | 0.061 | 0.063 | 0.070 | 0.070 |

`SCENES=panes` compares every single pane with the deck and with the dark pane, from six directions: by day, in low sun from the side and from ahead, and on a lit stand at night. Largest difference of one pane (white = 1):

| | at eye level | from 20 degrees above |
|---|---|---|
| day, sun 40 degrees high | 0.05 | 0.11 (one sees the sunlit laps and the papers) |
| low sun from the side | 0.05 | 0.04 |
| low sun from ahead (`HDG=235`) | 0.07 | 0.04 |
| night on a lit stand (`PLACE=stand`) | 0.01 | 0.02 |

## Interface

- `SHA.moving.deckOpt` (`DECK` in `js/live/flightdeck.js`): `on`, `px` [9, 15], `crew`.
- `cutFlightdeck(key, mesh, room, table, half)` -> arrays, draws, `gone` (which triangles of the file went), `deck` { glass, inside, box, scale, notes }.
- `cutNose(M, hide, cut)`, `putNose(K, C)` -> `deck` with `panes` (normal x area of each), `eye`, `far` (indices of the dark panes, the last ones of the mesh without a texture). `js/live/models.js`: `model.deck`, `draw.pit`, `allPit`.
- `liftNose(pos, nrm, scale)` must run on the 777's file before the cut (here `tidyNose` does it): the nose surface in the table is the lifted one. Another project that takes the table needs both.
- Chunk `deck_nose`: `deckJoint`, `deckStrip` (called in `skBody`), `deckWiper` (painted skin), `deckFrame` (everything else on the nose).
- Chunk `deck_glass` needs `sha_obj_flood` before it, and its programs the flood uniforms: `deckin` and `deckpane` take them from `RIG.flood` (set by `js/live/touchdown_fx.js`), as the wheels and fans do; `FLOOD_PROGS` in `js/live/app.js` stays as it is.
- Frame, joint and reveal are kind 3, zone 5, colours 0.40, 0.11, 0.03 (red): `deckFrame` knows them by these numbers; a test compares them.
- A dark pane is glass (kind 1) with roughness 0.05: by that `js/shaders/aircraft_real.js` and `js/live/skin.js` know it.
- Another type: an entry in the table, an entry for its furniture in `flightdeck_inside.js` `DECKS`, and a close-up detail that calls `cutNose` and `putNose`. The entries of the 787 and the 777-200ER are in the table and pass their tests, but are not switched on here.

## Cost

| | |
|---|---|
| Triangles | 13,300 more in the close-up mesh (164,700 instead of 151,400 in all), of these 6,800 for the round radome and 446 for the dark panes; the inside 11,900 (of these 1,100 for the bolts), drawn once and once more in two shadow maps; the glass 446, drawn twice |
| Draw calls | 3, and 2 in the shadow maps, for each aircraft whose deck is shown |
| When the model is loaded (high, ultra) | the cut 0.3 to 0.45 s, the whole close-up detail with it 1.2 to 1.5 s; the inside 0.25 to 0.4 s once, when the first nose comes near (node, busy machine) |
| Film, 1920 x 1080, 4 sub-frames, software driver, time a still | 12 to 18 s, as before within what a busy machine lets one see; with 8 sub-frames, which calm the edges of the panes, c11_face 24 s instead of 16, b05_push 31 s instead of 15; the three programs of the deck take 17 to 23 ms of a sub-frame of about 2.5 s |
| App, high tier, 960 x 540, nose filling the picture, software driver | 1.18 to 1.26 s a frame, without the deck 1.09 to 1.15 (before the lamps of the apron and the shadow look-up of its own; measured again later on a busy machine, the numbers scattered by a factor of 2 and show no difference) |
| Low, medium | nothing built or drawn; three small modules more to load (22 KB of text), 213 triangles less to draw, 2 ms when the model is loaded (`liftNose`) |

## Known limits

- The 777-200ER, -200LR, -9 and the 787 keep their old noses: they have no close-up detail here (`hasDetail`).
- Inside `flightdeck_inside.js` everything but the eye point, the free view over the glare shield and the number of displays is `inf`.
- The glass mirrors the picture of the sky and, at night, the lit concrete, but not the terminal beside the aircraft or the lamps of the apron themselves.
- The far panes show the light shirts of the crew in the sun even when nobody is aboard (the pale seat covers of an empty deck look much the same from there).
- The outlines of the low tier are the model's own.
- The paint of other airlines (22 texels per metre) looks ragged at the tip of the nose, as before.
