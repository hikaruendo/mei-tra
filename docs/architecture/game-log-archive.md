# 対局記録と非公開ログのS3保存

対局の状態・参加記録・結果をDBで管理し、学習用の非公開ログをS3へ保存する仕組みを説明します。モデルの責務と認証の境界は、[データ・認証・永続化](../developer-guide/05-data-auth-persistence.md)を参照してください。

設計を選んだ理由と、前提が変わった場合の見直し条件は、[ADR-0005：対局ログの保存境界](../adr/0005-game-log-storage-boundaries.md)と[ADR-0006：学習用ログと学習同意](../adr/0006-learning-log-and-consent.md)に記録しています。

## 保存する情報と正本

| 保存先 | 責務 |
| --- | --- |
| `rooms`、`room_players` | 部屋と、その部屋の席・占有者・チーム・準備状態 |
| `game_matches` | 通常／pro、人間／COMを含む各対局の結果、ランキング対象判定、S3保存・削除処理の進捗 |
| `game_match_participants` | 対局中に各席を人間またはCOMが操作した期間と、人間の学習同意（`learning_consent`） |
| `game_states` | 対局の進行状態・手札・得点・更新バージョン |
| `game_history` | コミット済み状態のフレームと操作注釈 |

`game_matches.id`が対局の識別子です。`game_states.match_id`はその主キーを参照し、対局開始時に状態行を作成します。待機室では`rooms`と`room_players`だけを保存します。読取専用ビュー`meitra_private.room_game_states`と`load_room_game_state()`は、対局のない部屋を待機フェーズ・空の手札・対局IDなしの状態として返します。

席の識別子は`room_players.id`です。人間からCOMへの交代や再接続でも同じ席を使います。`game_match_participants.match_id`と参加記録のIDを組み合わせた外部キーにより、手番・操作主体が別の対局の参加者を参照することを防ぎます。システム操作では`game_history.actor_participant_id`をNULLにできます。

勝者の正本は`game_matches.winning_team`、得点の正本は`game_states.team_scores`です。画面用の`gameOver`は読取時に組み立てます。`game_states.state_data`への`gameOver`・`winningTeam`・`finalScores`の保存はDB制約で拒否します。終了処理と最終状態は同じトランザクションで確定し、履歴フレームにはその時点の勝者と得点を記録します。

## 席の更新と同じ部屋での再戦

部屋で許可する操作は、`rooms.status`を参照する`allowsRoomAction()`に集約します。ゲーム進行のフェーズを部屋の状態の代わりに使いません。

`GameStateService.commitRosterTransition()`は、席の変更・ホスト選出・ゲーム内の席への投影・宣言済み手番の調整をまとめて扱います。DBへの原子的な保存が成功してから接続情報・トークンを更新します。手札はゲーム状態から取得し、部屋や空席情報に別の手札を保持しません。

終了した部屋は参加者と接続を保持し、公開の部屋一覧からは除外します。ホストが`start-game`を実行すると、`rooms.id`、`room_players.id`、チームを保持して新しい対局を作り、得点・手札・ラウンドを初期化します。`ROOM_REMATCH_ENABLED=false`は再戦だけを停止します。

開始通知・終了通知・再接続と観戦のスナップショットは、`game_matches.id`を`matchId`として含みます。Web・mobileは共通の`gameResultKey()`で結果を対局単位に照合します。同じ得点の再戦を区別し、別対局の終了通知を除外します。進行中の状態同期では結果表示とその重複判定を解除し、進行済みの状態では開始演出による手番の非表示も解除します。対局IDは通信への投影であり、勝者・得点の保存先を増やしません。

mobileの端末内の部屋復帰情報は、部屋ID・有効期限・観戦かどうかを保存します。観戦の復帰は`watch-room`で観戦権限を確認し、席への再接続を要求しません。通知から指定した部屋は参加者として復帰します。

ラウンドの確認待ちは`game_states.game_phase = 'round-end'`として保存します。得点の計算内訳は`game_states.state_data.roundSettlement`を正本として、参加し直す経路・再接続・観戦のスナップショットへ投影します。ホストの確認で`game_states.round_number`を1つ進め、配札と確認画面の解除を行います。この遷移では`game_matches.id`を保持します。確認要求は部屋単位で直列化し、両クライアントも応答待ちの連打を抑止します。

`game_matches.status`の変更はDBトリガーで`rooms.status`へ反映し、遅延制約で両者の不整合を拒否します。待機室の準備状態は、席更新のトランザクション内で`room_players.is_ready`と`room_players.is_com`から判定します。部屋単位の処理キューは、終了処理と次の開始処理を直列に実行します。

対局中の競合は`game_states.version`、待機・終了した部屋の席更新の競合は`rooms.roster_version`で検出します。終了時には競合検出用の値を引き継ぎ、保存済みの対局状態を席操作で更新しません。

## ログの形式と公開範囲

`game_history`は状態の保存と同じトランザクションでフレームを記録し、`game_history.match_id`と`game_history.sequence_no`で順序を管理します。開始・配り直しの非公開フレームには全員の手札と山札を含み、S3への出力では後続フレームを差分で表現できます。欠番・重複・破損があるログは完全な記録として扱いません。

S3の保存先は非公開の`matches/{match_id}/`です。圧縮JSONとマニフェストには、形式のバージョン、チェックサム、実際の連番範囲、期待する連番範囲、検証情報を含めます。形式のバージョンは2です。各分割ファイルは対局の`mode`と`points_to_win`、参加者の`user_id`と`learning_consent`を持ちます。状態の出力項目は`lastAction`を含めて許可リストで限定し、表示名・メール・接続ID・トークン・部屋名・チーム名・チャット本文は出力しません。認証ユーザーのUUIDは参加者の`user_id`にだけ出力し、状態の中のものは出力しません。ワーカーはバージョン1のマニフェストも読み、次に書き込むときに2にします。バージョン1の分割ファイルはそのまま残るので、読む側は分割ファイルごとの`schema_version`を見ます。前の版のワーカーは`lastAction`を含むフレームとバージョン2のマニフェストを拒否するので、ワーカーはこの版より前に戻しません（[ADR-0006](../adr/0006-learning-log-and-consent.md)）。

公開の要約・リプレイAPIは操作注釈の投影だけを返します。非公開の状態フレームを公開用DTOとして返しません。操作注釈は状態保存後にも付与できますが、正本の状態や非公開フレームのシリアライズ内容を変更しません。

### 判断の記録

状態を保存するuse caseは、席が何を選んだかを`game_states.state_data.lastAction`に書き、結果の状態と同じ保存で残します。`lastAction`は`{ seatId, kind, card?, declaration?, baseSuit?, legal?, com? }`です。

| `kind` | 書くuse case | 追加の項目 |
| --- | --- | --- |
| `blow-declare` | `DeclareBlowUseCase` | `declaration`（`trumpType`、`numberOfPairs`） |
| `blow-pass` | `PassBlowUseCase` | なし |
| `negri` | `SelectNegriUseCase` | `card` |
| `play` | `PlayCardUseCase` | `card`、`legal`（プロモードで反則のカードを出したときfalse） |
| `base-suit` | `SelectBaseSuitUseCase`、COMの自動進行 | `baseSuit` |
| `broken-reveal` | `RevealBrokenHandUseCase.prepare()` | なし |
| `open` | `DeclareOpenUseCase` | なし |
| `chombo-report` | `ReportChomboUseCase` | なし（結果は`roundSettlement`） |

COMの席が選んだときは`com: { level, engine, version }`を付けます。ふつうのCOMは`level='normal'`、`engine='rule'`です。つよいCOMは、探索で決めた宣言・パス・プレイ・台札の色を`level='strong'`、`engine='search'`、ネグリを`level='strong'`、`engine='rule'`とします。つよいCOMの席でも、探索を使わずふつうのCOMと同じ決め方をした判断は`level='normal'`、`engine='rule'`です。`GameStateService.saveState()`は保存のたびに`lastAction`を書き、保存後にメモリ上の値を消します。判断を含まない保存のフレームでは`null`です。読み込み時には`lastAction`を状態へ戻しません。

### 学習同意と学習候補

`meitra_private.sync_match_participants()`は人間の参加行を作るときに、その時点の学習設定を`learning_consent`へ写します。同じ対局へ戻った人は、最初の参加行の学習同意を引き継ぎます。匿名ログイン（`auth.users.is_anonymous`）のゲストは、学習設定に関係なく`false`です。COMの行は`NULL`です。対局中に学習設定をOFFにすると、`game_learning_changed()`がその人の進行中の対局の参加行を`false`にします。完了した対局の参加行は変えず、S3の派生データも消しません。

学習候補は、検証済みで完了した対局のうち、人間の参加行がすべて学習同意あり・ユーザーIDあり・匿名ログインでない・退会処理中でないものです。通常モードとプロモードの両方を含み、COMの参加だけでは除外しません。`learning_consent`が`NULL`の行（このマイグレーションより前に作った行）は、従来どおり現在の学習設定と再開時刻で判定します。`list_game_training_candidates()`は削除要求も確認します。マニフェストの`learning_allowed`は出力時点の値なので、利用時は候補の改訂番号を再確認します。この仕組みにモデルの学習処理は含みません。

## 保持期間と削除

- S3の原本・派生データは、削除要求がない限り無期限に保持します。
- DBの詳細状態・履歴は、完了・中断した対局の全体で直近10件かつ30日以内を保持します。範囲外でも、S3保存の再読み込み検証が済んでいないデータや進行中のデータは古さだけで削除しません。
- 詳細を削除しても、軽量な対局・参加記録は保持します。プライバシーに基づく削除要求はS3保存の進捗より優先します。

Web・mobileの学習利用設定は既定でONとし、明示的なOFFを保持します。既定値は本人による積極的な同意の記録として扱いません。OFFへの変更は、進行中の対局の学習同意だけを取り消します。ONの間に完了した対局はS3の記録も派生データも残し、学習済みのモデルや集計表も作り直しません。ONへの変更時刻はサーバーで記録し、学習同意が`NULL`の古い参加行の判定に使います。

アカウント削除では、ユーザーと対局の関連が残っている間に`game_matches.archive_operation='purge_all'`を記録します。S3の記録は全部消しますが、学習済みのモデルと集計表は作り直しません。DBの名前を匿名化し、Authアカウントを削除してから、削除処理用の非公開対応表を除去します。未完了の対応表は日数だけで削除せず、再試行に使います。

S3の削除は非同期です。削除要求を残した対局は再公開を禁止し、日次の再確認でタイムアウト後に到着したアップロードも除去します。`game_matches.archive_deleted_at`は最後に空を確認した日時です。通信中のリクエストが後から完了しないことを保証する値ではありません。

## ワーカーと再試行

[GitHub Actions](../../.github/workflows/game-log-archive.yml)は5分おきにCLIを起動します。アプリのバックエンドからのポーリングは行いません。実行遅延を許容するスケジュールであり、5分以内の保存を保証しません。

処理の種類・進捗・改訂番号・取得権の期限は`game_matches`で管理します。別の保存ジョブテーブルは設けません。1回の実行は受付時間90秒で、ジョブの件数に上限はありません。3件続けて失敗したら、その実行は残りのジョブを取らずに終わります。取得権は2分、S3リクエストのタイムアウトは10秒、ワークフローの上限は3分です。受付済みの1ジョブは受付時間を超えて処理できます。再試行の待機時間は最大1時間です。

S3の分割ファイルは改訂番号ごとに固定し、マニフェストはETagを使って条件付き更新します。S3への公開後にDBの進捗保存が失敗しても、再試行は同じ範囲を置き換え、重複を作りません。部分的に競合する範囲はエラーにし、再読み込みで検証できた範囲だけ進捗を進めます。

繰り返すジョブ失敗と復旧は`contact@kando1.com`へ通知します。設定不備やワークフロー自体の停止は、外部からの監視が必要です。S3・Supabase・GitHub Actionsの利用量はそれぞれの課金対象であり、完全な無料運用は保証しません。

## 関連データの参照と削除

- `chat_rooms.game_room_id`は`rooms.id`を一意に参照し、対局チャットでは必須です。部屋削除はチャット・メッセージ・メンバーへ連鎖しますが、通報と対局結果は保持します。
- 通報の`chat_message_reports.message_id_snapshot`と`chat_message_reports.chat_room_id_snapshot`は、参照元削除後も残す監査用の値です。本文の写しとともに保持し、外部キーは設定しません。
- 問い合わせの限定公開対象は`user_profiles.is_support_pilot`で管理します。既定値はfalseで、運営者だけが更新できます。管理APIの`pilotIds`はこの列から組み立てる値です。
- 問い合わせのメッセージ削除は、会話から生成したAI回答・要約を無効化します。生成処理は入力と出力のうち最も早い有効期限を使い、並行削除後に回答を復活させません。

## 環境設定とDB切替手順

対局モデルの切替SQLは、[専用の切替ファイル](../../mei-tra-backend/supabase/cutovers/20261208013836_canonical_game_matches.sql)にあります。自動適用するマイグレーションの対象外です。通常のsupport・chat関連マイグレーションとは分けて適用します。

切替後のテーブルを変えるマイグレーションは、1行目に`-- requires: game-match-cutover`を書き、切替前のDBでは何もしないようにします。本番は切替を済ませているので通常どおり適用されます。新しく作ったローカルDBでは切替より先に流れて何もしないので、`scripts/apply-local-game-match-cutover.sh`が切替の後にこの印のあるマイグレーションをもう一度適用します。何度適用しても同じ結果になるように書きます。

この切替は、バックエンドとDBを同時に切り替える運用を必要とする、互換性規則の限定的な例外です。文書や開発用コマンドは、本番DBへの実行許可を与えません。

1. 復元可能なバックアップとコード・スキーマの識別子を記録します。接続中・再接続可能な対局、保留中の参加状態更新、ログ保存の取得権を確認します。新規参加・開始を止め、すべての書き込み処理を停止して最終確認します。SQLは対局中の部屋を拒否しますが、アプリ内で処理中の操作までは検出できません。
2. 通常のマイグレーションを適用し、限定公開設定と対局チャットの親参照を検証します。移行元の参加記録やランキングIDに未解決の値があれば、切替を止めて整合させます。
3. 書き込み停止中に`meitra.allow_match_cutover=on`をセッションへ設定し、切替SQLを適用します。ローカル補助スクリプトは数値のループバックアドレスを使う隔離DBに限定します。
4. 行数・ランキング集計・対局内の参加者参照・待機／開始／再接続／再戦・アカウント削除を検証します。リポジトリ変数`GAME_MATCH_CUTOVER_COMPLETED=true`を設定し、対応するバックエンドをデプロイしてから通信を再開します。デプロイ処理はこの変数を必須とします。
5. [CloudFormationテンプレート](../../infra/game-log-archive/stack.yml)でS3とIAMを設定します。GitHub OIDCプロバイダーを使用し、ロールの信頼先は対象リポジトリの`main`、オブジェクト操作は`matches/`配下に限定します。バケットは非公開・暗号化・バージョニング無効で、スタック削除時も保持します。CLIはバージョニングが有効または一時停止のバケットを拒否します。複製・Object Lockは使用しません。
6. 次の変数とシークレットを設定し、通知メールの到達を確認します。個人情報を含まない検証データで手動実行し、マニフェスト・チェックサム・DBの保存進捗・削除を確認してから`GAME_LOG_ARCHIVE_ENABLED=true`にします。サービスキー・手札・生のログは実行ログへ出力しません。
7. 保存量・リクエスト数・Supabase通信量・ワークフロー実行時間を確認し、費用とワークフロー停止の通知を設定します。予算通知は課金の上限ではありません。
8. 利用設定とプライバシー説明をWeb・mobileへ反映し、ネイティブアプリでも設定の保存を確認します。

| 種類 | 名前 |
| --- | --- |
| GitHub変数 | `GAME_LOG_ARCHIVE_ROLE_ARN`、`GAME_LOG_ARCHIVE_REGION`、`GAME_LOG_ARCHIVE_BUCKET`、`GAME_LOG_ARCHIVE_ALERT_FROM` |
| GitHubシークレット | `GAME_LOG_SUPABASE_URL`、`GAME_LOG_SUPABASE_SERVICE_ROLE_KEY`、`RESEND_API_KEY` |

切替後のスキーマは対応するバックエンドと組み合わせます。書き込み再開前の検証で失敗した場合はバックアップとコードを一緒に戻します。書き込み再開後は新しいデータを退避・照合し、スキーマだけを戻しません。

### 協調切替と暗号化バックアップ

`Apply production Supabase migrations`の`backup_only`は、`public`・`auth`・`private`・`meitra_private`・マイグレーション履歴とロール定義を出力し、指定したRSA公開鍵で暗号化します。秘密鍵はリポジトリ外で保管し、復元と切替を隔離DBで検証します。GitHub成果物には暗号文だけを置きます。

`coordinated_cutover`はFlyの全Machineが停止・cordon状態であることを確認します。`abandoned_room_ids`には中断を承認した部屋IDの配列を渡し、SQLのロック内で進行中の部屋集合の一致と人間の席がないことを確認してから中断・切替を同じトランザクションで行います。親の部屋もメッセージ・メンバー・通報もない空の孤立チャットだけを整理し、関連データのある孤立チャットは制約検証で停止します。

WebのGit連携と`MOBILE_PRODUCTION_UPDATES_PAUSED`でクライアントの配信を保留し、対応するバックエンドの稼働確認後に再開します。モバイルの手動配信には`Mobile CI`の`publish_production`を指定します。

## 検証の入口

確認済みの範囲と追加の組み合わせは、[検証範囲一覧](game-log-archive-validation.md)を参照してください。

`mei-tra-backend/`で次のコマンドを実行します。

```bash
npm run test:db:match-archive
npm run db:types:check
npm test -- --runInBand
npm run lint:ci
npm run build
```

DBテストは隔離DBにマイグレーション・移行元データ・切替SQLを適用します。ランキング集計、同一対局の外部キー、待機・開始・再戦、競合する席更新、状態保存失敗時のロールバック、保持件数・期間、削除とアップロードの競合、サービス専用権限を検証します。

画面の確認では、Web・Expo Webの設定保存、終了結果の再読込、同じ部屋での再戦、COM交代からの再接続を扱います。Expo Webの動作確認とiOS／Androidの書き出しは、ネイティブ実機・ストア配信ビルドの動作確認とは別に行います。本番切替、OIDC経由のワーカー実行、通知の到達もそれぞれ独立した確認対象です。
