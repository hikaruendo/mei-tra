import { type ComPersonalityName } from '@contracts/game';
import {
  AUTO_COM_PERSONALITIES,
  comNumber,
  type ComPersonalityChoices,
} from '@contracts/room';
import type { GameState } from '../../types/game.types';
import type { SeatId } from '../../types/identity.types';
import type { RoomSettings } from '../../types/room.types';
import { comStrengthInPlay } from './com-strength';
import { seededRandom, shuffled } from './random';

/**
 * How a つよい COM leans when the search leaves room for it. All amounts are
 * average round points. A personality never sees more than the seat does, and
 * the deals the search imagines are still played out without one.
 */
export interface ComPersonality {
  name: 'none' | ComPersonalityName;
  /** A declaration this close to the best one may be made instead. */
  blowCloseness: number;
  /** A card this close to the best one may be played instead. */
  playCloseness: number;
  /** How many numbers of pairs to compare for each trump, from the lowest allowed up. */
  pairLevels: number;
  /** Added to every declaration. Above 0 declares more often, below 0 less. */
  declareBonus: number;
  /** Added for each pair above the lowest allowed. */
  raiseBonus: number;
  /** The chance to let the search choose a lead instead of drawing trumps. */
  trumpDrawSkip: number;
  /** The chance to let the search choose a lead instead of another 定石. */
  josekiSkip: number;
  /** Added to a lead that keeps the trumps in hand. */
  keepTrumpBonus: number;
}

/** Always the best choice the search finds. */
export const NO_PERSONALITY: ComPersonality = {
  name: 'none',
  blowCloseness: 0,
  playCloseness: 0,
  pairLevels: 1,
  declareBonus: 0,
  raiseBonus: 0,
  trumpDrawSkip: 0,
  josekiSkip: 0,
  keepTrumpBonus: 0,
};

export const COM_PERSONALITIES: readonly ComPersonality[] = [
  {
    // 強気: declares on weaker hands and opens above 6 pairs.
    name: 'bold',
    blowCloseness: 0.3,
    playCloseness: 0.1,
    pairLevels: 3,
    declareBonus: 0.3,
    raiseBonus: 0.3,
    trumpDrawSkip: 0.15,
    josekiSkip: 0.3,
    keepTrumpBonus: 0,
  },
  {
    // キリ温存: often leads a plain card where the 定石 draws trumps.
    name: 'trump-saver',
    blowCloseness: 0.3,
    playCloseness: 0.1,
    pairLevels: 2,
    declareBonus: 0,
    raiseBonus: 0,
    trumpDrawSkip: 0.7,
    josekiSkip: 0.3,
    keepTrumpBonus: 0.15,
  },
  {
    // 堅実: declares only on clearly good hands and keeps to the 定石.
    name: 'steady',
    blowCloseness: 0.1,
    playCloseness: 0.05,
    pairLevels: 1,
    declareBonus: -0.3,
    raiseBonus: 0,
    trumpDrawSkip: 0.05,
    josekiSkip: 0.1,
    keepTrumpBonus: 0,
  },
  {
    // 気まぐれ: chooses among more of the close choices than the others.
    name: 'whimsical',
    blowCloseness: 0.4,
    playCloseness: 0.15,
    pairLevels: 3,
    declareBonus: 0,
    raiseBonus: 0,
    trumpDrawSkip: 0.4,
    josekiSkip: 0.5,
    keepTrumpBonus: 0,
  },
];

/** On unless the server sets COM_PERSONALITY_ENABLED to 'false'. */
export function isComPersonalityEnabled(): boolean {
  return process.env.COM_PERSONALITY_ENABLED !== 'false';
}

/** COM 1 to 3 as the host chose them, or undefined where a COM has no personality. */
export function comPersonalityChoices(
  settings: Pick<RoomSettings, 'comStrength' | 'comPersonalities'>,
): ComPersonalityChoices | undefined {
  if (
    !isComPersonalityEnabled() ||
    comStrengthInPlay(settings.comStrength) !== 'strong'
  ) {
    return undefined;
  }
  return AUTO_COM_PERSONALITIES.map(
    (auto, index) => settings.comPersonalities?.[index] ?? auto,
  );
}

/**
 * The personality of a COM seat, the same for the whole match: the one the
 * host chose for its number, or one dealt from those the host did not choose.
 * No two dealt ones are the same, and a new match deals them out again. A COM
 * that takes over a seat follows the number it gets.
 */
export function comPersonalityFor(
  state: Pick<GameState, 'matchId' | 'players'>,
  seatId: SeatId,
  choices: ComPersonalityChoices = [],
): ComPersonality {
  if (!isComPersonalityEnabled()) return NO_PERSONALITY;
  const seat = state.players.findIndex((player) => player.seatId === seatId);
  if (seat === -1) return NO_PERSONALITY;
  const com = (comNumber(state.players[seat].name) ?? seat + 1) - 1;
  const chosen = COM_PERSONALITIES.find(({ name }) => name === choices[com]);
  if (chosen) return chosen;

  const dealt = shuffled(
    COM_PERSONALITIES.filter(
      ({ name }) => name !== 'none' && !choices.includes(name),
    ),
    seededRandom(hash(state.matchId ?? '')),
  );
  const chosenBefore = choices.slice(0, com).filter(Boolean).length;
  return dealt[(com - chosenBefore) % dealt.length];
}

/** FNV-1a, to turn a match id into a seed. */
function hash(text: string): number {
  let value = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    value = Math.imul(value ^ text.charCodeAt(i), 0x01000193);
  }
  return value >>> 0;
}
