import type { PropsWithChildren, ReactNode, Ref } from 'react';
import { ScrollView, StyleSheet, View, type ScrollViewInstance, type ScrollViewProps } from 'react-native';

import { CardBackFrame, ClothBand } from './Motifs';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { t } from '@/i18n';
import { palette } from '@/theme/palette';

interface MenuScaffoldProps extends PropsWithChildren {
  title: string;
  onBack: () => void;
  /** Between the title and the framed panel; it does not scroll. */
  header?: ReactNode;
  /** Above everything, outside the panel (toasts, chat overlay). */
  overlay?: ReactNode;
  /** Hides the page from screen readers while an overlay covers it. */
  hidden?: boolean;
  scrollProps?: ScrollViewProps;
  scrollRef?: Ref<ScrollViewInstance>;
}

/** Title over a strip of cloth, one framed scrolling panel, and a Back button at the bottom. */
export function MenuScaffold({
  children,
  title,
  onBack,
  header,
  overlay,
  hidden = false,
  scrollProps,
  scrollRef,
}: MenuScaffoldProps) {
  return (
    <Screen>
      <View
        accessibilityElementsHidden={hidden}
        aria-hidden={hidden}
        importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}
        style={styles.page}
      >
        <View style={styles.titlePlate}>
          <Text accessibilityRole="header" numberOfLines={2} style={styles.title}>
            {title}
          </Text>
        </View>
        <ClothBand />
        <View style={styles.column}>
          {header}
          <View style={styles.panel}>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              ref={scrollRef}
              {...scrollProps}
              contentContainerStyle={styles.scrollContent}
            >
              {children}
            </ScrollView>
            <CardBackFrame />
          </View>
          <View style={styles.footer}>
            <Button accessibilityLabel={t('settings.back')} onPress={onBack} style={styles.back} variant="secondary">
              {t('settings.back')}
            </Button>
          </View>
        </View>
      </View>
      {overlay}
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  titlePlate: {
    minHeight: 56,
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingVertical: 8,
    backgroundColor: palette.surface.raised,
  },
  title: {
    color: palette.text.primary,
    fontSize: 21,
    fontWeight: '800',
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
    borderWidth: 1.5,
    borderColor: palette.accent.base,
    borderRadius: 14,
    backgroundColor: palette.surface.raised,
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
