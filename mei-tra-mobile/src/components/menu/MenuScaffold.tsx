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

interface FramedPageProps extends PropsWithChildren {
  title: string;
  /** One quiet line under the title. */
  note?: string;
  /** A small button at the right of the title. */
  action?: ReactNode;
  header?: ReactNode;
  footer?: ReactNode;
  /** Ends the panel with its content, so the footer follows right below instead of at the screen's bottom. */
  fitContent?: boolean;
}

/** Title over a strip of cloth and one framed panel. The caller supplies the Screen. */
export function FramedPage({ children, title, note, action, header, footer, fitContent = false }: FramedPageProps) {
  const styles = useStyles();
  return (
    <View style={styles.page}>
      <View style={[styles.titlePlate, action ? styles.titleRow : null]}>
        <View style={action ? styles.titleText : null}>
          <Text accessibilityRole="header" numberOfLines={2} style={[styles.title, action ? styles.titleStart : null]}>
            {title}
          </Text>
          {note ? <Text style={[styles.note, action ? styles.titleStart : null]}>{note}</Text> : null}
        </View>
        {action}
      </View>
      <ClothBand />
      <View style={styles.column}>
        {header}
        <View style={[styles.panel, fitContent ? styles.panelFit : styles.panelFill]}>
          {children}
          <CardBackFrame />
        </View>
        {footer}
      </View>
    </View>
  );
}

/** The framed page of a menu screen, with a Back button at the bottom. */
export function MenuFrame({ children, title, onBack, header, hideBackWithKeyboard = false }: MenuFrameProps) {
  const styles = useStyles();
  const keyboardVisible = useKeyboardVisible();
  return (
    <Screen>
      <FramedPage
        footer={hideBackWithKeyboard && keyboardVisible ? null : (
          <View style={styles.footer}>
            <Button accessibilityLabel={t('settings.back')} onPress={onBack} sound="back" style={styles.back} variant="secondary">
              {t('settings.back')}
            </Button>
          </View>
        )}
        header={header}
        title={title}
      >
        {children}
      </FramedPage>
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
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  titleText: { flex: 1, minWidth: 0 },
  titleStart: { textAlign: 'left' },
  title: {
    color: palette.text.primary,
    fontSize: 21,
    fontWeight: '800',
    textAlign: 'center',
  },
  note: {
    marginTop: 2,
    color: palette.text.secondary,
    fontSize: 13,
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
    minHeight: 0,
    borderWidth: 1.5,
    borderColor: palette.accent.base,
    borderRadius: 14,
    backgroundColor: palette.surface.raised,
    overflow: 'hidden',
  },
  panelFill: { flex: 1 },
  // No `flex` here: on iOS and Android it makes the basis 0 even over flexBasis 'auto', and the panel collapses.
  panelFit: { flexShrink: 1 },
  scrollContent: {
    flexGrow: 1,
    gap: 22,
    paddingHorizontal: 16,
    paddingVertical: 24,
  },
  footer: { alignItems: 'center', paddingBottom: 10 },
  back: { minWidth: 160 },
}));
