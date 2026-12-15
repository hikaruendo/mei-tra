import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { SupportModule } from './support.module';
import { SupabaseService } from './database/supabase.service';
import { SupportService } from './services/support.service';
import { SupportController } from './controllers/support.controller';
import { AnthropicSupportModel } from './adapters/anthropic-support-model';
import { OllamaSupportModel } from './adapters/ollama-support-model';
import { ResendSupportNotifier } from './adapters/resend-support-notifier';
import { SupabaseSupportRepository } from './repositories/implementations/supabase-support.repository';

describe('support dependency injection', () => {
  it('wires the real module through the repository and model interfaces without network access', async () => {
    const module = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          ignoreEnvVars: true,
        }),
        SupportModule,
      ],
    })
      .overrideProvider(SupabaseService)
      .useValue({ client: {} })
      .compile();
    try {
      expect(module.get(SupportService)).toBeInstanceOf(SupportService);
      expect(module.get(SupportController)).toBeInstanceOf(SupportController);
      expect(module.get('ISupportRepository')).toBeInstanceOf(
        SupabaseSupportRepository,
      );
      expect(module.get('ISupportApiModel')).toBeInstanceOf(
        AnthropicSupportModel,
      );
      expect(module.get('ISupportLocalModel')).toBeInstanceOf(
        OllamaSupportModel,
      );
      expect(module.get('ISupportNotifier')).toBeInstanceOf(
        ResendSupportNotifier,
      );
    } finally {
      await module.close();
    }
  });
});
