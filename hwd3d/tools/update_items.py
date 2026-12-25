#!/usr/bin/env python3
"""Change docs/OPEN_ITEMS.md, the one written list of open items (standard library only).

  python3 -I tools/update_items.py set  <No.> <state> <last column> [owner]     state: done | being worked on | left out | -  (- keeps it)
  python3 -I tools/update_items.py add  <area letter> <item> <found in> <owner> <state> <last column>
  python3 -I tools/update_items.py apply <file.json>                            [{ "no", "state", "last", "owner"? }, ..]

A row that is done moves to the table "Done and confirmed"; its last column is the confirmation. Afterwards: python3 -I tools/check_items.py --write-counts"""
import json, os, re, sys

P = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'docs', 'OPEN_ITEMS.md')
clean = lambda t: re.sub(r'\s+', ' ', str(t)).replace(' | ', ' / ').replace('|', '/').strip()

def split(line): return [c.strip() for c in line.strip().strip('|').split('|')]
def done_start(L): return next(k for k, x in enumerate(L) if x.startswith('## Done'))
def table_end(L, k):
    while k + 1 < len(L) and L[k + 1].startswith('|'): k += 1
    return k
def put_done(L, c):   # traffic has a table of its own: its rows name recorded hours, and the privacy check reads a table as one text
    a = done_start(L); a = next((i for i in range(a, len(L)) if L[i].startswith('### Done: traffic')), a) if c[0].startswith('T-') else a
    k = next(i for i in range(a, len(L)) if L[i].startswith('| No.')); L.insert(table_end(L, k) + 1, '| ' + ' | '.join(c) + ' |')

def set_row(L, no, state, last, owner=None):
    at = [k for k, x in enumerate(L) if x.startswith(f'| {no} |')]
    if len(at) != 1: raise SystemExit(f'{no}: {len(at)} rows')
    k, c, last = at[0], split(L[at[0]]), clean(last); was_done = len(c) == 4
    if state == 'done':
        L.pop(k); put_done(L, [c[0], c[1], c[2], last]); return
    if was_done:   # opened again
        L.pop(k); c = [c[0], c[1], c[2], owner or 'main session', state, last]; h = next(i for i, x in enumerate(L) if re.search(r'^## .*\(%s\)\s*$' % no[0], x))
        t = next(i for i in range(h, len(L)) if L[i].startswith('| No.')); L.insert(table_end(L, t) + 1, '| ' + ' | '.join(c) + ' |'); return
    if state != '-': c[4] = state
    if owner: c[3] = owner
    c[5] = last; L[k] = '| ' + ' | '.join(c) + ' |'

def add_row(L, area, item, src, owner, state, last):
    n = max([int(m.group(1)) for x in L for m in [re.match(r'\| %s-(\d+) \|' % area, x)] if m] or [0]) + 1; no = f'{area}-{n:03d}'
    c = [no, clean(item), clean(src), owner, state, clean(last)]
    if state == 'done': put_done(L, [no, c[1], c[2], c[5]]); return no
    h = next(i for i, x in enumerate(L) if re.search(r'^## .*\(%s\)\s*$' % area, x)); t = next(i for i in range(h, len(L)) if L[i].startswith('| No.'))
    L.insert(table_end(L, t) + 1, '| ' + ' | '.join(c) + ' |'); return no

if __name__ == '__main__':
    a = sys.argv[1:]; L = open(P, encoding='utf-8').read().split('\n')
    if a[0] == 'set': set_row(L, *a[1:5])
    elif a[0] == 'add': print(add_row(L, *a[1:7]))
    elif a[0] == 'apply':
        R = json.load(open(a[1], encoding='utf-8'))
        for r in R: set_row(L, r['no'], r['state'], r['last'], r.get('owner'))
        print(len(R), 'rows')
    else: raise SystemExit(__doc__)
    open(P, 'w', encoding='utf-8').write('\n'.join(L))
