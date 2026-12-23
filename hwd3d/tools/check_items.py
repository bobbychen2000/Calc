#!/usr/bin/env python3
"""Check docs/OPEN_ITEMS.md, the one written list of every open item.

    python3 -I hwd3d/tools/check_items.py                 # check, count by state, area and owner; exit code 1 on a fault
    python3 -I hwd3d/tools/check_items.py --write-counts  # the same, and bring the table of counts in the list up to date
    python3 -I hwd3d/tools/check_items.py --owner "you"   # print the open items of one owner

What it checks
  1. Every row has six columns (four in the table "Done and confirmed"), a number like T-012 whose letter fits its section
     (the done table holds all areas), an item, a source, a known owner, one of the three states and a non-empty last column.
  2. An item that is being worked on says "queued:", "running:" or "to confirm:" at the start of the last column; an item that
     is left out gives a reason; a done item gives its confirmation.
  3. Numbers are unique, and no number of an area is missing between 001 and the highest one (a deleted row shows up here).
  4. Every item that the readers collected (out/items/*.json) has at least one number (out/items/merge_map.json), and that
     number is in the list. out/ is not committed; without it this part is skipped, and the check says so.
  5. The table of counts at the top equals the list.
Standard library only.
"""
import collections, glob, json, os, re, sys

HWD = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LIST = os.path.join(HWD, 'docs', 'OPEN_ITEMS.md')
ITEMS = os.path.join(HWD, 'out', 'items')
MAP = os.path.join(ITEMS, 'merge_map.json')
AREAS = {'Q': 'Decisions', 'T': 'Traffic', 'W': 'Web page', 'A': 'Aircraft', 'R': 'Picture and light', 'F': 'Airport', 'U': 'App',
         'D': 'Relay and data', 'P': 'Privacy', 'S': 'Shared parts', 'V': 'Films', 'X': 'Process and documents'}
STATES = ('being worked on', 'left out', 'done')
OWNERS = ('main session', 'traffic (round 8 workflow)', 'page (page workflow)', 'aircraft library F', 'renderer R', 'builders T1-T4',
          'integration I', 'gear-well agent', 'Hayward later round', 'SFO', 'Hongqiao', 'you')
WAIT = ('queued:', 'running:', 'to confirm:')
NUM = re.compile(r'^([A-Z])-(\d{3,})$')
BEGIN, END = '<!-- counts:begin -->', '<!-- counts:end -->'


def cells(line):
    return [c.strip() for c in line.strip().strip('|').split('|')]


def read(text):
    """-> (rows, faults). A row is a dict: no, item, src, owner, state, last, line."""
    rows, bad, section, done, skip = [], [], None, False, False
    for ln, line in enumerate(text.split('\n'), 1):
        if BEGIN in line: skip = True
        if END in line: skip = False; continue
        if line.startswith('## '):
            m = re.search(r'\(([A-Z])\)\s*$', line); section = m and m.group(1); done = line.startswith('## Done')
        if skip or not line.startswith('|') or re.match(r'^\|\s*(No\.|-{3})', line): continue
        c = cells(line); want = 4 if done else 6
        if len(c) != want:
            bad.append('line %d: %d columns instead of %d: %s' % (ln, len(c), want, line[:60])); continue
        r = dict(no=c[0], item=c[1], src=c[2], owner='' if done else c[3], state='done' if done else c[4], last=c[-1], line=ln)
        rows.append(r); m = NUM.match(r['no'])
        if not m or m.group(1) not in AREAS: bad.append('line %d: %r is not a number of this list' % (ln, r['no'])); r['no'] = ''; continue
        if not done and m.group(1) != section: bad.append('%s stands in the section %s' % (r['no'], section))
        for k, what in (('item', 'text'), ('src', 'source'), ('last', 'last column')):
            if not r[k].strip(' -.?'): bad.append('%s has no %s' % (r['no'], what))
        if done: continue
        if r['owner'] not in OWNERS: bad.append('%s: unknown owner %r' % (r['no'], r['owner']))
        if r['state'] not in STATES: bad.append('%s: unknown state %r' % (r['no'], r['state']))
        if r['state'] == 'being worked on' and not r['last'].startswith(WAIT):
            bad.append('%s: the last column must start with one of %s' % (r['no'], ', '.join(WAIT)))
        if r['state'] == 'left out' and len(r['last']) < 20: bad.append('%s: left out without a reason' % r['no'])
    if not rows: bad.append('no rows found')
    return rows, bad


def numbers(rows):
    bad, seen, per = [], {}, collections.defaultdict(set)
    for r in rows:
        if not r['no']: continue
        if r['no'] in seen: bad.append('%s is used twice (lines %d and %d)' % (r['no'], seen[r['no']], r['line']))
        seen[r['no']] = r['line']; m = NUM.match(r['no']); per[m.group(1)].add(int(m.group(2)))
    for a, s in per.items():
        gap = sorted(set(range(1, max(s) + 1)) - s)
        if gap: bad.append('missing numbers: %s' % ', '.join('%s-%03d' % (a, n) for n in gap[:20]))
    return bad, set(seen)


def mapped(known):
    """Every collected item -> at least one number of the list."""
    files = [f for f in sorted(glob.glob(os.path.join(ITEMS, '*.json'))) if os.path.basename(f) != os.path.basename(MAP)]
    if not files or not os.path.exists(MAP): return [], 'collected items: not on this machine, not checked'
    mp, bad, n = json.load(open(MAP, encoding='utf-8')), [], 0
    for f in files:
        name = os.path.basename(f); items = json.load(open(f, encoding='utf-8')); m = mp.get(name, {})
        for i in range(len(items)):
            n += 1; to = m.get(str(i)) or []
            if not to: bad.append('%s item %d has no number' % (name, i))
            bad += ['%s item %d points to %s, which is not in the list' % (name, i, t) for t in to if t not in known]
        bad += ['%s item %s is mapped but not in the file' % (name, k) for k in m if not (k.isdigit() and int(k) < len(items))]
    return bad, 'collected items: %d in %d files, %d without a number' % (n, len(files), sum('has no number' in b for b in bad))


def table(rows):
    c = collections.Counter((r['no'][:1], r['state']) for r in rows if r['no'])
    out = ['| Area | Being worked on | Left out | Done | All |', '|---|---|---|---|---|']
    for a, name in AREAS.items():
        v = [c[a, s] for s in STATES]; out.append('| %s (%s) | %d | %d | %d | %d |' % (name, a, *v, sum(v)))
    v = [sum(c[a, s] for a in AREAS) for s in STATES]
    return '\n'.join(out + ['| All | %d | %d | %d | %d |' % (*v, sum(v))])


def main(argv):
    with open(LIST, encoding='utf-8') as f: text = f.read()
    rows, bad = read(text)
    b, known = numbers(rows); bad += b
    b, note = mapped(known); bad += b
    if '--owner' in argv:
        who = argv[argv.index('--owner') + 1]
        for r in rows:
            if r['owner'] == who and r['state'] == 'being worked on': print('%s  %s\n       %s' % (r['no'], r['item'], r['last']))
        return 0
    tab = table(rows)
    if BEGIN not in text or END not in text: bad.append('the marks of the table of counts are missing')
    else:
        a, rest = text.split(BEGIN, 1); old, z = rest.split(END, 1)
        if old.strip() != tab:
            if '--write-counts' in argv:
                with open(LIST, 'w', encoding='utf-8') as f: f.write(a + BEGIN + '\n' + tab + '\n' + END + z)
                print('table of counts written')
            else: bad.append('the table of counts is out of date (run with --write-counts)')
    print(tab)
    own = collections.Counter(r['owner'] for r in rows if r['state'] == 'being worked on')
    print('being worked on, by owner: ' + ', '.join('%s %d' % (o, own[o]) for o in OWNERS if own[o]))
    w = collections.Counter(next((x for x in WAIT if r['last'].startswith(x)), '?') for r in rows if r['state'] == 'being worked on')
    print('being worked on, by kind: ' + ', '.join('%s %d' % (k.rstrip(':'), n) for k, n in w.most_common()))
    print(note)
    for x in bad[:60]: print('FAULT ' + x)
    if len(bad) > 60: print('... and %d more faults' % (len(bad) - 60))
    print('FAILED: %d faults' % len(bad) if bad else 'OK: %d items' % len(rows))
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
