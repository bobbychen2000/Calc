#!/bin/bash
# New files every 15 minutes (3 minutes after a set that failed); each time the data branch is replaced by one commit, so the repository doesn't grow.
stop=$(date -ud "${STOP:?}" +%s); quit=$(( $(date +%s) + ${MAX_SECONDS:-19800} ))
url="${REMOTE:-https://x-access-token:$TOKEN@github.com/$GITHUB_REPOSITORY}"
while [ "$(date +%s)" -lt "$stop" ] && [ "$(date +%s)" -lt "$quit" ]; do
  begun=$(date +%s); next=$(( begun + 180 )); maps=; now=
  timeout 240 python3 update.py && maps=1
  timeout 120 python3 now.py && now=1
  # measured values older than two hours are dropped, and the page does without them
  find now.json now.bin -mmin +120 -delete 2>/dev/null
  if [ -n "$maps$now" ] && [ -s meta.json ]; then
    rm -rf out && mkdir out && cp sat.json fc.json wide.json meta.json out/ && { [ -s now.json ] && cp now.json now.bin out/; true; } && (
      cd out && git init -q -b clouds-bay && git add . &&
      git -c user.name=clouds -c user.email=clouds@users.noreply.github.com commit -qm "Clouds, rain and temperatures" &&
      { timeout 90 git push -qf "$url" clouds-bay || { sleep 10; timeout 90 git push -qf "$url" clouds-bay; }; } ) && echo "pushed $(cat meta.json | head -c 40)" && [ -n "$maps" ] && next=$(( begun + 900 ))
  fi
  [ -n "$ONCE" ] && break
  while [ "$(date +%s)" -lt "$next" ] && [ "$(date +%s)" -lt "$stop" ]; do sleep 15; done
done
exit 0
