# Gulfstream G-IV (GLF4): facts for the exterior model

**Drawn model: G-IV-SP (sold later as G300 / G400).** The designator also covers the G-IV and the G350 / G450 (0.3 m longer, another nose and other engine cowls). Retrieved 2026-12-22.
Numbers a builder reads are in `params.py`, their evidence row by row in `facts.json`.

- **obs** = printed in the source named, figure quoted. **inf** = derived or chosen, method given.
- How the tables of `params.py` tagged inf came about:
  - *control lines* (`lines`): drafted, not digitised: conics at the nose and the tail cone, cubics between a few nodes of station, height and slope; the cabin is a cylinder.
  - *outlines* (`drawn`): straight sides with a place and a slope, corner radii, conics; the entrance door and the twelve windows have their printed sizes.
  - *wing planform* (`wing_plan`), *engine cowl* (`nacelle`): a few lines and radii.
  - *fittings* (`place`): estimated from views and photographs, rounded to 10 mm.
  The numbers were chosen so that the finished shape lies on N1 and N2, public-domain drawings of the G-III, lengthened by the printed differences between the two types (section 3).
- Units: metres and degrees in `params.py`; the printed units here.

## 1. Sources

| id | title | issuer | gives | licence |
|---|---|---|---|---|
| T1 | Type Certificate Data Sheet A12EA, rev. 51, 27 May 2020 | FAA | control travels, flap settings | US Government work |
| T2 | Type Certificate Data Sheet IM.A.070, issue 13, 6 Aug 2026 | EASA | mean chord, tyres, changes between the models | facts cited |
| A1 | T.O. 00-105E-9, rev. 11, 1 Feb 2006, segments 5 and 6 (C-20H = G-IV-SP, C-37A = GV) | US Air Force | dimensions, door, windows, sweep | US Government work |
| N1 | fact sheet FS-2012-03-103 DFRC, p. 2, three-view of the G-III | NASA | shape | public domain (NASA graphic) |
| N2 | NTRS 20160007775, Fig. 2, three-view of the G-III to scale | NASA | shape, scale | public domain |
| N3 | NTRS 20180004463, p. 3 | NASA | vortex generators | public domain |
| H1 | GV Investigator's Handbook, Fig. 2.1 | NSF / NCAR | stance and proportions of the GV | looked at only |
| C1 | code450.com, exterior preflight inspection of a G450 | its author | what the fittings look like | photographs looked at only |
| F1 | Aircraft Characteristics Database, Oct 2024 | FAA | gear width | US Government work |
| W1 | Rolls-Royce RB.183 Tay | Wikipedia | fan | CC BY-SA, facts cited; secondary |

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
| Fuselage | round, 2.388 m | inf, from N2 and H1 |
| Stance | 1.56 deg nose-down | inf, from H1 |

## 3. How the G-IV follows from drawings of the G-III

No scale drawing of the G-IV was found that may be used. The G-III has the same wing plan, nose and tail; A1 prints 83 ft 1 in for it, 63 in less. The nose jack point lies 21 in behind the datum on the G-III and 15 in ahead of it on the G-IV (T2), with the
wing at the same stations: 36 in went in ahead of the wing. The wider tailplane reaches about 9 in further aft; the remaining 18 in are put behind the wing [inf].

## 4. Wing, tail, controls

| fact | printed figure, source | mark |
|---|---|---|
| Mean chord | "4.2 m (166.22 in)", leading edge at fuselage station 387.7, T2 p. 36 | obs |
| Sweep | "Quarter Chord Sweep 27.00 degrees", A1 p. C-37A.5, for the GV | obs for the GV; the drawn wing has 26.6 deg |
| Winglets | "5-foot winglets added", T2 p. 28, for the G-IIB wing | obs |
| Flaps | "Flaps Down 39 (+0, -1 1/2)"; "(Flaps down to 39) (Flaps down to 20) (Flaps down to 10)", T1; one Fowler flap a side, "conventional 19-foot-long aluminum flaps", N1 for the G-III | obs |
| Ailerons | "Ailerons Up 10 (+1, -1) Down 10 (+1, -1)"; "Aileron trim Up 15 (+4, -4) Down 15 (+4, -4)", T1 p. 47 | obs |
| Elevators | "Elevators Up 24 (+1/2, -1/2) Down 13 (+0, -1)"; "Elevator trim tab Up 8 (+1, -1) Down 22 (+1, -1)", T1 p. 47 | obs |
| Rudder | "Rudder Right 22 to 22.5 Left 22 to 22.5", T1 p. 47 | obs |
| Spoilers | "Ground spoiler Up 55 (+4, -3) (all spoilers)", T1 p. 47; three panels a side (printed for the GIV-X) | obs |
| Tailplane | "Leading edge down: -1 (+1/4, -1/4) to -4.6 (+1/4, -1/4)", T1 p. 47, moving with the flaps | obs; drawn at -2 deg, left still |
| Vortex generators | "There are 31 VGs on the standard GIII wing", N3 | obs for the G-III; drawn: 26 a side on one row [inf] |
| Leading edges of wing and tailplane | polished metal | obs (seen, C1); on the tailplane inf |

## 5. Power and gear

| fact | printed figure, source | mark |
|---|---|---|
| Engines | two Rolls-Royce Tay 611-8; "44 in (111.8 cm) (fan diameter)", "All Tay engines use a 22-blade titanium fan", W1 | obs, secondary |
| Cowl | 1.60 m wide, 5.6 m long | inf, the weakest numbers of the model |
| Tyres | "twin 18 inch rims and 34x9.25 tyres", "twin 10 inch rims and 21-7.25 tyres", T2 p. 38 | obs |
| Main gear | straight oleo leg with twin wheels, a door on the leg, folding side brace, an inner door hinged near the centre line that is shut while the leg is down | leg and doors: obs (seen, C1); shut on the ground: inf |
| Nose gear | twin wheels, two taxi lamps on the leg, doors beside the leg that stay open | obs (seen, C1); the front pair of doors shut: inf |

## 6. Lights and fittings

One large lamp behind glass in each wing's leading edge at the body [obs, C1], two taxi lamps on the nose leg [obs, C1], position lamps and a strobe behind a long lens at each wing tip [obs, C1], strobe and white position lamp in
the tail cone [obs, C1], red beacon under the belly [obs, C1] and one on the bullet [inf]. Nose: two pitot tubes ahead of the windshield, a standby one, an angle-of-attack vane and a static plate a side, two ice detectors; square outflow valve
and round grille to starboard. Tail cone: exhaust of the auxiliary power unit, oval outlets, louvres [obs in kind, C1; places inf].

## 7. How far the drawn shape stays off

Measured in gitignored overlays against N1 and N2, shifted by the lengthenings of section 3 [inf].

| item | deviation |
|---|---|
| Crown, keel and half-breadth, station by station | within 30 mm; the keel at 8.91 m lies 104 mm off one of two readings, the line of N2 itself agrees |
| Wing from above | leading and trailing edge lie on the drawn ones |
| Fin and tailplane | 0.2-0.3 m ahead of the shifted drawing. The scale of N2 is 1.5 % large against the printed length of the G-III, which explains the difference; the printed length of the G-IV is followed |
| Front view of N2 | drawn about 6 % larger than its side view: used for proportions only |
| Main gear | legs lean inward by about 7 deg from the trunnion (1.90 m from the centre line [inf]) to the printed track |
| Spoilers | the three panels of a side move as one part |
| Trim tabs of the ailerons | drawn in the skin, they move with the aileron |
| Length, span, height of the built model | -44 mm (tolerance 46), +27 mm, -27 mm (without antennas, beacon and static wicks) |
| Tyres | two grooves each: inf; the count on the real tyre was not looked up |
| Windshield base | the crown runs smoothly there, up to 15 mm off the readings: the sharper line gave a visible crease on the nose |
| Triangles | OPEN: above the limits in L0 (312,987 of 280,000), L1 (111,419 of 80,000), S0 (37,408 of 18,000), L2 (21,804 of 10,000) and cabin (18,606 of 15,000), the file has 3.24 of 3.00 MB. No exception is written into `checks.json`: the test fails until it is made lighter or the owner of the limits raises them |

## 8. Privacy

Nothing here comes from a single aircraft: no registration, operator, serial number or flight.
