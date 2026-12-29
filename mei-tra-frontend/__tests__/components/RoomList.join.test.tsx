import { render, screen } from '@testing-library/react';
import { RoomList } from '@/components/room/RoomList';
import { RoomStatus } from '@/types/room.types';

let mockRooms: unknown[] = [];
let mockError: string | null = null;
jest.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'viewer' } }) }));
jest.mock('@/hooks/useRoom', () => ({ useRoom: () => ({ availableRooms: mockRooms, comStrengths: ['normal'], comPersonalities: [], currentRoom: null, error: mockError, isConnected: true, isConnecting: false }) }));
jest.mock('@/hooks/useBackendStatus', () => ({ useBackendStatus: () => ({ backendStatus: { status: 'ok', isStarting: false }, isLoading: false }) }));
jest.mock('@/components/profile/GameLogNotice', () => ({ GameLogNotice: () => null }));
jest.mock('@/components/support/SupportWidget', () => ({ SupportWidget: () => null }));
jest.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }));
jest.mock('@/i18n/routing', () => ({ Link: ({ children }: { children: React.ReactNode }) => children }));

const seat = (seatId: string, isCOM: boolean, userId?: string) => ({ seatId, name: seatId, isCOM, userId });

const show = (room: object) => {
  mockRooms = [{
    id: 'room', name: 'Room', status: RoomStatus.PLAYING,
    settings: { maxPlayers: 4, pointsToWin: 5, allowSpectators: true },
    ...room,
  }];
  render(<RoomList />);
  return Boolean(screen.queryByRole('button', { name: 'room.join' }));
};

it.each([
  ['誰でも座れる席や、本人を待っている席', [null], true],
  ['自分だけが戻れる席', ['viewer'], true],
  ['ほかの人だけが戻れる席', ['absent'], false],
  ['人だけの席', [], false],
])('サーバーが%sを知らせたとき', (_name, joinSeatOwnerIds, joinable) => {
  const players = ['a', 'b', 'c', 'd'].map((id) => seat(id, false, id));
  expect(show({ players, joinSeatOwnerIds })).toBe(joinable);
});

it.each([
  ['空いているCOMの席', undefined, true],
  ['自分のために取ってある席', 'viewer', true],
  ['ほかの人のために取ってある席', 'absent', false],
])('古いbackendで、対局中の部屋に%sだけがあるとき', (_name, ownerId, joinable) => {
  const players = [seat('a', false, 'a'), seat('b', false, 'b'), seat('c', false, 'c'), seat('d', true, ownerId)];
  expect(show({ players })).toBe(joinable);
  expect(screen.getByRole('button', { name: 'room.watch' })).toBeInTheDocument();
});

it('参加を断られた理由を、英語のまま出さない', () => {
  mockError = 'Only the disconnected player can return to this seat for the first 2 minutes';
  show({ players: [], joinSeatOwnerIds: [null] });
  mockError = null;
  expect(screen.getByText('seatIsWaitingForDisconnectedPlayer')).toBeInTheDocument();
});
