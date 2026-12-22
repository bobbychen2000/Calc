# Lane: clouds (worktree /home/user/wt/clouds, branch wf/clouds-v2, based on the merged scene 27840674: terrain + env + film tools)

Owns: the cloud parts of `js/three/sky.js`, `js/env/atmo/sky_model.js` (cloudLayers and what mirrors the shader), the cloud call sites in
`js/three/renderer3.js`, the cloud texture generation, cloud tests in `tools/env/`. Leave sky colours, exposure, white balance, fog, terrain, paint alone.

Why: both films are set on 8 Nov 2026, 12:46-13:26 local. The airport's own 5-minute observations say **FEW008 BKN200, 10SM, wind 030-060 at 3-5 kt**
for the whole time (tools/trailer/takeoff/pack/metar_ksfo_20261108.json; the same groups until 22:05Z). So the film sky is a broken layer of high thin
cloud, not an empty sky, and it fills 30-60 % of the climb and approach frames. Today it looks like cut paper: hard, stair-stepped edges, flat grey fill
(see /tmp/claude-0/s/335132543821/scratchpad/prog/r/v6a_climb500.png, v6a_thr28r.png, v6a_towersw.png). Cause: `layerDensity` thresholds one small 8-bit
repeating texture (12 km period) with a narrow ramp, and `cloudLayers` hardens it again (`smoothstep(0, 0.6, d)`).

1. High layers (cirriform, base >= about 18,000 ft): real cirrus / cirrostratus look. Thin and translucent (optical depth mostly 0.05-1), fibrous streaks and
   veils along the wind at that height, soft edges, no visible texture period or texels at 2560x1440 in any film camera, denser and brighter near the Sun
   (strong forward scattering; the Sun and its glow show through), nearly white and never darker than the blue sky behind it by day, fading into the
   horizon haze instead of ending. The area cover must still match the reported group (BKN = 5-7 oktas, FEW = 1-2, with thin parts counted as cover, as an
   observer does), and the existing coverage check must stay honest: change the check only if the definition changes, and say so.
2. Low FEW / SCT layers (here FEW008: a few scraps at 800 ft): soft small cumulus fractus / stratus scraps that read right from below, from the side and
   from above, with thickness, a lit side and a shaded base; no flat plane, no paper edges, no white blobs. The 777 climbs through that height just after the
   runway end: nothing may cut hard through the aircraft or the camera. FEW means 1-2 oktas over the whole visible sky: a handful, mostly far away.
   Where they stood is not known: place them (inferred, documented, repeatable) so that none lies in the flight path of the two film aircraft or
   between a film camera and its subject. A setting or data rule is fine; do not hide the layer altogether.
3. Mid layers and closed decks (OVC, marine layer, fog) keep their look; no regression in the presets of `tools/env/env_views.mjs`.
4. Everything is a pure function of the scene clock (the film renderer renders frames out of order and compares sessions bit for bit). Clouds drift with the
   wind; no Date.now, no random without a seed. No temporal shimmer: the pattern must be filtered for the pixel footprint (explicit gradients or mips).
5. Clouds also appear in the reflections (`ENV_FS` probe), in the water and as shadows: keep one consistent density function. Shadows of thin cirrus are faint
   (transmittance e^-tau), never dark patches on the runway; the direct Sun is weakened by the mean transmittance only as far as the observations support.
6. Sources, not taste: calibrate against data for that day. Suggested: GOES-18 ABI CONUS L2 products of 8 Nov 2026 20:45-21:30Z from the public bucket
   `noaa-goes18.s3.amazonaws.com` (cloud optical depth CODC, cloud mask ACMC, cloud-top height ACHAC, band 4 / band 2 imagery CMIPC) around SFO, and the
   Oakland (OAK / 72493) sounding for the wind at 200-300 hPa. Public domain (NOAA). Record what was measured (optical depth spread, streak direction, whether low
   cloud lay over the bay or the hills) and what stays inferred. If the satellite contradicts the METAR, report it and follow the airport's observation. Do not commit raw
   files; commit the few numbers with source, time and SHA-256. Cirrus optics: published values (for example effective asymmetry about 0.75-0.8 for ice).
7. Cost: at most +0.4 s per 2560x1440 frame in the software renderer for the climb view against today, measured. Prefer precomputed tileable float / 16-bit
   textures or a sky-dome cloud map updated once per scene over many octaves per pixel.

Working method: build an isolated sky test page first (like `js/three/dev/rwytest.html`: it renders in seconds with `LP_NUM_THREADS=1` and may run WITHOUT the render
lock), iterate there at the film cameras, then confirm in the full scene with one or two locked sessions. Views: climb500, climb1500, thr28r, bay, towersw of
`/tmp/claude-0/s/335132543821/scratchpad/prog/render_views.mjs` (use `rv.sh <root> <prefix> <views> 10 1920 1080` next to it, with
`QS='mode=snapshot&res=1&fixedres=1&t=2026-11-08T21:16:00Z&metar=KSFO%20082055Z%2006004KT%2010SM%20FEW008%20BKN200%2018/13%20A3010'`), plus one view towards the Sun and
one straight up. Compare with real photographs of cirrus over the Bay Area for look only (never as data or texture).
Checks that stay green: `sh tools/env/run_gates.sh`, `node tools/build3/build.mjs --app` (restore vendor/three/VERSION.json and three.debug.js afterwards).
Append the notes to `docs/research/environment_impl.md`.
