import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { SupabaseRoomRepository } from './implementations/supabase-room.repository';
import { SupabaseGameStateRepository } from './implementations/supabase-game-state.repository';
import { SupabaseUserProfileRepository } from './implementations/supabase-user-profile.repository';
import { SupabaseChatRoomRepository } from './implementations/supabase-chat-room.repository';
import { SupabaseChatMessageRepository } from './implementations/supabase-chat-message.repository';
import { SupabaseChatModerationRepository } from './implementations/supabase-chat-moderation.repository';
import { SupabaseGameHistoryRepository } from './implementations/supabase-game-history.repository';
import { SupabaseRoomMembershipRepository } from './implementations/supabase-room-membership.repository';
import { SupabaseLeaderboardRepository } from './implementations/supabase-leaderboard.repository';
import { SupabasePlayerTitleRepository } from './implementations/supabase-player-title.repository';
import { SupabaseService } from '../database/supabase.service';
import { RoomCache } from './room-cache';
import { SupabaseSupportRepository } from './implementations/supabase-support.repository';

@Module({
  imports: [DatabaseModule],
  providers: [
    RoomCache,
    {
      provide: 'SUPABASE_CLIENT',
      useFactory: (supabaseService: SupabaseService) => supabaseService.client,
      inject: [SupabaseService],
    },
    {
      provide: 'IRoomRepository',
      useClass: SupabaseRoomRepository,
    },
    {
      provide: 'IGameStateRepository',
      useClass: SupabaseGameStateRepository,
    },
    {
      provide: 'IUserProfileRepository',
      useClass: SupabaseUserProfileRepository,
    },
    {
      provide: 'IChatRoomRepository',
      useClass: SupabaseChatRoomRepository,
    },
    {
      provide: 'IChatMessageRepository',
      useClass: SupabaseChatMessageRepository,
    },
    {
      provide: 'IChatModerationRepository',
      useClass: SupabaseChatModerationRepository,
    },
    {
      provide: 'IGameHistoryRepository',
      useClass: SupabaseGameHistoryRepository,
    },
    {
      provide: 'IRoomMembershipRepository',
      useClass: SupabaseRoomMembershipRepository,
    },
    {
      provide: 'ILeaderboardRepository',
      useClass: SupabaseLeaderboardRepository,
    },
    {
      provide: 'IPlayerTitleRepository',
      useClass: SupabasePlayerTitleRepository,
    },
    {
      provide: 'ISupportRepository',
      useClass: SupabaseSupportRepository,
    },
  ],
  exports: [
    'SUPABASE_CLIENT',
    'IRoomRepository',
    'IGameStateRepository',
    'IUserProfileRepository',
    'IChatRoomRepository',
    'IChatMessageRepository',
    'IChatModerationRepository',
    'IGameHistoryRepository',
    'IRoomMembershipRepository',
    'ILeaderboardRepository',
    'IPlayerTitleRepository',
    'ISupportRepository',
  ],
})
export class RepositoriesModule {}
