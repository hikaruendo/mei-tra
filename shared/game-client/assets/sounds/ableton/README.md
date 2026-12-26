# Ableton Live で作った効果音

チョンボの判定、勝ち、負け、観戦者への結果表示、選択の取り消しの音。BGM と同じ、
Ableton Live 12 Suite に付いてくる楽器の録音で鳴らしている。合成音は使っていない。

- 琴のパートは竪琴（Lyre Greek Picked）、三味線のパートはカーヌーン（Kanun）、低い一打はティンパニ。
- ほかに太鼓、ウッドブロック、笛、弦、コントラバス、ビブラフォン、マリンバ。

- `score.py`：譜面。`python3 score.py cues.mid` で `cues.mid` を作る（200 BPM、mido が必要）。
- `*.flac`：Live から書き出した完成音源（48 kHz、ステレオ）。書き出したあとに、`chombo-incorrect` の判定の一打を
  2 dB 上げ、`cancel` は 600 Hz あたりから上を 7 dB 上げた。
- チョンボの2つは、判定までの 2.4 秒がまったく同じ音で、結果が音で先に分からない。
  判定の一打は再生開始から 2400 ms。時間は `shared/game-client/chombo-cue.json` に合わせてある。

## カードの音

`card-play`、`shuffle`、`card-select`、`hand-reorder`、`negri` は譜面がなく、CC0 の録音
（出典は `mei-tra-frontend/public/sounds/ATTRIBUTION.md`）を Live の Simpler に入れて作った。

- 操作より遅れて聞こえないよう、録音を打音の直前から切り出してある。打音は頭から 7 ms 以内
  （`hand-reorder` だけは短い擦れ音のあと、約 20 ms）。
- `card-select`、`hand-reorder` の打音、`negri` は、`card-play` の打音の高さを変えたもの。
- `shuffle` は 45 ms 間隔で10回。`shared/game-client/deal-animation.ts` の `DEAL_CARD_STAGGER_MS` と同じ間隔。
- EQ Eight で 200 Hz 以下を切り、10 kHz から上を抑え、打音に Drum Buss をかけた。リバーブはない。

## ボタンの音

`button-forward` と `button-back` は、mobile の「進む・決める」と「戻る・閉じる」のボタンの音。
弦の合奏を指で弾いた録音（Strings Ensemble Pizzicato）で、進むは A5 → D6、戻るは D6 → A5。
2音の間は約 70 ms。譜面のファイルはない。

## アプリへ入れる

完成音源から Web 用の MP3 を出力し、mobile へ写す。ボタンの音は、mobile へ直接出力する。FFmpeg と ffprobe を使う。

```sh
node shared/game-client/scripts/build-ableton-sounds.mjs
node mei-tra-mobile/scripts/sync-sound-assets.mjs
```
