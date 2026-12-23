# Second look at the list of open items, 23 Dec 2026, 04:02 to 04:23 UTC

Changed: `OPEN_ITEMS.md`, `items.jsonl`, `map.tsv` (all three fit each other: every row has one id, every one of the 1,127 notes still points to one row; privacy check of the list: 0 hits).
The first version of the list is unchanged in commit 87044a96. Numbers of rows that moved are not used again.

## First of all

F155: the second shadow repair (js/shaders/common.js, js/renderer.js, docs/phase5/light.md in the scene tree calc-next) was written at 04:07:04. The safety copy in the folder wip is from 04:06 and its README does not name it. It exists only on this machine.

## Read

- The conversation from beginning to end, and the messages after its end (03:13 to 04:10), with the owner's order to pause of 04:05.
- Of all 17 job reports: weak, left, not checked, not fixed, open, requests to others, findings of the critics.
- The cockpit report of 03:55, which came after the list was joined.
- The last sections of the reviews of phases 2 and 3, the limits of the documents of phases 2 to 5, the judge's notes, the merge recipe.
- Not read line by line: the other two projects (only through the readers' notes), PLAN.md, the documents of phases 0 and 1.

## Added

| New | What | Where it comes from |
|---|---|---|
| F155 | Second shadow repair is not saved | file times, comparison with the last commit |
| F156 | Work is paused by the owner | message of 04:05 |
| F157 | What a new machine lacks for the film | sound job, lost machine of 21 Dec, wip |
| F159 | Last cockpit repair has had no critic | cockpit report of 03:55, part "weak" |
| F160 | Lines at paint joints on the film aircraft | half of P51, hidden in the table for the page |
| F161 | Pylon between the fan blades of the new 787 | the "done" of D23 was measured on the old file |
| F162 | Eight reasons that only a reader gave | notes say "reader's proposal", "lead to confirm" |
| P113 | Limit for sharp paint never reached in a test | end-to-end review, visual, not checked |
| L191 | Arrow key held: 1 to 2 pictures a second | gate job, open issues |
| L192 | Shadows start late on phones and medium quality | cockpit report of 03:55 |
| L193 | Check display: runway mode "not modelled" | js/env/state.js lines 106, 421, 423 |

## Moved

| Old | New | Why |
|---|---|---|
| L148, L117, L149, L150, L169, L53 | F163, F164, F165, F166, F167, F168 | seen in shots b06, c03, d01, b08, b05, b07, b03 |
| P94 | F169 | the 787 stands beside the film aircraft |
| L128, L127 | F170, F171 | concern only the film; useless after the final render |
| L02 | P112 | was "after the film", but the cockpit team began it at 03:56 and was stopped by the pause |
| D40 | F158 | see refuted |
| X20 | D15 | see refuted |

## Refuted

- D40 "one renderer, see the film guide": the guide, tools/film/record.mjs and livetest.mjs name Mesa. Nothing in the repository names the measured choice for the film. An environment setting of this machine picks it.
- X20 "left out": it is done. test_wing_stretch.mjs passes for all 18 types, the four long ones among them (run again at 04:07).
- X21 "none of these types is in our stored days": the regional jet's shape is worn by 20 movements of business jets (counted from the five day plans).
- D23: true for the old 787 file only.
- D12 "with the right angles": not for the slats (F22) and not for the places of the fairings (F23).
- D41 "no side slip": the push-back slides (F59).
- F43 "picture size is not decided": decided and told to the owner at 03:39.
- L01: "or a regional jet": no C909 is in the five days; all 261 movements are C919.
- States that had gone stale: F07, F14, F15, F16, F50, P24, P42, P91 (repaired in the cockpit's copy), F09, F35, F08, F32, F33, F105, P22, P25, F46, F47.
- Trap written into F08: the joined copy merge_fin is older than the published state. Its film.js has the old sub-frame line, its post.js and aircraft_real.js the dead code. Only the tail files may be taken from it.

## Held

Looked at in the code or by a test today, and true (published state, commit 163b2770):
- by a test: D04 and D13 (test_flaps 122 of 122), D05, D07, D09, D10, D12 without the slats, D16 and D24 (test_rig), D14 (test_tips), D15 (test_wing_stretch), D19 (test_skin, test_skin_shape), D33 (test_surroundings), D50 (test_liveries), D51 and D53 in part (test_buildings3d), D56 (build_days, build_gate_times), test_film, check_glsl, test_relay;
- by reading the code or the data: D01, D02, D03 (table is in the joined copy only, as the row says), D11, D17, D26, D29, D31, D32 (6,620 lamps), D34, D35, D36, D37 (35 shots, 100 s), D38, D44, D45, D48, D54, D55, D57, X07 (one bridge in the gate table), X09, X10, X19 and X22 (types counted from the five day plans), X44 to X48 (talk with the owner).
Not looked at again: the other rows of the done and left-out tables. No picture was drawn; whether something looks right is for the critics (F02).

## Small repairs of wording

F149 (c03_fan was missing), P88 (fourth fault for San Francisco), P51, L59 (two unknowns), D09, D39, X01 (the owner was not asked in so many words), X46.
