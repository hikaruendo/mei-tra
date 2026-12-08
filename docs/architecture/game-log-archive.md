# Match identity and private game-log archive

Approved design, 2026-12-08. This change is developed and tested locally; no production migration is authorized by this document.

## Canonical ownership

- `game_matches` generalizes `ranked_matches` to all human/COM, normal/pro matches. It owns result, ranking eligibility and archive progress/work/lease/revision. Archive status and S3 prefix are derived, not separate columns/tables.
- `game_match_participants` replaces `game_participants` and `ranked_match_participants`. Each human/COM control interval is immutable history. `room_players` remains the current roster. Match and actor references are relational, with same-match composite FKs.
- `game_states` is created at match start, keyed by `match_id`. Waiting rooms use `rooms` and `room_players`. It keeps optimistic `version`. Waiting/closed-room roster mutations use the independent canonical `rooms.roster_version`; finishing a match hands off the runtime concurrency token without mutating the archived state. Room and current-seat fields are derived at persistence boundaries.
- `game_history` records one committed state frame per version, ordered by `(match_id, sequence_no)`; system actors are nullable. Initial/redeal private snapshots include all hands/deck. Exported later frames can encode differences. Missing frames fail validation; they are never silently treated as complete.
- Only validated, completed normal matches are initially eligible training material. COM inclusion alone does not disqualify a match. The full unredacted DB state is never a public API DTO.

## Reference cleanup

- Chat reports keep renamed `message_id_snapshot` / `chat_room_id_snapshot` and content snapshots after original deletion, with no FK on snapshot identifiers.
- `chat_rooms.game_room_id` uniquely references `rooms`, mandatory only for table chat. Deleting a room cascades its table chat/messages/members; reports and match results survive.
- `user_profiles.is_support_pilot` is operator-only, default false. No pilot-user table. Existing `pilotIds` administration DTO remains a projection for client compatibility, never a second persisted list.
- No message-dependency table or ID array: deletion invalidates AI answers/summaries for the conversation. Generation keeps the earliest input/output expiration and cannot resurrect an answer after concurrent deletion.
- Account-deletion mappings are private retry records, not anonymous analytics. Persist match archive purge intent before losing user association, scrub DB names, delete Auth identity, then remove mappings. The match job owns completion of S3 deletion. Retry unfinished cleanup; never expire incomplete mapping rows by time alone.

## S3 and retention

Private S3 objects live under `matches/{match_id}/`. JSON/manifest carry format version, file checksums, actual and expected sequence ranges and validation information. No names, email, authenticated user UUIDs, socket/token identifiers, room names, team names or chat are exported. Keep raw/derived S3 objects indefinitely unless deletion is requested. Preserve anonymous outcomes for other players.

DB detailed state/history retention is the global most recent 10 completed/abandoned matches AND at most 30 days. Purge older details only after verified S3 persistence, or after a privacy purge intent takes precedence. Active and unverified data are protected. Lightweight match/participant rows remain.

Web/mobile learning preference defaults ON; explicit OFF is retained. Default ON is not recorded as affirmative consent. New collection starts after rollout; opt-out excludes existing unused training material. Resolve trained-model withdrawal before starting model training.

## Execution and cutover

A GitHub Actions cron runs the archive CLI directly every five minutes with bounded work/time and leases. No backend polling, Lambda or EventBridge. Schedule delays are accepted. S3 and Supabase costs are separate from runner billing. Notify `contact@kando1.com` for prolonged failure/lag, recovery or budget issues.

The ordinary migration expands the compatible support/chat reference changes. The match storage contract is an explicitly coordinated cutover, not an automatic destructive migration during rolling deployment. This is the narrow exception to the previous-backend compatibility rule: stop writers, check both live and reconnectable games/jobs, back up, run the cutover and matching backend together. Without active players no prebooked maintenance slot is needed, but guard new starts during the check. Do not run it against production from a developer command. Restore backup before any new writes if cutover verification fails; after new writes, reconcile rather than blindly reverting the schema.

## Required evidence

Local migration/backfill with legacy ranked and COM data; unchanged ranking totals; waiting/start/rematch/roster/reconnect tests; state optimistic-lock races; gap/duplicate/corrupt/truncated log rejection; S3 retry between object/manifest/watermark commits; privacy deletion racing upload; service-only DB access; Web/mobile type/lint/tests; no credentials or raw frames in CI output.

## Deployment runbook (not yet executed against production)

1. Verify a restorable Supabase backup and record exact code/schema versions. Check live sockets, `rooms.status='playing'`, reconnectable games, pending membership transitions and active archive leases. Temporarily guard new joins/starts and stop **all** writers before the final check. The cutover refuses a playing room, but SQL alone cannot detect live app work.
2. Apply the ordinary migration using the normal reviewed migration pipeline. Backfill `is_support_pilot`; check table-chat orphans before validating the parent constraint. Unresolved legacy participants or malformed ranking IDs stop the cutover for reconciliation; never silently discard them.
3. While writers remain stopped, apply `supabase/cutovers/20261208013836_canonical_game_matches.sql` with session setting `meitra.allow_match_cutover=on`. This file is intentionally outside automatic migration deployment. The numeric-loopback helper only supports isolated developer databases. Verify row counts, unchanged leaderboard totals, same-match actor FKs, waiting/start/reconnect/rematch and account deletion before reopening traffic. Set repository variable `GAME_MATCH_CUTOVER_COMPLETED=true` only after this and release the matching backend. `deploy.yml` refuses the new backend until that flag exists.
4. Review/provision `infra/game-log-archive/stack.yml`. It needs an existing AWS GitHub OIDC provider. The role trusts only this repository's main branch, can list only `matches/*`, and can read/write/delete only that prefix. The bucket is private, encrypted, unversioned and retained when the infrastructure stack is removed. Do not enable replication, Object Lock or versioning; the CLI rejects versioned/suspended buckets to avoid retaining hidden deleted versions. See [AWS bucket configuration](https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-resource-s3-bucket.html) and [S3 IAM actions](https://docs.aws.amazon.com/service-authorization/latest/reference/list_s3.html).
5. Configure GitHub variables `GAME_LOG_ARCHIVE_ROLE_ARN`, `GAME_LOG_ARCHIVE_REGION`, `GAME_LOG_ARCHIVE_BUCKET`, `GAME_LOG_ARCHIVE_ALERT_FROM`; secrets `GAME_LOG_SUPABASE_URL`, `GAME_LOG_SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`. Verify the sender and delivery to `contact@kando1.com`. Run the workflow manually against non-personal staging data first, inspect manifest/checksum/watermark and deletion, then set `GAME_LOG_ARCHIVE_ENABLED=true`. Never print service keys, hands or raw payloads in workflow logs.
6. Measure actual runner usage, S3 bytes/requests and Supabase traffic before enabling scheduled production runs. Configure an AWS budget notification to `contact@kando1.com` for an agreed spending threshold and GitHub workflow-failure notifications. No new monthly budget amount is assumed by code. AWS budget notification setup and an independent workflow-down monitor remain operational prerequisites, not checks performed by this branch. A cron schedule is best-effort, not a five-minute delivery SLA.
7. Release Web/mobile setting and privacy notice together with the collection rollout. Test native profile settings after the mobile update. Training is a separate operation: enumerate `list_game_training_candidates` and recheck its current revision immediately before consuming any match. A manifest's `learning_allowed` is a snapshot, not durable permission. This branch performs **no model training**.

## Failure and privacy semantics

- S3 chunks are immutable per revision; manifest updates use ETags. If publishing succeeds but the DB watermark commit fails, a retry replaces that exact manifest range and cannot duplicate it. A conflicting partial range fails closed. Only read-back verified bytes advance the watermark.
- A state frame is written in the gameplay transaction. Semantic replay annotations can arrive afterward and are excluded from private frame serialization. They do not change the authoritative snapshot. An archive failure never authorizes age-only DB deletion.
- Opt-out invalidates leases, removes derived artifacts and resumes any unfinished raw archive. Enabling uses a server-owned timestamp, so already-started matches remain excluded. The candidate RPC also checks **current** preferences/account status.
- Account deletion requests `purge_all` while match/user associations still exist. S3 deletion is asynchronous. A tombstone blocks republication, and a daily sweep removes late objects from a timed-out PUT. `archive_deleted_at` is the last verified-empty time, not a guarantee that remote requests cannot finish late. Do not train a tombstoned or revision-mismatched match.
- Worker batches are bounded (10 jobs / 50-second admission window, 2-minute lease, 10-second S3 request timeout). A single admitted job can finish beyond that window; the workflow itself has a three-minute limit. Backoff is capped at one hour. Repeated job failures notify the agreed address; configuration failure and a workflow that never starts need external monitoring. No guarantee of entirely free operation is made.

## Local verification — 2026-12-08

- Backend: 104 suites / 699 tests; architecture and content checks, TypeScript, lint and production build passed. The disabled archive CLI exits without making requests.
- Web: 68 suites / 374 tests, TypeScript, lint and production build passed. Browser checks used a separate local Supabase: default ON, OFF saved through the actual API and restored after reopening, and a dismissed notice did not reappear on lobby return.
- Mobile: 70 suites / 448 tests, TypeScript and lint passed; iOS and Android export passed. Expo Web at 390px also saved OFF and restored it after reloading. These exports/browser checks are **not** native device or store-build validation.
- Isolated Postgres tests apply all ordinary migrations, seed pre-cutover ranked/COM data, apply the explicit cutover, then check ranking totals, relational identity, waiting/start/rematch, controller intervals, stale match IDs at reused versions, two concurrent roster writers, retention count/age, worker ACLs, opt-out/erasure, atomic chat creation/cascade and support invalidation. Generated types are checked against a freshly built local database using the pinned CLI.
- A browser COM match produced 41 real committed state frames. Private serialization verified a contiguous range with no gaps; the compressed chunk was 5,242 bytes for that particular sample. This is a format check on one partial match, **not** a production cost estimate or full-game certification.
- Reviewed dependency direction, canonical writers, replay projection, service-only access, deletion/upload races, conditional S3 publication and bounded pruning. Risk is **High** because schema ownership, account deletion, reconnect persistence and workflows change together. The coordinated cutover is the explicit narrow compatibility exception; do not use a rolling schema/backend rollout.
- Not performed: production migration/deployment, end-to-end GitHub OIDC/worker execution, independent lag monitoring, native builds/device tests or model training. Scheduled archiving stays disabled until these deployment prerequisites are verified.

## AWS setup verification — 2026-12-08

- Created the `meitra-game-log-archive` CloudFormation stack in Tokyo (`ap-northeast-1`) using the committed template, plus the GitHub OIDC provider. No long-lived AWS access keys were created. The account is on the active paid plan; actual storage/request charges still depend on usage and credits.
- Verified all four public-access blocks, bucket-owner-enforced ownership in the template, AES256 encryption, no versioning, non-public bucket policy and the HTTPS-only deny policy. The role trusts only `hikaruendo/mei-tra` on `main`. IAM policy simulation allowed object operations and listing under `matches/`, and denied the tested paths outside it.
- An authenticated CloudShell session uploaded a 53-byte synthetic JSON/gzip object, read it back, checked its SHA-256 and decoded contents, and verified conditional manifest replacement. A stale ETag returned HTTP 412. Both disposable test objects were deleted and an empty prefix was verified. This verifies S3 behavior; it does **not** establish that the GitHub OIDC workflow or database worker has run.
- Configured the four archive connection/sender variables and the three required GitHub secrets. The production Supabase credential passed a read-only request returning no rows before it was stored as a secret. No production schema or game data was changed. `GAME_LOG_ARCHIVE_ENABLED=false`; `GAME_MATCH_CUTOVER_COMPLETED` was not enabled.
- Created a monthly USD 1 AWS budget with actual/forecast alerts to `contact@kando1.com`. This is a notification, not a spending cap. The verification email from `email-verification@aws.com` arrived in Spam; its AWS console link was completed, and the budget details now show **Verified (1/1 email verified)**. The separate Cost Anomaly Detection welcome email requires no verification. A Resend test from `Meitra <noreply@kando1.com>` to that address was accepted with HTTP 200 and its receipt was confirmed. The existing Resend key is send-only, so domain-list access is unavailable; no broader key was issued.
