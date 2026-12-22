# Phase 3: end-to-end review and integration (2026-12-22)

Four reviewers looked at the finished app as a visitor would: what one sees, how it moves, how it is used on a phone and a laptop, and what it claims. A sceptic checked every finding
(49 findings: 46 confirmed, 2 duplicates, 1 known limit); three fixers worked in one bounded round; a last check went through every confirmed finding again.

## What was wrong and is repaired

| Area | Before | Now |
|---|---|---|
| Water | 88-165 aircraft a day taxied over drawn water at the north end (taxiway BN is a bridge) | the taxiway lies across the basin; no kerb runs on pavement (0 of 66,483 samples) |
| Cloudy days | the standard views showed cloud tops, not the airport | a low deck fades to a thin veil when seen from above; hardly any direct sun under a closed deck |
| Sunrise and sunset | the apron was darker at sunset than at 02:00 | brightness falls steadily from noon to night, and is never below the night's (`docs/phase2/core.md` section 10) |
| Far aircraft | two-coloured fins that belong to no airline | the mean colour of the painted fin of the airline and type |
| Landings | 199-302 of about 399 landings a day sped up again on the rapid exit | 0 of about 2,000; 86-92 % of the narrow-bodies are off the runway within 50 s |
| Climb and approach | every departure levelled off at one height; some types came in nose down | the climb depends on the type with a small spread per flight; the nose is up on every final |
| Change of quality | day, time, place and card were lost | all kept |
| Phone | the button "Fly to stand" lay under the time bar; three rows visible | the row flies there; four whole rows; targets of 40 px |
| Texts | "recorded movements"; traffic said to be simulated when it was switched off; real flight numbers not explained | corrected; the legend explains every mark |
| Memory on phones | up to 710 MB of textures after every type was seen | 383 MB |
| Sources | no list for liveries and scenery | `data/SOURCES_liveries.json`, `data/SOURCES_scene.json` |

## What is left

- Small bright dots along the belly of the A321 at night (cause unknown).
- About one departure in eight waits at its holding point while a later one from another holding point takes off; the card says only "Holding".
- Every departure of a type has the same take-off roll time and the same speed.
- Models are never freed; the growth ends when every type has been seen.
- With doubled text on a phone the tab "All" is cut at the right edge.
- The pictures of `app.md` and the two plots of `day_suite.md` are older than this round.
- Not checked on any real phone, graphics chip or in Safari: this machine draws in software only.

## Checks on the merged code

| Check | Result |
|---|---|
| `build_days.mjs --check`, `test_days` | current; 243 pass, 0 fail |
| `test_gate_sync` (after `build_gate_times.mjs`, `build_days.mjs`; the five day files stay byte-identical) | 34 pass, 0 fail |
| `test_traj`, `test_router`, `test_plan` | 44 and 63 pass; `test_plan` with its 5 known failures only |
| `test_day` (ten whole days, on the fixers' code) | 532 pass, 34 fail, 20 known fail: the rows of `day_suite.md` |
| `test_buildings3d`, `test_liveries`, `merge.py --check` | no failure |
| `jobs/traffic.mjs` checks / days,gone,tail / ui on an emulated iPhone 15 | 24 / 11 / 29 pass, 0 fail |
| `jobs/artifact.mjs` on an emulated iPhone 15 | 49 of 49 |
