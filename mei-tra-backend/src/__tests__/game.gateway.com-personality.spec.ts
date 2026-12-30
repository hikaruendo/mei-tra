import type { UpdateComPersonalityPayload } from '@contracts/room';
import type { Socket } from 'socket.io';
import { GameGateway } from '../game.gateway';
import { RoomGameActionQueueService } from '../services/room-game-action-queue.service';

const GATEWAY_DEPENDENCY_SLOTS = 64;

describe('GameGateway update-com-personality', () => {
  it('keeps quick taps, and the start after them, in the order they arrived', async () => {
    const GatewayConstructor = GameGateway as unknown as new (
      ...dependencies: object[]
    ) => GameGateway;
    const gateway = new GatewayConstructor(
      ...Array.from({ length: GATEWAY_DEPENDENCY_SLOTS }, () => ({})),
    );
    const queue = new RoomGameActionQueueService();
    const order: unknown[] = [];
    // The account check of the first tap is the slowest.
    const ensureActiveSocketActor = jest
      .fn()
      .mockImplementationOnce(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
        return { allowed: true };
      })
      .mockResolvedValue({ allowed: true });
    Object.assign(gateway, {
      spectatorGatewayEffectsService: { rejectAction: () => false },
      accountActionGateService: { ensureActiveSocketActor },
      resolveClientRoomSeatId: jest.fn().mockResolvedValue('host'),
      roomGameActionQueueService: queue,
      updateComPersonalityUseCase: {
        execute: jest.fn((request: UpdateComPersonalityPayload) => {
          order.push(request.personality);
          return Promise.resolve({ success: true, updatedRoom: {} });
        }),
      },
      roomUpdateGatewayEffectsService: {
        buildRoomEvents: jest.fn().mockResolvedValue([]),
      },
      dispatchEvents: jest.fn(),
    });
    const client = { emit: jest.fn() } as unknown as Socket;
    const tap = (personality: UpdateComPersonalityPayload['personality']) =>
      gateway.handleUpdateComPersonality(client, {
        roomId: 'room-1',
        comNumber: 1,
        personality,
      });

    await Promise.all([
      tap('bold'),
      tap('trump-saver'),
      queue.run('room-1', () => Promise.resolve(order.push('start'))),
    ]);

    expect(order).toEqual(['bold', 'trump-saver', 'start']);
  });
});
