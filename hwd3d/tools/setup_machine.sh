#!/bin/bash
# setup_machine.sh : installs what a new machine needs to build, pack, test and draw one aircraft type and to run the checks (list: CLAUDE.md, "What a new machine needs").
# Safe to run again. No secrets, nothing is written outside the package folders and out/.
set -e
cd "$(dirname "$0")/.."
python3 -c "import numpy, scipy, shapely, PIL" 2>/dev/null || pip install -q --break-system-packages numpy scipy shapely pillow || pip install -q numpy scipy shapely pillow
command -v pdftotext >/dev/null || { apt-get update -qq && apt-get install -y -qq poppler-utils; } || echo "poppler-utils missing: check_airport.py will say so"
M=out/npm/meshoptimizer-0.22.0
if [ ! -f $M/package/package.json ]; then mkdir -p $M; (cd out/npm && npm pack --silent meshoptimizer@0.22.0 && tar xzf meshoptimizer-0.22.0.tgz -C meshoptimizer-0.22.0); fi
node -e "const {chromium}=require('playwright');console.log('browser: '+chromium.executablePath())" || echo "Playwright is missing: npm install && npx playwright install chromium"
python3 -c "import numpy, scipy, shapely, PIL; print('python packages: ok')"; ls $M/package/meshopt_simplifier.module.js
