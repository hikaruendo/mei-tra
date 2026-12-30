import { Text, TextInput } from '@/components/ui/Text';
import type { ComPersonalityName, TeamNames } from '@meitra/contracts/game';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import {
  Alert,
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
  const [showTeamNameEditor, setShowTeamNameEditor] = useState(false);
  const [draftTeamNames, setDraftTeamNames] = useState<Record<0 | 1, string>>({
    0: '',
    1: '',
  });
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  // The editor is the last item, so opening it or the keyboard would hide its fields.
  const revealTeamNameEditor = () => {
    if (showTeamNameEditor) scrollRef.current?.scrollToEnd({ animated: true });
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
          onContentSizeChange={revealTeamNameEditor}
          onLayout={revealTeamNameEditor}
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
            showTeamNameEditor ? (
              <View style={styles.teamNamePanel}>
                <View style={styles.teamNamePanelHeader}>
                  <Text style={styles.teamNamePanelTitle}>{t('waiting.teamNames')}</Text>
                  {([0, 1] as const).map((team) => (
                    <View
                      key={team}
                      style={[
                        styles.teamColorDot,
                        { borderColor: teamColors[team] },
                      ]}
                    >
                      <Text style={[styles.teamColorDotText, { color: teamColors[team] }]}>
                        {draftTeamNames[team].slice(0, 1) || `${team + 1}`}
                      </Text>
                    </View>
                  ))}
                  <Pressable onPress={() => setShowTeamNameEditor(false)}>
                    <Text style={styles.teamNameClose}>{t('waiting.close')}</Text>
                  </Pressable>
                </View>
                {([0, 1] as const).map((team) => (
                  <View key={team} style={styles.teamNameRow}>
                    <View
                      style={[
                        styles.teamColorLabel,
                        { borderColor: teamColors[team] },
                      ]}
                    >
                      <Text style={[styles.teamColorLabelText, { color: teamColors[team] }]}>
                        {team === 0 ? t('team.red') : t('team.black')}
                      </Text>
                    </View>
                    <TextInput
                      maxLength={16}
                      onChangeText={(text) =>
                        setDraftTeamNames((prev) => ({ ...prev, [team]: text }))
                      }
                      placeholder={getTeamDisplayName(team)}
                      placeholderTextColor={colors.textMuted}
                      style={styles.teamNameInput}
                      value={draftTeamNames[team]}
                    />
                  </View>
                ))}
                <Button
                  disabled={actionsDisabled}
                  onPress={() => {
                    const names: TeamNames = {};
                    if (draftTeamNames[0].trim()) names[0] = draftTeamNames[0].trim();
                    if (draftTeamNames[1].trim()) names[1] = draftTeamNames[1].trim();
                    onUpdateTeamNames(names);
                    setShowTeamNameEditor(false);
                  }}
                  variant="secondary"
                >
                  {t('waiting.save')}
                </Button>
              </View>
            ) : (
              <Pressable
                testID="edit-team-names"
                onPress={() => setShowTeamNameEditor(true)}
                style={styles.editTeamNamesButton}
              >
                <Text style={styles.editTeamNamesLabel}>{t('waiting.teamNames')}</Text>
                {([0, 1] as const).map((team) => (
                  <View
                    key={team}
                    style={[
                      styles.teamColorDot,
                      { borderColor: teamColors[team] },
                    ]}
                  >
                    <Text style={[styles.teamColorDotText, { color: teamColors[team] }]}>
                      {getTeamDisplayName(team, room.settings.teamNames).slice(0, 1)}
                    </Text>
                  </View>
                ))}
                <Text style={styles.editTeamNamesAction}>{t('waiting.edit')}</Text>
              </Pressable>
            )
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
  editTeamNamesButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: palette.border.hairline,
    backgroundColor: palette.surface.felt,
  },
  editTeamNamesLabel: {
    flex: 1,
    color: colors.text,
    fontSize: 14,
    fontWeight: '700',
  },
  editTeamNamesAction: {
    color: colors.goldText,
    fontSize: 14,
    fontWeight: '700',
  },
  teamColorDot: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    backgroundColor: colors.panelStrong,
    borderWidth: 1.5,
  },
  teamColorDotText: {
    fontSize: 11,
    fontWeight: '800',
  },
  teamNamePanel: {
    gap: 10,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: palette.border.hairline,
    backgroundColor: palette.surface.felt,
  },
  teamNamePanelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  teamNamePanelTitle: {
    flex: 1,
    color: colors.text,
    fontSize: 16,
    fontWeight: '800',
  },
  teamNameClose: {
    color: colors.textMuted,
    fontSize: 14,
    fontWeight: '700',
    marginLeft: 8,
  },
  teamNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  teamColorLabel: {
    width: 36,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 6,
    backgroundColor: colors.panelStrong,
    borderWidth: 1.5,
  },
  teamColorLabelText: {
    fontSize: 13,
    fontWeight: '800',
  },
  teamNameInput: {
    flex: 1,
    minWidth: 0,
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
