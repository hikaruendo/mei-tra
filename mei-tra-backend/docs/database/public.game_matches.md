# public.game_matches

## Columns

| Name                 | Type                     | Default             | Nullable | Children                                                                                                                                                      | Parents                         |
| -------------------- | ------------------------ | ------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| archive_deleted_at   | timestamp with time zone |                     | true     |                                                                                                                                                               |                                 |
| archive_operation    | text                     |                     | true     |                                                                                                                                                               |                                 |
| archive_revision     | bigint                   | 0                   | false    |                                                                                                                                                               |                                 |
| archived_through_seq | bigint                   | 0                   | false    |                                                                                                                                                               |                                 |
| attempt_count        | integer                  | 0                   | false    |                                                                                                                                                               |                                 |
| completed_at         | timestamp with time zone |                     | true     |                                                                                                                                                               |                                 |
| id                   | uuid                     |                     | false    | [public.game_history](public.game_history.md) [public.game_match_participants](public.game_match_participants.md) [public.game_states](public.game_states.md) |                                 |
| lease_until          | timestamp with time zone |                     | true     |                                                                                                                                                               |                                 |
| mode                 | text                     |                     | false    |                                                                                                                                                               |                                 |
| next_attempt_at      | timestamp with time zone |                     | true     |                                                                                                                                                               |                                 |
| pending_to_seq       | bigint                   |                     | true     |                                                                                                                                                               |                                 |
| ranking_eligible     | boolean                  | true                | false    |                                                                                                                                                               |                                 |
| room_id              | uuid                     |                     | true     |                                                                                                                                                               | [public.rooms](public.rooms.md) |
| started_at           | timestamp with time zone | now()               | false    |                                                                                                                                                               |                                 |
| status               | text                     | 'in_progress'::text | false    |                                                                                                                                                               |                                 |
| validation_status    | text                     | 'legacy'::text      | false    |                                                                                                                                                               |                                 |
| winning_team         | smallint                 |                     | true     |                                                                                                                                                               |                                 |

## Constraints

| Name                                    | Type        | Definition                                                                                                                                                                                                                                                                                   |
| --------------------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| game_matches_archive_operation_check    | CHECK       | CHECK ((archive_operation = ANY (ARRAY['upload'::text, 'purge_derived'::text, 'purge_all'::text])))                                                                                                                                                                                          |
| game_matches_archived_through_seq_check | CHECK       | CHECK ((archived_through_seq >= 0))                                                                                                                                                                                                                                                          |
| game_matches_room_id_fkey               | FOREIGN KEY | FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE SET NULL                                                                                                                                                                                                                                |
| game_matches_status_check               | CHECK       | CHECK ((status = ANY (ARRAY['in_progress'::text, 'completed'::text, 'abandoned'::text])))                                                                                                                                                                                                    |
| game_matches_validation_status_check    | CHECK       | CHECK ((validation_status = ANY (ARRAY['pending'::text, 'passed'::text, 'failed'::text, 'legacy'::text])))                                                                                                                                                                                   |
| match_completion                        | CHECK       | CHECK ((((status = 'in_progress'::text) AND (completed_at IS NULL) AND (winning_team IS NULL)) OR ((status = 'completed'::text) AND (completed_at IS NOT NULL) AND (winning_team IS NOT NULL)) OR ((status = 'abandoned'::text) AND (completed_at IS NOT NULL) AND (winning_team IS NULL)))) |
| ranked_matches_mode_check               | CHECK       | CHECK ((mode = ANY (ARRAY['normal'::text, 'pro'::text])))                                                                                                                                                                                                                                    |
| ranked_matches_pkey                     | PRIMARY KEY | PRIMARY KEY (id)                                                                                                                                                                                                                                                                             |
| ranked_matches_winning_team_check       | CHECK       | CHECK ((winning_team = ANY (ARRAY[0, 1])))                                                                                                                                                                                                                                                   |
| verify_match_room_lifecycle             | TRIGGER     | CREATE CONSTRAINT TRIGGER verify_match_room_lifecycle AFTER INSERT OR UPDATE OF status, room_id ON public.game_matches DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION meitra_private.assert_room_match_lifecycle()                                                              |

## Indexes

| Name                              | Definition                                                                                                                                    |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| game_matches_archive_work         | CREATE INDEX game_matches_archive_work ON public.game_matches USING btree (next_attempt_at, started_at) WHERE (archive_operation IS NOT NULL) |
| game_matches_one_active_room      | CREATE UNIQUE INDEX game_matches_one_active_room ON public.game_matches USING btree (room_id) WHERE (status = 'in_progress'::text)            |
| game_matches_room_started         | CREATE INDEX game_matches_room_started ON public.game_matches USING btree (room_id, started_at DESC)                                          |
| ranked_matches_completed_mode_idx | CREATE INDEX ranked_matches_completed_mode_idx ON public.game_matches USING btree (mode) WHERE (completed_at IS NOT NULL)                     |
| ranked_matches_pkey               | CREATE UNIQUE INDEX ranked_matches_pkey ON public.game_matches USING btree (id)                                                               |

## Triggers

| Name                        | Definition                                                                                                                                                                                                                      |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| project_match_insert        | CREATE TRIGGER project_match_insert AFTER INSERT ON public.game_matches FOR EACH ROW EXECUTE FUNCTION meitra_private.project_match_lifecycle()                                                                                  |
| project_match_status        | CREATE TRIGGER project_match_status AFTER UPDATE OF status ON public.game_matches FOR EACH ROW WHEN ((old.status IS DISTINCT FROM new.status)) EXECUTE FUNCTION meitra_private.project_match_lifecycle()                        |
| verify_match_room_lifecycle | CREATE CONSTRAINT TRIGGER verify_match_room_lifecycle AFTER INSERT OR UPDATE OF status, room_id ON public.game_matches DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION meitra_private.assert_room_match_lifecycle() |

## Relations

![er](public.game_matches.svg)

---

> Generated by [tbls](https://github.com/k1LoW/tbls)
