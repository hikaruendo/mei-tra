import { Text } from '@/components/ui/Text';
import type { GameHistoryReplayRoundContract } from '@meitra/contracts/game-history';
import type { ListedReplayRound } from '@meitra/game-client/replay-rounds';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { PlayingCard } from './PlayingCard';
import { themedStyles } from '@/theme/themed';
import { t } from '@/i18n';
import { replayRoundLabel } from '@/lib/game-log-rows';

export function GameHistoryHands({
  rounds,
}: {
  rounds: ListedReplayRound<GameHistoryReplayRoundContract>[];
}) {
  const styles = useStyles();
  const [expanded, setExpanded] = useState<string | null>(
    () => rounds[0]?.key ?? null,
  );
  return (
    <View style={styles.rounds} testID="game-history-all-hands">
      <Text style={styles.title}>{t('gameLog.allStartingHands')}</Text>
      {rounds.map(({ round, key, matchNumber }) => {
        const open = expanded === key;
        return (
          <View key={key} style={styles.round}>
            <Pressable
              testID={`game-history-hand-round-${key}`}
              accessibilityRole="button"
              accessibilityState={{ expanded: open }}
              onPress={() => setExpanded(open ? null : key)}
              style={styles.roundHeading}
            >
              <Text style={styles.title}>
                {replayRoundLabel(round.roundNumber, matchNumber)}
              </Text>
              <Text style={styles.expand}>{open ? '−' : '+'}</Text>
            </Pressable>
            {open &&
              round.handSnapshots?.map((snapshot) => (
                <View key={snapshot.eventId} style={styles.snapshot}>
                  {snapshot.redealt && (
                    <Text style={styles.redeal}>
                      {t('gameLog.allRedealtHands')}
                    </Text>
                  )}
                  {snapshot.hands.map((player, index) => (
                    <View key={player.seatId} style={styles.player}>
                      <View style={styles.playerHeading}>
                        <Text style={styles.name}>
                          {player.playerName
                            ? `${index + 1}. ${player.playerName}`
                            : t('gameLog.playerNumber', { number: index + 1 })}
                        </Text>
                        <Text style={styles.count}>
                          {t('gameLog.handCardCount', {
                            count: player.cards.length,
                          })}
                        </Text>
                      </View>
                      <View style={styles.cards}>
                        {Array.from(
                          { length: Math.ceil(player.cards.length / 5) },
                          (_, row) => (
                            <View style={styles.cardRow} key={row}>
                              {player.cards
                                .slice(row * 5, row * 5 + 5)
                                .map((card, i) => (
                                  <PlayingCard
                                    key={`${card}-${i}`}
                                    card={card}
                                    width={40}
                                  />
                                ))}
                            </View>
                          ),
                        )}
                      </View>
                    </View>
                  ))}
                </View>
              ))}
          </View>
        );
      })}
    </View>
  );
}
const useStyles = themedStyles(({ colors }) => StyleSheet.create({
  rounds: { gap: 12 },
  title: { color: colors.text, fontSize: 16, fontWeight: '700' },
  round: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    overflow: 'hidden',
  },
  roundHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    padding: 14,
    minHeight: 48,
    backgroundColor: colors.panelStrong,
  },
  expand: { color: colors.goldText, fontSize: 22 },
  snapshot: { gap: 12, padding: 12 },
  redeal: { color: colors.goldText, fontSize: 14, fontWeight: '700' },
  player: { gap: 10 },
  playerHeading: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: 10,
  },
  name: { flex: 1, color: colors.text, fontSize: 14, fontWeight: '700' },
  count: { color: colors.textMuted, fontSize: 12, flexShrink: 0 },
  cards: { gap: 6 },
  cardRow: { flexDirection: 'row', gap: 6 },
}));
