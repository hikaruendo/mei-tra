import { GameStateService } from '../game-state.service';
import { CardService } from '../card.service';
import { PlayService } from '../play.service';
import { ChomboService } from '../chombo.service';
import type { IGameStateRepository } from '../../repositories/interfaces/game-state.repository.interface';
import { RoomStatus, type Room, type RoomPlayer } from '../../types/room.types';
import type { GameState } from '../../types/game.types';
import { asSeatId } from '../../types/identity.types';

function fixture() {
  const persist = jest.fn(
    async (_id: string, _players: RoomPlayer[], state: GameState) =>
      structuredClone(state),
  );
  const card = new CardService();
  const service = new GameStateService(
    card,
    new ChomboService(new PlayService(card)),
    {
      persistRoomRoster: persist,
    } as unknown as IGameStateRepository,
  );
  service.setRoomId('room');
  const player: RoomPlayer = {
    seatId: asSeatId('seat'),
    name: 'Human',
    userId: 'owner',
    socketId: 'old-socket',
    team: 0,
    hand: [],
    isPasser: false,
    hasBroken: false,
    hasRequiredBroken: false,
    isHost: true,
    isReady: false,
    isCOM: false,
    joinedAt: new Date(),
  };
  const room = {
    id: 'room',
    status: RoomStatus.PLAYING,
    hostSeatId: player.seatId,
    players: [player],
    settings: { maxPlayers: 4 },
  } as Room;
  service.getState().players = [{ ...player, hand: ['A♠'] }];
  service.applyPlayerConnectionState(player.seatId, {
    userId: 'owner',
    socketId: 'old-socket',
  });
  return { service, persist, room, player };
}

describe('atomic roster transition', () => {
  it('keeps the live roster, owner and tokens unchanged if persistence rejects', async () => {
    const { service, persist, room, player } = fixture();
    persist.mockRejectedValueOnce(new Error('conflict'));
    room.players[0] = {
      ...player,
      userId: undefined,
      socketId: 'com-seat',
      isCOM: true,
    };
    await expect(service.commitRosterTransition(room)).rejects.toThrow(
      'conflict',
    );
    expect(service.getState().players[0]).toMatchObject({
      name: 'Human',
      hand: ['A♠'],
      isCOM: false,
    });
    expect(service.getPlayerConnectionState(player.seatId)?.socketId).toBe(
      'old-socket',
    );
    expect(service.findPlayerByReconnectToken('owner')?.seatId).toBe(
      player.seatId,
    );
  });

  it('clears all previous occupant links after COM takes over, preserving the current hand', async () => {
    const { service, room, player } = fixture();
    service.registerSeatToken('stale-token', player.seatId);
    room.players[0] = {
      ...player,
      userId: undefined,
      socketId: 'com-seat',
      name: 'COM',
      isCOM: true,
    };
    await service.commitRosterTransition(room, {
      type: 'release',
      seatId: player.seatId,
      transitionId: 'release',
    });
    expect(service.getState().players[0]).toMatchObject({
      isCOM: true,
      hand: ['A♠'],
    });
    expect(service.findSessionUserBySeatId(player.seatId)).toBeNull();
    expect(service.findPlayerByReconnectToken('owner')).toBeNull();
    expect(service.findPlayerByReconnectToken('stale-token')).toBeNull();
    expect(service.findPlayerByReconnectToken(player.seatId)?.isCOM).toBe(true);
  });

  it('binds a replacement only after commit, and never resurrects an exhausted hand', async () => {
    const { service, persist, room, player } = fixture();
    service.getState().players[0].hand = [];
    room.players[0] = {
      ...player,
      hand: ['A♠'],
      userId: 'new-owner',
      socketId: 'new-socket',
    };
    persist.mockImplementationOnce(async (_id, _players, state) => {
      expect(service.getPlayerConnectionState(player.seatId)?.socketId).toBe(
        'old-socket',
      );
      expect(service.findPlayerByReconnectToken('new-owner')).toBeNull();
      return state;
    });
    await service.commitRosterTransition(room, {
      type: 'claim',
      userId: 'new-owner',
      transitionId: 'claim',
    });
    expect(service.getState().players[0].hand).toEqual([]);
    expect(service.getPlayerConnectionState(player.seatId)?.socketId).toBe(
      'new-socket',
    );
    expect(service.findPlayerByReconnectToken('owner')).toBeNull();
  });

  it('hands the host to a connected human through the same commit', async () => {
    const { service, room, player } = fixture();
    service.applyPlayerConnectionState(player.seatId, { socketId: '' });
    room.players[0].socketId = '';
    const other = {
      ...player,
      seatId: asSeatId('other'),
      userId: 'other-owner',
      socketId: 'other-socket',
      isHost: false,
    };
    room.players.push(other);
    await service.commitRosterTransition(room);
    expect(room.hostSeatId).toBe(other.seatId);
    expect(room.players.map((p) => p.isHost)).toEqual([false, true]);
  });

  it('cancels the pending disconnect timeout after a successful reconnect', async () => {
    jest.useFakeTimers();
    try {
      const { service, room, player } = fixture();
      const timeout = jest.fn();
      service.setDisconnectTimeout(
        player.seatId,
        setTimeout(timeout, 100) as unknown as NodeJS.Timeout,
      );
      room.players[0].socketId = 'new-socket';
      await service.commitRosterTransition(room);
      jest.runAllTimers();
      expect(timeout).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });
});
