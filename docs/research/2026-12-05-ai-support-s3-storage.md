> 2026-12-05時点の調査記録です。比較・S3の基盤は実装対象から削除しました。現行仕様は [AIチャットの運用](../../mei-tra-backend/src/support/README.md) を参照してください。

# AIサポートの保存先：S3を採用する範囲の調査

確認日：2026-12-05（Asia/Tokyo）。AWS・Supabase公式公開資料と限定したリポジトリ検索による調査。**設計決定ではなく、採用前の判断材料**。AWS/Supabaseの契約・利用量・本番設定は未確認。アカウント照会、構築、実装、データ送信は行っていない。

## 結論・提案

**S3は、同意を得た会話から作る比較入力と比較結果の小さなJSONを、Mac以外に永続保存する用途に適する。ライブ会話、運営inbox、同意、期限、費用カウンターは既存DBを正本とする案を勧める。** S3はオブジェクトストレージで、単一キーのPUT/DELETEには強い整合性があるが、複数キーをまとめる原子的更新はない。未読/対応予定/完了の更新、利用者別削除、検索や月予算の排他更新にはDBが自然、という設計上の判断である。[S3のモデルと整合性](https://docs.aws.amazon.com/AmazonS3/latest/userguide/Welcome.html#ConsistencyModel)

「S3に保存したい」が**比較データだけ**を指すか、**元の運用会話全文も**指すかは未決定。後者も実現可能だが、DBとS3の二重書込み、本文検索、受付成功の条件まで設計が変わる。今回の調査だけで全会話をS3へ移す決定はしない。

|対象|推奨する正本・扱い|理由・境界|
|---|---|---|
|運用会話原文、要約、画面/モード/版、運営inbox状態|既存DB。backendだけが書く|受付、検索、運営限定認可を一か所で扱う。匿名ゲストも認証済み利用者として所有者に紐付ける|
|同意/撤回、原文の期限、削除状態、実行状態、月予算|DBのみを権威とする|S3 JSON内の値は生成時のスナップショットであり、現在の同意や期限を決める根拠にしない|
|任意同意の比較入力、モデル出力・採点結果|private object storage。1会話/ケース単位の不変JSON|変更せず新しいartifact IDで作る。ただし期限・撤回で削除できることを優先し、Object Lockによる消去不能化は使わない|
|手作りテストケース|利用者会話とは別に管理|本人データの保存期限と混ぜない。実会話の名前/メールを削っただけのデータを手作り扱いにしない|
|Mac M4 Pro 48GiB / Ollama + Qwen3:8b|評価の実行場所。一時取得・実行後消去|Macを永続アーカイブや唯一の結果保存先にしない。学習には使わない|

対象は登録済み/匿名ゲストのプレイヤー（未成年を含む）からの相談・要望と日英ルールQA。比較は任意opt-inのみ、氏名・メールを除去する。自由文には個人情報が残り得るため、これを完全匿名化とは呼ばない。初期の有料Anthropic推論、追加LLM費用月1,000円以内という前提は変更しない。この予算には以下のインフラ代・Macの電力/通信/運用時間を含めない。

## 東京S3 Standardの費用（確認済み単価と例示計算）

一般用途bucket、`ap-northeast-1`、Standard、税・割引・新規契約クレジットを除外。地域選択前の料金ページの米国単価を流用せず、公開regional Price Listを取得した。

|項目|東京の確認済み単価|公式ソース・識別情報|
|---|---|---|
|保管・最初50TB/月|$0.025 / GB-month|[AmazonS3東京Price List](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonS3/current/ap-northeast-1/index.json)、公開`2026-11-29T21:33:00Z`、有効日`2026-11-01`、SKU `CCBFTMENTDWZHXHX`|
|PUT/COPY/POST/LIST|$0.0047 / 1,000リクエスト|同Price List、SKU `XAKHUSC46NWC9PPM`|
|GET等|$0.00037 / 1,000リクエスト|同Price List、SKU `9C7873KU3ZQBD6BJ`。JSONでは$0.0037/10,000と表記|
|東京→Internet（Macへの取得を含む）|共通無料枠超過後の最初10TBは$0.114 / GB|[AWSDataTransfer東京Price List](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AWSDataTransfer/current/ap-northeast-1/index.json)、公開`2026-11-19T10:58:41Z`、有効日`2026-11-01`、SKU `9ESU2G5WSY6FMZR3`|

**例示**：保管中1,000件×50KB（1KB=1,000bytes、合計50,000,000bytes≒0.0466 GiB）、1か月通して保管、月1,000PUT・10,000GET、Internet送出≤1GB。AWSの請求GBに合わせ2^30 bytesで概算する。[AWSのGB単位の説明](https://aws.amazon.com/s3/pricing/)

|項目|計算|月額USD（概算）|
|---|---|---:|
|保管|50,000,000 / 2^30 × 0.025|$0.001164|
|PUT|1,000 / 1,000 × 0.0047|$0.004700|
|GET|10,000 / 1,000 × 0.00037|$0.003700|
|小計・転送別|上記合計|**$0.009564**|
|Internet送出・共通枠に余裕がある場合|≤1GBが無料枠内|$0|
|Internet送出・共通枠を使い切っている場合|最大1GB × 0.114（最初の有料帯を仮定）|≤$0.114000|
|合計例・周辺設備別|無料枠の残量による|**約$0.0096〜$0.1236**|

最初の100GB/月のInternet送出はAWSのサービス・リージョン全体で集計する共通無料枠（中国・GovCloudを除く）。S3専用に100GB確保されるわけではなく、現在の残量は未確認。[S3転送料金](https://aws.amazon.com/s3/pricing/)（Data transfer）。AmazonS3の地域JSONで通常outboundが$0になっていても、Internetが無制限無料とは判断しない。上表はAWSDataTransferの通常Internet転送帯を別途確認した結果である。

**1,000件が「毎月の新規件数」の場合は別計算**。90日保管なら定常時は約3,000件・150MBとなり、保管が約$0.00349、月のPUT/GETが上記のままなら転送前合計は約$0.01189。最初の表は「現在保管中が1,000件」の例である。入力と複数モデルの出力を別オブジェクトにすれば、実サイズとPUT数も増える。追加HEAD/LIST、再試行も別途計上する。

### 最小課金と、上表に含めていないもの

- Standardには最小保管期間・最小課金オブジェクトサイズがない。1,000回単位の表示は単価の単位で、表では1リクエスト単価×実回数で計算している。Standard-IAは128KB/30日、Glacier各種は90/180日の最低期間などがあり、50KB・90日以内に早期削除する今回の用途では利点が小さい。Intelligent-Tieringも128KB未満は自動階層化されない。**最初はStandardを推奨**。[ストレージクラス比較](https://docs.aws.amazon.com/AmazonS3/latest/userguide/storage-class-intro.html#sc-compare)、[リクエスト・階層化料金](https://aws.amazon.com/s3/pricing/)
- versioningを有効にすると旧版にも保存料が掛かる。[version削除と料金](https://docs.aws.amazon.com/AmazonS3/latest/userguide/DeletingObjectVersions.html)。今回の入力/結果は再生成・消去を重視し、まず非versioned bucketを候補とする。既存bucketの設定を確認せず非versionedと仮定しない。
- SSE-S3の標準暗号化は追加暗号化料金なし。SSE-KMSを選ぶならKMSのAPI料金、customer managed keyには基本$1/月とrotation等の料金もあり、この例のS3料金を上回り得る。[SSE-S3](https://docs.aws.amazon.com/AmazonS3/latest/userguide/UsingServerSideEncryption.html)、[KMS料金](https://aws.amazon.com/kms/pricing/)。この調査はSSE-KMSの必須性を決定しない。
- NAT Gatewayには時間・処理量の課金がある。S3 gateway endpointは追加料金なしだがAWS VPC内向けで、MacやFly.ioから使うためのものではない。interface endpointには別課金がある。**この量のJSON保存だけを理由にNAT/VPC設備を新設しない**。[VPC料金](https://aws.amazon.com/vpc/pricing/)、[S3 gateway endpoint](https://docs.aws.amazon.com/vpc/latest/privatelink/vpc-endpoints-s3.html)
- CloudTrailのobject data eventsは追加課金。アクセスログ保存、監視、実行worker、バックエンド経由取得の通信、バックアップ/複製は別途。ログへ会話本文や署名URLを出さない。[CloudTrail data events](https://docs.aws.amazon.com/awscloudtrail/latest/userguide/logging-data-events-with-cloudtrail.html)

通貨換算は行っていない。USDの保存費をLLM代やMac側の実行費と同じ項目にしない。

## 90日期限と削除：Lifecycleだけでは保証できない

以下はサービス仕様と、それを満たすための実装提案を分けたもの。**90日目のアクセス停止と、その後の物理削除完了は別に扱う。**

|確認できた仕様・制約|実装上の提案|
|---|---|
|S3 Lifecycleの削除は非同期。日数はオブジェクト作成/置換から数え、UTC翌日0時へ切り上げる。上書きはLast-Modifiedを更新する。[削除仕様](https://docs.aws.amazon.com/AmazonS3/latest/userguide/lifecycle-expire-general-considerations.html)、[年齢計算](https://docs.aws.amazon.com/AmazonS3/latest/userguide/intro-lifecycle-rules.html#intro-lifecycle-rules-actions)|DBに元会話由来の`expires_at`を持ち、期限到達時点からbackendが閲覧/評価/URL発行を拒否する。artifact生成や再実行で元期限を延長しない。DB駆動の明示削除を主経路、Lifecycleを漏れ対策にする。「exportしてから90日」では遅すぎる|
|versioned bucketの通常DeleteObjectはdelete markerを付けるだけ。旧版は残る。[version削除](https://docs.aws.amazon.com/AmazonS3/latest/userguide/DeletingObjectVersions.html)|退会/期限/撤回の消去では対象の全versionとmarkerを列挙・削除し完了確認。Lifecycleを使う場合もcurrentだけでなくnoncurrent・expired markerを扱う。versioning停止だけでは過去versionは消えない|
|未完了multipartには通常オブジェクト期限とは別のabort処理が必要。[multipart cleanup](https://docs.aws.amazon.com/AmazonS3/latest/userguide/mpu-abort-incomplete-mpu-lifecycle-config.html)|50KBは単一PUTを使う。将来multipartを使う場合のabort規則を別に定義し、残partを照合する。PUT成功後にDB参照が作れなかった孤立オブジェクトは別の定期照合で消す|
|S3はオブジェクト単位の保存・削除。[S3モデル](https://docs.aws.amazon.com/AmazonS3/latest/userguide/Welcome.html)|**複数利用者の実会話を1つのJSONLに束ねて永続保存しない**。1ケース/会話単位の入力と結果をDBで関連付け、本人だけ消せるようにする。集計はbackendで一時ストリーム化。既存bundleがあれば対象行除去だけで完了とせず、旧bundle・旧version・結果・Macコピーも消す|

削除の状態遷移案は次のとおり。

1. 退会・stale匿名ゲストの自動削除・元会話90日期限では、DB上で即時アクセス停止、比較job無効化、対象artifactの削除要求を同一DB transactionで永続化する。同意撤回では**比較入力/結果だけ**を対象にし、元の運用会話はその期限まで保持する。
2. 削除workerがS3、比較結果、評価中Macの一時入力/出力を回収する。成功を確認するまで再試行し、本人とartifactの対応を先に消して追跡不能にしない。本文を持たない最小限の削除job/tombstoneも完了後に整理する。
3. 評価開始直前、artifact公開直前、結果取込み時に、backendが現在の同意・元期限・削除世代を再確認する。撤回と実行が競合しても、古いjobから成果物を復活できないようにし、アップロード済みなら消す。DBで公開拒否しただけでは物理的な孤立コピーを消せないため、削除workerと孤立照合の両方が必要。
4. Macは切断中も保持し続ける運用にせず、実行後消去・次回起動時の期限/撤回照合を必須にする。既に取得したバイトをS3の権限変更で遠隔消去できるわけではない。OSバックアップ、ターミナル/モデルログにも本文を残さない。物理削除完了の期限と、Macがofflineの間の扱いは実装前に明文化する。

## 保存成功・単一の正本・二重書込み

推奨範囲では、ユーザーの入力と受付ID、必要な処理jobを**DBへ確定してから「受け付けた」と応答**する。LLMの失敗、月予算停止、S3 exportの失敗は受付を取り消さない。比較用データは元会話から生成した派生物なので、DBとS3を同格の会話正本にしない。

DBは所有者、同意、原期限、状態、artifact ID/opaque object key、整合性用checksumを管理し、本文artifactはS3が保持する。キーに氏名・メールを使わない。S3内の属性は生成時情報として扱い、現在のアクセス可否はDBから判定する。DB/Storage clientと書込み経路はNestJS backend内、共有transportは`contracts/`、Web/mobile UIはAPIだけを利用する。

**S3 PUTとPostgres transactionは一つのtransactionにならない。** DBのoutbox→同じjob IDで冪等PUT→DBにreadyを確定、という段階処理と再試行・照合を設計する。PUT成功/DB更新失敗、timeout後のPUT成否不明、DBのみ確定/S3失敗をそれぞれ扱う。S3の単一キーの原子性・強い整合性は、この問題を解消しない。[S3整合性の範囲](https://docs.aws.amazon.com/AmazonS3/latest/userguide/Welcome.html#ConsistencyModel)。不変artifactには`If-None-Match: *`で既存キーへの上書きを防げるが、削除後の遅延再PUTまで防げるわけではなく、backendのjob世代確認も必要。[条件付き書込み](https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-writes.html)

元会話全文もS3正本にするなら、**本文PUT確認とDBの参照/受付確定の両方が済んでから受付成功**にする必要がある。DB→S3非同期export直後に成功扱いしてDB本文を消す設計では受付の耐久性を保証できない。検索indexを作るなら派生データと定義し、元本文の正本・唯一のwriter・削除連鎖を明示する。この複雑さを受け入れるかが追加の判断点になる。

## Macへの取得経路

**初期は運営認証したMac評価runner→backend→private objectの取得を推奨**。backendで現在の同意/期限を毎回検査し、必要なケースだけ返す。結果もbackendへ返して同じ管理経路で保存する。bucketはprivate、Block Public Accessを維持する。[S3アクセス管理](https://docs.aws.amazon.com/AmazonS3/latest/userguide/Welcome.html#S3Features)

短時間presigned GETも可能だが、URLは持っている人が使えるbearer相当で、失効まで繰り返し利用できる。DBの同意フラグ変更だけでは発行済みURLは失効しない。認証情報の失効、対象objectの削除/アクセス拒否等を別途要し、期限前に開始したdownloadは期限後も継続し得る。期限は元会話期限以下、数分程度の短い値に制限し、即時撤回の要求が強ければbackend経由を選ぶ。[presigned URLの期限と制約](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html)

Macから直接AWSに接続する必要が生じた場合は、一時的なrole credentialsと対象bucket/prefix・GET等だけの最小権限を検討する。Macへ全bucket対象の恒久AWS keyやSupabase service keyを配らない。Fly.io backend側で一時認証をどう成立させるかは未検証であり、EC2のinstance roleをそのまま使えるとは仮定しない。[IAMの推奨](https://docs.aws.amazon.com/IAM/latest/UserGuide/best-practices.html)

## Supabase Storageという代案

**「Mac以外に永続保存」が目的なら、既存Supabase Storageも有力。AWS S3を新設することは必須ではない。** SupabaseはS3 protocol、既存REST等との相互運用、SigV4署名URLを公式に提供するが、AWSの全機能と互換ではない。現行互換表ではS3 protocolのversioning semanticsは未対応で、client library経由のobject versioningは別に存在する。AWSのLifecycle/削除挙動をそのまま前提にしない。[S3互換性](https://supabase.com/docs/guides/storage/s3/compatibility)

- 公式の保管超過料金は$0.0213/GB-month、Freeの枠1GB、Pro/Teamは100GB。月の時間単価は$0.00002919/GB-hour。Internet取得などのuncached egressは超過時$0.09/GB、Freeは5GB、Pro/Teamは250GBの共通枠。cached枠/料金は別。**契約tierと他機能で消費する残量は未確認なので、追加費用$0とは断定しない**。枠内ならこの例の限界保管・転送費は$0、枠外なら50MB保管は約$0.001/月＋取得費という規模。[Storage料金](https://supabase.com/docs/guides/storage/pricing)、[egress料金と共通枠](https://supabase.com/docs/guides/platform/manage-your-usage/egress)
- 削除はStorage APIで行う。`storage.objects`行だけをSQLで消しても実体が消えず孤立する。versioning有効時は旧版の扱いも確認する。DBのFK cascadeだけを設定して物理削除完了とみなさない。[Supabaseの削除仕様](https://supabase.com/docs/guides/storage/management/delete-objects)
- Supabaseの生成S3 access keysは全bucketを操作できRLSも迂回するサーバー専用資格情報。Mac runnerへ渡す代案にはしない。backend管理のfetchを維持する。[S3認証](https://supabase.com/docs/guides/storage/s3/authentication)
- repoの`mei-tra-backend/src/storage/supabase-avatar-storage.ts`には既存のupload/remove/list境界がある。ただしavatarはpublic URLを使うため、その公開設定をサポート会話に流用しない。backend/src・frontend/lib・mobile/src・contractsのS3 SDK/APIパターンと各package.jsonを限定検索した範囲では、AWS S3実装/直接依存は見つからなかった。外部インフラの不存在を証明する調査ではない。

この規模ではS3とSupabase Storageの純保管料の差はごく小さい。新しいAWSアカウント/別AWS管理系を設ける実利は、料金差よりAWS固有のIAM・請求分離・障害/権限境界が必要かにある。DBと関連付けが同じSupabase内でも、DBとStorage APIの書込みは自動で単一transactionにはならず、削除job・再試行は必要。**既存枠と運用の簡潔さならSupabase Storage、AWS自体を保存先にしたい意思があるならprivate S3 Standard**、という比較になる。

## 未決定事項

1. **保存範囲**：推奨案の「運用会話はDB、比較入力/結果をprivate S3」か、「元会話全文もS3正本にする」か。後者は受付と検索まで追加設計が必要。
2. **サービス指定の強さ**：AWS S3自体が希望か、Mac以外の永続object storageなら既存Supabase Storageも可か。料金だけを理由に新しいAWS管理系を増やす必要は薄い。

採用を決めた後に確認する実装条件は、実契約と枠残量、bucket/versioning/暗号化、backendの一時認証、物理削除の完了期限・失敗時通知、Mac offline時の回収方法。これらを未確認のまま「90日で完全削除できる」「ほぼ無料で必ず動く」と確定しない。

## 追記：AWS S3の選択確定とSupabase Free枠の確認（2026-12-05）

ユーザーの「s3でいいと思う」を受け、**保存サービスはAmazon S3を採用する**。上記「サービス指定の強さ」は解消済みで、Supabase Storageとの再選定は求めない。上記の代案比較は選択前の調査記録として残す。**元の運用会話全文までS3を正本にするかは引き続き未決定**であり、S3採用だけで本文の移管範囲は確定しない。

|公式公開資料で確認したFree枠|適用範囲・注意|出典|
|---|---|---|
|ファイル保管1 GB|organization内の全project・bucketで共有。GB-hoursで計測するため、期間平均の使用量として評価される|[Storage size](https://supabase.com/docs/guides/platform/manage-your-usage/storage-size)、[組織単位の枠](https://supabase.com/docs/guides/platform/billing-on-supabase#variable-usage-fees-and-quotas)|
|データベース500 MB/project|ファイル保管1 GBとは別のPostgres枠。料金表はproject単位の付与を示す一方、Fair Useのdatabase size判定はorganization合算の期間平均。disk使用率によるread-only保護とも別|[料金・付与単位](https://supabase.com/docs/guides/platform/billing-on-supabase#variable-usage-fees-and-quotas)、[DBとdisk・Fair Useの区別](https://supabase.com/docs/guides/platform/database-size#fair-use-database-size-restriction)|
|uncached egress 5 GB/月、cached egress 5 GB/月|相互に振り替えない独立枠でorganization共有。uncachedはDatabase・Auth・Storage・Edge Functions・Realtime等の共通枠。cachedはCDN cache hitの送出で、全取得がcachedになるわけではない|[Egressの定義・料金・集計](https://supabase.com/docs/guides/platform/manage-your-usage/egress)|
|1ファイル最大50 MB|Free projectのglobal上限。bucket側でさらに小さく制限可能。総保管1 GBとは別の制約|[Upload limits](https://supabase.com/docs/guides/storage/uploads/file-limits)|

**Free枠超過を、上記の有料超過単価でそのまま継続できるとは扱わない。** Freeに超過請求はなく、通知とgrace period後も超過が続けばサービス制限の対象となる。Fair Useは通常organization内の全projectに適用され、API 402、project停止、DB read-only等を取り得る。egress超過についてはgrace period後のAPI 402、次のbilling cycleでの解除、再超過時に新たな猶予が付かない場合が明記されている。[Freeの課金](https://supabase.com/docs/guides/platform/cost-control#spend-cap)、[Fair Use](https://supabase.com/docs/guides/platform/billing-faq#fair-use-policy)、[egress超過](https://supabase.com/kb/faqs/platform/exceed-egress-quota)

先のrepo調査で確認した既存avatarと同じorganizationに比較JSONを置けば、保管枠と該当egress枠を共有する。公開avatarの読み出しもcache hit/missに応じて枠を使うため、比較用に1 GB・5 GBが丸ごと残っているとは見込まない。[保管対象](https://supabase.com/docs/guides/platform/manage-your-usage/storage-size)、[egress対象](https://supabase.com/docs/guides/platform/manage-your-usage/egress)。ただし、**Meitraの現在の契約plan・organization構成・実使用量・残量は未確認**。本追記は公開枠の確認であり、dashboard、本番DB、資格情報、外部インフラにはアクセスしていない。

以前の例示50 MBを単独で置くこと自体は1 GB未満なので、「Freeは一律に小さすぎる」とは結論しない。今回の確定事項はAWS S3の選択であり、既存Supabase枠を比較データで消費しない構成として設計を進める。
