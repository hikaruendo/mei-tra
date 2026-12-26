# Ableton Live で作った効果音

チョンボの判定、勝ち、負け、観戦者への結果表示、選択の取り消しの音。対局中の BGM と同じ、
Ableton Live 12 Suite の付属音源で鳴らしている。

- `score.py`：譜面。`python3 score.py cues.mid` で `cues.mid` を作る（200 BPM、mido が必要）。
- `*.flac`：Live から書き出した完成音源（48 kHz、ステレオ）。書き出しのときに、`cancel` へ1オクターブ上の音を足し、
  太鼓とウッドブロックは対局曲で使った高さに合わせた。
- チョンボの2つは、判定までの 2.4 秒がまったく同じ音で、結果が音で先に分からない。
  判定の一打は再生開始から 2400 ms。時間は `shared/game-client/chombo-cue.json` に合わせてある。

完成音源から Web 用の MP3 を出力し、mobile へ写す。FFmpeg と ffprobe を使う。

```sh
node shared/game-client/scripts/build-ableton-sounds.mjs
node mei-tra-mobile/scripts/sync-sound-assets.mjs
```
