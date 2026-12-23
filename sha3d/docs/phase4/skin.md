# The skin of the 777 at close range (Phase 4, package SKIN)

A livery picture has 22 texels per metre on a 777-300ER: right from 100 m, soft from 15 m, and it knows no joints, no door frames, no grey wing and no gloss. The skin adds these to one
aircraft, the China Eastern 777-300ER, while it is near the camera. Everything in it is **inferred** (`inf`) unless "measured" stands beside it; the measurements were taken on photographs
(list below), which are only looked at: no part of them is in the repository or in a texture.

![Without and with the skin](skin.jpg)

| File | What |
|---|---|
| `tools/liveries/skin.py` | makes the picture of distances; its header describes charts and channels |
| `tools/liveries/skins/CES_b77w.py` | what is where on this aircraft: joints, doors, windows, hatches, stains, titles |
| `data/liveries/CES/b77w-skin.webp`, `b77w-skin.js` | the picture (4096 x 2048, lossless, 0.7 MB) and its few numbers (paints, places). Made by the tool; do not edit |
| `js/live/skin.js` | which livery has a skin; which part of the aircraft a triangle belongs to; the uniforms |
| `js/live/models.js` `skinOf()`, `skinOn()` | loads and frees the picture within the budget of the sharp liveries |
| `js/shaders/aircraft_real.js` chunk `acr_skin`, `shadeSkin()` | draws it: lines, letters, windows, cockpit glass, wing materials, clear coat |

```bash
python3 tools/liveries/skin.py CES b77w                      # about 2.5 minutes on a machine with nothing else to do; --check compares with what is there; --preview DIR writes the four channels
node tools/aircraft/check_glsl.mjs                           # compiles the shader without a browser
node tools/liveries/test_skin.mjs                            # charts triangle by triangle, panes, tiers, and the edges of wing, fin and tailplane in the shader against the model (within 0.08)
python3 tools/liveries/bake.py CES --types B77W              # the picture for far away; it takes the rows of windows from the file of the skin (own_windows)
```

## How it works

- **Distances instead of colours.** Each texel holds how far it is from the next joint, window edge or paint edge (0.5 = on the edge). The shader turns a distance into an edge that is
  exactly one pixel soft at any size, so the titles are as sharp at 2 m as at 200 m, from 110 texels per metre. A line is never drawn stronger than its width deserves: a joint of 4 mm that
  covers a tenth of a pixel darkens it by a tenth, and disappears by itself with distance.
- **No texture coordinates.** The place in the picture is worked out from the place on the aircraft: station and angle on the body, distance from the middle and part of the chord on
  the wing, and so on. When a model is loaded, `skinAttribute()` marks every triangle with its chart, and the panes of the cockpit with the distances to their sides (one more vertex attribute,
  location 9; every other model reads the constant 0).
- **Wing.** Slats in bare aluminium, the box between the spars in the grey protective coat, the rest in grey paint; seams, spoilers, flaps, the row of tank hatches underneath.
- **Windows.** Black seal, pane, a white tunnel of 7 cm, behind it the dark cabin or a blind (which windows have one is drawn by lot). The panes stand a little crooked, each in its own way, so that they do not all
  mirror the same piece of sky. Doors have their own small window. The cabin lamps show only when the sun is down.
- **Cockpit.** Black seal round every pane, a mirror of the sky, and behind it a room worked out per pixel: glare shield, overhead panel, seats, rear wall, and the panes of the other side.
- **Clear coat.** A thin glossy layer over every paint, none over bare metal: 4 % of the sky or the ground seen straight on, up to 40 % at a grazing angle (`inf`: a coat that has flown spreads the rest into a haze; with a perfect
  mirror a whole fin took the colour of the evening sky behind it and the swallow was gone), with a small sharp image of the sun. The skin is pulled in along the rivets of every frame and stringer and bulges between them by a few
  thousandths, every field in its own way, which breaks long reflections into pieces and shows in raking light. The shadow of the aircraft on the ground is seen in its underside.
- **The last sliver** (`lobeView()`, `sliver()`, `acRim()`; all airliners on the high and ultra tiers). With the sun behind the aircraft a row of bright dots ran along the belly and round the cowls. Two things did it, both on a strip narrower than a
  pixel: the rough lobe of `shadePBR`, which at a grazing view towards the sun is forty times brighter than the paint, and the horizon mirrored in the clear coat. The lobe is now worked out for a view that turns to the normal there (paint under a
  coat has no gloss of its own), and on the underside sun and mirror fade out over the last pixel. Along the crown the mirror stays: there it joins the sky behind it. What is left (c12_rotate, 1280 x 720) is seen only when the picture is enlarged.
- **Nothing flickers.** Film frames of 4 sub-frames at 1280 x 720 against the same frames of 20 (three in a row, camera and aircraft moving as in the shot; b08_fin, b05_push, c11_face, a08_brakes, c03_fan): joints, letters, door frames and window edges
  are right within 3 levels of 255 for 99 pixels of 100 and within 8 for 999 of 1000; what is wrong by more lies nearly all on an outline of the model, not in the paint. The slit ahead of the rudder, which crossed the swallow as a row of light dots, is lit like the side of the fin now.
- **Rivets** (`skRow()`, `skRivets()`). Rows of flush heads of 6 mm, 26.5 mm apart: two on each side of a joint, one along every frame (21 inches) and every stringer (0.24 m), none in the belt of the windows and on the doors; on the fairing
  under the wing screws of 10 mm, 52 mm apart, beside the joints. The direction of a joint is read from the way its distance grows, so nothing of this is in the picture. From about 6 mm to a pixel on they become a very faint
  line, from 26 mm on nothing (`inf`, all of it).
- **Underside** (`belly()` in the file of the aircraft). Plates between the joints, each a little brighter or darker than the next, some with a small door; groups of small holes, the brown trail behind the outlet of the air conditioning, dirt that leaves
  a joint and is drawn out by the air. After four photographs of 777s taken from below; sizes and places `inf`. The hatches of the tanks are flush ovals with a smudge round them, no two alike.
- **Shade.** The picture also holds how much of the sky and of the ground the aircraft hides from its own body (wing root, under the tailplane), found from 96 directions on the model.
- **Stains.** An aircraft some weeks after its last wash: streaks along the underside, more behind the wheels, runs below door sills and drains, soot behind the engines.

## Where the facts come from

Measured on photographs of the airline's own 777-300ER (Wikimedia Commons page ids): 193608724 (S5A-0043, CC BY 4.0, 2026);
80062622, 79581020, 83957658, 83957670, 83957660 and 83940975 (all by one photographer whose user name looks like a registration, so it stands only on those pages; CC BY-SA 4.0, 2019, the last four taken at Hongqiao in November);
193049365 and 193049366 (4300streetcar, CC BY 4.0, 2026, on approach to Hongqiao); 141438618 (Slzkud, CC BY-SA 4.0, 2023). For the cowl and the wing from above also 16550638 (Kristoferb, CC BY-SA 3.0, 2011), for low light 41141816 (BriYYZ, CC BY-SA 2.0, 2014).

| Thing | Status |
|---|---|
| five doors a side, their dark frames, handle, small window on the aft side | measured |
| rows of windows: 3 + 3 + 3, 12 + 4 + 3, 18, 17, on a pitch of 21 inches, with closed places between | counted and measured on the starboard side; port seen to be the same as far as the wing |
| titles, swallow, alliance mark | places as in the livery (`docs/phase4/liveries_EAST.md`): titles within 0.1 m of it; the swallow measured anew on three photographs brought on the true outline of the fin (4.73 m high, beak on the leading edge, blue tip on the trailing edge), the livery's within 0.15 m of it; drawn by us |
| two cargo doors, static ports with the corners of their field, probes, vents of the nose, radome joint, the joint behind the cockpit, three of the laps along the body, inlet in the wing-body fairing | measured, within about 0.1 m |
| joints of the cowl 0.55, 1.66 and 3.60 m behind the lip | measured |
| rudder: its tab with the slit at the upper end, two seams, the joints at the top | measured on 83957670 and 193608724; the seam of the rudder lies on its hinge (`moving_parts.md`, "The tail of the 777") |
| every other joint, hatch, drain, the plates of the underside, tank hatches, spars, all stains | `inf`: placed where such an aircraft has them |
| small print beside doors and hatches | rows of strokes the size of letters; it says nothing |
| greys of wing and cowl, bare metal | `inf`, set by eye against the photographs |

The aircraft carries no registration, and no fleet number on the nose-gear doors.

## Interface

- `SKIN` (`js/live/skin.js`): `on`; `px` 2.5: pixels per metre from which on it is worn (0.8 of that to keep it; the whole aircraft is then 150 pixels long); `minBudget` 256 MB: a tier whose budget for sharp liveries (`SHARP.budget`) is smaller has no skin. That leaves
  high (288 MB) and ultra (640 MB). Low and medium load nothing, get no attribute, and their shader is the one from before (`skinShader(false)`, set by `SHARP.budget`).
- `ac._skin`: its picture, or null; `ac._skinWait`: asked for and not there yet (`liverySharpPending()` includes it, so a film waits for it).
- `chartOf()`: which part of the picture a triangle wears. Behind the last window everything ahead of the leading edge of the tailplane is body (the rear door lost a corner to the tailplane once), and so is the whole tail cone; the fairing
  under the wing reaches 4.29 units from the middle of the body, the limit is 4.6 (4.9, as once planned, gives the same picture).
- Uniforms of program `acr`: `uSkin`, `uSkinOn` (1 worn, -1 far away: the white of the livery is then darkened to that of the skin, so nothing jumps, 0 no skin), `uPaint[4]` (white, red, blue, grey, linear). Attribute `aSkin` (location 9).
- A page that puts all liveries into one folder (`window.SHA_LIVERY_BASE`, the single-page version) wears no skin.
- Another airline or type: a file in `tools/liveries/skins/` and a line in `SKINS`. The shape of the 777 (wing, fin, axis of the body) stands both in that file and in the shader; a second type needs its own numbers there.

## Cost

| | |
|---|---|
| Download | 0.7 MB, only when such an aircraft comes near, on high and ultra |
| Graphics memory | 45 MB while worn |
| Film, 1920 x 1080, 4 sub-frames | 17.3 s of processor time per frame with it, 16.3 s without (+6 %; shot c11_face, where the aircraft fills 40 % of the picture; measured 22 December 2026 with everything else of that day switched on) |
| Rivets, outline, dirt on the gear (23 December 2026) | 960 x 540, the aircraft alone, software graphics: 3 to 6 % more processor time than before for its own pixels when it fills a third of the picture. The shader of the low and medium tiers: the same time within the noise |
| App | high, 960 x 540, the nose filling the picture, software graphics, two runs: 1.66 and 1.58 s per frame with it, 1.32 and 1.47 s without; a stand or runway view, where the aircraft is a small part, much less. Low and medium: nothing (measured: the same frame time within the noise, no file asked for) |

## Known limits

- Rivets have no height: nearer than about 1 m a real one shows a dimple.
- The glass of the cockpit shows a room without people and without the shape of the instruments. From straight ahead at less than 5 m that is seen.
- The pylons and the fairings of the flap tracks are not in the picture; their joints are small meshes (`docs/phase4/moving_parts.md`, "Wing, belly and tail pieces").
- `tools/liveries/skin.py` makes the same bytes again only with the same versions of numpy, scipy, Pillow and the WebP library.
- The other 777s at the airport (Air China, China Southern) keep the plain picture.
- When the aircraft is less than about 150 pixels long the picture of the livery takes over. It has the same groups of windows, but no door frames and no grey wing.
- With the sun 2 degrees up the sunlit side is bright over two thirds of its height. That is how it is: compared with 41141816 (sun some 10 degrees up) the light falls off towards the belly later, because the brightest place is where the skin looks at the sun.
