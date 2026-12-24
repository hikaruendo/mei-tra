# 画面の動かし方

## 対局画面まで進む

- Web: 「登録せずに遊ぶ」→「この名前で始める」→ ルーム名を入れて「簡単モード」か「プロモード」→「ゲーム開始」。空席には COM が座る。
- モバイル: 開くとゲストで部屋一覧に入る。モードのボタン →「ゲーム開始」。
- Web は `127.0.0.1` で開く。`localhost` には前のログインが残っていることがあり、そのアカウントが別の部屋にいると入れない。残っているログインは利用者のものなので、ログアウトせずに別のオリジンを使う。
- 人間 2 人で確かめるときは、2 人目を `localhost` か別のブラウザで開く。
- ログインが要る画面には、`mei-tra-backend/scripts/create-test-users.sh` が作るローカル用のアカウントを使う。

## 起こりにくい場面を作る

プロモードの対局中に「チョンボ」を開くと、開発環境だけの「チョンボのテスト」が出る。ネグリ忘れ、最後タンツェン、オープン失敗などの場面を直接作れる。

対局中の部品の見た目だけを見るなら、`mei-tra-frontend/app/[locale]/preview-<名前>/page.tsx` に部品を直接置く。

- `_` で始まるフォルダーはルートにならず 404 になる。
- 終わったらルートと `.next/types/app/[locale]/preview-<名前>/` の両方を消す。型だけ残ると `tsc` が失敗する。

## 手札をドラッグする

- Web: マウスのドラッグ操作で動く。スクリプトなら、札に `pointerdown`、`document` に `pointermove` と `pointerup` を送る。
- Expo web をモバイル表示にしたとき: `TouchEvent` を `document.elementFromPoint()` の要素に送る。`MouseEvent` には反応しない。
- ドラッグ直後のスクリーンショットは 1 つ前の状態のことがある。DOM の値を読んでから撮り直す。

## 数値で確かめる

- 位置と重なりは `getBoundingClientRect()` で測る。測った要素が変更した要素かを、文言やクラス名で確かめる。
- テーマは `document.documentElement.setAttribute('data-theme', 'light')` で切り替え、ダークとライトの両方を見る。
- 裏に回ったタブではタイマーが遅くなる。時間が関わる確認は前面のタブで行う。

## 表示が古いとき

- Expo: `dev-stack.mjs down` のあと `up` し直す。毎回キャッシュを消して起動する。
- Web: `down` してから `mei-tra-frontend/.next` を消し、`up` する。

## モバイルで気を付ける差

Expo web では `Alert.alert` が何もしない。確認ダイアログは `Platform.OS === 'web'` のときに `confirm` を使うか、`Modal` で作る。
