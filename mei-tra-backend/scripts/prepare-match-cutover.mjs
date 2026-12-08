import { readFileSync } from 'node:fs';
const rooms = JSON.parse(process.env.ABANDONED_ROOM_IDS ?? 'null');
if (!Array.isArray(rooms) || rooms.length === 0 || new Set(rooms).size !== rooms.length || rooms.some(id => typeof id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))) {
  throw new Error('中断を承認した部屋IDの一意なUUID配列が必要です');
}
// セッション設定と切替SQLを同じ接続へ渡す。中断する部屋の集合と無人であることをロック内で照合する。
const approved = `array[${rooms.map(id => `'${id}'::uuid`).join(',')}]`;
const cutover = readFileSync(new URL('../supabase/cutovers/20261208013836_canonical_game_matches.sql', import.meta.url), 'utf8');
const begin = 'select pg_advisory_xact_lock(hashtext(\'meitra-match-cutover\'));';
if (!cutover.includes(begin)) throw new Error('切替SQLの排他境界が見つかりません');
const preflight = `
lock table public.rooms, public.room_players in access exclusive mode;
do $$begin
 if exists(select 1 from public.rooms r join public.room_players p on p.room_id=r.id where r.status='playing' and not p.is_com) then
  raise exception 'human_seats_exist';
 end if;
 if exists(select id from public.rooms where status='playing' except select unnest(${approved}))
 or exists(select unnest(${approved}) except select id from public.rooms where status='playing') then
  raise exception 'playing_rooms_differ_from_approved_set';
 end if;
end $$;
update public.rooms set status='finished',updated_at=now() where id=any(${approved});
set local meitra.allow_match_cutover='on';
`;
process.stdout.write(cutover.replace(begin, () => begin + preflight));
