# Bell 206: facts for the exterior model

**Drawn model: 206B-3 JetRanger III on the standard low skids.** The designator B06 also covers the 206A, 206B and B-2, which have the same cabin, cowl and boom within the accuracy used here [inf], and the longer 206L LongRanger,
which has not (longer cabin, larger rotor, end plates on the stabiliser): it is not drawn. The numbers a builder reads are in `params.py`, their evidence row by row in `facts.json`. Retrieved 2026-12-22.

- **obs** = printed in the source named; the figure is quoted. **inf** = derived or chosen; the method is given.
- Everything is given in parked axes: x = metres behind the nose tip (the pitot tube stands ahead of it), y = butt line (+ starboard), z = metres above the ground.
- The tables of `params.py` that are tagged inf are drawn, not read, in the way described in `types/r44/FACTS.md`: control lines from power laws and straight slopes with parabolic blends, outlines from straight sides with
  corner radii, fittings by eye rounded to 5 mm. The lines lie within 11 mm of the outline measured on S1; that scan itself is not to one scale (2 % in length, 2 cm in height), so printed dimensions come first where there are any.
  The measured outline, the drawings and the photographs stay in gitignored directories and are not reproduced (docs/PLAN.md 6b (b)).

## 1. Sources

| id | title | issuer | gives | licence |
|---|---|---|---|---|
| S1 | 206B-3 Product Specifications, April 2004, p. 1 (dimensions), pp. 6-9 (equipment), scheme sheet | Bell Helicopter Textron | dimensioned three-view, gears, standard lamps, blade paint | copyright: facts cited, nothing reproduced; the three scheme drawings are not copied |
| T1 | Type Certificate Data Sheet EASA.IM.R.512, issue 4 | EASA | dimensions, rotor limits, datum | facts cited |
| T2 | Type Certificate Data Sheet EASA.R.140, issue 03 (AB206, licence built) | EASA | cabin width | facts cited |
| N1 | NASA TP-2420, June 1985 (an improved version of the OH-58, the same airframe family) | NASA Langley | mast tilt, mast place | US Government work |
| P1 | photographs of the TH-57, the US Navy's training version (four pictures) | US Navy / DVIDS | shapes, small parts, blade stripes | public domain |
| W1 | "Bell Model 206A JetRanger" | thisdayinaviation.com | senses of rotation, chord, twist, fin offset of the 206A | secondary, facts cited |
| U1 | The Incomplete Guide to Airfoil Usage | UIUC | blade section | facts cited |

## 2. Overall

S1 prints feet to one decimal, without words beside most of the figures; they are quoted as printed.

| fact | printed figure, source | mark |
|---|---|---|
| Length, nose to the end of the tail skid | "31.2" ft, S1; "Length: 9.50 m", T1 | obs |
| Length, rotors turning | "39.1" ft, S1 | obs |
| Height to the top of the hub, standard skids | "9.5" ft, S1 (DIM D) | obs |
| Tip of the upper fin above the ground | "8.3" ft, S1. T1's "Height: 2.54 m" is this one | obs |
| Cabin width | "Width: 1.32 m", T2 | obs |
| Cabin roof to belly | "4.3" ft, S1; belly above the ground "1.0" ft (DIM A) | obs |
| Skids | "6.4" ft wide outside (DIM C), "8.3" ft long (DIM B), beginning "3.7" ft behind the nose; cross tubes "6.0" and "10.5" ft behind the nose, S1. T1 prints a width of 1.92 m, 3 cm less | obs; 1.88 m between the tube centres inf |
| Fins | "6.5" ft from tip to tip, "1.6" ft above the ground, S1; the fin is "offset 4° to the right to unload the tail rotor" (W1, 206A) | obs; the side of the boom (starboard) S1, P1 |
| Stabiliser | leading edge "21.4", half span "3.2" and chord "1.5" ft, S1 | obs; the scan draws the half span shorter than the figure: the figure is used |

## 3. Rotors

| fact | printed figure, source | mark |
|---|---|---|
| Main rotor | "Diameter: 10.16 m", T1; "two-bladed, see-saw" with an underslung feathering axis, S1 p. 6 | obs |
| Blade | chord "1.1" ft, S1; "1 foot, 1.0 inches (0.330 meter)", W1: drawn with 0.330 m; twist "-10°" (W1); section "NACA 0012 mod (11.3 %)", U1 | obs, chord and twist for the 206A |
| Sense | counter-clockwise seen from above, W1; trim tab on the port edge of the aft blade, S1 | obs |
| Speed | "100% Nr (394 rpm)", T1 | obs |
| Paint | "black top", "white bottom", S1 p. 6 (standard scheme) | obs |
| Tail rotor | "Tail rotor diameter 1.65 m" (T1), chord "0.4" ft (S1; drawn with 0.129 m), two blades, port side, clockwise seen from port (W1) | obs |
| Tail rotor speed | 6.47 x the main rotor: 2,550 rpm of the 206A (W1); the printed 2.3:1 gear of S1 gives 2,616 rpm | inf (choice) |
| At rest | two blades fore and aft; tips about 8 cm below the hub, coning in flight 2.5 deg | inf |

## 4. Cabin, cowl, boom

| fact | source | mark |
|---|---|---|
| Two windshield panes with a painted post, a chin window on each side of a centre panel, a tinted window in the roof over each front seat | S1, P1 | obs |
| Four doors hinged at the front, sliding lower panes in blue tinted acrylic, a rain gutter over the doors, baggage door on the port side with four latches | S1 pp. 1 and 6, P1 | obs; places from the side view inf |
| Pylon with a rim that curls out in front and runs level into the top of the engine cowl; the cowl begins with a raked lip on each side that stands off the pylon (the air inlets), a slot and a small port behind the lip, five screened windows a side and a louvre, two exhaust stacks that lean out and aft | S1, P1 | obs; places inf: read through a camera fitted to one broadside picture, good to about 2 cm |
| Bowed cross tubes, white or body-coloured gear on P1 | P1 | obs; the model paints the gear with the hull |
| Mast bare, light hub, two pitch links beside the mast, no cap | P1 | obs |
| Flat-sided boom with the cover of the tail-rotor shaft on top, pointed fairing behind the gearbox, thin tail skid with its end turned up | S1, P1 | obs |

## 5. Lamps

"two 250 watt" landing lamps (S1 p. 7), drawn behind one oval cover in the panel between the chin windows as the front view of S1 has it [place inf]. Position lamps red, green and white are fitted (S1 p. 7); drawn on the tips of the
stabiliser and at the end of the gearbox cone [inf: no source opened shows the places]. "Anti-collision strobe" (S1 p. 7) on the tip of the upper fin (P1), drawn red [colour inf].

## 6. Conflicts and how they were settled

| conflict | settled |
|---|---|
| Mast: S1 prints "8.8" ft from the nose in the side view and draws it at 9.4 ft | 2.87 m (9.4 ft). The printed figure closes with the stabiliser (8.8 + 12.6 = 21.4 ft), so it is probably measured in the airframe's own level frame at the hub: N1 gives a mast tilted 5 deg forward in that frame, and the machine stands 4 to 5 deg nose up on its skids [inf]. P1 broadside supports 2.87 m |
| Mast tilt | vertical on the ground (5 deg forward tilt against 4 to 5 deg nose-up stance) [inf] |
| Length 9.51 / 9.50 / 9.57 m | the first; the drawn skid tube ends at 9.50 m |

## 7. Not found, and what was drawn instead

The interior (panel, pedestal, seats, the box of the control column behind the front seats) is by eye from P1 and general knowledge of the type [inf]. Rotor speed at ground idle and coning angle are chosen [inf].

## 8. Privacy

Nothing here comes from a single aircraft: no registration, operator, serial number or flight.

## 9. Panes of the far levels [inf]

L2 and L3 have opaque panes (`glass_far`). Their colour is set so that they are as light as the clear panes of L1, through which the lit cabin and the ground behind it show. Method (section 9 of `types/c172/FACTS.md`), drawn
with the app's own shaders: L1, and L2 with two base colours, from the front, the rear and the side quarter; the median and the mean of the pane pixels in linear light give the colour at which the levels agree (front 0.05, rear 0.05, side 0.06).
The mean of the three is used: 0.050, 0.051, 0.055.
