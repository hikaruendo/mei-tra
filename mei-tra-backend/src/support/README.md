# AI相談窓口の実装と運用

機能は既定で無効。設計・合意は `docs/architecture/ai-player-support-design.md`。ゲーム状態・対人チャットとは独立したHTTP機能で、本人認証には既存のAuthGuardを使う。

## 会話の方針

- 感想・不具合・改善要望の聞き取りを中心とする。内容が明確なら受け止めて終え、理解に必要な点が不明なときだけ1返信につき短い質問を1つする。回答済みのことを聞き直したり、必須項目の聞き取りにしない。
- 運営向けの要約は、ユーザーが話した困りごと・場面・望む改善だけを整理する。不明な項目や、AIが提案した解決策をユーザーの要望として補わない。
- ルールは質問されたときに参照資料に沿って説明する。運営の確認・修正・実装を約束しない。受付状況はアプリ側が表示する。
- 公開回答と比較入力は `support-knowledge.ts` の同じ指示を使い、`promptVersion` で版を記録する。方針変更後の比較には入力を作り直し、過去の入力は当時の指示の比較として扱う。

## 保存の正本

- DB: 相談原文、AI回答、任意の比較許可と世代、運営の対応状況、予算予約、比較ファイルの参照と期限、削除待ち。
- 非公開S3: 比較入力（同じ履歴・参照資料・prompt版）、モデルの結果、人の採点。Macはメモリ上で処理し、これらの本文をファイルや通常ログに出さない。
- Webの `tutorial` がルール資料の原稿。`npm run support:knowledge` で生成し、lintで古い生成物を検出する。日英の説明文・プライバシー追記は `shared/support-content/` から両クライアントへ同期する。

`support_command` が書き込みの正規経路。公開schemaの入口はSECURITY INVOKERかつservice_role専用。Authの参照と削除triggerは非公開schemaの限定したSECURITY DEFINER。一般ユーザーにはテーブル/RPCの権限を渡さない。クライアントからのactor/operator/action指定は受け付けない。

## 設定と公開順序

backendの環境変数（UIやMacへ鍵を渡さない）:

|変数|用途|
|---|---|
|`SUPPORT_ENABLED`|`true`で受付・公開回答workerを有効化。既定false|
|`SUPPORT_OPERATOR_USER_ID`|運営者1人の登録アカウントUUID。未設定・不正・匿名アカウントは運営権限なし|
|`ANTHROPIC_API_KEY`|有料APIの鍵。未設定でも受付は保存可能|
|`ANTHROPIC_WORKSPACE_ID`|組織スコープの鍵で必要なworkspace指定|
|`SUPPORT_API_MODEL`|既定`claude-haiku-5-5`。未検証の料金のモデルでは公開生成しない|
|`SUPPORT_YEN_PER_USD`|予算見積もりの換算。既定160、公開前に確認。インフラ費・税・請求額の厳密な上限ではない|
|`SUPPORT_S3_BUCKET` / `SUPPORT_S3_REGION`|比較ファイル専用bucket。リージョン既定`ap-northeast-1`|
|`SUPPORT_PUBLIC_READY`|公開前の評価・安全性・削除運用を確認後にのみ`true`。未設定なら非運営の生成と試用/全体への設定変更を拒否|
|`SUPPORT_LOCAL_APPROVED` / `SUPPORT_PUBLIC_LOCAL_URL`|初期は未設定。評価合格・常時稼働・監視済みのローカルモデルを手動で公開接続先にする場合のみ指定|
|`SUPPORT_LOCAL_MODEL`|公開ローカル接続のモデル。既定`qwen3:8b`|

1. migration適用後、運営UUID・API・S3を設定して`SUPPORT_ENABLED=true`。DB既定は運営のみ、AI停止中。
2. Webの相談画面から `/support/admin` を開き、「公開設定」でAI回答の停止を解除して保存。まず内部APIとMac runnerで自作30ケースを比較し、人が採点する。
3. 重大誤答0、役立つ回答27/30以上、20秒以内27/30以上と、未成年向け保護・providerの現行規約/保持条件を確認する。
4. S3の削除worker常時稼働と削除失敗の監視を確認し、`SUPPORT_PUBLIC_READY=true`。試用UUIDを指定して試用、その後に全体公開。

APIのモデル仕様・料金は `docs/research/2026-12-05-ai-support-api-implementation.md` の確認時点の値。実際のアカウントでの利用可否、品質、速度、請求は別途検証が必要。API失敗時にローカルへ自動で切り替えない。月の推定額800円で運営画面に警告、900円で新規生成を停止し、本文受付は続ける。日本時間の月初に予算期間が替わるが、手動停止は維持する。

## S3と削除workerの必須条件

- 専用非公開bucket、S3 Standard、Block Public Accessの4項目を有効、標準暗号化。公開ACL・公開policy・Object Lock・削除不能な保持設定は使わない。
- backendの標準AWS credential chainを使用。bucketに対して `s3:GetBucketPublicAccessBlock`, `s3:GetBucketVersioning`, `s3:ListBucket`, `s3:ListBucketVersions`、`support/*` に対して `s3:PutObject`, `s3:GetObject`, `s3:DeleteObject`, `s3:DeleteObjectVersion` が必要。他のbucketへ権限を広げない。
- 既定はversioningなし。既に有効な場合は旧版とdelete markerも削除する。Object Lockや権限不足で削除できない場合、削除待ちを消さず再試行する。
- DB cronが10分おきに期限切れを消し、S3削除待ちを残す。backendは10秒おきに削除待ちを処理し、10分おきに孤立ファイルを照合する。`SUPPORT_ENABLED=false`でもS3設定があれば削除処理を続ける。
- **backendがscale-to-zero中はS3削除を実行できない。公開前に削除workerを常時稼働させるか同等の定期実行を設ける。今回Flyの稼働設定は変更していない。** S3 Lifecycleの90日失効・旧版削除・不完全upload削除も防御として設定する。ただしLifecycleのobject作成時刻は元投稿の期限と異なるため、これだけで元期限の削除を実現した扱いにしない。
- 監視はservice専用で `support_object_deletions` の件数と最古`created_at`、workerの固定文warningを確認する。本文・回答・鍵をログへ出さない。再試行対象が長く残る場合はIAM・bucket設定・worker稼働を確認する。
- 90日は各投稿の期限。派生回答と比較ファイルは最も早い参照元の期限を引き継ぐ。比較許可の撤回、退会開始、Authのゲスト削除でも無効化して削除待ちへ入れる。遅れて返った結果の保存時にも許可世代と期限を再確認する。

## Macでの比較

OllamaとQwen3:8bは別途導入する。runnerはインストール・モデル取得・学習を行わない。backendもAWSもMacを呼び出さない。

1. 比較専用UIは設けない。以下の内部APIを運営者の認証で使い、自作ケースをS3へ保存する。実相談は比較許可がある場合のみ、除去済みの文面をメモリ上で確認し、返されたhashで保存を承認する。本文・回答・tokenをファイルや通常ログへ出さない。

   |内部操作|API（`/api/support` 以下）|
   |---|---|
   |自作ケース一覧・作成|`GET /admin/fixtures`、`POST /admin/fixtures/:key`|
   |許可済み実相談の文面確認|`GET /admin/conversations/:id/evaluation-preview`|
   |確認済み文面の保存|`POST /admin/evaluations`、bodyは`{conversationId,approvedHash}`|
   |比較データ一覧・入力/結果の確認|`GET /admin/evaluations`、`GET /admin/evaluations/:id`|
   |人の採点|`POST /admin/evaluations/:id/review`、bodyは`{useful,majorError}`|

   内部ツールでAPI応答をメモリ上だけに読み込み、入力/結果を確認して採点する。認可・S3保存・許可撤回・期限の規則は画面の有無にかかわらずbackendで強制する。
2. ケースのopaque IDを指定し、運営ログインの短期access tokenを標準入力で渡す。tokenを引数・履歴・ファイルへ書かない。例えばzshで以下を実行する（入力は画面に表示しない）。

```sh
read -rs 'support_session?Operator access token: '
print -rn -- "$support_session" | SUPPORT_BACKEND_URL=https://YOUR_BACKEND/api/support npm run support:eval -- CASE_UUID
unset support_session
```

`SUPPORT_COMPARE_API=true`を明示すると同じ固定入力のAPI回答も要求する（課金対象、公開回答と同じ予算）。runnerはローカルモデルdigestを実行前後で確認し、結果をbackend経由でS3に保存する。本文を標準出力に出さない。Ollama側のdebugログ・リクエスト保存も無効にする。`SUPPORT_LOCAL_RUN_KIND=cold` / `warm` で実測条件を結果に記録できる。未指定は`unspecified`。入力と生成設定の版が合わない過去のケースは再作成する。

内部APIで入力/結果を読み、「役立つ回答」「重大誤答」を人が採点する。採点はS3の別ファイル。APIとの一致率を正解率として扱わない。

## 検証と戻し方

- `npm test -- --runInBand support`：モデル境界・認可・失敗時の受付・S3の非公開/条件付き保存/旧版削除。
- `npm run test:db:support`：隔離したローカルDBへ全migrationを適用。権限、本人分離、撤回/退会/期限、予算予約のプロセス間競合を検証。本番DB・linked projectは使用しない。
- `npm run db:types:check`、`npm run lint:ci`、`npm run build`。
- Web/mobileは各packageの型チェック、lint、テスト、build/export。Expo Webの確認をiPhone実機確認と扱わない。

停止はまず`SUPPORT_ENABLED=false`。S3の削除設定とworkerを残す。コードrevert後も適用済みテーブル・cron・削除triggerは残り、旧backendのゲーム処理とは互換。旧backendはS3削除workerを持たないため、データ削除完了までは削除workerを別途残す。適用済みmigrationを削除してroll backした扱いにしない。


### 履歴のページング

本人の `GET /support/conversations` と運営専用の `GET /support/admin/conversations` は `{conversations,nextCursor}` を返す。次ページは `cursor` にそのままJSONをURLエンコードして渡す。20件、更新時刻降順＋UUID降順で、同じ時刻の境界でも重複・欠落しない。マイクロ秒をDateのミリ秒精度へ変換しない。権限・期限の絞り込みとページングは同じDB helperが所有する。`GET /support/admin` は設定と予算だけを返す。
