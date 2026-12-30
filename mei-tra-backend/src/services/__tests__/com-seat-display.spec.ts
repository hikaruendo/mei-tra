import { GameStateService } from '../game-state.service';
import { ComSessionService } from '../com-session.service';
import { ComPlayerService } from '../com-player.service';
import { CardService } from '../card.service';
import { ChomboService } from '../chombo.service';
import { PlayService } from '../play.service';
import { IGameStateRepository } from '../../repositories/interfaces/game-state.repository.interface';
import { asSeatId } from '../../types/identity.types';
import { comPersonalityFor } from '../../domain/com/com-personality';
import type { Room, RoomPlayer } from '../../types/room.types';
import type { ComPersonalityChoices, ComStrength } from '@contracts/room';

const createGame = (
  comStrength?: ComStrength,
  comPersonalities?: ComPersonalityChoices,
) => {
  const game = new GameStateService(
    new CardService(),
    new ChomboService(new PlayService(new CardService())),
    {} as IGameStateRepository,
  );
  game.setRoomId('room-1', { comStrength, comPersonalities });
  game.getState().players = [0, 1, 2, 3].map((index) => ({
    seatId: asSeatId(`seat-${index}`),
    name: index === 0 ? 'Hikaru' : `COM ${index}`,
    team: (index % 2) as 0 | 1,
    hand: [],
    isPasser: false,
    isCOM: index !== 0,
  }));
  return game;
};

const shown = (game: GameStateService) =>
  game.getTransportPlayers().map((player) => player.comPersonality);

describe('what the table shows about a COM', () => {
  const env = { ...process.env };
  beforeEach(() => {
    process.env.COM_SEARCH_ENABLED = 'true';
    delete process.env.COM_PERSONALITY_ENABLED;
  });
  afterEach(() => {
    process.env = { ...env };
  });

  it('names the personality each strong COM plays with, and none for a person', () => {
    const game = createGame('strong');
    game.startGame();
    const [person, ...coms] = shown(game);
    expect(person).toBeUndefined();
    expect(new Set(coms).size).toBe(3);
    expect(coms).toEqual(
      game
        .getState()
        .players.slice(1)
        .map(({ seatId }) => comPersonalityFor(game.getState(), seatId).name),
    );
  });

  it('shows the personalities the host chose', () => {
    const game = createGame('strong', ['steady', null, 'steady']);
    game.startGame();
    const [, com1, com2, com3] = shown(game);
    expect([com1, com3]).toEqual(['steady', 'steady']);
    expect(['bold', 'trump-saver', 'whimsical']).toContain(com2);
  });

  it('shows nothing before the match deals the personalities', () => {
    expect(shown(createGame('strong'))).toEqual(Array(4).fill(undefined));
  });

  it.each([
    ['a weak room', 'normal' as const, {}],
    ['a server without the search', 'strong' as const, { search: 'false' }],
    ['the switch turned off', 'strong' as const, { personality: 'false' }],
  ])('shows nothing in %s', (_, strength, off) => {
    if ('search' in off) process.env.COM_SEARCH_ENABLED = off.search;
    if ('personality' in off)
      process.env.COM_PERSONALITY_ENABLED = off.personality;
    const game = createGame(strength);
    game.startGame();
    expect(shown(game)).toEqual(Array(4).fill(undefined));
  });
});

describe('COM names in a room', () => {
  const human = (index: number, name: string) =>
    ({
      seatId: asSeatId(`human-${index}`),
      name,
      team: index % 2,
      hand: [],
      isCOM: false,
      isReady: true,
      isHost: index === 0,
      joinedAt: new Date(),
      socketId: `s-${index}`,
    }) as unknown as RoomPlayer;
  const room = (players: RoomPlayer[]) =>
    ({ status: 'playing', players, settings: { maxPlayers: 4 } }) as Room;
  const gameState = {
    commitRosterTransition: jest.fn(),
  } as unknown as GameStateService;
  const service = new ComSessionService(new ComPlayerService());
  const names = (target: Room) => target.players.map((player) => player.name);

  it('numbers the three COMs of a room one person made', async () => {
    const target = room([human(0, 'Hikaru')]);
    await service.initCOMPlaceholders(target, gameState);
    expect(names(target)).toEqual(['Hikaru', 'COM 1', 'COM 2', 'COM 3']);
  });

  it('gives a seat a COM takes over a number no other COM uses', async () => {
    const target = room([human(0, 'Hikaru'), human(1, 'Akari')]);
    await service.initCOMPlaceholders(target, gameState);
    await service.convertPlayerToCOM(
      'room-1',
      target.players[1].seatId,
      target,
      gameState,
      {},
    );
    expect(names(target)).toEqual(['Hikaru', 'COM 3', 'COM 1', 'COM 2']);
  });

  it('numbers the COMs of an older room when its match starts', async () => {
    const target = room([human(0, 'Hikaru')]);
    await service.initCOMPlaceholders(target, gameState);
    target.players.slice(1).forEach((player) => (player.name = 'COM'));
    await service.fillVacantSeatsWithCOM(target, gameState);
    expect(names(target)).toEqual(['Hikaru', 'COM 1', 'COM 2', 'COM 3']);
  });
});
