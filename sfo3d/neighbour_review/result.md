# Neighbour airliners: round cowls and real fans (brief 68), 22 Dec 2026

Branch `wf/neighbours`. All six points of the brief are done, for 14 model files (777-200, A319, A320, A321, A330, A350,
737, 757, E170, E175, E190, CRJ200, CRJ700, CRJ900). No texture coordinate was moved and nothing was repacked.
`b77w`, `b788`, the cockpits, gear, flaps and livery designs were not touched.

`obs` = read in a source, `inf` = inferred.

## Pictures

| Picture | What it shows |
|---|---|
| `engines_777_a321.jpg` | 777-200 and A321neo from 15 m in front, before and after |
| `engines_757_737.jpg` | 757-200, 737 MAX 9, 737-800 |
| `engines_a319_a320.jpg`, `engines_a330_a350.jpg`, `engines_regional.jpg` | the other types |
| `engines_side.jpg` | four types from the side |
| `film_p1_tug.jpg` | take-off film, N799UA behind the tug: whole frame after, and its engine enlarged before and after |
| `film_last_dock.jpg` | arrival film, shots `last` and `dock`: the neighbours enlarged, before and after |
| `root_773.jpg`, `root_773_plug.jpg` | wing root of the 777-300; the plug moved as the brief said, and why not |

The film pictures are stills made with the film tool and the shots' own cameras, at 1920 x 1080. Exposure: `p1_tug` as in the
shot list (15.2); `last` and `dock` fixed at 15.0 instead of metered. The `dock` still was made before the last change of the inlet
colours (no inlet can be seen in it). No film was rendered.

What the viewer gets: in `p1_tug` a real fan and a round lip instead of a flat picture. In the arrival shots the neighbours' engines are
only 40 to 110 pixels wide at 1920 x 1080, so there the difference is small.

## What was done

1. **Cowls and lips** (`tools/models/round_engines.py`). Every engine triangle is split round the engine's axis, the new corners
   lie on the curve through the old ones. The old corners stay the first ones of the file, byte for byte (place, texture
   coordinates, zone), so all liveries fit as before. Exception: the A330 needed a slightly wider number grid, its old corners
   are within 0.2 mm.
2. **Fans.** Flat pictures and paper blades are out. In their place: a rotor of closed, twisted blades with a spinner, a barrel that
   starts at the rear edge of the old lip, a casing and a dark wall. Nobody sees through the engine. The colours are darker than bare
   titanium and liner (`inf`, set by eye on `p1_tug` and `last`): far aircraft have no shadow inside the inlet and looked white there.
3. **Both fans turn in the app.** The file names its fans (`head.fans`), `findFans` takes that list. Measured in the drawn picture on
   777-200, 757, A330, A320 and 737 MAX 9: port and starboard both turn, in the direction of the table below.
4. **737.** One file serves the NG and the MAX, so it holds both fans (CFM56-7B, 24 blades; LEAP-1B, 18 blades); each type
   draws only its own.
5. **Can be run again.** The step recognises a finished file and leaves it alone; `tools/liveries/atlas.py` calls it at the end of a build.
   After a merge: `python3 tools/models/round_engines.py`.
6. **Wing root of the 777-300.** The 18 triangles are repaired, `test_wing_stretch` looks from the body radius outward, `WING_AFT` is in
   `stretch.js`.

## Engines

Fan drawn = tip diameter in the model's units (1 unit = 0.98 to 1.03 m), limited by the inlet the model has.

| Model | Engine drawn | Blades | Real fan | Fan drawn | Direction seen from behind |
|---|---|---|---|---|---|
| 777-200 | PW4077 | 22 `obs` [1] | 112 in `obs` | 2.92 | clockwise `inf` (not found) |
| A321 | PW1133G-JM | 20 `obs` [2] | 81 in `obs` | 1.74 | clockwise `inf` (not found) |
| 757 | RB211-535E4B | 22 `obs` [3] | 74.1 in `obs` | 1.84 | **anti-clockwise `inf` (family)** [4] |
| 737 NG | CFM56-7B | 24 `obs` [5] | 61 in `obs` | 1.55 | clockwise `obs` (brief) |
| 737 MAX | LEAP-1B | 18 `obs` [6] | 69.4 in `obs` | 1.55, times 1.14 on the MAX | clockwise `inf` (not found) |
| A319, A320 | V2527-A5 | 22 `inf` [7] | 63.5 in `obs` | 1.62, 1.64 | clockwise `inf` (not found) |
| A330 | Trent 772B | 26 `obs` [8] | 97.4 in `obs` | 2.49 | anti-clockwise `obs` [8] |
| A350 | Trent XWB-84 | 22 `obs` [9] | 118 in `obs` | 2.95 | anti-clockwise `obs` [9] |
| E170, E175 | CF34-8E5 | 28 `inf` | 46.2 in `obs` [10] | 1.18 | clockwise `inf` |
| E190 | CF34-10E | 24 `inf` | 53 in (Wikipedia) | 1.30 | clockwise `inf` |
| CRJ700, 900 | CF34-8C5 | 28 `inf` | 46.2 in (as CF34-8E) `inf` | 1.18 | clockwise `inf` |
| CRJ200 | CF34-3B1 | 28 `inf` | 44 in (Wikipedia) | 1.04 | clockwise `inf` |

Twist, chord, hub size and spinner shape are `inf` everywhere. The blade generator is Hayward's
(`hwd3d/tools/models/fleet/parts/fan.py`, commit 2fa8df7a), thinned out for these models.

Which engine the aircraft in the films have, FAA civil register, read 22 Dec 2026 (`obs`): N799UA and N782UA 777-222, P&W PW4000;
N79011 777-224, GE90-90B; N54561 A321-271NX, PW1133G-JM; N12109 and N13138 (757-200) and N57855 (757-324), Rolls-Royce RB-211.
N79011 (gate G3, seen in `dock`) is drawn with the PW4077's fan. The GE90 has 22 blades too and also turns clockwise (brief).

Sources, all read 22 Dec 2026:
[1] The Air Current p=8281, Aerossurance p=17744, NTSB papers on UA1175 and UA328.
[2] New Zealand CAA type acceptance report for the A320/A321neo.
[3] Aircraft Commerce issue 59; EASA type-certificate data sheet E.061 issue 5.
[4] E.061 does not state a direction. The sheets of the Trent 700, 800 and XWB all say anti-clockwise from the rear, and the RB211-535 is
their forerunner. **This departs from the brief's "unknown stays + 1"**; to undo it, set `turn=1` for `b752` in `ENGINES` and rebuild.
[5] NTSB AAR-19/03; Aircraft Commerce. [6] aviationpros.com article 12328944.
[7] Aircraft Commerce issue 56 for the diameter and wide-chord blades; the 22 comes from a picture caption only.
[8] EASA E.042 issue 7 ("anti-clockwise direction when viewed from the rear"); Rolls-Royce poster.
[9] EASA E.111 issue 20; Rolls-Royce poster. [10] GE data sheet.

I wanted to settle the open directions with dated photographs. Wikimedia Commons refused the searches (HTTP 429, also after
waiting), so they stay `inf`.

## Checks

| Model | Longest flat side off the true arc, before → after (mm) | Unevenness of the outline, before → after (mm) | Triangles added | File, kB added |
|---|---|---|---|---|
| 777-200 | 9.0 → 1.8 | 6.6 → 2.9 | 14,782 | 133 |
| A321 | 25.6 → 2.1 | 9.1 → 7.1 | 10,756 | 96 |
| 757 | 6.7 → 1.7 | 5.3 → 2.0 | 7,614 | 74 |
| 737 | 19.1 → 1.8 | 17.2 → 3.9 | 14,189 | 126 |
| A320 | 26.1 → 1.9 | 9.9 → 5.7 | 8,377 | 80 |
| A319 | 26.1 → 1.9 | 9.8 → 5.8 | 8,379 | 79 |
| A350 | 10.1 → 1.8 | 8.4 → 2.3 | 14,747 | 168 |
| A330 | 15.6 → 1.7 | 11.1 → 1.7 | 12,594 | 124 |
| E175 / E170 / E190 | 11.3 → 1.8 | 8.0 → 2.1 | 9,325 / 9,374 / 8,826 | 89 / 89 / 85 |
| CRJ700 / CRJ900 | 6.5 → 1.6 | 4.9 → 1.2 | 8,774 | 74 / 75 |
| CRJ200 | 20.8 → 1.8 | 8.7 → 2.8 | 10,222 | 83 |

Limits of the brief: 15,000 triangles and 250 kB. The wanted roundness of 2 mm holds for the sides between corners (A321: 2.1 mm).
The second column is larger on some types because the old corners must stay, and they lie up to several millimetres off a smooth curve.

`test_round_engines.mjs` (new) passes on all 14 models: old corners unchanged, no new open edge, number of blades, direction, both fans
found, cost, and lines of sight into every inlet. Also passed after the last change: `test_wing_stretch` (18 types), `test_flaps`
(153 of 153), `test_gear_rig`, `skin_check --baseline` (no row worse by more than 0.15 m), `run_gates.sh`, `build.mjs --app`.

## Where this departs from the brief

- **Wing root:** the aft plug of the 777-300 was not moved by 0.35 m. Moved so, it pulls 155 body triangles, windows among them
  (`root_773_plug.jpg`). A small rule gives the inner end of the root to the wing instead; the repair is the same.
- **757 fan direction:** see [4].

## Left open

- **A321neo:** the model has the nacelle of the older A321. The real neo fan is 81 in across, this inlet has room for 1.74 m. It needs
  a new nacelle, and so new texture layout.
- **One engine per file:** every A319 and A320 gets the V2500, every 777-200 the PW4077, every 757 the RB211.
- **All fans turn at the same speed** (`stepFans`, 2,355 rpm at full power, the GE90's). Small fans really turn faster.
- **CRJ200:** the fan is about 7 % too small, the model's duct is that narrow.
- **For the livery lane, seen in the take-off film (`p1_tug`, after 3.5 s, right of the bridge column):** United's paint of the 777-200
  (N799UA) has a large black blotch on the nose, where the black cheat line spreads over the tip. It was there before this work.
- **For the livery lane:** core cowl and nozzle of the 737 and 777 have the engine's blue where bare metal would be right (seen from
  behind in `last`); so has the inside of the inlet lips of the 757, 737 and A320 family.
- **Old patches of the texture layouts**, unchanged by this work: blue and white wedges inside the lips of the 737, 757 and A320
  family, a toothed colour edge in the nozzles of the 777, 737 and A350, speckles in the lip of the E190 and on the pylon of the A350.
- After the merge with `wf/engines` and `wf/gear`: run `round_engines.py` and `test_round_engines.mjs` once more.
