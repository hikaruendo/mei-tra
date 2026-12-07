# AIチャットの実装と運用

ロビーから感想・不具合・改善要望を受け付ける。機能は既定で無効。現行の範囲は [ADR-0004](../../../docs/adr/0004-limit-ai-support-to-feedback-intake.md) と [設計](../../../docs/architecture/ai-player-support-design.md)。

## 会話と保存

- 内容が明確なら追加質問をせず受け止め、理解に必要な点が不明なときだけ1返信に短い質問を1つする。ルールは質問されたときに参照資料から説明する。
- 通常の会話・AI回答・運営向け要約・対応状況・予算管理はDBを正本とする。DBへの入口は既存認証を通した `SupportRepository` のRPC。
- 本文を保存してから自動回答を処理する。API停止・上限到達・AI失敗でも保存済みの受付を維持する。運営による個別返信機能はない。
- 各会話の最初の送信前に、会話と画面情報をAnthropicへ送ることへの同意を確認する。同意の版と日時は会話に保存し、未同意の投稿と生成をDBで拒否する。過去の会話へ自動で同意を付与しない。
- モデル比較用のAPI・S3保存・実会話の二次利用は設けない。会話をモデルの追加学習に使わない。

## 設定

値はbackend環境に設定する。鍵をWeb/mobileへ渡さない。

|変数|用途|
|---|---|
|`SUPPORT_ENABLED`|`true`で受付・公開回答workerを有効化。既定false|
|`SUPPORT_OPERATOR_USER_ID`|運営者1人の登録アカウントUUID。未設定・不正・匿名アカウントは運営権限なし|
|`ANTHROPIC_API_KEY`|APIの鍵。未設定でも本文受付は保存可能|
|`ANTHROPIC_WORKSPACE_ID`|組織スコープの鍵で必要なworkspace指定|
|`SUPPORT_API_MODEL`|既定`claude-haiku-5-5`。料金を検証したモデルのみ公開生成を許す|
|`SUPPORT_YEN_PER_USD`|予算見積もりの換算。既定160。インフラ費・税・請求額の厳密な上限ではない|
|`SUPPORT_PUBLIC_READY`|回答品質・安全性・保持期間の運用を確認した場合に`true`。未設定では非運営の生成と試用/全体への設定変更を拒否|
|`SUPPORT_LOCAL_APPROVED` / `SUPPORT_PUBLIC_LOCAL_URL`|常時稼働・到達性・回答品質を確認したローカルモデルを、公開回答の接続先に設定する場合に使用|
|`SUPPORT_LOCAL_MODEL`|公開ローカル接続のモデル。既定`qwen3:8b`|

運営画面 `/support/admin` の公開設定で、AI停止、公開範囲、接続先を変更する。非運営には導線を出さず、ページは404。DB既定は運営のみ・AI停止中。API失敗時にローカルへ自動で切り替えない。

日本時間の1日20回までの生成、月800円警告・推定900円で新規生成停止、投稿から20秒の生成期限、同じ送信IDによる重複防止を行う。利用量の予約・停止設定の更新はDBロックで直列化する。

## 保持と削除

- 本文は各投稿から90日。閲覧時に期限を確認し、DB cronが10分おきに期限切れを削除する。有効なbackendもcleanupを実行する。
- 退会開始とAuthユーザーの削除で本人の会話を削除する。期限切れ投稿を参照した別のAI回答・要約も削除するが、期限内の別の投稿本文は残す。
- AI利用量は当月の予算管理に残す。投稿削除で `message_id`、Authユーザー削除で `user_id` をNULLにし、前月以前の利用量はcleanupで削除する。
- 画面とプライバシー説明の元原稿は `shared/support-content/`。`node shared/support-content/sync.mjs` でWeb/mobileの日英へ同期する。

## 確認

- backend: `npm test -- --runInBand support`、`npm run lint:ci`、`npm run build`。
- `npm run test:db:support` は隔離したローカルDBへ全migrationを適用し、本人分離・運営権限・期限・退会・予算・停止の同時実行を確認する。本番DBやlinked projectは使用しない。
- `npm run db:types:check` で生成型の一致を確認する。
- Web/mobileは型チェック・lint・関連テスト・build/export。Expo WebをiPhone/Android実機確認と扱わない。
- 実AIの聞き取りは、明確なCOM強化要望、曖昧な並び替えの不満、追加情報の返答、肯定的な感想、一般ルール質問で確認する。不要な追加質問・実装の約束・要約への推測混入を確認する。

## 停止と戻し方

`SUPPORT_ENABLED=false`で新規受付・公開生成を停止できる。コードrevertだけでは適用済みのテーブル・cron・削除triggerは戻らない。DBの期限削除は機能の有効/無効に依存しない。

## 運営限定で公開する手順

1. 本番Authで、指定した運営メールの登録済みアカウントIDを確認する。メールやユーザー変更可能なmetadataで認可せず、`SUPPORT_OPERATOR_USER_ID`にそのIDを設定する。
2. 本番へ追加migrationを適用し、4テーブル・RLS・削除trigger・`support-expire` cronを確認する。デプロイworkflowはmigration履歴の一致を確認するが、本番への自動適用は行わない。
3. backendのsecretにAPIキーと運営IDを設定する。公開準備の間は`SUPPORT_PUBLIC_READY=false`、DBの公開範囲は`operators`を維持する。
4. `SUPPORT_ENABLED=true`で運営画面に入り、接続先`api`のままAI停止を解除する。運営で送信・履歴・停止操作を確認し、一般ユーザーに導線がないことも確認する。
5. iPhone/Androidの配信対象ビルドで初回同意・回答・履歴・キーボード・復帰を確認し、ストアのデータ申告を会話の保存・外部送信に揃える。その後に`SUPPORT_PUBLIC_READY=true`とし、試用メンバー、対象者全員の順に公開範囲を変更する。
