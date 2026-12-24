# Cessna 182: facts for the exterior model

**Drawn model: 182T (2001 on), wheel fairings on, lamp units in both wing leading edges.** The designator C182 covers every fixed-gear 182 since 1956. Since the 1972 model year the wing has the section drawn here; the
rear window, the tail that stands on a tapered cone and the general shape are older [inf, from the handbook of the 182Q]. The numbers a builder reads are in `params.py`, their evidence row by row in `facts.json`. Retrieved
2026-12-22.

- **obs** = printed in the source named; the figure is quoted. **inf** = derived or chosen; the method is given.
- How the tables of `params.py` that are tagged inf came about:
  - *control lines of the body* (`lines`): fair curves through a few design nodes, each a station, a value on a 5 mm step and a slope in half degrees (`lib/params.py`, `fair`). The nodes were chosen so that the curves lie on
    the side, plan and front views of P7 and on pictures of the type, which are kept in local files.
  - *outlines* (`drawn`: doors, windows, cowl joints, fin, rudder, tailplane, dorsal fin, wheel fairings, inlets): constructions with few numbers, written out in `params.py`: straight sides, corner radii, arcs, elliptical
    quarters, fair curves. Both doors are the printed openings; the cabin door hangs on the printed station of the door post, the baggage door begins 0.68 m behind it. No corner of an outline is a point read from a picture. How far they stay off: section 8.
  - *wing planform* (`wing_plan`): computed from printed figures (section 3); the moulded tip fills the rest of the printed span.
  - *fittings, control surfaces, struts and legs* (`place`): from printed arms, frames, ribs and lengths by simple rules of our own, written out in `params.py` (the rear cowl joint 50 mm ahead of the firewall, the elevator's tab from 0.21 to 0.87 of its span,
    the navigation antenna at 0.72 of the rudder's height, and so on); where there is no rule, chosen by eye on photographs and on the views, round values.
  The views, pictures and readings stay in gitignored directories and are not reproduced (docs/PLAN.md 6b (b)).
- Units: metres and degrees in `params.py`; the printed units here.

## 1. Sources

| id | title | issuer | gives | licence |
|---|---|---|---|---|
| T2 | Type Certificate Data Sheet 3A13, Rev. 72 (182 to T182T) | FAA | propeller, mean chord, control travels | US Government work |
| T5 | Type Certificate Data Sheet UK.TC.A.00062, Issue 2, 4 Dec 2025 (182S, 182T, T182T) | UK CAA | dimensions, tyres | facts cited |
| P7 | 182T NAV III GFC 700 Pilot's Operating Handbook (182TPHBUS) | Cessna | overall dimensions, equipment arms, systems text | copyright: facts cited, nothing reproduced |
| P8 | 182T NAV III Information Manual (182TPHAUS) | Cessna | propeller, door sizes | as P7 |
| P9 | 182Q Pilot's Operating Handbook | Cessna | ground attitude | as P7 |
| P13 | product pages of the 182T | Textron Aviation | shapes and counts, looked at only | copyright; paint schemes not copied |
| S1 | Model 172 Series Service Manual, 1977-1986 (D2065-3-13) | Cessna | wing rib stations | as P7 |
| N1 | NASA CR-3097 (1979), rotary balance data for a high-wing single | NASA / Bihrle Applied Research | proportions of the family's wing and tail | public use permitted (NTRS) |
| U1 | The Incomplete Guide to Airfoil Usage | UIUC | wing section | facts cited |
| G1 | Aircraft Tire Data Book, 6-2018, p. 7 | Goodyear | tyre sizes | facts cited |

## 2. Overall

| fact | printed figure, source | mark |
|---|---|---|
| Span over the strobe lights | "10.9728 m (36.00 ft.)", T5 p. 4; 36 ft 0 in, P7 Fig. 1-1 | obs |
| Length | "29'-0"", P7 Fig. 1-1 (the figure is drawn level); "8.84225 m (29.01 ft.)", T5 p. 4 | obs. Turned into the parked attitude the same shape is 8.98 m long [inf] |
| Height, parked | "2.54356 m (8.35 ft.)", T5 p. 13, for the T182T, the same airframe (the sheet prints only "Height") | figure obs; that it is the parked height of the 182T too is inf |
| Height, maximum | "2.8321 m (9.29 ft.)", T5 p. 4; 9 ft 4 in, P7 | obs; nose strut compressed. Not the height of a parked aircraft, and not used |
| Doors, openings (in) | "Cabin doors 32.00 36.50 41.00 38.50", "Baggage door 15.75 15.75 22.00 20.50" (width at the top, at the bottom, height in front, behind), P8 Fig. 6-6 | obs; the panels lap over them by 25 and 20 mm [inf]; rear door post at station 65.30, same figure |
| Weight | "STANDARD EMPTY WEIGHT: 1924 POUNDS", P7 p. v | obs; used for the flattening of the tyres only |
| Wing area | "Wing area is 174.0 square feet", P7 p. 1-4; "16.3045 m² (175.50 ft²)", T5 | obs; the first is used |
| Tail span | "11'-8"", P7 Fig. 1-1 | obs |
| Track | "9'-0"", P7 Fig. 1-1, with arrows on the outer edges of the tyres | label obs; 2.642 m between the centres is inf |
| Wheelbase | "Wheel base length is 66.5 inches", P7 p. 1-4 | obs |
| Propeller ground clearance | "Propeller ground clearance is 10.875 inches", P7 p. 1-4 | obs |
| Attitude at rest | "5° 40'", P9 p. 1-2, for the 182Q; "Normal ground attitude is shown with nose strut showing approximately 2 inches of strut", P7 p. 1-4 | obs; 5.7 deg for the 182T is inf |

## 3. Wing, tail, controls

| fact | printed figure, source | mark |
|---|---|---|
| Wing section | "NACA 2412", U1 (Cessna 182 1972-later) | obs |
| Wing chords | "58.8 inches; Leading edge of MAC 25.98 inches aft of datum", T2 p. 34; the 172's figures are 58.8 and 25.9 in | obs. The wing is taken to be the 172's [inf: same mean chord, area, break and tip rib], so its taper serves: "Root chord 25.02 (9.85), Tip chord 17.39 (6.85)" cm (in.) of a scale model, N1 Table I. Root 1.612 m, tip 1.121 m, 172.4 sq ft against the printed 174 |
| Incidence and twist | +1.5 deg from the root to the strut station, washout to -1.5 deg at the tip rib | inf, as the 172 |
| Dihedral | "Dihedral at 0.25 c along top surface, deg 1.7", N1 Table I | obs, for the model of the 172's wing. It is the slope of the upper side: the wing gets thinner outboard, so the quarter-chord line itself rises 1.7 deg to the strut station and 2.5 deg beyond it [inf] |
| Tail sections | root "NACA 0009", tip NACA 0006, N1 Table I, for the 172 | inf for the 182 |
| Wing rib stations (in) | "39.00, 57.12, 71.37, 85.87, 100.50, 118.00, 136.00, 154.00, 172.00, 190.00", S1 Fig. 1-2, for the 172 | inf for the 182 |
| Flaps | "single slot type", P7 p. 7-22; "Wing flaps Down 38° +0°, -1°", T2 p. 34; "mechanical stops at the 10° and 20° positions", P7 p. 7-22 | obs |
| Ailerons | "Ailerons Up 20° ± 2° Down 15° ± 2°", T2 p. 34 | obs |
| Elevator | "Elevator Up 28° ± 1° Down 21° ± 1°" relative to the stabiliser, T2 p. 34 | obs |
| Elevator tab, starboard only | "Elevator tab Up 24° ± 2° Down 15° ± 1°", T2 p. 34 | obs |
| Rudder | "Right: 27°13’ +0°, -1° Left: 27°13’ +0°,-1°" perpendicular to the hinge line, T2 p. 34; its top carries "a leading edge extension which contains a balance weight", P7 section 7 | obs |
| Corrugated skins on flaps, ailerons, elevators | "V type corrugated aluminum skin", P7 section 7 | obs; spacing 83-88 mm, height 4-5 mm [inf] |
| Flap tracks | two plates per side inside the cove, hidden while the flap is up | inf: general knowledge of slotted flaps on tracks |
| Structure | semimonocoque of "formed sheet metal bulkhead, stringer, and skin", P7 section 7 | obs: hence the rivet rows; their pitch and the frame stations are inf |

## 4. Power and gear

| fact | printed figure, source | mark |
|---|---|---|
| Propeller | "Number of Blades: 3", "Propeller Diameter: 79.0 inches", constant speed, P8 p. 1-5; "Pitch settings at 30 in. sta.: Low 14.9º, High 31.7º", T2 p. 33 | obs; drawn at the low pitch, where such a propeller goes when the engine stops [inf] |
| Height of the propeller's axis | 1.09 m in level axes: the height that leaves the printed ground clearance at 5.7 deg nose-up with 80 mm of sink, to 10 mm | inf |
| Engine speed | 2,300 rpm in cruise, 800 rpm idling (limit 2,400 rpm, T2) | inf, usual settings |
| Tyres | "Main Wheel Tire Size 6.00 x 6", "Nose Wheel Tire Size 5.00 x 5", T5 p. 7 | obs |
| 6.00-6 | outside diameter 17.5 / 16.8 in (largest / smallest), 6.3 in wide, static loaded radius 6.9 in, G1 (figures of its table) | obs |
| 5.00-5 | outside diameter 14.2 / 13.65 in, 4.95 in wide, static loaded radius 5.7 in, G1 (figures of its table) | obs |
| Tyre pressures | "Main Wheel (6.00-6, 6-Ply Rated Tire) 42.0 PSI", nose 49.0 PSI, P7 section 8 | obs |
| Axle heights, parked | main 0.206 m, nose 0.166 m: tyres flattened by 12 and 11 mm | inf, as on the 172 |
| Main gear | tubular spring steel (P7 section 7), "WHEEL ASSY CLEVELAND 40-75B 58.9" (arm in inches, item 32-01) | obs |
| Nose gear | arm -7.1 in; turns "approximately 11° each side of center" with the pedals and "up to 29° each side of center" with the brakes, P7 p. 7-21 | obs |
| Wheel fairings | "Wheel fairings are standard equipment for both the main wheels and nosewheel", P7 section 7 | presence obs, shape inf |
| Exhaust | a system on the left and one on the right (P7 equipment list, 78-01), each with a single tailpipe (P7 p. 7-39); two short pipes behind the cowl flaps | number obs, place and length inf |
| Cowl flaps | two, in the lower rear edge of the cowl; open while parked [inf: the handbook opens them on the ground] | presence obs, place and angle inf |
| Oil door | "a door located on the left center portion of the upper engine cowling", P7 section 7 | side obs, shape inf |

## 5. Lights and fittings

Position lamps "on the wing tips and stinger" (P7 p. 7-63), flashing beacon on top of the fin at arm 253.1 in, strobes at arm 40.4 in [arms obs, heights inf]. Landing, taxi and recognition lamps in both wing leading edges
on aircraft with the LED option (P7 section 7, item 33-06, arm 30.3 in); they sit well outboard of the strut [inf, P13]. Courtesy lamps under the wing at arm 61.7 in [obs]. Pitot and stall-warning opening on the port wing, cabin
air inlets in both leading edges at the root, a tank vent behind each strut [obs: P7 section 7]. Two VHF whips on the roof (arm 61.2 in), two flat antennas on the roof (one at arm 41.5 in), ELT whip on the tail cone (arm
152.4 in), a navigation antenna blade on each side of the fin, transponder blade (arm 86.5 in) and marker antenna (131.5 in) on the belly. "STATIC DISCHARGE WICKS, (SET OF 11)": two on each aileron and elevator, three on the
rudder [number obs, split inf]. Static ports on both sides of the fuselage. Shapes and all places without a printed arm: inf.

## 6. What makes it a 182 and not a 172

Three blades instead of two; the nose, spinner tip to firewall, 0.37 m longer, its cowl with a low rib along its top, two cowl flaps and two tailpipes; a cabin about 7 cm wider and a hull deeper at the firewall; a teardrop rear side window; a rear window that lies in the deck
instead of wrapping round the cabin; a tail cone that runs past the rudder's hinge to a tapered end, with the tailplane on its sides and the rudder above it; a long dorsal fin, a taller swept fin with a cap that reaches aft;
wheel fairings that taper to a square-cut tail.

## 7. What differs on other years of the designator (not drawn)

| item | older 182 |
|---|---|
| Propeller | two blades on many (T2 lists 82 in two-blade propellers for the 182S and older ones) |
| Fin, rear window | upright fin and no rear window on the first years [inf, general knowledge] |
| Lamps | landing lamp in the cowl nose on some years [inf] |

The card of the app says that the 182T is drawn.

## 8. Conflicts and how they were settled

| conflict | settled |
|---|---|
| Height 2.832 / 2.544 m | parked height; section 2 |
| Track 2.743 m (9 ft 0 in) | outer edges of the tyres; 2.642 m between the centres |
| Tailplane, fore and aft: the plan view of P7 has it about 0.10 m further forward than its side view | the side view is followed: P13 agrees with it |
| Propeller arm -47.5 in (P7 item 61-01, blades, hub and all) against a blade axis drawn about 2.5 in further forward | the drawn place, with P13 |
| Wing, fore and aft: it stands 7 to 8 cm further aft than in the plan view of P7 | the printed station of the leading edge of the mean chord is followed; that view also contradicts the side view of the same source |

How far the drawn lines stay off the views of P7, measured on the finished model:

| lines | distance |
|---|---|
| hull, side view | 1 to 2 cm; about 2 cm at the front end of the cowl's top, about 3 cm under the cowl just ahead of the firewall, about 4 cm at the rounded lower end of the tail cone (the keel line lies inside the view) |
| doors, windows, dorsal fin, fin and rudder, side view | within about 1 to 2 cm |
| wing and tailplane, front view | 3 to 4 cm higher than drawn |
| wing, plan view | 7 to 8 cm further aft, see above |
| tailplane, plan view | 9 to 11 cm further aft, see above |
| wheel fairings | higher than drawn: the legs of the model are loaded |

## 9. Privacy

Nothing here comes from a single aircraft: no registration, operator, serial number or flight.

## 10. Panes of the far levels [inf]

L2 and L3 have opaque panes (`glass_far`), whose colour is to be as light as the clear panes of L1 with the lit cabin behind them. Method: L1 and L2 drawn from 0.77 times the distance of their switch, from the front and
from the rear quarter; the light (linear) of the pixels that lie inside a pane in both levels. With the C172's colour (0.088 / 0.089 / 0.090) the panes of L2 have 0.92 of the light of L1 in front and 1.30 in the rear, where L1 is very dark (0.037, L2 0.048); a colour
that is right for one of them is wrong for the other, so it stays.
