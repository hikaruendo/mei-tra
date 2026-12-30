import { Text, TextInput } from '@/components/ui/Text';
import type { ComPersonalityName, TeamNames } from '@meitra/contracts/game';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';

import { PlayerAvatar } from '@/components/game/PlayerAvatar';
import { FramedPage } from '@/components/menu/MenuScaffold';
import { CardBackFrame } from '@/components/menu/Motifs';
import { SettingsCard } from '@/components/settings/SettingsScaffold';
import { ChatPanel } from '@/components/social/ChatPanel';
import { Button } from '@/components/ui/Button';
import { ModalSheet } from '@/components/ui/ModalSheet';
import { useComPersonalityChoices } from '@/hooks/useComPersonalityChoices';
import { useKeyboardVisible } from '@/hooks/useKeyboardVisible';
import { getTeamDisplayName } from '@/lib/team-labels';
import { themedStyles, useTheme } from '@/theme/themed';
import type { MobileRoom } from '@/types/game';
import { t } from '@/i18n';

const personalityText = (choice: ComPersonalityName | null) => ({
  name: t(`comPersonality.${choice ?? 'auto'}.name`),
  description: t(`comPersonality.${choice ?? 'auto'}.description`),
});

interface WaitingRoomProps {
  room: MobileRoom;
  currentSeatId: string | null;
  isHost: boolean;
  onShuffle: () => void;
  onStart: () => void;
  onLeave: () => void;
  onRemovePlayer: (seatId: string) => void;
  onReplaceWithCOM: (seatId: string) => void;
  onUpdateTeamNames: (teamNames: TeamNames) => void;
  onUpdateComPersonality: (com: number, personality: ComPersonalityName | null) => void;
  actionsDisabled?: boolean;
}

export function WaitingRoom({
  room,
  currentSeatId,
  isHost,
  onShuffle,
  onStart,
  onLeave,
  onRemovePlayer,
  onReplaceWithCOM,
  onUpdateTeamNames,
  onUpdateComPersonality,
  actionsDisabled = false,
}: WaitingRoomProps) {
  const { colors, teamColors } = useTheme();
  const styles = useStyles();
  const personalities = useComPersonalityChoices(room.settings.comPersonalities, onUpdateComPersonality);
  const canChoosePersonality =
    isHost && room.players.some((player) => personalities.ofSeat(player) !== undefined);
  const tappedText = personalities.lastTapped === undefined ? null : personalityText(personalities.lastTapped);
  const canStart =
    isHost &&
    room.players.length === room.settings.maxPlayers;
  const keyboardVisible = useKeyboardVisible();
  const { width } = useWindowDimensions();
  const [showChat, setShowChat] = useState(false);
  const [draftTeamNames, setDraftTeamNames] = useState<Record<0 | 1, string>>({
    0: '',
    1: '',
  });
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  // The team names are the last item, so the keyboard would hide their fields.
  const typingTeamName = useRef(false);
  const revealTeamNames = () => {
    if (typingTeamName.current) scrollRef.current?.scrollToEnd({ animated: true });
  };
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const redName = getTeamDisplayName(0, room.settings.teamNames);
  const blackName = getTeamDisplayName(1, room.settings.teamNames);

  // By name: every room update brings a new teamNames object, which must not
  // erase what the host is typing.
  useEffect(() => {
    setDraftTeamNames({ 0: redName, 1: blackName });
  }, [redName, blackName]);

  const teamNamesChanged = draftTeamNames[0].trim() !== redName || draftTeamNames[1].trim() !== blackName;

  useEffect(() => {
    setPendingAction(null);
  }, [actionsDisabled, room]);

  useEffect(
    () => () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    },
    [],
  );

  const runAction = (
    name: string,
    action: () => void,
  ) => {
    if (actionsDisabled || pendingAction) return;
    setPendingAction(name);
    action();
    timeoutRef.current = setTimeout(() => setPendingAction(null), 1800);
  };

  const saveTeamNames = () => {
    Keyboard.dismiss();
    const names: TeamNames = {};
    if (draftTeamNames[0].trim()) names[0] = draftTeamNames[0].trim();
    if (draftTeamNames[1].trim()) names[1] = draftTeamNames[1].trim();
    onUpdateTeamNames(names);
    // An emptied name goes back to the default.
    setDraftTeamNames({ 0: getTeamDisplayName(0, names), 1: getTeamDisplayName(1, names) });
  };

  const footer = (
    <View style={styles.footer}>
      {isHost ? (
        <View>
          <Button
            disabled={!canStart || actionsDisabled || Boolean(pendingAction)}
            loading={pendingAction === 'start'}
            onPress={() => runAction('start', onStart)}
            sound="forward"
            style={styles.startButton}
          >
            {t('waiting.startGame')}
          </Button>
          <CardBackFrame ink={colors.onAccent} />
        </View>
      ) : null}
      {!isHost || !canStart ? (
        <Text style={styles.hint}>
          {t(isHost ? 'waiting.needFourSeats' : 'waiting.waitingForHost')}
        </Text>
      ) : null}
      <View style={styles.bottomActions}>
        <Button
          onPress={() => setShowChat(true)}
          style={styles.bottomAction}
          variant="secondary"
        >
          {t('waiting.chat')}
        </Button>
        <Button
          disabled={actionsDisabled || Boolean(pendingAction)}
          loading={pendingAction === 'leave'}
          onPress={() => runAction('leave', onLeave)}
          sound="back"
          style={styles.bottomAction}
          variant="ghost"
        >
          {t('waiting.leave')}
        </Button>
      </View>
    </View>
  );

  return (
    <>
      <FramedPage
        footer={keyboardVisible ? null : footer}
        note={`${t('waiting.seats', {
          current: room.players.length,
          max: room.settings.maxPlayers,
        })}${t('rooms.pointsSuffix', { points: room.settings.pointsToWin })}`}
        title={room.name}
      >
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          onLayout={revealTeamNames}
          testID="waiting-room-scroll"
        >
          <SettingsCard title={t('waiting.members')}>
            <View style={[styles.teams, width < 380 && styles.teamsNarrow]}>
              {([0, 1] as const).map((team) => {
                const teamLabel = getTeamDisplayName(team, room.settings.teamNames);
                const teamColor = teamColors[team];
                return (
                <View key={team} style={styles.team}>
                  <View style={styles.teamHeader}>
                    <View style={[styles.teamBadge, { borderColor: teamColor }]}>
                      <Text style={[styles.teamBadgeText, { color: teamColor }]}>
                        {teamLabel}
                      </Text>
                    </View>
                  </View>
                  {[0, 1].map((seat) => {
                    const player = room.players.filter(
                      (candidate) => candidate.team === team,
                    )[seat];
                    const canRemove =
                      isHost &&
                      player &&
                      !player.isHost &&
                      !player.isCOM &&
                      player.seatId !== currentSeatId;
                    const choice = player && personalities.ofSeat(player);
                    const personality = choice === undefined ? null : personalityText(choice);
                    const canTap = isHost && personality !== null;
                    const seatView = (
                      <View
                        accessibilityLabel={t('waiting.seatA11y', {
                          name: player?.name ?? t('waiting.emptySeat'),
                          status: player
                            ? player.isHost
                              ? t('waiting.host')
                              : player.isCOM
                                ? (personality?.name ?? 'COM')
                                : t('waiting.joined')
                            : t('waiting.waitingJoin'),
                        })}
                        accessibilityRole="text"
                        style={[styles.seat, canTap && styles.tappableSeat]}
                      >
                        {player ? <PlayerAvatar key={player.userId ?? player.seatId} player={player} size={44} /> : <View style={styles.emptyAvatar} />}
                        <View style={styles.seatText}>
                          <Text numberOfLines={1} style={styles.playerName}>
                            {player?.name ?? t('waiting.emptySeat')}
                          </Text>
                          <Text style={[styles.ready, canTap && styles.tappable]}>
                            {player?.isHost
                              ? t('waiting.host')
                              : player?.isCOM
                                ? (personality?.name ?? 'COM')
                                : player
                                  ? t('waiting.joined')
                                  : t('waiting.waitingJoin')}
                          </Text>
                        </View>
                      </View>
                    );
                    if (canRemove) {
                      return (
                        <Pressable
                          key={seat}
                          onLongPress={() => {
                            Alert.alert(
                              player.name,
                              t('waiting.playerActionTitle'),
                              [
                                {
                                  text: t('waiting.replaceWithCom'),
                                  onPress: () =>
                                    onReplaceWithCOM(player.seatId),
                                },
                                {
                                  text: t('waiting.removePlayer'),
                                  style: 'destructive',
                                  onPress: () =>
                                    onRemovePlayer(player.seatId),
                                },
                                { text: t('common.cancel'), style: 'cancel' },
                              ],
                            );
                          }}
                        >
                          {seatView}
                        </Pressable>
                      );
                    }
                    if (canTap && player) {
                      return (
                        <Pressable
                          key={seat}
                          accessibilityLabel={t('comPersonality.label', { com: player.name, personality: personality.name })}
                          accessibilityRole="button"
                          accessibilityState={{ disabled: actionsDisabled }}
                          disabled={actionsDisabled}
                          onPress={() => personalities.tap(player.name)}
                          style={({ pressed }) => pressed && styles.pressed}
                        >
                          {seatView}
                        </Pressable>
                      );
                    }
                    return (
                      <View key={seat}>{seatView}</View>
                    );
                  })}
                </View>
                );
              })}
            </View>

            {canChoosePersonality ? (
              <Text accessibilityLiveRegion="polite" style={styles.personalityHint}>
                {tappedText
                  ? `${t('comPersonality.label', { com: personalities.lastTappedName, personality: tappedText.name })}\n${tappedText.description}`
                  : t('comPersonality.hint')}
              </Text>
            ) : null}

            {isHost ? (
              <Button
                disabled={actionsDisabled || Boolean(pendingAction)}
                loading={pendingAction === 'shuffle'}
                onPress={() => runAction('shuffle', onShuffle)}
                variant="secondary"
              >
                {t('waiting.shuffleTeams')}
              </Button>
            ) : null}
          </SettingsCard>

          {isHost ? (
            <View style={styles.teamNamePanel}>
              <View style={styles.teamNameHeader}>
                <Text style={styles.teamNamePanelTitle}>{t('waiting.teamNames')}</Text>
                <Button
                  disabled={actionsDisabled || !teamNamesChanged}
                  onPress={saveTeamNames}
                  style={styles.teamNameSave}
                  variant="secondary"
                >
                  {t('waiting.save')}
                </Button>
              </View>
              <View style={styles.teamNameFields}>
                {([0, 1] as const).map((team) => {
                  const color = team === 0 ? t('team.red') : t('team.black');
                  return (
                    <View key={team} style={styles.teamNameField}>
                      <Text style={[styles.teamNameLabel, { color: teamColors[team] }]}>{color}</Text>
                      <TextInput
                        accessibilityLabel={`${t('waiting.teamNames')} ${color}`}
                        maxLength={16}
                        onBlur={() => { typingTeamName.current = false; }}
                        onChangeText={(text) =>
                          setDraftTeamNames((prev) => ({ ...prev, [team]: text }))
                        }
                        onFocus={() => { typingTeamName.current = true; }}
                        placeholder={getTeamDisplayName(team)}
                        placeholderTextColor={colors.textMuted}
                        style={styles.teamNameInput}
                        value={draftTeamNames[team]}
                      />
                    </View>
                  );
                })}
              </View>
            </View>
          ) : null}

        </ScrollView>
      </FramedPage>

      <ModalSheet
        closeLabel={t('waiting.close')}
        onClose={() => setShowChat(false)}
        testID="waiting-chat-sheet"
        avoidKeyboard
        title={t('waiting.chat')}
        visible={showChat}
      >
        <ChatPanel roomId={room.id} />
      </ModalSheet>
    </>
  );
}

const useStyles = themedStyles(({ colors, palette }) => StyleSheet.create({
  content: {
    flexGrow: 1,
    gap: 22,
    paddingHorizontal: 16,
    paddingVertical: 24,
  },
  teams: {
    flexDirection: 'row',
    gap: 12,
  },
  teamsNarrow: {
    gap: 8,
  },
  team: {
    flex: 1,
    minWidth: 0,
    gap: 8,
    padding: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: palette.border.hairline,
    backgroundColor: palette.surface.felt,
  },
  teamHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  teamBadge: {
    flexShrink: 1,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 8,
    backgroundColor: colors.panelStrong,
    borderWidth: 1,
  },
  teamBadgeText: {
    fontSize: 14,
    fontWeight: '800',
  },
  teamNamePanel: {
    gap: 6,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: palette.border.hairline,
    backgroundColor: palette.surface.felt,
  },
  teamNameHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  teamNamePanelTitle: {
    flexShrink: 1,
    color: colors.text,
    fontSize: 16,
    fontWeight: '800',
  },
  teamNameSave: {
    minHeight: 36,
    paddingHorizontal: 16,
    paddingVertical: 4,
  },
  teamNameFields: {
    flexDirection: 'row',
    gap: 10,
  },
  teamNameField: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  teamNameLabel: {
    fontSize: 13,
    fontWeight: '800',
  },
  teamNameInput: {
    height: 40,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.backgroundElevated,
    color: colors.text,
    fontSize: 15,
  },
  seat: {
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 6,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: palette.border.hairline,
    borderRadius: 10,
    backgroundColor: palette.surface.raised,
  },
  emptyAvatar: {
    width: 44,
    height: 44,
    borderRadius: 13,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.textMuted,
  },
  seatText: {
    alignSelf: 'stretch',
    alignItems: 'center',
    gap: 2,
  },
  playerName: {
    maxWidth: '100%',
    color: colors.text,
    fontSize: 15,
    fontWeight: '700',
  },
  ready: {
    color: colors.textMuted,
    fontSize: 12,
  },
  tappable: {
    color: colors.goldText,
    fontWeight: '700',
  },
  tappableSeat: {
    borderColor: colors.gold,
  },
  pressed: {
    opacity: 0.72,
  },
  personalityHint: {
    flexShrink: 0,
    minHeight: 40,
    color: colors.textMuted,
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
  },
  footer: {
    gap: 10,
    paddingBottom: 10,
  },
  startButton: {
    minHeight: 60,
    borderRadius: 14,
  },
  hint: {
    color: colors.textMuted,
    fontSize: 14,
    textAlign: 'center',
  },
  bottomActions: {
    flexDirection: 'row',
    gap: 10,
  },
  bottomAction: {
    flex: 1,
  },
}));
