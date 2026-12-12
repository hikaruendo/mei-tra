import { BlowService } from '../../services/blow.service';
import { CardService } from '../../services/card.service';
import type { ComBlowAction } from '../../services/interfaces/com-strategy-service.interface';
import type { GamePhase } from '../../types/game.types';
import { asSeatId } from '../../types/identity.types';
import { ComAutoPlayUseCase } from '../com-autoplay.use-case';

const comSeat = asSeatId('com-0');
const SEARCH = { level: 'strong', engine: 'search', version: '1' };
const STRONG_RULE = { level: 'strong', engine: 'rule', version: '1' };
const RULE = { level: 'normal', engine: 'rule', version: '1' };
const herz6: ComBlowAction = {
  type: 'declare',
  declaration: { trumpType: 'herz', numberOfPairs: 6 },
};

function setup(options: {
  phase: GamePhase;
  comStrength?: 'normal' | 'strong';
  blow?: () => Promise<{ action: ComBlowAction; searched: boolean }>;
}) {
  const standing = { seatId: comSeat, trumpType: 'club', numberOfPairs: 6 };
  const player = {
    seatId: comSeat,
    name: 'COM',
    hand: ['Q♦', 'K♦', 'J♥'],
    team: 0,
    isPasser: false,
    isCOM: true,
  };
  const state = {
    players: [player],
    gamePhase: options.phase,
    blowState: {
      currentTrump: 'club',
      currentHighestDeclaration: standing,
      declarations: [],
      actionHistory: [],
    },
    playState: { negriCard: null },
  };
  const gameState = {
    getState: () => state,
    getCurrentPlayer: () => player,
    getPlayerConnectionState: () => undefined,
  };
  const ok = () => jest.fn().mockResolvedValue({ success: true, events: [] });
  const declare = { execute: ok() };
  const pass = { execute: ok() };
  const negri = { execute: ok() };
  const search = {
    chooseBlow: jest.fn(
      options.blow ?? (async () => ({ action: herz6, searched: true })),
    ),
  };
  const cards = new CardService();
  const useCase = new ComAutoPlayUseCase(
    {
      getRoomGameState: jest.fn().mockResolvedValue(gameState),
      getRoom: jest.fn().mockResolvedValue({
        players: [],
        settings: { gameMode: 'normal', comStrength: options.comStrength },
      }),
    } as never,
    { isComPlayer: () => true } as never,
    {
      chooseBlowAction: () => ({ type: 'pass' }),
      chooseNegriCard: () => 'Q♦',
    } as never,
    {} as never,
    declare as never,
    pass as never,
    new BlowService(cards),
    cards,
    negri as never,
    {} as never,
    undefined,
    search as never,
  );
  return {
    run: () => useCase.execute({ roomId: 'room-1' }),
    declare: declare.execute,
    pass: pass.execute,
    negri: negri.execute,
    chooseBlow: search.chooseBlow,
  };
}

describe('ComAutoPlayUseCase つよい blow and negri', () => {
  const original = process.env.COM_SEARCH_ENABLED;
  beforeEach(() => {
    process.env.COM_SEARCH_ENABLED = 'true';
  });
  afterEach(() => {
    process.env.COM_SEARCH_ENABLED = original;
  });

  it('submits the searched declaration and labels it as the search', async () => {
    const game = setup({ phase: 'blow', comStrength: 'strong' });
    await game.run();
    expect(game.declare).toHaveBeenCalledWith(
      expect.objectContaining({
        declaration: { trumpType: 'herz', numberOfPairs: 6 },
        comDecisionSource: SEARCH,
      }),
    );
  });

  it('submits a searched pass', async () => {
    const game = setup({
      phase: 'blow',
      comStrength: 'strong',
      blow: async () => ({ action: { type: 'pass' }, searched: true }),
    });
    await game.run();
    expect(game.pass).toHaveBeenCalledWith(
      expect.objectContaining({ comDecisionSource: SEARCH }),
    );
  });

  it.each([
    ['fails', () => Promise.reject(new Error('COM search timed out'))],
    [
      'declares what the round no longer allows',
      async () => ({
        action: {
          type: 'declare' as const,
          declaration: { trumpType: 'zuppe' as const, numberOfPairs: 6 },
        },
        searched: true,
      }),
    ],
  ])('blows by the rule when the search %s', async (_name, blow) => {
    const game = setup({ phase: 'blow', comStrength: 'strong', blow });
    await game.run();
    expect(game.declare).not.toHaveBeenCalled();
    expect(game.pass).toHaveBeenCalledWith(
      expect.objectContaining({ comDecisionSource: RULE }),
    );
  });

  it('sets a plain Jack aside in a つよい room', async () => {
    const game = setup({ phase: 'play', comStrength: 'strong' });
    await game.run();
    expect(game.negri).toHaveBeenCalledWith(
      expect.objectContaining({ card: 'J♥', comDecisionSource: STRONG_RULE }),
    );
  });

  it.each([
    ['in a ふつう room', 'normal' as const, 'true'],
    ['while the switch is off', 'strong' as const, 'false'],
  ])(
    'keeps the rule blow and negri %s',
    async (_name, comStrength, enabled) => {
      process.env.COM_SEARCH_ENABLED = enabled;
      const blow = setup({ phase: 'blow', comStrength });
      await blow.run();
      expect(blow.chooseBlow).not.toHaveBeenCalled();
      expect(blow.pass).toHaveBeenCalledWith(
        expect.objectContaining({ comDecisionSource: RULE }),
      );
      const negri = setup({ phase: 'play', comStrength });
      await negri.run();
      expect(negri.negri).toHaveBeenCalledWith(
        expect.objectContaining({ card: 'Q♦', comDecisionSource: RULE }),
      );
    },
  );
});
