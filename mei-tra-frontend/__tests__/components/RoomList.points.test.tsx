import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { RoomList } from '@/components/room/RoomList';

const mockCreate = jest.fn();
const mockUser = { id: 'viewer', isAnonymous: false, profile: { displayName: 'Viewer', preferences: { defaultPointsToWin: undefined as number | undefined } } };
jest.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: mockUser }) }));
jest.mock('@/hooks/useRoom', () => ({ useRoom: () => ({ availableRooms: [], currentRoom: null, createRoom: mockCreate, isConnected: true, isConnecting: false }) }));
jest.mock('@/hooks/useBackendStatus', () => ({ useBackendStatus: () => ({ backendStatus: { status: 'ok', isStarting: false }, isLoading: false }) }));
jest.mock('@/components/profile/GameLogNotice', () => ({ GameLogNotice: () => null }));
jest.mock('@/components/support/SupportWidget', () => ({ SupportWidget: () => null }));
jest.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }));
const points = () => screen.getByRole('spinbutton', { name: 'room.pointsToWin' });
beforeEach(() => { jest.clearAllMocks(); mockCreate.mockResolvedValue(true); mockUser.isAnonymous = false; mockUser.profile.preferences.defaultPointsToWin = undefined; });

it('遅れて読んだ設定を反映し、入力中の値を上書きせず、作成後は保存値に戻す', async () => {
  const { rerender } = render(<RoomList />);
  expect(points()).toHaveValue(17);
  mockUser.profile.preferences.defaultPointsToWin = 20;
  rerender(<RoomList />);
  expect(points()).toHaveValue(20);
  fireEvent.change(points(), { target: { value: '12' } });
  mockUser.profile.preferences.defaultPointsToWin = 25;
  rerender(<RoomList />);
  expect(points()).toHaveValue(12);
  fireEvent.click(screen.getByRole('button', { name: 'room.createNormal', exact: true }));
  await waitFor(() => expect(points()).toHaveValue(25));
  expect(mockCreate).toHaveBeenCalledWith('room.defaultRoomName', 12, 'normal');
});
it.each(['Normal', 'Pro'])('%sでも不正値は作成処理に渡さない', async mode => {
  render(<RoomList />);
  for (const value of ['', '0', '1.5', '1000']) {
    fireEvent.change(points(), { target: { value } });
    fireEvent.click(screen.getByRole('button', { name: `room.create${mode}`, exact: true }));
    expect(screen.getByRole('alert')).toHaveTextContent('room.invalidVictoryPoints');
  }
  expect(mockCreate).not.toHaveBeenCalled();
});
it('ゲストは保存値を使わず、部屋単位の上書きだけ受け付ける', async () => {
  mockUser.isAnonymous = true; mockUser.profile.preferences.defaultPointsToWin = 50;
  render(<RoomList />);
  expect(points()).toHaveValue(17);
  fireEvent.change(points(), { target: { value: '30' } });
  fireEvent.click(screen.getByRole('button', { name: 'room.createPro', exact: true }));
  await waitFor(() => expect(points()).toHaveValue(17));
  expect(mockCreate).toHaveBeenCalledWith('room.defaultRoomName', 30, 'pro');
});
