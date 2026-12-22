# Phase 3 package P3-A: day plan, identity, inputs

Package P3-A of `docs/phase3/design.md` (§2, §3, §2.6, §5 A rows, §7.1, §7.2 P3-A, §8, §9.1 risk 1).
Owner decisions in force: OD4 (identities observed elsewhere are shown only locally and never written into a committable
file), Q0 kinematic simulator, Q1 flight numbers on non-observed days OFF (the switch exists), Q1b published HKG / TSA
flight numbers on their own date only, labelled "published schedule", no registration, Q2 no rolling scan.

**Labels.** [obs] read in a source or measured here; [inf] a design choice or inferred value; [sec] secondary source;
**AIP (mirror)** a short cited fact from the unofficial mirror (OD3). **No per-flight data in this file:** counts, shares
and quantiles only; label examples use placeholders (`MUnnnn`, `CESnnnn`, `B-nnnn`). "Local overlay" results are aggregates
of an in-memory run on the gitignored observed-elsewhere tables.

---

## 0. State (after fix round 4)

- **The day plan is done**: about 800 movements a day on any day from the committed inputs alone; with the local tables, 10
  and 12 Nov 2026 also carry the flights observed elsewhere. The §7.2 criteria pass (§7). Two further checks fail and are
  accepted as such: the night-stop cap (D2) and the turnaround band of the local fill on 12 Nov (D8).
- **Everything below was measured in round 4** with the local identity tables, which were rebuilt after the container change.
  In a clone without `refs/cache` the plan, its tests, the relay tests, `--refresh-routes` and the audit's selftest still run;
  the local overlay part of the tests is skipped with a line, and the audit of real files refuses (exit 1).
- **A full rebuild of the inputs is no longer possible**: the Taipei (TSA) schedule files were a one-day snapshot and are gone.
  The rest was checked: a build in memory from the rebuilt tables, with the committed TSA rows put in, gives every committed
  value again; only the recorded hashes of the two re-fetched Hong Kong files differ. A change to a design parameter in
  `build_sim_inputs.py` therefore first needs a way to carry the committed TSA rows over.
- **For the lead:** (1) after P3-B's final route table: `python3 -I tools/sim/build_sim_inputs.py --refresh-routes`, then
  `node tools/sim/test_plan.mjs`; (2) `python3 -I tools/sim/audit_identity.py --install-hooks` once in this clone (it has no
  hooks yet), or `--staged` by hand before every commit.

---

## 1. What was built

| File | Role |
|---|---|
| `tools/sim/build_sim_inputs.py` | builds `data/sha_sim_inputs.js/.json` (`window.SHA_SIM_INPUTS`) and `data/SOURCES_sim.json`; deterministic. `--check` rebuilds in memory and compares; `--refresh-routes` (round 4) recomputes only what comes from the route table |
| `js/sim/rng.js` | FNV-1a / splitmix32 integer draws, `daySeed(day)`, `draw(seed, key, purpose)` (order-independent), largest-remainder `apportion`, canonical-JSON `hashOf` (2 × 32-bit FNV) |
| `js/sim/inputs.js` | `simInputs(win = globalThis)` (reads the global only when called), operating-day window, local hour, totals, NOTAM queries (`noLandingAt`, `closedStands`) |
| `js/sim/plan.js` | `buildDayPlan({day, inputs, stands, overlay = null, notams, gateTimes, prevEnd = null, opts}) -> DayPlan` exactly as §7.1 (fields added, none renamed), `typeInfo`, `endState` |
| `js/sim/alloc.js` | stand allocation §2.4 (`allocate`, `standTable` with the per-side capacities, `closureWindows`) |
| `js/sim/identity.js` | `checkOverlay(obj)`, `labelFor(movement, overlay, opts)` with the §6.1 texts (the line of a simulated airline flight reworded on 22 December 2026: "airline and type follow the mix of Hongqiao flights seen at other airports"), `dayLine` (a day with published flight numbers says how many and from where), `modelNote`, `repCandidates` (Q1, local only) |
| `tools/sim/observed_overlay.py` | LOCAL: the overlay of one day from `refs/cache/observed_elsewhere/sha_observed_<day>.json`, allow-listed fields only, stdout only |
| `sha_live_server.py` | `GET /api/observed_elsewhere?day=` (loopback only unless `--identity-lan`; §5), `/api/ping` `features.identity`, banner line; METAR look-back `WX_HOURS` 26 h (§1.4) |
| `tools/sim/test_observed_overlay.py`, `tools/live/test_relay.py` (+5) | overlay and endpoint tests on synthetic data; one overlay test reads the real local tables and is reported as skipped without them |
| `tools/sim/audit_identity.py` | the exact-match identity audit of §9.1 (§5); prints counts, masked paths and line numbers only |
| `tools/sim/test_plan.mjs` | every P3-A criterion of §7.2 plus the fill-turn distribution, the night-stop cap, the inputs' freshness, the warm-start identity, the business jets: 71 checks without local tables, 104 with them; one more each with `SWEEP=<days>` and `PLOTS=1` |
| `tools/live/build_snapshot.py` (+ `data/sha_snapshot.js/.json`) | `SHA_SNAPSHOT.days[]` for 10 / 12 / 13 / 14 / 20 Nov, `traffic: {kind: 'sim', day, planVersion}` (§6) |

```bash
python3 -I tools/sim/build_sim_inputs.py --refresh-routes   # after a rebuild of data/sha_routes.json (no local data needed);
                                                            #   prints the changed fields; with --check: only compares (exit 1 = stale)
python3 -I tools/sim/build_sim_inputs.py [--check]          # full build: not possible any more (§0)
node tools/sim/test_plan.mjs                                # exit 0 = no failure besides D2 / D8; says SKIPPED without local tables;
                                                            #   SWEEP=120 also builds 120 days from 20 Oct 2026 (about 15 s);
                                                            #   PLOTS=1 also writes out/phase3/plan/aggregates.json
python3 -I tools/sim/test_observed_overlay.py               # overlay tool + endpoint (4 tests)
python3 -I tools/live/test_relay.py                         # relay (12 tests: 7 old + 5 identity)
python3 -I tools/sim/audit_identity.py --staged             # or --files ... / --diff / --docs; needs the local tables (else exit 1)
python3 -I tools/sim/audit_identity.py --selftest           # 10 s on a synthetic identity set without local tables;
                                                            #   up to 2 min on the real ones
```

---

## 2. Inputs (`data/sha_sim_inputs.js`) and parameters

Every input file is listed in `data/SOURCES_sim.json` with URL, retrieval date, sha256 and licence quote; the inputs
file carries `inputs_sha256_16` (including `data/sha_routes.json`: after a P3-B route-table rebuild run `--refresh-routes`;
`test_plan.mjs` fails while it is stale). The local observed-elsewhere tables are listed as "local, hash
withheld" (no fingerprint of a local identity table in a committable file).
Aggregates only. Type mix: every per-airline × type count below 3 is merged into `other`, which draws from the pool of
merged cells of its airline group (mainland / foreign); pooled cells still below 3 are folded into the group's most common
type of the same family. The airline weights are not merged: they mirror the per-airline counts committed in Phase 1. The
`published` section is the only place where flight numbers occur (§3 allow-list).

| Parameter | Value | src | Basis |
|---|---|---|---|
| Daily total | 783.4 (to 24 Oct), **802** (winter season from 25 Oct) | obs / sec | CAAC Jan-Sep 2026; winter 2026/27 plan (secondary) |
| Hourly shape | identified observed-elsewhere movements per local hour, mean of 10 / 12 Nov; each role scaled to total / 2 | inf | `docs/phase1/sources_sim_hourly.json` (design §2.2 step 1) |
| Airline weights `complement` | ∝ route-DB SHA callsigns − identified distinct callsigns, per observed day (+ the mean) | inf | `observed_elsewhere_stats.json` (review M9) |
| Airline weights `fullDay` | expected shares of a whole observed-day plan = identified + continuations + complement × fill, mean of two days | inf | review M9 |
| Type mix | per airline, cells < 3 merged; wide-bodies × 0.5 only in `complement` | inf | observed_elsewhere.md §5.4 |
| Turnaround | P10 / P50 / P90 **82 / 110 / 152 min** (317 same-airframe pairs ≤ 6 h) as **runway-time gaps** (round 1, F5); minimum 35 min narrow, 60 min wide as ground time (on-block to off-block), i.e. a minimum runway gap of taxi-in + minimum + taxi-out; pairing ≤ 6 h | inf | local aggregate; design 81 / 106 / 134 counted the pairs differently |
| Rotation pairing | the ready airframe whose gap is nearest its drawn gap (`pairPick` nearest); without one at most **50 ‰** of the fill departures take the airframe with the smallest shortfall that has the minimum turn (`rushCapPermille`, counted `stats.counters.rushed`); otherwise a night-stopper | inf | design §2.2 step 6 ("nearest a drawn turnaround"); round 1, F5 |
| International / HMT | carriers based outside the mainland 100 %; MU, FM, CA a common **5.45 %** so that the full-day expectation is 6.3 % | inf | CAAC 2025: 6,978 international + 10,905 HMT of 282,692 |
| Terminal rule | T1 = 9C, NS, MF and every international / HMT flight; T2 = other domestic | inf | SAA airline directory (field.md §2.2) |
| Taxi estimates | T1 in 263 s / out 747 s; T2 in 757 s / out 691 s; business apron in 309 s / out 728 s | inf | route-table medians per side (P3-B) / 7 m/s + 60 s (arrival) or 390 s (push 120 + start-up 90 + queue 180) |
| Delays (tiers 3 and 4 only) | 80 % ±10 min, 15 % +15-60 min, 5 % +60-120 min | inf | design §2.2 step 8; never tier 2 or continuations (M10) |
| Night | no scheduled movement 01:00-05:59 local; an arrival delayed into a no-landing window (F4551 + AD 2.20 2.1.6) is diverted to Pudong (counted, not drawn) | inf / AIP (mirror) | design §2.5 |
| Stand buffer | [on − 10 min, off + 10 min] free: consecutive occupants of a stand or exclusive pair at least **10 min** apart | inf | design §2.4 |
| Night-stop cap | at most 0.85 × usable(side) night-stoppers parked on a side (T1 41, T2 73); the rest go to the other side, counted | inf | design §2.2 step 7 (see deviation D2) |
| Remote-first share | **50 ‰** of ground visits try their side's remote stands first, and every visit occupying more than **4 h** of the active day 06:00-01:00 (`longRemoteS`) | inf | calibrated to the caacnews 2023 bridge rate of about 72 % (76.5 % in a peak week, field.md §3.1); see D3 |
| Business jets | 4 movements a day by 2 airframes (each departure takes its own arrival, 3-5 h later), types CL60 / C68A / CL35 / G280 (span ≤ 22.04 m) | inf | the business stands' `span_max` is 22.4-26.1 m (design §2.3 default 4 a day) |
| Stand-ins | C919 → A320 model (span 35.8 m, length 38.9 m for the stand fit), AJ27 / C909 → CRJ900 model | sec / inf | design §2.3; the card note "3D model: Airbus A320 stand-in (no C919 model yet)" |
| Published rows | HKG 13 Nov: 12 rows (6 arrivals, 6 departures); TSA 14 Nov: 8 rows (4 + 4); 14 with a published actual time; TSA type for all 8 (first listed type) | obs (far end) / inf (SHA time) | DATA.GOV.HK, OGDL v1.0; 1 HKG row whose SHA time falls on the 12 Nov operating day is not used (Q1b: own date only) |
| SHA time of a published row | far-end off-block + far taxi-out (HKG 15, TSA 10 min) + air time (HKG 6,639 s, TSA 4,207 s); departures the reverse (far taxi-in 8 / 5 min) | inf | air time = 1,195 s + 4.42 s/km × great-circle km (observed-elsewhere calibration, aggregate) |
| NOTAM records | F4548-F4552, F4313, F4301, F4275 / F4276: ids, kinds, targets, expanded windows | obs (OD3 facts) | eAIP NOTAM Summary in force 2026-11-02 07:06Z; later NOTAMs not known |

Licences (§8): the aggregates are ODbL 1.0 ("Contains information from ADSB.lol (https://adsb.lol), made available under
the ODbL"), the HKG rows DATA.GOV.HK terms ("Flight information: Airport Authority Hong Kong, via DATA.GOV.HK"), the TSA
rows OGDL v1.0 ("Taipei Songshan Airport, CAA Taiwan, OGDL v1.0"); the attribution lines are in the file.

---

## 3. The plan as built (`js/sim/plan.js`, `alloc.js`)

1. **Targets.** `N = round(total)`; arrivals ⌊N/2⌋, departures the rest; hourly targets by largest remainder of the shape.
2. **Tier 2** (overlay only; `?identity=0` ≡ overlay null ≡ the public plan): every allow-listed record in the operating
   day becomes `oe:<uid>`, runway time = `t_sha`, delay 0; grouped into airframes **in memory** by registration.
3. **Continuations** (tier `cont`, airline + type only): an unseen arrival before an observed departure unless that
   departure is before 11:00 local (then parked from t0); an unseen departure after an observed arrival unless it is after
   19:00 (then stays to t1); one unseen movement between two observed ones of the same role (skipped when the gap is too
   short: 0 on both days). Turnaround drawn from the quantiles as a runway-time gap, never below the type minimum
   (taxi-in + minimum ground time + taxi-out).
4. **Tier 3** on its own date (Q1b; `opts.published = false` removes it: the one switch).
5. **Fill** per hour and role = target − tiers 2/3/continuations/business; times uniform in the hour (seeded); airline
   and type by deterministic quotas (largest remainder of `complement` on observed days, `fullDay` otherwise) in a seeded
   order, international flag at the airline's share.
6. **Rotations, rotation-first** (D1): every pool arrival draws its own runway-time gap from the
   turnaround quantiles (at least the type minimum); its airframe is ready for a departure scheduled at or after arrival +
   gap. Every departure, in time order, takes the ready airframe whose gap is nearest its drawn gap (at most 6 h) and
   inherits its airline / type / side; without one, while rushed turns are below 50 ‰ of the fill departures, the
   not-yet-ready airframe with the smallest shortfall that has the minimum turn (counted); otherwise it is a night-stopper
   whose airline and type come from the quota. Tier-3 departures take an arrival of their airline (and type when TSA
   published it) on their side; a business departure takes the arrival it was drawn with. Unpaired arrivals stay to t1.
7. **Delays** for tiers 3 / 4 only, then the knock-on (a paired departure never leaves before its airframe's on-block +
   minimum turn + taxi-out), then diversions.
8. **Stands** (`alloc.js`): wide-bodies first (most constrained), then the rest, each in rotation order; per visit the
   first free stand of: own side contact → own side remote (50 ‰ of the visits and every visit longer than 4 h of the
   active day the other way round) → the other side's remote → the other side's contact (counted `crossSide`) → unplaced
   (removed and counted). Smallest fitting class first ("keep E / EL for wide-bodies"), then the stand freed most
   recently. Fit = the gate objects' limits (`shaGates`); buffer: at least 10 min between occupants;
   exclusive pairs; stand 267 closed by F4313 while closed; night-stoppers above 0.85 × usable of their side go to the
   other side while that side is below its own cap, then back to their own side, then the other side (both full).
   With the gate-times table (P3-E, `data/sha_gate_times.json`) a contact stand takes only the type keys the table has.
9. **Service windows** per stand entry: `turn` 30 min after on-block and 45 min before off-block, `cold` in between when the
   ground time exceeds 100 min; night-stoppers cold until off-block − 45 min; stays-to-t1 cold after on-block + 30 min.
10. **Hash and freeze.** `plan.hash` over the canonical JSON (rule, weight set and, since round 2, `identity` included);
    movements frozen.
11. **Warm start** (step 10): `endState(plan(D−1))` = `{v, day, hash, identity, entries}` → `prevEnd` of plan(D):
    night-stoppers prefer the stand their (airline, type), else (side, family) ended D−1 on. Since round 2 (F15) an end
    state whose `identity` is not `'none'` (a plan built with an overlay, or a bare array of unknown origin) is **ignored**
    unless `opts.localPrev`; when it is used, a plan without an overlay of its own reports `identity: 'derived'` (in the
    hash). The public plan of D therefore takes `endState(public plan(D−1))`; `stats.prevEnd` = `{identity, used,
    ignored, entries}`.

---

## 4. Results (aggregates)

Public plans (no overlay; identical with `?identity=0` on the observed days), with the P3-E gate-times table and the P3-B
route table `dc9f30b428ef70ce` (sha256 prefix). Hashes of 22 December 2026, working copy after 2eb9e15 (`test_plan.mjs`); the route table of the movement
package's round 7 has other bytes than that of round 6 (`51c8b6a3afa71bda`) but the same links and lengths, so it gives the same five hashes:

| Day | Plan hash | Movements (target 802) | Tier 3 | Night-stoppers T1 / T2 (parked T1 / T2) | Flow bound (with min. turn) | Cross-side | Diverted | Contact T1 / T2 |
|---|---|---|---|---|---|---|---|---|
| 10 Nov | `193e38c0fb59a0a1` | 802 | 0 | 30 / 100 (48 / 82) | 91 (109) | 48 | 0 | 78.4 / 71.5 % |
| 12 Nov | `6e861035e0f09d5e` | 801 | 0 | 30 / 103 (47 / 86) | 91 (106) | 48 | 1 | 66.7 / 75.2 % |
| 13 Nov | `9a9ce093abb29fac` | 801 | 12 (HKG) | 33 / 101 (48 / 86) | 91 (105) | 29 | 1 | 65.8 / 73.6 % |
| 14 Nov | `687a18924cfcd877` | 801 | 8 (TSA) | 32 / 101 (47 / 86) | 91 (109) | 45 | 1 | 69.3 / 73.7 % |
| 20 Nov | `db4a863451064d11` | 800 | 0 | 30 / 100 (46 / 84) | 93 (105) | 36 | 2 | 65.9 / 75.1 % |

The hashes change as soon as a new route table moves a taxi time by a second (7 m of median length).

Fill rotations (scheduled runway-time gap arrival → departure of one airframe, input quantiles 82 / 110 / 152 min):

| Day | Fill turns | Runway gap P10 / P50 / P90 | Ground time P10 / P50 / P90 | Below input P10 | At the type minimum (±1 min) | Rushed |
|---|---|---|---|---|---|---|
| 10 Nov | 269 | 85 / 113 / 159 min | 49 / 94 / 158 min | 6.7 % | 9.3 % | 10 |
| 12 Nov | 266 | 84 / 114 / 165 | 46 / 89 / 153 | 8.6 % | 9.8 % | 12 |
| 13 Nov | 262 | 84 / 119 / 166 | 54 / 98 / 154 | 8.8 % | 8.4 % | 10 |
| 14 Nov | 264 | 80 / 115 / 153 | 52 / 93 / 161 | 10.2 % | 9.8 % | 10 |
| 20 Nov | 269 | 87 / 120 / 163 | 57 / 99 / 153 | 4.8 % | 7.4 % | 10 |

Turns at the minimum come from the capped rushes and from the knock-on of a delayed arrival (the departure keeps the
minimum turn). Peak occupancy against capacity (aircraft on the side's stands at once; usable at once = stands minus one
of each exclusive pair): T1 47-48 / 49 (A330 / B787-class 14-16 / 18, A350 / B77W-class 5-6 / 18); T2 84-86 / 86 (A330 /
B787-class 15-16 / 16, A350 / B77W-class 4-5 / 5). Both sides are (nearly) full at night: with turnarounds drawn from the
observed distribution the morning bank (118 departures by 10:59, 30 arrivals by 09:59) needs 130-134 night-stoppers;
the T2 excess parks on the T1 side (counted cross-side).

**Unplaced movements** (no free stand: the movement is dropped and counted): 0 on the five replay days; on other days 1-4
movements on about one day in seven. `SWEEP=120` (20 Oct 2026 to 16 Feb 2027): 38 movements on 18 days, 34 of them T2-side
wide-bodies that arrive late and stay the night, when both sides are full (D2, D4). On all 120 days the totals stay within
-0.75 % and there is no stand violation; on 8 days one or two hourly counts lie just outside max(2, 10 %).

Local overlay plans (identity on, counts only, never written to disk; need the local tables):

| Day | Movements | oe / cont / inf | Continuations T1 / T2 | Night-stoppers T1 / T2 (parked) | Cross-side | Contact T1 / T2 | All turns P10 / P50 / P90 | Unplaced |
|---|---|---|---|---|---|---|---|---|
| 10 Nov | 800 | 542 / 63 / 195 | 15 / 48 | 34 / 92 (43 / 83) | 21 | 71.6 / 74.6 % | 84 / 113 / 156 min (273) | 0 |
| 12 Nov | 803 | 550 / 72 / 181 | 15 / 57 | 35 / 90 (45 / 80) | 20 | 73.6 / 77.6 % | 79 / 113 / 159 min (274) | 0 |

Tier 2 = the identified count (542 / 550) minus 0 out of window; 0 tier-2 delays. The local fill is only the residual of
the observed day (45 / 43 turns: runway gap P50 120 / 133 min); against the whole-day ±15 min band 12 Nov is a
**known failure** (D8). Observed same-airframe pairs with a ground time below the type
minimum (t_sha kept, review M10): **9 / 9** (none ≤ 0), counted in `stats.counters.tier2ShortTurns`: the scheduler's
holds (C1) must stretch them.

![Hourly movements by tier](plan_hourly.png)

*Hourly movements (local hours of the operating day): the observed days pooled - the mean of the 10 and 12 Nov local
overlay plans, split into observed elsewhere + continuations and the fill; an hour whose two-day identified sum is 1 or 2
is merged into the fill (2 cells) - against the target, and the public 20 Nov plan's scheduled counts (dots).
Aggregates.*

![Stand occupancy per side](plan_stands.png)

*Aircraft on each side's stands every 10 min against the capacity at once, all aircraft and wide-bodies.*

![Airline mix](plan_mix.png)

*Airline shares: the `fullDay` expectation, the public 20 Nov plan and the mean of the two local overlay plans.*

The three plots were made in round 2; their script was local scratch and is lost (`PLOTS=1` still writes the aggregates).

Mix test (a non-observed day against the observed days' full plans, local): largest airline difference 0.81 / 1.43 /
1.01 points (13 / 14 / 20 Nov), largest type difference 1.36 / 0.86 / 1.32 points; band ±3. Without local tables the test compares
with the `fullDay` weights of the inputs instead: 0.80 / 1.42 / 0.78 and 1.58 points on all three days.

Delayed (runway-time) counts against the profile convolved with the delay distribution (review L11; reported, not a
criterion): 5-11 of the 48 role-hours lie outside max(2, 10 %) + 1, mostly at the bank edges (07:00, 21:00-23:00).

---

## 5. Identity (OD4)

- **Overlay** (`tools/sim/observed_overlay.py`): 542 / 550 records on 10 / 12 Nov (= the consistent records with a
  `t_sha`); fields exactly `uid, role, airline, cs, flight, reg, type, operator, far, t_sha, sigma_s`; `type` from
  the source field `t`; the source `icao` (24-bit address) is never read; 0 values matching `^[0-9a-f]{6}$` (lower-case on
  purpose: `CAnnnn` flight numbers can be hex-like in upper case).
- **Relay** `GET /api/observed_elsewhere?day=`: answers only on loopback (host and client) unless `--identity-lan`, and
  only to requests whose Host header names `localhost` or a loopback IP literal (with `--identity-lan`: an IP literal,
  `localhost` or this host's name) and that a browser did not mark `Sec-Fetch-Site: cross-site` (DNS-rebinding guard);
  `--no-identity` switches it off; `day` must match `^\d{4}-\d{2}-\d{2}$` (else 400) and have a local file (else
  `{available: false}`); `Cache-Control: no-store`; `refs/` stays unservable. `/api/ping` `features.identity` lists the
  local days (empty when not allowed). The tests use synthetic tables only (airline `XXX`, `ZZ-SIM*`).
- **Plan**: `?identity=0` ≡ overlay null **and no local warm start**: the public 12 Nov plan has no `oe` / `rep` slot,
  `ident`, `sigmaS` and `flight` are null on every movement, no airframe has a `reg` (test). `labelFor` without an overlay
  never yields an identity.
- **Audit** (`tools/sim/audit_identity.py`; the forms and carriers it reads are listed in its header):
  - It compares files with every callsign, flight number, registration, 24-bit address, per-flight time, record id and
    fingerprint of the local tables, in text, path names, archives, PDF, image metadata and encoded payloads.
  - **Exit 1**: a hit; a path under `refs/cache/observed_elsewhere/`, a file named as a day table or a non-redistributable
    `refs/cache` file; anything it could not read (a git failure, a missing LFS object); an **incomplete identity set** (a
    file of `SOURCES.json` missing or altered, an unknown file, an empty class). **Exit 2** (REVIEW): a file it could not
    read completely; look at it, then pass `--reviewed`.
  - Allow-list: only the flight numbers of the SHA rows of the open schedules, only inside `published` of
    `data/sha_sim_inputs.*`. They come from `refs/cache/schedules_open/` or, because the TSA files are gone, from the section
    itself while its sha256 is the one pinned in the tool (`PUBLISHED_PIN`; the section has not changed since the audit
    against the source files in round 3). A section with any changed value is checked against the source files only.
  - `--install-hooks` puts it into the pre-commit and commit-msg hooks.
  - Whole tracked tree: hits only in 11 older files that hold public facts (fleet lists, photo and livery credits,
    the Phase 0 ADS-B survey, `js/live/lookup.js`, the committed tier-1 ZSSS extract) of aircraft that also flew in East Asia on
    those days. They are not this package's; `--docs` and a whole-tree run exit 1 on them.

---

## 6. Snapshot replay days (`data/sha_snapshot.js`)

The local METAR cache ended 14 Nov 05:25Z and the snapshot list stopped at its instant (review L4). Two one-off AWC JSON
requests through the relay's own client and User-Agent (`tools/live/build_snapshot.py --fetch-days`, 10 min 1 s apart):
13 Nov 18:00Z-14 Nov 20:00Z (56 reports) and 19 Nov 18:00Z-20 Nov 20:00Z (53). The committed file holds every report. The
local cache it was built from (`refs/cache/metar/`) was lost with the old container, and AWC keeps only about 30 days, so
`build_snapshot.py` cannot be re-run from AWC; do not regenerate the file without that cache.

| Day | Reports (routine + SPECI) | With AWC receipt time | src | complete |
|---|---|---|---|---|
| 10 Nov | 53 + 0 | 0 (available at obsTime + 20 min) | awc | true |
| 12 Nov | 53 + 0 | 0 | awc | true |
| 13 Nov | 53 + 0 | 30 | awc | true |
| 14 Nov | 53 + 3 | 56 | awc | true |
| 20 Nov | 53 + 0 | 53 | awc | true |

Window = operating day + 2 h look-back; complete = routine reports every 30 min, no gap over 60 min. Every report
decodes with `js/env/wx/metar_zsss.js`. `traffic` is now `{kind: 'sim', day: '2026-11-20', planVersion: 1, ac: []}` (`ac`
kept for the Phase 2 reader in `entry.js`).

---

## 7. Acceptance (design §7.2 P3-A)

Measured in round 4; "local" = the overlay plans of 10 / 12 Nov.

| Criterion | Status | Evidence |
|---|---|---|
| Day totals within ±2 % | pass | 800-802 of 802 on the 5 public days; local 800 / 803 |
| Hourly within max(2, 10 %) (scheduled) | pass | all 48 role-hours on the 5 public days and both local plans |
| 0 slots 01:00-05:59 except delays; no night arrival while F4551 is in force | pass | 0 scheduled; 0-1 delayed departures, 0 arrivals; 0-2 diversions |
| Every type in `TYPE_MODELS` or with a stand-in | pass | 0 invalid; 50-56 movements a day drawn with a stand-in model |
| 0 overlap / excl / class / closure violations | pass | independent re-check of `plan.stands`, public and local; minimum gap between occupants 10.0 min |
| Occupancy per side × class within capacity or counted overflow | pass | T1 ≤ 48 / 49, T2 ≤ 86 / 86; cross-side 29-48 movements counted (local 20 / 21) |
| Unplaced 0 on 12 and 20 Nov | pass | 0 on the 5 public days and both local plans; other days: §4 |
| Contact share per side (60-85 %) | pass | T1 65.8-78.4 %, T2 71.5-75.2 %; local 71.6-73.6 / 74.6-77.6 % |
| Fill turns follow the turnaround distribution (own band [inf]: P10 and P50 within ±15 min, < input P10 ≤ 15 %, at the minimum ≤ 12 %) | **partly** | public: P50 113-120 min (input 110), P10 80-87 (82), below P10 4.8-10.2 %, at the minimum 7.4-9.8 %: pass. Local fill: 10 Nov P50 120: pass; **12 Nov P50 133 (+23 min): FAIL (known, D8)** |
| Night-stoppers parked per side ≤ 0.85 × usable (design §2.2 step 7) | **fail (known)** | parked T1 46-48 / 41, T2 82-86 / 73; local T1 43 / 45, T2 83 / 80; unplaced 0 (D2) |
| Non-observed day mix within ±3 points of the observed full plans | pass | ≤ 1.43 points (without local tables, against the inputs' `fullDay` shares: ≤ 1.58) |
| 0 tier-2 delays | pass | local, both days |
| Identical hash on two builds | pass | public and local |
| Plan build ≤ 200 ms (node) | pass | median of 5 warm builds 26 ms, max 44 ms (113 / 128 ms with other work on the 4 CPUs) |
| Public 12 Nov plan has no identity field; tier 2 = identified − out of window; continuations per side | pass | 0 identity fields; 542 = 542 - 0 and 550 = 550 - 0; continuations T1 / T2 15 / 48 and 15 / 57 |
| `test_observed_overlay.py` (allow-list, type format, no 6-hex, unavailable, bad day, non-loopback) | pass | 4 / 4 (without local tables 3 pass, 1 skipped with a line) |
| Relay tests still pass + new identity tests | pass | 12 / 12 (7 old + 5 identity, incl. the Host-header guard) |
| `audit_identity.py` 0 hits on the package | pass | 0 hits, 0 REVIEW, 0 ERROR in every mode tried (`--files` on the package, `--staged` with the package in a scratch index), 40 published flight numbers allowed. Selftest 256 / 256 on the real set and on the synthetic one |
| `SHA_SNAPSHOT.days[]` 10 / 12 / 13 / 14 / 20 Nov complete | pass | `complete` true on all 5 days (53 / 53 / 53 / 56 / 53 reports); §6 |

---

## 8. Deviations and open points

- **D1 Rotation-first pairing.** The design pairs fill departures with earlier fill arrivals of the same airline and
  type. That leaves many small airline × type groups without a partner and inflates the night-stoppers; here every
  fill departure takes an airframe on the ground (any airline and type of the fill) and inherits its airline and type.
  The airframe is the ready one whose runway gap is nearest its drawn gap, as the design's step 6 says; rushed turns are
  capped at 50 ‰. The day mix still matches the observed full plans within 1.43 points.
- **D2 Night-stop cap (not met).** The design's cumulative-flow bound (78; 90-93 measured on block times) ignores the
  turnaround: with taxi times and the minimum turn the morning bank needs 105-109 aircraft parked at 04:00, and with the
  turnarounds drawn from the observed distribution the public plans have **130-134** night-stoppers (local
  overlay plans 126 / 126). The cap 0.85 × usable (T1 41, T2 73) is applied to where the night-stoppers PARK, a side above
  its cap sends the rest to the other side while that side is below its own cap; both sides end above it: parked T1 46-48,
  T2 82-86 public (T1 43-45, T2 80-83 local). Every aircraft is placed (unplaced 0); the excess is counted cross-side. The
  AIP combined positions (D4, data request) would relieve T2, and with it most of the unplaced night-stoppers of §4. **Lead decision:** the cap is not relaxed; it is
  kept as an honestly reported failure (`test_plan.mjs` checks it on every plan and prints `FAIL (known: plan.md D2 ...)`)
  until the Phase 1 data owner places 216E / 220E / 281E / 413E (request below, D4).
- **D3 Remote-first share.** The design's preference (contact first) gave T1 80-90 % and overall 82-84 % with the
  first turnaround rule, above the 60-85 % band and the published 72-76.5 % bridge rate. A seeded share of visits tries the
  remote stands first (handling, airline and bus-gate choices are not modelled): 50 ‰ plus every visit occupying more than
  4 h of the active day (no towing is modelled, so a long stay keeps a contact stand from the turns): T1 65.8-78.4 %,
  T2 71.5-75.2 % public, 71.6-73.6 / 74.6-77.6 % local.
- **D4 Overflow step 2 not used.** The 4 OSM positions without a ref have no route in the P3-B table and no gate object,
  so night-stoppers never go there (`params.refless` false). Overflow step 1 (AIP combined positions 216E, 220E, 281E,
  413E) is not possible either: **data request to `tools/airport/build_stands.py` (Phase 1 owner)** to place them.
- **D5 Wide-bodies first.** The allocator places wide-bodies before narrow-bodies (most constrained first); within each
  pass the order is the design's rotation order.
- **D6 Business jets.** The business stands' `span_max` (22.4-26.1 m) admits only small and mid-size business jets; the
  design's generic set is replaced by CL60 / C68A / CL35 / G280.
- **D7 Capacity count.** T2 usable at once is 86 here (88 non-B minus the two exclusive pairs with two non-B members),
  not 84: the pairs 259 / 259A and 604 / 604B include a class-B position (238 / 238A and 240 / 240A do not).
- **Turnaround quantiles** 82 / 110 / 152 min (pairs ≤ 6 h) instead of the design's 81 / 106 / 134 (another pair count).
- **D8 Local fill-turn band (12 Nov fails).** On an observed day the fill is the residual (target − observed −
  continuations per hour). Its **arrivals** cluster late, 71 / 88 (10 Nov) and 68 / 83 (12 Nov) in 14-24 h local; its
  **departures** are spread over the day (32 / 103 and 29 / 94 in 04-10 h, 39 / 103 and 40 / 94 in 14-24 h). A late arrival has
  few fill departures left after it, so only 45 / 43 fill turns exist and the ones that pair are long: P50 120 / 133 min
  (input 110). The local fill keeps the whole-day ±15 min band: 10 Nov passes, **12 Nov fails (+23 min) and is reported as a
  known failure**. A pairing tolerance of 30-60 min brought 12 Nov only to 124-129 min at the cost of 3-6 more
  night-stoppers (D2), so it was not adopted (tried in round 3).
- **Q1** (`rep` slots, repeated flight numbers on non-observed days): implemented behind `opts.repeatFlights` with
  `repCandidates` from the local overlays, OFF by default and never in the public plan. A plan with `tiers.rep > 0` reports
  `identity: 'derived'`.
- **Interface notes for C1 / D:** `endState()` returns `{v, day, hash, identity, entries}`; `buildDayPlan` ignores a bare
  array or an end state whose identity is not `'none'` unless `opts.localPrev`. `plan.identity` is `'none'`, `'overlay'` or
  `'derived'` (`stats.identityFrom`: `'overlay'`, `'prevEnd'`, `'repeatFlights'`); D's in-page assertion `identity === 'none'`
  covers all three. Movements of tier `oe` carry `reg` (local only) and `airframes[].regTiers = ['oe']`: take
  `UiTrack.info.reg` from the **active movement's** `reg`, never from the airframe while a `cont` leg is active. `rep` slots
  are `rep:<flight>:<role>[:n]`.

---

## Fix rounds 1-3 (history)

Three adversarial verifications; every finding was fixed in this package's files or decided by the lead. The full reports with
their numbers are in the git history (`git show 10616cf:sha3d/docs/phase3/plan.md`); the scratch evidence they cite under
`out/phase3/A_fix1/` - `A_fix3/` was lost with the old container.

| Id | Finding | Fix |
|---|---|---|
| F1, F12 | the audit skipped `refs/cache/` paths, archives, PDF, UTF-16, file names; the git modes read a file with a quoted name as empty | forbidden paths; every carrier scanned; blobs read by id; any failure is an ERROR (exit 1), any opaque file a REVIEW (exit 2) |
| F2, F3, F13 | missed registrations without a digit, spaced / joined / wrapped forms, dates and times in other notations | squashed windows, normalisation, a second pass over joined lines, airline names, joined fields |
| F4 | DNS rebinding could read the overlay from the relay | Host-header and `Sec-Fetch-Site` checks |
| F5 | 22-28 % of the fill turns at the type minimum | turnaround quantiles applied as runway-time gaps, nearest pairing, rushes capped at 50 ‰ |
| F6 | stand buffer applied twice (20 min) | 10 min between occupants |
| F7, F14 | plots with cells or steps of one observed flight | pooled two-day cells; stand occupancy from public plans only |
| F8 | allow-list of 1,955 schedule numbers | only the 41 of SHA rows and their codeshares |
| F9, F16 | night-stop cap not met | lead decision: cap kept, reported as a known failure (D2) |
| F10 | 9 / 9 observed pairs below the type minimum | counted (`tier2ShortTurns`); C1's holds stretch them |
| F11, F19 | tests left state directories in `/tmp`; continuation legs shared the airframe's `reg` | removed; `reg` per movement |
| F15, F22 | a public plan could start from a local plan's end state or carry repeated flight numbers and still say `none` | `identity` in the hash and in the end state; `'derived'` |
| F17 | the local fill band had been widened after the fact | whole-day band restored; 12 Nov reported as failing (D8) |
| F18 | inputs stale after a route-table rebuild | `test_plan.mjs` fails while they are stale |
| F20, F26 | fingerprints of local tables in committed files, and not found by the audit | hashes withheld; fingerprint class |
| F24, F27, F28 | private PNG chunks unread; a public revision time counted as a hit; "cells < 3 merged" said of the airline weights | read and REVIEW; per-flight context needed; wording corrected |

---

## Verification fixes, round 4

The round was interrupted by the container change (the findings of the verifier before it are lost) and closed after one more
independent verification (AV-1 to AV-5; AV-5 confirmed that D2 and D8 are reported correctly).

| Area | Change | Measured in round 4 |
|---|---|---|
| Published flight numbers without their source files (AV-1) | the audit had refused every commit of `data/sha_sim_inputs.*` (16 hits, all on the 8 TSA rows): the unchanged section is now allowed by its hash (§5) | 0 hits, 40 allowed; selftest: unchanged section passes, one changed time is 40 hits |
| Business jets (AV-4) | a business departure takes its own arrival; it could take the other jet's, which left a third jet parked | 120 days: 13 with a jet too many before, 0 now; 64 plan hashes changed, 3 of the 5 replay days; a check in `test_plan.mjs` |
| Unplaced movements (AV-3) | the "0 on every day" of this file held for the replay days only | `SWEEP=120`, §4 |
| Git modes of the audit (F12) | `--staged` reads the object behind a Git LFS pointer and, under any other clean filter, the work-tree file too; a missing one is an ERROR. `--install-hooks` gates `git commit`, `commit -a` and the message | selftest: 30 git cases in a scratch repository, among them git-lfs, a lost object, a `rot13` filter, the two hooks refusing a dirty commit and message and passing a clean one |
| Identity set (N1) | refuses to run (exit 1) unless every file of `SOURCES.json` is present, unaltered, of a known kind and loaded, and no class is empty | selftest: 5 incomplete sets refused, the complete one accepted; before the tables were rebuilt `--files`, `--staged`, `--diff`, `--docs` all exited 1 |
| Forms and carriers (N2, N3) | more zones, date and 12-hour notations, zero-padded flight numbers, `+` joins, bidi marks, table-shaped JSON; nested base64 / hex payloads, text after a JPEG's end, Exif, glTF, archive comments, PDF titles, PostScript | selftest cases, all pass |
| Placeholder addresses (F27) | all-zero, all-f and values below `004000` never enter the set | already in the checkpoint; now a clean control in every written form of an address |
| Selftest without local tables | runs in a copy of the audit on a **synthetic** identity set (computed values, temporary directory outside the repository, deleted) and says so in its first lines; no other mode uses it | **256 / 256**, exit 0, about 10 s. It does find defects: with the placeholder rule, the LFS reader, the forbidden-path rule or the completeness check broken on purpose it exits 1 |
| Selftest labels | four labels corrected ("no zone" on two times that have one, "published the section", "refs/cache path" on a path outside it) | read through |
| `--refresh-routes` | recomputes the taxi medians, taxi times and the route table's hashes from `data/sha_routes.json`; keeps every other byte; prints each changed field; refuses when the stands changed, the table is unreadable or lacks a group, or the committed files are not the generator's output | run on the current table: 2 fields changed (the hash in the inputs and in `SOURCES_sim.json`), the medians and all plan hashes stayed. A shifted copy of the table changed 7 + 1 fields, all route-derived; the four refusals tried wrote nothing |
| `test_plan.mjs` | the local part runs only with both day tables; otherwise a last line says SKIPPED and what was not checked; damaged tables are a failure, not a crash | with the tables 96 / 104 pass, 8 known failures (D2 on 7 plans, D8 on one), 0 others; without them 66 / 71, 5 known (D2), SKIPPED line; exit 0 both |
| Relay and overlay tests | none needed | 12 / 12; 4 / 4 (without tables 3 + 1 skipped) |

**Remaining limits of the audit** (not to be hardened further):
- not read: text in image pixels (the harness asserts identity `none` before committable shots). Opaque formats (unknown or
  encrypted binaries, SQLite, undecodable PDF filters) are read only as strings and flagged REVIEW;
- not matched: values split over sentences, rows or multi-character separators; numbers in words; Chinese or misspelt airline
  names; relative times, a time of day without its date, a lone secondary time without a flight context;
- fingerprints shorter than 8 hex characters, other hash algorithms, digests of a transformed copy, plan hashes that
  `test_plan.mjs` did not compute;
- `--diff` does not see index-only changes (`--staged` does); `git commit --no-verify` skips the hooks;
- the selftest on the synthetic set tests the code only; it cannot show that the local tables are complete or a file is clean.
