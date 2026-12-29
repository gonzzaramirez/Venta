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
export const cashMovementTypeEnum = pgEnum('cash_movement_type', ['in', 'out']);
export const pricingScopeEnum = pgEnum('pricing_scope', ['all', 'category', 'supplier']);
export const roundingModeEnum = pgEnum('rounding_mode', [
  'none',
  'unit',
  'ends_90',
  'ends_99',
  'nearest_50',
  'nearest_100',
]);
export const priceBatchSourceEnum = pgEnum('price_batch_source', [
  'manual',
  'bulk',
  'supplier',
  'rule',
  'import',
]);
export const batchStrategyEnum = pgEnum('batch_strategy', ['fifo', 'fefo']);
export const expenseCategoryEnum = pgEnum('expense_category', [
  'alquiler',
  'servicios',
  'proveedores',
  'impuestos',
  'sueldos',
  'mantenimiento',
  'otros',
]);
export const taxConditionEnum = pgEnum('tax_condition', [
  'monotributo',
  'responsable_inscripto',
  'exento',
  'consumidor_final',
]);
export const arcaEnvironmentEnum = pgEnum('arca_environment', [
  'simulation',
  'homologacion',
  'produccion',
]);
export const invoiceTypeEnum = pgEnum('invoice_type', ['A', 'B', 'C', 'NC_A', 'NC_B', 'NC_C']);
export const mpReconciliationStatusEnum = pgEnum('mp_reconciliation_status', [
  'pending',
  'matched',
  'mismatch',
  'approved',
]);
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
    batchStrategy: batchStrategyEnum('batch_strategy').notNull().default('fefo'),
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
    cashSessionId: uuid('cash_session_id').references(() => cashSessions.id, {
      onDelete: 'set null',
    }),
    subtotalCents: integer('subtotal_cents').notNull(),
    discountCents: integer('discount_cents').notNull().default(0),
    totalCents: integer('total_cents').notNull(),
    status: saleStatusEnum('status').notNull().default('completed'),
    soldAt: timestamp('sold_at', { withTimezone: true }).notNull().defaultNow(),
    clientSaleId: uuid('client_sale_id'),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    cancelledByUserId: uuid('cancelled_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    cancellationReason: text('cancellation_reason'),
    notes: text('notes'),
    ...timestamps,
  },
  (t) => [
    tenantIsolation(t.tenantId),
    uniqueIndex('sales_tenant_number_idx').on(t.tenantId, t.number),
    uniqueIndex('sales_tenant_client_sale_idx').on(t.tenantId, t.clientSaleId),
    index('sales_tenant_sold_at_idx').on(t.tenantId, t.soldAt),
    index('sales_tenant_cash_session_idx').on(t.tenantId, t.cashSessionId),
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
    unitCostCents: integer('unit_cost_cents').notNull().default(0),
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
    updateCosts: boolean('update_costs').notNull().default(true),
    clientPurchaseId: uuid('client_purchase_id'),
    purchasedAt: timestamp('purchased_at', { withTimezone: true }).notNull().defaultNow(),
    notes: text('notes'),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    cancelledByUserId: uuid('cancelled_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    cancelReason: text('cancel_reason'),
    ...timestamps,
  },
  (t) => [
    tenantIsolation(t.tenantId),
    uniqueIndex('purchases_tenant_number_idx').on(t.tenantId, t.number),
    uniqueIndex('purchases_tenant_client_purchase_idx')
      .on(t.tenantId, t.clientPurchaseId)
      .where(sql`${t.clientPurchaseId} is not null`),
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
    receivedQuantity: numeric('received_quantity', { precision: 12, scale: 3 })
      .notNull()
      .default('0'),
    unitCostCents: integer('unit_cost_cents').notNull(),
    subtotalCents: integer('subtotal_cents').notNull(),
    batchCode: varchar('batch_code', { length: 64 }),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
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
    closedByUserId: uuid('closed_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    openingAmountCents: integer('opening_amount_cents').notNull().default(0),
    closingAmountCents: integer('closing_amount_cents'),
    expectedCashCents: integer('expected_cash_cents'),
    differenceCents: integer('difference_cents'),
    blindClose: boolean('blind_close').notNull().default(false),
    reconciledByUserId: uuid('reconciled_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    reconciledAt: timestamp('reconciled_at', { withTimezone: true }),
    reconciliationNote: text('reconciliation_note'),
    notes: text('notes'),
  },
  (t) => [
    tenantIsolation(t.tenantId),
    index('cash_sessions_tenant_idx').on(t.tenantId),
    uniqueIndex('cash_sessions_one_open_per_tenant_idx')
      .on(t.tenantId)
      .where(sql`${t.closedAt} is null`),
  ],
);

export const cashMovements = pgTable.withRLS(
  'cash_movements',
  {
    id: uuidId(),
    tenantId: tenantIdColumn(),
    cashSessionId: uuid('cash_session_id')
      .notNull()
      .references(() => cashSessions.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    type: cashMovementTypeEnum('type').notNull(),
    amountCents: integer('amount_cents').notNull(),
    reason: text('reason').notNull(),
    expenseId: uuid('expense_id').references(() => expenses.id, { onDelete: 'set null' }),
    purchaseId: uuid('purchase_id').references(() => purchases.id, { onDelete: 'set null' }),
    createdAt: timestamps.createdAt,
  },
  (t) => [
    tenantIsolation(t.tenantId),
    index('cash_movements_session_idx').on(t.cashSessionId, t.createdAt),
    index('cash_movements_expense_idx').on(t.expenseId),
    index('cash_movements_purchase_idx').on(t.purchaseId),
  ],
);

// ARCA / AFIP electronic invoicing: strictly sequential per point of sale and voucher type.
export const invoiceSequences = pgTable.withRLS(
  'invoice_sequences',
  {
    tenantId: tenantIdColumn(),
    pointOfSale: integer('point_of_sale').notNull().default(1),
    cbteTipo: integer('cbte_tipo').notNull().default(11),
    nextNumber: integer('next_number').notNull().default(1),
    ...timestamps,
  },
  (t) => [
    tenantIsolation(t.tenantId),
    uniqueIndex('invoice_sequences_tenant_pos_idx').on(t.tenantId, t.pointOfSale, t.cbteTipo),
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
    invoiceType: invoiceTypeEnum('invoice_type').notNull().default('C'),
    cbteTipo: integer('cbte_tipo').notNull().default(11),
    number: integer('number').notNull(),
    cae: text('cae'),
    caeExpiresAt: timestamp('cae_expires_at', { withTimezone: true }),
    status: text('status').notNull().default('pending'),
    totalCents: integer('total_cents').notNull().default(0),
    netCents: integer('net_cents').notNull().default(0),
    vatCents: integer('vat_cents').notNull().default(0),
    customerDocType: integer('customer_doc_type').notNull().default(99),
    customerDocNumber: varchar('customer_doc_number', { length: 20 }),
    customerName: text('customer_name'),
    condicionIvaReceptorId: integer('condicion_iva_receptor_id').notNull().default(5),
    qrPayload: text('qr_payload'),
    creditNoteOfInvoiceId: uuid('credit_note_of_invoice_id'),
    errorMessage: text('error_message'),
    attempts: integer('attempts').notNull().default(0),
    issuedAt: timestamp('issued_at', { withTimezone: true }),
    createdAt: timestamps.createdAt,
  },
  (t) => [
    tenantIsolation(t.tenantId),
    uniqueIndex('invoices_tenant_pos_number_idx').on(
      t.tenantId,
      t.pointOfSale,
      t.cbteTipo,
      t.number,
    ),
    index('invoices_sale_idx').on(t.saleId),
  ],
);

export const fiscalConfigs = pgTable.withRLS(
  'fiscal_configs',
  {
    id: uuidId(),
    tenantId: tenantIdColumn(),
    cuit: varchar('cuit', { length: 20 }).notNull(),
    businessName: text('business_name').notNull(),
    taxCondition: taxConditionEnum('tax_condition').notNull().default('monotributo'),
    pointOfSale: integer('point_of_sale').notNull().default(1),
    environment: arcaEnvironmentEnum('environment').notNull().default('simulation'),
    autoIssueOnSale: boolean('auto_issue_on_sale').notNull().default(false),
    certPemEncrypted: text('cert_pem_encrypted'),
    privateKeyEncrypted: text('private_key_encrypted'),
    wsaaToken: text('wsaa_token'),
    wsaaSign: text('wsaa_sign'),
    wsaaExpiresAt: timestamp('wsaa_expires_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    tenantIsolation(t.tenantId),
    uniqueIndex('fiscal_configs_tenant_idx').on(t.tenantId),
  ],
);

export const mpConnections = pgTable.withRLS(
  'mp_connections',
  {
    id: uuidId(),
    tenantId: tenantIdColumn(),
    mode: varchar('mode', { length: 16 }).notNull().default('simulation'),
    mpUserId: text('mp_user_id'),
    accessTokenEncrypted: text('access_token_encrypted'),
    refreshTokenEncrypted: text('refresh_token_encrypted'),
    tokenExpiresAt: timestamp('token_expires_at', { withTimezone: true }),
    posExternalId: text('pos_external_id'),
    storeExternalId: text('store_external_id'),
    active: boolean('active').notNull().default(true),
    ...timestamps,
  },
  (t) => [
    tenantIsolation(t.tenantId),
    uniqueIndex('mp_connections_tenant_idx').on(t.tenantId),
  ],
);

export const mpReconciliations = pgTable.withRLS(
  'mp_reconciliations',
  {
    id: uuidId(),
    tenantId: tenantIdColumn(),
    cashSessionId: uuid('cash_session_id')
      .notNull()
      .references(() => cashSessions.id, { onDelete: 'cascade' }),
    status: mpReconciliationStatusEnum('status').notNull().default('pending'),
    ventaTotalCents: integer('venta_total_cents').notNull().default(0),
    mpTotalCents: integer('mp_total_cents').notNull().default(0),
    differenceCents: integer('difference_cents').notNull().default(0),
    matchedCount: integer('matched_count').notNull().default(0),
    unmatchedSaleCount: integer('unmatched_sale_count').notNull().default(0),
    unmatchedMpCount: integer('unmatched_mp_count').notNull().default(0),
    feeTotalCents: integer('fee_total_cents').notNull().default(0),
    taxWithholdingCents: integer('tax_withholding_cents').notNull().default(0),
    netTotalCents: integer('net_total_cents').notNull().default(0),
    details: jsonb('details').notNull().default(sql`'{}'::jsonb`),
    approvedByUserId: uuid('approved_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    approvalNote: text('approval_note'),
    ...timestamps,
  },
  (t) => [
    tenantIsolation(t.tenantId),
    uniqueIndex('mp_reconciliations_session_idx').on(t.tenantId, t.cashSessionId),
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

export const pricingRules = pgTable.withRLS(
  'pricing_rules',
  {
    id: uuidId(),
    tenantId: tenantIdColumn(),
    scopeType: pricingScopeEnum('scope_type').notNull(),
    scopeId: uuid('scope_id'),
    markupPercent: numeric('markup_percent', { precision: 7, scale: 2 }).notNull(),
    roundingMode: roundingModeEnum('rounding_mode').notNull().default('unit'),
    priority: integer('priority').notNull().default(0),
    ...timestamps,
  },
  (t) => [
    tenantIsolation(t.tenantId),
    index('pricing_rules_tenant_scope_idx').on(t.tenantId, t.scopeType, t.scopeId),
  ],
);

export const priceChangeBatches = pgTable.withRLS(
  'price_change_batches',
  {
    id: uuidId(),
    tenantId: tenantIdColumn(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    source: priceBatchSourceEnum('source').notNull(),
    description: text('description').notNull(),
    itemCount: integer('item_count').notNull().default(0),
    purchaseId: uuid('purchase_id').references(() => purchases.id, { onDelete: 'set null' }),
    revertedAt: timestamp('reverted_at', { withTimezone: true }),
    revertedByUserId: uuid('reverted_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamps.createdAt,
  },
  (t) => [
    tenantIsolation(t.tenantId),
    index('price_change_batches_tenant_created_idx').on(t.tenantId, t.createdAt),
  ],
);

export const priceChangeItems = pgTable.withRLS(
  'price_change_items',
  {
    id: uuidId(),
    tenantId: tenantIdColumn(),
    batchId: uuid('batch_id')
      .notNull()
      .references(() => priceChangeBatches.id, { onDelete: 'cascade' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    oldPurchaseCents: integer('old_purchase_cents').notNull(),
    newPurchaseCents: integer('new_purchase_cents').notNull(),
    oldSaleCents: integer('old_sale_cents').notNull(),
    newSaleCents: integer('new_sale_cents').notNull(),
  },
  (t) => [
    tenantIsolation(t.tenantId),
    index('price_change_items_batch_idx').on(t.batchId),
    uniqueIndex('price_change_items_batch_product_idx').on(t.batchId, t.productId),
  ],
);

export const priceChangePackItems = pgTable.withRLS(
  'price_change_pack_items',
  {
    id: uuidId(),
    tenantId: tenantIdColumn(),
    batchId: uuid('batch_id')
      .notNull()
      .references(() => priceChangeBatches.id, { onDelete: 'cascade' }),
    presentationId: uuid('presentation_id')
      .notNull()
      .references(() => productPresentations.id, { onDelete: 'cascade' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    oldSaleCents: integer('old_sale_cents').notNull(),
    newSaleCents: integer('new_sale_cents').notNull(),
  },
  (t) => [
    tenantIsolation(t.tenantId),
    index('price_change_pack_items_batch_idx').on(t.batchId),
    uniqueIndex('price_change_pack_items_batch_pack_idx').on(t.batchId, t.presentationId),
  ],
);

export const processedRequests = pgTable.withRLS(
  'processed_requests',
  {
    id: uuidId(),
    tenantId: tenantIdColumn(),
    scope: varchar('scope', { length: 64 }).notNull(),
    requestId: varchar('request_id', { length: 80 }).notNull(),
    result: jsonb('result'),
    createdAt: timestamps.createdAt,
  },
  (t) => [
    tenantIsolation(t.tenantId),
    uniqueIndex('processed_requests_tenant_scope_request_idx').on(
      t.tenantId,
      t.scope,
      t.requestId,
    ),
  ],
);

export const productBatches = pgTable.withRLS(
  'product_batches',
  {
    id: uuidId(),
    tenantId: tenantIdColumn(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    purchaseId: uuid('purchase_id').references(() => purchases.id, { onDelete: 'set null' }),
    batchCode: varchar('batch_code', { length: 64 }).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    quantity: numeric('quantity', { precision: 12, scale: 3 }).notNull().default('0'),
    unitCostCents: integer('unit_cost_cents').notNull().default(0),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
    ...timestamps,
  },
  (t) => [
    tenantIsolation(t.tenantId),
    index('product_batches_product_expires_idx').on(t.tenantId, t.productId, t.expiresAt),
    index('product_batches_purchase_idx').on(t.purchaseId),
  ],
);

export const productPresentations = pgTable.withRLS(
  'product_presentations',
  {
    id: uuidId(),
    tenantId: tenantIdColumn(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    barcode: varchar('barcode', { length: 64 }),
    unitsPerPack: numeric('units_per_pack', { precision: 12, scale: 3 }).notNull(),
    salePriceCents: integer('sale_price_cents').notNull(),
    active: boolean('active').notNull().default(true),
    ...timestamps,
  },
  (t) => [
    tenantIsolation(t.tenantId),
    uniqueIndex('product_presentations_tenant_barcode_idx').on(t.tenantId, t.barcode),
    index('product_presentations_product_idx').on(t.productId),
  ],
);

// Shared EAN/barcode reference catalog outside RLS (non-sensitive public product metadata).
export const globalBarcodes = pgTable('global_barcodes', {
  barcode: varchar('barcode', { length: 64 }).primaryKey(),
  name: text('name').notNull(),
  brand: text('brand'),
  categoryHint: text('category_hint'),
  imageUrl: text('image_url'),
  source: text('source').notNull().default('openfoodfacts'),
  ...timestamps,
});

export const expenses = pgTable.withRLS(
  'expenses',
  {
    id: uuidId(),
    tenantId: tenantIdColumn(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    cashSessionId: uuid('cash_session_id').references(() => cashSessions.id, {
      onDelete: 'set null',
    }),
    category: expenseCategoryEnum('category').notNull().default('otros'),
    description: text('description').notNull(),
    amountCents: integer('amount_cents').notNull(),
    paymentMethod: paymentMethodEnum('payment_method').notNull().default('cash'),
    spentAt: timestamp('spent_at', { withTimezone: true }).notNull().defaultNow(),
    notes: text('notes'),
    ...timestamps,
  },
  (t) => [
    tenantIsolation(t.tenantId),
    index('expenses_tenant_spent_idx').on(t.tenantId, t.spentAt),
  ],
);

