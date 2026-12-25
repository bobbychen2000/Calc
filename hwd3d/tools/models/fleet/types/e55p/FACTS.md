# Embraer Phenom 300 (E55P): facts for the exterior model

**Drawn model: EMB-505 Phenom 300 as certified in 2009, two PW535E engines.** The designator also covers the 300E, 300MED and 300MP; they share the airframe, lights and equipment differ. Retrieved 2026-12-22.
Numbers a builder reads are in `params.py`, their evidence row by row in `facts.json`.

- **obs** = printed in the source named, figure quoted. **inf** = derived or chosen, method given.
- How the tables of `params.py` tagged inf came about: they are fitted to the maker's three published views (P4 p. 9) and photographs, so that the finished shape lies on them (docs/PLAN.md OD18); section 7 says what is left.
  - *control lines* (`lines`): conics at the nose and the tail cone, cubics between a few nodes. The hull is the printed cabin with 70 mm of wall a side and 240 mm of floor and roof. The fairing under the wing is an ellipse with its own keel and breadth lines.
  - *outlines* (`drawn`): straight sides with a place and a slope, corner radii, conics, parallels.
  - *wing planform* and *winglet* (`wing_plan`), *engine cowl* (`nacelle`): a few lines and radii; the shares of the cowl's section are a small table.
  - *gear* (`gear_place`): the main axle at a share of the wing's chord, the nose wheel at the printed wheelbase.
  - *fittings* (`place`): place and size from the views and photographs.
  The views themselves and the raw records of measuring them are not in this repository.
- Units: metres and degrees in `params.py`; the printed units here.

## 1. Sources

| id | title | issuer | gives | licence |
|---|---|---|---|---|
| P1 | Type Certificate Data Sheet EASA.IM.A.158, issue 11, 29 Aug 2024 (EMB-505) | EASA | dimensions, wing area, mean chord, description | facts cited |
| P2 | Especificação de Aeronave EA-2009T12-04, 25 May 2011 | ANAC (state of design) | control travels, flap angles | government document |
| P4 | Phenom 300MED digital brochure, p. 9 (three views), pp. 4, 14, 34, 38 (photographs and studio pictures) | Embraer | tail span; looked at for the shape | copyright: facts cited, nothing reproduced, its paint scheme not copied |
| P5 | Aircraft Characteristics Database, Oct 2024 | FAA | wheelbase, gear width | US Government work |
| P7 | Embraer Phenom 300: bolder big brother, May 2008 | FlightGlobal | sweep, flaps, spoilers, tail | facts cited |
| P8 | Aviation Data Book 2022 | Goodyear | tyres | facts cited |
| P9 | Type Certificate Data Sheet IM.E.048, issue 04 | EASA | engine envelope | facts cited |
| P10 | "Embraer Phenom 300", encyclopedia article, read 2026-12-22 | Wikipedia | what the lower rudder does | CC BY-SA 4.0: one fact cited, no text taken over |
| P11 | "Duncan Aviation Installs First LoPresti BoomBeam Lighting System in Phenom 300", company news, read 2026-12-25 | Duncan Aviation | number of landing and taxi lamps | facts cited |
| P12 | "Taxi and landing lights system", product sheet of service bulletin SB 505-33-0010, read 2026-12-25 | Embraer | on which side the lamps shine | copyright: looked at, nothing reproduced |

## 2. Overall

| fact | printed figure, source | mark |
|---|---|---|
| Type | "Low wing jet with a T-tail configuration, powered by two high bypass turbofan engines mounted on aft fuselage pylons", single wheels, P1 p. 9 | obs |
| Length | "15.64 m (51 ft 3.74 in)", P1 p. 9 | obs |
| Span over the winglets | "15.91 m (52 ft 2.38 in)", P1 p. 9 | obs |
| Height | "5.10 m (16 ft 8.78 in)", P1 p. 9 | obs |
| Tail span | "19 ft 7 in (5.97 m)", P4 p. 9 | obs. The views draw the tail a little narrower; the printed figure is followed |
| Wheelbase | "Wheelbase_ft 20.5", P5 | obs. The side view, a studio picture, shows it a little shorter; the printed figure is followed |
| Cabin | "5 ft 1 in (1.55 m)" wide, "4 ft 11 in (1.50 m)" high, P4 p. 10 | obs; the hull is drawn round it with 70 mm of wall a side and 240 mm of floor and roof [inf] |
| Main-gear width over the outer tyres | "Main_Gear_Width_ft 10", P5; less a tyre width: track 2.85 m | obs / inf |
| Stance | 2 deg nose-down | inf, from a photograph of the type on its wheels |

## 3. Wing, tail, controls

| fact | printed figure, source | mark |
|---|---|---|
| Sweep | "swept the wings to 27.3° and 24.8° at the leading edge and quarter chord points", P7 | obs |
| Reference area | "28.5 m2 (306.77 ft2)", P1 p. 9 | obs. The drawn planform, trailing edge square to the body out to the break, has 29.7 m2 to the wing tips; the outer panel's lines carried on to the centre line give 27.4: which of them the printed area counts is not said |
| Mean chord | "2.05 m (80.71 in.) (L.E. of MAC at + 6.72 m (264.51 in.)", P1 p. 10 | obs, not used: it belongs to the reference wing |
| Winglets | "detachable cast aluminium winglets", P7 | obs; shape inf, fitted to three views: 0.88 m high, leaning outward by 11 deg, a bend of 80 mm radius; its leading edge runs aft while the tip is still flat |
| Flaps | "two flap panels with two slots", P7; "Deflexão Externa de Flape: Decolagem 8° +1°/-1°", "Decolagem/Pouso 26° +1°/-1°"; "Deflexão Interna de Flape: Decolagem 7.8° +1/-1°", "Decolagem/Pouso (Interna) 25° +1°/-1°", P2 sheet 4 | obs. A further landing setting of 35 deg appears in a search excerpt of the FAA data sheet, not opened: not drawn |
| Ailerons | "Aileron: Para cima (do neutro) 25 +0,5/-0,5", down 15; "Compensador de Aileron: Para cima 18, Para baixo 18", P2 | obs |
| Elevator | "Profundor: Para cima 25 +1/-1, Para baixo 15 +1/-1"; "Compensador de profundor: Para cima 2,7 +1/-1, Para baixo 9,3 +1/-1", P2 | obs |
| Elevator balance | the outer end of each elevator reaches forward past the hinge; one straight slit, slanting forward and outward from the hinge line to the edge of the tip, parts it from the fixed tailplane [seen, P4 p. 9 from above and from the side] | obs (seen); its slope and its width of 36 mm: inf |
| Rudder | "Leme: Direita 34 +1/-1, Esquerda 34 +1/-1"; "Compensador de Leme: Direita 17 +2/-1", P2 | obs |
| Ventral rudder | "Leme Ventral: Direita 30 +1/-1", P2 | obs; drawn as a part of its own, left still: "a rudder on the ventral fin acts as a yaw damper" (P10), so it stands in line whenever the aircraft does not yaw |
| Tailplane | "Estabilizador Horizontal: Para cima 2, Para baixo 13", P2 | obs; drawn at one setting, with the gap between the fixed cap of the fin and the moving bullet |
| Spoilers | engineers "include spoilers as well as ailerons in the roll control laws", P7 | obs; two panels a side ahead of the outer flap, 45 deg: inf |
| Leading edges | bare metal on wing and tailplane, none on the fin (P7: heated wing and tail; photographs of P4). Measured along the chord the band reaches 0.20 m back over the wing at the root and 0.145 m at the border of the tip's colour, 0.18 m over the tailplane [inf, read off the view from above], and 0.10 m and 0.05 m under them [inf, read off the views from ahead and from the side, good to about 30 mm]. A dark strip, 7 cm wide, follows the outer edge of the wing's root fairing in a curve; from the leading edge it runs under the wing into the belly and straight across it ahead of the wheels, and a second, narrower one crosses the belly behind them [seen, P4 pp. 4, 9, 34]. The metal of the leading edge and the hull's colour end at it | obs (seen) |
| No slats | the bare leading edge is one band from root to tip on every picture of P4, without a joint along the span; P2's table of travels has no slat | obs (seen) |

The quotes of P2 are joined from its table; the figures and words are its own.

## 4. Power and gear

| fact | printed figure, source | mark |
|---|---|---|
| Engines | PW535E: "Diameter 1.082" m, P9 p. 7 | obs, the envelope over the accessories |
| Fan | 24 blades | inf, counted on the front view of P4 |
| Inlet | behind the polished lip a light wall, a light spinner, blades of dull metal | obs (seen on P4 pp. 9, 38) |
| Nozzle | plain round rim, no chevrons | obs (seen on P4 pp. 9, 14); the lobed mixer inside with 12 lobes: inf, no picture shows it |
| Thrust reversers | none: "Neither the Phenom 300 nor the Phenom 100 has thrust reversers", P7 | obs |
| Tyres | main "H25x8.0-12", nose "15x6.0-6", P8 p. 14 | obs |
| Main gear | trailing link, one tall door outboard of the leg that leans outward, its lower edge curled outward and cut out in an arc round the hub, retracts inward; the wheel lies open in the belly fairing | link: obs (P7); door with its arc and curl, wheel: seen on P4 pp. 4, 14, 34; direction and open wheel: inf. Drawn as one thing: the door is a piece of the lower skin whose inboard corner runs along the wheel's opening; hanging down it shows the curl of the fairing and the arc. A folding brace runs from the leg to a bracket in the bay, nearly level and straight while the leg is down [seen, P4 pp. 4, 9, 34]; its lengths and how it folds: inf |
| Nose gear | arched fork, torque links aft, two long doors that stay open while the leg is down, white inside, with a rim round a shallow pan | obs (seen on P4); retracts forward: inf, from the place of the doors |

## 5. Lights and fittings

Position lamps and strobes behind one clear lens in each wing's leading edge at the corner of the wing tip, red to port and green to starboard [seen lit on P4]. Landing and taxi lamps behind dark lenses low in the front of the wing
fairing [lenses seen; that they are the landing lamps: inf]. There are four of them: the upgrade of P11 takes "a four-light system to a more robust six-light system"; on P12, from behind at night, the light lies evenly on both sides of the nose.
So two heads stand behind each lens [place and size inf]; the lens faces down and only a little forward, and the heads lie flat close behind it, so that their light can be seen from ahead and from their own side up to about 15 deg above the aircraft
[inf]; straight ahead of the nose the skin in front of the lens hides them from more than about 8 deg up. The app lights the front head of each side, bright for take-off and landing, dimmer for taxiing: which of the four is the taxi lamp was not found. A white lamp that faces aft at the trailing edge of each wing tip [seen on P4]: these two are the rear position lights, none is drawn on the tail. Beacons on the bullet and under the belly: inf. Four air-data probes with square plates, two a side. Two tall blades and four low
antennas on the crown, two blades under the belly. Two lightning strips on the radome. Louvres on both sides of the tail cone, dark slits, and a second group behind it to starboard [seen, P4 studio picture; the port side is hidden there by the winglet: inf]. Tank caps in the upper skin. Static wicks: 3 on each aileron, 3 on each elevator [number inf], 2 on each winglet [seen, P4 p. 14].
Nose bay hatch on both sides from the belly up to just beside the crown; on it two dark oblong marks at mid height, the front one tilted, and a dot just above its lower edge, under that edge a third mark, upright [seen, P4 pp. 4, 9, 14; the aircraft on p. 34 shows none of them, only a small tab in the edge: not drawn]. On the nose leg a steering cylinder across the strut, two brace tubes and hoses [seen, P4 p. 34; shapes inf].

## 6. The flight deck from outside

Two windshield panes and one side window on each side, each in a dark seal, in one riveted metal frame that is lighter than the panes [obs, P4]. The photographs show it bare and also painted white; it is drawn bare. **No black mask round the panes: the type has none on any picture of P4.**
The side window has a straight sloping front edge and a broad round rear end; a joint in the frame runs up the middle of the post between windshield and side window [seen, P4 pp. 4, 34]. Behind the glass: seats, panel, glareshield with its control strip, thrust levers, overhead panel, folded sun visors, compass, headsets [inf: usual equipment, no picture used].

## 7. How far the drawn shape stays off

Outline of the finished model against the three views of P4, measured in gitignored overlays (studio pictures without a printed scale: the scale is set by the printed length and span) [inf].

| item | deviation |
|---|---|
| Crown and keel, tail cone | within 15 mm, 20 mm in single places; under the open nose doors the skin cannot be seen. From above the tip of the nose stands 60 mm further forward than in that picture, from the side it lies on it |
| Half-breadth | within 20 mm, 36 mm in one place beside the windshield |
| Windshield, side windows and frame of the flight deck, door, cabin windows | within 10 to 15 mm in the side view |
| Wing | from above and outboard of 4 m within 10 mm; nearer to the root the lower edge lies up to 30 mm low from ahead |
| Winglet | within 10 mm in all three views, 25 to 30 mm at the outside of its bend from ahead |
| Tailplane | from above within 15 mm, the elevator's hinge line 25 mm; from ahead within 12 mm, its raised tip up to 25 mm low and 40 mm longer than in the picture, because the printed tail span is followed |
| Fin, rudder, ventral fin | within 15 mm, 30 mm above the root of the dorsal fin; the rear end of the bullet stands about 50 mm short, because the printed length is followed |
| Engines | cowl, inlet and nozzle within 20 mm, 40 mm in one place |
| Engine pylons | from ahead both edges within 12 mm, 17 mm at the fillet on the cowl; from above the rear end up to 70 mm |
| Bare metal of the leading edges | from above the rear edge of the band within 20 mm on wing and tailplane, its outer ends within 10 mm, on the wing together with the border of the tip's colour and the end of the aileron; the edge underneath good to about 30 mm only |
| Clear cover over the lamps in the wing tip | a rounded rectangle on the slanting edge, 0.15 m long, reaching 55 mm back above and 45 mm below [inf]; from above and from ahead it lies about 30 mm further inboard than in the pictures, 45 mm at most |
| Slit ahead of the elevator's balance | from above both its edges within 15 mm; it runs on to the edge of the tip, which stands further out than in the picture |
| Joint of the radome | from the side within 10 mm, its lean within 2 deg; from above it stands, like the tip of the nose, about 60 mm further forward than in that picture |
| Lightning strips on the radome | from the side within 10 mm; they end about 40 mm ahead of the joint |
| Wheelbase | the printed figure is followed: the wheels stand up to 0.15 m off that picture |
| Stance | in the side view the legs are pressed in about 0.2 m further than drawn. Height 5.10 m (P1) and 2 deg nose-down decide the stance here |
| Length, span, height of the built model | +11 mm, +8 mm, -1 mm (without antennas, beacon and static wicks) |
| Main bay | the wells of wheel and leg are one tub with a flat roof 85 mm over the highest place of the skin round it: the folded wheel passes that roof, inside the hull where nothing shows. The wheel's opening is an oval with 2 to 4 cm of air round the folded tyre [inf]. Folded, the wheel lies parallel to the belly, its side 2 to 7 cm inside the skin; leg and brace lie at least 3 cm over the skin of the closed door, clear of its inner side |
| Trim tabs of the ailerons | drawn in the skin, they move with the aileron |
| Slot ahead of the rudder | 15 mm wide and dark, as on every picture of P4; the round nose of the rudder inside it is therefore drawn black, not painted. At full rudder a dark strip of it shows beside the hinge. The front corner of the rudder's top is cut lower than the rest [seen, P4 p. 9], so that it passes under the fixed cap when it turns about its leaning hinge |
| Strip at the wing's root | from above its middle line lies on the maker's strip within 10 mm; under the wing and on the belly it was read off the side view and photographs, good to about 30 mm |
| Windshield base | the corner between the deck of the nose and the windshield is rounded in the skin: a sharp one gave a visible crease on the nose |
| Triangles and file size | inside every limit for jets (`BUDGETS` in `lib/params.py`, design 4.3); no exception is written into `checks.json` |

## 8. Privacy

Nothing here comes from a single aircraft: no registration, operator, serial number or flight.
