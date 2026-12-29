import 'dotenv/config';
import assert from 'node:assert/strict';
import { after, afterEach, before, test } from 'node:test';
import { Client } from 'pg';
import { issueInvoiceForSale } from '../lib/arca';
import { registerSale } from '../lib/sales';

let admin: Client;
const tenantIds: string[] = [];
const userIds: string[] = [];

before(async () => {
  const directUrl = process.env.DIRECT_URL;
  if (!directUrl) throw new Error('DIRECT_URL requerida para tests de facturación');
  admin = new Client({ connectionString: directUrl });
  await admin.connect();
});

afterEach(async () => {
  for (const id of tenantIds.splice(0)) {
    await admin.query('DELETE FROM tenants WHERE id = $1', [id]);
  }
  for (const id of userIds.splice(0)) {
    await admin.query('DELETE FROM users WHERE id = $1', [id]);
  }
});

after(async () => {
  await admin?.end();
});

async function fixture(emitterCondition: 'monotributo' | 'responsable_inscripto') {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const tenantRes = await admin.query<{ id: string }>(
    `INSERT INTO tenants (slug, name) VALUES ($1, $2) RETURNING id`,
    [`inv-${suffix}`, 'Kiosco Test Facturación'],
  );
  const tenantId = tenantRes.rows[0].id;
  tenantIds.push(tenantId);

  const userRes = await admin.query<{ id: string }>(
    `INSERT INTO users (google_sub, email, name) VALUES ($1, $2, $3) RETURNING id`,
    [`sub-inv-${suffix}`, `${suffix}@inv.test`, 'Cajero Facturación'],
  );
  const userId = userRes.rows[0].id;
  userIds.push(userId);

  const prodRes = await admin.query<{ id: string }>(
    `INSERT INTO products (tenant_id, name, purchase_price_cents, sale_price_cents, stock_quantity, min_stock_quantity)
     VALUES ($1, 'Producto Facturable', 100000, 150000, '10', '2') RETURNING id`,
    [tenantId],
  );
  const productId = prodRes.rows[0].id;

  await admin.query(
    `INSERT INTO cash_sessions (tenant_id, user_id, opening_amount_cents) VALUES ($1, $2, 0)`,
    [tenantId, userId],
  );

  await admin.query(
    `INSERT INTO fiscal_configs (tenant_id, cuit, business_name, tax_condition, point_of_sale, environment, auto_issue_on_sale)
     VALUES ($1, $2, $3, $4, 1, 'simulation', false)`,
    [tenantId, '20123456789', 'Emisor Test', emitterCondition],
  );

  const sale = await registerSale({
    tenantId,
    userId,
    items: [{ productId, quantity: 2 }],
    method: 'cash',
    discountCents: 0,
  });

  return { tenantId, userId, sale };
}

test('emitter RI + receptor RI: emite Factura A con CUIT, discrimina IVA y es idempotente', async () => {
  const { tenantId, userId, sale } = await fixture('responsable_inscripto');

  const invoice = await issueInvoiceForSale({
    tenantId,
    userId,
    saleId: sale.id,
    recipient: {
      taxCondition: 'responsable_inscripto',
      docNumber: '30-12345678-9',
      name: 'Cliente Mayorista SA',
    },
  });

  assert.equal(invoice.invoiceType, 'A');
  assert.equal(invoice.cbteTipo, 1);
  assert.equal(invoice.status, 'issued');
  assert.equal(invoice.number, 1);
  assert.match(invoice.cae ?? '', /^\d{14}$/);
  assert.equal(invoice.customerDocType, 80);
  assert.equal(invoice.customerDocNumber, '30123456789');
  assert.equal(invoice.customerName, 'Cliente Mayorista SA');
  assert.equal(invoice.totalCents, 300000);
  assert.equal((invoice.netCents ?? 0) + (invoice.vatCents ?? 0), 300000);
  assert.ok((invoice.vatCents ?? 0) > 0, 'Factura A discrimina IVA');

  // Emitir de nuevo la misma venta devuelve el comprobante existente sin consumir otro número.
  const again = await issueInvoiceForSale({
    tenantId,
    userId,
    saleId: sale.id,
    recipient: { taxCondition: 'consumidor_final' },
  });
  assert.equal(again.id, invoice.id);
  assert.equal(again.number, 1);

  const seq = await admin.query<{ next_number: number }>(
    `SELECT next_number FROM invoice_sequences WHERE tenant_id = $1 AND cbte_tipo = 1`,
    [tenantId],
  );
  assert.equal(seq.rows[0].next_number, 2);
});

test('emitter RI + Consumidor Final sin datos: emite Factura B con docType 99', async () => {
  const { tenantId, userId, sale } = await fixture('responsable_inscripto');

  const invoice = await issueInvoiceForSale({ tenantId, userId, saleId: sale.id });

  assert.equal(invoice.invoiceType, 'B');
  assert.equal(invoice.cbteTipo, 6);
  assert.equal(invoice.status, 'issued');
  assert.equal(invoice.customerDocType, 99);
  assert.equal(invoice.customerDocNumber, null);
  assert.equal(invoice.customerName, 'Consumidor Final');
  assert.equal(invoice.totalCents, 300000);
  assert.ok((invoice.vatCents ?? 0) > 0);
});

test('emitter Monotributo: emite Factura C sin IVA aunque el receptor sea RI', async () => {
  const { tenantId, userId, sale } = await fixture('monotributo');

  const invoice = await issueInvoiceForSale({
    tenantId,
    userId,
    saleId: sale.id,
    recipient: {
      taxCondition: 'responsable_inscripto',
      docNumber: '30123456789',
      name: 'Cliente SA',
    },
  });

  assert.equal(invoice.invoiceType, 'C');
  assert.equal(invoice.cbteTipo, 11);
  assert.equal(invoice.vatCents, 0);
  assert.equal(invoice.netCents, 300000);
  assert.equal(invoice.customerDocType, 80);
  assert.equal(invoice.customerDocNumber, '30123456789');
});

test('receptor inválido (RI sin CUIT o sin nombre) se rechaza sin crear comprobante', async () => {
  const { tenantId, userId, sale } = await fixture('responsable_inscripto');

  await assert.rejects(
    issueInvoiceForSale({
      tenantId,
      userId,
      saleId: sale.id,
      recipient: { taxCondition: 'responsable_inscripto', docNumber: '30123456', name: 'X' },
    }),
    /CUIT de 11 dígitos/,
  );
  await assert.rejects(
    issueInvoiceForSale({
      tenantId,
      userId,
      saleId: sale.id,
      recipient: { taxCondition: 'monotributo', docNumber: '30123456789' },
    }),
    /nombre o razón social/,
  );

  const count = await admin.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM invoices WHERE tenant_id = $1`,
    [tenantId],
  );
  assert.equal(count.rows[0].n, 0);
});
