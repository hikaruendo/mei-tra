import { StartGameUseCase } from '../start-game.use-case';
import { GameStateService } from '../../services/game-state.service';
import { CardService } from '../../services/card.service';
import { ChomboService } from '../../services/chombo.service';
import { PlayService } from '../../services/play.service';
import { RoomGameActionQueueService } from '../../services/room-game-action-queue.service';
import type { IGameStateRepository } from '../../repositories/interfaces/game-state.repository.interface';
import type { IRoomService } from '../../services/interfaces/room-service.interface';
import { RoomStatus, type Room } from '../../types/room.types';
import type { GameState } from '../../types/game.types';
import type { RoomPlayer } from '../../types/room.types';
import { asSeatId } from '../../types/identity.types';

function fixture(status = RoomStatus.FINISHED) {
  const room = {
    id: 'room-1',
    status,
    hostSeatId: asSeatId('seat-0'),
    settings: { maxPlayers: 4, pointsToWin: 5 },
    players: [0, 1, 2, 3].map((index) => ({
      seatId: asSeatId(`seat-${index}`),
      seatIndex: index,
      name: `Player ${index}`,
      team: index % 2,
      isCOM: index > 0,
      isHost: index === 0,
      isReady: true,
    })),
  } as Room;
  const repository = {
    persistRoomRoster: jest.fn(
      async (_id: string, _players: RoomPlayer[], state: GameState) => state,
    ),
    update: jest.fn(async (_id: string, state: GameState) => {
      room.status = RoomStatus.PLAYING;
      return { ...state, version: 0 };
    }),
  } as unknown as jest.Mocked<IGameStateRepository>;
  const cards = new CardService();
  const game = new GameStateService(
    cards,
    new ChomboService(new PlayService(cards)),
    repository,
  );
  game.setRoomId(room.id);
  game.getState().players = room.players.map((player) => ({
    ...player,
    hand: [],
    isPasser: false,
  }));
  game.startGame();
  if (status === RoomStatus.FINISHED) {
    game.getState().gameOver = {
      winner: 'Team 0',
      winningTeam: 0,
      finalScores: game.getState().teamScores,
    };
    game.getState().teamScores[0].total = 9;
  } else if (status === RoomStatus.WAITING) {
    game.getState().gamePhase = 'waiting';
  }
  const service = {
    getRoom: jest.fn(async () => room),
    getRoomGameState: jest.fn(async () => game),
    canStartGame: jest.fn(async () => ({ canStart: true })),
    fillVacantSeatsWithCOM: jest.fn(),
    updateRoomStatus: jest.fn(),
  } as unknown as jest.Mocked<IRoomService>;
  return {
    room,
    game,
    repository,
    service,
    useCase: new StartGameUseCase(service),
  };
}

describe('initial start and rematch lifecycle', () => {
  it.each([RoomStatus.WAITING, RoomStatus.FINISHED])(
    'starts from %s using the same save path',
    async (status) => {
      const f = fixture(status);
      const previousMatchId = f.game.getState().matchId;
      const result = await f.useCase.execute({
        roomId: f.room.id,
        actorSeatId: f.room.hostSeatId,
      });
      expect(result.success).toBe(true);
      expect(f.game.getState().matchId).not.toBe(previousMatchId);
      expect(f.game.getState().teamScores[0].total).toBe(0);
      expect(f.room.status).toBe(RoomStatus.PLAYING);
      expect(f.repository.update).toHaveBeenCalledTimes(1);
      expect(f.service.updateRoomStatus).not.toHaveBeenCalled();
    },
  );

  it.each([RoomStatus.PLAYING, RoomStatus.ABANDONED])(
    'rejects start from %s without changing the match',
    async (status) => {
      const f = fixture(status);
      const matchId = f.game.getState().matchId;
      expect(
        (
          await f.useCase.execute({
            roomId: f.room.id,
            actorSeatId: f.room.hostSeatId,
          })
        ).success,
      ).toBe(false);
      expect(f.game.getState().matchId).toBe(matchId);
      expect(f.repository.update).not.toHaveBeenCalled();
      expect(f.service.fillVacantSeatsWithCOM).not.toHaveBeenCalled();
    },
  );

  it('denies non-hosts and observers', async () => {
    const f = fixture();
    for (const actorSeatId of [asSeatId('seat-1'), asSeatId('observer')]) {
      expect(
        (await f.useCase.execute({ roomId: f.room.id, actorSeatId })).success,
      ).toBe(false);
    }
    expect(f.repository.update).not.toHaveBeenCalled();
  });

  it('commits only one match when the host sends two queued starts', async () => {
    const f = fixture();
    const queue = new RoomGameActionQueueService();
    const start = () =>
      queue.run(f.room.id, () =>
        f.useCase.execute({
          roomId: f.room.id,
          actorSeatId: f.room.hostSeatId,
        }),
      );
    const results = await Promise.all([start(), start()]);
    expect(results.map((r) => r.success)).toEqual([true, false]);
    expect(f.repository.update).toHaveBeenCalledTimes(1);
  });

  it('reloads the persisted result after a failed save so retry is possible', async () => {
    const f = fixture();
    f.repository.update.mockRejectedValueOnce(
      new Error('database unavailable'),
    );
    const reload = jest.spyOn(f.game, 'loadState').mockResolvedValue(undefined);
    expect(
      (
        await f.useCase.execute({
          roomId: f.room.id,
          actorSeatId: f.room.hostSeatId,
        })
      ).success,
    ).toBe(false);
    expect(reload).toHaveBeenCalledWith(f.room.id);
  });
});
