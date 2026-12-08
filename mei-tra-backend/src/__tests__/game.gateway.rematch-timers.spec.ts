import { GameGateway } from '../game.gateway';
import type { GatewayEvent } from '../use-cases/interfaces/gateway-event.interface';

describe('rematch event timers', () => {
  afterEach(() => jest.useRealTimers());

  it.each(['game-over', 'game-started'])(
    'cancels old delayed resets on %s without affecting other rooms',
    (event) => {
      jest.useFakeTimers();
      const Constructor = GameGateway as unknown as new (
        ...args: object[]
      ) => GameGateway;
      const gateway = new Constructor(
        ...Array.from({ length: 64 }, () => ({})),
      ) as unknown as {
        dispatchEvents: (events: GatewayEvent[]) => void;
        server: { to: jest.Mock };
        queueSpectatorSnapshot: jest.Mock;
        delayedRoomEvents: Map<string, Set<NodeJS.Timeout>>;
      };
      const emitFirst = jest.fn();
      const emitOther = jest.fn();
      gateway.server = {
        to: jest.fn((roomId: string) => ({
          emit: roomId === 'room-1' ? emitFirst : emitOther,
        })),
      };
      gateway.queueSpectatorSnapshot = jest.fn();
      gateway.dispatchEvents([
        {
          scope: 'room',
          roomId: 'room-1',
          event: 'round-reset',
          delayMs: 5000,
        },
        {
          scope: 'room',
          roomId: 'room-2',
          event: 'round-reset',
          delayMs: 5000,
        },
      ]);
      gateway.dispatchEvents([{ scope: 'room', roomId: 'room-1', event }]);
      jest.advanceTimersByTime(5000);
      expect(emitFirst).toHaveBeenCalledWith(event, undefined);
      expect(emitFirst).not.toHaveBeenCalledWith('round-reset', undefined);
      expect(emitOther).toHaveBeenCalledWith('round-reset', undefined);
      expect(gateway.delayedRoomEvents.size).toBe(0);
    },
  );
});
