#!/usr/bin/env python3
"""Identity check of the built page (docs/phase6_page.md section 3; called by build_page.mjs).

Every file of the page is searched for the registrations, callsigns, operators' record names and 24-bit addresses of the aircraft in the
recorded window (tools/live/build_replay.py originals(): read from the committed recording into memory, never written, never printed) and
for the addresses and registrations of the whole recording with --all. The base64 parts of the aircraft models are put together again and
the JSON part of each .glb is searched. Prints counts and file names only. Exit code 1 on any hit.

usage: python3 -B tools/page/check_ident.py out/page --from <epoch s> --until <epoch s> [--all]
"""
import argparse, base64, glob, json, os, re, struct, sys, time

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'live')); sys.path.insert(0, ROOT)
import build_replay as R  # noqa: E402
import hwd_live_server as S  # noqa: E402
import recio  # noqa: E402,F401

WORD = re.compile(r'(?<![\w.#])[A-Za-z0-9~][A-Za-z0-9~-]{3,}(?![\w.])')
QUOTED = re.compile(r'["\'`]([A-Za-z0-9~-]{4,12})["\'`]')


def tokens(s):
    """Words that could be an identity: any with a letter in it, and any quoted one (a bare number is data)."""
    w = {x.lower() for x in WORD.findall(s) if re.search('[A-Za-z]', x) and re.search('[0-9]', x)}
    return w | {x.lower() for x in QUOTED.findall(s)}


def glb_json(b):
    if b[:4] != b'glTF': return ''
    n = struct.unpack('<I', b[12:16])[0]; return b[20:20 + n].decode('utf8', 'replace')


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('dir'); ap.add_argument('--from', dest='t0', type=float, required=True); ap.add_argument('--until', dest='t1', type=float, required=True)
    ap.add_argument('--all', action='store_true', help='also the whole recording (minutes)'); a = ap.parse_args()
    mx = S.Mictronics()
    while mx.enabled and not mx.ready and mx.err is None: time.sleep(0.2)
    if not mx.enabled: mx = None
    ids, _ = R.originals(S.REC_PACK, a.t0, a.t1, 60.0, 60000.0, mx)     # every aircraft of the recording in that hour, not only those in the pack
    if a.all:
        for f in sorted(glob.glob(os.path.join(ROOT, '..', 'sfo3d', 'refs', 'cache', 'rec_pack', 'adsblol_*.jsonl.xz'))):
            m = re.search(r'(\d{4})(\d\d)(\d\d)_(\d\d)', os.path.basename(f))
            if m: t = R.B.parse_t(f'{m[1]}-{m[2]}-{m[3]}T{m[4]}:00Z'); ids |= R.originals(S.REC_PACK, t, t + 3600, 60.0, 60000.0, mx)[0]
    ids = {i for i in ids if len(i) >= 4 and re.search('[0-9]', i)}
    if len(ids) < 50: sys.exit('check_ident: the recording of this window was not read (too few identities) - nothing was checked')
    parts, n, hits = {}, 0, []
    for d, _, fs in os.walk(a.dir):
        for f in sorted(fs):
            p = os.path.join(d, f); rel = os.path.relpath(p, a.dir); m = re.match(r'(.*\.glb)\.(\d+)\.js$', rel)
            if m: parts.setdefault(m[1], {})[int(m[2])] = p; continue
            if re.search(r'\.(jpg|png|webp|woff2)$', f): continue
            s = open(p, encoding='utf8').read(); n += 1
            if re.search(r'export default "', s): s = json.loads(s[s.index('"'):s.rindex('"') + 1])
            found = tokens(s) & ids
            if found: hits.append((rel, len(found)))
    for g, q in parts.items():
        b = b''.join(base64.b64decode(re.search(r"'([^']*)'", open(q[k]).read())[1]) for k in sorted(q)); n += 1
        found = tokens(glb_json(b)) & ids
        if found: hits.append((g, len(found)))
    print(f'[page] identity check: {n} files against {len(ids)} registrations, callsigns and addresses of the recording: {sum(h[1] for h in hits)} found')
    for r, k in hits: print(f'[page]   {r}: {k}')
    sys.exit(1 if hits else 0)


if __name__ == '__main__':
    main()
