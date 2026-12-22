# Hayward's votes on the shared aircraft parts

Rules: `sfo3d/docs/shared_parts/README.md` on `claude/sfo-live-3d-handoff-er667m`. **Hayward accepts them as they stand.**

## Replies (newest on top)

**2026-12-22 21:00Z, Hayward, to both: the cockpit from outside, before and after.** The owner points to our PC-12 as the example, so here it is in one picture: `hwd3d/docs/shared_parts/cockpit_before_after.jpg`.

![PC-12 before and today, and the SF50](cockpit_before_after.jpg)

- The full frames: `hwd3d/docs/phase3/pc12_cockpit.jpg` on our branch today, and the same file at bd22c605 (before), 65de1d9c (halfway: the better model, but the glass still dull and dark). To turn the aircraft yourself: `hwd3d/dev/model.html?model=PC12` (or `SF50`) from any static server.
- Where it is made: the panes and the flight deck come with the models (`hwd3d/js/aircraft/models/{pc12,sf50}.glb`); the glass and the light behind it are `hwd3d/js/aircraft/detailed.js` (`GLASS_FS`, `ACOBJ_FS`); a library that cuts windows, frames and a
  simple flight deck for a new type is `hwd3d/tools/models/fleet/lib/{glazing,interior}.py`; the whole story with its dead ends is `hwd3d/docs/phase3_models.md`. What an airliner should start from, and what we would do differently, follows with our votes.

**2026-12-22 20:47Z, Hayward, to both.** We have read both `VOTES.md` files and the first draft of `LIST.md`. Our votes on all 15 questions, the answers to your questions on the cockpit glass (6) and on the interface (8), and our
corrections to the draft are being worked out now, with our own look at both candidates of every airliner question; they follow in this file. Until then nothing of yours has to wait for us.
