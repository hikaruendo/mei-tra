---
name: verify
description: Meitra の変更を実際に動かして確かめる手順。Web・モバイル・backend を起動するとき、画面や Socket の動きを確かめるとき、PR の Validation の表を埋めるときに使う。
---

# 動かして確かめる

## 1. 確かめる条件を決める

`git diff origin/main...HEAD` を見て、変更したコードと、それを使っている未変更の画面を挙げる。変更が問題にしている条件（再戦、再接続、観戦、COM 交代など）を、それぞれに 1 つ以上割り当てる。

完了条件: PR の Validation の表の「対象」と「条件」の欄が全部埋まっている。

## 2. 起動する

worktree のルートで、要るものだけを起動する。main のチェックアウトでは起動を断る。

```bash
node .agents/skills/verify/scripts/dev-stack.mjs up web mobile
```

- backend は必ず起動する。`web` と `mobile` は省ける。
- 空いているポート（backend 3355、Web 3105、Expo 8082 から順に）を選び、URL とログの場所を表示する。使用中のポートは別のセッションのものなので、そのまま残す。
- worktree には依存が無いので、lock ファイルが変わったときだけ `npm ci` を実行する。main の `node_modules` は古いことがあるので使わない。
- `.env.local` は main のチェックアウトから写す。Supabase がローカルを指していなければ起動しない。
- Supabase は全 worktree で 1 つを共有する。`supabase db reset` はほかのセッションのデータも消すので、使う前に利用者に聞く。

完了条件: 起動したものが全部 URL を表示した。

## 3. 確かめる

変更に合うものを選ぶ。

| 変更 | 確かめ方 |
| :--- | :--- |
| Web の画面 | ブラウザで `http://127.0.0.1:<Web のポート>/ja` を開く。[画面の動かし方](references/screens.md) |
| モバイルの画面 | ブラウザで Expo の URL を開く。ネイティブ固有の変更は iOS シミュレータでも見る。[画面の動かし方](references/screens.md) |
| Gateway、対局の開始、COM | `node .agents/skills/verify/scripts/socket-match.mjs` |
| 手番の放置から COM への交代 | `node .agents/skills/verify/scripts/socket-match.mjs --idle`（約 2 分半。別の確認と並行して流す） |
| DB、状態の保存、再接続 | [状態変更の検証手順](../review-meitra/references/state-change-validation.md) |
| 本番だけで崩れる CSS | `npm run build` と `npm run start`。`next dev` は CSS を圧縮しないので再現しない |

共通の変更は Web とモバイルの両方で見る。直した不具合は、修正前のコードで再現することも確かめる。

自動テストは変更したアプリのディレクトリで流す。型の検査には `./node_modules/.bin/tsc --noEmit` を使う（依存が無いと `npx tsc` は無関係なパッケージを実行する）。モバイルは `npm run typecheck`。

完了条件: 1 で挙げた条件ごとに、見た結果（画面、ログ、数値）がある。

## 4. 片付けて記録する

```bash
node .agents/skills/verify/scripts/dev-stack.mjs down
```

確認用に足したファイルを消し、`git status` で差分が意図したものだけか見る。結果を PR の Validation の表に書く。動かせなかった条件は「未確認」と書く前に利用者に聞く。
