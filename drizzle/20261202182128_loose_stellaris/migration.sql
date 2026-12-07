CREATE TYPE "batch_strategy" AS ENUM('fifo', 'fefo');--> statement-breakpoint
CREATE TYPE "price_batch_source" AS ENUM('manual', 'bulk', 'supplier', 'rule', 'import');--> statement-breakpoint
CREATE TYPE "pricing_scope" AS ENUM('all', 'category', 'supplier');--> statement-breakpoint
CREATE TYPE "rounding_mode" AS ENUM('none', 'unit', 'ends_90', 'ends_99', 'nearest_50', 'nearest_100');--> statement-breakpoint
CREATE TABLE "global_barcodes" (
	"barcode" varchar(64) PRIMARY KEY,
	"name" text NOT NULL,
	"brand" text,
	"category_hint" text,
	"image_url" text,
	"source" text DEFAULT 'openfoodfacts' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "price_change_batches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"tenant_id" uuid NOT NULL,
	"user_id" uuid,
	"source" "price_batch_source" NOT NULL,
	"description" text NOT NULL,
	"item_count" integer DEFAULT 0 NOT NULL,
	"reverted_at" timestamp with time zone,
	"reverted_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "price_change_batches" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "price_change_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"tenant_id" uuid NOT NULL,
	"batch_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"old_purchase_cents" integer NOT NULL,
	"new_purchase_cents" integer NOT NULL,
	"old_sale_cents" integer NOT NULL,
	"new_sale_cents" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "price_change_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "pricing_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"tenant_id" uuid NOT NULL,
	"scope_type" "pricing_scope" NOT NULL,
	"scope_id" uuid,
	"markup_percent" numeric(7,2) NOT NULL,
	"rounding_mode" "rounding_mode" DEFAULT 'unit'::"rounding_mode" NOT NULL,
	"priority" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pricing_rules" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "product_batches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"tenant_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"batch_code" varchar(64) NOT NULL,
	"expires_at" timestamp with time zone,
	"quantity" numeric(12,3) DEFAULT '0' NOT NULL,
	"unit_cost_cents" integer DEFAULT 0 NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "product_batches" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "product_presentations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"tenant_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"name" text NOT NULL,
	"barcode" varchar(64),
	"units_per_pack" numeric(12,3) NOT NULL,
	"sale_price_cents" integer NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "product_presentations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "batch_strategy" "batch_strategy" DEFAULT 'fefo'::"batch_strategy" NOT NULL;--> statement-breakpoint
CREATE INDEX "price_change_batches_tenant_created_idx" ON "price_change_batches" ("tenant_id","created_at");--> statement-breakpoint
CREATE INDEX "price_change_items_batch_idx" ON "price_change_items" ("batch_id");--> statement-breakpoint
CREATE INDEX "pricing_rules_tenant_scope_idx" ON "pricing_rules" ("tenant_id","scope_type","scope_id");--> statement-breakpoint
CREATE INDEX "product_batches_product_expires_idx" ON "product_batches" ("tenant_id","product_id","expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "product_presentations_tenant_barcode_idx" ON "product_presentations" ("tenant_id","barcode");--> statement-breakpoint
CREATE INDEX "product_presentations_product_idx" ON "product_presentations" ("product_id");--> statement-breakpoint
ALTER TABLE "price_change_batches" ADD CONSTRAINT "price_change_batches_tenant_id_tenants_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "price_change_batches" ADD CONSTRAINT "price_change_batches_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "price_change_batches" ADD CONSTRAINT "price_change_batches_reverted_by_user_id_users_id_fkey" FOREIGN KEY ("reverted_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "price_change_items" ADD CONSTRAINT "price_change_items_tenant_id_tenants_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "price_change_items" ADD CONSTRAINT "price_change_items_batch_id_price_change_batches_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "price_change_batches"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "price_change_items" ADD CONSTRAINT "price_change_items_product_id_products_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "pricing_rules" ADD CONSTRAINT "pricing_rules_tenant_id_tenants_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "product_batches" ADD CONSTRAINT "product_batches_tenant_id_tenants_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "product_batches" ADD CONSTRAINT "product_batches_product_id_products_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "product_presentations" ADD CONSTRAINT "product_presentations_tenant_id_tenants_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "product_presentations" ADD CONSTRAINT "product_presentations_product_id_products_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE;--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "price_change_batches" AS PERMISSIVE FOR ALL TO public USING ("price_change_batches"."tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("price_change_batches"."tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "price_change_items" AS PERMISSIVE FOR ALL TO public USING ("price_change_items"."tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("price_change_items"."tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "pricing_rules" AS PERMISSIVE FOR ALL TO public USING ("pricing_rules"."tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("pricing_rules"."tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "product_batches" AS PERMISSIVE FOR ALL TO public USING ("product_batches"."tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("product_batches"."tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "product_presentations" AS PERMISSIVE FOR ALL TO public USING ("product_presentations"."tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("product_presentations"."tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid);