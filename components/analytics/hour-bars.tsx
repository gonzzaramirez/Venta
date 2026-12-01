import { formatARS, formatNumber } from '@/lib/format';

export type HourSales = {
  hour: number;
  count: number;
  totalCents: number;
};

/**
 * Horas pico: ventas agrupadas por hora del día, en orden cronológico.
 * La barra se escala contra la hora de mayor facturación.
 */
export function HourBars({ data }: { data: HourSales[] }) {
  if (data.length === 0) {
    return (
      <p className="py-10 text-center text-sm text-muted-foreground">
        Todavía no hay ventas para comparar horas.
      </p>
    );
  }

  const max = Math.max(...data.map((row) => row.totalCents), 1);
  const peakHour = data.reduce((best, row) => (row.totalCents > best.totalCents ? row : best), data[0]).hour;

  return (
    <div>
      <div className="mb-2 flex items-center gap-3 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        <span className="w-14 shrink-0">Hora</span>
        <span className="flex-1" />
        <span className="w-28 shrink-0 text-right">Facturado</span>
        <span className="w-16 shrink-0 text-right">Ventas</span>
      </div>
      <ul className="space-y-2.5">
        {data.map((row) => {
          const isPeak = row.hour === peakHour;
          const width = Math.max(4, Math.round((row.totalCents / max) * 100));

          return (
            <li key={row.hour} className="flex items-center gap-3">
              <span
                className={
                  isPeak
                    ? 'flex w-14 shrink-0 items-center gap-1.5 font-mono text-xs font-semibold text-forest-ink tabular-nums'
                    : 'flex w-14 shrink-0 items-center gap-1.5 font-mono text-xs text-slate tabular-nums'
                }
              >
                {isPeak ? <span className="size-1.5 shrink-0 rounded-full bg-forest-ink" /> : null}
                {String(row.hour).padStart(2, '0')}:00
              </span>
              <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-fog">
                <div className="h-full rounded-full bg-lime-voltage" style={{ width: `${width}%` }} />
              </div>
              <span className="w-28 shrink-0 text-right font-mono text-xs tabular-nums text-foreground">
                {formatARS(row.totalCents)}
              </span>
              <span className="w-16 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
                {formatNumber(row.count)}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
