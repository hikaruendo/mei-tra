import { useTranslations } from 'next-intl';
import { isComPersonalityName, type ComPersonalityName } from '@contracts/game';
import type { ComPersonalityChoices } from '@contracts/room';
import styles from './index.module.scss';

const AUTO = 'auto';

interface ComPersonalityPickerProps {
  /** The personalities the server lets a host choose. */
  offered: ComPersonalityName[];
  choices: ComPersonalityChoices;
  onChange: (choices: ComPersonalityChoices) => void;
}

/** 部屋を作る人が、COM 1〜3の性格を1人ずつ選ぶ欄。 */
export function ComPersonalityPicker({ offered, choices, onChange }: ComPersonalityPickerProps) {
  const t = useTranslations();
  return (
    <fieldset className={styles.picker}>
      <legend className={styles.legend}>{t('room.comPersonality')}</legend>
      <div className={styles.coms}>
        {choices.map((choice, index) => (
          <div key={index} className={styles.com}>
            <label className={styles.field}>
              <span className={styles.name}>{`COM ${index + 1}`}</span>
              <select
                value={choice ?? AUTO}
                onChange={(event) => {
                  const { value } = event.target;
                  onChange(choices.map((current, i) => (i === index ? (isComPersonalityName(value) ? value : null) : current)));
                }}
                className={styles.select}
                aria-describedby={`com-personality-${index}`}
              >
                <option value={AUTO}>{t('room.comPersonalityAuto')}</option>
                {offered.map((name) => (
                  <option key={name} value={name}>{t(`comPersonality.${name}.name`)}</option>
                ))}
              </select>
            </label>
            <p id={`com-personality-${index}`} className={styles.description}>
              {choice ? t(`comPersonality.${choice}.description`) : t('room.comPersonalityAutoDescription')}
            </p>
          </div>
        ))}
      </div>
    </fieldset>
  );
}
