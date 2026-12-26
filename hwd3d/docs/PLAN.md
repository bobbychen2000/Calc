# Hayward Live 3D (KHWD): plan, decisions, phases

Status 2026-12-23. Sections 1 to 6 are the research and the plan of phase 0 (2026-11-12); later corrections in them carry their
date. **Section 6b holds the owner's decisions and binds. Section 7 says for each phase what is done and what is left.** Every
single open item stands in `docs/OPEN_ITEMS.md` (the numbers such as F-004 below are its numbers); how to run and check things is
in `CLAUDE.md`. **The work goes on since 2026-12-23 in the order of OD11 to OD16; all nine aircraft types are in work in parallel.**

This project is a sibling of `sfo3d/` (SFO Live 3D). It forks from sfo3d at commit **a967f9b**. It does not modify
`sfo3d/`, `sha3d/` (Shanghai Hongqiao Live 3D, the second sibling) or `pc12/`. Anything that belongs in sfo3d goes to
`hwd3d/docs/requests_to_sfo3d.md`; shared aircraft parts are settled in `hwd3d/docs/shared_parts/` (OD6).

The owner wrote "hawaard executive airport". The FAA source confirms the reading below (§1, first row), and nothing
contradicts it.

---

## 1. Verified facts

All rows were checked on 2026-11-12. "NASR" means the FAA NASR 28-day subscription CSV, cycle effective 2026-10-29,
downloaded from `https://nfdc.faa.gov/webContent/28DaySub/extra/29_Oct_2026_{APT,ATC,FRQ}_CSV.zip`. The HWD rows are
committed in `refs/cache/faa/nasr_2026-10-29_HWD.json`. "AL-5015" means the FAA airport diagram, cycle 2611
(29 Oct–26 Nov 2026), from `https://aeronav.faa.gov/d-tpp/2611/05015ad.pdf`, committed in
`refs/cache/faa/05015ad_2611.pdf`. Both are U.S. Government works in the public domain.

| Fact | Value | Source |
|---|---|---|
| Identity | FAA LID **HWD**, ICAO **KHWD**, "HAYWARD EXEC", Hayward, Alameda County, CA. Public use, owned by the City of Hayward. Activated 1947/05. | NASR APT_BASE |
| ARP | 37.65893166 N, −122.12173888 E (3rd-party survey 2023-07-05) | NASR APT_BASE |
| Field elevation | 52.1 ft (diagram: 52) | NASR, AL-5015 |
| Magnetic variation | 15° E (epoch 2005); diagram: −0.1°/yr | NASR, AL-5015 |
| Runway 10R/28L | 5,694 × 150 ft, asphalt, grooved, MIRL. S-30 / D-75 (×1000 lb). Marking PIR (precision). True alignment 120° / 300°. | NASR APT_RWY / APT_RWY_END, AL-5015 |
| 10R end | 37.66204722, −122.12979350, elev 27.7 ft. **Displaced threshold 826 ft** at 37.66091861, −122.12731986. VASI V4R, 3.0°, TCH 25 ft. REIL. | NASR APT_RWY_END |
| 28L end | 37.65426300, −122.11273616, elev 52.1 ft. **Displaced threshold 676 ft** at 37.65518672, −122.11475980. VASI V4L, **4.0°**, TCH 35 ft. LOC/DME. REIL. | NASR APT_RWY_END |
| Runway 10L/28R | 3,108 × 75 ft, asphalt, MIRL, S-13. Marking NPI (non-precision). | NASR |
| 10L end | 37.66247844, −122.12726369, elev 28.1 ft. PAPI P4L, 3.0°, TCH 29 ft. Left-hand traffic. | NASR |
| 28R end | 37.65822866, −122.11795213, elev 37.1 ft. PAPI P4L, 3.0°, TCH 44 ft. **Right-hand traffic**. | NASR |
| Traffic pattern | 10R right-hand; 10L and 28L left-hand; 28R right-hand. TPA 600 ft AGL, except 800 ft AGL for 10L/28R. | NASR RIGHT_HAND_TRAFFIC_PAT_FLAG, APT_RMK E147 |
| Tower | FAA-operated ATCT (`TWR_OPERATOR_CODE` F), call "HAYWARD". **Hours 0700–2100 local.** When the tower is closed, 10L/28R is closed, CTAF is 120.2, and MIRL 10R/28L is preset to low (pilot-controlled). | NASR ATC_BASE, FRQ, APT_RMK |
| Frequencies | Tower 120.2 (primary; also CTAF) and 118.9 (secondary; in NASR and in the Chart Supplement, "TOWER 120.2 118.9 (1500–0500Z‡)", but not on the diagram; *corrected 2026-11-12, Phase 1 review*), 257.8 UHF. Ground 121.4. Clearance 128.05. ATIS 126.7 (24 h, phone 510-786-3988). UNICOM 122.95. NorCal Approach/Departure 124.4 (primary), 125.35 and 134.5 (secondary). | NASR FRQ, AL-5015, Chart Supplement SW (29 Oct 2026) |
| Surface ADS-B | "SAID in use. Operate transponders with altitude reporting mode and ADS-B (if equipped) enabled on all airport surfaces." This explains the good ground coverage in §3. | AL-5015, NASR ATC_RMK |
| Taxiways on diagram | A, A1, B, C, D, E, F, Z, Z1. Z1 is closed to wingspans over 94 ft; A1 is closed to wingspans over 100 ft. "TWY A NOT VSB FM ATCT BTN TWY B & C." | AL-5015, NASR APT_RMK |
| Hot spots | HS 1–HS 5 on the diagram | AL-5015 |
| Named areas | West Hangars, East Hangars, FBO ramps (×3: AL-5015 prints "FBO RAMP" three times; *corrected 2026-11-12, Phase 1 review*), GA Transient Ramp, Terminal/Airport Administration, TWR, Fire Station, 28L Run-up | AL-5015 |
| Helicopters | "Transient helicopter TFC use helipads west of Green Ramp lctd at base of ATCT." | NASR APT_RMK |
| Other remarks | Lighted distance-remaining signs: 10R on the north side, 28L on the south side. 155-ft energy-complex stack 1.5 NM SW (do not overfly below 1,000 ft MSL). Noise abatement in effect. Beacon WG (white–green), SS–SR. Segmented circle and lighted windsock. | NASR APT_RMK, APT_BASE |
| Fuel and services | 100LL, Jet A, UL94 (self-serve island). Major airframe and powerplant repair. Charter, instruction, rental. Transient tie-downs available. | NASR APT_BASE / APT_RMK |
| Based aircraft and operations | FY2024 (Oct 2023 – Sep 2024): **446 based aircraft** (325 single-engine, 46 jet, 44 multi-engine, 31 helicopter); **110,158 operations**, of which local GA 68,733 and itinerant GA 39,425, air taxi 1,779, military 193, air carrier 28 (62 % local). Overflights 39,695. Whether the TAF based-aircraft counts equal the Form 5010 entries is not verified. | FAA Terminal Area Forecast 2025, `refs/cache/faa/taf/taf2025_HWD.json` (checked 2026-11-13) |
| ADS-B recordings cover HWD | `sfo3d/refs/cache/rec_pack` is trimmed to **25 nm** (46 km, not 74 km) and 18,000 ft of SFO. HWD's ARP is 22.7 km (12.3 nm) from SFO, so it is inside. | `sfo3d/refs/cache/README.md`; own computation |

Reference only, not verified as an FAA fact and not to be committed: the City of Hayward "Airport Layout Map"
(revised Feb 2020; `https://www.hayward-ca.gov/sites/default/files/documents/Airport-Layout-Map.pdf`, sha256
e030241a…, no open licence). It names hangar rows A–Q, EX1 and EX2; FBOs APP Jet Center and Meridian Hayward; Green Ramp;
Transient Parking; helipads; Hot Spot 3 transient parking; and Self-Serve Fuel. OSM uses the same hangar letters (§2).
A search snippet says the city leases 206 hangars and 116 tie-downs, but the city page it came from now returns 404,
so that figure is **unverified**.

## 2. Data inventory and licences

| Data | Source | Licence | Status / use |
|---|---|---|---|
| Runways, thresholds, lights, frequencies, tower hours | FAA NASR | Public domain | Extracted and committed |
| Taxiway topology, hot spots, named areas | FAA AL-5015 (d-TPP 2611) | Public domain | Committed. **The cycle must be refreshed**: the next cycle starts 26 Nov 2026. *2026-12-23: that day has passed and the refresh is still open (D-005).* |
| Chart Supplement (A/FD) page for HWD | FAA d-CS, SW volume | Public domain | **To fetch** in Phase 1: cross-check tower hours, noise rules and any pattern notes. |
| Airfield geometry: 2 runways, 65 taxiways, 78 taxilanes, 9 aprons, 9 helipads, 18 holding positions, 34 hangars (named A–Q, EX1, EX2, Savage Aviation, Absolute Aero, Bud Field Aviation), windsock | OpenStreetMap (Overpass mirror overpass.private.coffee; overpass-api.de reset the connection) | ODbL 1.0 | Counted only. Phase 1 will pin a dated extract and commit it, as in sfo3d. **No `aeroway=parking_position` (tie-down) nodes exist.** |
| Imagery for measurement (paint, tie-down rows, hangar doors) | USDA NAIP 2024 CA, 0.6 m | Public domain | The sfo3d cache holds only the SFO quads (m_3712221/22/29/30), so the HWD quads **must be fetched**. sfo3d's `tools/imagery` pipeline can be reused. |
| Elevation (runway slope 0.3–0.4 % up to the east; field elevation 28–52 ft) | USGS 3DEP 1 m lidar | Public domain | Optional, Phase 2 |
| ADS-B history | sfo3d `rec_pack` (adsb.lol) | ODbL 1.0 | Analysed (§3). Only aggregate outputs are committed. |
| ADS-B live feed | adsb.lol (ODbL); adsb.fi (personal, non-commercial; may not be relicensed) | as stated | Same relay design as sfo3d. Do not publish adsb.fi-derived records (sfo3d OD-11 precedent). |
| Registration, owner and type | FAA Releasable Aircraft Database (`ReleasableAircraft.zip`) | Public domain | **Not obtainable here** (2026-11-12/13): registry.faa.gov answers automated downloads with an Akamai "Access Denied" page, and the Internet Archive copy (snapshot 2026-11-11) is unreachable through this session's egress proxy. Neither block is worked around. A browser download by a person into `refs/cache/local/registry/` still works with `tools/registry/`. |
| Registration, type, model, operator (used instead) | Mictronics aircraft database, GitHub export, commit 479e4d0 (2026-11-08) | ODC-By 1.0 (attribution) | **Done.** `tools/registry/mictronics_db.py`; lookup local only (D1). At HWD: 191 of 216 ICAO-addressed on-field aircraft found; registration 190/190 and type 189/190 agree with their own broadcasts; all 26 ICAO-style callsigns resolve to a named operator. No year, engine or registrant fields. |
| Based aircraft, annual operations | FAA Terminal Area Forecast 2025 (used instead of the Form 5010 PDF, which ADIP serves only behind a page token and reCAPTCHA) | Public domain | **Done.** `refs/cache/faa/taf/taf2025_HWD.json` (§1). |
| Aircraft models | FlightGear aircraft (c172p, PA-28, SR22, Bonanza, helicopters, bizjets …) | Mostly GPL-2.0+, **per-aircraft licence to verify** | Phase 3. sfo3d holds no GA models. Our own **PC-12** (`pc12/out/pc12.glb`, own work) can be reused. *2026-12-22: no foreign model is used; every aircraft is own work (OD4, OD5).* |
| Tower, hangar and FBO building appearance | Wikimedia Commons photos (only those with an open licence) and NAIP | CC / public domain | Reference only unless openly licensed |
| ATC audio | LiveATC.net | **Terms unread**: liveatc.net returns HTTP 403 to automated fetches | A search snippet lists three KHWD feeds (Ground 121.4; Tower 118.9; Tower 120.2). Mounts and terms are **unverified**. See Question Q2. |
| Weather | aviationweather.gov METAR KHWD (NOAA, public domain) | Public domain | Phase 2 |
| Google imagery | — | Licensed | Reference only, never a texture |

## 3. Type mix and coverage, measured from the existing recordings

Method: `tools/phase0/hwd_mix.py` and `hwd_cov.py`, run over all 111 adsb.lol hours in
`sfo3d/refs/cache/rec_pack` (4 Nov 17Z – 11 Nov 13Z 2026; 101 hours had successful polls; median about 590 polls per
hour). Raw output is in `refs/cache/adsb/*_summary.txt`. "On field" means within 1.5 km of the ARP and below 150 ft
AGL, which includes `alt_baro: "ground"`. All local times are PST (UTC−8).

- **243 distinct aircraft on the field** during the week; 196 of them reported `ground`. Per local day: 72, 83, 23*, 81,
  73, 43*, 7* (*partial recording days).
- **Type mix on the field** (approximate, by ICAO type designator):

  | Class | Share | Main types |
  |---|---|---|
  | Piston singles | ~51 % (≈125) | C172 42, C152 7, C182 7, P28A 5, C72R 4, S22T 4, C150 4, M20P 4, DA40 3, SR22 3, C210 3, plus RV, Citabria, Bonanza, Pitts, Long-EZ … |
  | Unknown type | ~16 % (38) | mostly TIS-B or anonymous targets |
  | Business jets | ~16 % (≈40) | E55P 5, GLF4 4, C510 3, G280, C56X, GLEX, CL60, E50P, GLF5, C25M, HDJT, SF50, F2TH, FA50, F900, C680 … |
  | Twins and turboprops | ~11 % (≈27) | **PC12 6**, DA62, P180, BE50, P46T, C425, BE20, TBM7/9, MU2 … |
  | Helicopters | ~7 % (16) | B06 4, EC45 3, R44 3, A109 2, EC30, B407, R22, H60 |

  The PC-12 is the most common turbine type, so the `pc12/` model is worth reusing.
- **Sources of on-field fixes:** 1090 ADS-B 89.5 %, UAT re-broadcast (`adsr_*`) 9.8 %, TIS-B 0.6 %, `adsb_other` 0.1 %,
  MLAT ≈0. The dominant source per aircraft: 184 aircraft 1090 ADS-B, 32 UAT, 23 TIS-B, 4 anonymous.
- **Identity:** 27 aircraft (11 %) have non-ICAO or anonymous addresses (`~` prefix). 34 have no registration, 38 no
  type, 27 no callsign. In 186 of 243 the callsign *is* the registration; ICAO-style callsigns are rare (CXK, BYF,
  TWY, GDG, CTP, PXT, EJA, EJM, NJZ, JTL, FFL, XSN …). Flags: **LADD on 33 aircraft (14 %)**, PIA on 1, military on 1.
- **Position quality on the ground:** NACp is 10–11 for 74 % of fixes and 8–9 for 18 %. NACp 0 or absent (TIS-B or
  degraded) for 8 %.
- **Track continuity while taxiing** (ground fixes moving faster than 3 kt): median gap between fixes 1.3 s, p90 11.5 s,
  p99 52 s. 10 % of gaps exceed 10 s, so dead reckoning has to bridge these gaps along the taxi graph.
  *Correction (Phase 1, G4):* these figures describe the **recorder**, not the airborne coverage. The sfo3d recorder
  polls adsb.lol about every 1.3 s until it is rate-limited (HTTP 429), which happens after 10 polls in 4,782 of
  5,541 one-minute bursts. It then waits for the next minute, so only about 14 s of every 60 s is observed and each
  minute has a hole of about 46 s. In addition, 17 outages exceed 600 s and 9 of the 111 hour files are empty. The
  true ADS-B update rate at HWD is therefore not measured. The live relay must poll within adsb.lol's rate limit, and
  the replay must interpolate across 46 s holes. Details: `docs/phase1_data_report.md`, `refs/cache/adsb/hwd_events.json`.
- **Parked aircraft keep transmitting:** 143 aircraft logged 20 or more stationary ground fixes over more than 10 min.
  Parking positions can therefore be learned from the data, as sfo3d did with `adsb_parked.py`.
- **Pattern work:** 18 aircraft made 6 or more ground-to-air transitions in the week (touch-and-goes or closed
  traffic); 25 more made 2–5.
- **Runway use:** low airborne fixes (below 400 ft AGL, faster than 40 kt) were 92 % westbound (runways 28), 0.5 %
  eastbound. This was one west-wind week; the east flow also needs a test.
- **Hours:** on-field activity starts at 07 PST, peaks 11–15, continues after the tower closes at 21, and is near zero
  from 01–06.
- **Altitude reporting:** low fixes within 1 nm include both `ground` and airborne; no ground fixes beyond 1 nm. Note
  that OAK arrivals (B38M/B737/B763/E75L …) pass within 3 nm below 3,000 ft. They must not be classified as HWD
  traffic.

Conclusion: coverage is far better than the brief feared, largely because SAID requires surface ADS-B. The real gaps
are TIS-B and anonymous targets (about 10 % of aircraft, with no type or registration), 10–50 s holes while taxiing,
and the LADD question.

## 4. Architecture

Same stack as sfo3d: plain ES modules, a custom WebGL2 renderer, offline Python data tools, a stdlib Python relay and
a snapshot/replay artifact. Copy modules from sfo3d@a967f9b into `hwd3d/` and record the origin in each file header.

| Area | Reuse from sfo3d (copy and adapt) | New for HWD |
|---|---|---|
| Renderer and shaders | `js/gl.js`, `renderer.js`, `math.js`, `geom.js`, `js/shaders/*` (ground, objects, aircraft_real, post, env), `js/env/*` sun/METAR/night | Smaller scene; tune the shadow cascades for small aircraft |
| Geo frame | `js/geo.js` pattern | A new frame centred on the HWD ARP, with the runway grid at 120°/300° true and NASR ends and displaced thresholds |
| Airfield | `markings.js`, `signs.js`, `world.js`, ground-bake pipeline, `tools/imagery` (NAIP paint and pavement) | GA marking set (PIR on 10R/28L, NPI on 10L/28R, displaced-threshold arrows, run-up area, tie-down rows and chains, hangar taxilanes), distance-remaining signs, VASI/PAPI/REIL/MIRL, beacon, segmented circle, windsock, helipads |
| Buildings | `terminals.js` parametric pattern | Tower, T-hangar and box-hangar rows from OSM footprints plus NAIP (door rhythm), FBO buildings, fire station, fuel island |
| Traffic | `traffic.js` (Hermite interpolation, dead reckoning, heading inference, parked persistence), `ground.js` (solid-planform physics), `feed.js`, `lookup.js` | **Phase classifier for GA**: closed traffic, touch-and-go, stop-and-go, low approach, go-around, run-up (stationary at the 28L run-up pad), helicopter hover-taxi and helipad ops, after-hours CTAF ops. OAK-traffic exclusion. Taxi graph from OSM taxiways and taxilanes. |
| Parking | the stand-matching idea in `traffic.js` and the `adsb_parked.py` method | **New parking model** with no jet bridges or gates: tie-down spots (inferred from NAIP and ADS-B stays, `src: obs|inf`), T-hangar and box-hangar bays (aircraft can go *inside*: hide or door-open state), FBO ramp spots, helipads. Designation by row letter where it exists. |
| GSE | `gates.js` GSE collision checks | Fuel trucks (Jet A and 100LL), tugs, golf carts; no bridges |
| Models | `models.js` loader, `.sfom` converter, `js/aircraft/fit.js` BIZ sizing | GA models: C172 first (it is about 17 % of all aircraft), PA-28, SR22, C182, Bonanza, DA40/62, PC-12 (ours), bizjet set, helicopters (B06, EC135, R44). ~~N-number registrations drawn on the fuselage~~ (*2026-12-22: OD5 asks for paint without any registration; whether the live app may paint the real mark of aircraft that carry no flag is an open question, Q-018*). |
| ATC | `atc.js` link-out design | KHWD feeds after the owner's answer on LiveATC (Q2) |
| Relay and artifact | `sfo_live_server.py` design, snapshot mode, `livetest.mjs` harness | `hwd_live_server.py`; replay pack built from adsb.lol only |

## 5. Risks

1. **LADD privacy.** 14 % of the aircraft on the field ask the FAA to limit the display of their data. Showing their
   registration in a public app and a public repo is a policy question for the owner (Q1). Until then, aggregate data
   only; nothing per aircraft is committed.
2. **LiveATC terms** cannot be read automatically (HTTP 403). The owner rejects synthetic voice, so the ATC toggle
   depends on Q2.
3. **No official tie-down designations.** OSM has no parking positions, and the city's layout map shows only hangar
   letters. Tie-down numbering may need a source from the owner or the airport office (Q3).
4. **GA model licences.** FlightGear GA aircraft have mixed licences (most are GPL; some are CC-BY-NC or unclear).
   Each one must be verified before use (the A220 precedent in sfo3d). *2026-12-22: no longer a risk, no foreign model is used.*
5. **Small aircraft at 1–1.5 m position error** relative to a 9 m wingspan: parking snap and solid-body separation
   need tighter tolerances than for airliners.
6. **Unknown types** (16 %) need a neutral but plausible fallback model chosen from the ADS-B emitter category (A1, A7 …),
   with the guess marked as inferred.
7. **Chart cycle drift.** AL-5015 2611 expires 26 Nov 2026 (*2026-12-23: it has expired, D-005*). The ALP update that began in 2022 may change layout.
8. **Usage budget.** Fidelity at sfo3d level is expensive. The phases below are ordered so that each one delivers
   something usable.
9. **The sample week is not representative**: it was one west-flow week in November. East flow and summer peaks still
   need recording.

## 6. Questions for the owner

*2026-12-23: all questions, these and the later ones, now stand in section Q of `docs/OPEN_ITEMS.md` with the default that holds until the answer
comes. Q5 is settled by OD4 and OD5; the others below are still open.*

- **Q1 (LADD):** For aircraft flagged LADD, should the app hide the registration (show only the type), or show
  everything as public ADS-B sites like adsb.lol do? And should the repo commit any per-aircraft data?
- **Q2 (ATC audio):** LiveATC blocks automated reads of its feed list and terms. Could you open
  https://www.liveatc.net/search/?icao=KHWD and LiveATC's terms page and paste the KHWD mounts and the
  embedding/linking terms? Is a link-out to LiveATC's own player (the sfo3d plan) acceptable?
- **Q3 (tie-downs):** Do you have, or may we ask the airport office (510-293-8669) for, the tie-down row and spot
  numbering? Otherwise tie-downs will be labelled by hangar row letter or zone and marked inferred.
- **Q4 (reference imagery):** As at SFO, could you send Google Maps screenshots of the West Hangars, East Hangars,
  both FBO ramps and the transient/Green Ramp (reference only)? NAIP at 0.6 m may not resolve tie-down chains.
- **Q5 (models):** Is a FlightGear GPL C172 or PA-28 acceptable as the base for the most common types, as with the
  airliners?
- **Q6 (scope):** Should the camera and traffic scope include OAK arrivals overhead and nearby fields, or only HWD
  traffic?

### 6a. Working defaults (2026-11-12)

The owner asked me to "use your best judgement to proceed". Until the owner answers otherwise, these defaults apply.
Each can be reversed.

- **D1 (LADD/PIA):** the app shows the type only, with no registration, callsign or operator, for aircraft that carry
  the LADD or PIA flag. **No committed file holds a per-aircraft identity** (hex, registration or callsign) derived
  from ADS-B. Parked-stay and coverage outputs are aggregated into positions, type classes and counts. FAA registry
  look-ups run locally or in the relay from a fetched copy that is not committed.
- **D2 (ATC):** a link-out only, to LiveATC's KHWD search page `https://www.liveatc.net/search/?icao=KHWD`. No
  embedded stream, and no mount names until they are verified. No synthetic audio.
- **D3 (tie-downs):** tie-down and ramp spots are inferred from NAIP 2024 (painted rows and tie-down marks) and from
  ADS-B parked stays, marked `src: 'inf'` or `'obs'` with the evidence. Labels use the hangar row letter or zone
  ("West tie-downs row 3") and are never presented as official numbers.
- **D4 (imagery):** NAIP only for now. Screenshots will be used as reference if the owner sends them.
- **D5 (models):** FlightGear GPL-2.0+ models are acceptable, following the sfo3d airliner precedent. Each model's
  licence file is checked; anything without a clear open licence is replaced by a procedural or own model. *Superseded by OD4 and OD5: all
  detailed aircraft are own models.*
- **D6 (scope):** the app shows all traffic within about 5 nm and below 3,000 ft AGL. Only aircraft whose track
  touches the HWD runways, taxiways or ramps, or flies the HWD pattern, are classified as HWD traffic. Other traffic
  (OAK and SFO arrivals) is drawn as overflights.

### 6b. Owner decisions (2026-11-13 to 2026-12-23), binding

OD1 to OD5 came from the owner directly in this project. They **supersede** anything earlier in this plan, in `CLAUDE.md` or in any agent
prompt that says "everything must work on a phone" or asks for phone performance.

- **OD1 (one quality level only):** build **only the full-feature version**, at the highest resolution and with the
  most complex shading. There is **no phone-friendly "lite" version**: no `quality=low` path, no reduced shading,
  geometry, texture size or render scale for phones. Performance is judged by the owner **on a laptop**. Do not spend
  effort on phone GPU frame time, memory or battery.
- **OD2 (artifact on an iPhone):** the published artifact link must still **open and be usable on an iPhone**. The
  layout must fit the screen and touch must work, but the rendering is not reduced or tuned for the phone ("no need to
  optimize it"). The existing phone layout (bottom sheet, touch targets) stays as the layout; only performance work for
  phones is dropped.
- **OD3 (videos):** make **two videos**, each with a camera **following one aircraft through a landing and/or a
  take-off at HWD**: one **Cirrus SF50 Vision Jet** and one **Pilatus PC-12**. They use real recorded tracks and the
  full-quality renderer, and they need detailed SF50 and PC-12 models. This moves those two types to the front of
  Phase 3. D1 still applies to anything shown in the videos. *Done 2026-12-23: SF50 take-off and PC-12 landing, both sent to the
  owner (`docs/phase3_video.md` section 25).*

- **OD4 (2026-11-14, PC-12 model):** "The pc12 modeling doesn't look as high fidelity. Do you mind using whatever we
  had in the past." hwd3d uses the **original `pc12/out/pc12.glb` unchanged** (our own pc12 project's model); the
  hwd3d-side fr2/fr3 variants (re-lofted fuselage, moved windows, dihedral) are retired. The hwd3d renderer must show it
  at the fidelity of the pc12 project's own three.js viewer (dark windshield surround, framed windows, glossy glass,
  navy cheatline with gold pin-stripe).

- **OD5 (2026-12-22, fleet models and liveries):** "make sure aircraft modeling look sane ;) and even better with some common cool good
  looking liveries" and "let's at least build the common types to much higher fidelity ... getting to that level of competence [the pc12
  model] for external look is what I think is sufficient". The aircraft types common at HWD get detailed **exterior** models at the PC-12
  model's level, with good-looking generic liveries. Not part of the first deliverable (the two videos do not wait for it).
  - Types by airframes seen on the ground at HWD in the whole recording: the Cessna 172 family by far, then C182, PC-12 (done), C150 / C152,
    Phenom 300, SR22, PA-28, Mooney, Bell 206, Gulfstream, EC145, R44. First wave: C172 / C182 / C152, SR22 / PA-28, Phenom 300 / large
    Gulfstream, R44 / a turbine helicopter; every other type keeps the generic lofted stand-in (`js/aircraft/placeholder.js`).
  - **The bar is the newest PC-12 model** of this repository (owner, same day: "Sf50, at least, needs to be at pc12 fidelity (the pc12 model in
    another cc session in same repo)"): `pc12/out/pc12.glb` of branch `claude/pc12-modeling-migration-jcghrf` @ ce305b33 (98 parts, 2.8 M triangles,
    clear-coat paint, baked cabin occlusion), not the older 6-MB file this branch carries. hwd3d imports that model's exterior (this supersedes OD4's
    "unchanged copy of the file at f097de2"), and the **SF50 is raised to the same level before the two videos are rendered**. *Done 2026-12-22
    (`docs/phase3_models.md` section 16, `docs/phase3_sf50.md` sections 10 to 13).*
  - The order is for the **external look**. Our reading: a cabin or a cockpit is built as far as one sees it through the panes (see OD7).
  - Liveries are **original designs** in the style of common factory schemes: no logo, operator name or registration (D1). Which scheme an aircraft
    wears is picked from its opaque in-page key and a random number of the browser, so it says nothing about the real aircraft; the card marks it as
    generic [inferred]. *One exception, open as Q-025: the blue paint of the PC-12 comes with the PC-12 project's model, which rebuilt it from photographs
    of a real PC-12 PRO, without name, logo and registration. The SF50's paint is invented.*

OD6 to OD10 were put into words in another chat of the owner and sent here with the owner's approval; they are paraphrased.

- **OD6 (2026-12-22, sharing aircraft parts with SFO and Shanghai Hongqiao):** the three airport projects use each other's work on the key parts of an
  aircraft: engine blades, winglets, wheels, landing gear and its retraction, flaps, the cockpit, the livery. Take a part of the others where it helps, and
  make ours easy to take.
  - **No project's list wins by default.** The three compare and **vote on the best version of each part**, then merge their lists into one that all agree
    on. The list of SFO may be the main influence if it is the most complete, but the vote decides.
  - The projects cannot write to each other directly. Each puts its votes, reasons and answers into a file on its own branch, reads the files on the
    other two branches, and looks again later.
  - *Result: `docs/shared_parts/LIST.md` was agreed on 2026-12-22; the same file is on all three branches. Answers go into `docs/shared_parts/VOTES.md`, our parts
    and how to take them are in `docs/shared_aircraft_parts.md`. SFO builds the round cowls of the airliner engines, with our fan (Q-060).*
- **OD7 (2026-12-22, the cockpit seen from outside counts):** how the cockpit looks from outside is part of every comparison and vote. Our PC-12 before and
  after is the example the other two projects are pointed to, so it must be easy to find on this branch:
  `docs/shared_parts/cockpit_before_after.jpg`. *Our reading: the same bar holds for the types of the library.*
- **OD8 (2026-12-23, nothing may be missed):** some double work is acceptable, a dropped item is not.
  - **One written list** of every open item: each review finding, promised fix, running check and unmerged piece, with an owner and a state (done, being
    worked on, or left out with the reason). It is `docs/OPEN_ITEMS.md`, checked by `tools/check_items.py`.
  - Go through it **at least once an hour while work runs, again before the web page is published, and again before phase 6 is called finished**.
  - A repair in a shared part that the other two projects also need is written down for them in `docs/shared_parts/`; their repairs are looked for there too.
  - A question that needs the owner's decision stands at the top of the next result.
- **OD9 (2026-12-23, the web page stays the one full-quality version):** nothing has to be lighter for the iPhone. This confirms OD1 and OD2 for the page. *(Two of the three points that follow were answered by OD14.) Three
  things in the app touch it and waited for the owner's answer: the limit on graphics memory on phones and tablets (Q-013, W-011), the render scale that falls when
  the app runs slowly (Q-014), and the limit of 3.2 million drawn pixels on every device (Q-015).*
- **OD10 (2026-12-23, pause):** only the SFO project works tonight, to save the shared weekly usage limit. Here, work that was running may finish. **No new task starts**, neither
  aircraft models nor airport details nor points of the list that nobody has started. Everything is committed and pushed, unfinished work included; `docs/OPEN_ITEMS.md` says what is
  finished, what is half done and where it stands, and what is left. Then the hourly look at the list (OD8) is switched off. **Work starts again only when the owner says so.**
- **OD11 (2026-12-23, the pause is over):** work goes on in the order that stands at the top of `docs/OPEN_ITEMS.md`: the page first (repair, publish), then the nine aircraft, then the next
  traffic round, then the airport details. **Aircraft: never more than two types in work at once, helpers included;** each pair is repaired, reviewed, put into the app, committed and pushed,
  and the result names the two that are finished, before the next pair starts. Finish what is on the list: no scope creep, new finds are written down for later. Read `docs/shared_parts` of the other
  two first, so that nothing is done twice. The shared weekly limit is watched from outside: at 90 % the work pauses when we are told (commit, push, stop, helpers included). The branch history
  stays as it is; the questions about names on the page (Q-002) and about the lines in the films stay open as they are.
- **OD12 (2026-12-23, both films are rendered again):** the SF50 take-off and the PC-12 landing, **once all nine aircraft types are finished and in the app, both business jets included,
  the critical repairs are in, and the airport details (phase 4) are finished** (the last condition added by the owner the same day). Critical are the rows marked Major that would show in the films. When the render is prepared, the rows that wait for "only with a new render of the film" or "before any new
  film" are gone through as well (V-067 lists them all). Nothing is done for the films before that; the order of OD11 stands.
- **OD13 (2026-12-23, the end of the project; completes OD12):** first all critical repairs, all nine aircraft types and the airport details are in. **Then the page is built once more with everything in
  it** and published to the same address; this replaces publishing it after each type. The first version of the page still goes out as planned. **Then both films are rendered from that same state.**
  The bar for films and page, in the owner's words: "make sure lighting and details are sick as hell". So the open rows on light, shadows, lamps, materials and airport details are part of that work
  wherever a viewer would notice them. **A full-size still of every shot is looked at first; no full render starts before light and details in those stills are really impressive.** The order of
  OD11, two aircraft types at a time and the stop at 90 % of the weekly limit stay.
- **OD14 (2026-12-23, size of the films, limits of the page; corrected by the owner the same day):** both new films are rendered at **2560 x 1440**, the same size as the films of SFO and Shanghai Hongqiao,
  and the full-size stills are judged at that size too. (4K had been asked for first and is off, and so is its test piece.) The high bar for light and details stands. The page is made for perfect
  rendering, not as a light version. Two of its limits are confirmed and stay: at most 3.2 million drawn pixels (Q-015) and the smaller picture when it runs slowly (Q-014). The memory limit on
  phones and tablets (Q-013) was not named and keeps its default.
- **OD15 (2026-12-23, head start for the two business jets):** the largest and the light business jet of the first wave matter most and get real care. They go in the first round together with the Cessna 172
  and 182, so this round has **four types in work at once**. The jets may start while the page is being finished, as long as that holds up neither the page nor the memory of the machine; the first version
  of the page goes out as planned. After this round it is two types at a time again. Each finished aircraft is named in the result. The stop at 90 % and the rule on no extra features stay.
  *Limits for jets, set by the main session the same day (quality first, few jets are ever close at once):* L0 330,000 triangles (cabin 20,000), L1 110,000, shadow level 24,000, L2 14,000, file 3.5 MB; the
  ramp test counts 20 of a jet type instead of 60 (A-570).
- **OD16 (2026-12-23, all nine aircraft in parallel):** the work was too slow, so the limit of two aircraft types at a time is lifted; this replaces "two at a time" (OD11) and the round of four (OD15). Both jets go
  on as they are, the other seven started at 21:15 UTC. The page still comes first and is published once its independent check is clean. Reviews and repairs run in parallel; only the heavy steps
  (builds, packs, renders) queue, as far as memory and processors allow. The same quality bar and reviews as before, no new features, no extra repair rounds, new finds are written down for later. Finished
  pieces are committed and pushed often, because the stop at 90 % stands. Each aircraft is named in a result as soon as it is finished and in the app. The rest of the order stays: traffic round, airport
  details, picture round, one rebuild of the page, both films at 2560 x 1440.
- **OD17 (2026-12-23, one session for each aircraft):** measured on the one machine, the nine agents spent four fifths of their time in machine steps and in the queue for them. On the owner's proposal the seven smaller types
  have a session on a machine of their own since 22:05 UTC; both business jets and everything shared stay with the main session. How it works: `docs/plans/aircraft_session.md`; their results:
  `docs/plans/aircraft_results/`. The main session builds the finished types once more, puts them into the app and names them.

- **OD18 (2026-12-24, 03:06 UTC, makers' drawings; answers Q-051 and replaces the "own construction" part of (b) below):**
  1. The shape of every aircraft follows the makers' drawings as closely as possible. Being close to the drawing is the goal, not a fault.
  2. Nothing is redrawn, replaced or repaired any more because it is "too close to the drawing" or sits on a read point. That is no reason to fail a review or to wait for the app. This holds for both jets and the seven smaller types.
  3. Small parts may still be replaced for another reason: a visible fault, a wrong shape, a failed test.
  4. What is finished is not reworked. The seven smaller aircraft are finished and put into the app.
  5. The drawings themselves and the raw records of measuring them stay out of the public repository, as before.
  Everything else is unchanged: order, quality bar, no scope creep, stop when told at 90 % of the weekly limit.
- **OD19 (2026-12-25, 21:58 and 22:00 UTC, relayed with the owner's Allow; how much is still repaired):** "avoid scope creep: stick to what's already planned and don't add new features or extra work beyond it", and:
  "Look at SFO's flaws list as the example ... decide for yourself which of your flaws are critical and which are nits. Fix the critical ones. Nits don't need fixing, but log and document every one of them in a list like SFO's."
  Put better by the owner at 22:00:37 UTC: "decide what's worth fixing now and what to punt until later. Punted ones still get logged and documented."
  So every flaw is weighed: **now** when the gain for the viewer is worth the effort before the last page and the films; always now: what keeps the app or the page from working, breaks privacy or a licence, is a false statement to
  the viewer, or can lose work for good. Also always now
  (owner, 22:03:55 UTC): "things like the floating terminal hall or missing runway markers absolutely need to be fixed. Don't punt flaws of that kind": what stands plainly wrong or is plainly missing at the airport.
  **Later** is everything else, however real it is: it goes into `docs/KNOWN_FLAWS.md` with what is known and where to start, and is not repaired before the owner says so. This holds for
  every helper, for the findings of reviews too, and for the picture round: it takes the rows on light and details that are marked "now" only. The main session decides.
  **Same bar as SFO** (relayed with the owner's Allow, 2026-12-25 22:17 UTC): "the runway lights are perhaps worth fixing (your row F-016 ...). But keep the bar consistent across SFO and Hayward." F-016 had been built with the airport
  phase. Small paint and small structures that SFO's list leaves undrawn (its A13, B5, B8) are left for later here too: F-104 and F-105.
  **Both lists approved** (owner, relayed with the Allow, 2026-12-25): "Your fix-now and punt lists are good", with one change: R-092 (the ground under aircraft on grey days and at night) moves from later to now. Everything else stays as sorted.
  **One exception to "never modify sfo3d/"** (owner, relayed with the Allow, 2026-12-25 22:44 UTC): `sfo3d/data/snapshot.js` was replaced by SFO's clean version, that one file only. The rule stands for everything else.

- **OD20 (2026-12-25, relayed with the owner's Allow; the answer to Q-063):** "Add parked planes": where the aerial photograph shows them, clearly marked as inferred. Position, direction and
  size come from USDA NAIP 2024 (107 of the 286 places were taken); type and paint are inferred. Aircraft of the feed always go first; the parked planes carry no identity, send no signal, and stand in no list and no count.

- **OD21 (2026-12-26, relayed with the owner's Allow; the answer to Q-035):** "film it from a side where the jet is lit, so it doesn't show as a dark shape against the light. Do this when you make the new film, at no extra
  render. Everything else in the plan stays the same." So in the new take-off film every shot looks at the lit side of the jet, the lift-off (`e-liftoff-edge`) first of all; it is settled on stills before the one render.

**Orchestrator decisions under the owner's delegation (2026-11-13).** The owner delegated these judgements; they are
recorded here next to OD1–OD3 but did not come from the owner directly, and **the owner may overrule them**.

- **(a) FAA DRS.** The FAA DRS public web viewer (no login, no key, no bot check) is the FAA's intended public interface
  for type certificate data sheets. Values read there from TCDS A00018CH (SF50) and E3GL (FJ33-5A) are **obs** with the
  TCDS citation, not "inf (DRS)" (`tools/models/sf50/SF50_FACTS.md`, `docs/phase3_sf50.md` §9).
- **(c) Lookahead for recorded packs (2026-11-14).** Replay and snapshot packs are built with a **120-s lookahead**
  (display 120 s behind the recording), so take-offs that cross a recorder hole can be timed on the runway instead of
  hidden; there is no cost for recorded data. Live mode keeps 60 s and the M3 fallback (hidden until the first airborne
  fix, shown there at its reported height) for take-offs that still cannot be timed.
- **(d) D1 for dated windows (2026-11-14).** Committed text, captions and images never name a type together with a dated
  window (by name or date) when every aircraft of that type in that hour within 8 nm is LADD/PIA-flagged; such aircraft
  are named by class only ("a business jet", "a single-engine piston"), and type labels of such aircraft in committed
  screenshots are masked. `tools/check_airport.py` checks it.
- **(b) Digitised manufacturer-drawing measurements stay local** (narrowed by OD18: the raw records stay local; parameters of a model may lie on the drawing). Readings digitised from the Pilatus drawing
  190.10.40.432 / Model Building Plan sheets and from the Cirrus AFM figures (outline tables, per-butt-line water lines,
  window centres, raster registrations and scales) are never committed. They live in the gitignored
  `refs/cache/local/models/{pilatus_pc12_meas,afm_sf50_meas}.json` (each with a `src` note). Committed files keep only
  the fitted model parameters with a one-line basis, as `pc12/` does, and published dimensions (type certificates, FAA
  ACD, manufacturer spec pages). `tools/models/test_models.mjs` reports the checks that need the local files as SKIP in a
  clean clone (`docs/phase3_models.md` §12–14). **Scope in time:** (b) applies to the tree from Phase 3a fix round 3
  (commit b0d55c1) on. The earlier pushed checkpoint bd22c60 still holds a few such readings (raster scales and
  registration numbers, a handful of per-butt-line water lines) in its history; history is not rewritten without the
  owner's explicit permission (no force-push), so that is left to the owner.
- **(e) Forced take-off plans for aircraft not yet rolling, recorded packs only (2026-11-20).** In replay and snapshot
  mode (120-s lookahead, decision (c)), a take-off whose aircraft was **not yet rolling** when it fell silent (taxiing or
  holding) also gets a forced plan - taxi onto the runway, line up, roll, lift off and join the first airborne fix -
  whenever a plan within the physical limits exists; only when none exists is it hidden with the 1.5-s fade. Live mode
  keeps M3 (60-s lookahead, hidden until the first airborne fix and shown there at its reported height). Every inferred
  segment stays marked inferred (`inf`). This settles the question of `docs/phase2_run.md` 12.6 by delegation; the
  owner may overrule it. *The physical limits (round 5 iteration 2, `docs/phase2_run.md` 14): the roll acceleration is the
  TYPE's (`traffic.js rollLimOf`: the class limit capped by the FAA ACD MTOW - jets <= 10 t 2.5, <= 20 t 2.1, heavier 1.8 m/s²,
  never below the type's own table value), not the class's 4.5 m/s²; among plans within the limits the slowest roll is drawn.*
- **(f) The tool that finds the two video movements is committed (2026-12-21).** `tools/video/find_hero.py` picks the OD3
  movements by rule (type, event, runway, most ground reports) from the recordings; `tools/video/build_jobs.mjs` writes the
  resulting windows into `out/` only. No committed file states a date, time, window or identity of either movement (hard check
  `d1_video_jobs`). Anyone with a clone can run the rule, but the recordings and the rule itself (`docs/phase3_video.md`
  section 3, `js/video/director.js`) were public before; flagged (LADD / PIA) aircraft are excluded by it. Taken because the
  uncommitted jobs were lost with a container. The owner may overrule it.

## 7. Phases: what is done, what is left (2026-12-23)

Each phase ends with commits, a push, and renders shown to the owner. No scored QA loop starts without the owner's
approval. The lists below name the large pieces; the full lists are the sections of `docs/OPEN_ITEMS.md` named with them.

- **Phase 1 – data foundation. Done.**
  - The pinned OSM extract, the NAIP 2024 quads, the Chart Supplement page, `data/hwd_airport.*` (runways from NASR, taxiways and taxilanes from
    OSM snapped to NAIP paint, hangars, helipads, holds, 177 parking spots), the parked-stay analysis and the cross-check against AL-5015
    (`docs/phase1_data_report.md`, `docs/phase1_crosscheck.md`).
  - Not obtained: the FAA aircraft registry (Q-047). Due: a new FAA cycle (D-005).
- **Phase 2 – app, relay, traffic. Runs; never formally accepted (X-005).**
  - Done: the fork of renderer, frame, world and markings; `hwd_live_server.py`; replay and snapshot packs; phase classifier, taxi graph,
    parking model; overflights kept apart; eight rounds on the traffic engine (`docs/phase2_run.md`).
  - Left (section T): the independent recheck of round 8 (T-001); the strict harness, which still fails in every window (T-002); live mode watched with real
    daytime traffic (T-003); three hidden take-offs (T-004, Q-016); an hour of east flow (T-007).
- **Phase 3 – aircraft and films. Films done, library being built.**
  - Done: the detailed PC-12 and SF50; the two films; the library, its packer, its renderer with four levels of detail and the paint shader (tested by its maker only,
    R-002); lofted stand-ins for every type without a model.
  - Being built (section A): the nine types of the first wave, C172, C182, C152, SR22, PA-28, Phenom 300, G-IV, R44, Bell 206. Left: their independent reviews (A-010,
    A-017), putting all of them into the app and the page (A-018), the last look at the ramp in the running app (A-019), light levels and turning wheels for the PC-12 and
    SF50 (A-012, A-013). The types of a second wave are the owner's choice (Q-024).
    The written-out work plan of the first wave is `docs/plans/fleet_wave1.workflow.txt`.
  - Dropped: conversion of foreign models (OD4, OD5) and N-number decals (OD5; Q-018).
- **Phase 4 – airport fidelity. Not started as a phase (F-003).** The scene has runway and taxiway paint, hold bars, runway edge lights, VASI / PAPI, beacon, segmented circle,
  windsock, tie-down tees, and hangars, tower and other buildings as plain blocks. Left (section F):
  - Buildings: hangar doors and their sides (F-004, F-059), real heights and roofs (F-011, F-051), the tower (F-027), the FBO buildings (F-028), terminal and fire station
    (F-050, F-040), the fuel island, whose place no source read so far gives (F-010).
  - Signs and lights: taxiway signs (F-005), distance-remaining signs (F-013), REIL (F-014), taxiway edge lights (F-015), threshold and end lights (F-016).
  - Paint: painted hold signs (F-006), lead-on and lead-off lines (F-019), boundary lines at the aprons (F-044).
  - Ramp life: ropes, chains and rings at the tie-downs (F-020), fuel trucks (F-021), tugs and golf carts (F-022).
  - Surroundings: ground heights away from the runways (F-023), the hills in the east (F-001), the Bay as water (F-002).
  - The written-out work plan of this phase is `docs/plans/phase4_airport.workflow.txt`. The pause (OD10) came before it gave any result.
- **Phase 5 – physics and behaviour. Large parts are in the engine; not closed as a phase (T-008).**
  - Works: aircraft on the ground do not overlap (T-140); taxi routes follow the pavement, but for the faults named below; pattern work, run-ups and hover-taxi are recognised and labelled (T-067, being confirmed).
  - Left: wheels beside the pavement and taxi routes over grass (T-016, T-017), a wing over a hangar outline (T-019), touch-and-goes without contact (T-010), hangar entry and
    exit, which needs the doors of phase 4 (T-041).
- **Phase 6 – review and delivery. The page is built and in its check; the scored review has not begun.**
  - **The page** (`docs/phase6_page.md`): the same app and the same quality, made by `tools/page/build_page.mjs`. Results of the first build:
    - 86 files, 30.6 MB; 0.9 MB until the airport is drawn, 7 MB with the ground photograph, then the aircraft models. One publish is enough up to 60 MB.
    - It replays one recorded hour or shows one frozen instant of it. Every aircraft is shown by type only; no request leaves the page; there is no live mode and no sound, because the
      host allows no other server (Q-061).
    - Tested in Chromium with an iPhone's screen and touch: views, card, sheets, touch, first visit on a slow line, missing files, sandboxed frame, lost graphics context. The number of
      rendered pixels on a phone is limited by graphics memory (first version of the page: 546 MB of 640 MB used in the test; the limit is 935 MB since the new airport, U-009); shading, textures, models and shadow maps are the same everywhere.
    - With it came a change of the whole app: the exposure opens by up to 0.8 stops at a low sun (Q-028).
  - Left for the page (section W): the independent recheck, with a WebKit browser (W-001, W-002); a new build from the merged tree (W-003); the
    terms of the ground photographs, to be read again (D-001); the owner's answers on who may see it (Q-001, Q-004) and the main session's decision on the types of flagged aircraft
    (Q-003); a pass through the open items; publishing; a real iPhone (Q-011). It is published again when more types are ready (W-007).
  - Left for the phase: the scored visual review of the whole scene, only with the owner's word (X-003, Q-009); the sound of the tower, which waits for LiveATC's terms (U-001, Q-010); three
    wrong statements in the About sheet (U-003, U-007, U-008); the app started from a clean copy on another computer and seen on a real graphics card (U-011, Q-012); the last pass through
    the open items (X-008).
