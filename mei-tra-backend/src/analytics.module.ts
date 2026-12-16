import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { AnalyticsController } from './controllers/analytics.controller';
import { AnalyticsRelayService } from './services/analytics-relay.service';

@Module({
  imports: [AuthModule],
  controllers: [AnalyticsController],
  providers: [AnalyticsRelayService],
})
export class AnalyticsModule {}
