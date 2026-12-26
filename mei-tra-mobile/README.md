# Meitra Mobile

Expo / React Native で実装した Meitra のモバイル版です。既存の
NestJS + Socket.IO backend、Supabase Auth、ルート `contracts/` を
Web版と共有します。
EAS / Expo の依存解決はnpm workspacesを使い、`@meitra/contracts` と
`@meitra/game-client` を sibling package として取り込みます。

## 対応機能

- メール / パスワード登録・ログイン
- Google OAuth、iOSのAppleサインイン
- ルーム一覧、作成、参加、対局中の観戦
- 待機室、準備、COM追加、チームシャッフル、ゲーム開始
- 吹き、アゲ表示、ネグリ選択、カードプレイ、台札スーツ選択
- 得点、獲得ペア、ゲーム終了表示
- 起動時アップデート（古いストア版はアップデート案内で停止、新しいOTAはダウンロードしてからトップ画面を表示）
- JWT更新、Socket.IO再接続、ルーム復帰
- 接続状態、オフライン、再同期中の表示と再試行導線
- プッシュ通知の受け口（通知タップからのルーム復帰）。現在サーバーは通知を送っておらず、アプリも許可を求めない
- 許可済みの端末の通知トークン登録・ログアウト時削除
- DELETE入力で確認するアカウント削除と参加中ルームのエラー表示
- safe area、キーボード、画面読み上げを考慮した操作UI
- 待機室・吹き・カード操作の二重送信防止と処理中表示

## セットアップ

```bash
cd mei-tra-mobile
npm install
cp .env.example .env.local
npm run ios
```

`npm install` は、npm workspacesによりリポジトリルートの
`../package-lock.json` を更新・使用します。`mei-tra-mobile/package-lock.json`
は作らず、EAS Buildでも同じroot lockfileで依存関係を解決します。

`.env.local` に次を設定します。

```dotenv
EXPO_PUBLIC_SUPABASE_URL=...
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=...
EXPO_PUBLIC_BACKEND_URL=...
```

実機からローカルbackendへ接続する場合、`localhost`ではなくMacのLAN
IPを`EXPO_PUBLIC_BACKEND_URL`へ設定してください。

Googleログインを使う場合は、Supabase AuthのRedirect URLsへ
`meitra://auth/callback`を追加します。

通知を使うには、実機のEASビルドへExpo Notificationsを含め、EASの
`projectId`を`app.json`の`extra.eas.projectId`へ設定してください。シミュレーター、
Web、通知拒否時は対局を継続できますが、プッシュ通知は登録されません。

## 検証

```bash
npm run typecheck
npm run lint
npm test
npm run validate:eas-monorepo
npm run doctor
npm run export:ios
npm run export:android
```

実機配布前に、iOSとAndroidの実機で次のシナリオを確認します。

- ログイン、Googleログインのキャンセル、ログアウト、アプリ再起動後のセッション復元
- 通知を許可済み・未許可の端末とシミュレーターでの起動、許可済み端末のトークン登録、ログアウト前のトークン削除
- 通知タップで対象ルームを開くこと、未ログイン時のタップがログイン後に復帰すること
- アカウント削除の確認入力、active-roomエラー時の状態保持、成功時の完全なローカル掃除
- 待機室で準備、COM追加、チームシャッフル、ゲーム開始を連続タップしても一度だけ実行されること
- 吹き、ネグリ、Jokerを含むカードプレイ、台札スーツ選択、獲得ペアと得点表示
- 対局中にバックグラウンド化、回線切替、機内モードを行い、復帰後に最新状態へ戻ること
- ノッチ端末、320pt幅の縦画面、キーボード表示中でも主要ボタンが隠れないこと

アプリはリアルタイム対局を前提とし、オフライン中にゲーム操作をローカル確定しません。再接続後にサーバーのスナップショットを正とします。

## 設計境界

- `src/context/AuthContext.tsx`: Supabase sessionとプロフィール
- `src/context/GameContext.tsx`: Socket.IO接続とゲームスナップショット
- `src/components/game/`: React Native専用UI
- `@meitra/contracts`: Web / backend / mobile共通のwire contract
- `@meitra/game-client`: mobileでも使う副作用のないゲームルール補助

WebのReact componentやhookは共有せず、transport contractと副作用の
ないルール補助だけを共有します。

## リリースシェルの境界

- `src/app/**` と `src/components/**` は、サーバー状態を表示し、入力を既存のContext APIへ渡すだけにします。
- プロフィール編集で表示名・画像、ゲーム設定で文字サイズ・カードデザイン・手札順、オプションで効果音・BGM・演出、言語で表示言語、アカウント管理で学習用データ提供を変更できます。文字サイズは `profiles.preferences.fontSize` を正とし、Webと共通の「標準／特大」を保存します。
- 画面の文字と入力欄は `src/components/ui/Text.tsx` を使い、特大を1.35倍で表示します。OSの文字拡大も有効です。カード内のランク・スーツと装飾アニメーションの絵柄は固定寸法に収めます。`check:architecture` が直接のUI文字取り込みを検出します。
- ルーム復帰の可否、手番、合法手、得点、勝敗は常にバックエンドの状態で確定します。
- アプリアイコンと起動画面は明トラ伝承プロジェクトのスペードA、画面のロゴは「明専トランプ」（英語版は Meitra）の文字を使用します。生成と検証は [共有ブランド素材](../shared/brand/README.md) を参照してください。ネイティブのアイコン・起動画面の更新には新しいアプリビルドが必要です。
- iOSではAppleサインインとGoogleログインを提供します。Appleのネイティブ認証を使うため、Supabase AuthのApple providerに`com.kando1.meitra`を登録し、Apple Developerで同じApp IDのSign in with Apple capabilityを有効化してください。新しいネイティブビルドが必要です。
- チャットはサーバーで明らかな暴言の投稿を拒否し、通報・ブロックを保存します。通報はSupabaseの`chat_message_reports`テーブルで運営者が確認し、問題のある投稿・アカウントに対応してください。ブロックした相手の投稿は履歴と新着から除外されます。
