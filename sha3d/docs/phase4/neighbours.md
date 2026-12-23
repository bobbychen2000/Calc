# The aircraft beside the hero: round engines, a new 787, fans by engine, beacons (Phase 4)

What stands and rolls beside the 777 of the film: A320 family (also as C919), 737, A330, A350, 787. Everything is inferred (`inf`) unless a source is named; photographs were looked at and measured, never copied.

![A320 with 36 blades, A320neo with 18, A330 with 26 that turn the other way, 787-9; below: the 787-9 beside the 777 in the film](neighbours.jpg)

## Newer model files

`data/models/<key>-r2.sfom`, seven files, 5.5 MB, copies of our own from San Francisco's branch `wf/scene` (`data/models/SOURCES.json`: commit, SHA-256, FlightGear source, GPL-2.0). We do not depend on their folder for them.

| File | What is new | Texture layout | Triangles before / now |
|---|---|---|---|
| `a319-r2 a320-r2 a321-r2` | round cowls, inlets with a lining, real fans | as before | 17,000 - 19,000 / 25,000 - 30,000 |
| `b738-r2` | the same (the cowl keeps its flattened shape) | as before | 27,000 / 41,000 |
| `a333-r2`, `a359-r2` | the same | as before | 18,000, 44,000 / 31,000, 59,000 |
| `b788-r2` | GEnx-1B with 20 chevrons, joints, hatches, core and plug; pylons, wing tips, flap-track fairings | **new** | 15,000 / 120,000 |

- `js/live/models.js` `NEWER`: only the tiers with close-up detail load them (high and ultra, `minBudget`). Phones and the medium tier keep the files of `../sfo3d/data/models/`, and so does the copy for Claude
  (`window.SHA_MODEL_NEW = ''`; it has the flaps switched off in the same way). A newer file that cannot be had: the old one is taken, with a line in the console. `window.SHA_MODEL_NEW` can also name another folder.
- The **key** of a model stays (`a320`), so `fit.js`, the rig, the wing tips and the liveries do not notice. What belongs to one **file** goes by the name of the file: the flaps (`data/highlift/a320-r2.bin`, made by
  `node tools/aircraft/build_highlift.mjs` for both files) and the 787's liveries (`data/liveries/<CODE>/b788-r2@b789-*.webp`; `M.layout`).
- Flat sides of the cowl: A320 family 5.0 mm off the round before, 1.1 mm now; A330 8.9 / 0.9; A350 7.1 / 0.7; 737 7.5 / 1.6; 787 9.7 / 0.2 (cuts at five stations, 98 % of the directions).
- In node: `readModel('a320-r2')` reads the newer, `readModel('a320')` the old file; `newest('a320')` gives the name (`tools/aircraft/sfom.mjs`).

## Liveries of the 787

`python3 tools/liveries/bake.py CSH --types B789` paints every 787 twice, for the old and for the new layout (`SECOND` in `bake.py`): Shanghai, Hainan, Juneyao, Japan Airlines 787-9, All Nippon 787-10. The drawings of the
airlines were not touched; the new layout has 49.5 pixels a metre on the body (24.5 before), so titles are sharper. The plain white skins of the 787-9 and -10 are copies of San Francisco's (`data/liveries/_N/`, `NEUTRAL2` in `merge.py`).

## Fans by engine

`js/aircraft/rig.js` `ENGINES`, `ENGINE_OF`, `engineOf(type, airline)`. The wheels and fans of an aircraft near the camera are drawn anew anyway (`moving_parts.md`); they now get the blades of the engine the aircraft has,
not those of the file. One mesh per model and kind of blades; on phones (low tier) all aircraft of a model share one fan as before, so nothing is added there.

| Engine | Blades | Turns, seen from behind | Drawn on | Source |
|---|---|---|---|---|
| CFM56-5B | 36 | clockwise [inf] | A319, A320, A321 of most airlines | blades: AviationPros 12328944 ("half of the CFM56-5B's", LEAP 18) |
| V2500 | 22 [inf] | clockwise [inf] | A32x of China Southern, Juneyao, Shenzhen, Tianjin, Air Macau [inf; Juneyao: maker's release of 2015] | Aircraft Commerce 56 (picture caption) |
| CFM56-7B | 24 | clockwise | 737-700, -800 | NTSB AAR-19/03 |
| LEAP-1A | 18 | clockwise [inf] | A320neo, A321neo of China Eastern, Spring (makers' releases of 2017) and all others not named below [inf] | Aircraft Commerce 123 |
| PW1100G | 20 | clockwise [inf] | neo of Shenzhen (RTX, 8 Nov 2022), Korean Air (AIN, 11 Feb 2020), Juneyao (CAPA headline), Air China [inf] | Aircraft Commerce 123; CAA New Zealand type acceptance report |
| LEAP-1B, LEAP-1C | 18 [-1C inf: as -1A] | clockwise [inf] | 737 MAX, C919 | AviationPros |
| Trent 700 | 26 | **anti-clockwise** | A330 | EASA E.042 |
| CF6-80E1 | 34 [inf] | clockwise [inf] | A330 of China Airlines, EVA Air [inf] | - |
| Trent XWB-84 | 22 | **anti-clockwise** | A350 | EASA E.111 |
| GEnx-1B | 18 | **anti-clockwise** | 787 (Juneyao: GE release, Nov 2017; the others inf) | EASA IM.E.102 |
| Trent 1000 | 20 [inf] | **anti-clockwise** [inf: family] | 787-10 of All Nippon [inf] | - |
| GE90-115B | 22 | clockwise | 777-300ER (its own fan, `fan_ge90.js`) | NTSB ENG13IA033 |

- Sources of the numbers and directions beyond the web pages above: `docs/research/engines_neighbours.md` and `engines_777_787.md` of San Francisco, read on 22 December 2026.
- China Southern flies both engines on its neo; most have the LEAP (Safran, 7 Dec 2026). All its neo are drawn with the LEAP.
- A fan that turns the other way is the mirror image, blades and mark on the spinner (`rotorMesh`, extra z = 1; `js/aircraft/detail_rotor.js`). Old fans of bare titanium are grey (`ti`), composite and coated ones dark with a metal edge.
- **Not right yet:** the nacelle of a neo or a C919 is that of the older A320: the real LEAP-1A fan is 1.98 m wide, ours 1.6 m. It needs a new nacelle and with it a new texture layout. The 36 blades of the CFM56-5B have no snubbers.

## Beacons

`js/live/models.js` `lightAnchors` / `seat()` (forked from sfo3d@f8ec36ed): the red beacons sit in the model's own lamp, or 0.12 m off the skin on the centre line above and below the wing box. Before, they were measured from the
highest and lowest corner of the middle section: 3.8 m under the crown of the 737-800 and MAX (inside the belly), on the crown instead of the belly on the A330-200, 0.2 to 0.5 m off the skin on the 787 and the distant 777.

## Tests

```bash
node tools/aircraft/test_neighbours.mjs                 # 62 checks: files, cowls, old corners, fans by engine and direction, beacons of 15 types, 787 liveries, which tier loads what
node tools/aircraft/test_flaps.mjs                      # 178 checks, the newer files included
node tools/aircraft/test_wing_stretch.mjs --newer       # the stretched types on the newer files
node tools/aircraft/build_highlift.mjs --check          # 14 flap files as the cut gives them
```
