#!/usr/bin/env bash
# Called only with the isolated test database URL by test-game-match-db.sh.
set -euo pipefail
url="${1:?isolated loopback database URL required}"
if [[ ! "$url" =~ ^postgresql://postgres:postgres@127\.0\.0\.1:[0-9]+/postgres$ ]]; then exit 2; fi
log_dir="$(mktemp -d "${TMPDIR:-/tmp}/meitra-roster-race.XXXXXX")"
trap 'rm -rf "$log_dir"' EXIT
psql "$url" -X -v ON_ERROR_STOP=1 > /dev/null <<'SQL'
insert into public.rooms(id,name,status) values('40000010-0000-4000-8000-000000000001','race fixture','waiting');
insert into public.room_players(id,room_id,name,team,is_com,seat_index)
select ('2000001'||i||'-0000-4000-8000-000000000001')::uuid,'40000010-0000-4000-8000-000000000001','COM',i%2,true,i from generate_series(0,3) i;
update public.rooms set host_seat_id='20000010-0000-4000-8000-000000000001' where id='40000010-0000-4000-8000-000000000001';
SQL
query="begin; select public.persist_room_roster_atomic('40000010-0000-4000-8000-000000000001',(select jsonb_agg(jsonb_build_object('seatId',id,'seatIndex',seat_index,'name',name,'team',team,'isCOM',is_com)) from public.room_players where room_id='40000010-0000-4000-8000-000000000001'),'{}',null,0);select pg_sleep(0.4);commit;"
psql "$url" -X -v ON_ERROR_STOP=1 -c "$query" > "$log_dir/a" 2>&1 &
first=$!
psql "$url" -X -v ON_ERROR_STOP=1 -c "$query" > "$log_dir/b" 2>&1 &
second=$!
first_status=0; second_status=0
wait "$first" || first_status=$?
wait "$second" || second_status=$?
if ! { [[ "$first_status" == 0 && "$second_status" != 0 ]] || [[ "$second_status" == 0 && "$first_status" != 0 ]]; }; then
  cat "$log_dir/a" "$log_dir/b" >&2; exit 1
fi
if ! grep -q 'game_state_version_conflict' "$log_dir/a" "$log_dir/b"; then cat "$log_dir/a" "$log_dir/b" >&2; exit 1; fi
psql "$url" -X -v ON_ERROR_STOP=1 > /dev/null <<'SQL'
do $$begin
 assert (select roster_version=1 from public.rooms where id='40000010-0000-4000-8000-000000000001'),'race advanced version twice';
 assert not exists(select 1 from public.game_matches where room_id='40000010-0000-4000-8000-000000000001'),'waiting race created a match';
end $$;
SQL
echo 'Concurrent waiting-roster writes: exactly one commits; the stale write is rejected.'
