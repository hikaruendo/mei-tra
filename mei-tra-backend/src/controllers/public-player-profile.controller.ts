import {
  Controller,
  Get,
  Header,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  UseGuards,
} from '@nestjs/common';
import type { PublicPlayerProfileDto } from '@contracts/profile';
import { AuthGuard } from '../auth/auth.guard';
import { GetPublicPlayerProfileUseCase } from '../use-cases/get-public-player-profile.use-case';
import { toPublicPlayerProfileDto } from '../adapters/public-player-profile-adapters';

@Controller('players')
@UseGuards(AuthGuard)
export class PublicPlayerProfileController {
  constructor(private readonly getProfile: GetPublicPlayerProfileUseCase) {}

  @Get(':id')
  @Header('Cache-Control', 'private, no-store')
  async getPublicProfile(
    @Param('id', new ParseUUIDPipe()) userId: string,
  ): Promise<PublicPlayerProfileDto> {
    const profile = await this.getProfile.execute(userId);
    if (!profile) throw new NotFoundException('Player not found');
    return toPublicPlayerProfileDto(profile);
  }
}
