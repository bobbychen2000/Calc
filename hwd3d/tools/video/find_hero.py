#!/usr/bin/env python3
"""Find the hero movement of an OD3 video case in the committed recordings, BY RULE (docs/phase3_video.md section 3; used by
tools/video/build_jobs.mjs). Nothing here names a date, a time or an identity: the rule reads every recorded hour.

The rule. Candidates are the stretches of one aircraft of the case's ICAO type inside the replay packs' area (within 8 NM of
the ARP, at or below 5,000 ft or on the ground; a silence longer than 30 min starts a new stretch), not flagged LADD / PIA,
with the case's event on the case's runway:
  take-off  the last ground -> air change with the last ground report within 2.5 km of the ARP ("at HWD"); the first airborne
            report after it lies within 60 m of the runway's centreline line, on a track within 20 deg of the runway heading;
  landing   the last air -> ground change, never airborne again in the stretch (a full stop); the first ground report after it
            lies on the runway (within 30 m of the centreline, between its ends), rolling at 30 kt or more within 20 deg of it.
The stretch with the most ground reports at HWD wins (the director's own rule, js/video/director.js selectHero), then the one
with the most reports.

Output (stdout, one JSON line; read by build_jobs.mjs, which never prints it):
  { n: candidates, first, last: epoch s of the stretch's first / last report (time the recorder received it),
    anchor: epoch s, the whole minute nearest to the first report after the event's recorder hole }
This is the time of a real movement (D1): it may only be written under out/ (gitignored). Run by hand it needs --show.

usage: python3 -B tools/video/find_hero.py --type SF50 --event takeoff --runway 28L --show
"""
import argparse, json, math, os, sys

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
for p in (ROOT, os.path.join(ROOT, 'tools', 'live'), os.path.join(ROOT, 'tools', 'common')): sys.path.insert(0, p)
import hwd_live_server as S  # noqa: E402
import hwd_frame as F  # noqa: E402
import build_replay as R  # noqa: E402

SPLIT_S = 1800.0      # a silence this long starts a new stretch
HWD_M = 2500.0        # "at HWD" (js/video/director.js HWD_R)


def runway(name):
    """(origin x, z of the named end's pavement, unit direction, length m) from data/hwd_airport.json, world frame"""
    A = json.load(open(os.path.join(ROOT, 'data', 'hwd_airport.json')))
    for r in A['runways']:
        for e, o in ((r['ends'][0], r['ends'][1]), (r['ends'][1], r['ends'][0])):
            if e['id'] == name:
                L = math.hypot(o['x'] - e['x'], o['z'] - e['z'])
                return (e['x'], e['z']), ((o['x'] - e['x']) / L, (o['z'] - e['z']) / L), L
    sys.exit('no runway end ' + name)


def on_axis(rwy, q):
    """along / across (m) of a report on the runway axis, and the angle (deg) of its track to it"""
    (ox, oz), (dx, dz), L = rwy; px, pz = q['x'] - ox, q['z'] - oz
    hdg = math.degrees(math.atan2(dx, -dz)); trk = q['trk']
    return px * dx + pz * dz, -px * dz + pz * dx, 180.0 if trk is None else abs((trk - hdg + 540) % 360 - 180)


def candidates(typ, event, rwy):
    per = {}
    for t, _, r in S.replay_records(S.REC_PACK):
        for a in S.window_filter(r['d'].get('ac'), R.RADIUS_NM, R.MAX_ALT_FT):
            if a.get('t') != typ or a.get('lat') is None: continue
            x, z = F.wgs84_to_world(a['lat'], a['lon']); trk = a.get('track'); trk = a.get('true_heading') if trk is None else trk
            L = per.setdefault(a['hex'], [[]])
            if L[-1] and t - L[-1][-1]['t'] > SPLIT_S: L.append([])
            L[-1].append({'t': t, 'fix': t - (a.get('seen_pos') or 0), 'x': x, 'z': z, 'g': a.get('alt_baro') == 'ground', 'gs': a.get('gs') or 0,
                          'trk': trk, 'flag': bool((a.get('dbFlags') or 0) & 12)})
    for stretches in per.values():
        for L in stretches:
            if any(q['flag'] for q in L): continue
            at = lambda q: q['g'] and math.hypot(q['x'], q['z']) < HWD_M
            ch = [i for i in range(1, len(L)) if L[i]['g'] != L[i - 1]['g']]
            if not ch: continue
            i = ch[-1]; q = L[i]; along, across, dh = on_axis(rwy, q)
            if event == 'takeoff': ok = not q['g'] and at(L[i - 1]) and abs(across) < 60 and dh < 20
            else: ok = at(q) and 0 <= along <= rwy[2] and abs(across) < 30 and dh < 20 and q['gs'] >= 30
            if ok: yield sum(map(at, L)), len(L), L[0]['t'], L[-1]['t'], q['fix']


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--type', required=True); ap.add_argument('--event', choices=['takeoff', 'landing'], required=True)
    ap.add_argument('--runway', default='28L'); ap.add_argument('--show', action='store_true', help='print the times (without it nothing is printed, wherever stdout goes)')
    a = ap.parse_args()
    if not a.show: sys.exit('the result is the time of a real movement (D1): local use only, pass --show')
    C = sorted(candidates(a.type, a.event, runway(a.runway)), key=lambda c: c[:2], reverse=True)
    if not C: sys.exit('no ' + a.type + ' ' + a.event + ' on ' + a.runway + ' in the recordings')
    if len(C) > 1 and C[0][:2] == C[1][:2]: sys.exit('the rule does not decide between two movements')
    print(json.dumps({'n': len(C), 'first': C[0][2], 'last': C[0][3], 'anchor': round(C[0][4] / 60.0) * 60}))


if __name__ == '__main__':
    main()
