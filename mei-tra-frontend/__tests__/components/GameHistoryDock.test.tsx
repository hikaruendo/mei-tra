import type React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { GameHistoryDock } from '@/components/game/GameHistoryDock';

const mockUseGameHistory = jest.fn();

jest.mock('@/hooks/useGameHistory', () => ({
  useGameHistory: (...args: unknown[]) => mockUseGameHistory(...args),
}));

jest.mock('@/i18n/routing', () => ({
  Link: ({
    children,
    href,
    ...props
  }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

jest.mock('next-intl', () => ({
  useTranslations: () => {
    const labels: Record<string, string> = {
      title: '対局ログ',
      waiting: 'まだログはありません',
      openPage: '詳細表示',
      unavailableDuringGame: '対局中はこの操作を行えません',
      refresh: '更新',
      minimize: '閉じる',
      empty: '表示できる対局ログがありません',
      roundTableRound: 'ラウンド',
      roundTableBlower: '吹き手',
      roundTableBid: '宣言',
      roundTableScore: '得点',
      'actionTypes.card_played': 'カードプレイ',
      'actionTypes.open_failed': 'オープン失敗',
      'actionTypes.player_joined': '入室',
      'actionTypes.player_reconnected': '再接続',
      teamRed: 'チーム赤',
      teamBlack: 'チーム黒',
      roundInProgress: '進行中',
      participant: 'プレイヤー',
      unknownValue: '不明',
      club: 'クラブ',
      startingHand: 'このラウンドの自分の手札',
      redealtHand: '繰り直し後の自分の手札',
      noStartingHand: '手札ログなし',
    };

    return (
      key: string,
      values?: Record<string, number | string>,
    ) => {
      if (key === 'setCount') {
        return `${values?.count ?? 0}組`;
      }

      if (key === 'summaries.card_played') {
        return `${values?.player} played ${values?.card}`;
      }

      if (key === 'summaries.player_joined') {
        return `${values?.player}が入室`;
      }

      if (key === 'summaries.player_reconnected') {
        return `${values?.player}が再接続`;
      }

      if (key === 'summaries.open_failed') {
        return `${values?.player}のオープン失敗。${values?.team}に5点`;
      }

      return labels[key] ?? key;
    };
  },
}));

describe('GameHistoryDock', () => {
  const baseProps = {
    roomId: 'room-123',
    players: [],
  };

  beforeEach(() => {
    mockUseGameHistory.mockReturnValue({
      replay: null,
      summary: null,
      isLoading: false,
      error: null,
      refresh: jest.fn(),
    });
  });

  it('reads the replay and the summary of the given match only', () => {
    render(<GameHistoryDock {...baseProps} matchId="match-2" gameStarted defaultOpen />);

    expect(mockUseGameHistory).toHaveBeenLastCalledWith(
      'room-123',
      true,
      expect.objectContaining({
        replayQuery: { matchId: 'match-2' },
        summaryQuery: { matchId: 'match-2' },
      }),
    );
  });

  it('allows full-history page navigation while a game is in progress', () => {
    render(<GameHistoryDock {...baseProps} gameStarted />);

    fireEvent.click(screen.getByRole('button', { name: '対局ログ' }));

    expect(screen.getByRole('link', { name: '詳細表示' })).toHaveAttribute(
      'href',
      '/game-history/room-123',
    );
  });

  it('allows full-history page navigation while waiting', () => {
    render(<GameHistoryDock {...baseProps} gameStarted={false} />);

    fireEvent.click(screen.getByRole('button', { name: '対局ログ' }));

    expect(screen.getByRole('link', { name: '詳細表示' })).toHaveAttribute(
      'href',
      '/game-history/room-123',
    );
  });

  it('shows round headers, the blower name, and red and black team scores', () => {
    mockUseGameHistory.mockReturnValue({
      replay: {
        roomId: 'room-123',
        totalEntries: 3,
        rounds: [
          {
            roundNumber: 1,
            startedAt: new Date('2026-07-26T00:00:00.000Z'),
            endedAt: new Date('2026-07-26T00:03:00.000Z'),
            actionTypes: ['blow_declared', 'play_phase_started', 'round_completed'],
            actorSeatIds: ['player-1'],
            entries: [],
            events: [
              {
                id: 'declaration-1',
                timestamp: new Date('2026-07-26T00:00:00.000Z'),
                actionType: 'blow_declared',
                actorSeatId: 'player-1',
                roundNumber: 1,
                gamePhase: 'blow',
                kind: 'blow',
                summary: '',
                details: {},
                actionData: {
                  playerNames: {
                    'player-1': 'Stored Player',
                  },
                },
                detailItems: [
                  {
                    labelKey: 'highestDeclaration',
                    value: { kind: 'text', text: '6 pair(s) / club' },
                  },
                ],
              },
              {
                id: 'play-1',
                timestamp: new Date('2026-07-26T00:01:00.000Z'),
                actionType: 'play_phase_started',
                actorSeatId: 'player-1',
                roundNumber: 1,
                gamePhase: 'play',
                kind: 'blow',
                summary: '',
                details: {},
                actionData: {},
                detailItems: [
                  {
                    labelKey: 'winner',
                    value: {
                      kind: 'player',
                      seatId: 'com-replacement',
                      playerName: 'COM 4',
                    },
                  },
                ],
              },
              {
                id: 'score-1',
                timestamp: new Date('2026-07-26T00:03:00.000Z'),
                actionType: 'round_completed',
                actorSeatId: null,
                roundNumber: 1,
                gamePhase: 'score',
                kind: 'round',
                summary: '',
                details: {},
                actionData: {},
                detailItems: [
                  {
                    labelKey: 'scores',
                    value: {
                      kind: 'scores',
                      scores: {
                        0: { total: 4 },
                        1: { total: 2 },
                      },
                    },
                  },
                ],
              },
            ],
          },
        ],
      },
      summary: {
        roomId: 'room-123',
        totalEntries: 3,
        byActionType: {},
        actorSeatIds: ['player-1'],
        playerNames: { 'player-1': 'Summary Player' },
        roundNumbers: [1],
        status: 'in_progress',
        winningTeam: null,
        lastActionType: 'round_completed',
        firstTimestamp: new Date('2026-07-26T00:00:00.000Z'),
        lastTimestamp: new Date('2026-07-26T00:03:00.000Z'),
      },
      isLoading: false,
      error: null,
      refresh: jest.fn(),
    });

    render(
      <GameHistoryDock
        {...baseProps}
        gameStarted
        defaultOpen
        players={[{ seatId: 'player-1', name: 'Current Player', team: 0, handCount: 0, socketId: 'socket-1' }]}
      />,
    );

    expect(screen.getByRole('columnheader', { name: '吹き手' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'ラウンド' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: '宣言' })).toBeInTheDocument();
    const roundTable = screen.getByRole('table');
    // The replay log keeps the name recorded with the event, so a later seat
    // change does not rewrite who declared the blow at the time.
    // Once in the blower column, once in the collapsed bid history.
    expect(within(roundTable).getAllByText('Stored Player')).toHaveLength(2);
    expect(within(roundTable).queryByText('Current Player')).not.toBeInTheDocument();
    expect(within(roundTable).queryByText('COM 4')).not.toBeInTheDocument();
    expect(within(roundTable).getByText('6組 / クラブ')).toBeInTheDocument();
    expect(within(roundTable).queryByText(/pairs/i)).not.toBeInTheDocument();
    expect(within(roundTable).queryByText('計4')).not.toBeInTheDocument();
    expect(within(roundTable).queryByText('計2')).not.toBeInTheDocument();
    expect(within(roundTable).getByText('チーム赤')).toBeInTheDocument();
    expect(within(roundTable).getByText('チーム黒')).toBeInTheDocument();
  });

  it('keeps replay score labels attached to backend team indexes', () => {
    mockUseGameHistory.mockReturnValue({
      replay: {
        roomId: 'room-123',
        totalEntries: 1,
        rounds: [
          {
            roundNumber: 1,
            startedAt: new Date('2026-07-26T00:00:00.000Z'),
            endedAt: new Date('2026-07-26T00:03:00.000Z'),
            actionTypes: ['round_completed'],
            actorSeatIds: [],
            entries: [],
            events: [
              {
                id: 'score-1',
                timestamp: new Date('2026-07-26T00:03:00.000Z'),
                actionType: 'round_completed',
                actorSeatId: null,
                roundNumber: 1,
                gamePhase: 'score',
                kind: 'round',
                summary: '',
                details: {},
                actionData: {},
                detailItems: [
                  {
                    labelKey: 'scores',
                    value: {
                      kind: 'scores',
                      scores: {
                        0: { total: 1 },
                        1: { total: 4 },
                      },
                    },
                  },
                ],
              },
            ],
          },
        ],
      },
      summary: null,
      isLoading: false,
      error: null,
      refresh: jest.fn(),
    });

    render(<GameHistoryDock {...baseProps} gameStarted defaultOpen />);

    const redScore = screen.getByText('チーム赤').closest('div');
    const blackScore = screen.getByText('チーム黒').closest('div');

    expect(redScore).not.toBeNull();
    expect(blackScore).not.toBeNull();
    expect(within(redScore as HTMLElement).getByText('+1')).toBeInTheDocument();
    expect(within(blackScore as HTMLElement).getByText('+4')).toBeInTheDocument();
  });

  it('shows detailed replay events on the profile history page', () => {
    mockUseGameHistory.mockReturnValue({
      replay: {
        roomId: 'room-123',
        totalEntries: 3,
        rounds: [
          {
            roundNumber: 1,
            startedAt: new Date('2026-07-26T00:00:00.000Z'),
            endedAt: new Date('2026-07-26T00:03:00.000Z'),
            actionTypes: ['play_phase_started', 'card_played', 'round_completed'],
            actorSeatIds: ['player-1'],
            entries: [],
            viewerStartingHand: ['A♠', '9♥'],
            events: [
              {
                id: 'play-started-1',
                timestamp: new Date('2026-07-26T00:01:00.000Z'),
                actionType: 'play_phase_started',
                actorSeatId: 'player-1',
                roundNumber: 1,
                gamePhase: 'play',
                kind: 'blow',
                summary: '',
                details: {},
                actionData: {
                  viewerStartingHand: ['A♠', '9♥'],
                },
                detailItems: [],
              },
              {
                id: 'card-played-1',
                timestamp: new Date('2026-07-26T00:02:00.000Z'),
                actionType: 'card_played',
                actorSeatId: 'player-1',
                roundNumber: 1,
                gamePhase: 'play',
                kind: 'card',
                summary: '',
                details: {},
                actionData: {},
                detailItems: [],
              },
              {
                id: 'score-1',
                timestamp: new Date('2026-07-26T00:03:00.000Z'),
                actionType: 'round_completed',
                actorSeatId: null,
                roundNumber: 1,
                gamePhase: 'score',
                kind: 'round',
                summary: '',
                details: {},
                actionData: {},
                detailItems: [],
              },
            ],
          },
        ],
      },
      summary: {
        roomId: 'room-123',
        totalEntries: 3,
        byActionType: { card_played: 1 },
        actorSeatIds: ['player-1'],
        playerNames: { 'player-1': 'Hikaru' },
        roundNumbers: [1],
        status: 'completed',
        winningTeam: 0,
        lastActionType: 'round_completed',
        firstTimestamp: new Date('2026-07-26T00:00:00.000Z'),
        lastTimestamp: new Date('2026-07-26T00:03:00.000Z'),
      },
      isLoading: false,
      error: null,
      refresh: jest.fn(),
    });

    render(
      <GameHistoryDock
        {...baseProps}
        gameStarted={false}
        variant="page"
        showOverview={false}
      />,
    );

    expect(screen.getByText('カードプレイ')).toBeInTheDocument();
    expect(screen.getByText('Hikaru played 不明')).toBeInTheDocument();
    expect(screen.queryByText('プレイヤー1')).not.toBeInTheDocument();
    expect(
      screen.getByText('このラウンドの自分の手札'),
    ).toBeInTheDocument();
    expect(screen.getByAltText('A♠')).toBeInTheDocument();
    expect(screen.getByAltText('9♥')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('shows a failed open with the team that scored', () => {
    mockUseGameHistory.mockReturnValue({
      replay: {
        roomId: 'room-123',
        totalEntries: 1,
        rounds: [
          {
            roundNumber: 1,
            startedAt: new Date('2026-07-26T00:00:00.000Z'),
            endedAt: new Date('2026-07-26T00:03:00.000Z'),
            actionTypes: ['open_failed'],
            actorSeatIds: ['player-1'],
            entries: [],
            events: [
              {
                id: 'open-failed-1',
                timestamp: new Date('2026-07-26T00:02:00.000Z'),
                actionType: 'open_failed',
                actorSeatId: 'player-1',
                roundNumber: 1,
                gamePhase: 'play',
                kind: 'play',
                summary: '',
                details: { hand: ['5♥'], awardedTeam: 1 },
                actionData: {},
                detailItems: [
                  { labelKey: 'openHand', value: { kind: 'cards', cards: ['5♥'] } },
                  { labelKey: 'awardedTeam', value: { kind: 'team', team: 1 } },
                ],
              },
            ],
          },
        ],
      },
      summary: {
        roomId: 'room-123',
        totalEntries: 1,
        byActionType: { open_failed: 1 },
        actorSeatIds: ['player-1'],
        playerNames: { 'player-1': 'Hikaru' },
        roundNumbers: [1],
        status: 'completed',
        winningTeam: 1,
        lastActionType: 'open_failed',
        firstTimestamp: new Date('2026-07-26T00:00:00.000Z'),
        lastTimestamp: new Date('2026-07-26T00:03:00.000Z'),
      },
      isLoading: false,
      error: null,
      refresh: jest.fn(),
    });

    render(
      <GameHistoryDock
        {...baseProps}
        gameStarted={false}
        variant="page"
        showOverview={false}
      />,
    );

    expect(screen.getByText('オープン失敗')).toBeInTheDocument();
    expect(
      screen.getByText('Hikaruのオープン失敗。チーム黒に5点'),
    ).toBeInTheDocument();
  });

  it('names a reconnect apart from a join', () => {
    const membership = (
      id: string,
      actionType: 'player_joined' | 'player_reconnected',
      minute: number,
    ) => ({
      id,
      timestamp: new Date(`2026-07-26T00:0${minute}:00.000Z`),
      actionType,
      actorSeatId: 'player-1',
      roundNumber: 1,
      gamePhase: null,
      kind: 'membership',
      summary: '',
      details: { seatId: 'player-1', playerName: 'Hikaru' },
      actionData: { playerNames: { 'player-1': 'Hikaru' } },
      detailItems: [
        {
          labelKey: 'player',
          value: { kind: 'player', seatId: 'player-1', playerName: 'Hikaru' },
        },
      ],
    });
    mockUseGameHistory.mockReturnValue({
      replay: {
        roomId: 'room-123',
        totalEntries: 2,
        rounds: [
          {
            roundNumber: 1,
            startedAt: new Date('2026-07-26T00:00:00.000Z'),
            endedAt: new Date('2026-07-26T00:03:00.000Z'),
            actionTypes: ['player_joined', 'player_reconnected'],
            actorSeatIds: ['player-1'],
            entries: [],
            events: [
              membership('joined-1', 'player_joined', 1),
              membership('reconnected-1', 'player_reconnected', 2),
            ],
          },
        ],
      },
      summary: {
        roomId: 'room-123',
        totalEntries: 2,
        byActionType: { player_joined: 1, player_reconnected: 1 },
        actorSeatIds: ['player-1'],
        playerNames: { 'player-1': 'Hikaru' },
        roundNumbers: [1],
        status: 'completed',
        winningTeam: null,
        lastActionType: 'player_reconnected',
        firstTimestamp: new Date('2026-07-26T00:00:00.000Z'),
        lastTimestamp: new Date('2026-07-26T00:03:00.000Z'),
      },
      isLoading: false,
      error: null,
      refresh: jest.fn(),
    });

    render(
      <GameHistoryDock
        {...baseProps}
        gameStarted={false}
        variant="page"
        showOverview={false}
      />,
    );

    expect(screen.getByText('Hikaruが入室')).toBeInTheDocument();
    expect(screen.getByText('Hikaruが再接続')).toBeInTheDocument();
    expect(screen.queryAllByText('Hikaruが入室')).toHaveLength(1);
  });

  it('shows a redealt hand after a broken hand event', () => {
    mockUseGameHistory.mockReturnValue({
      replay: {
        roomId: 'room-123',
        totalEntries: 2,
        rounds: [
          {
            roundNumber: 1,
            startedAt: new Date('2026-07-26T00:00:00.000Z'),
            endedAt: null,
            actionTypes: ['game_started', 'broken_hand_revealed'],
            actorSeatIds: ['player-1'],
            entries: [],
            viewerStartingHand: ['Q♦'],
            events: [
              {
                id: 'game-started-1',
                timestamp: new Date('2026-07-26T00:00:00.000Z'),
                actionType: 'game_started',
                actorSeatId: 'player-1',
                roundNumber: 1,
                gamePhase: 'blow',
                kind: 'game',
                summary: '',
                details: {},
                actionData: {
                  viewerStartingHand: ['A♠'],
                },
                detailItems: [],
              },
              {
                id: 'broken-1',
                timestamp: new Date('2026-07-26T00:01:00.000Z'),
                actionType: 'broken_hand_revealed',
                actorSeatId: 'player-1',
                roundNumber: 1,
                gamePhase: 'blow',
                kind: 'blow',
                summary: '',
                details: {},
                actionData: {
                  viewerStartingHand: ['Q♦'],
                },
                detailItems: [],
              },
            ],
          },
        ],
      },
      summary: null,
      isLoading: false,
      error: null,
      refresh: jest.fn(),
    });

    render(<GameHistoryDock {...baseProps} gameStarted={false} variant="page" />);

    expect(screen.getByAltText('A♠')).toBeInTheDocument();
    expect(screen.getByText('繰り直し後の自分の手札')).toBeInTheDocument();
    expect(screen.getByAltText('Q♦')).toBeInTheDocument();
  });
});
