import type { GameHistoryReplayActionType } from '@meitra/contracts/game-history';

interface BidHistoryEvent {
  id: string;
  actionType: GameHistoryReplayActionType;
  actorSeatId: string | null;
}

export interface RoundBidAction<TEvent> {
  event: TEvent;
  passed: boolean;
  role: 'first' | 'last' | null;
  /** The bid that won this auction. Never set while the auction is still open. */
  won: boolean;
}

export interface RoundBidAuction<TEvent> {
  id: string;
  redealt: boolean;
  actions: RoundBidAction<TEvent>[];
}

const SEAT_COUNT = 4;
const REDEAL_ACTIONS: GameHistoryReplayActionType[] = [
  'broken_hand_revealed',
  'round_cancelled',
];

/**
 * Splits one round into its auctions: a redeal (everyone passed, a broken hand)
 * starts the bidding over inside the same round. Each seat acts once, so the
 * last bidder (吹き上げ) is only known once all four have acted. A bid after that
 * without a redeal belongs to another match in the same room (a rematch).
 *
 * Takes the events in chronological order.
 */
export function buildRoundBidHistory<TEvent extends BidHistoryEvent>(
  events: readonly TEvent[],
): RoundBidAuction<TEvent>[] {
  const deals: { redealt: boolean; bids: TEvent[] }[] = [
    { redealt: false, bids: [] },
  ];
  for (const event of events) {
    if (REDEAL_ACTIONS.includes(event.actionType)) {
      deals.push({ redealt: true, bids: [] });
    } else if (
      event.actionType === 'blow_declared' ||
      event.actionType === 'blow_passed'
    ) {
      if (deals[deals.length - 1].bids.length === SEAT_COUNT) {
        deals.push({ redealt: false, bids: [] });
      }
      deals[deals.length - 1].bids.push(event);
    }
  }

  return deals.flatMap(({ redealt, bids: deal }) => {
    if (deal.length === 0) return [];
    const complete = deal.length === SEAT_COUNT;
    // A bid must beat the previous one, so the latest bid is the highest.
    const winner = complete
      ? [...deal].reverse().find((event) => event.actionType === 'blow_declared')
      : undefined;
    return [
      {
        id: deal[0].id,
        redealt,
        actions: deal.map((event, index) => ({
          event,
          passed: event.actionType === 'blow_passed',
          role:
            index === 0
              ? ('first' as const)
              : complete && index === deal.length - 1
                ? ('last' as const)
                : null,
          won: event === winner,
        })),
      },
    ];
  });
}
