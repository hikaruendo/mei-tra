import { act, render, screen } from '@testing-library/react';
import { PlayerAvatar } from '@/components/game/PlayerAvatar';
import { publicPlayerProfileApi } from '@/lib/api/public-player-profile';
import { clearPlayerProfileCache } from '@/lib/utils/profileUtils';
import type { Player } from '@/types/game.types';

const mockAuth = { getAccessToken: jest.fn(async () => 'token') };
jest.mock('@/hooks/useAuth', () => ({ useAuth: () => mockAuth }));
jest.mock('@/lib/api/public-player-profile', () => ({ publicPlayerProfileApi: { fetchProfile: jest.fn() } }));
jest.mock('next-intl', () => ({ useLocale: () => 'en', useTranslations: () => (key: string) => key }));

const fetchProfile = publicPlayerProfileApi.fetchProfile as jest.Mock;
const player = (overrides: Partial<Player> = {}) =>
  ({ seatId: 's', userId: 'u', name: 'Alice', isAuthenticated: true, isCOM: false, team: 0, handCount: 0, ...overrides }) as unknown as Player;
const show = async (element: React.ReactElement) => { await act(async () => { render(element); }); };

beforeEach(() => {
  fetchProfile.mockReset();
  clearPlayerProfileCache();
  fetchProfile.mockResolvedValue({ id: 'u', displayName: 'Alice', avatarUrl: null, wornTitle: { key: 'senryo', name: { ja: '千両役者', en: 'Senryo Star' } } });
});

it.each(['stacked', 'inline'] as const)('shows the worn title under the name in the %s seat', async (layout) => {
  await show(<PlayerAvatar player={player()} layout={layout} />);
  expect(screen.getByText('Senryo Star')).toBeInTheDocument();
});

it('drops the title when a COM takes the seat over', async () => {
  let rerender!: (element: React.ReactElement) => void;
  await act(async () => { ({ rerender } = render(<PlayerAvatar player={player()} />)); });
  await act(async () => { rerender(<PlayerAvatar player={player({ isCOM: true, userId: undefined, name: 'COM' })} />); });
  expect(screen.queryByText('Senryo Star')).not.toBeInTheDocument();
});

it('keeps the title when reading it again fails, but not for the next player', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  let rerender!: (element: React.ReactElement) => void;
  await act(async () => { ({ rerender } = render(<PlayerAvatar player={player()} />)); });
  fetchProfile.mockRejectedValue(new Error('offline'));
  clearPlayerProfileCache('u');
  await act(async () => { rerender(<PlayerAvatar player={player({ profileRevision: 1 })} />); });
  expect(fetchProfile).toHaveBeenCalledTimes(2);
  expect(screen.getByText('Senryo Star')).toBeInTheDocument();
  await act(async () => { rerender(<PlayerAvatar player={player({ userId: 'next', name: 'Bob' })} />); });
  expect(screen.getByText('Bob')).toBeInTheDocument();
  expect(screen.queryByText('Senryo Star')).not.toBeInTheDocument();
  warn.mockRestore();
});

it.each([undefined, null, { key: 'a-title-from-the-future', name: { ja: '未来', en: 'Future' } }])('shows no title for %s', async (wornTitle) => {
  fetchProfile.mockResolvedValue({ id: 'u', displayName: 'Alice', avatarUrl: null, wornTitle });
  await show(<PlayerAvatar player={player()} />);
  expect(screen.getByText('Alice')).toBeInTheDocument();
  expect(screen.queryByText('Future')).not.toBeInTheDocument();
});
