import { GAME_START_TURN_REVEAL_DELAY_MS } from '@contracts/game';
import { StartGameGatewayEffectsService } from '../start-game-gateway-effects.service';
import { IRoomService } from '../interfaces/room-service.interface';
import { RoomUpdateGatewayEffectsService } from '../room-update-gateway-effects.service';
import { asSeatId } from '../../types/identity.types';

describe('StartGameGatewayEffectsService', () => {
  it('builds contractized start-game room events', async () => {
    const roomService = {
      getRoom: jest.fn().mockResolvedValue({
        id: 'room-1',
        name: 'Room 1',
        settings: { teamNames: undefined },
        players: [
          {
            seatId: asSeatId('player-1'),
            socketId: 'socket-1',
            name: 'Host',
            hand: [],
            team: 0,
            isReady: true,
            isHost: true,
            joinedAt: new Date(),
          },
        ],
      }),
      listRooms: jest.fn().mockResolvedValue([
        {
          id: 'room-1',
          name: 'Room 1',
          players: [],
        },
      ]),
      getRoomGameState: jest.fn().mockResolvedValue({
        getState: jest.fn(() => ({ matchId: 'match-1' })),
        getTransportPlayers: jest.fn(() => [
          {
            socketId: 'socket-1',
            seatId: asSeatId('player-1'),
            name: 'Host',
            hand: ['AS'],
            team: 0,
            isPasser: false,
            isHost: true,
          },
        ]),
      }),
    } as unknown as IRoomService;
    const roomUpdateGatewayEffectsService = {
      buildRoomEvents: jest.fn().mockResolvedValue([
        {
          scope: 'room',
          roomId: 'room-1',
          event: 'room-sync',
          payload: {
            room: { id: 'room-1' },
            players: [
              {
                seatId: 'player-1',
                team: 0,
              },
            ],
          },
        },
      ]),
      buildRoomsListEvent: jest.fn().mockReturnValue({
        scope: 'all',
        event: 'rooms-list',
        payload: [{ id: 'room-1', name: 'Room 1' }],
      }),
    } as unknown as RoomUpdateGatewayEffectsService;

    const service = new StartGameGatewayEffectsService(
      roomService,
      roomUpdateGatewayEffectsService,
    );

    const events = await service.buildEvents({
      roomId: 'room-1',
      players: [
        {
          seatId: asSeatId('player-1'),
          name: 'Host',
          hand: ['AS'],
          team: 0,
          isPasser: false,
        },
      ],
      pointsToWin: 10,
      updatePhase: {
        phase: 'blow',
        scores: {
          0: { play: 0, total: 0 },
          1: { play: 0, total: 0 },
        },
        winner: null,
      },
      currentTurnSeatId: 'player-1' as never,
      firstTurnRevealEnabled: true,
    });

    // toMatchObject so additive contract fields do not break this test; the
    // fields asserted below are the ones start-game actually promises.
    expect(events).toMatchObject([
      {
        scope: 'room',
        roomId: 'room-1',
        event: 'room-sync',
        payload: {
          room: { id: 'room-1' },
          players: [
            expect.objectContaining({
              seatId: 'player-1',
              team: 0,
            }),
          ],
        },
      },
      {
        scope: 'all',
        event: 'rooms-list',
        payload: [{ id: 'room-1', name: 'Room 1' }],
      },
      {
        scope: 'room',
        roomId: 'room-1',
        event: 'game-started',
        payload: {
          matchId: 'match-1',
          roomId: 'room-1',
          players: [
            expect.objectContaining({
              seatId: asSeatId('player-1'),
            }),
          ],
          pointsToWin: 10,
          teamNames: undefined,
          gameMode: 'normal',
          currentTurnSeatId: 'player-1',
        },
      },
      {
        scope: 'room',
        roomId: 'room-1',
        event: 'update-phase',
        payload: {
          phase: 'blow',
          scores: {
            0: { play: 0, total: 0 },
            1: { play: 0, total: 0 },
          },
          winner: null,
        },
      },
      {
        scope: 'room',
        roomId: 'room-1',
        event: 'update-turn',
        payload: 'player-1',
        delayMs: GAME_START_TURN_REVEAL_DELAY_MS,
      },
    ]);
    const buildRoomEventsMock = jest.mocked(
      roomUpdateGatewayEffectsService.buildRoomEvents,
    );
    expect(buildRoomEventsMock).toHaveBeenCalledTimes(1);
    const [roomEventsArgs] = buildRoomEventsMock.mock.calls[0] ?? [];
    expect(roomEventsArgs).toBeDefined();
    expect(roomEventsArgs?.room.id).toBe('room-1');
    expect(roomEventsArgs?.statePlayers?.[0]?.seatId).toBe('player-1');
    expect(roomEventsArgs?.scope).toBe('room');
    expect(roomEventsArgs?.roomId).toBe('room-1');
    expect(roomService.listRooms).toHaveBeenCalledTimes(1);
    expect(
      jest.mocked(roomUpdateGatewayEffectsService.buildRoomsListEvent),
    ).toHaveBeenCalledWith({
      rooms: [
        {
          id: 'room-1',
          name: 'Room 1',
          players: [],
        },
      ],
      scope: 'all',
    });
  });

  it('sends the turn immediately when nobody wants the reveal', async () => {
    const roomService = {
      getRoom: jest.fn().mockResolvedValue(null),
      listRooms: jest.fn().mockResolvedValue([]),
      getRoomGameState: jest.fn().mockResolvedValue({
        getState: jest.fn(() => ({ matchId: 'match-1' })),
        getTransportPlayers: jest.fn(() => []),
      }),
    } as unknown as IRoomService;
    const roomUpdateGatewayEffectsService = {
      buildRoomEvents: jest.fn().mockResolvedValue([]),
      buildRoomsListEvent: jest.fn().mockReturnValue({
        scope: 'all',
        event: 'rooms-list',
        payload: [],
      }),
    } as unknown as RoomUpdateGatewayEffectsService;

    const service = new StartGameGatewayEffectsService(
      roomService,
      roomUpdateGatewayEffectsService,
    );

    const events = await service.buildEvents({
      roomId: 'room-1',
      players: [],
      pointsToWin: 10,
      updatePhase: {
        phase: 'blow',
        scores: {
          0: { play: 0, total: 0 },
          1: { play: 0, total: 0 },
        },
        winner: null,
      },
      currentTurnSeatId: 'player-1' as never,
      firstTurnRevealEnabled: false,
    });

    const updateTurn = events.find((event) => event.event === 'update-turn');
    expect(updateTurn).toBeDefined();
    expect(updateTurn?.delayMs).toBeUndefined();
  });
});
