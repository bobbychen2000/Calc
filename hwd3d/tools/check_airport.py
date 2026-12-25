"""Check data/hwd_airport.json (tools/build_airport.py) against its sources and against the FAA design clearances.

New for hwd3d (Phase 1, task G5). Prints a report; exit code 1 if a hard check fails. Writes nothing into the
repository (a copy of the report goes to out/phase1/g5/check_airport.txt, gitignored).

Checks
  1. Runway ends, displaced thresholds, lengths, widths, lighting and approach-aid fields against the FAA NASR rows,
     read again from refs/cache/faa/nasr_2026-10-29_HWD.json (not from hwd_frame's constants): world x / z recomputed
     with hwd_frame.ll_to_world (exact to the 0.01 m rounding), y = elevation ft x 0.3048; traffic side / TPA against
     the Chart Supplement transcription.
  2. Runway pavement against NAIP: the outline is the NASR rectangle (recomputed and compared), and the white runway
     edge stripes are measured again on NAIP 2024 and 2022 (tools/airport/rwy_edges.py; FAA AC 150/5340-1M para 2.8:
     outer stripe edge = edge of the usable runway). Residual = painted edge minus NASR edge per side; tolerance
     EDGE_TOL (one NAIP pixel is 0.6 m).
  3. Taxiway designations, read from the AL-5015 2611 PDF itself (text layer, pdftotext -bbox, mapped through the
     diagram affine): every taxiway label glyph (A, A1, B ... Z1) must lie within LABEL_TOL m of an OSM way with the same
     ref, and the set of label refs must equal the set of OSM refs - hard. Ways whose ref the diagram does not support
     (ref_src 'inf') are listed. Every way with ref A1 / Z1 carries the NASR wingspan limit (100 / 94 ft) - hard.
     NAIP paint per way (rewritten after the round-1 re-check, which found taxiway E zig-zagging between its paint and its
     old position while the earlier 50 m section test passed): the yellow ridges are measured again along every open way's
     final geometry (build_airport.ridge_scan, stations shifted by PAINT_PHASE from the build's). A 20 m window (step
     10 m) with >= 6 ridges, |median| > 1.0 m and IQR <= 0.8 m is off the paint. Hard: (a) no off-paint window anywhere on
     a moved way (round 2: junction tapers included); (a2) a way changed only by a junction attachment has no off-paint
     window that its OSM line lacks; (b1) no zig-zag on any changed way: its displacement from the OSM line is never a
     local extremum more than KINK_M deeper than both points KINK_H m away (no exemption); (b2) no lateral kink in a moved
     way: the second difference over +-10 m of its displacement from the OSM line (khwd_features.json) <= 0.5 m outside
     its recorded junction tapers; (c) every unchanged / attached way with an off-paint window carries
     paint_offset_unsnapped (its offsets recorded). The review build fails (a), (b1), (b2) and (c) (run with --data on it).
     Taxi network topology (round 2, topology_check): every OSM vertex shared by two or more taxiway / taxilane ways is one
     vertex in the data on every member way within TOPO_NODE_M of the node (or a shallow fork: the ending way's built end
     is a vertex of the other within FORK_M, OSM angle < FORK_DEG), and built ways touch or cross only at shared vertices
     (unless OSM already crosses without a node) - hard. The round-1 build fails.
  4. Every parking spot centre on pavement: inside an OSM apron polygon, or within PAVE_TWY m of an OSM taxiway / taxilane
     centreline, or NAIP 2024 grey (median saturation < SAT_MAX and excess green < EG_MAX in a 2 m disc - a
     calibration read on this mosaic: asphalt / concrete aprons 0.04-0.14, grass 0.19-0.36). A spot passing only the
     NAIP test is reported.
  5. No spot centre inside a building footprint (OSM hangars, buildings, tower; point in polygon) - hard.
  6. Spot spacing against the size class: FAA AC 150/5300-13B Chg 1 Table 5-1 recommends a 10 ft (3 m) clearance for
     ADG I and II parking positions and Figure E-2 sets tiedown spacing to "Wingspan plus 10 ft (3 m) for critical
     aircraft" (Figure E-3: "10 ft (3 m) Minimum wing tip separation"); the quotes are asserted against the text of the
     committed extract refs/cache/faa/ac150_5300_13b_chg1_p136_181_284-288.pdf. Since the round-1 re-check every spot is
     a wing + fuselage planform (length / span recounted here from the observed types, FAA ACD, else C172; a disc
     without a heading). For every pair of spots closer than 45 m the planforms at max_span_m keep 10 ft and at
     capacity_span_m CAP_GAP - hard (consistency checks: the build sizes with the same rule); helipad spots take part as
     discs; spots flagged no_design_size are listed and left out of the design-size pair test. Planform vs every
     building / hangar, the spot's own hangar included; only a door spot (verified: <= HGR_DOOR_M from its hangar wall,
     heading to the nearest wall point) may enter its own hangar with its nose, its wing keeping CAP_GAP - hard.
     Independent of the sizing: no two ramp / hangar-apron spots closer than DUP_M - hard; observed types recounted and
     compared with the spots' flags - hard if they disagree; n_observations = NAIP years + adsb.lol sessions and src
     by the >= 2 rule - hard; an independent recount of sessions near every obs spot finds >= 2 - hard. Spot vs
     taxiways: planform (capacity size) vs AC Table 4-1 ADG I object distances (13.6 / 12.0 m), reported per src; hard
     for rule-made spots, which must also be reachable over OSM pavement within CONNECT_M (own Dijkstra, pave_path) and
     carry an 'ok' by-eye review (build_airport.HGR_REVIEW) - hard. The unspotted_aircraft list must not hold an
     aircraft that now has a spot within 5 m - hard. Round 2: every heading-less disc holds the wing + fuselage planform
     at every heading - hard; a presence recount from the gitignored per-aircraft files, without the session numbers
     (presence_recount; SKIPPED without them) finds >= 2 for every obs spot - hard; the omission sweep (omission_sweep)
     finds no NAIP 2024 aircraft-mask part on an OSM apron farther than build_airport.SWEEP_R from every spot and listed
     aircraft without a by-eye verdict (build_airport.SWEEP_REVIEW) - hard. Round 3: NAIP aircraft accounting
     (naip_accounting): every NAIP 2024 aircraft blob of the build's grouping is a spot, a listed aircraft or a by-eye
     verdict, both by-eye centres of a two-aircraft blob (build_airport.TWO_AIRCRAFT_CENTRES) have a spot or a listed
     aircraft within TWO_MATCH_M, and every split-blob spot lies on a by-eye centre - hard; the build's record of the NAIP
     aircraft dropped by the LANE_M rule has none 'NOT ACCOUNTED' - hard; the omission sweep no longer treats a
     two-aircraft review blob as an exclusion point.
  7. Hot spots: the OSM taxiways inside each AL-5015 ellipse against the taxiways the CS hot-spot text names. A
     consistency check of the diagram registration and the OSM refs; HS whose CS text names no taxiway (HS 2, 3, 4) are
     reported as 'not checkable against the CS'.
  8. Holds: NAIP bar vs OSM node offset; distance from the runway centreline per runway; (Phase 2 review fix round 1) the
     NAIP-only holds (naip:hold/*) each with a measured bar (contrast >= 15), an OSM taxiway and 110-270 ft from the
     centreline - hard.
  9. Data hygiene: every element has src 'obs' / 'inf' and refs that exist in 'sources'; the .js twin carries the same
     object as the .json. D1 (no ADS-B identity in any committed file; since the Phase 1 review): every committed
     ADS-B-derived file (D1_FILES: refs/cache/registry/*.json, data/hwd_airport.*, data/ga_types.json, refs/cache/adsb/*, docs/phase1/*.json,
     docs/*.md) is scanned for identity keys (hex, icao24, callsign, flight, registration, r ...), per-row time keys
     (t, t0, time, seen ...) and epoch-second numbers, N-number-like tokens, and any token equal to a hex address,
     registration or callsign of an aircraft that the pinned adsb.lol recording saw within 5 km of the ARP
     (identity_set, read from sfo3d/refs/cache/rec_pack) - hard; since fix round 1 also every other committed text file
     under hwd3d (exact identity tokens; N-number-like tokens in .md / .json / .txt / .csv, taxigraph node ids, synthetic
     test registrations, all-digit tokens and FAA coordinates whitelisted) - hard; in each session of hwd_parked_stays.json the signal
     starts and ends differ by at most 1 (round 2: power cycles in place) and it spans at most 2 x SESSION_R_M - hard (a
     necessary condition only: the committed file has no time order). Round 3, with the gitignored per-aircraft files
     (session_check_local; SKIPPED without them): committed = local session numbers, one aircraft per session, its
     consecutive events linked by the parked_stays rule (no departure that the recording shows), starts / ends alternating
     in time, no split of a linked pair, and summary.session_joins recounted - hard; the joins that bridge recorder
     outages are reported, not excluded. Spot-id tokens in the data text and in build_airport's by-eye records must name
     spots of the data (spot_id_refs) - hard. SOURCES coverage: every committed data file under
     data/, refs/cache/ (not local/, not .parts/), docs/phase1/ and (fix round 1) docs/phase2/ and js/ (json / images /
     binary models and generated js data modules; Phase 3a fix round 3: docs/phase3/ and js/aircraft/models) matches a key (or glob key) of a SOURCES.json in its
     folder or a parent folder - hard; every SOURCES entry has made_by or note - hard; every text / JSON file whose
     SOURCES licence names the ODbL carries the ODbL URI itself - hard; src / *_src values in every committed JSON are
     obs / inf / null (field-documentation maps skipped) - hard; no exception since Phase 2 fix round 3 (data/ga_types.json
     wrote 'none' for its 23 types without an FAA ACD row and was listed, not failed; its builder now writes null).
     D1 decision (d) (docs/PLAN.md 6b, 2026-11-14; d1_dated_windows): committed text never names a type together with a
     dated window when every aircraft of that type in that hour within 8 nm of the ARP is LADD / PIA-flagged (dbFlags & 12).
     Window registry: the window names the docs use -> recording hours (D1W_WINDOWS; the two local OD3 windows from the
     gitignored pack metadata only, D1W_LOCAL, SKIPPED in a clean clone) plus every explicit recording hour written
     in committed text ('<day> Nov <HH>Z', ISO, rec_pack stem, '<day> Nov <h:mm> PST'). Per hour and type the flagged / total
     count of distinct aircraft within 8 nm is read from sfo3d/refs/cache/rec_pack (adsb.lol `t`; with the local Mictronics
     lookup also with untyped aircraft filled; '?' is never nameable), cached in out/d1_windows/hour_types.json keyed by each
     hour file's sha256. A (window, type) pair is identifying when flagged == total > 0. Every committed text file under
     hwd3d is cut into units (markdown paragraph / list item with its parent items / table cell with its column header, row
     and row group, or the whole table when neither header nor first column names a window; one JSON top-level entry's
     strings, e.g. a SOURCES caption; code comments and Python docstrings; other text by blank lines) and an identifying type
     (designator, 'XX-00' spelling, plural, model or family name, D1W_ALIASES / D1W_FAMILIES) in a unit that names the
     window is a hit - hard; hits print file:line, the window and the class only. Planted cases built at run time from the
     counts must classify correctly - hard. A class phrase ('a twin turboprop') counts like a type when every aircraft of that
     class in the hour is flagged. Images are not read: every app screenshot (docs/phase2/, or a SOURCES entry naming
     livetest or a replay / snapshot pack) carries a by-eye review note d1_labels ('checked ...' / 'masked ...') and a by-eye
     clock review d1_clock (the HUD clock and every elapsed-time HUD element - the runway line's '(last N min)', 'watching
     since', 'last signal N min ago' - masked where an aircraft is in view) - hard; the masked ones say so in their caption ('MASKED').
     A screenshot whose committed job fixes its offset into a dated window (a livetest job that loads a recorded pack and waits a
     committed default before its shots) is clocked as a whole: its d1_clock says 'job-clocked' and every aircraft state is masked
     or none is shown - hard (planted entries too). The check alone: --d1-windows (seconds once the counts are cached).
     D1 event clock times (round 4 iteration 3, round 5; d1_event_times): no committed text gives the clock time (hh:mm[:ss]Z /
     UTC / PST / PDT; a bare hh:mm:ss in a table under a clock header) of an individual aircraft's event - a time in the same
     sentence or table row as an event word (taxied, took off, landing roll, touchdown, lift-off, touch-and-go, departed, parked,
     crossed, first seen, signal ended, ...) - hard; a screenshot's 'scene hh:mm' in a caption / paragraph that names an event or
     an aircraft's state, and an offset that pins an instant in a window or run ('the window's first <few> seconds', 'N min into the
     window', '?at=<min>', a render's '_m<n>_' minute index) next to an event or state, are hits too; window labels on the hour and
     either end of a span of >= 5 min are not events. Scanned: markdown / JSON / text units, code comments and docstrings, and
     every string literal of .py / .js / .mjs files. Planted cases with times built at run time from an instant outside every
     recorded hour - hard. Also run by --d1-windows. (Round 7: and a bare number of seconds or minutes after 'at' in a unit that names a
     recorded window and an aircraft's event or state, D1T_AT; 60 / 120 s and whole seconds below 10 are read as lookaheads and time steps.
     Iteration 2: and any other wording of >= 100 s or >= 3 min in such a unit, D1T_NUM / D1T_BARE, but for the listed durations, limits, hole lengths and times counted from
     an event, D1T_NUM_PRE / _POST; and a render's scene minute as an option, D1T_MIN, anywhere.)
     D1 pointers (round 7 iteration 2; d1_history_pointers): no commit id, and no words about the repository's past with a file name, in the same paragraph,
     table row, JSON entry or comment block as D1 / privacy wording - hard, with planted cases. Also run by --d1-windows.
     Every D1 scan reads the files git lists (_git_files): when git lists no tracked file - a copy without its repository - the
     D1 part FAILS instead of passing on nothing (round 7; planted case).
     D1 video jobs (d1_video_jobs, docs/phase3_video.md section 19): the job templates tools/video/jobs/*.json, any other committed
     JSON with a video job's shot list, and the code of tools/video/ hold no date, clock time, epoch, job window, pack build window
     or fix count of the two OD3 movements (times are relative to the event) - hard, with planted cases. Also run by --d1-windows.
  10. The merged file (tools/airport/merge_phase4.py; docs/phase4_design.md section 7). Sections 1 to 8 check the data of phase 1, which stay as they are in
     refs/cache/airport/hwd_airport_base.json; section 10 checks data/hwd_airport.json (or --merged FILE) that is made from them: the file is what the script makes now;
     every old way, hold, helipad, hangar, building and place is kept, replaced or listed in `gone` with a reason; ends of touching taxi lines still meet; no two bodies at
     capacity touch, none stands in a building or off the pavement; aprons hold no yard behind the fence; every hangar door lies on a wall of its hangar; the bar on taxiway F
     protects 10L/28R; the counts; no aircraft type, no date of an aircraft and no identity in the file - all hard.
usage: python3 hwd3d/tools/check_airport.py [--data FILE] [--merged FILE] [--paint-only] [--d1-windows]
"""
import json, math, os, re, subprocess, sys
from collections import Counter

import numpy as np
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union
from shapely.prepared import prep

HERE = os.path.dirname(os.path.abspath(__file__))
HWD = os.path.abspath(os.path.join(HERE, '..'))
for p in ('common', 'imagery', 'airport'):
    sys.path.insert(0, os.path.join(HERE, p))
import hwd_frame as F                                                     # noqa: E402
from paintline import Naip                                                # noqa: E402
import rwy_edges                                                          # noqa: E402
import al5015                                                             # noqa: E402
sys.path.insert(0, HERE)
import build_airport as B                                                 # noqa: E402  (constants and the faint-section rule)

FT = 0.3048
EDGE_TOL = 0.6      # m, |median painted edge - NASR edge| per side (one NAIP pixel)
PAVE_TWY = 7.5      # m, half of a 50 ft (TDG 3) taxiway (AC 150/5300-13B Table 4-2) - generous for HWD's taxiways
SAT_MAX, EG_MAX = 0.16, 8.0
WINGTIP = 10 * FT
LABEL_TOL = 15.0    # m: an AL-5015 taxiway label glyph lies beside its taxiway (measured 0.1-11.6 m in the Phase 1 review)
LABEL_FAR = 100.0   # m: label glyphs farther than this from every OSM way are not taxiway labels (legend / notes)
LABEL_ON_M = 8.0    # m: a glyph that is not an OSM ref counts as a diagram taxiway label missing in OSM only this close to an
                    # OSM taxiway centreline (the other single letters of AL-5015 - X closed-surface marks, runway-side
                    # letters, symbol letters, the WEST HANGARS glyphs - lie 14 m or more from every centreline)
PAINT_PHASE = 1.0   # m: the check's ridge stations sit half-way between the build's (FAINT_STEP 2 m from s = 0)
PAINT_WIN_M, PAINT_WIN_N = 20.0, 6   # m, ridges: off-paint windows (round-1 re-check: E was off by 3.3 m over 14-22 m stretches)
PAINT_OFF_M, PAINT_IQR_M = 1.0, 0.8  # m: |median| above this with an IQR at most this = off the paint
KINK_H, KINK_M = 10.0, 0.5           # m: lateral second difference of a move over +-KINK_H m above KINK_M = a kink (the review
                                     # build's E zig-zag: 3.3 m ramps over ~20 m give about 1.6 m; a smooth fit gives < 0.1 m)
TOPO_NODE_M = 8.0   # m: a junction's shared vertex may lie this far from its OSM node (the largest move is 3.5 m) [chosen]
FORK_DEG, FORK_M = 30.0, 20.0   # a shallow fork may meet up to FORK_M m from the OSM node (build_airport J_FORK_DEG / J_FORK_M)
AC_QUOTES = [  # (where, text) - asserted against pdftotext -layout of the committed extract (whitespace-normalised)
    ('Table 5-1. Parking Position Clearance (PDF p. 181, printed 5-7)', 'Table 5-1. Parking Position Clearance.'),
    ('Table 5-1 row', 'I and II 10 ft (3 m)'),
    ('Table 5-1 row', 'III, IV, V, and VI 25 ft (7.6 m)'),
    ('Figure E-2. Tiedown Spacing (PDF p. 287, printed E-5)', 'Wingspan plus 10 ft (3 m) for critical aircraft'),
    ('Figure E-3. Nested Tiedowns (PDF p. 288, printed E-6)', '10 ft (3 m) Minimum wing tip separation'),
    ('E.2.3.4 Tiedown Anchor Layout (PDF p. 286, printed E-4)', 'Provide two wing tiedown anchors at the end of the marked stripe spaced at least half the wingspan of the critical aircraft.'),
    ('E.2.3.2 Tiedown Characteristics (PDF p. 285, printed E-3)', 'Commonly includes a 6-inch (152 mm) yellow striped marking in the shape of a tee to demonstrate the location for wing axis and tail location.'),
    ('Table 4-1 (PDF p. 136, printed 4-10)', 'TSA (maximum ADG wingspan)'),
]
OUT = []


def r1(v): return None if v is None else round(float(v), 1)


def say(s=''):
    print(s); OUT.append(s)


D1_FILES = ['refs/cache/registry/*.json', 'data/hwd_airport.json', 'data/hwd_airport.js', 'data/ga_types.json', 'refs/cache/adsb/*.json', 'refs/cache/adsb/*.txt', 'refs/cache/airport/*.json',
            'docs/phase1/*.json', 'docs/*.md']
ID_KEYS = {'hex', 'icao', 'icao24', 'icao_hex', 'callsign', 'flight', 'registration', 'reg', 'r', 'owner', 'squawk'}
TIME_KEYS = {'t', 't0', 't1', 'time', 'ts', 'utc', 'seen', 'seen_pos', 'now', 'timestamp', 'local_h'}
ADSB_RE = re.compile(r'(adsb|ga_types|hwd_airport|phase1/)')
EPOCH_OK = {'.sampling.span_s[]'}   # hwd_events.json: first / last poll of the whole recording (not per aircraft)


def identity_set(box_m=5000.0):
    """hex, registration (r) and callsign (flight) of every aircraft that reported a position within box_m of the ARP
    in the pinned adsb.lol recording (sfo3d/refs/cache/rec_pack, the input of tools/adsb/): the identities a committed
    file must not contain (D1). Read with lzma/json only; nothing is written."""
    import glob, lzma
    sys.path.insert(0, os.path.join(HERE, 'adsb'))
    pack = os.path.join(os.path.dirname(HWD), 'sfo3d', 'refs', 'cache', 'rec_pack')
    files = sorted(glob.glob(os.path.join(pack, 'adsblol_*.jsonl.xz')))
    hx, rr, fl = set(), set(), set()
    for f in files:
        for line in lzma.open(f, 'rt'):
            r = json.loads(line)
            if r.get('code') != 200: continue
            for a in r['d'].get('ac', []):
                if 'lat' not in a: continue
                x, z = F.wgs84_to_world(a['lat'], a['lon'])
                if math.hypot(x, z) > box_m: continue
                hx.add(a['hex'].lower().lstrip('~'))
                if a.get('r'): rr.add(a['r'].strip().upper())
                if a.get('flight') and a['flight'].strip(): fl.add(a['flight'].strip().upper())
    return hx, rr, fl, len(files)


# (round 7, N5) the files a scan reads: committed (tracked) and untracked-not-ignored ones. A scan that is given nothing passes on nothing, so a call for
# which git finds no TRACKED file - a copy without its .git, a wrong directory, git missing - is recorded here, and the D1 parts then FAIL
GIT_NONE = []
def _git_files(*paths, root=None):
    root = root or os.path.dirname(HWD)
    def ls(*opt):
        try: r = subprocess.run(['git', '-C', root, 'ls-files', *opt, '--', *paths], capture_output=True, text=True)
        except OSError: return []
        return r.stdout.split('\n')[:-1] if r.returncode == 0 else []
    tracked = ls('--cached')
    if not tracked:
        GIT_NONE.append('git lists no tracked file under %s: nothing to scan' % ', '.join(paths)); say('   D1: %s - hard' % GIT_NONE[-1])
    return sorted(set(tracked) | set(ls('--others', '--exclude-standard')))


def _git_none_probs():
    """the hard failures for scans that had no tracked file to read, and a planted case: a directory that is no repository"""
    import tempfile
    real = list(GIT_NONE); keep = list(OUT)
    with tempfile.TemporaryDirectory() as d:
        os.makedirs(os.path.join(d, 'hwd3d')); open(os.path.join(d, 'hwd3d', 'a.md'), 'w').write('x\n')
        import builtins; pr = builtins.print; builtins.print = lambda *a, **k: None
        try: _git_files('hwd3d', root=d)
        finally: builtins.print = pr
    found = len(GIT_NONE) == len(real) + 1; GIT_NONE[:] = real; OUT[:] = keep
    say('   D1: scans without a tracked file to read: %d; planted case (a copy that is no git repository) %s - hard' % (len(real), 'found' if found else 'MISSED'))
    return sorted(set(real)) + ([] if found else ['planted case of the empty scan missed'])


def d1_scan():
    """D1 (docs/PLAN.md 6a): no committed file holds a per-aircraft identity derived from ADS-B. Scans every committed
    ADS-B-derived file (D1_FILES) for (a) identity keys and per-row time keys in JSON objects, (b) N-number-like
    tokens, (c) any token equal to a hex address, registration or callsign of an aircraft seen within 5 km of the ARP
    in the recording (identity_set), (d) epoch-second numbers (1.6e9-2.1e9) in JSON. Returns the list of problems."""
    import glob
    hx, rr, fl, nf = identity_set()
    say('   D1 identity set from the recording (%d files, aircraft within 5 km of the ARP): %d hex, %d registrations, %d callsigns' % (nf, len(hx), len(rr), len(fl)))
    files = sorted({f for pat in D1_FILES for f in glob.glob(os.path.join(HWD, pat))})
    probs = []

    def walk(o, path, keys, nums, strs):
        if isinstance(o, dict):
            for k, v in o.items():
                keys.add((path, k)); walk(v, path + '.' + k, keys, nums, strs)
        elif isinstance(o, list):
            for v in o: walk(v, path + '[]', keys, nums, strs)
        elif isinstance(o, bool): pass
        elif isinstance(o, (int, float)): nums.append((path, o))
        elif isinstance(o, str): strs.append(o)
    for f in files:
        rel_ = os.path.relpath(f, HWD); txt = open(f, encoding='utf-8').read()
        keys, nums, strs = set(), [], []
        if f.endswith('.json') or f.endswith('.js'):
            body = txt[txt.index('export const HWD_AIRPORT = ') + 27:].rstrip().rstrip(';') if f.endswith('.js') else txt
            walk(json.loads(body), '', keys, nums, strs)
        else:
            strs = [txt]
        tokens = set()
        for st in strs: tokens |= set(re.findall(r'[~A-Za-z0-9-]+', st))
        bad_k = sorted({k for _, k in keys if k in ID_KEYS})
        bad_t = sorted({'%s.%s' % (p_, k) for p_, k in keys if k in TIME_KEYS and '[]' in p_}) if ADSB_RE.search(rel_) else []
        bad_e = sorted({p_ for p_, v in nums if 1.6e9 <= v <= 2.1e9 and p_ not in EPOCH_OK})
        up = {t.upper() for t in tokens}
        bad_n = sorted({t for t in up if re.fullmatch(r'N[1-9][0-9]{0,4}[A-HJ-NP-Z]{0,2}', t) and len(t) >= 3})
        bad_h = sorted({t for t in tokens if len(t.lstrip('~')) == 6 and t.lower().lstrip('~') in hx})
        bad_r = sorted({t for t in up if len(t) >= 4 and t in rr})
        bad_f = sorted({t for t in up if len(t) >= 4 and t in fl})
        hit = {k: v for k, v in (('identity keys', bad_k), ('per-row time keys', bad_t), ('epoch numbers at', bad_e), ('N-number-like', bad_n),
                                 ('hex of a recorded aircraft', bad_h), ('registration of a recorded aircraft', bad_r),
                                 ('callsign of a recorded aircraft', bad_f)) if v}
        say('   D1 %-46s %s' % (rel_, 'clean' if not hit else 'FOUND %s' % {k: v[:6] for k, v in hit.items()}))
        if hit: probs.append((rel_, hit))
    say('   D1: %d committed ADS-B-derived files scanned, %d with a finding' % (len(files), len(probs)))
    # Phase 2 review fix round 1: the scan above read only the Phase 1 files and docs/*.md. Now also every other committed
    # (tracked or untracked-not-ignored) text file under hwd3d - data/hwd_taxigraph.*, docs/phase2/*, CLAUDE.md, the code,
    # the generated js data modules, jobs, tools - for tokens equal to a hex address / registration / callsign of the
    # recording's aircraft (exact match), and, in prose / data files (.md .json .txt .csv), N-number-like tokens.
    # Whitelist: taxigraph node ids (N + digits, in data/hwd_taxigraph.*), the synthetic test registrations below, all-digit
    # tokens (numbers, not callsigns) and the FAA documents' coordinates (N37...) for the N-number pattern.
    SYNTH = {'N100AA', 'N12345'}
    root = os.path.dirname(HWD)
    allf = _git_files('hwd3d')
    done = {os.path.relpath(f, HWD) for f in files}; nb = 0; probs2 = []
    for f in sorted(allf):
        rel_ = os.path.relpath(os.path.join(root, f), HWD); ext = rel_.rsplit('.', 1)[-1].lower()
        if rel_ in done or ext not in ('md', 'json', 'js', 'mjs', 'py', 'txt', 'csv', 'html', 'css', 'sh', 'yml', 'yaml', 'toml'): continue
        try: txt = open(os.path.join(HWD, rel_), encoding='utf-8').read()
        except (OSError, UnicodeDecodeError): continue
        nb += 1; tokens = set(re.findall(r'[~A-Za-z0-9-]+', txt)); up = {t.upper() for t in tokens}
        hit = {}
        h = sorted({t for t in tokens if len(t.lstrip('~')) == 6 and t.lower().lstrip('~') in hx})
        r_ = sorted({t for t in up if len(t) >= 4 and t in rr and t not in SYNTH and re.search('[A-Z]', t)})
        c_ = sorted({t for t in up if len(t) >= 4 and t in fl and t not in SYNTH and re.search('[A-Z]', t)})   # all-digit callsigns match numbers
        if ext in ('md', 'json', 'txt', 'csv') and not rel_.startswith('refs/cache/faa/'):   # FAA documents: N37 = latitude
            nn = {t for t in up if re.fullmatch(r'N[1-9][0-9]{0,4}[A-HJ-NP-Z]{0,2}', t) and len(t) >= 3} - SYNTH
            if 'hwd_taxigraph' in rel_: nn = {t for t in nn if not re.fullmatch(r'N[0-9]+', t)}
            if nn: hit['N-number-like'] = sorted(nn)
        if h: hit['hex of a recorded aircraft'] = h
        if r_: hit['registration of a recorded aircraft'] = r_
        if c_: hit['callsign of a recorded aircraft'] = c_
        if hit: probs2.append((rel_, hit)); say('   D1 (all files) %-40s FOUND %s' % (rel_, {k: v[:6] for k, v in hit.items()}))
    say('   D1 (all committed text files, round fix-1): %d more files scanned, %d with a finding' % (nb, len(probs2)))
    return probs + probs2


def sources_coverage():
    """every committed data file (git ls-files + untracked, not ignored) under data/, refs/cache/ and docs/phase1/ has a
    key (exact, glob, or one of several comma-separated names) in a SOURCES.json of its folder or a parent folder"""
    import fnmatch
    root = os.path.dirname(HWD)
    ls = _git_files('hwd3d/data', 'hwd3d/refs/cache', 'hwd3d/docs/phase1', 'hwd3d/docs/phase2', 'hwd3d/docs/phase3', 'hwd3d/js')
    # Phase 2 review fix round 1: also every data file under js/ (json / images / binary models) and every generated js data
    # module (a header line saying "generated by"), and the docs/phase2 images
    def is_data(f):
        # Phase 3a review fix round 3: docs/phase3 (model renders) like docs/phase2; js/ includes js/aircraft/models
        if not f.startswith('hwd3d/js/') and not f.startswith('hwd3d/docs/phase2/') and not f.startswith('hwd3d/docs/phase3/'): return True
        ext = f.rsplit('.', 1)[-1].lower()
        if ext in ('json', 'jpg', 'jpeg', 'png', 'glb', 'bin', 'webp'): return True
        if ext == 'js' and f.startswith('hwd3d/js/'):
            try: head = open(os.path.join(root, f), encoding='utf-8', errors='replace').read(600).lower()
            except OSError: return False
            return 'generated by' in head
        return False
    files = sorted(os.path.relpath(os.path.join(root, f), HWD) for f in ls if os.path.basename(f) != 'SOURCES.json' and is_data(f))
    miss = []; entry = {}
    for f in files:
        d = os.path.dirname(f); ok = False
        while True:
            sj = os.path.join(HWD, d, 'SOURCES.json')
            if os.path.exists(sj):
                rel_ = os.path.relpath(f, d) if d else f
                for k, v in json.load(open(sj)).items():
                    if any(fnmatch.fnmatch(rel_, kk.strip()) for kk in k.split(',')): ok = True; entry[f] = (os.path.relpath(sj, HWD), k, v); break
            if ok or not d: break
            d = os.path.dirname(d)
        if not ok: miss.append(f)
    say('   SOURCES coverage: %d committed data files under data/, refs/cache/, docs/phase1/, docs/phase2/, docs/phase3/ and js/ (incl. js/aircraft/models; data files and generated modules); without a SOURCES.json entry: %d %s' % (len(files), len(miss), miss))
    # provenance residuals (round-1 re-check): every SOURCES entry names its maker or carries a note; every committed text /
    # JSON file whose SOURCES licence names the ODbL carries the licence URI in the file itself
    sjs = sorted(os.path.relpath(os.path.join(root, f), HWD) for f in _git_files('hwd3d') if os.path.basename(f) == 'SOURCES.json')
    nomaker = [(sj, k) for sj in sjs for k, v in json.load(open(os.path.join(HWD, sj))).items() if not k.startswith('_') and not (isinstance(v, dict) and (v.get('made_by') or v.get('note')))]
    say('   SOURCES entries (%d files) without made_by or note: %d %s' % (len(sjs), len(nomaker), nomaker))
    odbl = [f for f in files if f in entry and 'odbl' in json.dumps(entry[f][2]).lower() and f.rsplit('.', 1)[-1] in ('json', 'js', 'txt', 'csv', 'md')]
    nouri = [f for f in odbl if 'opendatacommons.org/licenses/odbl' not in open(os.path.join(HWD, f), encoding='utf-8', errors='replace').read()]
    say('   text / JSON files whose SOURCES licence names the ODbL: %d; without the ODbL URI in the file itself: %d %s' % (len(odbl), len(nouri), nouri))
    return miss + ['SOURCES entry without made_by / note: %s' % (x,) for x in nomaker] + ['no ODbL URI: %s' % f for f in nouri]


# ------------------------------------------------------------------------------------------------ D1 decision (d)
# docs/PLAN.md 6b (d): committed text, captions and images never name a type together with a dated window (by name or by
# date) when every aircraft of that type in that hour within 8 nm of the ARP is LADD / PIA-flagged (dbFlags & 12).
# The windows the committed docs use, by name -> recording hours (rec_pack file stems, UTC). Their dates are already in the
# committed docs (docs/phase2_run.md sections 1 and 7, tools/live/build_replay.py). The local OD3 windows od3s / od3p are
# named in committed docs WITHOUT their times (D1: the hour of an individual aircraft's event); their hours are read from
# the gitignored pack metadata (D1W_LOCAL) and never written into a committed file; SKIPPED in a clean clone.
D1W_WINDOWS = {'A': ['20261107_20'], 'B': ['20261104_23'], 'heli': ['20261105_19'], 'pat': ['20261108_22'],
               'night': ['20261105_05'], 'weekday': ['20261109_21'], 'weekend': ['20261108_20']}
D1W_LOCAL = {'od3s': 'out/od3/packs/pack_od3s_meta.json', 'od3p': 'out/od3/packs/pack_od3p_meta.json'}
D1W_PACKS = {'weekday': 'out/replay/pack_weekday_meta.json', 'weekend': 'out/replay/pack_weekend_meta.json',      # cross-check of
             'heli': 'out/review_traffic/pack_heli_meta.json', 'pat': 'out/review_traffic/pack_pat_meta.json',     # the registry
             'night': 'out/review_traffic/pack_night_meta.json'}                                                  # (when present)
D1W_RADIUS_M = 8 * 1852.0
D1W_CACHE = os.path.join(HWD, 'out', 'd1_windows', 'hour_types.json')   # gitignored; per hour, keyed by the file's sha256
D1W_MX = os.path.join(HWD, 'refs', 'cache', 'local', 'registry', 'mictronics_lookup.json')   # local only (gitignored)
D1W_TEXT_EXT = ('md', 'json', 'txt', 'csv', 'js', 'mjs', 'py', 'html', 'css', 'sh', 'yml', 'yaml', 'toml')
# Window references by name. A / B are window names only in these constructs (a bare capital A / B is an article, a hangar
# row, a taxiway or an anonymous case label); the common words are references wherever they stand as a word (conservative:
# a hit needs an identifying type in the same unit as well). od3s / od3p in any case.
_AB = (r'\b[Ww]indows?\s+(?:[AB]\s*(?:,|and|/|&)\s*)?{X}\b', r'\b[Ww]indows?\s+{X}\s*(?:,|and|/|&)\s*[AB]\b',
       r'\(\s*{X}\s*/\s*[AB]\s*\)', r'\(\s*[AB]\s*/\s*{X}\s*\)', r'(?<![A-Za-z0-9]){run}{X}(?![A-Za-z0-9])',
       r'\({X}[,;)]', r'\b[Ii]n {X}(?=[,:;)]|\s+(?:and|the|desktop|phone|runs?)\b)', r'\bboth {X} runs\b', r"\b{X}'s\b",
       r'(?<![A-Za-z0-9-]){X}\s+(?:desktop|phone|runs?|live|window|from)\b', r'\*\*{X}\*\*', r'(?<![A-Za-z0-9-]){X}:\s', r'(?:^|\|)\s*{X},\s')
_AB_NOT = re.compile(r'\b(?:hangar|taxiway|twy|row|case|type|gate|part|table|figure|image|category|class|spot|phase|option|'
                     r'step|item|annex|appendix|section|zone|adg|group|level|apron|pad|ramp|lane|plan|model|variant|f\d+)\s*$', re.I)
D1W_NAME_RE = {X: [re.compile(p.format(X=X, run={'A': 'sat', 'B': 'wed'}[X])) for p in _AB] for X in ('A', 'B')}
for _n in ('heli', 'pat', 'night', 'weekday', 'weekend'):
    D1W_NAME_RE[_n] = [re.compile(r'(?<![A-Za-z0-9])[%s%s]%s(?![A-Za-z0-9_])' % (_n[0], _n[0].upper(), _n[1:]))]
for _n in D1W_LOCAL:   # also by their anonymous case labels: the docs define od3s / od3p as the windows around OD3 case S / P
    D1W_NAME_RE[_n] = [re.compile(r'(?<![A-Za-z0-9])%s(?![A-Za-z0-9])' % _n, re.I), re.compile(r"\b[Cc]ase %s\b" % _n[-1].upper())]
# Window references by date: an explicit recording hour or hour range ("Sat 7 Nov 20Z", "7 Nov 2026 20:00Z", "Sun 8 Nov
# 20:00-21:00Z", "Nov 8 12:00 PST", "2026-11-07T20Z", "20261107_20", "Sunday 8 Nov 2026, 12:00-13:00 PST"); a date outside
# the recording (4-11 Nov 2026) is no window.
_MON = r'Nov(?:ember|\.)?'
_HM = (r'(?P<h>[0-2]?\d)(?::(?P<m>[0-5]\d))?(?::[0-5]\d)?(?:\.\d+)?'
       r'(?:\s*[-–]\s*(?P<h2>[0-2]?\d)(?::(?P<m2>[0-5]\d))?(?::[0-5]\d)?)?')
D1W_DATE_RE = [
    re.compile(r'\b(?P<d>[0-3]?\d)\s+' + _MON + r',?\s+(?:2026,?\s+)?' + _HM + r'\s?(?P<tz>Z|UTC|PST)\b'),
    re.compile(r'\b' + _MON + r'\s+(?P<d>[0-3]?\d),?\s+(?:2026,?\s+)?' + _HM + r'\s?(?P<tz>Z|UTC|PST)\b'),
    re.compile(r'\b2026-11-(?P<d>[0-3]\d)[T ]' + _HM.replace('[0-2]?', '[0-2]') + r'(?P<tz>Z)?'),
    re.compile(r'(?<![0-9])202611(?P<d>[0-3]\d)_(?P<h>[0-2]\d)(?![0-9])'),
]
# Type names besides the ICAO designator itself (also matched with a hyphen after the letters, 'PA-28', and with a plural s).
# Model names -> one designator; family names -> every designator of the family present in the hour (a family is
# identifying only when all of its aircraft in the hour are flagged).
D1W_ALIASES = {
    'GLF4': [r'Gulfstream IV(?:SP)?', r'G-?IV(?:SP)?', r'G4[05]0'], 'GLF5': [r'Gulfstream V', r'G-V', r'G550'],
    'GLF6': [r'G650(?:ER)?'], 'G280': [r'Gulfstream G280'], 'GALX': [r'G200', r'Astra Galaxy'],
    'C680': [r'Citation Sovereign', r'Citation 680'], 'C68A': [r'Citation Latitude'], 'C56X': [r'Citation (?:Excel|XLS\+?)', r'XLS\+?'],
    'C25M': [r'Citation M2'], 'C72R': [r'172RG', r'Cutlass RG'], 'M20P': [r'M-?20[A-HJLRS]?'],
    'T206': [r'Turbo Stationair', r'TU206[A-H]?', r'T206H'], 'BE20': [r'(?:Super )?King Air (?:200|250|B200|B250)', r'B200', r'Super King Air'],
    'EC30': [r'EC130', r'H130'], 'B407': [r'Bell 407'], 'FA7X': [r'Falcon 7X'], 'FA8X': [r'Falcon 8X'], 'F900': [r'Falcon 900\w*'],
    'F2TH': [r'Falcon 2000\w*'], 'TBM9': [r'TBM ?9[0-6]0', r'TBM 9'], 'E295': [r'E195-E2'], 'E135': [r'ERJ[- ]?135', r'Legacy 6[05]0'],
    'CL35': [r'Challenger 3[05]0'], 'CL60': [r'Challenger 6[0-5]\d'], 'LJ35': [r'Learjet 35\w?'], 'L8': [r'Luscombe(?: 8\w?)?'],
    'SF50': [r'Vision Jet'], 'PC12': [r'PC-12'], 'P180': [r'Avanti'], 'C208': [r'Caravan'], 'PA46': [r'Malibu', r'M350', r'M500', r'M600'],
}
D1W_FAMILIES = [(r'Gulfstreams?', r'^(GLF\d|G150|G280|GALX|ASTR|GA[5-8]C)$'), (r'Falcons?', r'^(FA\d\w|F900|F2TH|FA50|FA10|FA20)$'),
                (r'Challengers?', r'^CL\d\d$'), (r'Learjets?', r'^LJ\d\d$'), (r'King ?Airs?', r'^(BE9L|BE9T|BE10|BE20|BE30|B350)$'),
                (r'Mooneys?', r'^M20\w$'), (r'Stationairs?', r'^(C206|T206|P206|C207|T207)$'), (r'Citations?(?! (?:Sovereign|680|Excel|XLS|M2|Latitude))',
                 r'^(C25[A-CM]|C500|C501|C510|C525|C526|C550|C551|C55B|C560|C56X|C650|C680|C68A|C700|C750)$'),
                (r'Bonanzas?', r'^(BE33|BE35|BE36)$'), (r'Barons?', r'^(BE55|BE58)$'), (r'Global (?:Express|XRS|[5-8]\d{3})s?', r'^(GLEX|GL5T|GL7T|GL8T)$'),
                (r'Phenoms?', r'^(E50P|E55P)$'), (r'Embraers?', r'^(E\d{3}|E\d\dP|E35L|E545|E550)$')]
D1W_CLASSES = [(r'twin[- ]turboprops?', ['a twin turboprop']), (r'single[- ]engine\s+turboprops?', ['a single-engine turboprop']),
               (r'(?<!twin )(?<!twin-)(?<!engine )turboprops?', ['a twin turboprop', 'a single-engine turboprop']),
               (r'business\s+jets?|bizjets?', ['a business jet']), (r'(?:jet\s+)?airliners?', ['a jet airliner']),
               (r'single[- ]engine\s+pistons?|piston\s+singles?|light\s+singles?', ['a single-engine piston']),
               (r'twin\s+pistons?|piston\s+twins?', ['a twin piston']), (r'helicopters?', ['a helicopter'])]


def _d1w_sha(p):
    import hashlib
    h = hashlib.sha256()
    with open(p, 'rb') as f:
        for b in iter(lambda: f.read(1 << 20), b''): h.update(b)
    return h.hexdigest()


def _d1w_hours_of(meta_path):
    """recording hours (file stems) covered by a pack's [from, until] (pack metadata written by tools/live/build_replay.py)"""
    import time as _t
    m = json.load(open(meta_path)); a, b = float(m['from']), float(m['until'])
    return [_t.strftime('%Y%m%d_%H', _t.gmtime(h * 3600)) for h in range(int(a // 3600), int((b - 1e-6) // 3600) + 1)]


def _d1w_counts(stems):
    """per recording hour and type: [flagged, total] distinct aircraft that reported a position within 8 nm of the ARP
    (adsb.lol `t`; '?' = no type). With the local Mictronics lookup also 'mx_types': the same with an untyped aircraft's
    type filled from it. Cached in out/d1_windows/hour_types.json keyed by the hour file's sha256 (and the lookup's size /
    mtime). Counts only; no hex, registration or callsign is written."""
    import lzma
    pack = os.path.join(os.path.dirname(HWD), 'sfo3d', 'refs', 'cache', 'rec_pack')
    try: cache = json.load(open(D1W_CACHE))
    except (OSError, ValueError): cache = {}
    if cache.get('v') != 1: cache = {'v': 1, 'hours': {}}
    mx_key = None; mx = None
    if os.path.exists(D1W_MX):
        st = os.stat(D1W_MX); mx_key = '%d:%d' % (st.st_size, int(st.st_mtime))
    out = {}; dirty = False; missing = []
    for s in sorted(set(stems)):
        f = os.path.join(pack, 'adsblol_%s.jsonl.xz' % s)
        if not os.path.exists(f): missing.append(s); continue
        sha = _d1w_sha(f); c = cache['hours'].get(s)
        if not c or c.get('sha256') != sha or c.get('mx_key') != mx_key:
            if mx_key and mx is None: mx = json.load(open(D1W_MX)).get('aircraft', {})
            tot, fl = {}, {}
            for line in lzma.open(f, 'rt'):
                try: r = json.loads(line)
                except ValueError: continue
                if r.get('code') != 200 or not isinstance(r.get('d'), dict): continue
                for a in r['d'].get('ac') or []:
                    if a.get('lat') is None or a.get('lon') is None: continue
                    x, z = F.wgs84_to_world(a['lat'], a['lon'])
                    if math.hypot(x, z) > D1W_RADIUS_M: continue
                    k = str(a.get('hex', '')).lower(); t = (a.get('t') or '').strip().upper() or '?'
                    tot[k] = t if tot.get(k, '?') == '?' else tot[k]
                    if (a.get('dbFlags') or 0) & 12: fl[k] = 1
            def agg(typ):
                n = {}
                for k, t in typ.items():
                    e = n.setdefault(t, [0, 0]); e[1] += 1; e[0] += 1 if k in fl else 0
                return n
            c = {'sha256': sha, 'mx_key': mx_key, 'types': agg(tot)}
            if mx is not None:
                c['mx_types'] = agg({k: (t if t != '?' else ((mx.get(k.lstrip('~')) or [None, None])[1] or '?').upper()) for k, t in tot.items()})
            cache['hours'][s] = c; dirty = True
        out[s] = c
    if dirty:
        os.makedirs(os.path.dirname(D1W_CACHE), exist_ok=True)
        json.dump(cache, open(D1W_CACHE, 'w'), indent=0, sort_keys=True)
    return out, missing, mx_key is not None


def _d1w_classes():
    """ICAO designator -> class phrase for the report and for the docs ('a business jet', 'a single-engine piston' ...),
    from the committed FAA ACD module (js/aircraft/ga_acd.js) and HELI_TYPES (js/aircraft/ga_dims.js), as classOf does"""
    acd = {}; heli = set()
    try:
        for line in open(os.path.join(HWD, 'js', 'aircraft', 'ga_acd.js'), encoding='utf-8'):
            if line.startswith('export const ACD = '): acd = json.loads(line[len('export const ACD = '):].rstrip().rstrip(';'))
        src = open(os.path.join(HWD, 'js', 'aircraft', 'ga_dims.js'), encoding='utf-8').read()
        m = re.search(r'HELI_TYPES = new Set\(\[(.*?)\]\)', src, re.S)
        if m: heli = set(re.findall(r"'([A-Z0-9]+)'", m.group(1)))
    except OSError: pass

    def cls(t):
        if t in heli: return 'a helicopter'
        a = acd.get(t) or (acd.get('C' + t[1:]) if re.fullmatch(r'[TP]2\d\d\w?', t) else None)   # T206 -> C206 (turbo / pressurised)
        if a and a[5]:
            n = a[6] or 1
            if a[5] == 'Piston': return 'a twin piston' if n >= 2 else 'a single-engine piston'
            if a[5] == 'Turboprop': return 'a twin turboprop' if n >= 2 else 'a single-engine turboprop'
            if a[5] == 'Jet': return 'a jet airliner' if (a[4] or 0) > 50000 else 'a business jet'
        return 'a single-engine piston'   # no ACD row: a light single, as classOf assumes [inf]
    return cls


def _d1w_units(rel_, txt, names):
    """split a committed text file into checking units: [(lines, ctx_text, line0, cell_ctx)], where lines are (line number,
    text) pairs whose type names are checked against the windows named in ctx_text (markdown: a paragraph, a list item with
    its parent items, or one table cell with its column header, its row and the window of its row group; JSON: one
    top-level entry's string values, e.g. a SOURCES.json caption; other files: blocks between blank lines)"""
    ext = rel_.rsplit('.', 1)[-1].lower(); L = txt.split('\n'); units = []
    if ext == 'json':
        try: o = json.loads(txt)
        except ValueError: return units
        ents = list(o.items()) if isinstance(o, dict) else list(enumerate(o)) if isinstance(o, list) else []
        def strs(v, acc):
            if isinstance(v, str): acc.append(v)
            elif isinstance(v, dict):
                for w in v.values(): strs(w, acc)
            elif isinstance(v, list):
                for w in v: strs(w, acc)
            return acc
        pos = 0
        for k, v in ents:
            ss = strs(v, [])
            if not ss: continue
            kk = json.dumps(k) + ':' if isinstance(k, str) else None
            pos = next((i for i in range(pos, len(L)) if kk and kk in L[i]), pos); lines = []
            for s_ in ss:
                e1, e2 = json.dumps(s_)[1:61], json.dumps(s_, ensure_ascii=False)[1:61]
                lines.append((next((i for i in range(pos, len(L)) if e1 in L[i] or e2 in L[i]), pos) + 1, s_))
            units.append((lines, ' '.join(ss), None))
        return units
    if ext in ('py', 'js', 'mjs', 'sh', 'yml', 'yaml', 'toml'):
        # code: comments and (py) triple-quoted strings only; a run of consecutive comment lines is one unit, a docstring is
        # split at blank lines. Code (string literals, data lines of generated modules) is not prose.
        com = {}   # line number -> comment text
        if ext == 'py':
            import io, tokenize
            try:
                for tk in tokenize.generate_tokens(io.StringIO(txt).readline):
                    if tk.type == tokenize.COMMENT: com[tk.start[0]] = tk.string
                    elif tk.type == tokenize.STRING and re.match(r'^[rbuRBU]{0,2}("""|\'\'\')', tk.string):
                        blk = []
                        for k, l in enumerate(tk.string.split('\n') + ['']):
                            if l.strip(): blk.append((tk.start[0] + k, l)); continue
                            if blk: units.append((blk, ' '.join(t for _, t in blk), None)); blk = []
            except (tokenize.TokenError, IndentationError, SyntaxError): com = {i + 1: l for i, l in enumerate(L)}
        elif ext in ('js', 'mjs'):
            inblock = False
            for i, l in enumerate(L):
                if inblock:
                    e = l.find('*/'); com[i + 1] = l if e < 0 else l[:e]; inblock = e < 0; continue
                q, j = None, 0
                while j < len(l):   # outside string literals (one line; template literals spanning lines are rare here)
                    ch = l[j]
                    if q:
                        if ch == '\\': j += 2; continue
                        if ch == q: q = None
                    elif ch in '\'"`': q = ch
                    elif l.startswith('//', j): com[i + 1] = l[j:]; break
                    elif l.startswith('/*', j):
                        e = l.find('*/', j + 2); com[i + 1] = l[j:] if e < 0 else l[j:e]
                        if e < 0: inblock = True; break
                        j = e + 2; continue
                    j += 1
        else:
            com = {i + 1: l[l.index('#'):] for i, l in enumerate(L) if '#' in l}
        run = []
        for ln in sorted(com) + [None]:
            if run and (ln is None or ln != run[-1][0] + 1): units.append((run, ' '.join(t for _, t in run), None)); run = []
            if ln is not None: run.append((ln, com[ln]))
        return units
    if ext != 'md':
        blk = []
        for i, l in enumerate(L + ['']):
            if l.strip(): blk.append((i + 1, l)); continue
            if blk: units.append((blk, ' '.join(t for _, t in blk), None)); blk = []
        return units
    i, n, prev = 0, len(L), ''
    item_re = re.compile(r'^(\s*)(?:[-*+]|\d+[.)])\s+')
    while i < n:
        l = L[i]
        if not l.strip(): i += 1; continue
        if l.lstrip().startswith('```'):
            j = i + 1
            while j < n and not L[j].lstrip().startswith('```'): j += 1
            blk = [(k + 1, L[k]) for k in range(i, min(j + 1, n))]; units.append((blk, ' '.join(t for _, t in blk), None)); i = j + 1; continue
        if l.lstrip().startswith('#'):
            units.append(([(i + 1, l)], l, None)); prev = l; i += 1; continue
        if l.lstrip().startswith('|'):
            rows = []
            while i < n and L[i].lstrip().startswith('|'):
                cells = [c.strip() for c in re.split(r'(?<!\\)\|', L[i].strip().strip('|'))]
                if not all(re.fullmatch(r':?-{2,}:?', c) or not c for c in cells) or not rows: rows.append((i + 1, cells))
                i += 1
            ab = lambda c: re.sub(r'^\**\s*([AB])\s*\**$', r'window \1', c)     # a bare 'A' / 'B' header or row-group cell
            head = [ab(h) for h in rows[0][1]]; cap = prev if prev.rstrip().endswith(':') and len(prev) < 600 else ''
            has_col = any(_d1w_windows_in(h, names) for h in head)
            has_first = any(_d1w_windows_in(ab(c[0]), names) for _, c in rows[1:] if c)
            whole = ' | '.join(' | '.join(c) for _, c in rows)   # neither: the whole table is the unit (e.g. a list of screenshots)
            carry = ''
            for r, (ln, cells) in enumerate(rows):
                if r and cells and _d1w_windows_in(ab(cells[0]), names): carry = ab(cells[0])
                for j, c in enumerate(cells):
                    if r == 0: ctx = ' | '.join(head)
                    elif has_col or has_first: ctx = ' | '.join([head[j] if j < len(head) else '', carry, ' | '.join(cells)])
                    else: ctx = whole
                    units.append(([(ln, c)], ctx + ' | ' + cap, None))
            prev = ''; continue
        blk = []
        while i < n and L[i].strip() and not L[i].lstrip().startswith(('|', '```', '#')): blk.append((i + 1, L[i])); i += 1
        items = []   # [indent, lines, parent]
        for ln, t in blk:
            m = item_re.match(t)
            if m or not items:
                ind = len(m.group(1)) if m else -1; par = None
                for q in range(len(items) - 1, -1, -1):
                    if items[q][0] < ind: par = q; break
                items.append([ind, [(ln, t)], par])
            else: items[-1][1].append((ln, t))
        for q, (ind, lines, par) in enumerate(items):
            ctx = ' '.join(t for _, t in lines); p = par
            while p is not None:
                pt = ' '.join(t for _, t in items[p][1])
                if items[p][0] >= 0 or pt.rstrip().endswith(':'): ctx += ' ' + pt
                p = items[p][2]
            units.append((lines, ctx, None))
        prev = ' '.join(t for _, t in blk)
    return units


# (round 6 iteration 2, K1) A type that identifies a flagged aircraft in ANY of the dated windows may not be used, anywhere in the
# committed prose, for ONE aircraft and what it did - also where the unit names no window: a code comment that names the type next to
# figures the docs give for 'a business jet' in a dated window is a certain join. One aircraft: an article, a possessive or a short
# adjective phrase before the type ('a X rolled', 'the T-hangar X', "X's roll-out"); what it did: an event / state word or a figure
# with a motion unit in the same sentence. Lists, counts, tables of types and code tables name no single aircraft and do not hit.
D1E_ONE = re.compile(r"(?:^|[^\w-])(?:[Aa]n?|[Oo]ne|[Tt]he|[Tt]his|[Tt]hat|[Ii]ts|[Ss]ame|[Aa]nother|[Ss]econd)\s+(?:[A-Za-z][\w'’/-]*\s+){0,3}[('\"*]*$")
D1E_DID = re.compile(r"\b(?:roll(?:s|ed|ing)?|roll-?outs?|flew|flown|flies|flying|float(?:s|ed|ing)?|park(?:s|ed)|stays?|stood|stops?|stopped|turn(?:s|ed|ing)|back-?tax\w+|taxi(?:s|ed|ing)?|"
                     r"held|holds|(?:was|were|is|are) (?:drawn|hidden|re-placed|shown|labelled)|took off|take-?offs?|land(?:s|ed|ing)|touch(?:es|ed)?[- ]?(?:downs?|and-?go(?:es)?)|"
                     r"lift(?:s|ed)?[- ]?offs?|departed|departs|arriv(?:es|ed|al)|approach(?:es|ed)?|climb(?:s|ed|ing)?|descend(?:s|ed|ing)?|braked|brakes|crossed|crosses|overflew|entered|left)\b"
                     r"|\d\s?(?:kt|ft|m/s2?|m/s²|ft/min|km|m|s|deg|°)(?![A-Za-z0-9])", re.I)

# (round 8) the type data of the aircraft models (tools/models/fleet/types/<type>/, taken from type certificates and manuals) describe the TYPE: 'the X is 0.3 m longer than the Y'. There a bare length, angle or
# time is a dimension, not something one aircraft did; the event words and the speeds stay hits
D1E_TYPE_DATA = 'tools/models/fleet/types/'
D1E_DID_T = re.compile(D1E_DID.pattern.replace(r"(?:kt|ft|m/s2?|m/s²|ft/min|km|m|s|deg|°)", r"(?:kt|m/s2?|m/s²|ft/min)"), re.I)
assert D1E_DID_T.pattern != D1E_DID.pattern


def _d1e_hits(lines, rx, did=D1E_DID):
    """(line number, column, matched text) of every place in a unit where a type of rx (compiled) stands for one aircraft and the
    sentence says what it did"""
    txt = ''; at = []
    for ln, t in lines:
        t2 = re.sub(r'^\s*(?://+|#+|\*|>)?\s?', lambda m: ' ' * len(m.group(0)), t)
        at.append((len(txt), ln)); txt += t2 + ' '
    ends = [0] + [m.end() for m in re.finditer(r'(?<=[.;!?])[)\]]*\s+(?=[(\[A-Z`*"\'-])|\s\|\s|\s{2,}[-*]\s', txt)] + [len(txt)]
    out = []
    for m in rx.finditer(txt):
        i = max(k for k, e in enumerate(ends) if e <= m.start()); sent = txt[ends[i]:ends[i + 1]] if i + 1 < len(ends) else txt[ends[i]:]
        pre = re.sub(r'\s+', ' ', txt[max(ends[i], m.start() - 90):m.start()])
        one = bool(D1E_ONE.search(pre)) or bool(re.match(r"['’]s\s", txt[m.end():]))
        if not one or not did.search(re.sub(r'\bRolls[- ]Royce\b', ' ', sent.replace(m.group(0), ' '))): continue
        ln = next(l for o, l in reversed(at) if o <= m.start()); o0 = next(o for o, l in reversed(at) if o <= m.start())
        out.append((ln, m.start() - o0 + 1, m.group(0)))
    return out


def _d1w_dates(s):
    """recording hours (file stems) named by explicit dates in s"""
    import datetime as _dt
    hrs = []
    for rx in D1W_DATE_RE:
        for m in rx.finditer(s):
            g = m.groupdict(); d, h = int(g['d']), int(g['h'])
            if not (1 <= d <= 30 and 0 <= h <= 23): continue
            t0 = _dt.datetime(2026, 11, d, h) + _dt.timedelta(hours=8 if g.get('tz') == 'PST' else 0); n = 1
            if g.get('h2') is not None and int(g['h2']) <= 24:   # a range: every hour it touches (end exclusive)
                e = _dt.datetime(2026, 11, d, 0) + _dt.timedelta(hours=int(g['h2']) + (8 if g.get('tz') == 'PST' else 0), minutes=int(g.get('m2') or 0))
                n = 1 if e <= t0 else min(24, -(-int((e - t0).total_seconds()) // 3600))   # (no wrap: '-08:00' is an offset)
            for k in range(n): hrs.append((m.group(0).strip(), (t0 + _dt.timedelta(hours=k)).strftime('%Y%m%d_%H')))
    return hrs


def _d1w_windows_in(s, names):
    """[(label, [stems])] of the windows named (by name or date) in the text s"""
    out = []
    for nm, hrs in names.items():
        for rx in D1W_NAME_RE.get(nm, []):
            hit = None
            for m in rx.finditer(s):
                if nm in ('A', 'B') and _AB_NOT.search(s[max(0, m.start() - 24):m.start()]) and not re.match(r'[Ww]indow|sat|wed|\(|\*', m.group(0)): continue
                hit = m; break
            if hit: out.append((nm, hrs)); break
    for lab, stem in _d1w_dates(s): out.append((lab, [stem]))
    return out


def d1_dated_windows():
    """D1 decision (d) (docs/PLAN.md 6b): no committed text names a type together with a dated window when every aircraft of
    that type in that hour within 8 nm of the ARP is LADD / PIA-flagged. Builds the window registry (names -> hours; local
    od3 windows from the gitignored pack metadata), counts flagged / total aircraft per hour and type from the committed
    adsb.lol recording (cached), and scans every committed text file under hwd3d for an identifying type (ICAO designator,
    model or family name) in the same unit as a window's name or date. Prints file:line, the window and the class only
    (no type, hex or registration). Returns the list of hits (and registry problems)."""
    probs = []
    names = {k: list(v) for k, v in D1W_WINDOWS.items()}
    for nm, p in D1W_LOCAL.items():
        p = os.path.join(HWD, p)
        if os.path.exists(p): names[nm] = _d1w_hours_of(p)
        else: say('   D1(d) window %s: local pack metadata not present (gitignored) - its references are not checked (SKIPPED)' % nm)
    for nm, p in D1W_PACKS.items():   # the registry against the packs it names, where they exist locally
        p = os.path.join(HWD, p)
        if os.path.exists(p) and _d1w_hours_of(p) != names[nm]: probs.append('D1(d) registry: window %s hours differ from its pack' % nm)
    root = os.path.dirname(HWD)
    allf = sorted(_git_files('hwd3d'))
    texts = {}
    for f in allf:
        rel_ = os.path.relpath(os.path.join(root, f), HWD)
        if rel_.rsplit('.', 1)[-1].lower() not in D1W_TEXT_EXT or rel_.startswith('out/'): continue
        try: texts[rel_] = open(os.path.join(HWD, rel_), encoding='utf-8').read()
        except (OSError, UnicodeDecodeError): continue
    dated = sorted({st for t in texts.values() for _, st in _d1w_dates(t)})
    stems = sorted({s for v in names.values() for s in v} | set(dated))
    C, missing, have_mx = _d1w_counts(stems)
    ident = {}
    for s, c in C.items():
        ids = {t for t, (f_, n_) in c['types'].items() if t != '?' and f_ and f_ == n_}
        ids |= {t for t, (f_, n_) in c.get('mx_types', {}).items() if t != '?' and f_ and f_ == n_}
        ident[s] = ids
    say('   D1(d) window registry: %s; dated hours named in committed text: %d (%d outside the recording)' % (
        ', '.join('%s %d h' % (k, len(v)) for k, v in sorted(names.items())), len(dated), len(missing)))
    say('   D1(d) per-hour type counts (adsb.lol t, within 8 nm; %s): %d hours; identifying (hour, type) pairs: %d, of them in the named windows: %d; untyped (?) never nameable; flagged untyped aircraft in these hours: %d' % (
        'with the local Mictronics lookup filling untyped aircraft' if have_mx else 'Mictronics lookup not present: adsb.lol types only',
        len(C), sum(len(v) for v in ident.values()), sum(len(ident.get(s, ())) for v in names.values() for s in v),
        sum(c['types'].get('?', [0, 0])[0] for c in C.values())))
    cls = _d1w_classes()
    pats = {}   # pattern -> designators it names
    for t in sorted({t for v in ident.values() for t in v}):   # only an identifying designator can be a hit
        alts = [re.escape(t)]
        m = re.fullmatch(r'([A-Z]+)(\d\w*)', t)
        if m: alts.append(re.escape(m.group(1)) + '-' + re.escape(m.group(2)))
        alts += [a.replace(' ', r'\s+') for a in D1W_ALIASES.get(t, [])]
        pats.setdefault(re.compile(r'(?<![A-Za-z0-9])(?:%s)(?:e?s)?(?![A-Za-z0-9])' % '|'.join(alts)), set()).add(t)
    fams = [(re.compile(r'(?<![A-Za-z0-9])(?:%s)(?![A-Za-z0-9])' % a.replace(' ', r'\s+')), re.compile(rx)) for a, rx in D1W_FAMILIES]
    # class phrases too: a class whose every aircraft in the hour is flagged identifies as well as a type does
    fams += [(re.compile(r'(?<![A-Za-z0-9-])(?:%s)(?![A-Za-z0-9])' % a), (lambda ks: lambda x: cls(x) in ks)(set(k))) for a, k in D1W_CLASSES]
    def identifying(types_named, stems_):
        for s in stems_:
            c = C.get(s)
            if not c: continue
            for key in ('types', 'mx_types'):
                tc = c.get(key)
                if not tc: continue
                f_ = sum(tc.get(t, [0, 0])[0] for t in types_named); n_ = sum(tc.get(t, [0, 0])[1] for t in types_named)
                if f_ and f_ == n_: return True
        return False
    memo = {}

    def scan(rel_, txt):   # -> ([(file, line, col, window, class)], units)
        out = []; nu = 0
        for lines, ctx, _ in _d1w_units(rel_, txt, names):
            nu += 1
            W = memo.get(ctx)
            if W is None: W = memo[ctx] = _d1w_windows_in(ctx, names)
            if not W: continue
            for ln, t in lines:
                found = []
                for rx, ts in pats.items():
                    for m in rx.finditer(t): found.append((m.start(), ts))
                for rx, frx in fams:
                    for m in rx.finditer(t): found.append((m.start(), None, frx))
                for f in found:
                    for lab, st in W:
                        ts = f[1] if f[1] is not None else {x for s in st for x in C.get(s, {}).get('types', {}) if x != '?' and (f[2](x) if callable(f[2]) else f[2].match(x))}
                        if ts and identifying(ts, st):
                            out.append((rel_, ln, f[0] + 1, lab, ' / '.join(sorted({cls(x) for x in ts})) if len(ts) < 4 else 'a type family'))
        return out, nu
    # planted cases (the scanner itself): built at run time from the counts, so no type is written here. Each 'hit' case must
    # be found, each 'clean' case must not.
    plant = []
    for nm in ('A', 'B', 'weekend'):
        ids = sorted(t for s in names.get(nm, []) for t in ident.get(s, ()))
        fine = sorted(t for s in names.get(nm, []) for t, (f_, n_) in C.get(s, {}).get('types', {}).items() if t != '?' and not f_ and re.fullmatch(r'[A-Z]{1,2}\d{2,3}', t))
        if not ids or not fine: continue
        t, u, lab = ids[0], fine[0], {'A': 'window A', 'B': 'window B'}.get(nm, nm)
        hr = names[nm][0]; dt = '%d Nov %sZ' % (int(hr[6:8]), hr[9:11])
        plant += [('hit', 'p.md', 'Text.\n\nIn %s a %s taxied in.\n' % (lab, t)),
                  ('hit', 'p.md', '| Measure | %s desktop | other |\n|---|---|---|\n| speed | 5 (%s) | 3 |\n' % (nm, t)),
                  ('hit', 'p.md', '- Results for %s:\n  - two %ss parked, one %s\n' % (lab, t, u)),
                  ('hit', 'p.md', 'On %s a %s turned.\n' % (dt, t.replace(t.rstrip('0123456789X'), t.rstrip('0123456789X') + '-', 1) if re.fullmatch(r'[A-Z]+\d+', t) else t)),
                  ('hit', 'p.json', json.dumps({'x.jpg': {'caption': 'Overview, %s.' % lab, 'note': 'shows a %s' % t}}, indent=1)),
                  ('hit', 'p.py', 'x = 1\n# the %s case:\n#   a %s held short\ny = 2\n' % (lab, t)),
                  ('clean', 'p.md', 'In %s a %s taxied in.\n\nA %s parked.\n' % (lab, u, t)),
                  ('clean', 'p.md', 'Hangar %s: a %s.\n' % (nm, t) if nm in ('A', 'B') else 'A %s parked.\n' % t),
                  ('clean', 'p.js', 'const s = "%s %s";\n' % (lab, t))]
    for nm, hrs in sorted(names.items()):   # a class whose every aircraft in the hour is flagged (if any window has one)
        agg = {}
        for t, (f_, n_) in C.get(hrs[0], {}).get('types', {}).items():
            if t != '?': e = agg.setdefault(cls(t), [0, 0]); e[0] += f_; e[1] += n_
        full = sorted(k for k, (f_, n_) in agg.items() if f_ and f_ == n_)
        if full and nm not in ('A', 'B'):
            plant += [('hit', 'p.md', 'In the %s window %s held short.\n' % (nm, full[0])), ('clean', 'p.md', '%s held short.\n' % full[0].capitalize())]
            break
    bad = [i for i, (want, f, txt) in enumerate(plant) if bool(scan(f, txt)[0]) != (want == 'hit')]
    say('   D1(d) planted cases (built at run time from the counts): %d, wrongly classified: %d %s - hard' % (len(plant), len(bad), bad))
    if not plant or bad: probs.append('D1(d) planted cases: %d of %d wrong' % (len(bad), len(plant)))
    hits = []; nunits = 0
    for rel_, txt in sorted(texts.items()):
        h_, n_ = scan(rel_, txt); hits += h_; nunits += n_
    hits = sorted(set(hits))
    # (K1) an identifying type of any named window used for one aircraft and what it did, whether or not the unit names a window
    ids_all = sorted({t for v in names.values() for s_ in v for t in ident.get(s_, ())})
    rx_ev = [(rx, ts) for rx, ts in pats.items() if ts & set(ids_all)]
    skip_ev = ('refs/cache/', 'data/')   # generated tables (no prose about one aircraft; the D1 identity scan reads them)
    def scan_ev(rel_, txt):
        # (a facts file of the model types holds one record a line: each is read by itself)
        per = rel_.startswith(D1E_TYPE_DATA) and rel_.endswith('.json')
        return [(rel_, ln, c, ' / '.join(sorted({cls(x) for x in ts}))) for unit, _, _ in _d1w_units(rel_, txt, names) for lines in ([[l] for l in unit] if per else [unit]) for rx, ts in rx_ev for ln, c, _ in _d1e_hits(lines, rx, D1E_DID_T if rel_.startswith(D1E_TYPE_DATA) else D1E_DID)]
    plant_e = []
    if ids_all:
        t = ids_all[0]; t2 = ids_all[-1]
        plant_e = [(True, 'p.js', 'x = 1;\n// (no time for it; a %s rolled 1.2 km, turned\n// round and back-taxied)\ny = 2;\n' % t),
                   (True, 'p.js', '// a floor speed: it used to be flown at 23 kt by a %s (the body floated)\n' % t2),
                   (True, 'p.md', 'Text. A T-hangar %s was drawn inside a closed hangar.\n' % t),
                   (True, 'p.md', '- a slow %s\n  take-off roll at 46-91 kt\n' % t2),
                   (True, 'p.py', '"""the %s\'s table roll ended 180 m past the fix"""\n' % t),
                   (True, 'p.json', json.dumps({'x.jpg': {'caption': 'The %s holds short of the runway.' % t}})),
                   (False, 'p.md', '| Types | C172 42, %s 4, C182 7 |\n' % t),
                   (False, 'p.md', '- jets: E55P 5, %s 4, C510 3 (stays >= 2 min)\n' % t2),
                   (False, 'p.md', 'The type table gives the %s a class. A single rolled 300 m.\n' % t),
                   (False, 'p.js', 'const T = { %s: [1, 2] };   // table\n' % t),
                   (False, D1E_TYPE_DATA + 'p/FACTS.md', 'The designator also covers the %s (0.3 m longer, another nose).\n' % t),
                   (True, 'p.md', 'The designator also covers the %s (0.3 m longer, another nose).\n' % t),
                   (True, D1E_TYPE_DATA + 'p/FACTS.md', 'Seen here: the %s rolled 300 m and turned round.\n' % t),
                   (True, D1E_TYPE_DATA + 'p/facts.json', json.dumps([{'id': 'taxi', 'note': 'the %s in the recording does 23 kt'  % t2}]))]
    bad_e = [i for i, (want, f, txt) in enumerate(plant_e) if bool(scan_ev(f, txt)) != want]
    hits_e = sorted({h for rel_, txt in texts.items() if not rel_.startswith(skip_ev) for h in scan_ev(rel_, txt)})
    say('   D1(d) types that identify a flagged aircraft in at least one named window: %d; committed places that use one for a single aircraft and what it did, with or without the window: %d; planted cases %d, wrongly classified %d %s - hard' % (
        len(ids_all), len(hits_e), len(plant_e), len(bad_e), bad_e))
    for h in hits_e: say('   D1(d) EVENT HIT %s:%d:%d  class %s' % h)
    if bad_e or not plant_e: probs.append('D1(d) event planted cases: %d of %d wrong' % (len(bad_e), len(plant_e)))
    probs += ['%s:%d identifying type used for one aircraft\'s event (%s)' % (h[0], h[1], h[3]) for h in hits_e]
    # images: pixels are not read here. Every committed app screenshot (docs/phase2/, or an image whose SOURCES entry names
    # livetest or a replay / snapshot pack) carries a by-eye review note 'd1_labels' ('checked ...' or 'masked ...') saying its
    # type labels were compared with the identifying types of the window it documents - hard; and (round 5 iteration 2, G2) a
    # by-eye clock review 'd1_clock' ('checked ...' or 'masked ...'): the HUD clock and every HUD element derived from elapsed
    # time (the runway line's '(last N min)' = minutes since the page started watching, 'watching since', 'last signal N min ago'
    # next to a known instant) count as a clock and are masked wherever the image shows an individual aircraft - hard.
    # (round 5 iteration 3, G1) A screenshot whose committed job fixes its offset into a dated window is clocked too, even with
    # the HUD clock masked: _d1_job_clocked() - the entry names a committed livetest job that loads a recorded pack (replay /
    # snapshot) and waits a committed default before its shots (no shot instant left to an environment variable without a
    # default). Its d1_clock must say 'job-clocked' and that every aircraft state is masked ('masked') or that none is shown
    # ('checked ... no aircraft') - hard; planted entries must classify correctly - hard.
    noreview = []; noclock = []; nimg = 0; jobclk = []; njob = 0
    for rel_ in sorted(t for t in texts if os.path.basename(t) == 'SOURCES.json'):
        try: sj = json.loads(texts[rel_])
        except ValueError: continue
        for k, v in sj.items():
            if not isinstance(v, dict) or not re.search(r'\.(jpe?g|png|webp)$', k, re.I): continue
            here = os.path.join(os.path.dirname(rel_), k)
            if not (here.startswith('docs/phase2/') or re.search(r'livetest|replay|snapshot|\bpack\b', json.dumps(v), re.I)): continue
            nimg += 1
            if not str(v.get('d1_labels', '')).startswith(('checked', 'masked')): noreview.append(here)
            if not str(v.get('d1_clock', '')).startswith(('checked', 'masked')): noclock.append(here)
            jc = _d1_job_clocked(v)
            if jc:
                njob += 1
                if not _d1_job_review_ok(v): jobclk.append('%s (%s)' % (here, jc))
    plant_j = [(True, {'source_render': 'x.png (MOBILE=1 livetest jobs/views.mjs)', 'd1_clock': 'masked: HUD clock'}),
               (False, {'source_render': 'x.png (MOBILE=1 livetest jobs/views.mjs)', 'd1_clock': 'masked: job-clocked, every aircraft state blanked'}),
               (False, {'source_render': 'x.png (livetest jobs/views.mjs)', 'd1_clock': 'checked: job-clocked, no aircraft in view'}),
               (False, {'source_render': 'x.png (livetest + docs/phase2/phase2_run_job.mjs)', 'd1_clock': 'masked: HUD clock'}),
               (False, {'source_render': 'x.png (a scratch QA job)', 'd1_clock': 'checked: no HUD'}),
               # (round 6, H6) a sheet shot after phase2_run_job.mjs' committed run length (SIM_MIN) is job-clocked; its other shots (SHOT_AT) are not
               (True, {'source_render': 'out/phase2/run_w_stats_phone.png', 'made': 'livetest.mjs + docs/phase2/phase2_run_job.mjs', 'd1_clock': 'masked: HUD clock'}),
               (False, {'source_render': 'out/phase2/run_w_atc_phone.png', 'made': 'livetest.mjs + docs/phase2/phase2_run_job.mjs', 'd1_clock': 'checked: job-clocked, no aircraft in view'}),
               (False, {'source_render': 'out/phase2/run_w_overview_m0_desktop.png', 'made': 'livetest.mjs + docs/phase2/phase2_run_job.mjs', 'd1_clock': 'masked: HUD clock'})]
    badj = [i for i, (want, v) in enumerate(plant_j) if (bool(_d1_job_clocked(v)) and not _d1_job_review_ok(v)) != want]
    say('   D1 job-clocked screenshots (a committed job fixes the shot\'s offset into a dated window): %d; without a job-clocked review (d1_clock \'job-clocked\' + every aircraft state masked, or none shown): %d %s; planted entries %d, wrongly classified %d %s - hard'
        % (njob, len(jobclk), jobclk, len(plant_j), len(badj), badj))
    if badj: probs.append('D1 job-clocked planted entries: %d of %d wrong' % (len(badj), len(plant_j)))
    probs += ['D1 job-clocked image without a job-clocked review: %s' % x for x in jobclk]
    say('   D1(d) app screenshots with a SOURCES entry: %d; without a by-eye label review (d1_labels): %d %s - hard' % (nimg, len(noreview), noreview))
    say('   D1 app screenshots without a by-eye clock review (d1_clock: the HUD clock and every HUD element derived from elapsed time - the runway line\'s \'(last N min)\', \'watching since\', \'last signal N min ago\' - masked where the image shows an aircraft): %d %s - hard' % (len(noclock), noclock))
    probs += ['D1(d) image without a label review: %s' % f for f in noreview]
    say('   D1(d) committed text files scanned: %d (%d units); identifying type named with its dated window: %d - hard' % (len(texts), nunits, len(hits)))
    for h in hits: say('   D1(d) HIT %s:%d:%d  window %s  class %s' % h)
    return probs + ['%s:%d window %s (%s)' % (h[0], h[1], h[3], h[4]) for h in hits] + ['D1 image without a clock review: %s' % x for x in noclock]


def _d1_job_clocked(v):
    """(round 5 iteration 3, G1) The committed job named by a SOURCES entry, when it fixes the shot's offset into a dated window:
    it loads a recorded pack (mode=replay / mode=snapshot; the default replay pack is a dated window, js/live/entry.js) and waits a
    committed default after ready before its shots (process.env.WAIT || <ms>, or a literal waitForTimeout), and no shot instant
    comes from an environment variable without a committed default (e.g. phase2_run_job.mjs SHOT_AT). Returns the job path or ''."""
    blob = json.dumps(v)
    for m in re.finditer(r'(?<![\w/])((?:hwd3d/)?(?:jobs|docs/phase2)/[\w.-]+\.mjs)', blob):
        rel_ = m.group(1)[6:] if m.group(1).startswith('hwd3d/') else m.group(1)
        try: job = open(os.path.join(HWD, rel_), encoding='utf-8').read()
        except OSError: continue
        # (round 6, H6) a job that runs a recorded window for a COMMITTED length (a run-length default such as SIM_MIN = +(process.env.SIM_MIN
        # || 12), or a value in its usage line) and takes literal-named shots after that run loop (docs/phase2/phase2_run_job.mjs: the About,
        # ATC and statistics sheets after SIM_MIN of window A, REPLAY_FROM in the usage line) clocks those shots: an entry whose render is one of
        # them is job-clocked - whatever its other shots' instants (SHOT_AT, no default) do
        if re.search(r'mode=(?:replay|snapshot)|REPLAY_FROM=|--replay\b', job):
            names = _d1_job_after_run_shots(job)
            src = str(v.get('source_render', '')) + ' ' + str(v.get('made', ''))
            if names and any(re.search(r'_%s_(?:desktop|phone)\.(?:png|jpe?g)' % re.escape(nm), src) for nm in names): return rel_
        if not re.search(r'mode=(?:replay|snapshot)', job): continue
        if not re.search(r'process\.env\.WAIT\s*\|\|\s*\d+|waitForTimeout\(\s*\d+\s*\)', job): continue
        if re.search(r"process\.env\.\w+\s*\|\|\s*''\)\.split", job): continue   # shot instants from an env list with no default
        return rel_
    return ''


def _d1_job_after_run_shots(job):
    """(round 6, H6) The literal shot names a job takes after a run loop of committed length: the loop is a while (...) whose condition reads
    a variable derived from a run-length setting with a committed default (process.env.X || <number>) or a usage-line value (X=<number> in a
    comment); the shots are domShot / fbShot / shot calls with a string-literal name after that loop's closing brace. -> set of names"""
    lens = set(m.group(1) for m in re.finditer(r'\b(\w+)\s*=\s*\+?\(?\s*process\.env\.\w+\s*\|\|\s*\d+(?:\.\d+)?', job))
    lens |= set(m.group(1) for m in re.finditer(r'//.*?\b([A-Z][A-Z_]*MIN|[A-Z][A-Z_]*SEC|[A-Z][A-Z_]*_S)=\d+(?:\.\d+)?', job))
    if not lens: return set()
    derived = set(lens)
    for m in re.finditer(r'\b(\w+)\s*=\s*([^;,\n]+)', job):
        if any(re.search(r'\b%s\b' % re.escape(x), m.group(2)) for x in derived): derived.add(m.group(1))
    names = set()
    for m in re.finditer(r'\bwhile\s*\(', job):
        depth, k = 1, m.end()
        while k < len(job) and depth: depth += {'(': 1, ')': -1}.get(job[k], 0); k += 1
        cond = job[m.end():k - 1]; mb = re.match(r'\s*\{', job[k:])
        if not mb or not any(re.search(r'\b%s\b' % re.escape(x), cond) for x in derived): continue
        depth, k = 1, k + mb.end()
        while k < len(job) and depth: depth += {'{': 1, '}': -1}.get(job[k], 0); k += 1
        names |= set(re.findall(r"\b(?:domShot|fbShot|shot)\(\s*'([\w-]+)'", job[k:]))
    return names


def _d1_job_review_ok(v):
    c = str(v.get('d1_clock', ''))
    return 'job-clocked' in c and (c.startswith('masked') or (c.startswith('checked') and re.search(r'\bno aircraft\b', c) is not None))


# ------------------------------------------------------------------------------------------------ D1: event clock times
# (round 4 iteration 3, F3; round 5, R1) 'no committed time of an individual aircraft's event' (docs/PLAN.md 6a D1 / 6b (d)):
# - a clock time (hh:mm[:ss[.s]]Z / UTC / PST / PDT, optionally ISO-dated; in a markdown table also a bare hh:mm:ss in a row of
#   a table whose header names a clock - 'Scene (Z)', 'UTC', 'clock') in the same sentence (or table row) as an aircraft-event
#   word (taxied, took off, landing roll, touchdown, lift-off, touch-and-go, low pass, departed, arrived, parked, held short,
#   lined up, crossed, first seen / heard, signal ended, vanished, re-appeared, ...) is a hit;
# - a screenshot's scene minute ('scene hh:mm PST') is a hit when its unit (the whole caption / paragraph) also names an event
#   or the state of an individual aircraft (taxiing, climbing, on final, holding short, in hangar, last signal, ft AGL, ...);
# - an offset that pins an instant inside a window or run ('the window's first <few> seconds', 'N min into the weekend window',
#   'a <few> minutes into window B', '<shortly> before the window began', 'replay at N min', 'at minute N', a snapshot's
#   '?at=<min>', a render's minute index '_m<n>_desktop') is a hit when its unit names an event or an aircraft state - hard.
# Window-scale times are not events: a time on the hour (hh:00Z - a window or hour label) and either end of a range of >= 5 min
# (a run's or window's span, 'T1 -> T2'). The units are the D1(d) units (_d1w_units: markdown paragraphs / list items / table
# rows, code comments and docstrings, one JSON entry's strings) and, in .py / .js / .mjs files, every string literal (adjacent
# literals joined by whitespace or '+' are one unit). The planted cases use times built at run time from an instant OUTSIDE
# every recorded hour (_d1t_synthetic), so no planted time is a time of the recording.
D1T_TIME = re.compile(r'(?<![\d:])(?:(\d{4}-\d\d-\d\d)T)?([01]?\d|2[0-3]):([0-5]\d)(?::([0-5]\d)(?:\.\d+)?)?(\s?Z|\s(?:UTC|PST|PDT))?(?![A-Za-z0-9:])')
D1T_EVENT = re.compile(r'\b(taxi(?:s|es|ed|ing)|took off|takes off|take-?offs?|land(?:ed|s)|landing rolls?|touch(?:ed|es)?[- ]?downs?|lift(?:ed|s)?[- ]?offs?|(?:rolls|turns) (?:out|off)|'
                       r'touch-and-gos?|stop-and-gos?|low pass(?:es)?|go-arounds?|depart(?:ed|ures?|ing)|arriv(?:al|als|ed|ing)|parked|'
                       r'held short|holding short|lined up|rolled|crossed|first (?:seen|heard)|was (?:seen|heard)|heard again|departs|vacat(?:es|ed|ing)|(?:turns|turned|swings|swung) (?:back|round|its nose)|taxis|'
                       r'signal (?:ended|lost|came back)|vanish\w*|re-?appear\w*|teleport\w*|climbing out|on final|hovered|hover-taxi\w*)\b', re.I)
# the state of an individual aircraft at an instant (scene minutes and offsets only)
D1T_STATE = re.compile(r'\b(climbing|descending|airborne|overflights?|rolling(?: out)?|roll-?outs?|on (?:the )?(?:runway|final|downwind|base|ground|ramp|taxiway|apron)|'
                       r'(?:final|downwind|crosswind|base)(?: leg)? \d\d[LR]?|holding|run-?ups?|stopped|in hangar|no signal|last signal|'
                       r'ft AGL|hangar_in|take-off roll|helicopter on the ground)\b', re.I)
D1T_RANGE = re.compile(r'\s*(?:→|->|–|—|-|\.\.|to)\s*')
D1T_SCENE = re.compile(r'\bscene(?: time| minute)?(?: about| at| =|:)?\s*$', re.I)
D1T_OFFSET = re.compile(
    r"\b(?:window|run|recording|hour|pack|replay|snapshot)'s\s+(?:very\s+)?(?:first|last|opening|closing)\s+(?:few\s+)?(?:\d+(?:\.\d+)?\s*)?(?:seconds?|minutes?|s|min)\b"
    r"|\b(?:a\s+few|several|some|\d+(?:\.\d+)?)\s*(?:s|secs?|seconds?|mins?|minutes?)\s+(?:into|after\s+the\s+(?:start|beginning)\s+of|before\s+the\s+end\s+of)"
    r"\s+(?:the\s+)?(?:[\w-]+\s+)?(?:window|run|recording|hour|pack|replay|snapshot)\b"
    r"|\b(?:shortly|just|right|seconds|minutes)\s+(?:before|after)\s+the\s+(?:window|run|recording)\s+(?:began|started|ended|start|end)\b"
    r"|\b(?:window|run|recording|hour|pack|replay|snapshot)\s+(?:at|after)\s+(?:minute\s+)?\d+(?:\.\d+)?\s*(?:s|secs?|seconds?|mins?|minutes?)?\b(?!\s*(?:kt|ft|m\b|%|Hz|fps))"
    r"|\b(?:at|in)\s+minute\s+\d+|\bminute\s+\d+(?:\.\d+)?\s+(?:of|into)\s+(?:the\s+)?(?:[\w-]+\s+)?(?:window|run|recording|hour|pack|replay)\b"
    r"|[?&]at=\d+(?:\.\d+)?\b|_m\d+(?:_\d+)?_(?:desktop|phone)\b", re.I)
# (round 7, N5) a bare 'at N s' / 'at N min' ('at N-M s', 'at t = N s', '@ N s') in a unit that names a window and an aircraft's event or state: seconds or minutes from
# that window's start. Not: a time counted from something else ('at 5 s after', 'at 3 s before'), a rate or cadence ('at 10 s per', 'at 2-s steps'), 60 and 120 s (the
# strict harness's two lookaheads, named with every window), less than 10 s (time steps and waits)
D1T_AT = re.compile(r"(?:\bat\s+(?:about\s+|around\s+|~\s*|≈\s*|t\s*=\s*|second\s+)?|@\s*)(\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:\s*(?:-|–|—|to|\.\.|/|and)\s*\d[\d,]*(?:\.\d+)?)?\s*(?:s|secs?|seconds?|min|mins|minutes?)\b"
                    r"(?!\s*(?:after|before|of\b|past|behind|ahead|later|earlier|from|per\b|each|steps?|intervals?|lookahead|deep))(?![-/²])", re.I)
# (round 8, item 5) the same without any verb: beside a window's name an instant is an instant, whatever the sentence says happened then ('departs', 'vacates', 'stops', 'swings its nose at N s'). Counted without
# an event word: 'at N s' (D1T_AT; but for _d1t_num_ok's durations, limits and lookaheads, and the listed uses D1T_AT_OK) and 'N s after / before the window opens / begins / starts / closes / ends', also with a runway or a word between, and
# 'N s from the window's start'
D1T_OPEN = re.compile(r"(?<![\w.,/])(?P<n>\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:\s*(?:-|–|—|to|and)\s*\d[\d,]*(?:\.\d+)?)?[\s-]?(?:s|secs?|seconds?|min|mins|minutes?)\s+(?:after|before|from|past|into|since)\s+(?:the\s+|its\s+|that\s+|this\s+)?"
                      r"(?:(?:[\w-]+\s+){0,2}(?:window|run|recording|hour|pack|replay|snapshot)(?:'s)?\s+(?:has\s+|had\s+)?(?:open(?:s|ed|ing)?|beg[iau]n(?:s|ning)?|start(?:s|ed)?|clos(?:es|ed|ing)|end(?:s|ed)?)\b|(?:start|beginning|opening|end|close)\s+of\s+(?:the\s+)?(?:[\w-]+\s+){0,2}(?:window|run|recording|hour|pack|replay|snapshot)\b)", re.I)
D1T_ORD = re.compile(r"\b(?:in|during|by|from|until)\s+the\s+(?:second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|\w+teenth|(?:twenty|thirty|forty|fifty)(?:-\w+)?|\w+tieth|\d+(?:st|nd|rd|th))\s+minute\b", re.I)
# (not an instant of a window: a sampling or frame rate, a lookahead, the harness's two display delays, a CPU / wall time)
D1T_AT_OK = re.compile(r"(?:\blookaheads?|\bdelays?|\bcadence|\bpoll(?:s|ed|ing)?|\bsampl\w+|\bstep(?:s|ped)?|\btimeouts?|\bcapped|\blimit(?:s|ed)?|\bbudgets?|\bCPU|\bwall(?: time)?)\s*$", re.I)
D1T_WINDOW = re.compile(r"\b(?:weekend|weekday|pat|pattern|heli|night|od3[sp]?|default (?:replay )?pack|named windows?|(?:this|that|the) (?:window|hour|pack|recording))\b", re.I)
# (round 7 iteration 2, Q5) the other ways to write the same offset: ANY number of >= 100 s or >= 3 min in a unit that names a window and an aircraft's event or state, also
# 't = N' / 'second N' without a unit, '+N s', 'N s in', '(N s)', 'N-M s:', 'after N s', 'N min M s' and 'frame N of the ... recording'. Not (D1T_NUM_OK): the two lookaheads
# (60 / 120 s, 'N-s lookahead'), a hole / gap / silence length, a duration ('for N s', 'within N s', 'N s long', 'an N-s wait'), a limit ('<= N s', 'up to N min'), a time counted
# from something else ('N s after', 'N min before', 'N s later'), a rate or a total ('N s per', 'N s of taxiing'), a run's or a check's own running time
# (a capital S after a number is no second: 'Cessna 172S')
D1T_NUM = re.compile(r"(?<![\w.,/])(?P<n>\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:\s*(?:-|–|—|to|\.\.|and)\s*\d[\d,]*(?:\.\d+)?)?[\s-]?(?P<u>(?-i:s)|secs?|seconds?|min|mins|minutes?)\b(?![-/²]?\d)", re.I)
D1T_BARE = re.compile(r"\b(?:t\s*=\s*|second\s+|t\+\s*)(\d{1,3}(?:,\d{3})+|\d{3,})(?!\s*(?:s|ms|kt|m|ft|%|px)\b)\b|\bframes?\s+(\d[\d,]{2,})(?:\s*(?:-|–|to)\s*\d[\d,]*)?\s+of\s+(?:the|a|its)\s+(?:[\w-]+\s+){0,2}(?:recording|probe|window|pack)\b|\bat\s+\d:[0-5]\d:[0-5]\d\b(?!\s*(?:Z|UTC|PST|PDT))", re.I)
D1T_MIN = re.compile(r"(?<![\w-])--min(?:ute)?[ =]\d+(?:\.\d+)?\b", re.I)   # (Q3) the scene minute of tools/traffic/shoot.mjs, with any pack (its default is a named window)
D1T_NUM_PRE = re.compile(r"(?:\b(?:for|within|over|every|up to|at (?:least|most)|(?:less|more|longer|shorter|farther) than|lasts?|took|takes?|holds?|waits?|stands?|stood|stands still|holes? of|gaps? of|silen(?:ce|t) (?:of|for)|lookahead(?:s)?(?: of)?|total(?:s|ling)?|spans?|limit|under|"
                         r"by|than|a|an|the|each|its|one|two|three|first|last|next|of|some|only|another|per)|[<>≤≥~≈×x±/]=?|[A-Z][A-Z0-9_]{2,}\s*=|(?:gap|GAP)\s*\(|sfo3d|\d\d:\d\dZ\s*\+)\s*(?:about\s+|~\s*)?$", re.I)
D1T_NUM_POST = re.compile(r"^\s*(?:\)?\s*)?(?:after|before|ago|past|behind|ahead|later|earlier|from (?:its|the) (?:fix|report|landing|take-off|touchdown|lift-off)|per\b|each|every|steps?|intervals?|lookaheads?|deep|long|apart|span|"
                          r"(?:recorder |polling )?(?:holes?|gaps?)|silen|otherwise|with (?:the|this|a) |of\b|waits?|holds?|stops?|dwell|horizon|budget|rule|limit|timeout|window|run\b|pack|look|old\b|spac|smooth|fade|blend|end\b|delay|total|faster|slower|more|less|shorter|longer|between)", re.I)
D1T_CLOCK_HEAD = re.compile(r'\((?:Z|UTC|PST|PDT)\)|\bscene\b|\bclock\b|\bUTC\b', re.I)
D1T_CODE_EXT = ('py', 'js', 'mjs')


def _d1t_sec(m): return int(m.group(2)) * 3600 + int(m.group(3)) * 60 + int(m.group(4) or 0)


def _d1t_hits(txt_unit, bare_ok=False):
    """-> [(offset, time / offset text, event word)] for one unit's joined text; bare_ok: a bare hh:mm:ss counts as a clock time
    (a table row under a clock header)"""
    out = []; ms0 = list(D1T_TIME.finditer(txt_unit)); ms = []
    ev_any = None
    def any_ev():
        e = D1T_EVENT.search(txt_unit) or D1T_STATE.search(txt_unit)
        return e.group(0) if e else ''
    # a time without 'Z' counts only as the first end of a range whose other end has one ('hh:mm:ss-hh:mm:ssZ'), after 'scene',
    # or (bare_ok) with seconds
    for k, m in enumerate(ms0):
        if (m.group(5) or (bare_ok and m.group(4)) or D1T_SCENE.search(txt_unit[max(0, m.start() - 24):m.start()])
                or (k + 1 < len(ms0) and ms0[k + 1].group(5) and D1T_RANGE.fullmatch(txt_unit[m.end():ms0[k + 1].start()] or 'x'))): ms.append(m)
    for k, m in enumerate(ms):
        if m.group(3) == '00' and (m.group(4) in (None, '00')): continue          # on the hour: a window / hour label
        span = None
        for a, b in ((ms[k - 1], m) if k else (None, None), (m, ms[k + 1]) if k + 1 < len(ms) else (None, None)):
            if a is None: continue
            if D1T_RANGE.fullmatch(txt_unit[a.end():b.start()] or 'x'): span = abs(_d1t_sec(b) - _d1t_sec(a)); span = min(span, 86400 - span); break
        if span is not None and span >= 300: continue                               # a run's / window's span
        if D1T_SCENE.search(txt_unit[max(0, m.start() - 24):m.start()]):            # a screenshot's scene minute: a hit when the
            if ev_any is None: ev_any = any_ev()                                    # caption / paragraph shows an aircraft's event
            if ev_any: out.append((m.start(), m.group(0), 'scene minute + ' + ev_any))   # or state
            continue
        # the sentence (or table cell) around the time
        a0 = max(txt_unit.rfind('. ', 0, m.start()), txt_unit.rfind('; ', 0, m.start()))
        b0 = [q for q in (txt_unit.find('. ', m.end()), txt_unit.find('; ', m.end())) if q >= 0]
        sent = txt_unit[a0 + 1:min(b0) if b0 else len(txt_unit)]
        e = D1T_EVENT.search(sent)
        if e: out.append((m.start(), m.group(0), e.group(0)))
    for m in D1T_OFFSET.finditer(txt_unit):                                         # an offset inside a window / run
        if ev_any is None: ev_any = any_ev()
        if ev_any: out.append((m.start(), m.group(0), 'offset + ' + ev_any))
    if D1T_WINDOW.search(txt_unit):                                                 # (round 7, N5) 'at N s' beside a window's name
        for m in D1T_AT.finditer(txt_unit):
            if m.group(1) in ('60', '120') or (float(m.group(1).replace(',', '')) < 10 and 'm' not in m.group(0).lower().split(m.group(1))[-1]): continue
            if ev_any is None: ev_any = any_ev()
            if ev_any: out.append((m.start(), m.group(0), 'seconds / minutes of a named window + ' + ev_any))
            elif not D1T_AT_OK.search(txt_unit[max(0, m.start() - 40):m.start()]): out.append((m.start(), m.group(0), 'seconds / minutes of a named window'))   # (round 8, item 5: no verb needed)
        for m in D1T_ORD.finditer(txt_unit): out.append((m.start(), m.group(0), 'a minute of a named window'))
        for m in D1T_OPEN.finditer(txt_unit): out.append((m.start(), m.group(0), 'an offset from the opening or the end of a named window'))
        seen = {o for o, _, _ in out}                                               # (iteration 2, Q5) and in any other wording
        for m in D1T_NUM.finditer(txt_unit):
            v = float(m.group('n').replace(',', '')); u = m.group('u').lower()
            if (v < 100 or m.group('n') in ('60', '120')) if u.startswith('s') else v < 3: continue
            if any(abs(o - m.start()) < 12 for o in seen) or _d1t_num_ok(txt_unit, m): continue
            if ev_any is None: ev_any = any_ev()
            if ev_any: out.append((m.start(), m.group(0), 'a number of seconds / minutes beside a named window + ' + ev_any))
        for m in D1T_BARE.finditer(txt_unit):
            if ev_any is None: ev_any = any_ev()
            if ev_any: out.append((m.start(), m.group(0), 'an instant of a named window + ' + ev_any))
    for m in D1T_MIN.finditer(txt_unit): out.append((m.start(), m.group(0), 'a render / snapshot minute as an option'))
    return out


def _d1t_num_ok(u, m):
    """a duration, limit, lookahead or hole length, or a time counted from something else (D1T_NUM above)"""
    a, b = u[max(0, m.start() - 40):m.start()], u[m.end():m.end() + 40]
    if re.fullmatch(r'[45]\d\ds', m.group(0)): return True   # HTTP status codes ('429s')
    b = re.sub(r'^\s*(?://|#|\*)\s*', ' ', b)                    # a comment that goes on in the next line
    return bool(D1T_NUM_POST.match(b) or D1T_NUM_PRE.search(a))


def _d1t_code_strings(ext, txt):
    """string literals of a .py / .js / .mjs file as units [[(line, text), ...], ...]; literals joined only by whitespace or '+'
    (one concatenated string) form one unit; f-string / template-literal expressions are dropped"""
    units = []
    if ext == 'py':
        import io, tokenize
        FS, FM, FE = (getattr(tokenize, n, -9) for n in ('FSTRING_START', 'FSTRING_MIDDLE', 'FSTRING_END'))
        cur, depth, joinable = [], 0, False
        try:
            for tk in tokenize.generate_tokens(io.StringIO(txt).readline):
                if depth:
                    if tk.type == FM: cur += [(tk.start[0] + k, s) for k, s in enumerate(tk.string.split('\n'))]
                    elif tk.type == FS: depth += 1
                    elif tk.type == FE: depth -= 1; joinable = depth == 0
                    continue
                if tk.type == tokenize.STRING:
                    m = re.match(r'^[A-Za-z]{0,3}(\'\'\'|"""|\'|")(.*)\1$', tk.string, re.S)
                    body = m.group(2) if m else tk.string
                    if not joinable and cur: units.append(cur); cur = []
                    cur += [(tk.start[0] + k, s) for k, s in enumerate(body.split('\n'))]; joinable = True
                elif tk.type == FS:
                    if not joinable and cur: units.append(cur); cur = []
                    depth = 1
                elif tk.type in (tokenize.NL, tokenize.NEWLINE, tokenize.COMMENT) or (tk.type == tokenize.OP and tk.string == '+'):
                    if tk.type == tokenize.NEWLINE: joinable = False
                else: joinable = False
        except (tokenize.TokenError, IndentationError, SyntaxError): pass
        if cur: units.append(cur)
        return units
    i, n, ln = 0, len(txt), 1
    cur, last_close, prev = [], -1, ''   # prev: the last significant character outside literals (regex-literal context)
    while i < n:
        ch = txt[i]
        if ch == '\n': ln += 1; i += 1; continue
        if ch in ' \t\r': i += 1; continue
        if txt.startswith('//', i):
            e = txt.find('\n', i); i = n if e < 0 else e; continue
        if txt.startswith('/*', i):
            e = txt.find('*/', i + 2); e = n if e < 0 else e + 2; ln += txt.count('\n', i, e); i = e; continue
        if ch == '/' and (not prev or prev in '(,=:[!&|?{};+-*%<>~^'):     # a regex literal: skip it (same line)
            j, cls = i + 1, False
            while j < n and txt[j] != '\n':
                c = txt[j]
                if c == '\\': j += 2; continue
                if c == '[': cls = True
                elif c == ']': cls = False
                elif c == '/' and not cls: break
                j += 1
            i = j + 1; prev = 'r'; continue
        if ch in '\'"`':
            q, j, buf, pieces = ch, i + 1, [], []
            while j < n:
                c = txt[j]
                if c == '\\':
                    if j + 1 < n and txt[j + 1] == '\n': pieces.append((ln, ''.join(buf))); buf = []; ln += 1
                    else: buf.append(txt[j:j + 2])
                    j += 2; continue
                if c == q: break
                if c == '\n':
                    if q != '`': break                                   # unterminated: stop at the line end
                    pieces.append((ln, ''.join(buf))); buf = []; ln += 1; j += 1; continue
                if q == '`' and txt.startswith('${', j):                 # a template expression: dropped (nesting by braces)
                    d, j = 1, j + 2
                    while j < n and d:
                        if txt[j] == '{': d += 1
                        elif txt[j] == '}': d -= 1
                        elif txt[j] == '\n': ln += 1
                        j += 1
                    buf.append(' '); continue
                buf.append(c); j += 1
            pieces.append((ln, ''.join(buf)))
            if cur and last_close >= 0 and re.fullmatch(r'[\s+]*', txt[last_close:i]): cur += pieces
            else:
                if cur: units.append(cur)
                cur = pieces
            last_close = j + 1; i = j + 1; prev = 'q'; continue
        prev = ch; i += 1
    if cur: units.append(cur)
    return units


def _d1t_scan(rel_, txt):
    """-> [(file, line, time or offset text, event word)] for one committed text file"""
    hits = []; nu = 0
    ext = rel_.rsplit('.', 1)[-1].lower(); L = txt.split('\n'); md = ext == 'md'
    head = {}   # markdown table line -> its header row (bare clock times under a clock header)
    if md:
        h0 = None
        for i, l in enumerate(L):
            if l.lstrip().startswith('|'):
                if h0 is None: h0 = l
                head[i + 1] = h0
            else: h0 = None
    # markdown paragraphs / list items are checked with their parent items (an offset in a parent, the events in a sub-item)
    units = [(lines, ctx if md else None) for lines, ctx, _ in _d1w_units(rel_, txt, {})]
    if ext in D1T_CODE_EXT and (D1T_TIME.search(txt) or D1T_OFFSET.search(txt) or D1T_AT.search(txt) or D1T_OPEN.search(txt)):   # string literals (only files with a candidate)
        units += [(u, None) for u in _d1t_code_strings(ext, txt) if any(D1T_TIME.search(s) or D1T_OFFSET.search(s) or D1T_AT.search(s) or D1T_OPEN.search(s) for _, s in u)]
    done = set()   # markdown table rows already checked (one unit per cell)
    for lines, ctx in units:
        nu += 1
        if md and len(lines) == 1 and L[lines[0][0] - 1].lstrip().startswith('|'):   # a table cell: checked with its whole row
            ln = lines[0][0]
            if ln in done: continue
            done.add(ln); rows = [(ln, L[ln - 1])]; bare = bool(D1T_CLOCK_HEAD.search(head.get(ln, ''))); ctx = None
        else: rows = lines; bare = False; ctx = ctx if ctx and ctx.startswith(' '.join(x for _, x in rows)) else None
        chunks = [rows] if sum(len(x) + 1 for _, x in rows) <= 20000 else [[r] for r in rows]   # a huge unit (data): per string
        for ch in chunks:
            for off, tt, ev in _d1t_hits(ctx if ctx and ch is rows else ' '.join(x for _, x in ch), bare):
                lnh = next((l2 for l2, x in ch if tt in x), ch[0][0]); hits.append((rel_, lnh, tt, ev))
    return hits, nu


def _d1t_synthetic():
    """an instant (UTC, datetime) inside no recorded hour: the hour before the first hour of the rec_pack recording (or 1 Nov 2026,
    before the recording, without the local pack), at minute 37 s 41 - the planted cases' times are built from it"""
    import datetime as _dt
    pack = os.path.join(os.path.dirname(HWD), 'sfo3d', 'refs', 'cache', 'rec_pack')
    try: stems = sorted(re.findall(r'_(\d{8}_\d\d)\.jsonl', ' '.join(os.listdir(pack))))
    except OSError: stems = []
    t = _dt.datetime(2026, 11, 1, 3) if not stems else _dt.datetime.strptime(stems[0], '%Y%m%d_%H') - _dt.timedelta(hours=1)
    have = set(stems)
    while t.strftime('%Y%m%d_%H') in have: t -= _dt.timedelta(hours=1)
    return t.replace(minute=37, second=41)


def d1_event_times():
    import datetime as _dt
    root = os.path.dirname(HWD)
    allf = sorted(_git_files('hwd3d'))
    hits = []; nf = 0; nu = 0; t = _d1t_synthetic(); o1, o2 = _d1t_plant_offsets(t)
    for f in allf:
        rel_ = os.path.relpath(os.path.join(root, f), HWD)
        if rel_.rsplit('.', 1)[-1].lower() not in D1W_TEXT_EXT or rel_.startswith('out/'): continue
        try: txt = open(os.path.join(HWD, rel_), encoding='utf-8').read()
        except (OSError, UnicodeDecodeError): continue
        nf += 1; h_, n_ = _d1t_scan(rel_, txt); hits += h_; nu += n_
    hits = sorted(set(hits))
    # planted cases, built at run time from an instant outside every recorded hour: event times, scene minutes with an
    # aircraft's state and pinning offsets must be found (also in .py / .js / .mjs string literals); window labels, run spans,
    # build stamps and a scene minute without an aircraft must not
    p = t - _dt.timedelta(hours=8)
    iso, d = t.strftime('%Y-%m-%dT%H:%M:%S'), t.strftime('%Y-%m-%d')
    hms, hm, hm2 = t.strftime('%H:%M:%S'), t.strftime('%H:%M'), (t + _dt.timedelta(seconds=6)).strftime('%H:%M:%S')
    phm, run1 = p.strftime('%H:%M'), (t + _dt.timedelta(minutes=14)).strftime('%H:%M:%S')
    n1 = o2 * 60 + o1 + 100
    plant = [('hit', 'p.md', 'At %s-%sZ a twin taxiing to 10L crossed a helicopter.' % (hms, hm2)),
             ('hit', 'p.md', 'first heard at %sZ climbing out of 10R' % hms),
             ('hit', 'p.md', '| case | %sZ | taxied to the wash rack |' % hm),
             ('hit', 'p.md', 'a twin taxied to 10L at %s PST' % phm),
             ('hit', 'p.md', 'statistics sheet (scene %s PST): 10L: 2 departures, 1 go-around' % phm),
             ('hit', 'p.json', json.dumps({'x.jpg': {'caption': 'a twin on final 10R at 300 ft AGL, 95 kt. Window Q, scene %s PST, phone.' % phm}}, indent=1)),
             ('hit', 'p.md', "a twin taxied to 10L in the pack's last %s" % 'few minutes'),
             ('hit', 'p.md', 'a twin held short at the wash rack (snapshot %d min into the window)' % o1),
             ('hit', 'p.md', 'render (pattern replay at %d min): a twin climbing out of 10R, a gyroplane on the ramp' % o2),
             ('hit', 'p.md', '- **Renders**: `grid.png` (one replay at %d min).\n  - It shows: a twin holding short of 10L; a single on final 10R\n' % o2),
             ('hit', 'p.md', '| Scene (Z) | Phases |\n|---|---|\n| %s | taxi 3 · parked 2 |\n' % hms),
             # (round 7, N5) 'at N s' / 'at N min' beside a window's name (numbers of no real offset: o1 / o2 above)
             ('hit', 'p.md', 'A twin taxied to 10L (weekend, at %d s)' % (o1 * 60 + o2)),
             ('hit', 'p.md', '- pat window: at %d min a twin held short of 10R' % o2),
             ('hit', 'p.md', '| night | a twin | lift-off at %d-%d s, late |' % (o2, o2 + 3)),
             ('hit', 'p.js', "// (od3s: a twin on final 10R at t = %d s turned back)\n" % (o1 * 60 + o2)),
             # (round 7 iteration 2, Q3 / Q5) the other ways to write it: a bare number in brackets, before a colon, after 't =', '+', 'second', 'around', 'after', 'from ... to', 'into it',
             # a frame of the recording, h:mm:ss, a render's minute option; and what stays allowed: lookaheads, hole lengths, durations, limits, times after an event
             ('hit', 'p.md', 'weekend: a twin lands on 10L (%d s)' % n1), ('hit', 'p.md', 'weekend %d s: a twin touches down' % n1), ('hit', 'p.md', 'heli, %d-%d s: a twin turns off 10L' % (n1, n1 + 13)),
             ('hit', 'p.md', 'In the weekend window a twin touches down %d s in.' % n1), ('hit', 'p.md', 'In the weekend window a twin touches down after %d s.' % n1), ('hit', 'p.md', 'weekend, t = %d: a twin lifts off' % n1),
             ('hit', 'p.md', 'pat t=%d s a twin lifts off' % n1), ('hit', 'p.md', 'night: lift-off of a twin, %d min %d s' % (o2, o1)), ('hit', 'p.md', 'weekend: a twin lifts off %d minutes into it' % o2),
             ('hit', 'p.md', 'weekend: a twin rolls out; frame %d of the 10-Hz recording' % (n1 * 10)), ('hit', 'p.md', 'weekend: a twin turns off at second %d' % n1), ('hit', 'p.md', 'weekday at 1:%02d:%02d a twin lifts off' % (o2 - 60, o1 - 60)),
             ('hit', 'p.md', 'weekend, from %d s to %d s, a twin taxis' % (n1, n1 + 13)), ('hit', 'p.md', 'weekend, around %d s: a twin taxis' % n1), ('hit', 'p.md', 'od3p: a twin touches down at +%d s' % n1),
             ('hit', 'p.md', 'renders: `node tools/traffic/shoot.mjs --min %d --phone`' % o2), ('clean', 'p.md', 'renders: `node tools/traffic/shoot.mjs --min <min> --phone`'),
             ('clean', 'p.md', 'Weekend, a twin parked for %d s, then taxied; the 120-s lookahead; a recorder hole of %d s.' % (n1, n1)), ('clean', 'p.md', 'Weekend: a twin takes off <= %d s after its last report, or %d s later.' % (n1, n1)),
             ('clean', 'p.md', 'Weekend, a twin: lift-off, the gear up at %d s after it.' % o1),
             ('clean', 'p.md', 'heli: a parked twin, model %dS' % n1),   # a type's letter, not seconds
             ('clean', 'p.md', 'heli and night windows, take-offs: at 60 s the same as at 120 s.'),
             ('clean', 'p.md', 'Weekend, a twin takes off; the plan is sampled at %d s steps.' % (o2 + 10)),
             ('clean', 'p.md', 'Weekend, a twin takes off; a wait fitted at %d.5 s.' % min(o1, 8)),
             ('clean', 'p.md', '| Scene (Z) | Phases |\n|---|---|\n| total | taxi 3 · parked 2 |\n| %s | pattern 1 |\n' % hms),   # rows apart
             # (round 8, item 5) without a verb of the list, or with none at all; an offset from the opening or the end of the window; an ordinal minute; and the durations and lookaheads that stay allowed
             ('hit', 'p.md', 'A twin lifts off 10R %d seconds after the window opens (weekend).' % n1), ('hit', 'p.md', 'The twin is on 10R %d s after the window opened.' % n1), ('hit', 'p.md', 'weekend: a twin departs 10R at %d s' % n1),
             ('hit', 'p.md', 'weekend: the twin vacates 10R at %d s' % n1), ('hit', 'p.md', 'pat: the twin stops at %d s' % n1), ('hit', 'p.md', 'heli: the twin turns back at %d s' % n1), ('hit', 'p.md', 'night: look at the twin at %d s' % n1),
             ('hit', 'p.md', 'weekday: the twin, worst place at %d min' % o2), ('hit', 'p.md', 'The twin is gone %d s before the weekend window closes.' % n1), ('hit', 'p.md', 'od3s: the twin %d s from the start of the pack' % n1),
             ('hit', 'p.md', 'weekend: the twin and its shadow in the %dth minute' % o2), ('hit', 'p.js', '// (pat: see the twin at %d s)\nx = 1;\n' % n1),
             ('clean', 'p.md', 'The weekend window, run with a lookahead at %d s, then at 60 s.' % n1), ('clean', 'p.md', 'pat and heli: display delay at %d s.' % n1), ('clean', 'p.md', 'Weekend: a still run of %d s, a hole of %d s, a wait for %d s.' % (n1, n1, n1)),
             ('clean', 'p.md', 'The weekend window opens; the harness needs %d s of CPU for it.' % n1), ('clean', 'p.md', 'Weekend, night: what is drawn in the first minute.'),
             ('hit', 'p.py', "PLANT = ('hit', 'At %sZ a twin took off from 10R')\n" % hms),
             ('hit', 'p.js', "const s = 'a twin ' +\n  'took off from 10R at %sZ';\n" % hms),
             ('hit', 'p.mjs', "const s = `a twin ${x}\n  took off from 10R at %sZ`;\nconst r = /'/;\n" % hms),
             ('clean', 'p.md', 'Window Q, %s %s:00Z, pattern work: 5 touch-and-goes.' % (d, t.strftime('%H'))),
             ('clean', 'p.md', 'the run %s -> %sZ (desktop); 3 landings' % (hms, run1)),
             ('clean', 'p.md', 'current build %sZ, sha256 49242e41' % iso),
             ('clean', 'p.md', 'dusk still (--t=%sZ): wing landing-light glare' % iso),
             ('clean', 'p.md', 'ATC sheet (scene %s PST): tower open at the scene time, CTAF 120.2' % phm),
             ('clean', 'p.md', '| Run | Scene span (Z) | Events |\n|---|---|---|\n| a | %s → %s | 3 landings |\n' % (hms, run1)),
             ('clean', 'p.js', "const BUILD = '%sZ';  // build stamp\n" % iso),
             ('clean', 'p.py', "STAMP = '%sZ'   # the build\n" % iso)]
    bad = [i for i, (w, f, x) in enumerate(plant) if bool(_d1t_scan(f, x)[0]) != (w == 'hit')]
    say('   D1 event times: %d committed text files (%d units, incl. string literals of .py / .js / .mjs) scanned; planted cases %d (times from an instant outside every recorded hour, offsets %d / %d min, longer than any one-hour window; east-flow runways 10L/R, which no recorded hour used), wrongly classified %d %s; event times, scene minutes or offsets next to an aircraft event: %d - hard' % (nf, nu, len(plant), o1, o2, len(bad), bad, len(hits)))
    for h in hits: say('   D1 event time HIT %s:%d  %s  (%s)' % h)
    return ['%s:%d' % (h[0], h[1]) for h in hits] + (['D1 event-time planted cases: %d wrong' % len(bad)] if bad else [])


# (round 7 iteration 2, Q4) no committed text points from D1 / privacy wording into the repository's past: a commit id - or words about the pushed / earlier state together with a file
# name - in the same paragraph (list item with its parents, table row, JSON entry, comment block) as such wording. The fork base is no such pointer. (Iteration 3, Q3: this file too - all of
# it is about D1, so every comment and every string of it counts; exempt are only the D1H_ patterns and the planted cases of d1_history_pointers)
D1H_WORD = re.compile(r"\bD1\b|\bprivacy\b|\bLADD\b|\bPIA\b|\b(?:aircraft|ADS-B)[\w -]{0,20} identit(?:y|ies)\b|\bunmasked\b|\bclock times?\b|\bscene minutes?\b", re.I)
D1H_ID = re.compile(r"(?<![0-9a-zA-Z_.#/-])(?=[0-9a-f]*[0-9])(?=[0-9a-f]*[a-f])[0-9a-f]{7,40}(?![0-9a-zA-Z_-])")
D1H_HIST = re.compile(r"\b(?:(?:pushed|git|branch(?:'s)?|repository(?:'s)?|commit)\s+(?:history|log)|(?:pushed|earlier|old)\s+(?:commits?|checkpoints?|HEAD|tip)|in\s+the\s+(?:pushed\s+)?history|git\s+(?:show|log))\b", re.I)
D1H_FILE = re.compile(r"[\w./{}*-]+\.(?:md|py|m?js|json|jpe?g|png|html|css)\b")
D1H_ALLOW = {'a967f9b'}   # sfo3d @ a967f9b: the fork base named in every fork note


def _d1h_hits(rel_, txt, commits):
    """-> [(file, line, text)]; commits: the repository's full commit ids (a hex word that is none of them - a file's sha1 - is no pointer)"""
    hits = []; md = rel_.endswith('.md'); L = txt.split('\n'); done = set()
    for lines, ctx, _ in _d1w_units(rel_, txt, {}):
        if md and len(lines) == 1 and L[lines[0][0] - 1].lstrip().startswith('|'):
            if lines[0][0] in done: continue
            done.add(lines[0][0]); lines = [(lines[0][0], L[lines[0][0] - 1])]; ctx = lines[0][1]
        u = ctx if md and ctx else ' '.join(x for _, x in lines)
        if not D1H_WORD.search(u): continue
        for n, x in lines:
            for m in D1H_ID.finditer(x):
                if m.group(0)[:7] not in D1H_ALLOW and any(c.startswith(m.group(0)) for c in commits): hits.append((rel_, n, m.group(0)))
        own = ' '.join(x for _, x in lines); h = D1H_HIST.search(own)
        if h and D1H_FILE.search(own): hits.append((rel_, lines[0][0], h.group(0)))
    return hits


def _d1h_self(txt, commits):
    """the same rule for this file: -> [(file, line, text)] of every comment and string literal that speaks of the repository's past or names a commit of it, but for the
    assignments to D1H_* and to `plant` in d1_history_pointers"""
    import ast, io, tokenize
    skip = set(); T = ast.parse(txt)
    for q in ast.walk(T):
        body = q.body if isinstance(q, ast.FunctionDef) and q.name == 'd1_history_pointers' else q.body if isinstance(q, ast.Module) else []
        for a in body:
            if isinstance(a, ast.Assign) and any(isinstance(n, ast.Name) and (n.id.startswith('D1H_') if q is T else n.id == 'plant') for t in a.targets for n in ast.walk(t)): skip.update(range(a.lineno, a.end_lineno + 1))
    past = re.compile(D1H_HIST.pattern + r"|\b(?:docs?|files?|repo)(?:'s?|s')?\s+history\b|\bhistory\s+(?:still\s+)?(?:holds?|held|has|had)\b", re.I); hits = []
    for tk in tokenize.generate_tokens(io.StringIO(txt).readline):
        if tk.type not in (tokenize.COMMENT, tokenize.STRING): continue
        for i, l in enumerate(tk.string.split('\n')):
            if tk.start[0] + i in skip: continue
            hits += [('tools/check_airport.py', tk.start[0] + i, m.group(0)) for m in past.finditer(l)]
            hits += [('tools/check_airport.py', tk.start[0] + i, m.group(0)) for m in D1H_ID.finditer(l) if m.group(0)[:7] not in D1H_ALLOW and any(c.startswith(m.group(0)) for c in commits)]
    for q in ast.walk(T):   # a git call that reads the patches or the files of earlier versions
        if isinstance(q, (ast.List, ast.Tuple)):
            w = [e.value for e in q.elts if isinstance(e, ast.Constant) and isinstance(e.value, str)]
            if w[:1] == ['git'] and ({'show', 'cat-file', 'grep'} & set(w) or ('log' in w and {'-p', '-u', '--patch', '-S', '-G'} & set(w))): hits.append(('tools/check_airport.py', q.lineno, 'git call that reads earlier versions'))
    return hits


def d1_history_pointers():
    root = os.path.dirname(HWD); hits = []; nf = 0
    r = subprocess.run(['git', '-C', root, 'log', '--all', '--format=%H'], capture_output=True, text=True); commits = set(r.stdout.split()) if r.returncode == 0 else set()
    for f in sorted(_git_files('hwd3d')):
        rel_ = os.path.relpath(os.path.join(root, f), HWD)
        if rel_.rsplit('.', 1)[-1].lower() not in D1W_TEXT_EXT or rel_.startswith('out/'): continue
        try: txt = open(os.path.join(HWD, rel_), encoding='utf-8').read()
        except (OSError, UnicodeDecodeError): continue
        nf += 1; hits += _d1h_self(txt, commits) if rel_ == 'tools/check_airport.py' else _d1h_hits(rel_, txt, commits)
    fake = 'c0ffee1' + '0' * 33; C = {fake}   # planted cases with a commit id of no repository
    plant = [('hit', 'The clock times (D1) were still in `docs/x.md` of c0ffee1.'), ('hit', '| G1 (D1) | two cases | fixed; old plants in c0ffee1 |'), ('hit', '- D1 material:\n  - images up to c0ffee1\n'),
             ('hit', 'D1: the pushed history still holds the old `docs/x.md`.'), ('hit', 'Privacy: `git show` of an old checkpoint gives `a.json` unmasked.'),
             ('clean', 'D1: the owner has the list; nothing was rewritten.'), ('clean', '**Before** = the engine of commit c0ffee1 under this harness.'), ('clean', 'D1 clean; `traffic.js` 0ef12d61867a.'), ('clean', 'Forked from sfo3d @ a967f9b; identity is never committed (D1).')]
    bad = [i for i, (w, x) in enumerate(plant) if bool(_d1h_hits('p.md', x + '\n', C)) != (w == 'hit')]
    own = [('hit', "# the numbers %s holds\nx = 1\n" % ('git ' + 'history')), ('hit', "def f():\n    '''read from the docs' %s'''\n" % 'history'), ('hit', "say('removed in c0ffee1')\n"), ('clean', "r = run(['git', 'log', '--all'])   # the commit list\n"), ('hit', "r = run(['git', 'log', '-p', '--', 'docs'])\n"), ('hit', "r = run(['git', 'show', ref])\n"), ('clean', "D1H_HIST = '%s'\n" % ('git ' + 'log'))]
    bad += ['own %d' % i for i, (w, x) in enumerate(own) if bool(_d1h_self(x, C)) != (w == 'hit')]
    say('   D1 pointers: %d committed text files, this one included; a commit id or the repository\'s past next to D1 / privacy wording: %d; planted cases %d, wrongly classified %d %s - hard' % (nf, len(hits), len(plant) + len(own), len(bad), bad))
    for h in hits: say('   D1 pointer HIT %s:%d  %s' % h)
    return ['%s:%d' % h[:2] for h in hits] + (['D1 pointer planted cases: %d wrong' % len(bad)] if bad else []) + ([] if commits else ['no commit list'])


def _d1t_plant_offsets(t):
    """(o1, o2): the two planted offsets (minutes), synthetic: both over 60, which no one-hour window can contain, so no plant repeats a real offset"""
    return 61 + t.second // 10, 71 + t.minute // 4


def pave_path(x, z, FE, res=1.0):
    """shortest path (m) from an open OSM taxiway / taxilane centreline (+1 m) to (x, z) over OSM pavement (aprons and
    taxi-line buffers of build_airport.PAVE_TWY) around OSM buildings / hangars (+1 m): Dijkstra on an 8-neighbour 1 m grid
    (scipy.sparse.csgraph); an implementation independent of build_airport.taxi_path; None if not reachable within 100 m"""
    from shapely import contains_xy
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import dijkstra
    is_open = lambda w: w.get('status', 'open') == 'open' and not w['tags'].get('abandoned') and not w['tags'].get('disused')
    lines = unary_union([LineString(w['w']) for k in ('taxiway', 'taxilane') for w in FE[k] if is_open(w)])
    pav = unary_union([Polygon(a['w']).buffer(0) for a in FE['apron']] + [LineString(w['w']).buffer(B.PAVE_TWY) for k in ('taxiway', 'taxilane') for w in FE[k] if is_open(w)])
    bld = unary_union([Polygon(h['w']).buffer(1.0) for h in FE['hangar']] + [Polygon(b['w']).buffer(1.0) for b in FE['building'] + FE['control_tower'] if len(b.get('w', [])) > 3])
    R = 100.0; xs = np.arange(x - R, x + R + 1e-9, res); zs = np.arange(z - R, z + R + 1e-9, res); X, Z = np.meshgrid(xs, zs)
    m = contains_xy(pav, X, Z) & ~contains_xy(bld, X, Z); src = contains_xy(lines.buffer(1.0), X, Z) & m
    ny, nx = m.shape; idx = np.arange(ny * nx).reshape(ny, nx); rows_, cols_, w_ = [], [], []
    for dy, dx in ((0, 1), (1, 0), (1, 1), (1, -1)):
        x0, x1 = (0, nx - dx) if dx >= 0 else (-dx, nx)
        a = idx[0:ny - dy, x0:x1]; b = idx[dy:ny, x0 + dx:x1 + dx]
        ok = m.ravel()[a.ravel()] & m.ravel()[b.ravel()]
        rows_.append(a.ravel()[ok]); cols_.append(b.ravel()[ok]); w_.append(np.full(ok.sum(), math.hypot(dx, dy) * res))
    G = coo_matrix((np.concatenate(w_), (np.concatenate(rows_), np.concatenate(cols_))), shape=(ny * nx, ny * nx)).tocsr()
    sidx = idx[src]
    if not len(sidx): return None
    i, j = int(round((z - zs[0]) / res)), int(round((x - xs[0]) / res))
    d = dijkstra(G, directed=False, indices=[idx[i, j]], limit=R)[0]
    v = float(d[sidx].min())
    return None if not np.isfinite(v) else v


def _disp(osm_pts, built_pts, step=2.0):
    """lateral displacement of a built line from its OSM line, every step m along the OSM line (intersection of the
    OSM normal with the built line within +-8 m; nan where there is none)"""
    O = B.densify(osm_pts, step); SO = B.arclen(O); TO = B.tangents(O); fin = LineString(built_pts)
    so = np.arange(0.0, SO[-1] + 1e-9, step); dl = []
    for s_ in so:
        p_ = np.array([np.interp(s_, SO, O[:, 0]), np.interp(s_, SO, O[:, 1])]); t_ = np.array([np.interp(s_, SO, TO[:, 0]), np.interp(s_, SO, TO[:, 1])]); t_ /= np.hypot(*t_)
        n_ = np.array([-t_[1], t_[0]]); hit = LineString([tuple(p_ - 8 * n_), tuple(p_ + 8 * n_)]).intersection(fin)
        pts_ = [np.array(g.coords[0]) for g in getattr(hit, 'geoms', [hit]) if not g.is_empty and g.geom_type == 'Point']
        dl.append(min((float(np.dot(q_ - p_, n_)) for q_ in pts_), key=abs) if pts_ else np.nan)
    return so, np.array(dl)


def paint_check(D, FE):
    """check 3, NAIP paint per way (see the module docstring); returns the hard failures"""
    hard = []
    # NAIP paint on the final geometry (round-1 re-check: the review build's E was a zig-zag that a 50 m section test
    # passed; round-2 re-check: junction tapers were exempt). Ridges are re-measured with build_airport.ridge_scan at
    # stations shifted by PAINT_PHASE from the build's, on the final line and (for changed ways) on the OSM line.
    N24p = Naip('2024'); hp = [(h['x'], h['z']) for h in D['holds']]
    osm_w = {w['osm']['id']: w for k in ('taxiway', 'taxilane') for w in FE[k]}
    moved_bad = []; unrec = []; worse = []; kinks = []; zig = []; n_win = 0; n_moved = 0; n_adj = 0; n_rec = 0; nways = 0; kmax = []; zmax = []
    def wins_of(P_):
        S_ = B.arclen(P_); T_ = B.tangents(P_)
        ss, fo = B.ridge_scan(N24p, P_, S_, T_, hp, phase=PAINT_PHASE)
        return B.off_windows(ss, fo, win=PAINT_WIN_M, nmin=PAINT_WIN_N, med_min=PAINT_OFF_M, iqr_max=PAINT_IQR_M)
    for w in D['taxiways'] + D['taxilanes']:
        if w['status'] != 'open': continue
        P_ = B.densify(w['pts'], 2.0); S_ = B.arclen(P_)
        if S_[-1] < 8.0: continue
        nways += 1; oid = int(w['id'].split('/')[-1]); O_ = osm_w[oid]['w']
        moved = bool(w['evidence']['naip_paint'].get('snapped_len_m')); n_moved += moved
        so, dl = _disp(O_, w['pts'])
        changed = moved or bool(np.nanmax(np.abs(dl)) > 0.05) if np.isfinite(dl).any() else moved
        adjusted = changed and not moved; n_adj += adjusted
        wins = wins_of(P_); n_win += len(wins)
        if wins and moved: moved_bad.append((w['id'], w['ref'], [(q['s0_m'], q['n'], q['median_m']) for q in wins]))
        elif wins and not w.get('paint_offset_unsnapped'): unrec.append((w['id'], w['ref'], [(q['s0_m'], q['n'], q['median_m']) for q in wins]))
        elif wins: n_rec += 1
        if adjusted and wins:   # a junction attachment must not take a way off its paint: compare with the OSM line
            wo = wins_of(B.densify(O_, 2.0))
            for q in wins:
                pre = [r for r in wo if abs(r['s0_m'] - q['s0_m']) <= PAINT_WIN_M / 2 and abs(r['median_m']) >= abs(q['median_m']) - 0.3]
                if not pre: worse.append((w['id'], q['s0_m'], q['median_m'], [(r['s0_m'], r['median_m']) for r in wo]))
        if not changed: continue
        # (b1) zig-zag, everywhere (no exemption): the displacement from the OSM line returns towards the old position
        #      and leaves it again - a local extremum deeper than KINK_M against both neighbours KINK_H m away
        h = int(round(KINK_H / 2.0)); zw = 0.0; zat = None
        for i in range(h, len(so) - h):
            a_, b_, c_ = dl[i - h], dl[i], dl[i + h]
            if not np.isfinite([a_, b_, c_]).all(): continue
            dep = min(abs(b_ - a_), abs(b_ - c_)) if (b_ - a_) * (b_ - c_) > 0 else 0.0
            if dep > zw: zw, zat = dep, so[i]
        zmax.append((w['id'], w['ref'], round(float(zw), 2)))
        if zw > KINK_M: zig.append((w['id'], w['ref'], round(float(zw), 2), r1(zat)))
        # (b2) lateral kinks of a moved way: second difference over +-KINK_H m outside its recorded junction tapers
        if moved:
            L_ = so[-1]; tz = []
            for j in w['evidence']['naip_paint'].get('junctions', []):
                if j['role'] == 'end' and j.get('taper_m'):
                    tz.append((0.0, j['taper_m']) if j['s_m'] < 1.0 else (L_ - j['taper_m'], L_))
            worst = 0.0
            for i in range(h, len(so) - h):
                if any(a0 - KINK_H < so[i] < a1 + KINK_H for a0, a1 in tz): continue
                v = abs(dl[i + h] - 2 * dl[i] + dl[i - h])
                if np.isfinite(v): worst = max(worst, float(v))
            kmax.append((w['id'], w['ref'], round(worst, 2)))
            if worst > KINK_M: kinks.append((w['id'], w['ref'], round(worst, 2)))
    say('   NAIP 2024 yellow ridges re-measured on the final geometry of %d open ways (stations every %.0f m from s = %.1f m; build_airport.ridge_scan): %d-m windows (step %.0f m) with >= %d ridges, |median| > %.1f m and IQR <= %.1f m = off the paint' % (
        nways, B.FAINT_STEP, PAINT_PHASE, PAINT_WIN_M, PAINT_WIN_M / 2, PAINT_WIN_N, PAINT_OFF_M, PAINT_IQR_M))
    say('   moved ways: %d; off-paint windows anywhere on them (junction tapers included): %d %s' % (n_moved, len(moved_bad), moved_bad))
    say('   ways changed only by a junction attachment: %d; off-paint windows the attachment made (no window at least as far off on the OSM line): %d %s' % (n_adj, len(worse), worse))
    say('   zig-zag (displacement from the OSM line a local extremum > %.2f m deeper than both points %.0f m away; every changed way, no exemption): largest %s; failing: %d %s' % (
        KINK_M, KINK_H, sorted(zmax, key=lambda t: -t[2])[:5], len(zig), zig))
    say('   moved ways: largest lateral second difference of the move over %.0f m (outside the recorded junction tapers) %s; above %.2f m: %d %s' % (KINK_H, kmax, KINK_M, len(kinks), kinks))
    say('   unchanged / attached ways with off-paint windows: %d, all recorded as paint_offset_unsnapped: %s %s' % (n_rec + len(unrec), 'yes' if not unrec else 'NO', unrec))
    if moved_bad: hard.append('moved taxiway off its paint')
    if worse: hard.append('junction attachment off the paint')
    if zig: hard.append('taxiway zig-zag')
    if kinks: hard.append('lateral kink in a moved taxiway')
    if unrec: hard.append('unrecorded paint offset')
    return hard


def topology_check(D, FE):
    """check 3, taxi network topology (round-2 re-check: whole-way moves had left 22 joins without a shared vertex).
    (a) every OSM vertex shared by two or more taxiway / taxilane ways (or closing a closed way) is ONE vertex in the
    data: every member way has a vertex there, all identical (to 0.015 m), within TOPO_NODE_M of the OSM node;
    (b) built ways that touch or cross do so only at a shared vertex, unless their OSM ways already cross without one.
    Returns the hard failures."""
    hard = []
    built = {int(w['id'].split('/')[-1]): w['pts'] for w in D['taxiways'] + D['taxilanes']}
    osm = {w['osm']['id']: w['w'] for k in ('taxiway', 'taxilane') for w in FE[k] if w['osm']['id'] in built}
    nodes = {}
    for o in sorted(osm):
        for i, p in enumerate(osm[o]): nodes.setdefault((p[0], p[1]), []).append((o, i))
    nodes = {k: v for k, v in nodes.items() if len(v) >= 2}
    bad = []; shifts = []; forks = []
    def odir(o, i):
        W_ = np.asarray(osm[o], float); j = i + 1 if i < len(W_) - 1 else i - 1; v = W_[j] - W_[i]; return v / max(1e-9, np.hypot(*v))
    def fork_ok(k, mem):
        # a shallow fork (build_airport J_FORK_*): two OSM ways, one ending on the other's interior at < FORK_DEG; the ending
        # way's built end is a vertex of the other's built line within FORK_M of the OSM node
        if len(mem) != 2: return None
        (a, ia), (b, ib) = mem
        for (o, i), (t, it) in (((a, ia), (b, ib)), ((b, ib), (a, ia))):
            if i not in (0, len(osm[o]) - 1) or it in (0, len(osm[t]) - 1): continue
            ang = math.degrees(math.acos(min(1.0, abs(float(odir(o, i) @ odir(t, it))))))
            e_ = built[o][0] if i == 0 else built[o][-1]; T_ = np.array(built[t])
            on = float(np.min(np.hypot(T_[:, 0] - e_[0], T_[:, 1] - e_[1]))); dk = math.hypot(e_[0] - k[0], e_[1] - k[1])
            if ang < FORK_DEG and on <= 0.015 and dk <= FORK_M: return (k, o, t, r1(ang), r1(dk))
        return None
    for k, mem in sorted(nodes.items()):
        cand = None; ok = True
        for o, _ in mem:
            P = np.array(built[o]); d = np.hypot(P[:, 0] - k[0], P[:, 1] - k[1])
            vs = P[d <= TOPO_NODE_M]
            if not len(vs): ok = False; break
            if cand is None: cand = [tuple(v) for v in vs]
            else: cand = [c for c in cand if np.min(np.hypot(vs[:, 0] - c[0], vs[:, 1] - c[1])) <= 0.015]
        if not ok or not cand:
            fk = fork_ok(k, mem)
            if fk: forks.append(fk); continue
            gap = max(LineString(built[a]).distance(LineString(built[b])) for (a, _) in mem for (b, _) in mem if a != b) if len({o for o, _ in mem}) > 1 else None
            bad.append((k, sorted({o for o, _ in mem}), r1(gap) if gap is not None else None))
        else:
            shifts.append(min(math.hypot(c[0] - k[0], c[1] - k[1]) for c in cand))
    say('   network: %d OSM junction vertices (shared by two or more taxiway / taxilane ways); one shared vertex in the data within %.0f m of the OSM node: %d; NOT shared: %d (%d of them with a gap > 0.05 m between the ways) %s' % (
        len(nodes), TOPO_NODE_M, len(shifts), len(bad), sum(1 for b_ in bad if b_[2] is not None and b_[2] > 0.05), bad[:12]))
    say('   shift of the shared vertices from their OSM node: max %.2f m, %d moved by > 0.05 m' % (max(shifts or [0]), sum(1 for v in shifts if v > 0.05)))
    say('   shallow forks (a way ending on another at < %.0f deg in OSM; its built end is a vertex of the other within %.0f m of the OSM node): %d %s' % (FORK_DEG, FORK_M, len(forks), forks))
    # (b) crossings / touches away from shared vertices
    from shapely.geometry import MultiPoint
    ids = sorted(built); lines = {o: LineString(built[o]) for o in ids}; ext = []; osm_x = set()
    for i, a in enumerate(ids):
        for b in ids[i + 1:]:
            if not lines[a].intersects(lines[b]): continue
            g = lines[a].intersection(lines[b]); pts = [q for q in getattr(g, 'geoms', [g]) if q.geom_type == 'Point']
            va = np.array(built[a]); vb = np.array(built[b])
            for q in pts:
                x, z = q.coords[0]
                if np.min(np.hypot(va[:, 0] - x, va[:, 1] - z)) <= 0.015 and np.min(np.hypot(vb[:, 0] - x, vb[:, 1] - z)) <= 0.015: continue
                oa, ob = LineString(osm[a]), LineString(osm[b])
                if oa.intersects(ob):
                    og = oa.intersection(ob); ops = [r for r in getattr(og, 'geoms', [og]) if r.geom_type == 'Point']
                    if any(min(math.hypot(r.x - c[0], r.y - c[1]) for c in osm[a]) > 0.05 or min(math.hypot(r.x - c[0], r.y - c[1]) for c in osm[b]) > 0.05 for r in ops):
                        osm_x.add((a, b)); continue
                ext.append((a, b, r1(x), r1(z)))
    say('   built ways touching or crossing away from a shared vertex: %d %s; OSM\'s own crossings without a node (kept): %s' % (len(ext), ext[:12], sorted(osm_x)))
    if bad: hard.append('taxi network: junction without a shared vertex')
    if ext: hard.append('taxi network: crossing away from a vertex')
    return hard


def omission_sweep(D, N):
    """round-2 re-check: the unspotted_aircraft test only caught a listed aircraft that gained a spot, never an omission.
    Own sweep: the NAIP 2024 aircraft mask (gray > tiedowns.AC_D DN over the 4 m median, closed by a 0.75 m disc, as
    tiedowns.Grid) on every OSM apron with buildings (+1 m) cut out; mask parts joined within 1 m; the pixels of a part
    farther than build_airport.SWEEP_R from every spot, listed unspotted aircraft and reviewed NAIP blob form a candidate
    when their area is >= SWEEP_MIN_M2. Each candidate needs a by-eye verdict (build_airport.SWEEP_REVIEW) within
    SWEEP_MATCH_M; a 'spot:<id>' verdict needs that spot within DUP_M + SWEEP_R of the candidate, a 'listed' one a listed
    aircraft within 15 m. Returns (candidates, unmatched, bad verdicts)."""
    import tiedowns as TD
    from scipy import ndimage as nd
    from shapely import contains_xy
    # round 3: a blob reviewed as two aircraft is not an exclusion point (it lies between the aircraft and hid one of R080's
    # two from the sweep); its by-eye centres are spots or listed aircraft, which are exclusion points themselves
    rev = [r for r in json.load(open(os.path.join(HWD, B.NAIP_REVIEW)))['items'] if r['year'] == '2024' and 'x' in r and r['verdict'] != 'two_aircraft']
    E = np.array([(s['x'], s['z']) for s in D['parking']] + [(u['x'], u['z']) for u in D.get('unspotted_aircraft') or []] + [(r['x'], r['z']) for r in rev])
    holes_all = [Polygon(h['ring']).buffer(1.0) for h in D['hangars']] + [Polygon(b['ring']).buffer(1.0) for b in D['buildings'] if b.get('ring')]
    close = np.hypot(*np.mgrid[-3:4, -3:4]) <= 3.0; join = np.hypot(*np.mgrid[-4:5, -4:5]) <= 4.0; R = TD.RES
    cands = []
    for a in D['aprons']:
        pg = Polygon(a['ring']).buffer(0); holes = [h for h in holes_all if h.intersects(pg)]
        x0, z0, x1, z1 = pg.bounds
        xs = np.arange(x0 - 6, x1 + 6, R); zs = np.arange(z0 - 6, z1 + 6, R); X, Z = np.meshgrid(xs, zs)
        I = N.sample(X, Z, 'gray'); acm = nd.binary_closing(I - nd.median_filter(I, size=int(round(4.0 / R))) > TD.AC_D, structure=close)
        inside = contains_xy(pg, X, Z)
        if holes: inside &= ~contains_xy(unary_union(holes), X, Z)
        lab, _ = nd.label(nd.binary_dilation(acm, structure=join)); lab = np.where(acm, lab, 0)
        for i, sl in enumerate(nd.find_objects(lab)):
            if sl is None: continue
            m = (lab[sl] == i + 1) & inside[sl]
            if m.sum() * R * R < B.SWEEP_MIN_M2: continue
            px, pz = X[sl][m], Z[sl][m]
            far = np.min(np.hypot(px[:, None] - E[None, :, 0], pz[:, None] - E[None, :, 1]), axis=1) > B.SWEEP_R
            if far.sum() * R * R < B.SWEEP_MIN_M2: continue
            cands.append((a['id'], round(float(px[far].mean()), 1), round(float(pz[far].mean()), 1), round(float(far.sum() * R * R), 1)))
    spots = {s['id']: s for s in D['parking']}; ua = D.get('unspotted_aircraft') or []
    unmatched = []; badv = []; verd = Counter()
    for c in cands:
        hit = [v for v in B.SWEEP_REVIEW if math.hypot(v[0] - c[1], v[1] - c[2]) <= B.SWEEP_MATCH_M]
        if not hit: unmatched.append(c); continue
        v = min(hit, key=lambda v: math.hypot(v[0] - c[1], v[1] - c[2])); verd[v[2].split(':')[0]] += 1
        if v[2].startswith('spot:'):
            s = spots.get(v[2][5:])
            if s is None or math.hypot(s['x'] - c[1], s['z'] - c[2]) > B.DUP_M + B.SWEEP_R: badv.append((c, v[2]))
        elif v[2] == 'listed':
            if not any(math.hypot(u['x'] - c[1], u['z'] - c[2]) <= 15.0 for u in ua): badv.append((c, v[2]))
        elif v[2] not in ('vehicle', 'paint', 'structure'): badv.append((c, v[2]))
    return cands, unmatched, badv, verd


def naip_accounting(D, N):
    """round-3 re-check: one aircraft of the split review blob R080 had no spot and was not listed (its half was dropped by
    the lane rule and the other half sat on the wingtip junction, so neither the 5 m stale test nor the omission sweep could
    see it). Every NAIP 2024 aircraft blob of the build's grouping (tiedowns.Grid.aircraft on the same mask, extent >=
    build_airport.AC_EXT_MIN, on every OSM apron with buildings cut out) must be accounted for:
      - review verdict vehicle / no_object / duplicate: not an aircraft;
      - review verdict two_aircraft: both by-eye centres (build_airport.TWO_AIRCRAFT_CENTRES) need a spot or a listed
        unspotted aircraft within TWO_MATCH_M;
      - otherwise the blob centroid needs a spot within MERGE_RAMP (the build attaches it), a listed aircraft within
        TWO_MATCH_M, or a by-eye SWEEP_REVIEW verdict within SWEEP_MATCH_M (paint / vehicle / structure, or spot:<id> with
        that spot present).
    And every spot whose ref_point is a split-blob position (naip_by_eye_aircraft_centre, or the older
    naip_blob_half_centroid) lies within TWO_MATCH_M of a by-eye centre. Returns (counts, failures)."""
    import tiedowns as TD
    from scipy import ndimage as nd
    rev = [r for r in json.load(open(os.path.join(HWD, B.NAIP_REVIEW)))['items'] if r['year'] == '2024' and 'x' in r]
    P = D['parking']; ua = D.get('unspotted_aircraft') or []; ids = {s['id'] for s in P}
    holes_all = [Polygon(h['ring']).buffer(1.0) for h in D['hangars']] + [Polygon(b['ring']).buffer(1.0) for b in D['buildings'] if b.get('ring')]
    disk = np.hypot(*np.mgrid[-3:4, -3:4]) <= 3.0
    near = lambda pts, x, z: min([math.hypot(a - x, b - z) for a, b in pts] or [1e9])
    sp_xy = [(s['x'], s['z']) for s in P]; ua_xy = [(u['x'], u['z']) for u in ua]
    cnt = Counter(); bad = []
    for a in D['aprons']:
        pg = Polygon(a['ring']).buffer(0); holes = [h for h in holes_all if h.intersects(pg)]
        x0, z0, x1, z1 = pg.bounds
        g = TD.Grid.__new__(TD.Grid)
        g.xs = np.arange(x0 - 6, x1 + 6, TD.RES); g.zs = np.arange(z0 - 6, z1 + 6, TD.RES); X, Z = np.meshgrid(g.xs, g.zs)
        I = N.sample(X, Z, 'gray'); g.acmask = nd.binary_closing(I - nd.median_filter(I, size=int(round(4.0 / TD.RES))) > TD.AC_D, structure=disk)
        g.poly = pg; g.holes = holes
        for b in TD.Grid.aircraft(g):
            if b['extent'] < B.AC_EXT_MIN: continue
            r = min(rev, key=lambda r: math.hypot(r['x'] - b['x'], r['z'] - b['z']))
            v = r['verdict'] if math.hypot(r['x'] - b['x'], r['z'] - b['z']) <= B.REVIEW_MATCH_M else None
            if v in ('vehicle', 'no_object', 'same_aircraft_as_another_blob'): cnt['not an aircraft (review)'] += 1; continue
            if v == 'two_aircraft':
                C = getattr(B, 'TWO_AIRCRAFT_CENTRES', {}).get(r.get('spot_id_in_review_build'))
                if not C: bad.append(('two-aircraft blob without by-eye centres', r.get('spot_id_in_review_build'), b['x'], b['z'])); continue
                for (x, z) in C:
                    if near(sp_xy, x, z) <= B.TWO_MATCH_M: cnt['two-aircraft centre: spot'] += 1
                    elif near(ua_xy, x, z) <= B.TWO_MATCH_M: cnt['two-aircraft centre: listed'] += 1
                    else: bad.append(('by-eye aircraft centre of blob %s with no spot or listed aircraft within %.0f m' % (r.get('spot_id_in_review_build'), B.TWO_MATCH_M), x, z, round(near(sp_xy, x, z), 1), round(near(ua_xy, x, z), 1)))
                continue
            x, z = b['x'], b['z']
            if near(sp_xy, x, z) <= B.MERGE_RAMP: cnt['blob: spot'] += 1; continue
            if near(ua_xy, x, z) <= B.TWO_MATCH_M: cnt['blob: listed'] += 1; continue
            vv = [w for w in B.SWEEP_REVIEW if math.hypot(w[0] - x, w[1] - z) <= B.SWEEP_MATCH_M]
            if vv and (vv[0][2] in ('paint', 'vehicle', 'structure') or (vv[0][2].startswith('spot:') and vv[0][2][5:] in ids)):
                cnt['blob: by-eye verdict %s' % vv[0][2].split(':')[0]] += 1; continue
            bad.append(('aircraft blob with no spot, listed aircraft or verdict', round(x, 1), round(z, 1), b['extent']))
    cen = [c for C in getattr(B, 'TWO_AIRCRAFT_CENTRES', {}).values() for c in C]
    for s in P:
        if s.get('ref_point') in ('naip_by_eye_aircraft_centre', 'naip_blob_half_centroid'):
            d = near(cen, s['x'], s['z'])
            cnt['split-blob spots'] += 1
            if d > B.TWO_MATCH_M: bad.append(('split-blob spot not on a by-eye aircraft centre', s['id'], round(d, 1)))
    return dict(sorted(cnt.items())), bad


SPOT_ID_RE = re.compile(r'\b[TRHP][EW]\d{3}[NS]\d{3}\b')


def spot_id_refs(D):
    """round-3 re-check: a note named spot RW130N558, which no build had (and a review entry HE383N167 for RE383N167).
    Every spot-id token in the data file's text and in the by-eye records of build_airport (UNSPOTTED_NAIP2024,
    SWEEP_REVIEW, HGR_REVIEW, HGR_REVIEW_REJECT) must name a spot of the data. Returns the missing ones."""
    ids = {s['id'] for s in D['parking']}
    txt = json.dumps({k: v for k, v in D.items() if k != 'parking'}) + json.dumps([{k: v for k, v in s.items() if k != 'id'} for s in D['parking']])
    txt += json.dumps([list(u) for u in B.UNSPOTTED_NAIP2024]) + json.dumps([list(v) for v in B.SWEEP_REVIEW]) + json.dumps(B.HGR_REVIEW) + json.dumps(B.HGR_REVIEW_REJECT)
    return sorted(set(SPOT_ID_RE.findall(txt)) - ids)


PRES_SAME_M, PRES_LEAVE_M = 15.0, 30.0   # m: same place / left (as tools/adsb/parked_stays.py SESSION_R_M / VISIT_LEAVE_M)


def presence_recount(R_, types_of, tspan):
    """independent count of aircraft presences at every obs ramp / hangar-apron spot, from the gitignored per-aircraft
    files (local only; None if absent). Events (stays, signal starts / ends) within the spot's radius (8 m; a type wider
    than build_airport.BIG_SPAN: half its span + 2 m) of the spot or its merged duplicates; per aircraft in time order, a
    new presence starts only when the next event is > PRES_SAME_M m from the previous one or the aircraft has a fix > PRES_LEAVE_M
    m from the previous event in between. Returns ([(spot id, NAIP years, presences)] below N_OBS_MIN, spots, joins)."""
    import pickle
    lf = os.path.join(HWD, 'refs', 'cache', 'local', 'adsb', 'hwd_parked_stays_local.json')
    tf = os.path.join(HWD, 'refs', 'cache', 'local', 'adsb', 'hwd_tracks.pkl')
    if not (os.path.exists(lf) and os.path.exists(tf)): return None
    L = json.load(open(lf)); T = pickle.load(open(tf, 'rb'))['tracks']
    ev = [(s['_hex'], s['_t0'], s['_t1'], s['x'], s['z']) for s in L['stays']] + [(e['_hex'], e['_t'], e['_t'], e['x'], e['z']) for e in L['signal_edges']]
    weak = []; n = 0; joins = 0
    for s in R_:
        if s['src'] != 'obs' or s['ref_point'] == 'rule_point': continue
        n += 1; st = s['strength']
        sp_ = [tspan(t) for t in types_of(s['evidence'])]; sp_ = max([x for x in sp_ if x] or [0.0])
        rr = max(B.MERGE_RAMP, sp_ / 2 + 2.0 if sp_ > B.BIG_SPAN else 0.0)
        pts = [(s['x'], s['z'])] + [(m['x'], m['z']) for m in s['evidence'].get('merged_duplicates', [])]
        near = [e for e in ev if any(math.hypot(e[3] - a, e[4] - b) <= rr for a, b in pts)]
        by = {}
        for e in near: by.setdefault(e[0], []).append(e)
        pres = 0
        for hx, es in by.items():
            es.sort(key=lambda e: (e[1], e[2])); a = T[hx]; pres += 1
            for A, Bv in zip(es, es[1:]):
                m = (a['t'] > A[2]) & (a['t'] < Bv[1])
                left = bool(m.any() and np.hypot(a['x'][m] - A[3], a['z'][m] - A[4]).max() > PRES_LEAVE_M)
                if left or math.hypot(Bv[3] - A[3], Bv[4] - A[4]) > PRES_SAME_M: pres += 1
                else: joins += 1
        if len(st['naip_aircraft_years']) + pres < B.N_OBS_MIN: weak.append((s['id'], len(st['naip_aircraft_years']), pres))
    return weak, n, joins


def session_check_local(ST, L=None, T=None, polls=None):
    """round-3 re-check: check 9 tested only |starts - ends| <= 1 and a 30 m span per session, but the docs claimed that a
    session number never links an aircraft's visits across a departure. With the gitignored per-aircraft files (local
    only; None without them) this verifies, with own code, what the numbers do and do not join:
      - the committed stays / signal edges carry the same session numbers as the local file (same run);
      - each session holds one aircraft; in time order its consecutive events lie <= SESSION_R_M apart, the aircraft has
        no fix farther than VISIT_LEAVE_M from the earlier event and none off the ground in between (no departure that the
        recording shows), and its signal starts and ends alternate (no two starts or two ends in a row);
      - no two consecutive events of one aircraft that meet those conditions are in different sessions (no split);
      - the join statistics of hwd_parked_stays.json summary.session_joins are recounted: signal end -> next start joins,
        how many have no fix in between and bridge more than JOIN_BLIND_S of recorder outage (poll gaps > OUTAGE_S), and
        the outages themselves.
    A departure and return hidden by an outage (or by the aircraft's own signal gap) is joined; this is counted, not
    excluded. Returns (failures, recount) or None."""
    import pickle
    sys.path.insert(0, os.path.join(HERE, 'adsb')); import parked_stays as PS
    if L is None:
        lf = os.path.join(HWD, 'refs', 'cache', 'local', 'adsb', 'hwd_parked_stays_local.json')
        tf = os.path.join(HWD, 'refs', 'cache', 'local', 'adsb', 'hwd_tracks.pkl')
        if not (os.path.exists(lf) and os.path.exists(tf)): return None
        L = json.load(open(lf)); P_ = pickle.load(open(tf, 'rb')); T = P_['tracks']; polls = np.asarray(P_['polls'], float)
    need = {s['_hex'] for s in L['stays']} | {e['_hex'] for e in L['signal_edges']}
    if any('gk' not in T[h] for h in need):   # 'off the ground' = not ground by kinematics (tools/adsb/derive.py, as parked_stays)
        import derive as DV
        cal = DV.calibrate(T)
        for h in sorted(need):
            if 'gk' not in T[h]: T[h]['hex'] = h; DV.derive(T[h], cal)
    ev = [(s['session'], s['_hex'], s['_t0'], s['_t1'], 'stay', s['x'], s['z']) for s in L['stays']] + \
         [(e['session'], e['_hex'], e['_t'], e['_t'], e['kind'], e['x'], e['z']) for e in L['signal_edges']]
    bad = []
    loc = Counter((round(e[5], 2), round(e[6], 2), e[0], 'stay' if e[4] == 'stay' else e[4]) for e in ev)
    com = Counter([(s['x'], s['z'], s['session'], 'stay') for s in ST['stays']] + [(e['x'], e['z'], e['session'], e['kind']) for e in ST['signal_edges']])
    if loc != com: bad.append(('committed vs local session numbers differ', sum((loc - com).values()), sum((com - loc).values())))
    def linked(a, A, B_):
        if math.hypot(A[5] - B_[5], A[6] - B_[6]) > PS.SESSION_R_M: return False
        m = (a['t'] > A[3]) & (a['t'] < B_[2])
        return not (m.any() and (np.hypot(a['x'][m] - A[5], a['z'][m] - A[6]).max() > PS.VISIT_LEAVE_M or (~a['gk'][m]).any()))
    by = {}
    for e in ev: by.setdefault(e[0], []).append(e)
    pc = joins = blind = nofix = 0; multi_ac = notlinked = consec = 0
    for k, v in by.items():
        v.sort(key=lambda e: (e[2], e[3]))
        if len({e[1] for e in v}) > 1: multi_ac += 1; continue
        a = T[v[0][1]]; has = False
        kinds = [e[4] for e in v if e[4] != 'stay']
        if any(x == y for x, y in zip(kinds, kinds[1:])): consec += 1
        for A, B_ in zip(v, v[1:]):
            if not linked(a, A, B_): notlinked += 1
            if A[4] == 'end' and B_[4] == 'start':
                joins += 1; has = True
                m = (a['t'] > A[3]) & (a['t'] < B_[2])
                i0 = np.searchsorted(polls, A[3]); i1 = np.searchsorted(polls, B_[2])
                pp = np.concatenate([[A[3]], polls[i0:i1], [B_[2]]]); dd = np.diff(pp)
                nofix += not m.any()
                if not m.any() and dd[dd > PS.OUTAGE_S].sum() > PS.JOIN_BLIND_S: blind += 1
        pc += has
    split = 0
    byac = {}
    for e in ev: byac.setdefault(e[1], []).append(e)
    for hx, v in byac.items():
        v.sort(key=lambda e: (e[2], e[3]))
        for A, B_ in zip(v, v[1:]):
            if A[0] != B_[0] and linked(T[hx], A, B_): split += 1
    if multi_ac: bad.append(('sessions holding more than one aircraft', multi_ac))
    if notlinked: bad.append(('consecutive events of a session not linked by the rule (> %.0f m apart, or a fix > %.0f m away / airborne in between)' % (PS.SESSION_R_M, PS.VISIT_LEAVE_M), notlinked))
    if consec: bad.append(('sessions with two signal starts or two ends in a row', consec))
    if split: bad.append(('consecutive events of one aircraft linked by the rule but in different sessions', split))
    dp = np.diff(polls); out = dp[dp > PS.OUTAGE_S]
    rec = {'sessions': len(by), 'sessions_with_power_cycle': pc, 'power_cycle_joins': joins, 'power_cycle_joins_without_fix_between': nofix,
           'power_cycle_joins_without_fix_bridging_outage_over_%dh' % round(PS.JOIN_BLIND_S / 3600): blind,
           'recording_span_h': round(float(polls[-1] - polls[0]) / 3600, 1),
           'recorder_outages_over_%ds' % PS.OUTAGE_S: {'n': int(len(out)), 'total_h': round(float(out.sum()) / 3600, 1)}}
    sj = ST['summary'].get('session_joins') or {}
    diff = {k: (v, sj.get(k)) for k, v in rec.items() if k != 'sessions' and sj.get(k) != v}
    if diff: bad.append(('summary.session_joins differs from the recount', diff))
    return bad, rec


# ------------------------------------------------------------------------------------------------ D1: the OD3 video jobs
# The resolved jobs (out/od3/video_*.json) hold the two movements' instants and stay in out/; what is committed is their source,
# tools/video/jobs/*.template.json, with times relative to the event (tools/video/build_jobs.mjs finds the event by rule).
D1J_KEYS = {'window', 'build', 'date', 'day', 'utc', 'clock', 'at_utc', 'epoch', 'anchor_utc', 'fixes', 'fixesathwd', 'ground_fixes', 'until'}
D1J_STR = re.compile(r'\b20\d\d-?[01]\d-?[0-3]\d(?!\d)|\b[0-2]?\d:[0-5]\d(?::[0-5]\d)?\b|\b[0-3]?\d\s+Nov\b|\bNov(?:ember|\.)?\s+[0-3]?\d\b|\b[0-3]\d[0-2]\d[0-5]\dZ\b')
D1J_CODE = re.compile(r'\b2026-?11-?[0-3]\d|\b1[78]\d{8}(?:\d{3})?\b')       # tools/video code: a date of the recording or an epoch


def _d1j_hits(o, path=''):
    """every value of a job template that dates the movement -> ['<path>: <why>'] (never the value itself)"""
    if isinstance(o, dict):
        return [h for k, v in o.items() for h in ([path + '.' + k + ': key'] if k.lower() in D1J_KEYS else []) + _d1j_hits(v, path + '.' + k)]
    if isinstance(o, list): return [h for i, v in enumerate(o) for h in _d1j_hits(v, '%s[%d]' % (path, i))]
    if isinstance(o, str): return [path + ': a date or clock time'] if D1J_STR.search(o) else []
    if isinstance(o, (int, float)) and not isinstance(o, bool) and abs(o) > 86400: return [path + ': an epoch']
    return []


def d1_video_jobs():
    root = os.path.dirname(HWD); hits = []; nj = nc = 0
    for f in sorted(_git_files('hwd3d')):
        rel_ = os.path.relpath(os.path.join(root, f), HWD); full = os.path.join(HWD, rel_)
        if not os.path.exists(full): continue
        if rel_.endswith('.json') and os.path.getsize(full) < 1 << 20:
            try: o = json.load(open(full, encoding='utf-8'))
            except ValueError: o = None
            if rel_.startswith('tools/video/') or (isinstance(o, dict) and 'segments' in o and 'shots' in o):
                nj += 1; hits += ['%s%s' % (rel_, h) for h in (_d1j_hits(o) if o is not None else [': not JSON'])]
        elif rel_.startswith('tools/video/'):
            nc += 1
            for i, ln in enumerate(open(full, encoding='utf-8'), 1):
                if D1J_CODE.search(ln): hits.append('%s:%d: a date or epoch of the recording' % (rel_, i))
    t = _d1t_synthetic(); iso = t.strftime('%Y-%m-%dT%H:%M:%SZ'); ok = {'segments': [{'from': -60, 'to': 4.5, 'speed': 8}], 'shots': [{'from': {'event': 'liftoff', 'dt': -3.5}, 'dist': 72}]}
    plant = [(False, ok), (True, dict(ok, about='recorded at ' + iso)), (True, dict(ok, window={'from': -60, 'to': 60})), (True, dict(ok, packs={'video': {'build': {'minutes': 30}}})),
             (True, dict(ok, segments=[{'from': iso, 'to': 4}])), (True, dict(ok, segments=[{'from': 1793500000, 'to': 4}])), (True, dict(ok, about='METAR ' + t.strftime('%d%H%MZ'))),
             (True, dict(ok, about='starts ' + t.strftime('%H:%M') + ' local')), (True, dict(ok, about='on 1 Nov'))]
    bad = [i for i, (want, o) in enumerate(plant) if bool(_d1j_hits(o)) != want]
    say('   D1 video jobs: %d job template(s), %d other files of tools/video/: a date, clock time, epoch, job / pack window or fix count of the OD3 movements: %d; planted cases %d, wrongly classified %d %s - hard' % (nj, nc, len(hits), len(plant), len(bad), bad))
    for h in hits: say('   D1 video job HIT ' + h)
    return hits + (['D1 video-job planted cases: %d wrong' % len(bad)] if bad else [])


PLACES_MEASURED, PLACES_HELI = 273, 16      # places of the measurement (facts D, refs/cache/airport/phase4_lines_places.json)


def merged_check(M, path):
    """section 10: the merged file against its inputs and against itself -> list of hard failures"""
    import merge_phase4 as MG
    h = []; B0 = json.load(open(MG.BASE)); MS = json.load(open(MG.MEAS)); say('\n10. The merged file %s (%d B)' % (os.path.relpath(path, HWD), os.path.getsize(path)))
    def bad(what, L, note=''):
        say('   %s: %s%s' % (what, 'yes' if not L else 'NO: %d %s' % (len(L), L[:8]), note))
        if L: h.append('merged: ' + what)
    again = MG.merge(MG.PAVEMENT, MG.BUILDINGS); again['inputs'] = M['inputs']; bad('the file is what tools/airport/merge_phase4.py makes from its inputs', [k for k in sorted(set(again) | set(M)) if json.dumps(again.get(k)) != json.dumps(M.get(k))])
    gone = {g['id']: g for g in M['gone']}; repl = Counter(i for p in M['parking'] for i in p['replaces']); lost = []
    for k in ('taxiways', 'taxilanes', 'holds', 'aprons', 'hotspots'):
        A, C = {e['id']: e for e in B0[k]}, {e['id']: e for e in M[k]}
        lost += [(k, i) for i in set(A) ^ set(C)] + [(k, i, f) for i in set(A) & set(C) for f in ('ref', 'status', 'kind') if A[i].get(f) != C[i].get(f)]
    houses = {b['id'] for k in ('hangars', 'buildings') for b in M[k]}; lost += [('buildings', b['id']) for k in ('hangars', 'buildings') for b in B0[k] if (b['id'] in houses) == (b['id'] in gone)]
    pads = {b['id'] for b in M['helipads']}; lost += [('helipads', b['id']) for b in B0['helipads'] if (b['id'] in pads) == (b['id'] in gone)]
    lost += [('parking', p['id'], repl[p['id']]) for p in B0['parking'] if repl[p['id']] + (p['id'] in gone) != 1]; ids = {p['id'] for p in B0['parking']}; lost += [('replaces', i) for i in repl if i not in ids]
    bad('every way, hold, apron, hot spot, building, helipad and parking place of phase 1 is kept, replaced once or gone', lost, ' (%d gone, %d places replaced)' % (len(gone), len(repl)))
    bad('every gone one has a reason', [g['id'] for g in M['gone'] if len(g['why']) < 12 or g['why'].isupper()])
    dup = [i for i, n in Counter(e['id'] for k in ('taxiways', 'taxilanes', 'parking', 'hangars', 'buildings', 'helipads', 'holds', 'hangar_doors') for e in M[k]).items() if n > 1]; bad('no id twice', dup)
    # lines
    W = {w['id']: w for k in ('taxiways', 'taxilanes') for w in M[k]}; L = {i: LineString(w['pts']) for i, w in W.items()}; key = lambda p: (round(p[0], 2), round(p[1], 2)); at = {}
    for i, w in W.items():
        for p in w['pts']: at.setdefault(key(p), set()).add(i)
    near = {}
    for v in at.values():
        for i in v: near.setdefault(i, set()).update(v)
    old = {}
    for w in [q for k in ('taxiways', 'taxilanes') for q in B0[k]]:
        for p in w['pts']: old.setdefault(key(p), set()).add(w['id'])
    touch = {tuple(sorted((a, b))) for v in old.values() for a in v for b in v if a < b and W[a]['status'] == W[b]['status'] == 'open'}
    bad('taxi lines that touched still meet (at a shared point, or within 8 m through other lines)', [t for t in sorted(touch) if t[1] not in near[t[0]] and not (L[t[0]].distance(L[t[1]]) <= 8 and any(near[a] & near[t[1]] for a in near[t[0]]))], ' (%d pairs)' % len(touch))
    PV = MG.load_js(MG.PAVEMENT); U = lambda k: unary_union([Polygon(p[0], p[1:]).buffer(0) for p in PV.get(k) or []]); air = U('airside').difference(U('closed')); land = U('landside'); houses_ = unary_union([Polygon(b['ring']).buffer(0) for k in ('hangars', 'buildings') for b in M[k]])
    bad('open taxi lines lie on the measured pavement (0.5 m)', [(i, round(L[i].difference(air.buffer(0.5)).length, 1)) for i in sorted(L) if W[i]['status'] == 'open' and L[i].difference(air.buffer(0.5)).length > 1.0])
    bad('no open taxi line runs through a building', [i for i in sorted(L) if W[i]['status'] == 'open' and L[i].intersection(houses_).length > 0.5])
    say('   taxi lines on their paint: %d of %d; widths measured on %d' % (sum(w['src'] == 'obs' for w in W.values()), len(W), sum(w['width']['src'] == 'obs' for w in W.values())))
    # the paint of the app (data/signs/marks.js) and the lines the aircraft follow are the same, but for the pieces that were laid by eye (merge_phase4.py STRAIGHT, END_BY)
    wl = {w['id']: LineString(w['pts']) for k in ('taxiways', 'taxilanes') for w in M[k]}; beside = Counter()
    for g in MG.load_js(MG.MARKS)['groups']:
        for i_, c in g['lines'] if g['kind'] == 'taxi line' else []:
            m_ = re.match(r'w(\d+)[a-z]?(\.\d+)?$', i_); w_ = m_ and 'osm:way/' + m_[1]
            if not m_ or w_ not in wl or w_ in MG.STRAIGHT or w_ in MG.END_BY: continue
            q = [[c[0] / 100, c[1] / 100]]
            for k in range(2, len(c), 2): q.append([q[-1][0] + c[k] / 100, q[-1][1] + c[k + 1] / 100])
            # (paint that runs on beyond the end of the line, as at a runway, is not beside it)
            u = LineString(q); P_ = [u.interpolate(t) for t in range(int(u.length) + 1)]; beside[w_] += sum(wl[w_].distance(p) > 0.35 and 0.01 < wl[w_].project(p) < wl[w_].length - 0.01 for p in P_)
    bad('the taxi lines run on the drawn paint (0.35 m, at most 3 m of a line beside it where two lines join)', [(w_, n) for w_, n in beside.items() if n > 3], '; %d lines compared, %d with a piece laid by eye' % (len(beside), len(set(MG.STRAIGHT) | set(MG.END_BY))))
    bad('the bar on taxiway F protects 10L/28R (F-090)', [x['id'] for x in M['holds'] if x['id'] == 'osm:node/12658043097' and x['runway'] != '10L/28R'])
    # places
    P = M['parking']; W_ = [p for p in P if p['kind'] != 'helipad']; H = [p for p in P if p['kind'] == 'helipad']; verdict = [i for i, v in MG.PLACE_VERDICT.items() if v[0] == 'gone']; q = {p['id'] for p in MS['parking']['places']}
    bad('counts: %d aeroplane places measured, %d of them gone by the doors, and %d for helicopters' % (PLACES_MEASURED, len(verdict), PLACES_HELI), [] if len(q) == PLACES_MEASURED and len(W_) == PLACES_MEASURED - len(verdict) and len(H) == PLACES_HELI else [len(q), len(W_), len(H)])
    def shape(p, sp):
        q = {'x': p.get('stand_x', p['x']), 'z': p.get('stand_z', p['z']), 'heading': p.get('heading')}
        return Point(q['x'], q['z']).buffer((p['size'].get('max_rotor_m') or 10.1) / 2) if p['kind'] == 'helipad' else B._shape(q, sp)
    S = [shape(p, p['size'].get('capacity_span_m') or 0) for p in P]; xy = np.array([[s.centroid.x, s.centroid.y] for s in S]); clash = []; least = (9, None)
    for i in range(len(P)):
        for j in np.nonzero((np.hypot(*(xy - xy[i]).T) < 45) & (np.arange(len(P)) > i))[0]:
            if P[i]['kind'] == P[j]['kind'] == 'helipad': continue
            d = S[i].distance(S[j]); least = min(least, (round(d, 2), P[i]['id'] + ' / ' + P[j]['id']))
            if d < 0.25: clash.append((P[i]['id'], P[j]['id'], round(d, 2)))
    bad('no two bodies at capacity touch (0.25 m)', clash, '; least gap %s m, %s' % least)
    walls = []
    for p, s in zip(P, S):
        if p['kind'] != 'helipad' and p.get('door_spot'): s = B._shape({'x': p['stand_x'], 'z': p['stand_z'], 'heading': (p['heading'] + 180) % 360}, p['size']['capacity_span_m'], nose=False)
        d = s.distance(houses_)
        if d < (0.95 if p['kind'] != 'helipad' else 0): walls.append((p['id'], round(d, 2)))
    bad('no body at capacity within 1 m of a building', walls)
    bad('every place on the measured pavement', [p['id'] for p in P if not air.contains(Point(p.get('stand_x', p['x']), p.get('stand_z', p['z'])))])
    bad('a stand point lies 0 to 2.5 m behind the bar of its tee', [p['id'] for p in W_ if p.get('mark') == 'tee' and not -0.1 <= (p['x'] - p['stand_x']) * math.sin(math.radians(p['heading'])) - (p['z'] - p['stand_z']) * math.cos(math.radians(p['heading'])) <= 2.5])
    lanes_ = [(LineString(w['pts']), (w['width'].get('default_m') or 0) / 2) for k in ('taxiways', 'taxilanes') for w in M[k] if w['status'] == 'open']
    on_lane = [p for p in W_ if any(g.distance(Point(p['stand_x'], p['stand_z'])) < m for g, m in lanes_)]
    bad('no place inside the band of a taxi line, except where photographs show aircraft standing on the line', [p['id'] for p in on_lane if not p['strength']['naip_aircraft_years']], '; on the line: %s' % [p['id'] for p in on_lane])
    small = [p for p in W_ if p['size']['capacity_span_m'] < 10.12]; say('   places with a direction %d of %d; below the span of the smallest common type %d: %s' % (sum(p['heading'] is not None for p in W_), len(W_), len(small), [p['id'] for p in small]))
    # aprons, doors, hot spots
    bad('aprons hold no yard behind the fence', [(a['id'], round(Polygon(a['ring']).buffer(0).intersection(land.difference(houses_)).area)) for a in M['aprons'] if Polygon(a['ring']).buffer(0).intersection(land.difference(houses_)).area > 25])
    ring = {b['id']: Polygon(b['ring']).exterior for b in M['hangars']}; bad('every hangar door lies on a wall of its hangar and looks out', [d['id'] for d in M['hangar_doors'] if ring[d['hangar']].distance(Point(d['x'], d['z'])) > 1.0 or Polygon(ring[d['hangar']]).buffer(-0.3).contains(Point(d['x'] + 1.5 * math.sin(math.radians(d['side_hdg'])), d['z'] - 1.5 * math.cos(math.radians(d['side_hdg']))))], ' (%d doors at %d hangars)' % (len(M['hangar_doors']), len({d['hangar'] for d in M['hangar_doors']})))
    bad('17 T-hangar rows (F-092)', [] if sum(b['kind'] == 't_hangar_row' for b in M['hangars']) == 17 else [sum(b['kind'] == 't_hangar_row' for b in M['hangars'])])
    # sources, D1
    miss = [(k, e.get('id')) for k in ('runways', 'taxiways', 'taxilanes', 'aprons', 'holds', 'hotspots', 'helipads', 'hangars', 'buildings', 'markers', 'parking', 'unspotted_aircraft') for e in M[k] if e.get('src') not in ('obs', 'inf') or not e.get('refs') or not set(e['refs']) <= set(M['sources'])]
    bad('every element says obs or inf and names its sources', miss)
    types = set(json.load(open(os.path.join(HWD, 'data', 'ga_types.json')))['types']) - {'A', 'B', 'C'}; found = []
    def walk(o, p):
        if isinstance(o, dict):
            for k, v in o.items():
                if k in ('types', 'type_spans', 'hex', 'registration', 'callsign') or k.startswith('observed_'): found.append(p + '.' + k)
                walk(v, p + '.' + k)
        elif isinstance(o, list): [walk(v, p) for v in o]
        elif isinstance(o, str):
            t = [w for w in re.findall(r'\b[A-Z][A-Z0-9]{2,3}\b', o) if w in types]
            if t or re.search(r'20\d\d-\d\d-\d\dT|\d\d:\d\d', o): found.append(p + ': ' + (t[0] if t else 'a time'))
    for k in ('taxiways', 'taxilanes', 'aprons', 'helipads', 'hangars', 'hangar_doors', 'buildings', 'parking', 'gone', 'unspotted_aircraft', 'joined_ends'): walk(M[k], k)
    bad('no aircraft type, no time and no identity in it', sorted(set(found)))
    return h


def main():
    base = os.path.join(HWD, 'refs', 'cache', 'airport', 'hwd_airport_base.json'); live = os.path.join(HWD, 'data', 'hwd_airport.json')
    data = sys.argv[sys.argv.index('--data') + 1] if '--data' in sys.argv else base
    D = json.load(open(data))
    if '--d1-windows' in sys.argv:      # D1 decision (d) alone (seconds; the full run takes ~2 min)
        say('D1 decision (d): types named with a dated window (docs/PLAN.md 6b)'); h = d1_dated_windows() + d1_event_times() + d1_history_pointers() + d1_video_jobs(); h += _git_none_probs()
        say('RESULT (D1 dated windows only): %s' % ('passed' if not h else 'FAILED: %d hits' % len(h))); return 1 if h else 0
    if '--paint-only' in sys.argv:      # check 3's paint part alone, e.g. against an older build (--data)
        FE = json.load(open(os.path.join(HWD, 'refs', 'cache', 'osm', 'khwd_features.json')))['features']
        h = paint_check(D, FE) + topology_check(D, FE); say('RESULT (paint only): %s' % ('passed' if not h else 'FAILED: ' + '; '.join(h))); return 1 if h else 0
    NASR = json.load(open(os.path.join(HWD, 'refs', 'cache', 'faa', 'nasr_2026-10-29_HWD.json')))['tables']
    CS = json.load(open(os.path.join(HWD, 'refs', 'cache', 'faa', 'chart_supplement_HWD.json')))
    FE = json.load(open(os.path.join(HWD, 'refs', 'cache', 'osm', 'khwd_features.json')))['features']
    hard = []
    say('check_airport: %s (%d B), frame %s' % (os.path.relpath(data, HWD), os.path.getsize(data), D['frame']['id']))

    # ------------------------------------------------------------------------------------------- 1. runways vs NASR
    say('\n1. Runways vs FAA NASR (cycle 2026-10-29), recomputed from the NASR rows')
    ends = {r['RWY_END_ID']: r for r in NASR['APT_RWY_END.csv']}; rwys = {r['RWY_ID']: r for r in NASR['APT_RWY.csv']}
    worst = 0.0; nfield = 0; bad = []
    for R in D['runways']:
        nr = rwys[R['id']]
        for k, v in (('length_ft_nasr', int(nr['RWY_LEN'])), ('width_ft', int(nr['RWY_WIDTH'])), ('surface', nr['SURFACE_TYPE_CODE'])):
            nfield += 1
            if R[k] != v: bad.append('%s %s %r != NASR %r' % (R['id'], k, R[k], v))
        nfield += 1
        if R['edge_lights']['type'] != ('MIRL' if nr['RWY_LGT_CODE'] == 'MED' else nr['RWY_LGT_CODE']): bad.append('%s lights' % R['id'])
        for E in R['ends']:
            ne = ends[E['id']]; lat, lon = float(ne['LAT_DECIMAL']), float(ne['LONG_DECIMAL'])
            x, z = F.ll_to_world(lat, lon); d = math.hypot(x - E['x'], z - E['z']); worst = max(worst, d)
            checks = [('lat', E['lat'], lat), ('lon', E['lon'], lon), ('elev_ft', E['elev_ft'], float(ne['RWY_END_ELEV'])),
                      ('y', E['y'], round(float(ne['RWY_END_ELEV']) * FT, 2)), ('marking', E['marking']['type'], ne['RWY_MARKING_TYPE_CODE']),
                      ('vgsi', E['vgsi']['code'], ne['VGSI_CODE']), ('gpa', E['vgsi']['glide_deg'], float(ne['VISUAL_GLIDE_PATH_ANGLE'])),
                      ('tch', E['vgsi']['tch_ft'], int(ne['THR_CROSSING_HGT'])), ('reil', E['reil']['present'], ne.get('RWY_END_LGTS_FLAG') == 'Y'),
                      ('tdz', E['tdz_elev_ft'], float(ne['TDZ_ELEV'])), ('true_aln', E['true_alignment_deg'], int(ne['TRUE_ALIGNMENT']))]
            if ne.get('DISPLACED_THR_LEN'):
                T = E['displaced_threshold']; tx, tz = F.ll_to_world(float(ne['LAT_DISPLACED_THR_DECIMAL']), float(ne['LONG_DISPLACED_THR_DECIMAL']))
                worst = max(worst, math.hypot(tx - T['x'], tz - T['z']))
                checks += [('disp_len', T['len_ft_nasr'], int(ne['DISPLACED_THR_LEN'])), ('thr_elev', T['elev_ft'], float(ne['DISPLACED_THR_ELEV']))]
            else:
                checks.append(('no displaced thr', E['displaced_threshold'], None))
            side = 'right' if E['id'] in CS['derived']['right_traffic'] else 'left'
            checks += [('traffic (CS)', E['traffic_pattern']['side'], side), ('TPA (CS)', E['tpa_ft_msl'], CS['derived']['tpa_ft_msl'][R['id']])]
            if ne.get('RIGHT_HAND_TRAFFIC_PAT_FLAG'):
                checks.append(('traffic (NASR flag)', E['traffic_pattern']['side'], 'right' if ne['RIGHT_HAND_TRAFFIC_PAT_FLAG'] == 'Y' else 'left'))
            for nm, a, b in checks:
                nfield += 1
                if a != b: bad.append('%s %s: file %r, source %r' % (E['id'], nm, a, b))
        # length
        a_, b_ = R['ends'][0], R['ends'][1]; L = math.hypot(b_['x'] - a_['x'], b_['z'] - a_['z'])
        say('   %s: plane length %.2f m vs NASR %d ft = %.2f m (%+.2f m); width %s ft' % (R['id'], L, R['length_ft_nasr'], R['length_ft_nasr'] * FT, L - R['length_ft_nasr'] * FT, R['width_ft']))
    say('   %d fields compared, %d mismatches; worst end / threshold position difference %.4f m (data rounded to 0.01 m)' % (nfield, len(bad), worst))
    for b in bad: say('   MISMATCH ' + b)
    if bad or worst > 0.0051: hard.append('runway fields vs NASR')

    # ------------------------------------------------------------------------------------------- 2. runway pavement vs NAIP
    say('\n2. Runway pavement: NASR rectangle vs NAIP painted edges (AC 150/5340-1M para 2.8)')
    for R in D['runways']:
        a, b = R['id'].split('/'); A = F.rwy_axis(a); W = R['width_ft'] * FT / 2
        o = np.array(A['origin']); d = np.array(A['dir']); rt = np.array(A['right'])
        rect = [o - rt * W, o + rt * W, o + d * A['length'] + rt * W, o + d * A['length'] - rt * W]
        dmax = max(math.hypot(p[0] - q[0], p[1] - q[1]) for p, q in zip(rect, R['outline']['ring']))
        if dmax > 0.0071: hard.append('%s outline' % R['id'])     # 0.01 m rounding of x and z
        say('   %s outline = NASR rectangle: max vertex difference %.4f m' % (R['id'], dmax))
    for y in ('2024', '2022'):
        N = Naip(y)
        for R in D['runways']:
            m = rwy_edges.measure(N, R['id'])
            for side in ('left', 'right'):
                s = m[side]
                ok = s and abs(s['median_m']) <= EDGE_TOL
                say('   NAIP %s %s %-5s edge (side of %s->%s): residual median %+.3f m, MAD %.3f, p10..p90 %+.2f..%+.2f m, %d/%d stations %s' % (
                    y, R['id'], side, R['id'][:3], R['id'][-3:], s['median_m'], s['mad_m'], s['p10_m'], s['p90_m'], s['n_clean'], m['stations'], 'ok' if ok else 'FAIL'))
                if not ok: hard.append('NAIP edge %s %s %s' % (y, R['id'], side))
            say('   NAIP %s %s painted width %.3f m vs NASR %.3f m; centre offset %+.3f m' % (y, R['id'], m['width_naip_m'], m['nasr_width_m'], m['centre_offset_right_m']))

    # ------------------------------------------------------------------------------------------- 3. taxiway refs
    say('\n3. Taxiway designations vs AL-5015 2611 (labels read from the PDF text layer), and NAIP paint per way')
    W_ = al5015.words(); M_, _ = al5015.affine()
    ways = [w for w in D['taxiways'] if w['status'] == 'open']
    lab = []
    osm_refs = {w['ref'] for w in D['taxiways'] if w['ref']}; other = []
    for w in W_:
        if not re.fullmatch(r'[A-Z][0-9]?', w[0]): continue
        x, z = al5015.px_to_world(M_, (w[1] + w[3]) / 2 * al5015.K, (w[2] + w[4]) / 2 * al5015.K)[0]
        dall = min(LineString(v['pts']).distance(Point(x, z)) for v in ways)
        if w[0] not in osm_refs:
            other.append((w[0], round(dall, 1)))
            if dall <= LABEL_ON_M: lab.append((w[0], float(x), float(z), None))
            continue
        if dall > LABEL_FAR: say('   AL-5015 glyph %r at pdf %.0f,%.0f is %.0f m from every OSM way: not a taxiway label (legend / notes)' % (w[0], w[1], w[2], dall)); continue
        same = [LineString(v['pts']).distance(Point(x, z)) for v in ways if v['ref'] == w[0]]
        lab.append((w[0], float(x), float(z), min(same) if same else None))
    say('   other single-letter glyphs (not OSM refs) and their distance to the nearest open taxiway centreline (m): %s; a taxiway label OSM lacks would lie within %.0f m' % (sorted(other), LABEL_ON_M))
    bad_l = [l for l in lab if l[3] is None or l[3] > LABEL_TOL]
    say('   %d taxiway label glyphs on the diagram; distance to the nearest OSM way with the same ref: %s m; beyond %.0f m: %s' % (
        len(lab), ', '.join('%s %.1f' % (l[0], l[3]) for l in sorted(lab, key=lambda l: l[0]) if l[3] is not None), LABEL_TOL, bad_l or 'none'))
    al = sorted({l[0] for l in lab}); osm = sorted({w['ref'] for w in D['taxiways'] if w['ref']})
    say('   refs on the diagram %s; OSM refs %s; missing in OSM %s; OSM only %s' % (al, osm, sorted(set(al) - set(osm)), sorted(set(osm) - set(al))))
    if osm != al or bad_l: hard.append('taxiway refs vs AL-5015 labels')
    if al != sorted(D['checks_at_build']['taxiway_refs_al5015']): say('   NOTE: the build list taxiway_refs_al5015 %s differs from the PDF labels' % D['checks_at_build']['taxiway_refs_al5015'])
    inf_refs = [(w['id'], w['ref'], w.get('ref_note', '')[:90]) for w in D['taxiways'] if w.get('ref_src') == 'inf']
    say('   ways whose OSM ref the diagram does not support along the way (ref_src inf, read by eye): %d' % len(inf_refs))
    for t in inf_refs: say('      %s %s: %s...' % t)
    for ref, ft in (('A1', 100), ('Z1', 94)):
        ws = [w for w in D['taxiways'] if w['ref'] == ref]; ok = all(w.get('max_wingspan_ft') == ft for w in ws)
        say('   %s: %d way(s), wingspan limit %s ft on all: %s' % (ref, len(ws), ft, ok))
        if not ok or not ws: hard.append('wingspan limit %s' % ref)
    tl = [w for w in D['taxilanes'] if w['ref']]
    say('   taxilanes with a ref: %d (AL-5015 names none)' % len(tl))
    sn = [w for w in D['taxiways'] + D['taxilanes'] if w['evidence']['naip_paint'].get('snapped_len_m')]
    say('   NAIP paint snapping: %d of %d ways moved (%.0f m), largest shift %.2f m: %s' % (len(sn), len(D['taxiways']) + len(D['taxilanes']), sum(w['evidence']['naip_paint']['snapped_len_m'] for w in sn),
                                                                                       max([w['evidence']['naip_paint']['max_shift_m'] for w in sn] or [0]),
                                                                                       ', '.join('%s %s (trigger: %s)' % (w['id'], w['ref'] or '-', ' + '.join((w['evidence']['naip_paint']['faint'].get('fit') or {}).get('trigger', ['?']))) for w in sn)))
    hard += paint_check(D, FE)
    hard += topology_check(D, FE)
    onr = [(w['id'], w['ref'], w['on_runway']['len_m']) for w in D['taxiways'] if w.get('on_runway', {}).get('runway_overlap')]
    say('   taxiway ways with > 50 m inside a NASR runway rectangle (on_runway.runway_overlap): %d %s' % (len(onr), onr))
    # widths (round-1 re-check: obs widths with IQRs of 11-22 m, and values from 1-4 stations under a note saying null)
    wd = [w['width'] for w in D['taxiways'] + D['taxilanes'] if w['status'] == 'open']
    w_obs = [x for x in wd if x.get('naip_src') == 'obs']; w_inf = [x for x in wd if x.get('naip_src') == 'inf']
    w_bad = [x for x in wd if (x.get('naip_src') == 'obs' and (x['naip_stations'] < B.WIDTH_N_MIN or x['naip_grey_iqr_m'] > B.WIDTH_IQR_MAX)) or
             (x['naip_stations'] < B.WIDTH_N_MIN and x.get('naip_grey_width_m') is not None) or (x.get('naip_src') == 'inf' and not x.get('naip_reason'))]
    say('   widths: NAIP grey width obs (>= %d stations, IQR <= %.1f m) on %d of %d open ways (median %s m, IQR %s m); inf with a reason (IQR larger) on %d; no value (< %d stations) on %d; the AC default [inf] is on all. Rule violations: %d' % (
        B.WIDTH_N_MIN, B.WIDTH_IQR_MAX, len(w_obs), len(wd), r1(np.median([x['naip_grey_width_m'] for x in w_obs])) if w_obs else None,
        [x['naip_grey_iqr_m'] for x in w_obs], len(w_inf), B.WIDTH_N_MIN, sum(1 for x in wd if x['naip_grey_width_m'] is None), len(w_bad)))
    if w_bad: hard.append('taxiway width src')

    # ------------------------------------------------------------------------------------------- 4/5. spots on pavement, not in buildings
    say('\n4./5. Parking spots on pavement, not in buildings')
    P = D['parking']
    aprons = prep(unary_union([Polygon(a['ring']).buffer(0) for a in D['aprons']]))
    lanes = prep(unary_union([LineString(w['pts']).buffer(PAVE_TWY) for w in D['taxiways'] + D['taxilanes'] if w['status'] == 'open']))
    blds = [(h['id'], Polygon(h['ring']).buffer(0)) for h in D['hangars']] + [(b['id'], Polygon(b['ring']).buffer(0)) for b in D['buildings'] if b.get('ring')]
    N24 = Naip('2024')
    how = Counter(); off = []; inb = []
    for s in P:
        pt = Point(s['x'], s['z'])
        if aprons.contains(pt): how['OSM apron'] += 1
        elif lanes.contains(pt): how['OSM taxiway/taxilane +-%.1f m' % PAVE_TWY] += 1
        else:
            a = np.linspace(-2, 2, 9); X, Z = np.meshgrid(a + s['x'], a + s['z']); m = np.hypot(X - s['x'], Z - s['z']) <= 2.0
            R_, G_, B_ = (N24.sample(X[m], Z[m], k) for k in 'RGB')
            mx = np.maximum(np.maximum(R_, G_), B_); mn = np.minimum(np.minimum(R_, G_), B_)
            sat = float(np.median((mx - mn) / np.maximum(mx, 1))); eg = float(np.median(G_ - (R_ + B_) / 2))
            if sat < SAT_MAX and eg < EG_MAX: how['NAIP 2024 grey only'] += 1; off.append((s['id'], s['kind'], round(sat, 3), round(eg, 1), 'pass'))
            else: how['NOT on pavement'] += 1; off.append((s['id'], s['kind'], round(sat, 3), round(eg, 1), 'FAIL'))
        for bid, pg in blds:
            if pg.contains(pt): inb.append((s['id'], bid))
    say('   %d spots: %s' % (len(P), dict(how)))
    for o in off: say('   off OSM pavement: %s %s NAIP saturation %.3f, excess green %.1f -> %s' % o)
    say('   spots inside a building footprint: %d %s' % (len(inb), inb))
    if inb: hard.append('spot in building')
    if any(o[4] == 'FAIL' for o in off): hard.append('spot off pavement')

    # ------------------------------------------------------------------------------------------- 6. spacing vs size
    say('\n6. Spot spacing vs size class (FAA AC 150/5300-13B Chg 1)')
    pdf = os.path.join(HWD, 'refs', 'cache', 'faa', 'ac150_5300_13b_chg1_p136_181_284-288.pdf')
    txt = re.sub(r'\s+', ' ', subprocess.run(['pdftotext', '-layout', pdf, '-'], check=True, capture_output=True, text=True).stdout)
    for where, q in AC_QUOTES:
        found = re.sub(r'\s+', ' ', q) in txt
        say('   quote %s "%s": %s' % (where, q, 'found in the official text' if found else 'NOT FOUND'))
        if not found: hard.append('AC quote')
    W = [s for s in P if s['kind'] != 'helipad']; H = [s for s in P if s['kind'] == 'helipad']
    heli_def = min(s['size']['max_rotor_m'] for s in H if s['size'].get('max_rotor_m'))
    gat = json.load(open(os.path.join(HWD, 'data', 'ga_types.json')))['types']
    def tspan(t):
        g = gat.get(t) or {}; v = [x for x in (g.get('wingspan_m'), g.get('wingspan_winglets_m')) if x]
        return max(v) if v else None
    def types_of(ev):
        out = Counter()
        for k in ('types',): out.update({t: n for t, n in (ev.get(k) or {}).items() if t != '?'})
        for k in ('adsb', 'adsb_signal_edges'):
            for a in ev.get(k, []): out.update({t: n for t, n in (a.get('types') or {}).items() if t != '?'})
        for m in ev.get('merged_duplicates', []): out.update(types_of(m['evidence']))
        return out
    c172 = gat['C172']['length_m'] / tspan('C172')
    def ratio(s):
        """fuselage length / span of the widest observed type with both in the FAA ACD, else the C172's (recounted here
        from the evidence, not read from the spot's planform field)"""
        best = None
        for t in sorted(types_of(s['evidence'])):
            sp_ = tspan(t); ln = (gat.get(t) or {}).get('length_m')
            if sp_ and ln and (best is None or sp_ > best[0]): best = (sp_, ln / sp_)
        return best[1] if best else c172
    RAT = {s['id']: ratio(s) for s in W}
    rat_bad = [(s['id'], round(RAT[s['id']], 2), s['size'].get('planform', {}).get('length_per_span')) for s in W if round(RAT[s['id']], 2) != s['size'].get('planform', {}).get('length_per_span')]
    say('   sizing planform (round-1 re-check: the wing alone left out the fuselage): wing segment across the heading + fuselage of span x length/span (FAA ACD of the widest observed type, else C172 %.3f) along it, %.0f %% ahead of the reference point; without a heading a disc of radius span x max(1/2, (1 - that share) x length/span), which holds the planform in every heading. Recounted length/span agrees with every spot\'s planform field: %s' % (
        c172, 100 * B.FUS_FWD_FRAC, 'yes' if not rat_bad else 'NO %s' % rat_bad[:6]))
    if rat_bad: hard.append('planform length/span')

    def shape(s, key='max_span_m', nose=True):
        if s['kind'] == 'helipad': return Point(s['x'], s['z']).buffer((s['size'].get('max_rotor_m') or heli_def) / 2, 32)
        sp = max(s['size'][key], 0.005); r = RAT[s['id']]
        if s['heading'] is None:      # the spot's recorded disc (round 2: radius / span in size.planform.disc_radius_per_span;
            return Point(s['x'], s['z']).buffer(sp * disc_k(s), 64)   # builds before round 2: diameter span x max(1, ratio))
        return headed(s['x'], s['z'], s['heading'], sp, r, nose)
    def disc_k(s):
        k = s['size'].get('planform', {}).get('disc_radius_per_span')
        return k if k is not None else max(1.0, RAT[s['id']]) / 2
    def headed(x, z, hdg, sp, r, nose=True):
        h = math.radians(hdg); u = np.array([math.cos(h), math.sin(h)]); f = np.array([math.sin(h), -math.cos(h)]); c = np.array([x, z])
        L = r * sp
        return unary_union([LineString([tuple(c - u * sp / 2), tuple(c + u * sp / 2)]),
                            LineString([tuple(c + f * (L * B.FUS_FWD_FRAC if nose else 0.0)), tuple(c - f * L * (1 - B.FUS_FWD_FRAC))])])
    # round-2 re-check: the heading-less disc (span x max(1, ratio) across) left the tail of the build's own planform
    # outside. Hard: for every spot without a heading, the disc holds the wing + fuselage planform at every heading (5 deg steps)
    nh_bad = []
    for s in W:
        if s['heading'] is not None: continue
        for key in ('max_span_m', 'capacity_span_m'):
            sp = s['size'][key]
            if sp <= 0.01: continue
            dsc = shape(s, key).buffer(0.005)
            if not all(dsc.contains(headed(s['x'], s['z'], hd, sp, RAT[s['id']])) for hd in range(0, 360, 5)): nh_bad.append((s['id'], key))
    say('   spots without a heading: %d; their recorded disc (size.planform.disc_radius_per_span) holds the wing + fuselage planform at every heading (5 deg steps) at both sizes: %s' % (
        sum(1 for s in W if s['heading'] is None), 'yes' if not nh_bad else 'NO %s' % nh_bad[:8]))
    if nh_bad: hard.append('heading-less disc does not hold the planform')
    # door spots: the only spots whose own hangar may be entered (by the nose); verified here from the geometry
    door_bad = []
    for s in W:
        if not s.get('door_spot'): continue
        pg = dict(blds)[s['hangar']]; pt = Point(s['x'], s['z']); q = pg.exterior.interpolate(pg.exterior.project(pt))
        hd = math.degrees(math.atan2(q.x - s['x'], -(q.y - s['z']))) % 360
        if pg.exterior.distance(pt) > B.HGR_DOOR_M + 0.05 or abs((hd - s['heading'] + 180) % 360 - 180) > 2.0 or s['kind'] != 'hangar_apron':
            door_bad.append((s['id'], round(pg.exterior.distance(pt), 1), round(hd, 1), s['heading']))
    say('   door spots (an aircraft at its hangar door: ADS-B <= %.0f m from the wall, nose in): %d %s; each within %.0f m of its hangar wall and heading to the nearest wall point: %s' % (
        B.HGR_DOOR_M, sum(1 for s in W if s.get('door_spot')), [s['id'] for s in W if s.get('door_spot')], B.HGR_DOOR_M, 'yes' if not door_bad else 'NO %s' % door_bad))
    if door_bad: hard.append('door spot geometry')
    WH = W + H; pos = np.array([[s['x'], s['z']] for s in WH])
    for key, clear, name in (('max_span_m', WINGTIP, 'AC design size (10 ft)'), ('capacity_span_m', B.CAP_GAP, 'capacity size (%.1f m gap)' % B.CAP_GAP)):
        viol = []; mins = []
        for i in range(len(WH)):
            d = np.hypot(*(pos - pos[i]).T)
            for j in np.nonzero((d < 45) & (np.arange(len(WH)) > i))[0]:
                if WH[i]['kind'] == 'helipad' and WH[j]['kind'] == 'helipad': continue      # pads are fixed, mapped geometry
                if key == 'max_span_m' and any(any(f.startswith('no_design_size') for f in WH[k_]['size'].get('flags', [])) for k_ in (i, j)): continue   # listed below
                c = shape(WH[i], key).distance(shape(WH[j], key)); mins.append((c, WH[i]['id'], WH[j]['id']))
                if c < clear - 0.006: viol.append((WH[i]['id'], WH[j]['id'], round(c, 3)))   # 0.006: sizes are floored to 0.01 m
        mn = min(mins)
        say('   %s: %d spot pairs within 45 m (planforms; helipad spots as discs of their rotor size, unknown = %.1f m, the smallest OSM pad); min clearance %.3f m (%s / %s; required %.3f m); violations %d %s' % (
            name, len(mins), heli_def, mn[0], mn[1], mn[2], clear, len(viol), viol[:10]))
        if viol: hard.append('spacing (%s)' % name)
        if key == 'max_span_m':
            nd_ = [(s_['id'], s_['size'].get('limited_by')) for s_ in W if any(f.startswith('no_design_size') for f in s_['size'].get('flags', []))]
            say('   spots with no AC design size (flag no_design_size: not even a point keeps 10 ft from a higher-priority spot / building; left out of the design-size pair test above, kept in the capacity test): %d %s' % (len(nd_), nd_))
            if any(s_['size']['max_span_m'] > 0 for s_ in W if any(f.startswith('no_design_size') for f in s_['size'].get('flags', []))): hard.append('no_design_size flag')
        bv = []
        for s in W:
            for bid, pg in blds:
                if pg.distance(Point(s['x'], s['z'])) > 45: continue
                own_door = bool(s.get('door_spot') and bid == s.get('hangar'))
                c = shape(s, key, nose=not own_door).distance(pg); need = B.CAP_GAP if own_door else clear
                if c < need - 0.006: bv.append((s['id'], bid, round(c, 2)))
        say('   %s: planform vs every building / hangar outline, the spot\'s own hangar included (door spots: without the nose, %.1f m): violations %d %s' % (name, B.CAP_GAP, len(bv), bv[:8]))
        if bv: hard.append('spot shape in building clearance (%s)' % name)
    say('   (consistency checks: the build sizes the spots with this rule; they show the sizes, the helipads and the buildings agree)')
    sz = Counter(s['size'].get('adg') for s in W)
    say('   AC design size classes (ADG of max_span_m): %s; tie-down max span p10/p50/p90 %s m; capacity p10/p50/p90 %s m' % (
        dict(sz), [round(float(v), 2) for v in np.percentile([s['size']['max_span_m'] for s in W if s['kind'] == 'tiedown'], [10, 50, 90])],
        [round(float(v), 2) for v in np.percentile([s['size']['capacity_span_m'] for s in W if s['kind'] == 'tiedown'], [10, 50, 90])]))
    # duplicates (independent of the sizing)
    R_ = [s for s in W if s['kind'] in ('ramp', 'hangar_apron')]; dup = []
    for i in range(len(R_)):
        for j in range(i + 1, len(R_)):
            d = math.hypot(R_[i]['x'] - R_[j]['x'], R_[i]['z'] - R_[j]['z'])
            if d < B.DUP_M: dup.append((R_[i]['id'], R_[j]['id'], round(d, 1)))
    say('   duplicates: ramp / hangar-apron spot pairs closer than %.1f m (one aircraft seen twice): %d %s' % (B.DUP_M, len(dup), dup))
    if dup: hard.append('duplicate spots')
    # observed types recounted from every adsb.lol type in the evidence
    tight_d = []; tight_c = []; flag_bad = []
    for s in W:
        sp = [tspan(t) for t in types_of(s['evidence'])]; sp = [x for x in sp if x]
        o = max(sp) if sp else None
        if o and o > s['size']['max_span_m'] + 0.01: tight_d.append((s['id'], s['zone'], s['size']['max_span_m'], round(o, 2)))
        if o and o > s['size']['capacity_span_m'] + 0.01: tight_c.append((s['id'], s['zone'], s['size']['capacity_span_m'], round(o, 2)))
        fl = s['size'].get('flags', [])
        if bool(o and o > s['size']['max_span_m'] + 0.01) != ('observed_type_wider_than_design' in fl) or (round(o, 2) if o else None) != s['size'].get('observed_max_span_m'):
            flag_bad.append(s['id'])
    say('   finding (not a failure): %d spots where adsb.lol saw a type wider than the AC design size (types recounted from every stay, signal start / end and merged duplicate in the evidence); %d also wider than the capacity size:' % (len(tight_d), len(tight_c)))
    for t in tight_c: say('      %s %s: capacity %.2f m, observed %.2f m' % t)
    say('   the spots\' own observed_max_span_m / flags agree with this recount: %s' % ('yes' if not flag_bad else 'NO %s' % flag_bad))
    if flag_bad: hard.append('observed-type flags')
    td = [s for s in W if s['kind'] == 'tiedown']
    if td:
        pit = sorted({s['evidence']['row_pitch_m'] for s in td})
        say('   tie-down rows: pitch %s m -> AC design span <= pitch - 10 ft = %s m; capacity (1.0 m gap) %s m; a C172 (FAA ACD 36.1 ft = 11.00 m) parked in such a row leaves %s m wingtip clearance' % (
            pit, [round(p - WINGTIP, 2) for p in pit], [round(p - B.CAP_GAP, 2) for p in pit], [round(p - 11.003, 2) for p in pit]))
    fl_all = Counter(f.split(' (')[0] for s in W for f in s['size'].get('flags', []))
    say('   size flags: %s' % dict(fl_all))
    # independent observations (round-1 re-check: a stay and its own signal start / end were counted as 2-3)
    ST = json.load(open(os.path.join(HWD, 'refs', 'cache', 'adsb', 'hwd_parked_stays.json')))
    ev_all = [(e['x'], e['z'], e['session']) for e in ST['stays'] + ST['signal_edges']]
    obs_bad = []; weak = []
    for s in R_:
        st = s['strength']
        if s['ref_point'] == 'rule_point': continue
        n_ = len(st['naip_aircraft_years']) + st.get('adsb_sessions', 0)     # (missing in builds before round 1)
        if n_ != st['n_observations'] or s['src'] != ('obs' if n_ >= B.N_OBS_MIN else 'inf'): obs_bad.append(s['id'])
        if s['src'] == 'obs':   # recount: sessions of committed stays / signal edges within 8 m (a wide type: half its span + 2 m,
            # as build_airport.BIG_SPAN) of the spot or of a merged duplicate
            sp_ = [tspan(t) for t in types_of(s['evidence'])]; sp_ = max([x for x in sp_ if x] or [0.0])
            rr = max(B.MERGE_RAMP, sp_ / 2 + 2.0 if sp_ > B.BIG_SPAN else 0.0)
            pts = [(s['x'], s['z'])] + [(m['x'], m['z']) for m in s['evidence'].get('merged_duplicates', [])]
            ss_ = {k for x, z, k in ev_all if any(math.hypot(x - a, z - b) <= rr for a, b in pts)}
            if len(st['naip_aircraft_years']) + len(ss_) < B.N_OBS_MIN: weak.append((s['id'], st['naip_aircraft_years'], len(ss_), st.get('adsb_sessions')))
    ua = D.get('unspotted_aircraft') or []
    stale = [(u['x'], u['z'], s_['id']) for u in ua for s_ in P if math.hypot(s_['x'] - u['x'], s_['z'] - u['z']) < 5.0]
    say('   parked aircraft on NAIP 2024 without a spot (unspotted_aircraft, by eye): %d (%s); listed ones that now have a spot within 5 m: %d %s' % (
        len(ua), dict(Counter(u['where'] for u in ua)), len(stale), stale))
    if stale: hard.append('unspotted_aircraft list stale')
    cands, unm, badv, verd = omission_sweep(D, N24)
    say('   omission sweep (round-2 re-check; own code): NAIP 2024 aircraft-mask parts on OSM aprons (buildings cut out) more than %.1f m from every spot, listed unspotted aircraft and reviewed NAIP blob, >= %.0f m2: %d; by-eye verdicts (build_airport.SWEEP_REVIEW) %s; without a verdict: %d %s; verdicts that do not fit (spot not within %.0f m / no listed aircraft within 15 m): %d %s - hard' % (
        B.SWEEP_R, B.SWEEP_MIN_M2, len(cands), dict(verd), len(unm), unm[:12], B.DUP_M + B.SWEEP_R, len(badv), badv[:6]))
    if unm or badv: hard.append('omission sweep: NAIP aircraft-mask part without a verdict')
    acc, acc_bad = naip_accounting(D, N24)
    say('   NAIP 2024 aircraft accounting (round 3; the build\'s blob grouping, own matching): every aircraft blob (extent >= %.0f m) on an OSM apron is a spot (within %.0f m), a listed aircraft or a by-eye verdict; both by-eye centres of a two-aircraft blob have a spot or listed aircraft within %.0f m; split-blob spots lie on a by-eye centre: %s; failures: %d %s - hard' % (
        B.AC_EXT_MIN, B.MERGE_RAMP, B.TWO_MATCH_M, acc, len(acc_bad), acc_bad[:8]))
    if acc_bad: hard.append('NAIP aircraft not accounted for')
    ld = D.get('checks_at_build', {}).get('naip_aircraft_dropped_by_lane_rule')
    if ld is None:
        say('   NAIP aircraft dropped by the lane rule: not recorded in this build (round 3 adds the record)')
    else:
        nacc = [(c['x'], c['z']) for c in ld if c['accounted_by'] == 'NOT ACCOUNTED']
        say('   NAIP 2024 aircraft dropped by the lane rule (build record, %.0f m from an open OSM taxi line): %d; listed %d, by-eye verdict %d, not accounted %d %s - hard' % (
            B.LANE_M, len(ld), sum(c['accounted_by'].startswith('listed') for c in ld), sum(c['accounted_by'].startswith('by-eye') for c in ld), len(nacc), nacc))
        if nacc: hard.append('lane-dropped NAIP aircraft not accounted for')
    say('   ramp / hangar-apron src: n_observations = NAIP years with an aircraft + adsb.lol sessions, obs when >= %d: consistent on every spot: %s' % (B.N_OBS_MIN, 'yes' if not obs_bad else 'NO %s' % obs_bad))
    say('   independent recount (distinct sessions of the committed stays / signal edges within 8 m - for a type wider than %.0f m half its span + 2 m - of an obs spot or its merged duplicates, + NAIP years): obs spots below %d: %d %s - hard (round-1 re-check: HE623S150 was obs on one session)' % (B.BIG_SPAN, B.N_OBS_MIN, len(weak), weak))
    if obs_bad: hard.append('spot src vs independent observations')
    if weak: hard.append('obs spot on fewer than %d independent observations (recount)' % B.N_OBS_MIN)
    # presences recounted from the LOCAL per-aircraft files, without the session numbers (round-2 re-check: the recount
    # above reuses the session numbers, so it could not see that they split one aircraft's uninterrupted presence)
    pres = presence_recount(R_, types_of, tspan)
    if pres is None:
        say('   presence recount: SKIPPED (refs/cache/local/adsb/hwd_parked_stays_local.json or hwd_tracks.pkl not present: gitignored, local only)')
    else:
        weak2, n_spots, n_merge = pres
        say('   presence recount from the local per-aircraft files (own code, not the session numbers): one aircraft\'s events at an obs spot are one presence unless it has a fix > %.0f m from the earlier event in between or the two events are > %.0f m apart, however long the gap; %d obs spots, %d same-aircraft event pairs joined; obs spots below %d (NAIP years + presences): %d %s - hard (no identities printed)' % (
            PRES_LEAVE_M, PRES_SAME_M, n_spots, n_merge, B.N_OBS_MIN, len(weak2), weak2))
        if weak2: hard.append('obs spot on fewer than %d independent presences (local recount)' % B.N_OBS_MIN)
    # spot vs taxiway / taxilane centrelines
    twy = unary_union([LineString(w['pts']) for w in D['taxiways'] if w['status'] == 'open'])
    tln = unary_union([LineString(w['pts']) for w in D['taxilanes'] if w['status'] == 'open'])
    rows = Counter(); rule_bad = []; conn_bad = []; rev_bad = []; conn = []
    for s in W:
        g = shape(s, 'capacity_span_m'); dt, dl = g.distance(twy), g.distance(tln)
        inside = dt < B.TWY_OBJ_M or dl < B.TLN_OBJ_M
        rows[(s['src'], s['kind'], 'inside' if inside else 'clear')] += 1
        if s.get('ref_point') == 'rule_point':
            h = math.radians(s['heading']); u = np.array([math.cos(h), math.sin(h)]); f = np.array([math.sin(h), -math.cos(h)]); c = np.array([s['x'], s['z']])
            L = c172 * B.ADG_SPAN['I']
            ol = unary_union([LineString([tuple(c - u * B.ADG_SPAN['I'] / 2), tuple(c + u * B.ADG_SPAN['I'] / 2)]), LineString([tuple(c + f * L * B.FUS_FWD_FRAC), tuple(c - f * L * (1 - B.FUS_FWD_FRAC))])])
            if ol.distance(twy) < B.TWY_OBJ_M - 0.05 or ol.distance(tln) < B.TLN_OBJ_M - 0.05: rule_bad.append((s['id'], round(ol.distance(twy), 1), round(ol.distance(tln), 1)))
            pl = pave_path(s['x'], s['z'], FE); conn.append((s['id'], None if pl is None else round(pl)))
            if pl is None or pl > B.CONNECT_M * 1.06: conn_bad.append((s['id'], pl))
            rv = s['evidence'].get('review_by_eye', '')
            if not rv.startswith('ok') or rv != B.HGR_REVIEW.get(s.get('hangar')): rev_bad.append(s['id'])
    say('   spot planform (capacity size) vs open taxiway / taxilane centrelines, AC 150/5300-13B Table 4-1 ADG I object distance %.1f / %.1f m: %s' % (
        B.TWY_OBJ_M, B.TLN_OBJ_M, ', '.join('%s %s %s: %d' % (k[0], k[1], k[2], v) for k, v in sorted(rows.items()))))
    say('   rule-made (inferred hangar-apron) spots whose ADG I planform is inside that distance: %d %s' % (len(rule_bad), rule_bad))
    say('   rule-made spots: shortest path over OSM pavement around buildings to an open taxiway / taxilane (8-neighbour Dijkstra on a 1 m grid; build limit %.0f m, +6 %% for the two grid metrics): %s; beyond: %d %s' % (B.CONNECT_M, conn, len(conn_bad), conn_bad))
    say('   rule-made spots with an "ok" by-eye review entry (build_airport.HGR_REVIEW): %d of %d; missing / not ok: %s' % (len(conn) - len(rev_bad), len(conn), rev_bad))
    if rule_bad: hard.append('inferred spot vs taxiway clearance')
    if conn_bad: hard.append('inferred spot not connected to the taxi network')
    if rev_bad: hard.append('inferred spot without by-eye review')

    # ------------------------------------------------------------------------------------------- 7. hot spots
    say('\n7. Hot spots: OSM taxiways inside the AL-5015 ellipse vs the CS text')
    for hs in sorted({h['hs'] for h in D['hotspots']}):
        parts = [h for h in D['hotspots'] if h['hs'] == hs]; inside = sorted({r for h in parts for r in h['taxiways_inside_osm']})
        named = sorted(set(re.findall(r'Twy ([A-Z][0-9]?)', parts[0]['text'])))
        verdict = ('not checkable against the CS (its text names no taxiway)' if not named else
                   'consistent' if set(named) <= set(inside) else 'NOT consistent')
        say('   %-5s (%d ellipse%s) inside %s; CS text names %s -> %s' % (hs, len(parts), 's' if len(parts) > 1 else '', inside, named or '-', verdict))
        if named and not set(named) <= set(inside): hard.append('hot spot %s' % hs)
    say('   (a consistency check of the diagram registration and the OSM refs, not an independent survey)')

    # ------------------------------------------------------------------------------------------- 8. holds
    say('\n8. Holding positions')
    osm_h = [h for h in D['holds'] if not h['id'].startswith('naip:')]; naip_h = [h for h in D['holds'] if h['id'].startswith('naip:')]
    hb = [h for h in osm_h if h['bar']]
    say('   %d OSM holds, %d with a NAIP 2024 bar; |bar - OSM node| along the taxiway: max %.2f m, median %.2f m' % (len(osm_h), len(hb), max(abs(h['bar']['offset_from_osm_m']) for h in hb), float(np.median([abs(h['bar']['offset_from_osm_m']) for h in hb]))))
    # fix round 1: bars painted on NAIP 2024 with no OSM node (review scan). Each must carry a measured bar (contrast >= 15),
    # lie on an OSM taxiway, and sit at a plausible runway-centreline distance (AC 150/5300-13B Table 3-2: 125 ft ADG I/II
    # small, 200 ft / 250 ft larger; accept 110 .. 270 ft).
    bad_naip = [h['id'] for h in naip_h if not h.get('bar') or h['bar'].get('contrast', 0) < 15 or not h.get('way') or not (110 <= h['cl_dist_ft'] <= 270)]
    say('   %d NAIP-only holds (no OSM node): %s; failing the bar / taxiway / centreline-distance test: %d %s - hard' % (len(naip_h),
        ', '.join('%s %s twy %s %d ft (contrast %.1f)' % (h['id'], h['runway'], h.get('twy_ref'), h['cl_dist_ft'], h['bar']['contrast']) for h in naip_h if h.get('bar')), len(bad_naip), bad_naip))
    if bad_naip: hard.append('naip holds')
    for rw in sorted({h['runway'] for h in D['holds']}):
        ds = sorted(h['cl_dist_ft'] for h in D['holds'] if h['runway'] == rw and h['dist_to_runway_m'] < 120)
        say('   %s: distance from the runway centreline (ft) %s' % (rw, ds))

    # ------------------------------------------------------------------------------------------- 9. hygiene
    say('\n9. Data hygiene')
    srcs = set(D['sources']); nel = 0; badel = []
    for k in ('runways', 'taxiways', 'taxilanes', 'aprons', 'holds', 'hotspots', 'helipads', 'hangars', 'buildings', 'markers', 'parking', 'al5015_labels', 'not_placed', 'unspotted_aircraft'):
        for e in D[k]:
            nel += 1
            if e.get('src') not in ('obs', 'inf') or not e.get('refs') or not set(e['refs']) <= srcs: badel.append((k, e.get('id') or e.get('what')))
    say('   %d elements; %d without a valid src / refs %s' % (nel, len(badel), badel[:5]))
    if badel: hard.append('src/refs')
    miss_ids = spot_id_refs(D)
    say('   spot ids named in the data text and in build_airport\'s by-eye records that are not spots of the data (round 3): %d %s - hard' % (len(miss_ids), miss_ids))
    if miss_ids: hard.append('spot id references')
    share = Counter(e['src'] for k in ('runways', 'taxiways', 'taxilanes', 'aprons', 'holds', 'hotspots', 'helipads', 'hangars', 'buildings', 'markers', 'parking') for e in D[k])
    say('   element src shares: %s' % dict(share))
    js = open(os.path.join(HWD, 'data', 'hwd_airport.js'), encoding='utf-8').read()
    body = js[js.index('export const HWD_AIRPORT = ') + len('export const HWD_AIRPORT = '):].rstrip().rstrip(';')
    M = json.load(open(live)); same = json.loads(body) == M
    say('   data/hwd_airport.js carries the same object as data/hwd_airport.json: %s' % same)
    if not same: hard.append('js twin')
    d1 = d1_scan()
    if d1: hard.append('D1')
    d1w = d1_dated_windows()   # D1 decision (d), 2026-11-14
    if d1w: hard.append('D1 dated windows (decision (d))')
    d1t = d1_event_times()   # D1: no clock time of an individual aircraft's event (round 4 iteration 3, F3)
    if d1t: hard.append('D1 event clock times')
    d1h = d1_history_pointers()   # D1: no text points into the repository's past (round 7 iteration 2, Q4; iteration 3, Q3)
    if d1h: hard.append('D1 history pointers')
    d1j = d1_video_jobs()    # D1: the committed sources of the OD3 video jobs date nothing (docs/phase3_video.md section 19)
    if d1j: hard.append('D1 video jobs')
    d1g = _git_none_probs()  # D1: a scan that found no tracked file did not run (round 7, N5)
    if d1g: hard.append('D1 scans without files')
    # session numbers (round 1) must not link an aircraft's separate presences: per session <= 1 signal start, <= 1 end, and
    # all its events within 2 x SESSION_R_M of each other
    import collections
    sys.path.insert(0, os.path.join(HERE, 'adsb'))
    ST = json.load(open(os.path.join(HWD, 'refs', 'cache', 'adsb', 'hwd_parked_stays.json'))); by = collections.defaultdict(list)
    for e in ST['stays']: by[e['session']].append(('stay', e['x'], e['z']))
    for e in ST['signal_edges']: by[e['session']].append((e['kind'], e['x'], e['z']))
    import parked_stays as PS
    # round 2: a session may now hold a parked aircraft's power cycles (end, start, end ...), so starts and ends alternate:
    # their counts differ by at most 1
    sbad = [k for k, v in by.items() if abs(sum(1 for t in v if t[0] == 'start') - sum(1 for t in v if t[0] == 'end')) > 1 or
            max(math.hypot(a[1] - b[1], a[2] - b[2]) for a in v for b in v) > 2 * PS.SESSION_R_M]
    # (round 3: the committed file has no time order, so it cannot tell a power cycle (end, start) from a start then an
    # end; it shows only sessions with both a start and an end, and those with more than one start or end)
    say('   session numbers in refs/cache/adsb/hwd_parked_stays.json (committed file, no time order): %d sessions; %d with both a signal start and an end, %d with more than one start or end; in each, starts and ends differ by <= 1 and all events lie within %.0f m: %s - hard (a necessary condition only: it cannot see time order)' % (
        len(by), sum(1 for v in by.values() if any(t[0] == 'start' for t in v) and any(t[0] == 'end' for t in v)),
        sum(1 for v in by.values() if sum(1 for t in v if t[0] == 'start') > 1 or sum(1 for t in v if t[0] == 'end') > 1),
        2 * PS.SESSION_R_M, 'yes' if not sbad else 'NO %s' % sbad[:10]))
    if sbad: hard.append('D1 session structure')
    sl = session_check_local(ST)
    if sl is None:
        say('   session numbers vs the local per-aircraft files: SKIPPED (refs/cache/local/adsb/ not present: gitignored, local only)')
    else:
        sl_bad, rec = sl
        say('   session numbers vs the local per-aircraft files (round 3; own code, no identity printed): one aircraft per session, consecutive events <= %.0f m apart with no fix > %.0f m away or airborne in between, starts / ends alternating in time, no split of a linked pair, committed = local numbers, summary.session_joins recounted: %s; recount %s - hard' % (
            PS.SESSION_R_M, PS.VISIT_LEAVE_M, 'yes' if not sl_bad else 'NO %s' % sl_bad, json.dumps(rec)))
        say('   what a session number does not show: a departure and return with no fix in between. %d of the %d signal end -> start joins have no fix of the aircraft in between, and %d of them bridge more than %.0f h of recorder outage (poll gaps > %.0f s: %d, %.1f h of the %.1f h recording)' % (
            rec['power_cycle_joins_without_fix_between'], rec['power_cycle_joins'], rec['power_cycle_joins_without_fix_bridging_outage_over_%dh' % round(PS.JOIN_BLIND_S / 3600)],
            PS.JOIN_BLIND_S / 3600, PS.OUTAGE_S, rec['recorder_outages_over_%ds' % PS.OUTAGE_S]['n'], rec['recorder_outages_over_%ds' % PS.OUTAGE_S]['total_h'], rec['recording_span_h']))
        if sl_bad: hard.append('session numbers vs local files')
    miss = sources_coverage()
    if miss: hard.append('SOURCES coverage / provenance')
    # src-like keys in every committed JSON: obs / inf (or null); field-documentation maps are skipped. Phase 2 fix round 3:
    # no exception any more (data/ga_types.json's 'none' for types without an FAA ACD row is null now, tools/types/build_ga_types.py)
    root = os.path.dirname(HWD); bad_src = []; doc_maps = ('src_legend', 'parking_fields', 'stay_fields', 'hold_fields', 'field_definitions', 'fields')
    for f in sorted(_git_files('hwd3d')):
        if not f.endswith('.json'): continue
        vals = Counter()
        def walk(o, inside_doc=False):
            if isinstance(o, dict):
                for k, v in o.items():
                    if not inside_doc and (k == 'src' or k.endswith('_src')) and not isinstance(v, (dict, list)): vals[(k, v)] += 1
                    walk(v, inside_doc or k in doc_maps or k.endswith('_fields'))
            elif isinstance(o, list):
                for v in o: walk(v, inside_doc)
        walk(json.load(open(os.path.join(root, f))))
        b = {'%s=%r' % k: n for k, n in vals.items() if k[1] not in ('obs', 'inf', None)}
        if b: bad_src.append((os.path.relpath(os.path.join(root, f), HWD), b))
    say('   src / *_src values other than obs / inf / null in committed JSON (field-documentation maps skipped): %s' % (bad_src or 'none'))
    if bad_src: hard.append('src values')

    mp = sys.argv[sys.argv.index('--merged') + 1] if '--merged' in sys.argv else live; M = json.load(open(mp))   # 10
    if 'base' in M: hard += merged_check(M, mp)
    else: say('\n10. %s is still the file of phase 1' % os.path.relpath(mp, HWD)); hard += [] if open(mp, 'rb').read() == open(base, 'rb').read() else ['data/hwd_airport.json is neither merged nor the file of phase 1']

    say('\nRESULT: %s' % ('ALL HARD CHECKS PASSED' if not hard else 'FAILED: ' + '; '.join(hard)))
    os.makedirs(os.path.join(HWD, 'out', 'phase1', 'g5'), exist_ok=True)
    open(os.path.join(HWD, 'out', 'phase1', 'g5', 'check_airport.txt'), 'w').write('\n'.join(OUT) + '\n')
    return 1 if hard else 0


if __name__ == '__main__':
    sys.exit(main())
