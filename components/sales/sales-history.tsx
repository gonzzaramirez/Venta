'use client';

import { useMemo, useState } from 'react';
import { ChevronDown, Download, Search } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { MethodChip } from '@/components/ui/data';
import { formatARS, formatDayLabel, formatTime, methodLabel } from '@/lib/format';
import { cn } from '@/lib/utils';

export type HistoryItem = {
  name: string;
  quantity: number;
  unitPriceCents: number;
  subtotalCents: number;
};

export type HistorySale = {
  id: string;
  number: number;
  soldAt: string;
  status: string;
  totalCents: number;
  discountCents: number;
  cashier: string;
  method: string | null;
  items: HistoryItem[];
};

type Period = 'today' | 'yesterday' | '7d' | '30d' | 'all';

const periods: Array<{ value: Period; label: string }> = [
  { value: 'today', label: 'Hoy' },
  { value: 'yesterday', label: 'Ayer' },
  { value: '7d', label: '7 días' },
  { value: '30d', label: '30 días' },
  { value: 'all', label: 'Todo' },
];

const dayKey = (iso: string) => {
  const date = new Date(iso);
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
};

export function SalesHistory({ sales }: { sales: HistorySale[] }) {
  const [period, setPeriod] = useState<Period>('7d');
  const [query, setQuery] = useState('');
  const [onlyCancelled, setOnlyCancelled] = useState(false);
  const [open, setOpen] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const bounds: Record<Period, number> = {
      today: startOfToday,
      yesterday: startOfToday - 86_400_000,
      '7d': startOfToday - 6 * 86_400_000,
      '30d': startOfToday - 29 * 86_400_000,
      all: 0,
    };
    const needle = query.trim().toLowerCase();
    const end = period === 'yesterday' ? startOfToday : Number.POSITIVE_INFINITY;

    return sales.filter((sale) => {
      const at = new Date(sale.soldAt).getTime();
      if (at < bounds[period] || at >= end) return false;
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
      const key = dayKey(sale.soldAt);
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
      ['Fecha', 'Hora', 'Venta', 'Cajero', 'Medio', 'Items', 'Descuento', 'Total', 'Estado'],
      ...filtered.map((sale) => [
        formatDayLabel(sale.soldAt),
        formatTime(sale.soldAt),
        String(sale.number),
        sale.cashier,
        sale.method ?? '',
        String(sale.items.reduce((sum, item) => sum + item.quantity, 0)),
        (sale.discountCents / 100).toFixed(2).replace('.', ','),
        (sale.totalCents / 100).toFixed(2).replace('.', ','),
        sale.status,
      ]),
    ];
    const csv = rows.map((row) => row.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(';')).join('\n');
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ventas-${new Date().toISOString().slice(0, 10)}.csv`;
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
                <th className="w-10 px-3 py-2" />
                <th className="w-20 px-3 py-2 text-left font-medium">Venta</th>
                <th className="w-20 px-3 py-2 text-left font-medium">Hora</th>
                <th className="px-3 py-2 text-left font-medium">Cajero</th>
                <th className="px-3 py-2 text-left font-medium">Medio</th>
                <th className="px-3 py-2 text-right font-medium">Ítems</th>
                <th className="px-3 py-2 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody>
              {groups.length === 0 ? (
                <tr>
                  <td className="h-28 text-center text-muted-foreground" colSpan={7}>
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
          {totals.count} {totals.count === 1 ? 'venta' : 'ventas'} · {totals.units} ítems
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
}: {
  label: string;
  sales: HistorySale[];
  totalCents: number;
  open: string | null;
  onToggle: (id: string | null) => void;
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
        <td className="px-3 py-1.5 text-right text-[11.5px] text-muted-foreground" colSpan={2}>
          <span className="nums font-medium text-ink">{formatARS(totalCents)}</span>
        </td>
      </tr>
      {sales.map((sale) => {
        const expanded = open === sale.id;
        const units = sale.items.reduce((sum, item) => sum + item.quantity, 0);
        return (
          <>
            <tr
              className={cn(
                'cursor-pointer border-b border-line/70 transition-colors hover:bg-muted/40',
                expanded && 'bg-muted/40',
                sale.status === 'cancelled' && 'opacity-60',
              )}
              key={sale.id}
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
              </td>
              <td className="nums px-3 py-2 text-muted-foreground">{formatTime(sale.soldAt)}</td>
              <td className="px-3 py-2 text-foreground">{sale.cashier}</td>
              <td className="px-3 py-2">{sale.method ? <MethodChip method={sale.method} /> : '—'}</td>
              <td className="nums px-3 py-2 text-right text-muted-foreground">{units}</td>
              <td className="nums px-3 py-2 text-right font-medium text-ink">
                {formatARS(sale.totalCents)}
              </td>
            </tr>
            {expanded ? (
              <tr className="border-b border-line/70 bg-muted/25" key={`${sale.id}-detail`}>
                <td colSpan={7} className="px-3 py-3">
                  <div className="grid gap-3 sm:grid-cols-[1fr_200px]">
                    <ul className="space-y-1">
                      {sale.items.map((item, index) => (
                        <li
                          className="flex items-baseline justify-between gap-3 text-[12.5px]"
                          key={`${sale.id}-${index}`}
                        >
                          <span className="text-foreground">
                            <span className="nums mr-1.5 text-muted-foreground">{item.quantity}×</span>
                            {item.name}
                          </span>
                          <span className="nums text-muted-foreground">
                            {formatARS(item.subtotalCents)}
                          </span>
                        </li>
                      ))}
                    </ul>
                    <dl className="space-y-1 text-[12px]">
                      <div className="flex justify-between">
                        <dt className="text-muted-foreground">Descuento</dt>
                        <dd className="nums">{sale.discountCents > 0 ? formatARS(sale.discountCents) : '—'}</dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-muted-foreground">Medio</dt>
                        <dd>{sale.method ? methodLabel(sale.method) : '—'}</dd>
                      </div>
                      <div className="flex justify-between border-t border-line pt-1">
                        <dt className="font-medium text-ink">Total</dt>
                        <dd className="nums font-semibold text-ink">{formatARS(sale.totalCents)}</dd>
                      </div>
                    </dl>
                  </div>
                </td>
              </tr>
            ) : null}
          </>
        );
      })}
    </>
  );
}

