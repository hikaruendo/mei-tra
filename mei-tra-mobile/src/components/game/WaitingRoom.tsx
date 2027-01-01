import { Text, TextInput } from '@/components/ui/Text';
import type { ComPersonalityName, Team, TeamNames } from '@meitra/contracts/game';
import type { PlayerTitleLabel } from '@meitra/contracts/titles';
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

import { FieldMat } from '@/components/game/FieldMat';
import { PlayerAvatar } from '@/components/game/PlayerAvatar';
import { FramedPage } from '@/components/menu/MenuScaffold';
import { CardBackFrame, LabelOrnaments } from '@/components/menu/Motifs';
import { WornTitle } from '@/components/titles/WornTitle';
import { ChatPanel } from '@/components/social/ChatPanel';
import { Button } from '@/components/ui/Button';
import { ModalSheet } from '@/components/ui/ModalSheet';
import { useTextScale } from '@/context/FontSizeContext';
import { useComPersonalityChoices } from '@/hooks/useComPersonalityChoices';
import type { ComPersonalityResult } from '@meitra/game-client/com-personality-taps';
import { useTeamNameDrafts } from '@/hooks/useTeamNameDrafts';
import { useKeyboardVisible } from '@/hooks/useKeyboardVisible';
import { getConsistentTableOrderWithSelfBottom, type SeatPosition } from '@/lib/table-order';
import { getTeamDisplayName } from '@/lib/team-labels';
import { themedStyles, useTheme } from '@/theme/themed';
import type { MobileRoom } from '@/types/game';
import { t } from '@/i18n';

/** 席の文字の高さ。どちらも文字の拡大に合わせて伸びる。 */
const NOTE_HEIGHT = 24;
const NAME_AND_TEAM_HEIGHT = 36;
/** 名前、チーム、称号の間と、チームの札の上下の余白と枠。 */
const TEXT_SPACING = 10;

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
  onUpdateComPersonality: (com: number, personality: ComPersonalityName | null) => Promise<ComPersonalityResult>;
  actionsDisabled?: boolean;
}

const POSITIONS: SeatPosition[] = ['bottom', 'left', 'top', 'right'];

interface SeatCardProps {
  player: MobileRoom['players'][number] | undefined;
  position: SeatPosition;
  team: Team;
  teamLabel: string;
  personality: string | null;
  canTap: boolean;
}

/** 1つの席。文字の高さを3行分で決めてあり、誰が座っても席の大きさは変わらない。 */
function SeatCard({ player, position, team, teamLabel, personality, canTap }: SeatCardProps) {
  const { teamColors } = useTheme();
  const styles = useStyles();
  const { fontScale } = useWindowDimensions();
  const scale = useTextScale() * fontScale;
  const textHeight = Math.ceil((NAME_AND_TEAM_HEIGHT + NOTE_HEIGHT) * scale) + TEXT_SPACING;
  const [wornTitle, setWornTitle] = useState<PlayerTitleLabel | null>(null);
  const beside = position === 'left' || position === 'right';
  return (
    <View
      accessibilityLabel={t('waiting.seatA11y', {
        name: player?.name ?? t('waiting.emptySeat'),
        status: player
          ? player.isHost
            ? t('waiting.host')
            : player.isCOM
              ? (personality ?? 'COM')
              : t('waiting.joined')
          : t('waiting.waitingJoin'),
      })}
      accessibilityRole="text"
      style={[styles.seat, beside ? styles.seatBeside : styles.seatAcross, canTap && styles.tappableSeat]}
      testID={`waiting-seat-${position}`}
    >
      {player ? <PlayerAvatar onWornTitle={setWornTitle} player={player} size={48} /> : <View style={styles.emptyAvatar} />}
      <View style={[styles.seatText, beside ? styles.seatTextBeside : styles.seatTextAcross, { height: textHeight }]} testID={`waiting-text-${position}`}>
        <Text numberOfLines={1} style={styles.playerName}>
          {player?.name ?? t('waiting.emptySeat')}
        </Text>
        <View style={[styles.teamBadge, { borderColor: teamColors[team] }]}>
          <Text numberOfLines={1} style={[styles.teamBadgeText, { color: teamColors[team] }]}>
            {teamLabel}
          </Text>
        </View>
        {/* 人の称号かCOMの性格。左右の席では、無くても名前とチームの位置は動かない。 */}
        <View style={styles.note}>
          {player?.isCOM ? (
            personality ? (
              <View style={[styles.personality, canTap && styles.personalityTappable]}>
                <Text numberOfLines={1} style={[styles.personalityText, canTap && styles.personalityTextTappable]}>
                  {personality}
                </Text>
              </View>
            ) : null
          ) : wornTitle ? (
            <WornTitle align={beside ? 'center' : 'left'} fontSize={12} title={wornTitle} />
          ) : null}
        </View>
      </View>
    </View>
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
  const personalities = useComPersonalityChoices(
    room.settings.comPersonalities,
    onUpdateComPersonality,
    !actionsDisabled,
  );
  const canChoosePersonality =
    isHost && room.players.some((player) => personalities.ofSeat(player) !== undefined);
  const tappedText = personalities.lastTapped === undefined ? null : personalityText(personalities.lastTapped);
  const canStart =
    isHost &&
    room.players.length === room.settings.maxPlayers;
  const keyboardVisible = useKeyboardVisible();
  const [showChat, setShowChat] = useState(false);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  // The team names are the last item, so the keyboard would hide their fields.
  const typingTeamName = useRef(false);
  const revealTeamNames = () => {
    if (typingTeamName.current) scrollRef.current?.scrollToEnd({ animated: true });
  };
  // 狭い画面に大きい文字のときは、座布団を縮めて左右の席の名前に幅を回す。
  const narrow = useWindowDimensions().width / useTextScale() < 260;
  // 対局中と同じ、自分が手前の並び。
  const seats = getConsistentTableOrderWithSelfBottom(room.players, currentSeatId);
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

  const startDisabled = !canStart || actionsDisabled || personalities.unsent || Boolean(pendingAction);

  const renderSeat = (position: SeatPosition) => {
    const index = POSITIONS.indexOf(position);
    const player = seats[index];
    // Partners face each other, so an empty seat's team follows from the nearest one.
    const team = player?.team ?? (((seats[0]?.team ?? 0) + index) % 2 as Team);
    const choice = player && personalities.ofSeat(player);
    const personality = choice === undefined ? null : personalityText(choice);
    const canTap = isHost && personality !== null;
    const seatView = (
      <SeatCard
        key={player?.userId ?? player?.seatId ?? `empty-${position}`}
        canTap={canTap}
        personality={personality?.name ?? null}
        player={player}
        position={position}
        team={team}
        teamLabel={getTeamDisplayName(team, room.settings.teamNames)}
      />
    );
    if (isHost && player && !player.isHost && !player.isCOM && player.seatId !== currentSeatId) {
      return (
        <Pressable
          onLongPress={() => {
            Alert.alert(player.name, t('waiting.playerActionTitle'), [
              { text: t('waiting.replaceWithCom'), onPress: () => onReplaceWithCOM(player.seatId) },
              {
                text: t('waiting.removePlayer'),
                style: 'destructive',
                onPress: () => onRemovePlayer(player.seatId),
              },
              { text: t('common.cancel'), style: 'cancel' },
            ]);
          }}
        >
          {seatView}
        </Pressable>
      );
    }
    if (canTap && player) {
      return (
        <Pressable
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
    return seatView;
  };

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
        fitContent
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
          <View style={styles.table}>
            <View pointerEvents="none" style={styles.tableLine} />
            {renderSeat('top')}
            <View style={styles.middle}>
              <View style={styles.side}>{renderSeat('left')}</View>
              <View style={[styles.mat, narrow && styles.matNarrow]}><FieldMat /></View>
              <View style={styles.side}>{renderSeat('right')}</View>
            </View>
            {renderSeat('bottom')}
          </View>

          {canChoosePersonality ? (
            <Text accessibilityLiveRegion="polite" style={styles.personalityHint}>
              {tappedText
                ? `${t('comPersonality.label', { com: personalities.lastTappedName, personality: tappedText.name })}\n${tappedText.description}`
                : t('comPersonality.hint')}
            </Text>
          ) : null}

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
    gap: 16,
    padding: 16,
  },
  table: {
    gap: 8,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: palette.border.hairline,
    backgroundColor: palette.surface.felt,
  },
  // The thin inner line from the back of the cards.
  tableLine: {
    position: 'absolute',
    top: 5,
    right: 5,
    bottom: 5,
    left: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.gold,
    opacity: 0.45,
  },
  middle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  side: {
    flex: 1,
    minWidth: 0,
  },
  mat: {
    flex: 0.8,
    aspectRatio: 1,
  },
  matNarrow: {
    flex: 0.3,
  },
  teamBadge: {
    maxWidth: '100%',
    paddingHorizontal: 10,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: colors.panelStrong,
    borderWidth: 1,
  },
  teamBadgeText: {
    fontSize: 12,
    lineHeight: 16,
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
    borderWidth: 1,
    borderColor: palette.border.hairline,
    borderRadius: 12,
    backgroundColor: palette.surface.raised,
  },
  seatAcross: {
    alignSelf: 'center',
    flexDirection: 'row',
    gap: 12,
    width: 208,
    maxWidth: '100%',
    padding: 8,
  },
  seatBeside: {
    gap: 4,
    paddingHorizontal: 4,
    paddingVertical: 8,
  },
  emptyAvatar: {
    width: 48,
    height: 48,
    borderRadius: 14,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.textMuted,
  },
  seatText: {
    minWidth: 0,
    gap: 2,
  },
  seatTextAcross: {
    flex: 1,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  seatTextBeside: {
    alignSelf: 'stretch',
    alignItems: 'center',
  },
  playerName: {
    maxWidth: '100%',
    color: colors.text,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '700',
  },
  note: {
    maxWidth: '100%',
    justifyContent: 'center',
  },
  personality: {
    maxWidth: '100%',
  },
  personalityTappable: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderWidth: 1,
    borderRadius: 999,
    borderColor: colors.gold,
  },
  personalityText: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
  },
  personalityTextTappable: {
    color: colors.goldText,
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
