#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
version="$(<.supabase-cli-version)"
cli=(npx --yes "supabase@$version")
root="$(mktemp -d "${TMPDIR:-/tmp}/meitra-game-match-db.XXXXXX")"
cleanup(){ "${cli[@]}" stop --workdir "$root" --no-backup >/dev/null 2>&1 || true; rm -rf "$root"; }
trap cleanup EXIT
mkdir -p "$root/supabase"
cp supabase/config.toml "$root/supabase/config.toml"
cp -R supabase/migrations supabase/templates "$root/supabase/"
port="$(node -e "const s=require('node:net').createServer();s.listen(0,'127.0.0.1',()=>{console.log(s.address().port);s.close()})")"
perl -0pi -e "s/project_id = \"[^\"]+\"/project_id = \"match-test-$$\"/;s/port = 54322/port = $port/" "$root/supabase/config.toml"
"${cli[@]}" db start --workdir "$root" > "$root/start.log" 2>&1 || { tail -40 "$root/start.log";exit 1; }
url="postgresql://postgres:postgres@127.0.0.1:$port/postgres"
psql "$url" -X -v ON_ERROR_STOP=1 -f scripts/game-match-before-cutover.spec.sql
bash scripts/apply-local-game-match-cutover.sh "$port" > "$root/cutover.log" 2>&1 || { tail -30 "$root/cutover.log";exit 1; }
psql "$url" -X -v ON_ERROR_STOP=1 -f scripts/game-match-db.spec.sql
psql "$url" -X -v ON_ERROR_STOP=1 -f scripts/game-match-privacy-lifecycle.spec.sql
psql "$url" -X -v ON_ERROR_STOP=1 -f scripts/game-match-learning-consent.spec.sql
psql "$url" -X -v ON_ERROR_STOP=1 -f scripts/game-match-service-role-start.spec.sql
psql "$url" -X -v ON_ERROR_STOP=1 -f scripts/game-match-room-events.spec.sql
psql "$url" -X -v ON_ERROR_STOP=1 -f scripts/game-match-player-titles.spec.sql
psql "$url" -X -v ON_ERROR_STOP=1 -f scripts/game-match-client-access.spec.sql
# マスタの称号には、アプリのkeyと絵が1つずつ要る。
master_keys="$(psql "$url" -X -At -v ON_ERROR_STOP=1 -c 'select key from public.titles order by key')"
app_keys="$(node --experimental-strip-types --no-warnings -e "import('../contracts/titles.ts').then((m)=>console.log([...m.PLAYER_TITLE_KEYS].sort().join('\n')))")"
[[ "$master_keys" == "$app_keys" ]] || { echo 'public.titles and contracts/titles.ts hold different titles' >&2;exit 1; }
for key in $master_keys; do for folder in ../mei-tra-frontend/public/titles ../mei-tra-mobile/assets/images/titles; do for picture in dark dark-plain light light-plain; do
  [[ -f "$folder/$key-$picture.webp" ]] || { echo "$folder has no $key-$picture.webp" >&2;exit 1; }
done;done;done
psql "$url" -X -v ON_ERROR_STOP=1 -f scripts/room-lifecycle-db.spec.sql
psql "$url" -X -v ON_ERROR_STOP=1 -f scripts/support-db.spec.sql > "$root/support.log" 2>&1 || { tail -20 "$root/support.log";exit 1; }
bash scripts/test-game-match-race.sh "$url"
echo 'Game-match cutover and support DB regression checks passed.'
