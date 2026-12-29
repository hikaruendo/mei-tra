import { isComPersonalityName } from '@meitra/contracts/game';

import { t } from '@/i18n';
import type { MobilePlayer } from '@/types/game';

/** つよいCOMの、この対局での打ち方のくせ。人の席や性格のないCOMでは null。 */
export function comPersonalityLabel(
  player: Pick<MobilePlayer, 'isCOM' | 'comPersonality'>,
): { name: string; description: string } | null {
  if (!player.isCOM || !isComPersonalityName(player.comPersonality)) return null;
  const key = `comPersonality.${player.comPersonality}` as const;
  return { name: t(`${key}.name`), description: t(`${key}.description`) };
}
