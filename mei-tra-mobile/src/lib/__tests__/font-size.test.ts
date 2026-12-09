import { FONT_SIZE_PRESET_ORDER, normalizeFontSizePreset } from '@meitra/game-client/font-size';

it('表示する選択肢は標準と特大だけ', () => {
  expect(FONT_SIZE_PRESET_ORDER).toEqual(['standard', 'xlarge']);
});
it.each(['large', 'xlarge', 'xxlarge'])('保存された%sを特大として復元する', (value) => {
  expect(normalizeFontSizePreset(value)).toBe('xlarge');
});
it.each([undefined, null, '', 'invalid', 'standard'])('未設定や不正値は標準にする: %s', (value) => {
  expect(normalizeFontSizePreset(value)).toBe('standard');
});
