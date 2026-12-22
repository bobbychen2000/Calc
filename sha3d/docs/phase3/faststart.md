# Phase 3 P3-C3: fast start

Package P3-C3 (design §1.4 "Jump cost", §6.4; schedule.md §5). Deciding a day of traffic costs 4.5 s of CPU and 60-76 MB. This
package lets the page show the same traffic without paying that: replay days come from small files, other days from a worker. Built
2026-12-21, corrected 2026-12-22 after a review (§8). Everything is **inferred** (`src: 'inf'`), as in the scheduler; no flight identity is stored anywhere.

| File (sha3d/) | What |
|---|---|
| `js/sim/daypack.js` | the format: batches of commits, the plan, validity keys, the `DayStore` that an importing Sim reads from |
| `js/sim/sim_worker.js` | the scheduler in a module worker |
| `js/sim/worker_client.js` | the page's side: file, worker or time slices, in this order (`createSimClient`) |
| `js/sim/sim.js` (additions) | `createSim({..., imported: true})`, `importDay`, `exporter`, `covered`, `key`, `prepare`, `unprepared` |
| `data/sha_sim_days/<day>.json`, `data/SOURCES_simdays.json` | the five replay days, 73-78 kB each |
| `tools/sim/build_days.mjs`, `tools/sim/test_days.mjs` | build / check the files; tests |

```bash
node tools/sim/build_days.mjs                    # rebuild the files, ~20-30 s; after ANY change to js/sim/sim.js or a module it imports (§2),
                                                 # routes, stands, taxi graph, plan inputs, gate times or the snapshot's reports
node tools/sim/build_days.mjs --check            # are they current? builds again and compares the bytes (exit 1: no); --quick: keys only, 2 s
node tools/sim/test_days.mjs                     # all tests, two processes, 2-3 min on the shared machine; `quick`: 1 min; one part: day:<date> |
                                                 # switch:<1-4> | client | random:<seed> | refuse | memory
node livetest.mjs tools/sim/test_days.mjs        # the Chromium part; THROTTLE=4 MODES=file,worker,main AT=12:15,21:00 HOUR=1 FULL=1
```

---

## 0. Current state

Done and tested; **the app does not use it yet**: `js/live/sim_host.js` (package D) has to call `createSimClient` (§4). A copy of the
host with that change was tried in the unfinished app of 21 Dec: same hashes, traffic 10 s earlier (§5).

The commit result is unchanged: `sched.js` was not touched, the five commit hashes are those of schedule.md, `test_sched.mjs` (scripted, same, one switch day; run again 22 Dec) passes.

| Measured in Chromium on the shared sandbox (3 runs, middle one) | File | Worker | Time slices |
|---|---|---|---|
| First correct state at 12:15 local, after `load()` | **0.27 s** | 3.3 s | 2.1 s |
| ... at 21:00 local | **0.19 s** | 5.3 s | 4.2 s |
| Longest task on the main thread | < 50 ms (longest piece 42 ms) | 51 ms | 64-109 ms |
| CPU on the main thread for it | 0.2-0.3 s | 0.2-0.3 s | 2-4.5 s |
| Heap after playing 21:00-22:00 | +15 MB | +15 MB (while it works, the worker holds 60-76 MB more) | +46 MB |

The target of 0.3 s is met for the replay days, which have a file (0.4 s when the machine is busier). **It is not met for any other day**: a live day needs 2-7 s here, and the worker shows
the first picture later than time slices do. What the worker gives is a smooth page.

---

## 1. How it works

- **Batch.** A Sim that commits gives out what is new since the last time (`sim.exporter().take()`): records, moved stands, counters, log,
  commit hash, and `next`. It is plain data: numbers as short texts, about 4-6 kB per batch, 0.5-3 ms to read.
- **Imported Sim.** `createSim({..., imported: true})` needs plan, router and tables and commits nothing. `importDay(batch)` fills it. It then
  answers `stateAt`, `events`, `runway`, `stats`, `records`, `movement`, `trajs`, `info` and `hashes` like the Sim that decided the day.
  (`stats().ms`, the CPU times, are 0 in a file.) `warm()` does nothing, `_sched()` gives the `DayStore` (no reservations in it).
- **Coverage.** `next` is the commit time of the first decision that is still open. An instant t is covered exactly when t < `next`: then
  `ready(t)`, `commitUntil(t).done` are true and `pending` is 0. Asking `stateAt` or `events` for an instant that is not covered throws a
  `RangeError`: an imported Sim cannot decide what is missing.
- **Routes.** Route geometry is not in the data. The page builds route and trajectories of a movement when it is on screen, or a little
  before (`prepare(t, aheadMs, budgetMs)`, one movement at a time). 30-45 movements a day do not follow the route table (ways without C
  or D, round a parked aircraft, F4552). The scheduler makes extra routers for them (30-60 ms and 6-7 MB each). The page does not: the batch
  names their links, and the page's one router assembles the route from them. A fingerprint of the geometry is compared; when it
  differs (at most 1 a day, the push path near closed links) the extra router is made once and dropped again.

### Corrections, and why nothing shown is ever taken back

A direction switch re-plans earlier records, a late departure moves an arrival to another stand. A batch therefore says how many records of
the list so far stay (`keep`) and brings everything after them again; stand lists that changed come whole.

1. A batch is taken only between two decisions, never inside a half-done switch.
2. A decision made at commit time c changes nothing visible before c: a departure is decided at least 5 min before its off-block and its
   bridge leaves at most 150 s before that; an arrival is decided before its drawn final starts; a switch at c re-plans only pushes
   and finals that start after c, and keeps a bridge that is already retracting (schedule.md §2, D1).
3. Decisions are made in time order and `next` never goes back. So the state at t < `next` is final.
4. An aircraft that is already on its final at a switch can get another way or other stops on the taxiways (it makes room for a departure).
   Its runway, landing time and stand stay. So nothing changes before it leaves the runway, and that is after c.
5. The importer checks this for every new, replaced and dropped record: the first instant at which the two versions differ must not lie
   before the coverage already reported. For an arrival: the final counts with runway end, landing time and touchdown point, the landing
   roll also with the exit, the taxi with everything. A batch that breaks the rule is refused as a whole; the page then has the day sent
   again and tells a `reset`. Forged batches are refused in the tests, the scheduler's own never were: 742 switches on 26 days
   with a wind that turns every 35-65 min, a batch right before and after each, 0 refused, 0 of 7,420 states shown before a switch wrong.

Tested on nine cases (the five replay days, four more with moved weather, another rule or long turns), 0 to 7 switches and 0 to 25 moved stands:
batches of random size, always one right before each switch; the states shown on the way (about 170-570 a day, most of them in the last
minutes covered) equal the finished day, field by field.

**New reports or another rule** are other inputs, not a correction. The worker first sends everything decided with the old reports, then its
answer; the page changes its runway timeline at that point. Until the answer is here the page goes on showing the day with the old reports.

- The client remembers the latest instant it has called final (`ready`, `covered`, `stateAt`, `events`). When that can change, because the past
  of the decisions does or because a new switch comes before it, it tells `onChange({kind: 'reset'})`; `ready(t)` is false until the day has
  come again. A switch later than that is no reset: only the coverage behind it is withdrawn.
- A worker that is lost before it has answered makes no difference: the page applies the new reports itself and decides the day on.
- Tested with random reports, scrubs and worker losses (six series, 112 runs): nothing called final changed without a `reset`, and every run ended with
  the day of the latest reports.

## 2. The day files

One JSON object: head, `plan`, `commits` (one batch with the whole day). 36-39 kB plan, 35-38 kB commits, 42-45 kB with gzip.

- **Numbers.** Columns of whole numbers (ms, cm), written as differences to another column, few distinct values, run lengths or as they are,
  whichever is shortest, in base 40 with 80 ASCII characters. Digits are not used, so the text cannot spell a flight number by chance.
  Objects are stored by their keys: a field that the scheduler or the plan adds later is carried without a change here.
- **The plan** is in the file, because building it blocks the page for 35-100 ms (210-350 ms at 4x throttling), reading it takes 4-9 ms.
  `plan.stands`, which the page does not use, is decoded when asked for.
- **Public plans only.** `encodeDay` refuses a plan with an identity. The published flight numbers (tier 3) are not written
  either: the page takes them from `sha_sim_inputs.js`.
- **Deterministic**: no clock, no CPU times; two builds give the same bytes.

### Validity

A file is used only when both keys equal the ones the page computes (10-15 ms, once). The parts are compared one by one, and the reason names
those that differ, for example `built for other inputs: route table (file d9eab5c0, page 79e610cb)`.

| Key | Parts |
|---|---|
| `planKey` | code, day, plan inputs, stands, gate times, runway rule and plan options (hashed: they can hold flight numbers from local tables, and the reason text is logged) |
| `key` | code, `plan.hash`, runway directions over the day (from the reports), route table, taxi graph, stands, gate times, NOTAM records, aircraft types (outlines, speeds), scheduler parameters |

- *code* is a hash of the program text: `sim.js` and every module it imports, directly or not (20 files, `CODE_FILES` in `daypack.js`; a test
  compares the list with the import statements). Private helpers and constants count like everything else. **Even a changed comment makes the
  files stale**; the page then commits live. The page reads the text of its own modules once, at `createSimClient`, from the HTTP cache that has just
  served them (`cache: 'force-cache'`, 0.65 MB, in parallel with the day file: no measurable cost, §5). With `sha_live_server.py` no module is asked for twice. If the page
  cannot read them, it uses no file.
  In node: `await readCode(readText)` before a key is asked for.
- *taxi graph*: every field of links and nodes that `router.js` reads, coordinates in whole centimetres.
- `buildDayPlan` is a pure function of the parts of `planKey`, so equal parts mean the plan in the file is the one the page would build. A page
  that has its own plan passes it (`openDay(text, {..., plan})`); then `plan.hash` alone is compared.
- Reports count by what the scheduler reads of them: other report texts with the same directions are accepted.
- Also refused: a truncated or damaged file (JSON, checksum), another day, another format. After any refusal the day is decided live.
- Not even asked for: with an overlay, with a warm start, or when flight numbers seen on other days are used (`planOpts.repCandidates`).

## 3. The worker

- Same inputs as `buildSim`. It loads the data files itself (the page's own `.js` files, so from the HTTP cache), 0.4 s until it starts to
  decide. Both sides compare fingerprints of code and data; when they differ the worker is not used.
- It works in 25 ms slices, so it hears a message at once, and posts the wanted instant as soon as it is covered, the rest every 400 ms.
  Messages: header of `sim_worker.js`.
- `want(t, until)`: t first, then on to `until`, no further. (Live mode: about a minute ahead. Deciding further with METARs that are not
  known yet would only cause resets.)
- **Overlay** and `planOpts.repCandidates`: passed in the load message, kept in the worker's and the page's memory, never written to storage, a log,
  `info()` or a file. With either no day file is used.
- When the whole day is there (and no reports are waiting for an answer) the page ends the worker, which frees its memory.
- **Falls back to time slices** when: the browser has no Worker, it cannot be created, its script fails, it says nothing for 10 s at the start
  or 20 s while it has work to do, it reports an error, or its batches do not fit. What it has covered so far stays in use until this
  thread is as far. The worker is then not tried again on this page. `info().notes` says why.
- Plain module syntax, no top-level await, only `fetch` and `MessageChannel`: this is meant for Safari 15 and later, but **was run in Chromium
  only**.

## 4. For `sim_host.js`

`createSimClient` has the calls the host offers today, with the same meaning, so the host can hand them through and drop its own slices,
loop, plan and router code.

```js
import { createSimClient } from '../sim/worker_client.js';

const client = createSimClient({
  data: { inputs, stands, taxigraph, routes, gateTimes }, standPose, onChange, log,
  fileDays: window.SHA_SNAPSHOT.days.map(d => d.day),        // only these are asked for: no 404 on other days
});
client.load({ day, reports, overlay, rule, planOpts, t, until });

// every frame
client.pace(msSinceLastFrame);
client.want(t, until);
if (!client.ready(t)) holdClockAndShow(client.progress());   // {phase, frac, done, total, day, text}
else draw(client.stateAt(t), client.events(tPrev, t));
```

- `onChange` kinds: `day` (plan and sim exist), `ready` (first time for the wanted instant), `reset`, `error`.
- `ready(t)`: final and cheap. After a jump of more than 2 min it also waits until the aircraft on the move at t are built.
  `covered(t)`: final only. `client.sim`, `client.plan`, `record`, `movement`, `hashes`, `stats`, `runway`, `info()`: `source`
  is `'file' | 'worker' | 'main'`.
- `setReports(list)` returns `{reset}`, or `{reset: false, pending: true}` while the worker decides. A reset is always told through `onChange`
  too, on every way: during the call when the answer is known at once, later when it was pending. After it, start over at t as after a jump.
- Who uses an imported Sim without the client: `sim.setReports` can shorten what is covered without a reset; ask `covered()` again.
- `stateAt` / `events` throw for an instant that is not covered. The host's present "null while nothing is loaded" needs
  `client.covered(t) ? client.stateAt(t) : null`.
- `client.sim.commitUntil(plan.t1)` does not finish a day that is still streaming (`jobs/traffic.mjs` uses it): wait for
  `client.sim.covered().done`.
- **Call `load()` as early as day and reports are known**, before the scene is built: the download and the worker then run meanwhile. `standPose`
  is only called from `stateAt` on, so it may be a function that finds the gates later.
- A `fetchText` of your own is called as `(url, options of fetch)` for the day file and for the module texts.
- `createSim`, `buildSim` and `commitUntil` work as before for everybody who does not want the client.

## 5. Measurements

2026-12-22, 4 CPUs shared with other agents (load 4-5; times vary by a factor of up to 2). Chromium 158 headless, a page without
rendering, each run in a new renderer process, day 20 Nov, 66 / 70 aircraft drawn, 10 / 3 of them moving. Time from `load()` to `ready(t)`;
modules and data scripts are loaded before.

| ms | 12:15 | 21:00 | Longest task |
|---|---|---|---|
| File | 267, 239, 370 | 166, 188, 209 | none over 50; longest piece 30-42 |
| Worker | 2617, 3311, 3802 | 6555, 5023, 5329 | at most 51; longest piece 32-49 |
| Time slices | 2114, 2133, 2228 | 4150, 4306, 4090 | 64-109 |
| **4x CPU throttling**: file | 1000, 653 | 696, 586 | 109-150 |
| worker | 11,657, 9,921 | 18,148, 18,649 | 108-178 |
| time slices | 7,585, 6,383 | 13,277, 13,396 | 217-318 |

- Reading the program text for the key costs nothing that can be measured: the version before it, run in turn with this one, took 266-309 / 175-207 ms,
  this one 256-309 / 157-218 ms; at 4x 655-705 / 563-579 ms against 653-1000 / 586-696 ms.
- With another test process running beside it (load 5-6) a file took 390-430 ms at 12:15 and one or two tasks of 51-62 ms: 0.3 s is met with little to spare.
- **4x throttling is not a phone.** It slows the page's thread only; the worker was slowed by idling three times as long as each of
  its tasks took, which also stretches what other threads do for it (compiling). A phone was not measured.
- File, step by step (node, first run): fingerprints 15-25 ms in five pieces, reading the plan 9-17, Sim 7-13, import 12, router 26-47, then
  5-30 ms per movement on the move. What is left of the longest task is `makeRouter` (one call, 25-45 ms; 100-160 ms at 4x) and single
  routes, both package B's code.
- In the empty page the time slices win against the worker by its start-up. With a scene to draw they get a quarter of the frame time.
- **In the unfinished app** (software rendering, 0.6-1 s per frame, low tier, one run each): first traffic drawn 13.5-14.0 s after navigation
  with the file, 19.8-21.3 s with the worker, 23.6 s with today's host. Most of the rest is the scene itself. The download alone took
  about 5 frames there, which is why `load()` should come early.
- **Memory** (node, plan and router included): imported day 12.5 MB at the first state, 23 MB after an hour of play (64 movements with their
  trajectories are kept). The same day decided on the spot: 68 MB, 76 MB with the whole day. Chromium: +15 MB against +46 to +49 MB. Target 40 MB.
- `stateAt` while playing: 0.35 ms on average, at most 5-14 ms (a new movement that was not prepared).

## 6. Limits

- **Today's traffic still takes seconds**: a live day has no file. At 21:00 the worker needs 5-7 s here, 18-19 s at 4x throttling. The page stays
  smooth meanwhile, but shows "Preparing the day". The cost is route building (schedule.md §5).
- A replay day with the other runway rule, plan options or an overlay also goes through the worker.
- The files must be rebuilt after each change listed at the top. Forgotten, nothing goes wrong on screen: the page says so in `info().notes`
  and decides the day itself.
- A bundled page has no module files to read, so it refuses the day files (and the worker, whose script would have to be bundled too).
- The program text is read again from the cache, not from the running code. If the server gets a new version in the instant between the two
  and allows no caching, they could differ. `sha_live_server.py` allows it (`no-cache`: stored, asked again).
- The worker is not tried again after a failure, and silence is noticed only after 20 s. New reports sent to a worker that has fallen silent
  therefore take effect up to 20 s late; until then the page shows the day with the old ones.
- Not tested: Safari and JavaScriptCore, a phone, a page in the background for a long time, a real overlay (none in this container).
- Whether the audit tool passes the files is not known: `audit_identity.py` needs the local tables. The tests check that no registration,
  callsign or flight number pattern is in them.

## 7. Requests

- **B (router).** `makeRouter` in steps (a generator), or a lighter router that only assembles routes; it is now the longest task of a start.
  And `assemble({kind, stand, end, entry | exitId, links, push})` as an API: today `daypack.js` puts the links into the table entry for the
  time of one call.
- **D (app).** §4. `ready` and `reset` arrive through `onChange` as before, on all three ways. The host of today (time slices) tells no reset when new reports
  put a switch between the last decision and the clock; the client does.
- **B / C1.** Cheaper second routes (schedule.md §7) are what would shorten the start of a live day: the 2-7 s are scheduler work, in a worker or not.
- **Lead.** Run `node tools/sim/build_days.mjs --check` before a commit that touches `js/sim`, `js/aircraft/{types,fit}.js`, `js/geo.js`,
  `js/env/wx/metar*.js` or `data`; add both commands to `CLAUDE.md`. An idea for live days, not built: files for the coming days with the default
  direction, of which the page would keep the part before the first direction change. It needs a key that holds for a part of the day,
  75 kB per day in the repository and a rebuild after every change of the code.

## 8. Review of 2026-12-22

| Finding | What was done |
|---|---|
| V1: a worker lost before it answers new reports left the old day on screen, without a `reset` | the page applies the waiting reports itself. Found with it and corrected: the new reports were lost for good when the last batch of the day came before the answer; a switch before an instant already shown, but after the last decision, was no `reset` |
| V2: the refusal text printed `planOpts`, with flight numbers from local tables | options are hashed in the key; with `repCandidates` no file is asked for |
| V3: correct batches refused at some switches (aircraft on its final) | `differs()` compares what is visible when (§1, 5). Before: 4 refusals in 374 switches of the same scan |
| V4: private helpers and `sim.js` not in the key | the text of all modules is hashed |
| V5: a live day needs seconds | measured again (§5); not solved here, see §6 and §7 |
| V6: `span_max`, runway and end of nodes not in the graph part | added |
| V7: no `reset` event on the synchronous ways | sent on all ways |
