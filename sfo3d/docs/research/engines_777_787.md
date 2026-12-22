# Engines of the 777-300ER and the 787, and the 777's fin fillet, against photographs (22 Dec 2026)

Stations are metres aft of the inlet's highlight ("lip"), unless stated. `obs` = read off a picture or a document, `inf` = concluded.
"Ours" = the models before this work (`data/models/b77w.sfom`, `b788.sfom` of 22 Dec 2026). No photograph is in the repository;
sources, licences and SHA-256 are in `docs/ATTRIBUTION.md`.

## Pictures used

| Key | What | Date | Source |
|---|---|---|---|
| U23 | United 777-300ER N2749U, side view in flight with the flaps partly out, San Francisco Fleet Week | 8 Oct 2023 | DVIDS 231007-N-PA221-2001, public domain |
| J24 | Japanese government 777-300ER, side view, Joint Base Andrews | 8 Apr 2024 | DVIDS image 8575990, public domain |
| N1 / N2 / N3 | NASA's 777-200ER N577NA, two air-to-air side views and one on the ground. Same fin; its GE90-94B nacelle is **not** the -115B's [inf from type and size] | Jul / Aug 2026 | NASA image library, public domain |
| B1 | Boeing's gallery, 777-300ER side view (may be retouched) | undated | boeing.com/commercial/777 |
| B7 | Boeing's gallery, 777-300ER, front quarter, sun on the fan | undated | the same |
| G1 | GE90-115B on a 777, close-up of the inlet and the cowl's side | undated | geaerospace.com, GE90 page |
| G2 | GE90-115B in the assembly hall, fan from the front quarter | undated | the same |
| G3 | GE90 no. 3000 at its handing-over, on the wing, from the front | undated (report of the delivery) | ge.com/news |
| X1 | GEnx-1B on a 787, from behind | 17 Nov 2013 (Exif) | geaerospace.com, GEnx page |
| X2 | GEnx cowl from the cabin window at sunset | 2 Aug 2014 (Exif) | geaerospace.com/news |
| X3 | GEnx-1B fan straight from the front (spinner without spiral) | 2018 (file name) | geaerospace.com, GEnx page |
| X4 | GEnx spinner and blades, close-up, Peebles test site | 27 Oct 2022 (Exif) | geaerospace.com/news |
| X5 | Iraqi Airways 787-8 from the front, spiral and blades clear | 13 Jul 2026 | DVIDS image 9816329, public domain |

**Not available from here:** Wikimedia Commons and Flickr refuse image downloads from this machine (robot policy, address range blocked); both were left
alone after the refusal. So there is no photograph of N71112 or N2639U themselves in this table, and several close-ups are undated press pictures. That is the
weak point of the evidence.

**How it was measured.** Fillet: a plane fitted through leading edge, trailing edge, tip and crown of the model (rms 5 cm), the outline traced in that plane. That
plane hangs on our own fin, so it gives the shape of the fillet only, not the fin's place or size. Fin and flap-track fairings: a camera fitted to the five doors, the nose and
the fuselage's outline of U23 (rms 0.6 px, 1 px = 7.6 cm), the fin left free; the butt lines of the fairings from Boeing's plan view.
Cowls: a pinhole camera fitted to the cowl's silhouette, nozzle and rings with the ring stations as unknowns. Spinners: camera and spinner shape fitted to
the rim, the tip and the silhouettes (residual about 1 % of the radius), then the surface unrolled.

## 777-300ER

| What | Measured [obs] | Ours | Shanghai project | Decision |
|---|---|---|---|---|
| Fin fillet: length ahead of the extended leading edge, height above the local crown | reach at the crown 0.37 (U23), 0.59 (J24), 0.39, 0.47, 0.33 m (N1-N3); joins the straight edge 0.32-0.38 m above the crown; along the body about 0.9 +- 0.2 m long, 0.4 +- 0.1 m high | 4.3 x 1.5 m | 1.4 x 0.8 m | measured curve (below). The large fillet came from the planning drawing's outline and is on no photograph |
| Fin, leading edge at 4 / 12 m above the axis, metres aft of the nose | 62.23 / 70.10 (Boeing D6-58329-2 Rev G section 2.2.2, side view); 62.5 / 70.4 +- 0.25 (U23); 62.13 / 69.82 (N2639U, 24 May 2026, camera of the paint lane, `tools/liveries/united_globe.py`) | 61.76 / 69.42 | - | **62.30 / 70.10**, mean of the three, +- 0.15 |
| Fin, trailing edge at 4 / 12 m | 69.89 / 72.99 (2.2.2); 69.9 / 73.2 +- 0.3 (U23); 69.19 / 72.48 (N2639U) | 69.30 / 72.41 | - | **69.70 / 72.85**, +- 0.3: the photographs disagree by 0.7 m |
| Fin, height of the tip above the axis | 12.83 (2.2.2), 12.9 (from the clearances in 2.3.2), 12.7 (U23), 12.72 (N2639U) | 12.28 | - | **12.80 m**, +- 0.1 |
| Flap-track fairings: butt line, front end, tip (flaps up) | butt lines 8.32 / 13.73 / 19.14, tips at 40.70 / 42.00 / 43.77 (2.2.2). U23, flaps partly out: 36.9 to 40.7, 37.6 to 42.4, 40.4 to 44.3; the front ends fade into the wing, the inner one can be followed to 36.2 | 34.7-37.7, 36.1-38.6, 39.1-41.3: they ended 1.8 to 2.8 m ahead of the trailing edge | - | **36.30-40.75, 37.30-42.00, 39.90-43.80**, +- 0.3; 4.45, 4.7 and 3.9 m long |
| Flap-track fairings: depth below the wing, width | depth 0.59-0.64 (middle), 0.42-0.56 (outer) on U23; a joint at 40-45 % of the length; width 0.46 in Boeing's front view | 0.8-0.9 deep, 0.42-0.54 wide | - | depth 0.66 [inf] / 0.62 / 0.55, width 0.54 / 0.52 / 0.48 [inf] |
| Ram-air inlet | a flush rectangle in the skin's colour, 2.0-2.1 m long against the windows' pitch, about 0.40 +- 0.1 wide, its floor sinking aft; only the rear third is a dark mouth, with a bright lip (N577NA landing and on the ground; J24 shows the bright lip) | a black wedge 0.7 m long, pointed forward | - | shadow under the upper edge that deepens towards the mouth, bright lower wall (it faces up), rounded mouth over the last 0.4 m, no line at the front; place +- 0.3 m |
| Wing's leading edge at the root | round nose, a separate slat end, an oval landing light behind glass just inboard of it (N577NA) | five flat facets, the slat a flat plate with a ragged end | - | round, with the dark lens; the inner slat round as well, its end laid 3 cm over the root's curve [inf] |
| Joint fan cowl / reverser cowl | 2.94 +- 0.10 (B1), 3.15 +- 0.15 (G1); U23 only a faint step at 3.2-3.6; the -94B on N577NA: 58.5 and 58.9 % of the cowl | 2.60 | 3.26 (63 %) | **3.08 m = 60 %, +- 0.12** |
| Joint inlet / fan cowl | 1.08 +- 0.05 (B1), 1.10 +- 0.06 (G1) | none | - | **1.10 m** |
| Pylon's front | a ridge leaves the fan cowl at about 1.85 and stands 0.29 above the cowl's crown at 2.9-3.0 (B1, G1, N577NA) | starts at 2.46, 0.13 high at 2.95 | - | moved forward |
| Core ring, nozzle exit, plug tip | 6.27-6.37, 6.67-6.84, 7.93-8.05 (B1); 6.09, 6.55, 7.80 (Boeing D6-58329-2 section 2.2.2) | 6.10, 6.56, 7.90 | - | kept: within the scatter of the two sources |
| Inlet plane | lip's top 0.2-0.3 m ahead of its bottom (G1) | 0.11 m | - | slightly more lean |
| Outside of the cowl | latches along the keel line, hatch rectangles, drain mast below; no large markings (G1, N577NA) | none | - | keel split, latches, hatches |
| Core cowl | light bare metal, rectangular hatch outlines and seams, a ring joint before the nozzle, dark plug; heat shield (dark grey wedge) under the pylon (B1, N577NA) | darker, plain | "light core cowl with hatches, nozzle ring, vented plug" | built; **vents in the plug are not visible on any picture here [inf: left out or faint]** |
| Fan blades | faces almost black in shade (sRGB about 20), 37-62 in the sun, gaps 13-23; the shape is read through broad grey leading edges (35-64), a soft sheen on the outer half and dark metal tip caps (G1, G2, B7) | faces black, no sheen in shade | - | sheen and leading edge, not a grey face |
| Fan case | black ring with bolt heads ahead of the blades, a light brownish-grey rub strip over the tips, grey liner ahead (G1, G2) | plain liner | - | ring and strip |
| Spinner's spiral | a round blob at the tip, r 0.08 of the spinner's radius, then a crescent that winds **clockwise seen from the front** through about 270 deg, inner / outer edge 0.33 / 0.46 of the radius at mid length and 0.40 / 0.53 at the square end (G1, G2, G3 agree) | 470 deg, the other way round, thin | - | redrawn |

Fillet, distance of the outline ahead of the extended straight leading edge, mean of the five (standard deviation 0.04-0.11 m):

| height above the crown, m | .03 | .06 | .10 | .15 | .20 | .30 | .40 | .50 | .70 | 1.0 |
|---|---|---|---|---|---|---|---|---|---|---|
| ahead, m | .46 | .40 | .33 | .27 | .20 | .12 | .08 | .06 | .05 | .04 |

## 787 (GEnx-1B)

| What | Measured [obs] | Ours | Decision |
|---|---|---|---|
| Direction of rotation | **counter-clockwise seen from behind**: EASA type certificate data sheet IM.E.102 issue 12 (fan and low-pressure compressor "driven counterclockwise (Aft Looking Forward)"); X3, X4, X5 show the leading edges on the matching side. The GE90 turns the other way (G1, G2: blades and spiral opposite) | like the GE90 (clockwise seen from behind: NTSB ENG13IA033, as cited by the Hayward project) | blades of the other hand, and the film's fan turns the other way |
| Joint fan cowl / reverser | 3.35 +- 0.15 (X2), 2.80 +- 0.10 (X1): the two pictures disagree by more than their formal errors (cowl shape between them [inf]) | none | **3.08 m, +- 0.3** |
| Joint inlet / fan cowl | 1.20 +- 0.10 (X2) | none | **1.20 m** |
| Rear edge of the bare metal lip | 0.77 +- 0.08 (X2) | 0.55 | **0.75 m** |
| Ring at the rear of the reverser sleeve | 4.69 +- 0.05 (X1), 4.85 +- 0.12 (X2) | none | **4.72 m** |
| Core cowl | gold-coloured bare metal with rivet rows and rectangular hatch outlines, dark duct ahead of it (X1) | pale metal | warmer tone [the tone depends on the light: inf], hatches |
| Spinner | length / base radius 1.58; r = 1 - (1 - s)^1.34 (X4) | 1.48 | 1.58 |
| Spiral | white cap on the tip (to s = 0.055 of the length), from it a band of constant width 0.13 of the length (0.12 m) through 380 deg to a square end, **anticlockwise outward seen from the front**; X4 and X5 unrolled agree within 0.02 | thin ribbon with pointed ends, the other way round | redrawn |
| Blade from the front, in polar form (X3, spinner rim = 1): width at r 1.09 / 1.40 / 1.79 / 2.03 / 2.34 / 2.50 | 7.5 / 8.4 / 13.6 / 16.7 / 19.2 / 20 deg: the blades start to overlap at r = 2.5 (86 % of the tip radius) and are nearly axial at the root | 27 deg stagger at the root, 62.5 at the tip | nearly axial at the root, wider and more twisted outside |
| Leading edge from the front | root 5.7 deg behind the mid span, straight from r 2.0 to the tip; the metal sheath covers 3.75-4.4 deg = 0.034-0.093 m seen from the front | 0.02 m | sheath about 18 % of the chord |
| Behind the blades | hub gap, then stator vanes of the booster from r 1.37 to 1.80 (0.66-0.88 m), a light splitter ring; outside it the dark duct (X3) | one dark disc; through the gaps at the top one could see the painted front end of the pylon, which stands in the duct from 2.15 m on (found with oblique rays: probably the "blue inner cowl" of the film [inf]) | splitter ring and vanes, dark duct, a dark fairing round the pylon's front |

Shape of the band's outer edge (s in parts of the spinner's length) every 30 deg from its start:
.075 .125 .180 .220 .262 .302 .343 .395 .425 .443 .460 .480 .512, end at 380 deg .54. Drawn as a smooth curve through these, at most .01 from them.
