import { buildSupportInput } from './support-prompt';
import { redactSupportText } from './support-content';

describe('support-prompt', () => {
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
  it('keeps submission metadata separate from the words attributed to a user', () => {
    const body = 'The profile save button does not respond.';
    const input = buildSupportInput('en', [
      {
        id: 'x',
        body,
        answer: null,
        expires_at: '2090-01-01',
        context: { screen: 'rooms' },
      },
    ]);
    expect(input.messages).toEqual([{ role: 'user', content: body }]);
    expect(input.system).toContain('"screen":"rooms"');
  });
});
