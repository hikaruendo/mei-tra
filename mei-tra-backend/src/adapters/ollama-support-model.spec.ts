import { ConfigService } from '@nestjs/config';
import { OllamaSupportModel } from './ollama-support-model';

const input = {
  locale: 'en' as const,
  system: 'feedback',
  messages: [{ role: 'user' as const, content: 'COM feels weak.' }],
};
describe('local support model approval', () => {
  afterEach(() => jest.restoreAllMocks());
  it.each([
    {},
    { SUPPORT_PUBLIC_LOCAL_URL: 'http://127.0.0.1:11434' },
    { SUPPORT_LOCAL_APPROVED: 'true' },
  ])(
    'does not send messages without both endpoint and approval: %j',
    async (config) => {
      const fetcher = jest.spyOn(global, 'fetch');
      const model = new OllamaSupportModel(new ConfigService(config));
      expect(model.configured).toBe(false);
      await expect(
        model.generate(input, new AbortController().signal),
      ).rejects.toThrow('local_not_approved');
      expect(fetcher).not.toHaveBeenCalled();
    },
  );

  it('uses the approved endpoint and configured model with bounded nonstreaming output', async () => {
    const fetcher = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        message: {
          content: JSON.stringify({
            answer: 'What did the COM do?',
            summary: 'COM feels weak; situation not yet specified.',
            references: [],
          }),
        },
        prompt_eval_count: 20,
        eval_count: 10,
        done_reason: 'stop',
      }),
    } as Response);
    const model = new OllamaSupportModel(
      new ConfigService({
        SUPPORT_LOCAL_APPROVED: 'true',
        SUPPORT_PUBLIC_LOCAL_URL: 'http://model.internal:11434',
        SUPPORT_LOCAL_MODEL: 'approved-model',
      }),
    );
    expect(model.configured).toBe(true);
    const result = await model.generate(input, new AbortController().signal);
    expect(result.answer).toBe('What did the COM do?');
    const [url, request] = fetcher.mock.calls[0];
    expect(url).toBe('http://model.internal:11434/api/chat');
    expect(JSON.parse(request?.body as string)).toMatchObject({
      model: 'approved-model',
      stream: false,
      think: false,
      options: { num_predict: 1200 },
    });
  });
});
