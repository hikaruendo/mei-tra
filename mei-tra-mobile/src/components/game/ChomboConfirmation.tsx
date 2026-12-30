import { useEffect, useState } from 'react';
import { Modal, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { RoundSettlement, TeamNames } from '@meitra/contracts/game';
import { getChomboClaim, chomboConfirmationKey, createChomboAnnouncement, type ChomboPresentation } from '@meitra/game-client/chombo-confirmation';
import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { t } from '@/i18n';
import { getTeamDisplayName } from '@/lib/team-labels';
import { themedStyles } from '@/theme/themed';

interface Props {
  scope: string;
  phase: string | null;
  settlement?: RoundSettlement | null;
  teamNames?: TeamNames;
  players: readonly { seatId: string; name: string }[];
  canConfirm: boolean;
  disabled?: boolean;
  presentationBlocked?: boolean;
  onConfirm: () => void;
  onCue: (correct: boolean) => void;
  onPresent?: () => void;
  onDismiss?: () => void;
}
const keepOpen = () => undefined;

export function ChomboConfirmation({
  scope,
  phase,
  settlement,
  teamNames,
  players,
  canConfirm,
  disabled,
  presentationBlocked = false,
  onConfirm,
  onCue,
  onPresent = keepOpen,
  onDismiss,
}: Props) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const claim = getChomboClaim(settlement, players);
  const claimDetails = claim ? t('board.result.claimDetails', {
    reporter: claim.reporter ?? t('board.result.unknownPlayer'),
    target: claim.target ?? t('board.result.unknownPlayer'),
    violation: t(`chomboReport.${claim.violationLabelKey}`),
  }) : null;
  const key = chomboConfirmationKey(scope, phase, settlement);
  const [announcement] = useState(createChomboAnnouncement);
  const [presentation, setPresentation] = useState<ChomboPresentation>({ key: null, phase: 'idle' });
  const correct = settlement?.kind === 'chombo-correct';
  useEffect(
    () => announcement.present(key, () => onCue(correct), setPresentation, presentationBlocked),
    [announcement, key, onCue, correct, presentationBlocked],
  );

  const visible = key !== null && presentation.key === key && presentation.phase !== 'idle' && !presentationBlocked;
  const revealing = presentation.phase === 'claim';
  useEffect(() => { if (visible) onPresent(); }, [visible, onPresent]);
  return (
    <Modal transparent animationType="none" visible={visible} onRequestClose={keepOpen} onDismiss={onDismiss}>
      {visible && settlement ? (
        <View style={[styles.backdrop, { paddingTop: Math.max(16, insets.top), paddingBottom: Math.max(16, insets.bottom) }]}>
          <View accessibilityViewIsModal accessibilityLabel={t(revealing ? 'board.result.claimTitle' : 'board.result.confirmationTitle')} style={styles.dialog} testID="chombo-confirmation">
            <ScrollView contentContainerStyle={styles.content}>
              <View accessibilityLiveRegion="polite">
                {revealing ? (
                  <View style={styles.claim} testID="chombo-claim">
                    <Text style={styles.overline} accessibilityElementsHidden importantForAccessibility="no">CHOMBO</Text>
                    <Text style={styles.seal} accessibilityElementsHidden importantForAccessibility="no">!</Text>
                    <Text style={styles.claimTitle}>{t('board.result.claimTitle')}</Text>
                    {claim ? <Text style={styles.claimDetails} testID="chombo-claim-violation">{t(`chomboReport.${claim.violationLabelKey}`)}</Text> : null}
                  </View>
                ) : (
                  <View style={styles.ruling}>
                    {claimDetails ? <Text style={styles.rulingClaim} testID="chombo-claim-details">{claimDetails}</Text> : null}
                    <View style={[styles.verdict, correct ? styles.verdictCorrect : styles.verdictIncorrect]}>
                      <Text style={[styles.verdictMark, correct ? styles.onCorrect : styles.onIncorrect]} accessibilityElementsHidden importantForAccessibility="no">{correct ? '✓' : '✕'}</Text>
                      <Text style={[styles.verdictText, correct ? styles.onCorrect : styles.onIncorrect]} testID="chombo-verdict">{t(correct ? 'board.result.chombo-correct' : 'board.result.chombo-incorrect')}</Text>
                    </View>
                    <View>
                      {settlement.pointsAwarded > 0 ? (
                        <Text style={styles.outcome} testID="round-score-line">
                          {t('board.result.pendingScoreLine', { team: getTeamDisplayName(settlement.awardedTeam, teamNames), gain: settlement.pointsAwarded })}
                        </Text>
                      ) : null}
                      <Text style={styles.outcome} testID="pending-score-notice">{t('board.result.confirmationNotice')}</Text>
                    </View>
                  </View>
                )}
              </View>
              {!revealing && (canConfirm ? (
                <Button disabled={disabled} onPress={onConfirm} sound="forward" testID="confirm-round-results">{t('board.confirmChombo')}</Button>
              ) : (
                <Text style={styles.waiting}>{t('board.waitingForRoundHost')}</Text>
              ))}
            </ScrollView>
          </View>
        </View>
      ) : null}
    </Modal>
  );
}

const useStyles = themedStyles(({ colors }) => StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 16, backgroundColor: colors.modalOverlay },
  dialog: { width: '100%', maxWidth: 560, maxHeight: '100%', borderWidth: 1, borderColor: colors.gold, borderRadius: 16, backgroundColor: colors.panel },
  content: { padding: 12, gap: 16 },
  claim: { alignItems: 'center', justifyContent: 'center', paddingVertical: 24, gap: 12 },
  overline: { color: colors.goldText, fontSize: 11, fontWeight: '800', letterSpacing: 3 },
  seal: { color: colors.goldText, fontSize: 62, fontWeight: '800', lineHeight: 78, textAlign: 'center' },
  claimTitle: { color: colors.goldText, fontSize: 23, fontWeight: '800', textAlign: 'center' },
  ruling: { gap: 16, paddingTop: 8 },
  rulingClaim: { color: colors.text, fontSize: 20, fontWeight: '700', lineHeight: 30, textAlign: 'center' },
  verdict: { alignItems: 'center', gap: 4, paddingVertical: 12, paddingHorizontal: 4, borderRadius: 10 },
  verdictCorrect: { backgroundColor: colors.success },
  verdictIncorrect: { backgroundColor: colors.danger },
  onCorrect: { color: colors.onSuccess },
  onIncorrect: { color: colors.onDanger },
  verdictMark: { fontSize: 28, fontWeight: '800', lineHeight: 34 },
  verdictText: { fontSize: 20, fontWeight: '800', lineHeight: 28, textAlign: 'center' },
  outcome: { color: colors.textMuted, fontSize: 14, lineHeight: 22, textAlign: 'center' },
  claimDetails: { color: colors.text, fontSize: 16, lineHeight: 24, textAlign: 'center', flexShrink: 1 },
  waiting: { color: colors.textMuted, fontSize: 14, textAlign: 'center' },
}));
