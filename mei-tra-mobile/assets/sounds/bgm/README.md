# Background music

`home.m4a`, `lobby.m4a`, `tutorial.m4a`, `match.m4a`, `match-reach.m4a` and `settlement.m4a` are original pieces written for Meitra.
The scores are in `mei-tra-mobile/scripts/bgm/build.py`, which exports them to `scripts/bgm/midi/`.
The sound is made from that MIDI in Ableton Live 12 Suite. Every part plays a recording that comes
with Suite (Core Library, Orchestral Strings, Brass and Mallets); no part is synthesized.

- Koto part: Lyre Greek Picked. Shamisen part: Kanun in `match` and `match-reach`, the same lyre in `lobby`.
- Guitar part of `home`: Strings Ensemble Legato, chords held.
- Bass: Double Bass Solo Pizzicato. Low hits: Timpani.

| Track | Tempo | Length |
| :--- | :--- | :--- |
| home | 96 | 26 bars, 3,120,000 samples |
| lobby | 138 | 36 bars, 3,005,218 samples |
| tutorial | 118 | 30 bars, 2,928,814 samples |
| match | 108 | 44 bars, 4,693,334 samples |
| match-reach | 117 | 44 bars, 4,332,308 samples |
| settlement | 84 | 12 bars, 1,645,714 samples |

- Loop: export two passes back to back in one go and keep the second half, so the ringing tail
  of the last bar is already under the first. Exporting only the second pass loses it, because
  Live does not carry over what was ringing before the export range. The last 0.04 s fades into
  the end of the first pass, which leads into the first sample without a step.
- Format: 48 kHz stereo, 128 kbps AAC, levelled to -20 LUFS (settlement -22)
- `match-reach` plays in rounds where a team is within one point of victory. It is the match at a
  faster tempo with its own lead melody on horns and cellos, low brass, strings, choir and timpani.
- `settlement` plays between rounds, while the scores are up.
