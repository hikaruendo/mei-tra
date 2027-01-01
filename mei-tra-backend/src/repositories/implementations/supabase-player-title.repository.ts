import { Injectable } from '@nestjs/common';
import type { PlayerTitleKey } from '@contracts/titles';
import { toPlayerTitleState } from '../../adapters/player-title-adapters';
import { SupabaseService } from '../../database/supabase.service';
import type { PlayerTitleState } from '../../types/player-title.types';
import { IPlayerTitleRepository } from '../interfaces/player-title.repository.interface';

const FOREIGN_KEY_VIOLATION = '23503';

@Injectable()
export class SupabasePlayerTitleRepository implements IPlayerTitleRepository {
  constructor(private readonly supabaseService: SupabaseService) {}

  async getState(userId: string): Promise<PlayerTitleState | null> {
    const { data, error } = await this.supabaseService.client.rpc(
      'get_player_title_state',
      { p_user_id: userId },
    );
    if (error) throw new Error(`Failed to load titles: ${error.message}`);
    return toPlayerTitleState(data);
  }

  async add(userId: string, titles: PlayerTitleKey[]): Promise<void> {
    const { error } = await this.supabaseService.client
      .from('player_titles')
      .upsert(
        titles.map((title) => ({ user_id: userId, title })),
        { onConflict: 'user_id,title', ignoreDuplicates: true },
      );
    if (error) throw new Error(`Failed to save titles: ${error.message}`);
  }

  async markSeen(userId: string, titles: PlayerTitleKey[]): Promise<void> {
    const { error } = await this.supabaseService.client
      .from('player_titles')
      .update({ seen_at: new Date().toISOString() })
      .eq('user_id', userId)
      .in('title', titles)
      .is('seen_at', null);
    if (error) throw new Error(`Failed to mark titles: ${error.message}`);
  }

  async wear(userId: string, title: PlayerTitleKey | null): Promise<boolean> {
    const { error } = await this.supabaseService.client
      .from('user_profiles')
      .update({ worn_title: title })
      .eq('id', userId);
    if (error?.code === FOREIGN_KEY_VIOLATION) return false;
    if (error) throw new Error(`Failed to wear a title: ${error.message}`);
    return true;
  }
}
