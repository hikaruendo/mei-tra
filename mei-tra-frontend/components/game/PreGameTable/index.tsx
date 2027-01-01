'use client';

import React from 'react';
import { useTranslations } from 'next-intl';
import { Player, TeamNames } from '@/types/game.types';
import { PlayerAvatar } from '@/components/game/PlayerAvatar';
import { getConsistentTableOrderWithSelfBottom } from '@/lib/utils/tableOrder';
import { getTeamDisplayName } from '@/lib/utils/teamLabels';
import styles from './index.module.scss';
import { asSeatId } from '@contracts/ids';
import type { ComPersonalityName } from '@contracts/game';
import type { ComPersonalityChoices } from '@contracts/room';
import { useComPersonalityChoices } from '@/hooks/useComPersonalityChoices';
import type { ComPersonalityResult } from '@meitra/game-client/com-personality-taps';
import { useTeamNameDrafts } from '@/hooks/useTeamNameDrafts';

interface PreGameTableProps {
  players: Player[];
  currentSeatId: string | null;
  isHost: boolean;
  onStart: () => void;
  onLeave: () => void;
  /** The chat button, which opens its own panel. */
  chat?: React.ReactNode;
  shuffleTeams?: () => void;
  teamNames?: TeamNames;
  onUpdateTeamNames?: (teamNames: TeamNames) => Promise<boolean>;
  comPersonalities?: ComPersonalityChoices;
  onUpdateComPersonality?: (com: number, personality: ComPersonalityName | null) => Promise<ComPersonalityResult>;
  onRemovePlayer?: (seatId: string) => void;
}

const positions = ['bottom', 'left', 'top', 'right'] as const;

function createEmptySlot(index: number): Player {
  return {
    socketId: `empty-${index}`,
    seatId: asSeatId(`empty-${index}`),
    name: 'COM',
    team: (index % 2) as Player['team'],
    handCount: 0,
    isCOM: true,
  };
}

export const PreGameTable: React.FC<PreGameTableProps> = ({
  players,
  currentSeatId,
  isHost,
  onStart,
  onLeave,
  chat,
  shuffleTeams,
  teamNames,
  onUpdateTeamNames,
  comPersonalities,
  onUpdateComPersonality,
  onRemovePlayer,
}) => {
  const tRoot = useTranslations();
  const personalities = useComPersonalityChoices(comPersonalities, onUpdateComPersonality);
  const ordered = currentSeatId
    ? getConsistentTableOrderWithSelfBottom(players, currentSeatId)
    : new Array(4).fill(undefined);

  const slots: Player[] = ordered.map((p, idx) => p ?? createEmptySlot(idx));

  const getTeamLabel = (team: Player['team']) =>
    getTeamDisplayName(team, teamNames, (fallbackTeam) =>
      tRoot(fallbackTeam === 0 ? 'gameInfo.teamRed' : 'gameInfo.teamBlack'),
    );

  const teamNameDrafts = useTeamNameDrafts(
    { 0: getTeamLabel(0), 1: getTeamLabel(1) },
    { 0: tRoot('gameInfo.teamRed'), 1: tRoot('gameInfo.teamBlack') },
    onUpdateTeamNames,
  );

  // A name still in a field is what the host sees, so the game starts with it.
  // Names cannot change after the start: wait until this one is stored.
  const handleStart = async () => {
    if (await teamNameDrafts.save()) onStart();
  };

  const personalityText = (choice: ComPersonalityName | null) => ({
    name: tRoot(`comPersonality.${choice ?? 'auto'}.name`),
    description: tRoot(`comPersonality.${choice ?? 'auto'}.description`),
  });

  const renderPersonality = (player: Player) => {
    const choice = personalities.ofSeat(player);
    if (choice === undefined) return null;
    const { name, description } = personalityText(choice);
    return isHost ? (
      <button
        type="button"
        className={styles.personalityButton}
        title={description}
        aria-label={tRoot('comPersonality.label', { com: player.name, personality: name })}
        onClick={() => personalities.tap(player.name)}
      >
        {name}
      </button>
    ) : (
      <span className={styles.personality} title={description}>{name}</span>
    );
  };

  const canChoosePersonality = slots.some((player) => personalities.ofSeat(player) !== undefined);
  const tappedText = personalities.lastTapped === undefined ? null : personalityText(personalities.lastTapped);

  const handleTeamNameSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    void teamNameDrafts.save();
  };

  return (
    <div className={`${styles.container} ${isHost ? '' : styles.guest}`}>
      <section className={styles.panel}>
        <header className={styles.header}>
          <h2 className={styles.title}>{tRoot('room.waitingRoomTitle')}</h2>
          <button type="button" className={styles.leaveButton} onClick={onLeave}>
            {tRoot('common.leave')}
          </button>
        </header>

        <div className={styles.playerPositions}>
          {slots.map((player, idx) => (
            <div
              key={player.seatId}
              className={`${styles.playerSeat} ${styles[positions[idx]]} ${
                player.team === 0 ? styles.teamRed : styles.teamBlack
              }`}
            >
              <div className={styles.seatContent}>
                <PlayerAvatar player={player} size="medium" layout="inline" note={renderPersonality(player)} />
                <div className={styles.seatDetails}>
                  <span className={styles.teamBadge} title={getTeamLabel(player.team)}>
                    {getTeamLabel(player.team)}
                  </span>
                  {isHost &&
                    onRemovePlayer &&
                    !player.isCOM &&
                    player.seatId !== currentSeatId && (
                      <button
                        type="button"
                        className={styles.seatActionButton}
                        onClick={() => onRemovePlayer(player.seatId)}
                      >
                        {tRoot('room.removePlayer')}
                      </button>
                    )}
                </div>
              </div>
            </div>
          ))}
          <div className={styles.center} aria-hidden="true" />
        </div>

        <div className={styles.controls}>
          {isHost ? (
            <>
              {canChoosePersonality && (
                <p className={styles.personalityHint} aria-live="polite">
                  {tappedText ? (
                    <>
                      <strong>
                        {tRoot('comPersonality.label', { com: personalities.lastTappedName, personality: tappedText.name })}
                      </strong>
                      <br />
                      {tappedText.description}
                    </>
                  ) : (
                    tRoot('comPersonality.hint')
                  )}
                </p>
              )}
              {onUpdateTeamNames && (
                <form
                  className={styles.teamNameForm}
                  onSubmit={handleTeamNameSubmit}
                >
                  <h3 className={styles.teamNamesTitle}>{tRoot('room.teamNames')}</h3>
                  <div className={styles.teamNameFields}>
                    <label className={`${styles.teamNameField} ${styles.teamRedField}`}>
                      <span>{tRoot('room.teamRedName')}</span>
                      <input
                        type="text"
                        value={teamNameDrafts.names[0]}
                        onChange={(event) => teamNameDrafts.type(0, event.target.value)}
                        maxLength={16}
                      />
                    </label>
                    <label className={`${styles.teamNameField} ${styles.teamBlackField}`}>
                      <span>{tRoot('room.teamBlackName')}</span>
                      <input
                        type="text"
                        value={teamNameDrafts.names[1]}
                        onChange={(event) => teamNameDrafts.type(1, event.target.value)}
                        maxLength={16}
                      />
                    </label>
                  </div>
                  <button type="submit" className={styles.teamNameSaveButton} disabled={!teamNameDrafts.changed}>
                    {tRoot('room.saveTeamNames')}
                  </button>
                </form>
              )}
            </>
          ) : (
            <p className={styles.waitingText}>{tRoot('room.waitingForHost')}</p>
          )}
          <div className={styles.actions}>
            <div className={styles.sideActions}>
              {isHost && shuffleTeams && (
                <button type="button" className={styles.shuffleButton} onClick={shuffleTeams}>
                  {tRoot('room.shuffleTeams')}
                </button>
              )}
              {chat}
            </div>
            {isHost && (
              <button type="button" className={styles.startButton} onClick={handleStart} disabled={personalities.unsent}>
                <span className={styles.startLabel}>{tRoot('room.start')}</span>
              </button>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
