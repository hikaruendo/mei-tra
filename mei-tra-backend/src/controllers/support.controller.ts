import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  Query,
  ParseUUIDPipe,
  Post,
  Put,
  UseGuards,
  HttpCode,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../types/user.types';
import { AuthGuard } from '../auth/auth.guard';
import { CurrentUser } from '../auth/decorators/user.decorator';
import { SupportService } from '../services/support.service';
import {
  parseSupportSubmission,
  parseSupportCursor,
  parseSupportInboxView,
  parseSupportSettings,
  parseSupportStatus,
} from './support.validation';

@Controller('support')
@UseGuards(AuthGuard)
export class SupportController {
  constructor(private readonly support: SupportService) {}

  @Get('capabilities')
  @Header('Cache-Control', 'private, no-store')
  capabilities(@CurrentUser() user: AuthenticatedUser) {
    return this.support.capabilities(user);
  }
  @Get('updates')
  @Header('Cache-Control', 'private, no-store')
  updates(@CurrentUser() user: AuthenticatedUser) {
    return this.support.updates(user);
  }
  @Get('conversations')
  @Header('Cache-Control', 'private, no-store')
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query('cursor') cursor?: string,
  ) {
    return this.support.list(user, parseSupportCursor(cursor));
  }
  @Get('conversations/:id')
  @Header('Cache-Control', 'private, no-store')
  get(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.support.get(id, user);
  }
  @Post('conversations/:id/messages')
  @HttpCode(202)
  @Header('Cache-Control', 'private, no-store')
  submit(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.support.submit(id, parseSupportSubmission(body), user);
  }
  @Get('admin')
  @Header('Cache-Control', 'private, no-store')
  admin(@CurrentUser() user: AuthenticatedUser) {
    return this.support.admin(user);
  }
  @Get('admin/conversations')
  @Header('Cache-Control', 'private, no-store')
  adminConversations(
    @CurrentUser() user: AuthenticatedUser,
    @Query('cursor') cursor?: string,
    @Query('view') view?: string,
  ) {
    return this.support.adminConversations(
      user,
      parseSupportCursor(cursor),
      parseSupportInboxView(view),
    );
  }
  @Put('admin/settings')
  @Header('Cache-Control', 'private, no-store')
  settings(@Body() body: unknown, @CurrentUser() user: AuthenticatedUser) {
    return this.support.settings(parseSupportSettings(body), user);
  }
  @Put('admin/conversations/:id/status')
  @Header('Cache-Control', 'private, no-store')
  status(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.support.status(id, parseSupportStatus(body), user);
  }
}
