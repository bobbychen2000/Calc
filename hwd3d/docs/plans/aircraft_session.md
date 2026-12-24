# One session for one aircraft: how it works

The owner's wish of 2026-12-23: every aircraft type of the first wave gets a session on a machine of its own, because nine types on one machine wait for the processor most of the time.
This page is the contract between the **main session** (it owns everything shared) and the **seven aircraft sessions** (c172, c182, c152, sr22, p28a, r44, b06). The two business jets stay on the main session's machine.

## Your job, in this order

1. `hwd3d/tools/setup_machine.sh` (installs the packages; a minute). Work on the branch `claude/hwd-live-3d`, nowhere else.
2. Read `hwd3d/CLAUDE.md`, `docs/PLAN.md` section 6b (OD5 to OD16), `docs/phase3_fleet_design.md` sections 1, 2, 4 and 5, `tools/models/fleet/README.md`, your type's part of `docs/plans/fleet_wave1_reports.md`, the rows of your type in
   `docs/OPEN_ITEMS.md`, and **`docs/plans/aircraft_results/<type>.md`: the handover of the independent review that was begun on the main machine**. What it calls checked is checked; do not do it again.
3. Build and pack your type (`python3 -B tools/models/fleet/build.py <type>`, `node tools/models/fleet/pack/fleet_pack.mjs <type>`; 5 to 10 minutes). The sum should be the one in `docs/plans/fleet_wave1_reports.md` if nothing changed since.
4. **Finish the review**: a reviewer agent that has not built the type does the rest of the handover's list ("not yet checked"): stills with the app's own shaders (`dev/model_shot.mjs --fleet=<folder of the pack>`), all from
   the cameras of the design's section 5.4, beside the PC-12 and SF50; the full `test_fleet.mjs`; the levels; two light and two dark liveries; day and low sun; the open rows of the type.
5. **Repair** the serious findings at their cause, minor ones when small and safe, and every failing test row. Bring `FACTS.md` up to date before the last build.
6. **Second review** by a fresh agent. Serious findings left: one more repair and a third review. **Never more than three reviews, no extra rounds, no new features** (OD16). New finds that are not needed go under "later".
7. The last build and pack happen on the newest shared code: `git fetch`, merge, look at the README change list, build, pack, test. Then the result (below), push, tell the main session, stop.

The bar: the PC-12 and the SF50 (`js/aircraft/models/*.glb`, `docs/phase3/*.jpg`). The owner's words: "make sure aircraft modeling look sane", "common cool good looking liveries", "cockpit external view is also important", "be meticulous",
"make sure lighting and details are sick as hell".

## What is yours, what is shared

- **Yours alone:** `tools/models/fleet/types/<type>/**` and `docs/plans/aircraft_results/<type>.md`. Nothing else, not even a small fix.
- **Shared, owned by the main session:** `tools/models/fleet/lib/`, `pack/`, `parts/`, `test_fleet.mjs`, `README.md`, all of `js/`, `dev/`, all other pages and lists. A fault there: write it under "Wanted from the main session" in your result
  file (place, cause, the change you propose, how you tested it locally) and push; the main session repairs it once for everybody and pushes. Until then go on with something else, or put a workaround into your own type's folder.
- **Functions that types take from each other:** c182 and c152 from c172, c152 from c182, p28a from sr22, b06 from r44, glf4 from e55p. The giving type keeps such a function working as before; changes are additive (a new optional argument) and are named in its
  result file. The taking type never edits it.
- The packed file is **not** committed by you (it needs entries that are shared). Give its size, triangle counts and sha256; the main session builds the same file and puts it into the app, runs the traffic harness, and names the aircraft to the owner.

## Saving and talking

- **Push often** (after every finished piece, at least every 30 to 40 minutes): the weekly limit can stop everything at any time. Before each push: `python3 -I -B tools/check_airport.py --d1-windows` (1.5 minutes), before the last one the whole
  `python3 -I -B tools/check_airport.py`. Commit only your own files. `git fetch origin claude/hwd-live-3d && git merge --no-edit FETCH_HEAD && git push origin claude/hwd-live-3d`; on a refused push fetch and merge again. **Never force, never rebase, never another branch, no pull request.**
- **You to the main session:** your result file, pushed. When you are finished or cannot go on, also send one short message with the first of these that you have: the `send_message` tool of the Claude Code Remote server with `session_id` "@parent"; otherwise a
  one-time scheduled task (`create_trigger` with `persistent_session_id` = the session named in your first message and `run_once_at` two minutes ahead) whose text begins with your type and the state.
- **The main session to you:** new commits on the branch (look at `docs/plans/aircraft_results/MAIN.md` whenever you fetch: news for all) and messages in this session.
- **Stop sign:** if `docs/plans/aircraft_results/STOP` exists after a fetch, or a message says that the limit is reached: commit and push what you have, write where it stands, stop at once, helpers included. Look for it before every build and every new agent.
- Do not touch other sessions, scheduled tasks, or anything outside this repository.

## Rules that bind (short form; the full text is in `CLAUDE.md` and `docs/PLAN.md`)

- Every agent you start runs on the same model as you. Few agents: one reviewer or one repairer at a time is enough.
- The repository is public. **No registration, operator, callsign, address, no date or time of a flight, nothing about what an individual aircraft did**, in any file, comment or picture. A type name must not stand for one aircraft and what it did. No names of AI tools or models in any file
  (the attribution lines at the end of a commit message are the only exception).
- No maker's drawing, photograph, logo, trade dress or third-party geometry; no Google imagery. Look at free photographs of the type on the web as much as you like, commit none, never commit raw records of measuring a drawing. **The shape follows the maker's drawings as closely as possible** (`docs/PLAN.md` OD18, 2026-12-24): being close is the goal, nothing is redrawn because of it. Committed numbers are printed facts with their source, or parameters fitted to the drawings and photographs, marked inferred with an honest basis. Downloads are untrusted: a folder of their own, look only, never execute.
- Observed and inferred are told apart everywhere. Failures are reported as failures. **Look at every picture you make, at full size.**
- Plain, exact English without decoration.

## The result file, `docs/plans/aircraft_results/<type>.md`

At the top: state in one line (in work / finished / stopped at ...), verdict of the last independent review, test result, size, triangles per level, sha256, the commit it was built from. Then: findings and what became of each; open points; numbers of `docs/OPEN_ITEMS.md` that are settled, each
with one sentence; "Wanted from the main session"; "later".
