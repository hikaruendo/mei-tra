import { act, render, screen } from '@testing-library/react';
import { PlayerAvatar } from '@/components/game/PlayerAvatar';
import { publicPlayerProfileApi } from '@/lib/api/public-player-profile';
import { clearPlayerProfileCache } from '@/lib/utils/profileUtils';
import type { Player } from '@/types/game.types';

const mockAuth = { getAccessToken: jest.fn(async () => 'token') };
jest.mock('@/hooks/useAuth', () => ({ useAuth: () => mockAuth }));
jest.mock('@/lib/api/public-player-profile', () => ({ publicPlayerProfileApi: { fetchProfile: jest.fn() } }));
jest.mock('next-intl', () => ({ useLocale: () => 'en', useTranslations: () => (key: string, values?: { title?: string }) => values?.title ?? key }));

const fetchProfile = publicPlayerProfileApi.fetchProfile as jest.Mock;
const player = (overrides: Partial<Player> = {}) =>
  ({ seatId: 's', userId: 'u', name: 'Alice', isAuthenticated: true, isCOM: false, team: 0, handCount: 0, ...overrides }) as unknown as Player;
const badge = (name = 'Senryo Star') => screen.queryAllByRole('img', { name });
const show = async (element: React.ReactElement) => { await act(async () => { render(element); }); };

beforeEach(() => {
  fetchProfile.mockReset();
  clearPlayerProfileCache();
  fetchProfile.mockResolvedValue({ id: 'u', displayName: 'Alice', avatarUrl: null, wornTitle: { key: 'senryo', name: { ja: '千両役者', en: 'Senryo Star' } } });
});

it('names the worn title under the name before the match', async () => {
  await show(<PlayerAvatar player={player()} layout="inline" />);
  expect(screen.getByText('Senryo Star')).toBeInTheDocument();
});

it('shows only the picture on a seat in play, and still reads the title out', async () => {
  await show(<PlayerAvatar player={player()} />);
  expect(badge()).toHaveLength(1);
  expect(screen.queryByText('Senryo Star')).not.toBeInTheDocument();
});

it('drops the title when a COM takes the seat over', async () => {
  let rerender!: (element: React.ReactElement) => void;
  await act(async () => { ({ rerender } = render(<PlayerAvatar player={player()} />)); });
  await act(async () => { rerender(<PlayerAvatar player={player({ isCOM: true, userId: undefined, name: 'COM' })} />); });
  expect(badge()).toHaveLength(0);
});

it('keeps the title when reading it again fails, but not for the next player', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  let rerender!: (element: React.ReactElement) => void;
  await act(async () => { ({ rerender } = render(<PlayerAvatar player={player()} />)); });
  fetchProfile.mockRejectedValue(new Error('offline'));
  clearPlayerProfileCache('u');
  await act(async () => { rerender(<PlayerAvatar player={player({ profileRevision: 1 })} />); });
  expect(fetchProfile).toHaveBeenCalledTimes(2);
  expect(badge()).toHaveLength(1);
  await act(async () => { rerender(<PlayerAvatar player={player({ userId: 'next', name: 'Bob' })} />); });
  expect(screen.getByText('Bob')).toBeInTheDocument();
  expect(badge()).toHaveLength(0);
  warn.mockRestore();
});

it.each([undefined, null, { key: 'a-title-from-the-future', name: { ja: '未来', en: 'Future' } }])('shows no title for %s', async (wornTitle) => {
  fetchProfile.mockResolvedValue({ id: 'u', displayName: 'Alice', avatarUrl: null, wornTitle });
  await show(<PlayerAvatar player={player()} />);
  expect(screen.getByText('Alice')).toBeInTheDocument();
  expect(badge('Future')).toHaveLength(0);
});
