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
# An isolated local database only; never consumes a linked project or remote URL.
psql "postgresql://postgres:postgres@127.0.0.1:$port/postgres" -X -v ON_ERROR_STOP=1 -f scripts/support-db.spec.sql

# Two independent processes race to reserve 500 yen each under a 900-yen budget.
url="postgresql://postgres:postgres@127.0.0.1:$port/postgres"
psql "$url" -X -v ON_ERROR_STOP=1 -q <<'SQL'
insert into auth.users(id,email,is_anonymous) values ('50000001-0000-4000-8000-000000000001','race@example.invalid',false);
set role service_role;
select public.support_command('settings','50000001-0000-4000-8000-000000000001','50000001-0000-4000-8000-000000000001','{"paused":false,"provider":"api","rollout":"all","pilotIds":[]}');
select public.support_command('submit','50000001-0000-4000-8000-000000000001','50000001-0000-4000-8000-000000000001','{"conversationId":"60000001-0000-4000-8000-000000000001","requestId":"70000001-0000-4000-8000-000000000001","body":"race one","locale":"en","context":{"screen":"help"},"aiAvailable":true,"allowPublic":true}');
select public.support_command('submit','50000001-0000-4000-8000-000000000001','50000001-0000-4000-8000-000000000001','{"conversationId":"60000002-0000-4000-8000-000000000002","requestId":"70000002-0000-4000-8000-000000000002","body":"race two","locale":"en","context":{"screen":"help"},"aiAvailable":true,"allowPublic":true}');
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
echo 'Support database permissions, lifecycle and concurrent-budget checks passed.'
