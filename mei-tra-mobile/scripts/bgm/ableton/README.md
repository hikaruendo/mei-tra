# Ableton Live で作った BGM

`../midi/` の譜面を Ableton Live 12 Suite の付属音源で鳴らした版。アプリはまだこのファイルを使っていない。

| 曲 | テンポ | 長さ | Live での2周目の位置 | 楽器 |
| :--- | :--- | :--- | :--- | :--- |
| home | 96 | 26小節 / 3,120,000 サンプル | 27.1.1 から | 琴、笛、ナイロンギター、弦、ウッドベース、ドラム、ブラシ |
| match | 108 | 44小節 / 4,693,334 サンプル | 105.1.1 から | 琴、三味線、笛、弦、ウッドベース、太鼓、ウッドブロック |
| lobby | 138 | 36小節 / 3,005,218 サンプル | 192.1.1 から | 三味線、フリューゲルホルン、ビブラフォン、エレピ、ウッドベース、ドラム、ブラシ |
| tutorial | 118 | 30小節 / 2,928,814 サンプル | 266.1.1 から | 琴、マリンバ、ピチカート、ビブラフォン、ウッドベース、シェイカー、ウッドブロック |

- 同じ曲を2周並べて通しで書き出し、後半だけを切り出した。Live は書き出し範囲より前の余韻を引き継がないので、2周目だけを書き出すと、先頭に前の周の余韻が入らない。
- 末尾の 0.04 秒は1周目の終わりの音へなめらかに移した。伸びている音の波の位置が周ごとにずれ、そのままだと継ぎ目に小さな段差が残る。
- 形式: 48 kHz ステレオ、AAC 320 kbps、約 -20 LUFS。
- 末尾にはエンコーダーの余白が最大 786 サンプル（約 16 ms）ある。長さの情報は m4a に入っていて、Apple のデコーダーは余白を除く。除かない環境では、上の長さで切る。
- home と tutorial は、書き出したあとに 3 kHz から上を 5 dB 上げた。

## 対局のリーチ版と、点数確認中の曲

| 曲 | テンポ | 長さ | Live での位置 | 楽器 |
| :--- | :--- | :--- | :--- | :--- |
| match-reach | 117 | 44小節 / 4,332,308 サンプル | 325.1.1 から2周 | match と同じ楽器と音量に、琴のトレモロを足した |
| settlement | 84 | 12小節 / 1,645,714 サンプル | 421.1.1 から2周 | 琴、弦、ウッドベース、笛 |

- 上の4曲と同じ方法で書き出した。
- 形式: 48 kHz ステレオ、AAC 320 kbps。match-reach は約 -20 LUFS、settlement は約 -22 LUFS。
- settlement を Live で鳴らすときは、テンポを 84 にして、音量を琴 +4、弦 -11、ベース -18、笛 -13.5 dB、リバーブへの送りを琴 -11、弦 -10、笛 -8 dB にする。

## リーチに切り替わる瞬間の音

対局曲に重ねて1回だけ鳴らす音の候補だった。使わないことになり、Live ではミュートしてある。

| ファイル | 長さ | Live での位置 | 内容 |
| :--- | :--- | :--- | :--- |
| reach-a.m4a | 2.6 秒 / 124,800 サンプル | 311.1.1 から | 太鼓の一打。Operator で作った D2（約 73 Hz）の胴の音に、対局曲と同じタムの音を重ねた |
| reach-b.m4a | 5.5 秒 / 264,000 サンプル | 319.1.1 から | 同じ太鼓のあとに、対局曲と同じ琴で D4 と D5 を約 2 秒交互に弾く |

- 形式: 48 kHz ステレオ、AAC 320 kbps、最大 -6 dBFS。先頭の無音は 1 ms 未満。
- 書き出したあとに、末尾を無音まで下げて切り、音量をそろえた。

## リーチの曲（ボス戦風）

`match-reach-boss.m4a` は `../midi/match-reach.mid` を Ableton Live 12 Suite の付属音源で鳴らしたもの。セットは「Meitra Reach Boss.als」。アプリはまだこのファイルを使っていない。

- 117 bpm、44小節、4,332,308 サンプル。48 kHz ステレオ、AAC 320 kbps、約 -20 LUFS。
- 2周並べて通しで書き出し、後半を切り出した。最後の 0.04 秒は1周目の終わりの音へなめらかに移した。

### 足したパートの音源

| パート | 音源 | 音量 |
| :--- | :--- | :--- |
| horns | Ac Flugelhorn（フリューゲルホルンの録音） | +3.5 dB |
| horns | Horns Mellow（Wavetable の合成音） | -7.5 dB |
| horns の1オクターブ下 | Brass Strong E2（金管の録音）を Simpler で | -8.5 dB |
| cellos | Cello Strings（Tension の合成音） | -17.5 dB |
| cellos | Operator のノコギリ波2つ。刻みの頭をはっきりさせる | -7 dB |
| low-brass | Brass Strong E2 を Simpler で | -11.5 dB |
| choir | Vocal Choir Pure C4（合唱の録音）を Simpler で | -11 dB |
| timpani | Timpani Orchestra MPC 1（ティンパニの録音）を Simpler で | -11 dB |

- フレンチホルンとチェロの録音は付属音源に見つからなかったため、上の音で代えた。
- 録音を使う音は、元の楽器と音程が合うよう約 11〜16 セント下げた（合唱は 9 セント）。
- ほかのパートの音源と音量は、前のリーチの曲と同じ。太鼓の譜面は、前と同じく半音3つ上げて鳴らしている。

## リーチの曲（生楽器の録音版）

`match-reach-acoustic.m4a` は `match-reach-boss.m4a` と同じ譜面、テンポ、長さで、全パートを録音の音源で鳴らしたもの。セットは「Meitra Reach Boss Acoustic.als」。アプリはまだこのファイルを使っていない。

- 117 bpm、44小節、4,332,308 サンプル。48 kHz ステレオ、AAC 320 kbps、約 -20 LUFS。書き出し方は前の版と同じ。
- Suite に含まれる Pack の Orchestral Strings、Orchestral Brass、Orchestral Mallets を Live に入れておく必要がある。どれも音域と強さごとに録音がある。

| パート | 音源 | 音量 |
| :--- | :--- | :--- |
| horns | French Horn Section Legato と Staccato を重ねた | +5 / 0 dB |
| cellos | Cello Section Staccato | -2 dB |
| low-brass | Trombone Section Legato。和音のいちばん低い音に C Tuba Solo Legato を重ねた | -2.5 / -5 dB |
| timpani | Timpani | +5 dB |
| strings | Strings Ensemble Legato | -7 dB |
| bass | Double Bass Solo Pizzicato | -4 dB |
| koto と tremolo | Kanun C3（琴に近い中東の楽器）を Simpler で | +2 / -3 dB |
| shamisen | Lyre Greek Picked E3（竪琴）を Simpler で | -8 dB |
| 笛、太鼓、ウッドブロック、合唱 | 前の版と同じ録音 | 同じ |

- koto、tremolo、shamisen、笛、太鼓、ウッドブロック、合唱は、1つの音の録音の高さを変えて使っている。琴と三味線の録音は Live に見つかっていない。
- 立ち上がりの遅い録音に合わせて、ホルンの Legato を 0.07 拍、Staccato を 0.02 拍、トロンボーンを 0.1 拍早めた。
- ホルンは、強く吹いた明るい録音が鳴るよう、ベロシティを 18 上げた。
- ベースは 10 セント上げ、ティンパニは 12 セント下げた。
