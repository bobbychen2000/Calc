#!/bin/bash
# One render machine of the farm (README.md, "Several machines"):   farm_queue.sh K        K = 1, 2, 3 ... , another number on every machine
# Works off the lines of jobs.txt on the branch wf/film-queue, in order, and looks for new lines once a minute:
#   run    NAME COMMIT SHOTS WORKERS [options of film.mjs]      its share of the frames (farm.mjs work --to NAME)            -> branch NAME-wK
#   stills NAME COMMIT SHOTS WORKERS [options of film.mjs]      every WORKERS-th line "shot:frame" of stills_NAME.txt there  -> branch NAME-sK, JPEG
#   pause  as the last line: the running job is ended (finished pieces are on their branches), nothing new until another line follows
#   stop   as the last line: the same, and the script ends
# Inputs (probe, exposures) come from NAME-in, see farm.mjs pack. A job that is done is not done again; after a restart it goes on where it was.
# Exit: 0 stop, 3 a job failed three times (its log is named), 4 the queue could not be read for an hour.
set -u; K=${1:?number of this machine}; HERE=$(cd "$(dirname "$0")" && pwd); TOP=$(git -C "$HERE" rev-parse --show-toplevel); W=${FARM_DIR:-$HOME/farm}; REMOTE=${FARM_REMOTE:-origin}; Q=${FARM_QUEUE:-wf/film-queue}
mkdir -p "$W"; touch "$W/done"; cd "$W" || exit 2
export RENDER_LOCK=none MEM_FLOOR_MB=${MEM_FLOOR_MB:-3200} CHROMIUM_KEEP_GL_SWITCHES=1 LIBGL_ALWAYS_SOFTWARE=1 LP_NUM_THREADS=${LP_NUM_THREADS:-4} PLAYWRIGHT_MODULE=${PLAYWRIGHT_MODULE:-/opt/node-tools/node_modules/playwright/index.mjs}
say() { echo "$(date -u +%H:%M:%S) $*"; }
lost=0; queue() { if git -C "$TOP" fetch -q --depth 1 "$REMOTE" "+refs/heads/$Q:refs/farm/queue" 2>/dev/null && git -C "$TOP" show refs/farm/queue:jobs.txt > jobs.new; then mv jobs.new jobs.txt; lost=0; else lost=$((lost + 1)); [ $lost -lt 60 ] || { say "no queue for an hour"; exit 4; }; fi; }
held() { tail -n 1 jobs.txt 2>/dev/null | grep -qxE 'pause|stop'; }
checkout() { local d="$W/tree_$1"; [ -d "$d/sfo3d" ] || { git -C "$TOP" fetch -q --depth 1 "$REMOTE" "$1" && git -C "$TOP" worktree add -q --detach "$d" "$1"; } && echo "$d/sfo3d"; }
inputs() { [ -f "$2/probe.bin" ] && return 0; mkdir -p "$2"; git -C "$TOP" fetch -q --depth 1 "$REMOTE" "+refs/heads/$1-in:refs/farm/$1-in" || return 1; local f; for f in $(git -C "$TOP" ls-tree --name-only "refs/farm/$1-in" | grep -v '^probe.bin$') probe.bin; do git -C "$TOP" show "refs/farm/$1-in:$f" > "$2/$f.new" && mv "$2/$f.new" "$2/$f" || return 1; done; }
put() {   # branch, file, name there: one more file on a branch without history
  local b="$1" tip="" ix="$W/index.$$" t c i; git -C "$TOP" fetch -q --depth 1 "$REMOTE" "+refs/heads/$b:refs/farm/$b" 2>/dev/null && tip=$(git -C "$TOP" rev-parse "refs/farm/$b"); rm -f "$ix"
  if [ -n "$tip" ]; then GIT_INDEX_FILE=$ix git -C "$TOP" read-tree "$tip"; else GIT_INDEX_FILE=$ix git -C "$TOP" read-tree --empty; fi
  GIT_INDEX_FILE=$ix git -C "$TOP" update-index --add --cacheinfo "100644,$(git -C "$TOP" hash-object -w "$2"),$3" && t=$(GIT_INDEX_FILE=$ix git -C "$TOP" write-tree); rm -f "$ix"
  c=$(printf 'Film still: %s\n\n%b\n' "$3" "${FARM_TRAILER:-}" | git -C "$TOP" commit-tree "$t" ${tip:+-p "$tip"}); for i in 2 4 8 16; do git -C "$TOP" push -q "$REMOTE" "$c:refs/heads/$b" && return 0; sleep $i; done; return 1; }
job() {   # kind name commit shots workers options...
  local kind=$1 name=$2 dir out T=tools/trailer/takeoff at n=0 bad=0; dir=$(checkout "$3") || return 1; cd "$dir" || return 1; out="$W/out/$name"; local shots=$4 of=$5; shift 5
  if [ "$kind" = run ]; then node --no-warnings $T/farm.mjs work --to "$name" --shots "$shots" --out "$out" --workers "$of" --worker "$K" "$@"; return $?; fi
  inputs "$name" "$out" || return 1; git -C "$TOP" fetch -q --depth 1 "$REMOTE" "+refs/heads/$name-s$K:refs/farm/$name-s$K" 2>/dev/null; local there; there=$(git -C "$TOP" ls-tree --name-only "refs/farm/$name-s$K" 2>/dev/null)
  for at in $(git -C "$TOP" show "refs/farm/queue:stills_$(basename "$name").txt"); do n=$((n + 1)); [ $(((n - 1) % of + 1)) = "$K" ] || continue; local jpg; jpg="${at%%:*}_$(printf %04d "${at##*:}").jpg"; grep -qx "$jpg" <<< "$there" && continue
    say "still $at"; rm -f "$out"/still_"${jpg%.jpg}"_*.png; node --no-warnings ${FARM_FILM:-$T/film.mjs} still --shots "$shots" --out "$out" --at "$at" "$@" < /dev/null; local png; png=$(ls "$out"/still_"${jpg%.jpg}"_*.png 2>/dev/null | head -n 1)
    if [ -n "$png" ] && ffmpeg -v error -y -i "$png" -q:v 2 "$out/$jpg" < /dev/null && put "$name-s$K" "$out/$jpg" "$jpg"; then rm -f "$png"; else say "no picture of $at"; bad=1; fi; done; return $bad; }
export -f say checkout inputs put job; export K TOP W REMOTE HERE
say "machine $K, $(git -C "$TOP" rev-parse --short HEAD), $W"
while :; do queue; if held; then [ "$(tail -n 1 jobs.txt)" = stop ] && { say stop; exit 0; }; sleep "${FARM_WAIT:-60}"; continue; fi
  line=$(grep -E '^(run|stills) ' jobs.txt 2>/dev/null | grep -vxFf done | while read -r l; do set -- $l; [ "$K" -le "$5" ] && { echo "$l"; break; }; done); if [ -z "$line" ]; then sleep "${FARM_WAIT:-60}"; continue; fi
  set -- $line; log="$W/log_$1_$(basename "$2").txt"; say "job: $line  (log $log)"; for try in 1 2 3; do
    setsid bash -c 'job "$@"' job $line >> "$log" 2>&1 < /dev/null & pid=$!; t=0; code=""
    while kill -0 $pid 2>/dev/null; do sleep 5; t=$((t + 5)); if [ $((t % ${FARM_WAIT:-60})) -lt 5 ]; then queue; if held; then pkill -TERM -s $pid; sleep 5; pkill -KILL -s $pid; code=held; say "$(tail -n 1 jobs.txt): job ended early"; break; fi; fi; done
    wait $pid; c=$?; [ -n "$code" ] && break; [ $c = 0 ] && { echo "$line" >> done; say "done: $1 $2"; break; }; say "attempt $try of $1 $2: exit $c, $(tail -n 1 "$log" | cut -c1-200)"; [ $try = 3 ] && exit 3; sleep 20; done
done
