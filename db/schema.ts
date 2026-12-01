import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgPolicy,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

export const memberRoleEnum = pgEnum('member_role', ['owner', 'admin', 'employee']);
export const productUnitEnum = pgEnum('product_unit', ['unit', 'kg', 'gram', 'liter']);
export const paymentMethodEnum = pgEnum('payment_method', [
  'cash',
  'debit',
  'credit',
  'transfer',
  'mercadopago',
  'other',
]);
export const saleStatusEnum = pgEnum('sale_status', ['completed', 'cancelled']);
export const stockMovementTypeEnum = pgEnum('stock_movement_type', ['sale', 'purchase', 'adjustment']);
export const onboardingStepEnum = pgEnum('onboarding_step', [
  'profile',
  'branding',
  'employees',
  'products',
  'done',
]);

const uuidId = () => uuid('id').primaryKey().default(sql`gen_random_uuid()`);

const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
};

// Identity and invitation tables stay outside RLS: they are read before a tenant context exists.
export const tenants = pgTable('tenants', {
  id: uuidId(),
  slug: varchar('slug', { length: 80 }).notNull().unique(),
  name: text('name').notNull(),
  cuit: varchar('cuit', { length: 20 }),
  address: text('address'),
  logoUrl: text('logo_url'),
  imageUrl: text('image_url'),
  currency: varchar('currency', { length: 3 }).notNull().default('ARS'),
  timezone: text('timezone').notNull().default('America/Argentina/Buenos_Aires'),
  onboardingStep: onboardingStepEnum('onboarding_step').notNull().default('profile'),
  onboardingCompletedAt: timestamp('onboarding_completed_at', { withTimezone: true }),
  settings: jsonb('settings').notNull().default(sql`'{}'::jsonb`),
  ...timestamps,
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
});

export const users = pgTable('users', {
  id: uuidId(),
  googleSub: text('google_sub').notNull().unique(),
  email: text('email').notNull().unique(),
  name: text('name'),
  imageUrl: text('image_url'),
  ...timestamps,
});

export const memberships = pgTable(
  'memberships',
  {
    id: uuidId(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    role: memberRoleEnum('role').notNull().default('employee'),
    active: boolean('active').notNull().default(true),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('memberships_tenant_user_idx').on(t.tenantId, t.userId),
    index('memberships_user_idx').on(t.userId),
  ],
);

export const invitations = pgTable(
  'invitations',
  {
    id: uuidId(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
    email: text('email').notNull(),
    role: memberRoleEnum('role').notNull().default('employee'),
    token: uuid('token').notNull().default(sql`gen_random_uuid()`).unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true })
      .notNull()
      .default(sql`now() + interval '7 days'`),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index('invitations_email_idx').on(t.email)],
);

const tenantIdColumn = () =>
  uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' });

const tenantIsolation = (column: AnyPgColumn) =>
  pgPolicy('tenant_isolation', {
    for: 'all',
    using: sql`${column} = nullif(current_setting('app.tenant_id', true), '')::uuid`,
    withCheck: sql`${column} = nullif(current_setting('app.tenant_id', true), '')::uuid`,
  });

export const categories = pgTable.withRLS(
  'categories',
  {
    id: uuidId(),
    tenantId: tenantIdColumn(),
    name: text('name').notNull(),
    position: integer('position').notNull().default(0),
    active: boolean('active').notNull().default(true),
    ...timestamps,
  },
  (t) => [
    tenantIsolation(t.tenantId),
    index('categories_tenant_position_idx').on(t.tenantId, t.position),
  ],
);

export const products = pgTable.withRLS(
  'products',
  {
    id: uuidId(),
    tenantId: tenantIdColumn(),
    categoryId: uuid('category_id').references(() => categories.id, { onDelete: 'set null' }),
    barcode: varchar('barcode', { length: 64 }),
    name: text('name').notNull(),
    description: text('description'),
    purchasePriceCents: integer('purchase_price_cents').notNull().default(0),
    salePriceCents: integer('sale_price_cents').notNull(),
    stockQuantity: numeric('stock_quantity', { precision: 12, scale: 3 }).notNull().default('0'),
    minStockQuantity: numeric('min_stock_quantity', { precision: 12, scale: 3 })
      .notNull()
      .default('0'),
    unit: productUnitEnum('unit').notNull().default('unit'),
    trackStock: boolean('track_stock').notNull().default(true),
    quickSale: boolean('quick_sale').notNull().default(false),
    imageUrl: text('image_url'),
    position: integer('position').notNull().default(0),
    active: boolean('active').notNull().default(true),
    ...timestamps,
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (t) => [
    tenantIsolation(t.tenantId),
    uniqueIndex('products_tenant_barcode_idx').on(t.tenantId, t.barcode),
    index('products_tenant_position_idx').on(t.tenantId, t.position),
  ],
);

export const suppliers = pgTable.withRLS(
  'suppliers',
  {
    id: uuidId(),
    tenantId: tenantIdColumn(),
    name: text('name').notNull(),
    cuit: varchar('cuit', { length: 20 }),
    email: text('email'),
    phone: text('phone'),
    notes: text('notes'),
    active: boolean('active').notNull().default(true),
    ...timestamps,
  },
  (t) => [tenantIsolation(t.tenantId), index('suppliers_tenant_idx').on(t.tenantId)],
);

export const productSuppliers = pgTable.withRLS(
  'product_suppliers',
  {
    id: uuidId(),
    tenantId: tenantIdColumn(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    supplierId: uuid('supplier_id')
      .notNull()
      .references(() => suppliers.id, { onDelete: 'cascade' }),
    supplierSku: varchar('supplier_sku', { length: 64 }),
    purchasePriceCents: integer('purchase_price_cents'),
    ...timestamps,
  },
  (t) => [
    tenantIsolation(t.tenantId),
    uniqueIndex('product_suppliers_pair_idx').on(t.productId, t.supplierId),
  ],
);

export const shortcuts = pgTable.withRLS(
  'shortcuts',
  {
    id: uuidId(),
    tenantId: tenantIdColumn(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    key: varchar('key', { length: 32 }).notNull(),
    ...timestamps,
  },
  (t) => [
    tenantIsolation(t.tenantId),
    index('shortcuts_tenant_user_key_idx').on(t.tenantId, t.userId, t.key),
  ],
);

export const customers = pgTable.withRLS(
  'customers',
  {
    id: uuidId(),
    tenantId: tenantIdColumn(),
    name: text('name').notNull(),
    phone: text('phone'),
    email: text('email'),
    document: varchar('document', { length: 20 }),
    notes: text('notes'),
    ...timestamps,
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (t) => [tenantIsolation(t.tenantId), index('customers_tenant_idx').on(t.tenantId)],
);

export const sales = pgTable.withRLS(
  'sales',
  {
    id: uuidId(),
    tenantId: tenantIdColumn(),
    number: integer('number').notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    customerId: uuid('customer_id').references(() => customers.id),
    subtotalCents: integer('subtotal_cents').notNull(),
    discountCents: integer('discount_cents').notNull().default(0),
    totalCents: integer('total_cents').notNull(),
    status: saleStatusEnum('status').notNull().default('completed'),
    soldAt: timestamp('sold_at', { withTimezone: true }).notNull().defaultNow(),
    notes: text('notes'),
    ...timestamps,
  },
  (t) => [
    tenantIsolation(t.tenantId),
    uniqueIndex('sales_tenant_number_idx').on(t.tenantId, t.number),
    index('sales_tenant_sold_at_idx').on(t.tenantId, t.soldAt),
  ],
);

export const saleItems = pgTable.withRLS(
  'sale_items',
  {
    id: uuidId(),
    tenantId: tenantIdColumn(),
    saleId: uuid('sale_id')
      .notNull()
      .references(() => sales.id, { onDelete: 'cascade' }),
    productId: uuid('product_id').references(() => products.id),
    nameSnapshot: text('name_snapshot').notNull(),
    quantity: numeric('quantity', { precision: 12, scale: 3 }).notNull(),
    unitPriceCents: integer('unit_price_cents').notNull(),
    discountCents: integer('discount_cents').notNull().default(0),
    subtotalCents: integer('subtotal_cents').notNull(),
    createdAt: timestamps.createdAt,
  },
  (t) => [tenantIsolation(t.tenantId), index('sale_items_sale_idx').on(t.saleId)],
);

export const salePayments = pgTable.withRLS(
  'sale_payments',
  {
    id: uuidId(),
    tenantId: tenantIdColumn(),
    saleId: uuid('sale_id')
      .notNull()
      .references(() => sales.id, { onDelete: 'cascade' }),
    method: paymentMethodEnum('method').notNull(),
    amountCents: integer('amount_cents').notNull(),
    reference: text('reference'),
    paidAt: timestamp('paid_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [tenantIsolation(t.tenantId), index('sale_payments_sale_idx').on(t.saleId)],
);

export const stockMovements = pgTable.withRLS(
  'stock_movements',
  {
    id: uuidId(),
    tenantId: tenantIdColumn(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    type: stockMovementTypeEnum('type').notNull(),
    quantityDelta: numeric('quantity_delta', { precision: 12, scale: 3 }).notNull(),
    balanceAfter: numeric('balance_after', { precision: 12, scale: 3 }).notNull(),
    saleId: uuid('sale_id').references(() => sales.id),
    purchaseId: uuid('purchase_id'),
    userId: uuid('user_id').references(() => users.id),
    reason: text('reason'),
    createdAt: timestamps.createdAt,
  },
  (t) => [
    tenantIsolation(t.tenantId),
    index('stock_movements_product_created_idx').on(t.productId, t.createdAt),
  ],
);

export const purchases = pgTable.withRLS(
  'purchases',
  {
    id: uuidId(),
    tenantId: tenantIdColumn(),
    number: integer('number').notNull(),
    supplierId: uuid('supplier_id').references(() => suppliers.id),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    totalCents: integer('total_cents').notNull(),
    purchasedAt: timestamp('purchased_at', { withTimezone: true }).notNull().defaultNow(),
    ...timestamps,
  },
  (t) => [
    tenantIsolation(t.tenantId),
    uniqueIndex('purchases_tenant_number_idx').on(t.tenantId, t.number),
  ],
);

export const purchaseItems = pgTable.withRLS(
  'purchase_items',
  {
    id: uuidId(),
    tenantId: tenantIdColumn(),
    purchaseId: uuid('purchase_id')
      .notNull()
      .references(() => purchases.id, { onDelete: 'cascade' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id),
    quantity: numeric('quantity', { precision: 12, scale: 3 }).notNull(),
    unitCostCents: integer('unit_cost_cents').notNull(),
    subtotalCents: integer('subtotal_cents').notNull(),
  },
  (t) => [tenantIsolation(t.tenantId), index('purchase_items_purchase_idx').on(t.purchaseId)],
);

export const cashSessions = pgTable.withRLS(
  'cash_sessions',
  {
    id: uuidId(),
    tenantId: tenantIdColumn(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    openedAt: timestamp('opened_at', { withTimezone: true }).notNull().defaultNow(),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    openingAmountCents: integer('opening_amount_cents').notNull().default(0),
    closingAmountCents: integer('closing_amount_cents'),
    notes: text('notes'),
  },
  (t) => [tenantIsolation(t.tenantId), index('cash_sessions_tenant_idx').on(t.tenantId)],
);

// Reserved for the ARCA integration: invoice numbers are strictly sequential per point of sale.
export const invoiceSequences = pgTable.withRLS(
  'invoice_sequences',
  {
    tenantId: tenantIdColumn(),
    pointOfSale: integer('point_of_sale').notNull().default(1),
    nextNumber: integer('next_number').notNull().default(1),
    ...timestamps,
  },
  (t) => [
    tenantIsolation(t.tenantId),
    uniqueIndex('invoice_sequences_tenant_pos_idx').on(t.tenantId, t.pointOfSale),
  ],
);

export const invoices = pgTable.withRLS(
  'invoices',
  {
    id: uuidId(),
    tenantId: tenantIdColumn(),
    saleId: uuid('sale_id')
      .notNull()
      .references(() => sales.id),
    pointOfSale: integer('point_of_sale').notNull().default(1),
    number: integer('number').notNull(),
    cae: text('cae'),
    status: text('status').notNull().default('pending'),
    issuedAt: timestamp('issued_at', { withTimezone: true }),
    createdAt: timestamps.createdAt,
  },
  (t) => [
    tenantIsolation(t.tenantId),
    uniqueIndex('invoices_tenant_pos_number_idx').on(t.tenantId, t.pointOfSale, t.number),
  ],
);

export const auditLog = pgTable.withRLS(
  'audit_log',
  {
    id: uuidId(),
    tenantId: tenantIdColumn(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    action: text('action').notNull(),
    entity: text('entity').notNull(),
    entityId: text('entity_id'),
    metadata: jsonb('metadata'),
    createdAt: timestamps.createdAt,
  },
  (t) => [tenantIsolation(t.tenantId), index('audit_log_tenant_created_idx').on(t.tenantId, t.createdAt)],
);

