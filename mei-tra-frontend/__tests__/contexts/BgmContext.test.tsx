import { act, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { BgmProvider, useBgmSwitch, useBgmTable } from '@/contexts/BgmContext';

const mockPlayer = { attach: jest.fn(() => jest.fn()), play: jest.fn(), unlock: jest.fn() };
let mockAuth: { user: unknown; loading: boolean };
let mockPathname: string;

jest.mock('@/lib/bgm-player', () => ({ WebBgmPlayer: jest.fn(() => mockPlayer) }));
jest.mock('@/hooks/useAuth', () => ({ useAuth: () => mockAuth }));
jest.mock('next/navigation', () => ({ usePathname: () => mockPathname }));

const player = (sound?: boolean) => ({ user: { id: 'u1', profile: { preferences: { sound } } }, loading: false });

function Switch() {
  const { enabled, setEnabled } = useBgmSwitch();
  return <button onClick={() => setEnabled(!enabled)}>{enabled ? 'on' : 'off'}</button>;
}

function Table({ reach = false }) {
  useBgmTable({ playing: true, settling: false, reach, showingResult: false });
  return null;
}

const app = (children?: React.ReactNode) => (
  <StrictMode><BgmProvider><Switch />{children}</BgmProvider></StrictMode>
);

beforeEach(() => {
  jest.clearAllMocks();
  localStorage.clear();
  mockAuth = player(true);
  mockPathname = '/ja';
});

it('plays by default, and the switch is kept in the browser', () => {
  const { unmount } = render(app());
  expect(mockPlayer.play).toHaveBeenLastCalledWith('lobby');

  fireEvent.click(screen.getByText('on'));
  expect(mockPlayer.play).toHaveBeenLastCalledWith(null);
  expect(localStorage.getItem('meitra.bgm')).toBe('off');

  unmount();
  render(app());
  expect(mockPlayer.play).toHaveBeenLastCalledWith(null);

  fireEvent.click(screen.getByText('off'));
  expect(mockPlayer.unlock).toHaveBeenCalled();
  expect(mockPlayer.play).toHaveBeenLastCalledWith('lobby');
});

it('starts off for a player who had turned the game sound off', () => {
  mockAuth = player(false);
  render(app());
  expect(screen.getByText('off')).toBeInTheDocument();
  expect(mockPlayer.play).not.toHaveBeenCalledWith('lobby');
});

it('plays for a visitor without storing a choice', () => {
  mockAuth = { user: null, loading: false };
  render(app());
  expect(mockPlayer.play).toHaveBeenLastCalledWith('home');
  expect(localStorage.getItem('meitra.bgm')).toBeNull();
});

it('follows the table, and forgets it when the page closes', () => {
  const { rerender } = render(app(<Table />));
  expect(mockPlayer.play).toHaveBeenLastCalledWith('match');
  rerender(app(<Table reach />));
  expect(mockPlayer.play).toHaveBeenLastCalledWith('match-reach');
  act(() => rerender(app()));
  expect(mockPlayer.play).toHaveBeenLastCalledWith('lobby');
});

it('is silent on a page without the switch', () => {
  render(<BgmProvider><p>login prompt</p></BgmProvider>);
  expect(mockPlayer.play).toHaveBeenCalled();
  expect(mockPlayer.play).not.toHaveBeenCalledWith('lobby');
});

it('shows off, and turns on with one press, when the profile never loads', () => {
  mockAuth = { user: { id: 'u1', profile: null }, loading: false };
  render(app());
  expect(mockPlayer.play).toHaveBeenLastCalledWith(null);
  fireEvent.click(screen.getByText('off'));
  expect(mockPlayer.play).toHaveBeenLastCalledWith('lobby');
});
