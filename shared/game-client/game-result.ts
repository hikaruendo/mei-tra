import type {
  GameOverPayload,
  PlayerContract,
  Team,
  TeamNames,
} from "@meitra/contracts/game";
import type { SeatId } from "@meitra/contracts/ids";

export const GAME_RESULT_REVEAL_MS = 4000;

export type GameResultViewerRole = "winner" | "loser" | "spectator";

export interface GameResultMember {
  seatId: SeatId;
  name: string;
  initial: string;
  isCOM: boolean;
}

export interface GameResultTeam {
  team: Team;
  total: number;
  members: GameResultMember[];
}

export interface GameResultSnapshot {
  token: number;
  winningTeam: Team;
  viewerRole: GameResultViewerRole;
  teams: [GameResultTeam, GameResultTeam];
  teamNames?: TeamNames;
}

/** 敗北の演出は敗者、それ以外の演出は勝者のチームを表示する。 */
export const getGameResultRevealTeam = (
  result: GameResultSnapshot,
): GameResultTeam => result.teams[result.viewerRole === "loser" ? 1 : 0];

export const resolveWinningTeam = (
  payload: Pick<GameOverPayload, "winner" | "winningTeam">,
): Team | null => {
  if (payload.winningTeam === 0 || payload.winningTeam === 1) {
    return payload.winningTeam;
  }
  if (payload.winner === "Team 0") return 0;
  if (payload.winner === "Team 1") return 1;
  return null;
};

/** 同じ点数の再戦を区別し、別対局から遅れて届いた終了通知を除外する。 */
export const gameResultKey = (
  identity: { roomId: string; matchId?: string },
  payload: GameOverPayload,
): string | null => {
  if (
    identity.matchId &&
    payload.matchId &&
    identity.matchId !== payload.matchId
  ) {
    return null;
  }
  const winner = resolveWinningTeam(payload);
  if (winner === null) return null;
  const matchId = identity.matchId ?? payload.matchId;
  return JSON.stringify(
    matchId
      ? [identity.roomId, matchId]
      : [
          identity.roomId,
          winner,
          payload.finalScores[0]?.total,
          payload.finalScores[1]?.total,
        ],
  );
};

const initialFor = (name: string): string =>
  Array.from(name.trim())[0]?.toLocaleUpperCase() ?? "?";

export const buildGameResultSnapshot = ({
  payload,
  players,
  viewerSeatId,
  isSpectator,
  teamNames,
  token,
}: {
  payload: GameOverPayload;
  players: readonly PlayerContract[];
  viewerSeatId: SeatId | string | null;
  isSpectator: boolean;
  teamNames?: TeamNames;
  token: number;
}): GameResultSnapshot | null => {
  const winningTeam = resolveWinningTeam(payload);
  if (winningTeam === null) return null;

  const viewer = players.find((player) => player.seatId === viewerSeatId);
  const viewerRole: GameResultViewerRole =
    isSpectator || !viewer
      ? "spectator"
      : viewer.team === winningTeam
        ? "winner"
        : "loser";
  const losingTeam: Team = winningTeam === 0 ? 1 : 0;
  const makeTeam = (team: Team): GameResultTeam => ({
    team,
    total: payload.finalScores[team]?.total ?? 0,
    members: players
      .filter((player) => player.team === team)
      .map((player) => ({
        seatId: player.seatId,
        name: player.name,
        initial: initialFor(player.name),
        isCOM: player.isCOM === true,
      })),
  });

  return {
    token,
    winningTeam,
    viewerRole,
    teams: [makeTeam(winningTeam), makeTeam(losingTeam)],
    teamNames,
  };
};
