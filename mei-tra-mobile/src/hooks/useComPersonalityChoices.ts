import { useEffect, useRef, useState } from 'react';
import type { ComPersonalityName } from '@meitra/contracts/game';
import { comNumber, nextComPersonality, type ComPersonalityChoices } from '@meitra/contracts/room';

type Choice = ComPersonalityName | null;

/** 'unanswered': 接続が切れていて、サーバーに届いたか分からない。 */
export type ComPersonalityResult = 'saved' | 'refused' | 'unanswered';

interface Tap {
  choice: Choice;
  id: number;
  waiting: boolean;
}

/**
 * 待合室で、COMをタップするたびに性格を次へ送る。サーバーの返事が来るまでは
 * 押した結果を見せ続け、断られたときだけ元に戻す。届かなかったものは、
 * つながり直して部屋の最新の状態が届いたら送り直す。
 */
export function useComPersonalityChoices(
  choices: ComPersonalityChoices | undefined,
  onChange?: (com: number, personality: Choice) => Promise<ComPersonalityResult>,
  ready = true,
) {
  const [taps, setTaps] = useState<Record<number, Tap>>({});
  const [lastTapped, setLastTapped] = useState<number | null>(null);
  const lastId = useRef(0);

  const send = async (com: number, choice: Choice) => {
    const id = ++lastId.current;
    setTaps((before) => ({ ...before, [com]: { choice, id, waiting: true } }));
    const result = (await onChange?.(com, choice)) ?? 'refused';
    setTaps((before) => {
      // 続けて押したときは、最後のタップの返事だけを見る。
      if (before[com]?.id !== id) return before;
      const after = { ...before };
      if (result === 'unanswered') after[com] = { choice, id, waiting: false };
      else delete after[com];
      return after;
    });
  };

  const resend = useRef(() => {});
  useEffect(() => {
    resend.current = () => {
      for (const [com, { choice, waiting }] of Object.entries(taps)) {
        if (!waiting) void send(Number(com), choice);
      }
    };
  });

  useEffect(() => {
    if (ready) resend.current();
  }, [choices, ready]);

  const ofCom = (com: number): Choice | undefined => {
    const saved = choices?.[com - 1];
    return saved === undefined ? undefined : com in taps ? taps[com].choice : saved;
  };

  return {
    /** undefined のときは、性格を選べない席。 */
    ofSeat: (seat: { name: string; isCOM?: boolean }): Choice | undefined =>
      seat.isCOM ? ofCom(comNumber(seat.name) ?? 0) : undefined,
    /** 接続が戻ったら送るものが残っている。この間に開始すると、開始が先に届いてしまう。 */
    unsent: Object.values(taps).some(({ waiting }) => !waiting),
    lastTapped: lastTapped === null ? undefined : ofCom(lastTapped),
    lastTappedName: `COM ${lastTapped}`,
    tap: (name: string) => {
      const com = comNumber(name) ?? 0;
      const current = ofCom(com);
      if (current === undefined) return;
      setLastTapped(com);
      void send(com, nextComPersonality(current));
    },
  };
}
