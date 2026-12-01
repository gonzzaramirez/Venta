import { Pool } from 'pg';
import 'dotenv/config';

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const target = process.argv[2];
const { rows: tenants } = target
  ? await pool.query(`select id from tenants where id = $1`, [target])
  : await pool.query(
      `select id from tenants where deleted_at is null order by created_at asc limit 1`,
    );
if (!tenants.length) throw new Error('No tenant found: pass a tenant id');
const tenantId = tenants[0].id;

const client = await pool.connect();
try {
  const { rows: cats } = await client.query(
    `select id from categories where tenant_id = $1 and name ilike 'verduras%' limit 1`,
    [tenantId],
  );
  let categoryId = cats[0]?.id;
  if (!categoryId) {
    const { rows: position } = await client.query(
      `select coalesce(max(position), -1) + 1 as next from categories where tenant_id = $1`,
      [tenantId],
    );
    const { rows: created } = await client.query(
      `insert into categories (tenant_id, name, position)
       values ($1, 'Verduras y frutas', $2) returning id`,
      [tenantId, Number(position[0].next)],
    );
    categoryId = created[0].id;
    console.log('+ categoría Verduras y frutas');
  }

  const items = [
    ['Tomate perita', '/kg', 100000, 25000, 4, true],
    ['Banana', '/kg', 89000, 22000, 6, true],
    ['Papa negra', '/kg', 65000, 18000, 8, false],
  ];

  for (const [name, unitTag, sale, purchase, stock, quick] of items) {
    const { rows: existing } = await client.query(
      `select id from products where tenant_id = $1 and name = $2 limit 1`,
      [tenantId, name],
    );
    if (existing.length) continue;
    await client.query(
      `insert into products (tenant_id, category_id, name, purchase_price_cents, sale_price_cents,
         stock_quantity, min_stock_quantity, unit, quick_sale, track_stock, position)
       values ($1,$2,$3,$4,$5,$6,2,'kg',$7,true,0)`,
      [tenantId, categoryId, name, purchase, sale, stock, quick],
    );
    console.log(`+ ${name} ${unitTag} venta ${sale / 100}`);
  }
} finally {
  client.release();
  await pool.end();
}

