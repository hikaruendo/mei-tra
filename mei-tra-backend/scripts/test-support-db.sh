#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
version="$(<.supabase-cli-version)"
cli=(npx --yes "supabase@$version")
root="$(mktemp -d "${TMPDIR:-/tmp}/meitra-support-db.XXXXXX")"
cleanup() { "${cli[@]}" stop --workdir "$root" --no-backup >/dev/null 2>&1 || true; rm -rf "$root"; }
trap cleanup EXIT
mkdir -p "$root/supabase"
cp supabase/config.toml "$root/supabase/config.toml"
cp -R supabase/migrations supabase/templates "$root/supabase/"
port="$(node -e "const s=require('node:net').createServer();s.listen(0,'127.0.0.1',()=>{console.log(s.address().port);s.close()})")"
perl -0pi -e "s/project_id = \"[^\"]+\"/project_id = \"support-test-$$\"/;s/port = 54322/port = $port/" "$root/supabase/config.toml"
"${cli[@]}" db start --workdir "$root"
bash scripts/apply-local-game-match-cutover.sh "$port"
# An isolated local database only; never consumes a linked project or remote URL.
psql "postgresql://postgres:postgres@127.0.0.1:$port/postgres" -X -v ON_ERROR_STOP=1 -f scripts/support-db.spec.sql

# Two independent processes race to reserve 500 yen each under a 900-yen budget.
url="postgresql://postgres:postgres@127.0.0.1:$port/postgres"
psql "$url" -X -v ON_ERROR_STOP=1 -q <<'SQL'
insert into auth.users(id,email,is_anonymous) values ('50000001-0000-4000-8000-000000000001','race@example.invalid',false);
set role service_role;
select public.support_command('settings','50000001-0000-4000-8000-000000000001','50000001-0000-4000-8000-000000000001','{"paused":false,"provider":"api","rollout":"all","pilotIds":[]}');
select public.support_command('submit','50000001-0000-4000-8000-000000000001','50000001-0000-4000-8000-000000000001','{"conversationId":"60000001-0000-4000-8000-000000000001","requestId":"70000001-0000-4000-8000-000000000001","body":"race one","locale":"en","context":{"screen":"help"},"aiAvailable":true,"aiConsentVersion":1,"allowPublic":true}');
select public.support_command('submit','50000001-0000-4000-8000-000000000001','50000001-0000-4000-8000-000000000001','{"conversationId":"60000002-0000-4000-8000-000000000002","requestId":"70000002-0000-4000-8000-000000000002","body":"race two","locale":"en","context":{"screen":"help"},"aiAvailable":true,"aiConsentVersion":1,"allowPublic":true}');
SQL
query="set role service_role; select public.support_command('claim',null,'50000001-0000-4000-8000-000000000001','{\"reservationYen\":500,\"model\":\"test\",\"aiAvailable\":true,\"allowPublic\":true}');"
psql "$url" -X -v ON_ERROR_STOP=1 -q -c "$query" > "$root/race-a" &
first_pid=$!
psql "$url" -X -v ON_ERROR_STOP=1 -q -c "$query" > "$root/race-b" &
second_pid=$!
wait "$first_pid"
wait "$second_pid"
psql "$url" -X -v ON_ERROR_STOP=1 -q <<'SQL'
do $$begin
 assert (select count(*)=1 from public.support_ai_attempts),'concurrent budget reservation duplicated';
 assert (select sum(reserved_yen)=500 from public.support_ai_attempts),'concurrent budget overrun';
 assert (select count(*)=1 from public.support_messages where state='limited'),'second concurrent request not limited';
end $$;
SQL
# A claim queued behind an operator pause must observe the committed pause.
psql "$url" -X -v ON_ERROR_STOP=1 -q <<'SQL'
set role service_role;
select public.support_command('submit','50000001-0000-4000-8000-000000000001','50000001-0000-4000-8000-000000000001','{"conversationId":"60000003-0000-4000-8000-000000000003","requestId":"70000003-0000-4000-8000-000000000003","body":"pause race","locale":"en","context":{"screen":"help"},"aiAvailable":true,"aiConsentVersion":1,"allowPublic":true}');
SQL
psql "$url" -X -v ON_ERROR_STOP=1 -q -c "begin; select pg_advisory_xact_lock(41023,extract(year from now() at time zone 'Asia/Tokyo')::int*100+extract(month from now() at time zone 'Asia/Tokyo')::int); update public.support_settings set paused=true; select pg_sleep(2) /* support_pause_race */; commit;" > "$root/pause" &
pause_pid=$!
ready=false
for _ in {1..50}; do
  if [[ "$(psql "$url" -X -At -c "select count(*) from pg_stat_activity where pid<>pg_backend_pid() and query like '%support_pause_race%' and wait_event='PgSleep';")" == 1 ]]; then ready=true; break; fi
  sleep 0.1
done
if [[ "$ready" != true ]]; then echo 'Pause test did not acquire its lock' >&2; exit 1; fi
psql "$url" -X -v ON_ERROR_STOP=1 -q -c "set role service_role; select public.support_command('claim',null,'50000001-0000-4000-8000-000000000001','{\"reservationYen\":1,\"model\":\"test\",\"aiAvailable\":true,\"allowPublic\":true}');" > "$root/paused-claim"
wait "$pause_pid"
psql "$url" -X -v ON_ERROR_STOP=1 -q <<'SQL'
do $$begin
 assert (select count(*)=1 from public.support_ai_attempts),'queued claim ignored operator pause';
 assert (select state='limited' from public.support_messages where id='70000003-0000-4000-8000-000000000003'),'queued intake not retained at pause';
end $$;
SQL
echo 'Support database permissions, lifecycle and concurrent-budget/pause checks passed.'
