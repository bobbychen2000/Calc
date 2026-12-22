# Cue file of the film (music.py) and the words of the shot list (cards.mjs)

`cues.json` says when the music changes and where it hits. `music.py` plays it, `assemble.py --cues` calls `music.py` by itself. 96 beats a minute, 4/4: beat 0.625 s = 15 frames,
bar 2.5 s = 60 frames.

```json
{ "duration": 100.0,
  "sections": [ { "name": "approach", "at": 10.0, "bars": 5, "energy": 0.55, "role": "approach" } ],
  "hits":     [ { "at": 22.5, "kind": "impact", "strength": 0.9 } ],
  "sfx":      [ { "at": 22.5, "kind": "touch", "gain_db": 0 } ] }
```

**Times** (`at`, `to`) are film seconds or, with a shot list (`--shots`), words that follow the edit:
`"s07"` start of shot s07 · `"s07@1.25"` 1.25 s into it · `"touchdown"`, `"liftoff"`, ... the moment at which a shot shows this event (the shot's `clock.ev`; the first shot whose clock passes it) ·
`"end"` start of the end card · with an offset `"liftoff-1b"` (beats), `"s07+0.5"` (seconds), `"s07+3f"` (frames). `duration` may be left out then: shots + end card.
Put cuts, sections and hits on beats. The clock keys of the touchdown and lift-off shots should pass 0 on a beat too, or the big hit falls between two beats (it still falls on the picture).

## sections
| Field | Meaning |
|---|---|
| `name` | free; without `role` it chooses the part by its words |
| `at` | start; a section ends where the next one begins |
| `bars` | optional, only checked against the next start |
| `energy` | 0..1: number of players and loudness (0.3 is about -21 LUFS, 0.55 -18, 0.75 -15.5, 1.0 -13) |
| `role` | see below |

| Role | Words in `name` | What is played |
|---|---|---|
| `open` | open, intro, title | wide pads, felt piano with the first notes of the theme |
| `approach` | approach, final | pulse, bass, running sixteenths, drums come in |
| `land` | touch, land, reverse, rollout | on the tonic: full drums, half of the theme in the strings |
| `taxi` | taxi | step back, snaps, piano |
| `gate` | gate, lapse, dock, push, engine, stand | fast and playful: plucked riff in sixteenths, two chords a bar, ticks |
| `sunset` | sunset, line-up, dusk, dark | B minor, low drone, a distant heart beat, high piano |
| `roll` | roll, take-off | the dominant (A) held; strings and drums grow from eighths to sixteenths |
| `climb` | lift, climb, theme | D major: the whole theme (8 bars; shorter sections keep its beginning and its last two bars) |
| `end` | end, credits | one struck chord that rings, last notes on the piano, fade |

The harmony wants `roll` before `climb`. `land`, `gate` and `climb` want at least two bars.

## hits
| Kind | `at` is | Further |
|---|---|---|
| `impact` | the blow (falling low tone, crack, wash) | `strength` 0..1 |
| `drop` | the blow of a softer fall into a quiet section | |
| `swell` | the top of a sound that runs backwards into it | `len` before it, 1.5 s |
| `riser` | where it begins; it climbs one octave | `to` = its top; without it: the next impact, drop or breath |
| `breath` | where everything stops | `to` = where it is back, exactly there; without it: the next impact or one beat. Use one beat (0.625 s), `to` = lift-off |

## sfx (second file, 12 dB under the music, synthesised)
`at` = start, except `pass` (the moment it is nearest) and `touch` (tyres meet the ground). `len` or `to`; `gain_db`; `pan` = [from, to], -1 left .. 1 right.
`pass` flies past · `touch` tyres · `reverse` thrust reversers · `spool` engine runs down · `bridge` motor of a jet bridge · `dock` soft contact · `start` engine start · `roar` take-off thrust
(`peak` 0..1 = where it is nearest) · `gear` hydraulics, then the lock at `at + len` · `wind`. Leave out what the picture does not show. `assemble.py --no-sfx` drops them, `--sfx-db -4` makes them softer.

## Words in the shot list (cards.mjs)
`node tools/film/cards.mjs shots.json --out <cards> [--size 2560x1440] [--rows <pieces>]` decides words and times and has them drawn by `assemble.py` (Pillow: no browser, a few seconds).
`python3 tools/film/assemble.py shots.json <pieces> film.mp4 --cues cues.json --cards <cards> --phone phone.mp4` makes the film; `--draft` for a fast rough cut. Missing shots become slates.

- `shot.label`: `"Text"` or `{ "text", "at", "for", "pos": "bl"|"br"|"tl"|"tr", "sub", "clock": false }`. One line, at most seven words, 2.4 s or longer. Under it comes the small line by itself:
  local time (it runs in a time-lapse) and `slow motion 1/4`, `fast motion ×3`, `time-lapse ×25` (from six times on), computed from the clock of the shot, nothing in real time. `sub` replaces the speed.
- `shot.clockline`: `true` / `false` forces or forbids the small line on a shot without a label. By itself it appears when the kind of speed changes.
- `shot.dip`: `{ "in": 3, "out": 3, "color": "black" }`, a short dip in frames.
- `texts` (top level): `title: { over, big, small, at, for }` (film seconds) and `end: { big, small, rows: [[left, right]], credit: [], for, over }`; `false` leaves one out. The defaults are `TEXTS` in cards.mjs.
  Keep in `end` that the flight is simulated, what is real, that music and sounds are synthesised, OpenStreetMap, the FlightGear model and "not affiliated".
- No flight number, registration or call sign in any text.
