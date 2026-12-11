import { act, fireEvent, render, screen } from '@testing-library/react';
import { asSeatId } from '@contracts/ids';
import { GAME_RESULT_REVEAL_MS, type GameResultSnapshot } from '@meitra/game-client/game-result';

import { GameResultExperience } from '@/components/game/GameResultExperience';

jest.mock('next-intl', () => ({
  useTranslations: () => (key: string, params?: Record<string, unknown>) =>
    key === 'spectatorVictory' ? `${String(params?.team)} team wins` : key,
}));

const result: GameResultSnapshot = {
  token: 1,
  winningTeam: 0,
  viewerRole: 'winner',
  teamNames: { 0: 'Sun', 1: 'Moon' },
  teams: [
    { team: 0, total: 5, members: [{ seatId: asSeatId('a'), name: 'Alice', initial: 'A', isCOM: false }] },
    { team: 1, total: 3, members: [{ seatId: asSeatId('b'), name: 'Bob', initial: 'B', isCOM: false }] },
  ],
};

const mockReducedMotion = (matches: boolean) => {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: jest.fn(() => ({ matches, media: '', addEventListener: jest.fn(), removeEventListener: jest.fn() })),
  });
};

describe('GameResultExperience', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockReducedMotion(false);
  });
  afterEach(() => jest.useRealTimers());

  it.each([0, 1] as const)('勝者がチーム%sでも勝利・敗北・観戦に合うチーム名を演出する', (winningTeam) => {
    const winning = result.teams.find(team => team.team === winningTeam)!;
    const losing = result.teams.find(team => team.team !== winningTeam)!;
    for (const viewerRole of ['winner', 'loser', 'spectator'] as const) {
      const snapshot = { ...result, winningTeam, viewerRole, teams: [winning, losing] as GameResultSnapshot['teams'] };
      const displayedTeam = viewerRole === 'loser' ? losing.team : winning.team;
      const otherTeam = displayedTeam === 0 ? 1 : 0;
      const { unmount } = render(<GameResultExperience result={snapshot} onClose={jest.fn()} />);
      expect(screen.getByText(result.teamNames![displayedTeam]!)).toBeInTheDocument();
      expect(screen.queryByText(result.teamNames![otherTeam]!)).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('dialog'));
      expect(screen.getByRole('heading', { level: 2, name: 'Sun' })).toBeInTheDocument();
      expect(screen.getByRole('heading', { level: 2, name: 'Moon' })).toBeInTheDocument();
      unmount();
    }
  });

  it('keeps the reveal visible for 4 seconds before showing the result', () => {
    render(<GameResultExperience result={result} onClose={jest.fn()} />);
    expect(screen.getByText('victory')).toBeInTheDocument();
    expect(screen.queryByText('finalResult')).not.toBeInTheDocument();
    act(() => jest.advanceTimersByTime(GAME_RESULT_REVEAL_MS - 1));
    expect(screen.getByText('victory')).toBeInTheDocument();
    expect(screen.queryByText('finalResult')).not.toBeInTheDocument();
    act(() => jest.advanceTimersByTime(1));
    expect(screen.getByText('finalResult')).toBeInTheDocument();
    expect(screen.getByText('Alice')).toBeInTheDocument();
    expect(screen.getByText('Bob')).toBeInTheDocument();
  });

  it('skips on tap and closes only from the room-list button', () => {
    const onClose = jest.fn();
    render(<GameResultExperience result={result} onClose={onClose} />);
    fireEvent.click(screen.getByRole('dialog'));
    expect(screen.getByText('finalResult')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'toRooms' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('shows the static result immediately when reduced motion is enabled', () => {
    mockReducedMotion(true);
    render(<GameResultExperience result={result} onClose={jest.fn()} />);
    expect(screen.getByText('finalResult')).toBeInTheDocument();
  });

  it('keeps keyboard focus inside the result dialog and restores it on unmount', () => {
    const trigger = document.createElement('button');
    document.body.appendChild(trigger);
    trigger.focus();
    const { unmount } = render(
      <GameResultExperience
        result={result}
        onClose={jest.fn()}
        onRegister={jest.fn()}
      />,
    );
    const dialog = screen.getByRole('dialog');
    fireEvent.click(dialog);

    const register = screen.getByRole('button', {
      name: 'gameOver.guestPromptCta',
    });
    const close = screen.getByRole('button', { name: 'toRooms' });

    fireEvent.keyDown(dialog, { key: 'Tab' });
    expect(register).toHaveFocus();
    close.focus();
    fireEvent.keyDown(dialog, { key: 'Tab' });
    expect(register).toHaveFocus();
    register.focus();
    fireEvent.keyDown(dialog, { key: 'Tab', shiftKey: true });
    expect(close).toHaveFocus();

    unmount();
    expect(trigger).toHaveFocus();
    trigger.remove();
  });
  it('starts one rematch at a time and permits retry after a failed acknowledgement', async () => {
    mockReducedMotion(true);
    let complete!: (success: boolean) => void;
    const onRematch = jest.fn(() => new Promise<boolean>(resolve => { complete = resolve; }));
    render(<GameResultExperience result={result} onClose={jest.fn()} onRematch={onRematch} />);
    fireEvent.click(screen.getByRole('button', { name: 'rematch' }));
    expect(screen.getByRole('button', { name: 'startingRematch' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'toRooms' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'startingRematch' }));
    expect(onRematch).toHaveBeenCalledTimes(1);
    await act(async () => complete(false));
    expect(screen.getByRole('alert')).toHaveTextContent('rematchFailed');
    fireEvent.click(screen.getByRole('button', { name: 'rematch' }));
    expect(onRematch).toHaveBeenCalledTimes(2);
    await act(async () => complete(true));
  });

  it('prepares teams without starting and disables other actions while pending', async () => {
    mockReducedMotion(true);
    let finish!: (success: boolean) => void;
    const prepare = jest.fn(() => new Promise<boolean>(resolve => { finish = resolve; }));
    const start = jest.fn();
    render(<GameResultExperience result={result} onClose={jest.fn()} onRematch={start} onPrepareRematch={prepare} />);
    fireEvent.click(screen.getByRole('button', { name: 'prepareRematch' }));
    expect(prepare).toHaveBeenCalledTimes(1);
    expect(start).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'rematch' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'preparingRematch' }));
    expect(prepare).toHaveBeenCalledTimes(1);
    await act(async () => finish(false));
    expect(screen.getByRole('alert')).toHaveTextContent('rematchFailed');
  });

  it('shows the host wait message without a start control for other seated players', () => {
    mockReducedMotion(true);
    render(<GameResultExperience result={result} onClose={jest.fn()} waitingForHost />);
    expect(screen.getByRole('status')).toHaveTextContent('waitingForHost');
    expect(screen.queryByRole('button', { name: 'rematch' })).not.toBeInTheDocument();
  });

});
