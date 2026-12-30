'use client';

import React, { useEffect, useMemo, useState } from 'react';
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

interface PreGameTableProps {
  players: Player[];
  currentSeatId: string | null;
  isHost: boolean;
  onStart: () => void;
  onLeave: () => void;
  shuffleTeams?: () => void;
  teamNames?: TeamNames;
  onUpdateTeamNames?: (teamNames: TeamNames) => void;
  comPersonalities?: ComPersonalityChoices;
  onUpdateComPersonality?: (com: number, personality: ComPersonalityName | null) => void;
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
  shuffleTeams,
  teamNames,
  onUpdateTeamNames,
  comPersonalities,
  onUpdateComPersonality,
  onRemovePlayer,
}) => {
  const tRoot = useTranslations();
  const personalities = useComPersonalityChoices(comPersonalities, onUpdateComPersonality);
  const resolvedTeamNames = useMemo<TeamNames>(
    () => ({
      0: getTeamDisplayName(0, teamNames, (team) =>
        tRoot(team === 0 ? 'gameInfo.teamRed' : 'gameInfo.teamBlack'),
      ),
      1: getTeamDisplayName(1, teamNames, (team) =>
        tRoot(team === 0 ? 'gameInfo.teamRed' : 'gameInfo.teamBlack'),
      ),
    }),
    [teamNames, tRoot],
  );
  const [draftTeamNames, setDraftTeamNames] =
    useState<TeamNames>(resolvedTeamNames);
  const [isEditingTeamNames, setIsEditingTeamNames] = useState(false);

  const { 0: redName, 1: blackName } = resolvedTeamNames;
  // By name: every room update brings a new teamNames object, which must not
  // erase what the host is typing.
  useEffect(() => {
    setDraftTeamNames({ 0: redName, 1: blackName });
  }, [redName, blackName]);

  const ordered = currentSeatId
    ? getConsistentTableOrderWithSelfBottom(players, currentSeatId)
    : new Array(4).fill(undefined);

  const slots: Player[] = ordered.map((p, idx) => p ?? createEmptySlot(idx));

  const getTeamLabel = (team: Player['team']) =>
    getTeamDisplayName(team, teamNames, (fallbackTeam) =>
      tRoot(fallbackTeam === 0 ? 'gameInfo.teamRed' : 'gameInfo.teamBlack'),
    );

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
    onUpdateTeamNames?.(draftTeamNames);
    setIsEditingTeamNames(false);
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
                <PlayerAvatar player={player} size="medium" layout="inline" />
                <div className={styles.seatDetails}>
                  <span className={styles.teamBadge} title={getTeamLabel(player.team)}>
                    {getTeamLabel(player.team)}
                  </span>
                  {renderPersonality(player)}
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
                <div className={styles.teamNamePanel}>
                  <div className={styles.teamNameSummary}>
                    <span className={styles.teamNameSummaryLabel}>
                      {tRoot('room.teamNames')}
                    </span>
                    <span className={`${styles.teamNamePill} ${styles.teamRedPill}`} title={resolvedTeamNames[0]}>
                      {resolvedTeamNames[0]}
                    </span>
                    <span className={`${styles.teamNamePill} ${styles.teamBlackPill}`} title={resolvedTeamNames[1]}>
                      {resolvedTeamNames[1]}
                    </span>
                    <button
                      type="button"
                      className={styles.teamNameEditButton}
                      onClick={() => setIsEditingTeamNames((current) => !current)}
                    >
                      {tRoot(
                        isEditingTeamNames
                          ? 'common.close'
                          : 'room.editTeamNames',
                      )}
                    </button>
                  </div>
                  {isEditingTeamNames && (
                    <form
                      className={styles.teamNameForm}
                      onSubmit={handleTeamNameSubmit}
                    >
                      <div className={styles.teamNameFields}>
                        <label className={`${styles.teamNameField} ${styles.teamRedField}`}>
                          <span>{tRoot('room.teamRedName')}</span>
                          <input
                            type="text"
                            value={draftTeamNames[0] ?? ''}
                            onChange={(event) =>
                              setDraftTeamNames((current) => ({
                                ...current,
                                0: event.target.value,
                              }))
                            }
                            maxLength={16}
                          />
                        </label>
                        <label className={`${styles.teamNameField} ${styles.teamBlackField}`}>
                          <span>{tRoot('room.teamBlackName')}</span>
                          <input
                            type="text"
                            value={draftTeamNames[1] ?? ''}
                            onChange={(event) =>
                              setDraftTeamNames((current) => ({
                                ...current,
                                1: event.target.value,
                              }))
                            }
                            maxLength={16}
                          />
                        </label>
                      </div>
                      <button type="submit" className={styles.teamNameSaveButton}>
                        {tRoot('room.saveTeamNames')}
                      </button>
                    </form>
                  )}
                </div>
              )}
              <div className={styles.actions}>
                {shuffleTeams && (
                  <button type="button" className={styles.shuffleButton} onClick={shuffleTeams}>
                    {tRoot('room.shuffleTeams')}
                  </button>
                )}
                <button type="button" className={styles.startButton} onClick={onStart}>
                  {tRoot('room.start')}
                </button>
              </div>
            </>
          ) : (
            <p className={styles.waitingText}>{tRoot('room.waitingForHost')}</p>
          )}
        </div>
      </section>
    </div>
  );
};
