# Cirrus SR22: facts for the exterior model

**Drawn model: SR22, fifth and sixth generation (2013-2023 shape), three-blade propeller, wheel fairings, ice-protection panels on the leading edges.** The designators SR22 and S22T share the airframe: length, span and
height of both are the same in the FAA's aircraft characteristics table; the turbocharged SR22T has small extra intakes on the lower cowl, which are not drawn. The numbers a builder reads are in `params.py`, their evidence
row by row in `facts.json`. Retrieved 2026-12-22.

- **obs** = printed in the source named; the figure is quoted. **inf** = derived or chosen; the method is given.
- Tables tagged inf: *control lines* (`lines`) are cubics through a few design nodes, chosen by a search so that they lie on the maker's figures; *outlines* (`drawn`) are straight sides through points of our own choice with
  slopes in half degrees, radii, ellipses and one arc, written out in `params.py`; the *wing* (`wing_plan`) follows from printed figures; *fittings* (`place`) are single estimated positions. How each was made: section 8.
  The readings used for comparison, the drawings and the photographs stay in gitignored directories and are not reproduced (docs/PLAN.md 6b (b)).
- Units: metres and degrees in `params.py`; the printed units here. Axes: x = fuselage station and z = water line as the maker counts them.

## 1. Sources

| id | title | issuer | gives | licence |
|---|---|---|---|---|
| C1 | Type Certificate Data Sheet A00009CH, Rev. 25, 26 Dec 2025 (SR20, SR22, SR22T) | FAA | control travels, flap settings, propellers, datum | US Government work |
| C2 | Type Certificate Data Sheet UK.TC.A.00125, Issue 1, 28 Oct 2024 | UK CAA | dimensions, tyres, propellers | facts cited |
| C3 | SR22T Airplane Flight Manual P/N 44767-001, 1 Aug 2023 | Cirrus | three-view, side view with stations, cabin sizes, systems | copyright: facts cited, nothing reproduced |
| C4 | SR22 POH / AFM P/N 13772-001, Reissue A | Cirrus | plan and side view with rulers, description | as C3 |
| C5 | SR Series pages and brochure of the maker | Cirrus | shapes, counts, finishes | looked at only; no paint scheme copied |
| C6 | "Cirrus SR22 G3: New set of wings", Jan 2008; "Cirrus SR22", May 2001 | AOPA | what changed with the third generation; the cuffed leading edge | facts cited |
| G1 | Aircraft Tire Data Book, 6-2018 | Goodyear | tyre sizes | facts cited |

## 2. Overall

| fact | printed figure, source | mark |
|---|---|---|
| Length | "Length 7.92 m (26.0 ft)", C2 p. 13 | obs; of the level airframe |
| Span | "Span 11.67 m (38.3 ft)", C2 p. 13, lights included | obs |
| Height | "Height 2.71 m (8.90 ft)", C2 p. 13 | obs; the level figure of C3 measures 2.92 m at the same place, so this is the aircraft on its loaded gear [inf] |
| Wing area | "13.46 m2 (144.90 ft2)", C2 p. 13 | obs |
| Mean chord | "MAC 47.7"" at butt line 87.7, leading edge at station 133.1, C4 p. 6-4 | obs. The place of its leading edge is used: the drawn leading edge runs through it. The length is not: the printed area over the printed span asks for a wider wing (section 8) |
| Tailplane | "RBL 77.3" on both sides, C4 p. 6-4: 154.6 in | obs |
| Track | "9.1 ft", C3 Fig. 1-1; the same figure still draws the wheels of the older gear at 10.5 ft | obs; the label is followed, a head-on photograph scales to 9.0 ft |
| Main axle | "FS 157.5", C4 p. 6-4 | obs |
| Wheelbase | 2.10 m | inf: 81.7 and 83.1 in drawn in two figures |
| Datum | station 0 lies 100 in ahead of the firewall, C1 | obs |
| Attitude at rest | 1.3 deg nose-up, 9 cm lower than the level drawing | inf: slope of the drawn ground line of C4; the drop follows from the printed height |
| Weight | "2250 lb (1021 Kg)" standard empty weight, C4 section 1 | obs; used for the flattening of the tyres only |

## 3. Wing, tail, controls

| fact | printed figure, source | mark |
|---|---|---|
| Leading edge | "unusual leading-edge cuff on the outboard sections of the wing", C6 (2001): the outer panel's leading edge stands 30 mm further forward from 3.30 m on | cuff obs, sizes inf |
| Dihedral | larger from the third generation on, C6 (2008) | obs that it changed; 5.5 deg inf |
| Section | not published | inf: a cambered 16 % to 12 % section stands in |
| Flaps | "Up 0+/-0.5 Down 50% 16 +/- 0.5 Down 100% 35.5 +/-0.5", C1 p. 6 (serial 3915 on); single-slotted, three hinge points | obs |
| Flap brackets | three flat triangular plates a side below the wing | number obs, places inf |
| Ailerons | "Up 12.5 +/- 1.0 Down 12.5 +/- 1.0", C1 p. 6 | obs |
| Elevator | "Up 25.0 +0/-1.0 Down 15 +/- 1.0", C1 p. 6; two halves | obs |
| Rudder | "Right 20.0 +/- 1.0 Left 20.0 +/- 1.0", C1 p. 6 | obs |
| Tabs | small fixed tabs on rudder and starboard elevator, C4 p. 7-14; trimming moves the surfaces by springs | obs, places inf |

## 4. Power and gear

| fact | printed figure, source | mark |
|---|---|---|
| Propeller | "Maximum Diameter: 78 inches", "Number of Blades: 3", C1 p. 5 (constant speed; composite blades drawn) | obs. The four-blade propeller of the maker's present pictures belongs to 2026 |
| Clearance | "Prop ground clearance at 3400 lb - 7 inches (18 cm)", C4 p. 1-4 | obs for the first two generations; the third stands about 2 in taller (C6), so 9-10 in here [inf] |
| Main tyres | "15 x 6.00 x 6 tubeless tires", C3 p. 8-12; outside 15.2 / 14.55 in (largest / smallest), static loaded radius 6.1 in, G1 | obs |
| Nose tyre | "5.00 x 5", C3 p. 8-12; outside 14.2 / 13.65 in, 4.95 in wide, static loaded radius 5.7 in, G1 | obs |
| Pressures | "Inflate nose tire to 30 - 35 psi (207 - 241 kPa) and main wheel tires to 60 - 65 psi (414 - 448kPa).", C3 section 8 | obs |
| Nose wheel | free castoring, "approximately 216 degrees (108 degrees either side of center)", C4 p. 7-34 | obs; drawn trailing at up to 12 deg [inf] |
| Main legs | one-piece composite struts without oleos, C4 p. 7-34 | obs, shape inf |
| Exhaust | two mufflers, pipes "exiting through the lower cowling", C4 p. 7-43, under two bulges of the cowl | number obs, shape inf |

## 5. Lights and fittings

One landing light behind a clear cover in the lower cowl (C4 p. 7-74) [obs; size and place inf], drawn as two upright panels of eight small lamps; the app's two landing lights shine from there. Position and strobe lights in
each wing tip and recognition lights in the tip's leading edge (C4 p. 7-74, C6) [obs]; drawn as one long clear cover over a bright tray, a row of white lamps inboard, a wall, then the coloured lamp and the strobe [inf]. The
handbook names "standard wing tip navigation lights" and no light at the tail (C4 p. 7-74) [obs], so the white rear light is drawn as a small lamp at the rear end of each wing tip and the app lights both [inf: shape and place].
One round ice-inspection lamp a side behind
the firewall (C3 p. 4-7) [obs]. Porous metal panels on the leading edges of wing, tailplane and fin (C3 p. 4-36, optional equipment) [obs that they exist; drawn with them]. A half-moon strake ahead of each wing root, a stall strip on each inner
leading edge, an L-shaped pitot under the port wing, V antenna at the fin top, whip and two flat antennas on the roof, blades on the belly, a boarding step behind each wing, a parachute cover on the crown and one baggage door on the port side
[obs that they exist: C3, C4, C5; sizes and places inf]. Static wicks on ailerons, elevators, rudder and wing tips (C3 section 4, preflight inspection) [obs]; number not stated: two on each aileron and elevator, one on the rudder and one
on each wing tip drawn [inf]. A pair of small upright antennas on the roof and a grab handle over each rear window (C5) [obs; sizes and places inf].

## 6. Doors and windows

Two large doors hinged in front that reach far over the roof; openings 32.0 in wide and 33.3 in high, the baggage door 20.5 x 20.0 in (C3 Fig. 1-2) [obs]. The door leaf is drawn as high as the opening from its sill to the roof; it is wider than 32.0 in, because its edges lean and
the leaf covers the frame [inf]. One-piece windshield, a window in each door and a pointed one behind it. Outlines constructed (`drawn`).

## 7. What differs on other years of the designator (not drawn)

Before serial 3915: 32 deg of flap (C1) [obs]. First two generations: lower gear (C6) and a track drawn at 10.5 ft (C3) [obs], no long lens in the wing tips [inf, from pictures]. Now: a four-blade propeller is offered (C5) [obs]. The card
of the app says which model is drawn.

## 8. How far the drawn shape stays off the maker's figures

**How the shape was made.** The control lines of the body were fitted: a search moved a few design nodes until the curves lay on the side view of C3 and the plan view of C4. The outlines of doors, windows, fin, rudder and
tailplane were first fitted to the same figures as straight sides with slopes. On 2026-12-23 they were set out again: every side of fin, rudder, tailplane, doors and cabin windows runs through a point whose station lies on a 50 mm step, with a slope in half degrees; the baggage door and the cover of the parachute are straight sides set by eye on 5 mm steps, the oil and power hatches boxes from a middle and two sizes. That moves
most edges by less than 10 mm from the fitted ones (the table names the others), so they still show what the figures show, within their line width, but the numbers in `params.py` are ours. The wing was set out from printed figures: the leading edge of the mean
chord, area and span; its sweeps and the cuff's step were chosen by eye.

Distances of the fitted shape from the figures (scales from the printed stations; their lines are 5 to 15 mm wide at full size), and the change of the present shape against the fitted one, computed from both sets of numbers
[inf]:

| line | fitted shape to the figures | present shape to the fitted one |
|---|---|---|
| crown, keel, half breadth behind the nose bowl | within 6, 9 and 4 mm; the keel up to 65 mm lower than drawn just ahead of the firewall, where the figure shows the lip of the cooling-air outlet and the model a smooth belly between two exhaust bulges | same |
| wing, leading and trailing edge | within 5 and 19 mm | within 10 mm |
| fin edges | within 12 mm | within 3 mm |
| dorsal fin | within 19 mm | within 15 mm; its front runs out of the roof in a curve, without a corner |
| doors, cabin windows, tailplane | not stated | doors within 5 mm, windows within 2 mm, tailplane within 6 mm; the baggage door has kept its first numbers |
| lower edge of the windshield | not stated | up to 35 mm further forward in the middle, into the valley between deck and dome; 12 mm narrower a side |
| lower edge of the rudder's foot | not stated | up to 20 mm higher, so that it turns freely in the open end of the tail cone |
| track | the printed label (9.1 ft) is followed, not the drawn wheels | same |

The printed area is met within 0.05 m2. The printed length of the mean chord (47.7 in) would need a wing about 3 % narrower than the figure and the printed area, so it is not used.

The nose bowl, the cheeks over the inlets, the moulded wing tip and the wheel fairings follow photographs of C5 by eye.

## 9. Panes of the far levels [inf]

`glass_far` in `params.py`: the colour of the opaque panes in L2 and L3, measured on this type: base colour (0.060, 0.061, 0.063), the best match of L2 with L1 at 104 m from ahead, behind and the sunlit side. On the shaded side no colour fits; the far panes are too dark there.

## 10. Privacy

No registration, owner, operator, date or place of an aircraft in a photograph is recorded here or in any file of this directory.
