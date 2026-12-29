'use client';

import { Fragment, useMemo, useState } from 'react';
import Link from 'next/link';
import { ChevronDown, Download, Printer, Search } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { MethodChip } from '@/components/ui/data';
import { CancelSaleButton } from '@/components/sales/cancel-sale-dialog';
import { InvoiceSaleButton } from '@/components/sales/invoice-sale-button';
import {
  formatInvoiceNumber,
  INVOICE_TYPE_LABELS,
  type InvoiceType,
  type TaxCondition,
} from '@/lib/arca-rules';
import {
  argentinaDateKey,
  formatARS,
  formatDateNumeric,
  formatDayLabel,
  formatTime,
  methodLabel,
  shiftDateKey,
} from '@/lib/format';
import { formatStockQty } from '@/lib/stock-status';
import { cn } from '@/lib/utils';

export type HistoryItem = {
  name: string;
  quantity: number;
  unitPriceCents: number;
  subtotalCents: number;
};

export type HistorySaleInvoice = {
  id: string;
  invoiceType: string;
  pointOfSale: number;
  number: number;
  status: string;
  cae: string | null;
};

export type HistorySale = {
  id: string;
  number: number;
  soldAt: string;
  status: string;
  totalCents: number;
  discountCents: number;
  cashier: string;
  payments: Array<{ method: string; amountCents: number }>;
  items: HistoryItem[];
  invoice?: HistorySaleInvoice | null;
};

type Period = 'today' | 'yesterday' | '7d' | '30d' | 'all';

const periods: Array<{ value: Period; label: string }> = [
  { value: 'today', label: 'Hoy' },
  { value: 'yesterday', label: 'Ayer' },
  { value: '7d', label: '7 días' },
  { value: '30d', label: '30 días' },
  { value: 'all', label: 'Todo' },
];

function matchesPeriod(soldAtIso: string, period: Period, todayKey: string): boolean {
  const dayKey = argentinaDateKey(soldAtIso);
  if (period === 'all') return true;
  if (period === 'today') return dayKey === todayKey;
  if (period === 'yesterday') return dayKey === shiftDateKey(todayKey, -1);
  if (period === '7d') return dayKey >= shiftDateKey(todayKey, -6) && dayKey <= todayKey;
  return dayKey >= shiftDateKey(todayKey, -29) && dayKey <= todayKey;
}

export function SalesHistory({
  sales,
  canCancelSales = false,
  canInvoice = false,
  canViewInvoices = false,
  fiscal = null,
}: {
  sales: HistorySale[];
  canCancelSales?: boolean;
  canInvoice?: boolean;
  canViewInvoices?: boolean;
  fiscal?: { emitterTaxCondition: TaxCondition } | null;
}) {
  const [period, setPeriod] = useState<Period>('7d');
  const [query, setQuery] = useState('');
  const [onlyCancelled, setOnlyCancelled] = useState(false);
  const [open, setOpen] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const todayKey = argentinaDateKey(new Date());
    const needle = query.trim().toLowerCase();

    return sales.filter((sale) => {
      if (!matchesPeriod(sale.soldAt, period, todayKey)) return false;
      if (onlyCancelled && sale.status !== 'cancelled') return false;
      if (!needle) return true;
      return (
        String(sale.number).includes(needle) ||
        sale.cashier.toLowerCase().includes(needle) ||
        sale.items.some((item) => item.name.toLowerCase().includes(needle))
      );
    });
  }, [sales, period, query, onlyCancelled]);

  const groups = useMemo(() => {
    const map = new Map<string, { label: string; sales: HistorySale[] }>();
    for (const sale of filtered) {
      const key = argentinaDateKey(sale.soldAt);
      const entry = map.get(key) ?? { label: formatDayLabel(sale.soldAt), sales: [] };
      entry.sales.push(sale);
      map.set(key, entry);
    }
    return [...map.values()];
  }, [filtered]);

  const totals = useMemo(() => {
    const completed = filtered.filter((sale) => sale.status !== 'cancelled');
    return {
      count: filtered.length,
      totalCents: completed.reduce((sum, sale) => sum + sale.totalCents, 0),
      units: completed.reduce(
        (sum, sale) => sum + sale.items.reduce((itemSum, item) => itemSum + item.quantity, 0),
        0,
      ),
    };
  }, [filtered]);

  const exportCsv = () => {
    const rows = [
      ['Fecha', 'Hora', 'Venta', 'Cajero', 'Medios', 'Items', 'Descuento', 'Total', 'Estado'],
      ...filtered.map((sale) => [
        formatDateNumeric(sale.soldAt),
        formatTime(sale.soldAt),
        String(sale.number),
        sale.cashier,
        sale.payments.map((p) => p.method).join(' + '),
        String(Math.round(sale.items.reduce((sum, item) => sum + item.quantity, 0) * 1000) / 1000),
        (sale.discountCents / 100).toFixed(2).replace('.', ','),
        (sale.totalCents / 100).toFixed(2).replace('.', ','),
        sale.status === 'cancelled' ? 'anulada' : 'completada',
      ]),
    ];
    const csv = rows.map((row) => row.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(';')).join('\n');
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ventas-${argentinaDateKey(new Date())}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1 rounded-full bg-muted p-0.5">
          {periods.map((item) => (
            <button
              className={cn(
                'rounded-full px-2.5 py-1 text-[12px] font-medium transition-colors',
                period === item.value
                  ? 'bg-card text-ink shadow-[0_1px_2px_rgba(15,29,7,0.08)]'
                  : 'text-muted-foreground hover:text-ink',
              )}
              key={item.value}
              onClick={() => setPeriod(item.value)}
              type="button"
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="h-8 rounded-lg border-line bg-card pl-8 text-[12.5px]"
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar por número, cajero o producto"
            value={query}
          />
        </div>

        <Button
          onClick={() => setOnlyCancelled((value) => !value)}
          size="sm"
          type="button"
          variant={onlyCancelled ? 'destructive' : 'outline'}
        >
          Solo anuladas
        </Button>

        <Button onClick={exportCsv} size="sm" type="button" variant="outline">
          <Download className="size-3.5" />
          CSV
        </Button>
      </div>

      <div className="overflow-hidden rounded-2xl bg-card ring-1 ring-line">
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-line text-[11.5px] text-muted-foreground">
                <th className="w-9 px-3 py-2" />
                <th className="px-3 py-2 text-left font-medium">Venta</th>
                <th className="px-3 py-2 text-left font-medium">Hora</th>
                <th className="px-3 py-2 text-left font-medium">Cajero</th>
                <th className="px-3 py-2 text-left font-medium">Medio</th>
                <th className="px-3 py-2 text-right font-medium">Ítems</th>
                <th className="px-3 py-2 text-right font-medium">Total</th>
                <th className="px-3 py-2 text-right font-medium">Ticket</th>
              </tr>
            </thead>
            <tbody>
              {groups.length === 0 ? (
                <tr>
                  <td className="h-28 text-center text-muted-foreground" colSpan={8}>
                    No hay ventas en este período.
                  </td>
                </tr>
              ) : (
                groups.map((group) => {
                  const groupTotal = group.sales
                    .filter((sale) => sale.status !== 'cancelled')
                    .reduce((sum, sale) => sum + sale.totalCents, 0);
                  return (
                    <GroupRows
                      canCancelSales={canCancelSales}
                      canInvoice={canInvoice}
                      canViewInvoices={canViewInvoices}
                      fiscal={fiscal}
                      key={group.label}
                      label={group.label}
                      onToggle={setOpen}
                      open={open}
                      sales={group.sales}
                      totalCents={groupTotal}
                    />
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[12.5px] text-muted-foreground">
        <span>
          {totals.count} {totals.count === 1 ? 'venta' : 'ventas'} · {formatStockQty(totals.units)} ítems
        </span>
        <span className="text-ink">
          Total cobrado <span className="nums ml-1 font-semibold">{formatARS(totals.totalCents)}</span>
        </span>
      </div>
    </div>
  );
}

function GroupRows({
  label,
  sales,
  totalCents,
  open,
  onToggle,
  canCancelSales,
  canInvoice,
  canViewInvoices,
  fiscal,
}: {
  label: string;
  sales: HistorySale[];
  totalCents: number;
  open: string | null;
  onToggle: (id: string | null) => void;
  canCancelSales: boolean;
  canInvoice: boolean;
  canViewInvoices: boolean;
  fiscal: { emitterTaxCondition: TaxCondition } | null;
}) {
  return (
    <>
      <tr className="bg-muted/45">
        <td className="px-3 py-1.5" colSpan={5}>
          <span className="text-[11.5px] font-semibold tracking-[0.02em] text-ink">{label}</span>
          <span className="ml-2 text-[11.5px] text-muted-foreground">
            {sales.length} {sales.length === 1 ? 'venta' : 'ventas'}
          </span>
        </td>
        <td className="px-3 py-1.5 text-right text-[11.5px] text-muted-foreground" colSpan={3}>
          <span className="nums font-medium text-ink">{formatARS(totalCents)}</span>
        </td>
      </tr>
      {sales.map((sale) => {
        const expanded = open === sale.id;
        const units = sale.items.reduce((sum, item) => sum + item.quantity, 0);
        const distinctMethods = [...new Set(sale.payments.map((p) => p.method))];
        return (
          <Fragment key={sale.id}>
            <tr
              className={cn(
                'cursor-pointer border-b border-line/70 transition-colors hover:bg-muted/40',
                expanded && 'bg-muted/40',
                sale.status === 'cancelled' && 'opacity-65',
              )}
              onClick={() => onToggle(expanded ? null : sale.id)}
            >
              <td className="px-3 py-2">
                <ChevronDown
                  className={cn('size-3.5 text-muted-foreground transition-transform', expanded && 'rotate-180')}
                />
              </td>
              <td className="nums px-3 py-2 font-medium text-ink">
                #{sale.number}
                {sale.status === 'cancelled' ? (
                  <Badge className="ml-1.5" variant="destructive">
                    Anulada
                  </Badge>
                ) : null}
                {sale.invoice ? (
                  sale.invoice.status === 'issued' ? (
                    <Badge className="ml-1.5" variant="ok">
                      Facturada
                    </Badge>
                  ) : (
                    <Badge className="ml-1.5" variant="warn">
                      Factura pendiente
                    </Badge>
                  )
                ) : null}
              </td>
              <td className="nums px-3 py-2 text-muted-foreground">{formatTime(sale.soldAt)}</td>
              <td className="px-3 py-2 text-foreground">{sale.cashier}</td>
              <td className="px-3 py-2">
                {distinctMethods.length > 1 ? (
                  <Badge variant="outline" title={distinctMethods.map(methodLabel).join(' + ')}>
                    Mixto
                  </Badge>
                ) : distinctMethods[0] ? (
                  <MethodChip method={distinctMethods[0]} />
                ) : (
                  '—'
                )}
              </td>
              <td className="nums px-3 py-2 text-right text-muted-foreground">
                {formatStockQty(units)}
              </td>
              <td className="nums px-3 py-2 text-right font-medium text-ink">
                {formatARS(sale.totalCents)}
              </td>
              <td className="px-3 py-2">
                <div className="flex items-center justify-end gap-1.5">
                  <Link
                    aria-label={`Ver o reimprimir ticket de venta ${sale.number}`}
                    className={buttonVariants({ size: 'xs', variant: 'outline' })}
                    href={`/ventas/${sale.id}/ticket`}
                    onClick={(event) => event.stopPropagation()}
                  >
                    <Printer className="size-3.5" />
                    Ticket
                  </Link>
                  {!sale.invoice && sale.status !== 'cancelled' && canInvoice && fiscal ? (
                    <span onClick={(event) => event.stopPropagation()}>
                      <InvoiceSaleButton
                        emitterTaxCondition={fiscal.emitterTaxCondition}
                        label="Facturar"
                        saleId={sale.id}
                        saleNumber={sale.number}
                        size="xs"
                        totalCents={sale.totalCents}
                        variant="outline"
                      />
                    </span>
                  ) : null}
                </div>
              </td>
            </tr>
            {expanded ? (
              <tr className="border-b border-line/70 bg-muted/25">
                <td colSpan={8} className="px-3 py-3">
                  <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
                    <ul className="space-y-1.5">
                      {sale.items.map((item, index) => (
                        <li
                          className="flex items-baseline justify-between gap-3 text-[12.5px]"
                          key={`${sale.id}-item-${index}`}
                        >
                          <span className="text-foreground">
                            <span className="nums mr-1.5 text-muted-foreground">
                              {formatStockQty(item.quantity)}×
                            </span>
                            {item.name}
                          </span>
                          <span className="nums text-muted-foreground">
                            {formatARS(item.subtotalCents)}
                          </span>
                        </li>
                      ))}
                    </ul>
                    <div className="space-y-3 rounded-xl border border-line bg-card p-3">
                      <dl className="space-y-1 text-[12px]">
                        <div className="flex justify-between">
                          <dt className="text-muted-foreground">Descuento</dt>
                          <dd className="nums">
                            {sale.discountCents > 0 ? `-${formatARS(sale.discountCents)}` : '—'}
                          </dd>
                        </div>
                        <div className="flex justify-between border-t border-line pt-1">
                          <dt className="font-medium text-ink">Total</dt>
                          <dd className="nums font-semibold text-ink">{formatARS(sale.totalCents)}</dd>
                        </div>
                      </dl>

                      <div className="space-y-1 border-t border-line pt-2 text-[12px]">
                        <p className="font-medium text-muted-foreground">Pagos</p>
                        {sale.payments.map((payment, index) => (
                          <div className="flex justify-between" key={`${sale.id}-pay-${index}`}>
                            <span>{methodLabel(payment.method)}</span>
                            <span className="nums">{formatARS(payment.amountCents)}</span>
                          </div>
                        ))}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 border-t border-line pt-2">
                        <Link
                          className={buttonVariants({ size: 'xs', variant: 'outline' })}
                          href={`/ventas/${sale.id}/ticket`}
                        >
                          Ver ticket
                        </Link>
                        <Link
                          className={buttonVariants({ size: 'xs', variant: 'default' })}
                          href={`/ventas/${sale.id}/ticket?autoPrint=1`}
                        >
                          <Printer className="size-3.5" />
                          Reimprimir
                        </Link>
                        {sale.invoice ? (
                          canViewInvoices ? (
                            <Link
                              className={buttonVariants({ size: 'xs', variant: 'outline' })}
                              href={`/facturacion/${sale.invoice.id}`}
                            >
                              {INVOICE_TYPE_LABELS[sale.invoice.invoiceType as InvoiceType] ??
                                'Factura'}{' '}
                              {formatInvoiceNumber(sale.invoice.pointOfSale, sale.invoice.number)}
                            </Link>
                          ) : (
                            <span className="text-[12px] text-muted-foreground">
                              {INVOICE_TYPE_LABELS[sale.invoice.invoiceType as InvoiceType] ??
                                'Factura'}{' '}
                              {formatInvoiceNumber(sale.invoice.pointOfSale, sale.invoice.number)}
                            </span>
                          )
                        ) : sale.status !== 'cancelled' && canInvoice && fiscal ? (
                          <InvoiceSaleButton
                            emitterTaxCondition={fiscal.emitterTaxCondition}
                            saleId={sale.id}
                            saleNumber={sale.number}
                            size="xs"
                            totalCents={sale.totalCents}
                            variant="outline"
                          />
                        ) : null}
                        {canCancelSales && sale.status !== 'cancelled' ? (
                          <CancelSaleButton
                            saleId={sale.id}
                            saleNumber={sale.number}
                            size="xs"
                            totalCents={sale.totalCents}
                            variant="destructive"
                          />
                        ) : null}
                      </div>
                    </div>
                  </div>
                </td>
              </tr>
            ) : null}
          </Fragment>
        );
      })}
    </>
  );
}
