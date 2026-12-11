import {
  buildPlayerSyncEvents,
  resolvePlayersWithOwnHands,
} from './player-resolution.helper';
import { toTransportPlayers } from '../../adapters/player-adapters';
import { asSeatId } from '../../types/identity.types';
import type { DomainPlayer } from '../../types/game.types';
import type { RoomPlayer } from '../../types/room.types';

const domainPlayer = (
  seatId: string,
  hand: string[],
  overrides: Partial<DomainPlayer> = {},
): DomainPlayer => ({
  seatId: asSeatId(seatId),
  name: seatId,
  hand,
  team: 0,
  isPasser: false,
  ...overrides,
});

const roomPlayer = (
  seatId: string,
  overrides: Partial<RoomPlayer> = {},
): RoomPlayer => ({
  socketId: `${seatId}-socket`,
  seatId: asSeatId(seatId),
  participantKey: seatId,
  name: seatId,
  userId: `${seatId}-user`,
  isAuthenticated: true,
  hand: [],
  team: 0,
  isPasser: false,
  isReady: true,
  isHost: false,
  joinedAt: new Date('2026-12-01T00:00:00.000Z'),
  ...overrides,
});

const source = {
  findPlayerByActorId: () => null,
  findPlayerBySocketId: () => null,
  getTransportPlayers: (players?: DomainPlayer[], roomPlayers?: RoomPlayer[]) =>
    toTransportPlayers(players ?? [], { roomPlayers }),
};

describe('resolvePlayersWithOwnHands', () => {
  const players = [
    domainPlayer('seat-1', ['A♠', 'K♠']),
    domainPlayer('seat-2', ['A♥']),
    domainPlayer('seat-3', ['A♦'], { isCOM: true }),
  ];
  const roomPlayers = [
    roomPlayer('seat-1'),
    roomPlayer('seat-2'),
    roomPlayer('seat-3', { isCOM: true, userId: undefined }),
  ];
  const resolve = (
    options: Parameters<typeof resolvePlayersWithOwnHands>[3] = {},
  ) =>
    resolvePlayersWithOwnHands(source, 'room-1', players, {
      roomPlayers,
      ...options,
    });

  it('sends each seated human only their own hand, addressed by userId', () => {
    const { transportPlayers, ownHandEvents } = resolve();

    expect(transportPlayers.map((player) => player.handCount)).toEqual([
      2, 1, 1,
    ]);
    expect(ownHandEvents).toEqual([
      {
        scope: 'user',
        userId: 'seat-1-user',
        roomId: 'room-1',
        event: 'hand-updated',
        payload: { roomId: 'room-1', seatId: 'seat-1', hand: ['A♠', 'K♠'] },
      },
      {
        scope: 'user',
        userId: 'seat-2-user',
        roomId: 'room-1',
        event: 'hand-updated',
        payload: { roomId: 'room-1', seatId: 'seat-2', hand: ['A♥'] },
      },
    ]);
  });

  it('skips a COM seat even if a stale user is still linked to it', () => {
    const { ownHandEvents } = resolve({
      roomPlayers: [
        roomPlayer('seat-1'),
        roomPlayer('seat-2'),
        roomPlayer('seat-3', { isCOM: true }),
      ],
    });

    expect(ownHandEvents.map((event) => event.payload?.seatId)).toEqual([
      'seat-1',
      'seat-2',
    ]);
  });

  it('can be limited to given seats', () => {
    const { ownHandEvents } = resolve({ seatIds: [asSeatId('seat-2')] });

    expect(ownHandEvents).toHaveLength(1);
    expect(ownHandEvents[0]).toMatchObject({ userId: 'seat-2-user' });
  });

  it('copies the hand so later changes to the state do not leak into it', () => {
    const [event] = resolve().ownHandEvents;
    players[0].hand.push('Q♠');

    expect(event.payload?.hand).toEqual(['A♠', 'K♠']);
    players[0].hand.pop();
  });
});

describe('buildPlayerSyncEvents', () => {
  it('broadcasts hand counts to the room and each hand only to its owner', () => {
    const players = [
      domainPlayer('seat-1', ['A♠', 'K♠']),
      domainPlayer('seat-2', ['A♥']),
    ];
    const connectionSource = {
      findPlayerByActorId: () => null,
      findPlayerBySocketId: () => null,
      getPlayerConnectionState: (seatId: string) => ({
        socketId: `${seatId}-socket`,
        userId: `${seatId}-user`,
        isAuthenticated: true,
      }),
    };

    const events = buildPlayerSyncEvents(connectionSource, 'room-1', players);

    expect(events.map((event) => [event.scope, event.event])).toEqual([
      ['room', 'update-players'],
      ['user', 'hand-updated'],
      ['user', 'hand-updated'],
    ]);
    const roomPayload = JSON.stringify(events[0].payload);
    expect(roomPayload).not.toContain('A♠');
    expect(roomPayload).not.toContain('A♥');
    expect(events[0].payload).toEqual([
      expect.objectContaining({ seatId: 'seat-1', handCount: 2 }),
      expect.objectContaining({ seatId: 'seat-2', handCount: 1 }),
    ]);
    expect(
      buildPlayerSyncEvents(connectionSource, 'room-1', players, {
        handsChanged: false,
      }).map((event) => event.event),
    ).toEqual(['update-players']);
  });
});
