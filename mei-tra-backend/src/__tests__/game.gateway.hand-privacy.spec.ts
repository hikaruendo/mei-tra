import { GameGateway } from '../game.gateway';
import type { GatewayEvent } from '../use-cases/interfaces/gateway-event.interface';

const players = [
  { seatId: 'seat-a', userId: 'user-a', hand: ['A♠', '10♥'], isCOM: false },
  { seatId: 'seat-b', userId: 'user-b', hand: ['K♦'], isCOM: false },
  { seatId: 'seat-c', userId: undefined, hand: ['Q♣'], isCOM: true },
];

const usersBySocket: Record<string, string | undefined> = {
  'socket-a': 'user-a',
  'socket-b': 'user-b',
  'socket-anon': undefined,
};

function createGateway() {
  const Constructor = GameGateway as unknown as new (
    ...args: object[]
  ) => GameGateway;
  const gateway = new Constructor(
    ...Array.from({ length: 64 }, () => ({})),
  ) as unknown as {
    dispatchEvents: (events: GatewayEvent[]) => void;
    server: unknown;
    queueSpectatorSnapshot: jest.Mock;
  };
  const sent: Array<{ to: string; event: string; payload: unknown }> = [];
  const roomEmit = jest.fn();
  gateway.server = {
    sockets: {
      adapter: {
        rooms: new Map([['room-1', new Set(Object.keys(usersBySocket))]]),
      },
      sockets: new Map(
        Object.entries(usersBySocket).map(([id, userId]) => [
          id,
          { id, data: userId ? { user: { id: userId } } : {} },
        ]),
      ),
    },
    to: jest.fn((target: string) => ({
      emit: (event: string, payload: unknown) => {
        if (target === 'room-1') {
          roomEmit(event, payload);
        } else {
          sent.push({ to: target, event, payload });
        }
      },
      except: () => ({ emit: roomEmit }),
    })),
    emit: jest.fn(),
  };
  gateway.queueSpectatorSnapshot = jest.fn();
  return { gateway, sent, roomEmit };
}

function handsOf(payload: unknown): string[][] {
  const list = Array.isArray(payload)
    ? payload
    : (payload as { players: typeof players }).players;
  return (list as typeof players).map((player) => player.hand);
}

describe('GameGateway hides other players hands', () => {
  it.each([
    ['update-players', players],
    ['card-played', { field: {}, players }],
    ['round-cancelled', { nextDealerSeatId: 'seat-b', players }],
    ['broken', { nextSeatId: 'seat-a', players }],
    ['new-round-started', { currentTurnSeatId: 'seat-a', players }],
    ['game-state', { players, revealedHands: {} }],
  ])('%s: each seat receives only its own cards', (event, payload) => {
    const { gateway, sent, roomEmit } = createGateway();

    gateway.dispatchEvents([
      { scope: 'room', roomId: 'room-1', event, payload },
    ]);

    expect(roomEmit).not.toHaveBeenCalled();
    const bySocket = new Map(sent.map((entry) => [entry.to, entry.payload]));
    expect(handsOf(bySocket.get('socket-a'))).toEqual([
      ['A♠', '10♥'],
      [''],
      [''],
    ]);
    expect(handsOf(bySocket.get('socket-b'))).toEqual([
      ['', ''],
      ['K♦'],
      [''],
    ]);
    expect(handsOf(bySocket.get('socket-anon'))).toEqual([
      ['', ''],
      [''],
      [''],
    ]);
  });

  it('room-sync masks both players and room.players', () => {
    const { gateway, sent } = createGateway();
    gateway.dispatchEvents([
      {
        scope: 'room',
        roomId: 'room-1',
        event: 'room-sync',
        payload: { room: { id: 'room-1', players }, players },
      },
    ]);

    const forB = sent.find((entry) => entry.to === 'socket-b')?.payload as {
      room: { players: typeof players };
      players: typeof players;
    };
    expect(handsOf(forB)).toEqual([['', ''], ['K♦'], ['']]);
    expect(forB.room.players.map((p) => p.hand)).toEqual([
      ['', ''],
      ['K♦'],
      [''],
    ]);
  });

  it('skips the excluded socket', () => {
    const { gateway, sent } = createGateway();
    gateway.dispatchEvents([
      {
        scope: 'room',
        roomId: 'room-1',
        excludeSocketId: 'socket-a',
        event: 'update-players',
        payload: players,
      },
    ]);
    expect(sent.map((entry) => entry.to).sort()).toEqual([
      'socket-anon',
      'socket-b',
    ]);
  });

  it('masks a socket-scoped event for that socket', () => {
    const { gateway, sent } = createGateway();
    gateway.dispatchEvents([
      {
        scope: 'socket',
        socketId: 'socket-b',
        event: 'update-players',
        payload: players,
      },
    ]);
    expect(handsOf(sent[0].payload)).toEqual([['', ''], ['K♦'], ['']]);
  });

  it('still broadcasts events without hands to the whole room', () => {
    const { gateway, sent, roomEmit } = createGateway();
    gateway.dispatchEvents([
      {
        scope: 'room',
        roomId: 'room-1',
        event: 'broken-hand-revealed',
        payload: { seatId: 'seat-a', hand: ['A♠'] },
      },
    ]);
    expect(sent).toEqual([]);
    expect(roomEmit).toHaveBeenCalledWith('broken-hand-revealed', {
      seatId: 'seat-a',
      hand: ['A♠'],
    });
  });
});
