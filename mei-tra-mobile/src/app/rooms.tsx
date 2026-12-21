import { defaultPointsToWin, parsePointsToWinInput } from '@meitra/game-client/room-preferences';
import { Text, TextInput } from '@/components/ui/Text';
import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';

import { GameLogNotice } from '@/components/settings/GameLogNotice';
import { SupportWidget } from '@/components/support/SupportWidget';
import { BrandHeader } from '@/components/ui/BrandHeader';
import { Button } from '@/components/ui/Button';
import { ConnectionBanner } from '@/components/ui/ConnectionBanner';
import { FeedbackBanner } from '@/components/ui/FeedbackBanner';
import { Screen } from '@/components/ui/Screen';
import { useAuth } from '@/context/AuthContext';
import { useGame } from '@/context/GameContext';
import { colors } from '@/theme/colors';
import { palette } from '@/theme/palette';
import { t } from '@/i18n';
import { useLocale } from '@/context/LocaleContext';
import { COM_STRENGTHS, type ComStrength, type GameMode } from '@meitra/contracts/room';

export default function RoomsScreen() {
  // Re-render this screen when the app language changes; t() is a bare
  // function and cannot trigger that on its own.
  useLocale();
  const router = useRouter();
  const { user, loading } = useAuth();
  const {
    rooms,
    comStrengths,
    currentRoom,
    game,
    connectionStatus,
    error,
    notice,
    recoveryNotice,
    refreshRooms,
    createRoom,
    joinRoom,
    watchRoom,
    clearFeedback,
  } = useGame();
  const [roomName, setRoomName] = useState('');
  const [pointsDraft, setPointsDraft] = useState<{ userId: string; value: string } | null>(null);
  const savedDefault = defaultPointsToWin(user?.profile?.defaultPointsToWin, user?.isAnonymous);
  const pointsToWin = pointsDraft && pointsDraft.userId === user?.id ? pointsDraft.value : String(savedDefault);
  const [pointsError, setPointsError] = useState<string | null>(null);
  const [creatingMode, setCreatingMode] = useState<GameMode | null>(null);
  const [comStrength, setComStrength] = useState<ComStrength>('strong');
  const canChooseStrength = comStrengths.includes('strong');
  const chosenStrength: ComStrength = canChooseStrength ? comStrength : 'normal';
  const [activeModeTooltip, setActiveModeTooltip] = useState<GameMode | null>(null);
  const creatingRoomRef = useRef(false);
  const [search, setSearch] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);

  useEffect(() => {
    if (!refreshing) return;

    const timeout = setTimeout(() => setRefreshing(false), 900);
    return () => clearTimeout(timeout);
  }, [refreshing, rooms]);

  const filteredRooms = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return rooms;
    return rooms.filter((room) => room.name.toLowerCase().includes(query));
  }, [rooms, search]);

  // Open the room this player is in (created, joined, watched, or a seat the
  // server restored), as the web room list does. Only while focused, so the
  // copy of this screen left under the room in the stack does not push again.
  const activeRoomId = currentRoom?.id ?? game?.roomId ?? null;
  useFocusEffect(
    useCallback(() => {
      if (activeRoomId) router.push('/room/current');
    }, [activeRoomId, router]),
  );

  if (!loading && !user) {
    return <Redirect href="/sign-in" />;
  }

  if (loading || !user) {
    return (
      <Screen contentStyle={styles.loadingState}>
        <ActivityIndicator color={colors.gold} size="large" />
        <Text accessibilityLiveRegion="polite" style={styles.loadingText}>
          {t('rooms.loadingAccount')}
        </Text>
      </Screen>
    );
  }

  const displayName =
    user?.profile?.displayName ||
    user?.profile?.username ||
    user?.email?.split('@')[0] ||
    'Player';

  const handleCreate = async (gameMode: GameMode) => {
    if (submitting || creatingRoomRef.current || connectionStatus !== 'connected') return;
    const points = parsePointsToWinInput(pointsToWin);
    if (points === null) { setPointsError(t('rooms.invalidVictoryPoints')); return; }
    setPointsError(null);
    creatingRoomRef.current = true;
    setSubmitting(true);
    setCreatingMode(gameMode);
    try {
      const name =
        roomName.trim() || t('rooms.defaultRoomName', { name: displayName });
      const success = await createRoom(name, points, gameMode, chosenStrength);
      if (success) {
        setRoomName('');
        setPointsDraft(null);
        setComStrength('strong');
      }
    } finally {
      creatingRoomRef.current = false;
      setSubmitting(false);
      setCreatingMode(null);
    }
  };

  const enterRoom = async (
    roomId: string,
    action: (id: string) => Promise<boolean>,
  ) => {
    if (submitting || connectionStatus !== 'connected') return;
    setSubmitting(true);
    try {
      await action(roomId);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Screen>
      <FeedbackBanner
        error={recoveryNotice ? null : error}
        notice={recoveryNotice ?? notice}
        onDismiss={clearFeedback}
      />
      <ScrollView
        aria-hidden={supportOpen}
        accessibilityElementsHidden={supportOpen}
        importantForAccessibility={supportOpen ? 'no-hide-descendants' : 'auto'}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            onRefresh={() => {
              setRefreshing(true);
              refreshRooms();
            }}
            refreshing={refreshing}
            tintColor={colors.gold}
          />
        }
      >
        {!activeRoomId && <GameLogNotice />}
        <View style={styles.header}>
          <View style={styles.brandWrap}>
            <BrandHeader
              subtitle={t('rooms.greeting', { name: displayName })}
            />
          </View>
          <Button
            accessibilityLabel={t('rooms.openSettings')}
            onPress={() => router.push('../settings')}
            style={styles.settings}
            variant="ghost"
          >
            {t('rooms.profile')}
          </Button>
        </View>

        {connectionStatus !== 'connected' ? (
          <ConnectionBanner status={connectionStatus} onRetry={refreshRooms} />
        ) : null}

        <View style={styles.createCard}>
          <Text style={styles.sectionTitle}>{t('rooms.createRoom')}</Text>
          <Text style={styles.tutorialHint}>
            {t('rooms.tutorialHint')}{' '}
            <Text
              accessibilityRole="link"
              onPress={() => router.push('/tutorial')}
              style={styles.tutorialLink}
              testID="rooms-tutorial-link"
            >
              {t('rooms.tutorialLink')}
            </Text>
          </Text>
          <Text style={styles.fieldLabel}>{t('rooms.roomName')}</Text>
          <TextInput
            accessibilityLabel={t('rooms.roomName')}
            autoCapitalize="sentences"
            maxLength={80}
            onChangeText={setRoomName}
            placeholder={t('rooms.defaultRoomName', { name: displayName })}
            placeholderTextColor={colors.textMuted}
            style={styles.input}
            value={roomName}
          />
          <View style={styles.pointsRow}>
            <Text style={styles.label}>{t('rooms.pointsToWin')}</Text>
            <TextInput
              accessibilityLabel={t('rooms.pointsToWin')}
              keyboardType="number-pad"
              onChangeText={(value) => { setPointsDraft({ userId: user.id, value }); setPointsError(null); }}
              style={[styles.input, styles.pointsInput]}
              value={pointsToWin}
            />
          </View>
          {pointsError ? <Text accessibilityRole="alert" style={styles.pointsError}>{pointsError}</Text> : null}
          {canChooseStrength ? (
            <View accessibilityRole="radiogroup" accessibilityLabel={t('rooms.comStrength')} style={styles.pointsRow}>
              <Text style={styles.label}>{t('rooms.comStrength')}</Text>
              {COM_STRENGTHS.map((strength) => {
                const label = t(strength === 'strong' ? 'rooms.comStrengthStrong' : 'rooms.comStrengthNormal');
                return (
                  <Pressable
                    key={strength}
                    accessibilityRole="radio"
                    accessibilityLabel={label}
                    aria-checked={comStrength === strength}
                    accessibilityState={{ checked: comStrength === strength }}
                    onPress={() => setComStrength(strength)}
                    style={[styles.comStrengthOption, comStrength === strength && styles.comStrengthOptionSelected]}
                  >
                    <Text style={[styles.comStrengthOptionText, comStrength === strength && styles.comStrengthOptionTextSelected]}>
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}
          <View style={styles.createActions}>
            <View style={[styles.modeAction, activeModeTooltip === 'normal' && styles.activeModeAction]}>
              <Button
                accessibilityHint={t('rooms.createNormalDescription')}
                disabled={submitting || connectionStatus !== 'connected'}
                loading={creatingMode === 'normal'}
                onPress={() => { setActiveModeTooltip(null); void handleCreate('normal'); }}
                style={styles.normalCreateButton}
              >
                {t('rooms.createNormal')}
              </Button>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${t('rooms.createNormal')} ${t('rooms.modeInfo')}`}
                accessibilityState={{ expanded: activeModeTooltip === 'normal' }}
                onPress={() => setActiveModeTooltip(activeModeTooltip === 'normal' ? null : 'normal')}
                style={styles.modeInfoButton}
              >
                <Text style={styles.normalModeInfoText}>ⓘ</Text>
              </Pressable>
              {activeModeTooltip === 'normal' ? (
                <View pointerEvents="none" style={styles.modeTooltip}>
                  <Text style={styles.modeTooltipText}>{t('rooms.createNormalDescription')}</Text>
                </View>
              ) : null}
            </View>
            <View style={[styles.modeAction, activeModeTooltip === 'pro' && styles.activeModeAction]}>
              <Button
                accessibilityHint={t('rooms.createProDescription')}
                disabled={submitting || connectionStatus !== 'connected'}
                loading={creatingMode === 'pro'}
                onPress={() => { setActiveModeTooltip(null); void handleCreate('pro'); }}
                style={styles.proCreateButton}
                variant="ghost"
              >
                {t('rooms.createPro')}
              </Button>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${t('rooms.createPro')} ${t('rooms.modeInfo')}`}
                accessibilityState={{ expanded: activeModeTooltip === 'pro' }}
                onPress={() => setActiveModeTooltip(activeModeTooltip === 'pro' ? null : 'pro')}
                style={styles.modeInfoButton}
              >
                <Text style={styles.proModeInfoText}>ⓘ</Text>
              </Pressable>
              {activeModeTooltip === 'pro' ? (
                <View pointerEvents="none" style={styles.modeTooltip}>
                  <Text style={styles.modeTooltipText}>{t('rooms.createProDescription')}</Text>
                </View>
              ) : null}
            </View>
          </View>
        </View>

        <View style={styles.listSection}>
          <Text style={styles.sectionTitle}>{t('rooms.joinable')}</Text>
          <TextInput
            accessibilityLabel={t('rooms.searchRooms')}
            onChangeText={setSearch}
            placeholder={t('rooms.searchPlaceholder')}
            placeholderTextColor={colors.textMuted}
            style={styles.input}
            value={search}
          />

          {filteredRooms.map((room) => {
            const players = room.players.filter(
              (player, index, all) =>
                all.findIndex(
                  (candidate) => candidate.seatId === player.seatId,
                ) === index,
            );
            const humans = players.filter((player) => !player.isCOM);
            const hasCOM = players.some((player) => player.isCOM);
            const isActiveRoom = room.id === activeRoomId;
            const canJoin =
              !isActiveRoom &&
              ((room.status !== 'playing' &&
                humans.length < room.settings.maxPlayers) ||
                (room.status === 'playing' && hasCOM));
            const canWatch =
              !isActiveRoom &&
              room.status === 'playing' &&
              room.settings.allowSpectators;

            return (
              <View key={room.id} style={styles.roomCard}>
                <View style={styles.roomHeading}>
                  <View style={styles.roomTitleWrap}>
                    <View style={styles.roomTitleRow}>
                      <Text numberOfLines={1} style={styles.roomTitle}>
                        {room.name}
                      </Text>
                      {room.settings.gameMode === 'pro' ? (
                        <Text style={styles.proBadge}>{t('rooms.proBadge')}</Text>
                      ) : null}
                      {room.settings.comStrength === 'strong' ? (
                        <Text style={styles.proBadge}>{t('rooms.strongComBadge')}</Text>
                      ) : null}
                    </View>
                    <Text style={styles.roomMeta}>
                      {t('rooms.capacity', {
                        current: humans.length,
                        max: room.settings.maxPlayers,
                      })}
                      {t('rooms.pointsSuffix', {
                        points: room.settings.pointsToWin,
                      })}
                    </Text>
                  </View>
                  <Text style={styles.status}>
                    {room.status === 'playing'
                      ? t('rooms.statusPlaying')
                      : t('rooms.statusWaiting')}
                  </Text>
                </View>
                <Text numberOfLines={2} style={styles.players}>
                  {players.map((player) => player.name).join(', ') ||
                    t('rooms.noParticipants')}
                </Text>
                <View style={styles.roomActions}>
                  {canJoin ? (
                    <Button
                      disabled={
                        submitting || connectionStatus !== 'connected'
                      }
                      onPress={() => enterRoom(room.id, joinRoom)}
                      style={styles.roomAction}
                    >
                      {t('rooms.join')}
                    </Button>
                  ) : null}
                  {canWatch ? (
                    <Button
                      disabled={
                        submitting || connectionStatus !== 'connected'
                      }
                      onPress={() => enterRoom(room.id, watchRoom)}
                      style={styles.roomAction}
                      variant="secondary"
                    >
                      {t('rooms.watch')}
                    </Button>
                  ) : null}
                </View>
              </View>
            );
          })}

          {filteredRooms.length === 0 ? (
            <View style={styles.empty}>
              <Text style={styles.emptyText}>
                {search.trim()
                  ? t('rooms.noMatch')
                  : t('rooms.noneAvailable')}
              </Text>
            </View>
          ) : null}
        </View>
      </ScrollView>
      {!activeRoomId && <SupportWidget onOpenChange={setSupportOpen} />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  tutorialHint: {
    color: colors.textMuted,
    fontSize: 14,
    lineHeight: 20,
  },
  tutorialLink: {
    color: colors.gold,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
  pointsError: { color: colors.dangerText, fontSize: 14 },
  content: {
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
    gap: 18,
    padding: 18,
    paddingBottom: 42,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  brandWrap: {
    flex: 1,
    minWidth: 0,
  },
  settings: {
    minHeight: 42,
    paddingHorizontal: 10,
  },
  loadingState: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
    padding: 24,
  },
  loadingText: {
    color: colors.textMuted,
    fontSize: 16,
  },
  createCard: {
    gap: 14,
    padding: 18,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.panel,
  },
  createActions: {
    gap: 10,
  },
  modeAction: {
    position: 'relative',
  },
  activeModeAction: {
    zIndex: 2,
  },
  modeInfoButton: {
    position: 'absolute',
    right: 8,
    top: 6,
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  normalModeInfoText: {
    color: palette.roomCreation.proBackground,
    fontSize: 21,
  },
  proModeInfoText: {
    color: colors.text,
    fontSize: 21,
  },
  modeTooltip: {
    position: 'absolute',
    bottom: '100%',
    left: 0,
    right: 0,
    marginBottom: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.backgroundElevated,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  modeTooltipText: {
    color: colors.text,
    fontSize: 16,
    lineHeight: 23,
    textAlign: 'center',
  },
  normalCreateButton: {
    backgroundColor: palette.roomCreation.normalBackground,
    borderColor: palette.roomCreation.normalBorder,
    minHeight: 56,
    paddingVertical: 14,
    shadowColor: palette.roomCreation.proBackground,
    shadowOpacity: 0.24,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  proCreateButton: {
    backgroundColor: palette.roomCreation.proBackground,
    borderColor: palette.roomCreation.proBorder,
    minHeight: 56,
    paddingVertical: 14,
    shadowColor: palette.roomCreation.proBackground,
    shadowOpacity: 0.24,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 21,
    fontWeight: '800',
  },
  input: {
    minHeight: 50,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.backgroundElevated,
    color: colors.text,
    paddingHorizontal: 14,
    fontSize: 16,
  },
  fieldLabel: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '600',
    marginBottom: -6,
  },
  pointsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  label: {
    flex: 1,
    color: colors.text,
    fontSize: 16,
  },
  pointsInput: {
    width: 90,
    textAlign: 'center',
  },
  comStrengthOption: {
    minWidth: 72,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: 'center',
  },
  comStrengthOptionSelected: {
    borderColor: colors.gold,
  },
  comStrengthOptionText: {
    color: colors.textMuted,
    fontSize: 15,
    fontWeight: '600',
  },
  comStrengthOptionTextSelected: {
    color: colors.text,
  },
  listSection: {
    gap: 12,
    padding: 18,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.panel,
  },
  roomCard: {
    gap: 10,
    padding: 15,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.panel,
  },
  roomHeading: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  roomTitleWrap: {
    flex: 1,
    gap: 3,
  },
  roomTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  roomTitle: {
    flexShrink: 1,
    color: colors.text,
    fontSize: 19,
    fontWeight: '800',
  },
  proBadge: {
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
    backgroundColor: colors.panelStrong,
    color: colors.gold,
    fontSize: 11,
    fontWeight: '800',
  },
  roomMeta: {
    color: colors.textMuted,
    fontSize: 13,
  },
  status: {
    color: colors.gold,
    fontSize: 13,
    fontWeight: '700',
  },
  players: {
    color: colors.textMuted,
    fontSize: 14,
    lineHeight: 20,
  },
  roomActions: {
    flexDirection: 'row',
    gap: 10,
  },
  roomAction: {
    flex: 1,
  },
  empty: {
    minHeight: 100,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    color: colors.textMuted,
    fontSize: 15,
  },
});
