# Robinson R44: facts for the exterior model

**Drawn model: R44 II ("Raven II", 2002 on), standard skids, the earlier tail with one stabiliser on the starboard side.** The designator R44 also covers the first R44, the Raven I, Clipper and Cadet; cabin, rotors and
tail cone are the same within the accuracy used here [inf, from the maker's three-views, which show one figure for the series]. The numbers a builder reads are in `params.py`, their evidence row by row in `facts.json`.
Retrieved 2026-12-22.

- **obs** = printed in the source named; the figure is quoted. **inf** = derived or chosen; the method is given.
- Everything is given in parked axes: x = metres behind the nose tip, y = butt line (+ starboard), z = metres above the ground.
- How the tables of `params.py` that are tagged inf came about:
  - *control lines* (`lines`: crown, keel and half-breadth of cabin and cowl, tail cone): drawn, not read. Each is a nose arc, a power law with two exponents, that runs level into straight slopes joined by parabolic blends
    (`profile()` in `params.py`), four to nine numbers a line. The tail cone is a straight taper with a rounded nose, which lies inside the cabin, and one bump on its sides (`spindle()`). The numbers were
    first fitted by least squares to the side and plan view of Fig. 16-1 of S3 (greatest distances about 15 mm); every straight run then got its place at a round station of our own in its straight part, slopes in half degrees, and the nose tip its height from 0.48 of the printed roof height.
  - *sections* (`section`): exponents of super-ellipses, chosen for the front view of the same figure at the widest station and by eye on photographs elsewhere.
  - *outlines* (`drawn`): straight sides with corner radii. Doors, windows, windshield, raked rear end, mast fairing, fins and stabiliser follow from a few rules of our own [inf], listed at the constants of `params.py`:
    - one lean of 63 deg for the windshield's rear edge, the front door, the cut of the rear door's lower corner and the raked rear end; 70 deg between the doors;
    - one head line 0.14 m under the printed roof, level over the front door, falling 3 deg behind the post; both doors' lower edges parallel, 0.74 m apart;
    - windows: their door moved in by one margin of 40 mm above, in front and at the post, one common sill, a rear edge of its own; the windshield's lower edge parallel to that sill;
    - mast fairing: symmetrical about an axis 60 mm behind the printed rotor centre, 10 deg lean, level top 0.38 m under the printed top of the hub;
    - fins and stabiliser: one joint, both fins 0.50 m deep there, sweeps of 20 and 27 deg in front, 7 and 9 deg behind, a level tip above; root of the stabiliser 0.22 of the printed 90 in, its tip from the same 90 in;
    - tail rotor's axis: the printed 353 in less half the printed 58 in less 20 mm; the tail cone ends 60 mm ahead of it.

    The rules' numbers were chosen so that the outlines stay close to the ones drawn before, which lay on the side view: the greatest distance between the two is 15 mm (front door), 6 to 13 mm for the others, 3 mm for the body lines (the nose tip 8 mm).
    Laid on the side view again by a second reader: straight sides of doors, windows, windshield, mast fairing, fins and rear end within 1.5 cm; the rounded lower front corners of doors and windows 2 to 3 cm inside; crown, keel and tail cone
    within 1 cm, 1.5 cm at the upper rear corner.
    Louvres, cowl door, small doors, roof panel, guard and tail skid are single straight sides set by eye on the views. The rear edge of the louvres stands about 5 cm ahead of the one on the side view, so that they end clear of the crown and
    the tail cone. The nose plate of the landing lamps and the dark gap above them were laid out by eye on photographs [inf].
  - *swelling over the roots of the struts*: one long low ridge on the lower corner of the belly, as on S5; it is part of the skin and does not reach the keel line [inf: height and length by eye].
  - *fittings* (`place`): from printed arms, frames and lengths by simple rules of our own (FITTINGS in `params.py`); where there is no rule, chosen by eye on photographs and on the views, round values. The rules [inf]:
    - struts at the hull 0.70 m ahead of and behind the printed rotor centre, their feet 15 mm further forward; skids flat from 0.60 m ahead of the front foot to 0.05 m behind the rear one;
    - tail rotor's axis 0.09 m above the joint of the fins, beacon 1.40 m ahead of it; fuel caps 0.20 m behind the rotor centre, 0.24 m from the middle;
    - position lamps 0.25 m above our keel line, landing lamps midway between the slanting sides of their nose plate; rear whip 1.30 m behind the front one.
  - The shape was then compared with a perspective photograph of the maker (S5) through a camera fitted to 19 points of the model: the points come out within about 1 cm for the cabin and 5 cm for the skids [inf].
  The readings themselves, the drawings and the photographs stay in gitignored directories and are not reproduced (docs/PLAN.md 6b (b)).

## 1. Sources

| id | title | issuer | gives | licence |
|---|---|---|---|---|
| S1 | Type Certificate Data Sheet EASA.IM.R.121, issue 08, section "R44 II" | EASA | dimensions, rotor speeds, blade travel, datum | facts cited |
| S2 | R44 II Pilot's Operating Handbook, sections 1, 2, 4, 7, 8 | Robinson Helicopter Co. | three-view p. 1-3, rotor data p. 1-4, lamps p. 7-17, parking p. 8-7 | copyright: facts cited, nothing reproduced |
| S3 | R44 Maintenance Manual, chapters 16, 18, 23, 28, 30 | Robinson | three-views Fig. 16-1 and 16-4, levelling, blade paint Fig. 28-19 and 30-6 | as S2 |
| S4 | R44 Illustrated Parts Catalog, chapters 32, 33, 52, 53, 62, 64 | Robinson | doors, windshield, cowls, fins, hub, strut fairings, lamps | as S2 |
| S5 | R44 Raven II product page, pictures | Robinson | shapes and finishes; the paint schemes shown are not copied | as S2 |
| U1 | The Incomplete Guide to Airfoil Usage | UIUC | blade section | facts cited |

## 2. Overall

| fact | printed figure, source | mark |
|---|---|---|
| Length, nose to the end of the tail-rotor guard | "353 in./8.97 m", S3 Fig. 16-1; S2 p. 1-3 | obs |
| Length, rotors turning | "459 in./11.66 m OVERALL", S2 p. 1-3. S1 prints the same 11.66 m as fuselage length, which it is not | obs |
| Height, top of the rotor hub | "129 in. standard landing gear", S3 Fig. 16-1; S1 3.28 m | obs |
| Cabin roof above the ground | "72 in./1.83 m", S3 Fig. 16-1 | obs; the drawn crown reaches 1.83 m |
| Cabin width | "50.5 in./1.28 m", S3 Fig. 16-1 | obs; the drawn half-breadth reaches 0.637 m |
| Width over the skids | "86 in./2.18 m", S2 p. 1-3; the figure draws them 5 to 8 cm narrower: the printed value is used. Between the tube centres 2.114 m [inf: tube of 70 mm] | obs / inf |
| Outside of the port skid to the tip of the stabiliser | "90 in./2.28 m", S3 Fig. 16-4: the tip lies 45 in from the centre line on a machine that is centred between them [inf] | obs |
| Later symmetric stabiliser (not drawn) | "66 in./1.68 m", S3 Fig. 16-1 | obs |
| Datum | "100 in forward of main rotor centreline", S1 p. 14 | obs |
| Rotor centre behind the nose | 92 in, 2.337 m [inf: from printed figures alone. 459 in with the rotors turning and 353 in from the nose both end at the tail-rotor guard, so the disc reaches 459 - 353 = 106 in ahead of the nose; 198 in radius less 106 in] | inf |

## 3. Rotors

| fact | printed figure, source | mark |
|---|---|---|
| Main rotor | "Number of Blades 2", "Diameter 33 feet", "Free to teeter and cone, rigid inplane", S2 p. 1-4 | obs |
| Main blade chord | "10.0 inches inboard, 10.6 inches outboard", S2 p. 1-4; the step is drawn 84 in from the tip [inf: S3 Fig. 28-19] | obs / inf |
| Twist | "Blade Twist -6 Degrees", S2 p. 1-4 | obs |
| Section | "63-015", U1: symmetric, 15 % thick; drawn with the four-digit thickness form [inf] | obs |
| Sense | counter-clockwise seen from above: the trim tab of the aft blade is on its port edge, S3 Fig. 16-1 | obs (drawing) |
| Speed, power on | "404 (101 %) to 408 (102 %) rpm", S1 p. 13; the warm-up setting is 60 to 70 % (S2 p. 4-7), 240 rpm is used for a machine that idles [inf] | obs |
| Blade paint | upper side out to the tip: "36 in., 36 in., 36 in., 12 in.", with paint codes: white, yellow, white, yellow; yellow inboard of them; lower side black with a 12 in yellow tip, S3 Fig. 28-19 | obs |
| Tail rotor | two blades, "Diameter 58 inches", "Blade Chord 5.1 inches (constant)", no twist, S2 p. 1-4; on the port side (S3 Fig. 16-1) | obs |
| Tail blade paint | bands of "3.8 in.", the one at the tip "4.1 in.", white and black, S3 Fig. 30-6 | obs |
| Tail rotor speed | 5.95 x the main rotor [inf: product of the printed gears "11:57" and "31:27"] | inf |
| Sense of the tail rotor | clockwise seen from port, as on the other types [inf, medium confidence: one parts drawing, and the bare leading-edge strips on the maker's port photograph: on the aft edge of the upper blade, on the forward edge of the lower one] | inf |
| Blade travel | "12.5 deg +/- 0.5 deg total travel" collective, S1 p. 14; the model does not move the pitch | obs |
| At rest | two blades fore and aft (S2 p. 8-7 "Align rotor blades approximately fore and aft"), tips 0.22 m below the hub [inf: maker's broadside picture]; coning in flight 3 deg [inf: chosen] | obs / inf |
| Mast | drawn upright. The maker's levelling procedure and the slope of the tail cone put it about 3 deg forward on level ground [inf]; the head teeters, and a parked rotor stands level | inf |

## 4. Cabin, tail, gear

| fact | source | mark |
|---|---|---|
| Two windshield panes with a painted post that widens into a triangle over the landing lamps; screwed-on painted retainers | S4 Fig. 52-13, S5 | obs |
| Four front-hinged doors, a round lock at the sill, a small vent door low in front in each | S4 Fig. 52-1, 52-7, S5 | obs; places inf |
| Cooling louvres at the upper rear corners of the cowl, five slats a side; the rear face of the cowl is a closed panel with a hole for the tail pipe low on one side, a strip of panel below it | S3 Fig. 16-1, S4 Fig. 53-5, S5 | obs; port side and height of the pipe inf |
| Screened engine air inlet on the starboard side | S2 p. 7-3, S4 Fig. 53-1 | obs; place and size inf |
| Mast fairing with five short slots high on each side, pitot tube on its front edge | S3 Fig. 16-1, S5 | obs |
| Fins 0.19 m to starboard of the centre line, on a plate at the gearbox | S3 Fig. 16-1, 16-4, S4 Fig. 53-41 | side obs, offset inf |
| Which tail | two are flying: the one-sided stabiliser at the fin joint (drawn) and the later symmetric one under the tail cone. The serial number of the change was not found; the earlier one is on every R44 II delivered before it [inf: share of the fleet not sourced] | inf |
| Tail-rotor guard red and white, tail skid below the lower fin | S3 Fig. 23-3, S5 | obs; length of the bands inf |
| Rows of rivets on the riveted sheet: frames behind and below the doors, along the lower edges of the doors, above the doors, on cowl, tail cone, fins and mast fairing; drawn as straight rows with one pitch | S5 | obs; places and pitch inf |
| Skid tubes mat black, struts inside streamlined fairings in the body's paint, swellings on the belly over their roots | S3 Fig. 23-3, S4 Fig. 32-9, S5 | obs; sizes inf |
| Two fuel caps on the roof, one each side of the mast fairing; a dark flush panel on the roof, port side only (its purpose is not identified) | S3 Fig. 16-1, S5 | obs; places inf |

## 5. Lamps

Two landing lamps in the nose (S2 p. 7-17 "Two landing lights are installed in the nose at different vertical angles"); position lamps "on each side of the cabin and in the tail"; "A red anti-collision light is installed on the
tailcone" [obs; heights and stations inf]. No wing, so no strobes at the sides.

## 6. Not found, and what was drawn instead

| open | drawn |
|---|---|
| Side of the tail pipe | port, from one parts drawing [inf]; about one pipe diameter of panel below the pipe [inf: maker's side view and photograph] |
| Interior | four seats, shoulder belts from fittings on the door posts and at the rear bulkhead, a console with a dark pod of instruments, a T-bar cyclic between the front seats, one collective a seat, pedals; places and sizes by eye from S5 [inf] |
| Coning angle, chord of the fins, lengths of the antennas | chosen from the views [inf] |

## 7. Privacy

Nothing here comes from a single aircraft: no registration, operator, serial number or flight.

## 8. Panes of the far levels [inf]

L2 and L3 have opaque panes (`glass_far`). Their colour is set so that they are as light as the clear panes of L1, through which the lit cabin and the ground behind it show. Method (section 9 of `types/c172/FACTS.md`), drawn
with the app's own shaders: L1, and L2 with two base colours, from the front, the rear and the side quarter; the median and the mean of the pane pixels in linear light give the colour at which the levels agree (front 0.04, rear 0.08, side 0.07).
The mean of the three is used: 0.065, 0.062, 0.062.
