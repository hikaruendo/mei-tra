# チョンボ判定のジャズ・スイング音

`master.wav` は、録音ドラムを組み合わせた200 BPM・2小節の完成音源です。ライドのスイングとスネアの合いの手から三連符のタムへ進み、最後のキックとシンバルで判定を表示します。

- 録音：Karoryfer Samples。Big Rusty Drums、Gogodze Phu Vol II。
- 素材：[Big Rusty](https://audizer.com/free-drum-kits/big-rusty/)、[Gogodze Seventies](https://audizer.com/free-drum-kits/gogodze-seventies/) のAudizer版WAV。
- ライセンス：CC0-1.0。各素材のライセンス原文は同じディレクトリの `LICENSE-*.txt` に保存しています。
- 加工：リズムの構成、強弱と定位の調整、音の長さの調整、ミックス、音量の調整。

判定表示までの時間と余韻は `shared/game-client/chombo-cue.json` で定義します。音源の最後の一打は再生開始から2400msです。

リポジトリのルートで次を実行すると、完成音源からWeb用MP3を出力し、mobileへ同期できます。FFmpegとffprobeを使用します。

```sh
node shared/game-client/scripts/build-chombo-sound.mjs
node mei-tra-mobile/scripts/sync-sound-assets.mjs
```
