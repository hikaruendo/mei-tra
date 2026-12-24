import type { PropsWithChildren, ReactNode, Ref } from 'react';
import { Platform, ScrollView, StyleSheet, View, type ScrollViewInstance, type ScrollViewProps } from 'react-native';

import { GradientFill } from './GradientFill';
import { MenuBackdrop, type MenuTone } from './MenuBackdrop';
import { MenuSurfaceContext } from './MenuSurfaceContext';
import { FrameCorners } from './Ornaments';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { t } from '@/i18n';
import { palette } from '@/theme/palette';

export const MENU_DISPLAY_FONT = Platform.select({
  ios: 'HiraMinProN-W6',
  android: 'serif',
  default: '"Hiragino Mincho ProN", "Noto Serif CJK JP", "Noto Serif JP", serif',
});

interface MenuScaffoldProps extends PropsWithChildren {
  title: string;
  onBack: () => void;
  /** Between the title and the framed panel; it does not scroll. */
  header?: ReactNode;
  /** Above everything, outside the panel (toasts, chat overlay). */
  overlay?: ReactNode;
  /** Hides the page from screen readers while an overlay covers it. */
  hidden?: boolean;
  tone?: MenuTone;
  scrollProps?: ScrollViewProps;
  scrollRef?: Ref<ScrollViewInstance>;
}

/** Title plate, gilt-framed scrolling panel, and a Back button at the bottom. */
export function MenuScaffold({
  children,
  title,
  onBack,
  header,
  overlay,
  hidden = false,
  tone,
  scrollProps,
  scrollRef,
}: MenuScaffoldProps) {
  return (
    <Screen backdrop={<MenuBackdrop tone={tone} />}>
      <MenuSurfaceContext.Provider value={true}>
        <View
          accessibilityElementsHidden={hidden}
          aria-hidden={hidden}
          importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}
          style={styles.page}
        >
          <View style={styles.titlePlate}>
            <GradientFill stops={palette.menu.plate} />
            <Text accessibilityRole="header" numberOfLines={2} style={styles.title}>
              {title}
            </Text>
          </View>
          <View style={styles.column}>
            {header}
            <View style={styles.panel}>
              <GradientFill stops={palette.menu.inset} />
              <ScrollView
                keyboardShouldPersistTaps="handled"
                ref={scrollRef}
                {...scrollProps}
                contentContainerStyle={styles.scrollContent}
              >
                {children}
              </ScrollView>
              <FrameCorners />
            </View>
            <View style={styles.footer}>
              <Button accessibilityLabel={t('settings.back')} onPress={onBack} style={styles.back}>
                {t('settings.back')}
              </Button>
            </View>
          </View>
        </View>
        {overlay}
      </MenuSurfaceContext.Provider>
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  titlePlate: {
    minHeight: 60,
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingVertical: 8,
    borderBottomWidth: 2,
    borderBottomColor: palette.menu.frame,
    overflow: 'hidden',
  },
  title: {
    color: palette.menu.title,
    fontFamily: MENU_DISPLAY_FONT,
    fontSize: 24,
    fontWeight: '700',
    letterSpacing: 3,
    textAlign: 'center',
  },
  column: {
    flex: 1,
    width: '100%',
    maxWidth: 680,
    alignSelf: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingTop: 12,
  },
  panel: {
    flex: 1,
    minHeight: 0,
    borderWidth: 2,
    borderColor: palette.menu.frame,
    borderRadius: 8,
    overflow: 'hidden',
  },
  scrollContent: {
    flexGrow: 1,
    gap: 22,
    paddingHorizontal: 16,
    paddingVertical: 24,
  },
  footer: { alignItems: 'center', paddingBottom: 10 },
  back: { minWidth: 160 },
});
