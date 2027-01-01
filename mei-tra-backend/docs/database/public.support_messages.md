# public.support_messages

## Columns

| Name              | Type                     | Default                       | Nullable | Children                                                    | Parents                                                         |
| ----------------- | ------------------------ | ----------------------------- | -------- | ----------------------------------------------------------- | --------------------------------------------------------------- |
| answer            | text                     |                               | true     |                                                             |                                                                 |
| answer_expires_at | timestamp with time zone |                               | true     |                                                             |                                                                 |
| body              | text                     |                               | false    |                                                             |                                                                 |
| context           | jsonb                    | '{}'::jsonb                   | false    |                                                             |                                                                 |
| conversation_id   | uuid                     |                               | false    |                                                             | [public.support_conversations](public.support_conversations.md) |
| created_at        | timestamp with time zone | now()                         | false    |                                                             |                                                                 |
| expires_at        | timestamp with time zone | (now() + '90 days'::interval) | false    |                                                             |                                                                 |
| id                | uuid                     |                               | false    | [public.support_ai_attempts](public.support_ai_attempts.md) |                                                                 |
| seq               | bigint                   |                               | false    |                                                             |                                                                 |
| state             | text                     | 'pending'::text               | false    |                                                             |                                                                 |
| summary           | text                     |                               | true     |                                                             |                                                                 |

## Constraints

| Name                                  | Type        | Definition                                                                                                              |
| ------------------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------- |
| support_messages_body_check           | CHECK       | CHECK (((length(body) >= 1) AND (length(body) <= 8000)))                                                                |
| support_messages_conversation_id_fkey | FOREIGN KEY | FOREIGN KEY (conversation_id) REFERENCES support_conversations(id) ON DELETE CASCADE                                    |
| support_messages_pkey                 | PRIMARY KEY | PRIMARY KEY (id)                                                                                                        |
| support_messages_seq_key              | UNIQUE      | UNIQUE (seq)                                                                                                            |
| support_messages_state_check          | CHECK       | CHECK ((state = ANY (ARRAY['pending'::text, 'running'::text, 'answered'::text, 'unavailable'::text, 'limited'::text]))) |

## Indexes

| Name                          | Definition                                                                                                                |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| support_messages_conversation | CREATE INDEX support_messages_conversation ON public.support_messages USING btree (conversation_id, seq)                  |
| support_messages_expiry       | CREATE INDEX support_messages_expiry ON public.support_messages USING btree (expires_at)                                  |
| support_messages_pending      | CREATE INDEX support_messages_pending ON public.support_messages USING btree (created_at) WHERE (state = 'pending'::text) |
| support_messages_pkey         | CREATE UNIQUE INDEX support_messages_pkey ON public.support_messages USING btree (id)                                     |
| support_messages_seq_key      | CREATE UNIQUE INDEX support_messages_seq_key ON public.support_messages USING btree (seq)                                 |

## Triggers

| Name                   | Definition                                                                                                                                                                                            |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| support_message_delete | CREATE TRIGGER support_message_delete AFTER DELETE ON public.support_messages REFERENCING OLD TABLE AS deleted_support_messages FOR EACH STATEMENT EXECUTE FUNCTION private.support_message_deleted() |

## Relations

![er](public.support_messages.svg)

---

> Generated by [tbls](https://github.com/k1LoW/tbls)
