#!/usr/bin/env python3
"""Is every finished fix in the version that is about to be filmed?

  python3 tools/trailer/check_merged.py [VERSION]        VERSION = HEAD if not given; exit 0 = yes, 1 = something is missing

The owner, 23 Dec 2026: "do make sure all fixes get merged before you record final video" (a preview had been made without the landing gear). farm.mjs calls this
before it hands out a film, so no final render starts while it fails. It looks at three things:
  1. every work branch wf/* on the server: all its commits are in VERSION. A new branch counts by itself, nobody has to add it here;
  2. every app file a branch added is still there (a merge can drop a file although the commit counts as merged);
  3. nothing changed is left uncommitted, and VERSION itself is on the server.
Exceptions stand below with their reason."""
import subprocess, sys

# branches that are not merged whole -> (reason, folders and files that must be on the branch must have
# arrived in VERSION; later changes to them are fine)
PART = {
    'wf/arrival': ('its textures and models are older than the scene; only the shot list, music and titles of the arrival film are taken',
                   ['sfo3d/tools/trailer/takeoff/arrival']),
    'wf/render-pilot': ('trial of the render farm, holds one test note, no fix', []),
}
APP = ('sfo3d/js/', 'sfo3d/data/', 'sfo3d/tools/trailer/takeoff/')
# files a later lane removed or renamed on purpose -> reason
GONE = {'sfo3d/data/buildings3d/lsu_img_ls_c_cac.png': 'c3a1d6fd built the landside buildings again; no model file asks for this picture any more'}


def git(*a, ok=False):
    r = subprocess.run(['git', *a], capture_output=True, text=True)
    if r.returncode and not ok:
        sys.exit('git ' + ' '.join(a) + ': ' + r.stderr.strip())
    return r.stdout.strip() if not r.returncode else None


def main():
    ref = sys.argv[1] if len(sys.argv) > 1 else 'HEAD'
    git('fetch', '-q', '--prune', 'origin', '+refs/heads/*:refs/remotes/origin/*')
    top, bad, good = git('rev-parse', ref), [], 0
    have = set(git('ls-tree', '-r', '--full-tree', '--name-only', top).split('\n'))
    names = [b[len('origin/'):] for b in git('for-each-ref', '--format=%(refname:short)', 'refs/remotes/origin/wf').split('\n') if b]
    # branches of the render machines (farm.mjs, farm_queue.sh) hold probes, stills and film parts, no project folder: nothing to merge
    names = [b for b in names if not (b.startswith('wf/film-') and not git('ls-tree', '--full-tree', 'origin/' + b, 'sfo3d'))]
    for b in names:
        tip = 'origin/' + b
        if b in PART:
            why, paths = PART[b]
            diff = []
            for p in paths:
                seen = {l.split(' ')[0] for l in git('rev-list', '--objects', top, '--', ':/' + p).split('\n')}
                for l in git('ls-tree', '-r', '--full-tree', tip, p).split('\n'):
                    if l and l.split('\t')[0].split()[2] not in seen and not l.endswith('/ev.json'):   # ev.json = exposures, measured again on the final scene
                        diff.append(l.split('\t')[1])
            if diff:
                bad.append(f'{b}: {len(diff)} files have not arrived: ' + ', '.join(diff[:5]))
            else:
                good += 1
            continue
        n = int(git('rev-list', '--count', f'{top}..{tip}'))
        if n:
            bad.append(f'{b}: {n} commits missing, newest: ' + git('log', '-1', '--format=%h %s', tip))
            continue
        base = git('merge-base', tip, 'origin/main', ok=True) or git('rev-list', '--max-parents=0', tip).split('\n')[0]
        lost = [f for f in git('diff', '--diff-filter=A', '--name-only', base, tip).split('\n') if f.startswith(APP) and f not in have and f not in GONE]
        if lost:
            bad.append(f'{b}: merged, but {len(lost)} of its files are gone: ' + ', '.join(lost[:5]))
        else:
            good += 1
    if ref == 'HEAD' and (d := git('status', '--porcelain', '--untracked-files=no')):
        bad.append(f'{len(d.splitlines())} changed files are not committed')
    if not git('branch', '-r', '--contains', top):
        bad.append('this version is not on the server')
    print(f'{ref} {top[:8]}: {good} of {len(names)} work branches are in it')
    for x in bad:
        print('  MISSING  ' + x)
    print('NOT ready to film' if bad else 'ready to film: every fix is in')
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main())
