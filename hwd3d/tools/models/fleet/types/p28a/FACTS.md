# Piper PA-28-181 Archer III: facts for the exterior model

**Drawn model: PA-28-181 Archer III (serials 2843001 on, 1995 to now), wheel fairings on, polished spinner.** The designator P28A covers many variants of the PA-28 since 1960; section 7 lists what is different on the common
ones. The numbers a builder reads are in `params.py`, their evidence row by row in `facts.json`. Retrieved 2026-12-22.

- **obs** = printed in the source named; the figure is quoted. **inf** = derived or chosen; the method is given.
- Tables tagged inf: *control lines* (`lines`) are cubics through a few design nodes; *outlines* (`drawn`) are straight sides, slopes, radii, ellipses, one arc and one parabola, written out in `params.py`; *fittings* (`place`) are single
  estimated positions; flap, aileron, tank panel and fuel cap follow from printed figures by rules of our own. Lines, fin, rudder and hatches were chosen, partly by a search, so that the construction lies on the maker's three-view; windows, cabin
  door, windshield, chin, spinner and wheel fairings follow photographs. No point of an outline is a point read from a picture. The readings used for that comparison, the drawings and
  the photographs stay in gitignored directories and are not reproduced (docs/PLAN.md 6b (b)).
- Units: metres and degrees in `params.py`; the printed units here. Axes: x = fuselage station as the maker counts it, heights from the main-tyre contact with the window sills level.

## 1. Sources

| id | title | issuer | gives | licence |
|---|---|---|---|---|
| P1 | Type Certificate Data Sheet 2A13, Rev. 48, 7 Aug 2006, block XV-B | FAA | control travels, propeller, datum, arms | US Government work |
| P2 | Type Certificate Data Sheet UK.TC.A.00019, 10 Dec 2021 | UK CAA | dimensions, datum, tyres | facts cited |
| P3 | Archer III Pilot's Operating Handbook, report VB-2266, 16 Apr 2013 | Piper | three-view with dimensions, levelling diagram, systems | copyright: facts cited, nothing reproduced |
| P4 | Warrior II Pilot's Operating Handbook, report VB-880, Dec 1976 | Piper | static ground line, older cowl | as P3 |
| P5 | NASA TP-2691 (1987), flight investigation of an outboard wing leading-edge modification | NASA | wing stations, chords, incidence, dihedral, measured section ordinates | US Government work |
| P7 | Archer pages of the maker, photographs | Piper | shapes, lights, finishes | looked at only; no paint scheme copied |
| G1 | Aircraft Tire Data Book, 6-2018 | Goodyear | tyre sizes | facts cited |

P5 does not name the maker of its test aeroplane. That its wing is this one is inferred: the same station of the leading edge (78.40 in), the same chords as the three-view of P3 and the same section.
The report calls that aeroplane "a one-of-a-kind research airplane", its section "a modified NACA" one, and says that the leading edge of the tapered part "was drooped". Its ordinates are therefore observed on that aeroplane
and only inferred for an Archer; the stations 157.00 and 211.575 in carry the droop. It also has a T-tail, so its tailplane says nothing certain about the Archer's stabilator.

## 2. Overall

| fact | printed figure, source | mark |
|---|---|---|
| Length | "7.32 m (24.0 ft)", P2 p. 5 | obs. The level model is 7.29 m long, 28 mm shorter (section 8). As the aircraft stands, 4.5 deg nose-up, the model is 7.42 m long [inf] |
| Span | "10.82 m (35.5 ft)", P2 p. 5; "35' 6"", P3 p. 1-2 | obs |
| Height | "7' 3.6"", P3 p. 1-2 (2.225 m) | obs, as the aircraft stands |
| Wing area | "15.79 m2 (170 ft2)", P2 p. 5 | obs; it is the area of the straight 63-inch chord carried to the centre line and the tapered outer panels, without the root glove [inf: that sum gives 169.9 ft2] |
| Stabilator span | "12' 10.48"", P3 p. 1-2 | obs |
| Track, wheelbase | "track 10'", "6' 6.91"", P3 p. 1-2 | obs |
| Main axle | "B = 109.7", P3 p. 6-4: 109.7 in aft of the datum | obs |
| Datum | 78.4 in ahead of the leading edge at the junction of the straight and the tapered wing, P2 p. 7 | obs |
| Attitude at rest | 4.5 deg nose-up against the window sills | inf: the static ground line in the three-view of P4; P3's own side view is drawn 3.1 deg nose-up over a level ground line |

## 3. Wing, tail, controls

| fact | printed figure, source | mark |
|---|---|---|
| Wing stations | 22.78, 49.25, 106.19, 211.575 in: fuselage side, end of the glove, start of the taper, tip station (P5 Table 3 and Fig. 3) | obs, measured on the research aeroplane of P5; that the Archer has the same is inf (section 1) |
| Chords | "Root chord, in. 74.0 / Chord of constant section 63.0 / Tip chord 42.2", P5 p. 10; the same 63.0 and 42.2 in P3 p. 1-2; Table 3 prints 73.96 | 63.0 and 42.2 obs; the root chord obs, measured on the research aeroplane of P5; that the Archer has the same is inf (section 1) |
| Incidence, dihedral | root 2.0, tip -1.0; "Dihedral, deg. 7.0", P5 p. 10 | obs, measured on the research aeroplane of P5; that the Archer has the same is inf (section 1) |
| Section | "NACA 652-415", P3 p. 7-1; ordinates of Table 3, P5 p. 13, at the stations 22.78, 106.19, 157.00 and 211.575 in | name obs; ordinates inf: measured on the research aeroplane of P5, whose leading edge is drooped at the two outer stations |
| Flaps | "Down 10°, 25°, 40° (±2°)", P1; "three extended positions, 10, 25 and 40 degrees", P3 p. 7-4 | obs |
| Ailerons | "Ailerons (±2°) Up 25° Down 12.5°", P1 | obs |
| Flap and aileron chords | "Chord, in. 12.26; Span, in. 85.50; Hinge line, percent flap chord 20.0; Mean chord, in. 10.01", the first three of the flap, the last of the aileron, P5 Table 1 | obs, on the research aeroplane of P5; that the Archer has the same is inf |
| Rudder | "Rudder (±1°) Left 28° Right 28°", P1 | obs |
| Stabilator | "Stabilator (±1°) Up 14° Down 2°", P1; hinge at 26.97 % chord, chord 30.0 in, P5 | travel obs; hinge and chord inf: they are those of the T-tail of P5 |
| Stabilator tab | "Stabilator Tab (±1°) Up 3° Down 12°", P1; it moves the same way as the stabilator (anti-servo) and carries the trim; 6.0 in chord | travel obs; ratio 0.5 inf |
| Skins | riveted sheet; pressed beads on flaps, ailerons, rudder, fin and stabilator (P7) | obs; number, spacing and height inf |

## 4. Power and gear

| fact | printed figure, source | mark |
|---|---|---|
| Propeller | Sensenich 76EM8S14-0-62: "Not over or under 76"", P1; "Number of Blades 2", P3 p. 1-3 | obs |
| Tyres | all three wheels "6.00 x 6", P3 p. 7-3; outside 17.5 / 16.8 in (largest / smallest), 6.3 in wide, static loaded radius 6.9 in, G1 | obs |
| Pressures | "18 psi for the nose gear and 24 psi for the main gear", P3 section 8 | obs |
| Struts | oleo legs; "a normal extension of 3.25 inches for the nose gear and 4.50 inches for the main gear", P3 p. 7-3 | obs |
| Nose wheel | "Left 20° Right 20°", P1 (serials 2843001 on) | obs |
| Cooling inlets | two small round ones beside the spinner, a wedge-shaped one low on the port side of the cowl (P3 three-view, P7) | obs; sizes inf |
| Propeller clearance | not printed; the model has about 6 in | inf |

## 5. Lights and fittings

A landing light in each wing tip (P3 p. 7-42) [obs], behind a clear cover in the leading edge; position and strobe lights on the rear part of the tip (P7) [obs; places inf]; white tail light on the rudder [obs that it exists: P3 section 6; place inf], a small strobe on top of the fin (the fin-strobe switch of P3 section 4, P7) [obs; place inf]. Blade-shaped pitot-static mast under
the port wing, lift detector on the port leading edge, two flat antennas and a whip on the roof, V antenna at the fin top, blades on the belly, tie-down rings, a boarding step and a grab handle on the starboard side behind the wing [obs that they exist: P3,
P7; sizes and places inf]. Two small upright plates on each leading edge, at the outer end of the glove and at the tip light (P7) [obs; places inf]. Black non-skid walkway on the starboard wing root [obs]. Static wicks: number not stated; two on each aileron, each half of the
stabilator and the rudder drawn [inf]. The handbook's inspection names them (P3 section 4) [obs].

## 6. Doors and windows

One cabin door, starboard, over the walkway, with a second latch on top; a baggage door on the same side (P3 section 7) [obs]. Two-piece windshield with a centre strip, three windows a side on one straight sill, a small storm window in the pilot's
front window [obs]. Outlines constructed (`drawn`).

## 7. What differs on other variants of the designator (not drawn)

| item | difference |
|---|---|
| PA-28-161 Warrior, PA-28-181 before 1995 | older cowl with wide inlets and a lamp under the spinner; flat tip caps; span 35 ft; often without wheel fairings |
| PA-28-140, -150, -160, -180 to 1974 | wing of constant chord ("Hershey bar"), 30 ft of span; shorter cabin with two side windows on early ones |

The card of the app says that the Archer III is drawn.

## 8. How far the drawn shape stays off the maker's figures

Compared with the three views of P3 p. 1-2, the side view turned level by 3.1 deg about the main wheel. The figure is small: its lines are 30 to 40 mm wide at full size [inf].

| line | distance |
|---|---|
| crown, keel aft of the firewall, half breadth, fin, rudder hinge, dorsal fin | inside the width of the drawn line; the roof runs along its upper edge, about 2 cm above the middle |
| foot of the windshield, chin | after photographs: the crown is 4 to 5 cm higher at the foot of the windshield, the keel ahead of the firewall 5 to 7 cm lower than drawn |
| rear joint of the cowl | one station of our own (1.225 m) all round, about 3 cm behind the drawn one |
| section of the cabin, front view | sides and belly inside the drawn line; the shoulders of the roof about 1 cm lower |
| wing | the printed stations and chords; edges inside the drawn line. Lip over the flap, nose of the aileron, tank panel and fuel cap follow from the printed chords by the rules in `params.py` and lie 1 to 4 cm from the figure. The joint of flap and aileron follows the printed flap span and lies 5 to 11 cm further outboard than drawn; the aileron ends just inside the joint of our moulded tip, about 15 cm further in than drawn |
| stabilator | placed by its hinge line at 6.45 m, 1.25 m high, both our own: the leading edge about 2 cm, the height 3 to 4 cm from the figure |
| wing tip | the figure still shows the flat cap of the older models; the moulded tip with its lamp follows photographs of P7 by eye |
| top of fin and rudder | follows photographs of P7, not the figure: straight, rising a little to the rear, with a sharp rear corner |
| foot of the rudder | follows the line of the tail cone at a finger's width, after photographs |
| side windows, cabin door, windshield | follow photographs, not the figure: three side views from the starboard side agree within 2 to 4 cm that the sills lie about 7 cm higher and the rear windows 10 to 15 cm further aft than the small figure shows. The outlines stay constructions of straight sides, slopes and radii in round numbers. The windshield seen from the side is a four-cornered pane: straight rear edge leaning forward, clear upper corner |
| spinner, chin | follow the same photographs: the spinner is about 0.38 m long, the lower cowl leaves it blunt and runs fuller than in the figure. On photographs its axis looks level on the parked aircraft; ours follows the attitude of the airframe (4.5 deg) |
| step, whip antenna, grab handle, air slots behind the last window | places by eye after photographs |
| length, level | 7.29 m: between the 7.32 m of P2 and the 7.25 m of the FAA's table of aircraft characteristics |
| wheel fairings, legs, nose bowl | by eye after photographs; the figure shows the shorter fairings of older aircraft. The main leg is hidden by a wide streamlined fairing that flares into the wheel fairing. Height to length of the wheel fairings is about 0.34; photographs give 0.31 to 0.33, not corrected for perspective |

## 9. Panes of the far levels [inf]

`glass_far` in `params.py`: measured as in section 9 of the C172's facts, L1 against L2 with two test colours at the distance of the change, from ahead, behind and the side. Medians 0.046 / 0.048 / 0.050 from ahead,
0.040 / 0.046 / 0.054 from behind, 0.097 / 0.100 / 0.108 from the side; the mean of the three directions is used. Measured before the windows were moved. Since 2026-12-24 the app draws these panes in one colour for all types, lit by the surroundings (`docs/phase3_models.md` 16.13); the value here serves the check pictures of the tools.

## 10. Privacy

No registration, owner, operator, date or place of an aircraft in a photograph is recorded here or in any file of this directory.
