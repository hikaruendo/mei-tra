import type { ComPersonalityName } from '@meitra/contracts/game';
import { comNumber, type ComPersonalityChoices } from '@meitra/contracts/room';

export type ComPersonalityChoice = ComPersonalityName | null;

/** 'unanswered': サーバーに届いたか分からない（切断中、または返事が来ない）。 */
export type ComPersonalityResult = 'saved' | 'refused' | 'unanswered';

interface Tap {
  choice: ComPersonalityChoice;
  id: number;
  waiting: boolean;
}

/** サーバーの返事がまだの、COMの番号ごとの最後のタップ。 */
export type ComPersonalityTaps = Readonly<Record<number, Tap>>;

export const COM_PERSONALITY_RESEND_MS = 5000;

export const addTap = (
  taps: ComPersonalityTaps,
  com: number,
  choice: ComPersonalityChoice,
  id: number,
): ComPersonalityTaps => ({ ...taps, [com]: { choice, id, waiting: true } });

/** 続けて押したときは、最後のタップの返事だけを見る。 */
export function settleTap(
  taps: ComPersonalityTaps,
  com: number,
  id: number,
  result: ComPersonalityResult,
): ComPersonalityTaps {
  const tap = taps[com];
  if (tap?.id !== id) return taps;
  const after = { ...taps };
  if (result === 'unanswered') after[com] = { ...tap, waiting: false };
  else delete after[com];
  return after;
}

/** 届いたか分からず、送り直すもの。 */
export const unsentTaps = (taps: ComPersonalityTaps) =>
  Object.entries(taps)
    .filter(([, { waiting }]) => !waiting)
    .map(([com, { choice }]) => ({ com: Number(com), choice }));

/** 画面に出す性格。undefined のときは、性格を選べない席。 */
export function shownPersonality(
  choices: ComPersonalityChoices | undefined,
  taps: ComPersonalityTaps,
  com: number,
): ComPersonalityChoice | undefined {
  const saved = choices?.[com - 1];
  return saved === undefined ? undefined : com in taps ? taps[com].choice : saved;
}

export const comOfSeat = (seat: { name: string; isCOM?: boolean }) =>
  seat.isCOM ? (comNumber(seat.name) ?? 0) : 0;
