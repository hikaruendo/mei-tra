import { Text } from '@/components/ui/Text';
import type {
  BlowActionContract,
  BlowDeclarationContract,
  TrumpType,
} from '@meitra/contracts/game';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { PropsWithChildren } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { SuitMarks } from '@/components/game/SuitMarks';
import { Button } from '@/components/ui/Button';
import { LiquidGlassSurface } from '@/components/ui/LiquidGlassSurface';
import { ModalSheet } from '@/components/ui/ModalSheet';
import { trumpLabel } from '@/lib/trump-labels';
import { themedStyles } from '@/theme/themed';
import {
  BLOW_MAX_PAIRS,
  BLOW_TRUMP_ORDER,
  getValidBlowPairValues,
} from '@meitra/game-client/blow';
import type { MobilePlayer } from '@/types/game';
import { t } from '@/i18n';

const declarationLabel = (declaration: BlowDeclarationContract | null) => {
  if (!declaration) return t('blow.noDeclaration');
  return t('blow.declarationSummary', {
    trump: trumpLabel(declaration.trumpType),
    pairs: declaration.numberOfPairs,
  });
};

interface BlowControlsProps {
  players: MobilePlayer[];
  currentTurn: string | null;
  currentSeatId: string | null;
  highest: BlowDeclarationContract | null;
  actionHistory: BlowActionContract[];
  onDeclare: (trump: TrumpType, pairs: number) => void;
  onPass: () => void;
  actionsDisabled?: boolean;
  compact?: boolean;
}

export function BlowControls({
  players,
  currentTurn,
  currentSeatId,
  highest,
  actionHistory,
  onDeclare,
  onPass,
  actionsDisabled = false,
  compact = false,
}: BlowControlsProps) {
  const styles = useStyles();
  const [showHistory, setShowHistory] = useState(false);
  const [selectedTrump, setSelectedTrump] = useState<TrumpType | null>(null);
  const [selectedPairs, setSelectedPairs] = useState<number | null>(null);
  const [pendingAction, setPendingAction] = useState<'declare' | 'pass' | null>(
    null,
  );
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isMyTurn = currentTurn === currentSeatId;
  const turnName =
    players.find((player) => player.seatId === currentTurn)?.name ?? '—';

  useEffect(() => {
    if (actionHistory.length === 0) setShowHistory(false);
  }, [actionHistory.length]);

  const validPairs = useMemo(
    () => getValidBlowPairValues(highest, selectedTrump),
    [highest, selectedTrump],
  );

  useEffect(() => {
    if (selectedPairs && !validPairs.includes(selectedPairs)) {
      setSelectedPairs(null);
    }
  }, [selectedPairs, validPairs]);

  useEffect(() => {
    setPendingAction(null);
    if (actionsDisabled) {
      setSelectedTrump(null);
      setSelectedPairs(null);
    }
  }, [actionsDisabled, currentTurn, highest]);

  useEffect(
    () => () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    },
    [],
  );

  const markPending = (action: 'declare' | 'pass') => {
    setPendingAction(action);
    timeoutRef.current = setTimeout(() => setPendingAction(null), 1800);
  };

  return (
    <LiquidGlassSurface
      fallbackStyle={styles.containerFallback}
      style={[styles.container, compact && styles.compactContainer]}
      testID="blow-controls-surface"
    >
      <View style={styles.headingRow}>
        <Text
          numberOfLines={compact ? 1 : undefined}
          style={[styles.turn, compact && styles.compactTurn]}
        >
          {t('blow.currentTurn', { name: turnName })}
          {isMyTurn ? t('blow.youSuffix') : ''}
        </Text>
        {compact && actionHistory.length > 0 ? (
          <Button
            testID="blow-history-trigger"
            variant="ghost"
            onPress={() => setShowHistory(true)}
            style={styles.compactHistoryButton}
            labelStyle={styles.compactLabel}
          >
            {t('blow.history')} ({actionHistory.length})
          </Button>
        ) : null}
      </View>
      {!compact ? (
        <Text style={styles.highest}>
          <SuitMarks>{t('blow.highest', { label: declarationLabel(highest) })}</SuitMarks>
        </Text>
      ) : null}

      {!compact ? (
        <Text style={styles.label}>{t('blow.selectTrump')}</Text>
      ) : null}
      <View
        testID="blow-trump-options"
        style={[styles.trumpOptions, compact && styles.compactOptions]}
      >
        {BLOW_TRUMP_ORDER.map((trump) => (
          <Button
            key={trump}
            testID={`blow-trump-${trump}`}
            accessibilityLabel={
              compact ? `${t('blow.selectTrump')}: ${trumpLabel(trump)}` : undefined
            }
            hitSlop={compact ? 4 : undefined}
            labelStyle={compact ? styles.compactLabel : undefined}
            variant={selectedTrump === trump ? 'primary' : 'ghost'}
            disabled={actionsDisabled || !isMyTurn || Boolean(pendingAction)}
            onPress={() => setSelectedTrump(trump)}
            style={compact ? styles.compactOptionButton : styles.optionButton}
          >
            {selectedTrump === trump ? trumpLabel(trump) : <SuitMarks>{trumpLabel(trump)}</SuitMarks>}
          </Button>
        ))}
      </View>

      {!compact ? (
        <Text style={styles.label}>{t('blow.selectPairs')}</Text>
      ) : null}
      <ScrollView
        horizontal
        style={compact ? styles.compactPairScroll : undefined}
        contentContainerStyle={styles.options}
        showsHorizontalScrollIndicator={false}
      >
        {validPairs.map((pair) => (
          <Button
            key={pair}
            hitSlop={compact ? 4 : undefined}
            labelStyle={compact ? styles.compactLabel : undefined}
            testID={`blow-pairs-${pair}`}
            variant={selectedPairs === pair ? 'primary' : 'ghost'}
            disabled={actionsDisabled || !isMyTurn || Boolean(pendingAction)}
            onPress={() => setSelectedPairs(pair)}
            style={compact ? styles.compactPairButton : styles.pairButton}
          >
            {pair === BLOW_MAX_PAIRS ? t('blow.slami') : pair}
          </Button>
        ))}
      </ScrollView>

      <View style={styles.actions}>
        <Button
          testID="blow-declare"
          sound="forward"
          hitSlop={compact ? 4 : undefined}
          labelStyle={compact ? styles.compactActionLabel : undefined}
          disabled={
            !isMyTurn ||
            actionsDisabled ||
            Boolean(pendingAction) ||
            !selectedTrump ||
            !selectedPairs
          }
          loading={pendingAction === 'declare'}
          onPress={() => {
            if (!selectedTrump || !selectedPairs) return;
            markPending('declare');
            onDeclare(selectedTrump, selectedPairs);
            setSelectedTrump(null);
            setSelectedPairs(null);
          }}
          style={compact ? styles.compactAction : styles.action}
        >
          {t('blow.declare')}
        </Button>
        <Button
          testID="blow-pass"
          hitSlop={compact ? 4 : undefined}
          labelStyle={compact ? styles.compactActionLabel : undefined}
          variant="secondary"
          disabled={actionsDisabled || !isMyTurn || Boolean(pendingAction)}
          loading={pendingAction === 'pass'}
          onPress={() => {
            markPending('pass');
            onPass();
          }}
          style={compact ? styles.compactAction : styles.action}
        >
          {t('blow.pass')}
        </Button>
      </View>

      {actionHistory.length > 0 ? (
        <HistorySection
          compact={compact}
          visible={showHistory}
          onClose={() => setShowHistory(false)}
        >
          {compact ? null : (
            <Text style={styles.historyLabel}>{t('blow.history')}</Text>
          )}
          <View testID="blow-history">
            {actionHistory.map((action, index) => {
              const name =
                players.find((p) => p.seatId === action.seatId)?.name ?? '—';
              const isHighest =
                action.type === 'declare' &&
                highest?.seatId === action.seatId &&
                highest?.trumpType === action.trumpType &&
                highest?.numberOfPairs === action.numberOfPairs;
              return (
                <View
                  key={index}
                  testID="blow-history-entry"
                  style={[
                    styles.historyEntry,
                    compact && styles.compactHistoryEntry,
                    isHighest && styles.historyEntryHighest,
                  ]}
                >
                  <Text
                    numberOfLines={compact ? 1 : undefined}
                    style={[
                      styles.historyName,
                      compact && styles.compactHistoryText,
                    ]}
                  >
                    {name}
                  </Text>
                  <Text
                    style={[
                      styles.historyAction,
                      compact && styles.compactHistoryText,
                      action.type === 'pass' && styles.historyPass,
                    ]}
                  >
                    <SuitMarks>
                      {action.type === 'pass'
                        ? t('blow.pass')
                        : t('blow.historyEntry', {
                            trump: trumpLabel(action.trumpType),
                            pairs: action.numberOfPairs ?? 0,
                          })}
                    </SuitMarks>
                  </Text>
                </View>
              );
            })}
          </View>
        </HistorySection>
      ) : null}
    </LiquidGlassSurface>
  );
}

function HistorySection({
  children,
  compact,
  visible,
  onClose,
}: PropsWithChildren<{
  compact: boolean;
  visible: boolean;
  onClose: () => void;
}>) {
  const styles = useStyles();
  if (!compact) return <View style={styles.historySection}>{children}</View>;
  return (
    <ModalSheet
      title={t('blow.history')}
      visible={visible}
      onClose={onClose}
      closeLabel={t('board.close')}
      contentStyle={styles.historySheetContent}
      testID="blow-history-sheet"
    >
      <ScrollView>{children}</ScrollView>
    </ModalSheet>
  );
}

const useStyles = themedStyles(({ colors }) => StyleSheet.create({
  compactContainer: {
    gap: 8,
    padding: 12,
    width: '100%',
  },
  headingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  compactTurn: {
    flex: 1,
    minWidth: 0,
    fontSize: 13,
    lineHeight: 18,
  },
  compactOptions: {
    flexWrap: 'wrap',
    gap: 8,
  },
  compactOptionButton: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: '30%',
    minWidth: 0,
    minHeight: 44,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  compactPairButton: {
    minWidth: 44,
    minHeight: 44,
    paddingHorizontal: 4,
  },
  compactPairScroll: {
    flexGrow: 0,
    minHeight: 44,
  },
  compactLabel: {
    fontSize: 13,
    lineHeight: 18,
  },
  compactActionLabel: {
    fontSize: 16,
    lineHeight: 22,
  },
  compactAction: {
    flex: 1,
    minHeight: 48,
  },
  compactHistoryButton: {
    minHeight: 36,
    paddingHorizontal: 8,
  },
  container: {
    gap: 8,
    padding: 12,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.border,
  },
  containerFallback: {
    backgroundColor: colors.panel,
  },
  turn: {
    color: colors.text,
    fontSize: 17,
    fontWeight: '800',
  },
  highest: {
    color: colors.goldText,
    fontSize: 15,
    fontWeight: '700',
  },
  label: {
    color: colors.textMuted,
    fontSize: 14,
  },
  options: {
    gap: 8,
  },
  trumpOptions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  optionButton: {
    width: '30%',
    minHeight: 44,
    paddingHorizontal: 12,
  },
  pairButton: {
    minWidth: 48,
    minHeight: 44,
    paddingHorizontal: 10,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
  },
  action: {
    flex: 1,
  },
  historySection: {
    gap: 6,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 10,
  },
  historyLabel: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: '700',
  },
  historyEntry: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 5,
    paddingHorizontal: 8,
    borderRadius: 6,
  },
  historySheetContent: {
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 16,
  },
  compactHistoryEntry: {
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  compactHistoryText: {
    fontSize: 16,
  },
  historyEntryHighest: {
    borderWidth: 1,
    borderColor: colors.gold,
    backgroundColor: colors.backgroundElevated,
  },
  historyName: {
    flexShrink: 1,
    color: colors.text,
    fontSize: 13,
    fontWeight: '700',
  },
  historyAction: {
    flexShrink: 0,
    maxWidth: '70%',
    color: colors.goldText,
    fontSize: 13,
    fontWeight: '700',
  },
  historyPass: {
    color: colors.text,
  },
}));
