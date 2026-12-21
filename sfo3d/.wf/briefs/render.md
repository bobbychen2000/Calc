# Rendering on this machine

(Re-read this file just before your first render: the numbers are being measured.)

- 4 CPU cores, no GPU. One Chromium job at a time (render.lock). Most of the start-up time is single-threaded shader compilation, so ask for all the
  views you need in ONE session, and prefer 960x540 while iterating; 1920x1080 only for final evidence.
- Module: `PLAYWRIGHT_MODULE=/opt/node-tools/node_modules/playwright/index.mjs` (the repo's pinned Playwright has no browser here).
- Known-good driver: Mesa llvmpipe through Xvfb:
  `CHROMIUM_KEEP_GL_SWITCHES=1 LIBGL_ALWAYS_SOFTWARE=1 LP_NUM_THREADS=4 xvfb-run -a -s "-screen 0 2560x1440x24" node <script>` with a headed browser
  (`headless: false`) and args `--use-gl=angle --use-angle=gl --ignore-gpu-blocklist --disable-gpu-watchdog`.
  Without CHROMIUM_KEEP_GL_SWITCHES=1 the browser wrapper removes `--use-gl=angle`. Do not export a variable called ARGS: xvfb-run uses that name.
- Named views: `livetest.mjs` + `tools/build3/job_views.mjs` (`W= H= OUT= FRAMES= VIEWS=...`), in your own worktree. Log to a file, unbuffered; do not pipe through `tail`.
- At most about 200 virtual-clock frames per browser session (the GPU process grows about 10 MB per frame).
