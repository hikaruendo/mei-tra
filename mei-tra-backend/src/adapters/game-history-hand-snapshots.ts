import type { GameHistoryHandSnapshotContract } from '@contracts/game-history';
import type { GameHistoryEntry } from '../types/game-history.types';
import { asSeatId } from '../types/identity.types';

/** 公開可能な対局の配札を、振り返り用の表示へ変換する。 */
export function buildGameHistoryHandSnapshots(
  entries: GameHistoryEntry[],
  completedMatchIds: ReadonlySet<string>,
  playerNames: Record<string, string>,
): GameHistoryHandSnapshotContract[] {
  return entries.flatMap((entry) => {
    if (!completedMatchIds.has(entry.gameStateId)) return [];
    const map = entry.actionData.startingHandsBySeatId;
    if (!map || typeof map !== 'object' || Array.isArray(map)) return [];
    const names = entry.actionData.playerNames;
    const hands = Object.entries(map).flatMap(([seatId, hand]) => {
      if (!Array.isArray(hand)) return [];
      const snapshotName =
        names && typeof names === 'object' && !Array.isArray(names)
          ? (names as Record<string, unknown>)[seatId]
          : null;
      return [
        {
          seatId: asSeatId(seatId),
          playerName:
            typeof snapshotName === 'string'
              ? snapshotName
              : (playerNames[seatId] ?? null),
          cards: hand.filter(
            (card): card is string => typeof card === 'string',
          ),
        },
      ];
    });
    return hands.length
      ? [
          {
            eventId: entry.id,
            redealt: entry.actionType === 'broken_hand_revealed',
            hands,
          },
        ]
      : [];
  });
}
