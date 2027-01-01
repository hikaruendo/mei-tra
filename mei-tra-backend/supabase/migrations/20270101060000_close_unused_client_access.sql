-- Web とモバイルは Supabase Auth だけを直接使い、表と画像の読み書きはすべて
-- backend（service_role）を通る。公開キーだけで DB や Storage に直接触れる古い入口を閉じる。
-- cron は postgres、プロフィール作成のトリガーは関数の所有者の権限で動くので影響しない。

-- SECURITY DEFINER なのに、サインインしていない人も /rest/v1/rpc から呼べた関数。
revoke execute on function
  public.cleanup_old_game_data(),
  public.cleanup_abandoned_private_rooms(),
  public.handle_new_user(),
  public.update_user_last_seen(uuid)
from public, anon, authenticated;

alter function public.update_user_last_seen(uuid) set search_path = public;
alter function public.update_updated_at_column() set search_path = '';

-- user_profiles は誰でも全員分を読めた（最終ログイン時刻や設定も含む）。
revoke all on all tables in schema public from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
drop policy if exists "Public profiles are viewable by everyone" on public.user_profiles;
drop policy if exists "Users can view public rooms" on public.chat_rooms;
drop policy if exists "Users can view messages in their rooms" on public.chat_messages;

-- 公開バケットの画像は URL で見られるので、一覧を許すポリシーは要らない。
-- アップロードと削除は backend が検査してから service_role で行う。
drop policy if exists "Avatar images are publicly accessible" on storage.objects;
drop policy if exists "Users can upload their own avatar" on storage.objects;
drop policy if exists "Users can update their own avatar" on storage.objects;
drop policy if exists "Users can delete their own avatar" on storage.objects;

notify pgrst, 'reload schema';
