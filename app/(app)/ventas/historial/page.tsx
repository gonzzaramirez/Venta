import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import { connection } from 'next/server';
import { PageHeader } from '@/components/layout/page-header';
import { SalesHistory, type HistorySale } from '@/components/sales/sales-history';
import { withTenant } from '@/db';
import {
  fiscalConfigs,
  invoices,
  saleItems,
  salePayments,
  sales,
  users,
} from '@/db/schema';
import type { TaxCondition } from '@/lib/arca-rules';
import { requirePageContext } from '@/lib/auth-context';
import { hasPermission } from '@/lib/permissions';

export const instant = false;

export default async function SalesHistoryPage() {
  await connection();
  const ctx = await requirePageContext('sales:view');
  const tenantId = ctx.tenantId;
  const canCancelSales = hasPermission(ctx.role, 'sales:cancel');
  const canInvoice = hasPermission(ctx.role, 'sales:create');
  const canViewInvoices = hasPermission(ctx.role, 'reports:view');

  const rows = await withTenant(tenantId, (tx) =>
    tx
      .select({
        id: sales.id,
        number: sales.number,
        soldAt: sales.soldAt,
        status: sales.status,
        discountCents: sales.discountCents,
        totalCents: sales.totalCents,
        cashier: users.name,
        cashierEmail: users.email,
      })
      .from(sales)
      .innerJoin(users, eq(sales.userId, users.id))
      .where(eq(sales.tenantId, tenantId))
      .orderBy(desc(sales.soldAt))
      .limit(500),
  );

  const ids = rows.map((row) => row.id);
  const {
    items: itemRows,
    payments: paymentRows,
    invoiceRows,
    fiscalConfig,
  } = await withTenant(tenantId, async (tx) => {
    const [fiscal] = await tx
      .select({ taxCondition: fiscalConfigs.taxCondition })
      .from(fiscalConfigs)
      .where(eq(fiscalConfigs.tenantId, tenantId))
      .limit(1);
    if (ids.length === 0) {
      return { items: [], payments: [], invoiceRows: [], fiscalConfig: fiscal ?? null };
    }
    const [items, payments, invoiceList] = await Promise.all([
      tx
        .select({
          saleId: saleItems.saleId,
          name: saleItems.nameSnapshot,
          quantity: saleItems.quantity,
          unitPriceCents: saleItems.unitPriceCents,
          subtotalCents: saleItems.subtotalCents,
        })
        .from(saleItems)
        .where(and(eq(saleItems.tenantId, tenantId), inArray(saleItems.saleId, ids))),
      tx
        .select({
          saleId: salePayments.saleId,
          method: salePayments.method,
          amountCents: salePayments.amountCents,
        })
        .from(salePayments)
        .where(and(eq(salePayments.tenantId, tenantId), inArray(salePayments.saleId, ids))),
      tx
        .select({
          id: invoices.id,
          saleId: invoices.saleId,
          invoiceType: invoices.invoiceType,
          pointOfSale: invoices.pointOfSale,
          number: invoices.number,
          status: invoices.status,
          cae: invoices.cae,
        })
        .from(invoices)
        .where(
          and(
            eq(invoices.tenantId, tenantId),
            inArray(invoices.saleId, ids),
            isNull(invoices.creditNoteOfInvoiceId),
          ),
        ),
    ]);
    return {
      items,
      payments,
      invoiceRows: invoiceList,
      fiscalConfig: fiscal ?? null,
    };
  });

  const invoiceBySale = new Map(invoiceRows.map((inv) => [inv.saleId, inv]));

  const itemsBySale = new Map<string, HistorySale['items']>();
  for (const item of itemRows) {
    const list = itemsBySale.get(item.saleId) ?? [];
    list.push({
      name: item.name,
      quantity: Number(item.quantity),
      unitPriceCents: item.unitPriceCents,
      subtotalCents: item.subtotalCents,
    });
    itemsBySale.set(item.saleId, list);
  }

  const paymentsBySale = new Map<string, HistorySale['payments']>();
  for (const payment of paymentRows) {
    const list = paymentsBySale.get(payment.saleId) ?? [];
    list.push({ method: payment.method, amountCents: payment.amountCents });
    paymentsBySale.set(payment.saleId, list);
  }

  const data: HistorySale[] = rows.map((row) => ({
    id: row.id,
    number: row.number,
    soldAt: new Date(row.soldAt).toISOString(),
    status: row.status,
    totalCents: row.totalCents,
    discountCents: row.discountCents,
    cashier: row.cashier ?? row.cashierEmail ?? 'Sin nombre',
    payments: paymentsBySale.get(row.id) ?? [],
    items: itemsBySale.get(row.id) ?? [],
    invoice: invoiceBySale.get(row.id) ?? null,
  }));

  return (
    <div className="mx-auto max-w-[1160px]">
      <PageHeader
        description="Buscá por número, cajero o producto. Reimprimí el ticket, facturá una venta o anulala desde su detalle."
        title="Ventas · Historial"
      />
      <SalesHistory
        canCancelSales={canCancelSales}
        canInvoice={canInvoice}
        canViewInvoices={canViewInvoices}
        fiscal={fiscalConfig ? { emitterTaxCondition: fiscalConfig.taxCondition as TaxCondition } : null}
        sales={data}
      />
    </div>
  );
}
