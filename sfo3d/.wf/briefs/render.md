# Rendering on this machine

**SCOPE CHANGE from the owner (21 Dec 2026, 20:30Z): full (high) quality tier only, as rendered in the films. No work on phone / low tiers beyond
"loads without errors". The other briefs in this folder were updated the same way; re-read yours.**

Measured here (960x540, high tier, live3.html snapshot): page ready 9-13 s; bakes and shader compilation until the first complete frame 115-150 s, also with a warm
cache; the first 6-12 frames at a new viewpoint 2-7 s each; settled about 1.0 s per frame. Vulkan lavapipe: the same speed, but screenshots timed out. SwiftShader: 5-20 s per
frame, do not use. (The start-up time is being profiled; look here again for a faster setup.)

- 4 CPU cores, no GPU. One Chromium job at a time (render.lock). Most of the start-up time is single-threaded shader compilation, so ask for all the
  views you need in ONE session, and prefer 960x540 while iterating; 1920x1080 only for final evidence.
- Module: `PLAYWRIGHT_MODULE=/opt/node-tools/node_modules/playwright/index.mjs` (the repo's pinned Playwright has no browser here).
- Known-good driver: Mesa llvmpipe through Xvfb:
  `CHROMIUM_KEEP_GL_SWITCHES=1 LIBGL_ALWAYS_SOFTWARE=1 LP_NUM_THREADS=4 xvfb-run -a -s "-screen 0 2560x1440x24" node <script>` with a headed browser
  (`headless: false`) and args `--use-gl=angle --use-angle=gl --ignore-gpu-blocklist --disable-gpu-watchdog`.
  Without CHROMIUM_KEEP_GL_SWITCHES=1 the browser wrapper removes `--use-gl=angle`. Do not export a variable called ARGS: xvfb-run uses that name.
- Named views: `livetest.mjs` + `tools/build3/job_views.mjs` (`W= H= OUT= FRAMES= VIEWS=...`), in your own worktree. Log to a file, unbuffered; do not pipe through `tail`.
- At most about 200 virtual-clock frames per browser session (the GPU process grows about 10 MB per frame).

# Large imagery (not in git)
The NAIP 2024 rasters (`naip_2024_sfo_utm10n.tif`, `naip_2024_world_0.5m.png`) are only in `/home/user/Calc/sfo3d/refs/cache/naip/`: read them there, or symlink
the single files into your worktree's `refs/cache/naip/`. ADS-B recording packs (`refs/cache/rec_pack/`) are in every worktree.
