import { Inject, Injectable, Logger } from '@nestjs/common';
import type { PlayerTitleKey } from '@contracts/titles';
import { toPublicPlayerTitles } from '../adapters/player-title-adapters';
import { playerTitlesEnabled, titlesToAward } from '../domain/player-titles';
import { IPlayerTitleRepository } from '../repositories/interfaces/player-title.repository.interface';
import type {
  PlayerTitleState,
  PublicPlayerTitles,
} from '../types/player-title.types';

/** Every method answers null (or false) while titles are switched off. */
@Injectable()
export class PlayerTitlesService {
  private readonly logger = new Logger(PlayerTitlesService.name);

  constructor(
    @Inject('IPlayerTitleRepository')
    private readonly titles: IPlayerTitleRepository,
  ) {}

  /**
   * Saves the titles whose conditions the player now meets. It runs when a match
   * ends and when anyone opens the player's titles, which is also what gives the
   * matches played before titles existed their titles.
   */
  async award(userId: string): Promise<PlayerTitleState | null> {
    if (!playerTitlesEnabled()) return null;
    const state = await this.titles.getState(userId);
    if (!state) return null;
    const added = titlesToAward(state);
    if (added.length === 0) return state;
    await this.titles.add(userId, added);
    return withEarned(state, added);
  }

  async getPublic(userId: string): Promise<PublicPlayerTitles | null> {
    if (!playerTitlesEnabled()) return null;
    const state = await this.titles.getState(userId);
    if (!state) return null;
    const added = titlesToAward(state);
    if (added.length > 0) {
      try {
        await this.titles.add(userId, added);
      } catch (error) {
        // What was read still shows; the next view saves it.
        this.logger.error(`Failed to save titles of user ${userId}:`, error);
      }
    }
    return toPublicPlayerTitles(withEarned(state, added));
  }

  async wear(userId: string, title: PlayerTitleKey | null): Promise<boolean> {
    return playerTitlesEnabled() && this.titles.wear(userId, title);
  }

  async markSeen(userId: string, titles: PlayerTitleKey[]): Promise<void> {
    if (!playerTitlesEnabled() || titles.length === 0) return;
    await this.titles.markSeen(userId, titles);
  }
}

function withEarned(
  state: PlayerTitleState,
  added: PlayerTitleKey[],
): PlayerTitleState {
  return {
    ...state,
    titles: state.titles.map((title) =>
      added.includes(title.key) ? { ...title, earned: true } : title,
    ),
  };
}
