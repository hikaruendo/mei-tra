import { render, screen } from '@testing-library/react';
import { RoomList } from '@/components/room/RoomList';
import { RoomStatus } from '@/types/room.types';

let mockRooms: unknown[] = [];
jest.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'viewer' } }) }));
jest.mock('@/hooks/useRoom', () => ({ useRoom: () => ({ availableRooms: mockRooms, comStrengths: ['normal'], currentRoom: null, isConnected: true, isConnecting: false }) }));
jest.mock('@/hooks/useBackendStatus', () => ({ useBackendStatus: () => ({ backendStatus: { status: 'ok', isStarting: false }, isLoading: false }) }));
jest.mock('@/components/profile/GameLogNotice', () => ({ GameLogNotice: () => null }));
jest.mock('@/components/support/SupportWidget', () => ({ SupportWidget: () => null }));
jest.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }));
jest.mock('@/i18n/routing', () => ({ Link: ({ children }: { children: React.ReactNode }) => children }));

const seat = (seatId: string, isCOM: boolean, userId?: string) => ({ seatId, name: seatId, isCOM, userId });

it.each([
  ['空いているCOMの席', undefined, true],
  ['自分のために取ってある席', 'viewer', true],
  ['ほかの人のために取ってある席', 'absent', false],
])('対局中の部屋に%sだけがあるとき', (_name, ownerId, joinable) => {
  mockRooms = [{
    id: 'room', name: 'Room', status: RoomStatus.PLAYING,
    players: [seat('a', false, 'a'), seat('b', false, 'b'), seat('c', false, 'c'), seat('d', true, ownerId)],
    settings: { maxPlayers: 4, pointsToWin: 5, allowSpectators: true },
  }];
  render(<RoomList />);
  expect(Boolean(screen.queryByRole('button', { name: 'room.join' }))).toBe(joinable);
  expect(screen.getByRole('button', { name: 'room.watch' })).toBeInTheDocument();
});
