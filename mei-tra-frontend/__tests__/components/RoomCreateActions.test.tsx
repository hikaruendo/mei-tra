import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import { RoomList } from '@/components/room/RoomList';

const mockCreateRoom = jest.fn();
let mockRooms: unknown[] = [];
let mockComStrengths: string[] = ['normal', 'strong'];
jest.mock('@/i18n/routing', () => ({ Link: ({ children }: { children: React.ReactNode }) => children }));

jest.mock('@/components/support/SupportWidget', () => ({ SupportWidget: () => null }));

jest.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
}));

jest.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ user: { email: 'player@example.com', profile: null } }),
}));

jest.mock('@/hooks/useBackendStatus', () => ({
  useBackendStatus: () => ({ backendStatus: { status: 'ok', isStarting: false }, isLoading: false }),
}));

jest.mock('@/hooks/useRoom', () => ({
  useRoom: () => ({
    availableRooms: mockRooms,
    comStrengths: mockComStrengths,
    createRoom: mockCreateRoom,
    joinRoom: jest.fn(),
    watchRoom: jest.fn(),
    error: null,
    currentRoom: null,
    isConnected: true,
    isConnecting: false,
  }),
}));

beforeEach(() => {
  mockCreateRoom.mockReset().mockResolvedValue(true);
  mockRooms = [];
  mockComStrengths = ['normal', 'strong'];
});

it('separates creation from the searchable room list without an online-status banner', () => {
  render(<RoomList />);

  const createSection = screen.getByRole('region', { name: 'room.create' });
  const listSection = screen.getByRole('region', { name: 'room.title' });
  expect(within(createSection).getByRole('textbox', { name: 'room.roomNameLabel' })).toBeInTheDocument();
  expect(within(createSection).getByRole('spinbutton', { name: 'room.pointsToWin' })).toBeInTheDocument();
  expect(within(createSection).getByRole('button', { name: 'room.createNormal' })).toBeInTheDocument();
  expect(within(createSection).getByRole('button', { name: 'room.createPro' })).toBeInTheDocument();
  expect(within(createSection).getByText('room.createNormalDescription')).toBeInTheDocument();
  expect(within(createSection).getByText('room.createProDescription')).toBeInTheDocument();
  expect(within(createSection).getAllByRole('tooltip')).toHaveLength(2);
  expect(within(within(createSection).getByRole('button', { name: 'room.createNormal' })).queryByText('room.createNormalDescription')).not.toBeInTheDocument();
  expect(within(within(createSection).getByRole('button', { name: 'room.createPro' })).queryByText('room.createProDescription')).not.toBeInTheDocument();
  const info = within(createSection).getByRole('button', { name: 'room.createNormal room.modeInfo' });
  expect(info).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(info);
  expect(info).toHaveAttribute('aria-expanded', 'true');
  expect(mockCreateRoom).not.toHaveBeenCalled();
  fireEvent.click(info);
  expect(info).toHaveAttribute('aria-expanded', 'false');
  expect(within(listSection).getByRole('textbox', { name: 'room.search' })).toBeInTheDocument();
  expect(screen.queryByText('room.backendStatus.ok')).not.toBeInTheDocument();
});

it.each([
  ['room.createNormal', 'normal'],
  ['room.createPro', 'pro'],
])('creates the selected room type via %s with the shared inputs', async (label, mode) => {
  render(<RoomList />);
  fireEvent.change(screen.getByPlaceholderText('room.roomName'), { target: { value: ' Test room ' } });
  fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '20' } });
  fireEvent.click(screen.getByRole('button', { name: label }));

  await waitFor(() => expect(mockCreateRoom).toHaveBeenCalledWith('Test room', 20, mode, 'normal'));
});

it.each([
  ['room.createNormal', 'normal'],
  ['room.createPro', 'pro'],
])('sends the strong computer strength chosen before %s and returns to normal after creation', async (label, mode) => {
  render(<RoomList />);
  const comStrength = screen.getByRole('combobox', { name: 'room.comStrength' });
  expect(comStrength).toHaveValue('normal');
  expect(screen.queryByText('room.comStrengthStrongDescription')).not.toBeInTheDocument();

  fireEvent.change(comStrength, { target: { value: 'strong' } });
  expect(screen.getByText('room.comStrengthStrongDescription')).toBeInTheDocument();
  fireEvent.change(screen.getByPlaceholderText('room.roomName'), { target: { value: 'Strong room' } });
  fireEvent.click(screen.getByRole('button', { name: label }));

  await waitFor(() => expect(mockCreateRoom).toHaveBeenCalledWith('Strong room', 17, mode, 'strong'));
  await waitFor(() => expect(comStrength).toHaveValue('normal'));
});

it('hides the strength choice and creates ふつう rooms while the server offers only ふつう', async () => {
  mockComStrengths = ['normal'];
  render(<RoomList />);
  expect(screen.queryByRole('combobox', { name: 'room.comStrength' })).not.toBeInTheDocument();

  fireEvent.change(screen.getByPlaceholderText('room.roomName'), { target: { value: 'Normal room' } });
  fireEvent.click(screen.getByRole('button', { name: 'room.createNormal' }));

  await waitFor(() => expect(mockCreateRoom).toHaveBeenCalledWith('Normal room', 17, 'normal', 'normal'));
});

it('marks only rooms with strong computers in the list', () => {
  const room = (id: string, comStrength?: 'normal' | 'strong') => ({
    id,
    name: `Room ${id}`,
    status: 'waiting',
    players: [],
    settings: { maxPlayers: 4, isPrivate: false, password: null, pointsToWin: 17, allowSpectators: true, gameMode: 'normal', comStrength },
  });
  mockRooms = [room('strong', 'strong'), room('normal', 'normal'), room('unset')];
  render(<RoomList />);

  const listSection = screen.getByRole('region', { name: 'room.title' });
  expect(within(listSection).getAllByText('room.strongComBadge')).toHaveLength(1);
  expect(within(listSection).getByText('Room strong').parentElement).toHaveTextContent('room.strongComBadge');
});

it('uses the normal mode for Enter and disables both actions until creation finishes', async () => {
  let complete!: (value: boolean) => void;
  mockCreateRoom.mockImplementation(() => new Promise<boolean>((resolve) => { complete = resolve; }));
  render(<RoomList />);
  const normal = screen.getByRole('button', { name: 'room.createNormal' });
  const pro = screen.getByRole('button', { name: 'room.createPro' });
  fireEvent.submit(normal.closest('form')!);

  expect(mockCreateRoom).toHaveBeenCalledWith(expect.any(String), 17, 'normal', 'normal');
  expect(normal).toBeDisabled();
  expect(pro).toBeDisabled();

  complete(true);
  await waitFor(() => expect(normal).toBeEnabled());
});

it('disables both actions while the socket is unavailable', () => {
  render(<RoomList isConnected={false} />);
  expect(screen.getByRole('button', { name: 'room.createNormal' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'room.createPro' })).toBeDisabled();
});
