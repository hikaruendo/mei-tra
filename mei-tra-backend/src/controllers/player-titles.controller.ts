import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  NotFoundException,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import {
  isPlayerTitleKey,
  type PlayerTitlesDto,
  type SeePlayerTitlesRequestDto,
  type WearPlayerTitleRequestDto,
} from '@contracts/titles';
import { toPlayerTitlesDto } from '../adapters/player-title-adapters';
import { AuthGuard } from '../auth/auth.guard';
import { CurrentUser } from '../auth/decorators/user.decorator';
import { PlayerTitlesService } from '../services/player-titles.service';
import type { AuthenticatedUser } from '../types/user.types';

/** The signed-in player's own titles. Other players' come with their public profile. */
@Controller('player-titles')
@UseGuards(AuthGuard)
export class PlayerTitlesController {
  constructor(private readonly playerTitles: PlayerTitlesService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  async list(@CurrentUser() user: AuthenticatedUser): Promise<PlayerTitlesDto> {
    const state = await this.playerTitles.award(user.id);
    if (!state) throw new NotFoundException('Titles are not available');
    return toPlayerTitlesDto(state);
  }

  @Put('worn')
  @HttpCode(204)
  async wear(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: Partial<WearPlayerTitleRequestDto> | undefined,
  ): Promise<void> {
    const title = body?.title;
    if (title !== null && !isPlayerTitleKey(title)) {
      throw new BadRequestException('Invalid title');
    }
    if (!(await this.playerTitles.wear(user.id, title))) {
      throw new NotFoundException('Title is not available');
    }
  }

  @Post('seen')
  @HttpCode(204)
  async markSeen(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: Partial<SeePlayerTitlesRequestDto> | undefined,
  ): Promise<void> {
    const titles: unknown = body?.titles;
    if (!Array.isArray(titles) || !titles.every(isPlayerTitleKey)) {
      throw new BadRequestException('Invalid titles');
    }
    await this.playerTitles.markSeen(user.id, titles);
  }
}
