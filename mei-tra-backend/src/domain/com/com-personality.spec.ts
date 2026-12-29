import type { ComPersonalityName } from '@contracts/game';
import type { DomainPlayer } from '../../types/game.types';
import { asMatchId, asSeatId } from '../../types/identity.types';
import {
  comPersonalityChoices,
  COM_PERSONALITIES,
  comPersonalityFor,
  NO_PERSONALITY,
} from './com-personality';

type Choices = (ComPersonalityName | null)[];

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

  describe('with a choice by the host', () => {
    const atTable = (names: string[], match: string, choices: Choices) => {
      const table = names.map(
        (name, i) => ({ seatId: seats[i], name }) as DomainPlayer,
      );
      return seats.map(
        (seatId) =>
          comPersonalityFor(
            { matchId: asMatchId(match), players: table },
            seatId,
            choices,
          ).name,
      );
    };

    it('gives each COM the one chosen for its number, wherever it sits', () => {
      const [, com3, com1, com2] = atTable(
        ['Hikaru', 'COM 3', 'COM 1', 'COM 2'],
        'match-1',
        ['bold', 'bold', 'steady'],
      );
      expect([com1, com2, com3]).toEqual(['bold', 'bold', 'steady']);
    });

    it.each<Choices>([
      ['bold', null, null],
      [null, 'steady', null],
      [null, 'steady', 'steady'],
      ['whimsical', null, 'bold'],
    ])('deals the rest without repeating it: %j %j %j', (...choices) => {
      for (let i = 0; i < 50; i++) {
        const dealt = atTable(
          ['COM 1', 'COM 2', 'COM 3', 'COM 4'],
          `match-${i}`,
          choices,
        ).filter((_, com) => !choices[com]);
        expect(new Set(dealt).size).toBe(dealt.length);
        dealt.forEach((name) => expect(choices).not.toContain(name));
      }
    });

    it('gives a COM that takes over a seat the one chosen for its number, and leaves the others alone', () => {
      const choices: Choices = [null, 'bold', 'whimsical'];
      const before = atTable(
        ['Hikaru', 'Akari', 'COM 1', 'COM 2'],
        'match-1',
        choices,
      );
      const after = atTable(
        ['Hikaru', 'COM 3', 'COM 1', 'COM 2'],
        'match-1',
        choices,
      );
      expect(after[1]).toBe('whimsical');
      expect(after.slice(2)).toEqual(before.slice(2));
    });
  });

  it('offers a choice only while strong COMs have a personality', () => {
    const search = process.env.COM_SEARCH_ENABLED;
    const chosen = {
      comStrength: 'strong' as const,
      comPersonalities: ['bold' as const],
    };
    try {
      process.env.COM_SEARCH_ENABLED = 'true';
      expect(comPersonalityChoices(chosen)).toEqual(['bold', null, null]);
      expect(comPersonalityChoices({ comStrength: 'strong' })).toEqual([
        null,
        null,
        null,
      ]);
      expect(comPersonalityChoices({ ...chosen, comStrength: 'normal' })).toBe(
        undefined,
      );
      process.env.COM_PERSONALITY_ENABLED = 'false';
      expect(comPersonalityChoices(chosen)).toBeUndefined();
      delete process.env.COM_PERSONALITY_ENABLED;
      process.env.COM_SEARCH_ENABLED = 'false';
      expect(comPersonalityChoices(chosen)).toBeUndefined();
    } finally {
      if (search === undefined) delete process.env.COM_SEARCH_ENABLED;
      else process.env.COM_SEARCH_ENABLED = search;
    }
  });

  it('gives none while the server switch is off', () => {
    process.env.COM_PERSONALITY_ENABLED = 'false';
    expect(
      comPersonalityFor({ matchId: asMatchId('match-1'), players }, seats[0]),
    ).toBe(NO_PERSONALITY);
  });
});
