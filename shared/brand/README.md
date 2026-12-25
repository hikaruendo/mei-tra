# 明トラのブランド素材

[伝承プロジェクトのスペードA](../game-client/assets/densho/A_S.jpg) がマークの原画です。`build-assets.mjs` は周囲の白地と灰色の文字を取り除き、黒いスペードと金色の顔の画素を元の色のまま切り出します。

## ロゴ

- 金枠の札は、切り出したマークと生成スクリプト内の枠を合成して作ります。
- Webのヘッダーは、日本語版の [明トラ](meitra-ink.png) と英語版の [Meitra](meitra-en-ink.png) に、共通の [Online](online-ink.png) を添えます。各原稿は白い部分ほど不透明になるグレースケール画像です。
- モバイル版は、ホーム、ログイン、登録、対局の記録、起動時の確認画面のすべてで同じロゴ（`meitra-hero-dark.png`、`meitra-hero-en-dark.png`）を使います。日本語版は [明専](meisen-ink.png) と [トランプ](trump-ink.png) の2段、英語版は Meitra だけです。読み上げ名は `common.logo` です。金枠の札は切り抜いて（`meitra-card.png`）、開始ボタンに使います。対局の絵の札には、マークだけの `meitra-mark.png` を載せます。「明専」と「トランプ」は [Dela Gothic One](https://fonts.google.com/specimen/Dela+Gothic+One)（SIL Open Font License 1.1）で組んだ画像です。
- Webは筆跡を保ったままテーマに合わせて文字色を切り替えます。Webのロゴの読み上げ名は両言語とも翻訳カタログの `common.appName` を使います。

## 生成と検証

Webまたはモバイルのディレクトリから実行します。

```sh
npm run assets:brand
npm run assets:brand:check
```

生成先はこのディレクトリの透過マーク、`mei-tra-mobile/assets/images`、`mei-tra-frontend` です。変更は原稿と生成スクリプトに集約します。マニフェストで入力、生成スクリプト、出力のハッシュを照合し、OS間のPNGエンコーダーの差異に依存せず検証します。テストで原画の色、見切れ、ヘッダーの札と文字の一致、各OSのアイコンとファビコンの仕様を確認します。

## アプリアイコンと起動画面

iOSは白地の不透明な1024px四方、Androidは中央のセーフエリアに収めた透過画像と `app.json` の白背景を使います。起動画面も白地の中央に同じマークを配置します。

アプリアイコンと起動画面の変更にはネイティブビルドが必要です。起動画面はプレビューまたは本番ビルドで確認します。[Expoのガイド](https://docs.expo.dev/develop/user-interface/splash-screen-and-app-icon/)も参照してください。
