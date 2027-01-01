# 05. データ・認証・永続化

Supabase Auth、Postgres、Storageの責務と、Web・mobile・バックエンド間のデータの扱いを説明します。対局ログの形式・削除条件・DB切替手順は、[対局記録と非公開ログのS3保存](../architecture/game-log-archive.md)を参照してください。

## 1. データの境界

| 層 | 責務 |
| --- | --- |
| Web・mobile | Supabaseの認証セッション、画面表示、ユーザー操作の送信 |
| Next.jsのAPIルート | Webからバックエンドへのリクエスト転送 |
| バックエンドの認証・ユースケース | トークンの検証、本人確認、操作の許可判定、状態遷移 |
| リポジトリ・Storageアダプター | DBや画像保存先との読み書き、保存形式との変換 |
| Supabase Auth | 認証アカウントとセッションの発行 |
| Postgres | 部屋・対局・プロフィール・チャットなどの正本 |
| Supabase Storage | 公開アバター画像 |
| 非公開S3 | 対局ログと問い合わせ関連の保存データ |

通信の型は`contracts/`、Webの画面用型は`mei-tra-frontend/types/`、mobileの画面用型は`mei-tra-mobile/src/types/`、バックエンドの内部型は`mei-tra-backend/src/types/*.types.ts`に置きます。保存形式との変換はバックエンドの`src/adapters/`、ゲーム状態の操作は`src/domain/`で扱います。

## 2. 認証とアクセス権

### ログインとトークン検証

Webの`AuthContext`とSupabaseクライアントは、サインアップ・サインイン・サインアウト・パスワード再設定を扱います。認証コールバックは`app/[locale]/auth/callback/route.ts`で認証コードをセッションへ交換し、Cookieを確定してからリダイレクトします。mobileはアプリの認証プロバイダーでセッションを管理します。

アプリから運営画面を開く導線は、Webの`/auth/login?next=/support/admin`を経由します。ブラウザにセッションがなければ同じアカウントでログインし、既存セッションがあれば運営画面へ移動します。Googleログインのコールバックも移動先を保持します。移動先は同一サイト内のパスに限定し、運営画面とAPIで運営権限を確認します。アプリの認証トークンはURLへ渡しません。

バックエンドの`AuthService.validateToken()`は、`supabase.client.auth.getUser(token)`でアクセストークンを検証し、アプリ用のプロフィールを取得します。プロフィールがなければ作成し、最終アクセス日時を更新します。ログインセッションの発行はSupabase Authが担当します。

ゲーム用Socketは接続時のトークンと`update-auth`を扱います。social用Socketは接続時の認証が必須で、失敗すると切断します。Gatewayはクライアントが送った席IDだけで操作主体を決めず、認証ユーザー・参加状態・Socketセッションから本人の席を解決します。

主な入口:

- Web: `mei-tra-frontend/contexts/AuthContext.tsx`、`mei-tra-frontend/lib/supabase.ts`
- mobile: `mei-tra-mobile/src/context/AuthContext.tsx`
- バックエンド: `mei-tra-backend/src/auth/auth.service.ts`
- 接続: `mei-tra-backend/src/game.gateway.ts`、`mei-tra-backend/src/social.gateway.ts`

### RLSとサービス権限

Webとモバイルは公開キーをSupabase Authだけに使い、`public`の表と`storage.objects`には`anon`・`authenticated`の権限を付けません。`game-match-client-access.spec.sql`がCIで確かめます。クライアントに渡す公開キーとユーザーセッションでDBへアクセスするようにする場合は、`anon`・`authenticated`に付与した権限とRLSが適用されます。バックエンドの`SupabaseService`はサービス権限を使うため、API・Socket側で本人確認と操作の許可判定を行います。RLSだけでバックエンド経由の操作を制限できるとは扱いません。

プロフィール更新とアバター更新は`AuthGuard`と本人確認で保護します。運営専用の設定・非公開ログ・削除処理用データは、一般クライアントから直接操作させません。サービスキーを`NEXT_PUBLIC_*`やmobileの公開設定へ入れてはいけません。

## 3. プロフィールと利用設定

認証アカウントの正本は`auth.users.id`、アプリのプロフィールはそれを参照する`user_profiles.id`です。Authへの登録時のトリガーと、バックエンドのプロフィール補完処理が行の作成を扱います。

| フィールド | 内容 |
| --- | --- |
| `user_profiles.username`、`user_profiles.display_name` | ユーザー名・表示名 |
| `user_profiles.avatar_url` | 公開アバター画像のURL |
| `user_profiles.created_at`、`user_profiles.updated_at`、`user_profiles.last_seen_at` | 登録・更新・最終アクセス日時 |
| `user_profiles.games_played`、`user_profiles.games_won`、`user_profiles.total_score` | 累計の戦績 |
| `titles` | 称号のマスタ。名前、条件、並び順、いま取れるか。増やすときは行を足すmigrationと、`contracts/titles.ts` の key、Webとモバイルの絵を一緒に足す |
| `player_titles`、`user_profiles.worn_title` | もらった称号と、本人が選んで付けている称号。取った行は消さない。判定は対局の終了時と、本人の一覧かプレイヤー情報が開かれたとき |
| `user_profiles.preferences` | テーマ・音・文字サイズ・カードデザイン・手札の並び順・学習利用などの設定 |
| `user_profiles.is_support_pilot` | 運営者が管理する問い合わせの限定公開対象フラグ |

Webの`AuthContext`は認証後にプロフィールAPIを呼び、キャッシュ・再試行・タイムアウト・背景更新を扱います。認証セッションの取得とプロフィールの読込完了は、別の状態として扱います。

Webのプロフィール更新は`/api/user-profile/[id]`を経由し、バックエンドの`/api/user-profile/:id`へBearerトークンを転送します。mobileはバックエンドへ直接送信します。表示名と利用設定は同じ本人確認の境界で更新します。

### 設定値の変換

`contracts/profile.ts`がプロフィール通信の型を定義します。Webのテーマ型は`system`を許容し、API送信時に`light`または`dark`へ変換します。Webの補完値はテーマが`dark`、文字サイズが`standard`です。DBのプロフィール作成用既定値はテーマが`light`です。mobileの画面の色は端末に保存し、この項目を読み書きしません。`normalizeUserPreferences()`は未設定の項目を補完します。

`user_profiles.preferences.gameLogLearningEnabled`は明示的なfalseをOFFとし、省略時はONです。対局を学習に使うかどうかは、参加した時点の設定を写した`game_match_participants.learning_consent`で決めます。学習利用の再開時刻は`user_profiles.preferences.gameLogLearningEnabledSince`としてサーバー側で管理し、`learning_consent`が`NULL`の古い参加行だけ`game_matches.started_at`と照合します。既定のONを本人の積極的な同意の記録として扱いません。

`user_profiles.preferences.defaultPointsToWin`は登録済みアカウントの部屋作成時の初期値です。Web・mobileのゲーム設定から1〜999の整数を保存でき、省略時とゲストの初期値は17点です。ゲストには保存項目を表示せず、APIもこの項目の更新を拒否します。作成フォームで変更した値はその部屋だけに使い、保存した初期値や作成済みの部屋を変更しません。

### アバター

Webのアップロードは次の経路を通ります。

1. プロフィール編集画面から`/api/user-profile/[id]/avatar`へ画像を送信する。
2. バックエンドの`/api/user-profile/:id/avatar`で認証と本人確認を行う。
3. 画像を128×128のWebPへ変換する。
4. Supabase Storageの`avatars`バケットへ`<userId>/avatar-<timestamp>.webp`として保存する。
5. 公開URLを`user_profiles.avatar_url`へ保存する。

バケットは公開読取を許可します。アップロードはバックエンドのStorageアダプターで扱います。差し替え時の画像削除には、フォルダーを含むオブジェクトパスを使用します。削除失敗はログへ残し、孤立画像の清掃処理でも扱います。

## 4. 部屋・席・対局のモデル

「対局」は、ゲーム開始から設定した勝利点数への到達などで決着・中断するまでのゲーム単位です。同じ部屋で再戦すると、部屋と席を保持して別の対局を作ります。退出と再接続だけでは対局を増やしません。

| モデル・フィールド | 責務と参照先 |
| --- | --- |
| `rooms.id` | 部屋の識別子 |
| `rooms.status` | 待機・準備完了・対局中・終了など、部屋で許可する操作の判定元 |
| `rooms.host_seat_id` | 同じ部屋の`room_players.id`を参照するホスト席 |
| `rooms.roster_version` | 待機・終了した部屋の席更新に使う競合検出値 |
| `room_players.id` | 部屋が存続する間の席の識別子 |
| `room_players.user_id` | 席を占有する認証ユーザー。COMなどではNULLを許容 |
| `room_players.seat_index`、`room_players.team` | 座席順・所属チーム |
| `room_players.is_ready`、`room_players.is_com` | 準備状態・COMの判定 |
| `active_room_memberships` | ユーザーの部屋・席への参加状態 |
| `game_matches.id` | 対局の識別子 |
| `game_matches.room_id` | 対局を行う部屋。部屋削除時はNULLになり、記録は残る |
| `game_matches.status`、`game_matches.winning_team` | 対局の進行・完了・中断と勝者 |
| `game_match_participants.match_id` | 参加期間の親となる`game_matches.id` |
| `game_match_participants.seat_index`、`game_match_participants.controller_type` | 対局内の席番号と、その期間の操作者の種別 |
| `game_match_participants.joined_at`、`game_match_participants.left_at` | 操作を担当した期間 |
| `game_states.match_id` | 状態の主キーで、`game_matches.id`を参照 |
| `game_states.current_participant_id` | 同じ対局の`game_match_participants.id`を参照する手番 |
| `game_states.state_data` | 山札・宣言・プレイ状態・席ごとの手札などのJSONB |
| `game_states.team_scores`、`game_states.team_score_records` | 得点と得点記録 |
| `game_states.version` | 対局状態の更新に使う競合検出値 |
| `game_history.match_id`、`game_history.sequence_no` | フレームの対局と順序 |
| `game_history.actor_participant_id` | 同じ対局の操作主体。システム操作はNULLを許容 |

`room_players`は部屋の席と占有者、`game_match_participants`は対局ごとの操作担当期間です。人間とCOMが交代しても席の行は保持し、参加期間の行を分けて記録します。

### 識別子と外部キー

- `userId`は認証アカウント、`seatId`は`room_players.id`、`socketId`は接続ごとに変わる一時的な識別子です。
- 同じ部屋の席に限定する参照は、部屋IDと席IDを組み合わせた外部キーを使います。
- `game_states.match_id`と`game_states.current_participant_id`は、`game_match_participants.match_id`と`game_match_participants.id`を組み合わせて参照します。これにより別対局の参加者を手番に指定できません。履歴の操作主体も同じ制約を使います。
- 内部の参照IDにはUUIDと外部キーを使います。文字列の識別子は`device_id`・`expo_receipt_id`・`worker_id`など外部システムや実行単位の値に限定し、`supabase/tests/seat_uuid_identity.sql`で検査します。

## 5. 状態の読み書きと再接続

### 待機・開始・再戦

待機室には`game_states`の行を作りません。`load_room_game_state()`が部屋と席から待機状態を投影します。対局開始は`StartGameUseCase`から`atomic_update_game_state()`へ進み、新しい対局と状態を同じトランザクションで作成します。

初回開始と再戦の許可判定は、`domain/room-lifecycle.ts`の`allowsRoomAction()`で共通化します。終了した部屋の再戦は、部屋ID・席ID・チームを維持し、対局ID・得点・手札・ラウンドを初期化します。`ROOM_REMATCH_ENABLED=false`で再戦開始を停止できます。準備済みの待機室も、`game_matches`に対局記録があれば停止対象です。

対局終了時は`game_matches.status`を確定し、DBトリガーで`rooms.status`へ反映します。両者の不整合は遅延制約で拒否します。終了した部屋は接続を保持しますが、公開の部屋一覧には出しません。

ホストの再戦準備で部屋を待機状態へ戻し、チーム変更後に開始できます。状態復元用の`room-sync.latestMatchId`は部屋の状態と最新対局を同じDB読取で取得した値です。Web・mobileは表示中の対局IDと照合し、終了通知の受信有無に依存せず待機画面を復元します。異なる対局に属する待機通知は適用しません。観戦者は準備開始時にロビーへ戻り、準備中の観戦復帰でも画面と保存した観戦情報を解除します。

### 席変更の共通経路

参加・退出・COM交代・再接続・チーム変更などの席更新は、`GameStateService.commitRosterTransition()`を使います。この入口でホスト選出、ゲーム内の席への投影、宣言済みの席を飛ばす手番調整を行い、`persist_room_roster_atomic()`で席・ホスト・手番・参加状態をまとめて保存します。保存成功後に接続情報とトークンを更新します。

`rooms.host_seat_id`からホストを導出し、席にホストフラグを重複保存しません。手札は`game_states.state_data.playerStates[seatId]`を正本とし、部屋や空席のスナップショットに別の手札を持たせません。接続IDはメモリー上で扱います。

### 部屋の読み取りの使い回し

対局中の操作は同じ部屋を何度も読むので、`SupabaseRoomRepository.findById()`は読んだ部屋を`RoomCache`に置いて使い回します。`rooms`・`room_players`を書き換えるリポジトリのメソッドは、`RoomCache.write()`を通します。書き換え中と、失敗して結果が確かでない間は、毎回DBを読みます。書き換える経路を足すときも同じです。手の保存（`atomic_update_game_state()`）では、部屋の行が変わらない対局中だけ残します。

backendは1台で動かす前提です。外からDBを直接変えた場合は、最長30秒で読み直します。`ROOM_CACHE_TTL_MS=0`で使い回しを止められます。

### ゲーム進行と結果

`SupabaseGameStateRepository`は保存形式と内部状態を変換します。`atomic_update_game_state()`は行ロック内でJSONBと各列を更新し、期待するバージョンが一致しない書き込みを拒否します。DBの手番から実行時の席を求める際は、参加記録の席番号を使います。

勝者は`game_matches.winning_team`、得点は`game_states.team_scores`だけを正本とします。読取専用ビューとリポジトリが通信向けの`gameOver`を組み立てます。`game_states.state_data`に`gameOver`・`winningTeam`・`finalScores`を保存することはDB制約で禁止します。

`game_history.action_data.state.winning_team`と`game_history.action_data.state.team_scores`は、各フレームが確定した時点の値です。履歴は状態更新と同じトランザクションで記録します。リプレイは非公開の状態フレーム全体を返しません。`game_matches.status`が`completed`で、同じ対局の`game_match_participants.user_id`で本人を確認できる場合は、開始時・配り直し後の全員の手札を`rounds[].handSnapshots`へ投影します。進行中の対局、観戦者、対局への参加記録がないユーザーには、この投影を返しません。履歴DTOの`gameStateId`は対局IDを表す互換名です。これを公開可能な対局IDと照合するため、同じ部屋での別の対局には手札の公開権限を引き継ぎません。`GAME_HISTORY_ALL_HANDS_ENABLED=false`で全員の配札表示を停止できます。

主なコード:

- 判定・状態操作: `mei-tra-backend/src/domain/room-lifecycle.ts`
- 更新の入口: `mei-tra-backend/src/services/game-state.service.ts`
- 保存境界: `mei-tra-backend/src/repositories/interfaces/game-state.repository.interface.ts`
- DB実装: `mei-tra-backend/src/repositories/implementations/supabase-game-state.repository.ts`
- 部屋の読取: `mei-tra-backend/src/repositories/implementations/supabase-room.repository.ts`
- 部屋の使い回し: `mei-tra-backend/src/repositories/room-cache.ts`
- 履歴の読取: `mei-tra-backend/src/repositories/implementations/supabase-game-history.repository.ts`

## 6. 戦績・ランキング・プレイヤー情報

`user_profiles`の累計戦績と、`game_matches`から集計する対人戦績は、集計対象の異なる指標です。対人戦績はモード・ランキング対象判定・対局の検証状態・参加記録を使って集計します。表示用に別の戦績カウンターを書き込みません。

Web・mobileのプレイヤー情報は、認証付きの`GET /api/players/:id`を使います。`GetPublicPlayerProfileUseCase`は登録済みユーザーとプロフィールの存在を確認し、ゲスト・削除処理中の対象には404を返します。`PublicPlayerProfileDto`は表示名・アバター・モード別対人戦績に限定し、メール・利用設定・最終アクセス日時を含めません。

プロフィールの「最近の対局」は、本人確認付きの`GET /api/user-profile/:id/game-history`を使います。`GetUserRecentGameHistoryUseCase`は本人が参加して終わった対局を1件ずつ取得し、`GameEventLogService.summarizeByRoomId(roomId, { matchId })`でその対局だけを要約します。詳細ページは部屋IDと`matchId`で開き、同じ部屋の再戦とは混ざりません。

## 7. チャットと問い合わせ

### プレイヤー間チャット

`chat_rooms`はチャットの部屋、`chat_members`はその参加者、`chat_messages`はメッセージを保存します。ゲームの部屋`rooms`とは別のモデルです。対局チャットは`chat_rooms.game_room_id`から`rooms.id`を一意に参照します。

`SocialGateway`から`ChatService`とリポジトリへ処理を渡し、送信者プロフィールはまとめて読み込んで表示用に組み立てます。通信の型は`contracts/social.ts`です。ブロック・通報はサービス側で本人と対象を検証します。

通報の参照元が削除されても、`chat_message_reports.message_id_snapshot`・`chat_message_reports.chat_room_id_snapshot`と本文の写しは監査記録として保持します。写しの識別子には外部キーを設定しません。

### AI問い合わせ

問い合わせは会話・メッセージ・保存物・公開設定を専用のモデルで扱います。メッセージ削除は会話から生成したAI回答と要約を無効化し、並行する生成で削除済みの回答を復活させません。入力と出力の有効期限のうち、早い方を適用します。

限定公開対象の正本は`user_profiles.is_support_pilot`です。管理APIの`pilotIds`はこの列から組み立て、別のID配列として保存しません。運営用の操作はサーバー側の権限判定で保護します。

運営の受信箱は`support_conversations.status`が`unreviewed`または`planned`の問い合わせを標準で表示します。「全ての問い合わせを表示」をONにすると`done`も含めます。検索条件はDBでページ分割前に適用し、表示を切り替えると先頭ページから読み込みます。ユーザー本人の会話履歴には、対応済みの問い合わせも含みます。

## 8. 保持・削除・アカウント削除

対局の詳細は5分おきのGitHub ActionsからS3へ保存し、再読み込みで検証します。DBに残す詳細は、完了・中断した対局の全体で直近10件かつ30日以内です。進行中・S3未検証の詳細は古さだけで削除しません。軽量な対局と参加記録は詳細の削除後も保持します。

日次のDB清掃は、30日経過した対局中でない部屋を削除します。`game_matches.room_id`をNULLにして対局記録を保持し、未保存ログを部屋と一緒に削除しません。部屋の対局チャット・メッセージ・メンバーは親参照に従って削除します。チャットの保存期限の清掃は、バックエンドの`ChatCleanupService`とDBの定期処理でも扱います。

アカウント削除は、ユーザーと対局の関連を失う前にS3の削除要求を記録します。匿名化・Auth削除の再試行用対応表は非公開とし、処理が完了するまで保持します。S3の削除完了は対局の保存・削除処理で管理します。通知・再試行・アップロードとの競合の扱いは、[対局ログの運用手順](../architecture/game-log-archive.md)に記載しています。

## 9. ローカル開発とスキーマ管理

`mei-tra-backend/`から`npm run supabase:start`を実行します。`scripts/start-local-supabase.sh`は環境ファイルを読み込んでSupabaseを起動します。標準構成の認証メールは`http://localhost:54324`で確認できます。隔離環境では実際の起動ポートを確認します。

通常のマイグレーションは`mei-tra-backend/supabase/migrations/`で管理します。`supabase db reset`はローカルDBのデータを消して再構築するコマンドです。リモートへの適用と混同せず、対象DBを確認して使います。対局モデルの切替SQLは`supabase/cutovers/`に置き、通常の自動適用から分離します。

```bash
# バックエンドのディレクトリで実行
npm run supabase:start
npm run test:db:match-archive
npm run db:types:check
npm run test:db:support
```

DBの型は生成スクリプトでスキーマから作成し、`npm run db:types:check`で一致を検査します。移行元データを含むDBテストは、外部キー・競合更新・再接続・再戦・ランキング集計・保持条件・削除処理を隔離DBで検証します。ユニットテストのリポジトリモックだけでは、これらのDB制約は検証できません。

## 10. 環境設定と変更時の確認先

WebのSupabase接続は`NEXT_PUBLIC_SUPABASE_URL`と`NEXT_PUBLIC_SUPABASE_ANON_KEY`を使います。バックエンドのSupabase設定は`NODE_ENV`に応じて`SUPABASE_URL_DEV`／`SUPABASE_URL_PROD`と対応するサービスキーを選びます。ログ保存CLIは専用の`SUPABASE_URL`と`SUPABASE_SERVICE_ROLE_KEY`を使います。

| 変更対象 | 確認する境界 |
| --- | --- |
| 認証・セッション | Web／mobileの認証プロバイダー、`AuthService`、Socket認証 |
| プロフィール・設定 | `contracts/profile.ts`、DBの既定値・制約、バックエンドの型・リポジトリ、両クライアントの補完処理 |
| ゲーム状態 | `contracts/game.ts`、内部型、保存・復元アダプター、原子的更新RPC、再接続経路 |
| 席・参加状態 | `commitRosterTransition()`、席更新RPC、参加状態・接続トークンの更新順 |
| チャット | `contracts/social.ts`、social側サービス・リポジトリ、保存期限と通報の保持 |
| アバター | 本人確認、画像変換、Storageアダプター、オブジェクトパスと清掃 |

DB変更では、正本を持つモデルと書き込み元を一つに定め、外部キー・制約・型・テストで境界を検査します。JSONBの形を変える場合は、部分更新と再接続時の復元も確認します。

開発・デプロイ・復旧の手順は、[06. 開発・運用・品質](./06-dev-ops-and-quality.md)を参照してください。
