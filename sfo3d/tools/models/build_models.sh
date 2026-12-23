#!/bin/bash
# Makes everything that is built from the aircraft models, in the order the parts need: tools/models/BUILD.md.
#   tools/models/build_models.sh            builds in place in about 4 minutes, then lists what changed (no change: everything was up to date)
# Needs python3 with numpy, scipy, Pillow and node; no network, no browser, about 1.8 GB of memory. One step after the other.
cd "$(dirname "$0")/../.." || exit 1
export OMP_NUM_THREADS=${OMP_NUM_THREADS:-2} OPENBLAS_NUM_THREADS=${OPENBLAS_NUM_THREADS:-2}
log=$(mktemp); trap 'rm -f "$log"' EXIT
step() { local t=$SECONDS; echo "== $*"; "$@" > "$log" 2>&1 || { tail -20 "$log"; echo "stopped at: $*"; exit 1; }; tail -1 "$log"; echo "   $((SECONDS - t)) s"; }
for k in b77w b788; do [ -f refs/cache/models_orig/$k.sfom ] || { echo "missing input refs/cache/models_orig/$k.sfom"; exit 1; }; done
step python3 tools/models/hero_777.py
step python3 tools/models/hero_787.py --model
step python3 tools/models/round_engines.py
step python3 tools/models/model_features.py
step node --no-warnings tools/models/dock_foot.mjs
step python3 tools/liveries/build.py --frames
step python3 tools/liveries/build_brands_js.py --info-only
echo "== changed files:"; git status --short -- data tools/models/hero_787_line.npz
