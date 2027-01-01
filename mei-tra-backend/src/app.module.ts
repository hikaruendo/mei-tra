import { SupportModule } from './support.module';
import { AnalyticsModule } from './analytics.module';
import { Module, Type } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { AppController } from './app.controller';
import { HealthController } from './controllers/health.controller';
import { AppService } from './app.service';
import { GameModule } from './game.module';
import { SocialModule } from './social.module';
import { AuthModule } from './auth/auth.module';
import { UserProfileController } from './controllers/user-profile.controller';
import { DatabaseModule } from './database/database.module';
import { RepositoriesModule } from './repositories/repositories.module';
import { SentryModule, SentryGlobalFilter } from '@sentry/nestjs/setup';
import { APP_FILTER } from '@nestjs/core';
import { PlayerTitlesModule } from './player-titles.module';
import { PushNotificationModule } from './push/push-notification.module';
import { PublicPlayerProfileController } from './controllers/public-player-profile.controller';
import { GetPublicPlayerProfileUseCase } from './use-cases/get-public-player-profile.use-case';

@Module({
  imports: [
    SentryModule.forRoot(),
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env.local', '.env.development', '.env'],
    }),
    ScheduleModule.forRoot(),
    DatabaseModule,
    AuthModule,
    GameModule,
    SocialModule,
    RepositoriesModule,
    PushNotificationModule,
    SupportModule,
    AnalyticsModule,
    PlayerTitlesModule,
  ],
  controllers: [
    AppController,
    HealthController,
    UserProfileController,
    PublicPlayerProfileController,
  ],
  providers: [
    {
      provide: APP_FILTER,
      useClass: SentryGlobalFilter as unknown as Type<unknown>,
    },
    AppService,
    GetPublicPlayerProfileUseCase,
  ],
})
export class AppModule {}
