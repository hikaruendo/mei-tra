import { Text } from '@/components/ui/Text';
import {
  GAME_RESULT_REVEAL_MS,
  getGameResultRevealTeam,
  type GameResultSnapshot,
} from "@meitra/game-client/game-result";
import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from "react-native-safe-area-context";

import { Button } from "@/components/ui/Button";
import { LiquidGlassSurface } from "@/components/ui/LiquidGlassSurface";
import { NewTitles } from "@/components/titles/NewTitles";
import type { PlayerTitlesState } from "@/hooks/usePlayerTitles";
import { t } from "@/i18n";
import { getTeamDisplayName } from "@/lib/team-labels";
import { themedStyles } from '@/theme/themed';

interface Props {
  result: GameResultSnapshot;
  onClose: () => void;
  onRegister?: () => void;
  onRematch?: () => Promise<boolean>;
  onPrepareRematch?: () => Promise<boolean>;
  waitingForHost?: boolean;
  showTableBackdrop?: boolean;
  /** 登録済みの、対局した人だけに渡す。 */
  playerTitles?: PlayerTitlesState;
}

const SUITS = ["♠", "♥", "♦", "♣"];

export function GameResultExperience({
  result,
  onClose,
  onRegister,
  onRematch,
  onPrepareRematch,
  waitingForHost,
  showTableBackdrop = false,
  playerTitles,
}: Props) {
  const styles = useStyles();
  const [revealing, setRevealing] = useState(true);
  const [starting, setStarting] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [startFailed, setStartFailed] = useState(false);
  const startingRef = useRef(false);
  const rematch = async (action = onRematch, prepare = false) => {
    if (!action || startingRef.current) return;
    startingRef.current = true;
    setStarting(true);
    setPreparing(prepare);
    setStartFailed(false);
    try {
      if (!(await action())) setStartFailed(true);
    } catch {
      setStartFailed(true);
    } finally {
      startingRef.current = false;
      setStarting(false);
    }
  };
  const progress = useRef(new Animated.Value(0)).current;
  const winner = result.teams[0];
  const winnerName = getTeamDisplayName(winner.team, result.teamNames);
  const revealName = getTeamDisplayName(getGameResultRevealTeam(result).team, result.teamNames);

  useEffect(() => {
    let mounted = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduced) => {
      if (!mounted || reduced) {
        if (mounted) setRevealing(false);
        return;
      }
      Animated.timing(progress, {
        toValue: 1,
        duration: GAME_RESULT_REVEAL_MS,
        useNativeDriver: true,
      }).start();
      timer = setTimeout(() => setRevealing(false), GAME_RESULT_REVEAL_MS);
    });
    return () => {
      mounted = false;
      if (timer) clearTimeout(timer);
      progress.stopAnimation();
    };
  }, [progress, result.token]);

  const headline =
    result.viewerRole === "winner"
      ? t("result.victory")
      : result.viewerRole === "loser"
        ? t("result.defeat")
        : t("result.spectatorVictory", { team: winnerName });

  return (
    <Modal
      visible
      transparent
      statusBarTranslucent
      animationType="none"
      onRequestClose={
        revealing
          ? () => setRevealing(false)
          : () => {
              if (!startingRef.current) onClose();
            }
      }
    >
      <SafeAreaView
        accessibilityViewIsModal
        testID="game-result-overlay"
        style={[
          styles.overlay,
          revealing
            ? styles.revealOverlay
            : showTableBackdrop
              ? styles.resultOverlay
              : styles.resultOverlayOpaque,
        ]}
      >
        {revealing ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("result.tapToSkip")}
            onPress={() => setRevealing(false)}
            style={styles.revealPressable}
          >
            {SUITS.map((suit, index) => (
              <Animated.Text
                key={suit}
                style={[
                  styles.suit,
                  {
                    opacity: progress.interpolate({
                      inputRange: [0, 0.15, 0.75, 1],
                      outputRange: [0, 0.8, 0.55, 0],
                    }),
                    transform: [
                      { rotate: `${index * 90}deg` },
                      {
                        translateX: progress.interpolate({
                          inputRange: [0, 1],
                          outputRange: [12, 150],
                        }),
                      },
                      { rotate: `${index * -90}deg` },
                    ],
                  },
                ]}
              >
                {suit}
              </Animated.Text>
            ))}
            <Animated.View
              style={[
                styles.reveal,
                result.viewerRole === "loser" && styles.revealLoser,
                {
                  opacity: progress.interpolate({
                    inputRange: [0, 0.16, 1],
                    outputRange: [0, 1, 1],
                  }),
                  transform: [
                    {
                      scale: progress.interpolate({
                        inputRange: [0, 0.3, 1],
                        outputRange: [0.72, 1, 1],
                      }),
                    },
                  ],
                },
              ]}
            >
              <Text style={styles.crownSuit}>♠</Text>
              <Text
                adjustsFontSizeToFit
                numberOfLines={2}
                style={styles.revealTitle}
              >
                {headline}
              </Text>
              <Text style={styles.revealTeam}>{revealName}</Text>
              <Text style={styles.skip}>{t("result.tapToSkip")}</Text>
            </Animated.View>
          </Pressable>
        ) : (
          <View style={styles.resultFrame}>
            <ScrollView
              contentContainerStyle={styles.panel}
              style={styles.panelScroll}
            >
              <Text style={styles.kicker}>{t("result.kicker")}</Text>
              <Text style={styles.title}>{t("result.finalResult")}</Text>
              <Text style={styles.headline}>{headline}</Text>
              {result.teams.map((team, index) => (
                <View
                  key={team.team}
                  style={[styles.team, index === 0 && styles.champion]}
                >
                  <View style={styles.teamHeading}>
                    <View style={styles.teamNameWrap}>
                      {index === 0 ? (
                        <Text style={styles.badge}>
                          {t("result.winnerBadge")}
                        </Text>
                      ) : null}
                      <Text style={styles.teamName}>
                        {getTeamDisplayName(team.team, result.teamNames)}
                      </Text>
                    </View>
                    <Text style={styles.score}>
                      {t("result.points", { score: team.total })}
                    </Text>
                  </View>
                  <View style={styles.members}>
                    {team.members.map((member) => (
                      <View key={member.seatId} style={styles.member}>
                        <Text style={styles.initial}>{member.initial}</Text>
                        <Text numberOfLines={1} style={styles.memberName}>
                          {member.name}
                          {member.isCOM ? ` ${t("result.com")}` : ""}
                        </Text>
                      </View>
                    ))}
                  </View>
                </View>
              ))}
              {playerTitles ? <NewTitles state={playerTitles} /> : null}
              {onRegister ? (
                <View style={styles.guestBox}>
                  <Text style={styles.guestText}>{t("board.guestPrompt")}</Text>
                </View>
              ) : null}
            </ScrollView>
            <LiquidGlassSurface
              fallbackStyle={styles.actionBarFallback}
              style={styles.actionBar}
              testID="result-action-bar"
              tone="accent"
            >
              {onRegister ? (
                <Button
                  onPress={onRegister}
                  disabled={starting}
                  sound="forward"
                  testID="result-register"
                  variant="ghost"
                >
                  {t("board.registerAccount")}
                </Button>
              ) : null}
              {onRematch ? (
                <Button
                  onPress={() => {
                    void rematch();
                  }}
                  loading={starting}
                  sound="forward"
                  testID="result-rematch"
                >
                  {t("result.rematch")}
                </Button>
              ) : null}
              {onPrepareRematch ? (
                <Button
                  sound="forward"
                  testID="prepare-rematch"
                  variant="secondary"
                  disabled={starting}
                  onPress={() => { void rematch(onPrepareRematch, true); }}
                >
                  {t(preparing && starting ? "result.preparingRematch" : "result.prepareRematch")}
                </Button>
              ) : null}
              {waitingForHost ? (
                <Text style={styles.guestText} accessibilityLiveRegion="polite">
                  {t("result.waitingForHost")}
                </Text>
              ) : null}
              {startFailed ? (
                <Text style={styles.guestText} accessibilityRole="alert">
                  {t("result.rematchFailed")}
                </Text>
              ) : null}
              <Button
                onPress={onClose}
                disabled={starting}
                sound="back"
                testID="result-close"
                variant="secondary"
              >
                {t("result.toRooms")}
              </Button>
            </LiquidGlassSurface>
          </View>
        )}
      </SafeAreaView>
    </Modal>
  );
}

const useStyles = themedStyles(({ colors }) => StyleSheet.create({
  overlay: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
  },
  revealOverlay: {
    backgroundColor: colors.background,
  },
  resultOverlay: {
    backgroundColor: colors.modalOverlay,
  },
  resultOverlayOpaque: {
    backgroundColor: colors.background,
  },
  revealPressable: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  reveal: { alignItems: "center", maxWidth: "92%" },
  revealLoser: { opacity: 0.8 },
  crownSuit: { color: colors.goldText, fontSize: 44 },
  revealTitle: {
    color: colors.goldText,
    fontFamily: "serif",
    fontSize: 64,
    fontWeight: "800",
    letterSpacing: 5,
    textAlign: "center",
  },
  revealTeam: { color: colors.text, fontSize: 22, marginTop: 8 },
  skip: { color: colors.textMuted, fontSize: 13, marginTop: 42 },
  suit: { position: "absolute", color: colors.goldText, fontSize: 26 },
  resultFrame: {
    width: "100%",
    maxWidth: 620,
    maxHeight: "96%",
    gap: 10,
  },
  panelScroll: {
    flexGrow: 0,
    flexShrink: 1,
    width: "100%",
    borderRadius: 30,
    backgroundColor: colors.panel,
  },
  panel: {
    padding: 20,
    borderWidth: 1,
    borderColor: colors.gold,
    borderRadius: 30,
  },
  kicker: {
    color: colors.goldText,
    fontSize: 11,
    letterSpacing: 4,
    textAlign: "center",
  },
  title: {
    color: colors.text,
    fontFamily: "serif",
    fontSize: 36,
    fontWeight: "700",
    textAlign: "center",
  },
  headline: {
    color: colors.goldText,
    fontSize: 17,
    fontWeight: "700",
    marginBottom: 18,
    textAlign: "center",
  },
  team: {
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 20,
    marginBottom: 10,
  },
  champion: { borderColor: colors.gold, backgroundColor: colors.goldSubtle },
  teamHeading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  teamNameWrap: { flex: 1 },
  badge: { color: colors.goldText, fontSize: 10, letterSpacing: 2 },
  teamName: { color: colors.text, fontSize: 20, fontWeight: "700" },
  score: { color: colors.goldText, fontSize: 20, fontWeight: "800" },
  members: { gap: 7, marginTop: 10 },
  member: { flexDirection: "row", alignItems: "center", gap: 9 },
  initial: {
    width: 32,
    height: 32,
    borderWidth: 1,
    borderColor: colors.gold,
    borderRadius: 16,
    color: colors.goldText,
    lineHeight: 30,
    textAlign: "center",
  },
  memberName: { flex: 1, color: colors.text, fontSize: 15 },
  guestBox: {
    gap: 8,
    padding: 12,
    borderRadius: 16,
    backgroundColor: colors.goldSubtle,
  },
  guestText: { color: colors.textMuted, textAlign: "center" },
  actionBar: {
    gap: 8,
    padding: 10,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.border,
  },
  actionBarFallback: {
    backgroundColor: colors.panelStrong,
  },
}));
