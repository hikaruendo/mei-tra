import { Text, TextInput } from '@/components/ui/Text';
import type { ComPersonalityName, TeamNames } from '@meitra/contracts/game';
import type { PlayerTitleLabel } from '@meitra/contracts/titles';
import { type ComponentRef, type PropsWithChildren, useEffect, useRef, useState } from 'react';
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
import { CardBackFrame, LabelOrnaments } from '@/components/menu/Motifs';
import { SettingsCard } from '@/components/settings/SettingsScaffold';
import { WornTitle } from '@/components/titles/WornTitle';
import { ChatPanel } from '@/components/social/ChatPanel';
import { Button } from '@/components/ui/Button';
import { ModalSheet } from '@/components/ui/ModalSheet';
import { useComPersonalityChoices } from '@/hooks/useComPersonalityChoices';
import { useTeamNameDrafts } from '@/hooks/useTeamNameDrafts';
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
  onUpdateTeamNames: (teamNames: TeamNames) => Promise<boolean>;
  onUpdateComPersonality: (com: number, personality: ComPersonalityName | null) => void;
  actionsDisabled?: boolean;
}

/** 席の人の画像と名前。称号は画像と同じプロフィールから届く。 */
function SeatMember({ player, children }: PropsWithChildren<{ player: MobileRoom['players'][number] | undefined }>) {
  const styles = useStyles();
  const [wornTitle, setWornTitle] = useState<PlayerTitleLabel | null>(null);
  return (
    <>
      {player ? <PlayerAvatar onWornTitle={setWornTitle} player={player} size={44} /> : <View style={styles.emptyAvatar} />}
      <View style={styles.seatText}>
        <Text numberOfLines={1} style={styles.playerName}>
          {player?.name ?? t('waiting.emptySeat')}
        </Text>
        {wornTitle && !player?.isCOM ? <WornTitle fontSize={12} title={wornTitle} /> : null}
        {children}
      </View>
    </>
  );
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
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  // The team names are the last item, so the keyboard would hide their fields.
  const typingTeamName = useRef(false);
  const revealTeamNames = () => {
    if (typingTeamName.current) scrollRef.current?.scrollToEnd({ animated: true });
  };
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const teamNames = useTeamNameDrafts(
    { 0: getTeamDisplayName(0, room.settings.teamNames), 1: getTeamDisplayName(1, room.settings.teamNames) },
    { 0: getTeamDisplayName(0), 1: getTeamDisplayName(1) },
    onUpdateTeamNames,
  );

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
    void teamNames.save();
  };

  // A name still in a field is what the host sees, so the game starts with it.
  // Names cannot change after the start: wait until this one is stored.
  const startGame = async () => {
    if (await teamNames.save()) onStart();
  };

  const startDisabled = !canStart || actionsDisabled || Boolean(pendingAction);

  // The same buttons in the same places as the web's PreGameTable.
  const leaveButton = (
    <Button
      disabled={actionsDisabled || Boolean(pendingAction)}
      loading={pendingAction === 'leave'}
      onPress={() => runAction('leave', onLeave)}
      sound="back"
      style={styles.leaveButton}
      variant="ghost"
    >
      {t('waiting.leave')}
    </Button>
  );

  const footer = (
    <View style={styles.footer}>
      {!isHost || !canStart ? (
        <Text style={styles.hint}>
          {t(isHost ? 'waiting.needFourSeats' : 'waiting.waitingForHost')}
        </Text>
      ) : null}
      <View style={styles.sideActions}>
        {isHost ? (
          <Button
            disabled={actionsDisabled || Boolean(pendingAction)}
            loading={pendingAction === 'shuffle'}
            onPress={() => runAction('shuffle', onShuffle)}
            style={styles.sideAction}
            variant="ghost"
          >
            {t('waiting.shuffleTeams')}
          </Button>
        ) : null}
        <Button
          onPress={() => setShowChat(true)}
          style={styles.sideAction}
          variant="ghost"
        >
          {t('waiting.chat')}
        </Button>
      </View>
      {isHost ? (
        <View>
          <Button
            disabled={startDisabled}
            labelStyle={styles.startLabel}
            loading={pendingAction === 'start'}
            onPress={() => runAction('start', startGame)}
            sound="forward"
            style={styles.startButton}
          >
            {t('waiting.startGame')}
          </Button>
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, startDisabled && styles.dimmed]}>
            <CardBackFrame ink={colors.onAccent} />
            <LabelOrnaments ink={colors.onAccent} />
          </View>
        </View>
      ) : null}
    </View>
  );

  return (
    <>
      <FramedPage
        action={leaveButton}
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
                        <SeatMember key={player?.userId ?? player?.seatId ?? 'empty'} player={player}>
                          <Text style={[styles.ready, canTap && styles.tappable]}>
                            {player?.isHost
                              ? t('waiting.host')
                              : player?.isCOM
                                ? (personality?.name ?? 'COM')
                                : player
                                  ? t('waiting.joined')
                                  : t('waiting.waitingJoin')}
                          </Text>
                        </SeatMember>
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
          </SettingsCard>

          {isHost ? (
            <View style={styles.teamNamePanel}>
              <View style={styles.teamNameHeader}>
                <Text style={styles.teamNamePanelTitle}>{t('waiting.teamNames')}</Text>
                <Button
                  disabled={actionsDisabled || !teamNames.changed}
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
                        onChangeText={(text) => teamNames.type(team, text)}
                        onFocus={() => { typingTeamName.current = true; }}
                        placeholder={getTeamDisplayName(team)}
                        placeholderTextColor={colors.textMuted}
                        style={styles.teamNameInput}
                        value={teamNames.names[team]}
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
  leaveButton: {
    minHeight: 44,
    borderRadius: 8,
  },
  sideActions: {
    flexDirection: 'row',
    gap: 10,
  },
  sideAction: {
    flex: 1,
    borderColor: colors.gold,
  },
  startButton: {
    minHeight: 60,
    borderRadius: 14,
  },
  startLabel: {
    fontSize: 19,
  },
  dimmed: {
    opacity: 0.4,
  },
  hint: {
    color: colors.textMuted,
    fontSize: 14,
    textAlign: 'center',
  },
}));
