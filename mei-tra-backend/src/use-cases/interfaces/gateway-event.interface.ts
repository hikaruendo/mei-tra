/** user は、その userId で認証した接続すべてに送る。 */
export type GatewayEmitScope = 'room' | 'socket' | 'user' | 'all';

export interface GatewayEvent<
  TPayload = unknown,
  TEvent extends string = string,
> {
  scope: GatewayEmitScope;
  event: TEvent;
  roomId?: string;
  socketId?: string;
  userId?: string;
  excludeSocketId?: string;
  payload?: TPayload;
  delayMs?: number;
}
