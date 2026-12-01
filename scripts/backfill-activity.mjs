/* Backfill audit + stock movements so Actividad shows a real timeline. */
import { Pool } from 'pg';
import 'dotenv/config';

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

const tenantId = process.argv[2];
if (!tenantId) {
  console.error('usage: node scripts/backfill-activity.mjs <tenantId>');
  process.exit(1);
}

const client = await pool.connect();
try {
  const { rows: existing } = await client.query(
    `select count(*)::int c from audit_log where tenant_id = $1 and action = 'sale.created'`,
    [tenantId],
  );
  const { rows: sales } = await client.query(
    `select s.id, s.number, s.total_cents, s.discount_cents, s.user_id, s.sold_at,
            (select count(*)::int from sale_items si where si.sale_id = s.id) as item_count
     from sales s where s.tenant_id = $1 order by s.sold_at desc limit 80`,
    [tenantId],
  );
  if (!sales.length) {
    console.log('no sales');
    process.exit(0);
  }

  // Audit entries for sales that lack one.
  const { rows: audited } = await client.query(
    `select entity_id from audit_log where tenant_id = $1 and action = 'sale.created'`,
    [tenantId],
  );
  const auditedIds = new Set(audited.map((row) => row.entity_id));
  let auditCount = 0;
  for (const sale of sales) {
    if (auditedIds.has(sale.id)) continue;
    await client.query(
      `insert into audit_log (tenant_id, user_id, action, entity, entity_id, metadata, created_at)
       values ($1,$2,'sale.created','sale',$3,$4::jsonb,$5)`,
      [
        tenantId,
        sale.user_id,
        sale.id,
        JSON.stringify({
          number: sale.number,
          totalCents: sale.total_cents,
          discountCents: sale.discount_cents,
          itemCount: sale.item_count,
        }),
        sale.sold_at,
      ],
    );
    auditCount++;
  }

  // Stock movements for sale items (type sale).
  const { rows: movements } = await client.query(
    `select count(*)::int c from stock_movements where tenant_id = $1 and type = 'sale'`,
    [tenantId],
  );
  let stockCount = 0;
  if (movements[0].c === 0) {
    const { rows: items } = await client.query(
      `select si.sale_id, si.product_id, si.quantity, s.sold_at, s.user_id, p.name, p.stock_quantity
       from sale_items si
       join sales s on s.id = si.sale_id
       join products p on p.id = si.product_id
       where si.tenant_id = $1
       order by s.sold_at desc limit 300`,
      [tenantId],
    );
    for (const item of items) {
      await client.query(
        `insert into stock_movements (tenant_id, product_id, type, quantity_delta, balance_after, sale_id, user_id, created_at)
         values ($1,$2,'sale',$3,$4,$5,$6,$7)`,
        [
          tenantId,
          item.product_id,
          -Number(item.quantity),
          Number(item.stock_quantity),
          item.sale_id,
          item.user_id,
          item.sold_at,
        ],
      );
      stockCount++;
    }
  }

  console.log(
    `audit: ${existing[0].c} existentes, +${auditCount} · stock movements: ${stockCount}`,
  );
} finally {
  client.release();
  await pool.end();
}
