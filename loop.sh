#!/bin/bash
# New files every 15 minutes; each time the data branch is replaced by one commit, so the repository doesn't grow.
stop=$(date -ud '2026-12-24T23:05Z' +%s); quit=$(( $(date +%s) + ${MAX_SECONDS:-19000} ))
url="${REMOTE:-https://x-access-token:$TOKEN@github.com/$GITHUB_REPOSITORY}"
while [ "$(date +%s)" -lt "$stop" ] && [ "$(date +%s)" -lt "$quit" ]; do
  next=$(( $(date +%s) + 900 ))
  if timeout 180 python3 update.py || timeout 180 python3 update.py; then
    rm -rf out && mkdir out && cp sat.json fc.json wide.json meta.json out/ && (
      cd out && git init -q -b clouds-data && git add . &&
      git -c user.name=clouds -c user.email=clouds@users.noreply.github.com commit -qm "Clouds and rain" &&
      git push -qf "$url" clouds-data ) && echo "pushed $(cat meta.json)"
  fi
  [ -n "$ONCE" ] && break
  while [ "$(date +%s)" -lt "$next" ] && [ "$(date +%s)" -lt "$stop" ]; do sleep 15; done
done
exit 0
