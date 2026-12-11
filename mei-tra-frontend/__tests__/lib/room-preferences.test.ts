import { defaultPointsToWin, parsePointsToWinInput } from '@meitra/game-client/room-preferences';

it('登録済みの値を使い、ゲストと未設定は17点にする', () => {
  expect(defaultPointsToWin(20)).toBe(20);
  expect(defaultPointsToWin(20, true)).toBe(17);
  expect(defaultPointsToWin(undefined)).toBe(17);
  expect(defaultPointsToWin(0)).toBe(17);
});
it.each(['', '0', '-1', '1.5', '5.0', '1e2', '1000', 'abc', ' 5 '])('不正な入力を変換せず拒否する: %s', value => {
  expect(parsePointsToWinInput(value)).toBeNull();
});
it.each([['1', 1], ['20', 20], ['999', 999]])('整数 %s を受け付ける', (value, expected) => {
  expect(parsePointsToWinInput(String(value))).toBe(expected);
});
