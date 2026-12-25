# Gulfstream G-IV (GLF4): facts for the exterior model

**Drawn model: G-IV-SP (sold later as G300 / G400).** The designator also covers the G-IV and the G350 / G450 (0.3 m longer, another nose and other engine cowls). Sources retrieved 2026-12-22 and 2026-12-23.
Numbers a builder reads are in `params.py`, their evidence row by row in `facts.json`.

- **obs** = printed in the source named, figure quoted. **inf** = derived or chosen, method given.
- How the tables of `params.py` tagged inf came about:
  - *control lines* (`lines`): conics at the nose and the tail cone, cubics between a few nodes at stations of our own; height and slope of a node were found by a search so that the curve lies on P1. The cabin is a cylinder.
  - *outlines* (`drawn`): straight sides with a place and a slope, corner radii, conics; the entrance door and the twelve windows have their printed sizes. Two small corner tables are estimates from P1: the trough of the main leg and the foot of the rudder.
  - *wing planform* (`wing_plan`), *winglet* (`winglet`), *engine cowl* (`nacelle`): a few lines, lengths and radii.
  - *fittings* (`place`): estimated on photographs, mostly rounded to 10 mm.
  The numbers were chosen so that the finished shape lies on P1, two public-domain photographs of a G-IV in flight whose cameras were solved from printed sizes (section 3). They are estimates from these pictures, mostly rounded to 10 mm; none is read from a drawing of the maker.
- Units: metres and degrees in `params.py`; the printed units here.

## 1. Sources

| id | title | issuer | gives | licence |
|---|---|---|---|---|
| T1 | Type Certificate Data Sheet A12EA, rev. 51, 27 May 2020 | FAA | control travels, flap settings | US Government work |
| T2 | Type Certificate Data Sheet IM.A.070, issue 13, 6 Aug 2026 | EASA | mean chord, tyres, changes between the models | facts cited |
| A1 | T.O. 00-105E-9, rev. 11, 1 Feb 2006, segments 5 and 6 (C-20H = G-IV-SP, C-37A = GV) | US Air Force | dimensions, door, windows, sweep | US Government work |
| P1 | two photographs of a G-IV in flight, taken from a second aircraft | NASA image library | shape, places of fittings, windows, wing underside, doors | public domain; the numbers of the pictures stand in the working files only (section 8) |
| P2 | photographs of parked and flying G-IIIs (eight) | NASA image library | height of the crown over the ground, main gear and its doors from ahead, bare metal and lamp at the wing root, nose gear | public domain |
| P3 | photograph of a G-IV taking off, from behind | NASA image library | wing root and trailing edge from above, leg door, exhausts | public domain; its number stands in the working files only |
| R1 | 14 CFR 25.811(f)(1) | US Government | colour band round the exits | US Government work |
| N1 | fact sheet FS-2012-03-103 DFRC, p. 2, three-view of the G-III | NASA | shape (first version of the model) | public domain (NASA graphic) |
| N2 | NTRS 20160007775, Fig. 2, three-view of the G-III to scale | NASA | shape, scale | public domain |
| N3 | NTRS 20180004463, p. 3 | NASA | vortex generators | public domain |
| H1 | GV Investigator's Handbook, Fig. 2.1 | NSF / NCAR | stance and proportions of the GV | looked at only |
| C1 | code450.com, exterior preflight inspection of a G450 | its author | what the fittings look like | photographs looked at only |
| F1 | Aircraft Characteristics Database, Oct 2024 | FAA | gear width | US Government work |
| W1 | Rolls-Royce RB.183 Tay | Wikipedia | fan | CC BY-SA, facts cited; secondary |
| W2 | Gulfstream IV | Wikipedia | wing area, as a check only | CC BY-SA, facts cited; secondary |

## 2. Overall

| fact | printed figure, source | mark |
|---|---|---|
| Length | "88 FT 4 IN", A1 p. C-20H.3 | obs |
| Span over the winglets | "77 FT 10 IN", A1 p. C-20H.3 | obs |
| Height | "24 FT 5 1/8 IN", A1 p. C-20H.3 | obs |
| Tail span | "32 FT", A1 p. C-20H.3 | obs |
| Wheelbase | "38 FT 1 1/4 IN", A1 p. C-20H.3 | obs |
| Track between the legs | "13 FT 8 IN", A1 p. C-20H.3; "Main_Gear_Width_ft 16.1" over the outer tyres, F1 | obs |
| Entrance door, windows | "MAIN ENTRANCE DOOR 36” X 62”", "WINDOWS (12) 19” X 26”", A1 p. C-20H.4 | obs; the windows are wider than high |
| Colour band round door and exits | "2-inch colored band outlining the exit", R1; grey on P1 | obs |
| Fuselage | round, 2.388 m | inf, from N2 and H1; agrees with P1 |
| Stance | 0.9 deg nose-down, keel of the cabin 1.58 m over the ground at the main wheels | inf: puts the fin's top at the printed height. The crown then stands 3.82 m over the ground just behind the windshield (station 4 m), 3.90 m in the middle of the cabin and 3.96 m over the main wheels. The front view of a parked G-III (P2) shows the crown at the first of these places, at 3.82 to 3.86 m: its scale comes from the printed width over the main tyres together with the breadth of the cabin (3.82) or with the printed height (3.86). (The first version had 1.56 deg from H1, a drawing of the longer GV) |

## 3. How the shape was found

The first version of the model followed drawings of the G-III (N1, N2), lengthened by the printed differences of the two types: 36 in ahead of the wing (from the jack points of T2), 18 in behind it, 9 in of tailplane [inf].

This version is laid on two photographs of the type (P1), taken from the left and a little above, and from the right and well below. The roof line behind the cabin, the middle heights of the tail cone and the place of the tailplane's front edge are still those of the first version; they agree with the photographs where these show them.

1. Points that can be named on both pictures (corners and centres of the windows and the door, wing tips, ends of hinge lines, tips of the tail) and the edge lines of the round cabin went into one least-squares fit (bundle adjustment) that solves both cameras
   (place, direction, focal length, centre of the picture, one lens term) and the places of the points together.
2. The scale and the axes come from printed sizes alone: span, tail span, length, the size of the door and of the windows, symmetry about the middle plane.
3. Most points come back within one pixel, about 2 cm on the aircraft.
4. The picture from below shows both wings and both sides of the belly. A place that can be named on both sides (corners of the wheel doors, drains, oval tank panels, ends of the flaps) is seen twice, and the symmetry of the aircraft gives its three coordinates. Some
   thirty-five such places came back within one pixel, the corners of the doors within three; they give the floor of the fairing, the lower skin of the wing and the wheel doors. The camera of P3 was solved on seven places known from P1 (within 1.3 pixels); together with P1 it gives three places of the upper skin at the wing root.
5. The nodes of the nose and the axis of the engine cowl were found by a least-squares search on edge points of both pictures, the other outlines drafted as described above; all were compared with both pictures, 10 to 30 points a line.

Checks that did not go into the fit: the oval panels of the wing lie at 0.40 of the drawn chord from the root to the tip (0.394 to 0.403), mean chord 4.21 m against the printed 4.22 m, wing area 88 m2 against "88.3 m2" (W2), flap 18.9 ft long against the printed 19 ft of N1.

## 4. Wing, tail, controls

| fact | printed figure, source | mark |
|---|---|---|
| Mean chord | "4.2 m (166.22 in)", leading edge at fuselage station 387.7, T2 p. 36 | obs |
| Sweep | "Quarter Chord Sweep 27.00 degrees", A1 p. C-37A.5, for the GV | obs for the GV; the drawn wing has 26.6 deg |
| Winglets | "5-foot winglets added", T2 p. 28, for the G-IIB wing | obs; drawn 1.63 m high over the wing tip, as P1 shows |
| Flaps | "Flaps Down 39 (+0, -1 1/2)"; "(Flaps down to 39) (Flaps down to 20) (Flaps down to 10)", T1; one Fowler flap a side, "conventional 19-foot-long aluminum flaps", N1 for the G-III | obs |
| Ailerons | "Ailerons Up 10 (+1, -1) Down 10 (+1, -1)"; "Aileron trim Up 15 (+4, -4) Down 15 (+4, -4)", T1 p. 47 | obs |
| Elevators | "Elevators Up 24 (+1/2, -1/2) Down 13 (+0, -1)"; "Elevator trim tab Up 8 (+1, -1) Down 22 (+1, -1)", T1 p. 47 | obs |
| Rudder | "Rudder Right 22 to 22.5 Left 22 to 22.5", T1 p. 47 | obs |
| Spoilers | "Ground spoiler Up 55 (+4, -3) (all spoilers)", T1 p. 47; three panels a side (printed for the GIV-X) | obs |
| Tailplane | "Leading edge down: -1 (+1/4, -1/4) to -4.6 (+1/4, -1/4)", T1 p. 47, moving with the flaps | obs; drawn at -2 deg, left still |
| Vortex generators | "There are 31 VGs on the standard GIII wing", N3; one row on the outer half of each wing, P1 | row: obs; the 31 are drawn on each side at the places P1 shows [inf] |
| Underside of the wing | no fairings over the flap tracks; one row of oval access panels; four small fins under the leading edge on each side; a dark line about 2 cm wide ahead of the flap, P1 | obs; places inf. The drawn gap ahead of the shut flap is 18 to 20 mm wide, the one at its inner end 24 mm, the one beside the aileron 14 mm (P1 shows hairlines of about 2 to 3 cm there) |
| Leading edges of wing, winglet, fin and tailplane | bare metal; on the wing from the body to the winglet, with the windows of the landing lamp and of the tip lamps inside it | obs (seen, C1, P1 and P2) |
| Wing root | the underside runs on flat from one wing to the other, 0.31 m under the cabin's keel line 1.1 m from the middle and 0.4 m at the middle; beside the body the trailing edge turns aft in a hollow curve of about half a metre | inf, measured on P1 and P3 |
| Slats, chevrons on the nozzles | none on P1 | obs |

## 5. Power and gear

| fact | printed figure, source | mark |
|---|---|---|
| Engines | two Rolls-Royce Tay 611-8; "44 in (111.8 cm) (fan diameter)", "All Tay engines use a 22-blade titanium fan", W1 | obs, secondary |
| Cowl | 1.70 m wide, 5.0 m long, its rear 1.0 m bare metal: the two shells of the thrust reverser, cut back at the sides; behind them the housing of its linkage outboard and a heat shield toward the body | obs in kind (P1), sizes inf |
| Tyres | "twin 18 inch rims and 34x9.25 tyres", "twin 10 inch rims and 21-7.25 tyres", T2 p. 38 | obs |
| Main gear | straight, upright oleo leg with twin wheels, folding side brace, a flat door hinged on the outer edge of the leg's trough that hangs slanting beside the leg, an inner door hinged near the centre line that is shut while the leg is down | obs (seen, C1, P2 and P3) |
| Nose gear | twin wheels, two taxi lamps side by side on the steering collar just above the piston, a flat panel behind the leg from the collar up into the bay, doors beside the leg that stay open | obs (seen, C1 and P2); the front pair of doors shut: inf |

## 6. Lights and fittings

- One large lamp behind glass in each wing's leading edge close to the body, two taxi lamps on the nose leg, position lamps and a strobe behind a long lens at each wing tip [obs, C1]. The bowls of the taxi lamps are flat, so that they can be seen up to about 75 deg from ahead [inf].
- White position lamp and strobe behind the clear end of the tail cone; red beacon on the crown ahead of the dorsal fin and one under the belly [obs, P1].
- Nose: two pitot tubes ahead of the windshield, a standby one, an angle-of-attack vane and a static plate a side, two ice detectors; square outflow valve and round grille to starboard [obs in kind, C1; places inf].
- Two wipers at the foot of the windshield, which stands in a riveted frame of bare metal [obs, P1].
- Two long intakes for cooling air at the foot of the fin, a low ridge from the cabin's crown into the dorsal fin [obs, P1].
- The rudder keeps its flat section down to its lower edge. The front 13 cm of that edge are square to the hinge and lie 1 cm over the fixed skin of the fin, which runs on behind its lip below them; from there it runs straight to the trailing edge, 9 cm over the crown of the tail cone in front and 2 cm at the rear [the edge obs in kind and place, P1, both pictures; the width of the front gap inf]. On both pictures the fixed skin runs on under that edge and leaves a slit of 2 to 3 cm; the model has open air there, 7 cm in front, less toward the rear.
- Tail cone: exhaust of the auxiliary power unit, oval outlets, louvres [obs in kind, C1; places inf].
- The far levels (L2, L3) have opaque panes: `glass_far`, a near-black of 2 to 3 % reflectance with the shine of glass. The value was set by comparing the drawn model on both sides of the change of levels, not from a source [inf].

## 7. How far the drawn shape stays off

The finished model was projected through the two solved cameras of P1 and its edges laid over the pictures (gitignored overlays; one pixel of a picture 1920 wide is 18 mm on the aircraft on the one from the left, 19 mm on the one from below) [inf].

| item | deviation |
|---|---|
| Outline of the body | nose to wing: within one pixel on both pictures. Behind the wing both edges of the underside lie within 3 cm of the outline on the picture from below. Tail lens, fin, dorsal ridge, bullet: within one pixel, single places two; rudder with its hinge line and its lower edge: within one pixel |
| Underside | floor of the fairing and keel at seventeen places: fourteen within 2 cm, two 3 cm too low, the one at the tail cone 5 cm too high; lower skin of the wing at fifteen places within 3 cm, ten of them within 1 cm; upper skin at the three places known 2 to 5 cm too high |
| Entrance door | outline within one pixel on the picture from the left, up to one and a half (3 cm) on the one from below; its width there is the printed 36 in |
| Side windows of the flight deck | within one pixel on the picture from the left; on the one from below the lower edge is up to three pixels (6 cm) too high. Its height is right: the rays of both pictures meet at it. The wall of the real aircraft is flat there and lies about 7 cm farther in than the drawn round section [inf] |
| Cabin windows, frame of the windshield | within one pixel |
| Engine cowls with lip, joint, bare rear end, linkage housing and heat shield | within one pixel, but the lower edge of the bare rear end: it runs up toward its end and the model's stays straight, up to 0.1 m too low there |
| Engine pylon | its rear end runs on 0.39 m behind the heat shield; both pictures show smooth hull there |
| Wing, flap, aileron, wheel doors | within two pixels as far as half span; farther out the model lies 0.1 to 0.4 m lower: the wing in the pictures is bent up by the load of flight, the model has the shape for the ground. The inner end of the flap is cut along the line of flight; the real one runs slanting and its rear corner lies 0.2 m farther out. On its way down the flap slides 17 mm toward the body in step with its angle: its swept hinge swings its outer end toward the aileron, and so the gaps at both ends can be as narrow as they are [inf] |
| Tailplane | its tips 0.1 m lower, for the same reason |
| Quarter chord sweep | 26.6 deg against the printed 27 |
| Length, span, height of the built model | -33 mm (tolerance 46), -11 mm, +29 mm (without antennas, beacon and static wicks) |
| Exits over the wing | two windows a side, "Two emergency windows are located on each side over wings", A1 p. C-20H.6; they are windows 5 and 6 counted from the front, as the drawing on p. C-20H.7 shows [obs]; the size of the frame painted round them: inf |
| Main gear | the wheels fold to the place under the doors that P1 shows. To reach it the leg turns about an axis 10 cm above and 0.25 m inboard of its bearing (row `gear_angle` of `facts.json`): when the leg swings its upper end moves about 0.4 m inside the wing, where nothing shows it. The leg's door is a flat plate that hangs 33 deg off the vertical, as on P1 and P2. The side brace stands 0.2 m ahead of the leg; its lengths, bearings and place: inf, chosen so that it folds without touching leg, wheels or skin |
| Nose gear | the leg leans forward by 15 deg and folds by 83 deg; the panel behind it rides on the leg: how the real one folds was not found |
| Spoilers | the three panels of a side move as one part |
| Trim tabs of the ailerons | drawn in the skin, they move with the aileron |
| Tyres | four grooves on the main wheels, two on the nose wheels: inf; photographs show about that many |
| Mixer in the nozzle | twelve lobes: inf, not seen on any picture |
| Triangles | built to the limits for jets (L0 330,000 with 20,000 of them in the cabin, L1 110,000, shadow 24,000, L2 14,000, L3 1,400); the counts stand in the meta file of the pack |

## 8. Privacy

No registration, owner, operator, serial number, date or place of an aircraft in a photograph is recorded here or in any file of this directory. The shape comes from pictures of the type; nothing says which aircraft they show.
