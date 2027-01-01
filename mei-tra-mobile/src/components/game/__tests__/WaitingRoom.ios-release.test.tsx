import type { MobileRoom } from '@/types/game';
import { asSeatId } from '@meitra/contracts/ids';
import React from 'react';
import { Platform, ScrollView } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';

import { WaitingRoom } from '../WaitingRoom';
import { Button } from '@/components/ui/Button';
import { getSeatOrderWithSelfBottom } from '@/lib/table-order';
import { flattenStyle } from '@/test-utils/flatten-style';

jest.mock('@/components/social/ChatPanel', () => ({ ChatPanel: () => null }));
jest.mock('@/components/game/PlayerAvatar', () => ({
  // 「friend」だけが称号を付けている。
  PlayerAvatar: ({ player, onWornTitle }: { player: { name: string }; onWornTitle: (title: unknown) => void }) => {
    const { useEffect } = jest.requireActual<typeof import('react')>('react');
    useEffect(() => {
      onWornTitle(player.name === 'friend' ? { key: 'senryo', name: { ja: '千両役者', en: 'Senryo Star' } } : null);
    }, [onWornTitle, player.name]);
    return null;
  },
}));

const room: MobileRoom = {
  id: 'room-1',
  name: 'Test room',
  hostSeatId: asSeatId('host'),
  status: 'waiting',
  players: [],
  settings: {
    maxPlayers: 4,
    isPrivate: false,
    password: null,
    pointsToWin: 5,
    allowSpectators: true,
  },
  createdAt: '2026-09-26T00:00:00.000Z',
  updatedAt: '2026-09-26T00:00:00.000Z',
  lastActivityAt: '2026-09-26T00:00:00.000Z',
};

const props: React.ComponentProps<typeof WaitingRoom> = {
  room,
  currentSeatId: null,
  isHost: false,
  onShuffle: jest.fn(),
  onStart: jest.fn(),
  onLeave: jest.fn(),
  onRemovePlayer: jest.fn(),
  onReplaceWithCOM: jest.fn(),
  onUpdateTeamNames: jest.fn(),
  onUpdateComPersonality: jest.fn(),
};

type Renderer = {
  toJSON: () => unknown;
  root: { findAllByProps: (props: Record<string, unknown>) => unknown[] };
  unmount: () => void;
};

describe('WaitingRoom iOS launch', () => {
  const originalPlatform = Platform.OS;

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: originalPlatform });
  });

  it('keeps the chat entry and sheet on both iOS and Android', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
    let ios!: Renderer;
    await act(async () => { ios = TestRenderer.create(<WaitingRoom {...props} />) as unknown as Renderer; });
    expect(JSON.stringify(ios.toJSON())).toContain('チャット');
    expect(ios.root.findAllByProps({ testID: 'waiting-chat-sheet' })).toHaveLength(1);
    await act(async () => ios.unmount());

    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
    let android!: Renderer;
    await act(async () => { android = TestRenderer.create(<WaitingRoom {...props} />) as unknown as Renderer; });
    expect(JSON.stringify(android.toJSON())).toContain('チャット');
    expect(android.root.findAllByProps({ testID: 'waiting-chat-sheet' })).toHaveLength(1);
    await act(async () => android.unmount());
  });
});

describe('WaitingRoom COM personalities', () => {
  const seat = (name: string, isCOM: boolean, team: 0 | 1) =>
    ({ seatId: asSeatId(name), socketId: '', name, isCOM, team, isReady: true }) as unknown as MobileRoom['players'][number];
  const comRoom: MobileRoom = {
    ...room,
    players: [seat('host', false, 0), seat('COM 1', true, 1), seat('COM 2', true, 0), seat('friend', false, 1)],
    settings: { ...room.settings, comPersonalities: [null, 'whimsical', null] },
  };

  const render = async (extra: Partial<typeof props>) => {
    let screen!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      screen = TestRenderer.create(<WaitingRoom {...props} room={comRoom} currentSeatId="host" {...extra} />);
    });
    const buttons = () =>
      screen.root.findAll(
        (node) => typeof node.props.onPress === 'function' && /^COM \d/.test(node.props.accessibilityLabel ?? ''),
      );
    const button = (com: string) => buttons().find((node) => node.props.accessibilityLabel.startsWith(com));
    return { screen, buttons, button };
  };

  it.each([
    [true, ['退出', 'シャッフル', 'チャット', 'ゲーム開始']],
    [false, ['退出', 'チャット']],
  ])('orders the buttons as the web does (host: %s)', async (isHost, expected) => {
    const { screen } = await render({ isHost });
    const labels = screen.root
      .findAllByType(Button)
      .map((node) => node.props.children)
      .filter((label) => ['退出', 'シャッフル', 'チャット', 'ゲーム開始'].includes(label));
    expect(labels).toEqual(expected);
    await act(async () => screen.unmount());
  });

  it('goes to the next personality on every tap of a COM', async () => {
    const onUpdateComPersonality = jest.fn(() => new Promise<'saved'>(() => undefined));
    const { screen, button } = await render({ isHost: true, onUpdateComPersonality });
    expect(button('COM 1')?.props.accessibilityLabel).toBe('COM 1の性格: おまかせ');
    await act(async () => button('COM 1')?.props.onPress());
    await act(async () => button('COM 1')?.props.onPress());
    expect(onUpdateComPersonality.mock.calls).toEqual([[1, 'bold'], [1, 'trump-saver']]);
    expect(button('COM 1')?.props.accessibilityLabel).toBe('COM 1の性格: キリ温存');
    await act(async () => screen.unmount());
  });

  it('shows the server value again when a tap was refused', async () => {
    const { screen, button } = await render({ isHost: true, onUpdateComPersonality: jest.fn().mockResolvedValue('refused') });
    await act(async () => button('COM 1')?.props.onPress());
    expect(button('COM 1')?.props.accessibilityLabel).toBe('COM 1の性格: おまかせ');
    await act(async () => screen.unmount());
  });

  it('keeps the last tap however long a slow server takes', async () => {
    jest.useFakeTimers();
    const answers: ((result: 'saved') => void)[] = [];
    const onUpdateComPersonality = jest.fn(() => new Promise<'saved'>((resolve) => answers.push(resolve)));
    const { screen, button } = await render({ isHost: true, onUpdateComPersonality });
    await act(async () => button('COM 1')?.props.onPress());
    await act(async () => button('COM 1')?.props.onPress());
    await act(async () => { jest.advanceTimersByTime(10_000); });
    await act(async () => answers[0]('saved'));
    expect(button('COM 1')?.props.accessibilityLabel).toBe('COM 1の性格: キリ温存');
    await act(async () => screen.unmount());
    jest.useRealTimers();
  });

  it('sends a tap lost in a disconnect again once the room is back', async () => {
    const onUpdateComPersonality = jest.fn().mockResolvedValueOnce('unanswered').mockResolvedValue('saved');
    const { screen, button } = await render({ isHost: true, onUpdateComPersonality });
    const show = (choice: 'bold' | null, actionsDisabled: boolean) =>
      act(async () => screen.update(
        <WaitingRoom
          {...props}
          actionsDisabled={actionsDisabled}
          currentSeatId="host"
          isHost
          onUpdateComPersonality={onUpdateComPersonality}
          room={{ ...comRoom, settings: { ...comRoom.settings, comPersonalities: [choice, 'whimsical', null] } }}
        />,
      ));
    const startDisabled = () =>
      screen.root.find((node) => typeof node.props.onPress === 'function' && node.props.children === 'ゲーム開始').props.disabled;
    await show(null, false);
    expect(startDisabled()).toBe(false);
    await act(async () => button('COM 1')?.props.onPress());
    expect(startDisabled()).toBe(true);
    await show(null, true);
    expect(button('COM 1')?.props.accessibilityLabel).toBe('COM 1の性格: 強気');
    expect(onUpdateComPersonality).toHaveBeenCalledTimes(1);
    await show(null, false);
    expect(onUpdateComPersonality.mock.calls).toEqual([[1, 'bold'], [1, 'bold']]);
    expect(startDisabled()).toBe(false);
    await show('bold', false);
    expect(button('COM 1')?.props.accessibilityLabel).toBe('COM 1の性格: 強気');
    expect(onUpdateComPersonality).toHaveBeenCalledTimes(2);
    await act(async () => screen.unmount());
  });

  it('keeps sending a tap the server did not answer while nothing else happens', async () => {
    jest.useFakeTimers();
    const onUpdateComPersonality = jest.fn().mockResolvedValueOnce('unanswered').mockResolvedValueOnce('unanswered').mockResolvedValue('refused');
    const { screen, button } = await render({ isHost: true, onUpdateComPersonality });
    await act(async () => button('COM 1')?.props.onPress());
    await act(async () => { jest.advanceTimersByTime(5_000); });
    expect(onUpdateComPersonality).toHaveBeenCalledTimes(2);
    expect(button('COM 1')?.props.accessibilityLabel).toBe('COM 1の性格: 強気');
    await act(async () => { jest.advanceTimersByTime(5_000); });
    expect(button('COM 1')?.props.accessibilityLabel).toBe('COM 1の性格: おまかせ');
    await act(async () => { jest.advanceTimersByTime(20_000); });
    expect(onUpdateComPersonality).toHaveBeenCalledTimes(3);
    await act(async () => screen.unmount());
    jest.useRealTimers();
  });

  it('keeps the team name the host is typing when a tap updates the room', async () => {
    const named = (red: string): MobileRoom => ({ ...comRoom, settings: { ...comRoom.settings, teamNames: { 0: red, 1: '西軍' } } });
    const { screen } = await render({ isHost: true, room: named('東軍') });
    const show = (next: MobileRoom) =>
      act(async () => screen.update(<WaitingRoom {...props} isHost currentSeatId="host" room={next} />));
    const input = () => screen.root.findAll((node) => typeof node.props.onChangeText === 'function')[0];
    await act(async () => input().props.onChangeText('新しい名前'));
    await show(named('東軍'));
    expect(input().props.value).toBe('新しい名前');
    await show(named('南軍'));
    expect(input().props.value).toBe('新しい名前');
    await act(async () => screen.unmount());
  });

  it('scrolls to the team name fields when the keyboard shrinks the list', async () => {
    const { screen } = await render({ isHost: true });
    const list = () => screen.root.find((node) => node.props.testID === 'waiting-room-scroll' && typeof node.props.onLayout === 'function');
    const scrollToEnd = jest.spyOn(list().instance ?? ScrollView.prototype, 'scrollToEnd');
    await act(async () => list().props.onLayout());
    expect(scrollToEnd).not.toHaveBeenCalled();
    await act(async () => screen.root.findAll((node) => typeof node.props.onFocus === 'function' && node.props.maxLength === 16)[0].props.onFocus());
    await act(async () => list().props.onLayout());
    expect(scrollToEnd).toHaveBeenCalled();
    await act(async () => screen.unmount());
  });

  it('saves a team name from fields that are always open', async () => {
    const onUpdateTeamNames = jest.fn().mockResolvedValue(true);
    const named: MobileRoom = { ...comRoom, settings: { ...comRoom.settings, teamNames: { 0: '東軍', 1: '西軍' } } };
    const { screen } = await render({ isHost: true, room: named, onUpdateTeamNames });
    const inputs = () => screen.root.findAll((node) => typeof node.props.onChangeText === 'function' && node.props.maxLength === 16);
    const save = () => screen.root.find((node) => typeof node.props.onPress === 'function' && node.props.children === '保存');
    const black = () => inputs().filter((node) => node.props.accessibilityLabel === 'チーム名 黒')[0];
    expect(save().props.disabled).toBe(true);
    await act(async () => inputs()[0].props.onChangeText('南軍'));
    await act(async () => black().props.onChangeText(' '));
    await act(async () => save().props.onPress());
    expect(onUpdateTeamNames).toHaveBeenCalledWith({ 0: '南軍' });
    expect(black().props.value).toBe('黒');
    await act(async () => screen.unmount());
  });

  it('stores a name that was typed but not saved before it starts the game', async () => {
    const calls: unknown[] = [];
    let answer: (stored: boolean) => void = () => undefined;
    const named: MobileRoom = { ...comRoom, settings: { ...comRoom.settings, teamNames: { 0: '東軍', 1: '西軍' } } };
    const { screen } = await render({
      isHost: true,
      room: named,
      onUpdateTeamNames: (names) => {
        calls.push(names);
        return new Promise((resolve) => { answer = resolve; });
      },
      onStart: () => calls.push('start'),
    });
    const input = screen.root.findAll((node) => typeof node.props.onChangeText === 'function' && node.props.maxLength === 16)[0];
    await act(async () => input.props.onChangeText('南軍'));
    const start = screen.root.find((node) => typeof node.props.onPress === 'function' && node.props.children === 'ゲーム開始');
    await act(async () => start.props.onPress());
    expect(calls).toEqual([{ 0: '南軍', 1: '西軍' }]);
    await act(async () => answer(true));
    expect(calls).toEqual([{ 0: '南軍', 1: '西軍' }, 'start']);
    await act(async () => screen.unmount());
  });

  it('only shows the personality to the others', async () => {
    const { screen, buttons } = await render({ isHost: false, currentSeatId: 'friend' });
    expect(buttons()).toHaveLength(0);
    expect(JSON.stringify(screen.toJSON())).toContain('気まぐれ');
    await act(async () => screen.unmount());
  });

  it.each([
    ['host', ['host', 'friend', 'COM 2', 'COM 1']],
    ['friend', ['friend', 'COM 2', 'COM 1', 'host']],
  ])('seats everyone as in the match, seen from %s', async (currentSeatId, names) => {
    const { screen } = await render({ currentSeatId });
    const at = (position: string) =>
      screen.root.findAll((node) => node.props.testID === `waiting-seat-${position}`)[0].props.accessibilityLabel as string;
    // 対局の並びは、開始のときに赤と黒を交互にしたもの。
    const inMatch = [comRoom.players[0], comRoom.players[1], comRoom.players[2], comRoom.players[3]];
    expect(getSeatOrderWithSelfBottom(inMatch, currentSeatId).map((player) => player?.name)).toEqual(names);
    ['bottom', 'left', 'top', 'right'].forEach((position, index) => expect(at(position)).toContain(names[index]));
    await act(async () => screen.unmount());
  });

  it('writes the worn title out, and keeps the seats without one as tall', async () => {
    const { screen } = await render({ isHost: true });
    expect(screen.root.findAllByProps({ children: '千両役者' }).length).toBeGreaterThan(0);
    const heights = ['bottom', 'left', 'top', 'right'].map((position) =>
      (flattenStyle(screen.root.findAll((node) => node.props.testID === `waiting-text-${position}`)[0].props.style) as { height: number }).height);
    expect(heights[0]).toBeGreaterThan(0);
    expect(new Set(heights).size).toBe(1);
    await act(async () => screen.unmount());
  });

  // iOS and Android lay out a `flex` item from a basis of 0, whatever its flexBasis says.
  it('leaves the panel the height of its content, so the seats do not collapse', async () => {
    const { screen } = await render({ isHost: true });
    let panel = screen.root.findAll((node) => node.props.testID === 'waiting-room-scroll')[0].parent;
    while (panel && !panel.props.style) panel = panel.parent;
    const style = flattenStyle(panel?.props.style);
    expect(style.borderWidth).toBe(1.5);
    expect(style.flex).toBeUndefined();
    expect(style.flexBasis).toBeUndefined();
    expect(style.flexShrink).toBe(1);
    await act(async () => screen.unmount());
  });

  it('names a seat nobody has taken', async () => {
    const { screen } = await render({ room: { ...comRoom, players: comRoom.players.slice(0, 2) } });
    expect(screen.root.findAll((node) => node.props.testID === 'waiting-seat-top')[0].props.accessibilityLabel).toContain('空席');
    await act(async () => screen.unmount());
  });

  it('offers nothing in a room without personalities', async () => {
    const { screen, buttons } = await render({ isHost: true, room: { ...comRoom, settings: room.settings } });
    expect(buttons()).toHaveLength(0);
    await act(async () => screen.unmount());
  });
});
