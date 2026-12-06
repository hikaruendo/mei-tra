> 2026-12-05時点の調査記録です。比較・S3の基盤は実装対象から削除しました。現行仕様は [AIチャットの運用](../../mei-tra-backend/src/support/README.md) を参照してください。

# AI相談窓口: API実装の一次資料確認

確認日: 2026-12-05。公開ドキュメントだけを確認し、実API・AWS・本番DBには接続していない。モデルの実測速度、アカウントでの利用可否、実際の請求額は未検証。

## Anthropic: fetchでの非ストリーミング生成

現在の軽量モデルは **`claude-haiku-5-5`**。通常料金は100,000入力token以下で **入力$0.10 / 出力$0.50 per 1M tokens**、超過するpromptは **$0.50 / $2.50**。古い検索結果にあるHaiku 4.5の料金と混ぜない。5.5のtokenizerも4.5と異なるため、古いtoken数を流用しない。[モデル仕様](https://platform.claude.com/docs/en/models/haiku-5-5/overview)、[料金](https://platform.claude.com/docs/en/about-claude/pricing)

```ts
// schemaは固定したアプリの出力schema。相談本文をenum等に埋め込まない。
const body = {
  model: 'claude-haiku-5-5',
  max_tokens: 1024,
  stream: false,
  system: systemPrompt,
  messages: [{ role: 'user', content: redactedMessage }],
  thinking: { type: 'disabled' },
  output_config: {
    effort: 'low',
    format: { type: 'json_schema', schema },
  },
};
const response = await fetch('https://api.anthropic.com/v1/messages', {
  method: 'POST',
  headers: {
    Authorization: `Bearer ${apiKey}`,
    'anthropic-version': '2026-10-21',
    'content-type': 'application/json',
  },
  body: JSON.stringify(body),
  signal: AbortSignal.timeout(remainingDeadlineMs),
});
```

`Authorization: Bearer`にDeveloper API keyを設定できる。`x-api-key`もlegacy fallbackとして有効。組織スコープのDeveloper API keyでは`anthropic-workspace-id`も必要。versionを明示して固定する。[認証とheaders](https://platform.claude.com/docs/en/api/overview)、[API versions](https://platform.claude.com/docs/en/api/versioning)

Haiku 5.5は既定でadaptive thinking。`disabled`はeffort `low`/`medium`/`high`で受理され、`xhigh`/`max`との組合せは400。`temperature`/`top_p`/`top_k`は省略する。thinking tokenも課金対象で`max_tokens`に含まれる。[thinking設定](https://platform.claude.com/docs/en/build-with-claude/thinking)、[モデル固有の注意](https://platform.claude.com/docs/en/models/haiku-5-5/overview)

構造化出力は`output_config.format`。応答の`content`配列から`type: 'text'`だけを取得し、JSONをアプリ側でも検証する。200でも`stop_reason: 'refusal'`や`'max_tokens'`ならschemaを満たさない可能性がある。外部toolやprovider citationsを使用せず、既知の資料IDを出力schemaで表す。[構造化出力](https://platform.claude.com/docs/en/build-with-claude/structured-outputs)

利用量は`usage.input_tokens`/`output_tokens`、cache使用時は`cache_creation_input_tokens`/`cache_read_input_tokens`も保存・精算する。provider要求IDは`request-id` header。通常の成功判定はHTTP成功だけでなく応答形式・終了理由・schema検証まで必要。[Messages参照](https://platform.claude.com/docs/en/api/http/messages/create)

主な失敗: 400入力・spend limit、401認証、403権限、404資源、409競合、413過大、429rate/spend cap、500内部、504timeout、529過負荷。error本文の`error.type`/`error.details.error_code`は増え得る。本文全体はログに残さずstatus・要求IDを扱う。公式SDKは既定2回再試行するため、採用時はTypeScript SDKの`maxRetries: 0`を明示する。上記native fetchにはSDKの自動再試行を持ち込まない。timeout後の再実行判断・予約保持はアプリの正本で行う。[errors/retries](https://platform.claude.com/docs/en/api/errors)

入力tokenの事前計測は`POST /v1/messages/count_tokens`、同じheadersで`{model,system,messages,...}`を送る。返り値は`{input_tokens: number}`。無料、生成とは別rate limit、生成時の最終usageとは多少異なり得る。`max_tokens`分の出力予約も別に加える。[token counting](https://platform.claude.com/docs/en/build-with-claude/token-counting)

## Ollama: 同じ出力schemaでローカル比較

```ts
const body = {
  model: 'qwen3:8b',
  stream: false,
  think: false,
  messages: [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: redactedMessage },
  ],
  format: schema,
  options: { temperature: 0, num_predict: 1024 },
};
// POST http://127.0.0.1:11434/api/chat, application/json
```

`format`にJSON schemaそのものを指定できる。`stream`既定はtrueなのでfalseを明示。結果は`message.content`のJSON文字列を検証する。`think:false`でthinking出力を要求しない。モデルが受理するthinking設定は`/api/show`で確認する。[chat](https://docs.ollama.com/api/chat)、[structured outputs](https://docs.ollama.com/capabilities/structured-outputs)、[Qwen3 8Bモデル](https://ollama.com/library/qwen3:8b)

利用量は`prompt_eval_count`/`eval_count`、速度は`total_duration`/`load_duration`/`prompt_eval_duration`/`eval_duration`（nanoseconds）。`GET /api/tags`で`models[].digest`・量子化・parameter sizeを記録する。`qwen3:8b`というtagだけでは実体の固定にならない。`POST /api/show`の`{model:'qwen3:8b'}`もモデル情報取得用。installed model/digestと実行前後の整合性はrunnerで検証する。[chat usage](https://docs.ollama.com/api/chat)、[tags](https://docs.ollama.com/api/tags)、[公式API原本](https://github.com/ollama/ollama/blob/main/docs/api.md)

## AWS SDK v3: backendだけでS3を扱う

```ts
import {
  S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand,
} from '@aws-sdk/client-s3';

// credentialsをコードに埋めず、backendの標準credential provider chainを使う。
const s3 = new S3Client({ region: 'ap-northeast-1' });
await s3.send(new PutObjectCommand({
  Bucket: bucket, Key: objectKey, Body: JSON.stringify(document),
  ContentType: 'application/json', IfNoneMatch: '*',
}));
const object = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: objectKey }));
const text = await object.Body!.transformToString();
await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: objectKey }));
```

`IfNoneMatch:'*'`は既存keyの上書きを防ぎ、存在すれば412。DELETEとの競合は409になり得る。412を無条件の成功とせず、既存objectのhash等が予定の不変成果物と一致するか確認する。S3の条件はDBの許可撤回・削除との原子性を保証しない。DBでの世代確認と削除outboxは別途必要。[SDK実例](https://docs.aws.amazon.com/sdk-for-javascript/v3/developer-guide/javascript_s3_code_examples.html)、[conditional writes](https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-writes.html)

標準credential chainはbackendの環境変数・一時session・IAM role等を解決する。Mac runnerやUIへAWS資格情報を渡さない。`AWS_SESSION_TOKEN`を伴う一時資格情報も標準経路で扱う。[Node credentials](https://docs.aws.amazon.com/sdk-for-javascript/v3/developer-guide/setting-credentials-node.html)

versioningなしならDeleteObjectは実体を削除する。versioningありでは通常delete markerの追加なので、完全削除は各versionの`VersionId`を指定する必要がある。[DeleteObject](https://docs.aws.amazon.com/AmazonS3/latest/API/API_DeleteObject.html)

## Supabase: service専用RPCと権限

新規functionは既定でPUBLICから実行可能。support専用RPCは同一migration transaction内でsignatureを指定して制限する。

```sql
revoke execute on function public.support_reserve_usage(uuid, text) from public, anon, authenticated;
grant execute on function public.support_reserve_usage(uuid, text) to service_role;
```

backendのservice専用clientで呼ぶ場合も本人・運営の認可はbackendで必須。`SECURITY INVOKER`が既定かつ推奨。`SECURITY DEFINER`が必要なら`SET search_path = ''`と全参照のschema修飾・狭いexecute権限を使う。[functionsとprivileges](https://supabase.com/docs/guides/database/functions)

公式RLS指針は**SECURITY DEFINERをexposed schemaへ置かない**としている。public RPCが必要ならservice-onlyのSECURITY INVOKER入口と、非公開schemaの狭いSECURITY DEFINER内部関数に分けるか、backendの直接DB接続で非公開関数を呼ぶ。RLSだけでfunction実行を制限できると扱わない。[RLS指針](https://supabase.com/docs/guides/database/postgres/row-level-security)、[非公開helper関数](https://supabase.com/kb/troubleshooting/do-i-need-to-expose-security-definer-functions-in-row-level-security-policies-iI0uOw)
