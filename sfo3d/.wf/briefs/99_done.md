# End condition for the v6 rebuild (stated to the owner on 21 Dec 2026)

The job is finished when all five are true. Nothing else keeps it open.

1. Scene: terrain, sky / light, landside and film branches are merged and pushed, and these checks pass on renders from the films' own cameras:
   hills not white; no olive / khaki sky; 777 fin dark blue from behind (hue 205-230, saturation > 0.3); AirTrain ends at a station on columns;
   hangars with doors, United base present, LTP garages above ground; terrain verification script passes; live app still loads on the phone tier.
2. Review: ONE independent review of the merged scene and film preview, then ONE fix round. Major findings are fixed; what is left is listed for the owner, not looped.
3. Take-off film (UAL857): 2560x1440, about 2:45, music only, gear retraction in its own clear shot, post-render check passes, watched in full, delivered inline.
4. Arrival film (UAL900): re-rendered on the same scene with the same tool, music only, watched in full, delivered inline.
5. The SFO Live 3D page carries the new scene; repo clean and pushed; a short closing list of known remaining flaws.

Out of scope: ATC audio, voice-over, Hayward, Hongqiao, scored visual QA loops, the frozen Lite page.
Pause (not end): weekly usage limit reached, or a container swap; resume from the pushed branches and finished film chunks.
