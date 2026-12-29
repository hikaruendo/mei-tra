import type { DomainPlayer } from '../../types/game.types';
import { asMatchId, asSeatId } from '../../types/identity.types';
import {
  COM_PERSONALITIES,
  comPersonalityFor,
  NO_PERSONALITY,
} from './com-personality';

const seats = ['s0', 's1', 's2', 's3'].map(asSeatId);
const players = seats.map((seatId) => ({ seatId }) as DomainPlayer);
const namesIn = (match: string) =>
  seats.map(
    (seatId) =>
      comPersonalityFor({ matchId: asMatchId(match), players }, seatId).name,
  );

describe('comPersonalityFor', () => {
  const original = process.env.COM_PERSONALITY_ENABLED;
  afterEach(() => {
    if (original === undefined) delete process.env.COM_PERSONALITY_ENABLED;
    else process.env.COM_PERSONALITY_ENABLED = original;
  });

  it('gives every seat of a table a different one', () => {
    for (let i = 0; i < 50; i++) {
      expect(new Set(namesIn(`match-${i}`)).size).toBe(4);
    }
  });

  it('keeps a seat the same through a match, also after a COM takes it over', () => {
    const before = namesIn('match-1');
    const taken = players.map((player, i) =>
      i === 2 ? { ...player, isCOM: true, name: 'COM 3' } : player,
    );
    expect(
      seats.map(
        (seatId) =>
          comPersonalityFor(
            { matchId: asMatchId('match-1'), players: taken },
            seatId,
          ).name,
      ),
    ).toEqual(before);
  });

  it('deals them out again for another match', () => {
    const dealt = new Set(
      Array.from({ length: 200 }, (_, i) => namesIn(`match-${i}`).join()),
    );
    expect(dealt.size).toBeGreaterThan(20);
    for (const { name } of COM_PERSONALITIES) {
      const inFirstSeat = Array.from(
        { length: 200 },
        (_, i) => namesIn(`match-${i}`)[0],
      ).filter((first) => first === name).length;
      expect(inFirstSeat).toBeGreaterThan(25);
    }
  });

  it('gives none while the server switch is off', () => {
    process.env.COM_PERSONALITY_ENABLED = 'false';
    expect(
      comPersonalityFor({ matchId: asMatchId('match-1'), players }, seats[0]),
    ).toBe(NO_PERSONALITY);
  });
});
