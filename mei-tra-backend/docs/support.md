# AIチャットの実装と運用

ロビーから感想・不具合・改善要望を受け付ける。機能は既定で無効。現行の範囲は [ADR-0004](../../docs/adr/0004-limit-ai-support-to-feedback-intake.md) と [設計](../../docs/architecture/ai-player-support-design.md)。

## コードの読み方

```text
SupportModule
  controllers/support.controller.ts → support.validation.ts
  services/support.service.ts
    → ISupportRepository → repositories/implementations/supabase-support.repository.ts
    → ISupportModel → adapters/anthropic-support-model.ts / ollama-support-model.ts
    → domain/support-prompt.ts / support-content.ts
```

受付・生成・停止の調整はService、DB操作はRepository、外部AI通信と出力の検証はAdapterが担当する。ServiceはDIされたinterfaceだけを使い、具象のDB・AI実装をimportしない。認可・同意・予算・保持期限の正本は既存のDB関数で、Repositoryの名前付き操作から呼び出す。参照資料は`src/knowledge/support.generated.json`へ生成する。

## 会話と保存

- 抽象的な要望では1返信に短い質問1つで聞く。返答ごとに既に分かったことと不足する情報を判断し、改善判断に役立つ不明点があれば会話を続ける。機能名が分かっただけでは終えない。具体的な場面・困り方・影響や期待が理解できれば受け取り、項目を埋めるためだけの質問はしない。思い出せない・回答を望まない・同じ質問の繰り返しになる場合は深追いしない。受付後の補足も同じ会話で扱い、改善案や原因の特定はユーザーに求めない。ルールは質問されたときに参照資料から説明する。
- 通常の会話・AI回答・運営向け要約・対応状況・予算管理はDBを正本とする。DBへの入口は既存認証を通した `ISupportRepository` のRPC。
- 本文を保存してから自動回答を処理する。API停止・上限到達・AI失敗でも保存済みの受付を維持する。運営による個別返信機能はない。
- 各会話の最初の送信前に、会話と画面情報をAnthropicへ送ることへの同意を確認する。同意の版と日時は会話に保存し、未同意の投稿と生成をDBで拒否する。過去の会話へ自動で同意を付与しない。
- 送信先（Anthropic）は、この同意とプライバシーポリシーに書く。App Store の審査ガイドライン 5.1.2(i) が、第三者のAIへ個人データを送る前に送信先の開示と明示の許可を求めるため、同意の文から社名を外さない。入力欄の下などに常に出す文には書かない。
- モデル比較用のAPI・S3保存・実会話の二次利用は設けない。会話をモデルの追加学習に使わない。
- 対応状況は会話単位の`support_conversations.status`（`unreviewed` / `planned` / `done`）。Web・mobileの会話履歴に表示し、履歴を開き直すと最新の状態を取得する。状態を変えても通知・個別返信・会話の終了は行わず、追加投稿があると`unreviewed`へ戻す。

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
|`SUPPORT_NOTIFY_ENABLED` / `SUPPORT_NOTIFY_FROM` / `RESEND_API_KEY`|3つともそろうと、運営以外のユーザーが新しい会話の最初のメッセージを送ったときに`contact@kando1.com`へメールする。メールには会話IDと運営画面へのリンクだけを入れ、本文は入れない。同じ会話の2通目以降では送らない。backend の1プロセスが送るのは1時間に20通までで、超えた分は送らず`support_notification_suppressed`をログに出す。送信に失敗しても投稿は保存され、ログに`support_notification_failed`を出す。`SUPPORT_NOTIFY_ENABLED`を外すと止まる|

Webのプロフィールメニュー「運営画面」、またはお問い合わせ内「設定・データの取り扱い」から `/support/admin` へ入る。公開設定で、AI停止、公開範囲、接続先を変更する。非運営には導線を出さず、ページは404。DB既定は運営のみ・AI停止中。API失敗時にローカルへ自動で切り替えない。

運営の会話詳細には投稿者のプロフィールリンクとAIの要約を表示する。プロフィールのIDは認可済みの会話詳細・状態更新の応答にだけ、会話の`user_id`から付加する。通常ユーザーの応答やAI入力には付加せず、投稿ごとに複製・保存しない。公開プロフィールのないゲスト・削除済みアカウントにはリンクを出さない。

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
- 実AIの聞き取りは、抽象的なCOM強化要望、具体的なCOMの挙動、曖昧な並び替えの不満、追加情報の返答、詳細を思い出せない返答、肯定的な感想、一般ルール質問で確認する。抽象的な要望を受付だけで終えず、具体的な状況が分かったら質問を終える。実装の約束・要約への推測混入も確認する。

## 停止と戻し方

`SUPPORT_ENABLED=false`で新規受付・公開生成を停止できる。コードrevertだけでは適用済みのテーブル・cron・削除triggerは戻らない。DBの期限削除は機能の有効/無効に依存しない。

## 運営限定で公開する手順

1. 本番Authで、指定した運営メールの登録済みアカウントIDを確認する。メールやユーザー変更可能なmetadataで認可せず、`SUPPORT_OPERATOR_USER_ID`にそのIDを設定する。
2. 本番へ追加migrationを適用し、4テーブル・RLS・削除trigger・`support-expire` cronを確認する。デプロイworkflowはmigration履歴の一致を確認するが、本番への自動適用は行わない。
3. backendのsecretにAPIキーと運営IDを設定する。公開準備の間は`SUPPORT_PUBLIC_READY=false`、DBの公開範囲は`operators`を維持する。
4. `SUPPORT_ENABLED=true`で運営画面に入り、接続先`api`のままAI停止を解除する。運営で送信・履歴・停止操作を確認し、一般ユーザーに導線がないことも確認する。
5. iPhone/Androidの配信対象ビルドで初回同意・回答・履歴・キーボード・復帰を確認し、ストアのデータ申告を会話の保存・外部送信に揃える。その後に`SUPPORT_PUBLIC_READY=true`とし、試用メンバー、対象者全員の順に公開範囲を変更する。
