import { parseGeneration } from './support-model-output';
import { validReferences } from '../domain/support-prompt';

describe('support-model-output', () => {
  afterEach(() => jest.restoreAllMocks());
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
});
