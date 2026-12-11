import type { ChomboViolationType, RoundSettlement } from '@meitra/contracts/game';
import timing from './chombo-cue.json';

export const CHOMBO_VIOLATION_LABEL_KEYS = {
  'negri-forget': 'negriForget',
  'wrong-suit': 'wrongSuit',
  'four-jack': 'fourJack',
  'last-tanzen': 'lastTanzen',
} as const satisfies Record<ChomboViolationType, string>;

export function getChomboClaim(
  settlement: RoundSettlement | null | undefined,
  players: readonly { seatId: string; name: string }[],
) {
  if (
    !settlement ||
    (settlement.kind !== 'chombo-correct' && settlement.kind !== 'chombo-incorrect') ||
    !settlement.chomboReport
  ) return null;
  const report = settlement.chomboReport;
  return {
    reporter: report.reporterName ?? players.find((player) => player.seatId === report.reporterSeatId)?.name,
    target: report.violatorName ?? players.find((player) => player.seatId === report.violatorSeatId)?.name,
    violationLabelKey: CHOMBO_VIOLATION_LABEL_KEYS[report.violationType],
  };
}

export const CHOMBO_CUE_DELAY_MS = timing.noticeMs;
export const CHOMBO_FILL_DURATION_MS = timing.fillMs;
export const CHOMBO_CONFIRMATION_DELAY_MS = timing.noticeMs + timing.fillMs;

export interface ChomboPresentation {
  key: string | null;
  phase: 'idle' | 'claim' | 'ruling';
}

export function chomboConfirmationKey(
  scope: string,
  phase: string | null,
  settlement: RoundSettlement | null | undefined,
): string | null {
  if (
    phase !== 'round-end' || !settlement?.scorePending ||
    (settlement.kind !== 'chombo-correct' && settlement.kind !== 'chombo-incorrect')
  ) return null;
  return `${scope}:${settlement.roundNumber}:${settlement.kind}`;
}

/** 指摘の合図→フィルイン→判定。音源と表示は同じタイミング定義を使う。 */
export function createChomboAnnouncement() {
  let sequence: { key: string; startedAt: number; cueAt: number | null; complete: boolean } | null = null;
  return {
    present(
      key: string | null,
      playCue: () => void,
      onChange: (presentation: ChomboPresentation) => void,
      presentationBlocked = false,
    ) {
      if (!key) {
        sequence = null;
        onChange({ key: null, phase: 'idle' });
        return () => undefined;
      }
      if (presentationBlocked) {
        if (sequence?.key === key && sequence.cueAt === null) sequence = null;
        onChange({ key: null, phase: 'idle' });
        return () => undefined;
      }
      if (!sequence || sequence.key !== key) {
        sequence = { key, startedAt: Date.now(), cueAt: null, complete: false };
      }
      const current = sequence;
      if (current.complete) {
        onChange({ key, phase: 'ruling' });
        return () => undefined;
      }
      onChange({ key, phase: 'claim' });
      let revealTimer: ReturnType<typeof setTimeout> | undefined;
      const startCue = () => {
        if (current.cueAt === null) {
          current.cueAt = Date.now();
          try {
            playCue();
          } catch {
            // 音を再生できなくても判定表示を妨げない。
          }
        }
        revealTimer = setTimeout(() => {
          current.complete = true;
          onChange({ key, phase: 'ruling' });
        }, Math.max(0, current.cueAt + CHOMBO_FILL_DURATION_MS - Date.now()));
      };
      let cueTimer: ReturnType<typeof setTimeout> | undefined;
      if (current.cueAt !== null) startCue();
      else cueTimer = setTimeout(startCue, Math.max(0, current.startedAt + CHOMBO_CUE_DELAY_MS - Date.now()));
      return () => {
        if (cueTimer !== undefined) clearTimeout(cueTimer);
        if (revealTimer !== undefined) clearTimeout(revealTimer);
      };
    },
  };
}
