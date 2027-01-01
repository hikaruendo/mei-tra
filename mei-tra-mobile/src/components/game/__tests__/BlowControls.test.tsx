import type { BlowActionContract } from '@meitra/contracts/game';
import { asSeatId } from '@meitra/contracts/ids';
import React from 'react';
import { Modal, ScrollView, type StyleProp, type ViewStyle } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';

import { BlowControls } from '../BlowControls';
import { ModalSheet } from '@/components/ui/ModalSheet';
import { getLocale, setLocale, t } from '@/i18n';
import { flattenStyle } from '@/test-utils/flatten-style';

const player = {
  socketId: 'socket-1',
  seatId: asSeatId('seat-1'),
  userId: 'user-1',
  name: 'Player 1',
  team: 0 as const,
  handCount: 0,
  isCOM: false,
};

interface RendererHandle {
  root: {
    findByProps: (props: Record<string, unknown>) => {
      props: { onPress: () => void; style: StyleProp<ViewStyle> };
    };
  };
}

describe('BlowControls', () => {
  afterEach(() => jest.useRealTimers());

  it.each([
    ['ja', 'ヘル (♥)', 'ズッペ (♠)', 'スラミ（10組）'],
    ['en', 'Herz (♥)', 'Zuppe (♠)', 'Slami (10 sets)'],
  ] as const)('labels the trumps and the 10-pair bid in the app language chosen after startup (%s)', (locale, herz, zuppe, slami) => {
    const initial = getLocale();
    setLocale(locale);
    try {
      let renderer!: RendererHandle;
      act(() => {
        renderer = TestRenderer.create(
          <BlowControls
            actionHistory={[{ type: 'declare', seatId: player.seatId, trumpType: 'zuppe', numberOfPairs: 7, timestamp: 1 }]}
            currentSeatId={player.seatId}
            currentTurn={player.seatId}
            highest={null}
            onDeclare={jest.fn()}
            onPass={jest.fn()}
            players={[player]}
          />,
        ) as unknown as RendererHandle;
      });
      expect(renderer.root.findByProps({ testID: 'blow-trump-herz' }).props).toMatchObject({ children: { props: { children: herz } } });
      expect(renderer.root.findByProps({ testID: 'blow-trump-zuppe' }).props).toMatchObject({ children: { props: { children: zuppe } } });
      expect(renderer.root.findByProps({ testID: 'blow-pairs-10' }).props).toMatchObject({ children: slami });
      expect(renderer.root.findByProps({ testID: 'blow-pairs-9' }).props).toMatchObject({ children: 9 });
    } finally {
      setLocale(initial);
    }
  });

  it.each([false, true])('shows every trump option in a wrapping grid with usable touch targets (compact=%s)', (compact) => {
    let renderer!: RendererHandle;

    act(() => {
      renderer = TestRenderer.create(
        <BlowControls
          compact={compact}
          actionHistory={[]}
          currentSeatId={player.seatId}
          currentTurn={player.seatId}
          highest={null}
          onDeclare={jest.fn()}
          onPass={jest.fn()}
          players={[player]}
        />,
      ) as unknown as RendererHandle;
    });

    const options = renderer.root.findByProps({
      testID: 'blow-trump-options',
    });
    expect(flattenStyle(options.props.style)).toMatchObject({
      flexDirection: 'row',
      flexWrap: 'wrap',
    });

    for (const trump of ['zuppe', 'club', 'daiya', 'herz', 'tra']) {
      const option = renderer.root.findByProps({ testID: `blow-trump-${trump}` });
      const style = flattenStyle(option.props.style);
      expect(style.minHeight).toBeGreaterThanOrEqual(44);
      expect(compact ? style.flexBasis : style.width).toBe('30%');
    }
  });

  it('preserves declare and pass actions inside the glass surface', () => {
    jest.useFakeTimers();
    const onDeclare = jest.fn();
    const onPass = jest.fn();
    let renderer!: RendererHandle;

    act(() => {
      renderer = TestRenderer.create(
        <BlowControls
          actionHistory={[]}
          currentSeatId={player.seatId}
          currentTurn={player.seatId}
          highest={null}
          onDeclare={onDeclare}
          onPass={onPass}
          players={[player]}
        />,
      ) as unknown as RendererHandle;
    });

    expect(
      renderer.root.findByProps({ testID: 'blow-controls-surface' }),
    ).toBeDefined();

    act(() => {
      renderer.root.findByProps({ testID: 'blow-trump-zuppe' }).props.onPress();
      renderer.root.findByProps({ testID: 'blow-pairs-6' }).props.onPress();
    });
    act(() => {
      renderer.root.findByProps({ testID: 'blow-declare' }).props.onPress();
    });
    expect(onDeclare).toHaveBeenCalledWith('zuppe', 6);

    act(() => jest.advanceTimersByTime(1800));
    act(() => {
      renderer.root.findByProps({ testID: 'blow-pass' }).props.onPress();
    });
    expect(onPass).toHaveBeenCalledTimes(1);
  });

  it('keeps compact history in a sheet and resets it when the round clears', () => {
    const actionHistory: BlowActionContract[] = Array.from(
      { length: 24 },
      (_, i) => ({
        type: 'pass',
        seatId: player.seatId,
        timestamp: i,
      }),
    );
    const props = {
      compact: true,
      currentSeatId: player.seatId,
      currentTurn: player.seatId,
      highest: null,
      players: [player],
      onDeclare: jest.fn(),
      onPass: jest.fn(),
    };
    let renderer!: {
      root: {
        findByType: (type: typeof Modal) => { props: { visible: boolean } };
        findByProps: (props: Record<string, unknown>) => {
          props: { onPress: () => void };
        };
        findAll: (
          predicate: (node: {
            type: unknown;
            props: Record<string, unknown>;
          }) => boolean,
        ) => unknown[];
      };
      update: (element: React.ReactElement) => void;
      unmount: () => void;
    };
    act(() => {
      renderer = TestRenderer.create(
        <BlowControls {...props} actionHistory={actionHistory} />,
      ) as unknown as typeof renderer;
    });
    const historyModal = () => renderer.root.findByType(Modal);
    expect(historyModal().props.visible).toBe(false);
    act(() =>
      renderer.root
        .findByProps({ testID: 'blow-history-trigger' })
        .props.onPress(),
    );
    expect(historyModal().props.visible).toBe(true);
    expect(
      renderer.root.findAll(
        (node: { type: unknown; props: Record<string, unknown> }) =>
          typeof node.type !== 'string' &&
          node.props.testID === 'blow-history-entry',
      ),
    ).toHaveLength(24);
    act(() =>
      renderer.root
        .findByProps({ testID: 'modal-sheet-close' })
        .props.onPress(),
    );
    expect(historyModal().props.visible).toBe(false);
    act(() =>
      renderer.root
        .findByProps({ testID: 'blow-history-trigger' })
        .props.onPress(),
    );
    act(() => renderer.update(<BlowControls {...props} actionHistory={[]} />));
    act(() =>
      renderer.update(
        <BlowControls {...props} actionHistory={actionHistory} />,
      ),
    );
    expect(historyModal().props.visible).toBe(false);
    act(() => {
      renderer.root.findByProps({ testID: 'blow-trump-zuppe' }).props.onPress();
      renderer.root.findByProps({ testID: 'blow-pairs-6' }).props.onPress();
    });
    act(() =>
      renderer.root.findByProps({ testID: 'blow-declare' }).props.onPress(),
    );
    expect(props.onDeclare).toHaveBeenCalledWith('zuppe', 6);
    act(() => renderer.unmount());
  });

  it('keeps the compact history off the screen edges without repeating its title', () => {
    let renderer!: RendererHandle;
    act(() => {
      renderer = TestRenderer.create(
        <BlowControls
          actionHistory={[{ type: 'declare', seatId: player.seatId, trumpType: 'zuppe', numberOfPairs: 7, timestamp: 1 }]}
          compact
          currentSeatId={player.seatId}
          currentTurn={player.seatId}
          highest={null}
          onDeclare={jest.fn()}
          onPass={jest.fn()}
          players={[player]}
        />,
      ) as unknown as RendererHandle;
    });
    act(() => renderer.root.findByProps({ testID: 'blow-history-trigger' }).props.onPress());

    const sheet = (renderer as unknown as TestRenderer.ReactTestRenderer).root.findByType(ModalSheet);
    expect(sheet.props.title).toBe(t('blow.history'));
    expect(flattenStyle(sheet.props.contentStyle as StyleProp<ViewStyle>).paddingHorizontal).toBe(16);
    expect(
      sheet.findAll((node) => (node.type as unknown) === 'Text' && node.props.children === t('blow.history')),
    ).toHaveLength(1);
  });

  it("shows every player's blow action in the history without scrolling it", () => {
    const players = [1, 2, 3, 4].map((n) => ({
      ...player,
      socketId: `socket-${n}`,
      seatId: asSeatId(`seat-${n}`),
      userId: `user-${n}`,
      name: `Player ${n}`,
      team: (n % 2) as 0 | 1,
    }));
    const [first, second, third, fourth] = players.map(
      (candidate) => candidate.seatId,
    );
    // Each player declares or passes once in a blow phase.
    const actionHistory: BlowActionContract[] = [
      {
        type: 'declare',
        seatId: first,
        trumpType: 'zuppe',
        numberOfPairs: 6,
        timestamp: 1,
      },
      { type: 'pass', seatId: second, timestamp: 2 },
      {
        type: 'declare',
        seatId: third,
        trumpType: 'club',
        numberOfPairs: 6,
        timestamp: 3,
      },
      {
        type: 'declare',
        seatId: fourth,
        trumpType: 'herz',
        numberOfPairs: 7,
        timestamp: 4,
      },
    ];
    let renderer!: {
      root: {
        findAllByType: (
          type: typeof ScrollView,
        ) => { props: { horizontal?: boolean } }[];
        findByProps: (props: Record<string, unknown>) => {
          findAll: (
            predicate: (node: {
              type: unknown;
              props: Record<string, unknown>;
            }) => boolean,
          ) => unknown[];
        };
      };
    };

    act(() => {
      renderer = TestRenderer.create(
        <BlowControls
          actionHistory={actionHistory}
          currentSeatId={second}
          currentTurn={second}
          highest={{
            seatId: fourth,
            trumpType: 'herz',
            numberOfPairs: 7,
            timestamp: 4,
          }}
          onDeclare={jest.fn()}
          onPass={jest.fn()}
          players={players}
        />,
      ) as unknown as typeof renderer;
    });

    const entries = renderer.root
      .findByProps({ testID: 'blow-history' })
      .findAll(
        (node: { type: unknown; props: Record<string, unknown> }) =>
          typeof node.type !== 'string' &&
          node.props.testID === 'blow-history-entry',
      );
    expect(entries).toHaveLength(actionHistory.length);
    // Only the row of pair counts scrolls, and it scrolls sideways.
    expect(
      renderer.root
        .findAllByType(ScrollView)
        .map((view) => Boolean(view.props.horizontal)),
    ).toEqual([true]);
  });
});
