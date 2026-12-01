import 'dotenv/config';
import { eq } from 'drizzle-orm';
import { db, withTenant } from '../db';
import {
  cashSessions,
  categories,
  customers,
  memberships,
  products,
  saleItems,
  salePayments,
  sales,
  suppliers,
  tenants,
  users,
} from '../db/schema';

const DEMO_EMAIL = 'demo@venta.local';

async function main() {
  const [existing] = await db.select().from(tenants).where(eq(tenants.slug, 'demo')).limit(1);
  if (existing) {
    console.log('DEMO_EXISTS');
    return;
  }

  const [tenant] = await db
    .insert(tenants)
    .values({
      slug: 'demo',
      name: 'Kiosco La Esquina',
      address: 'Av. Rivadavia 1234',
      onboardingStep: 'done',
      onboardingCompletedAt: new Date(),
    })
    .returning();

  const [existingUser] = await db.select().from(users).where(eq(users.email, DEMO_EMAIL)).limit(1);
  const user =
    existingUser ??
    (
      await db
        .insert(users)
        .values({ googleSub: `mock:${DEMO_EMAIL}`, email: DEMO_EMAIL, name: 'Demo' })
        .returning()
    )[0];
  await db.insert(memberships).values({ tenantId: tenant.id, userId: user.id, role: 'owner' });

  await withTenant(tenant.id, async (tx) => {
    const cats = await tx
      .insert(categories)
      .values([
        { tenantId: tenant.id, name: 'Bebidas', position: 1 },
        { tenantId: tenant.id, name: 'Golosinas', position: 2 },
        { tenantId: tenant.id, name: 'Almacén', position: 3 },
      ])
      .returning();

    const items = await tx
      .insert(products)
      .values([
        { tenantId: tenant.id, categoryId: cats[0].id, name: 'Coca-Cola 500 ml', barcode: '7790895000011', salePriceCents: 180000, purchasePriceCents: 120000, stockQuantity: '18', minStockQuantity: '6', quickSale: true },
        { tenantId: tenant.id, categoryId: cats[0].id, name: 'Agua mineral 500 ml', barcode: '7790895000028', salePriceCents: 90000, purchasePriceCents: 50000, stockQuantity: '24', minStockQuantity: '8', quickSale: true },
        { tenantId: tenant.id, categoryId: cats[1].id, name: 'Alfajor triple', barcode: '7790895000035', salePriceCents: 120000, purchasePriceCents: 70000, stockQuantity: '3', minStockQuantity: '6', quickSale: true },
        { tenantId: tenant.id, categoryId: cats[1].id, name: 'Papas fritas 90 g', barcode: '7790895000042', salePriceCents: 140000, purchasePriceCents: 85000, stockQuantity: '11', minStockQuantity: '4', quickSale: true },
        { tenantId: tenant.id, categoryId: cats[2].id, name: 'Yerba 500 g', barcode: '7790895000059', salePriceCents: 290000, purchasePriceCents: 210000, stockQuantity: '7', minStockQuantity: '3' },
        { tenantId: tenant.id, categoryId: cats[2].id, name: 'Azúcar 1 kg', barcode: '7790895000066', salePriceCents: 150000, purchasePriceCents: 100000, stockQuantity: '2', minStockQuantity: '5' },
      ])
      .returning();

    await tx.insert(customers).values([
      { tenantId: tenant.id, name: 'Marina Gómez', phone: '11 5555 1234', document: '30111222' },
      { tenantId: tenant.id, name: 'Julián Pérez', phone: '11 5555 9876' },
    ]);

    await tx.insert(suppliers).values([
      { tenantId: tenant.id, name: 'Distribuidora Sur', cuit: '30-71234567-8', phone: '11 4444 2222' },
      { tenantId: tenant.id, name: 'Bebidas del Oeste', email: 'ventas@bebidasoeste.com' },
    ]);

    const now = Date.now();
    let number = 1;
    for (let day = 6; day >= 0; day--) {
      const count = 2 + ((day * 3) % 4);
      for (let i = 0; i < count; i++) {
        const soldAt = new Date(now - day * 86_400_000 - i * 1_800_000);
        const product = items[(day + i) % items.length];
        const quantity = 1 + ((day + i) % 2);
        const subtotal = product.salePriceCents * quantity;
        const [sale] = await tx
          .insert(sales)
          .values({ tenantId: tenant.id, number: number++, userId: user.id, subtotalCents: subtotal, totalCents: subtotal, soldAt })
          .returning();
        await tx.insert(saleItems).values({ tenantId: tenant.id, saleId: sale.id, productId: product.id, nameSnapshot: product.name, quantity: String(quantity), unitPriceCents: product.salePriceCents, subtotalCents: subtotal });
        await tx.insert(salePayments).values({ tenantId: tenant.id, saleId: sale.id, method: i % 2 === 0 ? 'cash' : 'debit', amountCents: subtotal, paidAt: soldAt });
      }
    }

    await tx.insert(cashSessions).values({ tenantId: tenant.id, userId: user.id, openingAmountCents: 2000000 });
  });

  console.log('DEMO_SEEDED');
}

main().catch((error) => {
  console.error('SEED_FAILED', error.message);
  process.exit(1);
});
