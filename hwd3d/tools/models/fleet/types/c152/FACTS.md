# Cessna 152: facts for the exterior model

**Drawn model: 152 (1978-85), conical camber wing tips and strobe lights, two lamps in the cowl's nose, two roof windows, bare wheels.** It also stands for the C150: the last 150 (150M) is 5 cm shorter, with the same span,
tail, cabin and wheel stations; older 150s look different (section 7). The numbers a builder reads are in `params.py`, their evidence row by row in `facts.json`. Retrieved 2026-12-22.

- **obs** = printed in the source named; the figure is quoted. **inf** = derived or chosen; the method is given.
- How the tables of `params.py` that are tagged inf came about:
  - *control lines of the body* (`lines`): fair curves through a few design nodes, each a station, a value and a slope in half degrees (`lib/params.py`, `fair`), chosen so that the curves lie on the views of P10 and P11, which
    are kept in local files. The crease at the foot of the rear window is no node but the meeting point of two straight lines, the slope of the window and the top of the tail cone. Section 8 gives the distances from the views.
  - *outlines* (`drawn`: door, windows, cowl joint, fin, rudder foot, tailplane (each edge a place at 0.70 m span and a sweep in half degrees, the hinge line at 61 % of the chord there), dorsal strip, inlets): constructions with few numbers, written out in `params.py`: straight sides, corner radii, arcs. The door is the printed
    opening on the printed station of the door post. No corner of an outline is a point read from a picture.
  - *wing planform* (`wing_plan`): breaks of our own: the strut at 2.15 m, the tip rib 0.15 m inside half the printed span with standard tips; the moulded tip and its strobe fill the rest of the printed span. The root chord follows from the printed area. The quarter-chord line lies 0.570 m ahead of the printed door post, a figure of our own on a 10 mm lattice: there the nose of the root section just touches our own windshield line.
  - *fittings, control surfaces, struts and legs* (`place`): printed equipment arms where there are any, otherwise estimated from the views and rounded.
  The views and readings stay in gitignored directories and are not reproduced (docs/PLAN.md 6b (b)).
- The two views are small scans (about 1 inch on the aircraft per pixel): this model is good to about 4 cm, the C172 and C182 to about 3 cm.
- Units: metres and degrees in `params.py`; the printed units here.

## 1. Sources

| id | title | issuer | gives | licence |
|---|---|---|---|---|
| T3 | Type Certificate Data Sheet 3A19, Rev. 50 (150, 152) | FAA | propeller, control travels, two frame stations | US Government work |
| P10 | 152 Pilot's Operating Handbook, 1 July 1979 | Cessna | overall dimensions, door, equipment arms, systems text | copyright: facts cited, nothing reproduced |
| P11 | 150M Pilot's Operating Handbook | Cessna | ground attitude, nose tyre, the same airframe a year earlier | as P10 |
| N1 | NASA CR-3097 (1979), rotary balance data for a high-wing single | NASA / Bihrle Applied Research | tail sections of the family | public use permitted (NTRS) |
| U1 | The Incomplete Guide to Airfoil Usage | UIUC | wing sections | facts cited |
| G1 | Aircraft Tire Data Book, 6-2018, p. 7 | Goodyear | tyre sizes | facts cited |

## 2. Overall

| fact | printed figure, source | mark |
|---|---|---|
| Length | "24'-1"", P10 Fig. 1-1, measured along the ground line | obs |
| Span | "33'-4"", P10 Fig. 1-1, with conical camber wing tips and strobe lights; "32' - 8 1/2"" with standard tips | obs |
| Height, maximum | "8'-6" MAX.", P10 Fig. 1-1: "Maximum height shown with nose gear depressed" | obs; not the height of a parked aircraft, and not used |
| Height, parked | 2.40 m | inf: section 8 |
| Door opening (in) | "31" 33 1/4" 31 1/2" 31"" (width at the top, at the bottom, height in front, behind), P10 Fig. 6-5 | obs; the panel laps over it by 12 mm [inf]; rear door post at station 56.0, same figure |
| Wing area | "Wing area is 159 1/2 square feet", P10 p. 1-2 | obs |
| Tail span | "10'-0"", P10 Fig. 1-1 | obs |
| Track, at the tyre centres | "7'-7 1/4"", P10 Fig. 1-1 | obs |
| Wheelbase | "Wheel base length is 58"", P10 p. 1-2 | obs |
| Propeller ground clearance | "Propeller ground clearance is 12"", P10 p. 1-2 | obs |
| Attitude at rest | "3 3/4°", P11 Fig. 1-1, for the 150M | obs there, inf for the 152 |

## 3. Wing, tail, controls

| fact | printed figure, source | mark |
|---|---|---|
| Wing sections | root "NACA 2412", tip "NACA 0012", U1 | obs |
| Planform | constant chord out to the strut at 2.15 m, then a straight taper to the tip rib at 4.835 m (why there: list at the top); root chord 1.62 m from the printed area with a taper of 0.70 | inf |
| Dihedral, twist | 1 deg; 1 deg of washout outboard of the strut | inf: front views, about 0.9 deg; the twist is a guess |
| Flaps | single-slot; "Wing flaps Down 0° -30° ±2°", T3 p. 12; "mechanical stops at the 10° and 20° positions", P10 p. 7-10 | obs |
| Ailerons | "Ailerons Up 20° ± 2° Down 15° ± 1°", measured from 1 deg of droop, T3 p. 12 | obs; the droop is not drawn |
| Elevator | "Elevator Up 25° ±1° Down 18° ±1°", T3 p. 12 | obs |
| Elevator tab, starboard only | "Elevator tab Up 10° ±1° Down 20° ±1°", T3 p. 12 | obs |
| Rudder | "Rudder Right 23° +0°, -2° Left 23° +0°, -2°" perpendicular to the hinge line, T3 p. 12 | obs |
| Tail sections | root "NACA 0009", tip NACA 0006, N1 Table I, for the 172 | inf for the 152 |
| Corrugated skins | ailerons and flaps of "V" type corrugated aluminum skin, P10 section 7 | obs; spacing and height inf |
| Elevator skins | "left and right wrap-around skin panels, and a formed trailing edge skin", P10 section 7 | obs: smooth; the rivet rows along the ribs inf |
| Frame stations | "Stations +94.63 and +132.94 on left side of tailcone", T3 p. 11 (levelling screws) | obs; the other rivet rows inf |
| Structure | semimonocoque of formed sheet metal bulkhead, stringer, and skin, P10 section 7 | obs: hence the rivet rows; their pitch is inf |

## 4. Power and gear

| fact | printed figure, source | mark |
|---|---|---|
| Propeller | "Propeller Diameter, Maximum: 69 inches", "Propeller Type: Fixed pitch", "Number of Blades: 2", P10 p. 1-3; McCauley 1A103/TCM at -36.5 in, T3 p. 11 | obs |
| Propeller pitch | designation "1A103/TCM6958", P10 p. 1-3: 69 in of diameter and 58 in of pitch | the designation obs, the reading of its digits inf |
| Engine speed | 2,350 rpm in cruise, 800 rpm idling (limit 2,550 rpm, T3) | inf, usual settings |
| Tyres | main "6.00X6 MAIN", arm "47.1" in, P10 equipment list; nose "5.00-5", P11 section 8 | obs; the nose tyre for the 150M |
| 6.00-6 | outside diameter 17.5 / 16.8 in (largest / smallest), 6.3 in wide, G1 | obs |
| 5.00-5 | outside diameter 14.2 / 13.65 in, 4.95 in wide, G1 | obs |
| Main gear | tubular spring-steel struts; a hydraulically actuated disc-type brake on the inboard side of each wheel, P10 section 7 | obs |
| Wheel fairings | "The landing gear may be equipped with wheel fairings", P10 section 7 | optional [obs]; drawn without them, as many aircraft used for training fly [inf] |
| Nose gear | turns "approximately 8.5° each side of center" with the pedals and "up to 30° each side of center" with the brakes, P10 p. 7-9 | obs |
| Exhaust | a muffler and one tailpipe on the underside of the engine, P10 section 7 | number obs, place inf (photographs) |

## 5. Lights and fittings

Position lamps "on the wing tips and top of the rudder", "a single or dual landing/taxi light mounted in the cowling nose cap, a flashing beacon located on top of the vertical fin, and a strobe light installed on each wing tip"
(P10 p. 7-25) [obs]; two nose lamps side by side under the spinner with the black air filter below them, as the front view of the 150M shows; a photograph of a 152 has a lamp and a dark opening in the same places [inf for the 152]. "Two additional fixed windows may be installed in the cabin top"
(P10 p. 7-15), and both plan views show them [obs]. Recessed door handles near the rear edge of each door. Heated pitot tube under the port wing, static port on the lower port side of the forward fuselage (P10 p. 7-27)
[obs]. Two VHF whips on the roof (arm 55.9 in), a short whip of the locator transmitter behind the rear window (arm 101.3 in), V antenna at the fin top, tank vent behind the port strut, refuelling steps and handles (arm 9.9 in). The wing tips are closed and painted; the position lamp and the strobe stand one behind the other on their outer edge, at about a quarter and a third of the chord (photographs) [inf]. The leading edge of the tip runs level into that edge, which then sinks
to the lower skin [inf]. Shapes and all places without a printed arm: inf. Not drawn: the small ground-adjustable tab at the foot of the rudder.

## 6. What makes it a 152 and not a 172

0.8 m shorter as it stands and 0.84 m less span; a cabin for two with one side window a side; a rear window that wraps round the cabin and reaches forward under the wing's trailing edge; roof windows; the flaps begin beside the narrowing
cabin; lamps in the cowl's nose, none in the wing; a straight dorsal strip that meets the fin at a kink; bare wheels.

## 7. What differs on other years of the designators (not drawn)

| item | 150 |
|---|---|
| 150M (last 150) | 23 ft 11 in long, another cowl, flaps to 40 deg |
| 150 before 1966 | upright fin; before 1964 no rear window [inf, general knowledge] |

The card of the app says that the 152 is drawn.

## 8. The two side views, and how high the aircraft stands

The side view of P11 (150M) is clearer than that of P10, but it is squeezed: by the scale of its length the propeller is 1.65 m across instead of the printed 1.753 m, and the door 0.76 m high instead of 0.81 m. Its heights
are therefore multiplied by 1.063 [inf]. The heights then agree with those of P10, whose propeller circle comes out right: tail-cone top 1.39 against 1.37 m, propeller axis 1.08 and 1.08 m, fin top 2.70 and 2.71 m (level, above
the main-tyre contact). Three printed figures then fit together: the propeller clearance of 12 in at 3 3/4 deg nose-up with 35 mm of settling, and the maximum height of 8 ft 6 in, which this shape has when the nose strut is
compressed to 1.5 deg. Parked it is 2.40 m high.

Lengthwise the two views and the printed figures differ a little as well: with the printed wheelbase as the scale the aircraft of the views is 7.40 m long along the ground, 1 % more than the printed 24 ft 1 in. The printed arms
(wheels, doors, propeller) and the printed length are both kept: the tail group stands 60 mm further forward than on the views [inf].

The shape was then compared with five photographs of 152s (local, not reproduced), one of them square from the side in flight: tail group, dorsal strip, rear window, roof and belly lie within about 3 cm of it, with the scale
taken from the tyres and the overall length. The photographs also gave the slope of the cowl's joint, the one wide outlet lip ahead of the nose
strut, the place of the tailpipe, how far the cooling inlets reach round the corner of the nose bowl, the size of the rudder's horn balance and the place of the V antenna on the fin cap [inf].

Measured distance of the finished lines from the views: about 3 cm at wing and windshield (the rear edge of the windshield 4 to 5 cm), 2 to 4 cm along the cowl, where the two handbooks show different cowls, and 1 to 2 cm along the rest of the
hull. Fin, rudder and tailplane stand 6 to 8 cm further forward than drawn, for the reason given above. In the very small plan view of the 152 the trailing edge of the tailplane is up to about 15 cm off; that scan is about 3 % too long by its
own wing chord. From the front wing, struts and hull lie within 2 to 3 cm, the tailplane stands 3 to 4 cm higher.

## 9. Privacy

Nothing here comes from a single aircraft: no registration, operator, serial number or flight.

## 10. Panes of the far levels [inf]

L2 and L3 have opaque panes (`glass_far`), whose colour is to be as light as the clear panes of L1 with the lit cabin behind them. Method: L1 and L2 drawn from 0.77 times the distance of their switch, from the front and
from the rear quarter; the light (linear) of the pixels that lie inside a pane in both levels. With the C172's colour (0.088 / 0.089 / 0.090) the panes of L2 had 0.82 (front) and 0.77 (rear) of the light of L1: the cabin of the 152 has more glass and is lighter.
The colour is therefore 0.110, by the slope found on the C172 (0.02 left 35 % of the light, 0.088 all of it).
