import { useCallback, useEffect, useState } from 'react';
import type { GameModalName, GameModalVisibility } from '@/types/game-modal';

/** iOSは先行モーダルの終了後に次のモーダルを提示する。 */
export function useModalDismissGate({ options = false, chat = false, history = false, chombo = false, ruling = false }: GameModalVisibility) {
  const [presented, setPresented] = useState<GameModalName[]>([]);
  useEffect(() => {
    const visible = { options, chat, history, chombo, ruling };
    const names = (Object.keys(visible) as GameModalName[]).filter(name => visible[name]);
    setPresented(current => {
      const additions = names.filter(name => !current.includes(name));
      return additions.length ? [...current, ...additions] : current;
    });
  }, [options, chat, history, chombo, ruling]);
  const onPresent = useCallback((name: GameModalName) => {
    setPresented(current => current.includes(name) ? current : [...current, name]);
  }, []);
  const onDismiss = useCallback((name: GameModalName) => {
    setPresented(current => current.includes(name) ? current.filter(value => value !== name) : current);
  }, []);
  return { blocked: options || chat || history || chombo || ruling || presented.length > 0, onPresent, onDismiss };
}
