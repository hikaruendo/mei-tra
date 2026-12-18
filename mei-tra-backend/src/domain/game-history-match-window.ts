import type {
  GameHistoryQuery,
  RoomMatchPeriod,
} from '../types/game-history.types';

export interface MatchHistoryWindow {
  since?: Date;
  until?: Date;
}

/**
 * 部屋の入退室ログのうち、指定した対局に属する期間を返す。
 * 対局が始まる前の着席も含めるため、始まりは同じ部屋のひとつ前の対局が終わった直後にする。
 */
export function matchHistoryWindow(
  periods: readonly RoomMatchPeriod[],
  matchId: string,
): MatchHistoryWindow | null {
  const ordered = [...periods].sort(
    (left, right) => left.startedAt.getTime() - right.startedAt.getTime(),
  );
  const index = ordered.findIndex((period) => period.matchId === matchId);
  if (index < 0) return null;
  const current = ordered[index];
  const previous = index > 0 ? ordered[index - 1] : undefined;
  // 前の対局が終わった時刻ちょうどの記録は前の対局に入れる。終わった時刻が無ければ、この対局の開始から数える。
  const since = previous
    ? previous.completedAt
      ? new Date(previous.completedAt.getTime() + 1)
      : current.startedAt
    : undefined;
  return { since, until: current.completedAt ?? undefined };
}

/** 利用者が指定した期間と対局の期間が重なる部分に絞る。 */
export function withinMatchWindow(
  query: GameHistoryQuery,
  window: MatchHistoryWindow,
): GameHistoryQuery {
  const since = latest(query.since, window.since);
  const until = earliest(query.until, window.until);
  return { ...query, since, until };
}

function latest(left?: Date, right?: Date): Date | undefined {
  if (!left) return right;
  if (!right) return left;
  return left > right ? left : right;
}

function earliest(left?: Date, right?: Date): Date | undefined {
  if (!left) return right;
  if (!right) return left;
  return left < right ? left : right;
}
