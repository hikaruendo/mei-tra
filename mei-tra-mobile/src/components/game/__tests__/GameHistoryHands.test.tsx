import { asSeatId } from '@meitra/contracts/ids';
import { listReplayRounds } from '@meitra/game-client/replay-rounds';
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { GameHistoryHands } from '../GameHistoryHands';
import { PlayingCard } from '../PlayingCard';
jest.mock('../PlayingCard', () => ({
  PlayingCard: ({ card }: { card: string }) => card,
}));
it('shows every player with readable cards and expands one round at a time', async () => {
  const rounds = [1, 2].map((roundNumber) => ({
    roundNumber,
    startedAt: null,
    endedAt: null,
    actionTypes: [],
    actorSeatIds: [],
    entries: [],
    events: [],
    handSnapshots: [
      {
        eventId: String(roundNumber),
        redealt: false,
        hands: ['Alice', 'Bob', 'Carol', 'Dan'].map((playerName, i) => ({
          seatId: asSeatId(`11111111-1111-4111-8111-11111111111${i}`),
          playerName,
          cards: [roundNumber === 1 ? 'A♠' : 'K♥'],
        })),
      },
    ],
  }));
  let view!: {
    root: {
      findByProps: (props: Record<string, unknown>) => {
        props: { onPress: () => void };
      };
      findAllByType: (type: unknown) => { props: { width?: number } }[];
    };
    toJSON: () => unknown;
    unmount: () => void;
  };
  await act(async () => {
    view = TestRenderer.create(
      <GameHistoryHands rounds={listReplayRounds(rounds).reverse()} />,
    ) as unknown as typeof view;
  });
  const text = JSON.stringify(view.toJSON());
  for (const name of ['Alice', 'Bob', 'Carol', 'Dan'])
    expect(text).toContain(name);
  expect(text).toContain('A♠');
  expect(text).not.toContain('K♥');
  expect(view.root.findAllByType(PlayingCard)[0].props.width).toBe(40);
  await act(async () =>
    view.root
      .findByProps({ testID: 'game-history-hand-round-2' })
      .props.onPress(),
  );
  expect(JSON.stringify(view.toJSON())).toContain('K♥');
  expect(JSON.stringify(view.toJSON())).not.toContain('A♠');
  await act(async () => view.unmount());
});
