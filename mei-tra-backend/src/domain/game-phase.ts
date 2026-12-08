import type { GamePhase } from '../types/game.types';

/** Both newly created and restored waiting rooms have no started game. */
export function hasStartedGamePhase(phase: GamePhase): boolean {
  return phase !== null && phase !== 'waiting';
}
