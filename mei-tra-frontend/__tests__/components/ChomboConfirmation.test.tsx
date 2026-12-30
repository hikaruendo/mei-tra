import { StrictMode } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { asSeatId } from '@meitra/contracts/ids';
import type { RoundSettlement } from '@contracts/game';
import { ChomboConfirmation } from '@/components/game/ChomboConfirmation';
import { CHOMBO_CONFIRMATION_DELAY_MS } from '@meitra/game-client/chombo-confirmation';
import ja from '@/messages/ja.json';

jest.mock('next-intl', () => ({ useTranslations: (namespace: string) => (key: string, values: Record<string, unknown> = {}) => {
  const keys = `${namespace}.${key}`.split('.');
  const value = keys.reduce<unknown>((node, part) => (node as Record<string, unknown>)[part], ja);
  return String(value).replace(/\{(\w+)\}/g, (_, name: string) => String(values[name]));
} }));
const settlement: RoundSettlement = { roundNumber: 1, kind: 'chombo-correct', awardedTeam: 1, pointsAwarded: 5, scorePending: true, chomboReport: { reporterSeatId: asSeatId('reporter'), violatorSeatId: asSeatId('target'), violationType: 'negri-forget' } };
const players = [{ seatId: 'reporter', name: 'あかり' }, { seatId: 'target', name: 'ひかる' }];
const defaults = { players, scope: 'room', phase: 'round-end', settlement, canConfirm: true, onConfirm: jest.fn(), onCue: jest.fn() };
beforeEach(() => {
  jest.useFakeTimers(); jest.clearAllMocks();
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
});
afterEach(() => jest.useRealTimers());

it('全員に判定を提示し、ホストだけが確定できる', () => {
  const { rerender } = render(<StrictMode><ChomboConfirmation {...defaults} /></StrictMode>);
  expect(defaults.onCue).not.toHaveBeenCalled();
  expect(screen.getByTestId('chombo-claim')).toBeVisible();
  expect(screen.getByTestId('chombo-claim-violation')).toHaveTextContent('ネグリ忘れ');
  expect(screen.queryByTestId('chombo-claim-details')).not.toBeInTheDocument();
  expect(screen.queryByText(/あかり|ひかる/)).not.toBeInTheDocument();
  expect(screen.queryByTestId('chombo-verdict')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'OK' })).not.toBeInTheDocument();
  act(() => jest.advanceTimersByTime(CHOMBO_CONFIRMATION_DELAY_MS));
  expect(defaults.onCue).toHaveBeenCalledTimes(1);
  expect(screen.getByTestId('chombo-claim-details')).toHaveTextContent('あかりが、ひかるの 「ネグリ忘れ」を指摘しました。');
  expect(screen.getByRole('dialog')).toBeVisible();
  expect(screen.getByTestId('chombo-verdict')).toHaveTextContent('チョンボの指摘は正しいです');
  expect(screen.getByTestId('round-score-line')).toHaveTextContent('確認後に黒へ5点を加算');
  expect(screen.getByTestId('pending-score-notice')).toHaveTextContent('ホストがOKを押すと得点を反映して進みます。');
  fireEvent.click(screen.getByRole('button', { name: 'OK' }));
  expect(defaults.onConfirm).toHaveBeenCalledTimes(1);
  rerender(<StrictMode><ChomboConfirmation {...defaults} settlement={{ ...settlement }} canConfirm={false} /></StrictMode>);
  expect(defaults.onCue).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('button', { name: 'OK' })).not.toBeInTheDocument();
  expect(screen.getByText('ホストの確認を待っています')).toBeVisible();
  expect(screen.getByTestId('chombo-verdict')).toBeVisible();
});
it('誤った指摘も表示し、確定後はモーダルを閉じる', () => {
  const { rerender } = render(<ChomboConfirmation {...defaults} settlement={{ ...settlement, kind: 'chombo-incorrect' }} />);
  act(() => jest.runAllTimers());
  expect(screen.getByTestId('chombo-verdict')).toHaveTextContent('チョンボの指摘は誤りです');
  rerender(<ChomboConfirmation {...defaults} phase="blow" settlement={null} />);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it.each(['chombo-correct', 'chombo-incorrect'] as const)('判定前は%sの正誤と加点先を表示しない', (kind) => {
  render(<ChomboConfirmation {...defaults} settlement={{ ...settlement, kind }} />);
  expect(screen.getByText('チョンボの指摘！')).toBeVisible();
  expect(screen.queryByTestId('chombo-verdict')).not.toBeInTheDocument();
  expect(screen.queryByTestId('round-score-line')).not.toBeInTheDocument();
  act(() => jest.advanceTimersByTime(CHOMBO_CONFIRMATION_DELAY_MS - 1));
  expect(screen.queryByTestId('chombo-verdict')).not.toBeInTheDocument();
  expect(screen.queryByTestId('chombo-claim-details')).not.toBeInTheDocument();
  act(() => jest.advanceTimersByTime(1));
  expect(screen.getByTestId('chombo-verdict')).toBeVisible();
});

it('詳細を持たない結果では指摘者を推測しない', () => {
  render(<ChomboConfirmation {...defaults} settlement={{ ...settlement, chomboReport: undefined }} />);
  expect(screen.queryByTestId('chombo-claim-details')).not.toBeInTheDocument();
});

it.each([
  ['negri-forget', 'ネグリ忘れ'],
  ['wrong-suit', '出し方の違反'],
  ['four-jack', '4ジャック'],
  ['last-tanzen', '最後タンツェン'],
] as const)('指摘の正誤によらず%sの指摘者・対象者・種類を示す', (violationType, label) => {
  render(<ChomboConfirmation {...defaults} canConfirm={false} settlement={{ ...settlement, kind: 'chombo-incorrect', chomboReport: { ...settlement.chomboReport!, violationType } }} />);
  expect(screen.getByTestId('chombo-claim-violation')).toHaveTextContent(label);
  expect(screen.queryByTestId('chombo-claim-details')).not.toBeInTheDocument();
  act(() => jest.advanceTimersByTime(CHOMBO_CONFIRMATION_DELAY_MS));
  expect(screen.getByTestId('chombo-claim-details')).toHaveTextContent(`あかりが、ひかるの 「${label}」を指摘しました。`);
});
it('参加者が見つからない時は別の席の名前を使わない', () => {
  render(<ChomboConfirmation {...defaults} players={[]} />);
  expect(screen.queryByTestId('chombo-claim-details')).not.toBeInTheDocument();
  act(() => jest.advanceTimersByTime(CHOMBO_CONFIRMATION_DELAY_MS));
  expect(screen.getByTestId('chombo-claim-details')).toHaveTextContent('不明なプレイヤーが、不明なプレイヤーの 「ネグリ忘れ」を指摘しました。');
});

it('指摘後に席の表示名が変わっても指摘時点の名前を保持する', () => {
  render(<ChomboConfirmation {...defaults} players={players.map(player => ({ ...player, name: 'COM' }))} settlement={{ ...settlement, chomboReport: { ...settlement.chomboReport!, reporterName: 'あかり', violatorName: 'ひかる' } }} />);
  expect(screen.queryByTestId('chombo-claim-details')).not.toBeInTheDocument();
  act(() => jest.advanceTimersByTime(CHOMBO_CONFIRMATION_DELAY_MS));
  expect(screen.getByTestId('chombo-claim-details')).toHaveTextContent('あかりが、ひかるの 「ネグリ忘れ」を指摘しました。');
});
