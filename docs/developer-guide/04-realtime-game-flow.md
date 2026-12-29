# 04. Realtime Game Flow

この章では、明専トランプの「リアルタイムで同期する部分」を、時系列で追います。frontend の画面遷移と backend の UseCase / GatewayEvent がどう噛み合うかを理解するのが目的です。

このプロジェクトの難しさは、Socket.IO を使っていること自体ではありません。難しいのは、次の状態が同時に存在することです。

- ブラウザ上の UI state
- socket.io の接続状態
- server-side の in-memory game state
- Supabase に保存された room / game state
- 認証済み user と table 上の player の対応

ゲームの不具合を直すときは、どの層の state が source of truth なのかを常に意識する必要があります。

## 1. 大きな流れ

現行のゲーム体験を大きく分けると、次の段階になります。

1. 認証と socket 接続
2. ルーム作成 / 参加
3. 待機室での準備
4. ゲーム開始
5. blow phase
6. play phase
7. field completion
8. round 終了 / 次ラウンド
9. game over
10. 切断 / 再接続 / COM 補完

この章では、この順番で説明します。

流れを一枚で見ると、現行システムの中心は次のシーケンスです。

```mermaid
sequenceDiagram
    participant FE as Frontend
    participant GW as GameGateway
    participant UC as UseCase
    participant FX as EffectsService
    participant GS as GameStateService
    participant DB as Supabase

    FE->>GW: socket event
    GW->>UC: execute(request)
    UC->>GS: mutate state
    GS->>DB: save / update
    UC-->>GW: result / GatewayEvent[]
    GW->>FX: buildEvents(result)
    FX-->>GW: GatewayEvent[]
    GW-->>FE: emit(room/socket/all)
```

Gateway が直接ゲームロジックを確定するのではなく、UseCase と GameStateService を経由してから frontend に event を返すのが現行構造です。

## 1.1 `GatewayEvent`, EffectsService, `dispatchEvents()`

UseCase は「何が起きたか」を決めます。EffectsService は、その結果を「どの socket event と payload で送るか」に変換します。Gateway は最終的に `dispatchEvents()` で emit します。

この分離により、`GameGateway` に event 組み立てロジックが集まりすぎるのを防いでいます。

- UseCase: ゲーム開始、参加、再接続などの application flow を実行する
- EffectsService: use-case の結果から `GatewayEvent[]` を組み立てる
- `dispatchEvents()`: `GatewayEvent[]` を Socket.IO の `emit()` に変換する

例えば game start では、`StartGameUseCase` が `players`, `updatePhase`, `currentTurnSeatId` を返し、`StartGameGatewayEffectsService` が `room-sync`, `game-started`, `update-phase`, `update-turn` を組み立てます。その後 `GameGateway.dispatchEvents()` が実際に room へ配信します。

`GatewayEvent.scope` は送信先を表します。

- `room`: 指定 room に参加している socket 全員へ送る
- `socket`: 指定 socket 1 つへ送る
- `all`: 接続中の全 socket へ送る

`room` scope の場合、Gateway は `this.server.to(event.roomId)` で Socket.IO room 向け emitter を作ります。この時点ではまだ送信されず、続く `roomEmitter.emit(event.event, payload)` でその room の参加者へ送信されます。`excludeSocketId` が指定されている場合は `roomEmitter.except(socketId).emit(...)` になり、その socket だけ除外されます。

`update-turn` だけは配信後に追加処理があります。payload が次の `seatId` の場合、`dispatchEvents()` は `startTurnAckMonitor(roomId, seatId)` を起動し、次の手番プレイヤーの ack / idle を監視します。

## 2. 認証と接続開始

### 2.1 frontend 側の前提

ログイン後、frontend は `useSocket()` によってメイン socket を初期化します。このとき token は `useAuth().getAccessToken()` から取得されます。接続前に auth loading が終わっていることが条件です。

`app/socket.ts` の handshake では、token に加えて `sessionStorage.roomId` も送ります。ここが重要です。room に参加した状態で backend が再起動しても、再接続時に roomId を渡せれば backend 側で room socket に戻しやすくなります。

handshake には `clientProtocol`（`contracts/socket.ts` の `GAME_PROTOCOL_VERSION`）も入れます。backend は名前空間 `/` の middleware でこの値を確かめ、一致しない接続を `CLIENT_OUTDATED` で断ります。手札の送り方を変えたときのように、古いクライアントが新しい通信で正しく動かない変更をするときは、この版を上げます。Web は断られると1分に1回まで再読み込みし、モバイルは「アプリを最新版に更新してください」を表示します。backend の環境変数 `OUTDATED_CLIENT_REJECTION_ENABLED=false` で、この確認を止めて全部の接続を受け付けられます。止めても古いクライアントには自分の手札が届かないので、新しいクライアントが誤って断られているときにだけ使います。

### 2.2 backend 側の接続処理

`GameGateway.handleConnection()` は接続時に:

- handshake auth の token を読む
- token があれば `AuthService.getUserFromSocketToken()` で user を解決する
- 認証できたら、その socket を `user:<userId>` ルームに入れる（本人の手札はここへ送る）
- `roomId` があれば reconnect / room rejoin の流れへ進む
- connection user 一覧や room state を必要に応じて更新する

未認証でも接続だけはできる場面がありますが、room 作成など一部操作は明示的に拒否されます。チャット namespace 側はもっと厳格で、token がなければ接続を切ります。

### 2.3 ふたつの socket

ここで改めて強調しておくべき点は、ゲームとチャットで socket が別なことです。

- メインゲーム: root namespace `/`
- ソーシャルチャット: namespace `/social`

同じ roomId を使っていても transport は別です。ゲームの reconnect と chat の reconnect は独立に失敗し得ます。

## 3. ルームを作る

ルーム作成は `RoomList` から始まります。frontend は `create-room` event を送ります。payload には room 名、pointsToWin、gameMode などが入ります。

### 3.1 backend 側の主処理

`GameGateway` は `CreateRoomUseCase.execute()` を呼び、そこで:

- authenticated user の存在確認
- `RoomService.createNewRoom()`
- `GameStateFactory` で room 専用 `GameStateService` 生成
- `game_states` の初期化
- pointsToWin の設定
- host の room join と COM placeholder 初期化
- table chat room の作成
- rooms list の再取得

を行います。

### 3.2 作成直後のクライアント通知

作成後、backend は少なくとも次をクライアントへ返します。

- `game-player-joined`
- `set-room-id`
- `room-sync`
- `rooms-list`

frontend は `room-sync` で room/player 状態を反映します。このイベント群で frontend は「作成成功」と「自分がその room の host / player になったこと」を認識します。

### 3.3 なぜ `set-room-id` が重要か

`currentRoomId` の更新は UI 切替だけでなく、再接続時の handshake input にも使われます。room 作成成功時にこの値を確定させることは、以後の接続安定性に直結します。

## 4. ルームに参加する

### 4.1 `join-room` の流れ

frontend の `useRoom().joinRoom()` が `join-room` を emit します。backend の `JoinRoomUseCase` では:

- user を正規化
- `RoomService.joinRoom()` を呼ぶ
- `RoomJoinService` が seat 復帰 / COM 置換 / token 再登録を行う
- `JoinRoomGatewayEffectsService` が `game-player-joined`, `room-sync`, `game-state` などの emit を組み立てる
- room を再取得
- host 判定
- room status が PLAYING なら `resumeGame` payload 生成

を行います。

### 4.2 途中参加と resume

現行実装はゲーム中 room への join に対応しています。`JoinRoomUseCase.buildResumePayloadIfNeeded()` は、永続化された `room.status === PLAYING` を基準に resume payload を生成します。

返される `resumeGame` には少なくとも次が入ります。

- players
- gamePhase
- currentField
- currentTurn
- blowState
- teamScores
- negriCard
- fields
- roomId
- pointsToWin

frontend はこれを `game-state` 相当として描画し直します。

### 4.3 `game-player-joined` と `room-sync`

参加時、frontend は `game-player-joined` で自分の `seatId` を確定し、`room-sync` で room metadata と player list をまとめて更新します。完全な room snapshot を作れない更新だけは `update-players` で player list を更新します。`seatId` は reconnect や host 判定の軸なので、単に players 配列を増やすだけでは足りません。

## 5. 待機室フェーズ

room に入って game が始まっていない間、frontend は `PreGameTable` を表示します。ここでは次の操作があります。

- ready の切替
- チーム変更
- チームシャッフル
- 空席を COM で埋める
- プレイヤーを退出させる / COM に置き換える
- host が start game

### 5.1 host と team

host は `room.hostSeatId` と `currentSeatId` の一致で判断されます。team は `room.players` と`team`で持たれ、ゲーム開始時には `room.players` の順序がより重要になります。

### 5.2 なぜ waiting room の seat order が重要か

`StartGameUseCase` は game 開始前に `room.players` の順で in-memory `state.players` を組み直します。つまり、waiting room の並びがそのままゲーム進行の初期 seat order になります。ここを理解せずに room players をいじると、見た目の並びとサーバー内部の順序がずれる危険があります。

## 6. ゲーム開始

### 6.1 `start-game`

host が `start-game` を emit すると、backend は `StartGameUseCase.execute()` を呼びます。ここで行うことは多いです。

- room existence check
- player existence check
- host authorization check
- `canStartGame()` check
- 空席の COM 補完
- room status を PLAYING に更新
- `roomGameState.startGame()`
- pointsToWin の反映
- hand 同期
- `isPasser` の初期化
- first blow player の決定

### 6.2 開始時の event

少なくとも次の event が room に対して飛びます。

- `room-sync`
- `game-started`
- `update-phase`
- `update-turn`

frontend の `useGame()` はこれを受けて:

- `gameStarted = true`
- `gamePhase = 'blow'`
- players 更新
- current player / current room 更新

を行います。

backend 側では、game start での `blow` への遷移も `GameStateService.transitionPhase()` 経由で行われ、`GamePhaseService` が不正な phase 遷移を弾きます。

## 7. blow phase

blow phase は、現行 game flow の前半です。

### 7.1 主な state

backend の `BlowState` には次があります。

- `currentTrump`
- `currentHighestDeclaration`
- `declarations`
- `actionHistory`
- `lastPasser`
- `isRoundCancelled`
- `currentBlowIndex`

frontend 側もこれに対応して `blowDeclarations`, `blowActionHistory`, `currentHighestDeclaration`, `selectedTrump`, `numberOfPairs` を持ちます。

### 7.2 `declare-blow`

プレイヤーが宣言すると、`DeclareBlowUseCase` が:

- 自分の turn か確認
- 既に declare / pass 済みか確認
- declaration 妥当性を確認
- actionHistory を積む
- `blow-updated` を返す
- 全員行動済みなら play phase への transition
- そうでなければ `update-turn`

を行います。

### 7.3 `pass-blow`

COM の default 行動も含め、pass も UseCase 化されています。実装上は player の `isPasser` が更新され、turn を進めるロジックに組み込まれます。

### 7.4 play への移行

全員が declare または pass すると、`transitionToPlayPhase()` が呼ばれます。ここで:

- currentTrump の確定
- negri まわりの準備
- current field の `dealerSeatId` を宣言者の席にする（場は吹きの前に作るので、それまでは別の席が入っている）
- `play-setup-complete` や `update-phase` の準備

が行われます。

### 7.5 round cancel

全員 pass や場の不整合からの安全な再配札で round がキャンセルされると、frontend は `round-cancelled` を受けて blow state を reset しつつ、次 dealer や action history を表示に反映します。

## 8. play phase

### 8.1 現在 field の概念

`PlayState.currentField` には:

- `cards`
- `playedBy`
- `baseCard`
- `baseSuit`
- `dealerId`
- `isComplete`

があります。これが現在場に出ている 1 トリック分の情報です。

### 8.2 `select-negri`

play phase の初期には、highest declarer が negri を選ぶ必要があります。`select-negri` はこのための event です。negri を除いた手札は、直前に届く `hand-updated` で反映されます。

### 8.3 `play-card`

プレイヤーがカードを出すと、`PlayCardUseCase` が:

- player 解決
- hand に card があるか確認
- current field が有効か確認
- turn check
- field に card を積む
- 4 枚そろったら completeFieldTrigger を返す
- まだなら `update-turn`

を行います。

UI 側は `card-played` を受けて current field と players を更新し、出たカードを自分の手札（と観戦者が見ている手札）から取り除きます。その後に届く `hand-updated` がサーバーの手札そのものです。

### 8.3.1 手札の届け方

部屋へ一斉に送る `players` には手札の中身を入れず、枚数の `handCount` だけを入れます。手札の中身は次の3つでだけ届きます。

- `hand-updated` `{ roomId, seatId, hand }`: 手札が変わったときに、その席に座っている本人の `user:<userId>` ルームにだけ送る。上がり札のように遅らせて見せるものは、部屋向けのイベントと同じ `delayMs` で送る。
- `game-state` の `yourHand`: 再接続や途中参加のときに、本人のスナップショットにだけ入れる。
- `game-state` の `spectatorHands`: 観戦者のスナップショットにだけ入れる全席の手札。

backend では `buildPlayerSyncEvents` が部屋向けのイベントと `hand-updated` を一緒に作ります。`players` を直接 payload に入れる use case は、`buildOwnHandEvents` で `hand-updated` を足します。

`players` の `hasBroken` と `hasRequiredBroken` は、手札がブロークンか4ジャックかを表すので、本人の分だけが届きます。部屋へ送るときは `GameGateway` の `emitToRoom` が、その席の本人の接続には本人の印だけを残した `players` を、ほかの接続には全席を false にした `players` を送ります。`game-state` は作るときに `hideBrokenFlagsExceptSeat` で隠します。`players` を含む payload を `dispatchEvents` を通さずに直接 emit しないでください。

伏せたネグリの `negriCard` も、置いた本人にだけ札が届きます。ほかの席には、札の代わりに `HIDDEN_NEGRI_CARD`（`'hidden'`）が届きます。画面は `negriCard` に値があるかどうかで裏向きの札を出すので、`null` にはしません。部屋へのイベントは `GatewayEvent` の `ownCopy` に本人用の payload を入れて送り、`game-state` は作るときに `negriViewForSeat` で隠します。全員の手札を見られる観戦者の `game-state` には、札をそのまま載せます。

### 8.4 Joker と base suit

current field の最初が `JOKER` で `baseSuit` 未設定の場合、通常の turn progression と少し違う処理が入ります。base suit を選べるのは JOKER を打った席だけで、選ぶまで手番は進みません。この判定は `awaitsBaseSuitFrom()`（`src/domain/base-suit.ts`）が持ち、人の `SelectBaseSuitUseCase` と COM の `ComAutoPlayUseCase` の両方が使います。

COM が JOKER を打つと、`ComAutoPlayUseCase` が続けて base suit を選び、`field-updated` と `update-turn` を返します。人が JOKER を打ち、base suit を選ばずに席が COM に代わったときは、COM は札を出さずに base suit だけを選びます。

### 8.5 broken / chombo

broken 関連や反則は `ChomboService` や `reveal-broken-hand` のフローと結び付いており、frontend には `broken-hand-revealed`、`broken`、`reveal-agari` といった event が通知されます。

`reveal-broken-hand` を受けた server は、公開した手札を `broken-hand-revealed` で全員に送り、5 秒後に配り直して `broken` を送ります。COM の4ジャックも同じ間隔で配り直します。受け付けるのは、吹きの段階で宣言もパスもする前か、アガリ札で J が4枚そろった宣言者がネグリも札も出す前（`canRevealFourJacksAfterAgari`）です。後者は、簡単モードでは `ComAutoPlayUseCase` が人の席でも自動で公開し、プロモードの人だけが自分で公開します。配り直すと吹きの段階に戻り、吹き始めは同じ席のままです。全員がパスした配り直しでは、吹き始めが次の席へ移ります。公開中の手札は `revealedHands` に入り、web と mobile はその席の手札を表向きに表示します。`broken` で配り直すと `revealedHands` は空に戻ります。オープンで公開した手札も同じ `revealedHands` で表示し、カードが出されるたびにその札を取り除きます。

`report-chombo` を受けたserverは、違反候補の有無から加点先を判定し、`chombo-resolved` と `round-results` を送ります。5点は確認前には加算せず、`roundSettlement.scorePending: true` と `round-end` phaseを保存します。Web・mobileは全員へ「チョンボの指摘！」を表示し、650ms後にジャズ・スイングのフィルインを再生します。フィルインの最後の打撃音と同時に、開始から約3050msで判定結果と加点予定を表示します。判定前の通知では正誤を表示しません。音源と表示のタイミングは `shared/game-client/chombo-cue.json` に集約します。指摘の正誤を大きく表示し、OKボタンはホストだけに表示します。音は効果音設定とアプリの前面状態に従い、再生できなくても確認を妨げません。表示順序と重複防止は `shared/game-client/chombo-confirmation.ts` に集約します。iOSはチャットなどのモーダルが閉じ終わってから判定画面を提示し、判定モーダルの終了通知を受けてから勝敗演出を提示します。gatewayは進行中のCOM処理を止め、`PlayCardUseCase`・`SelectBaseSuitUseCase`・`CompleteFieldUseCase`も確認待ち中の変更を受け付けません。場の得点は計算しません。

確認の保存でエラーが返った場合は、DBの正本を読み直します。同じ対局・ラウンドの確定済み結果から通知・履歴・勝敗の後処理を再開し、保存済みの次ラウンドは手札を配り直さず通知します。通常経路と復旧経路は同じ通知・履歴の投影関数を使います。版の競合で拒否された更新は、他の確認が担う勝敗処理を再実行しません。


ホストの `confirm-round-results` を受けた `ConfirmRoundResultsUseCase` は、`confirmRoundSettlement()` で5点を一度だけ加算します。目標点に達すれば `game-over`、達しなければ `startNextRound()` で次のラウンドへ進みます。確認待ちはゲーム状態の一部として永続化され、再接続やバックエンド再起動後も未加点の判定を再表示します。確認の保存に失敗した場合はDBから状態を再読込します。COMホストはチョンボの確認を自動で飛ばしません。

人間が 1 人だけのプロモードの対局では、その人の違反を COM が指摘します。`play-card` と `select-negri` を保存した直後に、同じ順番待ちの中で `ReportChomboUseCase.executeForCom` を呼び、相手チームの COM を指摘者にして人間の指摘と同じ処理をします。ネグリ忘れは、置かないまま 5 トリック目以降のカードを出すまで指摘しません。ほかの人間がいた間の古い違反は対象にしません。条件は `findChomboReportedByCom`（`src/domain/chombo-candidates.ts`）にあります。ほかに人間がいる対局では、COM は指摘しません。

`declare-open` で通らないオープンをすると、server はオープンした席の相手チームに 5 点を加え、`open-declared`（`valid: false` と、点が入った `awardedTeam`）を送ります。これはチョンボではないので、違反の候補は残しません。game history には `open_failed` として記録し、そのあとは chombo の指摘と同じく `completeRoundAfterChombo` でラウンドを終えます。通ったオープンは記録せず、10 章の `completeRound()` で終えます。

開発環境では、web の「チョンボ」メニューにある「チョンボのテスト」から `dev-chombo-scenario` を送ると、プロモードの対局を各チョンボの直前の場面に組み直せます。オープンが通らない手札の場面（`failed-open`）も同じ一覧にあります。`DevChomboScenarioUseCase` が手札・場・吹き・ネグリを組み直し、`new-round-started` と `update-turn` で全員に送ります。`NODE_ENV=production` では受け付けません。

## 9. field completion

1 field に 4 枚そろうと、`PlayCardUseCase` はその場で winner を決めません。`completeFieldTrigger` を返し、少し delay を置いて `CompleteFieldUseCase` に渡します。

### 9.1 なぜ delay があるのか

ユーザーに最後の 1 枚が場に出たことを視覚的に見せるためです。即座に場をクリアすると、プレイ感が悪くなります。現行実装では 3000ms の delay が入ります。

プロモードで、最後タンツェンの JOKER が出たラウンド最後の場だけは 10000ms 残します。その場を片付けるとラウンドが終わり、チョンボの指摘も受け付けなくなるので、相手チームが指摘する時間を取るためです。相手チームに人間がいないときは延ばしません。判定は `isLastTanzenAwaitingReport`（`src/domain/chombo-candidates.ts`）です。

### 9.2 `CompleteFieldUseCase`

ここで:

- winner を決定
- hands からカード除去
- completed field 保存
- プロモードで、落札者の手札に置いていないネグリの 1 枚だけが残ったら、それをネグリにする
- current field を次 dealer 用に初期化
- `field-complete`
- `update-players`
- まだ hand が残るなら `update-turn`

を行います。

frontend 側は `field-complete` を受けると、completedFields に追加し、current field を空にします。

### 9.3 場の復旧

各 field の試行は `roundNumber`、completed field 数からなる `fieldIndex`、復旧ごとに変わる `attemptId` で識別します。完了待ちの同じ試行からカードが欠落した場合は、最初のカードを出す前に保存した checkpoint へ戻します。前の試行の遅延 trigger は identity が一致しないため、やり直し中の field を巻き戻しません。

checkpoint 復旧は `field_recovered` として game history に記録し、破棄した場札と理由を監査・replay で確認できるようにします。checkpoint がない旧状態は、得点と round 番号を維持したまま同じ round を再配札します。

## 10. round 終了と次ラウンド

全員の hand が空になると round end です。

プロモードでは、落札者がネグリを置かないままプレイを続けられます。そのまま最後の field が終わると、落札者の手札にだけ 1 枚残ります。`CompleteFieldUseCase` はこの 1 枚をネグリにして、ほかの round と同じように場の得点を数えて終えます。落札者が `select-negri` で置いたときはネグリ忘れの記録を消しますが、ここでは消しません。最後の field の 4 枚目が出てから field が片付くまでの 3 秒間（最後タンツェンの JOKER が出た場は 10 秒間。条件は 9.1）はまだ指摘でき、round が終わると指摘できなくなります。

プロモードでオープンを宣言した場合も、通っても通らなくても、その時点で round end になります（通らなかった場合は 8.5 のとおり相手チームに 5 点）。

### 10.1 round end で行うこと

round end の処理は `use-cases/helpers/round-completion.helper.ts` の `completeRound()` にまとまっていて、`CompleteFieldUseCase`（最後の field の完了時）と `DeclareOpenUseCase`（有効なオープン時）が共通で使います。`completeRound()` は:

- highest declaration から declaring team を特定
- wonFields を数える（オープン時は、まだ出していない field をオープンしたチームがすべて取ったものとして数える）
- `ScoreService.calculatePlayPoints()` を使って play points を加算
- 得点確定時に `roundSettlement`（宣言数、獲得場数、加点先、加点数、通常/オープン/反則などの理由）を state に保存し、`round-results` でも送る

を行います。

### 10.2 次ラウンドへ進む条件

`teamScores.total` のどちらかが `pointsToWin` 以上なら game over、そうでなければ `round-end` phase のまま待機します。ホストだけが `confirm-round-results` を送れます。

通常のラウンド結果は確認後に `startNextRound()` で次のラウンドを一度だけ初期化し、チョンボの未加点結果は加点・勝敗判定を先に行います。`new-round-started` や関連 event を通知します。待機 phase と得点内訳は永続化されるため、再接続後も同じ確認内容を再表示します。次ラウンドの初期化時に内訳を消します。

## 11. game over

### 11.1 `game-over` event

goal に到達した team があると:

- `game-over`
- room status を FINISHED に更新
- game state 保存
- `GameOverInstruction`

が生成されます。

frontend の `useGame()` は `game-over` を受けると:

- game over modal を出す
- `gameStarted` を false に戻す
- teamScores を初期化
- `sessionStorage.roomId` を消す

を行います。

この `sessionStorage.roomId` の削除は重要です。消さないと、終了した room への再接続ループを起こす可能性があります。

### 11.2 profile stats 反映

`ProcessGameOverUseCase` が authenticated user だけを対象に `updateUserGameStats()` を呼びます。COM や未認証 participant は stats 対象外です。

## 12. 切断、再接続、idle 検知、COM 置換

現行実装で最も運用色が強いのがこの領域です。

### 12.1 turn ack monitor

現行実装では `TurnMonitorService` が turn ごとの monitor を持ち、`GameGateway` はその開始・停止を routing する立場です。

- 一定間隔で `turn-ping`
- ack が来なければ idle warning
- 一定時間 idle が続けば COM 置換

frontend は `update-turn` や `turn-ping` を受けると `turn-ack` を返します。

### 12.2 `player-idle` / `player-idle-cleared`

frontend は idle 状態を `idleSeatIds` と notification に反映します。これにより、接続断まではしていないが反応のない player を UI で可視化できます。

### 12.3 disconnect から COM へ

切断した player は、すぐに完全削除されるわけではありません。room 状況や timeout に応じて:

- `player-disconnected`
- `player-converted-to-com`

が通知されます。自身が COM 置換された場合、frontend は room state を reset して lobby に戻ります。

### 12.4 reconnect

再接続時には handshake の `roomId` と token を使って、`ReconnectionUseCase` が中心になって backend が:

- 既存 player の socketId を差し替える
- `game-state` を送り直す
- `reconnect-token` と `room-sync` / `update-players` を送る

流れを持ちます。resume を成立させる前提は、frontend が `roomId` を保存していることです。

再接続そのものは phase を変えません。phase の変更は `GamePhaseService` を通すため、resume 中に `play` / `blow` が勝手に書き換わることはありません。

### 12.5 COM 自動プレイ

COM が current player の場合、`ComAutoPlayRecoveryService` が通常 1.5 秒の
思考 delay を置いて `ComAutoPlayUseCase` を呼びます。場の完成、フェーズ遷移、
ゲーム開始などですでに演出 delay を待った場合は、同じ手番へ思考 delay を
重ねず、そのまま COM の行動を再開します。

つよい COM の部屋では、この 1.5 秒と、4 枚目が出てから場が片付くまでの 3 秒に、
`ComAutoPlayUseCase.prepare` が次の COM の手を探索し始めます。手番が来たときに
その席から見える局面が同じなら、`ComSearchService` はその結果を返します。
局面が変わっていれば、手番で探索します。探索の時間は `COM_SEARCH_TIME_MS` で
変えられます（既定 250ms）。

COM は、blow では宣言か pass を、play では札を選びます。negri が未設定なら先に
negri を選びます。

つよい COM は、席ごとに性格が違います（`domain/com/com-personality.ts`）。強気、
キリ温存、堅実、気まぐれの 4 つがあります。ホストは待合室で
COM の席をタップし、`update-com-personality` で COM 1〜3 の性格を選べます
（`null` はおまかせ）。選んだものは部屋の設定に残り、再戦でも同じです。おまかせの COM には、選ばれていない性格を
`matchId` から配るので、対局の間は変わらず、次の対局で配り直します。性格は席ではなく
COM の番号に付くので、人の席を引き継いだ COM も自分の番号の性格で打ちます。待合室に
人が入ると、番号の大きい COM から席を譲ります。部屋の
`settings.comPersonalities` は、性格を選べる部屋にだけ付けて送り、ない部屋では
どちらのアプリも選べなくなります。性格は、探索で平均点がほぼ同じだった手からの選び方と、
定石を外す確率を変えます。味方の宣言に被せる条件と、探索の中の仮想の対局は
変えません。性格ごとの打ち方は [COMの性格と打ち方](../com-personalities.md) に
まとめています。`COM_PERSONALITY_ENABLED=false` にすると、全席が最善手だけを選びます。
性格の名前は `PlayerContract.comPersonality` で対局中だけ送り、Web とモバイルが席の
名前の下に出します。

COM の名前は、部屋の中で空いている一番小さい番号の「COM 1」「COM 2」…です
（`domain/com/com-name.ts`）。人の席を COM が引き継ぐときも同じ決め方です。
強さは `npm run com:arena -- --a bold --b search` で比べます。

## 13. social chat の並走

ゲーム中でも `GameDock` の中に `ChatDock` が出るため、ユーザー体験としては一つの flow に見えます。しかし実装としては独立したフローです。current `main` では対局ログの主導線は `GameDock` にはなく、プロフィール画面の「最近の対局」から `/{locale}/game-history/[roomId]` に入る構成です。

### 13.1 room join の単位

chat は `chat:join-room` で roomId ごとに参加します。ゲーム room に参加したからといって、自動的に social namespace の room join が完了するわけではありません。frontend の `ChatDock` / `useSocialSocket()` が別途 join します。

### 13.2 event

主な chat event:

- `chat:join-room`
- `chat:leave-room`
- `chat:post-message`
- `chat:typing`
- `chat:list-messages`

返信:

- `chat:joined`
- `chat:left`
- `chat:message`
- `chat:typing`
- `chat:messages`
- `chat:error`

message は `ChatService.postMessage()` を通って `chat_messages` に永続化されます。

## 14. イベント契約の整理

ここでは、実装上とくに重要なイベントを方向付きで整理します。完全一覧ではなく、開発で頻繁に触るものを優先しています。

### 14.1 メインゲーム socket: client -> server

| event | 主な payload | 用途 |
| --- | --- | --- |
| `create-room` | room 名, pointsToWin, gameMode | ルーム作成 |
| `join-room` | roomId, user | ルーム参加 |
| `list-rooms` | なし | 一覧取得 |
| `toggle-player-ready` | roomId | ready 切替。actor seatはserverが認証sessionから解決 |
| `change-player-team` | roomId, teamChanges | チーム変更。actor seatはserverが解決 |
| `fill-with-com` | roomId | 空席 COM 補充。actor seatはserverが解決 |
| `start-game` | roomId | ゲーム開始。actor seatはserverが解決 |
| `declare-blow` | roomId, declaration | blow 宣言 |
| `pass-blow` | roomId | blow パス |
| `select-negri` | roomId, card | negri 選択 |
| `play-card` | roomId, card | カードプレイ |
| `select-base-suit` | roomId, suit | Joker 開始時の base suit 選択 |
| `reveal-broken-hand` | roomId | broken hand 表示。actor seatはserverが解決 |
| `moderate-player` | roomId, targetSeatId, action | 退出 / COM 置換。requester seatはserverが解決 |
| `turn-ack` | roomId | idle monitor 向け ack |
| `update-auth` | token | socket 上の auth 同期 |

### 14.2 メインゲーム socket: server -> client

| event | 主な payload | 用途 |
| --- | --- | --- |
| `rooms-list` | Room[] | ロビー一覧同期 |
| `room-sync` | Room + TransportPlayer[] | room/player 完全同期 |
| `update-players` | Player[] | 進行中のplayer表示更新 |
| `game-state` | players, yourHand / spectatorHands, phase, field, turn, scores, blowState | resume / 初期同期 |
| `hand-updated` | roomId, seatId, hand | 本人にだけ送る手札 |
| `game-started` | roomId, players, pointsToWin | ゲーム開始通知 |
| `update-phase` | phase, scores, winner? | フェーズ更新 |
| `update-turn` | seatId | 現在手番更新 |
| `blow-updated` | declarations, actionHistory, currentHighest | blow 状態同期 |
| `card-played` | seatId, card, field, players | 場と手札枚数の同期 |
| `field-updated` | Field | Joker base suit 補完など |
| `field-complete` | winnerSeatId, field, nextSeatId | 1 トリック終了 |
| `round-results` | scores, settlement | round 得点と計算内訳の更新 |
| `new-round-started` | players, turn, phase, currentField, completedFields など | 次ラウンド準備 |
| `game-over` | winner, finalScores | ゲーム終了 |
| `game-paused` / `game-resumed` | message | 進行停止 / 再開 |
| `player-idle` / `player-idle-cleared` | seatId, playerName? | idle 可視化 |
| `player-converted-to-com` | seatId, playerName?, message | COM 置換通知 |
| `back-to-lobby` | なし | 自 room state をクリアして戻す |

### 14.3 social socket

| 方向 | event | 主な payload |
| --- | --- | --- |
| C -> S | `chat:join-room` | roomId |
| C -> S | `chat:leave-room` | roomId |
| C -> S | `chat:post-message` | roomId, content, contentType, replyTo |
| C -> S | `chat:typing` | roomId |
| C -> S | `chat:list-messages` | roomId, limit, cursor |
| S -> C | `chat:joined` | roomId, success |
| S -> C | `chat:left` | roomId, success |
| S -> C | `chat:message` | ChatMessageEvent |
| S -> C | `chat:typing` | ChatTypingEvent |
| S -> C | `chat:messages` | roomId, messages[] |
| S -> C | `chat:error` | message |

## 15. デバッグするときの見方

ゲーム同期バグを追うときは、次の順で観測すると効率がよいです。

1. frontend で何の event を emit したか
2. backend Gateway でその event をどの UseCase に委譲したか
3. UseCase が返した `GatewayEvent` は何か
4. `roomGameState.saveState()` されたか
5. frontend `useGame()` / `useRoom()` が何を state に反映したか

「画面が変だ」という報告でも、実際には:

- event 自体が飛んでいない
- UseCase が validation で落ちた
- save はされたが event が返っていない
- event は返ったが `useGame()` が拾っていない

のどこかです。

## 16. この章で押さえておくべきこと

最後に、この章の要点を短くまとめます。

- room 作成 / 参加 / ゲーム開始 / 1 手 / field completion / game over は別々の UseCase で処理される
- frontend の表示状態は `useGame()` / `useRoom()` が event を受けて構成する
- reconnect と COM 置換は、現行実装の重要な運用対応である
- chat はゲームと同じ画面に見えても別 namespace / 別 flow である
- 一部のイベント契約は `contracts/` に明示済みだが、未 schema 化の event は暗黙契約として残るため、frontend と backend の両方を一緒に変更する意識が必要である

## 17. reconnect 系の見方

reconnect 系バグは通常のプレイバグより観測点が多いです。次の順で切り分けると追いやすくなります。

1. browser に `sessionStorage.roomId` が残っているか
2. reconnect 時に handshake auth callback が実行されているか
3. backend が既存 player を `userId` または `socketId` で再特定できているか
4. `game-state` が再送されているか
5. frontend が `currentRoomId`, `currentSeatId`, `players` を再同期できているか

reconnect は transport 問題に見えますが、実際には identity と persistence の問題でもあります。

## 18. COM 置換系の見方

COM 置換バグでは、room state と game state の両方を見る必要があります。

- `room.players` の seat 情報
- `game_states.state_data.players` の現在状態
- idle monitor の timeout
- `player-converted-to-com` event の payload
- 置換後に auto-play が継続するか

プレイヤー除去と COM 置換は UI 上は似ていますが、内部状態の意味はかなり違います。

## 19. 代表的な操作の end-to-end 追跡メモ

### 19.1 room 作成

`RoomList.submit` -> `useRoom.createRoom()` -> `socket.emit('create-room')` -> `CreateRoomUseCase` -> `RoomService.createNewRoom()` -> `rooms`, `game_states` 作成 -> `room-sync`, `set-room-id`, `rooms-list`

### 19.2 ゲーム開始

`PreGameTable.start` -> `useGame.startGame()` -> `socket.emit('start-game')` -> `GameGateway.handleStartGame()` -> `StartGameUseCase` -> `fillVacantSeatsWithCOM()` -> `roomGameState.startGame()` -> `StartGameGatewayEffectsService.buildEvents()` -> `game-started`, `update-phase`, `update-turn`

### 19.3 1 枚出す

`GameTable.playCard` -> `socket.emit('play-card')` -> `PlayCardUseCase` -> `card-played` -> 4 枚なら `completeFieldTrigger` -> `CompleteFieldUseCase` -> `field-complete`

### 19.4 auth を socket に反映

`ProfileEditForm` -> `socket.emit('update-auth', { token })` -> `UpdateAuthUseCase` -> `update-users`, `room-sync`

## 20. frontend state と主要 event の対応

イベントフローを追うとき、frontend のどの state がどの event で更新されるかを覚えておくと調査が速くなります。

| frontend state | 主に更新する event |
| --- | --- |
| `currentRoomId` | `set-room-id`, `game-player-joined`, `game-state`, `back-to-lobby` |
| `room` / `host` / `ready` | `room-sync`, `game-state`, `back-to-lobby` |
| `players` | `room-sync`, `update-players`, `game-state`, `game-started`, `card-played`, `new-round-started` |
| `gamePhase` | `game-state`, `update-phase`, `broken`, `new-round-started` |
| `whoseTurn` | `game-state`, `update-turn`, `new-round-started` |
| `completedFields` | `game-state`, `field-complete`, `new-round-started` |
| `idleSeatIds` | `player-idle`, `player-idle-cleared`, `player-converted-to-com`, `player-left` |

この表を頭に入れておくと、「どの event が欠けると UI がどう壊れるか」を推測しやすくなります。

## 21. 次に読む章

この時系列の上にある認証・永続化・型の話を整理したい場合は、次の章に進んでください。

- Supabase / Auth / DB / Storage を整理する: [05-data-auth-persistence.md](./05-data-auth-persistence.md)
- 起動、テスト、deploy、health、運用手順を見る: [06-dev-ops-and-quality.md](./06-dev-ops-and-quality.md)
