# End condition for the v6 rebuild (stated to the owner on 21 Dec 2026)

The project ends with two films made on the finished scene: UAL857 take-off (item 3), then UAL900 arrival (item 4). Both count (owner, 21 Dec 2026 20:32Z).
Items 1 and 2 come first, item 5 closes it out. Nothing else keeps the job open.

1. Scene: terrain, sky / light, landside and film branches are merged and pushed, and these checks pass on renders from the films' own cameras:
   hills not white; no olive / khaki sky; 777 fin dark blue from behind (hue 205-230, saturation > 0.3); AirTrain ends at a station on columns;
   hangars with doors, United base present, LTP garages above ground; terrain verification script passes; the full app loads without errors.
2. Review: ONE independent review of the merged scene and film preview, then ONE fix round. Major findings are fixed; what is left is listed for the owner, not looped.
   **Gate before both films (owner, 23 Dec 2026: "do make sure all fixes get merged before you record final video"):** `python3 tools/trailer/check_merged.py` says "ready to film". It goes through every work branch on the server, so a late commit of a helper counts too, and
   `farm.mjs pack` refuses to hand out a film while it fails. After it, a still of every shot is looked at: gear, flaps, cockpits, paint, engines, taxiway lines, bridge, tug, tyre smoke each seen in at least one picture. No branch gets a commit into the scene after that point.
3. Take-off film (UAL857): 2560x1440, about 2:45, music only, gear retraction in its own clear shot, post-render check passes, watched in full, delivered inline.
4. Arrival film (UAL900): re-rendered on the same scene with the same tool, music only, watched in full, delivered inline.
5. The (full) SFO Live 3D page carries the new scene if that is a plain re-publish; repo clean and pushed; a short closing list of known remaining flaws.

Out of scope: any work on the light / phone version (owner, 21 Dec 2026: "Focus on generating videos from full rendering"), ATC audio, voice-over, Hayward, Hongqiao, scored visual QA loops, the frozen Lite page.
Pause (not end): weekly usage limit reached, or a container swap; resume from the pushed branches and finished film chunks.
