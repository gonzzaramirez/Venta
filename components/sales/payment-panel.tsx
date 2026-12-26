'use client';

import { Plus, Split, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { MoneyInput } from '@/components/ui/money-input';
import { centsFromInput, formatARS } from '@/lib/format';
import { computeChangeCents, type PaymentMethod } from '@/lib/sales-validation';
import { cn } from '@/lib/utils';

export const POS_PAYMENT_METHODS: Array<{ value: PaymentMethod; label: string; key: string }> = [
  { value: 'cash', label: 'Efectivo', key: 'F1' },
  { value: 'debit', label: 'Débito', key: 'F2' },
  { value: 'credit', label: 'Crédito', key: 'F3' },
  { value: 'transfer', label: 'Transferencia', key: 'F4' },
  { value: 'mercadopago', label: 'Mercado Pago', key: 'F5' },
  { value: 'other', label: 'Otro', key: 'F6' },
];

const SHORT_LABELS: Record<PaymentMethod, string> = {
  cash: 'Efectivo',
  debit: 'Débito',
  credit: 'Crédito',
  transfer: 'Transf.',
  mercadopago: 'M. Pago',
  other: 'Otro',
};

const DOT_COLORS: Record<PaymentMethod, string> = {
  cash: '#5fbf35',
  debit: '#2f7fd0',
  credit: '#6f5bd6',
  transfer: '#12a08d',
  mercadopago: '#33b3e8',
  other: '#8a9583',
};

export const OFFLINE_ALLOWED_METHODS: ReadonlySet<PaymentMethod> = new Set([
  'cash',
  'transfer',
  'other',
]);

export type SplitPaymentLine = {
  id: string;
  method: PaymentMethod;
  amount: string;
};

const QUICK_CASH_BILLS = [1000, 2000, 5000, 10000, 20000];

export function parsePesosToCents(raw: string): number {
  return centsFromInput(raw);
}

/**
 * Selector de medio único o pago dividido con cálculo de recibido/vuelto en efectivo.
 * Diseño compacto para que quepa siempre visible en el panel derecho del POS.
 */
export function PaymentPanel({
  totalCents,
  isOffline,
  method,
  onMethodChange,
  splitEnabled,
  onToggleSplit,
  splitLines,
  onSplitLinesChange,
  cashReceived,
  onCashReceivedChange,
}: {
  totalCents: number;
  isOffline: boolean;
  method: PaymentMethod;
  onMethodChange: (method: PaymentMethod) => void;
  splitEnabled: boolean;
  onToggleSplit: () => void;
  splitLines: SplitPaymentLine[];
  onSplitLinesChange: (lines: SplitPaymentLine[]) => void;
  cashReceived: string;
  onCashReceivedChange: (value: string) => void;
}) {
  const assignedCents = splitEnabled
    ? splitLines.reduce((sum, line) => sum + parsePesosToCents(line.amount), 0)
    : totalCents;
  const remainingCents = totalCents - assignedCents;

  const cashDueCents = splitEnabled
    ? splitLines
        .filter((line) => line.method === 'cash')
        .reduce((sum, line) => sum + parsePesosToCents(line.amount), 0)
    : method === 'cash'
      ? totalCents
      : 0;

  const cashReceivedCents = parsePesosToCents(cashReceived);
  const { changeCents, missingCents } = computeChangeCents(cashDueCents, cashReceivedCents);

  const updateLine = (id: string, patch: Partial<SplitPaymentLine>) => {
    onSplitLinesChange(
      splitLines.map((line) => (line.id === id ? { ...line, ...patch } : line)),
    );
  };

  const addLine = () => {
    const used = new Set(splitLines.map((l) => l.method));
    const nextMethod =
      POS_PAYMENT_METHODS.find((m) => !used.has(m.value))?.value ?? 'mercadopago';
    const nextAmount = remainingCents > 0 ? (remainingCents / 100).toFixed(2).replace('.', ',') : '';
    onSplitLinesChange([
      ...splitLines,
      { id: `${Date.now()}-${splitLines.length}`, method: nextMethod, amount: nextAmount },
    ]);
  };

  const removeLine = (id: string) => {
    const next = splitLines.filter((line) => line.id !== id);
    if (next.length <= 1) {
      onToggleSplit();
      return;
    }
    onSplitLinesChange(next);
  };

  const fillRemaining = (id: string) => {
    const current = splitLines.find((line) => line.id === id);
    if (!current) return;
    const otherTotal = splitLines
      .filter((line) => line.id !== id)
      .reduce((sum, line) => sum + parsePesosToCents(line.amount), 0);
    const needed = Math.max(0, totalCents - otherTotal);
    updateLine(id, { amount: (needed / 100).toFixed(2).replace('.', ',') });
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11.5px] font-medium text-muted-foreground">Medio de pago</span>
        {!isOffline ? (
          <Button
            className="h-6.5"
            onClick={onToggleSplit}
            size="xs"
            type="button"
            variant={splitEnabled ? 'default' : 'outline'}
          >
            <Split className="size-3" />
            {splitEnabled ? 'Pago único' : 'Dividir pago'}
          </Button>
        ) : (
          <span className="text-[11px] text-muted-foreground">Offline: 1 medio</span>
        )}
      </div>

      {!splitEnabled ? (
        <div className="grid grid-cols-3 gap-1.5">
          {POS_PAYMENT_METHODS.map((option) => {
            const disabled = isOffline && !OFFLINE_ALLOWED_METHODS.has(option.value);
            const active = method === option.value;
            return (
              <button
                className={cn(
                  'flex h-9 items-center justify-between gap-1 rounded-lg border px-2 text-left transition-all',
                  active
                    ? 'border-forest-ink bg-forest-ink text-paper'
                    : 'border-line bg-surface text-foreground hover:border-line-strong',
                  disabled && 'cursor-not-allowed opacity-40',
                )}
                disabled={disabled}
                key={option.value}
                onClick={() => onMethodChange(option.value)}
                title={`${option.label} (${option.key})`}
                type="button"
              >
                <span className="flex min-w-0 items-center gap-1.5 text-[11.5px] font-medium">
                  <span
                    className="size-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: active ? '#9fe870' : DOT_COLORS[option.value] }}
                  />
                  <span className="truncate">{SHORT_LABELS[option.value]}</span>
                </span>
                <span
                  className={cn(
                    'shrink-0 text-[9px] font-medium',
                    active ? 'text-paper/60' : 'text-muted-foreground/70',
                  )}
                >
                  {option.key}
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="space-y-2 rounded-xl border border-line bg-card p-2.5">
          {splitLines.map((line) => (
            <div className="flex items-center gap-1" key={line.id}>
              <select
                aria-label="Medio de pago"
                className="h-8 min-w-0 flex-1 rounded-lg border border-line bg-surface px-1.5 text-[12px] text-foreground"
                onChange={(event) =>
                  updateLine(line.id, { method: event.target.value as PaymentMethod })
                }
                value={line.method}
              >
                {POS_PAYMENT_METHODS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <MoneyInput
                aria-label="Monto del medio de pago"
                className="h-8 w-20 shrink-0 rounded-lg text-right text-[12px]"
                onValueChange={(next) => updateLine(line.id, { amount: next })}
                placeholder="0,00"
                value={line.amount}
              />
              {remainingCents !== 0 ? (
                <button
                  className="h-8 shrink-0 rounded-lg border border-line bg-surface px-1.5 text-[10.5px] font-medium text-forest-ink hover:border-forest-ink"
                  onClick={() => fillRemaining(line.id)}
                  title="Completar saldo restante"
                  type="button"
                >
                  Saldo
                </button>
              ) : null}
              <Button
                aria-label="Quitar medio de pago"
                onClick={() => removeLine(line.id)}
                size="icon-xs"
                type="button"
                variant="ghost"
              >
                <Trash2 className="size-3.5" />
              </Button>
            </div>
          ))}

          <div className="flex items-center justify-between pt-0.5 text-[11.5px]">
            <Button onClick={addLine} size="xs" type="button" variant="ghost">
              <Plus className="size-3.5" />
              Otro medio
            </Button>
            <span
              className={cn(
                'font-mono font-medium tabular-nums',
                remainingCents === 0 ? 'text-forest-ink' : 'text-danger',
              )}
            >
              {remainingCents === 0
                ? 'Total cubierto'
                : remainingCents > 0
                  ? `Faltan ${formatARS(remainingCents)}`
                  : `Sobran ${formatARS(Math.abs(remainingCents))}`}
            </span>
          </div>
        </div>
      )}

      {cashDueCents > 0 ? (
        <div className="space-y-1.5 rounded-xl border border-line bg-card p-2.5">
          <div className="flex items-center justify-between gap-2 text-[12px]">
            <span className="text-muted-foreground">Paga con (efectivo)</span>
            <MoneyInput
              aria-label="Monto recibido en efectivo"
              className="h-8 w-28 text-right text-[12.5px]"
              onValueChange={onCashReceivedChange}
              placeholder={(cashDueCents / 100).toFixed(2).replace('.', ',')}
              value={cashReceived}
            />
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <button
              className="rounded-full border border-line bg-surface px-1.5 py-0.5 text-[10px] font-medium text-foreground hover:border-forest-ink"
              onClick={() =>
                onCashReceivedChange((cashDueCents / 100).toFixed(2).replace('.', ','))
              }
              type="button"
            >
              Exacto
            </button>
            {QUICK_CASH_BILLS.map((bill) => (
              <button
                className="rounded-full border border-line bg-surface px-1.5 py-0.5 text-[10px] font-medium text-foreground hover:border-forest-ink"
                key={bill}
                onClick={() => onCashReceivedChange(String(bill))}
                type="button"
              >
                ${bill.toLocaleString('es-AR')}
              </button>
            ))}
          </div>
          {cashReceived.trim() !== '' ? (
            <div className="flex items-center justify-between border-t border-line/80 pt-1.5 text-[12px]">
              <span className="font-medium text-muted-foreground">
                {missingCents > 0 ? 'Falta efectivo' : 'Vuelto'}
              </span>
              <span
                className={cn(
                  'font-mono text-[15px] font-bold tabular-nums',
                  missingCents > 0 ? 'text-danger' : 'text-forest-ink',
                )}
              >
                {formatARS(missingCents > 0 ? missingCents : changeCents)}
              </span>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
