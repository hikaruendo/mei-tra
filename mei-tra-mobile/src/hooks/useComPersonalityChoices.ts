import { useEffect, useState } from 'react';
import type { ComPersonalityName } from '@meitra/contracts/game';
import { comNumber, nextComPersonality, type ComPersonalityChoices } from '@meitra/contracts/room';

const SERVER_ANSWER_MS = 3000;

type Choice = ComPersonalityName | null;

/**
 * 待合室で、COMをタップするたびに性格を次へ送る。サーバーの返事を待つ間は、
 * 押した結果を先に見せる。続けて押しても1つずつ進み、断られたら元に戻る。
 */
export function useComPersonalityChoices(
  choices: ComPersonalityChoices | undefined,
  onChange?: (com: number, personality: Choice) => void,
) {
  const [tapped, setTapped] = useState<Record<number, Choice>>({});
  const [lastTapped, setLastTapped] = useState<number | null>(null);

  useEffect(() => {
    if (Object.keys(tapped).length === 0) return;
    const timer = setTimeout(() => setTapped({}), SERVER_ANSWER_MS);
    return () => clearTimeout(timer);
  }, [tapped]);

  const ofCom = (com: number): Choice | undefined => {
    const saved = choices?.[com - 1];
    return saved === undefined ? undefined : com in tapped ? tapped[com] : saved;
  };

  return {
    /** undefined のときは、性格を選べない席。 */
    ofSeat: (seat: { name: string; isCOM?: boolean }): Choice | undefined =>
      seat.isCOM ? ofCom(comNumber(seat.name) ?? 0) : undefined,
    lastTapped: lastTapped === null ? undefined : ofCom(lastTapped),
    lastTappedName: `COM ${lastTapped}`,
    tap: (name: string) => {
      const com = comNumber(name) ?? 0;
      const current = ofCom(com);
      if (current === undefined) return;
      const next = nextComPersonality(current);
      setTapped((before) => ({ ...before, [com]: next }));
      setLastTapped(com);
      onChange?.(com, next);
    },
  };
}
