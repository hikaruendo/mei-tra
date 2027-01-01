# public.rooms

## Description

対局ルームの設定・状態を保持する。host_seat_id がホスト席の正本。

## Columns

| Name             | Type                     | Default                                                                                                      | Nullable | Children                                                                                                                                                                                                                                                                    | Parents                                       | Comment         |
| ---------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------ | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- | --------------- |
| created_at       | timestamp with time zone | now()                                                                                                        | true     |                                                                                                                                                                                                                                                                             |                                               |                 |
| host_seat_id     | uuid                     |                                                                                                              | true     |                                                                                                                                                                                                                                                                             | [public.room_players](public.room_players.md) | Host seat UUID. |
| id               | uuid                     | uuid_generate_v4()                                                                                           | false    | [public.active_room_memberships](public.active_room_memberships.md) [public.chat_rooms](public.chat_rooms.md) [public.game_matches](public.game_matches.md) [public.room_membership_events](public.room_membership_events.md) [public.room_players](public.room_players.md) | [public.room_players](public.room_players.md) |                 |
| last_activity_at | timestamp with time zone | now()                                                                                                        | true     |                                                                                                                                                                                                                                                                             |                                               |                 |
| name             | varchar(255)             |                                                                                                              | false    |                                                                                                                                                                                                                                                                             |                                               |                 |
| roster_version   | bigint                   | 0                                                                                                            | false    |                                                                                                                                                                                                                                                                             |                                               |                 |
| settings         | jsonb                    | '{"password": null, "isPrivate": false, "maxPlayers": 4, "pointsToWin": 10, "allowSpectators": true}'::jsonb | false    |                                                                                                                                                                                                                                                                             |                                               |                 |
| status           | room_status              | 'waiting'::room_status                                                                                       | false    |                                                                                                                                                                                                                                                                             |                                               |                 |
| updated_at       | timestamp with time zone | now()                                                                                                        | true     |                                                                                                                                                                                                                                                                             |                                               |                 |

## Viewpoints

| Name                                             | Definition                                                           |
| ------------------------------------------------ | -------------------------------------------------------------------- |
| [ゲーム進行](viewpoint-gameplay.md)              | ルーム、canonical seat、ゲーム状態、リプレイ履歴の関係。             |
| [ルーム所属リース](viewpoint-room-membership.md) | 同一ユーザーの多重入室を防ぎ、再接続・退出を席UUIDとともに監査する。 |

## Constraints

| Name                           | Type        | Definition                                                                                                                                                                                               |
| ------------------------------ | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| room_match_lifecycle           | TRIGGER     | CREATE CONSTRAINT TRIGGER room_match_lifecycle AFTER INSERT OR UPDATE OF status ON public.rooms DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION meitra_private.assert_room_match_lifecycle() |
| rooms_host_seat_same_room_fkey | FOREIGN KEY | FOREIGN KEY (id, host_seat_id) REFERENCES room_players(room_id, id) ON DELETE SET NULL (host_seat_id) DEFERRABLE INITIALLY DEFERRED                                                                      |
| rooms_pkey                     | PRIMARY KEY | PRIMARY KEY (id)                                                                                                                                                                                         |

## Indexes

| Name                    | Definition                                                                          |
| ----------------------- | ----------------------------------------------------------------------------------- |
| idx_rooms_last_activity | CREATE INDEX idx_rooms_last_activity ON public.rooms USING btree (last_activity_at) |
| idx_rooms_status        | CREATE INDEX idx_rooms_status ON public.rooms USING btree (status)                  |
| rooms_host_seat_id_idx  | CREATE INDEX rooms_host_seat_id_idx ON public.rooms USING btree (host_seat_id)      |
| rooms_pkey              | CREATE UNIQUE INDEX rooms_pkey ON public.rooms USING btree (id)                     |

## Triggers

| Name                       | Definition                                                                                                                                                                                               |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| abandon_deleted_room_match | CREATE TRIGGER abandon_deleted_room_match BEFORE DELETE ON public.rooms FOR EACH ROW EXECUTE FUNCTION meitra_private.abandon_deleted_room_match()                                                        |
| create_game_room_chat      | CREATE TRIGGER create_game_room_chat AFTER INSERT ON public.rooms FOR EACH ROW EXECUTE FUNCTION meitra_private.create_game_room_chat()                                                                   |
| reject_deleting_room_host  | CREATE TRIGGER reject_deleting_room_host BEFORE INSERT OR UPDATE OF host_seat_id ON public.rooms FOR EACH ROW EXECUTE FUNCTION reject_deleting_room_host()                                               |
| room_match_lifecycle       | CREATE CONSTRAINT TRIGGER room_match_lifecycle AFTER INSERT OR UPDATE OF status ON public.rooms DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION meitra_private.assert_room_match_lifecycle() |
| update_rooms_updated_at    | CREATE TRIGGER update_rooms_updated_at BEFORE UPDATE ON public.rooms FOR EACH ROW EXECUTE FUNCTION update_updated_at_column()                                                                            |

## Relations

![er](public.rooms.svg)

---

> Generated by [tbls](https://github.com/k1LoW/tbls)
