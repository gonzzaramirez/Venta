CREATE TABLE "price_change_pack_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"tenant_id" uuid NOT NULL,
	"batch_id" uuid NOT NULL,
	"presentation_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"old_sale_cents" integer NOT NULL,
	"new_sale_cents" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "price_change_pack_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "processed_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"tenant_id" uuid NOT NULL,
	"scope" varchar(64) NOT NULL,
	"request_id" varchar(80) NOT NULL,
	"result" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "processed_requests" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cash_movements" ADD COLUMN "expense_id" uuid;--> statement-breakpoint
ALTER TABLE "cash_movements" ADD COLUMN "purchase_id" uuid;--> statement-breakpoint
ALTER TABLE "price_change_batches" ADD COLUMN "purchase_id" uuid;--> statement-breakpoint
ALTER TABLE "product_batches" ADD COLUMN "purchase_id" uuid;--> statement-breakpoint
ALTER TABLE "purchase_items" ADD COLUMN "received_quantity" numeric(12,3) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "purchase_items" ADD COLUMN "batch_code" varchar(64);--> statement-breakpoint
ALTER TABLE "purchase_items" ADD COLUMN "expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "purchases" ADD COLUMN "update_costs" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "purchases" ADD COLUMN "client_purchase_id" uuid;--> statement-breakpoint
ALTER TABLE "purchases" ADD COLUMN "cancelled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "purchases" ADD COLUMN "cancelled_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "purchases" ADD COLUMN "cancel_reason" text;--> statement-breakpoint
CREATE INDEX "cash_movements_expense_idx" ON "cash_movements" ("expense_id");--> statement-breakpoint
CREATE INDEX "cash_movements_purchase_idx" ON "cash_movements" ("purchase_id");--> statement-breakpoint
-- Deduplicar ítems de una misma tanda para el mismo producto antes de crear el índice único.
-- Conserva el snapshot inicial (primera fila) y el precio final aplicado (última fila).
UPDATE "price_change_items" AS pci
SET
  "old_purchase_cents" = agg."first_old_p",
  "old_sale_cents" = agg."first_old_s",
  "new_purchase_cents" = agg."last_new_p",
  "new_sale_cents" = agg."last_new_s"
FROM (
  SELECT
    "batch_id",
    "product_id",
    (array_agg("old_purchase_cents" ORDER BY ctid))[1] AS "first_old_p",
    (array_agg("old_sale_cents" ORDER BY ctid))[1] AS "first_old_s",
    (array_agg("new_purchase_cents" ORDER BY ctid DESC))[1] AS "last_new_p",
    (array_agg("new_sale_cents" ORDER BY ctid DESC))[1] AS "last_new_s",
    (min(ctid)) AS "first_ctid"
  FROM "price_change_items"
  GROUP BY "batch_id", "product_id"
  HAVING count(*) > 1
) AS agg
WHERE pci."batch_id" = agg."batch_id"
  AND pci."product_id" = agg."product_id"
  AND pci.ctid = agg."first_ctid";--> statement-breakpoint
DELETE FROM "price_change_items" AS a
USING "price_change_items" AS b
WHERE a."batch_id" = b."batch_id"
  AND a."product_id" = b."product_id"
  AND a.ctid > b.ctid;--> statement-breakpoint
CREATE UNIQUE INDEX "price_change_items_batch_product_idx" ON "price_change_items" ("batch_id","product_id");--> statement-breakpoint
CREATE INDEX "price_change_pack_items_batch_idx" ON "price_change_pack_items" ("batch_id");--> statement-breakpoint
CREATE UNIQUE INDEX "price_change_pack_items_batch_pack_idx" ON "price_change_pack_items" ("batch_id","presentation_id");--> statement-breakpoint
CREATE UNIQUE INDEX "processed_requests_tenant_scope_request_idx" ON "processed_requests" ("tenant_id","scope","request_id");--> statement-breakpoint
CREATE INDEX "product_batches_purchase_idx" ON "product_batches" ("purchase_id");--> statement-breakpoint
CREATE UNIQUE INDEX "purchases_tenant_client_purchase_idx" ON "purchases" ("tenant_id","client_purchase_id") WHERE "client_purchase_id" is not null;--> statement-breakpoint
ALTER TABLE "cash_movements" ADD CONSTRAINT "cash_movements_expense_id_expenses_id_fkey" FOREIGN KEY ("expense_id") REFERENCES "expenses"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "cash_movements" ADD CONSTRAINT "cash_movements_purchase_id_purchases_id_fkey" FOREIGN KEY ("purchase_id") REFERENCES "purchases"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "price_change_batches" ADD CONSTRAINT "price_change_batches_purchase_id_purchases_id_fkey" FOREIGN KEY ("purchase_id") REFERENCES "purchases"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "price_change_pack_items" ADD CONSTRAINT "price_change_pack_items_tenant_id_tenants_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "price_change_pack_items" ADD CONSTRAINT "price_change_pack_items_batch_id_price_change_batches_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "price_change_batches"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "price_change_pack_items" ADD CONSTRAINT "price_change_pack_items_nguqpeJPwhPs_fkey" FOREIGN KEY ("presentation_id") REFERENCES "product_presentations"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "price_change_pack_items" ADD CONSTRAINT "price_change_pack_items_product_id_products_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "processed_requests" ADD CONSTRAINT "processed_requests_tenant_id_tenants_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "product_batches" ADD CONSTRAINT "product_batches_purchase_id_purchases_id_fkey" FOREIGN KEY ("purchase_id") REFERENCES "purchases"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_cancelled_by_user_id_users_id_fkey" FOREIGN KEY ("cancelled_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "price_change_pack_items" AS PERMISSIVE FOR ALL TO public USING ("price_change_pack_items"."tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("price_change_pack_items"."tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "processed_requests" AS PERMISSIVE FOR ALL TO public USING ("processed_requests"."tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("processed_requests"."tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
-- Las compras históricas ya sumaron su cantidad completa al stock al registrarse.
UPDATE "purchase_items" SET "received_quantity" = "quantity" WHERE "received_quantity" <> "quantity";--> statement-breakpoint
-- Vincular movimientos de salida existentes con su gasto (emparejamiento 1 a 1 determinista).
WITH "pairs" AS (
  SELECT
    cm."id" AS "movement_id",
    e."id" AS "expense_id",
    row_number() OVER (PARTITION BY cm."id" ORDER BY e."spent_at" DESC, e."id") AS "rn_cm",
    row_number() OVER (PARTITION BY e."id" ORDER BY cm."created_at" DESC, cm."id") AS "rn_exp"
  FROM "cash_movements" cm
  INNER JOIN "expenses" e
    ON e."tenant_id" = cm."tenant_id"
   AND e."cash_session_id" IS NOT NULL
   AND cm."cash_session_id" = e."cash_session_id"
  WHERE cm."expense_id" IS NULL
    AND cm."type" = 'out'
    AND cm."amount_cents" = e."amount_cents"
    AND cm."reason" = 'Gasto: ' || e."description"
)
UPDATE "cash_movements" AS cm
SET "expense_id" = p."expense_id"
FROM "pairs" p
WHERE cm."id" = p."movement_id"
  AND p."rn_cm" = 1
  AND p."rn_exp" = 1;