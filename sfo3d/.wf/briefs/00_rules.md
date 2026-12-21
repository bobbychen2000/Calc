# v6 rebuild: rules for every agent

You rebuild work that was lost with a container on 27 Nov 2026. The lost branches' own reports are in
`../recovered/` (see its README). They are your specification: read every report of your track IN FULL before coding,
then the latest reviews again. Old paths under `/tmp/claude-0/-home-user-Calc/...` and `.claude/worktrees/...` are gone.
You are not asked to repeat the old rounds: go straight to the last known-good design AND fix the last reviews' findings.

## Where you work
- Your lane's worktree and branch are named in your prompt (`/home/user/wt/<lane>`, branch `wf/<lane>-v2`). Edit only there,
  and only the files your lane owns. Never edit `/home/user/Calc` or another lane's worktree. Always use absolute paths
  or `git -C`; a `cd` persists between shell calls.
- Commit AND push (`git push origin wf/<lane>-v2`) after every working step, at least every 45 minutes: containers are
  replaced without warning, and unpushed work is lost. Never force-push, never rewrite history, never push another branch, no PR.
- Commit trailer, exactly (after a blank line):
  Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_01DA2VUcZVto6ddHDmHhh7yk
  No model names anywhere else in commits, code or docs. No personal names, emails or usernames in the repo.
- Do NOT run `tools/cache/sync.py` (the main session does). Commit derived data needed at run time under `data/`; keep raw
  downloads out of git (in `refs/cache/<topic>/` of your worktree) and make the script that fetches them re-runnable.
  Record source, date, licence and SHA-256 or query for each in `docs/ATTRIBUTION.md` (append rows at the end of its table).

## Tools
- Python: `export PATH=/opt/sfo-venv/bin:$PATH` (3.11, bpy 5.0.1, numpy, scipy, shapely, opencv, pyproj, rasterio, laspy+lazrs).
- Rendering: read `render.md` next to this file. Every Chromium job goes through the shared lock:
  `flock -o /tmp/claude-0/s/335132543821/scratchpad/render.lock <cmd>`; Blender or other jobs of more than 2 cores or 3 GB
  through `.../scratchpad/heavy.lock` in the same way. Hold a lock for at most about 10 minutes, then release it.
- Scratch output: `/tmp/claude-0/s/335132543821/scratchpad/wf/<lane>/`. Keep at least 8 GB of disk free.
- Kill only processes you started, by PID. Never `pkill -f`. A recorder (`sfo_live_server.py --record`) runs on this machine:
  leave it alone. Do not run foreground commands over 9 minutes; use background jobs with a log file and poll it.
- External requests carry a generic User-Agent and no personal or project information. Public-domain / open sources only
  (USGS 3DEP, MRLC NLCD, OSM, USDA NAIP, FAA, Caltrans, NOAA). Google imagery is a visual reference only, never data or texture.

## Quality rules
- Accuracy over plausibility: verify against a source and keep what is observed apart from what is inferred (`src: 'obs' | 'inf'`
  in data, a note in the docs). Say so when something cannot be verified. Physical plausibility everywhere (nothing floats,
  nothing is buried, lit surfaces match the sun).
- Look at your own renders at full size before calling something fixed; compare before and after at the SAME camera.
- PRIORITY (owner, 21 Dec 2026 20:30Z): "No need to flesh out the light version. Focus on generating videos from full rendering." Spend your time on the full (high) quality
  tier as rendered in the films. Phone / low / medium tiers must still load without errors, and that is all: no tuning, no separate assets, no measurements for them.
- Existing checks stay green: `npm test` if present, `node tools/build3/build.mjs --app`, and your lane's verify scripts.
- Do not write report files. Return your result through the structured output: concise, with file paths, commit hashes, measured
  numbers, what is NOT done and why.
