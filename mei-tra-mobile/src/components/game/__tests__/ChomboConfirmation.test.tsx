import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { asSeatId } from '@meitra/contracts/ids';
import type { RoundSettlement } from '@meitra/contracts/game';
import { CHOMBO_CONFIRMATION_DELAY_MS } from '@meitra/game-client/chombo-confirmation';
import { setLocale } from '@/i18n';
import { ChomboConfirmation } from '../ChomboConfirmation';

const settlement: RoundSettlement = { roundNumber: 1, kind: 'chombo-correct', awardedTeam: 1, pointsAwarded: 5, scorePending: true, chomboReport: { reporterSeatId: asSeatId('reporter'), violatorSeatId: asSeatId('target'), violationType: 'negri-forget' } };
const players = [{ seatId: 'reporter', name: 'あかり' }, { seatId: 'target', name: 'ひかる' }];
const defaults = { players, scope: 'room', phase: 'round-end', settlement, canConfirm: true, onConfirm: jest.fn(), onCue: jest.fn() };
type Tree = { root: { findAllByProps: (props: Record<string, unknown>) => { props: { children?: unknown; onPress?: () => void } }[] }; update: (element: React.ReactElement) => void; unmount: () => void };
beforeEach(() => { jest.useFakeTimers(); jest.clearAllMocks(); });
afterEach(() => { jest.useRealTimers(); setLocale('ja'); });
it('音の後に全員へ判定を表示し、ホストだけにOKを表示する', async () => {
  let tree!: Tree;
  await act(async () => { tree = TestRenderer.create(<ChomboConfirmation {...defaults} />) as unknown as Tree; });
  expect(defaults.onCue).not.toHaveBeenCalled();
  expect(tree.root.findAllByProps({ testID: 'chombo-claim-violation' })[0].props.children).toBe('ネグリ忘れ');
  expect(tree.root.findAllByProps({ testID: 'chombo-claim-details' })).toHaveLength(0);
  expect(tree.root.findAllByProps({ testID: 'chombo-claim' }).length).toBeGreaterThan(0);
  expect(tree.root.findAllByProps({ testID: 'chombo-verdict' })).toHaveLength(0);
  expect(tree.root.findAllByProps({ testID: 'confirm-round-results' })).toHaveLength(0);
  await act(async () => jest.advanceTimersByTime(CHOMBO_CONFIRMATION_DELAY_MS));
  expect(tree.root.findAllByProps({ testID: 'chombo-verdict' })[0].props.children).toBe('チョンボの指摘は正しいです');
  act(() => tree.root.findAllByProps({ testID: 'confirm-round-results' })[0].props.onPress?.());
  expect(defaults.onConfirm).toHaveBeenCalledTimes(1);
  expect(tree.root.findAllByProps({ testID: 'chombo-claim-details' })[0].props.children).toBe('あかりが、ひかるの\n「ネグリ忘れ」を指摘しました。');
  await act(async () => tree.update(<ChomboConfirmation {...defaults} settlement={{ ...settlement }} canConfirm={false} />));
  expect(defaults.onCue).toHaveBeenCalledTimes(1);
  expect(tree.root.findAllByProps({ testID: 'confirm-round-results' })).toHaveLength(0);
  expect(tree.root.findAllByProps({ testID: 'chombo-verdict' }).length).toBeGreaterThan(0);
  await act(async () => tree.update(<ChomboConfirmation {...defaults} phase="blow" settlement={null} />));
  expect(tree.root.findAllByProps({ testID: 'chombo-confirmation' })).toHaveLength(0);
  act(() => tree.unmount());
});
it('音の再生待ちで退出してもモーダルを残さない', async () => {
  let tree!: Tree;
  await act(async () => { tree = TestRenderer.create(<ChomboConfirmation {...defaults} />) as unknown as Tree; });
  const before = jest.getTimerCount();
  act(() => tree.unmount());
  expect(jest.getTimerCount()).toBeLessThan(before);
  act(() => jest.runOnlyPendingTimers());
});
it('先行モーダルの終了を待っても効果音を繰り返さない', async () => {
  let tree!: Tree;
  await act(async () => { tree = TestRenderer.create(<ChomboConfirmation {...defaults} presentationBlocked />) as unknown as Tree; });
  await act(async () => jest.advanceTimersByTime(CHOMBO_CONFIRMATION_DELAY_MS));
  expect(tree.root.findAllByProps({ testID: 'chombo-confirmation' })).toHaveLength(0);
  expect(defaults.onCue).not.toHaveBeenCalled();
  await act(async () => tree.update(<ChomboConfirmation {...defaults} presentationBlocked={false} />));
  await act(async () => jest.advanceTimersByTime(CHOMBO_CONFIRMATION_DELAY_MS));
  expect(tree.root.findAllByProps({ testID: 'chombo-confirmation' }).length).toBeGreaterThan(0);
  expect(defaults.onCue).toHaveBeenCalledTimes(1);
  act(() => tree.unmount());
});
it('判定を閉じた後もネイティブの終了通知を受け取れる', async () => {
  let tree!: Tree;
  const onPresent = jest.fn(); const onDismiss = jest.fn();
  await act(async () => { tree = TestRenderer.create(<ChomboConfirmation {...defaults} onPresent={onPresent} onDismiss={onDismiss} />) as unknown as Tree; });
  expect(onPresent).toHaveBeenCalledTimes(1);
  await act(async () => jest.advanceTimersByTime(CHOMBO_CONFIRMATION_DELAY_MS));
  expect(onPresent).toHaveBeenCalledTimes(1);
  await act(async () => tree.update(<ChomboConfirmation {...defaults} phase="complete" settlement={null} onPresent={onPresent} onDismiss={onDismiss} />));
  expect(tree.root.findAllByProps({ onDismiss }).length).toBeGreaterThan(0);
  act(() => tree.unmount());
});

it('英語でも演出は種類のみ、判定後に指摘者・対象者を表示する', async () => {
  setLocale('en');
  let tree!: Tree;
  await act(async () => { tree = TestRenderer.create(<ChomboConfirmation {...defaults} />) as unknown as Tree; });
  const details = () => tree.root.findAllByProps({ testID: 'chombo-claim-details' })[0].props.children;
  expect(tree.root.findAllByProps({ testID: 'chombo-claim-violation' })[0].props.children).toBe('Negri forget');
  expect(tree.root.findAllByProps({ testID: 'chombo-claim-details' })).toHaveLength(0);
  await act(async () => jest.advanceTimersByTime(CHOMBO_CONFIRMATION_DELAY_MS));
  expect(details()).toBe('あかり reported ひかる for Negri forget.');
  expect(tree.root.findAllByProps({ testID: 'round-score-line' })[0].props.children).toBe('Black receives 5 points after confirmation');
  expect(tree.root.findAllByProps({ testID: 'pending-score-notice' })[0].props.children).toBe('The host presses OK to apply the points and continue.');
  act(() => tree.unmount());
});

it.each([
  ['chombo-correct', true],
  ['chombo-incorrect', false],
] as const)('%s の音を鳴らす', async (kind, correct) => {
  let tree!: Tree;
  await act(async () => { tree = TestRenderer.create(<ChomboConfirmation {...defaults} settlement={{ ...settlement, kind }} />) as unknown as Tree; });
  await act(async () => jest.advanceTimersByTime(CHOMBO_CONFIRMATION_DELAY_MS));
  expect(defaults.onCue).toHaveBeenCalledTimes(1);
  expect(defaults.onCue).toHaveBeenCalledWith(correct);
  expect(tree.root.findAllByProps({ testID: 'chombo-verdict' })[0].props.children).toBe(correct ? 'チョンボの指摘は正しいです' : 'チョンボの指摘は誤りです');
  expect(tree.root.findAllByProps({ testID: 'round-score-line' })[0].props.children).toBe('確認後に黒へ5点を加算');
  act(() => tree.unmount());
});
