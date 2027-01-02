#!/bin/bash
# New files every 15 minutes (3 minutes after a set that failed); each time the data branch is replaced by one commit, so the repository doesn't grow.
stop=$(date -ud "${STOP:?}" +%s); quit=$(( $(date +%s) + ${MAX_SECONDS:-19800} )); [ "$quit" -gt "$stop" ] && quit=$stop; mkdir -p good
url="${REMOTE:-https://x-access-token:$TOKEN@github.com/$GITHUB_REPOSITORY}"
while [ "$(date +%s)" -lt "$quit" ]; do
  begun=$(date +%s); next=$(( begun + 180 )); maps=; now=
  # the last good set of pictures is kept, so that a source that fails doesn't take the other files with it
  timeout 240 python3 update.py && cp sat.json fc.json wide.json meta.json good/ && maps=1
  timeout 120 python3 now.py && now=1
  # ten days for every town, once an hour; the last good file stays
  if [ -z "$(find good/days.json -mmin -55 2>/dev/null)" ]; then timeout 150 python3 days.py && [ -s days.json ] && cp days.json good/; fi
  # measured values older than two hours are dropped, and the page does without them
  find now.json now.bin -mmin +120 -delete 2>/dev/null
  if [ -n "$maps$now" ] && [ -s good/meta.json ]; then
    rm -rf out && mkdir out && cp good/* out/ && { [ -s now.json ] && [ -s now.bin ] && cp now.json now.bin out/; true; } && (
      cd out && git init -q -b clouds-bay && git add . &&
      git -c user.name=clouds -c user.email=clouds@users.noreply.github.com commit -qm "Clouds, rain and temperatures" &&
      { timeout 90 git push -qf "$url" clouds-bay || { sleep 10; timeout 90 git push -qf "$url" clouds-bay; }; } ) && echo "pushed $(head -c 40 good/meta.json)" && [ -n "$maps" ] && next=$(( begun + 900 ))
  fi
  [ -n "$ONCE" ] && break
  while [ "$(date +%s)" -lt "$next" ]; do sleep 15; done
done
exit 0
