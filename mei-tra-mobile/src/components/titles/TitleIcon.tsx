import type { PlayerTitleKey } from '@meitra/contracts/titles';
import { Image, type ImageSource } from 'expo-image';

import { useTheme, type ThemeName } from '@/theme/themed';

interface Pictures { earned: ImageSource; plain: ImageSource }

/** Drawn by scripts/titles/build.mjs. `plain` is the same picture without its colours. */
const PICTURES: Record<ThemeName, Record<PlayerTitleKey, Pictures>> = {
  dark: {
    debut: {
      earned: require('../../../assets/images/titles/debut-dark.webp'),
      plain: require('../../../assets/images/titles/debut-dark-plain.webp'),
    },
    kaomise: {
      earned: require('../../../assets/images/titles/kaomise-dark.webp'),
      plain: require('../../../assets/images/titles/kaomise-dark-plain.webp'),
    },
    hanamichi: {
      earned: require('../../../assets/images/titles/hanamichi-dark.webp'),
      plain: require('../../../assets/images/titles/hanamichi-dark-plain.webp'),
    },
    tateyakusha: {
      earned: require('../../../assets/images/titles/tateyakusha-dark.webp'),
      plain: require('../../../assets/images/titles/tateyakusha-dark-plain.webp'),
    },
    kanban: {
      earned: require('../../../assets/images/titles/kanban-dark.webp'),
      plain: require('../../../assets/images/titles/kanban-dark-plain.webp'),
    },
    senryo: {
      earned: require('../../../assets/images/titles/senryo-dark.webp'),
      plain: require('../../../assets/images/titles/senryo-dark-plain.webp'),
    },
    manryo: {
      earned: require('../../../assets/images/titles/manryo-dark.webp'),
      plain: require('../../../assets/images/titles/manryo-dark-plain.webp'),
    },
    quartet: {
      earned: require('../../../assets/images/titles/quartet-dark.webp'),
      plain: require('../../../assets/images/titles/quartet-dark-plain.webp'),
    },
    duo: {
      earned: require('../../../assets/images/titles/duo-dark.webp'),
      plain: require('../../../assets/images/titles/duo-dark-plain.webp'),
    },
    circle: {
      earned: require('../../../assets/images/titles/circle-dark.webp'),
      plain: require('../../../assets/images/titles/circle-dark-plain.webp'),
    },
  },
  light: {
    debut: {
      earned: require('../../../assets/images/titles/debut-light.webp'),
      plain: require('../../../assets/images/titles/debut-light-plain.webp'),
    },
    kaomise: {
      earned: require('../../../assets/images/titles/kaomise-light.webp'),
      plain: require('../../../assets/images/titles/kaomise-light-plain.webp'),
    },
    hanamichi: {
      earned: require('../../../assets/images/titles/hanamichi-light.webp'),
      plain: require('../../../assets/images/titles/hanamichi-light-plain.webp'),
    },
    tateyakusha: {
      earned: require('../../../assets/images/titles/tateyakusha-light.webp'),
      plain: require('../../../assets/images/titles/tateyakusha-light-plain.webp'),
    },
    kanban: {
      earned: require('../../../assets/images/titles/kanban-light.webp'),
      plain: require('../../../assets/images/titles/kanban-light-plain.webp'),
    },
    senryo: {
      earned: require('../../../assets/images/titles/senryo-light.webp'),
      plain: require('../../../assets/images/titles/senryo-light-plain.webp'),
    },
    manryo: {
      earned: require('../../../assets/images/titles/manryo-light.webp'),
      plain: require('../../../assets/images/titles/manryo-light-plain.webp'),
    },
    quartet: {
      earned: require('../../../assets/images/titles/quartet-light.webp'),
      plain: require('../../../assets/images/titles/quartet-light-plain.webp'),
    },
    duo: {
      earned: require('../../../assets/images/titles/duo-light.webp'),
      plain: require('../../../assets/images/titles/duo-light-plain.webp'),
    },
    circle: {
      earned: require('../../../assets/images/titles/circle-light.webp'),
      plain: require('../../../assets/images/titles/circle-light-plain.webp'),
    },
  },
};

/** Always shown beside the title's name, so the picture itself is not read out. */
export function TitleIcon({ title, size, plain = false }: { title: PlayerTitleKey; size: number; plain?: boolean }) {
  const { name: theme } = useTheme();
  const { earned, plain: withoutColour } = PICTURES[theme][title];
  return <Image accessible={false} source={plain ? withoutColour : earned} style={{ width: size, height: size }} />;
}
