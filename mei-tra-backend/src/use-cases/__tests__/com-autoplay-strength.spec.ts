import type { DomainPlayer, GamePhase } from '../../types/game.types';
import { asSeatId } from '../../types/identity.types';
import type { GameStateService } from '../../services/game-state.service';
import type { ComSearchService } from '../../services/com-search/com-search.service';
import { ComAutoPlayUseCase } from '../com-autoplay.use-case';

const comSeat = asSeatId('com-0');

function setup(options: {
  comLevel?: 'normal' | 'strong';
  search?: () => Promise<string>;
}) {
  const comPlayer: DomainPlayer = {
    seatId: comSeat,
    name: 'COM',
    hand: ['9♣', 'A♣'],
    team: 0,
    isPasser: false,
    isCOM: true,
  };
  const state = {
    players: [comPlayer],
    gamePhase: 'play' as GamePhase,
    blowState: { currentTrump: 'club' as const },
    playState: {
      currentField: {
        cards: [] as string[],
        playedBySeatIds: [],
        baseCard: '',
        dealerSeatId: comSeat,
        isComplete: false,
      },
    },
  };
  const gameState = {
    getState: () => state,
    getCurrentPlayer: () => comPlayer,
    getPlayerConnectionState: () => undefined,
  } as unknown as GameStateService;
  const roomService = {
    getRoomGameState: jest.fn().mockResolvedValue(gameState),
    getRoom: jest.fn().mockResolvedValue({
      players: [],
      settings: { gameMode: 'normal', comLevel: options.comLevel },
    }),
  };
  const rule = {
    choosePlayCard: jest.fn(() => '9♣'),
    chooseBaseSuit: jest.fn(),
  };
  const playCardUseCase = {
    execute: jest.fn().mockResolvedValue({ success: true, events: [] }),
  };
  const search = {
    choosePlayCard: jest.fn(options.search ?? (async () => 'A♣')),
    chooseBaseSuit: jest.fn(),
  };
  const useCase = new ComAutoPlayUseCase(
    roomService as never,
    { isComPlayer: () => true } as never,
    rule as never,
    playCardUseCase as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    undefined,
    search as unknown as ComSearchService,
  );
  const playedCard = async () => {
    await useCase.execute({ roomId: 'room-1' });
    return playCardUseCase.execute.mock.calls[0][0].card as string;
  };
  return { playedCard, rule, search };
}

describe('ComAutoPlayUseCase COM strength', () => {
  const original = process.env.COM_SEARCH_ENABLED;
  afterEach(() => {
    process.env.COM_SEARCH_ENABLED = original;
  });

  it('plays the searched card in a つよい room when the switch is on', async () => {
    process.env.COM_SEARCH_ENABLED = 'true';
    const { playedCard, rule, search } = setup({ comLevel: 'strong' });
    expect(await playedCard()).toBe('A♣');
    expect(search.choosePlayCard).toHaveBeenCalledWith(
      expect.anything(),
      comSeat,
      'normal',
    );
    expect(rule.choosePlayCard).not.toHaveBeenCalled();
  });

  it('plays the rule card in a つよい room while the switch is off', async () => {
    delete process.env.COM_SEARCH_ENABLED;
    const { playedCard, search } = setup({ comLevel: 'strong' });
    expect(await playedCard()).toBe('9♣');
    expect(search.choosePlayCard).not.toHaveBeenCalled();
  });

  it('plays the rule card in a ふつう room and in rooms made before the setting', async () => {
    process.env.COM_SEARCH_ENABLED = 'true';
    for (const comLevel of ['normal', undefined] as const) {
      const { playedCard, search } = setup({ comLevel });
      expect(await playedCard()).toBe('9♣');
      expect(search.choosePlayCard).not.toHaveBeenCalled();
    }
  });

  it('falls back to the rule card when the search fails or picks a card it does not hold', async () => {
    process.env.COM_SEARCH_ENABLED = 'true';
    const failing = setup({
      comLevel: 'strong',
      search: () => Promise.reject(new Error('COM search timed out')),
    });
    expect(await failing.playedCard()).toBe('9♣');
    const wrong = setup({ comLevel: 'strong', search: async () => 'K♠' });
    expect(await wrong.playedCard()).toBe('9♣');
  });
});
