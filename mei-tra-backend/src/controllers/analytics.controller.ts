import {
  Body,
  Controller,
  Header,
  HttpCode,
  Post,
  UseGuards,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../types/user.types';
import { AuthGuard } from '../auth/auth.guard';
import { CurrentUser } from '../auth/decorators/user.decorator';
import { AnalyticsRelayService } from '../services/analytics-relay.service';
import { parseAnalyticsEventRequest } from './analytics.validation';

@Controller('analytics')
@UseGuards(AuthGuard)
export class AnalyticsController {
  constructor(private readonly relay: AnalyticsRelayService) {}

  @Post('events')
  @HttpCode(204)
  @Header('Cache-Control', 'private, no-store')
  async events(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<void> {
    await this.relay.send(parseAnalyticsEventRequest(body), user);
  }
}
