import { StrictMode } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { RoundSettlement } from '@contracts/game';
import { ChomboConfirmation } from '@/components/game/ChomboConfirmation';
import { CHOMBO_CONFIRMATION_DELAY_MS } from '@meitra/game-client/chombo-confirmation';
import ja from '@/messages/ja.json';

jest.mock('next-intl', () => ({ useTranslations: (namespace: string) => (key: string, values: Record<string, unknown> = {}) => {
  const keys = `${namespace}.${key}`.split('.');
  const value = keys.reduce<unknown>((node, part) => (node as Record<string, unknown>)[part], ja);
  return String(value).replace(/\{(\w+)\}/g, (_, name: string) => String(values[name]));
} }));
const settlement: RoundSettlement = { roundNumber: 1, kind: 'chombo-correct', awardedTeam: 1, pointsAwarded: 5, scorePending: true };
const defaults = { scope: 'room', phase: 'round-end', settlement, canConfirm: true, onConfirm: jest.fn(), onCue: jest.fn() };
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
  expect(screen.queryByTestId('chombo-verdict')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'OK' })).not.toBeInTheDocument();
  act(() => jest.advanceTimersByTime(CHOMBO_CONFIRMATION_DELAY_MS));
  expect(defaults.onCue).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('dialog')).toBeVisible();
  expect(screen.getByTestId('chombo-verdict')).toHaveTextContent('チョンボの指摘は正しいです');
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
  act(() => jest.advanceTimersByTime(1));
  expect(screen.getByTestId('chombo-verdict')).toBeVisible();
});
