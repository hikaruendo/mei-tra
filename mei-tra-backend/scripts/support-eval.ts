// Run on the operator's Mac. Session token arrives on stdin, never an argument or file.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import {
  SUPPORT_GENERATION_VERSION,
  OllamaSupportModel,
} from '../src/support/support-model';
import type { EvaluationDocument } from '../src/types/support.types';
async function main() {
  const token = readFileSync(0, 'utf8').trim();
  if (!token) throw new Error('Session token required on stdin');
  const base =
    process.env.SUPPORT_BACKEND_URL || 'http://127.0.0.1:3333/api/support';
  const url = new URL(base);
  if (
    url.protocol !== 'https:' &&
    !['localhost', '127.0.0.1'].includes(url.hostname)
  )
    throw new Error('Use HTTPS');
  const id = process.argv[2];
  if (!/^[a-f0-9-]{36}$/i.test(id || ''))
    throw new Error('Pass the evaluation id');
  const request = async (path: string, body?: unknown) => {
    const response = await fetch(base + path, {
      method: body ? 'POST' : 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) throw new Error(`Support HTTP ${response.status}`);
    return response.json() as Promise<unknown>;
  };
  const document = (await request(
    `/admin/evaluations/${id}`,
  )) as EvaluationDocument;
  if (
    document.schemaVersion !== 1 ||
    document.generationVersion !== SUPPORT_GENERATION_VERSION ||
    !document.input ||
    !document.knowledgeHash
  )
    throw new Error('Invalid comparison input');
  const model = new OllamaSupportModel();
  const before = await model.digest(AbortSignal.timeout(5000));
  const start = Date.now();
  const result = await model.generate(
    document.input,
    AbortSignal.timeout(20000),
  );
  const elapsedMs = Date.now() - start;
  const after = await model.digest(AbortSignal.timeout(5000));
  if (before !== after) throw new Error('Model changed during comparison');
  const saved = await request(`/admin/evaluations/${id}/results`, {
    inputHash: createHash('sha256')
      .update(JSON.stringify(document))
      .digest('hex'),
    model: model.model,
    digest: before,
    answer: result.answer,
    summary: result.summary,
    references: result.references,
    inputTokens: result.inputTokens,
    outputTokens: result.outputTokens,
    runKind: process.env.SUPPORT_LOCAL_RUN_KIND || 'unspecified',
    elapsedMs,
  });
  if (process.env.SUPPORT_COMPARE_API === 'true')
    await request(`/admin/evaluations/${id}/api`, {});
  // Only opaque receipt metadata is printed. No conversation/model text, prompts or tokens.
  console.log(
    JSON.stringify({ saved, elapsedMs, model: model.model, digest: before }),
  );
}
void main().catch(() => {
  console.error(
    'Comparison failed. Check the operator inbox and local runtime; no data was written to a local file.',
  );
  process.exitCode = 1;
});
