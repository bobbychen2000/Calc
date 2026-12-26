# The aircraft library in the app

What the app draws from `tools/models/fleet/`, with sizes, sources and limits. How a type is built: `tools/models/fleet/README.md`; the design: `docs/phase3_fleet_design.md`; the shaders: `docs/phase3_models.md` section 16;
what was checked on each type and what stays open: `docs/plans/aircraft_results/<type>.md`.

## What is in the app (2026-12-25)

| Type code | Drawn as | Also for | Length / span / height (m) | File (MB) | Triangles L0 / L1 / L2 / L3 | Shadow level |
|---|---|---|---|---|---|---|
| C172 | Cessna 172S | | 8.16 / 11.00 / 2.36 | 1.71 | 179,770 / 46,110 / 7,641 / 1,186 | 12,791 |
| C182 | Cessna 182T | | 8.98 / 10.97 / 2.55 | 1.67 | 167,377 / 46,747 / 7,946 / 1,161 | 12,893 |
| C152 | Cessna 152 | C150 | 7.32 / 10.16 / 2.39 | 1.66 | 177,198 / 50,440 / 7,434 / 1,002 | 12,266 |
| SR22 | Cirrus SR22 | S22T | 7.98 / 11.67 / 2.72 | 1.52 | 157,382 / 43,445 / 7,733 / 1,178 | 10,941 |
| P28A | Piper PA-28-181 Archer III | | 7.40 / 10.82 / 2.23 | 1.57 | 170,210 / 42,877 / 7,467 / 1,200 | 11,675 |
| R44 | Robinson R44 II | | 8.97 without the main rotor / - / 3.27 | 1.17 | 109,503 / 52,512 / 7,803 / 1,236 | 9,161 |
| B06 | Bell 206B-3 JetRanger III | | 9.51 without the main rotor / - / 2.90 | 1.39 | 134,653 / 48,218 / 7,942 / 1,221 | 11,498 |
| E55P | Embraer Phenom 300 | | 15.65 / 15.92 / 5.10 | 3.00 | 303,442 / 95,950 / 12,842 / 1,394 | 21,303 |
| GLF4 | Gulfstream G-IV-SP | | 26.89 / 23.71 / 7.47 | 3.12 | 318,649 / 109,173 / 13,733 / 1,386 | 21,027 |

Lengths are those of the aircraft as it stands on its wheels. The PC-12 and the SF50 are files of their own (`js/aircraft/models/`, sha256 79f52116... and 985f36f6...; `docs/phase3_models.md`, `docs/phase3_sf50.md`). These are all nine types of the first wave.
Types without a model are drawn as plain stand-ins (`js/aircraft/placeholder.js`), and so is an aircraft that a recording shows by its class only (`js/live/replay_classes.js`).

- **A file is loaded when the first aircraft of its type comes into view** or a parked plane of the photograph is near enough to need it, once, and drawn for all aircraft of the type in one draw per level. All nine files are 16.8 MB. Reading one takes 0.3 to 0.6 s of processor time and 5.6 to 7.5 MB of graphics memory for its points and
  triangles, a jet about as long and 12 to 13 MB (the time measured in Chromium with software rendering, the memory computed from the sizes of the buffers; no graphics chip was measured).
- **Many at once.** Sixty aircraft, all nine types mixed, come to 1.49 million triangles by the count of the design (limit 1.6). In the app, 47 small ones on the Green Ramp and 13 jets beside them took 2.0 to 2.5 million in 41 to 44 draws from places beside them, sixty packed as tightly as they fit
  2.6 million from their middle; twenty of one jet type 0.3 to 1.9 million in 6 to 15 draws. The nine types and the two hero models need 157 of the 256 lamp tables that every device has.
- **Levels.** L0 up to 25 mm a pixel on the aircraft, L1 up to 80 mm, L2 up to 400 mm, L3 beyond (720 lines, 45 degrees: 22 m, 70 m, 350 m). Around each change both levels are drawn in alternate pixels.
- **One model stands for every version of a type code.** C172 and C182 are the codes of all fixed-gear versions, P28A covers many versions of the PA-28 since 1960, B06 also the longer 206L, GLF4 also the first G-IV, the G300 and G400 and the slightly longer G350 and G450 (each type's `FACTS.md` lists what differs). The card names the version that is drawn. The C150 and the SR22T have codes of their own and the same outer dimensions
  within 2 % (FAA Aircraft Characteristics Database), so they take the 152 and the SR22; the card says that too. The C72R keeps the stand-in: it has retractable gear.
- **Paint.** Three layouts a class and 16 palettes, own designs; which one an aircraft wears is drawn at random for each browser, for an aircraft that is shown by type only each time the page is opened (`js/aircraft/liveries.js`); the parked planes of the photograph wear the same paint in every session. Pairs close to a maker's scheme are left out (`js/aircraft/livery_tables.js` `EXCLUDE`).
  No name, logo or registration.

## What moves, and by which rule

Nothing of it is in the data; every rule is inferred (`js/live/aircraft.js`, header): propeller and rotor speeds from each type's file, flaps by the phase of flight at the settings of the type, control surfaces from the drawn motion, lamps as `js/env/aircraft_lights.js` says (the seven small types and the Phenom 300 taxi with their landing lamps, dimmed to a taxi light; type GLF4 has taxi lamps of its own on the nose leg). A running propeller is a blur measured on its blades, with a closed spinner (`docs/phase3_models.md` 16.14). Parked elevators hang by
0.54 of their down travel, those of the SR22 stay in line (its trim springs hold them). The wheels turn on the C152 and the jets: fairings hide them on the others.
The jets also fold their gear in 6 s, move their flaps at 2 degrees a second, raise the spoilers on the landing roll, and start the port engine 20 s before the starboard one when they stand; once an aircraft rolls, both wind up at once.

**On the ground an aircraft stands on all its wheels**, on a slope too (`js/live/aircraft.js`, `Site.tilt` of `js/world/site.js`). Before, every body stayed level: with the longest wheelbase of the library, 11.6 m, the nose wheel was 3 cm off the ground at the median place of the pavement and more than 7 cm at five places in a hundred.

The traffic engine takes the place of the wheels and the angle at which the tail touches from the drawn model (`fleet_index.js` `frame`, `frame.tail`). What that changed is in `docs/phase2_run.md` section 19.

## Sources

Per type in `tools/models/fleet/types/<type>/FACTS.md`: every number with its source, or marked inferred. The list of documents with their terms: `docs/ATTRIBUTION.md`. The files are own work; their sums are in `js/aircraft/models/fleet/SOURCES.json`.

## Limits

- Shapes between the printed dimensions follow the makers' drawings and photographs by eye and by measuring; how far each type stays off the drawings is stated in its `FACTS.md` (a few millimetres to some 4 cm; the larger jet follows two photographs in the public domain, not a drawing: outline of the body within 3 cm).
- The cabin is drawn as seen from outside. No doors open.
- The panes of L2 and L3 are opaque, with one colour that matches the clear panes of L1, darker toward straight ahead (`docs/phase3_models.md` 16.13).
- The test for closed surfaces looks through a type on a grid of at most 9 million points: 5 mm on the small types, 10 mm on the larger jet, where it found a planted hole of 40 mm and missed one of 24 mm. On a grid of 5 mm the larger jet shows 21 small slits in L0 and 31 in L1, a few grid points each (about 2 cm at the places the test names, joints of the wing, a fitting and an engine); at the four places looked at, none can be seen from 2 m.
- Small faults seen from a few metres only stand in the result pages under "Later" and in `docs/KNOWN_FLAWS.md` section B (B48, B52, B54, B55, B60).
