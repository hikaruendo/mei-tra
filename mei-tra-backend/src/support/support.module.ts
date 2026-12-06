import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../database/database.module';
import { SupportController } from './support.controller';
import { SupportService } from './support.service';
import { SupportRepository } from './support.repository';
import { AnthropicSupportModel } from './support-model';
@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [SupportController],
  providers: [SupportService, SupportRepository, AnthropicSupportModel],
})
export class SupportModule {}
