import { asSeatId } from '@meitra/contracts/ids';
import { render, screen } from '@testing-library/react';
import { GameHistoryHands } from '@/components/game/GameHistoryHands';
jest.mock('next-intl', () => ({
  useTranslations: () => (key: string, values?: Record<string, unknown>) =>
    values ? `${key} ${Object.values(values).join(' ')}` : key,
}));
jest.mock('@/components/game/CardFace', () => ({
  CardFace: ({ card }: { card: string }) => <span>{card}</span>,
}));
it('labels each player and keeps the initial deal separate from a redeal', () => {
  render(
    <GameHistoryHands
      snapshots={[
        {
          eventId: 'first',
          redealt: false,
          hands: [
            {
              seatId: asSeatId('11111111-1111-4111-8111-111111111111'),
              playerName: 'Alice',
              cards: ['A♠', 'K♥'],
            },
            {
              seatId: asSeatId('11111111-1111-4111-8111-111111111112'),
              playerName: 'Bob',
              cards: ['7♦'],
            },
            {
              seatId: asSeatId('11111111-1111-4111-8111-111111111113'),
              playerName: 'Carol',
              cards: ['J♣'],
            },
            {
              seatId: asSeatId('11111111-1111-4111-8111-111111111114'),
              playerName: 'Dan',
              cards: ['JOKER'],
            },
          ],
        },
        {
          eventId: 'redeal',
          redealt: true,
          hands: [
            {
              seatId: asSeatId('11111111-1111-4111-8111-111111111111'),
              playerName: 'Alice',
              cards: ['8♣'],
            },
          ],
        },
      ]}
    />,
  );
  expect(screen.getByText('allStartingHands')).toBeInTheDocument();
  expect(screen.getByText('allRedealtHands')).toBeInTheDocument();
  for (const name of ['Bob', 'Carol', 'Dan'])
    expect(screen.getByText(new RegExp(name))).toBeInTheDocument();
  for (const card of ['A♠', 'K♥', '7♦', 'J♣', 'JOKER', '8♣'])
    expect(screen.getByText(card)).toBeInTheDocument();
  expect(screen.getByText('handCardCount 2')).toBeInTheDocument();
});
