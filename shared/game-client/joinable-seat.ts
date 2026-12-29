/** 「参加」を出すか。null は誰でも、userId はその本人だけが押せる席。 */
export function canTakeSeat(
  joinSeatOwnerIds: readonly (string | null | undefined)[] | undefined,
  viewerUserId: string | null | undefined,
): boolean {
  return Boolean(
    joinSeatOwnerIds?.some((ownerId) => !ownerId || ownerId === viewerUserId),
  );
}

/** 一覧の対局中の部屋に「参加」を出すか。 */
export function canJoinPlayingRoom(
  room: {
    joinSeatOwnerIds?: readonly (string | null)[];
    players: readonly { isCOM?: boolean; userId?: string | null }[];
  },
  viewerUserId: string | null | undefined,
): boolean {
  return canTakeSeat(
    // joinSeatOwnerIds を送らない古い backend では、COM の席の持ち主から決める。
    room.joinSeatOwnerIds ??
      room.players.filter((player) => player.isCOM).map((player) => player.userId),
    viewerUserId,
  );
}
