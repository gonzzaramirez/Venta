CREATE TYPE "arca_environment" AS ENUM('simulation', 'homologacion', 'produccion');--> statement-breakpoint
CREATE TYPE "invoice_type" AS ENUM('A', 'B', 'C', 'NC_A', 'NC_B', 'NC_C');--> statement-breakpoint
CREATE TYPE "mp_reconciliation_status" AS ENUM('pending', 'matched', 'mismatch', 'approved');--> statement-breakpoint
CREATE TYPE "tax_condition" AS ENUM('monotributo', 'responsable_inscripto', 'exento', 'consumidor_final');--> statement-breakpoint
CREATE TABLE "fiscal_configs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"tenant_id" uuid NOT NULL,
	"cuit" varchar(20) NOT NULL,
	"business_name" text NOT NULL,
	"tax_condition" "tax_condition" DEFAULT 'monotributo'::"tax_condition" NOT NULL,
	"point_of_sale" integer DEFAULT 1 NOT NULL,
	"environment" "arca_environment" DEFAULT 'simulation'::"arca_environment" NOT NULL,
	"auto_issue_on_sale" boolean DEFAULT false NOT NULL,
	"cert_pem_encrypted" text,
	"private_key_encrypted" text,
	"wsaa_token" text,
	"wsaa_sign" text,
	"wsaa_expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "fiscal_configs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "mp_connections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"tenant_id" uuid NOT NULL,
	"mode" varchar(16) DEFAULT 'simulation' NOT NULL,
	"mp_user_id" text,
	"access_token_encrypted" text,
	"refresh_token_encrypted" text,
	"token_expires_at" timestamp with time zone,
	"pos_external_id" text,
	"store_external_id" text,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "mp_connections" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "mp_reconciliations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"tenant_id" uuid NOT NULL,
	"cash_session_id" uuid NOT NULL,
	"status" "mp_reconciliation_status" DEFAULT 'pending'::"mp_reconciliation_status" NOT NULL,
	"venta_total_cents" integer DEFAULT 0 NOT NULL,
	"mp_total_cents" integer DEFAULT 0 NOT NULL,
	"difference_cents" integer DEFAULT 0 NOT NULL,
	"matched_count" integer DEFAULT 0 NOT NULL,
	"unmatched_sale_count" integer DEFAULT 0 NOT NULL,
	"unmatched_mp_count" integer DEFAULT 0 NOT NULL,
	"fee_total_cents" integer DEFAULT 0 NOT NULL,
	"tax_withholding_cents" integer DEFAULT 0 NOT NULL,
	"net_total_cents" integer DEFAULT 0 NOT NULL,
	"details" jsonb DEFAULT '{}' NOT NULL,
	"approved_by_user_id" uuid,
	"approved_at" timestamp with time zone,
	"approval_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "mp_reconciliations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "invoice_sequences" ADD COLUMN "cbte_tipo" integer DEFAULT 11 NOT NULL;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "invoice_type" "invoice_type" DEFAULT 'C'::"invoice_type" NOT NULL;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "cbte_tipo" integer DEFAULT 11 NOT NULL;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "cae_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "total_cents" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "net_cents" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "vat_cents" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "customer_doc_type" integer DEFAULT 99 NOT NULL;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "customer_doc_number" varchar(20);--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "customer_name" text;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "qr_payload" text;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "credit_note_of_invoice_id" uuid;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "error_message" text;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
DROP INDEX "invoice_sequences_tenant_pos_idx";--> statement-breakpoint
CREATE UNIQUE INDEX "invoice_sequences_tenant_pos_idx" ON "invoice_sequences" ("tenant_id","point_of_sale","cbte_tipo");--> statement-breakpoint
DROP INDEX "invoices_tenant_pos_number_idx";--> statement-breakpoint
CREATE UNIQUE INDEX "invoices_tenant_pos_number_idx" ON "invoices" ("tenant_id","point_of_sale","cbte_tipo","number");--> statement-breakpoint
CREATE UNIQUE INDEX "fiscal_configs_tenant_idx" ON "fiscal_configs" ("tenant_id");--> statement-breakpoint
CREATE INDEX "invoices_sale_idx" ON "invoices" ("sale_id");--> statement-breakpoint
CREATE UNIQUE INDEX "mp_connections_tenant_idx" ON "mp_connections" ("tenant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "mp_reconciliations_session_idx" ON "mp_reconciliations" ("tenant_id","cash_session_id");--> statement-breakpoint
ALTER TABLE "fiscal_configs" ADD CONSTRAINT "fiscal_configs_tenant_id_tenants_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "mp_connections" ADD CONSTRAINT "mp_connections_tenant_id_tenants_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "mp_reconciliations" ADD CONSTRAINT "mp_reconciliations_tenant_id_tenants_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "mp_reconciliations" ADD CONSTRAINT "mp_reconciliations_cash_session_id_cash_sessions_id_fkey" FOREIGN KEY ("cash_session_id") REFERENCES "cash_sessions"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "mp_reconciliations" ADD CONSTRAINT "mp_reconciliations_approved_by_user_id_users_id_fkey" FOREIGN KEY ("approved_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "fiscal_configs" AS PERMISSIVE FOR ALL TO public USING ("fiscal_configs"."tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("fiscal_configs"."tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "mp_connections" AS PERMISSIVE FOR ALL TO public USING ("mp_connections"."tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("mp_connections"."tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "mp_reconciliations" AS PERMISSIVE FOR ALL TO public USING ("mp_reconciliations"."tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("mp_reconciliations"."tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid);