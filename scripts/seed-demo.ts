import 'dotenv/config';
import { eq, sql } from 'drizzle-orm';
import { db, withTenant } from '../db';
import { categories, memberships, products, tenants, users } from '../db/schema';

const DEMO_EMAIL = 'demo@venta.local';

const catalog = [
  { name: 'Coca-Cola 500 ml', category: 'Bebidas', purchase: 120000, sale: 180000, stock: 24, min: 6, quick: true },
  { name: 'Coca-Cola 1.5 L', category: 'Bebidas', purchase: 220000, sale: 320000, stock: 12, min: 4, quick: true },
  { name: 'Pepsi 500 ml', category: 'Bebidas', purchase: 110000, sale: 170000, stock: 18, min: 6, quick: true },
  { name: 'Sprite 500 ml', category: 'Bebidas', purchase: 110000, sale: 170000, stock: 15, min: 6, quick: true },
  { name: 'Fanta 500 ml', category: 'Bebidas', purchase: 110000, sale: 170000, stock: 14, min: 6, quick: true },
  { name: 'Agua mineral 500 ml', category: 'Bebidas', purchase: 50000, sale: 90000, stock: 30, min: 10, quick: true },
  { name: 'Agua saborizada 1.5 L', category: 'Bebidas', purchase: 110000, sale: 180000, stock: 16, min: 6, quick: true },
  { name: 'Jugo Cepita 200 ml', category: 'Bebidas', purchase: 70000, sale: 120000, stock: 20, min: 8, quick: true },
  { name: 'Cerveza Quilmes 473 ml', category: 'Bebidas', purchase: 250000, sale: 350000, stock: 10, min: 4 },
  { name: 'Fernet Branca 750 ml', category: 'Bebidas', purchase: 900000, sale: 1200000, stock: 4, min: 2 },
  { name: 'Vino tinto 750 ml', category: 'Bebidas', purchase: 320000, sale: 450000, stock: 8, min: 3 },
  { name: 'Yerba mate 500 g', category: 'Almacén', purchase: 210000, sale: 290000, stock: 12, min: 4 },
  { name: 'Café molido 250 g', category: 'Almacén', purchase: 280000, sale: 380000, stock: 8, min: 3 },
  { name: 'Leche entera 1 L', category: 'Almacén', purchase: 100000, sale: 150000, stock: 20, min: 8 },
  { name: 'Azúcar 1 kg', category: 'Almacén', purchase: 100000, sale: 150000, stock: 14, min: 5 },
  { name: 'Harina 1 kg', category: 'Almacén', purchase: 80000, sale: 120000, stock: 12, min: 4 },
  { name: 'Fideos 500 g', category: 'Almacén', purchase: 70000, sale: 110000, stock: 16, min: 6 },
  { name: 'Arroz 1 kg', category: 'Almacén', purchase: 120000, sale: 180000, stock: 10, min: 4 },
  { name: 'Aceite girasol 900 ml', category: 'Almacén', purchase: 240000, sale: 320000, stock: 8, min: 3 },
  { name: 'Galletitas surtidas 300 g', category: 'Golosinas', purchase: 140000, sale: 210000, stock: 18, min: 6, quick: true },
  { name: 'Alfajor triple', category: 'Golosinas', purchase: 70000, sale: 120000, stock: 22, min: 8, quick: true },
  { name: 'Chocolate 100 g', category: 'Golosinas', purchase: 120000, sale: 180000, stock: 16, min: 5, quick: true },
  { name: 'Caramelos masticables 100 g', category: 'Golosinas', purchase: 40000, sale: 70000, stock: 25, min: 10, quick: true },
  { name: 'Chicles 10 u', category: 'Golosinas', purchase: 50000, sale: 90000, stock: 20, min: 8, quick: true },
  { name: 'Papas fritas 90 g', category: 'Golosinas', purchase: 85000, sale: 140000, stock: 18, min: 6, quick: true },
  { name: 'Palitos salados 100 g', category: 'Golosinas', purchase: 60000, sale: 100000, stock: 15, min: 6, quick: true },
  { name: 'Maní salado 150 g', category: 'Golosinas', purchase: 80000, sale: 130000, stock: 12, min: 4 },
  { name: 'Helado pote 500 ml', category: 'Kiosco', purchase: 250000, sale: 350000, stock: 6, min: 2 },
  { name: 'Yogur 1 L', category: 'Kiosco', purchase: 120000, sale: 180000, stock: 10, min: 4 },
  { name: 'Queso cremoso 200 g', category: 'Kiosco', purchase: 180000, sale: 250000, stock: 8, min: 3 },
  { name: 'Jamón cocido 100 g', category: 'Kiosco', purchase: 160000, sale: 220000, stock: 7, min: 3 },
  { name: 'Pan lactal 350 g', category: 'Kiosco', purchase: 130000, sale: 190000, stock: 9, min: 3 },
  { name: 'Detergente 500 ml', category: 'Limpieza', purchase: 110000, sale: 160000, stock: 8, min: 3 },
  { name: 'Lavandina 1 L', category: 'Limpieza', purchase: 70000, sale: 110000, stock: 10, min: 4 },
  { name: 'Jabón en polvo 800 g', category: 'Limpieza', purchase: 240000, sale: 320000, stock: 6, min: 2 },
  { name: 'Papel higiénico 4 u', category: 'Limpieza', purchase: 200000, sale: 280000, stock: 7, min: 3 },
  { name: 'Servilletas 50 u', category: 'Limpieza', purchase: 50000, sale: 90000, stock: 12, min: 4 },
  { name: 'Pilas AA 2 u', category: 'Kiosco', purchase: 180000, sale: 250000, stock: 8, min: 3 },
  { name: 'Encendedor', category: 'Kiosco', purchase: 80000, sale: 120000, stock: 15, min: 5, quick: true },
  { name: 'Repelente 200 ml', category: 'Kiosco', purchase: 280000, sale: 380000, stock: 5, min: 2 },
];

async function ensureDemoTenant() {
  const [existingTenant] = await db.select().from(tenants).where(eq(tenants.slug, 'demo')).limit(1);
  if (existingTenant) return;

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
}

async function seedTenant(tenant: { id: string; name: string }) {
  return withTenant(tenant.id, async (tx) => {
    const existingCategories = await tx
      .select()
      .from(categories)
      .where(eq(categories.tenantId, tenant.id));
    const categoryIds = new Map(existingCategories.map((category) => [category.name, category.id]));

    const neededCategories = [...new Set(catalog.map((item) => item.category))];
    let position = existingCategories.length;
    for (const name of neededCategories) {
      if (categoryIds.has(name)) continue;
      const [created] = await tx
        .insert(categories)
        .values({ tenantId: tenant.id, name, position: position++ })
        .returning();
      categoryIds.set(name, created.id);
    }

    const existing = await tx
      .select({ barcode: products.barcode })
      .from(products)
      .where(eq(products.tenantId, tenant.id));
    const existingBarcodes = new Set(existing.map((row) => row.barcode).filter(Boolean));

    const missing = catalog
      .map((item, index) => ({ ...item, barcode: `7790000000${String(index + 1).padStart(3, '0')}` }))
      .filter((item) => !existingBarcodes.has(item.barcode));

    if (missing.length > 0) {
      await tx.insert(products).values(
        missing.map((item) => ({
          tenantId: tenant.id,
          categoryId: categoryIds.get(item.category),
          name: item.name,
          barcode: item.barcode,
          purchasePriceCents: item.purchase,
          salePriceCents: item.sale,
          stockQuantity: String(item.stock),
          minStockQuantity: String(item.min),
          quickSale: item.quick ?? false,
        })),
      );
    }

    const [totalRow] = await tx
      .select({ total: sql<number>`count(*)::int` })
      .from(products)
      .where(eq(products.tenantId, tenant.id));

    return { tenant: tenant.name, added: missing.length, total: totalRow.total };
  });
}

async function main() {
  await ensureDemoTenant();
  const allTenants = await db.select({ id: tenants.id, name: tenants.name }).from(tenants);
  const results = [];
  for (const tenant of allTenants) {
    results.push(await seedTenant(tenant));
  }
  console.log(JSON.stringify(results, null, 2));
}

main().catch((error) => {
  console.error('SEED_FAILED', error);
  process.exit(1);
});
