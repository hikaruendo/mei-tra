/**
 * COM の席に座れるか。owner の無い席は誰でも座れる。owner のある席は、離れた人が
 * 戻るために取ってある席で、その本人だけが座れる。
 */
export function canTakeComSeat(
  comSeatOwnerIds: readonly (string | null | undefined)[] | undefined,
  viewerUserId: string | null | undefined,
): boolean {
  return Boolean(
    comSeatOwnerIds?.some((ownerId) => !ownerId || ownerId === viewerUserId),
  );
}
