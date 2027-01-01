import type {
  GameHistoryReplayEventContract,
  GameHistoryReplayViewContract,
} from '@meitra/contracts/game-history';
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

import { GameHistory } from '../GameHistory';

interface RenderedHistory {
  root: {
    findByProps: (props: Record<string, unknown>) => unknown;
    findAllByProps: (props: Record<string, unknown>) => unknown[];
  };
  toJSON: () => unknown;
  unmount: () => void;
}

const membershipEvent = (
  actionType: 'player_joined' | 'player_reconnected' | 'player_left',
): GameHistoryReplayEventContract =>
  ({
    id: actionType,
    timestamp: '2026-08-30T00:00:00.000Z',
    actionType,
    kind: 'membership',
    actorSeatId: null,
    roundNumber: null,
    gamePhase: null,
    summary: '',
    details: { seatId: null, playerName: 'Player' },
    detailItems: [],
    actionData: {},
  }) as GameHistoryReplayEventContract;

const replay: GameHistoryReplayViewContract = {
  roomId: 'room-1',
  totalEntries: 2,
  rounds: [
    {
      roundNumber: null,
      startedAt: null,
      endedAt: null,
      actionTypes: ['player_joined', 'player_reconnected', 'player_left'],
      actorSeatIds: [],
      entries: [],
      events: [
        membershipEvent('player_joined'),
        membershipEvent('player_reconnected'),
        membershipEvent('player_left'),
      ],
    },
  ],
};

describe('GameHistory membership events', () => {
  it('keeps membership events visible by default for the live log', async () => {
    let renderer!: RenderedHistory;
    await act(async () => {
      renderer = TestRenderer.create(
        <GameHistory
          error={null}
          loading={false}
          onRefresh={jest.fn()}
          replay={replay}
          summary={null}
        />,
      ) as unknown as RenderedHistory;
    });

    expect(
      renderer.root.findByProps({
        testID: 'game-history-membership-section',
      }),
    ).toBeTruthy();

    await act(async () => renderer.unmount());
  });

  it('names a reconnect apart from a join', async () => {
    let renderer!: RenderedHistory;
    await act(async () => {
      renderer = TestRenderer.create(
        <GameHistory
          error={null}
          loading={false}
          onRefresh={jest.fn()}
          replay={replay}
          summary={null}
        />,
      ) as unknown as RenderedHistory;
    });

    const text = JSON.stringify(renderer.toJSON());
    expect(text).toContain('プレイヤーが入室');
    expect(text).toContain('プレイヤーが再接続');
    expect(text).toContain('プレイヤーが退出');

    await act(async () => renderer.unmount());
  });

  it('hides membership events in profile history', async () => {
    let renderer!: RenderedHistory;
    await act(async () => {
      renderer = TestRenderer.create(
        <GameHistory
          error={null}
          loading={false}
          onRefresh={jest.fn()}
          replay={replay}
          showMembershipEvents={false}
          summary={null}
        />,
      ) as unknown as RenderedHistory;
    });

    expect(
      renderer.root.findAllByProps({
        testID: 'game-history-membership-section',
      }),
    ).toHaveLength(0);

    await act(async () => renderer.unmount());
  });
});

describe('GameHistory bid history', () => {
  it('stays closed until the round toggle is pressed', async () => {
    const bids = ['a', 'b', 'c', 'd'].map(
      (seat, index) =>
        ({
          ...membershipEvent('player_joined'),
          id: seat,
          actionType: index === 1 ? 'blow_declared' : 'blow_passed',
          actorSeatId: seat,
          actionData: { playerNames: { [seat]: `Player ${seat}` } },
          detailItems:
            index === 1
              ? [
                  {
                    labelKey: 'declaration',
                    value: { kind: 'text', text: '6 pair(s) / herz' },
                  },
                ]
              : [],
        }) as unknown as GameHistoryReplayEventContract,
    );
    let renderer!: RenderedHistory;
    await act(async () => {
      renderer = TestRenderer.create(
        <GameHistory
          replay={{
            ...replay,
            rounds: [{ ...replay.rounds[0], roundNumber: 1, events: bids }],
          }}
          summary={null}
          loading={false}
          error={null}
          onRefresh={jest.fn()}
        />,
      ) as unknown as RenderedHistory;
    });
    expect(JSON.stringify(renderer.toJSON())).not.toContain('吹き始め');

    const toggle = renderer.root.findAllByProps({
      testID: 'game-history-bids-1',
    })[0] as { props: { onPress: () => void } };
    await act(async () => toggle.props.onPress());
    const opened = JSON.stringify(renderer.toJSON());
    for (const text of ['Player a', 'Player d', '吹き始め', '吹き上げ', 'パス']) {
      expect(opened).toContain(text);
    }
    await act(async () => renderer.unmount());
  });
});
