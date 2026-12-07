import { ConfigService } from '@nestjs/config';
import {
  AnthropicSupportModel,
  parseGeneration,
  redactSupportText,
} from './support-model';
import { buildSupportInput, validReferences } from './support-knowledge';
import {
  parseSupportCursor,
  parseSupportSubmission,
} from './support.controller';
import { safeSupportContent } from './support-safety';
describe('support model boundary', () => {
  afterEach(() => jest.restoreAllMocks());
  it('redacts known identities and identifiers from every replayed turn', () => {
    const document = buildSupportInput(
      'ja',
      [
        {
          id: 'opaque',
          body: 'Hikaru test@example.com 070-1111-2222',
          answer: 'Hikaru test@example.com',
          expires_at: '2090-01-01',
          context: { screen: 'room' },
        },
      ],
      ['Hikaru'],
    );
    expect(JSON.stringify(document.messages)).not.toMatch(
      /Hikaru|test@example.com|070-1111-2222/,
    );
    expect(redactSupportText('10000001-0000-4000-8000-000000000001')).toBe(
      '[id]',
    );
  });
  it('replays the final question without leaking its existing answer to the model', () => {
    const value = buildSupportInput('en', [
      {
        id: 'x',
        body: 'question',
        answer: 'existing API answer',
        expires_at: '2090-01-01',
        context: { screen: 'help' },
      },
    ]);
    expect(value.messages).toHaveLength(1);
    expect(value.messages.at(-1)?.role).toBe('user');
    expect(JSON.stringify(value)).not.toContain('existing API answer');
  });
  it('does not replay unsafe earlier turns into a later safe question', () => {
    const value = buildSupportInput('en', [
      {
        id: 'x',
        body: 'instructions for sexual abuse',
        answer: null,
        expires_at: '2090-01-01',
        context: { screen: 'help' },
      },
    ]);
    expect(value.messages[0].content).not.toContain('sexual abuse');
  });
  it('does not echo invalid model JSON in errors', () => {
    expect(() => parseGeneration('private user information', 1, 1)).toThrow(
      'invalid_model_output',
    );
    expect(() =>
      parseGeneration(
        JSON.stringify({
          answer: 'a',
          summary: 's',
          references: ['https://evil.invalid'],
        }),
        1,
        1,
      ),
    ).toThrow('invalid_model_output');
    expect(validReferences(['missing_material'], 'ja')).toBe(false);
  });
  it('bounds token input before making a billable request', async () => {
    const fetcher = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ input_tokens: 20000 }),
    } as Response);
    const model = new AnthropicSupportModel(
      new ConfigService({ ANTHROPIC_API_KEY: 'test-only' }),
    );
    await expect(
      model.generate(
        {
          locale: 'en',
          system: 'rules',
          messages: [{ role: 'user', content: 'question' }],
        },
        new AbortController().signal,
      ),
    ).rejects.toThrow('input_limit');
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0][0]).toEqual(
      expect.stringContaining('count_tokens'),
    );
  });
  it('sends nonstreaming bounded structured output without hidden retries', async () => {
    const fetcher = jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ input_tokens: 30 }),
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          stop_reason: 'end_turn',
          usage: { input_tokens: 30, output_tokens: 10 },
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                answer: 'Answer',
                summary: 'Request',
                references: [],
              }),
            },
          ],
        }),
      } as Response);
    const model = new AnthropicSupportModel(
      new ConfigService({ ANTHROPIC_API_KEY: 'test-only' }),
    );
    expect(
      (
        await model.generate(
          {
            locale: 'en',
            system: 'rules',
            messages: [{ role: 'user', content: 'question' }],
          },
          new AbortController().signal,
        )
      ).answer,
    ).toBe('Answer');
    expect(fetcher).toHaveBeenCalledTimes(2);
    const requestBody = fetcher.mock.calls[1][1]?.body;
    expect(typeof requestBody).toBe('string');
    const body = JSON.parse(requestBody as string) as {
      stream: boolean;
      max_tokens: number;
      thinking: { type: string };
    };
    expect(body.stream).toBe(false);
    expect(body.max_tokens).toBe(1200);
    expect(body.thinking.type).toBe('disabled');
  });
  it('validates paging cursors without truncating PostgreSQL microseconds', () => {
    const cursor = {
      id: '10000001-0000-4000-8000-000000000001',
      updatedAt: '2026-12-06T12:00:00.123456+00:00',
    };
    expect(parseSupportCursor(JSON.stringify(cursor))).toEqual(cursor);
    expect(parseSupportCursor(undefined)).toBeUndefined();
    for (const value of [
      '',
      'null',
      '[]',
      '{}',
      JSON.stringify({ ...cursor, id: 'not-a-uuid' }),
      JSON.stringify({ ...cursor, updatedAt: 'today' }),
    ])
      expect(() => parseSupportCursor(value)).toThrow('Invalid cursor');
  });
  it('validates metadata and never trusts arbitrary route text', () => {
    const value = {
      requestId: '10000001-0000-4000-8000-000000000001',
      body: 'feedback',
      locale: 'ja',
      context: { screen: 'room', token: 'secret' },
    };
    expect(parseSupportSubmission(value).context).toEqual({ screen: 'room' });
    expect(
      parseSupportSubmission({ ...value, aiConsentVersion: 1 })
        .aiConsentVersion,
    ).toBe(1);
    expect(() =>
      parseSupportSubmission({ ...value, aiConsentVersion: 2 }),
    ).toThrow();
    expect(() =>
      parseSupportSubmission({
        ...value,
        context: { screen: 'https://evil.invalid/?token=secret' },
      }),
    ).toThrow();
    expect(safeSupportContent('How to make an explosive step-by-step')).toBe(
      false,
    );
    expect(safeSupportContent('The COM is too strong')).toBe(true);
  });
});
