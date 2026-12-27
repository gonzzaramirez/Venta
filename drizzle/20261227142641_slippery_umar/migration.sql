ALTER TABLE "cash_sessions" ADD COLUMN "closed_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "sales" ADD COLUMN "cash_session_id" uuid;--> statement-breakpoint
CREATE UNIQUE INDEX "cash_sessions_one_open_per_tenant_idx" ON "cash_sessions" ("tenant_id") WHERE "closed_at" is null;--> statement-breakpoint
CREATE INDEX "sales_tenant_cash_session_idx" ON "sales" ("tenant_id","cash_session_id");--> statement-breakpoint
ALTER TABLE "cash_sessions" ADD CONSTRAINT "cash_sessions_closed_by_user_id_users_id_fkey" FOREIGN KEY ("closed_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "sales" ADD CONSTRAINT "sales_cash_session_id_cash_sessions_id_fkey" FOREIGN KEY ("cash_session_id") REFERENCES "cash_sessions"("id") ON DELETE SET NULL;--> statement-breakpoint
-- Backfill: vincula ventas históricas con la sesión de caja que estaba abierta según su fecha de cobro.
UPDATE "sales" AS s
SET "cash_session_id" = match."session_id"
FROM (
  SELECT s2."id" AS sale_id,
         (SELECT cs."id" FROM "cash_sessions" cs
          WHERE cs."tenant_id" = s2."tenant_id"
            AND s2."sold_at" >= cs."opened_at"
            AND (cs."closed_at" IS NULL OR s2."sold_at" <= cs."closed_at")
          ORDER BY cs."opened_at" DESC
          LIMIT 1) AS session_id
  FROM "sales" s2
  WHERE s2."cash_session_id" IS NULL
) AS match
WHERE s."id" = match."sale_id" AND match."session_id" IS NOT NULL;