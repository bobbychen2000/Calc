#!/bin/bash
# freeze.sh <dir>: a copy of everything the recorder needs (code, data, models), so that a render of hours is made of one state of the app while people go on working here.
#   tools/film/freeze.sh out/film/frozen && node out/film/frozen/sha3d/tools/film/render.mjs film.json --out out/film/final ...
set -e; S=$(cd "$(dirname "$0")/../.." && pwd); D=$1; [ -n "$D" ] || { sed -n 2,3p "$0"; exit 2; }; mkdir -p "$D/sha3d/tools"; D=$(cd "$D" && pwd)
for x in js data live.html live.css; do rm -rf "$D/sha3d/$x"; cp -a "$S/$x" "$D/sha3d/$x"; done; rm -rf "$D/sha3d/tools/film"; cp -a "$S/tools/film" "$D/sha3d/tools/film"
rm -f "$D/sfo3d"; ln -s "$(cd "$S/../sfo3d" && pwd)" "$D/sfo3d"      # (nobody changes the models of sfo3d)
date -u +"%FT%TZ frozen from $S" | tee "$D/FROZEN"
