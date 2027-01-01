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
