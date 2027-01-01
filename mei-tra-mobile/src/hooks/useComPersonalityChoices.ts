import { useEffect, useRef, useState } from 'react';
import { comNumber, nextComPersonality, type ComPersonalityChoices } from '@meitra/contracts/room';
import {
  COM_PERSONALITY_RESEND_MS,
  addTap,
  comOfSeat,
  settleTap,
  shownPersonality,
  unsentTaps,
  type ComPersonalityChoice,
  type ComPersonalityResult,
  type ComPersonalityTaps,
} from '@meitra/game-client/com-personality-taps';

/**
 * 待合室で、COMをタップするたびに性格を次へ送る。サーバーの返事が来るまでは
 * 押した結果を見せ続け、断られたときだけ元に戻す。届かなかったものは、
 * 返事が来るまで送り直す（同じ性格を何度送っても結果は同じ）。
 * 判断は @meitra/game-client/com-personality-taps にあり、Web とモバイルで同じ。
 */
export function useComPersonalityChoices(
  choices: ComPersonalityChoices | undefined,
  onChange?: (com: number, personality: ComPersonalityChoice) => Promise<ComPersonalityResult>,
  ready = true,
) {
  const [taps, setTaps] = useState<ComPersonalityTaps>({});
  const [lastTapped, setLastTapped] = useState<number | null>(null);
  const lastId = useRef(0);

  const send = async (com: number, choice: ComPersonalityChoice) => {
    const id = ++lastId.current;
    setTaps((before) => addTap(before, com, choice, id));
    const result = (await onChange?.(com, choice)) ?? 'refused';
    setTaps((before) => settleTap(before, com, id, result));
  };

  const resend = useRef(() => {});
  useEffect(() => {
    resend.current = () => {
      for (const { com, choice } of unsentTaps(taps)) void send(com, choice);
    };
  });

  const unsent = unsentTaps(taps).length > 0;
  useEffect(() => {
    if (ready) resend.current();
  }, [choices, ready]);
  useEffect(() => {
    if (!ready || !unsent) return;
    const timer = setInterval(() => resend.current(), COM_PERSONALITY_RESEND_MS);
    return () => clearInterval(timer);
  }, [ready, unsent]);

  return {
    /** undefined のときは、性格を選べない席。 */
    ofSeat: (seat: { name: string; isCOM?: boolean }) =>
      shownPersonality(choices, taps, comOfSeat(seat)),
    /** 送り直すものが残っている。この間に開始すると、開始が先に届いてしまう。 */
    unsent,
    lastTapped: lastTapped === null ? undefined : shownPersonality(choices, taps, lastTapped),
    lastTappedName: `COM ${lastTapped}`,
    tap: (name: string) => {
      const com = comNumber(name) ?? 0;
      const current = shownPersonality(choices, taps, com);
      if (current === undefined) return;
      setLastTapped(com);
      void send(com, nextComPersonality(current));
    },
  };
}
