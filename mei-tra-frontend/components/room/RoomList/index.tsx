import { canJoinPlayingRoom } from '@meitra/game-client/joinable-seat';
import { defaultPointsToWin, parsePointsToWinInput } from '@meitra/game-client/room-preferences';
import React, { useEffect, useState, useMemo, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { useServerErrorText } from '@/hooks/useServerErrorText';
import { Link } from '@/i18n/routing';
import { useRoom } from '@/hooks/useRoom';
import { useBackendStatus } from '@/hooks/useBackendStatus';
import { useAuth } from '@/hooks/useAuth';
import { GameLogNotice } from '@/components/profile/GameLogNotice';
import { SupportWidget } from '@/components/support/SupportWidget';
import { ComPersonalityPicker } from '@/components/room/ComPersonalityPicker';
import { RoomStatus } from '@/types/room.types';
import { AUTO_COM_PERSONALITIES, MAX_POINTS_TO_WIN, MIN_POINTS_TO_WIN, isComStrength, type ComStrength, type GameMode } from '@contracts/room';
import { ConnectionUser } from '@/types/game.types';
import styles from './index.module.scss';

const getStatusText = (status: RoomStatus, t: (key: string) => string) => {
  switch (status) {
    case RoomStatus.WAITING:
      return t('room.statusWaiting');
    case RoomStatus.READY:
      return t('room.statusReady');
    case RoomStatus.PLAYING:
      return t('room.statusPlaying');
    default:
      return status;
  }
};

const getStatusClass = (status: RoomStatus) => {
  switch (status) {
    case RoomStatus.WAITING:
      return styles.statusWaiting;
    case RoomStatus.READY:
      return styles.statusReady;
    case RoomStatus.PLAYING:
      return styles.statusPlaying;
    default:
      return '';
  }
};

interface RoomListProps {
  isConnected?: boolean;
  isConnecting?: boolean;
  users?: ConnectionUser[];
  currentSeatId?: string | null;
  onRoomEntered?: (roomId: string) => void;
}

export const RoomList: React.FC<RoomListProps> = ({
  isConnected,
  isConnecting,
  users = [],
  currentSeatId: currentSeatIdProp = null,
  onRoomEntered,
}) => {
  const t = useTranslations();
  const serverErrorText = useServerErrorText();
  const { user } = useAuth();
  const memoizedUsers = useMemo(() => users, [users]);
  const {
    availableRooms,
    comStrengths,
    comPersonalities,
    createRoom,
    joinRoom,
    watchRoom,
    error,
    currentRoom,
    isConnected: roomSocketConnected,
    isConnecting: roomSocketConnecting,
  } = useRoom({ users: memoizedUsers, currentSeatId: currentSeatIdProp ?? null });
  const [newRoomName, setNewRoomName] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [pointsDraft, setPointsDraft] = useState<{ userId: string | null; value: string } | null>(null);
  const savedDefault = defaultPointsToWin(
    user?.profile?.id === user?.id ? user?.profile?.preferences?.defaultPointsToWin : undefined,
    user?.isAnonymous,
  );
  const pointsToWin = pointsDraft && pointsDraft.userId === (user?.id ?? null) ? pointsDraft.value : String(savedDefault);
  const [pointsError, setPointsError] = useState<string | null>(null);
  const [comStrength, setComStrength] = useState<ComStrength>('strong');
  const canChooseStrength = comStrengths.includes('strong');
  const chosenStrength: ComStrength = canChooseStrength ? comStrength : 'normal';
  const [personalityChoices, setPersonalityChoices] = useState(AUTO_COM_PERSONALITIES);
  const canChoosePersonality = chosenStrength === 'strong' && comPersonalities.length > 0;
  const [isCreatingRoom, setIsCreatingRoom] = useState(false);
  const [activeModeTooltip, setActiveModeTooltip] = useState<GameMode | null>(null);
  const creatingRoomRef = useRef(false);
  const { backendStatus, isLoading } = useBackendStatus();
  const effectiveIsConnected = isConnected ?? roomSocketConnected;
  const effectiveIsConnecting = isConnecting ?? roomSocketConnecting;
  const isSocketReady = Boolean(effectiveIsConnected && !effectiveIsConnecting);
  const disableRoomActions = backendStatus.isStarting || !isSocketReady;

  const filteredRooms = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();

    if (!normalizedQuery) {
      return availableRooms;
    }

    return availableRooms.filter((room) =>
      room.name.toLowerCase().includes(normalizedQuery)
    );
  }, [availableRooms, searchQuery]);

  useEffect(() => {
    if (!currentRoom?.id || !onRoomEntered) {
      return;
    }

    onRoomEntered(currentRoom.id);
  }, [currentRoom?.id, onRoomEntered]);

  const handleCreateRoom = async (gameMode: GameMode) => {
    if (disableRoomActions || creatingRoomRef.current) return;
    const points = parsePointsToWinInput(pointsToWin);
    if (points === null) { setPointsError(t('room.invalidVictoryPoints')); return; }
    setPointsError(null);
    creatingRoomRef.current = true;
    setIsCreatingRoom(true);
    const hostDisplayName =
      user?.profile?.displayName?.trim() ||
      user?.profile?.username?.trim() ||
      user?.email?.split('@')[0]?.trim() ||
      'Host';
    const fallbackRoomName = t('room.defaultRoomName', { name: hostDisplayName });
    try {
      const created = await createRoom(newRoomName.trim() || fallbackRoomName, points, gameMode, chosenStrength, canChoosePersonality ? personalityChoices : undefined);
      if (created) {
        setNewRoomName('');
        setPointsDraft(null);
        setComStrength('strong');
        setPersonalityChoices(AUTO_COM_PERSONALITIES);
      }
    } finally {
      creatingRoomRef.current = false;
      setIsCreatingRoom(false);
    }
  };

  return (
    <div className={styles.container}>
      <GameLogNotice />
      <section className={`${styles.panel} ${styles.createPanel}`} aria-labelledby="room-create-title">
        <h2 id="room-create-title" className={styles.sectionTitle}>{t('room.create')}</h2>
        <div className={styles.tutorialHint}>
          <p className={styles.tutorialHintText}>{t('room.tutorialHint')}</p>
          <Link href="/tutorial" className={styles.tutorialButton}>{t('room.tutorialLink')}</Link>
        </div>
        <form noValidate onSubmit={(event) => { event.preventDefault(); void handleCreateRoom('normal'); }} className={styles.createForm}>
          <div className={`${styles.formFields} ${canChooseStrength ? styles.withStrength : ''}`}>
            <label className={styles.field}>
              <span className={styles.fieldLabel}>{t('room.roomNameLabel')}</span>
              <input
                type="text"
                value={newRoomName}
                onChange={(e) => setNewRoomName(e.target.value)}
                placeholder={t('room.roomName')}
                className={styles.input}
              />
            </label>
            <label className={styles.field}>
              <span className={styles.fieldLabel}>{t('room.pointsToWin')}</span>
              <input
                type="number"
                min={MIN_POINTS_TO_WIN}
                max={MAX_POINTS_TO_WIN}
                step={1}
                value={pointsToWin}
                onChange={(event) => { setPointsDraft({ userId: user?.id ?? null, value: event.target.value }); setPointsError(null); }}
                className={styles.pointsToWinInput}
              />
            </label>
            {canChooseStrength ? (
              <label className={styles.field}>
                <span className={styles.fieldLabel}>{t('room.comStrength')}</span>
                <select
                  value={comStrength}
                  onChange={(event) => { if (isComStrength(event.target.value)) setComStrength(event.target.value); }}
                  className={styles.comStrengthSelect}
                >
                  <option value="normal">{t('room.comStrengthNormal')}</option>
                  <option value="strong">{t('room.comStrengthStrong')}</option>
                </select>
              </label>
            ) : null}
          </div>
          {canChoosePersonality ? (
            <ComPersonalityPicker offered={comPersonalities} choices={personalityChoices} onChange={setPersonalityChoices} />
          ) : null}
          <div className={styles.createActions}>
            <div className={styles.modeAction} data-tooltip-open={activeModeTooltip === 'normal'}>
              <button
                type="submit"
                className={styles.createButton}
                disabled={disableRoomActions || isCreatingRoom}
                aria-describedby="room-mode-normal-description"
              >
                {t('room.createNormal')}
              </button>
              <button
                type="button"
                className={styles.modeInfoButton}
                aria-label={`${t('room.createNormal')} ${t('room.modeInfo')}`}
                aria-describedby="room-mode-normal-description"
                aria-expanded={activeModeTooltip === 'normal'}
                onClick={() => setActiveModeTooltip(activeModeTooltip === 'normal' ? null : 'normal')}
              >
                ⓘ
              </button>
              <span id="room-mode-normal-description" role="tooltip" className={styles.modeTooltip}>
                {t('room.createNormalDescription')}
              </span>
            </div>
            <div className={styles.modeAction} data-tooltip-open={activeModeTooltip === 'pro'}>
              <button
                type="button"
                className={`${styles.createButton} ${styles.createProButton}`}
                disabled={disableRoomActions || isCreatingRoom}
                onClick={() => { void handleCreateRoom('pro'); }}
                aria-describedby="room-mode-pro-description"
              >
                {t('room.createPro')}
              </button>
              <button
                type="button"
                className={`${styles.modeInfoButton} ${styles.proModeInfoButton}`}
                aria-label={`${t('room.createPro')} ${t('room.modeInfo')}`}
                aria-describedby="room-mode-pro-description"
                aria-expanded={activeModeTooltip === 'pro'}
                onClick={() => setActiveModeTooltip(activeModeTooltip === 'pro' ? null : 'pro')}
              >
                ⓘ
              </button>
              <span id="room-mode-pro-description" role="tooltip" className={styles.modeTooltip}>
                {t('room.createProDescription')}
              </span>
            </div>
          </div>
        </form>
        {pointsError ? <p role="alert" className={styles.error}>{pointsError}</p> : null}
        {!isLoading && backendStatus.status !== 'ok' && (
          <div className={`${styles.backendStatus} ${styles[`status-${backendStatus.status}`]}`}>
            {backendStatus.status === 'degraded' && t('room.backendStatus.degraded')}
            {backendStatus.status === 'error' && t('room.backendStatus.error')}
          </div>
        )}
        {backendStatus.isStarting && (
          <div className={styles.startingMessage}>
            {t('room.backendStatus.starting')}
          </div>
        )}
        {effectiveIsConnecting && <div className={styles.connecting}>{t('room.connecting')}</div>}
        {!effectiveIsConnected && !effectiveIsConnecting && <div className={styles.error}>{t('room.notConnected')}</div>}
        {error && <div className={styles.error}>{serverErrorText(error)}</div>}
      </section>

      <section className={`${styles.panel} ${styles.listPanel}`} aria-labelledby="room-list-title">
        <h2 id="room-list-title" className={styles.sectionTitle}>{t('room.title')}</h2>
        <div className={styles.searchRow}>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label={t('room.search')}
            placeholder={t('room.search')}
            className={styles.searchInput}
          />
        </div>
        <div className={styles.roomList}>
          {filteredRooms.map((room) => {
            const displayPlayers = room.players
              .filter(
                (player, index, players) =>
                  players.findIndex(
                    (candidate) => candidate.seatId === player.seatId,
                  ) === index,
              )
              .slice(0, room.settings.maxPlayers);
            const actualPlayerCount = displayPlayers.filter((p) => !p.isCOM).length;
            return (
              <div key={room.id} className={styles.roomItem}>
                <div className={styles.roomInfo}>
                  <div className={styles.roomTitleRow}>
                    <h3 title={room.name}>{room.name}</h3>
                    {room.settings.gameMode === 'pro' && (
                      <span className={styles.proBadge}>{t('room.proBadge')}</span>
                    )}
                    {room.settings.comStrength === 'strong' && (
                      <span className={styles.strongComBadge}>{t('room.strongComBadge')}</span>
                    )}
                  </div>
                  <p>{t('room.players')}: {actualPlayerCount}/{room.settings.maxPlayers}</p>
                  <p className={`${styles.status} ${getStatusClass(room.status)}`}>
                    {t('room.status')}: {getStatusText(room.status, t)}
                  </p>
                  <ul className={styles.playerList}>
                    {displayPlayers.map((player, index) => (
                      <li
                        key={`${player.seatId}-${index}`}
                        className={styles.playerItem}
                      >
                        <span className={styles.playerName} title={player.name}>{player.name}</span>
                        {player.isHost && <span className={styles.hostLabel}>{t('room.host')}</span>}
                      </li>
                    ))}
                  </ul>
                </div>
                {(() => {
                  const isPlayingRoom = room.status === RoomStatus.PLAYING;
                  const canJoin =
                    (!isPlayingRoom && actualPlayerCount < room.settings.maxPlayers) ||
                    (isPlayingRoom && canJoinPlayingRoom(room, user?.id));
                  const canWatch =
                    isPlayingRoom && room.settings.allowSpectators;
                  return currentRoom?.id !== room.id && (
                    <>
                      {canJoin && (
                        <button
                          onClick={() => joinRoom(room.id)}
                          className={styles.joinButton}
                          disabled={disableRoomActions}
                        >
                          {t('room.join')}
                        </button>
                      )}
                      {canWatch && (
                        <button
                          onClick={() => watchRoom(room.id)}
                          className={styles.watchButton}
                          disabled={disableRoomActions}
                        >
                          {t('room.watch')}
                        </button>
                      )}
                    </>
                  );
                })()}
              </div>
            );
          })}
        </div>
        {filteredRooms.length === 0 && (
          <div className={styles.emptyState}>
            {searchQuery.trim() ? t('room.noSearchResults') : t('room.noRooms')}
          </div>
        )}
      </section>
      <SupportWidget />
    </div>
  );
};
