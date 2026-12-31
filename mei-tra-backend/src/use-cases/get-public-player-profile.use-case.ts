import { Inject, Injectable, Logger } from '@nestjs/common';
import { IIdentityProvider } from '../identity/interfaces/identity-provider.interface';
import { IUserProfileRepository } from '../repositories/interfaces/user-profile.repository.interface';
import { ILeaderboardRepository } from '../repositories/interfaces/leaderboard.repository.interface';
import { PlayerTitlesService } from '../services/player-titles.service';
import type { PublicPlayerTitles } from '../types/player-title.types';
import type { PublicPlayerProfile } from '../types/public-player-profile.types';

@Injectable()
export class GetPublicPlayerProfileUseCase {
  private readonly logger = new Logger(GetPublicPlayerProfileUseCase.name);

  constructor(
    @Inject('IIdentityProvider') private readonly identities: IIdentityProvider,
    @Inject('IUserProfileRepository')
    private readonly profiles: IUserProfileRepository,
    @Inject('ILeaderboardRepository')
    private readonly leaderboard: ILeaderboardRepository,
    private readonly playerTitles: PlayerTitlesService,
  ) {}

  async execute(userId: string): Promise<PublicPlayerProfile | null> {
    const [identity, profile] = await Promise.all([
      this.identities.findUserById(userId),
      this.profiles.findById(userId),
    ]);
    if (
      !identity ||
      identity.isAnonymous ||
      !profile ||
      profile.accountDeletionStartedAt
    ) {
      return null;
    }
    // Reuse the canonical ranked-match aggregation, including forfeits.
    // The target's own result is returned even outside the top 100 or below
    // the ranking's publication threshold, so no second stats writer is needed.
    const [normal, pro, titles] = await Promise.all([
      this.leaderboard.getWinRateLeaderboard('normal', userId),
      this.leaderboard.getWinRateLeaderboard('pro', userId),
      this.getTitles(userId),
    ]);
    return {
      profile: {
        id: profile.id,
        displayName: profile.displayName,
        avatarUrl: profile.avatarUrl,
      },
      records: { normal: normal.me, pro: pro.me },
      titles,
    };
  }

  /** The avatar and record still show when the titles cannot be read. */
  private async getTitles(userId: string): Promise<PublicPlayerTitles | null> {
    try {
      return await this.playerTitles.getPublic(userId);
    } catch (error) {
      this.logger.error(`Failed to load titles of user ${userId}:`, error);
      return null;
    }
  }
}
