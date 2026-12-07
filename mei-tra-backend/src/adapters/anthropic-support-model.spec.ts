import { ConfigService } from '@nestjs/config';
import { AnthropicSupportModel } from './anthropic-support-model';

describe('anthropic-support-model', () => {
  afterEach(() => jest.restoreAllMocks());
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
});
