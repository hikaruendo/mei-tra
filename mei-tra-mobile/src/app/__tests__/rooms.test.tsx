import { asSeatId } from '@meitra/contracts/ids';
import type { RoomContract, RoomPlayerContract } from '@meitra/contracts/room';
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { TextInput, type ViewStyle } from 'react-native';

import RoomsScreen from '../rooms';
import { palette } from '@/theme/palette';

jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: jest.fn().mockResolvedValue(null), setItem: jest.fn().mockResolvedValue(undefined) }));

const mockPush = jest.fn();
const mockButtons: { label: string; onPress: () => unknown; disabled?: boolean; variant?: string; style?: ViewStyle }[] = [];
let mockGame: Record<string, unknown>;
const mockAuthUser = { id: 'user-1', email: 'player@example.com', isAnonymous: false, profile: { defaultPointsToWin: undefined as number | undefined } };
type RoomsRenderer = {
  update: (node: React.ReactNode) => void;
  root: {
    findAllByType: (type: typeof TextInput) => {
      props: { accessibilityLabel?: string; onChangeText: (value: string) => void; value: string };
    }[];
    findAllByProps: (props: Record<string, unknown>) => unknown[];
  };
};

jest.mock('expo-router', () => ({
  Redirect: () => null,
  useRouter: () => ({ push: mockPush }),
  // Runs the callback as if the screen were focused, and again when it changes.
  useFocusEffect: (callback: () => void) => {
    const { useEffect: mockUseEffect } = jest.requireActual('react');
    mockUseEffect(() => callback(), [callback]);
  },
}));

jest.mock('@/context/AuthContext', () => ({
  useAuth: () => ({
    user: mockAuthUser,
    loading: false,
  }),
}));

jest.mock('@/context/GameContext', () => ({
  useGame: () => mockGame,
}));

jest.mock('@/context/LocaleContext', () => ({
  useLocale: jest.fn(),
}));

jest.mock('@/i18n', () => ({
  t: (key: string) => key,
}));

jest.mock('@/components/support/SupportWidget', () => ({ SupportWidget: () => { const { View } = jest.requireActual('react-native'); return <View testID="lobby-support-entry" />; } }));

jest.mock('@/components/ui/BrandHeader', () => ({
  BrandHeader: () => null,
}));

jest.mock('@/components/ui/ConnectionBanner', () => ({
  ConnectionBanner: () => null,
}));

jest.mock('@/components/ui/FeedbackBanner', () => ({
  FeedbackBanner: () => null,
}));

jest.mock('@/components/ui/Screen', () => ({
  Screen: ({ children }: { children: React.ReactNode }) => children,
}));

jest.mock('@/components/ui/Button', () => ({
  Button: ({
    children,
    onPress,
    disabled,
    variant,
    style,
  }: {
    children: string;
    onPress: () => unknown;
    disabled?: boolean;
    variant?: string;
    style?: ViewStyle;
  }) => {
    mockButtons.push({ label: children, onPress, disabled, variant, style });
    return null;
  },
}));

const roomPlayer = (
  overrides: Partial<RoomPlayerContract> = {},
): RoomPlayerContract => ({
  socketId: 'socket-1',
  seatId: asSeatId('seat-1'),
  userId: 'user-1',
  name: 'Player 1',
  team: 0,
  handCount: 0,
  isHost: true,
  isCOM: false,
  hasRequiredBroken: false,
  isReady: true,
  joinedAt: '2026-09-18T00:00:00.000Z',
  ...overrides,
});

const playingRoom = (id: string): RoomContract => ({
  id,
  name: `Room ${id}`,
  hostSeatId: asSeatId('seat-1'),
  status: 'playing',
  players: [
    roomPlayer(),
    roomPlayer({ seatId: asSeatId('seat-2'), userId: undefined, isCOM: true }),
  ],
  settings: {
    maxPlayers: 4,
    isPrivate: false,
    password: null,
    pointsToWin: 5,
    allowSpectators: true,
  },
  createdAt: '2026-09-18T00:00:00.000Z',
  updatedAt: '2026-09-18T00:00:00.000Z',
  lastActivityAt: '2026-09-18T00:00:00.000Z',
});

const labels = () => mockButtons.map((button) => button.label);
const count = (label: string) =>
  labels().filter((candidate) => candidate === label).length;

const render = async () => {
  mockButtons.length = 0;
  let renderer!: RoomsRenderer;
  await act(async () => {
    renderer = TestRenderer.create(<RoomsScreen />) as unknown as RoomsRenderer;
  });
  return renderer;
};

describe('RoomsScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAuthUser.isAnonymous = false;
    mockAuthUser.profile.defaultPointsToWin = undefined;
    mockGame = {
      rooms: [playingRoom('room-1'), playingRoom('room-2')],
      comStrengths: ['normal', 'strong'],
      currentRoom: null,
      game: null,
      connectionStatus: 'connected',
      error: null,
      notice: null,
      recoveryNotice: null,
      refreshRooms: jest.fn(),
      createRoom: jest.fn().mockResolvedValue(true),
      joinRoom: jest.fn().mockResolvedValue(true),
      watchRoom: jest.fn().mockResolvedValue(true),
      clearFeedback: jest.fn(),
    };
  });

  it('restores the chatbot entry after the current room and game are cleared', async () => {
    mockGame.currentRoom = playingRoom('room-1');
    mockGame.game = { roomId: 'room-1' };
    const renderer = await render();
    expect(renderer.root.findAllByProps({ testID: 'lobby-support-entry' })).toHaveLength(0);
    mockGame.currentRoom = null;
    mockGame.game = null;
    await act(async () => renderer.update(<RoomsScreen />));
    expect(renderer.root.findAllByProps({ testID: 'lobby-support-entry' }).length).toBeGreaterThan(0);
  });

  it('offers join and watch for every playing room when the player is in none', async () => {
    await render();

    expect(mockPush).not.toHaveBeenCalled();
    expect(count('rooms.join')).toBe(2);
    expect(count('rooms.watch')).toBe(2);
  });

  it('labels the stacked creation and room-list sections', async () => {
    const renderer = await render();

    expect(renderer.root.findAllByProps({ children: 'rooms.createRoom' }).length).toBeGreaterThan(0);
    expect(renderer.root.findAllByProps({ children: 'rooms.joinable' }).length).toBeGreaterThan(0);
  });

  it('opens the room the server has put the player in', async () => {
    mockGame.currentRoom = playingRoom('room-1');

    await render();

    expect(mockPush).toHaveBeenCalledWith('/room/current');
    // The player's own room offers neither; the other room still does.
    expect(count('rooms.join')).toBe(1);
    expect(count('rooms.watch')).toBe(1);
  });

  it('opens a restored game even before the room itself arrives', async () => {
    mockGame.game = { roomId: 'room-2', isSpectator: false };

    await render();

    expect(mockPush).toHaveBeenCalledWith('/room/current');
    expect(count('rooms.watch')).toBe(1);
  });

  it('leaves navigation to the room state after watching', async () => {
    await render();
    const watch = mockButtons.find((button) => button.label === 'rooms.watch');

    await act(async () => {
      await watch!.onPress();
    });

    expect(mockGame.watchRoom).toHaveBeenCalledWith('room-1');
    // The screen moves only once the context reports the room.
    expect(mockPush).not.toHaveBeenCalled();
  });

  it.each([
    ['rooms.createNormal', 'normal', undefined],
    ['rooms.createPro', 'pro', 'ghost'],
  ])('creates the selected room type via %s', async (label, mode, variant) => {
    const renderer = await render();
    const inputs = renderer.root.findAllByType(TextInput);
    const roomName = inputs.find((input) => input.props.accessibilityLabel === 'rooms.roomName')!;
    const points = inputs.find((input) => input.props.accessibilityLabel === 'rooms.pointsToWin')!;
    act(() => {
      roomName.props.onChangeText(' Test room ');
      points.props.onChangeText('20');
    });
    const button = mockButtons.filter((candidate) => candidate.label === label).slice(-1)[0];
    expect(button?.variant).toBe(variant);

    await act(async () => {
      await button!.onPress();
    });

    expect(mockGame.createRoom).toHaveBeenCalledWith('Test room', 20, mode, 'normal');
  });

  it.each([
    ['rooms.createNormal', 'normal'],
    ['rooms.createPro', 'pro'],
  ])('sends the strong computer strength chosen before %s and returns to normal after creation', async (label, mode) => {
    const renderer = await render();
    type RadioNode = { props: { onPress?: () => void; accessibilityState: { checked: boolean } } };
    const radios = () => (renderer.root.findAllByProps({ accessibilityRole: 'radio' }) as RadioNode[])
      .filter((node): node is RadioNode & { props: { onPress: () => void } } => typeof node.props.onPress === 'function');
    const checked = () => radios().map((radio) => radio.props.accessibilityState.checked);
    expect(checked()).toEqual([true, false]);
    expect(renderer.root.findAllByProps({ children: 'rooms.comStrengthStrongDescription' })).toHaveLength(0);

    act(() => radios()[1].props.onPress());
    expect(checked()).toEqual([false, true]);
    expect(renderer.root.findAllByProps({ children: 'rooms.comStrengthStrongDescription' }).length).toBeGreaterThan(0);

    await act(async () => { await mockButtons.filter((b) => b.label === label).slice(-1)[0].onPress(); });

    expect(mockGame.createRoom).toHaveBeenCalledWith('rooms.defaultRoomName', 17, mode, 'strong');
    expect(checked()).toEqual([true, false]);
  });

  it('hides the strength choice and creates ふつう rooms while the server offers only ふつう', async () => {
    mockGame.comStrengths = ['normal'];
    const renderer = await render();
    expect(renderer.root.findAllByProps({ accessibilityRole: 'radio' })).toHaveLength(0);

    await act(async () => { await mockButtons.filter((b) => b.label === 'rooms.createNormal').slice(-1)[0].onPress(); });

    expect(mockGame.createRoom).toHaveBeenCalledWith('rooms.defaultRoomName', 17, 'normal', 'normal');
  });

  it('marks only rooms with strong computers in the list', async () => {
    const withStrength = (id: string, comStrength?: 'normal' | 'strong') => {
      const room = playingRoom(id);
      return { ...room, settings: { ...room.settings, comStrength } };
    };
    mockGame.rooms = [withStrength('strong', 'strong'), withStrength('normal', 'normal'), withStrength('unset')];
    const renderer = await render();

    const badges = (renderer.root.findAllByProps({ children: 'rooms.strongComBadge' }) as { type: unknown }[])
      .filter((node) => typeof node.type === 'string');
    expect(badges).toHaveLength(1);
  });

  it('uses distinct bright and dark fills and shows descriptions only when tapped', async () => {
    const renderer = await render();

    const normal = mockButtons.find((button) => button.label === 'rooms.createNormal');
    const pro = mockButtons.find((button) => button.label === 'rooms.createPro');
    expect(normal?.style).toMatchObject({
      backgroundColor: palette.roomCreation.normalBackground,
      borderColor: palette.roomCreation.normalBorder,
    });
    expect(pro?.style).toMatchObject({
      backgroundColor: palette.roomCreation.proBackground,
      borderColor: palette.roomCreation.proBorder,
    });
    expect(renderer.root.findAllByProps({ children: 'rooms.createNormalDescription' })).toHaveLength(0);
    const info = renderer.root.findAllByProps({ accessibilityLabel: 'rooms.createNormal rooms.modeInfo' })[0] as { props: { onPress: () => void } };
    act(() => info.props.onPress());
    expect(renderer.root.findAllByProps({ children: 'rooms.createNormalDescription' }).length).toBeGreaterThan(0);
    expect(renderer.root.findAllByProps({ children: 'rooms.createProDescription' })).toHaveLength(0);
  });

  it('disables both create actions while a room is being created', async () => {
    let complete!: (value: boolean) => void;
    mockGame.createRoom = jest.fn(() => new Promise<boolean>((resolve) => { complete = resolve; }));
    await render();
    const normal = mockButtons.find((button) => button.label === 'rooms.createNormal')!;
    const pro = mockButtons.find((button) => button.label === 'rooms.createPro')!;

    act(() => {
      void normal.onPress();
      void pro.onPress();
    });
    expect(mockGame.createRoom).toHaveBeenCalledTimes(1);
    expect(mockButtons.filter((button) => button.label.startsWith('rooms.create')).slice(-2).every((button) => button.disabled)).toBe(true);

    await act(async () => { complete(true); });
  });
  it('設定の遅延読込と手入力を区別し、作成後に既定値へ戻す', async () => {
    const tree = await render();
    const input = () => tree.root.findAllByType(TextInput).find(n => n.props.accessibilityLabel === 'rooms.pointsToWin')!;
    expect(input().props.value).toBe('17');
    mockAuthUser.profile.defaultPointsToWin = 20;
    await act(async () => tree.update(<RoomsScreen />));
    expect(input().props.value).toBe('20');
    act(() => input().props.onChangeText('12'));
    mockAuthUser.profile.defaultPointsToWin = 25;
    await act(async () => tree.update(<RoomsScreen />));
    expect(input().props.value).toBe('12');
    await act(async () => { await mockButtons.filter(b => b.label === 'rooms.createNormal').slice(-1)[0].onPress(); });
    expect(mockGame.createRoom).toHaveBeenCalledWith('rooms.defaultRoomName', 12, 'normal', 'normal');
    expect(input().props.value).toBe('25');
  });
  it.each(['normal', 'pro'])('%sの不正な点数はそのまま表示し、作成しない', async mode => {
    const tree = await render();
    const input = () => tree.root.findAllByType(TextInput).find(n => n.props.accessibilityLabel === 'rooms.pointsToWin')!;
    for (const value of ['', '0', '1.5', '1000']) {
      act(() => input().props.onChangeText(value));
      await act(async () => { await mockButtons.filter(b => b.label === (mode === 'normal' ? 'rooms.createNormal' : 'rooms.createPro')).slice(-1)[0].onPress(); });
      expect(input().props.value).toBe(value);
    }
    expect(mockGame.createRoom).not.toHaveBeenCalled();
  });
  it('ゲストは初期値17点で、その部屋だけ点数を変更できる', async () => {
    mockAuthUser.isAnonymous = true; mockAuthUser.profile.defaultPointsToWin = 50;
    const tree = await render();
    const input = () => tree.root.findAllByType(TextInput).find(n => n.props.accessibilityLabel === 'rooms.pointsToWin')!;
    expect(input().props.value).toBe('17');
    act(() => input().props.onChangeText('30'));
    await act(async () => { await mockButtons.filter(b => b.label === 'rooms.createPro').slice(-1)[0].onPress(); });
    expect(mockGame.createRoom).toHaveBeenCalledWith('rooms.defaultRoomName', 30, 'pro', 'normal');
    expect(input().props.value).toBe('17');
  });

});
