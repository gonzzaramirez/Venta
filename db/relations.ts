import { defineRelations } from 'drizzle-orm';
import * as schema from './schema';

export const relations = defineRelations(schema, (r) => ({
  tenants: {
    memberships: r.many.memberships({ from: r.tenants.id, to: r.memberships.tenantId }),
    invitations: r.many.invitations({ from: r.tenants.id, to: r.invitations.tenantId }),
    categories: r.many.categories({ from: r.tenants.id, to: r.categories.tenantId }),
    products: r.many.products({ from: r.tenants.id, to: r.products.tenantId }),
    suppliers: r.many.suppliers({ from: r.tenants.id, to: r.suppliers.tenantId }),
    customers: r.many.customers({ from: r.tenants.id, to: r.customers.tenantId }),
    sales: r.many.sales({ from: r.tenants.id, to: r.sales.tenantId }),
    purchases: r.many.purchases({ from: r.tenants.id, to: r.purchases.tenantId }),
    expenses: r.many.expenses({ from: r.tenants.id, to: r.expenses.tenantId }),
    cashSessions: r.many.cashSessions({ from: r.tenants.id, to: r.cashSessions.tenantId }),
  },
  users: {
    memberships: r.many.memberships({ from: r.users.id, to: r.memberships.userId }),
  },
  memberships: {
    tenant: r.one.tenants({ from: r.memberships.tenantId, to: r.tenants.id }),
    user: r.one.users({ from: r.memberships.userId, to: r.users.id }),
  },
  categories: {
    tenant: r.one.tenants({ from: r.categories.tenantId, to: r.tenants.id }),
    products: r.many.products({ from: r.categories.id, to: r.products.categoryId }),
  },
  products: {
    tenant: r.one.tenants({ from: r.products.tenantId, to: r.tenants.id }),
    category: r.one.categories({ from: r.products.categoryId, to: r.categories.id }),
    productSuppliers: r.many.productSuppliers({
      from: r.products.id,
      to: r.productSuppliers.productId,
    }),
    batches: r.many.productBatches({
      from: r.products.id,
      to: r.productBatches.productId,
    }),
    presentations: r.many.productPresentations({
      from: r.products.id,
      to: r.productPresentations.productId,
    }),
  },
  sales: {
    tenant: r.one.tenants({ from: r.sales.tenantId, to: r.tenants.id }),
    cashier: r.one.users({ from: r.sales.userId, to: r.users.id }),
    customer: r.one.customers({ from: r.sales.customerId, to: r.customers.id }),
    cashSession: r.one.cashSessions({ from: r.sales.cashSessionId, to: r.cashSessions.id }),
    items: r.many.saleItems({ from: r.sales.id, to: r.saleItems.saleId }),
    payments: r.many.salePayments({ from: r.sales.id, to: r.salePayments.saleId }),
  },
  cashSessions: {
    tenant: r.one.tenants({ from: r.cashSessions.tenantId, to: r.tenants.id }),
    user: r.one.users({ from: r.cashSessions.userId, to: r.users.id }),
    closedByUser: r.one.users({ from: r.cashSessions.closedByUserId, to: r.users.id }),
    sales: r.many.sales({ from: r.cashSessions.id, to: r.sales.cashSessionId }),
    movements: r.many.cashMovements({
      from: r.cashSessions.id,
      to: r.cashMovements.cashSessionId,
    }),
  },
}));
