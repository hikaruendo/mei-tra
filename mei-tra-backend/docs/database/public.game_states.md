# public.game_states

## Description

ルームごとのバージョン付きゲーム状態。current_seat_id と identitySchemaVersion 2 が席参照の正本。

## Columns

| Name                   | Type                     | Default                                                               | Nullable | Parents                                                                                                           |
| ---------------------- | ------------------------ | --------------------------------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------- |
| created_at             | timestamp with time zone | now()                                                                 | true     |                                                                                                                   |
| current_participant_id | uuid                     |                                                                       | true     | [public.game_match_participants](public.game_match_participants.md)                                               |
| game_phase             | game_phase               |                                                                       | true     |                                                                                                                   |
| match_id               | uuid                     |                                                                       | false    | [public.game_match_participants](public.game_match_participants.md) [public.game_matches](public.game_matches.md) |
| points_to_win          | integer                  | 10                                                                    | true     |                                                                                                                   |
| round_number           | integer                  | 1                                                                     | true     |                                                                                                                   |
| state_data             | jsonb                    | '{}'::jsonb                                                           | false    |                                                                                                                   |
| team_score_records     | jsonb                    | '{"0": [], "1": []}'::jsonb                                           | true     |                                                                                                                   |
| team_scores            | jsonb                    | '{"0": {"play": 0, "total": 0}, "1": {"play": 0, "total": 0}}'::jsonb | true     |                                                                                                                   |
| updated_at             | timestamp with time zone | now()                                                                 | true     |                                                                                                                   |
| version                | bigint                   | 0                                                                     | false    |                                                                                                                   |

## Viewpoints

| Name                                | Definition                                               |
| ----------------------------------- | -------------------------------------------------------- |
| [ゲーム進行](viewpoint-gameplay.md) | ルーム、canonical seat、ゲーム状態、リプレイ履歴の関係。 |

## Constraints

| Name                                             | Type        | Definition                                                                                      |
| ------------------------------------------------ | ----------- | ----------------------------------------------------------------------------------------------- |
| game_states_match_id_current_participant_id_fkey | FOREIGN KEY | FOREIGN KEY (match_id, current_participant_id) REFERENCES game_match_participants(match_id, id) |
| game_states_match_id_fkey                        | FOREIGN KEY | FOREIGN KEY (match_id) REFERENCES game_matches(id) ON DELETE CASCADE                            |
| game_states_pkey                                 | PRIMARY KEY | PRIMARY KEY (match_id)                                                                          |
| state_has_no_duplicate_result                    | CHECK       | CHECK ((NOT (state_data ?| ARRAY['gameOver'::text, 'winningTeam'::text, 'finalScores'::text]))) |

## Indexes

| Name             | Definition                                                                        |
| ---------------- | --------------------------------------------------------------------------------- |
| game_states_pkey | CREATE UNIQUE INDEX game_states_pkey ON public.game_states USING btree (match_id) |

## Triggers

| Name                          | Definition                                                                                                                                         |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| capture_match_frame           | CREATE TRIGGER capture_match_frame AFTER INSERT OR UPDATE ON public.game_states FOR EACH ROW EXECUTE FUNCTION meitra_private.capture_match_frame() |
| update_game_states_updated_at | CREATE TRIGGER update_game_states_updated_at BEFORE UPDATE ON public.game_states FOR EACH ROW EXECUTE FUNCTION update_updated_at_column()          |

## Relations

![er](public.game_states.svg)

---

> Generated by [tbls](https://github.com/k1LoW/tbls)
