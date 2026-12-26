import type { PropsWithChildren, ReactNode, Ref } from 'react';
import { ScrollView, StyleSheet, View, type ScrollViewInstance, type ScrollViewProps } from 'react-native';

import { CardBackFrame, ClothBand } from './Motifs';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { useKeyboardVisible } from '@/hooks/useKeyboardVisible';
import { t } from '@/i18n';
import { themedStyles } from '@/theme/themed';

interface MenuFrameProps extends PropsWithChildren {
  title: string;
  onBack: () => void;
  /** Between the title and the framed panel; it does not scroll. */
  header?: ReactNode;
  /** Gives the Back button's room to the panel while the keyboard is up. */
  hideBackWithKeyboard?: boolean;
}

interface MenuScaffoldProps extends Omit<MenuFrameProps, 'hideBackWithKeyboard'> {
  scrollProps?: ScrollViewProps;
  scrollRef?: Ref<ScrollViewInstance>;
}

/** Title over a strip of cloth, one framed panel, and a Back button at the bottom. */
export function MenuFrame({ children, title, onBack, header, hideBackWithKeyboard = false }: MenuFrameProps) {
  const styles = useStyles();
  const keyboardVisible = useKeyboardVisible();
  return (
    <Screen>
      <View style={styles.page}>
        <View style={styles.titlePlate}>
          <Text accessibilityRole="header" numberOfLines={2} style={styles.title}>
            {title}
          </Text>
        </View>
        <ClothBand />
        <View style={styles.column}>
          {header}
          <View style={styles.panel}>
            {children}
            <CardBackFrame />
          </View>
          {hideBackWithKeyboard && keyboardVisible ? null : (
            <View style={styles.footer}>
              <Button accessibilityLabel={t('settings.back')} onPress={onBack} sound="back" style={styles.back} variant="secondary">
                {t('settings.back')}
              </Button>
            </View>
          )}
        </View>
      </View>
    </Screen>
  );
}

/** The menu frame around one scrolling page. */
export function MenuScaffold({ children, scrollProps, scrollRef, ...frame }: MenuScaffoldProps) {
  const styles = useStyles();
  return (
    <MenuFrame {...frame}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        ref={scrollRef}
        {...scrollProps}
        contentContainerStyle={styles.scrollContent}
      >
        {children}
      </ScrollView>
    </MenuFrame>
  );
}

const useStyles = themedStyles(({ palette }) => StyleSheet.create({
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
}));
