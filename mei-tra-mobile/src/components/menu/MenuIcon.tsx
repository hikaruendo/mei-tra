import { Image } from 'expo-image';

import { useTheme } from '@/theme/themed';

/** Drawn by scripts/menu-icons/build.mjs, in the manner of the garden behind the home. */
const PICTURES = {
  dark: {
    ranking: require('../../../assets/images/menu/ranking-dark.webp'),
    records: require('../../../assets/images/menu/records-dark.webp'),
    rules: require('../../../assets/images/menu/rules-dark.webp'),
    chat: require('../../../assets/images/menu/chat-dark.webp'),
    options: require('../../../assets/images/menu/options-dark.webp'),
  },
  light: {
    ranking: require('../../../assets/images/menu/ranking-light.webp'),
    records: require('../../../assets/images/menu/records-light.webp'),
    rules: require('../../../assets/images/menu/rules-light.webp'),
    chat: require('../../../assets/images/menu/chat-light.webp'),
    options: require('../../../assets/images/menu/options-light.webp'),
  },
};

export function MenuIcon({ name, size }: { name: keyof typeof PICTURES.dark; size: number }) {
  const { name: theme } = useTheme();
  return <Image accessible={false} source={PICTURES[theme][name]} style={{ width: size, height: size }} />;
}
