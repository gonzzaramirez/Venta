import { defineRelations } from 'drizzle-orm';
import * as schema from './schema';

export const relations = defineRelations(schema, (r) => ({
  tenants: {
    memberships: r.many.memberships(),
    invitations: r.many.invitations(),
    categories: r.many.categories(),
    products: r.many.products(),
    suppliers: r.many.suppliers(),
    customers: r.many.customers(),
    sales: r.many.sales(),
    purchases: r.many.purchases(),
    cashSessions: r.many.cashSessions(),
  },
  users: {
    memberships: r.many.memberships(),
  },
  memberships: {
    tenant: r.one.tenants({ from: r.memberships.tenantId, to: r.tenants.id }),
    user: r.one.users({ from: r.memberships.userId, to: r.users.id }),
  },
  categories: {
    tenant: r.one.tenants({ from: r.categories.tenantId, to: r.tenants.id }),
    products: r.many.products(),
  },
  products: {
    tenant: r.one.tenants({ from: r.products.tenantId, to: r.tenants.id }),
    category: r.one.categories({ from: r.products.categoryId, to: r.categories.id }),
    productSuppliers: r.many.productSuppliers(),
  },
  sales: {
    tenant: r.one.tenants({ from: r.sales.tenantId, to: r.tenants.id }),
    cashier: r.one.users({ from: r.sales.userId, to: r.users.id }),
    customer: r.one.customers({ from: r.sales.customerId, to: r.customers.id }),
    items: r.many.saleItems(),
    payments: r.many.salePayments(),
  },
}));
