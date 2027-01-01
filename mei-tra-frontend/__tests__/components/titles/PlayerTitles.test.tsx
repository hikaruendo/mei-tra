import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { PlayerTitleDto, PlayerTitleKey, PlayerTitlesDto } from '@contracts/titles';
import { ProfileApiError } from '@meitra/api-client/profile';
import { NewTitles } from '@/components/titles/NewTitles';
import { PlayerTitlesSection } from '@/components/titles/PlayerTitlesSection';
import { usePlayerTitles } from '@/hooks/usePlayerTitles';
import { playerTitlesApi } from '@/lib/api/player-titles';
import { clearPlayerProfileCache } from '@/lib/utils/profileUtils';

const mockAuth = { user: { id: 'me', isAnonymous: false }, getAccessToken: jest.fn(async () => 'token') };
const mockEmit = jest.fn();
jest.mock('@/hooks/useAuth', () => ({ useAuth: () => mockAuth }));
jest.mock('@/app/socket', () => ({ getExistingSocket: () => ({ connected: true, emit: mockEmit }) }));
jest.mock('@/lib/utils/profileUtils', () => ({ clearPlayerProfileCache: jest.fn() }));
jest.mock('@/lib/api/player-titles', () => ({
  playerTitlesApi: { fetchTitles: jest.fn(), wear: jest.fn(), markSeen: jest.fn() },
}));
jest.mock('next-intl', () => ({
  useLocale: () => 'ja',
  useTranslations: (namespace: string) => (key: string, values: Record<string, string> = {}) => {
    const messages = jest.requireActual('@/messages/ja.json');
    const found = `${namespace}.${key}`.split('.').reduce((node, part) => node[part], messages);
    return String(found).replace(/\{(\w+)\}/g, (_match, name) => values[name]);
  },
}));

const api = playerTitlesApi as jest.Mocked<typeof playerTitlesApi>;
const TITLES: Pick<PlayerTitleDto, 'key' | 'name' | 'measure' | 'target'>[] = [
  { key: 'debut', name: { ja: '初舞台', en: 'First Stage' }, measure: 'matches', target: 1 },
  { key: 'kaomise', name: { ja: '顔見世', en: 'New Face' }, measure: 'matches', target: 10 },
  { key: 'hanamichi', name: { ja: '花道', en: 'Hanamichi' }, measure: 'matches', target: 50 },
  { key: 'tateyakusha', name: { ja: '立役者', en: 'Leading Actor' }, measure: 'matches', target: 200 },
  { key: 'manryo', name: { ja: '万両役者', en: 'Manryo Star' }, measure: 'matches', target: 10_000 },
  { key: 'quartet', name: { ja: '四人衆', en: 'Table of Four' }, measure: 'humanMatches', target: 1 },
];
const titles = (earned: PlayerTitleKey[], worn: PlayerTitleKey | null = null, fresh: PlayerTitleKey[] = []): PlayerTitlesDto => ({
  worn,
  titles: TITLES.map(({ key, target, ...title }) => ({
    ...title,
    key,
    target,
    progress: earned.includes(key) ? target : Math.min(68, target - 1),
    earned: earned.includes(key),
    isNew: fresh.includes(key),
  })),
});

function Result({ loadKey = '1' }: { loadKey?: string | null }) {
  return <NewTitles state={usePlayerTitles(loadKey)} />;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth.user = { id: 'me', isAnonymous: false };
  api.wear.mockResolvedValue();
  api.markSeen.mockResolvedValue();
});

describe('PlayerTitlesSection', () => {
  it('lists every title, with how far the unearned ones are', async () => {
    api.fetchTitles.mockResolvedValue(titles(['debut', 'kaomise', 'hanamichi'], 'hanamichi'));
    render(<PlayerTitlesSection />);
    expect(await screen.findAllByRole('listitem')).toHaveLength(TITLES.length);
    const item = (name: string) => within(screen.getByText(name).closest('li')!);
    expect(item('花道').getByText('付けています')).toBeInTheDocument();
    expect(item('初舞台').getByText('もらいました')).toBeInTheDocument();
    expect(item('立役者').getByText('あと132局')).toBeInTheDocument();
    expect(item('万両役者').getByText('あと9,932局')).toBeInTheDocument();
    expect(item('立役者').queryByRole('button')).not.toBeInTheDocument();
  });

  it('splits the list into matches played and people played with', async () => {
    api.fetchTitles.mockResolvedValue(titles([]));
    render(<PlayerTitlesSection />);
    const matches = within(await screen.findByRole('list', { name: '対局数' }));
    const people = within(screen.getByRole('list', { name: '一緒に遊んだ人' }));
    expect(matches.getAllByRole('listitem')).toHaveLength(5);
    expect(matches.queryByText('四人衆')).not.toBeInTheDocument();
    expect(people.getAllByRole('listitem')).toHaveLength(1);
    expect(people.getByText('四人衆')).toBeInTheDocument();
  });

  it('does not announce at the next result what the list already showed', async () => {
    api.fetchTitles.mockResolvedValue(titles(['debut', 'quartet'], null, ['debut', 'quartet']));
    render(<PlayerTitlesSection />);
    await waitFor(() => expect(api.markSeen).toHaveBeenCalledWith(['debut', 'quartet'], 'token'));
    expect(api.markSeen).toHaveBeenCalledTimes(1);
  });

  it('wears a title and takes it off, and tells the table each time', async () => {
    api.fetchTitles.mockResolvedValue(titles(['debut']));
    render(<PlayerTitlesSection />);
    const button = await screen.findByRole('button', { name: /初舞台/ });
    await act(async () => { fireEvent.click(button); });
    expect(api.wear).toHaveBeenLastCalledWith('debut', 'token');
    expect(button).toHaveAttribute('aria-pressed', 'true');
    await act(async () => { fireEvent.click(button); });
    expect(api.wear).toHaveBeenLastCalledWith(null, 'token');
    expect(button).toHaveAttribute('aria-pressed', 'false');
    expect(clearPlayerProfileCache).toHaveBeenCalledWith('me');
    expect(mockEmit.mock.calls).toEqual([['profile-updated'], ['profile-updated']]);
  });

  it('keeps the worn title when the change fails', async () => {
    api.fetchTitles.mockResolvedValue(titles(['debut']));
    api.wear.mockRejectedValue(new Error('offline'));
    render(<PlayerTitlesSection />);
    const button = await screen.findByRole('button', { name: /初舞台/ });
    await act(async () => { fireEvent.click(button); });
    expect(screen.getByRole('alert')).toHaveTextContent('称号を変えられませんでした');
    expect(button).toHaveAttribute('aria-pressed', 'false');
    expect(mockEmit).not.toHaveBeenCalled();
  });

  it('shows nothing while the server has titles switched off', async () => {
    api.fetchTitles.mockRejectedValue(new ProfileApiError('off', 404));
    const { container } = render(<PlayerTitlesSection />);
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });
});

describe('NewTitles', () => {
  it('announces only the new titles, once, and lets the player wear one', async () => {
    api.fetchTitles.mockResolvedValue(titles(['debut', 'quartet'], null, ['quartet']));
    render(<Result />);
    expect(await screen.findByText('四人衆')).toBeInTheDocument();
    expect(screen.queryByText('初舞台')).not.toBeInTheDocument();
    await waitFor(() => expect(api.markSeen).toHaveBeenCalledWith(['quartet'], 'token'));
    await act(async () => { fireEvent.click(screen.getByRole('button')); });
    expect(api.wear).toHaveBeenCalledWith('quartet', 'token');
    expect(screen.getByRole('button')).toHaveTextContent('付けています');
    expect(api.markSeen).toHaveBeenCalledTimes(1);
  });

  it('asks again for the result of a rematch', async () => {
    api.fetchTitles.mockResolvedValueOnce(titles(['debut'], null, ['debut']));
    const { rerender } = render(<Result loadKey="1" />);
    expect(await screen.findByText('初舞台')).toBeInTheDocument();
    rerender(<Result loadKey={null} />);
    expect(screen.queryByText('初舞台')).not.toBeInTheDocument();
    api.fetchTitles.mockResolvedValueOnce(titles(['debut']));
    await act(async () => { rerender(<Result loadKey="2" />); });
    expect(api.fetchTitles).toHaveBeenCalledTimes(2);
    expect(screen.queryByText('初舞台')).not.toBeInTheDocument();
  });

  it('asks nothing for a guest', async () => {
    mockAuth.user = { id: 'me', isAnonymous: true };
    await act(async () => { render(<Result />); });
    expect(api.fetchTitles).not.toHaveBeenCalled();
  });
});
