import { asSeatId } from '@meitra/contracts/ids';
import type { RoomContract, RoomPlayerContract } from '@meitra/contracts/room';
import AsyncStorage from '@react-native-async-storage/async-storage';
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { TextInput, type ViewStyle } from 'react-native';

import RoomsScreen from '../rooms';

jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: jest.fn().mockResolvedValue(null), setItem: jest.fn().mockResolvedValue(undefined) }));

jest.mock('@/lib/profile-api', () => ({ updateProfile: jest.fn() }));

const mockPush = jest.fn();
const mockButtons: { label: string; onPress: () => unknown; disabled?: boolean; variant?: string; style?: ViewStyle; description?: string }[] = [];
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
    description,
  }: {
    children: string;
    onPress: () => unknown;
    disabled?: boolean;
    variant?: string;
    style?: ViewStyle;
    description?: string;
  }) => {
    mockButtons.push({ label: children, onPress, disabled, variant, style, description });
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
      comPersonalities: [],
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

  it('offers join and watch for every playing room when the player is in none', async () => {
    await render();

    expect(mockPush).not.toHaveBeenCalled();
    expect(count('rooms.join')).toBe(2);
    expect(count('rooms.watch')).toBe(2);
  });

  it.each([
    ['a seat anyone may ask for', [null], 1],
    ['a seat only this player may take back', ['user-1'], 1],
    ['a seat only someone else may take back', ['user-8'], 0],
    ['no seat', [], 0],
  ])('goes by what the server offers: %s', async (_name, joinSeatOwnerIds, joins) => {
    mockGame.rooms = [{ ...playingRoom('room-1'), joinSeatOwnerIds }];
    await render();
    expect(count('rooms.join')).toBe(joins);
  });

  it('hides join when every COM seat is held for someone else', async () => {
    const heldFor = (userId?: string) => ({
      ...playingRoom('room-1'),
      players: [
        roomPlayer({ userId: 'user-9' }),
        roomPlayer({ seatId: asSeatId('seat-2'), userId, isCOM: true }),
      ],
    });
    mockGame.rooms = [heldFor('user-8')];
    await render();
    expect(count('rooms.join')).toBe(0);
    expect(count('rooms.watch')).toBe(1);

    mockGame.rooms = [heldFor('user-1')];
    await render();
    expect(count('rooms.join')).toBe(1);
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
    ['rooms.createNormal', 'normal', 'success'],
    ['rooms.createPro', 'pro', 'primary'],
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

    expect(mockGame.createRoom).toHaveBeenCalledWith('Test room', 20, mode, 'strong', undefined);
  });

  it.each([
    ['rooms.createNormal', 'normal'],
    ['rooms.createPro', 'pro'],
  ])('sends the normal computer strength chosen before %s and returns to strong after creation', async (label, mode) => {
    const renderer = await render();
    type RadioNode = { props: { onPress?: () => void; accessibilityState: { checked: boolean } } };
    const radios = () => (renderer.root.findAllByProps({ accessibilityRole: 'radio' }) as RadioNode[])
      .filter((node): node is RadioNode & { props: { onPress: () => void } } => typeof node.props.onPress === 'function');
    const checked = () => radios().map((radio) => radio.props.accessibilityState.checked);
    expect(checked()).toEqual([false, true]);

    act(() => radios()[0].props.onPress());
    expect(checked()).toEqual([true, false]);

    await act(async () => { await mockButtons.filter((b) => b.label === label).slice(-1)[0].onPress(); });

    expect(mockGame.createRoom).toHaveBeenCalledWith('rooms.defaultRoomName', 17, mode, 'normal', undefined);
    expect(checked()).toEqual([false, true]);
  });

  describe('with personalities to choose', () => {
    type Node = { type: unknown; props: { onPress?: () => void; accessibilityLabel?: string } };
    const press = (renderer: Awaited<ReturnType<typeof render>>, props: Record<string, unknown>) => act(() => {
      const [node] = (renderer.root.findAllByProps(props) as Node[]).filter((found) => found.props.onPress);
      node.props.onPress!();
    });
    const shows = (renderer: Awaited<ReturnType<typeof render>>, accessibilityLabel: string) =>
      renderer.root.findAllByProps({ accessibilityLabel }).length > 0;

    beforeEach(() => { mockGame.comPersonalities = ['bold', 'steady']; });

    it('sends the one chosen for each computer and returns to the automatic ones after creation', async () => {
      const renderer = await render();
      press(renderer, { accessibilityLabel: 'COM 2: rooms.comPersonalityAuto' });
      press(renderer, { testID: 'com-personality-steady' });
      expect(shows(renderer, 'COM 2: comPersonality.steady.name')).toBe(true);
      expect(shows(renderer, 'COM 1: rooms.comPersonalityAuto')).toBe(true);

      await act(async () => { await mockButtons.filter((b) => b.label === 'rooms.createPro').slice(-1)[0].onPress(); });

      expect(mockGame.createRoom).toHaveBeenCalledWith('rooms.defaultRoomName', 17, 'pro', 'strong', [null, 'steady', null]);
      expect(shows(renderer, 'COM 2: rooms.comPersonalityAuto')).toBe(true);
    });

    it('neither shows nor sends them for weak computers', async () => {
      const renderer = await render();
      press(renderer, { accessibilityLabel: 'COM 1: rooms.comPersonalityAuto' });
      press(renderer, { testID: 'com-personality-bold' });
      press(renderer, { accessibilityRole: 'radio', accessibilityLabel: 'rooms.comStrengthNormal' });
      expect(shows(renderer, 'COM 1: comPersonality.bold.name')).toBe(false);

      await act(async () => { await mockButtons.filter((b) => b.label === 'rooms.createNormal').slice(-1)[0].onPress(); });

      expect(mockGame.createRoom).toHaveBeenCalledWith('rooms.defaultRoomName', 17, 'normal', 'normal', undefined);
    });
  });

  it('hides the strength choice and creates ふつう rooms while the server offers only ふつう', async () => {
    mockGame.comStrengths = ['normal'];
    const renderer = await render();
    expect(renderer.root.findAllByProps({ accessibilityRole: 'radio' })).toHaveLength(0);

    await act(async () => { await mockButtons.filter((b) => b.label === 'rooms.createNormal').slice(-1)[0].onPress(); });

    expect(mockGame.createRoom).toHaveBeenCalledWith('rooms.defaultRoomName', 17, 'normal', 'normal', undefined);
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

  it('fills the modes green and brass on one shape, each with its description on the button', async () => {
    await render();

    const normal = mockButtons.find((button) => button.label === 'rooms.createNormal');
    const pro = mockButtons.find((button) => button.label === 'rooms.createPro');
    expect([normal?.variant, pro?.variant]).toEqual(['success', 'primary']);
    expect(pro?.style).toEqual(normal?.style);
    expect(normal?.description).toBe('rooms.createNormalDescription');
    expect(pro?.description).toBe('rooms.createProDescription');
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
    expect(mockGame.createRoom).toHaveBeenCalledWith('rooms.defaultRoomName', 12, 'normal', 'strong', undefined);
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
    expect(mockGame.createRoom).toHaveBeenCalledWith('rooms.defaultRoomName', 30, 'pro', 'strong', undefined);
    expect(input().props.value).toBe('17');
  });
  it('ゲストが「ルール」で決めた点数を初期値にする', async () => {
    mockAuthUser.isAnonymous = true;
    const stored = jest.mocked(AsyncStorage.getItem).mockImplementation(
      async (key) => key === `default-points-to-win:${mockAuthUser.id}` ? '30' : null);
    const tree = await render();
    expect(tree.root.findAllByType(TextInput).find(n => n.props.accessibilityLabel === 'rooms.pointsToWin')!.props.value).toBe('30');
    stored.mockResolvedValue(null);
  });
});
