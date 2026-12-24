import { StyleSheet, View } from 'react-native';

import { MenuGate } from '@/components/menu/MenuGate';
import { MenuScaffold } from '@/components/menu/MenuScaffold';
import { FrameCorners } from '@/components/menu/Ornaments';
import { PlannedNotice } from '@/components/menu/PlannedNotice';
import { t } from '@/i18n';
import { palette } from '@/theme/palette';

const EMPTY_FRAMES = 6;

export default function CollectionScreen() {
  return (
    <MenuGate>
      {(_user, goHome) => (
        <MenuScaffold onBack={goHome} title={t('menu.collection')} tone="ember">
          <PlannedNotice>{t('menu.collectionPlanned')}</PlannedNotice>
          <View
            accessibilityElementsHidden
            aria-hidden
            importantForAccessibility="no-hide-descendants"
            style={styles.wall}
          >
            {Array.from({ length: EMPTY_FRAMES }, (_, index) => (
              <View key={index} style={styles.frame}>
                <FrameCorners size={20} />
              </View>
            ))}
          </View>
        </MenuScaffold>
      )}
    </MenuGate>
  );
}

const styles = StyleSheet.create({
  wall: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 16 },
  frame: {
    width: '28%',
    minWidth: 80,
    aspectRatio: 0.74,
    borderWidth: 4,
    borderColor: palette.menu.frameDim,
    borderRadius: 4,
    backgroundColor: palette.menu.plate[0],
  },
});
