import type { GameModalName, GameModalVisibility } from '@/types/game-modal';
const onDismiss = (_name: GameModalName) => undefined;
/** AndroidとWebでは先行モーダルの終了通知を待たない。 */
export function useModalDismissGate(_visible: GameModalVisibility) {
  return { blocked: false, onPresent: onDismiss, onDismiss };
}
