/* Demo data for UX audits: products, 3 weeks of sales, payments, cash session. */
import { Pool } from 'pg';
import 'dotenv/config';

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

const CATEGORIES = ['Bebidas', 'Golosinas', 'Almacén', 'Cigarrillos', 'Limpieza', 'Panadería'];

const PRODUCTS = [
  ['Coca-Cola 500 ml', '7790895001234', 'Bebidas', 45000, 90000, 60, 12, true],
  ['Agua Villavicencio 500 ml', '7790895005678', 'Bebidas', 22000, 45000, 48, 12, true],
  ['Cerveza Quilmes 473 ml', '7792798001234', 'Bebidas', 68000, 120000, 36, 10, true],
  ['Speed Energy 250 ml', '7791234005678', 'Bebidas', 55000, 110000, 24, 8, true],
  ['Gaseosa Sprite 1.5 L', '7790895009999', 'Bebidas', 52000, 95000, 18, 6, false],
  ['Alfajor Jorgito', '7790040123456', 'Golosinas', 18000, 35000, 80, 20, true],
  ['Chicles Beldent', '7790040654321', 'Golosinas', 9000, 20000, 120, 30, true],
  ['Chocolate Milka 55 g', '7791234567890', 'Golosinas', 38000, 70000, 15, 12, false],
  ['Papas Lays 90 g', '7790040987654', 'Golosinas', 42000, 85000, 22, 10, true],
  ['Caramelos Sugus', '7790040111222', 'Golosinas', 5000, 12000, 150, 40, false],
  ['Yerba Playadito 1 kg', '7791234000011', 'Almacén', 180000, 320000, 14, 6, false],
  ['Mate Cocido Taragüí 25 s', '7791234000022', 'Almacén', 68000, 135000, 9, 8, false],
  ['Aceite Natura 900 ml', '7791234000033', 'Almacén', 145000, 260000, 6, 6, false],
  ['Arroz Gallo Oro 500 g', '7791234000044', 'Almacén', 42000, 89000, 20, 8, false],
  ['Fideos Matarazzo 500 g', '7791234000055', 'Almacén', 38000, 75000, 16, 8, false],
  ['Marlboro Box', '7791234000066', 'Cigarrillos', 210000, 280000, 40, 15, true],
  ['Cigarrillos Camel', '7791234000077', 'Cigarrillos', 190000, 260000, 4, 10, false],
  ['Papel Higiénico Elegante 4u', '7791234000088', 'Limpieza', 62000, 120000, 11, 6, false],
  ['Detergente Ala 750 ml', '7791234000099', 'Limpieza', 58000, 110000, 8, 8, false],
  ['Lavandina Ayudín 1 L', '7791234000111', 'Limpieza', 32000, 62000, 13, 6, false],
  ['Pan de mesa 400 g', '7791234000122', 'Panadería', 25000, 48000, 30, 10, true],
  ['Facturas x6', '7791234000133', 'Panadería', 30000, 60000, 5, 8, false],
];

function random(seedRef) {
  // deterministic-ish sequence
  seedRef.s = (seedRef.s * 1103515245 + 12345) % 2147483648;
  return seedRef.s / 2147483648;
}

async function main() {
  const client = await pool.connect();
  try {
    const targetId = process.argv[2];
    const { rows: tenants } = targetId
      ? await client.query(`select id, name from tenants where id = $1`, [targetId])
      : await client.query(
          `select id, name from tenants where deleted_at is null order by created_at asc limit 1`,
        );
    if (!tenants.length) throw new Error('No tenant found: finish onboarding first.');
    const tenantId = tenants[0].id;

    const { rows: owners } = await client.query(
      `select u.id, u.email, u.name from memberships m join users u on u.id = m.user_id
       where m.tenant_id = $1 and m.role = 'owner' limit 1`,
      [tenantId],
    );
    const owner = owners[0];

    // Second cashier
    const employeeEmail = 'cajero@kiosco.com';
    await client.query(
      `insert into users (google_sub, email, name) values ($1,$2,$3) on conflict (email) do nothing`,
      [`mock-${employeeEmail}`, employeeEmail, 'Sofía Núñez'],
    );
    const { rows: emp } = await client.query(`select id from users where email = $1`, [employeeEmail]);
    const employeeId = emp[0].id;
    await client.query(
      `insert into memberships (tenant_id, user_id, role) values ($1,$2,'employee')
       on conflict (tenant_id, user_id) do nothing`,
      [tenantId, employeeId],
    );

    const { rows: existing } = await client.query(`select count(*)::int c from products where tenant_id = $1`, [tenantId]);
    if (existing[0].c > 0) {
      console.log('Products already exist, skipping.');
      return;
    }

    // Categories
    const categoryIds = {};
    for (let i = 0; i < CATEGORIES.length; i++) {
      const { rows } = await client.query(
        `insert into categories (tenant_id, name, position) values ($1,$2,$3) returning id`,
        [tenantId, CATEGORIES[i], i],
      );
      categoryIds[CATEGORIES[i]] = rows[0].id;
    }

    // Products
    const products = [];
    for (const [name, barcode, category, purchase, sale, stock, min, quick] of PRODUCTS) {
      const { rows } = await client.query(
        `insert into products (tenant_id, category_id, name, barcode, purchase_price_cents, sale_price_cents,
           stock_quantity, min_stock_quantity, quick_sale, position)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id, name, sale_price_cents`,
        [tenantId, categoryIds[category], name, barcode, purchase, sale, stock, min, quick, products.length],
      );
      products.push(rows[0]);
    }

    // Sales across 21 days
    const rnd = { s: 42 };
    const methods = ['cash', 'cash', 'cash', 'cash', 'debit', 'debit', 'credit', 'transfer', 'mercadopago'];
    let saleNumber = 1;
    const now = new Date();

    for (let dayOffset = 20; dayOffset >= 0; dayOffset--) {
      const day = new Date(now);
      day.setDate(day.getDate() - dayOffset);
      const weekday = day.getDay();
      const baseCount = weekday === 0 ? 4 : weekday === 6 ? 14 : 9;
      const count = Math.max(3, Math.round(baseCount + random(rnd) * 6 - 3));

      for (let s = 0; s < count; s++) {
        const soldAt = new Date(day);
        const hour = 8 + Math.floor(random(rnd) * 14);
        const minute = Math.floor(random(rnd) * 60);
        soldAt.setHours(hour, minute, Math.floor(random(rnd) * 60), 0);
        if (soldAt > now) continue;

        const itemCount = 1 + Math.floor(random(rnd) * 3);
        const picked = [];
        for (let i = 0; i < itemCount; i++) {
          const p = products[Math.floor(random(rnd) * products.length)];
          if (picked.find((x) => x.product.id === p.id)) continue;
          picked.push({ product: p, quantity: 1 + Math.floor(random(rnd) * 2) });
        }
        if (!picked.length) continue;

        const subtotal = picked.reduce((sum, l) => sum + Number(l.product.sale_price_cents) * l.quantity, 0);
        const discount = random(rnd) > 0.88 ? Math.round(subtotal * 0.1) : 0;
        const total = subtotal - discount;
        const cashier = random(rnd) > 0.45 ? employeeId : owner.id;
        const method = methods[Math.floor(random(rnd) * methods.length)];

        const { rows: saleRows } = await client.query(
          `insert into sales (tenant_id, number, user_id, subtotal_cents, discount_cents, total_cents, sold_at, created_at)
           values ($1,$2,$3,$4,$5,$6,$7,$7) returning id`,
          [tenantId, saleNumber++, cashier, subtotal, discount, total, soldAt.toISOString()],
        );
        const saleId = saleRows[0].id;

        for (const line of picked) {
          await client.query(
            `insert into sale_items (tenant_id, sale_id, product_id, name_snapshot, quantity, unit_price_cents, subtotal_cents)
             values ($1,$2,$3,$4,$5,$6,$7)`,
            [
              tenantId,
              saleId,
              line.product.id,
              line.product.name,
              line.quantity,
              line.product.sale_price_cents,
              Number(line.product.sale_price_cents) * line.quantity,
            ],
          );
        }
        await client.query(
          `insert into sale_payments (tenant_id, sale_id, method, amount_cents, paid_at) values ($1,$2,$3,$4,$5)`,
          [tenantId, saleId, method, total, soldAt.toISOString()],
        );
      }
    }

    // Open cash session today
    const openedAt = new Date();
    openedAt.setHours(openedAt.getHours() - 5);
    await client.query(
      `insert into cash_sessions (tenant_id, user_id, opened_at, opening_amount_cents) values ($1,$2,$3,$4)`,
      [tenantId, owner.id, openedAt.toISOString(), 2500000],
    );

    console.log(`Seeded tenant ${tenants[0].name}: ${products.length} products, ${saleNumber - 1} sales.`);
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
