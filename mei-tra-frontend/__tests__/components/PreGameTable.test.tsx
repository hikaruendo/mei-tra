import { act, fireEvent, render, screen } from '@testing-library/react';
import type { ComPersonalityName } from '@contracts/game';
import { PreGameTable } from '@/components/game/PreGameTable';
import messages from '@/messages/ja.json';
import type { Player } from '@/types/game.types';

jest.mock('next-intl', () => {
  // The same function on every render: the team names are memoised on it.
  const translate = (key: string, values: Record<string, string> = {}) => {
    const found = key
      .split('.')
      .reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], jest.requireActual('@/messages/ja.json'));
    return String(found).replace(/\{(\w+)\}/g, (_match, name) => values[name]);
  };
  return { useLocale: () => 'ja', useTranslations: () => translate };
});

jest.mock('@/components/game/PlayerAvatar', () => ({
  PlayerAvatar: ({ player, note }: { player: Player; note?: React.ReactNode }) => <span>{player.name}{note}</span>,
}));

const seat = (name: string, isCOM: boolean, team: 0 | 1) =>
  ({ seatId: name, name, isCOM, team, isPasser: false, handCount: 0 }) as unknown as Player;

const players = [seat('host', false, 0), seat('COM 1', true, 1), seat('COM 2', true, 0), seat('友だち', false, 1)];

const table = (props: Partial<React.ComponentProps<typeof PreGameTable>> = {}) => (
  <PreGameTable
    players={players}
    currentSeatId="host"
    isHost
    onStart={jest.fn()}
    comPersonalities={[null, 'whimsical', null]}
    {...props}
  />
);

const unanswered = new Promise<'saved'>(() => undefined);
const com = (number: number) => screen.queryByRole('button', { name: new RegExp(`COM ${number}`) });

describe('PreGameTable buttons', () => {
  const names = () => screen.getAllByRole('button').map((button) => button.textContent);
  const chat = <button type="button">チャット</button>;

  it('gives the host shuffle, chat and start, in that order, after leave', () => {
    render(table({ comPersonalities: undefined, shuffleTeams: jest.fn(), onLeave: jest.fn(), chat }));
    expect(names()).toEqual(['退出', 'シャッフル', 'チャット', 'ゲーム開始']);
  });

  it('gives a guest chat and leave only', () => {
    render(table({ isHost: false, comPersonalities: undefined, shuffleTeams: jest.fn(), onLeave: jest.fn(), chat }));
    expect(names()).toEqual(['退出', 'チャット']);
    expect(screen.getByText('ホストのゲーム開始を待っています')).toBeInTheDocument();
  });
});

describe('PreGameTable COM personalities', () => {
  it('goes to the next personality on every tap, before the server answers', () => {
    const onUpdateComPersonality = jest.fn(() => unanswered);
    render(table({ onUpdateComPersonality }));
    expect(com(1)).toHaveTextContent('おまかせ');

    fireEvent.click(com(1)!);
    fireEvent.click(com(1)!);

    expect(onUpdateComPersonality.mock.calls).toEqual([[1, 'bold'], [1, 'trump-saver']]);
    expect(com(1)).toHaveTextContent('キリ温存');
    expect(com(2)).toHaveTextContent('気まぐれ');

    fireEvent.click(com(2)!);
    expect(onUpdateComPersonality).toHaveBeenLastCalledWith(2, null);
  });

  it('shows the server value again when a tap was refused', async () => {
    render(table({ onUpdateComPersonality: jest.fn().mockResolvedValue('refused') }));
    fireEvent.click(com(1)!);
    expect(com(1)).toHaveTextContent('強気');
    await act(async () => undefined);
    expect(com(1)).toHaveTextContent('おまかせ');
  });

  it('keeps the last tap while a slow server works through the earlier ones', async () => {
    jest.useFakeTimers();
    const answers: ((result: 'saved') => void)[] = [];
    const onUpdateComPersonality = jest.fn(() => new Promise<'saved'>((resolve) => answers.push(resolve)));
    const room = (choice: ComPersonalityName | null) => table({ onUpdateComPersonality, comPersonalities: [choice, null, null] });
    const { rerender } = render(room(null));
    fireEvent.click(com(1)!);
    fireEvent.click(com(1)!);
    await act(async () => jest.advanceTimersByTime(10_000));
    expect(com(1)).toHaveTextContent('キリ温存');

    rerender(room('bold'));
    await act(async () => answers[0]('saved'));
    expect(com(1)).toHaveTextContent('キリ温存');

    rerender(room('trump-saver'));
    await act(async () => answers[1]('saved'));
    expect(com(1)).toHaveTextContent('キリ温存');
    expect(onUpdateComPersonality).toHaveBeenCalledTimes(2);
    jest.useRealTimers();
  });

  it('sends a tap lost in a disconnect again when the room comes back', async () => {
    const onUpdateComPersonality = jest.fn().mockResolvedValueOnce('unanswered').mockResolvedValue('saved');
    const room = (choice: ComPersonalityName | null) => table({ onUpdateComPersonality, comPersonalities: [choice, null, null] });
    const { rerender } = render(room(null));
    const start = screen.getByText(messages.room.start).closest('button');
    expect(start).toBeEnabled();
    fireEvent.click(com(1)!);
    await act(async () => undefined);
    expect(com(1)).toHaveTextContent('強気');
    expect(onUpdateComPersonality).toHaveBeenCalledTimes(1);
    expect(start).toBeDisabled();

    rerender(room(null));
    expect(com(1)).toHaveTextContent('強気');
    expect(onUpdateComPersonality.mock.calls).toEqual([[1, 'bold'], [1, 'bold']]);
    expect(start).toBeEnabled();
    rerender(room('bold'));
    await act(async () => undefined);
    expect(com(1)).toHaveTextContent('強気');
    expect(onUpdateComPersonality).toHaveBeenCalledTimes(2);
  });

  it('keeps sending a tap the server did not answer while nothing else happens', async () => {
    jest.useFakeTimers();
    const onUpdateComPersonality = jest.fn().mockResolvedValueOnce('unanswered').mockResolvedValueOnce('unanswered').mockResolvedValue('refused');
    render(table({ onUpdateComPersonality, comPersonalities: [null, null, null] }));
    fireEvent.click(com(1)!);
    await act(async () => undefined);
    await act(async () => jest.advanceTimersByTime(5_000));
    expect(onUpdateComPersonality).toHaveBeenCalledTimes(2);
    expect(com(1)).toHaveTextContent('強気');
    await act(async () => jest.advanceTimersByTime(5_000));
    expect(com(1)).toHaveTextContent('おまかせ');
    await act(async () => jest.advanceTimersByTime(20_000));
    expect(onUpdateComPersonality).toHaveBeenCalledTimes(3);
    jest.useRealTimers();
  });

  it('keeps the team name the host is typing when a tap updates the room', () => {
    const room = (red: string) => table({ onUpdateTeamNames: jest.fn().mockResolvedValue(true), teamNames: { 0: red, 1: '西軍' } });
    const { rerender } = render(room('東軍'));
    const [red] = screen.getAllByRole('textbox');
    fireEvent.change(red, { target: { value: '新しい名前' } });
    rerender(room('東軍'));
    expect(red).toHaveValue('新しい名前');
    rerender(room('南軍'));
    expect(red).toHaveValue('新しい名前');
  });

  it('saves a team name from fields that are always open', () => {
    const onUpdateTeamNames = jest.fn().mockResolvedValue(true);
    render(table({ onUpdateTeamNames, teamNames: { 0: '東軍', 1: '西軍' } }));
    const [red, black] = screen.getAllByRole('textbox');
    const save = screen.getByRole('button', { name: '保存' });
    expect(save).toBeDisabled();
    fireEvent.change(red, { target: { value: '南軍' } });
    fireEvent.change(black, { target: { value: ' ' } });
    fireEvent.click(save);
    expect(onUpdateTeamNames).toHaveBeenCalledWith({ 0: '南軍' });
    expect(black).toHaveValue('黒');
  });

  it('keeps what is typed while the answer to a save is on its way', () => {
    const room = (red: string) => table({ onUpdateTeamNames: jest.fn().mockResolvedValue(true), teamNames: { 0: red, 1: '西軍' } });
    const { rerender } = render(room('東軍'));
    const [red, black] = screen.getAllByRole('textbox');
    fireEvent.change(red, { target: { value: '南軍' } });
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    fireEvent.change(black, { target: { value: '北軍' } });
    rerender(room('南軍'));
    expect(red).toHaveValue('南軍');
    expect(black).toHaveValue('北軍');
  });

  it('stores a name that was typed but not saved before it starts the game', async () => {
    const calls: unknown[] = [];
    let answer: (stored: boolean) => void = () => undefined;
    render(table({
      teamNames: { 0: '東軍', 1: '西軍' },
      onUpdateTeamNames: (names) => {
        calls.push(names);
        return new Promise((resolve) => { answer = resolve; });
      },
      onStart: () => calls.push('start'),
    }));
    const start = screen.getByText(messages.room.start);
    await act(async () => { fireEvent.click(start); });
    fireEvent.change(screen.getAllByRole('textbox')[0], { target: { value: '南軍' } });
    await act(async () => { fireEvent.click(start); });
    expect(calls).toEqual(['start', { 0: '南軍', 1: '西軍' }]);
    await act(async () => answer(true));
    expect(calls).toEqual(['start', { 0: '南軍', 1: '西軍' }, 'start']);
  });

  it('only shows the personality to the others', () => {
    render(table({ isHost: false }));
    expect(com(2)).toBeNull();
    expect(screen.getByText('気まぐれ')).toBeInTheDocument();
  });

  it('offers nothing in a room without personalities', () => {
    render(table({ comPersonalities: undefined }));
    expect(com(1)).toBeNull();
    expect(screen.queryByText(messages.comPersonality.hint)).toBeNull();
  });
});
