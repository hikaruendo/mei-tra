import React, { useEffect } from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { useModalDismissGate } from '../useModalDismissGate.ios';
import type { GameModalVisibility } from '@/types/game-modal';

const closed: GameModalVisibility = { options: false, chat: false, history: false, chombo: false };
function Capture({ visible, onValue }: { visible: GameModalVisibility; onValue: (value: ReturnType<typeof useModalDismissGate>) => void }) {
  const value = useModalDismissGate(visible);
  useEffect(() => onValue(value), [value, onValue]);
  return null;
}
it('iOSで先行モーダルを閉じた後も、終了通知までは新しい提示を待つ', async () => {
  let value!: ReturnType<typeof useModalDismissGate>;
  const onValue = (next: typeof value) => { value = next; };
  let tree!: { update: (element: React.ReactElement) => void; unmount: () => void };
  await act(async () => { tree = TestRenderer.create(<Capture visible={{ ...closed, chat: true }} onValue={onValue} />) as unknown as typeof tree; });
  expect(value.blocked).toBe(true);
  await act(async () => tree.update(<Capture visible={closed} onValue={onValue} />));
  expect(value.blocked).toBe(true);
  await act(async () => value.onDismiss('chat'));
  expect(value.blocked).toBe(false);
  await act(async () => tree.unmount());
});
it('複数の終了通知をそれぞれ確認する', async () => {
  let value!: ReturnType<typeof useModalDismissGate>;
  const onValue = (next: typeof value) => { value = next; };
  let tree!: { update: (element: React.ReactElement) => void; unmount: () => void };
  await act(async () => { tree = TestRenderer.create(<Capture visible={{ ...closed, options: true, history: true }} onValue={onValue} />) as unknown as typeof tree; });
  await act(async () => tree.update(<Capture visible={closed} onValue={onValue} />));
  await act(async () => value.onDismiss('options'));
  expect(value.blocked).toBe(true);
  await act(async () => value.onDismiss('history'));
  expect(value.blocked).toBe(false);
  await act(async () => tree.unmount());
});
it('判定モーダルが閉じ終わるまで、勝敗結果の提示を待つ', async () => {
  let value!: ReturnType<typeof useModalDismissGate>;
  const onValue = (next: typeof value) => { value = next; };
  let tree!: { unmount: () => void };
  await act(async () => { tree = TestRenderer.create(<Capture visible={{}} onValue={onValue} />) as unknown as typeof tree; });
  expect(value.blocked).toBe(false);
  await act(async () => value.onPresent('ruling'));
  expect(value.blocked).toBe(true);
  await act(async () => value.onDismiss('ruling'));
  expect(value.blocked).toBe(false);
  await act(async () => tree.unmount());
});
