import { act, renderHook } from '@testing-library/react';
import type { RoomContract } from '@meitra/contracts/room';

import { useRoom } from '@/hooks/useRoom';

const mockSocket = {
  connected: true,
  id: 'socket-1',
  on: jest.fn(),
  off: jest.fn(),
  emit: jest.fn(),
  timeout: jest.fn(),
};

jest.mock('@/hooks/useSocket', () => ({
  useSocket: () => ({ socket: mockSocket, isConnected: true, isConnecting: false }),
}));

jest.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: null }),
}));

beforeEach(() => {
  jest.clearAllMocks();
  sessionStorage.clear();
  mockSocket.timeout.mockReturnValue(mockSocket);
});

it.each([
  [undefined, 'normal'],
  ['strong', 'strong'],
] as const)('resolves a successful create acknowledgement with the new room (computer level %s)', async (requestedStrength, sentStrength) => {
  const room = {
    id: 'room-1',
    name: 'Test room',
    hostSeatId: 'seat-1',
    status: 'waiting',
    players: [],
    settings: {
      maxPlayers: 4,
      isPrivate: false,
      password: null,
      pointsToWin: 5,
      allowSpectators: true,
      gameMode: 'pro',
    },
    createdAt: '2026-10-18T00:00:00.000Z',
    updatedAt: '2026-10-18T00:00:00.000Z',
    lastActivityAt: '2026-10-18T00:00:00.000Z',
  } as RoomContract;
  mockSocket.emit.mockImplementation((event, _payload, callback) => {
    if (event === 'create-room') callback(null, { success: true, room });
  });
  const { result } = renderHook(() => useRoom());

  let created = false;
  await act(async () => { created = await result.current.createRoom('Test room', 5, 'pro', requestedStrength); });

  expect(created).toBe(true);
  expect(mockSocket.timeout).toHaveBeenCalledWith(15_000);
  expect(mockSocket.emit).toHaveBeenCalledWith('create-room', {
    name: 'Test room', pointsToWin: 5, gameMode: 'pro', comStrength: sentStrength,
  }, expect.any(Function));
  expect(result.current.currentRoom?.id).toBe('room-1');
});

it('releases the create action after an acknowledgement timeout', async () => {
  mockSocket.emit.mockImplementation((event, _payload, callback) => {
    if (event === 'create-room') callback(new Error('timeout'));
  });
  const { result } = renderHook(() => useRoom());

  let created = true;
  await act(async () => { created = await result.current.createRoom('Test room', 5); });

  expect(created).toBe(false);
  expect(result.current.error).toBe('Room creation timed out');
});


it('retains a finished room omitted from the public list until explicit departure', () => {
  sessionStorage.setItem('roomId', 'finished-room');
  const { result } = renderHook(() => useRoom());
  const handler = (name: string) => mockSocket.on.mock.calls.find(([event]) => event === name)?.[1];
  act(() => handler('rooms-list')([]));
  expect(sessionStorage.getItem('roomId')).toBe('finished-room');
  act(() => handler('back-to-lobby')());
  expect(sessionStorage.getItem('roomId')).toBeNull();
  expect(result.current.currentRoom).toBeNull();
});

it('offers only the COM strengths the server sends with the room list', () => {
  const { result } = renderHook(() => useRoom());
  expect(result.current.comStrengths).toEqual(['normal']);
  const handler = (name: string) => mockSocket.on.mock.calls.find(([event]) => event === name)?.[1];
  act(() => handler('room-options')({ comStrengths: ['normal', 'strong'] }));
  expect(result.current.comStrengths).toEqual(['normal', 'strong']);
  act(() => handler('room-options')({ comStrengths: ['normal'] }));
  expect(result.current.comStrengths).toEqual(['normal']);
});

it.each([
  [[null, 'bold', null] as const, { comPersonalities: [null, 'bold', null] }],
  [[null, null, null] as const, {}],
])('sends the computer personalities %j only when one is chosen', async (choices, sent) => {
  const { result } = renderHook(() => useRoom());
  await act(async () => { void result.current.createRoom('Test room', 5, 'pro', 'strong', [...choices]); });
  expect(mockSocket.emit).toHaveBeenCalledWith('create-room', {
    name: 'Test room', pointsToWin: 5, gameMode: 'pro', comStrength: 'strong', ...sent,
  }, expect.any(Function));
});

it('offers only the personalities the server sends, and none from a server without them', () => {
  const { result } = renderHook(() => useRoom());
  const handler = (name: string) => mockSocket.on.mock.calls.find(([event]) => event === name)?.[1];
  act(() => handler('room-options')({ comStrengths: ['strong'], comPersonalities: ['bold', 'from-a-later-release'] }));
  expect(result.current.comPersonalities).toEqual(['bold']);
  act(() => handler('room-options')({ comStrengths: ['strong'] }));
  expect(result.current.comPersonalities).toEqual([]);
});
