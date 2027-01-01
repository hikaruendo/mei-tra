import { CHOMBO_CONFIRMATION_DELAY_MS } from '@meitra/game-client/chombo-confirmation';
import { act, fireEvent, render, screen } from '@testing-library/react';
import type React from 'react';
import { asSeatId } from '@contracts/ids';
import { GameTable } from '@/components/game/GameTable';
import type { GameActions, Player, TeamScores } from '@/types/game.types';

type MockPlayerHandProps = {
  player: Player;
  hasActedInBlow?: boolean;
  revealedHand?: string[];
};
const mockPlayerHand = jest.fn<void, [MockPlayerHandProps]>();

jest.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
}));

jest.mock('@/hooks/usePreloadCards', () => ({
  usePreloadCards: jest.fn(),
}));

jest.mock('@/lib/utils/tableOrder', () => ({
  getSeatOrderWithSelfBottom: (players: Player[]) => players,
}));

jest.mock('@/components/game/GameInfo', () => ({
  GameInfo: ({ tally, center }: { tally?: React.ReactNode; center?: React.ReactNode }) => (
    <div>game info{tally}{center}</div>
  ),
}));

jest.mock('@/components/game/GameDock', () => ({
  GameDock: () => <div>game dock</div>,
}));

jest.mock('@/components/game/PlayerHand', () => ({
  PlayerHand: (props: MockPlayerHandProps) => {
    mockPlayerHand(props);
    return <div>player hand</div>;
  },
}));

jest.mock('@/components/game/GameField', () => ({
  GameField: () => <div>game field</div>,
}));

jest.mock('@/components/game/GameControls', () => ({
  GameControls: ({ renderBlowControls }: { renderBlowControls: () => React.ReactNode }) => (
    <div>{renderBlowControls()}</div>
  ),
}));

jest.mock('@/components/game/BlowControls', () => ({
  BlowControls: () => <button type="button">Declare</button>,
}));

jest.mock('@/components/game/BlowSpectatorPanel', () => ({
  BlowSpectatorPanel: () => <div>spectator bid progress</div>,
}));

const players: Player[] = [
  {
    socketId: 'player-1',
    seatId: 'player-1',
    name: 'Player 1',
    team: 0,
    handCount: 0,
  },
  {
    socketId: 'player-2',
    seatId: 'player-2',
    name: 'Player 2',
    team: 1,
    handCount: 0,
  },
];

const teamScores: TeamScores = {
  0: { deal: 0, blow: 0, play: 0, total: 0 },
  1: { deal: 0, blow: 0, play: 0, total: 0 },
};

const gameActions: GameActions = {
  confirmRoundResults: jest.fn(),
  selectNegri: jest.fn(),
  playCard: jest.fn(),
  declareBlow: jest.fn(),
  passBlow: jest.fn(),
  selectBaseSuit: jest.fn(),
  revealBrokenHand: jest.fn(),
};

describe('GameTable trick tally', () => {
  const completedFields = [0, 1, 0].map((winnerTeam) => ({
    cards: [],
    winnerSeatId: `player-${winnerTeam + 1}`,
    winnerTeam: winnerTeam as Player['team'],
    dealerSeatId: 'player-1',
  }));
  const tally = () => screen.queryAllByRole('img').map((chip) => chip.getAttribute('aria-label'));

  it.each(['play', 'round-end'] as const)('counts each team once in %s, spectating too', (gamePhase) => {
    const { unmount } = renderGameTable({ gamePhase, completedFields });
    expect(tally()).toEqual(['teamRed 2 unit', 'teamBlack 1 unit']);
    unmount();

    renderGameTable({ gamePhase, completedFields, isSpectator: true });
    expect(tally()).toEqual(['teamRed 2 unit', 'teamBlack 1 unit']);
  });

  it('shows no tally while bidding', () => {
    renderGameTable({ gamePhase: 'blow' });
    expect(tally()).toEqual([]);
  });
});

describe('GameTable round results', () => {
  it('shows the server-provided scoring breakdown', () => {
    renderGameTable({
      gamePhase: 'round-end',
      roundSettlement: {
        roundNumber: 2,
        kind: 'play',
        declaringTeam: 0,
        declaredPairs: 6,
        playedFieldsWon: 7,
        awardedUnplayedFields: 0,
        wonFields: 7,
        calculatedPoints: 1.5,
        awardedTeam: 0,
        pointsAwarded: 1.5,
      },
    });
    expect(screen.getByRole('region', { name: 'title' })).toBeInTheDocument();
    expect(screen.getByText('successFormula')).toBeInTheDocument();
  });

  it('lets only the host continue after a round ends', () => {
    const confirmRoundResults = jest.fn();
    renderGameTable({
      gamePhase: 'round-end',
      isHost: true,
      gameActions: { ...gameActions, confirmRoundResults },
    });

    fireEvent.click(screen.getByRole('button', { name: 'game.continueNextRound' }));
    expect(confirmRoundResults).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('game field')).not.toBeInTheDocument();
  });

  it('チョンボ確認のOKはホストだけが押せる', () => {
    jest.useFakeTimers();
    HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
    HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
    const confirmRoundResults = jest.fn();
    const props = { gamePhase: 'round-end' as const, isHost: true, gameActions: { ...gameActions, confirmRoundResults },
      roundSettlement: { roundNumber: 1, kind: 'chombo-correct' as const, awardedTeam: 1 as const, pointsAwarded: 5, scorePending: true } };
    const { unmount } = renderGameTable(props);
    act(() => jest.advanceTimersByTime(CHOMBO_CONFIRMATION_DELAY_MS));
    fireEvent.click(screen.getByRole('button', { name: 'confirmChombo' }));
    expect(confirmRoundResults).toHaveBeenCalledTimes(1);
    unmount();
    renderGameTable({ ...props, isHost: false });
    act(() => jest.advanceTimersByTime(CHOMBO_CONFIRMATION_DELAY_MS));
    expect(screen.queryByRole('button', { name: 'confirmChombo' })).not.toBeInTheDocument();
    expect(screen.getByText('waitingForRoundHost')).toBeInTheDocument();
    jest.useRealTimers();
  });

  it('shows guests that the host must confirm', () => {
    renderGameTable({ gamePhase: 'round-end', isHost: false });
    expect(screen.getByText('game.waitingForRoundHost')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'game.continueNextRound' })).not.toBeInTheDocument();
  });
});

const renderGameTable = (
  overrides: Partial<React.ComponentProps<typeof GameTable>> = {},
) =>
  render(
    <GameTable
      whoseTurn="player-1"
      gamePhase="blow"
      currentTrump={null}
      currentField={null}
      players={players}
      negriCard={null}
      completedFields={[]}
      revealedAgari={null}
      gameActions={gameActions}
      blowDeclarations={[]}
      blowActionHistory={[]}
      currentHighestDeclaration={null}
      selectedTrump={null}
      setSelectedTrump={jest.fn()}
      numberOfPairs={0}
      setNumberOfPairs={jest.fn()}
      teamScores={teamScores}
      currentSeatId="player-1"
      currentRoomId="room-1"
      pointsToWin={5}
      {...overrides}
    />,
  );

describe('GameTable spectator blow controls', () => {
  it('renders only the read-only blow panel for spectators', () => {
    renderGameTable({ isSpectator: true });

    expect(screen.getByText('spectator bid progress')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Declare' })).not.toBeInTheDocument();
  });

  it('keeps declaration controls available to players', () => {
    renderGameTable();

    expect(screen.queryByText('spectator bid progress')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Declare' })).toBeInTheDocument();
  });
});

describe('GameTable while watching', () => {
  it.each(['blow', 'play'] as const)('leaves joining to the room list during %s', (gamePhase) => {
    renderGameTable({ gamePhase, isSpectator: true });
    expect(screen.queryByRole('button', { name: 'room.join' })).not.toBeInTheDocument();
  });
});

describe('GameTable broken hand action', () => {
  it('tells each hand whether its player has already bid or passed', () => {
    mockPlayerHand.mockClear();

    renderGameTable({
      players: [
        ...players,
        {
          socketId: 'player-3',
          seatId: 'player-3',
          name: 'Player 3',
          team: 0,
          handCount: 0,
          isPasser: true,
        },
        {
          socketId: 'player-4',
          seatId: 'player-4',
          name: 'Player 4',
          team: 1,
          handCount: 0,
        },
      ],
      blowDeclarations: [
        {
          seatId: asSeatId('player-2'),
          trumpType: 'herz',
          numberOfPairs: 6,
          timestamp: 1,
        },
      ],
      blowActionHistory: [
        { type: 'pass', seatId: asSeatId('player-4'), timestamp: 2 },
      ],
    });

    const hasActedBySeat = Object.fromEntries(
      mockPlayerHand.mock.calls.map(([props]) => [
        props.player.seatId,
        props.hasActedInBlow,
      ]),
    );
    expect(hasActedBySeat).toEqual({
      'player-1': false,
      'player-2': true,
      'player-3': true,
      'player-4': true,
    });
  });
});

describe('GameTable revealed hands', () => {
  it('hands each seat its revealed cards', () => {
    mockPlayerHand.mockClear();

    renderGameTable({ revealedHands: { 'player-2': ['A♠', 'K♠'] } });

    const revealedBySeat = Object.fromEntries(
      mockPlayerHand.mock.calls.map(([props]) => [
        props.player.seatId,
        props.revealedHand,
      ]),
    );
    expect(revealedBySeat).toEqual({
      'player-1': undefined,
      'player-2': ['A♠', 'K♠'],
    });
  });
});
