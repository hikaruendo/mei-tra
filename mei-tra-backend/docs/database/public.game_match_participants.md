# public.game_match_participants

## Columns

| Name             | Type                     | Default           | Nullable | Children                                                                                  | Parents                                       | Comment                                                                                                       |
| ---------------- | ------------------------ | ----------------- | -------- | ----------------------------------------------------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| controller_type  | text                     | 'human'::text     | false    |                                                                                           |                                               |                                                                                                               |
| forfeited        | boolean                  | false             | false    |                                                                                           |                                               |                                                                                                               |
| id               | uuid                     | gen_random_uuid() | false    | [public.game_history](public.game_history.md) [public.game_states](public.game_states.md) |                                               |                                                                                                               |
| joined_at        | timestamp with time zone | now()             | false    |                                                                                           |                                               |                                                                                                               |
| learning_consent | boolean                  |                   | true     |                                                                                           |                                               | 人間の参加行を作った時点の学習同意。対局中にOFFにするとfalseになり、その後ONにしても戻らない。COMの行はNULL。 |
| left_at          | timestamp with time zone |                   | true     |                                                                                           |                                               |                                                                                                               |
| match_id         | uuid                     |                   | false    | [public.game_history](public.game_history.md) [public.game_states](public.game_states.md) | [public.game_matches](public.game_matches.md) |                                                                                                               |
| seat_index       | integer                  |                   | true     |                                                                                           |                                               |                                                                                                               |
| started_match    | boolean                  | true              | false    |                                                                                           |                                               |                                                                                                               |
| team             | smallint                 |                   | false    |                                                                                           |                                               |                                                                                                               |
| user_id          | uuid                     |                   | true     |                                                                                           |                                               |                                                                                                               |

## Constraints

| Name                                          | Type        | Definition                                                           |
| --------------------------------------------- | ----------- | -------------------------------------------------------------------- |
| game_match_participants_controller_type_check | CHECK       | CHECK ((controller_type = ANY (ARRAY['human'::text, 'com'::text])))  |
| game_match_participants_match_identity        | UNIQUE      | UNIQUE (match_id, id)                                                |
| game_match_participants_pkey                  | PRIMARY KEY | PRIMARY KEY (id)                                                     |
| game_match_participants_seat_index_check      | CHECK       | CHECK (((seat_index >= 0) AND (seat_index <= 3)))                    |
| game_match_participants_user_fkey             | FOREIGN KEY | FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL   |
| participant_interval                          | CHECK       | CHECK (((left_at IS NULL) OR (left_at >= joined_at)))                |
| ranked_match_participants_match_id_fkey       | FOREIGN KEY | FOREIGN KEY (match_id) REFERENCES game_matches(id) ON DELETE CASCADE |
| ranked_match_participants_team_check          | CHECK       | CHECK ((team = ANY (ARRAY[0, 1])))                                   |

## Indexes

| Name                                   | Definition                                                                                                                                                                         |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| game_match_participant_active_seat     | CREATE UNIQUE INDEX game_match_participant_active_seat ON public.game_match_participants USING btree (match_id, seat_index) WHERE ((left_at IS NULL) AND (seat_index IS NOT NULL)) |
| game_match_participants_match_identity | CREATE UNIQUE INDEX game_match_participants_match_identity ON public.game_match_participants USING btree (match_id, id)                                                            |
| game_match_participants_match_seat     | CREATE INDEX game_match_participants_match_seat ON public.game_match_participants USING btree (match_id, seat_index)                                                               |
| game_match_participants_pkey           | CREATE UNIQUE INDEX game_match_participants_pkey ON public.game_match_participants USING btree (id)                                                                                |
| ranked_match_participants_user_idx     | CREATE INDEX ranked_match_participants_user_idx ON public.game_match_participants USING btree (user_id)                                                                            |

## Relations

![er](public.game_match_participants.svg)

---

> Generated by [tbls](https://github.com/k1LoW/tbls)
