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
  BadRequestException,
  HttpCode,
} from '@nestjs/common';
import type {
  SupportConversationCursor,
  SupportSettings,
  SupportStatus,
  SupportSubmission,
} from '@contracts/support';
import type { AuthenticatedUser } from '../types/user.types';
import { AuthGuard } from '../auth/auth.guard';
import { CurrentUser } from '../auth/decorators/user.decorator';
import { SupportService } from './support.service';
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new BadRequestException('Invalid support input');
  return value as Record<string, unknown>;
}
export const SUPPORT_UUID =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export function parseSupportSubmission(value: unknown): SupportSubmission {
  const v = record(value);
  const c = record(v.context);
  if (
    typeof v.requestId !== 'string' ||
    !SUPPORT_UUID.test(v.requestId) ||
    typeof v.body !== 'string' ||
    !v.body.trim() ||
    v.body.length > 8000 ||
    !['ja', 'en'].includes(String(v.locale)) ||
    !['help', 'room', 'rooms', 'profile', 'unknown'].includes(
      String(c.screen),
    ) ||
    (c.mode !== undefined && c.mode !== 'normal' && c.mode !== 'pro') ||
    (c.version !== undefined &&
      (typeof c.version !== 'string' ||
        !/^[-a-zA-Z0-9_.]{1,40}$/.test(c.version)))
  )
    throw new BadRequestException('Invalid support input');
  return {
    requestId: v.requestId,
    body: v.body,
    locale: v.locale as 'ja' | 'en',
    context: {
      screen: c.screen as string,
      ...(c.mode ? { mode: c.mode } : {}),
      ...(c.version ? { version: c.version } : {}),
    },
  };
}
export function parseSupportCursor(
  value: unknown,
): SupportConversationCursor | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || value.length > 220)
    throw new BadRequestException('Invalid cursor');
  let cursor: Record<string, unknown>;
  try {
    cursor = record(JSON.parse(value));
  } catch {
    throw new BadRequestException('Invalid cursor');
  }
  if (
    typeof cursor.id !== 'string' ||
    !SUPPORT_UUID.test(cursor.id) ||
    typeof cursor.updatedAt !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(
      cursor.updatedAt,
    ) ||
    !Number.isFinite(Date.parse(cursor.updatedAt))
  )
    throw new BadRequestException('Invalid cursor');
  // Keep the original microsecond precision for PostgreSQL's tuple comparison.
  return { id: cursor.id, updatedAt: cursor.updatedAt };
}
@Controller('support')
@UseGuards(AuthGuard)
export class SupportController {
  constructor(private readonly support: SupportService) {}
  @Get('capabilities')
  @Header('Cache-Control', 'private, no-store')
  capabilities(@CurrentUser() user: AuthenticatedUser) {
    return this.support.capabilities(user);
  }
  @Get('conversations') @Header('Cache-Control', 'private, no-store') list(
    @CurrentUser() user: AuthenticatedUser,
    @Query('cursor') cursor?: string,
  ) {
    return this.support.list(user, parseSupportCursor(cursor));
  }
  @Get('conversations/:id') @Header('Cache-Control', 'private, no-store') get(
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
  @Put('conversations/:id/consent')
  @Header('Cache-Control', 'private, no-store')
  consent(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const v = record(body);
    if (typeof v.allowed !== 'boolean')
      throw new BadRequestException('Invalid permission');
    return this.support.consent(id, v.allowed, user);
  }
  @Get('admin') @Header('Cache-Control', 'private, no-store') admin(
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.support.admin(user);
  }
  @Get('admin/conversations')
  @Header('Cache-Control', 'private, no-store')
  adminConversations(
    @CurrentUser() user: AuthenticatedUser,
    @Query('cursor') cursor?: string,
  ) {
    return this.support.adminConversations(user, parseSupportCursor(cursor));
  }
  @Put('admin/settings') @Header('Cache-Control', 'private, no-store') settings(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const v = record(body);
    if (
      typeof v.paused !== 'boolean' ||
      !['api', 'local'].includes(String(v.provider)) ||
      !['operators', 'pilot', 'all'].includes(String(v.rollout)) ||
      !Array.isArray(v.pilotIds) ||
      v.pilotIds.length > 100 ||
      v.pilotIds.some((x) => typeof x !== 'string' || !SUPPORT_UUID.test(x))
    )
      throw new BadRequestException('Invalid settings');
    return this.support.settings(v as unknown as SupportSettings, user);
  }
  @Put('admin/conversations/:id/status')
  @Header('Cache-Control', 'private, no-store')
  status(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const v = record(body);
    if (!['unreviewed', 'planned', 'done'].includes(String(v.status)))
      throw new BadRequestException('Invalid status');
    return this.support.status(id, v.status as SupportStatus, user);
  }
  @Get('admin/fixtures') @Header('Cache-Control', 'private, no-store') fixtures(
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.support.fixtures(user);
  }
  @Post('admin/fixtures/:key')
  @Header('Cache-Control', 'private, no-store')
  fixture(@Param('key') key: string, @CurrentUser() user: AuthenticatedUser) {
    return this.support.createFixture(key, user);
  }
  @Post('admin/evaluations/:id/review')
  @Header('Cache-Control', 'private, no-store')
  review(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const value = record(body);
    if (
      typeof value.useful !== 'boolean' ||
      typeof value.majorError !== 'boolean'
    )
      throw new BadRequestException('Invalid review');
    return this.support.review(id, value.useful, value.majorError, user);
  }
  @Get('admin/conversations/:id/evaluation-preview')
  @Header('Cache-Control', 'private, no-store')
  preview(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.support.previewEvaluation(id, user);
  }
  @Get('admin/evaluations')
  @Header('Cache-Control', 'private, no-store')
  evaluations(@CurrentUser() user: AuthenticatedUser) {
    return this.support.evaluations(user);
  }
  @Post('admin/evaluations')
  @Header('Cache-Control', 'private, no-store')
  create(@Body() body: unknown, @CurrentUser() user: AuthenticatedUser) {
    const v = record(body);
    if (
      typeof v.conversationId !== 'string' ||
      !SUPPORT_UUID.test(v.conversationId)
    )
      throw new BadRequestException('Invalid conversation');
    if (
      typeof v.approvedHash !== 'string' ||
      !/^[a-f0-9]{64}$/.test(v.approvedHash)
    )
      throw new BadRequestException('Review the redacted input first');
    return this.support.createEvaluation(
      v.conversationId,
      user,
      v.approvedHash,
    );
  }
  @Get('admin/evaluations/:id')
  @Header('Cache-Control', 'private, no-store')
  artifact(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.support.artifact(id, user);
  }
  @Post('admin/evaluations/:id/results')
  @Header('Cache-Control', 'private, no-store')
  result(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.support.result(id, body, user);
  }
  @Post('admin/evaluations/:id/api')
  @Header('Cache-Control', 'private, no-store')
  compareApi(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.support.compareApi(id, user);
  }
}
