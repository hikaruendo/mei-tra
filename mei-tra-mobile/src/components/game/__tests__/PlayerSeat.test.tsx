import { asSeatId } from '@meitra/contracts/ids';
import React from 'react';

import TestRenderer, { act } from 'react-test-renderer';

import { NegriCard } from '../NegriCard';
import { PlayerSeat } from '../PlayerSeat';
import { PlayerAvatar } from '../PlayerAvatar';
import { PlayingCard } from '../PlayingCard';
import { comPersonalityLabel } from '@/lib/com-personality';
import { flattenStyle } from '@/test-utils/flatten-style';

jest.mock('@/components/game/PlayerAvatar', () => ({
  PlayerAvatar: () => null,
}));
jest.mock('@/components/game/DealtCard', () => ({
  DealtCard: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('@/components/game/PlayingCard', () => ({
  PlayingCard: () => null,
}));
jest.mock('@/components/game/TurnClock', () => ({
  TurnClock: () => null,
}));

describe('PlayerSeat layout', () => {
  it.each([0, 1, 2, 5, 10, 11])('renders all %i hidden cards and fits them inside the measured row', async (count) => {
    type Node = { props: { style?: unknown; width?: number; faceDown?: boolean; onLayout?: (event: { nativeEvent: { layout: { width: number } } }) => void } };
    let renderer!: {
      root: {
        findByProps: (props: Record<string, unknown>) => Node;
        findAllByType: (type: unknown) => Node[];
        findAllByProps: (props: Record<string, unknown>) => Node[];
      };
      unmount: () => void;
    };
    await act(async () => {
      renderer = TestRenderer.create(<PlayerSeat avatarSize={56} isTurn={false} player={{
        socketId: '', seatId: asSeatId('stack-seat'), name: 'COM', team: 1,
        handCount: count, isCOM: true,
      }} />) as unknown as typeof renderer;
    });
    const hiddenCards = () => renderer.root.findAllByType(PlayingCard).filter((node) => node.props.faceDown);
    expect(hiddenCards()).toHaveLength(count);
    if (count === 0) {
      expect(renderer.root.findAllByProps({ testID: 'hidden-hand-stack-seat' })).toHaveLength(0);
    } else {
      for (const width of [42, 32, 64, 8]) {
        await act(async () => renderer.root.findByProps({ testID: 'hidden-hand-stack-seat' }).props.onLayout?.({ nativeEvent: { layout: { width } } }));
        const cards = hiddenCards();
        let right = 0;
        for (let i = 0; i < cards.length; i++) {
          const wrapper = renderer.root.findByProps({ testID: `hidden-hand-card-stack-seat-${i}` });
          const style = flattenStyle(wrapper.props.style) as { marginLeft?: number };
          right += (style.marginLeft ?? 0) + cards[i].props.width!;
        }
        expect(right).toBeGreaterThan(0);
        expect(right).toBeLessThanOrEqual(width + 0.001);
      }
    }
    await act(async () => renderer.unmount());
  });

  it('shows a COM personality under its name and reads it out, but not on a person', async () => {
    type Node = { props: { accessibilityLabel?: string; children?: unknown } };
    const seatId = asSeatId('com-seat');
    const seat = (isCOM: boolean) => (
      <PlayerSeat avatarSize={56} isTurn={false} player={{
        socketId: '', seatId, name: 'COM 2', team: 1, handCount: 3, isCOM, comPersonality: 'steady',
      }} />
    );
    const label = comPersonalityLabel({ isCOM: true, comPersonality: 'steady' })!;
    let renderer!: {
      root: { findByProps: (props: Record<string, unknown>) => Node; findAllByProps: (props: Record<string, unknown>) => Node[] };
      update: (element: React.ReactElement) => void;
      unmount: () => void;
    };
    await act(async () => { renderer = TestRenderer.create(seat(true)) as unknown as typeof renderer; });
    expect(renderer.root.findAllByProps({ testID: 'com-personality-com-seat' })[0].props.children).toBe(label.name);
    expect(renderer.root.findAllByProps({ testID: 'player-seat-com-seat' })[0].props.accessibilityLabel).toContain(label.description);

    await act(async () => renderer.update(seat(false)));
    expect(renderer.root.findAllByProps({ testID: 'com-personality-com-seat' })).toHaveLength(0);
    expect(renderer.root.findAllByProps({ testID: 'player-seat-com-seat' })[0].props.accessibilityLabel).not.toContain(label.name);
    await act(async () => renderer.unmount());
  });

  it('keeps the player info at its intrinsic height inside an opponent slot', async () => {
    let renderer!: {
      root: {
        findAllByType: (type: unknown) => { props: { size: number } }[];
        findByProps: (props: Record<string, unknown>) => {
          props: { style?: unknown };
        };
      };
      unmount: () => void;
    };

    await act(async () => {
      renderer = TestRenderer.create(
        <PlayerSeat
          avatarSize={56}
          isTurn={false}
          player={{
            socketId: 'socket-2',
            seatId: asSeatId('seat-2'),
            name: 'COM',
            team: 1,
            handCount: 2,
            isHost: false,
            isCOM: true,
            hasRequiredBroken: false,
          }}
        />,
      ) as unknown as typeof renderer;
    });

    const seat = renderer.root.findByProps({ testID: 'player-seat-seat-2' });
    expect(renderer.root.findAllByType(PlayerAvatar)[0].props.size).toBe(56);
    expect(flattenStyle(seat.props.style)).toMatchObject({
      width: '100%',
      flexGrow: 0,
    });

    await act(async () => renderer.unmount());
  });

  it.each([
    ['off turn', false, false],
    ['on turn', true, false],
    ['disconnected', false, true],
  ])('is as tall %s, so the field below keeps its size', async (_label, isTurn, isDisconnected) => {
    let renderer!: { root: { findByProps: (props: Record<string, unknown>) => { props: { style: Parameters<typeof flattenStyle>[0] } } }; unmount: () => void };
    await act(async () => {
      renderer = TestRenderer.create(
        <PlayerSeat
          avatarSize={56}
          isDisconnected={isDisconnected}
          isTurn={isTurn}
          player={{
            socketId: 'socket-2',
            seatId: asSeatId('seat-2'),
            name: 'Player 2',
            team: 1,
            handCount: 1,
            isHost: false,
            isCOM: false,
            hasRequiredBroken: false,
          }}
        />,
      ) as unknown as typeof renderer;
    });
    const { borderWidth, padding } = flattenStyle(
      renderer.root.findByProps({ testID: 'player-frame-seat-2' }).props.style,
    ) as { borderWidth: number; padding: number };
    expect(borderWidth + padding).toBe(5);

    await act(async () => renderer.unmount());
  });

  it('keeps everything only some seats have outside the frame', async () => {
    type Node = { props: Record<string, unknown>; findAllByProps: (props: Record<string, unknown>) => Node[]; findAllByType: (type: unknown) => Node[] };
    let renderer!: { root: Node; unmount: () => void };
    await act(async () => {
      renderer = TestRenderer.create(
        <PlayerSeat
          avatarSize={56}
          hasWinningBid
          isDisconnected
          isTurn={false}
          negriCard="S-6"
          player={{
            socketId: '', seatId: asSeatId('full'), name: 'COM 2', team: 1, handCount: 3, isCOM: true, comPersonality: 'steady',
          }}
        />,
      ) as unknown as typeof renderer;
    });
    const [frame] = renderer.root.findAllByProps({ testID: 'player-frame-full' });
    const [marks] = renderer.root.findAllByProps({ testID: 'player-marks-full' });
    for (const testID of ['player-seat-bid-full', 'com-personality-full']) {
      expect(frame.findAllByProps({ testID })).toHaveLength(0);
      expect(marks.findAllByProps({ testID }).length).toBeGreaterThan(0);
    }
    expect(frame.findAllByType(NegriCard)).toHaveLength(0);
    expect(marks.findAllByType(NegriCard)).toHaveLength(1);
    await act(async () => renderer.unmount());
  });

  it('marks a disconnected seat with a border and a label, not by fading it', async () => {
    let renderer!: {
      root: {
        findByProps: (props: Record<string, unknown>) => {
          props: { style?: unknown };
        };
        findAllByProps: (props: Record<string, unknown>) => unknown[];
      };
      unmount: () => void;
    };

    await act(async () => {
      renderer = TestRenderer.create(
        <PlayerSeat
          avatarSize={56}
          isDisconnected
          isTurn={false}
          player={{
            socketId: 'socket-2',
            seatId: asSeatId('seat-2'),
            name: 'Player 2',
            team: 1,
            handCount: 1,
            isHost: false,
            isCOM: false,
            hasRequiredBroken: false,
          }}
        />,
      ) as unknown as typeof renderer;
    });

    const seatStyle = flattenStyle(
      renderer.root.findByProps({ testID: 'player-frame-seat-2' }).props.style,
    ) as { opacity?: number; borderWidth?: number };
    expect(seatStyle.opacity).toBeUndefined();
    expect(seatStyle.borderWidth).toBe(2);
    expect(renderer.root.findAllByProps({ children: '切断中' })).not.toHaveLength(0);

    await act(async () => renderer.unmount());
  });

  it('labels a seat that passed in the blow, and the bidder mark in its place', async () => {
    const player = {
      socketId: 'socket-2', seatId: asSeatId('seat-2'), name: 'Player 2', team: 1 as const,
      handCount: 10, isHost: false, isCOM: false, hasRequiredBroken: false,
    };
    let renderer!: {
      root: { findAllByProps: (props: Record<string, unknown>) => unknown[] };
      update: (element: React.ReactElement) => void;
      unmount: () => void;
    };
    await act(async () => {
      renderer = TestRenderer.create(
        <PlayerSeat avatarSize={56} isTurn={false} hasPassed player={player} />,
      ) as unknown as typeof renderer;
    });
    expect(renderer.root.findAllByProps({ children: 'パス' })).not.toHaveLength(0);

    await act(async () => renderer.update(
      <PlayerSeat avatarSize={56} isTurn={false} hasPassed hasWinningBid player={player} />,
    ));
    expect(renderer.root.findAllByProps({ children: 'パス' })).toHaveLength(0);
    expect(renderer.root.findAllByProps({ children: '吹き' })).not.toHaveLength(0);

    await act(async () => renderer.unmount());
  });

  it('shows an opponent Negri face down with nothing to turn it over', async () => {
    let renderer!: {
      root: {
        findAllByType: (
          type: typeof NegriCard,
        ) => { props: React.ComponentProps<typeof NegriCard> }[];
      };
      unmount: () => void;
    };

    await act(async () => {
      renderer = TestRenderer.create(
        <PlayerSeat
          avatarSize={56}
          isTurn={false}
          negriCard="hidden"
          player={{
            socketId: 'socket-2',
            seatId: asSeatId('seat-2'),
            name: 'Player 2',
            team: 1,
            handCount: 1,
            isHost: false,
            isCOM: false,
            hasRequiredBroken: false,
          }}
        />,
      ) as unknown as typeof renderer;
    });

    expect(renderer.root.findAllByType(NegriCard).map((negri) => negri.props)).toEqual([
      { canReveal: false, card: 'hidden' },
    ]);

    await act(async () => renderer.unmount());
  });

  it('shows a revealed hand face up', async () => {
    const hand = ['2♠', '3♠', '4♠', '5♠', '6♠', '7♠', '8♠', '9♠', '10♠', 'Q♠'];
    let renderer!: {
      root: {
        findAllByProps: (props: Record<string, unknown>) => unknown[];
      };
      unmount: () => void;
    };

    await act(async () => {
      renderer = TestRenderer.create(
        <PlayerSeat
          avatarSize={56}
          isTurn={false}
          player={{
            socketId: 'socket-2',
            seatId: asSeatId('seat-2'),
            name: 'Player 2',
            team: 1,
            handCount: hand.length,
            isHost: false,
            isCOM: false,
            hasRequiredBroken: false,
          }}
          revealedHand={hand}
        />,
      ) as unknown as typeof renderer;
    });

    expect(renderer.root.findAllByProps({ faceDown: true })).toHaveLength(0);
    for (const card of hand) {
      expect(renderer.root.findAllByProps({ card })).toHaveLength(1);
    }

    await act(async () => renderer.unmount());
  });
});

it('keeps the hand count accessible without a visible count label', async () => {
  let renderer!: {
    root: {
      findByProps: (props: Record<string, unknown>) => { props: { accessibilityLabel?: string } };
      findAllByProps: (props: Record<string, unknown>) => unknown[];
    };
    unmount: () => void;
  };
  await act(async () => {
    renderer = TestRenderer.create(<PlayerSeat avatarSize={56} isTurn={false} player={{
      socketId: '', seatId: asSeatId('seat-count'), name: 'COM', team: 1,
      handCount: 11, isCOM: true,
    }} />) as unknown as typeof renderer;
  });
  expect(renderer.root.findAllByProps({ testID: 'hand-count-seat-count' })).toHaveLength(0);
  expect(renderer.root.findByProps({ testID: 'player-seat-seat-count' }).props.accessibilityLabel).toContain('11');
  await act(async () => renderer.unmount());
});
