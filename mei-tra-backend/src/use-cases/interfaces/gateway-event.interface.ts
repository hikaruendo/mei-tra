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
  /**
   * room 宛てのうち、この人の接続にだけ payload の代わりに送る内容。
   * 本人だけが見てよいカードを含むときに使い、payload では隠しておく。
   */
  ownCopy?: { userId: string; payload: TPayload };
  delayMs?: number;
}
