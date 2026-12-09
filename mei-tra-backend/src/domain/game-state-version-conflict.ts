/** 他の更新が先に保存され、この更新が適用されなかったことを表す。 */
export class GameStateVersionConflictError extends Error {
  constructor() {
    super('Game state version conflict');
    this.name = 'GameStateVersionConflictError';
  }
}
