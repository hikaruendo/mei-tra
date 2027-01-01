import type {
  AckableClientEvent,
  ClientAckPayloads,
  ClientAckResponses,
  ClientToServerEvents,
  ServerToClientEvents,
} from '@meitra/contracts/socket';
import type { Socket } from 'socket.io-client';
import { t } from '@/i18n';

export type MobileSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

type TimedAckEmit<TEvent extends AckableClientEvent> = (
  event: TEvent,
  payload: ClientAckPayloads[TEvent],
  callback: (
    timeoutError: Error | null,
    response?: ClientAckResponses[TEvent],
  ) => void,
) => MobileSocket;

/** null: no answer, so whether the server acted on it is unknown. */
export const emitForAnswer = <TEvent extends AckableClientEvent>(
  socket: MobileSocket,
  event: TEvent,
  payload: ClientAckPayloads[TEvent],
  timeoutMs = 15000,
): Promise<ClientAckResponses[TEvent] | null> =>
  new Promise((resolve) => {
    const timedSocket = socket.timeout(timeoutMs);
    const emit = timedSocket.emit.bind(timedSocket) as TimedAckEmit<TEvent>;
    emit(event, payload, (timeoutError, response) =>
      resolve(
        timeoutError
          ? null
          : (response ?? ({ success: true } as ClientAckResponses[TEvent])),
      ),
    );
  });

export const emitWithAck = async <TEvent extends AckableClientEvent>(
  socket: MobileSocket | null,
  event: TEvent,
  payload: ClientAckPayloads[TEvent],
  timeoutMs = 15000,
): Promise<ClientAckResponses[TEvent]> => {
  const failed = (error: string) =>
    ({ success: false, error }) as ClientAckResponses[TEvent];

  if (!socket?.connected) return failed(t('realtime.notConnected'));
  const response = await emitForAnswer(socket, event, payload, timeoutMs);
  return response ?? failed(t('realtime.noResponse'));
};
