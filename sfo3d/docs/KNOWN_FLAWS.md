# Known flaws, untested points and open questions (state 23 December 2026)

Both films (United 857 take-off, United 900 arrival) are finished and delivered. This is the one list of what was left in.
The owner has seen it and is fine with it for now (23 Dec 2026: "Flaws seem fine. Keep them documented so when I got new
usage limits we can work on them"). **Nothing here is being repaired now.** Work can start from this list after the weekly
limit resets on Friday 25 December 2026, 11:00 UTC (6:00 ET), and only when the owner says so.

How to use it: take a row, look at it first in a picture, then repair. Set the state in the row. The two longer lists behind
it hold the proof of every point: `.wf/OPEN_ITEMS.md` (short, with reasons) and `.wf/ALL_ITEMS.md` (574 points, 226 of them
left out; the line numbers below, "L…", point into that file).

States: **open** · **not checked** (somebody reported it, nobody has verified it) · **owner** (needs a decision).

## A. Seen in the films

| Nr | Flaw | State | What is known, where to start |
|---|---|---|---|
| A1 | Thrust reversers do not open after landing | open | no moving parts in the engine models; said in the closing note of the arrival film |
| A2 | Landing lights are flat white discs | open | every view from the front with the lights on |
| A3 | Height readout about 30 ft too low on short final | open | marked "~" and explained in the closing note; the track is smoothed onto the runway, a change moves flare and touchdown |
| A4 | Ground round the gates soft up close | open | limit of the aerial picture (USDA NAIP, 0.6 m); needs drawn detail, not a sharper photo |
| A5 | Dark patches on a ramp (`c1_climb`), ragged light strip beside the runway (`l1_lineup`), apron asphalt slightly warm in tone | open | all in `data/terrain/surface.webp`; repair together |
| A6 | A few ramp roads not drawn; one road ends on open pavement (`taxi_lapse`) | open | 50-60 m of the real road are not traced |
| A7 | China Airlines 777 freighter is plain white | open | `t1_tower`, `l1_lineup`, `r2_brakes`, `r10_front`; needs its paint |
| A8 | Paint of parked neighbours partly a guess: N794UA may be in Star Alliance paint; N77539 and N67134 may still be in the old paint; N61115, N71112, N54561, N67481 drawn blue | open | needs dated photographs; marked `inf` |
| A9 | United 857's own 777 (N2639U) drawn in the older Globe paint | open | seen like that on 24 May 2026, inferred for 8 Nov 2026; port side, mirrored globe and the globe's place (30 cm further aft than on the photograph) also partly read or guessed |
| A10 | Dark blue goes nearly black in full shade | open | fin in `r7_north` |
| A11 | Fin of the Japan Airlines 777 has the tone of the sky for 1.5 s | open | `j1_cross` |
| A12 | 787: closed main gear door paler than the belly | open | `shore`; needs a new bake of the 787 textures |
| A13 | End wall of the United hangar block plain; fire boathouse without its pier | open | `t1_tower`; `c1_climb`, `c3_back` |
| A14 | Large high clouds are an even white, no halo round the Sun, no contrails | open | L319, L320 |
| A15 | Raised signs at holds 26, 48, 49 and 89 show both numbers; slab joints lie on one 7.62 m grid | open | `js/world` signs and pavement |
| A16 | Gear bays without pipes and structure | closed by the owner | 23 Dec 03:43Z: "Good enough" |

## B. Airport and surroundings (live page; not noticed in a film shot)

| Nr | Flaw | State | What is known, where to start |
|---|---|---|---|
| B1 | Central Garage roof about 14 m too high | open | drawn 23.6 m, lidar about 9.5 m |
| B2 | Garages A and G 1.8 m and 3.7 m too low | open | lidar |
| B3 | Broken dark dashes on the AirTrain trough at Long-Term Parking | open | cause not traced |
| B4 | Rail bridges of BART and Caltrain missing; earth wedges at the US-101 and Hillsdale ramps; two ramp ends 1.7-1.8 m above the ground near Holly Street | open | terrain and road lane |
| B5 | Toll plaza without canopy and booths; Dumbarton Bridge not built | open | |
| B6 | Roads cross too low over each other at Foster City (3.34 m, 3.48 m) and John Daly Blvd (4.71 m) | open | |
| B7 | Green taxiway shoulders with wavy outer edges seen from the air; some borders of grass and pavement wavy | open | taken from the photograph |
| B8 | Painted at the airport but not drawn: non-movement boundary, yellow direction boxes, some stand lines; a few loose line ends and an unexplained hold line on taxiway K | open | places in L275-L279 |
| B9 | The live page's push-back and line-up steer with a swinging tail | open | the cure (`pathfit`) works in the film only; live steering needs its own round of tests |
| B10 | "Live" on the replay page only means that the replay is running | open | wording in `js/live/ui.js` |
| B11 | Obstruction lights, windsocks, rotating beacon and stars not drawn; night is black outside the lit areas; garages dark at night | open | lighting questions, see F4 |
| B12 | Terminals are placeholders in detail; Boarding Area A glazing and new solar roof missing | open | L364-L366 |
| B13 | Terrain ends at the eastern shore; land outside 27 x 27 km only painted; trees are blobs from close by | open | |
| B14 | Without the local program the page can ask adsb.lol only once in 3 minutes | on purpose | free limit of 500 requests a day |

## C. Airplanes

| Nr | Flaw | State | What is known, where to start |
|---|---|---|---|
| C1 | 777: tailplane 0.5-0.8 m too far forward | not checked | from Shanghai's notes, Boeing D6-58329-2 drawing 2.2.2; `sha3d/docs/shared_parts/VOTES.md` |
| C2 | 777: inboard slat 0.18-0.27 m too high with the gear up | not checked | same note |
| C3 | 777: fin fillet too large (4.3 x 1.5 m against 1.4 x 0.6 m) | not checked | same note |
| C4 | Standing 777's front tyres 9 mm deep in the ground; 787 legs grow 0.50 m in the air, photographs give 0.74 m | open | `wf/gear`, `gear_review/result.md` |
| C5 | A321neo wears the smaller engine housing of the older A321 | open | inlet 1.74 m instead of 81 in; needs a new housing and paint layout |
| C6 | One engine type per model: N79011 has the GE90, drawn with the PW4077; every A319/A320 the V2500, every 757 the RB211 | open | |
| C7 | All fans turn at one speed; CRJ200 fan 7 % too small; some fan directions and blade counts inferred | open | `wf/neighbours`, marked `inf` in the engine table |
| C8 | 767, 747, A380, A220 and MD-11 keep the old engines (flat fan discs) | open | L653 |
| C9 | No aft flap on 747, 757, 767; A321 flaps 33 deg (sources: 36 and 25); flap-track fairings do not tip; no leading-edge flaps on the 747; A220 without moving flaps | open | |
| C10 | No aileron, elevator or rudder moves | open | L158; may be noticed close up |
| C11 | Rigid gear legs in the air on all types except 777 and 787 | open | |
| C12 | Small paint marks: blue smudge at the 737's wing root, thin blue marks on the 777-200's wing, blue triangle at A321neo and MAX tips, white wedges at the foot of the E175's fin, Southwest's tail too pale in the sun, small white notch at the 787's tailplane fairing; the bare wing tips of the 787 N71112 are not proven by a photograph | open | |
| C13 | Cockpit windows without frames or crew on all types except 777 and 787; the A330 has no cockpit glass; the E170 has gaps behind the cockpit | open | |
| C14 | 777 body behind the flight deck 4-13 cm a side too wide; 787 nose 5.7 cm too deep; 787-9 wing tip 42.9 m from the nose (Boeing: 43.4 m) | open | `docs/research/flightdeck.md`, `docs/AIRCRAFT_COMPONENTS.md` |

## D. Never tested

| Nr | Point | State | What to do |
|---|---|---|---|
| D1 | The music of both films was measured, never heard by ear | not checked | somebody listens to both |
| D2 | How smoothly the page runs on a real phone | not checked | an iPhone-sized window loads and works; a real phone was never used |
| D3 | Speed of traffic, smoke, light and land on a real graphics card | not checked | |
| D4 | Weather, light and night presets in the whole airport with the new clouds | not checked | |
| D5 | Terminal wall with a checkerboard pattern at dusk, reported once | not checked | |
| D6 | 15 of 19 repainted 787 airlines never looked at one by one; night look of the flight decks | not checked | |

## E. Licences and notices

| Nr | Point | State | What is known |
|---|---|---|---|
| E1 | Flight data sample `data/snapshot.js` held adsb.fi data (personal use only) | done 23 Dec 2026 on this branch | rebuilt from adsb.lol's public archive (ODbL) for the same moment; the old file stays in the repository's history, and as the current copy on 26 other branches: 24 finished work branches (`wf/*`) and the Shanghai and Hayward branches. Those two take the new file with their next merge from here; the default branch never had it |
| E2 | Stand names and stand plan from flysfo.com have no published licence | owner | `data/sfo_stands.*`; `docs/ATTRIBUTION.md`, "Open owner decisions" |
| E3 | The A380 textures may be under a licence that forbids commercial use | open | `docs/ATTRIBUTION_models.md:48`; matters if a published film shows an A380 |
| E4 | The notice of the polygon code (earcut, ISC licence) is missing | open | `js/live/earcut.js`, `docs/licences/`; a five-minute repair |
| E5 | 1,118 user numbers of map contributors stand in a committed OpenStreetMap extract | open | `overpass_ksfo_aeroway_at_20261104T180000Z.json`; can be stripped, stays in the history |
| E6 | AERONET (clear-day haze) asks to inform the investigators of the site; nobody was contacted | owner | `docs/ATTRIBUTION.md`, AERONET row; a short courtesy mail |
| E7 | Pixels of USDA aerial pictures are in the public repository | for information | public domain, credited |

## F. Open questions and housekeeping

| Nr | Point | State | What is known |
|---|---|---|---|
| F1 | The full-size originals of both films (253 MB and 287 MB) exist only on the temporary work machine | owner | they can be put together again without rendering: 97 clips on `wf/film-t2f-w1`..`-w10`, 92 on `wf/film-a2f-w1`..`-w10` (checked 23 Dec), inputs on `wf/film-t2f-in` and `wf/film-a2f-in`; `farm.mjs collect`, then `assemble.py` (`tools/trailer/takeoff/README.md`). So do not delete these branches |
| F2 | Hayward's six requests to this project were never answered | open | `hwd3d/docs/requests_to_sfo3d.md` on `origin/claude/hwd-live-3d`, R1-R6 (E4 and E5 are two of them) |
| F3 | Shared airplane parts: wingtip fences and tip colours, wheel sizes, single fan blades at low speed, moving controls | open | `docs/shared_parts/`, L155-L161 |
| F4 | Questions to the owner on airfield lighting (Q2-Q7, Q10, Q11, Q13, Q14), weather sources (Q8, Q9, Q15-Q17) and the control tower's height (64.0 or 67.36 m) | owner | `docs/research/environment_spec.md` |
| F5 | Old film branches (previews and trial stills) are still on GitHub | open | keep `wf/film-t2f-*`, `wf/film-a2f-*` and the report branches `wf/neighbours`, `wf/gear`, `wf/ua-globe`, `wf/arrival` |
| F6 | A switched-off 6 GB swap file, `/swap_film`, is still on the temporary work machine | owner | harmless; a safety check refused its removal, so it was left; it goes when the machine goes |
