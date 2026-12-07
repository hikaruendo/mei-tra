import {
  Injectable,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
  HttpException,
} from '@nestjs/common';
import { SupabaseService } from '../database/supabase.service';
import type { Json } from '../types/database.generated.types';
@Injectable()
export class SupportRepository {
  constructor(private readonly database: SupabaseService) {}
  async command<T>(
    action: string,
    actor: string | null,
    operator: string | null,
    data: Record<string, unknown> = {},
  ): Promise<T> {
    const { data: value, error } = await this.database.client.rpc(
      'support_command',
      {
        p_action: action,
        p_actor: actor ?? undefined,
        p_operator: operator ?? undefined,
        p_data: data as Json,
      },
    );
    if (error) {
      if (error.message.includes('support:unauthorized'))
        throw new UnauthorizedException('Account unavailable');
      if (error.message.includes('support:forbidden'))
        throw new ForbiddenException('Support access denied');
      if (error.message.includes('support:not_found'))
        throw new NotFoundException('Conversation unavailable');
      if (error.message.includes('support:conflict'))
        throw new ConflictException('Request id already used');
      if (error.message.includes('support:rate_limited'))
        throw new HttpException('Please wait before sending again', 429);
      if (
        error.message.includes('support:consent_required') ||
        error.message.includes('support:invalid') ||
        ['23514', '22P02'].includes(error.code)
      )
        throw new BadRequestException('Invalid support request');
      // Never put Postgres details (which can contain the submitted text) in error logs.
      throw new ServiceUnavailableException('Support storage unavailable');
    }
    return value as T;
  }
}
