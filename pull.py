"""Hollywood Studios wait times for the day plan at https://bobbychen2000.github.io/Calc/studios/

Reads the free feed of ThemeParks.wiki every 5 minutes while the park is open and keeps ONE small file, studios.json, on the
branch waits-data, next to the last EPCOT file. Every write replaces the last commit there, so the repository doesn't grow. Only ids, states, numbers and
times are kept, each checked first. Nothing else in the repository is read or changed.
"""
import datetime as dt, json, os, re, subprocess, sys, tempfile, time, urllib.request

PARK = 'Hollywood Studios'  # the feed must say that it is this park
FEED = os.environ.get('FEED', 'https://api.themeparks.wiki/v1/entity/288747d1-8b4f-4a64-867e-ea7c9b27bad8/live')
PAGE = 'https://bobbychen2000.github.io'
REMOTE = os.environ.get('REMOTE') or f"https://x-access-token:{os.environ.get('TOKEN', '')}@github.com/{os.environ.get('GITHUB_REPOSITORY', '')}"
BRANCH = 'waits-data'
EVERY = int(os.environ.get('EVERY', 300))   # seconds between two reads
SHIFT = float(os.environ.get('SHIFT', 19500))  # one job ends after 5 h 25 min, the next one goes on
Z = dt.timezone.utc
# when to read, in UTC (Eastern + 5 h), Tuesday Dec 29 only: a trial from 12:05 to 12:15 AM, then from 7:55 AM to 11:30 PM
HOURS = [(dt.datetime(2026, 12, 29, 5, 5, tzinfo=Z), dt.datetime(2026, 12, 29, 5, 15, tzinfo=Z)),
         (dt.datetime(2026, 12, 29, 12, 55, tzinfo=Z), dt.datetime(2026, 12, 30, 4, 30, tzinfo=Z))]
STATES = {'OPERATING', 'DOWN', 'CLOSED', 'REFURBISHMENT'}
ID = re.compile(r'[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}')


def say(*a):
    print(dt.datetime.now(Z).strftime('%H:%M:%S'), *a, flush=True)


def stamp(s):
    """a time of the feed as UTC, or None"""
    try:
        t = dt.datetime.fromisoformat(str(s)[:40].replace('Z', '+00:00'))
        return t.astimezone(Z).strftime('%Y-%m-%dT%H:%M:%SZ') if t.tzinfo else None
    except (ValueError, OverflowError):
        return None


def minutes(n):
    """a wait in whole minutes from 0 to 300, or None"""
    return int(n) if isinstance(n, (int, float)) and not isinstance(n, bool) and 0 <= n <= 300 else None


def shape(feed, at, known=()):
    """only what the page needs. Raises when the answer isn't a list of rides"""
    if PARK not in str(feed.get('name')):
        raise ValueError('not this park: ' + str(feed.get('name'))[:60])
    rides = {}
    for x in feed['liveData']:
        if not isinstance(x, dict) or x.get('entityType') != 'ATTRACTION':
            continue
        i, q = x.get('id'), x.get('queue') if isinstance(x.get('queue'), dict) else {}
        # some closed rides come without a line: they stay in the file if they were in it before
        if not isinstance(i, str) or not ID.fullmatch(i) or ('STANDBY' not in q and i not in known):
            continue
        line = q.get('STANDBY') if isinstance(q.get('STANDBY'), dict) else {}
        s = x.get('status') if x.get('status') in STATES else None
        f = []
        for h in (x.get('forecast') if isinstance(x.get('forecast'), list) else [])[:30]:
            t, w = (stamp(h.get('time')), minutes(h.get('waitTime'))) if isinstance(h, dict) else (None, None)
            if t and w is not None:
                f.append([t, w])
        # a wait counts only while the ride is running
        rides[i] = {'id': i, 's': s, 'w': minutes(line.get('waitTime')) if s == 'OPERATING' else None, 'u': stamp(x.get('lastUpdated')), 'f': sorted(f)}
    if not rides:
        raise ValueError('no rides in the answer')
    return {'at': at, 'rides': sorted(rides.values(), key=lambda r: r['id'])[:40]}


def read(url=FEED):
    q = urllib.request.Request(url, headers={'Accept': 'application/json', 'User-Agent': 'studios-waits/1.0', 'Origin': PAGE})
    with urllib.request.urlopen(q, timeout=25) as r:
        b = r.read(4_000_001)
        if len(b) > 4_000_000:
            raise ValueError('answer too large')
        h = {k: str(r.headers.get(k))[:60] for k in ('access-control-allow-origin', 'cache-control', 'ratelimit-limit', 'ratelimit-remaining', 'ratelimit-policy', 'x-ratelimit-limit', 'x-ratelimit-remaining') if r.headers.get(k)}
        return json.loads(b), h


def facts(feed):
    """for checking the page by hand: the park's hours today, every ride by name, the shows with their times"""
    day, text = '2026-12-29', lambda v: re.sub(r'[<>\x00-\x1f]', '', str(v))[:80]
    try:
        plan = read(FEED.replace('/live', '/schedule'))[0].get('schedule') or []
        hours = [[text(h.get('type')), text(h.get('description') or ''), stamp(h.get('openingTime')), stamp(h.get('closingTime'))] for h in plan if isinstance(h, dict) and h.get('date') == day][:8]
    except Exception as e:
        hours = type(e).__name__
    live = [x for x in feed['liveData'] if isinstance(x, dict)]
    return {'hours': hours, 'rides': {str(x.get('id'))[:36]: text(x.get('name')) for x in live if x.get('entityType') == 'ATTRACTION'},
            'shows': {text(x.get('name')): [stamp(t.get('startTime')) for t in (x.get('showtimes') or [])[:24] if isinstance(t, dict)] for x in live if x.get('entityType') == 'SHOW'}}


def git(*a, cwd):
    p = subprocess.run(('git',) + a, cwd=cwd, capture_output=True, text=True, timeout=60)
    if p.returncode:
        raise RuntimeError('git ' + a[0] + ' failed: ' + (p.stderr.replace(REMOTE, 'the repository') or '')[-200:])
    return p.stdout


def last():
    """the files that are there now: this park's, so that a new job goes on where the last one ended, and EPCOT's, which stays"""
    with tempfile.TemporaryDirectory() as d:
        try:
            git('clone', '-q', '--depth', '1', '-b', BRANCH, REMOTE, 'c', cwd=d)
        except Exception:
            return None, None
        got = []
        for n in ('studios.json', 'waits.json'):
            try:
                got.append(json.load(open(f'{d}/c/{n}')))
            except Exception:
                got.append(None)
        return got


def put(files):
    """one commit that replaces the last one"""
    with tempfile.TemporaryDirectory() as d:
        for n, v in files.items():
            with open(f'{d}/{n}', 'w') as f:
                json.dump(v, f, separators=(',', ':'))
        git('init', '-q', '-b', BRANCH, cwd=d)
        git('add', '.', cwd=d)
        git('-c', 'user.name=waits', '-c', 'user.email=waits@users.noreply.github.com', 'commit', '-qm', 'Hollywood Studios wait times', cwd=d)
        git('push', '-qf', REMOTE, BRANCH, cwd=d)


def main():
    end, now = time.monotonic() + SHIFT, lambda: dt.datetime.now(Z)
    (old, epcot), fails, more = last(), 0, None
    known = {r['id'] for r in (old or {}).get('rides', []) if isinstance(r, dict) and 'id' in r}
    say('rides known:', len(known))
    while time.monotonic() < end:
        t = now()
        if t >= HOURS[-1][1]:
            say('The day is over. Nothing more to do.')
            return
        if not any(a <= t < b for a, b in HOURS):
            time.sleep(min(60, max(1, end - time.monotonic())))
            continue
        try:
            feed, head = read()
            new = shape(feed, t.strftime('%Y-%m-%dT%H:%M:%SZ'), known)
            known |= {r['id'] for r in new['rides']}
            more = more or facts(feed)
            put({'studios.json': new, 'check.json': {'at': new['at'], 'headers': head, 'fails_before': fails, **more}, **({'waits.json': epcot} if epcot else {})})
            say(len(new['rides']), 'rides,', sum(r['w'] is not None for r in new['rides']), 'with a wait', json.dumps(head))
            fails, wait = 0, EVERY - (time.time() - 20) % EVERY
        except Exception as e:  # the last good file stays as it is; the page sees its age
            fails += 1
            say('no new file:', type(e).__name__, str(e)[:200])
            wait = min(EVERY, 45 * fails)
        time.sleep(max(1, min(wait, end - time.monotonic())))


if __name__ == '__main__':
    main()
