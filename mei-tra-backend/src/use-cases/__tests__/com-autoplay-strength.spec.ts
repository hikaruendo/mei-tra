import type { DomainPlayer, GamePhase } from '../../types/game.types';
import { asSeatId } from '../../types/identity.types';
import type { GameStateService } from '../../services/game-state.service';
import type { ComSearchService } from '../../services/com-search/com-search.service';
import { ComAutoPlayUseCase } from '../com-autoplay.use-case';
import type { PlayCardRequest } from '../interfaces/play-card.use-case.interface';

const comSeat = asSeatId('com-0');

function setup(options: {
  comStrength?: 'normal' | 'strong';
  search?: () => Promise<{
    card: string;
    baseSuit?: string;
    searched: boolean;
  }>;
  hand?: string[];
}) {
  const comPlayer: DomainPlayer = {
    seatId: comSeat,
    name: 'COM',
    hand: options.hand ?? ['9♣', 'A♣'],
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
        playedBySeatIds: [] as string[],
        baseCard: '',
        dealerSeatId: comSeat,
        isComplete: false,
        baseSuit: undefined as string | undefined,
      },
    },
    lastAction: undefined as unknown,
  };
  const gameState = {
    getState: () => state,
    getCurrentPlayer: () => comPlayer,
    getPlayerConnectionState: () => undefined,
    nextTurn: jest.fn(),
    saveState: jest.fn().mockResolvedValue(undefined),
  } as unknown as GameStateService;
  const roomService = {
    getRoomGameState: jest.fn().mockResolvedValue(gameState),
    getRoom: jest.fn().mockResolvedValue({
      players: [],
      settings: { gameMode: 'normal', comStrength: options.comStrength },
    }),
  };
  const rule = {
    choosePlayCard: jest.fn(() => '9♣'),
    chooseBaseSuit: jest.fn(() => '♦'),
  };
  const playCardUseCase = {
    execute: jest.fn(async ({ card }: PlayCardRequest) => {
      const field = state.playState.currentField;
      field.cards.push(card);
      field.playedBySeatIds.push(comSeat);
      field.baseCard = field.baseCard || card;
      return { success: true, events: [] };
    }),
  };
  const search = {
    choosePlay: jest.fn(
      options.search ?? (async () => ({ card: 'A♣', searched: true })),
    ),
    chooseBaseSuit: jest.fn(async () => ({ baseSuit: '♣', searched: true })),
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
    return playCardUseCase.execute.mock.calls[0][0].card;
  };
  return { playedCard, rule, search, state, playCardUseCase };
}

describe('ComAutoPlayUseCase COM strength', () => {
  const original = process.env.COM_SEARCH_ENABLED;
  afterEach(() => {
    process.env.COM_SEARCH_ENABLED = original;
  });

  it('plays the searched card in a つよい room when the switch is on', async () => {
    process.env.COM_SEARCH_ENABLED = 'true';
    const { playedCard, rule, search } = setup({ comStrength: 'strong' });
    expect(await playedCard()).toBe('A♣');
    expect(search.choosePlay).toHaveBeenCalledWith(
      expect.anything(),
      comSeat,
      'normal',
      undefined,
    );
    expect(rule.choosePlayCard).not.toHaveBeenCalled();
  });

  it('plays the rule card in a つよい room while the switch is off', async () => {
    delete process.env.COM_SEARCH_ENABLED;
    const { playedCard, search } = setup({ comStrength: 'strong' });
    expect(await playedCard()).toBe('9♣');
    expect(search.choosePlay).not.toHaveBeenCalled();
  });

  it('plays the rule card in a ふつう room and in rooms made before the setting', async () => {
    process.env.COM_SEARCH_ENABLED = 'true';
    for (const comStrength of ['normal', undefined] as const) {
      const { playedCard, search } = setup({ comStrength });
      expect(await playedCard()).toBe('9♣');
      expect(search.choosePlay).not.toHaveBeenCalled();
    }
  });

  it('falls back to the rule card when the search fails or picks a card it does not hold', async () => {
    process.env.COM_SEARCH_ENABLED = 'true';
    const failing = setup({
      comStrength: 'strong',
      search: () => Promise.reject(new Error('COM search timed out')),
    });
    expect(await failing.playedCard()).toBe('9♣');
    const wrong = setup({
      comStrength: 'strong',
      search: async () => ({ card: 'K♠', searched: true }),
    });
    expect(await wrong.playedCard()).toBe('9♣');
  });

  it('labels the learning log with the COM that chose the card', async () => {
    process.env.COM_SEARCH_ENABLED = 'true';
    const searched = setup({ comStrength: 'strong' });
    await searched.playedCard();
    expect(
      searched.playCardUseCase.execute.mock.calls[0][0].comDecisionSource,
    ).toEqual({ level: 'strong', engine: 'search', version: '1' });
    const failed = setup({
      comStrength: 'strong',
      search: () => Promise.reject(new Error('COM search timed out')),
    });
    await failed.playedCard();
    expect(
      failed.playCardUseCase.execute.mock.calls[0][0].comDecisionSource,
    ).toEqual({ level: 'normal', engine: 'rule', version: '1' });
    const forced = setup({
      comStrength: 'strong',
      search: async () => ({ card: 'A♣', searched: false }),
    });
    expect(await forced.playedCard()).toBe('A♣');
    expect(
      forced.playCardUseCase.execute.mock.calls[0][0].comDecisionSource,
    ).toEqual({ level: 'normal', engine: 'rule', version: '1' });
  });

  it('keeps the base suit the search scored a Joker lead with', async () => {
    process.env.COM_SEARCH_ENABLED = 'true';
    const { playedCard, state, search } = setup({
      comStrength: 'strong',
      hand: ['JOKER', '9♣'],
      search: async () => ({ card: 'JOKER', baseSuit: '♠', searched: true }),
    });
    expect(await playedCard()).toBe('JOKER');
    expect(state.playState.currentField.baseSuit).toBe('♠');
    expect(search.chooseBaseSuit).not.toHaveBeenCalled();
    expect(state.lastAction).toMatchObject({
      kind: 'base-suit',
      baseSuit: '♠',
      com: { level: 'strong', engine: 'search' },
    });
  });
});
