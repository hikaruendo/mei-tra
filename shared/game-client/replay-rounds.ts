interface ReplayRound {
  matchId?: string;
  roundNumber: number | null;
}

export interface ListedReplayRound<TRound> {
  round: TRound;
  /** Stays unique when a rematch starts its round numbers over at 1. */
  key: string;
  /** 1 for the room's first match. Null unless the replay holds several. */
  matchNumber: number | null;
}

/** Newest match first, and newest round first inside each match. */
export function listReplayRounds<TRound extends ReplayRound>(
  rounds: readonly TRound[],
): ListedReplayRound<TRound>[] {
  const matchIds = [
    ...new Set(
      rounds.flatMap((round) =>
        round.matchId && round.roundNumber !== null ? [round.matchId] : [],
      ),
    ),
  ];
  const matchIndex = (round: TRound) =>
    round.matchId ? matchIds.indexOf(round.matchId) : -1;

  return [...rounds]
    .sort(
      (left, right) =>
        matchIndex(right) - matchIndex(left) ||
        (right.roundNumber ?? -1) - (left.roundNumber ?? -1),
    )
    .map((round) => {
      const index = matchIndex(round);
      const isRematchRoom = matchIds.length > 1 && index >= 0;
      const roundKey = String(round.roundNumber ?? 'pre-game');
      return {
        round,
        key: isRematchRoom ? `${round.matchId}-${roundKey}` : roundKey,
        matchNumber: isRematchRoom ? index + 1 : null,
      };
    });
}
