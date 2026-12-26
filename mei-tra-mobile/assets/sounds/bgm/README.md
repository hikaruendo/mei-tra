# Background music

`home.m4a`, `lobby.m4a`, `tutorial.m4a`, `match.m4a`, `match-reach.m4a` and `settlement.m4a` are original pieces written for Meitra.
The scores are in `mei-tra-mobile/scripts/bgm/build.py`, which exports them to `scripts/bgm/midi/`.
The sound is made from that MIDI in Ableton Live 12 Suite with its bundled instruments and effects.

| Track | Tempo | Length |
| :--- | :--- | :--- |
| home | 96 | 26 bars, 3,120,000 samples |
| lobby | 138 | 36 bars, 3,005,218 samples |
| tutorial | 118 | 30 bars, 2,928,814 samples |
| match | 108 | 44 bars, 4,693,334 samples |
| match-reach | 117 | 44 bars, 4,332,308 samples |
| settlement | 84 | 12 bars, 1,645,714 samples |

- Loop: two passes are played back to back and only the second is exported, so the ringing
  tail of the last bar is already at the start. Cut to the exact length above.
- Format: 48 kHz stereo, 128 kbps AAC, levelled to -20 LUFS (settlement -22)
- `match-reach` is the match with a koto tremolo, for rounds played while a team is one point
  from victory. `settlement` plays between rounds, while the scores are up.
