import { CardService } from '../card.service';
import { PlayService } from '../play.service';
import { ScoreService } from '../score.service';
import { asSeatId } from '../../types/identity.types';
import type { DomainPlayer, Field, TrumpType } from '../../types/game.types';
import {
  TUTORIAL_AGARI,
  TUTORIAL_HANDS,
  TUTORIAL_SEATS,
  TUTORIAL_STEPS,
  TUTORIAL_TEAMS,
  type TutorialEvent,
  type TutorialSeat,
} from '../../../../shared/game-client/tutorial/script';

// The Web and mobile tutorials play this script without a server, so the
// winners and points written in it are checked against the server's rules.
describe('tutorial script', () => {
  const cardService = new CardService();
  const playService = new PlayService(cardService);
  const scoreService = new ScoreService();
  const players = TUTORIAL_SEATS.map(
    (seat) =>
      ({ seatId: asSeatId(seat), team: TUTORIAL_TEAMS[seat] }) as DomainPlayer,
  );

  const scriptEvents = (): TutorialEvent[] =>
    TUTORIAL_STEPS.flatMap((step) => {
      const events = [...(step.enter ?? []), ...(step.autoplay ?? [])];
      const action = step.expect;
      if (action?.type === 'declare') {
        events.push({
          type: 'declare',
          seat: 'you',
          trump: action.trump,
          pairs: action.pairs,
        });
      } else if (action?.type === 'negri') {
        events.push({ type: 'negri', card: action.card });
      } else if (action?.type === 'play') {
        events.push({ type: 'play', seat: 'you', card: action.card });
      } else if (action?.type === 'baseSuit') {
        events.push({ type: 'baseSuit', suit: action.suit });
      }
      return events;
    });

  it('plays legal cards, names the real winners and scores the round', () => {
    const hands = Object.fromEntries(
      TUTORIAL_SEATS.map((seat) => [seat, [...TUTORIAL_HANDS[seat]]]),
    ) as Record<TutorialSeat, string[]>;
    let trump: TrumpType | null = null;
    let declaredPairs = 0;
    let declarer: TutorialSeat | null = null;
    let field: Field | null = null;
    const wonByTeam = [0, 0];
    let checkedFields = 0;

    for (const event of scriptEvents()) {
      switch (event.type) {
        case 'declare':
          trump = event.trump;
          declaredPairs = event.pairs;
          declarer = event.seat;
          break;
        case 'startPlay':
          hands[declarer!].push(TUTORIAL_AGARI);
          break;
        case 'negri':
          hands.you.splice(hands.you.indexOf(event.card), 1);
          break;
        case 'play': {
          const hand = hands[event.seat];
          expect({
            seat: event.seat,
            card: event.card,
            error: playService.getCardPlayError(
              hand,
              field ?? {
                cards: [],
                playedBySeatIds: [],
                baseCard: '',
                dealerSeatId: asSeatId(event.seat),
                isComplete: false,
              },
              trump,
              event.card,
            ),
          }).toEqual({ seat: event.seat, card: event.card, error: null });
          hand.splice(hand.indexOf(event.card), 1);
          field = field ?? {
            cards: [],
            playedBySeatIds: [],
            baseCard: event.card,
            dealerSeatId: asSeatId(event.seat),
            isComplete: false,
          };
          field.cards.push(event.card);
          field.playedBySeatIds.push(asSeatId(event.seat));
          break;
        }
        case 'baseSuit':
          field!.baseSuit = event.suit;
          break;
        case 'collect': {
          const winner = playService.determineFieldWinner(
            field!,
            players,
            trump,
          );
          expect({ field: field!.cards, winner: winner?.seatId }).toEqual({
            field: field!.cards,
            winner: event.winner,
          });
          wonByTeam[TUTORIAL_TEAMS[event.winner]] += 1;
          checkedFields += 1;
          field = null;
          break;
        }
        case 'roundEnd':
          expect(event.points).toBe(
            scoreService.calculatePlayPoints(
              declaredPairs,
              wonByTeam[TUTORIAL_TEAMS[declarer!]],
            ),
          );
          break;
      }
    }

    expect(checkedFields).toBe(10);
    expect(Object.values(hands).every((hand) => hand.length === 0)).toBe(true);
  });
});
