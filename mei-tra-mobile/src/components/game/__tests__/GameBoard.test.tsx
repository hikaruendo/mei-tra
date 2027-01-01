/* eslint-disable @typescript-eslint/no-require-imports */
import { CHOMBO_CONFIRMATION_DELAY_MS } from '@meitra/game-client/chombo-confirmation';
import type { MobileGameSnapshot } from '@/types/game';
import type { GameMode } from '@meitra/contracts/room';
import { asSeatId } from '@meitra/contracts/ids';
import React from 'react';
import { AccessibilityInfo, Alert, Platform, Text, StyleSheet } from 'react-native';
import type { ViewStyle } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';

import { ChomboReportPanel } from '@/components/game/ChomboReportPanel';
import { ChomboScenarioPanel } from '@/components/game/ChomboScenarioPanel';
import { ScreenTapBoundary } from '@/components/ui/ScreenTapBoundary';
import { HandFan } from '@/components/game/HandFan';
import { CompletedTrickPiles } from '@/components/game/CompletedTrickPiles';
import { NegriCard } from '@/components/game/NegriCard';
import { NegriGuide, NegriGuideCard } from '@/components/game/NegriGuide';

import { FontSizeContext } from '@/context/FontSizeContext';
import { GameBoard } from '../GameBoard';
import { ScoreBoard } from '@/components/game/ScoreBoard';
import { flattenStyle } from '@/test-utils/flatten-style';


jest.mock('@/components/game/BlowControls', () => ({
  BlowControls: () => null,
}));
jest.mock('@/components/game/GameHistory', () => ({
  GameHistory: () => null,
}));
jest.mock('@/components/game/PlayerSeat', () => ({
  PlayerSeat: ({ player, avatarSize }: { player: { seatId: string }; avatarSize: number }) => {
    const ReactModule = require('react') as typeof React;
    const { View } = require('react-native') as typeof import('react-native');
    return ReactModule.createElement(View, {
      testID: `mock-player-seat-${player.seatId}`,
      accessibilityValue: { text: String(avatarSize) },
    });
  },
}));
jest.mock('@/components/game/PlayerAvatar', () => ({
  PlayerAvatar: ({ player, size }: { player: { seatId: string }; size: number }) => {
    const ReactModule = require('react') as typeof React;
    const { View } = require('react-native') as typeof import('react-native');
    return ReactModule.createElement(View, {
      testID: `mock-player-avatar-${player.seatId}`,
      accessibilityValue: { text: String(size) },
    });
  },
}));
jest.mock('@/components/game/StartPlayerJanken', () => ({
  StartPlayerJanken: () => null,
}));
jest.mock('@/components/game/MiniCard', () => ({
  MiniCard: () => null,
}));
jest.mock('@/components/game/ScoreBoard', () => ({
  ScoreBoard: () => null,
}));
jest.mock('@/components/social/ChatPanel', () => ({
  ChatPanel: () => null,
}));
jest.mock('@/components/game/DealtCard', () => ({
  DealtCard: ({
    children,
    index,
    reducedMotion,
    seatId,
  }: {
    children: React.ReactNode;
    index: number;
    reducedMotion: boolean | null;
    seatId: string;
  }) => {
    const ReactModule = require('react') as typeof React;
    const { View } = require('react-native') as typeof import('react-native');
    return ReactModule.createElement(
      View,
      {
        accessibilityLabel: String(reducedMotion),
        testID: `mock-dealt-card-${seatId}-${index}`,
      },
      children,
    );
  },
}));
jest.mock('@/components/game/PlayingCard', () => ({
  PlayingCard: (props: Record<string, unknown>) => {
    const ReactModule = require('react') as typeof React;
    const { Pressable } = require('react-native') as typeof import('react-native');
    return ReactModule.createElement(Pressable, {
      ...props,
      testID: `mock-playing-card-${String(props.card)}`,
    });
  },
}));
jest.mock('@/components/ui/Button', () => ({
  Button: (props: Record<string, unknown>) => {
    const ReactModule = require('react') as typeof React;
    const { Pressable } = require('react-native') as typeof import('react-native');
    return ReactModule.createElement(Pressable, props);
  },
}));
jest.mock('@/hooks/useHandFanMetrics', () => ({
  useHandFanMetrics: jest.fn(() => ({ cardWidth: 70, cardMargin: -10 })),
}));

const game: MobileGameSnapshot = {
  roomId: 'room-1',
  players: [
    {
      socketId: 'socket-1',
      seatId: asSeatId('player-1'),
      userId: 'user-1',
      name: 'Player 1',
      team: 0,
      handCount: 2,
      isHost: true,
      isCOM: false,
      hasRequiredBroken: false,
    },
  ],
  ownHand: ['S-3', 'H-4'],
  spectatorHands: {},
  gamePhase: 'play',
  currentField: {
    cards: [],
    playedBySeatIds: [],
    baseCard: '',
    dealerSeatId: asSeatId('player-1'),
    isComplete: false,
  },
  currentTurnSeatId: asSeatId('player-1'),
  blowState: {
    currentTrump: 'zuppe',
    currentHighestDeclaration: null,
    declarations: [],
    actionHistory: [],
    lastPasserSeatId: null,
    isRoundCancelled: false,
    currentBlowIndex: 0,
  },
  teamScores: {
    0: { play: 0, total: 0 },
    1: { play: 0, total: 0 },
  },
  youSeatId: asSeatId('player-1'),
  isSpectator: false,
  negriCard: null,
  negriSeatId: null,
  revealedAgari: null,
  fields: [],
  hostSeatId: asSeatId('player-1'),
  pointsToWin: 5,
  paused: false,
  disconnectedSeatIds: [],
  idleSeatIds: [],
};

describe('GameBoard interactions', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('shows the round confirmation only to the host', async () => {
    jest.useFakeTimers();
    const onConfirmRoundResults = jest.fn();
    const props = {
      game: {
        ...game,
        gamePhase: 'round-end' as const,
        roundSettlement: {
          roundNumber: 1,
          kind: 'chombo-correct' as const,
          awardedTeam: 1 as const,
          pointsAwarded: 5,
          scorePending: true,
        },
      },
      onConfirmRoundResults,
      onDeclare: jest.fn(),
      onLeave: jest.fn(),
      onPass: jest.fn(),
      onPlayCard: jest.fn(),
      onReplaceWithCOM: jest.fn(),
      onSelectBaseSuit: jest.fn(),
      onSelectNegri: jest.fn(),
    };
    let renderer!: {
      root: {
        findByProps: (props: Record<string, unknown>) => { props: { onPress: () => void } };
        findAllByProps: (props: Record<string, unknown>) => unknown[];
      };
      update: (element: React.ReactElement) => void;
      unmount: () => void;
    };
    await act(async () => {
      renderer = TestRenderer.create(<GameBoard {...props} isHost />) as unknown as typeof renderer;
    });

    await act(async () => jest.advanceTimersByTime(CHOMBO_CONFIRMATION_DELAY_MS));
    await act(async () => {
      renderer.root.findByProps({ testID: 'confirm-round-results' }).props.onPress();
    });
    expect(renderer.root.findAllByProps({ testID: 'chombo-verdict' }).length).toBeGreaterThan(0);
    expect(onConfirmRoundResults).toHaveBeenCalledTimes(1);

    await act(async () => {
      renderer.update(<GameBoard {...props} isHost={false} />);
    });
    expect(renderer.root.findAllByProps({ testID: 'confirm-round-results' })).toHaveLength(0);
    await act(async () => renderer.unmount());
    jest.useRealTimers();
  });

  it('plays selection sounds for a new card, but not cancellation', async () => {
    const onCardSelection = jest.fn();
    const onCancel = jest.fn();
    let renderer!: {
      root: {
        findByProps: (props: Record<string, unknown>) => {
          props: { onPress?: () => void };
        };
      };
      unmount: () => void;
    };

    await act(async () => {
      renderer = TestRenderer.create(
        <GameBoard
          game={game}
          isHost
          onCardSelection={onCardSelection}
          onCancel={onCancel}
          onDeclare={jest.fn()}
          onLeave={jest.fn()}
          onPass={jest.fn()}
          onPlayCard={jest.fn()}
          onReplaceWithCOM={jest.fn()}
          onSelectBaseSuit={jest.fn()}
          onSelectNegri={jest.fn()}
        />,
      ) as unknown as typeof renderer;
      await Promise.resolve();
    });

    const findCard = (card: string) =>
      renderer.root.findByProps({ testID: `mock-playing-card-${card}` });

    await act(async () => { findCard('S-3').props.onPress?.(); });
    expect(onCardSelection).toHaveBeenCalledTimes(1);
    await act(async () => { findCard('H-4').props.onPress?.(); });
    expect(onCardSelection).toHaveBeenCalledTimes(1);
    await act(async () => { findCard('H-4').props.onPress?.(); });
    expect(onCardSelection).toHaveBeenCalledTimes(2);

    await act(async () => {
      renderer.root.findByProps({ variant: 'secondary' }).props.onPress?.();
    });
    expect(onCancel).toHaveBeenCalledTimes(1);

    await act(async () => {
      renderer.unmount();
    });
  });

  it('keeps player info at its intrinsic height after selecting a card', async () => {
    let renderer!: {
      root: {
        findByProps: (props: Record<string, unknown>) => {
          props: { onPress?: () => void; style?: unknown };
        };
      };
      unmount: () => void;
    };

    await act(async () => {
      renderer = TestRenderer.create(
        <GameBoard
          game={game}
          isHost
          onDeclare={jest.fn()}
          onLeave={jest.fn()}
          onPass={jest.fn()}
          onPlayCard={jest.fn()}
          onReplaceWithCOM={jest.fn()}
          onSelectBaseSuit={jest.fn()}
          onSelectNegri={jest.fn()}
        />,
      ) as unknown as typeof renderer;
      await Promise.resolve();
    });

    await act(async () => {
      renderer.root
        .findByProps({ testID: 'mock-playing-card-S-3' })
        .props.onPress?.();
    });

    const playerInfo = renderer.root.findByProps({
      testID: 'self-player-info',
    });
    expect(flattenStyle(playerInfo.props.style)).toMatchObject({
      alignSelf: 'flex-start',
    });

    await act(async () => renderer.unmount());
  });

  it('opens and closes the glass options menu from the header control', async () => {
    let renderer!: {
      root: {
        findAllByProps: (props: Record<string, unknown>) => unknown[];
        findByProps: (props: Record<string, unknown>) => {
          props: { onPress?: () => void; style?: unknown };
        };
      };
      unmount: () => void;
    };

    await act(async () => {
      renderer = TestRenderer.create(
        <GameBoard
          game={game}
          isHost
          onDeclare={jest.fn()}
          onLeave={jest.fn()}
          onPass={jest.fn()}
          onPlayCard={jest.fn()}
          onReplaceWithCOM={jest.fn()}
          onSelectBaseSuit={jest.fn()}
          onSelectNegri={jest.fn()}
        />,
      ) as unknown as typeof renderer;
      await Promise.resolve();
    });

    await act(async () => {
      renderer.root
        .findByProps({ testID: 'game-options-trigger' })
        .props.onPress?.();
    });
    expect(
      renderer.root.findByProps({ testID: 'game-options-menu' }),
    ).toBeDefined();
    expect(
      flattenStyle(
        renderer.root.findByProps({
          testID: 'game-options-trigger-surface',
        }).props.style,
      ),
    ).toMatchObject({ width: 40 });
    expect(
      flattenStyle(
        renderer.root.findByProps({ testID: 'game-options-close' }).props.style,
      ),
    ).toMatchObject({ width: 44, height: 44 });

    await act(async () => {
      renderer.root
        .findByProps({ testID: 'game-options-close' })
        .props.onPress?.();
    });
    expect(
      renderer.root.findAllByProps({ testID: 'game-options-menu' }),
    ).toHaveLength(0);

    await act(async () => renderer.unmount());
  });

  it('keeps the scoreboard and drops the options button when the host screen hides the menu', async () => {
    let renderer!: {
      root: {
        findAllByProps: (props: Record<string, unknown>) => unknown[];
        findAllByType: (type: unknown) => unknown[];
      };
      unmount: () => void;
    };

    await act(async () => {
      renderer = TestRenderer.create(
        <GameBoard
          game={game}
          hideOptionsMenu
          isHost
          onDeclare={jest.fn()}
          onLeave={jest.fn()}
          onPass={jest.fn()}
          onPlayCard={jest.fn()}
          onReplaceWithCOM={jest.fn()}
          onSelectBaseSuit={jest.fn()}
          onSelectNegri={jest.fn()}
        />,
      ) as unknown as typeof renderer;
      await Promise.resolve();
    });

    expect(renderer.root.findAllByProps({ testID: 'game-options-trigger-surface' })).toHaveLength(0);
    expect(renderer.root.findAllByProps({ testID: 'game-options-trigger' })).toHaveLength(0);
    expect(renderer.root.findAllByType(ScoreBoard)).toHaveLength(1);

    await act(async () => renderer.unmount());
  });

  it('renders a human opponent directly and only offers visible moderation when unavailable', async () => {
    const players = [
      game.players[0],
      ...['player-2', 'player-3', 'player-4'].map((seatId, index) => ({
        ...game.players[0],
        socketId: `socket-${index + 2}`,
        seatId: asSeatId(seatId),
        userId: `user-${index + 2}`,
        name: `Player ${index + 2}`,
        team: ((index + 1) % 2) as 0 | 1,
        isHost: false,
      })),
    ];
    let renderer!: {
      toJSON: () => unknown;
      unmount: () => void;
    };

    await act(async () => {
      renderer = TestRenderer.create(
        <GameBoard
          game={{ ...game, players }}
          isHost
          onDeclare={jest.fn()}
          onLeave={jest.fn()}
          onPass={jest.fn()}
          onPlayCard={jest.fn()}
          onReplaceWithCOM={jest.fn()}
          onSelectBaseSuit={jest.fn()}
          onSelectNegri={jest.fn()}
        />,
      ) as unknown as typeof renderer;
      await Promise.resolve();
    });

    const findByTestId = (
      value: unknown,
      testID: string,
    ): { props?: Record<string, unknown>; children?: unknown[] } | null => {
      if (Array.isArray(value)) {
        for (const child of value) {
          const match = findByTestId(child, testID);
          if (match) return match;
        }
        return null;
      }
      if (!value || typeof value !== 'object') return null;

      const node = value as {
        props?: Record<string, unknown>;
        children?: unknown[];
      };
      if (node.props?.testID === testID) return node;
      return findByTestId(node.children ?? [], testID);
    };
    const opponentSlot = findByTestId(
      renderer.toJSON(),
      'opponent-seat-player-2',
    );
    expect(
      flattenStyle(opponentSlot?.props?.style as ViewStyle),
    ).toMatchObject({
      flex: 1,
      minWidth: 0,
      maxWidth: 110,
    });
    expect(opponentSlot?.children?.[0]).toMatchObject({
      props: { testID: 'mock-player-seat-player-2' },
    });
    expect(JSON.stringify(renderer.toJSON())).not.toContain('COMに置換');

    await act(async () => renderer.unmount());
    await act(async () => {
      renderer = TestRenderer.create(
        <GameBoard
          game={{
            ...game,
            players,
            disconnectedSeatIds: [asSeatId('player-2')],
          }}
          isHost
          onDeclare={jest.fn()}
          onLeave={jest.fn()}
          onPass={jest.fn()}
          onPlayCard={jest.fn()}
          onReplaceWithCOM={jest.fn()}
          onSelectBaseSuit={jest.fn()}
          onSelectNegri={jest.fn()}
        />,
      ) as unknown as typeof renderer;
      await Promise.resolve();
    });
    expect(JSON.stringify(renderer.toJSON())).toContain('COMに置換');

    await act(async () => renderer.unmount());
  });

  it('tracks reduce-motion changes while the board remains mounted', async () => {
    let reduceMotionHandler: ((enabled: boolean) => void) | null = null;
    const removeListener = jest.fn();
    jest
      .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
      .mockResolvedValue(false);
    const addEventListenerSpy = jest.spyOn(
      AccessibilityInfo,
      'addEventListener',
    ) as unknown as jest.SpyInstance<
      { remove: () => void },
      [string, (enabled: boolean) => void]
    >;
    addEventListenerSpy.mockImplementation((event, handler) => {
        if (event === 'reduceMotionChanged') {
          reduceMotionHandler = handler;
        }
        return { remove: removeListener };
      });

    let renderer!: {
      root: {
        findByProps: (props: Record<string, unknown>) => {
          props: { accessibilityLabel?: string };
        };
      };
      unmount: () => void;
    };
    await act(async () => {
      renderer = TestRenderer.create(
        <GameBoard
          game={game}
          isHost
          onDeclare={jest.fn()}
          onLeave={jest.fn()}
          onPass={jest.fn()}
          onPlayCard={jest.fn()}
          onReplaceWithCOM={jest.fn()}
          onSelectBaseSuit={jest.fn()}
          onSelectNegri={jest.fn()}
        />,
      ) as unknown as typeof renderer;
      await Promise.resolve();
    });

    const dealtCard = () =>
      renderer.root.findByProps({
        testID: 'mock-dealt-card-player-1-0',
      });
    expect(dealtCard().props.accessibilityLabel).toBe('false');

    await act(async () => {
      reduceMotionHandler?.(true);
    });
    expect(dealtCard().props.accessibilityLabel).toBe('true');

    await act(async () => renderer.unmount());
    expect(removeListener).toHaveBeenCalledTimes(1);
  });
});

describe('GameBoard field mat', () => {
  it('sizes the cushion box square, from the one place that owns the number', () => {
    // The invariant that replaced the old mismatch: fieldCenter and the mat
    // are the same box, so the artwork can never hang past its parent.
    const { Dimensions } = require('react-native') as typeof import('react-native');
    const {
      computeFieldMatSize,
    } = require('@/hooks/useFieldMatSize') as typeof import('@/hooks/useFieldMatSize');
    const { width, height } = Dimensions.get('window');

    let renderer!: {
      root: { findByProps: (props: Record<string, unknown>) => { props: { style?: unknown } } };
      unmount: () => void;
    };
    act(() => {
      renderer = TestRenderer.create(
        <GameBoard
          game={game}
          isHost
          onDeclare={jest.fn()}
          onLeave={jest.fn()}
          onPass={jest.fn()}
          onPlayCard={jest.fn()}
          onReplaceWithCOM={jest.fn()}
          onSelectBaseSuit={jest.fn()}
          onSelectNegri={jest.fn()}
        />,
      ) as unknown as typeof renderer;
    });

    const style = flattenStyle(
      renderer.root.findByProps({ testID: 'field-center' }).props.style as ViewStyle,
    ) as ViewStyle;
    const expected = computeFieldMatSize(width, height);
    expect(style.width).toBe(expected);
    expect(style.height).toBe(expected);
    expect(expected).toBeGreaterThan(164);

    act(() => renderer.unmount());
  });
});

describe('GameBoard open action', () => {
  const renderProBoard = (
    handSize: number,
    onDeclareOpen: jest.Mock,
    actionsDisabled = false,
  ) => {
    let renderer!: {
      root: {
        findAllByProps: (props: Record<string, unknown>) => {
          props: Record<string, unknown>;
        }[];
      };
      unmount: () => void;
    };
    act(() => {
      renderer = TestRenderer.create(
        <GameBoard
          game={{
            ...game,
            gameMode: 'pro',
            players: [{ ...game.players[0], handCount: handSize }],
            ownHand: Array.from({ length: handSize }, (_, index) => 'S-' + String(index + 3)),
            blowState: {
              ...game.blowState,
              currentHighestDeclaration: {
                seatId: asSeatId('player-1'),
                team: 0,
                trumpType: 'zuppe',
                numberOfPairs: 6,
                timestamp: 1,
              },
            },
          }}
          actionsDisabled={actionsDisabled}
          isHost
          onDeclare={jest.fn()}
          onDeclareOpen={onDeclareOpen}
          onLeave={jest.fn()}
          onPass={jest.fn()}
          onPlayCard={jest.fn()}
          onReplaceWithCOM={jest.fn()}
          onSelectBaseSuit={jest.fn()}
          onSelectNegri={jest.fn()}
        />,
      ) as unknown as typeof renderer;
    });
    return renderer;
  };

  const pressByTestId = (
    board: ReturnType<typeof renderProBoard>,
    testID: string,
  ) =>
    act(() => {
      const button = board.root
        .findAllByProps({ testID })
        .find((node) => typeof node.props.onPress === 'function');
      if (!button) throw new Error(`no pressable ${testID}`);
      (button.props.onPress as () => void)();
    });

  // Open sits in the options menu, next to chombo.
  const openMenuItems = (board: ReturnType<typeof renderProBoard>) => {
    pressByTestId(board, 'game-options-trigger');
    return board.root.findAllByProps({ testID: 'game-options-open' });
  };

  it('offers open in the options menu while the player still holds cards', () => {
    const onDeclareOpen = jest.fn();

    const atFive = renderProBoard(5, onDeclareOpen);
    expect(openMenuItems(atFive).length).toBeGreaterThan(0);
    // The hand area no longer carries its own open button.
    expect(atFive.root.findAllByProps({ testID: 'declare-open' })).toHaveLength(0);
    act(() => atFive.unmount());
  });

  it('withholds open while the socket is down', () => {
    const onDeclareOpen = jest.fn();

    const disconnected = renderProBoard(5, onDeclareOpen, true);
    expect(openMenuItems(disconnected)).toHaveLength(0);
    act(() => disconnected.unmount());
  });

  it('asks before opening, and opens only once confirmed', () => {
    type AlertButton = { text?: string; onPress?: () => void };
    const alertSpy = jest
      .spyOn(Alert, 'alert')
      .mockImplementation(() => undefined);
    const onDeclareOpen = jest.fn();
    const board = renderProBoard(5, onDeclareOpen);
    const pressOpen = () => {
      pressByTestId(board, 'game-options-trigger');
      pressByTestId(board, 'game-options-open');
    };
    const buttonsOf = (call: number) =>
      alertSpy.mock.calls[call][2] as AlertButton[];

    pressOpen();
    // The menu is closed before the confirmation asks.
    expect(board.root.findAllByProps({ testID: 'game-options-open' })).toHaveLength(0);
    expect(alertSpy).toHaveBeenCalledTimes(1);
    expect(alertSpy.mock.calls[0][0]).toBe('オープンしますか？');
    expect(onDeclareOpen).not.toHaveBeenCalled();

    act(() => buttonsOf(0).find((b) => b.text === 'キャンセル')?.onPress?.());
    expect(onDeclareOpen).not.toHaveBeenCalled();

    pressOpen();
    act(() => buttonsOf(1).find((b) => b.text === 'オープンする')?.onPress?.());
    expect(onDeclareOpen).toHaveBeenCalledTimes(1);

    act(() => board.unmount());
    alertSpy.mockRestore();
  });
});

describe('GameBoard pro drag gating', () => {
  type ProRenderer = {
    root: {
      findAllByProps: (props: Record<string, unknown>) => unknown[];
      findAllByType: (type: typeof Text) => { props: { children?: unknown } }[];
      findByProps: (props: Record<string, unknown>) => {
        props: {
          scrollEnabled?: boolean;
          onPress?: () => void;
          accessibilityActions?: { name: string }[];
          disabled?: boolean;
        };
      };
      findByType: (type: typeof HandFan) => {
        props: {
          cards?: string[];
          onDropAction?: (card: string, action: 'play' | 'negri') => void;
          onDragActiveChange?: (active: boolean) => void;
          negriDropTarget?: unknown;
          onDropPreview?: (action: 'play' | 'negri' | null) => void;
        };
      };
    };
    unmount: () => void;
  };

  const renderProBoard = (
    gamePhase: 'blow' | 'play',
    handlers: { onPlayCard: jest.Mock; onSelectNegri: jest.Mock },
    pendingHandCard: string | null = null,
    overrides: Partial<MobileGameSnapshot> = {},
    pendingFieldCard: string | null = null,
  ) => {
    let renderer!: ProRenderer;
    act(() => {
      renderer = TestRenderer.create(
        <GameBoard
          game={{
            ...game,
            gameMode: 'pro',
            gamePhase,
            blowState: {
              ...game.blowState,
              currentHighestDeclaration: {
                seatId: asSeatId('player-1'),
                team: 0,
                trumpType: 'zuppe',
                numberOfPairs: 6,
                timestamp: 1,
              },
            },
            ...overrides,
          }}
          isHost
          onDeclare={jest.fn()}
          onLeave={jest.fn()}
          onPass={jest.fn()}
          onPlayCard={handlers.onPlayCard}
          onReplaceWithCOM={jest.fn()}
          onSelectBaseSuit={jest.fn()}
          onSelectNegri={handlers.onSelectNegri}
          pendingHandCard={pendingHandCard}
          pendingFieldCard={pendingFieldCard}
        />,
      ) as unknown as ProRenderer;
    });
    return renderer;
  };

  it('draws a played card on the field before the server answers', () => {
    const handlers = { onPlayCard: jest.fn(), onSelectNegri: jest.fn() };
    const [sent] = game.ownHand;
    const renderer = renderProBoard('play', handlers, sent, {}, sent);
    const field = (renderer as unknown as TestRenderer.ReactTestRenderer).root
      .findByProps({ testID: 'field-center' });

    expect(field.findAllByProps({ testID: `mock-playing-card-${sent}` })).not.toHaveLength(0);

    act(() => renderer.unmount());
  });

  it('keeps a card set aside as Negri off the field', () => {
    const handlers = { onPlayCard: jest.fn(), onSelectNegri: jest.fn() };
    const [sent] = game.ownHand;
    const renderer = renderProBoard('play', handlers, sent);
    const field = (renderer as unknown as TestRenderer.ReactTestRenderer).root
      .findByProps({ testID: 'field-center' });

    expect(field.findAllByProps({ testID: `mock-playing-card-${sent}` })).toHaveLength(0);

    act(() => renderer.unmount());
  });

  it('leaves a sent card out of the hand until the server answers', () => {
    const handlers = { onPlayCard: jest.fn(), onSelectNegri: jest.fn() };
    const [sent, ...rest] = game.ownHand;
    const renderer = renderProBoard('play', handlers, sent);

    expect(renderer.root.findByType(HandFan).props.cards).toEqual(rest);

    act(() => renderer.unmount());
  });

  it('offers no drop target during the blow phase', () => {
    const handlers = { onPlayCard: jest.fn(), onSelectNegri: jest.fn() };
    const renderer = renderProBoard('blow', handlers);

    const handFan = renderer.root.findByType(HandFan);
    expect(handFan.props.negriDropTarget).toBeUndefined();
    act(() => {
      handFan.props.onDropAction?.('S-3', 'play');
      handFan.props.onDropAction?.('S-3', 'negri');
    });
    expect(handlers.onPlayCard).not.toHaveBeenCalled();
    expect(handlers.onSelectNegri).not.toHaveBeenCalled();

    act(() => renderer.unmount());
  });

  it.each(['play', 'negri'] as const)('drops to %s during the play phase', (action) => {
    const handlers = { onPlayCard: jest.fn(), onSelectNegri: jest.fn() };
    const renderer = renderProBoard('play', handlers);

    const handFan = renderer.root.findByType(HandFan);
    act(() => {
      handFan.props.onDropAction?.('S-3', action);
    });
    expect(action === 'play' ? handlers.onPlayCard : handlers.onSelectNegri).toHaveBeenCalledWith('S-3');

    act(() => renderer.unmount());
  });

  it('shows no hint about where to drag', () => {
    const handlers = { onPlayCard: jest.fn(), onSelectNegri: jest.fn() };
    const renderer = renderProBoard('play', handlers);

    const texts = renderer.root
      .findAllByType(Text)
      .map((node) => [node.props.children].flat().join(''));
    expect(texts.filter((text) => /[↑↓]/.test(text))).toEqual([]);

    act(() => renderer.unmount());
  });

  it('makes the frame the Negri target only while a Negri can be placed', () => {
    const handlers = { onPlayCard: jest.fn(), onSelectNegri: jest.fn() };
    const open = renderProBoard('play', handlers);
    expect(open.root.findByType(HandFan).props.negriDropTarget).toBeDefined();
    act(() => open.unmount());

    const placed = renderProBoard('play', handlers, null, {
      negriCard: 'H-4',
      negriSeatId: asSeatId('player-1'),
    });
    expect(placed.root.findByType(HandFan).props.negriDropTarget).toBeUndefined();
    act(() => placed.unmount());

    // Normal mode only shows the frame; the button places the Negri.
    const normal = renderProBoard('play', handlers, null, { gameMode: 'normal' });
    expect(normal.root.findByType(HandFan).props.negriDropTarget).toBeUndefined();
    act(() => normal.unmount());
  });

  it('marks the Negri frame only while a held card is over it', () => {
    const handlers = { onPlayCard: jest.fn(), onSelectNegri: jest.fn() };
    const renderer = renderProBoard('play', handlers);
    const handFan = () => renderer.root.findByType(HandFan);
    const frameMarked = () => {
      const [frame] = (renderer as unknown as TestRenderer.ReactTestRenderer).root
        .findAllByProps({ testID: 'negri-frame' });
      return StyleSheet.flatten(frame.props.style).borderStyle === 'solid';
    };

    act(() => handFan().props.onDragActiveChange?.(true));
    expect(frameMarked()).toBe(false);

    act(() => handFan().props.onDropPreview?.('negri'));
    expect(frameMarked()).toBe(true);

    act(() => handFan().props.onDropPreview?.('play'));
    expect(frameMarked()).toBe(false);

    act(() => handFan().props.onDropPreview?.('negri'));
    act(() => handFan().props.onDragActiveChange?.(false));
    expect(frameMarked()).toBe(false);

    act(() => renderer.unmount());
  });

  it.each<[string, Partial<MobileGameSnapshot>, string | null, boolean, boolean]>([
    ['at the start of the round', {}, null, true, true],
    ['with the first card on its way to the server', {}, 'S-3', true, false],
    ['with a card on the field', {
      currentField: {
        cards: ['H-5'], playedBySeatIds: [asSeatId('player-2')], baseCard: 'H-5', baseSuit: undefined,
        dealerSeatId: asSeatId('player-2'), isComplete: false,
      },
    }, null, true, false],
    // Placing the Negri from a hand with four jacks is a chombo.
    ['with four jacks to show', {
      players: game.players.map((player) => ({ ...player, hasRequiredBroken: true })),
    }, null, true, false],
    ['once the Negri is placed', { negriCard: 'H-4', negriSeatId: asSeatId('player-1') }, null, false, false],
    ['for a spectator', { isSpectator: true }, null, false, false],
    ['in normal mode', { gameMode: 'normal' }, null, true, false],
    ['in normal mode once the Negri is placed', { gameMode: 'normal', negriCard: 'H-4', negriSeatId: asSeatId('player-1') }, null, false, false],
  ])('shows the Negri frame and its guide %s', (_when, overrides, pending, frame, guide) => {
    const handlers = { onPlayCard: jest.fn(), onSelectNegri: jest.fn() };
    const renderer = renderProBoard('play', handlers, pending, overrides);
    const { root } = renderer as unknown as TestRenderer.ReactTestRenderer;

    expect(root.findAllByProps({ testID: 'negri-frame' }).length > 0).toBe(frame);
    expect(root.findAllByType(NegriGuide).length > 0).toBe(guide);

    act(() => renderer.unmount());
  });

  it.each(['pro', 'normal'] as const)('puts the %s-mode Negri under the own seat', (gameMode) => {
    const handlers = { onPlayCard: jest.fn(), onSelectNegri: jest.fn() };
    for (const placed of [{}, { negriCard: 'H-4', negriSeatId: asSeatId('player-1') }]) {
      const renderer = renderProBoard('play', handlers, null, { gameMode, ...placed });
      const { root } = renderer as unknown as TestRenderer.ReactTestRenderer;
      // The row right below the seat, which also holds the Agari at its other end.
      const [row] = root.findAllByProps({ testID: 'hand-instruction-row' });
      expect(row.findAllByProps({ testID: 'self-negri' }).length).toBeGreaterThan(0);
      act(() => renderer.unmount());
    }
  });

  it('guides only the first Negri of a match', () => {
    const handlers = { onPlayCard: jest.fn(), onSelectNegri: jest.fn() };
    const guided = (overrides: Partial<MobileGameSnapshot>) => {
      const renderer = renderProBoard('play', handlers, null, overrides);
      const { root } = renderer as unknown as TestRenderer.ReactTestRenderer;
      const shown = root.findAllByType(NegriGuide).length > 0;
      expect(root.findAllByType(NegriGuideCard).length > 0).toBe(shown);
      act(() => renderer.unmount());
      return shown;
    };

    expect(guided({ matchId: 'match-1' })).toBe(true);
    // Leaving the Negri unplaced in one round keeps the guide for the next.
    expect(guided({ matchId: 'match-1' })).toBe(true);
    guided({ matchId: 'match-1', negriCard: 'H-4', negriSeatId: asSeatId('player-1') });
    expect(guided({ matchId: 'match-1' })).toBe(false);
    expect(guided({ matchId: 'match-2' })).toBe(true);
  });

  it('keeps the hand bright off turn, whether or not the Negri is placed', () => {
    const handlers = { onPlayCard: jest.fn(), onSelectNegri: jest.fn() };
    const cardDisabled = (renderer: ProRenderer) =>
      renderer.root.findByProps({ testID: 'mock-playing-card-S-3' }).props
        .disabled;

    const negriOpen = renderProBoard('play', handlers, null, {
      currentTurnSeatId: asSeatId('player-2'),
    });
    expect(cardDisabled(negriOpen)).toBe(false);
    act(() => negriOpen.unmount());

    const negriPlaced = renderProBoard('play', handlers, null, {
      currentTurnSeatId: asSeatId('player-2'),
      negriCard: 'H-4',
      negriSeatId: asSeatId('player-1'),
    });
    expect(cardDisabled(negriPlaced)).toBe(false);
    act(() => negriPlaced.unmount());
  });

  it.each(['play', 'negri'] as const)('offers %s to a screen reader as to the drag', (action) => {
    const handlers = { onPlayCard: jest.fn(), onSelectNegri: jest.fn() };
    const renderer = renderProBoard('play', handlers);
    const card = () =>
      renderer.root.findByProps({ testID: 'mock-playing-card-S-3' }).props as {
        accessibilityActions?: { name: string }[];
        onAccessibilityAction?: (actionName: string) => void;
      };

    expect(card().accessibilityActions?.map((action) => action.name)).toEqual([
      'play',
      'negri',
    ]);

    act(() => card().onAccessibilityAction?.(action));
    expect(action === 'play' ? handlers.onPlayCard : handlers.onSelectNegri).toHaveBeenCalledWith('S-3');

    act(() => renderer.unmount());
  });

  it('offers no pro moves during the blow phase', () => {
    const handlers = { onPlayCard: jest.fn(), onSelectNegri: jest.fn() };
    const renderer = renderProBoard('blow', handlers);

    expect(
      renderer.root.findByProps({ testID: 'mock-playing-card-S-3' }).props
        .accessibilityActions,
    ).toBeUndefined();

    act(() => renderer.unmount());
  });

  it('allows tapping in pro mode', () => {
    const handlers = { onPlayCard: jest.fn(), onSelectNegri: jest.fn() };
    const renderer = renderProBoard('play', handlers);

    expect(
      renderer.root.findByProps({ testID: 'mock-playing-card-S-3' }).props
        .onPress,
    ).toEqual(expect.any(Function));

    act(() => renderer.unmount());
  });

  it('shows the own Negri face down, for its owner to turn over', () => {
    const handlers = { onPlayCard: jest.fn(), onSelectNegri: jest.fn() };
    const renderer = renderProBoard('play', handlers, null, {
      negriCard: 'H-4',
      negriSeatId: asSeatId('player-1'),
    });
    const root = renderer.root as unknown as {
      findAllByType: (
        type: typeof NegriCard,
      ) => { props: React.ComponentProps<typeof NegriCard> }[];
    };

    expect(root.findAllByType(NegriCard).map((negri) => negri.props)).toEqual([
      { canReveal: true, card: 'H-4', size: 'large' },
    ]);

    act(() => renderer.unmount());
  });

  it('keeps the play board non-scrolling before, during and after dragging', () => {
    const handlers = { onPlayCard: jest.fn(), onSelectNegri: jest.fn() };
    const renderer = renderProBoard('play', handlers);
    const scrollCount = () => renderer.root.findAllByProps({ testID: 'game-board-scroll' }).length;

    expect(scrollCount()).toBe(0);

    const handFan = renderer.root.findByType(HandFan);
    act(() => handFan.props.onDragActiveChange?.(true));
    expect(scrollCount()).toBe(0);

    act(() => handFan.props.onDragActiveChange?.(false));
    expect(scrollCount()).toBe(0);

    act(() => renderer.unmount());
  });
});

describe('GameBoard chombo sheet', () => {
  type ChomboRenderer = {
    root: {
      findAllByProps: (props: Record<string, unknown>) => {
        props: { onPress?: () => void };
      }[];
      findAllByType: (
        type: typeof ChomboReportPanel | typeof ChomboScenarioPanel,
      ) => { props: { players?: { seatId: string }[] } }[];
    };
    unmount: () => void;
  };

  const players = [
    game.players[0],
    ...['player-2', 'player-3', 'player-4'].map((seatId, index) => ({
      ...game.players[0],
      socketId: `socket-${index + 2}`,
      seatId: asSeatId(seatId),
      userId: `user-${index + 2}`,
      name: `Player ${index + 2}`,
      team: ((index + 1) % 2) as 0 | 1,
      isHost: false,
      isCOM: seatId === 'player-3',
    })),
  ];

  const renderChomboBoard = (
    overrides: Partial<MobileGameSnapshot>,
    onSetupChomboScenario?: jest.Mock,
  ) => {
    let renderer!: ChomboRenderer;
    act(() => {
      renderer = TestRenderer.create(
        <GameBoard
          game={{ ...game, gameMode: 'pro', players, ...overrides }}
          isHost
          onDeclare={jest.fn()}
          onLeave={jest.fn()}
          onPass={jest.fn()}
          onPlayCard={jest.fn()}
          onReplaceWithCOM={jest.fn()}
          onReportChombo={jest.fn()}
          onSetupChomboScenario={onSetupChomboScenario}
          onSelectBaseSuit={jest.fn()}
          onSelectNegri={jest.fn()}
        />,
      ) as unknown as ChomboRenderer;
    });
    return renderer;
  };

  const press = (renderer: ChomboRenderer, testID: string) => {
    const node = renderer.root
      .findAllByProps({ testID })
      .find((candidate) => typeof candidate.props.onPress === 'function');
    if (!node) throw new Error(`no pressable ${testID}`);
    act(() => node.props.onPress?.());
  };

  const chomboMenuItems = (renderer: ChomboRenderer) =>
    renderer.root.findAllByProps({ testID: 'game-options-chombo' });

  it('keeps the report off the board until the options menu opens it', () => {
    const renderer = renderChomboBoard({});

    expect(renderer.root.findAllByType(ChomboReportPanel)).toHaveLength(0);

    press(renderer, 'game-options-trigger');
    press(renderer, 'game-options-chombo');

    const panels = renderer.root.findAllByType(ChomboReportPanel);
    expect(panels).toHaveLength(1);
    // COM seats cannot be reported, and nobody reports themselves.
    const targets = panels[0].props.players?.map((player) => player.seatId);
    expect(targets).toEqual(expect.arrayContaining(['player-2', 'player-4']));
    expect(targets).not.toContain('player-3');
    expect(targets).not.toContain('player-1');

    act(() => renderer.unmount());
  });

  it('offers chombo during pro play with only COM to report, and says why nobody is listed', () => {
    const renderer = renderChomboBoard({
      players: players.map((player) =>
        player.team === 1 ? { ...player, isCOM: true } : player,
      ),
    });

    press(renderer, 'game-options-trigger');
    press(renderer, 'game-options-chombo');

    const panels = renderer.root.findAllByType(ChomboReportPanel);
    expect(panels).toHaveLength(1);
    expect(panels[0].props.players).toEqual([]);
    expect(
      renderer.root.findAllByProps({ testID: 'chombo-report-no-targets' }),
    ).not.toHaveLength(0);

    act(() => renderer.unmount());
  });

  it('leaves a human teammate out of the report targets', () => {
    const renderer = renderChomboBoard({
      players: players.map((player) => ({ ...player, isCOM: false })),
    });

    press(renderer, 'game-options-trigger');
    press(renderer, 'game-options-chombo');

    const targets = renderer.root
      .findAllByType(ChomboReportPanel)[0]
      .props.players?.map((player) => player.seatId);
    // player-3 sits on player-1's team.
    expect([...(targets ?? [])].sort()).toEqual(['player-2', 'player-4']);

    act(() => renderer.unmount());
  });

  it('offers no chombo entry outside pro mode', () => {
    const renderer = renderChomboBoard({ gameMode: 'normal' }, jest.fn());

    press(renderer, 'game-options-trigger');
    expect(chomboMenuItems(renderer)).toHaveLength(0);

    act(() => renderer.unmount());
  });

  it('offers the development scenarios in the blow phase and closes after a pick', () => {
    const onSetupChomboScenario = jest.fn();
    const renderer = renderChomboBoard(
      { gamePhase: 'blow' },
      onSetupChomboScenario,
    );

    press(renderer, 'game-options-trigger');
    press(renderer, 'game-options-chombo');

    expect(renderer.root.findAllByType(ChomboReportPanel)).toHaveLength(0);
    expect(renderer.root.findAllByType(ChomboScenarioPanel)).toHaveLength(1);

    press(renderer, 'chombo-scenario-four-jack');

    expect(onSetupChomboScenario).toHaveBeenCalledWith('four-jack');
    expect(renderer.root.findAllByType(ChomboScenarioPanel)).toHaveLength(0);

    act(() => renderer.unmount());
  });

  it('has nothing to open in the blow phase without the development handler', () => {
    const renderer = renderChomboBoard({ gamePhase: 'blow' });

    press(renderer, 'game-options-trigger');
    expect(chomboMenuItems(renderer)).toHaveLength(0);

    act(() => renderer.unmount());
  });
});

describe('GameBoard broken hand action', () => {
  const renderBlowBoard = (
    gameMode: GameMode,
    onRevealBrokenHand: jest.Mock,
    selfFlags: {
      hasBroken?: boolean;
      hasRequiredBroken?: boolean;
      isPasser?: boolean;
    } = { hasRequiredBroken: true },
    blowState: Partial<MobileGameSnapshot['blowState']> = {},
    overrides: Partial<MobileGameSnapshot> = {},
  ) => {
    let renderer!: {
      root: { findAllByProps: (props: Record<string, unknown>) => unknown[] };
      update: (element: React.ReactElement) => void;
      unmount: () => void;
    };
    const board = (changes: Partial<MobileGameSnapshot> = {}) => (
        <GameBoard
          game={{
            ...game,
            gameMode,
            gamePhase: 'blow',
            blowState: { ...game.blowState, ...blowState },
            players: [{ ...game.players[0], ...selfFlags }],
            ...overrides,
            ...changes,
          }}
          isHost
          onDeclare={jest.fn()}
          onRevealBrokenHand={onRevealBrokenHand}
          onLeave={jest.fn()}
          onPass={jest.fn()}
          onPlayCard={jest.fn()}
          onReplaceWithCOM={jest.fn()}
          onSelectBaseSuit={jest.fn()}
          onSelectNegri={jest.fn()}
        />
    );
    act(() => {
      renderer = TestRenderer.create(board()) as unknown as typeof renderer;
    });
    return Object.assign(renderer, {
      change: (changes: Partial<MobileGameSnapshot>) =>
        act(() => renderer.update(board(changes))),
    });
  };

  it('hides the broken hand action once the player has bid or passed', () => {
    const onRevealBrokenHand = jest.fn();

    const passedBoard = renderBlowBoard('pro', onRevealBrokenHand, {
      hasBroken: true,
      isPasser: true,
    });
    expect(
      passedBoard.root.findAllByProps({ onPress: onRevealBrokenHand }),
    ).toHaveLength(0);
    act(() => passedBoard.unmount());

    const declaredBoard = renderBlowBoard(
      'pro',
      onRevealBrokenHand,
      { hasBroken: true },
      {
        declarations: [
          {
            seatId: asSeatId('player-1'),
            trumpType: 'herz',
            numberOfPairs: 6,
            timestamp: 1,
          },
        ],
      },
    );
    expect(
      declaredBoard.root.findAllByProps({ onPress: onRevealBrokenHand }),
    ).toHaveLength(0);
    act(() => declaredBoard.unmount());
  });

  it('offers a manual four-jack reveal only in pro mode', () => {
    const onRevealBrokenHand = jest.fn();

    const proBoard = renderBlowBoard('pro', onRevealBrokenHand);
    expect(
      proBoard.root.findAllByProps({ onPress: onRevealBrokenHand }).length,
    ).toBeGreaterThan(0);
    act(() => proBoard.unmount());

    const normalBoard = renderBlowBoard('normal', onRevealBrokenHand);
    expect(
      normalBoard.root.findAllByProps({ onPress: onRevealBrokenHand }),
    ).toHaveLength(0);
    act(() => normalBoard.unmount());
  });

  it('offers the reveal in pro mode when the agari completes four jacks', () => {
    const onRevealBrokenHand = jest.fn();
    const highest = {
      seatId: asSeatId('player-1'),
      trumpType: 'herz' as const,
      numberOfPairs: 6,
      timestamp: 1,
    };
    const offered = (
      gameMode: GameMode,
      overrides: Partial<MobileGameSnapshot> = {},
    ) => {
      const board = renderBlowBoard(
        gameMode,
        onRevealBrokenHand,
        { hasRequiredBroken: true },
        { currentHighestDeclaration: highest, declarations: [highest] },
        { gamePhase: 'play', ...overrides },
      );
      const count = board.root.findAllByProps({
        onPress: onRevealBrokenHand,
      }).length;
      act(() => board.unmount());
      return count > 0;
    };

    expect(offered('pro')).toBe(true);
    expect(offered('normal')).toBe(false);
    expect(offered('pro', { negriCard: 'J♠' })).toBe(false);
  });

  it.each(['blow', 'play'] as const)(
    'replaces the button with a redeal notice after a reveal in the %s phase',
    (gamePhase) => {
      jest.useFakeTimers();
      try {
        const onRevealBrokenHand = jest.fn();
        const highest = {
          seatId: asSeatId('player-1'),
          trumpType: 'herz' as const,
          numberOfPairs: 6,
          timestamp: 1,
        };
        const board = renderBlowBoard(
          'pro',
          onRevealBrokenHand,
          { hasRequiredBroken: true },
          gamePhase === 'play'
            ? { currentHighestDeclaration: highest, declarations: [highest] }
            : {},
          {
            gamePhase,
            revealedHands: {
              [asSeatId('player-1')]: ['J♠', 'J♣', 'J♥', 'J♦'],
            },
          },
        );
        const shown = (props: Record<string, unknown>) =>
          board.root.findAllByProps(props).length > 0;
        expect(shown({ onPress: onRevealBrokenHand })).toBe(false);
        expect(shown({ testID: 'redeal-pending' })).toBe(true);

        // The server gave up on the redeal, so the reveal has to come back.
        act(() => {
          jest.advanceTimersByTime(10_000);
        });
        expect(shown({ onPress: onRevealBrokenHand })).toBe(true);
        expect(shown({ testID: 'redeal-pending' })).toBe(false);

        board.change({
          revealedHands: {
            [asSeatId('player-1')]: ['J♠', 'J♣', 'J♥', 'J♦'],
          },
        });
        expect(shown({ onPress: onRevealBrokenHand })).toBe(false);
        expect(shown({ testID: 'redeal-pending' })).toBe(true);
        act(() => board.unmount());
      } finally {
        jest.useRealTimers();
      }
    },
  );

  it.each([
    [true, false],
    [false, true],
  ])(
    'asks for a Negri in normal mode with four jacks=%s: %s',
    (hasRequiredBroken, asked) => {
      const highest = {
        seatId: asSeatId('player-1'),
        trumpType: 'herz' as const,
        numberOfPairs: 6,
        timestamp: 1,
      };
      const board = renderBlowBoard(
        'normal',
        jest.fn(),
        { hasRequiredBroken },
        { currentHighestDeclaration: highest, declarations: [highest] },
        { gamePhase: 'play' },
      );
      expect(
        board.root.findAllByProps({
          children: 'ネグリにするカードを選んでください',
        }).length > 0,
      ).toBe(asked);
      act(() => board.unmount());
    },
  );

  it.each(['normal', 'pro'] as const)(
    'offers the broken hand action only for a broken hand in %s mode',
    (gameMode) => {
      const onRevealBrokenHand = jest.fn();

      const plainBoard = renderBlowBoard(gameMode, onRevealBrokenHand, {});
      expect(
        plainBoard.root.findAllByProps({ onPress: onRevealBrokenHand }),
      ).toHaveLength(0);
      act(() => plainBoard.unmount());

      const brokenBoard = renderBlowBoard(gameMode, onRevealBrokenHand, {
        hasBroken: true,
      });
      expect(
        brokenBoard.root.findAllByProps({ onPress: onRevealBrokenHand }).length,
      ).toBeGreaterThan(0);
      act(() => brokenBoard.unmount());
    },
  );
});


describe('GameBoard repeated tap play', () => {
  type Renderer = {
    root: {
      findByProps: (props: Record<string, unknown>) => { props: { onTouchEndCapture?: () => void; onPress?: () => void } };
      findByType: (type: typeof HandFan) => { props: React.ComponentProps<typeof HandFan> };
      findAllByProps: (props: Record<string, unknown>) => { props: { onPress?: () => void } }[];
      findAllByType: (type: typeof Text) => { props: { children?: React.ReactNode } }[];
    };
    update: (element: React.ReactElement) => void;
    unmount: () => void;
  };
  const mount = async (overrides: Partial<React.ComponentProps<typeof GameBoard>> = {}) => {
    const handlers = { onPlayCard: jest.fn(), onSelectNegri: jest.fn() };
    let props: React.ComponentProps<typeof GameBoard> = {
      game, isHost: true, onDeclare: jest.fn(), onLeave: jest.fn(), onPass: jest.fn(),
      onReplaceWithCOM: jest.fn(), onSelectBaseSuit: jest.fn(), ...handlers, ...overrides,
    };
    let renderer!: Renderer;
    await act(async () => { renderer = TestRenderer.create(<ScreenTapBoundary><GameBoard {...props} /></ScreenTapBoundary>) as unknown as Renderer; });
    const fan = () => renderer.root.findByType(HandFan).props;
    const tap = async (card: string) => { await act(async () => { fan().onSelectCard?.(card); }); };
    const update = async (changes: Partial<typeof props>) => {
      props = { ...props, ...changes };
      await act(async () => renderer.update(<ScreenTapBoundary><GameBoard {...props} /></ScreenTapBoundary>));
    };
    return { ...handlers, renderer, fan, tap, update };
  };

  it('marks a seat that passed in the blow on the table', async () => {
    const opponent = (n: number) => ({
      ...game.players[0],
      socketId: `socket-${n}`,
      seatId: asSeatId(`player-${n}`),
      userId: `user-${n}`,
      name: `Player ${n}`,
      team: (n % 2 === 0 ? 1 : 0) as 0 | 1,
      isHost: false,
    });
    const blowGame: MobileGameSnapshot = {
      ...game,
      players: [game.players[0], opponent(2), opponent(3), opponent(4)],
      gamePhase: 'blow',
      currentTurnSeatId: asSeatId('player-4'),
      blowState: {
        ...game.blowState,
        actionHistory: [
          { seatId: asSeatId('player-2'), type: 'pass', timestamp: 1 },
          {
            seatId: asSeatId('player-3'),
            type: 'declare',
            trumpType: 'herz',
            numberOfPairs: 6,
            timestamp: 2,
          },
        ],
      },
    };
    const passBadge = (seat: number) =>
      board.renderer.root
        .findAllByProps({ hasPassed: true })
        .filter(
          (node) =>
            (node.props as { player?: { seatId: string } }).player?.seatId === `player-${seat}`,
        );
    const board = await mount({ game: blowGame });
    expect(passBadge(2)).not.toHaveLength(0);
    expect(passBadge(3)).toHaveLength(0);
    expect(passBadge(4)).toHaveLength(0);
    await board.update({ game: { ...blowGame, gamePhase: 'play' } });
    expect(passBadge(2)).toHaveLength(0);
    await act(async () => board.renderer.unmount());
  });

  it('keeps the normal-mode action slot available after cancelling and omits it in pro and spectator views', async () => {
    const board = await mount();
    expect(board.renderer.root.findAllByProps({ testID: 'hand-action-slot' }).length).toBeGreaterThan(0);
    expect(board.renderer.root.findAllByProps({ testID: 'selected-card-actions' })).toHaveLength(0);
    await board.tap('S-3');
    expect(board.renderer.root.findAllByProps({ testID: 'selected-card-actions' }).length).toBeGreaterThan(0);
    await act(async () => board.renderer.root.findAllByProps({ variant: 'secondary' })[0].props.onPress?.());
    expect(board.renderer.root.findAllByProps({ testID: 'selected-card-actions' })).toHaveLength(0);
    expect(board.renderer.root.findAllByProps({ testID: 'hand-action-slot' }).length).toBeGreaterThan(0);
    await board.update({ game: { ...game, gameMode: 'pro' } });
    expect(board.renderer.root.findAllByProps({ testID: 'hand-action-slot' })).toHaveLength(0);
    await board.update({ game: { ...game, isSpectator: true } });
    expect(board.renderer.root.findAllByProps({ testID: 'hand-action-slot' })).toHaveLength(0);
    await act(async () => board.renderer.unmount());
  });

  it('leaves joining to the room list while watching', async () => {
    const board = await mount({ game: { ...game, isSpectator: true } });
    const labels = board.renderer.root.findAllByType(Text).map((node) => node.props.children);
    expect(labels).not.toContain('rooms.join');
    await act(async () => board.renderer.unmount());
  });

  it('keeps chat available in the iOS and Android game menus', async () => {
    const originalPlatform = Platform.OS;
    try {
      Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
      const board = await mount({ roomId: 'room-1' });
      await act(async () => {
        board.renderer.root.findByProps({ testID: 'game-options-trigger' }).props.onPress?.();
      });
      expect(board.renderer.root.findAllByProps({ testID: 'game-chat-sheet' })).toHaveLength(1);
      await act(async () => board.renderer.unmount());

      Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
      const androidBoard = await mount({ roomId: 'room-1' });
      expect(androidBoard.renderer.root.findAllByProps({ testID: 'game-chat-sheet' })).toHaveLength(1);
      await act(async () => androidBoard.renderer.unmount());
    } finally {
      Object.defineProperty(Platform, 'OS', { configurable: true, value: originalPlatform });
    }
  });

  it.each(['normal', 'pro'] as const)('%s selects then plays without showing pro buttons or sending twice', async (gameMode) => {
    const board = await mount({ game: { ...game, gameMode } });
    await board.tap('S-3');
    expect(board.fan().selectedCard).toBe('S-3');
    expect(board.onPlayCard).not.toHaveBeenCalled();
    expect(board.renderer.root.findAllByProps({ variant: 'secondary' }).length > 0).toBe(gameMode === 'normal');
    await board.tap('H-4');
    expect(board.fan().selectedCard).toBeNull();
    await board.tap('H-4');
    expect(board.fan().selectedCard).toBe('H-4');
    expect(board.onPlayCard).not.toHaveBeenCalled();
    // A state refresh with identical contents must not require selecting again.
    await board.update({ game: { ...game, gameMode } });
    const staleTap = board.fan().onSelectCard;
    await act(async () => { staleTap?.('H-4'); staleTap?.('H-4'); });
    await board.tap('S-3');
    expect(board.onPlayCard).toHaveBeenCalledTimes(1);
    expect(board.onPlayCard).toHaveBeenCalledWith('H-4');
    expect(board.fan().selectedCard).toBeNull();
    await act(async () => board.renderer.unmount());
  });

  it.each(['normal', 'pro'] as const)('%s dims the hand while a sent card waits only in normal mode, and sends no second card', async (gameMode) => {
    const ownGame = { ...game, gameMode };
    const board = await mount({ game: ownGame });
    const isDimmed = () => board.fan().isCardDisabled?.('S-3');
    expect(isDimmed()).toBe(false);
    await board.tap('H-4');
    await board.tap('H-4');
    expect(board.onPlayCard).toHaveBeenCalledTimes(1);
    expect(isDimmed()).toBe(gameMode === 'normal');
    await board.update({ pendingHandCard: 'H-4' });
    expect(isDimmed()).toBe(gameMode === 'normal');
    await board.tap('S-3');
    await board.tap('S-3');
    await act(async () => { board.fan().onDropAction?.('S-3', 'play'); });
    expect(board.fan().selectedCard).toBeNull();
    expect(board.onPlayCard).toHaveBeenCalledTimes(1);
    // A lost connection still dims the hand in both modes.
    await board.update({ pendingHandCard: null, actionsDisabled: true });
    expect(isDimmed()).toBe(true);
    await act(async () => board.renderer.unmount());
  });

  // The server reports the fourth card with isComplete still false.
  const fullField = {
    ...game.currentField!,
    cards: ['9♠', '10♠', 'J♠', 'Q♠'],
    playedBySeatIds: ['player-2', 'player-3', 'player-4', 'player-1'].map(asSeatId),
    baseCard: '9♠',
  };
  const jokerAwaitingSuit = {
    ...game.currentField!,
    cards: ['JOKER'],
    playedBySeatIds: [asSeatId('player-1')],
    baseCard: 'JOKER',
  };

  it.each([
    ['normal', 'a full field', fullField],
    ['pro', 'a full field', fullField],
    ['normal', 'a Joker without its suit', jokerAwaitingSuit],
    ['pro', 'a Joker without its suit', jokerAwaitingSuit],
  ] as const)('%s sends no second card onto %s, and plays once the field is open', async (gameMode, _label, currentField) => {
    const board = await mount({ game: { ...game, gameMode, currentField } });
    expect(board.fan().isCardDisabled?.('S-3')).toBe(gameMode === 'normal');
    await board.tap('S-3');
    await board.tap('S-3');
    expect(board.fan().selectedCard).toBeNull();
    await act(async () => { board.fan().onDropAction?.('S-3', 'play'); });
    expect(board.onPlayCard).not.toHaveBeenCalled();

    await board.update({ game: { ...game, gameMode } });
    await board.tap('S-3');
    await board.tap('S-3');
    expect(board.onPlayCard).toHaveBeenCalledTimes(1);
    await act(async () => board.renderer.unmount());
  });

  it('still offers the Negri in pro mode while a full field waits to be collected', async () => {
    const board = await mount({ game: {
      ...game, gameMode: 'pro', currentField: fullField,
      blowState: { ...game.blowState, currentHighestDeclaration: {
        seatId: asSeatId('player-1'), team: 0, trumpType: 'zuppe', numberOfPairs: 6, timestamp: 1,
      } },
    } });
    expect(board.fan().dropActions).toEqual(['negri']);
    await act(async () => { board.fan().onDropAction?.('S-3', 'negri'); });
    expect(board.onSelectNegri).toHaveBeenCalledWith('S-3');
    await act(async () => board.renderer.unmount());
  });

  it.each(['normal', 'pro'] as const)('%s dismisses from the whole screen but protects the selected card', async (gameMode) => {
    const board = await mount({ game: { ...game, gameMode } });
    const screenTap = () => board.renderer.root.findByProps({ testID: 'screen-tap-boundary' }).props.onTouchEndCapture?.();
    await board.tap('S-3');
    await act(async () => { screenTap(); });
    expect(board.fan().selectedCard).toBeNull();
    expect(board.onPlayCard).not.toHaveBeenCalled();
    await board.tap('S-3');
    await act(async () => {
      screenTap();
      board.renderer.root.findByProps({ testID: 'hand-card-S-3' }).props.onTouchEndCapture?.();
    });
    expect(board.fan().selectedCard).toBe('S-3');
    await board.tap('S-3');
    expect(board.onPlayCard).toHaveBeenCalledTimes(1);
    await act(async () => board.renderer.unmount());
  });

  it('keeps the normal play button usable when screen taps dismiss selection', async () => {
    const board = await mount();
    await board.tap('S-3');
    await act(async () => {
      board.renderer.root.findByProps({ testID: 'screen-tap-boundary' }).props.onTouchEndCapture?.();
      board.renderer.root.findByProps({ testID: 'selected-card-actions' }).props.onTouchEndCapture?.();
    });
    expect(board.fan().selectedCard).toBe('S-3');
    await act(async () => {
      board.renderer.root.findAllByProps({ children: 'プレイ' }).find((node) => node.props.onPress)?.props.onPress?.();
    });
    expect(board.onPlayCard).toHaveBeenCalledWith('S-3');
    await act(async () => board.renderer.unmount());
  });

  it('dismisses a selected card when an unplayable card is touched', async () => {
    const board = await mount({ game: { ...game, ownHand: ['5♠', 'A♥'], currentField: {
      ...game.currentField!, baseCard: '9♠', cards: ['9♠'],
    } } });
    await board.tap('5♠');
    expect(board.fan().isCardDisabled?.('A♥')).toBe(true);
    await act(async () => {
      board.renderer.root.findByProps({ testID: 'screen-tap-boundary' }).props.onTouchEndCapture?.();
      board.renderer.root.findByProps({ testID: 'hand-card-A♥' }).props.onTouchEndCapture?.();
    });
    expect(board.fan().selectedCard).toBeNull();
    expect(board.onPlayCard).not.toHaveBeenCalled();
    await act(async () => board.renderer.unmount());
  });

  it.each(['normal', 'pro'] as const)('%s keeps Negri distinct from a repeated tap', async (gameMode) => {
    const board = await mount({ game: { ...game, gameMode, blowState: {
      ...game.blowState,
      currentHighestDeclaration: { seatId: asSeatId('player-1'), team: 0, trumpType: 'tra', numberOfPairs: 6, timestamp: 1 },
    } } });
    await board.tap('S-3');
    await board.tap('S-3');
    expect(board.onSelectNegri).not.toHaveBeenCalled();
    expect(board.onPlayCard).toHaveBeenCalledTimes(gameMode === 'pro' ? 1 : 0);
    await act(async () => board.renderer.unmount());
  });

  it.each(['normal', 'pro'] as const)('%s clears stale selections across phase, seat, spectator and hand changes', async (gameMode) => {
    const ownGame = { ...game, gameMode };
    const board = await mount({ game: ownGame });
    const changes: Partial<MobileGameSnapshot>[] = [
      { gamePhase: 'blow' }, { youSeatId: asSeatId('other') }, { isSpectator: true },
      { ownHand: ['H-4'] },
    ];
    for (const change of changes) {
      await board.tap('S-3');
      await board.update({ game: { ...ownGame, ...change } });
      // Changing the seat can remove the hand entirely.
      await board.update({ game: ownGame });
      expect(board.fan().selectedCard).toBeNull();
    }
    expect(board.onPlayCard).not.toHaveBeenCalled();
    await act(async () => board.renderer.unmount());
  });

  it.each(['normal', 'pro'] as const)('%s clears selection after a turn change or drag and blocks unavailable actions', async (gameMode) => {
    const ownGame = { ...game, gameMode };
    const board = await mount({ game: ownGame });
    await board.tap('S-3');
    await board.update({ game: { ...ownGame, currentTurnSeatId: asSeatId('other') } });
    expect(board.fan().selectedCard).toBeNull();
    await board.tap('S-3'); await board.tap('S-3');
    expect(board.onPlayCard).not.toHaveBeenCalled();
    await board.update({ game: ownGame });
    await board.tap('S-3');
    await act(async () => board.fan().onDragActiveChange?.(true));
    expect(board.fan().selectedCard).toBeNull();
    await board.update({ pendingHandCard: 'H-4' });
    await board.tap('S-3'); await board.tap('S-3');
    expect(board.onPlayCard).not.toHaveBeenCalled();
    await board.update({ pendingHandCard: null, actionsDisabled: true });
    await board.tap('S-3'); await board.tap('S-3');
    expect(board.onPlayCard).not.toHaveBeenCalled();
    await act(async () => board.renderer.unmount());
  });
});


describe('GameBoard large-card layout', () => {
  it.each([
    ['blow', false, false],
    ['play', false, true],
    ['play', true, true],
    ['round-end', false, true],
  ] as const)('shows the trick tally in %s (spectator=%s): %s', async (phase, spectator, shown) => {
    let renderer!: {
      root: { findAllByProps: (props: Record<string, unknown>) => { props: { children?: unknown } }[] };
      unmount: () => void;
    };
    const won = (winnerTeam: 0 | 1, index: number) => ({
      winnerSeatId: asSeatId(`player-${winnerTeam + 1}`),
      winnerTeam,
      dealerSeatId: asSeatId('player-1'),
      cards: [`${index}♠`, `${index}♥`, `${index}♦`, `${index}♣`],
    });
    await act(async () => {
      renderer = TestRenderer.create(<GameBoard
        game={{ ...game, gamePhase: phase, isSpectator: spectator, fields: [won(0, 5), won(1, 6), won(0, 7)] }} isHost
        onDeclare={jest.fn()} onLeave={jest.fn()} onPass={jest.fn()} onPlayCard={jest.fn()}
        onReplaceWithCOM={jest.fn()} onSelectBaseSuit={jest.fn()} onSelectNegri={jest.fn()}
      />) as unknown as typeof renderer;
    });
    const count = (team: number) =>
      renderer.root.findAllByProps({ testID: `trick-tally-count-${team}` })[0]?.props.children;
    expect([count(0), count(1)]).toEqual(shown ? [2, 1] : [undefined, undefined]);
    await act(async () => renderer.unmount());
  });

  it.each([
    ['play', false, 390, 760, 56],
    ['blow', false, 390, 760, 56],
    ['play', true, 390, 760, 56],
    ['play', false, 320, 540, 48],
    ['blow', true, 320, 540, 48],
  ] as const)('uses equal avatars in %s (spectator=%s, %dx%d)', async (phase, spectator, width, height, expectedSize) => {
    const native = require('react-native') as typeof import('react-native');
    const dimensions = jest.spyOn(native, 'useWindowDimensions').mockReturnValue({ width, height, scale: 1, fontScale: 1 });
    let renderer!: {
      root: {
        findAllByProps: (props: Record<string, unknown>) => { props: { accessibilityValue: { text: string } } }[];
      };
      unmount: () => void;
    };
    const players = [0, 1, 2, 3].map((i) => ({
      ...game.players[0], seatId: asSeatId(`player-${i + 1}`), isHost: i === 0,
    }));
    try {
      await act(async () => {
        renderer = TestRenderer.create(<GameBoard
          game={{ ...game, gamePhase: phase, players, isSpectator: spectator }} isHost
          onDeclare={jest.fn()} onLeave={jest.fn()} onPass={jest.fn()} onPlayCard={jest.fn()}
          onReplaceWithCOM={jest.fn()} onSelectBaseSuit={jest.fn()} onSelectNegri={jest.fn()}
        />) as unknown as typeof renderer;
      });
      const avatar = renderer.root.findAllByProps({ testID: 'mock-player-avatar-player-1' });
      expect(avatar.length).toBeGreaterThan(0);
      expect(avatar[0].props.accessibilityValue.text).toBe(String(expectedSize));
      for (const i of [2, 3, 4]) {
        const seat = renderer.root.findAllByProps({ testID: `mock-player-seat-player-${i}` });
        expect(seat[0].props.accessibilityValue.text).toBe(String(expectedSize));
      }
    } finally {
      await act(async () => renderer?.unmount());
      dimensions.mockRestore();
    }
  });

  interface LayoutNode {
    props: {
      testID?: string;
      width?: number;
      style?: unknown;
      onLayout?: (event: { nativeEvent: { layout: { width: number; height: number } } }) => void;
    };
    parent: LayoutNode | null;
  }
  type Renderer = {
    root: { findByProps: (props: Record<string, unknown>) => LayoutNode; findByType: (type: typeof HandFan) => LayoutNode };
    unmount: () => void;
  };
  const ancestors = (node: LayoutNode) => {
    const ids: string[] = [];
    for (let parent = node.parent; parent; parent = parent.parent) {
      if (parent.props.testID) ids.push(parent.props.testID);
    }
    return ids;
  };

  it.each(['play', 'blow'] as const)('keeps the full-width hand outside the scrolling table in %s', async (phase) => {
    const { useHandFanMetrics } = require('@/hooks/useHandFanMetrics') as typeof import('@/hooks/useHandFanMetrics');
    let renderer!: Renderer;
    await act(async () => {
      renderer = TestRenderer.create(<GameBoard
        game={{ ...game, gamePhase: phase }} isHost onDeclare={jest.fn()} onLeave={jest.fn()}
        onPass={jest.fn()} onPlayCard={jest.fn()} onReplaceWithCOM={jest.fn()}
        onSelectBaseSuit={jest.fn()} onSelectNegri={jest.fn()}
      />) as unknown as Renderer;
    });
    const fan = renderer.root.findByType(HandFan);
    expect(ancestors(fan)).toContain('game-hand-dock');
    expect(ancestors(fan)).not.toContain('game-board-scroll');
    if (phase === 'play') {
      expect(ancestors(renderer.root.findByProps({ testID: 'self-player-info' }))).toContain('field-self-info');
      expect(renderer.root.findByProps({ testID: 'game-board-content' })).toBeDefined();
    } else {
      expect(renderer.root.findByProps({ testID: 'game-board-scroll' })).toBeDefined();
    }
    const hand = renderer.root.findByProps({ testID: 'full-width-hand' });
    await act(async () => hand.props.onLayout?.({ nativeEvent: { layout: { width: 320, height: 200 } } }));
    expect(useHandFanMetrics).toHaveBeenLastCalledWith(300, 2, 1);
    await act(async () => renderer.unmount());
  });

  it('places won tricks below the fan in the hand dock and omits the play instruction', async () => {
    let renderer!: {
      root: {
        findByType: (type: typeof CompletedTrickPiles | typeof HandFan) => LayoutNode;
        findAllByProps: (props: Record<string, unknown>) => LayoutNode[];
        findByProps: (props: Record<string, unknown>) => { props: { children: { props: { testID?: string } }[] } };
      };
      unmount: () => void;
    };
    await act(async () => {
      renderer = TestRenderer.create(<GameBoard game={game} isHost onDeclare={jest.fn()}
        onLeave={jest.fn()} onPass={jest.fn()} onPlayCard={jest.fn()} onReplaceWithCOM={jest.fn()}
        onSelectBaseSuit={jest.fn()} onSelectNegri={jest.fn()}
      />) as unknown as typeof renderer;
    });
    expect(ancestors(renderer.root.findByType(CompletedTrickPiles))).toContain('game-hand-dock');
    expect(ancestors(renderer.root.findByType(CompletedTrickPiles))).not.toContain('full-width-hand');
    expect(ancestors(renderer.root.findByType(HandFan))).toContain('full-width-hand');
    const dock = renderer.root.findByProps({ testID: 'game-hand-dock' });
    expect(dock.props.children[0].props.testID).toBe('full-width-hand');
    expect(renderer.root.findAllByProps({ children: 'プレイするカードを選んでください' })).toHaveLength(0);
    await act(async () => renderer.unmount());
  });

  it.each(['blow', 'play', 'round-end'] as const)('names the bidder and the bid at the top in %s, and marks that seat', async (phase) => {
    const rival = { ...game.players[0], seatId: asSeatId('player-2'), userId: 'user-2', name: 'Player 2', team: 1 as const };
    const board = (seatId: string) => (
      <GameBoard
        game={{
          ...game, gamePhase: phase, players: [game.players[0], rival],
          blowState: {
            ...game.blowState,
            currentHighestDeclaration: { seatId: asSeatId(seatId), trumpType: 'herz', numberOfPairs: 6, timestamp: 1 },
          },
        }}
        isHost onDeclare={jest.fn()} onLeave={jest.fn()} onPass={jest.fn()} onPlayCard={jest.fn()}
        onReplaceWithCOM={jest.fn()} onSelectBaseSuit={jest.fn()} onSelectNegri={jest.fn()}
      />
    );
    let renderer!: {
      root: { findAllByProps: (props: Record<string, unknown>) => LayoutNode[] };
      update: (element: React.ReactElement) => void;
      unmount: () => void;
    };
    await act(async () => { renderer = TestRenderer.create(board('player-2')) as unknown as typeof renderer; });
    const summary = (name: string) => renderer.root.findAllByProps({ children: name })
      .filter((node) => ancestors(node).includes('bid-summary'));
    const rivalMarked = () => renderer.root.findAllByProps({ player: rival, hasWinningBid: true }).length > 0;
    const ownMarked = () => renderer.root.findAllByProps({ testID: 'self-bid' }).length > 0;
    expect(summary('Player 2')).not.toHaveLength(0);
    expect(summary('ヘル (♥) 6組')).not.toHaveLength(0);
    expect([rivalMarked(), ownMarked()]).toEqual([true, false]);

    await act(async () => renderer.update(board('player-1')));
    expect(summary('Player 1')).not.toHaveLength(0);
    // The own seat is not drawn on the round result.
    expect([rivalMarked(), ownMarked()]).toEqual([false, phase !== 'round-end']);
    await act(async () => renderer.unmount());
  });

  it('keeps the Negri target beside the field on a short screen', async () => {
    const native = require('react-native') as typeof import('react-native');
    const dimensions = jest.spyOn(native, 'useWindowDimensions').mockReturnValue({ width: 375, height: 667, scale: 1, fontScale: 1 });
    let renderer!: Renderer;
    try {
      await act(async () => {
        renderer = TestRenderer.create(<GameBoard game={game} isHost onDeclare={jest.fn()}
          onLeave={jest.fn()} onPass={jest.fn()} onPlayCard={jest.fn()} onReplaceWithCOM={jest.fn()}
          onSelectBaseSuit={jest.fn()} onSelectNegri={jest.fn()}
        />) as unknown as Renderer;
      });
      expect(ancestors(renderer.root.findByProps({ testID: 'self-player-info' }))).toContain('field-stage');
      expect(ancestors(renderer.root.findByType(HandFan))).not.toContain('game-board-scroll');
    } finally {
      await act(async () => renderer?.unmount());
      dimensions.mockRestore();
    }
  });

  it('fits the field to the remaining height and sizes the hand from the board height', async () => {
    const { useHandFanMetrics } = require('@/hooks/useHandFanMetrics') as typeof import('@/hooks/useHandFanMetrics');
    let renderer!: Renderer;
    await act(async () => {
      renderer = TestRenderer.create(<GameBoard game={game} isHost onDeclare={jest.fn()}
        onLeave={jest.fn()} onPass={jest.fn()} onPlayCard={jest.fn()} onReplaceWithCOM={jest.fn()}
        onSelectBaseSuit={jest.fn()} onSelectNegri={jest.fn()}
      />) as unknown as Renderer;
    });
    await act(async () => renderer.root.findByProps({ testID: 'game-board' }).props.onLayout?.({ nativeEvent: { layout: { width: 390, height: 500 } } }));
    expect(useHandFanMetrics).toHaveBeenLastCalledWith(expect.any(Number), 2, 500 / 620);
    await act(async () => renderer.root.findByProps({ testID: 'field-stage' }).props.onLayout?.({ nativeEvent: { layout: { width: 390, height: 150 } } }));
    expect(flattenStyle(renderer.root.findByProps({ testID: 'field-center' }).props.style as ViewStyle)).toMatchObject({ width: 149, height: 149 });
    expect(flattenStyle(renderer.root.findByProps({ testID: 'field-self-info' }).props.style as ViewStyle)).toMatchObject({ bottom: 0 });
    await act(async () => renderer.unmount());
  });

  it.each([
    ['base-suit-selector', null],
    ['base-suit-badge', '♥'],
  ] as const)('lays the %s over the field without taking height from it', async (testID, baseSuit) => {
    let renderer!: Renderer;
    await act(async () => {
      renderer = TestRenderer.create(<GameBoard
        game={{
          ...game,
          currentTurnSeatId: game.youSeatId,
          currentField: { ...game.currentField!, cards: ['JOKER'], playedBySeatIds: [game.youSeatId!], baseCard: 'JOKER', baseSuit },
        } as typeof game}
        isHost onDeclare={jest.fn()} onLeave={jest.fn()} onPass={jest.fn()} onPlayCard={jest.fn()}
        onReplaceWithCOM={jest.fn()} onSelectBaseSuit={jest.fn()} onSelectNegri={jest.fn()}
      />) as unknown as Renderer;
    });
    const overlay = renderer.root.findByProps({ testID });
    expect(ancestors(overlay)).toContain('field-stage');
    expect(flattenStyle(overlay.props.style as ViewStyle)).toMatchObject({ position: 'absolute' });
    await act(async () => renderer.unmount());
  });

  it('holds the hand height when the last card is gone', async () => {
    const heights: unknown[] = [];
    for (const ownHand of [game.ownHand, []]) {
      let renderer!: Renderer;
      await act(async () => {
        renderer = TestRenderer.create(<GameBoard game={{ ...game, ownHand }} isHost onDeclare={jest.fn()}
          onLeave={jest.fn()} onPass={jest.fn()} onPlayCard={jest.fn()} onReplaceWithCOM={jest.fn()}
          onSelectBaseSuit={jest.fn()} onSelectNegri={jest.fn()}
        />) as unknown as Renderer;
      });
      const reserve = renderer.root.findByProps({ testID: 'hand-height-reserve' });
      heights.push(flattenStyle(reserve.props.style as ViewStyle).height);
      await act(async () => renderer.unmount());
    }
    expect(heights).toEqual([105, 105]);
  });

  it.each([['standard', 14], ['xlarge', 14 * 1.35]] as const)(
    'holds one line of the turn hint at the %s text size while it is hidden',
    async (preset, height) => {
      let renderer!: Renderer;
      await act(async () => {
        renderer = TestRenderer.create(<FontSizeContext.Provider value={preset}><GameBoard
          game={{ ...game, negriCard: null }}
          isHost onDeclare={jest.fn()} onLeave={jest.fn()} onPass={jest.fn()} onPlayCard={jest.fn()}
          onReplaceWithCOM={jest.fn()} onSelectBaseSuit={jest.fn()} onSelectNegri={jest.fn()}
        /></FontSizeContext.Provider>) as unknown as Renderer;
      });
      const row = renderer.root.findByProps({ testID: 'hand-instruction-row' });
      expect(flattenStyle(row.props.style as ViewStyle).minHeight).toBeCloseTo(height);
      await act(async () => renderer.unmount());
    },
  );

  it('holds the height of the Negri row for the declarer before the Negri is set and while a card is selected', async () => {
    let renderer!: Renderer;
    await act(async () => {
      renderer = TestRenderer.create(<GameBoard
        game={{
          ...game,
          negriCard: null,
          blowState: { ...game.blowState, currentHighestDeclaration: { seatId: game.youSeatId!, trumpType: 'herz', numberOfPairs: 7, timestamp: 1 } },
        } as typeof game}
        isHost onDeclare={jest.fn()} onLeave={jest.fn()} onPass={jest.fn()} onPlayCard={jest.fn()}
        onReplaceWithCOM={jest.fn()} onSelectBaseSuit={jest.fn()} onSelectNegri={jest.fn()}
      />) as unknown as Renderer;
    });
    const rowHeight = () => flattenStyle(
      renderer.root.findByProps({ testID: 'hand-instruction-row' }).props.style as ViewStyle,
    ).minHeight;
    expect(rowHeight()).toBe(42);
    // The name sits under the frame and takes no height from the field.
    const specialCards = renderer.root.findByProps({ testID: 'self-special-cards' });
    expect(flattenStyle(specialCards.props.style as ViewStyle).marginBottom).toBe(-14);
    const fan = renderer.root.findByType(HandFan) as unknown as { props: { onSelectCard?: (card: string) => void } };
    await act(async () => fan.props.onSelectCard?.(game.ownHand[0]));
    expect(renderer.root.findByProps({ testID: 'selected-card-actions' })).toBeDefined();
    expect(rowHeight()).toBe(42);
    await act(async () => renderer.unmount());
  });
});
