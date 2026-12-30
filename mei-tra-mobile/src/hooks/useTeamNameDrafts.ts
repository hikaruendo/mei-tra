import { useState } from 'react';
import type { TeamNames } from '@meitra/contracts/game';

type Names = Record<0 | 1, string>;

const TEAMS = [0, 1] as const;
const tidy = (name: string) => name.trim().replace(/\s+/g, ' ');

/**
 * 待合室の、開いたままのチーム名の欄。打っていない欄はサーバーの名前を出し、
 * 打った欄は、部屋の更新や保存の返事が届いても書き換えない。
 */
export function useTeamNameDrafts(
  saved: Names,
  defaults: Names,
  onSave?: (names: TeamNames) => Promise<boolean>,
) {
  const [typed, setTyped] = useState<Partial<Names>>({});
  const names: Names = { 0: typed[0] ?? saved[0], 1: typed[1] ?? saved[1] };
  const changed = TEAMS.some((team) => tidy(names[team]) !== saved[team]);

  return {
    names,
    changed,
    type: (team: 0 | 1, name: string) => setTyped((before) => ({ ...before, [team]: name })),
    /**
     * 空にした欄は、元の名前（赤・黒）に戻る。サーバーに入ったら true。
     * 変えていなければ何も送らず、すぐ true を返す。
     */
    save: async () => {
      if (!changed) return true;
      const next: TeamNames = {};
      for (const team of TEAMS) if (tidy(names[team])) next[team] = tidy(names[team]);
      setTyped({ 0: next[0] ?? defaults[0], 1: next[1] ?? defaults[1] });
      return (await onSave?.(next)) ?? false;
    },
  };
}
