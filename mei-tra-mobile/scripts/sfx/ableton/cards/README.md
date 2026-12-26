# カードの効果音

Ableton Live 12 Suite で作った、カードの音5つを2つの版で置いている。セットは「Meitra Card SFX.als」、テンポは 200。アプリはまだこのファイルを使っていない。

- `a/`: 今のカードの録音を、打音の直前から始まるように切り直した版。
- `b/`: 今の録音を使わず、Live の付属音源だけで作った版。

## 測った値

「打音」は、頭から音の大きさがピークの7割に届くまでの時間。

| 音 | 鳴る場面 | 長さ | ピーク | 打音 A | 打音 B | 今の音の打音 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| card-play | 場に札を出す | 150 ms | -8 dBFS | 4.8 ms | 5.9 ms | 199 ms |
| shuffle | 手札が配られる | 520 ms | -11 dBFS | 1.8 ms | 0.6 ms | 20 ms |
| card-select | 札を選ぶ | 80 ms | -16 dBFS | 3.3 ms | 1.6 ms | 42 ms |
| hand-reorder | 手札の並べ替え | 140 ms | -12 dBFS | 20.1 ms | 23.6 ms | 159 ms |
| negri | 1枚を伏せて置く | 220 ms | -10 dBFS | 6.0 ms | 4.8 ms | 254 ms |

- 形式: 48 kHz ステレオ、24 bit WAV。末尾は無音まで下げてある。
- shuffle は 45 ms 間隔で10回。1回ごとに高さと強さを変えた。
- 200 Hz 以下の成分は 0.5% 未満、10 kHz より上は 1.2% 以下。

## 作り方

- A の元の録音: `mei-tra-frontend/public/sounds/card-play.mp3` と `shuffle.mp3`。どちらも CC0 で、出典は同じフォルダの `ATTRIBUTION.md` にある。
  - card-play の 193.5〜275 ms を打音、125〜181 ms を擦れ音、shuffle の5か所の約 34 ms ずつを配る音として切り出し、Simpler に入れた。
  - card-select、hand-reorder の打音、negri は、card-play の打音の高さを変えたもの。
  - EQ Eight: 200 Hz 以下を切り、3.5 kHz を +2 dB、10 kHz から上を -5 dB。打音には Drum Buss（Drive 10%、Transients 0.35）。
- B の音源: Operator のホワイトノイズ、付属サンプル「Hihat Closed Mid Noise」（低くして紙の音に）と「Perc Foley Tap」（札が当たる音）。
  - EQ Eight でノイズは 1.5〜6.5 kHz、打音は 9 kHz までに絞った。「Perc Foley Tap」には Drum Buss（Drive 10%、Transients 0.35）。
- リバーブは使っていない。
- 書き出したあと、長さを切り、末尾を下げ、音ごとのピークを上の表に合わせた。
