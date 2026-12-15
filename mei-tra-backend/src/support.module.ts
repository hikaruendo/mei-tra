import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { RepositoriesModule } from './repositories/repositories.module';
import { DatabaseModule } from './database/database.module';
import { SupportController } from './controllers/support.controller';
import { SupportService } from './services/support.service';
import { AnthropicSupportModel } from './adapters/anthropic-support-model';
import { OllamaSupportModel } from './adapters/ollama-support-model';
import { ResendSupportNotifier } from './adapters/resend-support-notifier';

@Module({
  imports: [AuthModule, RepositoriesModule, DatabaseModule],
  controllers: [SupportController],
  providers: [
    SupportService,
    { provide: 'ISupportApiModel', useClass: AnthropicSupportModel },
    { provide: 'ISupportLocalModel', useClass: OllamaSupportModel },
    { provide: 'ISupportNotifier', useClass: ResendSupportNotifier },
  ],
})
export class SupportModule {}
