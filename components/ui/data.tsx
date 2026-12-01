import { cn } from '@/lib/utils';
import { formatARS, formatNumber, formatQuantity, isWeightUnit, methodLabel } from '@/lib/format';

export type BarRow = {
  label: string;
  value: number;
  hint?: string;
  color?: string;
};

/** Lista de barras horizontales con valor visible: se entiende sin hover. */
export function BarRows({
  rows,
  format = formatARS,
  className,
  barClassName,
}: {
  rows: BarRow[];
  format?: (value: number) => string;
  className?: string;
  barClassName?: string;
}) {
  const max = Math.max(...rows.map((row) => row.value), 1);

  return (
    <ul className={cn('flex flex-col gap-2.5', className)}>
      {rows.map((row) => (
        <li className="grid grid-cols-[92px_minmax(0,1fr)_auto] items-center gap-3" key={row.label}>
          <span className="truncate text-[12.5px] text-muted-foreground" title={row.label}>
            {row.label}
          </span>
          <span className={cn('h-2 overflow-hidden rounded-full bg-muted', barClassName)}>
            <span
              className="block h-full rounded-full transition-[width] duration-500"
              style={{
                width: `${Math.max(2, (row.value / max) * 100)}%`,
                backgroundColor: row.color ?? '#7fd94e',
              }}
            />
          </span>
          <span className="nums min-w-14 text-right text-[12.5px] font-medium text-ink">
            {format(row.value)}
            {row.hint ? (
              <span className="ml-1.5 font-normal text-muted-foreground">{row.hint}</span>
            ) : null}
          </span>
        </li>
      ))}
    </ul>
  );
}

const METHOD_STYLES: Record<string, { color: string; className: string }> = {
  cash: { color: '#4ea832', className: 'bg-muted text-foreground' },
  debit: { color: '#2f6f9e', className: 'bg-muted text-foreground' },
  credit: { color: '#6b5aa6', className: 'bg-muted text-foreground' },
  transfer: { color: '#177e6e', className: 'bg-muted text-foreground' },
  mercadopago: { color: '#1f8fc4', className: 'bg-muted text-foreground' },
  other: { color: '#8a9583', className: 'bg-muted text-foreground' },
};

export function methodColor(method: string) {
  return METHOD_STYLES[method]?.color ?? '#8a9583';
}

export function MethodChip({
  method,
  className,
  withDot = true,
}: {
  method: string;
  className?: string;
  withDot?: boolean;
}) {
  const style = METHOD_STYLES[method] ?? METHOD_STYLES.other;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11.5px] font-medium whitespace-nowrap',
        style.className,
        className,
      )}
    >
      {withDot ? (
        <span className="size-1.5 rounded-full" style={{ backgroundColor: style.color }} />
      ) : null}
      {methodLabel(method)}
    </span>
  );
}

/** Stock con estado explícito: el número solo no dice nada. */
export function StockCell({
  stock,
  min,
  unit = 'unit',
}: {
  stock: number;
  min: number;
  unit?: string;
}) {
  const out = stock <= 0;
  const low = !out && stock <= min;
  return (
    <span className="inline-flex items-center gap-2">
      <span
        className={cn(
          'nums text-[13px] font-medium tabular-nums',
          out || low ? 'text-warn' : 'text-ink',
        )}
      >
        {isWeightUnit(unit) ? formatQuantity(stock, unit) : formatNumber(stock)}
      </span>
      {out ? (
        <span className="rounded-full bg-danger-soft px-1.5 py-0.5 text-[10.5px] font-medium text-danger">
          Sin stock
        </span>
      ) : low ? (
        <span className="rounded-full bg-warn-soft px-1.5 py-0.5 text-[10.5px] font-medium text-warn">
          Reponer
        </span>
      ) : null}
    </span>
  );
}


