import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { RepositoriesModule } from './repositories/repositories.module';
import { SupportController } from './controllers/support.controller';
import { SupportService } from './services/support.service';
import { AnthropicSupportModel } from './adapters/anthropic-support-model';
import { OllamaSupportModel } from './adapters/ollama-support-model';

@Module({
  imports: [AuthModule, RepositoriesModule],
  controllers: [SupportController],
  providers: [
    SupportService,
    { provide: 'ISupportApiModel', useClass: AnthropicSupportModel },
    { provide: 'ISupportLocalModel', useClass: OllamaSupportModel },
  ],
})
export class SupportModule {}
