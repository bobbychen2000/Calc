# Cessna 172: facts for the exterior model

**Drawn model: 172S (1998 on), wheel fairings on, two-lamp units in both wing leading edges.** The designator C172 covers every 172 since 1956; the wing, cabin, tail and stations are the same
within the accuracy used here [inf, from the handbooks of the 172N, 172R and 172S]. The numbers a builder reads are in `params.py`, their evidence row by row in `facts.json`. Retrieved 2026-12-22.

- **obs** = printed in the source named; the figure is quoted. **inf** = derived or chosen; the method is given.
- How the tables of `params.py` that are tagged inf came about:
  - *control lines of the body* (`lines`): constructions: each line is a cubic between a few design nodes with a value and a slope in half degrees (13 nodes for the crown, its two creases counted once each; 10 or 11 for keel, half breadth and widest line). The nodes were chosen so that the body looks
    like the views of P1. The two creases are the meeting points of two lines each, with a place on a 5 mm lattice and a slope in half degrees: deck of the cowl and windshield, rear window and level top of the tail cone.
    The hull begins 5 mm behind the spinner's back plate and ends 0.54 m behind the last printed frame (FS 205.81); the height of its end follows from a straight belly line of 9 deg. No node is a point read from the picture.
  - *outlines* (`drawn`: doors, side and rear windows, the windshield's lower edge, cowl joints, dorsal fin, rudder foot, fin, wheel fairings, inlets): constructions with few numbers, written out in `params.py`: straight sides (a place on a 5 mm lattice, a
    slope in half degrees), corner radii, an arc, power laws, cubics between a few nodes with slopes. Both doors are the printed openings hung on the printed frames. The numbers were chosen, partly by a search, so that the construction lies on the side view of P1.
    Measured there (over the 4 mm width of the drawn line): doors, side and rear windows and cowl joints within 5 mm, fin and dorsal fin within 2 mm, rudder foot and wheel fairings within 10 mm, the windshield's edge at the door
    post within 13 mm; its lower edge is farther off, section 7. After that measurement the front edge of the rear window moved by 3 mm and the slanted piece of the rear cowl joint by at most 6 mm (measured square to them).
    Later still these heights and joints became figures of our own: both doors stand 10 mm lower, the door's window ends 10 mm lower above and 5 mm higher below, the two upright pieces of the rear cowl joint stand 7 and 12 mm further
    forward, the inlets begin 5 mm further out and 9 mm higher, the fin cap begins 10 mm higher. No corner of an outline is a point read from the picture.
  - *tailplane* (`stab_plan`): the last rib follows from the printed tail span less a moulded tip of 112 mm, the sections are printed (N1). No source prints its chords or the place of the hinge: they are our own construction,
    chosen to look like the side view of P1: leading and trailing edge each one place 0.8 m off the centre and a sweep in half degrees (10.5 deg back, 8 deg forward), the hinge line straight across at 57 % of the chord there. Chords: 1.286 m at the centre, 0.759 m at the last rib.
  - *wing planform* (`wing_plan`): chords, breaks and place computed from printed figures (section 3); the moulded tip fills the rest of the printed span.
  - *fittings, control surfaces, struts and legs* (`place`): from printed arms, frames, ribs and lengths by simple rules of our own, written out in `params.py` (the lamp bay begins 40 mm outboard of rib 100.50, the pitot tube stands midway between two ribs, the
    door handle 0.20 m ahead of the door post, the elevator's tab from 0.19 to 0.82 of its span, and so on); where there is no rule, chosen by eye on photographs and on the views, round values.
  The readings themselves, the drawings and the photographs stay in gitignored directories and are not reproduced (docs/PLAN.md 6b (b)). Fitted to a picture, the tables carry its errors: section 7.
- Units: metres and degrees in `params.py`; the printed units here.

## 1. Sources

| id | title | issuer | gives | licence |
|---|---|---|---|---|
| T1 | Type Certificate Data Sheet 3A12, Rev. 84 (172 to 172S) | FAA | propeller, mean chord, control travels | US Government work |
| T4 | Type Certificate Data Sheet UK.TC.A.00061, Issue 2, 4 Mar 2025 (172R, 172S) | UK CAA | dimensions, tyres, travels | facts cited |
| P1 | 172S Skyhawk Specification and Description, Dec 2015 | Textron Aviation | overall dimensions, lights and equipment | copyright: facts cited, nothing reproduced |
| P2 | 172S Pilot's Operating Handbook (172SPHUS), Rev. 5 | Cessna | overall dimensions, propeller | as P1 |
| P3 | 172S NAV III GFC 700 Pilot's Operating Handbook (172SPHBUS) | Cessna | equipment arms, systems text | as P1 |
| P5 | 172N Pilot's Operating Handbook, 1977 | Cessna | track, ground attitude | as P1 |
| S1 | Model 172 Series Service Manual, 1977-1986 (D2065-3-13) | Cessna | frame and rib stations, wing twist, tail incidence | as P1 |
| N1 | NASA CR-3097 (1979), rotary balance data for a high-wing single | NASA / Bihrle Applied Research | proportions, sections, incidences of a scale model of the type | public use permitted (NTRS) |
| U1 | The Incomplete Guide to Airfoil Usage | UIUC | wing section | facts cited |
| G1 | Aircraft Tire Data Book, 6-2018, p. 7 | Goodyear | tyre sizes | facts cited |

## 2. Overall

| fact | printed figure, source | mark |
|---|---|---|
| Span over the strobe lights | "36 ft 1 in (11.00 m)", P1 p. 6 | obs |
| Length | "27 ft 2 in (8.28 m)", P1 p. 6; "8.20522 m (26.92 ft.)", T4 | obs, in conflict. The shape that follows from the printed stations is 8.17-8.21 m long as it stands: the model has 8.16 m [inf] |
| Height, parked | "2.35661 m (7.73 ft.)", T4 p. 18 (the sheet prints only "Height") | figure obs; that it is the parked height is inf: it fits the printed propeller clearance and the ground attitude |
| Height, maximum | "8'-11" MAX.", P2 Fig. 1-1 | obs; nose strut compressed. Not the height of a parked aircraft, and not used |
| Doors, openings (in) | "CABIN DOORS 32 1/2" 37" 40 1/2" 39"", "BAGGAGE DOOR 15 1/4" 15 1/4" 22" 21"" (width at the top, at the bottom, height in front, behind), P2 Fig. 6-4 | obs; the panels lap over them by 6 and 13 mm [inf]; rear edge of the cabin door on frame 65.33, front edge of the baggage door on frame 90.00 |
| Weight | "Standard Empty Weight: 1663 lbs.", P2 p. 1-7 | obs; used for the flattening of the tyres only |
| Wing area | "WING AREA IS 174 SQUARE FEET", P2 p. 1-3; "16.3045 m2 (175.5 ft2)", T4 | obs; the first is used |
| Tail span | "11'-4"", P2 p. 1-2 | obs |
| Track, at the tyre centres | "8'-4 1/2"", P5 p. 1-2 (172N, the same gear) | obs |
| Wheelbase | "WHEEL BASE LENGTH IS 65"", P2 p. 1-3 | obs |
| Propeller ground clearance | "11 1/4"", P2 p. 1-3, note 3 | obs |
| Attitude at rest | 5.5 deg nose-up [inf: both tyres on one line]; the 172N handbook prints "5 deg" (P5 p. 1-2) | inf |

## 3. Wing, tail, controls

| fact | printed figure, source | mark |
|---|---|---|
| Wing section | "NACA 2412", N1 Table I; U1 | obs |
| Wing chords | "MAC 58.8 inches; Leading edge of MAC 25.9 inches aft of datum", T1 p. 30; "Root chord 25.02 (9.85), Tip chord 17.39 (6.85)" cm (in.) of the scale model, N1 Table I | obs. The model's planform is computed from them [inf]: constant chord out to rib 100.50, straight taper to rib 208.00, quarter-chord line straight: root 1.612 m, tip 1.121 m, area 172.7 sq ft against the printed 174 |
| Incidence and twist | +1.5 deg from the root to the strut station, washout to -1.5 deg at the tip rib: "Root 1.5, Tip -1.5", N1; "Wings have no twist from the root to the lift strut station", S1 p. 18-2 | obs (N1 for the model, S1 for 1977-86); 1996-on aeroplanes print 3 deg 37' washout |
| Dihedral | "1.7 deg along the quarter chord", N1 Table I ("Dihedral at 0.25 c along top surface") | obs, for the scale model. Drawn as worded: the upper side rises 1.7 deg; where the chord shrinks the chord line rises more, 39 mm over the outer panel |
| Tail sections | root "NACA 0009", tip "NACA 0006", stabiliser and fin, N1 Table I | obs |
| Tailplane incidence | -3.5 deg, no twist, N1; S1 p. 18-2 | obs |
| Wing rib stations (in) | "39.00, 57.12, 71.37, 85.87, 100.50, 118.00, 136.00, 154.00, 172.00, 190.00", also 23.62 and 208.00, S1 Fig. 1-2 | obs |
| Fuselage frame stations (in aft of the firewall) | 44.00, 56.70, 65.33, 80.00, 90.00, 108.00, 124.00, 142.00, 178.00, 205.81, S1 Fig. 1-2 | obs; the 172S has the same frames [inf] |
| Flaps | "single slot type", "Landing 0º - 30º + 0°/-2°" (T1 p. 31), stops "at the 10°, 20° and FULL positions" (P3 p. 7-22) | obs |
| Ailerons | "Up 20° ± 1° Down 15° ± 1°", T1 p. 31 | obs |
| Elevator | "Up 28° + 1°/-0° Down 23° + 1°/-0°", T1 p. 31 | obs |
| Elevator tab, starboard only | "Up 22° + 1°/-0° Down 19° + 1°/-0°", T1 p. 31 | obs |
| Rudder | "Right 17° 44’ ± 1° Left 17° 44’ ± 1°" measured perpendicular to the hinge, "Right 16° 10’± 1°" parallel to the water line, T1 p. 31 | obs |
| Corrugated skins on flaps, ailerons, elevators | "'V' type corrugated aluminum skin", P3 section 7 | obs; spacing about 3 in, height 4-5 mm [inf] |
| Flap tracks | the flap moves aft and down without fairings outside (views and pictures of P1); here two plates per side inside the cove carry it, hidden while it is up | plates inf: general knowledge of slotted flaps on tracks, found in none of the documents above; number, places and shape chosen |
| Elevators | inner ends chamfered so that the rudder can swing between them: from 8.5 cm off the centre at the hinge to 23 cm at the trailing edge; the fixed tailplane ends at the hinge line | inf, fitted to the plan view of P1 |
| Structure | semimonocoque of "formed sheet metal bulkhead, stringer, and skin", P3 section 7 | obs: hence the rivet rows; their pitch is inf |

## 4. Power and gear

| fact | printed figure, source | mark |
|---|---|---|
| Propeller | "Number of Blades: 2", "Propeller Diameter: 76 inches", "Propeller Type: Fixed pitch", P2 p. 1-4; 1A170E/JHA7660 | obs; 60 in pitch is the usual reading of the maker's number [inf] |
| Spinner | its rear bulkhead, item 61-02 of the equipment list, at arm "-37.3" in, P3 | arm obs: the back plate stands there; radius 145 mm inf |
| Place of the propeller | 55 mm ahead of the back plate, so that the roots of the blades fit into the spinner; its axis 1.064 m high in level axes: the height that leaves the printed ground clearance at 5.5 deg nose-up with 50 mm of sink | inf |
| Engine speed | 2,400 rpm in cruise, 800 rpm idling | inf, usual settings |
| Tyres | main 6.00-6, nose 5.00-5: "6.00 x 6 (6-ply)", "5.00 x 5 (6-ply)", T4 p. 18 | obs |
| 6.00-6 | outside diameter 17.5 / 16.8 in (largest / smallest), 6.3 in wide, static loaded radius 6.9 in, G1 (figures of its table) | obs |
| 5.00-5 | outside diameter 14.2 / 13.65 in, 4.95 in wide, static loaded radius 5.7 in, G1 (figures of its table) | obs |
| Tyre pressures | "Main Wheel (6.00-6, 6-Ply Rated Tire) 38.0 PSI", "Nose Wheel (5.00-5, 6-Ply Rated Tire) 45.0 PSI", P2 p. 8-20 | obs |
| Axle heights, parked | main 0.206 m, nose 0.166 m: tyres flattened by 12 and 11 mm | inf: between the patch that carries the empty weight at the printed pressure (8.5 / 8 mm) and the straight line to the flattening at the rated load (14 / 13 mm) |
| Wheel fairings | "Note: Optional Wheel Fairings Shown" (P1, at the three-view): aircraft without them exist; drawn with them. Side view of seven straight sides with a curved front, a level lower edge and a chamfered tail with a round edge | presence obs, shape inf: laid on the side view, widths by eye |
| Doors in the cowl | oil door "on the top right side of the engine cowling" (P3 section 7), the filler "at the right rear of the engine" | side and place obs; shape inf: half round, as the plan view of P1 shows a hatch there. The rectangular hatch on the port side is also in that view; what it is for is not stated |
| Main gear | tubular spring steel, "arm 58.2 in" (P3 item 32-01) | obs |
| Nose gear | arm -6.8 in; steers "approximately 10° each side of center" with the pedals (P3 section 7) | obs; the angle is taken as the drawn limit [inf] |
| Exhaust | one tailpipe (P3 p. 7-37), starboard lower cowl, about 7 cm of it below the skin | number obs, place and length inf (views and pictures of P1) |

## 5. Lights and fittings

Position lamps "on the wing tips and the tip of the vertical stabilizer" (P3 p. 7-59), red beacon on the fin at arm 240.7 in, strobes at arm 43.3 in [arms obs, heights inf]. Landing and taxi lamps in the leading edge just
outboard of the strut; both wings on aircraft with the LED option (P1 p. 12). Courtesy lamps under the wing at arm 61.0 in [obs]. Heated pitot under the port wing; stall-warning opening in the port leading edge (each drawn midway between two printed ribs [inf]); cabin air inlets in
both leading edges at the root; fuel vent behind the port strut; static port on the port side of the cowl deck. Two VHF whips on the roof (arm 61.2 in), ELT whip on the tail cone, V antenna at the fin top, transponder blade (arm
86.3 in) and marker antenna (129 in) on the belly. Ten static wicks: two on each aileron and elevator, two on the rudder [number obs, split inf]. Shapes and all places without a printed arm: inf.

## 6. What differs on other years of the designator (not drawn)

| item | 172M / N / P (1973-86) |
|---|---|
| Length | "26'-11"" (P5): 3 in shorter in the handbook, the same shape |
| Propeller | 75 in |
| Flaps | to 40 deg on the M and N |
| Look | cowl split along the hub line, landing lamp in the cowl nose on some years [inf], wheel fairings often left off |

The card of the app says that the 172S is drawn.

## 7. Conflicts and how they were settled

| conflict | settled |
|---|---|
| Length 8.28 / 8.205 m | the shape decides: 8.16 m; the 8.28 m do not fit the maker's own stations |
| Height 2.72 / 2.357 m | parked height; section 2 |
| Tailplane, fore and aft: in the side view of P1 the model's leading and trailing edges lie on the drawn ones within 1 in; in its plan view both lie about 43 mm further aft than drawn, while the hinge line fits | the side view is followed. Foreshortening of the plan view explains about half of it [inf]: the two views contradict each other by the rest |
| Cowl joint behind the nose bowl | a straight line leaning back downward (9 deg from the vertical), as in the side view |
| Hull beside the windshield: a section of the model has one arch, the aeroplane a flat deck beside an arched pane, so the hull's shoulder stands too high there | a compromise [inf]: the shoulder stays; the lower edge of the glass is laid lower over it, so that it falls from the middle outward as on the aeroplane (23 mm lower than before at x 1.60 m) |
| Wing, fore and aft: with the spinner tips of model and plan view of P1 laid together, the built leading edge lies 22-30 mm and the trailing edge 34-42 mm aft of the drawn ones | the printed figures are followed (leading edge and length of the mean chord, T1); the drawing contradicts them by the rest |
| Height of the wing root over the cabin: two views of the type differ by 40 mm | the middle: the wing's upper side 1.89 m above the main-tyre contact at the root (level), dihedral as printed [inf] |

## 8. Privacy

Nothing here comes from a single aircraft: no registration, operator, serial number or flight.

## 9. Panes of the far levels [inf]

L2 and L3 have opaque panes (`glass_far`). Their colour is set so that they are as light as the clear panes of L1, through which the lit cabin and the ground behind it show. Method: L1 and L2 drawn from the distance of the
switch (87 m) in three directions (front, rear, side), L2 twice with different base colours; the median and the mean of the pane pixels, in linear light, give the base colour at which the two levels agree: 0.05-0.10 by
direction, 0.088 / 0.089 / 0.090 as the mean of the three. (The common value 0.020 left the panes 60-70 % darker.) To be looked at again when the app's shader draws both levels.
