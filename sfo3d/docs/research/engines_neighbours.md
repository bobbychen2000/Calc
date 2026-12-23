# Engines of the neighbouring airliners: blades, diameters, directions

Read on 22 Dec 2026 for `tools/models/round_engines.py` (table `ENGINES` there), which gives 14 model files round cowls and real fans; test: `tools/models/test_round_engines.mjs`.
`obs` = read in a source, `inf` = inferred. The 777-300ER and the 787 are in `engines_777_787.md`.

## Table

Fan drawn = tip diameter in the model's units (1 unit = 0.98 to 1.03 m), limited by the inlet the model has.

| Model | Engine drawn | Blades | Real fan | Fan drawn | Direction seen from behind |
|---|---|---|---|---|---|
| 777-200 | PW4077 | 22 `obs` [1] | 112 in `obs` | 2.92 | clockwise `inf` (not found) |
| A321 | PW1133G-JM | 20 `obs` [2] | 81 in `obs` | 1.74 | clockwise `inf` (not found) |
| 757 | RB211-535E4B | 22 `obs` [3] | 74.1 in `obs` | 1.84 | **anti-clockwise `inf` (family)** [4] |
| 737 NG | CFM56-7B | 24 `obs` [5] | 61 in `obs` | 1.55 | clockwise `obs` [11] |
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
N79011 (gate G3, seen in `dock`) is drawn with the PW4077's fan. The GE90 has 22 blades too and also turns clockwise [11].

Sources, all read 22 Dec 2026:
[1] The Air Current p=8281, Aerossurance p=17744, NTSB papers on UA1175 and UA328.
[2] New Zealand CAA type acceptance report for the A320/A321neo.
[3] Aircraft Commerce issue 59; EASA type-certificate data sheet E.061 issue 5.
[4] E.061 does not state a direction. The sheets of the Trent 700, 800 and XWB all say anti-clockwise from the rear, and the RB211-535 is
their forerunner. To undo it, set `turn=1` for `b752` in `ENGINES` and rebuild.
[5] NTSB AAR-19/03; Aircraft Commerce. [6] aviationpros.com article 12328944.
[7] Aircraft Commerce issue 56 for the diameter and wide-chord blades; the 22 comes from a picture caption only.
[8] EASA E.042 issue 7 ("anti-clockwise direction when viewed from the rear"); Rolls-Royce poster.
[9] EASA E.111 issue 20; Rolls-Royce poster. [10] GE data sheet.
[11] Directions read by the Hayward project: CFM56-7B in NTSB AAR-19/03 (page 27 of the PDF), GE90 in NTSB ENG13IA033 (page 4).

The open directions could not be settled with dated photographs (the image search was refused), so they stay `inf`.

## What the rebuilding changed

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

The second column stays larger on some types because the old corners were kept (all liveries fit as before), and they lie up to several millimetres off a smooth curve.

## Known differences from the real aircraft

- **A321neo:** the model has the nacelle of the older A321. The real neo fan is 81 in across, this inlet has room for 1.74 m. It needs
  a new nacelle, and so new texture layout.
- **One engine per file:** every A319 and A320 gets the V2500, every 777-200 the PW4077, every 757 the RB211.
- **All fans turn at the same speed** (`stepFans`, 2,355 rpm at full power, the GE90's). Small fans really turn faster.
- **CRJ200:** the fan is about 7 % too small, the model's duct is that narrow.
