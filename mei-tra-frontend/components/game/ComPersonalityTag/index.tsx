import { useTranslations } from 'next-intl';
import { isComPersonalityName, type ComPersonalityName } from '@contracts/game';
import type { Player } from '@/types/game.types';
import styles from './index.module.scss';

interface ComPersonalityTagProps {
  player: Pick<Player, 'isCOM' | 'comPersonality'>;
}

/** つよいCOMの、この対局での打ち方のくせ。人の席や性格のないCOMには出さない。 */
export function ComPersonalityTag({ player }: ComPersonalityTagProps) {
  return player.isCOM && isComPersonalityName(player.comPersonality) ? (
    <Tag name={player.comPersonality} />
  ) : null;
}

function Tag({ name }: { name: ComPersonalityName }) {
  const t = useTranslations('comPersonality');
  return (
    <span className={styles.tag} title={t(`${name}.description`)}>
      {t(`${name}.name`)}
    </span>
  );
}
