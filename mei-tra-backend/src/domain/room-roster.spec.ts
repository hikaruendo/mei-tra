import { asSeatId } from '../types/identity.types';
import { reconcileRuntimeRoster, stageRoomSeat } from './room-roster';
import type { GameState } from '../types/game.types';
import type { Room, RoomPlayer } from '../types/room.types';

const roomPlayer = (overrides: Partial<RoomPlayer> = {}): RoomPlayer => ({
  seatId: asSeatId('seat-1'),
  socketId: 'socket-1',
  name: 'Player 1',
  hand: [],
  team: 0,
  isPasser: false,
  hasBroken: false,
  hasRequiredBroken: false,
  isReady: true,
  isHost: true,
  joinedAt: new Date(),
  ...overrides,
});

const room = (players: RoomPlayer[]): Pick<Room, 'players'> => ({ players });

const state = (): Pick<GameState, 'players'> => ({
  players: [
    {
      seatId: asSeatId('seat-1'),
      name: 'Player 1',
      hand: ['A♠'],
      team: 0,
      isPasser: true,
      hasBroken: true,
      hasRequiredBroken: false,
    },
  ],
});

describe('runtime seat roster', () => {
  it('changes the occupant without changing the seat or gameplay state', () => {
    const runtimeRoom = room([roomPlayer()]);
    const runtimeState = state();

    stageRoomSeat(
      runtimeRoom,
      roomPlayer({ socketId: 'com-seat-1', name: 'COM', isCOM: true }),
    );
    expect(runtimeRoom.players[0]).toMatchObject({
      seatId: asSeatId('seat-1'),
      name: 'COM',
      hand: [],
      isPasser: false,
    });
    expect(runtimeState.players[0].name).toBe('Player 1');
    reconcileRuntimeRoster(runtimeState, runtimeRoom.players);
    expect(runtimeState.players[0]).toMatchObject({
      seatId: asSeatId('seat-1'),
      name: 'COM',
      isCOM: true,
      hand: ['A♠'],
      hasBroken: true,
    });
  });

  it('rebuilds the game projection from the room roster', () => {
    const runtimeState = state();
    const players = [
      roomPlayer({ name: 'Reconnected' }),
      roomPlayer({
        seatId: asSeatId('seat-2'),
        name: 'COM',
        team: 1,
        isCOM: true,
      }),
    ];

    reconcileRuntimeRoster(runtimeState, players);

    expect(runtimeState.players).toEqual([
      expect.objectContaining({
        seatId: asSeatId('seat-1'),
        name: 'Reconnected',
        hand: ['A♠'],
      }),
      expect.objectContaining({
        seatId: asSeatId('seat-2'),
        name: 'COM',
        team: 1,
      }),
    ]);
  });

  it('never restores stale hands from room metadata', () => {
    const runtimeState = state();
    runtimeState.players[0].hand = [];
    reconcileRuntimeRoster(runtimeState, [roomPlayer({ hand: ['A♠'] })]);
    expect(runtimeState.players[0].hand).toEqual([]);
  });
});
