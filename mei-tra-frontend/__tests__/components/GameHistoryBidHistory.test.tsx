import { render, screen, within } from '@testing-library/react';
import { GameHistoryDock } from '@/components/game/GameHistoryDock';

jest.mock('next-intl', () => ({
  useTranslations: () => (key: string, values?: Record<string, unknown>) =>
    values ? `${key} ${Object.values(values).join(' ')}` : key,
}));
jest.mock('@/i18n/routing', () => ({
  Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
}));
const mockUseGameHistory = jest.fn();
jest.mock('@/hooks/useGameHistory', () => ({
  useGameHistory: () => mockUseGameHistory(),
}));

const event = (
  id: number,
  actionType: string,
  seat: string | null,
  declaration?: string,
) => ({
  id: String(id),
  actionType,
  timestamp: new Date(id * 1000),
  actorSeatId: seat,
  actionData: { playerNames: { a: 'Ann', b: 'Ben', c: 'Cat', d: 'Dan' } },
  detailItems: declaration
    ? [{ labelKey: 'declaration', value: { kind: 'text', text: declaration } }]
    : [],
});

describe.each(['dock', 'page'] as const)('bid history in the %s log', (variant) => {
  it('is collapsed and lists every bid, pass and redeal of the round', () => {
    mockUseGameHistory.mockReturnValue({
      replay: {
        roomId: 'room',
        totalEntries: 6,
        rounds: [
          {
            roundNumber: 1,
            startedAt: null,
            endedAt: null,
            events: [
              event(1, 'blow_passed', 'a'),
              event(2, 'broken_hand_revealed', 'b'),
              event(3, 'blow_passed', 'a'),
              event(4, 'blow_declared', 'b', '6 pair(s) / herz'),
              event(5, 'blow_passed', 'c'),
              event(6, 'blow_passed', 'd'),
            ],
          },
        ],
      },
      summary: null,
      isLoading: false,
      error: null,
      refresh: jest.fn(),
    });
    render(<GameHistoryDock roomId="room" gameStarted defaultOpen variant={variant} />);

    const details = screen.getByText('bidHistory').closest('details')!;
    expect(details).not.toHaveAttribute('open');
    const lists = within(details).getAllByRole('list', { hidden: true });
    expect(lists).toHaveLength(2);
    expect(within(details).getAllByText('bidRedealt')).toHaveLength(1);
    const rows = within(lists[1])
      .getAllByRole('listitem', { hidden: true })
      .map((row) => row.textContent);
    expect(rows).toEqual([
      'AnnfirstBidderbidPass',
      'BensetCount 6 / herz',
      'CatbidPass',
      'DanlastBidderbidPass',
    ]);
  });
});

describe('a room log that holds a rematch', () => {
  const completed = (id: number, red: number, black: number) => ({
    ...event(id, 'round_completed', null),
    detailItems: [
      {
        labelKey: 'scores',
        value: {
          kind: 'scores',
          scores: { 0: { total: red }, 1: { total: black } },
        },
      },
    ],
  });
  const round = (matchId: string, roundNumber: number, events: unknown[]) => ({
    matchId,
    roundNumber,
    startedAt: null,
    endedAt: null,
    events,
  });
  beforeEach(() => {
    mockUseGameHistory.mockReturnValue({
      replay: {
        roomId: 'room',
        totalEntries: 3,
        rounds: [
          round('a', 1, [completed(1, 3, 0)]),
          round('a', 2, [completed(2, 10, 0)]),
          round('b', 1, [completed(3, 0, 2)]),
        ],
      },
      summary: null,
      isLoading: false,
      error: null,
      refresh: jest.fn(),
    });
  });

  it('separates the matches in the table and restarts the scores', () => {
    render(<GameHistoryDock roomId="room" gameStarted defaultOpen />);

    const rows = screen.getAllByRole('row').slice(1);
    expect(rows.map((row) => row.textContent)).toEqual([
      'match 2',
      expect.stringMatching(/^1.*teamRed0teamBlack\+2$/),
      'match 1',
      expect.stringMatching(/^2.*teamRed\+7teamBlack0$/),
      expect.stringMatching(/^1.*teamRed\+3teamBlack0$/),
    ]);
  });

  it('names the match on every round of the page', () => {
    render(<GameHistoryDock roomId="room" gameStarted defaultOpen variant="page" />);

    for (const name of ['match 2 · round 1', 'match 1 · round 2', 'match 1 · round 1']) {
      expect(screen.getByText(name)).toBeInTheDocument();
    }
  });
});
