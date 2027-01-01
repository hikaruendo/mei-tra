import { Inject, Injectable } from '@nestjs/common';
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
  constructor(
    @Inject('IPlayerTitleRepository')
    private readonly titles: IPlayerTitleRepository,
  ) {}

  /**
   * Saves the titles whose conditions the player now meets. It runs when a match
   * ends and when a player opens their own titles, which is also what gives the
   * matches played before titles existed their titles.
   */
  async award(userId: string): Promise<PlayerTitleState | null> {
    if (!playerTitlesEnabled()) return null;
    const state = await this.titles.getState(userId);
    if (!state) return null;
    const added = titlesToAward(state);
    if (added.length === 0) return state;
    await this.titles.add(userId, added);
    return {
      ...state,
      titles: state.titles.map((title) =>
        added.includes(title.key) ? { ...title, earned: true } : title,
      ),
    };
  }

  async getPublic(userId: string): Promise<PublicPlayerTitles | null> {
    if (!playerTitlesEnabled()) return null;
    const state = await this.titles.getState(userId);
    return state ? toPublicPlayerTitles(state) : null;
  }

  async wear(userId: string, title: PlayerTitleKey | null): Promise<boolean> {
    return playerTitlesEnabled() && this.titles.wear(userId, title);
  }

  async markSeen(userId: string, titles: PlayerTitleKey[]): Promise<void> {
    if (!playerTitlesEnabled() || titles.length === 0) return;
    await this.titles.markSeen(userId, titles);
  }
}
