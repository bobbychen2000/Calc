# Render pilot, second cloud machine (2026-12-22)

## Machine (step 1)
- Commit rendered: 322a50144797474fdaf2e9998a65734b18e44ab2
- Intel Xeon @ 2.80GHz, 4 CPUs (nproc 4); 16087 MB RAM, no swap; disk 252G, 60G available
- mesa-libgallium 25.2.8-0ubuntu0.24.04.5; Chrome 159.0.0.0 (llvmpipe)
- **The shell runs in a memory cgroup limited to 14,338,392,064 bytes (13674 MiB)**, less than the RAM shown by `free`.

## Same pictures? (step 4: push, 960x540, 24 frames, 2 copies per frame)
**12 of the first 12 hashes are equal to the first machine's.** All 24, in order:

758e58b43bf1800d a131aeaad92254f1 f8b1f2ee7c54f5ee cd1c3f03171df310 057fa8347c45e3b6 21247c4f6bb45a92 989fd5732894966a 9d1dbf7689f1c9f4 c8edcec6c66d34fd c2fdfd92a2ce5e8a 84e0a0d9084753fe 19f230bfaef26030 a62cdb874a6aa081 ff63a4d1679c2055 101790e11eae8ee6 6ba8a13678887571 97d20109416b9f44 435f3d9bc61f6374 ecee3dbb9c035ecb 81b7459b30d31dbb 5be10d79ef5226f0 ade0224e12f02902 1d7b8b0bc0f38b8c 48375a6a1b47036f

Only frames 0-11 of `push` were compared; no reference hashes were given for `roll`.

## 2560x1440 (step 5: roll, 24 frames, 196 copies, 6-9 per frame)
- Mean wall time per copy: **8.59 s** (sum of ms.wall / sum of n = 1683.8 s / 196). Mean of the per-frame values 8.65 s, range 7.31-10.72 s.
- For comparison, push at 960x540: 2.98 s per copy (143.1 s / 48).
- own_mb in the .json files: 13020 (frames 0-10), 11160 (frames 11-23); push 10086. This is a reading at the end of each chunk, not a tracked peak.
- Lead-in per session: 295 s and 273 s, plus 92 s and 76 s loading.

## Elapsed (real)
| Step | Time |
|---|---|
| probe | 6 min 11 s |
| push 960x540 | 7 min 27 s |
| roll 2560x1440, first try: FAILED, no frames | 72 min 59 s |
| roll 2560x1440, second try: complete, 2 sessions | 41 min 03 s |

## The failed first try
With the default settings, three sessions in a row (about 24 min each) ended with "WebGL context lost".
The kernel log shows the cause each time: Chrome was killed at the cgroup limit (usage 14002336 kB, limit 14002336 kB).
film.mjs reads MemAvailable of the whole machine, so its floor (MEM_FLOOR_MB, default 1500) did not trigger before the cgroup was full.

The second try differed from the instructions in one environment variable: **MEM_FLOOR_MB=3200**. No code change.
The first session then stopped by itself after frame 10 ("memory 3102 MB") and saved its chunk; the second did frames 11-23.
No further kills. For more work on this kind of machine, set MEM_FLOOR_MB=3200 or a smaller `--budget` (not tested).
Only one run was made with this setting, and the first session ended at 13020 MB of 13674, so the margin is small.
