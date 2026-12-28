-- Backfill: el usuario que cerró cada turno histórico quedó registrado en el log de auditoría.
UPDATE "cash_sessions" AS cs
SET "closed_by_user_id" = close_log."user_id"
FROM (
  SELECT DISTINCT ON ("entity_id") "entity_id", "user_id"
  FROM "audit_log"
  WHERE "action" = 'cash.session_closed'
    AND "entity" = 'cash_session'
    AND "user_id" IS NOT NULL
  ORDER BY "entity_id", "created_at" DESC
) AS close_log
WHERE cs."id"::text = close_log."entity_id"
  AND cs."closed_by_user_id" IS NULL
  AND cs."closed_at" IS NOT NULL;
