CREATE TYPE "cash_movement_type" AS ENUM('in', 'out');--> statement-breakpoint
CREATE TABLE "cash_movements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"tenant_id" uuid NOT NULL,
	"cash_session_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"type" "cash_movement_type" NOT NULL,
	"amount_cents" integer NOT NULL,
	"reason" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "cash_movements" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cash_sessions" ADD COLUMN "expected_cash_cents" integer;--> statement-breakpoint
ALTER TABLE "cash_sessions" ADD COLUMN "difference_cents" integer;--> statement-breakpoint
ALTER TABLE "cash_sessions" ADD COLUMN "blind_close" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "cash_sessions" ADD COLUMN "reconciled_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "cash_sessions" ADD COLUMN "reconciled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "cash_sessions" ADD COLUMN "reconciliation_note" text;--> statement-breakpoint
ALTER TABLE "sales" ADD COLUMN "client_sale_id" uuid;--> statement-breakpoint
ALTER TABLE "sales" ADD COLUMN "cancelled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "sales" ADD COLUMN "cancelled_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "sales" ADD COLUMN "cancellation_reason" text;--> statement-breakpoint
CREATE INDEX "cash_movements_session_idx" ON "cash_movements" ("cash_session_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "sales_tenant_client_sale_idx" ON "sales" ("tenant_id","client_sale_id");--> statement-breakpoint
ALTER TABLE "cash_movements" ADD CONSTRAINT "cash_movements_tenant_id_tenants_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "cash_movements" ADD CONSTRAINT "cash_movements_cash_session_id_cash_sessions_id_fkey" FOREIGN KEY ("cash_session_id") REFERENCES "cash_sessions"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "cash_movements" ADD CONSTRAINT "cash_movements_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "cash_sessions" ADD CONSTRAINT "cash_sessions_reconciled_by_user_id_users_id_fkey" FOREIGN KEY ("reconciled_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "sales" ADD CONSTRAINT "sales_cancelled_by_user_id_users_id_fkey" FOREIGN KEY ("cancelled_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "cash_movements" AS PERMISSIVE FOR ALL TO public USING ("cash_movements"."tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("cash_movements"."tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid);