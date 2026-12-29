import { asSeatId } from '../../types/identity.types';
import { CardService } from '../card.service';
import { BlowService } from '../blow.service';
import { PlayService } from '../play.service';
import { ScoreService } from '../score.service';
import { ChomboService } from '../chombo.service';
import { DomainPlayer, Field } from '../../types/game.types';

describe('Rule service characterization', () => {
  const cardService = new CardService();
  const blowService = new BlowService(cardService);
  const playService = new PlayService(cardService);
  const scoreService = new ScoreService();
  const chomboService = new ChomboService(playService);

  it('builds a 41-card play deck and a 12-card scoring deck', () => {
    expect(cardService.generateDeck()).toHaveLength(41);
    expect(cardService.generateScoringCards()).toHaveLength(12);
  });

  it('orders declarations by pairs first and trump strength second', () => {
    const currentHighest = blowService.createDeclaration(
      asSeatId('p1'),
      0,
      'club',
      7,
    );
    expect(currentHighest.team).toBe(0);
    expect(
      blowService.isValidDeclaration(
        { trumpType: 'herz', numberOfPairs: 7 },
        currentHighest,
      ),
    ).toBe(true);
    expect(
      blowService.isValidDeclaration(
        { trumpType: 'zuppe', numberOfPairs: 6 },
        currentHighest,
      ),
    ).toBe(false);
  });

  it('accepts whole bids from six to ten pairs only', () => {
    const isValid = (numberOfPairs: number) =>
      blowService.isValidDeclaration({ trumpType: 'tra', numberOfPairs }, null);
    expect([5, 6, 10, 11, 13, 7.5].map(isValid)).toEqual([
      false,
      true,
      true,
      false,
      false,
      false,
    ]);

    const slam = blowService.createDeclaration(asSeatId('p1'), 0, 'herz', 10);
    expect(
      blowService.isValidDeclaration(
        { trumpType: 'tra', numberOfPairs: 11 },
        slam,
      ),
    ).toBe(false);
    expect(
      blowService.isValidDeclaration(
        { trumpType: 'tra', numberOfPairs: 10 },
        slam,
      ),
    ).toBe(true);
  });

  it('determines field winner using dealer-relative play order', () => {
    const players = [
      { seatId: asSeatId('p1'), name: 'A', team: 0 },
      { seatId: asSeatId('p2'), name: 'B', team: 1 },
      { seatId: asSeatId('p3'), name: 'C', team: 0 },
      { seatId: asSeatId('p4'), name: 'D', team: 1 },
    ].map(
      (player) =>
        ({
          ...player,
          hand: [],
          isPasser: false,
          hasBroken: false,
          hasRequiredBroken: false,
        }) as DomainPlayer,
    );
    const field: Field = {
      cards: ['10♠', 'A♠', 'J♣', 'K♠'],
      playedBySeatIds: ['p1', 'p2', 'p3', 'p4'].map(asSeatId),
      baseCard: '10♠',
      dealerSeatId: asSeatId('p1'),
      isComplete: false,
    };

    expect(
      playService.determineFieldWinner(field, players, 'club')?.seatId,
    ).toBe('p3');
  });

  it('updates team score records using remembered tens before new cards', () => {
    const updated = scoreService.updateTeamScore(0, 13, {
      cards: [],
      rememberedTen: 1,
    });

    expect(updated.rememberedTen).toBe(0);
    expect(updated.cards).toEqual([
      expect.objectContaining({ value: 3, suit: '♥', isFaceUp: true }),
    ]);
  });

  it('resolves chombo reports against the state-held candidate list', () => {
    const player = {
      seatId: asSeatId('p1'),
      name: 'A',
      team: 0,
      hand: ['J♠', 'J♣', 'J♥', 'J♦'],
      isPasser: false,
      hasBroken: false,
      hasRequiredBroken: false,
    } as DomainPlayer;

    const violation = chomboService.checkViolations(
      asSeatId('p1'),
      'check-four-jack',
      {
        player,
        hasBroken: false,
      },
    );
    expect(violation?.type).toBe('four-jack');

    const violations = violation ? [violation] : [];

    expect(
      chomboService.resolveReport(
        violations,
        asSeatId('enemy'),
        asSeatId('p1'),
        'wrong-suit',
      ),
    ).toBeNull();
    expect(
      chomboService.resolveReport(
        violations,
        asSeatId('enemy'),
        asSeatId('p2'),
        'four-jack',
      ),
    ).toBeNull();
    expect(
      chomboService.resolveReport(
        violations,
        asSeatId('enemy'),
        asSeatId('p1'),
        'four-jack',
      ),
    ).toEqual(
      expect.objectContaining({
        type: 'four-jack',
        violatorSeatId: 'p1',
        reportedBySeatId: 'enemy',
      }),
    );
  });
});
