# 録音の楽器で作り直す BGM

## 琴の聴き比べ

ホームの曲の冒頭8小節（96 bpm、約20秒と余韻）。4つとも同じ譜面で、琴の音だけが違う。ギターは Guitar Acoustic C3、ベースは Double Bass Solo Pizzicato の録音に替えてある。

| ファイル | 琴のパートの音源 |
| :--- | :--- |
| home-a-koto-now.m4a | 今の琴（Tension の合成音） |
| home-b-kanun.m4a | Kanun C3（カーヌーンの録音） |
| home-c-harp.m4a | Harp Concert C4（ハープの録音） |
| home-d-lyre.m4a | Lyre Greek Picked E3（竪琴の録音） |

- 48 kHz ステレオ、AAC 256 kbps、約 -20 LUFS。
- 録音の3つは、1つの音の録音の高さを変えて使っている。

琴のパートは home-d-lyre の竪琴に決まった。

## ギターの代わりの聴き比べ

home-d-lyre.m4a と同じ冒頭8小節で、5秒目から入るギターの和音だけを変えたもの。形式と音量は上と同じ。

| ファイル | 和音のパート |
| :--- | :--- |
| home-d1-no-guitar.m4a | なし |
| home-d2-strings.m4a | Strings Ensemble Legato（弦の合奏の録音）で、4つの音を同時に鳴らして伸ばす |
| home-d3-harp.m4a | Harp Concert C4（ハープの録音）で、低い音から1音ずつ、最大16分音符の間隔で弾く |

- 和音は、測った音量で竪琴より約10 dB小さくしてある。

## 録音の楽器で鳴らした5曲

譜面、テンポ、長さは `../` の元の曲と同じ。セットは「Meitra Reach Boss Acoustic.als」。アプリはまだこのファイルを使っていない。

| ファイル | テンポ | 長さ（サンプル） | 音量 |
| :--- | :--- | :--- | :--- |
| match.m4a | 108 | 4,693,334 | -20 LUFS |
| match-reach.m4a | 117 | 4,332,308 | -20 LUFS |
| lobby.m4a | 138 | 3,005,218 | -20 LUFS |
| tutorial.m4a | 118 | 2,928,814 | -20 LUFS |
| settlement.m4a | 84 | 1,645,714 | -22 LUFS |

- 48 kHz ステレオ、AAC 320 kbps。2周を通しで書き出して後半を切り出し、最後の 0.04 秒を1周目の終わりへなめらかに移した。
- match-reach.m4a は `../match-reach-acoustic.m4a` の琴とトレモロを竪琴に、三味線をカーヌーンに替えたもの。

### パートごとの音源

Live のフェーダーの値は、元の楽器と測った音量がそろうように曲ごとに決めた。

| パート | 音源 | フェーダー（dB） |
| :--- | :--- | :--- |
| 琴 | Lyre Greek Picked E3（竪琴） | match -2.6、reach -6、tutorial -6.7、settlement +0.1 |
| 琴のトレモロ | Lyre Greek Picked E3 | reach -11 |
| 三味線（match、reach） | Kanun C3（カーヌーン） | match -0.5、reach -1.3 |
| 三味線（lobby） | Lyre Greek Picked E3 | -8.6 |
| 弦 | Strings Ensemble Legato | match -9.8、reach -7、settlement -12 |
| ベース | Double Bass Solo Pizzicato | match -4.6、reach -4、lobby +0.9、tutorial +1.9、settlement -12.4 |
| エレピ（lobby） | E-Piano Suitcase C3 | -3.7 |
| ビブラフォン | Vibraphone Hits | lobby -4.3、tutorial -3.3 |
| マリンバ（tutorial） | Marimba Cloth Hits | +3.1 |
| ピチカート（tutorial） | Strings Ensemble Pizzicato | +0.6 |
| ほかのパート | 元の版と同じ録音 | 元の版と同じ |

- match と reach では、三味線の音がすべて琴と同時に鳴る。同じ楽器だと溶け合うため、三味線だけカーヌーンにした。琴は左寄り、三味線は右寄りに置いてある。
- 書き出したあと、lobby は 150 Hz から下を 4.5 dB 下げて 3 kHz から上を 3 dB 上げ、tutorial は 150 Hz から下を 4 dB 下げて 3 kHz から上を 5 dB 上げた。
- 竪琴、カーヌーン、エレピは、1つの音の録音の高さを変えて使っている。

## ホームの曲

ギターの代わりは home-d2-strings の弦に決まった。`home.m4a` はその形で全体を仕上げたもの。

- 96 bpm、26小節、3,120,000 サンプル。48 kHz ステレオ、AAC 320 kbps、-20 LUFS。書き出し方はほかの曲と同じ。書き出したあとに 3 kHz から上を 5 dB 上げた。

| パート | 音源 | フェーダー |
| :--- | :--- | :--- |
| 琴 | Lyre Greek Picked E3（竪琴） | -0.4 dB |
| ギターの和音 | Strings Ensemble Legato（弦の合奏） | -2 dB |
| 弦 | Strings Ensemble Legato | -5.5 dB |
| ベース | Double Bass Solo Pizzicato | +3.5 dB |
| 笛、ドラム、ブラシ | 元の版と同じ録音 | -3.8、+6、-6.3 dB |

- 和音は8分音符の位置にそろえ、4つの音を同時に鳴らして伸ばす。元のギターの譜面にあった、音をずらす弾き方はやめた。
- 弦のパートが入る13小節目からは、和音のうち弦のパートと同じ高さの音と、半音でぶつかる音を抜き、ベロシティを 45 から 38 に下げた。192音のうち60音を抜いた。
