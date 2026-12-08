import { GameStateService } from '../game-state.service';
import { CardService } from '../card.service';
import { ChomboService } from '../chombo.service';
import { PlayService } from '../play.service';
import { IGameStateRepository } from '../../repositories/interfaces/game-state.repository.interface';
import { asSeatId } from '../../types/identity.types';

describe('GameStateService phase transitions', () => {
  let service: GameStateService;
  let repository: jest.Mocked<IGameStateRepository>;

  beforeEach(() => {
    repository = {
      create: jest.fn().mockResolvedValue(true),
      findByRoomId: jest.fn().mockResolvedValue(null),
      update: jest.fn().mockResolvedValue({ version: 1 }),
      persistRoomRoster: jest.fn().mockResolvedValue({ version: 1 }),
      delete: jest.fn().mockResolvedValue(true),
      updateGamePhase: jest.fn().mockResolvedValue(true),
      bulkUpdate: jest.fn().mockResolvedValue(true),
      updatePlayers: jest.fn().mockResolvedValue(true),
      deleteExpiredGameStates: jest.fn().mockResolvedValue(0),
    };

    service = new GameStateService(
      new CardService(),
      new ChomboService(new PlayService(new CardService())),
      repository,
    );
    service.setRoomId('room-1');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const seatFourPlayers = () => {
    service.getState().players = [0, 1, 2, 3].map((index) => ({
      seatId: asSeatId(`seat-${index}`),
      name: `Player ${index}`,
      team: (index % 2) as 0 | 1,
      hand: [],
      isPasser: false,
      isCOM: false,
    }));
  };

  it('keeps held snapshots tied to the saved frame when a new match starts at v0', async () => {
    seatFourPlayers();
    service.startGame();
    const held = service.getState();
    held.version = 7; // waiting roster concurrency version
    repository.update.mockResolvedValue({ ...held, version: 0 });
    await service.saveState();
    expect(held.version).toBe(0);
    expect(service.getState().version).toBe(0);
  });

  it('creates a fresh ranking identity for each game', () => {
    seatFourPlayers();
    service.startGame();
    const firstId = service.getState().matchId;
    expect(firstId).toMatch(/^[0-9a-f-]{36}$/);

    service.getState().gamePhase = 'waiting';
    service.startGame();
    expect(service.getState().matchId).not.toBe(firstId);
  });

  it('resets the completed match without changing its held snapshot or the seats', () => {
    // Each fresh hand has one complete suit: no random broken hand can obscure
    // whether flags from the completed match were cleared.
    const deck = ['5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'].flatMap(
      (rank) => ['♠', '♣', '♥', '♦'].map((suit) => rank + suit),
    );
    jest
      .spyOn(CardService.prototype, 'generateDeck')
      .mockReturnValue([...deck, 'JOKER']);
    seatFourPlayers();
    service.startGame();
    const previous = service.getState();
    previous.gameOver = {
      winningTeam: 0,
      winner: 'Team 0',
      finalScores: previous.teamScores,
    };
    previous.teamScores[0].total = 17;
    previous.roundNumber = 8;
    previous.version = 125;
    previous.pointsToWin = 5;
    previous.playState!.negriCard = 'A♠';
    previous.players[0].hasBroken = true;
    const before = JSON.parse(JSON.stringify(previous)) as unknown;

    service.startGame();

    const fresh = service.getState();
    expect(fresh.matchId).not.toBe(previous.matchId);
    expect(fresh.version).toBe(125);
    expect(fresh.pointsToWin).toBe(5);
    expect(fresh.roundNumber).toBe(1);
    expect(fresh.teamScores).toEqual({
      0: { play: 0, total: 0 },
      1: { play: 0, total: 0 },
    });
    expect(fresh.gameOver).toBeNull();
    expect(fresh.roundSettlement).toBeNull();
    expect(fresh.playState?.negriCard).toBeNull();
    expect(fresh.players.map((p) => [p.seatId, p.team])).toEqual(
      previous.players.map((p) => [p.seatId, p.team]),
    );
    expect(
      fresh.players.every(
        (p) => p.hand.length === 10 && !p.hasBroken && !p.isPasser,
      ),
    ).toBe(true);
    expect(JSON.parse(JSON.stringify(previous))).toEqual(before);
  });

  it('keeps the ranking identity through later rounds and redeals', async () => {
    seatFourPlayers();
    service.startGame();
    const matchId = service.getState().matchId;

    service.resetRoundState();
    expect(service.getState().matchId).toBe(matchId);

    await service.saveState();
    expect(repository.update).toHaveBeenLastCalledWith(
      'room-1',
      expect.objectContaining({ matchId: matchId }),
      expect.any(Number),
    );
  });

  it('keeps a legal transition in memory until the action is saved', async () => {
    service.transitionPhase('blow');

    expect(service.getState().gamePhase).toBe('blow');
    expect(repository.update).not.toHaveBeenCalled();

    await service.saveState();

    expect(repository.update).toHaveBeenCalledWith(
      'room-1',
      expect.objectContaining({ gamePhase: 'blow' }),
      0,
    );
  });

  it('rejects an illegal transition and keeps the previous phase', () => {
    service.transitionPhase('blow');

    expect(() => service.transitionPhase('deal')).toThrow(
      'Invalid game phase transition: blow -> deal',
    );
    expect(service.getState().gamePhase).toBe('blow');
  });

  it('serializes concurrent persistence with the latest version', async () => {
    const expectedVersions: Array<number | undefined> = [];
    repository.update.mockImplementation(
      async (_roomId, updates, expectedVersion) => {
        expectedVersions.push(expectedVersion);
        return {
          ...service.getState(),
          ...updates,
          version: (expectedVersion ?? 0) + 1,
        };
      },
    );

    await Promise.all([service.saveState(), service.saveState()]);

    expect(expectedVersions).toEqual([0, 1]);
    expect(service.getState().version).toBe(2);
  });

  it('keeps the persisted version when resetting a round', async () => {
    const state = service.getState();
    state.version = 96;
    state.players = [
      {
        seatId: asSeatId('player-1'),
        name: 'Player 1',
        team: 0,
        hand: [],
        isPasser: false,
      },
    ];

    service.resetRoundState();
    expect(service.getState().version).toBe(96);
    expect(service.getState().players[0]?.team).toBe(0);

    await service.saveState();

    expect(repository.update).toHaveBeenCalledWith(
      'room-1',
      expect.any(Object),
      96,
    );
  });

  it('keeps explicit state updates in memory until the action is saved', async () => {
    const state = service.getState();
    state.version = 96;

    service.updateState({ roundNumber: 2 });

    expect(service.getState().roundNumber).toBe(2);
    expect(repository.update).not.toHaveBeenCalled();

    await service.saveState();

    expect(repository.update).toHaveBeenCalledWith(
      'room-1',
      expect.objectContaining({ roundNumber: 2 }),
      96,
    );
  });

  it('advances the turn without persisting an intermediate snapshot', async () => {
    const state = service.getState();
    state.players = [
      {
        seatId: asSeatId('player-1'),
        name: 'Player 1',
        team: 0,
        hand: [],
        isPasser: false,
      },
      {
        seatId: asSeatId('player-2'),
        name: 'Player 2',
        team: 1,
        hand: [],
        isPasser: false,
      },
    ];
    state.currentSeatId = asSeatId('player-1');

    service.nextTurn();

    expect(state.currentSeatId).toBe('player-2');
    expect(service.getCurrentPlayerIndex()).toBe(1);
    expect(repository.update).not.toHaveBeenCalled();

    await service.saveState();

    expect(repository.update).toHaveBeenCalledTimes(1);
  });

  it('records a completed field without persisting an intermediate snapshot', () => {
    const state = service.getState();
    state.players = [
      {
        seatId: asSeatId('player-1'),
        name: 'Player 1',
        team: 0,
        hand: [],
        isPasser: false,
      },
    ];
    const currentField = {
      cards: ['S1', 'S2', 'S3', 'S4'],
      playedBySeatIds: [
        asSeatId('player-1'),
        asSeatId('player-2'),
        asSeatId('player-3'),
        asSeatId('player-4'),
      ],
      baseCard: 'S1',
      dealerSeatId: asSeatId('player-1'),
      isComplete: true,
    };
    state.playState = {
      currentField,
      negriCard: null,
      neguri: {},
      fields: [],
      lastWinnerSeatId: null,
      openDeclared: false,
      openDeclarerSeatId: null,
    };

    const completedField = service.completeField(currentField, 'player-1');

    expect(completedField).toEqual(
      expect.objectContaining({
        winnerSeatId: asSeatId('player-1'),
        winnerTeam: 0,
      }),
    );
    expect(state.playState.fields).toHaveLength(1);
    expect(repository.update).not.toHaveBeenCalled();
  });

  it('selects the initial blow player at random instead of the host seat', async () => {
    repository.update.mockImplementation(
      async (_roomId, updates, expectedVersion) => ({
        ...service.getState(),
        ...updates,
        version: (expectedVersion ?? 0) + 1,
      }),
    );
    const state = service.getState();
    state.players = [
      {
        seatId: asSeatId('host-player'),
        name: 'Host',
        team: 0,
        hand: [],
        isPasser: false,
      },
      {
        seatId: asSeatId('player-2'),
        name: 'Player 2',
        team: 1,
        hand: [],
        isPasser: false,
      },
      {
        seatId: asSeatId('player-3'),
        name: 'Player 3',
        team: 0,
        hand: [],
        isPasser: false,
      },
      {
        seatId: asSeatId('player-4'),
        name: 'Player 4',
        team: 1,
        hand: [],
        isPasser: false,
      },
    ];
    jest.spyOn(Math, 'random').mockReturnValue(0.6);

    service.startGame();

    const startedState = service.getState();
    expect(service.getCurrentPlayerIndex()).toBe(2);
    expect(startedState.currentSeatId).toBe('player-3');
    expect(startedState.blowState.currentBlowIndex).toBe(2);
    expect(repository.update).not.toHaveBeenCalled();
  });
});
