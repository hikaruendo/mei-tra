import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { PlayerTitlesController } from './controllers/player-titles.controller';
import { RepositoriesModule } from './repositories/repositories.module';
import { PlayerTitlesService } from './services/player-titles.service';

@Module({
  imports: [RepositoriesModule, AuthModule],
  controllers: [PlayerTitlesController],
  providers: [PlayerTitlesService],
  exports: [PlayerTitlesService],
})
export class PlayerTitlesModule {}
